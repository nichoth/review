import { test } from 'node:test'
import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { installFakeHarness } from './helpers/fake-harness.ts'
import { panelOf } from './helpers/answers.ts'
import { REVIEW_BIN, runBin, tempDir } from './helpers/run.ts'
import { frontMatter } from './helpers/front-matter.ts'

test('an OpenAI model ID with no harness runs through codex', () => {
    const { harness, run, review } = setup()
    const res = run(['auth.md', '-m', 'gpt-5'])
    assert.equal(res.status, 0, res.stderr)
    // One run for each Persona.
    assert.equal(harness.calls().length, 3)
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
    assert.ok(!fs.existsSync(path.join(dir, 'auth')))
})

function setup () {
    const dir = tempDir()
    fs.writeFileSync(path.join(dir, 'auth.md'), '# Auth\n')
    const harness = installFakeHarness(dir, 'codex', {
        personas: panelOf()
    })
    const run = (args:string[]) => runBin(
        REVIEW_BIN, args, { cwd: dir, pathDirs: [harness.dir] })
    const review = () => frontMatter(fs.readFileSync(
        path.join(dir, '.scratch', 'review', 'auth.md', 'auditor.md'),
        'utf8'))
    return { dir, harness, run, review }
}

const after = (call:string[], flag:string) => call[call.indexOf(flag) + 1]
