import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { parseCommandArgs } from './args.ts'
import { CommandError } from './command.ts'
import { configSettings, ConfigError, type ReviewConfig } from './config.ts'
import { resolve, ResolveError, type Resolved } from './resolve.ts'
import {
    getAdapter,
    isOnPath,
    type HarnessAdapter
} from './harness/index.ts'
import {
    documentResponseSchema,
    responseContentSchema,
    validateDocumentResponse,
    type DocumentResponseContent,
    validateResponseContent,
    validateReviewFile,
    type CodeReviewFile,
    type ResponseContent,
    type ResponseFile,
    type ResponseMetadata,
    type ReviewFile,
    type SpecReviewFile
} from './schema.ts'
import { headCommit, now, sha256 } from './metadata.ts'
import {
    nextResponseNumber,
    writeResponse,
    writeResponseFailedLog
} from './files.ts'
import {
    codeResponse,
    compareCode,
    specResponse
} from './response.ts'
import { renderResponse } from './response-markdown.ts'
import { responseOwner, reviewFolder } from './review-folder.ts'
import { runWithRetry } from './run.ts'
import { createProgress } from './progress.ts'

const PROMPT_PATH = fileURLToPath(
    new URL('../skills/respond/prompt.md', import.meta.url))
const DOCUMENT_PROMPT_PATH = fileURLToPath(
    new URL('../skills/respond/document-prompt.md', import.meta.url))
const CODE_PROMPT_PATH = fileURLToPath(
    new URL('../skills/respond/code-prompt.md', import.meta.url))

function warnChanged (file:string):void {
    process.stderr.write(
        `respond: warning: ${file} changed since the review\n`)
}

// What differs between answering a spec review and a code review.
interface Target {
    promptPath:string;
    // The lines of the prompt that name the files.
    files:string;
    // Where the harness starts.
    cwd:string;
    // Directory of the repo whose HEAD is recorded.
    repoDir:string;
    toResponse(meta:ResponseMetadata, content:ResponseContent):ResponseFile;
}

// Find the spec a review names, and whether it has changed since.
function checkSpec (reviewDir:string, spec:string, hash:string|undefined) {
    const specPath = path.resolve(reviewDir, spec)
    let bytes:Buffer
    try {
        bytes = fs.readFileSync(specPath)
    } catch {
        throw new CommandError(`cannot read spec: ${spec}`)
    }
    const specChanged = sha256(bytes) !== hash
    if (specChanged) warnChanged(spec)
    return { specPath, specChanged }
}

function readSpec (reviewDir:string, review:SpecReviewFile):Target {
    const { specPath, specChanged } =
        checkSpec(reviewDir, review.spec, review.specSha256)
    return {
        promptPath: PROMPT_PATH,
        files: `Spec file: ${specPath}\n`,
        // Not `reviewDir`, which `--out` may put outside the repo.
        cwd: path.dirname(specPath),
        repoDir: path.dirname(specPath),
        toResponse: (meta, content) =>
            specResponse(review, meta, specChanged, content)
    }
}

function readCode (reviewDir:string, review:CodeReviewFile):Target {
    const codePath = path.resolve(reviewDir, review.code)
    let compared
    try {
        compared = compareCode(codePath, reviewDir, review.codeSha256)
    } catch {
        throw new CommandError(`cannot read code: ${review.code}`)
    }
    const { isDir, codeChanged } = compared
    if (codeChanged) warnChanged(review.code)
    const against = review.spec === undefined ?
        undefined :
        checkSpec(reviewDir, review.spec, review.specSha256)
    return {
        promptPath: CODE_PROMPT_PATH,
        files: `Code path: ${codePath}\n` +
            (against ? `Spec file: ${against.specPath}\n` : ''),
        cwd: process.cwd(),
        repoDir: isDir ? codePath : path.dirname(codePath),
        toResponse: (meta, content) => codeResponse(review, meta,
            { codeChanged, specChanged: against?.specChanged }, content)
    }
}

export interface Responder {
    resolved:Resolved;
    adapter:HarnessAdapter;
}

/**
 * The model, harness and effort asked of the responder, from the arguments
 * or else the Review Config.
 */
export function responderSettings (
    args:Pick<ReturnType<typeof parseCommandArgs>,
        'harness'|'model'|'effort'>,
    config:ReviewConfig|undefined
):ReturnType<typeof configSettings> {
    try {
        return configSettings(args, config, 'responder')
    } catch (err) {
        if (err instanceof ConfigError) throw new CommandError(err.message)
        throw err
    }
}

/**
 * Resolve the responder and find its harness. It needs no review
 * directory, and starts nothing.
 */
export function resolveResponder (
    settings:ReturnType<typeof configSettings>
):Responder {
    let resolved
    try {
        resolved = resolve(settings)
    } catch (err) {
        if (err instanceof ResolveError) throw new CommandError(err.message)
        throw err
    }
    const adapter = getAdapter(resolved.harness)
    if (!adapter) {
        throw new CommandError(`unknown harness: ${resolved.harness}`)
    }
    if (!isOnPath(adapter.bin)) {
        throw new CommandError(`${adapter.bin} was not found on PATH`)
    }
    return { resolved, adapter }
}

export interface ReviewInput {
    // The review directory as it was given, for the Progress Display.
    name:string;
    dir:string;
    reviewPath:string;
    review:ReviewFile;
    target:Target;
}

/**
 * Read and validate the review in a directory, and find what it reviewed.
 * Nothing is written and no harness is started.
 */
