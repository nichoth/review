#!/usr/bin/env node
import * as path from 'node:path'
import { parseReviewRespondArgs, UsageError } from '../args.ts'
import { CommandError } from '../command.ts'
import { loadConfig, requireRoles, ConfigError } from '../config.ts'
import { preflightReview, runReview } from '../review-run.ts'
import {
    readDocument,
    resolveResponder,
    responderSettings,
    runDocumentResponse
} from '../respond-run.ts'

function fail (message:string):never {
    process.stderr.write(`reviewrespond: ${message}\n`)
    return process.exit(1)
}

// The review is kept when this fails, so say where `respond` can find it.
async function respondTo (
    reviewDir:string,
    responder:ReturnType<typeof resolveResponder>
):Promise<void> {
    try {
        await runDocumentResponse(
            readDocument(reviewDir, undefined), responder)
    } catch (err) {
        if (!(err instanceof CommandError)) throw err
        throw new CommandError(
            `the response to ${reviewDir} failed: ${err.message}`)
    }
}

async function main ():Promise<void> {
    try {
        const args = parseReviewRespondArgs(process.argv.slice(2))
        const config = requireRoles(loadConfig(process.cwd())?.config)
        // Neither role takes these from the command line.
        const flags = {
            model: undefined,
            harness: undefined,
            effort: undefined
        }
        // Both preflights, so that no problem waits for the slow review.
        const review = preflightReview({ ...args, ...flags }, config)
        const responder =
            resolveResponder(responderSettings(flags, config))
        const reviewDir = await runReview(review)
        await respondTo(path.relative(process.cwd(), reviewDir), responder)
    } catch (err) {
        if (err instanceof UsageError || err instanceof ConfigError ||
            err instanceof CommandError) {
            return fail(err.message)
        }
        throw err
    }
}

await main()
