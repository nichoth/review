import * as fs from 'node:fs'
import * as path from 'node:path'
import { parseSaveArgs, UsageError } from './args.ts'
import { resolve, ResolveError } from './resolve.ts'
import {
    validatePersonas,
    validateResponseContent,
    validateReviewContent,
    validateReviewFile,
    type CodeReviewFile,
    type Finding,
    type Response,
    type ResponseContent,
    type ResponseFile,
    type ResponseMetadata,
    type ReviewFile,
    type SpecReviewFile
} from './schema.ts'
import {
    headCommit,
    now,
    sha256,
    snapshotDirectory
} from './metadata.ts'
import {
    codeStem,
    isSpecPath,
    nextResponseNumber,
    reviewStem,
    specStem,
    writeNumbered,
    writeResponse
} from './files.ts'
import { codeResponse, compareCode } from './response.ts'

class SaveError extends Error {}

/**
 * `review save <file> [harness] -m <model> [--effort <level>]
 *     [--out <dir>]`.
 * Validates an agent's output and writes it as a numbered file. No
 * harness is started and nothing is retried.
 */
export function save (argv:string[]):string {
    let args
    let who
    try {
        args = parseSaveArgs(argv)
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
    if (!hasFindings) {
        // A Response File always goes next to its Review File.
        if (args.out !== undefined) {
            throw new SaveError('--out is only valid when saving a review')
        }
        return saveResponse(input, who)
    }
    return 'code' in input ?
        saveCodeReview(input, who, args.out) :
        saveReview(input, who, args.out)
}

export { SaveError }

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
    who:{ model:string, harness:string, effort:string|null },
    out:string|undefined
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
    const outDir = path.resolve(out ?? specDir)
    const review:ReviewFile = {
        spec: path.relative(outDir, specPath),
        specSha256: sha256(specBytes),
        ...who,
        commit: headCommit(specDir),
        createdAt: now(),
        summary: input['summary'] as string,
        findings: input['findings'] as ReviewFile['findings']
    }
    const stem = path.join(outDir, path.basename(specStem(specPath)))
    return writeReview(review, stem)
}

function saveCodeReview (
    input:Record<string, unknown>,
    who:{ model:string, harness:string, effort:string|null },
    out:string|undefined
):string {
    let problems = validateReviewContent(input)
    if (!problems.length) {
        problems = validatePersonas(input['findings'] as Finding[])
    }
    if (problems.length) {
        throw new SaveError(`invalid review:\n${problems.join('\n')}`)
    }
    if (typeof input['code'] !== 'string' || !input['code']) {
        throw new SaveError('code must be a non-empty string')
    }
    const codePath = path.resolve(input['code'])
    const outDir = path.resolve(out ?? '.scratch')
    const isDir = isDirectory(codePath)
    if (!isDir && isSpecPath(codePath)) {
        throw new SaveError(`code is a spec: ${input['code']}`)
    }
    const codeSha256 = hashCode(codePath, isDir, outDir)
    // The Spec the Code was checked against.
    let against:{ spec:string, specSha256:string }|undefined
    if ('spec' in input) {
        if (typeof input['spec'] !== 'string' || !input['spec']) {
            throw new SaveError('spec must be a non-empty string')
        }
        const specPath = path.resolve(input['spec'])
        against = {
            spec: path.relative(outDir, specPath),
            specSha256: sha256(readFile(specPath, 'spec'))
        }
    }
    const review:ReviewFile = {
        code: path.relative(outDir, codePath) || '.',
        codeSha256,
        ...against,
        ...who,
        commit: headCommit(isDir ? codePath : path.dirname(codePath)),
        createdAt: now(),
        summary: input['summary'] as string,
        findings: input['findings'] as ReviewFile['findings']
    }
    return writeReview(review, codeStem(codePath, outDir))
}

// Check the whole Review File, then write it as the next number.
function writeReview (review:ReviewFile, stem:string):string {
    const problems = validateReviewFile(review)
    if (problems.length) {
        throw new SaveError(`invalid review:\n${problems.join('\n')}`)
    }
    const outDir = path.dirname(stem)
    try {
        fs.mkdirSync(outDir, { recursive: true })
    } catch {
        throw new SaveError(`cannot create output directory: ${outDir}`)
    }
    return writeNumbered(stem, render(review))
}

function isDirectory (p:string):boolean {
    return !!fs.statSync(p, { throwIfNoEntry: false })?.isDirectory()
}

/**
 * `codeSha256` as `review` records it: the hash of a file's bytes, or the
 * digest of a directory.
 */
function hashCode (
    codePath:string,
    isDir:boolean,
    outDir:string
):string|null {
    if (!isDir) return sha256(readFile(codePath, 'code'))
    let snapshot
    try {
        snapshot = snapshotDirectory(codePath, outDir)
    } catch {
        throw new SaveError(`cannot read code: ${codePath}`)
    }
    if (snapshot.fileCount === 0) {
        throw new SaveError(`no files to review in: ${codePath}`)
    }
    return snapshot.sha256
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
        input,
        review.findings.map(f => f.id)
    )
    if (problems.length) {
        throw new SaveError(`invalid response:\n${problems.join('\n')}`)
    }
    const reviewDir = path.dirname(reviewPath)
    const meta = {
        review: path.basename(reviewPath),
        ...who
    }
    const content = { responses: input['responses'] as Response[] }
    const response = review.code === undefined ?
        specResponse(reviewDir, review, meta, content) :
        answerCode(reviewDir, review, meta, content)
    const stem = reviewStem(reviewPath)

    return writeResponse(stem, render(response), nextResponseNumber(stem))
}

type SavedMeta = Omit<ResponseMetadata, 'commit'|'createdAt'>

function specChanged (
    reviewDir:string,
    spec:string,
    hash:string|undefined
):boolean {
    const bytes = readFile(path.resolve(reviewDir, spec), 'spec')
    return sha256(bytes) !== hash
}

function specResponse (
    reviewDir:string,
    review:SpecReviewFile,
    { review: name, ...who }:SavedMeta,
    { responses }:ResponseContent
):ResponseFile {
    return {
        spec: review.spec,
        review: name,
        ...who,
        commit: headCommit(
            path.dirname(path.resolve(reviewDir, review.spec))),
        createdAt: now(),
        specChanged: specChanged(reviewDir, review.spec, review.specSha256),
        responses
    }
}

function answerCode (
    reviewDir:string,
    review:CodeReviewFile,
    meta:SavedMeta,
    content:ResponseContent
):ResponseFile {
    const codePath = path.resolve(reviewDir, review.code)
    let compared
    try {
        compared = compareCode(codePath, reviewDir, review.codeSha256)
    } catch {
        throw new SaveError(`cannot read code: ${review.code}`)
    }
    const { isDir, codeChanged } = compared
    return codeResponse(review, {
        ...meta,
        commit: headCommit(isDir ? codePath : path.dirname(codePath)),
        createdAt: now()
    }, {
        codeChanged,
        specChanged: review.spec === undefined ?
            undefined :
            specChanged(reviewDir, review.spec, review.specSha256)
    }, content)
}
