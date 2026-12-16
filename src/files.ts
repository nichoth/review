import * as fs from 'node:fs'
import * as path from 'node:path'

const SPEC_EXTENSIONS = ['.md', '.markdown', '.txt']

/**
 * A markdown or text file is a Spec. Any other Target is Code.
 */
export function isSpecPath (targetPath:string):boolean {
    const ext = path.extname(targetPath).toLowerCase()
    return SPEC_EXTENSIONS.includes(ext)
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
