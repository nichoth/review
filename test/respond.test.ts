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

test('answers a spec review that was written with --out', () => {
    const reviewed = JSON.stringify({
        structured_output: {
            summary: 's',
            findings: [finding('F-001'), finding('F-002')]
        }
    })
    const { dir, harness, run } = setup([reviewed, VALID])
    const made = runBin(REVIEW_BIN,
        ['docs/auth.md', '-m', 'claude-opus-5-5', '--out', 'reviews'],
        { cwd: dir, pathDirs: [harness.dir] })
    assert.equal(made.status, 0, made.stderr)

    const res = run(
        ['reviews/auth.review-1.json', '-m', 'claude-opus-5-5'])
    assert.equal(res.status, 0, res.stderr)
    const response = JSON.parse(fs.readFileSync(path.join(
        dir, 'reviews', 'auth.review-1.response-1.json'), 'utf8'))
    assert.equal(response.spec, '../docs/auth.md')
    // False only if the spec was found and hashed as it was reviewed.
    assert.equal(response.specChanged, false)
})

// Make `dir` a repo with one commit, and return its HEAD.
function commitAll (dir:string):string {
    const git = (...args:string[]) => execFileSync('git', [
        '-c', 'user.name=t', '-c', 'user.email=t@t', ...args
    ], { cwd: dir, encoding: 'utf8' }).trim()
    git('init', '-q')
    git('add', '.')
    git('commit', '-q', '-m', 'x')
    return git('rev-parse', 'HEAD')
}

// A spec in a repo, with its Review File written outside that repo.
function reviewedOutsideRepo (outputs?:string[]) {
    const made = setup(outputs)
    const docs = path.join(made.dir, 'docs')
    const head = commitAll(docs)
    const out = path.join(made.dir, 'reviews')
    fs.mkdirSync(out)
    fs.writeFileSync(path.join(out, 'auth.review-1.json'),
        JSON.stringify(reviewJson({ spec: '../docs/auth.md' })))
    return { ...made, docs, head }
}

test('a spec review kept elsewhere is answered from the spec', () => {
    const { dir, docs, head, harness, run } = reviewedOutsideRepo()
    const res = run(
        ['reviews/auth.review-1.json', '-m', 'claude-opus-5-5'])
    assert.equal(res.status, 0, res.stderr)
    assert.deepEqual(harness.cwds(), [docs])
    const response = JSON.parse(fs.readFileSync(path.join(
        dir, 'reviews', 'auth.review-1.response-1.json'), 'utf8'))
    assert.equal(response.commit, head)
})

const CODE_TEXT = 'export const a = 1\n'

// A code review is written by hand, in `.scratch/` as `review` would.
const codeReviewJson = (extra:object = {}) => reviewJson({
    spec: undefined,
    specSha256: undefined,
    code: '../src/run.ts',
    codeSha256: sha(CODE_TEXT),
    ...extra
})

function setupCode (extra:object = {}) {
    const dir = tempDir()
    fs.mkdirSync(path.join(dir, 'src'))
    fs.mkdirSync(path.join(dir, '.scratch'))
    const code = path.join(dir, 'src', 'run.ts')
    fs.writeFileSync(code, CODE_TEXT)
    const review = path.join(dir, '.scratch', 'run.ts.review-1.json')
    fs.writeFileSync(review, JSON.stringify(codeReviewJson(extra), null, 4))
    const harness = installFakeHarness(dir, 'claude', { outputs: [VALID] })
    const run = () => runBin(RESPOND_BIN,
        [review, '-m', 'claude-opus-5-5'],
        { cwd: dir, pathDirs: [harness.dir] })
    const response = () => JSON.parse(fs.readFileSync(path.join(
        dir, '.scratch', 'run.ts.review-1.response-1.json'), 'utf8'))
    return { dir, code, review, harness, run, response }
}

test('answers a code review of a file', () => {
    const { code, review, harness, run, response } = setupCode()
    const res = run()
    assert.equal(res.status, 0, res.stderr)
    const file = response()
    assert.equal(file.code, '../src/run.ts')
    assert.equal(file.codeChanged, false)
    assert.ok(!('spec' in file))
    assert.ok(!('specChanged' in file))
    assert.equal(file.responses.length, 2)
    assert.equal(harness.calls().length, 1)
    const args = harness.calls()[0]!.join('\n')
    assert.ok(args.includes(review))
    assert.ok(args.includes(code))
})

test('a changed code file warns and sets codeChanged', () => {
    const { code, run, response } = setupCode()
    fs.appendFileSync(code, 'export const b = 2\n')
    const res = run()
    assert.equal(res.status, 0, res.stderr)
    assert.ok(res.stderr.length > 0)
    assert.equal(response().codeChanged, true)
})

const panel = (findings:object[]) =>
    [JSON.stringify({ structured_output: { summary: 's', findings } })]

/**
 * Review a directory with the real `review` bin, so that `codeSha256` is
 * the one it records. The harnesses are installed outside the Target.
 */
