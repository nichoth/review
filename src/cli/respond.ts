#!/usr/bin/env node
import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseCommandArgs, UsageError } from '../args.ts'
import { resolve, ResolveError } from '../resolve.ts'
import { getAdapter, isOnPath } from '../harness/index.ts'
import {
    responseContentSchema,
    validateResponseContent,
    validateReviewFile,
    type CodeReviewFile,
    type ResponseContent,
    type ResponseFile,
    type ResponseMetadata,
    type ReviewFile,
    type SpecReviewFile
} from '../schema.ts'
import { headCommit, now, sha256 } from '../metadata.ts'
import {
    nextResponseNumber,
    reviewStem,
    writeResponse,
    writeResponseFailedLog
} from '../files.ts'
import { codeResponse, compareCode } from '../response.ts'
import { runWithRetry } from '../run.ts'
import { loadConfig, configSettings, ConfigError } from '../config.ts'

const PROMPT_PATH = fileURLToPath(
    new URL('../../skills/respond/prompt.md', import.meta.url))
const CODE_PROMPT_PATH = fileURLToPath(
    new URL('../../skills/respond/code-prompt.md', import.meta.url))

function fail (message:string):never {
    process.stderr.write(`respond: ${message}\n`)
    return process.exit(1)
}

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
        return fail(`cannot read spec: ${spec}`)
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
        toResponse: (meta, { responses }) =>
            ({ spec: review.spec, ...meta, specChanged, responses })
    }
}

function readCode (reviewDir:string, review:CodeReviewFile):Target {
    const codePath = path.resolve(reviewDir, review.code)
    let compared
    try {
        compared = compareCode(codePath, reviewDir, review.codeSha256)
    } catch {
        return fail(`cannot read code: ${review.code}`)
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

async function main ():Promise<void> {
    let args
    try {
        args = parseCommandArgs(process.argv.slice(2))
    } catch (err) {
        if (err instanceof UsageError) fail(err.message)
        throw err
    }

    let settings
    try {
        const config = loadConfig(process.cwd())?.config
        settings = configSettings(args, config, 'responder')
    } catch (err) {
        if (err instanceof ConfigError) return fail(err.message)
        throw err
    }

    const reviewPath = path.resolve(args.file)
    let review:ReviewFile
    try {
        review = JSON.parse(fs.readFileSync(reviewPath, 'utf8'))
    } catch {
        return fail(`cannot read review file: ${args.file}`)
    }
    const problems = validateReviewFile(review)
    if (problems.length) {
        return fail(`not a valid review file:\n${problems.join('\n')}`)
    }

    const reviewDir = path.dirname(reviewPath)
    const target = review.code === undefined ?
        readSpec(reviewDir, review) :
        readCode(reviewDir, review)

    let resolved
    try {
        resolved = resolve(settings)
    } catch (err) {
        if (err instanceof ResolveError) return fail(err.message)
        throw err
    }
    const adapter = getAdapter(resolved.harness)
    if (!adapter) return fail(`unknown harness: ${resolved.harness}`)
    if (!isOnPath(adapter.bin)) {
        return fail(`${adapter.bin} was not found on PATH`)
    }

    const stem = reviewStem(reviewPath)
    // Pick the number before the slow harness run; the exclusive create
    // moves on if another run takes it meanwhile.
    const start = nextResponseNumber(stem)
    const findingIds = review.findings.map(f => f.id)
    const prompt = `${fs.readFileSync(target.promptPath, 'utf8')}\n` +
        `Review file: ${reviewPath}\n` +
        target.files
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
    })
    if (!result.ok) {
        if (result.validation) {
            const log = writeResponseFailedLog(stem, result.raw, start)
            process.stderr.write(
                `raw output kept in ${path.relative(process.cwd(), log)}\n`)
        }
        return fail(result.error)
    }

    const response = target.toResponse({
        review: path.basename(reviewPath),
        model: resolved.model,
        harness: adapter.name,
        effort: resolved.effort,
        commit: headCommit(target.repoDir),
        createdAt: now()
    }, result.value)
    const written = writeResponse(
        stem, () => JSON.stringify(response, null, 4) + '\n', start)
    process.stdout.write(`${path.relative(process.cwd(), written)}\n`)
}

await main()
