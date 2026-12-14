#!/usr/bin/env node
import { parseCommandArgs, UsageError } from '../args.ts'
import { CommandError } from '../command.ts'
import { loadConfig, ConfigError } from '../config.ts'
import {
    readReview,
    resolveResponder,
    responderSettings,
    runResponse
} from '../respond-run.ts'

function fail (message:string):never {
    process.stderr.write(`respond: ${message}\n`)
    return process.exit(1)
}

async function main ():Promise<void> {
    try {
        const args = parseCommandArgs(process.argv.slice(2))
        const config = loadConfig(process.cwd())?.config
        // The order decides which error is reported when several apply.
        const settings = responderSettings(args, config)
        const review = readReview(args.file)
        await runResponse(review, resolveResponder(settings))
    } catch (err) {
        if (err instanceof UsageError || err instanceof ConfigError ||
            err instanceof CommandError) {
            return fail(err.message)
        }
        throw err
    }
}

await main()
