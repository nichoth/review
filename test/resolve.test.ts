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
const CLAUDE_OUTPUT = JSON.stringify({ structured_output: CONTENT })

function setup () {
    const dir = tempDir()
    fs.mkdirSync(path.join(dir, 'docs'))
    fs.writeFileSync(path.join(dir, 'docs', 'auth.md'), '# Auth\n')
    const harness = installFakeHarness(dir, 'claude', {
        outputs: [CLAUDE_OUTPUT]
    })
    const run = (args:string[]) => runBin(REVIEW_BIN, args, {
        cwd: dir,
        pathDirs: [harness.dir]
    })
    const review = () => JSON.parse(fs.readFileSync(
        path.join(dir, 'docs', 'auth.review-1.json'), 'utf8'))
    return { dir, harness, run, review }
}

const SPEC = 'docs/auth.md'
const modelArg = (call:string[]) => call[call.indexOf('--model') + 1]

test('--model is equivalent to -m', () => {
    const { harness, run } = setup()
    assert.equal(run([SPEC, '--model', 'claude-opus-5-5']).status, 0)
    assert.equal(modelArg(harness.calls()[0]!), 'claude-opus-5-5')
})

test('a missing model exits non-zero before any spawn', () => {
    const { harness, run } = setup()
    assert.notEqual(run([SPEC, 'claude']).status, 0)
    assert.equal(harness.calls().length, 0)
})

for (const [alias, full] of [
    ['opus', 'claude-opus-5-5'],
    ['sonnet', 'claude-sonnet-5-5'],
    ['haiku', 'claude-haiku-5-5'],
    ['fable', 'claude-fable-5-2']
] as const) {
    test(`alias ${alias} expands with no harness`, () => {
        const { harness, run, review } = setup()
        assert.equal(run([SPEC, '-m', alias]).status, 0)
        assert.equal(modelArg(harness.calls()[0]!), full)
        assert.equal(review().model, full)
        assert.equal(review().harness, 'claude')
    })
}

test('an alias also expands with explicit harness claude', () => {
    const { harness, run, review } = setup()
    assert.equal(run([SPEC, 'claude', '-m', 'opus']).status, 0)
    assert.equal(modelArg(harness.calls()[0]!), 'claude-opus-5-5')
    assert.equal(review().model, 'claude-opus-5-5')
})

for (const name of ['Opus', 'claude-opus']) {
    test(`${name} is not expanded`, () => {
        const { harness, run } = setup()
        const res = run([SPEC, 'claude', '-m', name])
        assert.equal(res.status, 0, res.stderr)
        assert.equal(modelArg(harness.calls()[0]!), name)
    })
}

test('a full claude model ID with no harness runs through claude', () => {
    const { harness, run, review } = setup()
    assert.equal(run([SPEC, '-m', 'claude-opus-5-5']).status, 0)
    assert.equal(harness.calls().length, 1)
    assert.equal(review().harness, 'claude')
})

test('an unknown model with no harness fails without a spawn', () => {
    const { dir, harness, run } = setup()
    const res = run([SPEC, '-m', 'mystery-model'])
    assert.notEqual(res.status, 0)
    assert.equal(harness.calls().length, 0)
    assert.deepEqual(fs.readdirSync(path.join(dir, 'docs')), ['auth.md'])
})

test('Opus with no harness is unknown and fails', () => {
    const { harness, run } = setup()
    assert.notEqual(run([SPEC, '-m', 'Opus']).status, 0)
    assert.equal(harness.calls().length, 0)
})

test('--effort on the ladder reaches the harness and is recorded', () => {
    const { harness, run, review } = setup()
    const res = run([SPEC, '-m', 'opus', '--effort', 'high'])
    assert.equal(res.status, 0, res.stderr)
    const [call] = harness.calls()
    assert.equal(call![call!.indexOf('--effort') + 1], 'high')
    assert.equal(review().effort, 'high')
})

test('an effort level off the ladder fails without a spawn', () => {
    const { dir, harness, run } = setup()
    const res = run([SPEC, '-m', 'opus', '--effort', 'turbo'])
    assert.notEqual(res.status, 0)
    assert.equal(harness.calls().length, 0)
    assert.deepEqual(fs.readdirSync(path.join(dir, 'docs')), ['auth.md'])
})

test('without --effort the harness gets no effort flag', () => {
    const { harness, run, review } = setup()
    assert.equal(run([SPEC, '-m', 'opus']).status, 0)
    assert.ok(!harness.calls()[0]!.includes('--effort'))
    assert.equal(review().effort, null)
})
