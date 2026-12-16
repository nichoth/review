import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as path from 'node:path'

export function sha256 (bytes:Uint8Array):string {
    return createHash('sha256').update(bytes).digest('hex')
}

function isInside (parent:string, child:string):boolean {
    const rel = path.relative(parent, child)
    return rel !== '' && rel !== '..' &&
        !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel)
}

// Resolve links in the part of a path that exists.
function realPath (file:string):string {
    const full = path.resolve(file)
    try {
        return fs.realpathSync(full)
    } catch {
        const parent = path.dirname(full)
        if (parent === full) return full
        return path.join(realPath(parent), path.basename(full))
    }
}

function walk (dir:string):string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        if (entry.name === '.git') return []
        if (!entry.isDirectory()) return [entry.name]
        return walk(path.join(dir, entry.name))
            .map(file => path.join(entry.name, file))
    })
}

/**
 * Files git knows about under `dir` (tracked, plus untracked and not
 * ignored), or null when `dir` is not in a git work tree.
 */
function gitFiles (dir:string):string[]|null {
    let out:string
    try {
        out = execFileSync('git', [
            '-C', dir, 'ls-files', '-z',
            '--cached', '--others', '--exclude-standard'
        ], {
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
            maxBuffer: 256 * 1024 * 1024
        })
    } catch {
        return null
    }
    // A path with a merge conflict is listed once per stage.
    return [...new Set(out.split('\0').filter(Boolean))]
}

/**
 * Hash of one listed path, or null when there is nothing to hash: a
 * tracked file that was deleted, or a submodule that is not checked out.
 */
function entrySha256 (file:string, wanted:Wanted):string|null {
    const stat = fs.lstatSync(file, { throwIfNoEntry: false })
    if (!stat) return null
    // Like git, hash where a link points rather than what is there.
    if (stat.isSymbolicLink()) return sha256(Buffer.from(fs.readlinkSync(file)))
    if (stat.isFile()) return sha256(fs.readFileSync(file))
    // git lists a submodule or nested repo as one directory.
    if (!fs.existsSync(path.join(file, '.git'))) return null
    return gitDigest(file, gitFiles(file) ?? [], wanted).sha256
}

// Whether the digest includes the file at an absolute path.
type Wanted = (file:string) => boolean

function gitDigest (
    root:string,
    files:string[],
    wanted:Wanted
):{ fileCount:number, sha256:string } {
    const listed = files.filter(file => wanted(path.join(root, file)))
    const lines = listed.sort().flatMap(file => {
        const hash = entrySha256(path.join(root, file), wanted)
        return hash === null ? [] : [`${file}\0${hash}\n`]
    })
    return {
        fileCount: lines.length,
        sha256: sha256(Buffer.from(lines.join('')))
    }
}

export interface DirectorySnapshot {
    fileCount:number;
    // Null outside a git repo.
    sha256:string|null;
}

/**
 * The files to review under `dir` and a digest of their paths and
 * contents. So that writing a review does not change the digest, files
 * under any of the `skip` folders (the Review Root and the output
 * folder) are left out when they are inside `dir`.
 */
export function snapshotDirectory (
    dir:string,
    skip:string[]
):DirectorySnapshot {
    const root = realPath(dir)
    const skipping = skip.map(realPath).filter(s => isInside(root, s))
    const wanted:Wanted = full =>
        !skipping.some(s => full === s || isInside(s, full))

    const known = gitFiles(root)
    if (known) return gitDigest(root, known, wanted)
    const found = walk(root).filter(file => wanted(path.join(root, file)))
    return { fileCount: found.length, sha256: null }
}

/**
 * HEAD commit of the repo containing `dir`, or null outside a git repo.
 */
export function headCommit (dir:string):string|null {
    try {
        const out = execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], {
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore']
        })
        return out.trim() || null
    } catch {
        return null
    }
}

export function now ():string {
    return new Date().toISOString()
}
