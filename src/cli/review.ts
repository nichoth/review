#!/usr/bin/env node
import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseCommandArgs, UsageError } from '../args.ts'
import { resolve, ResolveError } from '../resolve.ts'
import { getAdapter, isOnPath } from '../harness/index.ts'
import {
    reviewContentSchema,
    validateReviewContent,
    validateReviewFile,
    type ReviewContent,
    type ReviewFile
} from '../schema.ts'
import { headCommit, now, sha256 } from '../metadata.ts'
import {
    nextReviewNumber,
    specStem,
    writeFailedLog,
    writeNumbered
} from '../files.ts'
import { runWithRetry } from '../run.ts'
import { save, SaveError } from '../save.ts'
import { init } from '../init.ts'
import { writeConfig, writeDefaultConfig } from '../init-config.ts'
import { promptConfig } from '../init-prompts.ts'
import { loadConfig, configSettings, ConfigError } from '../config.ts'

const PROMPT_PATH = fileURLToPath(
    new URL('../../skills/review/prompt.md', import.meta.url))

function fail (message:string):never {
    process.stderr.write(`review: ${message}\n`)
    return process.exit(1)
}

function runSave (argv:string[]):void {
    try {
        const written = save(argv)
        process.stdout.write(`${path.relative(process.cwd(), written)}\n`)
    } catch (err) {
        if (err instanceof SaveError) return fail(err.message)
        throw err
    }
}

async function runInit (argv:string[]):Promise<void> {
    const extra = argv.filter(a =>
        a !== '--force' && a !== '--yes' && a !== '--skills')
    if (extra.length) return fail(`unexpected argument: ${extra[0]}`)
    if (argv.includes('--skills') && argv.includes('--yes')) {
        return fail('--skills and --yes cannot be combined')
    }
    const result = init(process.cwd(), argv.includes('--force'))
    for (const p of result.created) process.stdout.write(`created ${p}\n`)
    for (const p of result.skipped) process.stdout.write(`skipped ${p}\n`)
    for (const w of result.warnings) process.stderr.write(`warning: ${w}\n`)
    if (argv.includes('--skills')) return
    if (fs.existsSync(path.join(process.cwd(), '.review.json')) &&
        !argv.includes('--force')) {
        process.stdout.write('skipped .review.json\n')
    } else if (argv.includes('--yes')) {
        const written = writeDefaultConfig(
            process.cwd(), argv.includes('--force'))
        process.stdout.write(`${written ? 'created' : 'skipped'} ` +
            '.review.json\n')
    } else if (!process.stdin.isTTY) {
        process.stdout.write('skipped .review.json (not a TTY, use --yes)\n')
    } else {
        const config = await promptConfig()
        const written = writeConfig(
            process.cwd(), config, argv.includes('--force'))
        process.stdout.write(`${written ? 'created' : 'skipped'} ` +
            '.review.json\n')
    }
}

async function main ():Promise<void> {
    // `init` and `save` are reserved in the first position (ADR-010).
    if (process.argv[2] === 'init') return runInit(process.argv.slice(3))
    if (process.argv[2] === 'save') return runSave(process.argv.slice(3))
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
        settings = configSettings(args, config, 'reviewer')
    } catch (err) {
        if (err instanceof ConfigError) return fail(err.message)
        throw err
    }
    const specPath = path.resolve(args.file)
    let specBytes:Buffer
    try {
        specBytes = fs.readFileSync(specPath)
    } catch {
        return fail(`cannot read spec: ${args.file}`)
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

    const specDir = path.dirname(specPath)
    const stem = specStem(specPath)
    // Pick the number before the slow harness run. Another run may take
    // it meanwhile, and the exclusive create then moves on to the next.
    const start = nextReviewNumber(stem)
    const prompt = `${fs.readFileSync(PROMPT_PATH, 'utf8')}\n` +
        `Spec file: ${specPath}\n`
    const result = runWithRetry<ReviewContent>(adapter, {
        model: resolved.model,
        prompt,
        effort: resolved.effort,
        schema: reviewContentSchema
    }, specDir, content => {
        const problems = validateReviewContent(content)
        return problems.length ?
            { problems } :
            { value: content as ReviewContent }
    })
    if (!result.ok) {
        if (result.validation) {
            const log = writeFailedLog(stem, result.raw, start)
            process.stderr.write(
                `raw output kept in ${path.relative(process.cwd(), log)}\n`)
        }
        return fail(result.error)
    }
    const { summary, findings } = result.value

    const metadata = {
        spec: path.basename(specPath),
        specSha256: sha256(specBytes),
        model: resolved.model,
        harness: adapter.name,
        effort: resolved.effort,
        commit: headCommit(specDir),
        createdAt: now()
    }
    const review:ReviewFile = { ...metadata, summary, findings }
    const finalProblems = validateReviewFile(review)
    if (finalProblems.length) {
        return fail(`invalid review file:\n${finalProblems.join('\n')}`)
    }

    const written = writeNumbered(
        stem,
        () => JSON.stringify(review, null, 4) + '\n',
        start
    )
    process.stdout.write(`${path.relative(process.cwd(), written)}\n`)
}

await main()
