import { test } from 'node:test'
import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { installFakeHarness } from './helpers/fake-harness.ts'
import { REVIEW_BIN, runBin, tempDir } from './helpers/run.ts'

const RESPOND_BIN = path.join(path.dirname(REVIEW_BIN), 'respond.js')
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

const reviewJson = (extra:object = {}) => ({
    spec: 'auth.md',
    specSha256: sha(SPEC_TEXT),
    model: 'claude-opus-5-5',
    harness: 'claude',
    effort: null,
    commit: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    summary: 's',
    findings: [finding('F-001'), finding('F-002')],
    ...extra
})

const answer = (id:string, extra:object = {}) => ({
    id,
    verdict: 'confirmed',
    reasoning: 'because',
    evidence: [],
    action: 'fix it',
    ...extra
})

const wrap = (responses:object[]) =>
    JSON.stringify({ structured_output: { responses } })

const VALID = wrap([answer('F-001'), answer('F-002', {
    verdict: 'rejected'
})])
// Each bad answer breaks a different thing.
const SKIPS = wrap([answer('F-001')])
const TWICE = wrap([answer('F-001'), answer('F-001'), answer('F-002')])
const UNKNOWN = wrap([answer('F-001'), answer('F-002'), answer('F-009')])

function setup (outputs:string[] = [VALID]) {
    const dir = tempDir()
    fs.mkdirSync(path.join(dir, 'docs'))
    const spec = path.join(dir, 'docs', 'auth.md')
    fs.writeFileSync(spec, SPEC_TEXT)
    const review = path.join(dir, 'docs', 'auth.review-1.json')
    fs.writeFileSync(review, JSON.stringify(reviewJson(), null, 4))
    const harness = installFakeHarness(dir, 'claude', { outputs })
    const run = (args:string[]) => runBin(RESPOND_BIN, args, {
        cwd: dir, pathDirs: [harness.dir]
    })
    const list = () => fs.readdirSync(path.join(dir, 'docs')).sort()
    const read = (name:string) => JSON.parse(
        fs.readFileSync(path.join(dir, 'docs', name), 'utf8'))
    return { dir, spec, review, harness, run, list, read }
}

const ARGS = ['docs/auth.review-1.json', 'claude', '-m', 'claude-opus-5-5']

test('writes a Response File with one verdict per finding', () => {
    const { run, read } = setup()
    const res = run(ARGS)
    assert.equal(res.status, 0, res.stderr)
    const file = read('auth.review-1.response-1.json')
    assert.deepEqual(file.responses.map((r:{ id:string }) => r.id),
        ['F-001', 'F-002'])
    assert.equal(file.responses[1].verdict, 'rejected')
})

test('a second run writes response-2', () => {
    const { run, list } = setup()
    assert.equal(run(ARGS).status, 0)
    assert.equal(run(ARGS).status, 0)
    assert.deepEqual(list(), [
        'auth.md',
        'auth.review-1.json',
        'auth.review-1.response-1.json',
        'auth.review-1.response-2.json'
    ])
})

test('responses to different reviews are numbered independently', () => {
    const { dir, run, list } = setup()
    fs.writeFileSync(path.join(dir, 'docs', 'auth.review-2.json'),
        JSON.stringify(reviewJson()))
    assert.equal(run(ARGS).status, 0)
    assert.equal(run(ARGS).status, 0)
    assert.equal(run(['docs/auth.review-2.json', 'claude',
        '-m', 'claude-opus-5-5']).status, 0)
    assert.deepEqual(list().filter(n => n.includes('response')), [
        'auth.review-1.response-1.json',
        'auth.review-1.response-2.json',
        'auth.review-2.response-1.json'
    ])
})