export function readReview (name:string):ReviewInput {
    const dir = path.resolve(name)
    const reviewPath = path.join(dir, 'review.json')
    let review:ReviewFile
    try {
        review = JSON.parse(fs.readFileSync(reviewPath, 'utf8'))
    } catch {
        throw new CommandError(
            `cannot read review.json in review directory: ${name}`)
    }
    const problems = validateReviewFile(review)
    if (problems.length) {
        throw new CommandError(
            `not a valid review file:\n${problems.join('\n')}`)
    }
    const target = review.code === undefined ?
        readSpec(dir, review) :
        readCode(dir, review)
    return { name, dir, reviewPath, review, target }
}

/**
 * Write a Response File and print it, relative to the cwd.
 * Returns the file.
 */
export async function runResponse (
    { name, dir, reviewPath, review, target }:ReviewInput,
    { resolved, adapter }:Responder
):Promise<string> {
    // Pick the number before the slow harness run; the exclusive create
    // moves on if another run takes it meanwhile.
    const start = nextResponseNumber(dir)
    const findingIds = review.findings.map(f => f.id)
    const prompt = `${fs.readFileSync(target.promptPath, 'utf8')}\n` +
        `Review file: ${reviewPath}\n` +
        target.files
    const progress = createProgress({
        action: 'Responding to',
        name,
        harness: adapter.name,
        model: resolved.model,
        effort: resolved.effort
    })
    const result = await runWithRetry<ResponseContent>(adapter, {
        model: resolved.model,
        prompt,
        effort: resolved.effort,
        schema: responseContentSchema
    }, target.cwd, content => {
        const errs = validateResponseContent(content, findingIds)
        return errs.length ?
            { problems: errs } :
            { value: content as ResponseContent }
    }, progress.reporter())
    progress.finish(result.ok)
    if (!result.ok) {
        if (result.validation) {
            const log = writeResponseFailedLog(dir, result.raw, start)
            process.stderr.write(
                `raw output kept in ${path.relative(process.cwd(), log)}\n`)
        }
        throw new CommandError(result.error)
    }

    const response = target.toResponse({
        model: resolved.model,
        harness: adapter.name,
        effort: resolved.effort,
        commit: headCommit(target.repoDir),
        createdAt: now()
    }, result.value)
    const written = writeResponse(
        dir, JSON.stringify(response, null, 4) + '\n', start)
    process.stdout.write(`${path.relative(process.cwd(), written)}\n`)
    return written
}

export interface DocumentInput {
    // The Review Document as it was given, for the Progress Display.
    name:string;
    path:string;
    folder:string;
}

/**
 * Find the Review Document and the folder its response goes in. Fails
 * before anything is written when the folder belongs to another input.
 */
export function readDocument (
    name:string,
    out:string|undefined
):DocumentInput {
    const docPath = path.resolve(name)
    let isFile:boolean
    try {
        isFile = fs.statSync(docPath).isFile()
    } catch {
        throw new CommandError(`cannot read review document: ${name}`)
    }
    if (!isFile) {
        throw new CommandError(`not a review document: ${name}`)
    }
    const folder = reviewFolder(name, out)
    const owner = responseOwner(folder)
    if (owner !== undefined && !sameFile(owner, docPath)) {
        throw new CommandError(
            `${path.relative(process.cwd(), folder)} holds a response to ` +
            'another input; use -o <folder> to write somewhere else')
    }
    return { name, path: docPath, folder }
}

function sameFile (a:string, b:string):boolean {
    const real = (p:string) => {
        try {
            return fs.realpathSync(p)
        } catch {
            return path.resolve(p)
        }
    }
    return real(a) === real(b)
}

/**
 * Answer a Review Document and write `response.md` into its folder,
 * replacing any there. Prints the path, relative to the cwd.
 */
export async function runDocumentResponse (
    { name, path: docPath, folder }:DocumentInput,
    { resolved, adapter }:Responder
):Promise<string> {
    const prompt = `${fs.readFileSync(DOCUMENT_PROMPT_PATH, 'utf8')}\n` +
        `Review document: ${docPath}\n`
    const progress = createProgress({
        action: 'Responding to',
        name,
        harness: adapter.name,
        model: resolved.model,
        effort: resolved.effort
    })
    const cwd = process.cwd()
    const result = await runWithRetry<DocumentResponseContent>(adapter, {
        model: resolved.model,
        prompt,
        effort: resolved.effort,
        schema: documentResponseSchema
    }, cwd, content => {
        const errs = validateDocumentResponse(content)
        return errs.length ?
            { problems: errs } :
            { value: content as DocumentResponseContent }
    }, progress.reporter())
    progress.finish(result.ok)
    if (!result.ok) {
        if (result.validation) {
            fs.mkdirSync(folder, { recursive: true })
            const log = path.join(folder, 'response.failed.log')
            fs.writeFileSync(log, result.raw)
            process.stderr.write(
                `raw output kept in ${path.relative(cwd, log)}\n`)
        }
        throw new CommandError(result.error)
    }
    const text = renderResponse(path.relative(folder, docPath), {
        model: resolved.model,
        harness: adapter.name,
        effort: resolved.effort,
        commit: headCommit(path.dirname(docPath)),
        createdAt: now()
    }, result.value.responses)
    fs.mkdirSync(folder, { recursive: true })
    const written = path.join(folder, 'response.md')
    fs.writeFileSync(written, text)
    process.stdout.write(`${path.relative(cwd, written)}\n`)
    return written
}
