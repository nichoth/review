import { test } from 'node:test'
import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { installFakeHarness } from './helpers/fake-harness.ts'
import { REVIEW_BIN, runBin, tempDir } from './helpers/run.ts'

const CONTENT = {
    summary: 'The spec is thin.',
    findings: [{
        id: 'F-001',
        title: 'No error handling',
        severity: 'high',
        description: 'Failure paths are not described.',
        evidence: ['auth.md:3'],
        recommendation: 'Describe failures.'
    }]
}

test('an OpenAI model ID with no harness runs through codex', () => {
    const { harness, run, review } = setup()
    const res = run(['auth.md', '-m', 'gpt-5'])
    assert.equal(res.status, 0, res.stderr)
    assert.equal(harness.calls().length, 1)
    assert.equal(review().harness, 'codex')
    assert.equal(review().model, 'gpt-5')
})

test('codex gets the model, a read-only sandbox and the schema', () => {
    const { harness, run } = setup()
    assert.equal(run(['auth.md', '-m', 'gpt-5']).status, 0)
    const call = harness.calls()[0]!
    assert.equal(after(call, '--model'), 'gpt-5')
    assert.equal(after(call, '--sandbox'), 'read-only')
    assert.ok(call.includes('--output-schema'))
})

test('--effort on the codex ladder reaches the harness', () => {
    const { harness, run, review } = setup()
    const res = run(['auth.md', 'codex', '-m', 'gpt-5', '--effort', 'high'])
    assert.equal(res.status, 0, res.stderr)
    const call = harness.calls()[0]!
    assert.ok(call.some(a => a.includes('high')))
    assert.equal(review().effort, 'high')
})

test('an effort level off the codex ladder fails without a spawn', () => {
    const { dir, harness, run } = setup()
    const res = run(['auth.md', 'codex', '-m', 'gpt-5', '--effort', 'max'])
    assert.notEqual(res.status, 0)
    assert.equal(harness.calls().length, 0)
    assert.deepEqual(fs.readdirSync(dir).filter(f => f.includes('review')),
        [])
})

test('codex -m opus passes opus as written', () => {
    const { harness, run, review } = setup()
    const res = run(['auth.md', 'codex', '-m', 'opus'])
    assert.equal(res.status, 0, res.stderr)
    assert.equal(after(harness.calls()[0]!, '--model'), 'opus')
    assert.equal(review().model, 'opus')
})

test('no codex on PATH fails without a spawn', () => {
    const { dir, harness } = setup()
    const empty = fs.mkdtempSync(path.join(dir, 'empty-'))
    const res = runBin(REVIEW_BIN, ['auth.md', '-m', 'gpt-5'], {
        cwd: dir,
        pathDirs: [empty],
        isolate: true
    })
    assert.notEqual(res.status, 0)
    assert.equal(harness.calls().length, 0)
    assert.ok(!fs.existsSync(path.join(dir, 'auth.review-1.json')))
})

function setup () {
    const dir = tempDir()
    fs.writeFileSync(path.join(dir, 'auth.md'), '# Auth\n')
    const harness = installFakeHarness(dir, 'codex', {
        outputs: [JSON.stringify(CONTENT)]
    })
    const run = (args:string[]) => runBin(
        REVIEW_BIN, args, { cwd: dir, pathDirs: [harness.dir] })
    const review = () => JSON.parse(
        fs.readFileSync(path.join(dir, 'auth.review-1.json'), 'utf8'))
    return { dir, harness, run, review }
}

const after = (call:string[], flag:string) => call[call.indexOf(flag) + 1]
