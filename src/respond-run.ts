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
    validateDocumentResponse,
    type DocumentResponse,
    type DocumentResponseContent
} from './schema.ts'
import { headCommit, now } from './metadata.ts'
import { renderResponse } from './response-markdown.ts'
import {
    FolderError,
    lockFolder,
    releaseFolder,
    responseOwner,
    reviewFolder,
    reviewTargets,
    targetOf
} from './review-folder.ts'
import { addResponseLink } from './review-markdown.ts'
import { runWithRetry } from './run.ts'
import { createProgress } from './progress.ts'

const DOCUMENT_PROMPT_PATH = fileURLToPath(
    new URL('../skills/respond/document-prompt.md', import.meta.url))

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
 * Resolve the responder and find its harness. It needs no Review
 * Document, and starts nothing.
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

export interface DocumentInput {
    // The Review Document as it was given, for the Progress Display.
    name:string;
    // The file sent to the responder.
    path:string;
    folder:string;
    // What our own review is about, when the input is one.
    target?:string;
}

/**
 * Whether a directory holds the output of a review: a markdown file with
 * a `target` in its front matter.
 */
export function isReviewFolder (dir:string):boolean {
    return reviewTargets(dir).length > 0
}

/**
 * Find the Review Document and the folder its response goes in. Our own
 * review is a Review Folder, or a file directly inside one. Fails before
 * anything is written when the folder belongs to another input or Target.
 */
export function readDocument (
    name:string,
    out:string|undefined
):DocumentInput {
    const given = path.resolve(name)
    let stat:fs.Stats
    try {
        stat = fs.statSync(given)
    } catch {
        throw new CommandError(`cannot read review document: ${name}`)
    }
    let docPath = given
    let ours:string|undefined
    if (stat.isDirectory()) {
        if (!isReviewFolder(given)) {
            throw new CommandError(`not a review document: ${name}`)
        }
        docPath = path.join(given, 'README.md')
        if (!fs.existsSync(docPath)) {
            throw new CommandError(
                `${name} has no README.md, so its review is not complete`)
        }
        ours = given
    } else if (stat.isFile()) {
        if (isReviewFolder(path.dirname(given))) ours = path.dirname(given)
    } else {
        throw new CommandError(`not a review document: ${name}`)
    }
    const target = ours === undefined ? undefined : targetOf(docPath)
    const folder = out !== undefined || ours === undefined ?
        reviewFolder(name, out) :
        ours
    if (folder !== ours) {
        const rel = path.relative(process.cwd(), folder)
        const taken = reviewTargets(folder)
            .some(t => target === undefined || !sameFile(t, target))
        const owner = responseOwner(folder)
        if (taken || (owner !== undefined && !sameFile(owner, docPath))) {
            throw new CommandError(
                `${rel} holds a review or a response to something else; ` +
                'use -o <folder> to write somewhere else')
        }
    }
    return { name, path: docPath, folder, target }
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
 * Render the answers to `response.md` in the folder, replacing any there,
 * and add its link to a `README.md` that lacks it. Shared by `respond`
 * and `review save --response`. Returns the file.
 */
export function writeDocumentResponse (
    { path: docPath, folder, target }:DocumentInput,
    who:{ model:string, harness:string, effort:string|null },
    responses:DocumentResponse[]
):string {
    const text = renderResponse(
        path.relative(folder, docPath),
        target === undefined ? undefined : path.relative(folder, target),
        {
            ...who,
            commit: headCommit(path.dirname(target ?? docPath)),
            createdAt: now()
        },
        responses)
    fs.mkdirSync(folder, { recursive: true })
    const written = path.join(folder, 'response.md')
    fs.writeFileSync(written, text)
    const readme = path.join(folder, 'README.md')
    if (targetOf(readme) !== undefined) {
        const before = fs.readFileSync(readme, 'utf8')
        const after = addResponseLink(before)
        if (after !== before) fs.writeFileSync(readme, after)
    }
    return written
}

/**
 * Answer a Review Document and write `response.md` into its folder,
 * replacing any there. Prints the path, relative to the cwd.
 */
export async function runDocumentResponse (
    { name, path: docPath, folder, target }:DocumentInput,
    { resolved, adapter }:Responder
):Promise<string> {
    holdFolder(folder)
    // However the run ends, the lock goes and an empty folder is not left.
    const release = () => releaseFolder(folder)
    process.on('exit', release)
    const signals = ['SIGINT', 'SIGTERM'] as const
    const onSignal = (signal:NodeJS.Signals) => {
        release()
        process.kill(process.pid, signal)
    }
    for (const signal of signals) process.once(signal, onSignal)
    try {
        return await answerDocument(
            { name, path: docPath, folder, target },
            { resolved, adapter })
    } finally {
        for (const signal of signals) process.off(signal, onSignal)
        process.off('exit', release)
        release()
    }
}

/**
 * Take the lock of the folder a response goes in, as a `CommandError`.
 */
export function holdFolder (folder:string):void {
    try {
        lockFolder(folder)
    } catch (err) {
        if (err instanceof FolderError) throw new CommandError(err.message)
        throw new CommandError('cannot create a review folder in: ' +
            path.relative(process.cwd(), folder))
    }
}

async function answerDocument (
    { name, path: docPath, folder, target }:DocumentInput,
    { resolved, adapter }:Responder
):Promise<string> {
    const prompt = `${fs.readFileSync(DOCUMENT_PROMPT_PATH, 'utf8')}\n` +
        `Review document: ${docPath}\n` +
        (target === undefined ? '' : `Target: ${target}\n`)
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
    const written = writeDocumentResponse(
        { name, path: docPath, folder, target },
        {
            model: resolved.model,
            harness: adapter.name,
            effort: resolved.effort
        },
        result.value.responses)
    process.stdout.write(`${path.relative(cwd, written)}\n`)
    return written
}
