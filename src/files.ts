import * as fs from 'node:fs'
import * as path from 'node:path'

function escapeRegExp (s:string):string {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Path of a spec without its extension, e.g. `docs/auth.md` -> `docs/auth`.
 */
export function specStem (specPath:string):string {
    const ext = path.extname(specPath)
    return ext ? specPath.slice(0, -ext.length) : specPath
}

const SPEC_EXTENSIONS = ['.md', '.markdown', '.txt']

/**
 * A markdown or text file is a Spec. Any other Target is Code.
 */
export function isSpecPath (targetPath:string):boolean {
    const ext = path.extname(targetPath).toLowerCase()
    return SPEC_EXTENSIONS.includes(ext)
}

/**
 * Stem of a code review in `outDir`. The extension is kept, e.g.
 * `src/run.ts` -> `<outDir>/run.ts`.
 */
export function codeStem (codePath:string, outDir:string):string {
    return path.join(outDir, path.basename(codePath))
}

/**
 * One more than the highest `<stem>.review-<n>.json` in the directory.
 */
export function nextReviewNumber (stem:string):number {
    const dir = path.dirname(stem)
    const base = path.basename(stem)
    const re = new RegExp(`^${escapeRegExp(base)}\\.review-(\\d+)\\.json$`)
    let max = 0
    for (const name of fs.readdirSync(dir)) {
        const m = re.exec(name)
        if (m) max = Math.max(max, Number(m[1]))
    }
    return max + 1
}

/**
 * Write `<stem>.review-<n>.json` without ever overwriting a file.
 * The create is exclusive, and if the name is taken the next number is
 * tried, starting from `start`. `render` gets the number that won, so
 * the content can name it.
 * Returns the path written.
 */
export function writeNumbered (
    stem:string,
    render:(n:number) => string,
    start:number = nextReviewNumber(stem)
):string {
    for (let n = start; ; n++) {
        const file = `${stem}.review-${n}.json`
        try {
            fs.writeFileSync(file, render(n), { flag: 'wx' })
            return file
        } catch (err) {
            if ((err as NodeJS.ErrnoException).code === 'EEXIST') continue
            throw err
        }
    }
}

/**
 * Keep raw output that failed validation as `<stem>.review-<n>.failed.log`,
 * using the number the review would have had. The create is exclusive; if
 * the name is taken the next number is tried.
 * Returns the path written.
 */
export function writeFailedLog (
    stem:string,
    raw:string,
    start:number
):string {
    for (let n = start; ; n++) {
        const file = `${stem}.review-${n}.failed.log`
        try {
            fs.writeFileSync(file, raw, { flag: 'wx' })
            return file
        } catch (err) {
            if ((err as NodeJS.ErrnoException).code === 'EEXIST') continue
            throw err
        }
    }
}

/**
 * Review path without its `.json` extension, the stem that response
 * files hang off: `docs/auth.review-1.json` -> `docs/auth.review-1`.
 */
export function reviewStem (reviewPath:string):string {
    return reviewPath.replace(/\.json$/, '')
}

/**
 * One more than the highest `<review stem>.response-<m>.json`.
 */
export function nextResponseNumber (stem:string):number {
    const dir = path.dirname(stem)
    const base = path.basename(stem)
    const re = new RegExp(
        `^${escapeRegExp(base)}\\.response-(\\d+)\\.json$`)
    let max = 0
    for (const name of fs.readdirSync(dir)) {
        const m = re.exec(name)
        if (m) max = Math.max(max, Number(m[1]))
    }
    return max + 1
}

function writeExclusive (
    name:(n:number) => string,
    render:(n:number) => string,
    start:number
):string {
    for (let n = start; ; n++) {
        const file = name(n)
        try {
            fs.writeFileSync(file, render(n), { flag: 'wx' })
            return file
        } catch (err) {
            if ((err as NodeJS.ErrnoException).code === 'EEXIST') continue
            throw err
        }
    }
}

/**
 * Write `<review stem>.response-<m>.json`, never overwriting.
 */
export function writeResponse (
    stem:string,
    render:(m:number) => string,
    start:number
):string {
    return writeExclusive(m => `${stem}.response-${m}.json`, render, start)
}

/**
 * Keep raw output as `<review stem>.response-<m>.failed.log`.
 */
export function writeResponseFailedLog (
    stem:string,
    raw:string,
    start:number
):string {
    return writeExclusive(
        m => `${stem}.response-${m}.failed.log`, () => raw, start)
}
