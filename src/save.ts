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
import {
    claimFolder,
    clearFolder,
    FolderError,
    releaseFolder
} from './review-folder.ts'
import {
    readTarget,
    runMeta,
    TargetError,
    writePersonaFile,
    writePersonaFileAt,
    writeReadme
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
 * `review save <answer> [harness] --target <path> [--spec <path>]
 *     -m <model> [--effort <level>] [--file <path>] [--dry-run]` for one
 *     Persona, or
 * `review save <answer> [harness] --response <file> -m <model>
 *     [--effort <level>] [--out <folder>]` for a response.
 * Validates an agent's output and writes it as `review` or `respond`
 * would. No harness is started and nothing is retried. Returns the path
 * of the Review Folder, the Persona file or `response.md`.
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
    if (args.response !== undefined) {
        return saveResponse(args.files[0]!, args.response, args.out, who)
    }
    return args.single ? saveOne(args, who) : savePanel(args, who)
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
    const target = readTargetOf(args)
    const answers = readAnswers(args.files)
    const meta = runMeta(target, who)
    const reviewDir = target.folder
    try {
        claimFolder(reviewDir, target.path)
        clearFolder(reviewDir)
    } catch (err) {
        if (err instanceof FolderError) throw new SaveError(err.message)
        throw new SaveError(
            `cannot create a review folder in: ${reviewDir}`)
    }
    try {
        for (const answer of answers) {
            writePersonaFile(reviewDir, target, meta, answer)
        }
        writeReadme(reviewDir, target, meta, answers)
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

function readTargetOf (
    args:{ target?:string, spec?:string, out?:string }
) {
    try {
        return readTarget(args.target!, args)
    } catch (err) {
        if (err instanceof TargetError) throw new SaveError(err.message)
        throw err
    }
}

// One Persona's answer, validated.
function readAnswer (file:string):PersonaAnswer {
    const input = readJson(file)
    const problems = validatePersonaAnswer(input)
    if (problems.length) {
        throw new SaveError(`invalid answer:\n${
            problems.map(problem => `${file}: ${problem}`).join('\n')}`)
    }
    return input as PersonaAnswer
}

// The names a Persona file may take in a folder, in order.
function * personaNames (persona:Persona):Generator<string> {
    yield `${persona}.md`
    for (let n = 2; ; n++) yield `${persona}-${n}.md`
}

function freeName (folder:string, persona:Persona):string {
    for (const name of personaNames(persona)) {
        if (!fs.existsSync(path.join(folder, name))) {
            return path.join(folder, name)
        }
    }
    throw new Error('unreachable')
}

/**
 * Save one Persona's answer as a Persona file, beside what its folder
 * holds. Never replaces, removes or edits any other file.
 */
function saveOne (
    args:{
        files:string[],
        target?:string,
        spec?:string,
        file?:string,
        dryRun:boolean
    },
    who:Who
):string {
    const answer = readAnswer(args.files[0]!)
    const target = readTargetOf({ target: args.target, spec: args.spec })
    if (args.file !== undefined) {
        const file = path.resolve(args.file)
        if (fs.existsSync(file)) {
            throw new SaveError(`a file is already there: ${args.file}`)
        }
        if (args.dryRun) return file
        try {
            fs.mkdirSync(path.dirname(file), { recursive: true })
            writePersonaFileAt(file, target, runMeta(target, who), answer)
        } catch (err) {
            if ((err as NodeJS.ErrnoException).code === 'EEXIST') {
                throw new SaveError(`a file is already there: ${args.file}`)
            }
            throw new SaveError(`cannot write: ${args.file}`)
        }
        return file
    }
    const folder = target.folder
    // A dry run on a folder that is not there yet has nothing to check.
    if (args.dryRun && !fs.existsSync(folder)) {
        return path.join(folder, `${answer.persona}.md`)
    }
    try {
        claimFolder(folder, target.path, '--file <path>')
    } catch (err) {
        if (err instanceof FolderError) throw new SaveError(err.message)
        throw new SaveError(`cannot create a review folder in: ${folder}`)
    }
    try {
        if (args.dryRun) return freeName(folder, answer.persona)
        const meta = runMeta(target, who)
        for (const name of personaNames(answer.persona)) {
            const file = path.join(folder, name)
            try {
                writePersonaFileAt(file, target, meta, answer)
                return file
            } catch (err) {
                // Taken since the check: move on to the next name.
                if ((err as NodeJS.ErrnoException).code !== 'EEXIST') {
                    throw err
                }
            }
        }
        throw new Error('unreachable')
    } finally {
        releaseFolder(folder)
    }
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