test('records metadata with paths relative to the file', () => {
    const { dir, run, read } = setup()
    execFileSync('git', ['init', '-q'], { cwd: dir })
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t',
        'commit', '-q', '--allow-empty', '-m', 'x'], { cwd: dir })
    const head = execFileSync('git', ['rev-parse', 'HEAD'],
        { cwd: dir, encoding: 'utf8' }).trim()
    assert.equal(run([...ARGS, '--effort', 'high']).status, 0)
    const file = read('auth.review-1.response-1.json')
    assert.equal(file.spec, 'auth.md')
    assert.equal(file.review, 'auth.review-1.json')
    assert.equal(file.model, 'claude-opus-5-5')
    assert.equal(file.harness, 'claude')
    assert.equal(file.effort, 'high')
    assert.equal(file.commit, head)
    assert.ok(!Number.isNaN(Date.parse(file.createdAt)))
})

test('effort and commit are null when absent', () => {
    const { run, read } = setup()
    assert.equal(run(ARGS).status, 0)
    const file = read('auth.review-1.response-1.json')
    assert.equal(file.effort, null)
    assert.equal(file.commit, null)
})

for (const [name, bad] of [
    ['skips a finding', SKIPS],
    ['answers one twice', TWICE],
    ['answers an unknown id', UNKNOWN]
] as const) {
    test(`output that ${name} is retried then fails with a log`, () => {
        const { dir, harness, run, list } = setup([bad])
        const res = run(ARGS)
        assert.notEqual(res.status, 0)
        assert.equal(harness.calls().length, 3)
        assert.deepEqual(list(), [
            'auth.md',
            'auth.review-1.json',
            'auth.review-1.response-1.failed.log'
        ])
        const log = fs.readFileSync(path.join(
            dir, 'docs', 'auth.review-1.response-1.failed.log'), 'utf8')
        assert.equal(log, bad)
    })
}

test('an invalid answer then a valid one succeeds', () => {
    const { harness, run, list } = setup([SKIPS, VALID])
    assert.equal(run(ARGS).status, 0)
    assert.equal(harness.calls().length, 2)
    assert.ok(list().includes('auth.review-1.response-1.json'))
})

test('specChanged is false when the spec is unchanged', () => {
    const { run, read } = setup()
    const res = run(ARGS)
    assert.equal(res.status, 0)
    assert.equal(read('auth.review-1.response-1.json').specChanged, false)
})

test('an edited spec warns on stderr and sets specChanged', () => {
    const { spec, run, read } = setup()
    fs.appendFileSync(spec, 'more\n')
    const res = run(ARGS)
    assert.equal(res.status, 0, res.stderr)
    assert.ok(res.stderr.length > 0)
    assert.equal(read('auth.review-1.response-1.json').specChanged, true)
})

test('bad inputs exit non-zero before any spawn', () => {
    const cases:[string, (s:ReturnType<typeof setup>) => string[]][] = [
        ['missing review', () => ['docs/nope.review-1.json']],
        ['not json', s => {
            fs.writeFileSync(s.review, 'not json')
            return ['docs/auth.review-1.json']
        }],
        ['not a review file', s => {
            fs.writeFileSync(s.review, JSON.stringify({ spec: 'auth.md' }))
            return ['docs/auth.review-1.json']
        }],
        ['missing spec', s => {
            fs.rmSync(s.spec)
            return ['docs/auth.review-1.json']
        }]
    ]
    for (const [name, prep] of cases) {
        const s = setup()
        const first = prep(s)
        const res = s.run([...first, 'claude', '-m', 'claude-opus-5-5'])
        assert.notEqual(res.status, 0, name)
        assert.equal(s.harness.calls().length, 0, name)
        assert.ok(!s.list().some(n => n.includes('response')), name)
    }
})

test('a missing harness binary exits non-zero', () => {
    const { dir } = setup()
    const res = runBin(RESPOND_BIN, ARGS, { cwd: dir, isolate: true })
    assert.notEqual(res.status, 0)
})

test('an alias with no harness runs claude with the full id', () => {
    const { harness, run, read } = setup()
    assert.equal(run(['docs/auth.review-1.json', '-m', 'opus']).status, 0)
    const call = harness.calls()[0]!
    assert.equal(call[call.indexOf('--model') + 1], 'claude-opus-5-5')
    assert.equal(read('auth.review-1.response-1.json').model,
        'claude-opus-5-5')
})

