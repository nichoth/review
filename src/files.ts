import * as fs from 'node:fs'
import * as path from 'node:path'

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

// The name of a review directory in a Target folder.
export const REVIEW_DIR_NAME = /^review_(\d+)$/

/**
 * Create `review_<NN>` in a Target folder, one past the highest there.
 * The create is exclusive, and if the name is taken the next number is
 * tried, so two runs never share a review directory.
 * Returns its path.
 */
export function createReviewDir (folder:string):string {
    fs.mkdirSync(folder, { recursive: true })
    let max = 0
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
        const m = entry.isDirectory() && REVIEW_DIR_NAME.exec(entry.name)
        if (m) max = Math.max(max, Number(m[1]))
    }
    for (let n = max + 1; ; n++) {
        const dir = path.join(folder, `review_${String(n).padStart(2, '0')}`)
        try {
            fs.mkdirSync(dir)
            return dir
        } catch (err) {
            if ((err as NodeJS.ErrnoException).code === 'EEXIST') continue
            throw err
        }
    }
}

/**
 * Remove a review directory that nothing was written in, and the Target
 * folder if that leaves it empty. Anything with contents stays.
 */
export function removeIfEmpty (reviewDir:string):void {
    try {
        fs.rmdirSync(reviewDir)
        fs.rmdirSync(path.dirname(reviewDir))
    } catch {
        // Not empty. This also runs on exit, where nothing may throw.
    }
}

/**
 * One more than the highest `response_<m>.json` in a review directory.
 */
export function nextResponseNumber (reviewDir:string):number {
    let max = 0
    for (const name of fs.readdirSync(reviewDir)) {
        const m = /^response_(\d+)\.json$/.exec(name)
        if (m) max = Math.max(max, Number(m[1]))
    }
    return max + 1
}

function writeExclusive (
    name:(n:number) => string,
    content:string,
    start:number
):string {
    for (let n = start; ; n++) {
        const file = name(n)
        try {
            fs.writeFileSync(file, content, { flag: 'wx' })
            return file
        } catch (err) {
            if ((err as NodeJS.ErrnoException).code === 'EEXIST') continue
            throw err
        }
    }
}

function responsePath (reviewDir:string, m:number, ext:string):string {
    const name = `response_${String(m).padStart(2, '0')}${ext}`
    return path.join(reviewDir, name)
}

/**
 * Write `response_<MM>.json` into a review directory, never overwriting.
 */
export function writeResponse (
    reviewDir:string,
    content:string,
    start:number
):string {
    return writeExclusive(
        m => responsePath(reviewDir, m, '.json'), content, start)
}

/**
 * Keep raw output as `response_<MM>.failed.log` in a review directory.
 */
export function writeResponseFailedLog (
    reviewDir:string,
    raw:string,
    start:number
):string {
    return writeExclusive(
        m => responsePath(reviewDir, m, '.failed.log'), raw, start)
}
