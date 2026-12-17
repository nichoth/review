#!/usr/bin/env node
import * as fs from 'node:fs'
import * as path from 'node:path'
import { parseReviewArgs, UsageError } from '../args.ts'
import { CommandError } from '../command.ts'
import { preflightReview, runReview } from '../review-run.ts'
import { save, SaveError } from '../save.ts'
import { hash } from '../hash.ts'
import { init } from '../init.ts'
import { writeConfig, writeDefaultConfig } from '../init-config.ts'
import { promptConfig } from '../init-prompts.ts'
import { loadConfig, ConfigError } from '../config.ts'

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

function runHash (argv:string[]):void {
    try {
        process.stdout.write(`${hash(argv)}\n`)
    } catch (err) {
        if (err instanceof UsageError || err instanceof CommandError) {
            return fail(err.message)
        }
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
    // `init`, `save` and `hash` are reserved in the first position
    // (ADR-010).
    if (process.argv[2] === 'init') return runInit(process.argv.slice(3))
    if (process.argv[2] === 'save') return runSave(process.argv.slice(3))
    if (process.argv[2] === 'hash') return runHash(process.argv.slice(3))
    try {
        const args = parseReviewArgs(process.argv.slice(2))
        const config = loadConfig(process.cwd())?.config
        await runReview(preflightReview(args, config))
    } catch (err) {
        if (err instanceof UsageError || err instanceof ConfigError ||
            err instanceof CommandError) {
            return fail(err.message)
        }
        throw err
    }
}

await main()