test('an unknown model with no harness exits non-zero before spawn', () => {
    const { harness, run } = setup()
    const res = run(['docs/auth.review-1.json', '-m', 'mystery'])
    assert.notEqual(res.status, 0)
    assert.equal(harness.calls().length, 0)
})

test('an effort off the ladder exits non-zero before spawn', () => {
    const { harness, run } = setup()
    const res = run([...ARGS, '--effort', 'bogus'])
    assert.notEqual(res.status, 0)
    assert.equal(harness.calls().length, 0)
})

test('effort reaches the harness', () => {
    const { harness, run } = setup()
    assert.equal(run([...ARGS, '--effort', 'low']).status, 0)
    const call = harness.calls()[0]!
    assert.equal(call[call.indexOf('--effort') + 1], 'low')
})

test('read-only flag reaches the harness; files are unchanged', () => {
    const { spec, review, harness, run } = setup()
    const before = [fs.readFileSync(spec), fs.readFileSync(review)]
    assert.equal(run(ARGS).status, 0)
    const call = harness.calls()[0]!
    assert.equal(call[call.indexOf('--permission-mode') + 1], 'plan')
    const schema = JSON.parse(call[call.indexOf('--json-schema') + 1]!)
    assert.ok(schema.properties.responses)
    assert.deepEqual(
        [fs.readFileSync(spec), fs.readFileSync(review)], before)
})

test('uses the responder settings from Review Config', () => {
    const { dir, harness, run, read } = setup()
    fs.mkdirSync(path.join(dir, '.git'))
    fs.writeFileSync(path.join(dir, '.review.json'), JSON.stringify({
        responder: {
            model: 'claude-sonnet-5-5', harness: 'claude', effort: 'high'
        }
    }))
    const res = run(['docs/auth.review-1.json'])
    assert.equal(res.status, 0, res.stderr)
    const call = harness.calls()[0]!
    assert.equal(call[call.indexOf('--model') + 1], 'claude-sonnet-5-5')
    assert.equal(call[call.indexOf('--effort') + 1], 'high')
    const file = read('auth.review-1.response-1.json')
    assert.equal(file.model, 'claude-sonnet-5-5')
    assert.equal(file.harness, 'claude')
    assert.equal(file.effort, 'high')
})

test('effort flag overrides the configured responder effort', () => {
    const { dir, harness, run, read } = setup()
    fs.mkdirSync(path.join(dir, '.git'))
    fs.writeFileSync(path.join(dir, '.review.json'), JSON.stringify({
        responder: {
            model: 'claude-sonnet-5-5', harness: 'claude', effort: 'high'
        }
    }))
    const res = run(['docs/auth.review-1.json', '--effort', 'low'])
    assert.equal(res.status, 0, res.stderr)
    const call = harness.calls()[0]!
    assert.equal(call[call.indexOf('--model') + 1], 'claude-sonnet-5-5')
    assert.equal(call[call.indexOf('--effort') + 1], 'low')
    const file = read('auth.review-1.response-1.json')
    assert.equal(file.model, 'claude-sonnet-5-5')
    assert.equal(file.harness, 'claude')
    assert.equal(file.effort, 'low')
})

test('an explicit model ignores all configured responder settings', () => {
    const { dir, harness, run, read } = setup()
    fs.mkdirSync(path.join(dir, '.git'))
    fs.writeFileSync(path.join(dir, '.review.json'), JSON.stringify({
        responder: { model: 'gpt-6.1-terra', harness: 'codex', effort: 'high' }
    }))
    const res = run(['docs/auth.review-1.json', '-m', 'opus'])
    assert.equal(res.status, 0, res.stderr)
    const call = harness.calls()[0]!
    assert.equal(call[call.indexOf('--model') + 1], 'claude-opus-5-5')
    assert.ok(!call.includes('--effort'))
    const file = read('auth.review-1.response-1.json')
    assert.equal(file.model, 'claude-opus-5-5')
    assert.equal(file.harness, 'claude')
    assert.equal(file.effort, null)
})

