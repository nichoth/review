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
    type ResponseContent,
    type ResponseFile,
    type ReviewFile
} from '../schema.ts'
import { headCommit, now, sha256 } from '../metadata.ts'
import {
    nextResponseNumber,
    reviewStem,
    writeResponse,
    writeResponseFailedLog
} from '../files.ts'
import { runWithRetry } from '../run.ts'
import { loadConfig, configSettings, ConfigError } from '../config.ts'

const PROMPT_PATH = fileURLToPath(
    new URL('../../skills/respond/prompt.md', import.meta.url))

function fail (message:string):never {
    process.stderr.write(`respond: ${message}\n`)
    return process.exit(1)
}

function main ():void {
    let args
    try {
        args = parseCommandArgs(process.argv.slice(2), { modelOptional: true })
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
    const specPath = path.resolve(reviewDir, review.spec)
    let specBytes:Buffer
    try {
        specBytes = fs.readFileSync(specPath)
    } catch {
        return fail(`cannot read spec: ${review.spec}`)
    }
    const specChanged = sha256(specBytes) !== review.specSha256
    if (specChanged) {
        process.stderr.write(
            `respond: warning: ${review.spec} changed since the review\n`)
    }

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
    const prompt = `${fs.readFileSync(PROMPT_PATH, 'utf8')}\n` +
        `Review file: ${reviewPath}\n` +
        `Spec file: ${specPath}\n`
    const result = runWithRetry<ResponseContent>(adapter, {
        model: resolved.model,
        prompt,
        effort: resolved.effort,
        schema: responseContentSchema
    }, reviewDir, content => {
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

    const response:ResponseFile = {
        spec: review.spec,
        review: path.basename(reviewPath),
        model: resolved.model,
        harness: adapter.name,
        effort: resolved.effort,
        commit: headCommit(reviewDir),
        createdAt: now(),
        specChanged,
        responses: result.value.responses
    }
    const written = writeResponse(
        stem, () => JSON.stringify(response, null, 4) + '\n', start)
    process.stdout.write(`${path.relative(process.cwd(), written)}\n`)
}

main()
