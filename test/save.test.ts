import { test } from 'node:test'
import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { installFakeHarness } from './helpers/fake-harness.ts'
import { REVIEW_BIN, runBin, tempDir } from './helpers/run.ts'

const SPEC_TEXT = '# Auth\n\nSome spec text.\n'
const sha = (s:string) => createHash('sha256').update(s).digest('hex')

const finding = (id:string) => ({
    id,
    title: 't',
    severity: 'high',
    description: 'd',
    evidence: [],
    recommendation: 'r'
})

const answer = (id:string, extra:object = {}) => ({
    id,
    verdict: 'confirmed',
    reasoning: 'because',
    evidence: [],
    action: 'fix it',
    ...extra
})

const reviewFileJson = () => ({
    spec: 'auth.md',
    specSha256: sha(SPEC_TEXT),
    model: 'claude-opus-5-5',
    harness: 'claude',
    effort: null,
    commit: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    summary: 's',
    findings: [finding('F-001'), finding('F-002')]
})

function setup () {
    const dir = tempDir()
    fs.mkdirSync(path.join(dir, 'docs'))
    fs.mkdirSync(path.join(dir, 'tmp'))
    const spec = path.join(dir, 'docs', 'auth.md')
    fs.writeFileSync(spec, SPEC_TEXT)
    const harness = installFakeHarness(dir, 'claude', { outputs: ['{}'] })
    const run = (args:string[]) => runBin(
        REVIEW_BIN, ['save', ...args], { cwd: dir, pathDirs: [harness.dir] })
    // Write the agent's temp file, outside the docs directory.
    const temp = (content:unknown, name = 'out.json') => {
        const file = path.join(dir, 'tmp', name)
        fs.writeFileSync(file, typeof content === 'string' ?
            content :
            JSON.stringify(content))
        return file
    }
    const list = () => fs.readdirSync(path.join(dir, 'docs')).sort()
    const read = (name:string) => JSON.parse(
        fs.readFileSync(path.join(dir, 'docs', name), 'utf8'))
    return { dir, spec, harness, run, temp, list, read }
}

const MODEL = ['-m', 'claude-opus-5-5']

test('a temp file with findings is saved as the next review', () => {
    const { run, temp, list, read } = setup()
    const out = temp({
        spec: 'docs/auth.md',
        summary: 'sum',
        findings: [finding('F-001')]
    })
    const first = run([out, ...MODEL])
    assert.equal(first.status, 0, first.stderr)
    const second = run([out, ...MODEL])
    assert.equal(second.status, 0, second.stderr)
    assert.deepEqual(list(),
        ['auth.md', 'auth.review-1.json', 'auth.review-2.json'])
    const file = read('auth.review-2.json')
    assert.equal(file.spec, 'auth.md')
    assert.equal(file.specSha256, sha(SPEC_TEXT))
    assert.equal(file.summary, 'sum')
    assert.equal(file.findings[0].id, 'F-001')
})

test('a temp file with responses is saved next to its review', () => {
    const { dir, run, temp, list, read } = setup()
    fs.writeFileSync(path.join(dir, 'docs', 'auth.review-1.json'),
        JSON.stringify(reviewFileJson()))
    const out = temp({
        review: 'docs/auth.review-1.json',
        responses: [answer('F-001'), answer('F-002', { verdict: 'rejected' })]
    })
    const first = run([out, ...MODEL])
    assert.equal(first.status, 0, first.stderr)
    const second = run([out, ...MODEL])
    assert.equal(second.status, 0, second.stderr)
    assert.deepEqual(list(), [
        'auth.md',
        'auth.review-1.json',
        'auth.review-1.response-1.json',
        'auth.review-1.response-2.json'
    ])
    const file = read('auth.review-1.response-2.json')
    assert.equal(file.review, 'auth.review-1.json')
    assert.equal(file.spec, 'auth.md')
    assert.equal(file.specChanged, false)
    assert.equal(file.responses.length, 2)
})

test('specChanged is true when the spec was edited after the review', () => {
    const { dir, spec, run, temp, read } = setup()
    fs.writeFileSync(path.join(dir, 'docs', 'auth.review-1.json'),
        JSON.stringify(reviewFileJson()))
    fs.writeFileSync(spec, SPEC_TEXT + 'edited\n')
    const out = temp({
        review: 'docs/auth.review-1.json',
        responses: [answer('F-001'), answer('F-002')]
    })
    const res = run([out, ...MODEL])
    assert.equal(res.status, 0, res.stderr)
    assert.equal(read('auth.review-1.response-1.json').specChanged, true)
})

