// The review directory, which `review` and `review save` both write.
import * as fs from 'node:fs'
import * as path from 'node:path'
import { codeStem, isSpecPath, specStem } from './files.ts'
import {
    headCommit,
    now,
    sha256,
    snapshotDirectory
} from './metadata.ts'
import { merge, numbered } from './panel.ts'
import {
    validateReviewFile,
    type PersonaAnswer,
    type ReviewFile
} from './schema.ts'

export class TargetError extends Error {}

export interface Target {
    path:string;
    isSpec:boolean;
    // Where a commit is read from.
    dir:string;
    // The Target folder, which holds its review directories.
    folder:string;
    // Null for a directory outside a git repo.
    hash:string|null;
    // The Spec a Code Target is checked against.
    against?:{ path:string, sha256:string };
}

function isDirectory (file:string):boolean {
    return !!fs.statSync(file, { throwIfNoEntry: false })?.isDirectory()
}

export function isSpecTarget (targetPath:string):boolean {
    return !isDirectory(targetPath) && isSpecPath(targetPath)
}

/**
 * Read and hash a Target, and the Spec given with it. `file`, `spec` and
 * `out` are as the user wrote them.
 */
export function readTarget (
    file:string,
    { spec, out }:{ spec?:string, out?:string }
):Target {
    const targetPath = path.resolve(file)
    let isDir = false
    let isSpec = false
    let outDir = ''
    let hash:string|null = null
    let empty = false
    try {
        isDir = isDirectory(targetPath)
        isSpec = isSpecTarget(targetPath)
        outDir = path.resolve(
            out ?? (isSpec ? path.dirname(targetPath) : '.scratch'))
        if (isDir) {
            const snapshot = snapshotDirectory(targetPath, outDir)
            empty = snapshot.fileCount === 0
            hash = snapshot.sha256
        } else {
            hash = sha256(fs.readFileSync(targetPath))
        }
    } catch {
        throw new TargetError(
            `cannot read ${isSpec ? 'spec' : 'code'}: ${file}`)
    }
    if (empty) throw new TargetError(`no files to review in: ${file}`)
    let against:Target['against']
    if (spec !== undefined) {
        if (isSpec) {
            throw new TargetError('--spec is only valid with a code target')
        }
        const specPath = path.resolve(spec)
        try {
            against = {
                path: specPath,
                sha256: sha256(fs.readFileSync(specPath))
            }
        } catch {
            throw new TargetError(`cannot read spec: ${spec}`)
        }
    }
    return {
        path: targetPath,
        isSpec,
        dir: isDir ? targetPath : path.dirname(targetPath),
        folder: isSpec ?
            path.join(outDir, path.basename(specStem(targetPath))) :
            codeStem(targetPath, outDir),
        hash,
        against
    }
}

/**
 * What the Persona files and the Review File of one run share.
 */
export function runMeta (
    target:Target,
    who:{ model:string, harness:string, effort:string|null }
) {
    return {
        model: who.model,
        harness: who.harness,
        effort: who.effort,
        commit: headCommit(target.dir),
        createdAt: now()
    }
}

export type RunMeta = ReturnType<typeof runMeta>

// Never replaces a file.
function writeJson (file:string, value:object):void {
    fs.writeFileSync(
        file, JSON.stringify(value, null, 4) + '\n', { flag: 'wx' })
}

export function writePersonaFile (
    reviewDir:string,
    meta:RunMeta,
    answer:PersonaAnswer
):void {
    const { persona, verdict, summary } = answer
    writeJson(path.join(reviewDir, `${persona}.json`), {
        persona,
        ...meta,
        verdict,
        summary,
        findings: numbered(answer)
    })
}

/**
 * Write `review.json` from the three answers, given in Persona order.
 * Call it last, so a directory that has it holds a complete review.
 * Returns the problems that stopped it being written, if any.
 */
export function writeReviewFile (
    reviewDir:string,
    target:Target,
    meta:RunMeta,
    answers:PersonaAnswer[]
):string[] {
    const relative = path.relative(reviewDir, target.path)
    const { against } = target
    const reviewed = target.isSpec ?
        { spec: relative, specSha256: target.hash! } :
        {
            code: relative,
            codeSha256: target.hash,
            ...(against && {
                spec: path.relative(reviewDir, against.path),
                specSha256: against.sha256
            })
        }
    const review:ReviewFile = { ...reviewed, ...meta, ...merge(answers) }
    const problems = validateReviewFile(review)
    if (!problems.length) {
        writeJson(path.join(reviewDir, 'review.json'), review)
    }
    return problems
}
