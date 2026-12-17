#!/usr/bin/env node
import { parseCommandArgs, UsageError } from '../args.ts'
import { CommandError } from '../command.ts'
import { loadConfig, ConfigError } from '../config.ts'
import * as fs from 'node:fs'
import * as path from 'node:path'
import {
    isReviewFolder,
    readDocument,
    readReview,
    resolveResponder,
    responderSettings,
    runDocumentResponse,
    runResponse
} from '../respond-run.ts'

function fail (message:string):never {
    process.stderr.write(`respond: ${message}\n`)
    return process.exit(1)
}

function isDirectory (name:string):boolean {
    try {
        return fs.statSync(name).isDirectory()
    } catch {
        return false
    }
}

// A `review_<NN>` directory of an earlier version, kept until it is removed.
function isOldReviewDirectory (name:string):boolean {
    return isDirectory(name) && !isReviewFolder(path.resolve(name)) &&
        fs.existsSync(path.join(name, 'review.json'))
}

async function main ():Promise<void> {
    try {
        const args = parseCommandArgs(process.argv.slice(2))
        const config = loadConfig(process.cwd())?.config
        // The order decides which error is reported when several apply.
        const settings = responderSettings(args, config)
        if (isOldReviewDirectory(args.file)) {
            // An old review directory keeps its own behavior.
            if (args.out !== undefined) {
                throw new UsageError('--out needs a review document file')
            }
            const review = readReview(args.file)
            await runResponse(review, resolveResponder(settings))
        } else {
            const doc = readDocument(args.file, args.out)
            await runDocumentResponse(doc, resolveResponder(settings))
        }
    } catch (err) {
        if (err instanceof UsageError || err instanceof ConfigError ||
            err instanceof CommandError) {
            return fail(err.message)
        }
        throw err
    }
}

await main()