test('paths resolve from the working directory, not the temp file', () => {
    const { dir, run, temp, read } = setup()
    const out = temp({
        spec: path.join(dir, 'docs', 'auth.md'),
        summary: 's',
        findings: [finding('F-001')]
    })
    const res = run([out, ...MODEL])
    assert.equal(res.status, 0, res.stderr)
    assert.equal(read('auth.review-1.json').spec, 'auth.md')
})

test('model, harness, effort and computed metadata are recorded', () => {
    const { dir, run, temp, read } = setup()
    execFileSync('git', ['init', '-q'], { cwd: dir })
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t',
        'commit', '-q', '--allow-empty', '-m', 'init'], { cwd: dir })
    const head = execFileSync('git', ['rev-parse', 'HEAD'],
        { cwd: dir, encoding: 'utf8' }).trim()
    const out = temp({
        spec: 'docs/auth.md', summary: 's', findings: [finding('F-001')]
    })
    const res = run([out, 'claude', '-m', 'opus', '--effort', 'high'])
    assert.equal(res.status, 0, res.stderr)
    const file = read('auth.review-1.json')
    assert.equal(file.model, 'claude-opus-5-5')
    assert.equal(file.harness, 'claude')
    assert.equal(file.effort, 'high')
    assert.equal(file.commit, head)
    assert.equal(file.specSha256, sha(SPEC_TEXT))
    assert.ok(!Number.isNaN(Date.parse(file.createdAt)))
})

test('effort is null when not given', () => {
    const { run, temp, read } = setup()
    const out = temp({
        spec: 'docs/auth.md', summary: 's', findings: [finding('F-001')]
    })
    assert.equal(run([out, ...MODEL]).status, 0)
    assert.equal(read('auth.review-1.json').effort, null)
})

const BAD_RESPONSES:[string, () => object[]][] = [
    ['skipped', () => [answer('F-001')]],
    ['duplicated', () => [answer('F-001'), answer('F-001'), answer('F-002')]],
    ['invented', () => [answer('F-001'), answer('F-002'), answer('F-009')]]
]

for (const [name, make] of BAD_RESPONSES) {
    test(`a response with a ${name} finding id writes nothing`, () => {
        const { dir, run, temp, list } = setup()
        fs.writeFileSync(path.join(dir, 'docs', 'auth.review-1.json'),
            JSON.stringify(reviewFileJson()))
        const before = list()
        const out = temp({
            review: 'docs/auth.review-1.json',
            responses: make()
        })
        const res = run([out, ...MODEL])
        assert.notEqual(res.status, 0)
        assert.deepEqual(list(), before)
    })
}

const BAD_INPUTS:[string, unknown][] = [
    ['invalid JSON', '{ nope'],
    ['neither array', { spec: 'docs/auth.md', summary: 's' }],
    ['both arrays', {
        spec: 'docs/auth.md',
        review: 'docs/auth.review-1.json',
        summary: 's',
        findings: [finding('F-001')],
        responses: []
    }],
    ['a malformed finding', {
        spec: 'docs/auth.md',
        summary: 's',
        findings: [{ ...finding('F-001'), severity: 'urgent' }]
    }],
    ['a missing spec', {
        spec: 'docs/gone.md', summary: 's', findings: [finding('F-001')]
    }]
]

for (const [name, content] of BAD_INPUTS) {
    test(`${name} exits non-zero and writes nothing`, () => {
        const { harness, run, temp, list } = setup()
        const before = list()
        const res = run([temp(content), ...MODEL])
        assert.notEqual(res.status, 0)
        assert.deepEqual(list(), before)
        assert.deepEqual(harness.calls(), [])
    })
}

test('no harness is spawned and the temp file is left as it was', () => {
    const { harness, run, temp } = setup()
    const out = temp({
        spec: 'docs/auth.md', summary: 's', findings: [finding('F-001')]
    })
    const before = fs.readFileSync(out)
    const res = run([out, 'claude', ...MODEL])
    assert.equal(res.status, 0, res.stderr)
    assert.deepEqual(harness.calls(), [])
    assert.deepEqual(fs.readFileSync(out), before)
})

test('save requires a model even with reviewer config', () => {
    const { dir, run, temp, harness, list } = setup()
    fs.mkdirSync(path.join(dir, '.git'))
    fs.writeFileSync(path.join(dir, '.review.json'), JSON.stringify({
        reviewer: { model: 'claude-opus-5-5' }
    }))
    const out = temp({
        spec: 'docs/auth.md', summary: 's', findings: [finding('F-001')]
    })
    const res = run([out])
    assert.notEqual(res.status, 0)
    assert.match(res.stderr, /missing -m <model>/)
    assert.deepEqual(harness.calls(), [])
    assert.deepEqual(list(), ['auth.md'])
})
