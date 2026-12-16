import { test } from 'node:test'
import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { installFakeHarness } from './helpers/fake-harness.ts'
import { streamJson } from './helpers/stream-json.ts'
import { answerOf, envelope, found } from './helpers/answers.ts'
import { REVIEW_BIN, runBin, tempDir } from './helpers/run.ts'

const adversary = (extra:object = {}, finding:object = {}) => answerOf(
    'adversary', { findings: [found(finding)], ...extra })

const VALID = envelope(adversary())
// Each bad answer breaks a different field, so the errors differ.
const BAD_SEVERITY = envelope(adversary({}, { severity: 'high' }))
const BAD_EVIDENCE = envelope(adversary({}, { evidence: 'nope' }))

// review.json is a bridge for the old `respond`, until ticket 08.
const PANEL_FILES = [
    'README.md', 'adversary.md', 'auditor.md', 'pragmatist.md', 'review.json'
]

// What is left when the Adversary alone gives no valid answer.
const PARTIAL_FILES = [
    'adversary.failed.log', 'auditor.md', 'pragmatist.md'
]

// `outputs` are the Adversary's answers. The others are valid at once.
function setup (outputs:string[]) {
    const dir = tempDir()
    fs.mkdirSync(path.join(dir, 'docs'))
    fs.writeFileSync(path.join(dir, 'docs', 'auth.md'), '# Auth\n')
    const harness = installFakeHarness(dir, 'claude', {
        personas: {
            auditor: [envelope(answerOf('auditor'))],
            adversary: outputs,
            pragmatist: [envelope(answerOf('pragmatist'))]
        }
    })
    const run = () => runBin(
        REVIEW_BIN,
        ['docs/auth.md', 'claude', '-m', 'claude-opus-5-5'],
        { cwd: dir, pathDirs: [harness.dir] })
    const folder = path.join(dir, '.scratch', 'review', 'auth.md')
    const reviewDir = () => folder
    // What the first run left in its Review Folder.
    const list = () => fs.readdirSync(reviewDir()).sort()
    // The prompts each Persona was given, in the order of its calls.
    const prompts = (persona = 'Adversary') => harness.calls()
        .map(call => call[call.indexOf('-p') + 1]!)
        .filter(p => p.split('\n').includes(`# Persona: ${persona}`))
    const others = () => [
        prompts('Auditor').length, prompts('Pragmatist').length]
    return { folder, reviewDir, run, list, prompts, others }
}

test('one invalid answer then a valid one writes the review', () => {
    const { run, list, prompts, others } = setup([BAD_SEVERITY, VALID])
    assert.equal(run().status, 0)
    assert.equal(prompts().length, 2)
    assert.deepEqual(others(), [1, 1])
    assert.deepEqual(list(), PANEL_FILES)
})

test('two invalid answers then a valid one writes the review', () => {
    const { run, list, prompts, others } =
        setup([BAD_SEVERITY, BAD_EVIDENCE, VALID])
    assert.equal(run().status, 0)
    assert.equal(prompts().length, 3)
    assert.deepEqual(others(), [1, 1])
    assert.deepEqual(list(), PANEL_FILES)
})

test('each retry gets the previous attempt errors', () => {
    const { run, prompts } = setup([BAD_SEVERITY, BAD_EVIDENCE, VALID])
    assert.equal(run().status, 0)
    const [first, second, third] = prompts()
    assert.ok(!first!.includes('findings[0].severity'))
    assert.ok(second!.includes('findings[0].severity'))
    assert.ok(third!.includes('findings[0].evidence'))
    // Errors of attempt 1 are not carried into attempt 3.
    assert.ok(!third!.includes('findings[0].severity'))
})

test('a failing Persona leaves its failed log and no review', () => {
    const { run, list, reviewDir, prompts, others } = setup([BAD_SEVERITY])
    const res = run()
    assert.notEqual(res.status, 0)
    assert.equal(prompts().length, 3)
    assert.deepEqual(others(), [1, 1])
    assert.deepEqual(list(), PARTIAL_FILES)
    const log = fs.readFileSync(
        path.join(reviewDir(), 'adversary.failed.log'), 'utf8')
    assert.equal(log, BAD_SEVERITY)
    assert.ok(res.stderr.includes(path.join('.scratch', 'review', 'auth.md')))
})

test('the run after a failed one replaces its files', () => {
    const { reviewDir, run, list } = setup([BAD_SEVERITY])
    assert.notEqual(run().status, 0)
    fs.writeFileSync(path.join(reviewDir(), 'stray.txt'), 'old')
    assert.notEqual(run().status, 0)
    assert.deepEqual(list(), PARTIAL_FILES)
})

test('an invalid streamed answer is retried until a valid one', () => {
    const { run, list, prompts } = setup([
        streamJson(adversary({}, { severity: 'high' })),
        streamJson(adversary())
    ])
    const res = run()
    assert.equal(res.status, 0, res.stderr)
    assert.equal(prompts().length, 2)
    assert.ok(prompts()[1]!.includes('findings[0].severity'))
    assert.deepEqual(list(), PANEL_FILES)
})

// Each breaks one thing, named by the problem the retry must carry.
const WRONG:[string, object][] = [
    ['persona', adversary({ persona: 'auditor' })],
    ['persona', adversary({ persona: 'Adversary' })],
    ['verdict', adversary({ verdict: 'maybe' })],
    ['summary', adversary({ summary: null })],
    ['findings', adversary({ findings: 'none' })],
    ['findings[0]', adversary({ findings: ['x'] })],
    ['findings[0].severity', adversary({}, { severity: 'medium' })],
    ['findings[0].file', adversary({}, { file: 3 })],
    ['findings[0].line', adversary({}, { line: 1.5 })],
    ['findings[0].line', adversary({}, { line: '12' })],
    ['findings[0].title', adversary({}, { title: undefined })],
    ['findings[0].detail', adversary({}, { detail: 7 })],
    ['findings[0].fix', adversary({}, { fix: undefined })],
    ['findings[0].evidence', adversary({}, { evidence: undefined })]
]

for (const [field, bad] of WRONG) {
    test(`a bad ${field} is retried: ${JSON.stringify(bad)}`, () => {
        const { run, prompts, others } = setup([envelope(bad), VALID])
        const res = run()
        assert.equal(res.status, 0, res.stderr)
        const [first, second] = prompts()
        assert.equal(prompts().length, 2)
        assert.deepEqual(others(), [1, 1])
        // The retry's prompt is the first one plus the problem.
        assert.ok(second!.startsWith(first!))
        assert.ok(second!.slice(first!.length).includes(field), second)
    })
}

test('null file, line and fix, and no evidence, are accepted', () => {
    const bare = adversary({}, {
        file: null, line: null, fix: null, evidence: []
    })
    const { reviewDir, run, prompts } = setup([envelope(bare)])
    const res = run()
    assert.equal(res.status, 0, res.stderr)
    assert.equal(prompts().length, 1)
    const { findings } = JSON.parse(fs.readFileSync(
        path.join(reviewDir(), 'review.json'), 'utf8'))
    const [{ file, line, fix, evidence }] = findings
    assert.deepEqual(
        { file, line, fix, evidence },
        { file: null, line: null, fix: null, evidence: [] })
})
