import * as path from 'node:path'

const SPEC_EXTENSIONS = ['.md', '.markdown', '.txt']

/**
 * A markdown or text file is a Spec. Any other Target is Code.
 */
export function isSpecPath (targetPath:string):boolean {
    const ext = path.extname(targetPath).toLowerCase()
    return SPEC_EXTENSIONS.includes(ext)
}
