import { test } from 'node:test'
import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { installFakeHarness } from './helpers/fake-harness.ts'
import { REVIEW_BIN, runBin, tempDir } from './helpers/run.ts'

const finding = (extra:object) => ({
    id: 'F-001',
    title: 't',
    severity: 'high',
    description: 'd',
    evidence: [],
    recommendation: 'r',
    ...extra
})

const wrap = (content:object) => JSON.stringify({ structured_output: content })

const VALID = wrap({ summary: 's', findings: [finding({})] })
// Each bad answer breaks a different field, so the errors differ.
const BAD_SEVERITY = wrap({
    summary: 's',
    findings: [finding({ severity: 'catastrophic' })]
})
const BAD_EVIDENCE = wrap({
    summary: 's',
    findings: [finding({ evidence: 'nope' })]
})

function setup (outputs:string[]) {
    const dir = tempDir()
    fs.mkdirSync(path.join(dir, 'docs'))
    fs.writeFileSync(path.join(dir, 'docs', 'auth.md'), '# Auth\n')
    const harness = installFakeHarness(dir, 'claude', { outputs })
    const run = () => runBin(
        REVIEW_BIN,
        ['docs/auth.md', 'claude', '-m', 'claude-opus-5-5'],
        { cwd: dir, pathDirs: [harness.dir] })
    const list = () => fs.readdirSync(path.join(dir, 'docs')).sort()
    return { dir, harness, run, list }
}

const prompt = (call:string[]) => call[call.indexOf('-p') + 1]!

test('one invalid answer then a valid one writes the review', () => {
    const { harness, run, list } = setup([BAD_SEVERITY, VALID])
    assert.equal(run().status, 0)
    assert.equal(harness.calls().length, 2)
    assert.deepEqual(list(), ['auth.md', 'auth.review-1.json'])
})

test('two invalid answers then a valid one writes the review', () => {
    const { harness, run, list } = setup([BAD_SEVERITY, BAD_EVIDENCE, VALID])
    assert.equal(run().status, 0)
    assert.equal(harness.calls().length, 3)
    assert.deepEqual(list(), ['auth.md', 'auth.review-1.json'])
})

test('each retry gets the previous attempt errors', () => {
    const { harness, run } = setup([BAD_SEVERITY, BAD_EVIDENCE, VALID])
    assert.equal(run().status, 0)
    const [first, second, third] = harness.calls().map(prompt)
    assert.ok(!first!.includes('findings[0].severity'))
    assert.ok(second!.includes('findings[0].severity'))
    assert.ok(third!.includes('findings[0].evidence'))
    // Errors of attempt 1 are not carried into attempt 3.
    assert.ok(!third!.includes('findings[0].severity'))
})

test('three invalid answers keep the raw output in a failed log', () => {
    const { dir, harness, run, list } = setup([BAD_SEVERITY])
    const res = run()
    assert.notEqual(res.status, 0)
    assert.equal(harness.calls().length, 3)
    assert.deepEqual(list(), ['auth.md', 'auth.review-1.failed.log'])
    const log = fs.readFileSync(
        path.join(dir, 'docs', 'auth.review-1.failed.log'), 'utf8')
    assert.ok(log.includes('catastrophic'))
})

test('the failed log uses the number the review would have had', () => {
    const { dir, run, list } = setup([BAD_SEVERITY])
    fs.writeFileSync(path.join(dir, 'docs', 'auth.review-1.json'), '{}')
    assert.notEqual(run().status, 0)
    assert.deepEqual(list(), [
        'auth.md', 'auth.review-1.json', 'auth.review-2.failed.log'
    ])
})