function reviewDirectory (
    target:string,
    opts:{ git:boolean, out?:string }
) {
    const dir = tempDir()
    fs.mkdirSync(path.join(dir, 'src', 'abc'), { recursive: true })
    const file = path.join(dir, 'src', 'abc', 'a.ts')
    fs.writeFileSync(file, CODE_TEXT)
    if (opts.git) execFileSync('git', ['init', '-q'], { cwd: dir })

    const bins = tempDir()
    const reviewer = installFakeHarness(bins, 'claude', {
        personas: {
            auditor: panel([finding('F-001'), finding('F-002')]),
            adversary: panel([]),
            pragmatist: panel([])
        }
    })
    const out = opts.out === undefined ? [] : ['--out', opts.out]
    const made = runBin(REVIEW_BIN,
        [target, ...out, '-m', 'claude-opus-5-5'],
        { cwd: dir, pathDirs: [reviewer.dir] })
    assert.equal(made.status, 0, made.stderr)
    const review = made.stdout.trim()

    const responder = installFakeHarness(bins, 'claude', {
        outputs: [VALID]
    })
    const respond = () => {
        const res = runBin(RESPOND_BIN, [review, '-m', 'claude-opus-5-5'],
            { cwd: dir, pathDirs: [responder.dir] })
        assert.equal(res.status, 0, res.stderr)
        return JSON.parse(fs.readFileSync(
            path.join(dir, res.stdout.trim()), 'utf8'))
    }
    return { dir, file, review, respond }
}

test('a changed file under a reviewed directory sets codeChanged', () => {
    const { file, respond } = reviewDirectory('src/abc', { git: true })
    assert.equal(respond().codeChanged, false)
    fs.appendFileSync(file, 'export const b = 2\n')
    assert.equal(respond().codeChanged, true)
})

test('codeChanged is null when the review has no codeSha256', () => {
    const { respond } = reviewDirectory('src/abc', { git: false })
    assert.equal(respond().codeChanged, null)
})

test('a review written into the Target does not read as a change', () => {
    const { dir, respond } = reviewDirectory('.', { git: true })
    assert.ok(fs.existsSync(
        path.join(dir, '.scratch', `${path.basename(dir)}.review-1.json`)))
    assert.equal(respond().codeChanged, false)
    // The first Response File is in the Target too.
    assert.equal(respond().codeChanged, false)
})

test('--out may name the reviewed directory itself', () => {
    for (const target of ['src/abc', '.']) {
        const { dir, file, review, respond } =
            reviewDirectory(target, { git: true, out: target })
        const written = path.join(dir, review)
        assert.equal(path.dirname(written), path.join(dir, target))
        assert.equal(JSON.parse(fs.readFileSync(written, 'utf8')).code, '.')
        // Neither the Review File, a Response File nor a failed log is
        // a change to the Code.
        const stem = written.replace(/\.json$/, '')
        fs.writeFileSync(`${stem}.failed.log`, 'raw\n')
        fs.writeFileSync(`${stem}.response-9.failed.log`, 'raw\n')
        assert.equal(respond().codeChanged, false)
        assert.equal(respond().codeChanged, false)
        fs.appendFileSync(file, 'export const b = 2\n')
        assert.equal(respond().codeChanged, true)
    }
})

test('a code review with a spec records the spec as well', () => {
    const { dir, harness, run, response } = setupCode({
        spec: '../docs/run.md',
        specSha256: sha(SPEC_TEXT)
    })
    fs.mkdirSync(path.join(dir, 'docs'))
    const spec = path.join(dir, 'docs', 'run.md')
    fs.writeFileSync(spec, SPEC_TEXT)
    const res = run()
    assert.equal(res.status, 0, res.stderr)
    const file = response()
    assert.equal(file.code, '../src/run.ts')
    assert.equal(file.codeChanged, false)
    assert.equal(file.spec, '../docs/run.md')
    assert.equal(file.specChanged, false)
    assert.ok(harness.calls()[0]!.join('\n').includes(spec))
})

test('a changed spec of a code review warns and sets specChanged', () => {
    const { dir, run, response } = setupCode({
        spec: '../run.md',
        specSha256: sha(SPEC_TEXT)
    })
    fs.writeFileSync(path.join(dir, 'run.md'), `${SPEC_TEXT}more\n`)
    const res = run()
    assert.equal(res.status, 0, res.stderr)
    assert.ok(res.stderr.length > 0)
    assert.equal(response().specChanged, true)
    assert.equal(response().codeChanged, false)
})

test('a missing Code path fails before the harness starts', () => {
    for (const extra of [{}, { codeSha256: null }]) {
        const { dir, code, harness, run } = setupCode(extra)
        fs.rmSync(code)
        const res = run()
        assert.notEqual(res.status, 0)
        assert.deepEqual(harness.calls(), [])
        assert.deepEqual(fs.readdirSync(path.join(dir, '.scratch')),
            ['run.ts.review-1.json'])
    }
})

test('a code review runs the harness from the cwd', () => {
    const { dir, harness, run } = setupCode()
    assert.equal(run().status, 0)
    assert.deepEqual(harness.cwds(), [dir])
})

test('a spec review runs the harness from the spec directory', () => {
    const { dir, harness, run } = setup()
    assert.equal(run(ARGS).status, 0)
    assert.deepEqual(harness.cwds(), [path.join(dir, 'docs')])
})
