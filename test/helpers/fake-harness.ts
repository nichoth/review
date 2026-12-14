import * as fs from 'node:fs'
import * as path from 'node:path'

export type Persona = 'auditor'|'adversary'|'pragmatist'

export interface FakeHarnessOptions {
    // Stdout for each successive call. The last entry repeats.
    outputs?:string[];
    // The same, for each Persona. A call belongs to the Persona whose
    // `# Persona: <Name>` marker line is in its prompt.
    personas?:Record<Persona, string[]>;
    // Hold every call until this many have started, and fail the ones
    // that wait too long. Passes only when the calls overlap.
    waitFor?:number;
    // Only these Personas' calls are held by `waitFor`.
    holding?:Persona[];
    exitCode?:number;
    // Printed to stderr on every call.
    stderr?:string;
    // Only this Persona's calls get `exitCode` and `stderr`.
    failing?:Persona;
}

export interface FakeHarness {
    // Directory to put first on PATH.
    dir:string;
    // Argument lists of every call, in order.
    calls():string[][];
    // Working directory of every call, in the same order.
    cwds():string[];
}

/**
 * Install an executable named `name` in a new directory under `root`.
 * It records its argv and cwd and prints scripted output. A counter file
 * picks which scripted output to print, so a test can return invalid
 * output a set number of times before valid output. Each Persona has its
 * own counter, because Persona runs overlap.
 */
export function installFakeHarness (
    root:string,
    name:string,
    opts:FakeHarnessOptions
):FakeHarness {
    const dir = fs.mkdtempSync(path.join(root, `fake-${name}-`))
    const callsFile = path.join(dir, 'calls.jsonl')
    const scriptFile = path.join(dir, 'outputs.json')
    fs.writeFileSync(scriptFile, JSON.stringify({
        outputs: opts.outputs,
        personas: opts.personas
    }))
    const script = `#!${process.execPath}
const fs = require('node:fs')
const argv = process.argv.slice(2)
const calls = ${JSON.stringify(callsFile)}
fs.appendFileSync(calls,
    JSON.stringify({ argv, cwd: process.cwd() }) + '\\n')
const script = JSON.parse(fs.readFileSync(${JSON.stringify(scriptFile)}))
let outputs = script.outputs
let key = 'all'
if (script.personas) {
    const lines = argv.join('\\n').split('\\n')
    key = Object.keys(script.personas).find(p => lines.includes(
        '# Persona: ' + p[0].toUpperCase() + p.slice(1)))
    if (!key) process.exit(97)
    outputs = script.personas[key]
}
const counter = ${JSON.stringify(path.join(dir, 'counter-'))} + key
const n = fs.existsSync(counter) ?
    Number(fs.readFileSync(counter, 'utf8')) :
    0
fs.writeFileSync(counter, String(n + 1))
const started = () => fs.readFileSync(calls, 'utf8').split('\\n').length - 1
// Only a guard against a hang: calls can start seconds apart under load.
const deadline = Date.now() + 30000
const holding = ${JSON.stringify(opts.holding ?? null)}
const held = !holding || holding.includes(key)
const answer = () => {
    if (held && started() < ${opts.waitFor ?? 0}) {
        if (Date.now() > deadline) process.exit(98)
        return setTimeout(answer, 20)
    }
    process.stdout.write(outputs[Math.min(n, outputs.length - 1)])
    const failing = ${JSON.stringify(opts.failing ?? null)}
    if (failing && failing !== key) return
    process.stderr.write(${JSON.stringify(opts.stderr ?? '')})
    process.exitCode = ${opts.exitCode ?? 0}
}
answer()
`
    const bin = path.join(dir, name)
    fs.writeFileSync(bin, script, { mode: 0o755 })

    const records = ():{ argv:string[], cwd:string }[] => {
        if (!fs.existsSync(callsFile)) return []
        return fs.readFileSync(callsFile, 'utf8')
            .split('\n')
            .filter(Boolean)
            .map(line => JSON.parse(line))
    }

    return {
        dir,
        calls: () => records().map(r => r.argv),
        cwds: () => records().map(r => r.cwd)
    }
}
