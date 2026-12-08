import * as fs from 'node:fs'
import * as path from 'node:path'
import { parseCommandArgs, UsageError } from './args.ts'
import { resolve, ResolveError } from './resolve.ts'
import {
    validateResponseContent,
    validateReviewContent,
    validateReviewFile,
    type ResponseFile,
    type ReviewFile
} from './schema.ts'
import { headCommit, now, sha256 } from './metadata.ts'
import {
    nextResponseNumber,
    nextReviewNumber,
    reviewStem,
    specStem,
    writeNumbered,
    writeResponse
} from './files.ts'

class SaveError extends Error {}

function isObject (v:unknown):v is Record<string, unknown> {
    return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function readFile (p:string, what:string):Buffer {
    try {
        return fs.readFileSync(p)
    } catch {
        throw new SaveError(`cannot read ${what}: ${p}`)
    }
}

function render (value:unknown):() => string {
    return () => JSON.stringify(value, null, 4) + '\n'
}

function saveReview (
    input:Record<string, unknown>,
    who:{ model:string, harness:string, effort:string|null }
):string {
    const problems = validateReviewContent(input)
    if (problems.length) {
        throw new SaveError(`invalid review:\n${problems.join('\n')}`)
    }
    if (typeof input['spec'] !== 'string' || !input['spec']) {
        throw new SaveError('spec must be a non-empty string')
    }
    const specPath = path.resolve(input['spec'])
    const specBytes = readFile(specPath, 'spec')
    const specDir = path.dirname(specPath)
    const review:ReviewFile = {
        spec: path.basename(specPath),
        specSha256: sha256(specBytes),
        ...who,
        commit: headCommit(specDir),
        createdAt: now(),
        summary: input['summary'] as string,
        findings: input['findings'] as ReviewFile['findings']
    }
    const finalProblems = validateReviewFile(review)
    if (finalProblems.length) {
        throw new SaveError(`invalid review:\n${finalProblems.join('\n')}`)
    }
    return writeNumbered(specStem(specPath), render(review))
}

function saveResponse (
    input:Record<string, unknown>,
    who:{ model:string, harness:string, effort:string|null }
):string {
    if (typeof input['review'] !== 'string' || !input['review']) {
        throw new SaveError('review must be a non-empty string')
    }
    const reviewPath = path.resolve(input['review'])
    let review:ReviewFile
    try {
        review = JSON.parse(readFile(reviewPath, 'review').toString('utf8'))
    } catch (err) {
        if (err instanceof SaveError) throw err
        throw new SaveError(`not a valid review file: ${input['review']}`)
    }
    const reviewProblems = validateReviewFile(review)
    if (reviewProblems.length) {
        throw new SaveError(
            `not a valid review file:\n${reviewProblems.join('\n')}`)
    }
    const problems = validateResponseContent(
        input, review.findings.map(f => f.id))
    if (problems.length) {
        throw new SaveError(`invalid response:\n${problems.join('\n')}`)
    }
    const reviewDir = path.dirname(reviewPath)
    const specBytes = readFile(path.resolve(reviewDir, review.spec), 'spec')
    const response:ResponseFile = {
        spec: review.spec,
        review: path.basename(reviewPath),
        ...who,
        commit: headCommit(reviewDir),
        createdAt: now(),
        specChanged: sha256(specBytes) !== review.specSha256,
        responses: input['responses'] as ResponseFile['responses']
    }
    const stem = reviewStem(reviewPath)
    return writeResponse(stem, render(response), nextResponseNumber(stem))
}

/**
 * `review save <file> [harness] -m <model> [--effort <level>]`.
 * Validates an agent's output and writes it as a numbered file. No
 * harness is started and nothing is retried.
 */
export function save (argv:string[]):string {
    let args
    let who
    try {
        args = parseCommandArgs(argv)
        const resolved = resolve(args)
        who = {
            model: resolved.model,
            harness: resolved.harness,
            effort: resolved.effort
        }
    } catch (err) {
        if (err instanceof UsageError || err instanceof ResolveError) {
            throw new SaveError(err.message)
        }
        throw err
    }
    let input:unknown
    try {
        input = JSON.parse(readFile(path.resolve(args.file), 'file')
            .toString('utf8'))
    } catch (err) {
        if (err instanceof SaveError) throw err
        throw new SaveError(`not valid JSON: ${args.file}`)
    }
    if (!isObject(input)) throw new SaveError('input must be an object')
    const hasFindings = 'findings' in input
    const hasResponses = 'responses' in input
    if (hasFindings === hasResponses) {
        throw new SaveError(
            'input must have exactly one of findings or responses')
    }
    return hasFindings ? saveReview(input, who) : saveResponse(input, who)
}

export { SaveError }