test('a reviewer-only config cannot provide a responder model', () => {
    const { dir, harness, run, list } = setup()
    fs.mkdirSync(path.join(dir, '.git'))
    fs.writeFileSync(path.join(dir, '.review.json'), JSON.stringify({
        reviewer: { model: 'claude-opus-5-5' }
    }))
    const res = run(['docs/auth.review-1.json'])
    assert.notEqual(res.status, 0)
    assert.match(res.stderr, /missing -m <model>.*"responder"/)
    assert.equal(harness.calls().length, 0)
    assert.ok(!list().some(n => n.includes('response')))
})

test('finds responder config from a subfolder', () => {
    const { dir, harness, read } = setup()
    fs.mkdirSync(path.join(dir, '.git'))
    fs.writeFileSync(path.join(dir, '.review.json'), JSON.stringify({
        responder: {
            model: 'claude-sonnet-5-5', harness: 'claude', effort: 'high'
        }
    }))
    const res = runBin(RESPOND_BIN, ['auth.review-1.json'], {
        cwd: path.join(dir, 'docs'), pathDirs: [harness.dir]
    })
    assert.equal(res.status, 0, res.stderr)
    const call = harness.calls()[0]!
    assert.equal(call[call.indexOf('--model') + 1], 'claude-sonnet-5-5')
    assert.equal(call[call.indexOf('--effort') + 1], 'high')
    const file = read('auth.review-1.response-1.json')
    assert.equal(file.model, 'claude-sonnet-5-5')
    assert.equal(file.harness, 'claude')
    assert.equal(file.effort, 'high')
})

test('invalid config fails even with an explicit responder model', () => {
    const { dir, harness, run } = setup()
    fs.mkdirSync(path.join(dir, '.git'))
    fs.writeFileSync(path.join(dir, '.review.json'), '{')
    const res = run(ARGS)
    assert.notEqual(res.status, 0)
    assert.match(res.stderr, /\.review\.json/)
    assert.equal(harness.calls().length, 0)
})

test('positional harness overrides the configured responder harness', () => {
    const { dir, harness, run, read } = setup()
    fs.mkdirSync(path.join(dir, '.git'))
    fs.writeFileSync(path.join(dir, '.review.json'), JSON.stringify({
        responder: {
            model: 'claude-sonnet-5-5', harness: 'codex', effort: 'high'
        }
    }))
    const res = run(['docs/auth.review-1.json', 'claude'])
    assert.equal(res.status, 0, res.stderr)
    const call = harness.calls()[0]!
    assert.equal(call[call.indexOf('--model') + 1], 'claude-sonnet-5-5')
    assert.equal(call[call.indexOf('--effort') + 1], 'high')
    const file = read('auth.review-1.response-1.json')
    assert.equal(file.harness, 'claude')
    assert.equal(file.model, 'claude-sonnet-5-5')
    assert.equal(file.effort, 'high')
})

test('respond rejects invalid config in either role before spawning', () => {
    for (const role of ['reviewer', 'responder']) {
        const { dir, harness, run } = setup()
        fs.mkdirSync(path.join(dir, '.git'))
        const configPath = path.join(dir, '.review.json')
        fs.writeFileSync(configPath, JSON.stringify({
            [role]: { model: 'opus', harness: false }
        }))
        const res = run(['docs/auth.review-1.json'])
        assert.notEqual(res.status, 0)
        assert.ok(res.stderr.includes(configPath))
        assert.ok(res.stderr.includes(`${role}.harness`))
        assert.deepEqual(harness.calls(), [])
    }
})

test('null and absent responder effort use the harness default', () => {
    for (const block of [
        { model: 'opus', effort: null },
        { model: 'opus' }
    ]) {
        const { dir, harness, run, read } = setup()
        fs.mkdirSync(path.join(dir, '.git'))
        fs.writeFileSync(path.join(dir, '.review.json'), JSON.stringify({
            responder: block
        }))
        const res = run(['docs/auth.review-1.json'])
        assert.equal(res.status, 0, res.stderr)
        assert.equal(harness.calls().length, 1)
        assert.ok(!harness.calls()[0]!.includes('--effort'))
        assert.equal(read('auth.review-1.response-1.json').effort, null)
    }
})
