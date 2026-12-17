import * as fs from 'node:fs'
import * as path from 'node:path'
import { parseFrontMatter } from './front-matter.ts'

// Everything the tool writes goes under this folder of the cwd.
export const REVIEW_ROOT = path.join('.scratch', 'review')

/**
 * The folders a directory digest leaves out: the Review Root under the
 * cwd, and the Review Folder when it is somewhere else.
 */
export function digestSkips (folder?:string):string[] {
    const root = path.resolve(REVIEW_ROOT)
    return folder ? [root, path.resolve(folder)] : [root]
}

/**
 * The Review Folder for a path: `out` when given, else the path's base
 * name, extension kept, in the Review Root. Relative to the cwd.
 */
export function reviewFolder (input:string, out:string|undefined):string {
    if (out !== undefined) return path.resolve(out)
    return path.resolve(REVIEW_ROOT, path.basename(path.resolve(input)))
}

/**
 * The input a folder's `response.md` answers, as an absolute path, or
 * undefined when the folder has no `response.md` with an `input`.
 */
export function responseOwner (folder:string):string|undefined {
    let text:string
    try {
        text = fs.readFileSync(path.join(folder, 'response.md'), 'utf8')
    } catch {
        return undefined
    }
    const input = parseFrontMatter(text)?.['input']
    return typeof input === 'string' ? path.resolve(folder, input) : undefined
}

// The lock file of a run, holding its pid.
const LOCK = '.running'

// How long a lock with no readable pid counts as one being written.
const YOUNG_LOCK_MS = 5000

export class FolderError extends Error {}

function isAlive (pid:number):boolean {
    try {
        process.kill(pid, 0)
        return true
    } catch (err) {
        return (err as NodeJS.ErrnoException).code === 'EPERM'
    }
}

function takeLock (folder:string, what:string):void {
    const lock = path.join(folder, LOCK)
    for (let tries = 0; tries < 5; tries++) {
        try {
            fs.writeFileSync(lock, `${process.pid}\n`, { flag: 'wx' })
            return
        } catch (err) {
            if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err
        }
        let pid = NaN
        let young = false
        try {
            pid = Number(fs.readFileSync(lock, 'utf8').trim())
            young = Date.now() - fs.statSync(lock).mtimeMs < YOUNG_LOCK_MS
        } catch {
            // Removed since the write failed. Try again.
            continue
        }
        const valid = Number.isInteger(pid) && pid > 0
        // The file is created before its pid is written, so an empty or
        // partial one that is new belongs to a run that is starting.
        if (!valid && young) {
            throw new FolderError(
                `a ${what} is already starting in ` +
                path.relative(process.cwd(), folder))
        }
        if (valid && isAlive(pid)) {
            throw new FolderError(
                `a ${what} is already running ` +
                `(pid ${pid}) in ${path.relative(process.cwd(), folder)}`)
        }
        // Left by a crashed run.
        fs.rmSync(lock, { force: true })
    }
    throw new FolderError(
        `cannot lock ${path.relative(process.cwd(), folder)}`)
}

/**
 * Hold the lock of a folder without emptying it, creating the folder if
 * needed. For a run that adds to a Review Folder, such as a response.
 * Throws a `FolderError` when another run holds it. Release it with
 * `releaseFolder`.
 */
export function lockFolder (folder:string):void {
    fs.mkdirSync(folder, { recursive: true })
    try {
        takeLock(folder, 'run on that folder')
    } catch (err) {
        // A folder made only for the lock does not stay.
        try {
            fs.rmdirSync(folder)
        } catch {
            // Not empty.
        }
        throw err
    }
}

/**
 * The paths the files of a folder say they belong to: the `target` of a
 * review file and the `input` of a response, as absolute paths.
 */
