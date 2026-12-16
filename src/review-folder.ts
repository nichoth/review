import * as fs from 'node:fs'
import * as path from 'node:path'
import { parseFrontMatter } from './front-matter.ts'

// Everything the tool writes goes under this folder of the cwd.
export const REVIEW_ROOT = path.join('.scratch', 'review')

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
