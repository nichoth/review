import * as fs from 'node:fs'
import * as path from 'node:path'
import { spawnSync } from 'node:child_process'
import { claude } from './claude.ts'
import { pi } from './pi.ts'
import { codex } from './codex.ts'

export interface HarnessRequest {
    model:string;
    prompt:string;
    effort:string|null;
    schema:object;
}

export interface HarnessAdapter {
    name:string;
    // Executable name looked up on PATH.
    bin:string;
    buildArgs(req:HarnessRequest):string[];
    // Turn the harness's stdout into the model's JSON, or undefined.
    parseOutput(stdout:string):unknown;
}

const adapters:Record<string, HarnessAdapter> = { claude, codex, pi }

export function adapterNames ():string[] {
    return Object.keys(adapters)
}

export function getAdapter (name:string):HarnessAdapter|undefined {
    return Object.hasOwn(adapters, name) ? adapters[name] : undefined
}

export function isOnPath (bin:string):boolean {
    const dirs = (process.env['PATH'] ?? '').split(path.delimiter)
    return dirs.filter(Boolean).some(dir => {
        try {
            fs.accessSync(path.join(dir, bin), fs.constants.X_OK)
            return true
        } catch {
            return false
        }
    })
}

export interface HarnessResult {
    ok:boolean;
    stdout:string;
    stderr:string;
}

export function runHarness (
    adapter:HarnessAdapter,
    req:HarnessRequest,
    cwd:string
):HarnessResult {
    const res = spawnSync(adapter.bin, adapter.buildArgs(req), {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        maxBuffer: 64 * 1024 * 1024
    })
    return {
        ok: res.status === 0,
        stdout: res.stdout ?? '',
        stderr: res.stderr ?? ''
    }
}
