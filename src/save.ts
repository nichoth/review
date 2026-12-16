import * as fs from 'node:fs'
import * as path from 'node:path'
import { parseSaveArgs, UsageError } from './args.ts'
import { resolve, ResolveError } from './resolve.ts'
import {
    PERSONAS,
    validatePersonaAnswer,
    validateResponseContent,
    validateReviewFile,
    type CodeReviewFile,
    type Persona,
    type PersonaAnswer,
    type Response,
    type ResponseContent,
    type ResponseFile,
    type ResponseMetadata,
    type ReviewFile,
    type SpecReviewFile
} from './schema.ts'
import { headCommit, now, sha256 } from './metadata.ts'
import { nextResponseNumber, writeResponse } from './files.ts'
import { claimFolder, FolderError, releaseFolder } from './review-folder.ts'
import {
    readTarget,
    runMeta,
    TargetError,
    writePersonaFile,
    writeReviewFile
} from './review-directory.ts'
import {
    codeResponse,
    compareCode,
    specResponse
} from './response.ts'

class SaveError extends Error {}

type Who = { model:string, harness:string, effort:string|null }

/**
 * `review save <auditor> <adversary> <pragmatist> [harness]
 *     --target <path> [--spec <path>] -m <model> [--effort <level>]
 *     [--out <dir>]` for a panel, or
 * `review save <response> [harness] --review <review dir> -m <model>
 *     [--effort <level>]` for a response.
 * Validates an agent's output and writes it as `review` or `respond`
 * would. No harness is started and nothing is retried. Returns the path
 * of the review directory or the Response File.
 */
export function save (argv:string[]):string {
    let args
    let who:Who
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
    return args.review === undefined ?
        savePanel(args, who) :
        saveResponse(args.files[0]!, args.review, who)
}

export { SaveError }

function readFile (p:string, what:string):Buffer {
    try {
        return fs.readFileSync(p)
    } catch {
        throw new SaveError(`cannot read ${what}: ${p}`)
    }
}

function readJson (file:string):unknown {
    const text = readFile(path.resolve(file), 'file').toString('utf8')
    try {
        return JSON.parse(text)
    } catch {
        throw new SaveError(`not valid JSON: ${file}`)
    }
}

/**
 * The three Persona answers, in Persona order, from files given in any
 * order. Every problem of every file is reported together.
 */
function readAnswers (files:string[]):PersonaAnswer[] {
    const problems:string[] = []
    const answers = new Map<Persona, PersonaAnswer>()
    const claimed = new Set<Persona>()
    for (const file of files) {
        let input:unknown
        try {
            input = readJson(file)
        } catch (err) {
            if (!(err instanceof SaveError)) throw err
            problems.push(err.message)
            continue
        }
        const found = validatePersonaAnswer(input)
        problems.push(...found.map(problem => `${file}: ${problem}`))
        const persona = PERSONAS.find(p =>
            p === (input as { persona?:unknown }|null)?.persona)
        if (!persona) continue
        if (claimed.has(persona)) {
            problems.push(`${file}: the ${persona} is given twice`)
        }
        claimed.add(persona)
        if (!found.length) answers.set(persona, input as PersonaAnswer)
    }
    for (const persona of PERSONAS) {
        if (!claimed.has(persona)) problems.push(`no file is the ${persona}`)
    }
    if (problems.length) {
        throw new SaveError(`invalid panel:\n${problems.join('\n')}`)
    }
    return PERSONAS.map(persona => answers.get(persona)!)
}

function savePanel (
    args:{ files:string[], target?:string, spec?:string, out?:string },
    who:Who
):string {
    let target
    try {
        target = readTarget(args.target!, args)
    } catch (err) {
        if (err instanceof TargetError) throw new SaveError(err.message)
        throw err
    }
    const answers = readAnswers(args.files)
    const meta = runMeta(target, who)
    const reviewDir = target.folder
    try {
        claimFolder(reviewDir, target.path)
    } catch (err) {
        if (err instanceof FolderError) throw new SaveError(err.message)
        throw new SaveError(
            `cannot create a review folder in: ${reviewDir}`)
    }
    try {
        for (const answer of answers) {
            writePersonaFile(reviewDir, target, meta, answer)
        }
        const problems =
            writeReviewFile(reviewDir, target, meta, answers)
        if (problems.length) {
            throw new SaveError(`invalid review:\n${problems.join('\n')}`)
        }
    } catch (err) {
        // All or nothing: take back what was written.
        for (const entry of fs.readdirSync(reviewDir)) {
            if (entry !== '.running') {
                fs.rmSync(path.join(reviewDir, entry), { force: true })
            }
        }
        throw err
    } finally {
        releaseFolder(reviewDir)
    }
    return reviewDir
}

function saveResponse (file:string, dir:string, who:Who):string {
    const input = readJson(file)
    const reviewDir = path.resolve(dir)
    const reviewPath = path.join(reviewDir, 'review.json')
    const text = readFile(reviewPath, 'review').toString('utf8')
    let review:ReviewFile
    try {
        review = JSON.parse(text)
    } catch {
        throw new SaveError(`not a valid review file: ${reviewPath}`)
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
    const { responses } = input as { responses:Response[] }
    const content = { responses }
    const response = review.code === undefined ?
        answerSpec(reviewDir, review, who, content) :
        answerCode(reviewDir, review, who, content)
    return writeResponse(
        reviewDir,
        JSON.stringify(response, null, 4) + '\n',
        nextResponseNumber(reviewDir))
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

function answerSpec (
    reviewDir:string,
    review:SpecReviewFile,
    who:SavedMeta,
    content:ResponseContent
):ResponseFile {
    return specResponse(review, {
        ...who,
        commit: headCommit(
            path.dirname(path.resolve(reviewDir, review.spec))),
        createdAt: now()
    }, specChanged(reviewDir, review.spec, review.specSha256), content)
}

function answerCode (
    reviewDir:string,
    review:CodeReviewFile,
    who:SavedMeta,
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
        ...who,
        commit: headCommit(isDir ? codePath : path.dirname(codePath)),
        createdAt: now()
    }, {
        codeChanged,
        specChanged: review.spec === undefined ?
            undefined :
            specChanged(reviewDir, review.spec, review.specSha256)
    }, content)
}
