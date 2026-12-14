import * as fs from 'node:fs'
import * as path from 'node:path'
import { spawn } from 'node:child_process'
import { StringDecoder } from 'node:string_decoder'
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
    // Turn one stdout line into lines for the Progress Display.
    formatLine?(line:string):string[];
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

// Output past this many bytes on one stream kills the harness.
const MAX_OUTPUT = 64 * 1024 * 1024

// Call `each` for every line of a stream as its newline arrives. `end`
// passes on a last line that has none.
function lineSplitter (each:(line:string) => void) {
    // A chunk can end inside a character.
    const decoder = new StringDecoder('utf8')
    let partial:string[] = []
    const flush = () => {
        const line = partial.join('')
        partial = []
        if (line) each(line)
    }
    return {
        write (chunk:Buffer) {
            const [first = '', ...rest] = decoder.write(chunk).split('\n')
            partial.push(first)
            for (const next of rest) {
                flush()
                partial.push(next)
            }
        },
        end () {
            partial.push(decoder.end())
            flush()
        }
    }
}

/**
 * Run the harness without blocking, so several runs can be in flight.
 * Never rejects: a harness that cannot start resolves with `ok: false`.
 * `onLine` hears the adapter's formatted lines while the harness runs.
 */
export function runHarness (
    adapter:HarnessAdapter,
    req:HarnessRequest,
    cwd:string,
    onLine?:(text:string) => void
):Promise<HarnessResult> {
    const args = adapter.buildArgs(req)
    return new Promise(resolve => {
        const stdout:Buffer[] = []
        const stderr:Buffer[] = []
        const done = (ok:boolean) => resolve({
            ok,
            stdout: Buffer.concat(stdout).toString('utf8'),
            stderr: Buffer.concat(stderr).toString('utf8')
        })

        let child
        try {
            child = spawn(adapter.bin, args, {
                cwd,
                stdio: ['ignore', 'pipe', 'pipe']
            })
        } catch {
            // Some failures, such as E2BIG, throw instead of emitting.
            return done(false)
        }

        const lines = onLine && adapter.formatLine ?
            lineSplitter(line => {
                for (const text of adapter.formatLine!(line)) onLine(text)
            }) :
            undefined
        let overflow = false
        const collect = (chunks:Buffer[]) => {
            let size = 0
            return (chunk:Buffer) => {
                size += chunk.length
                if (size <= MAX_OUTPUT) {
                    chunks.push(chunk)
                    if (chunks === stdout) lines?.write(chunk)
                } else {
                    overflow = true
                    child.kill()
                }
            }
        }
        child.stdout.on('data', collect(stdout))
        child.stderr.on('data', collect(stderr))
        // `close` still follows, and reports the failure.
        child.on('error', () => {})
        child.on('close', code => {
            lines?.end()
            done(code === 0 && !overflow)
        })
    })
}
