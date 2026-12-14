import { test } from 'node:test'
import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { pathToFileURL } from 'node:url'
import { answerOf, envelope } from './helpers/answers.ts'
import {
    installFakeHarness,
    type FakeHarnessOptions
} from './helpers/fake-harness.ts'
import { REVIEW_BIN, runBin, tempDir } from './helpers/run.ts'

const answer = (persona:string) => [envelope(answerOf(persona))]

const GOOD = {
    auditor: answer('auditor'),
    adversary: answer('adversary'),
    pragmatist: answer('pragmatist')
}

// Run `review` with a preload that records, as the process exits, how many
// signal listeners were left behind.
function listenersAfter (opts:FakeHarnessOptions) {
    const dir = tempDir()
    fs.writeFileSync(path.join(dir, 'run.ts'), 'export const one = 1\n')
    const harness = installFakeHarness(dir, 'claude', opts)
    const counts = path.join(dir, 'listeners.json')
    const preload = path.join(dir, 'preload.mjs')
    fs.writeFileSync(preload, `
import * as fs from 'node:fs'
process.on('exit', () => {
    fs.writeFileSync(${JSON.stringify(counts)}, JSON.stringify({
        SIGINT: process.listenerCount('SIGINT'),
        SIGTERM: process.listenerCount('SIGTERM')
    }))
})
`)
    const res = runBin(`--import=${pathToFileURL(preload).href}`, [
        REVIEW_BIN, 'run.ts', '-m', 'claude-opus-5-5'
    ], { cwd: dir, pathDirs: [harness.dir] })
    return {
        status: res.status,
        stderr: res.stderr,
        left: JSON.parse(fs.readFileSync(counts, 'utf8'))
    }
}

test('a finished review leaves no signal listener behind', () => {
    const res = listenersAfter({ personas: GOOD })
    assert.equal(res.status, 0, res.stderr)
    assert.deepEqual(res.left, { SIGINT: 0, SIGTERM: 0 })
})

test('a failed review leaves no signal listener behind', () => {
    const res = listenersAfter(
        { personas: GOOD, failing: 'adversary', exitCode: 1 })
    assert.equal(res.status, 1, res.stderr)
    assert.deepEqual(res.left, { SIGINT: 0, SIGTERM: 0 })
})
