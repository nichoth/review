import * as fs from 'node:fs'
import * as path from 'node:path'
import { parseSaveArgs, UsageError } from './args.ts'
import { resolve, ResolveError } from './resolve.ts'
import { CommandError } from './command.ts'
import {
    PERSONAS,
    validateDocumentResponse,
    validatePersonaAnswer,
    type DocumentResponseContent,
    type Persona,
    type PersonaAnswer
} from './schema.ts'
import { claimFolder, FolderError, releaseFolder } from './review-folder.ts'
import {
    readTarget,
    runMeta,
    TargetError,
    writePersonaFile,
    writeReviewFile
} from './review-directory.ts'
import {
    holdFolder,
    readDocument,
    writeDocumentResponse
} from './respond-run.ts'

class SaveError extends Error {}

type Who = { model:string, harness:string, effort:string|null }

/**
 * `review save <auditor> <adversary> <pragmatist> [harness]
 *     --target <path> [--spec <path>] -m <model> [--effort <level>]
 *     [--out <dir>]` for a panel, or
 * `review save <answer> [harness] --response <file> -m <model>
 *     [--effort <level>] [--out <folder>]` for a response.
 * Validates an agent's output and writes it as `review` or `respond`
 * would. No harness is started and nothing is retried. Returns the path
 * of the Review Folder or `response.md`.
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
    return args.response === undefined ?
        savePanel(args, who) :
        saveResponse(args.files[0]!, args.response, args.out, who)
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

function saveResponse (
    file:string,
    name:string,
    out:string|undefined,
    who:Who
):string {
    const input = readJson(file)
    const problems = validateDocumentResponse(input)
    if (problems.length) {
        throw new SaveError(`invalid response:\n${problems.join('\n')}`)
    }
    let document
    try {
        document = readDocument(name, out)
    } catch (err) {
        if (err instanceof CommandError) throw new SaveError(err.message)
        throw err
    }
    const { responses } = input as DocumentResponseContent
    try {
        holdFolder(document.folder)
    } catch (err) {
        if (err instanceof CommandError) throw new SaveError(err.message)
        throw err
    }
    try {
        return writeDocumentResponse(document, who, responses)
    } finally {
        releaseFolder(document.folder)
    }
}
