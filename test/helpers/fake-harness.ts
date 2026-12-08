import * as fs from 'node:fs'
import * as path from 'node:path'

export interface FakeHarnessOptions {
    // Stdout for each successive call. The last entry repeats.
    outputs:string[];
    exitCode?:number;
}

export interface FakeHarness {
    // Directory to put first on PATH.
    dir:string;
    // Argument lists of every call, in order.
    calls():string[][];
}

/**
 * Install an executable named `name` in a new directory under `root`.
 * It records its argv and prints scripted output. A counter file picks
 * which scripted output to print, so a test can return invalid output
 * a set number of times before valid output.
 */
export function installFakeHarness (
    root:string,
    name:string,
    opts:FakeHarnessOptions
):FakeHarness {
    const dir = fs.mkdtempSync(path.join(root, `fake-${name}-`))
    const argvFile = path.join(dir, 'argv.jsonl')
    const counterFile = path.join(dir, 'counter')
    const outputsFile = path.join(dir, 'outputs.json')
    fs.writeFileSync(outputsFile, JSON.stringify(opts.outputs))
    fs.writeFileSync(counterFile, '0')
    const script = `#!${process.execPath}
const fs = require('node:fs')
fs.appendFileSync(${JSON.stringify(argvFile)},
    JSON.stringify(process.argv.slice(2)) + '\\n')
const outputs = JSON.parse(fs.readFileSync(${JSON.stringify(outputsFile)}))
const n = Number(fs.readFileSync(${JSON.stringify(counterFile)}, 'utf8'))
fs.writeFileSync(${JSON.stringify(counterFile)}, String(n + 1))
process.stdout.write(outputs[Math.min(n, outputs.length - 1)])
process.exit(${opts.exitCode ?? 0})
`
    const bin = path.join(dir, name)
    fs.writeFileSync(bin, script, { mode: 0o755 })

    return {
        dir,
        calls () {
            if (!fs.existsSync(argvFile)) return []
            return fs.readFileSync(argvFile, 'utf8')
                .split('\n')
                .filter(Boolean)
                .map(line => JSON.parse(line))
        }
    }
}
