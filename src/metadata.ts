import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'

export function sha256 (bytes:Uint8Array):string {
    return createHash('sha256').update(bytes).digest('hex')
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