function owners (folder:string):string[] {
    const found:string[] = []
    for (const name of fs.readdirSync(folder)) {
        if (!name.endsWith('.md')) continue
        let fields
        try {
            fields = parseFrontMatter(
                fs.readFileSync(path.join(folder, name), 'utf8'))
        } catch {
            continue
        }
        for (const key of ['target', 'input']) {
            const value = fields?.[key]
            if (typeof value === 'string') {
                found.push(path.resolve(folder, value))
            }
        }
    }
    return found
}

/**
 * The Targets that the files of a folder say they review, as absolute
 * paths. Empty when the folder is not a Review Folder.
 */
export function reviewTargets (folder:string):string[] {
    let names:string[]
    try {
        names = fs.readdirSync(folder)
    } catch {
        return []
    }
    const found:string[] = []
    for (const name of names) {
        if (!name.endsWith('.md')) continue
        const target = targetOf(path.join(folder, name))
        if (target !== undefined) found.push(target)
    }
    return found
}

/**
 * The Target a markdown file's front matter names, as an absolute path,
 * or undefined when it has none.
 */
export function targetOf (file:string):string|undefined {
    try {
        const target =
            parseFrontMatter(fs.readFileSync(file, 'utf8'))?.['target']
        return typeof target === 'string' ?
            path.resolve(path.dirname(file), target) :
            undefined
    } catch {
        return undefined
    }
}

/**
 * Remove an earlier review from a claimed folder, keeping the lock and
 * the entries named in `keep`. Call it when a run is about to write.
 */
export function clearFolder (folder:string, keep:Set<string> = new Set()):void {
    for (const entry of fs.readdirSync(folder)) {
        if (entry === LOCK || keep.has(entry)) continue
        fs.rmSync(path.join(folder, entry), { recursive: true })
    }
}

/**
 * Take a Review Folder for a run on `target`: create it, hold its lock,
 * and check that it is free to write. It empties nothing; see
 * `clearFolder`. Throws a
 * `FolderError` when another run holds it, or when it belongs to a
 * different Target. The lock is released by `releaseFolder`.
 */
export function claimFolder (
    folder:string,
    target:string,
    // How the user names another place to write.
    elsewhere = '-o <folder>'
):void {
    const name = path.relative(process.cwd(), folder) || folder
    // Emptying a folder that holds the Target or the cwd would delete
    // what is being reviewed.
    const holds = (kept:string) => {
        const rel = path.relative(folder, kept)
        return rel === '' || !(rel === '..' ||
            rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel))
    }
    if (holds(target) || holds(process.cwd())) {
        throw new FolderError(
            `${name} holds the Target or the current directory; ` +
            'use -o <folder> to name a folder of its own')
    }
    fs.mkdirSync(folder, { recursive: true })
    takeLock(folder, 'review of that Target')
    try {
        const found = owners(folder)
        const real = (p:string) => {
            try {
                return fs.realpathSync(p)
            } catch {
                return p
            }
        }
        if (found.length && !found.some(o => real(o) === real(target))) {
            throw new FolderError(
                `${name} holds a review of a different Target; ` +
                `use ${elsewhere} to write somewhere else`)
        }
        // Emptying a folder of files the tool did not write would lose
        // them. Failed logs and the lock are the tool's own.
        const mine = (entry:string) =>
            entry === LOCK || entry.endsWith('.failed.log')
        if (!found.length && !fs.readdirSync(folder).every(mine)) {
            throw new FolderError(
                `${name} is not empty and holds no review; ` +
                `use ${elsewhere} to write somewhere else`)
        }
    } catch (err) {
        releaseFolder(folder)
        throw err
    }
}

/**
 * Release the lock of a Review Folder, and remove the folder if that
 * leaves it empty. Never throws, as it runs on exit.
 */
export function releaseFolder (folder:string):void {
    try {
        const lock = path.join(folder, LOCK)
        const pid = Number(fs.readFileSync(lock, 'utf8').trim())
        if (pid === process.pid) fs.rmSync(lock)
        fs.rmdirSync(folder)
    } catch {
        // Not ours, or not empty.
    }
}
