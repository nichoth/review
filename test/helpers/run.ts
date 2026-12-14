import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)), '..', '..')

export const REVIEW_BIN = path.join(root, 'dist', 'cli', 'review.js')
export const RESPOND_BIN = path.join(root, 'dist', 'cli', 'respond.js')
export const REVIEWRESPOND_BIN =
    path.join(root, 'dist', 'cli', 'reviewrespond.js')

export function tempDir ():string {
    return fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'review-')))
}

export interface RunResult {
    status:number|null;
    stdout:string;
    stderr:string;
}

export interface EnvOptions {
    pathDirs?:string[];
    isolate?:boolean;
}

// The environment of a child, with `pathDirs` first on the search path.
export function childEnv (opts:EnvOptions):NodeJS.ProcessEnv {
    const base = opts.isolate ? '' : (process.env['PATH'] ?? '')
    const searchPath = [...(opts.pathDirs ?? []), base]
        .filter(Boolean).join(path.delimiter)
    return { ...process.env, PATH: searchPath }
}

/**
 * Run a built bin as a child process.
 * `pathDirs` go first on the search path, ahead of the real one unless
 * `isolate` is set.
 */
export function runBin (
    bin:string,
    args:string[],
    opts:{ cwd:string }&EnvOptions
):RunResult {
    const res = spawnSync(process.execPath, [bin, ...args], {
        cwd: opts.cwd,
        env: childEnv(opts),
        encoding: 'utf8'
    })
    return {
        status: res.status,
        stdout: res.stdout ?? '',
        stderr: res.stderr ?? ''
    }
}
