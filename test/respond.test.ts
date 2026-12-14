import { test } from 'node:test'
import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import {
    installFakeHarness,
    type FakeHarnessOptions
} from './helpers/fake-harness.ts'
import {
    afterDisplay,
    CURSOR_HIDE,
    paints,
    runBinInPty
} from './helpers/pty.ts'
import { streamJson } from './helpers/stream-json.ts'
import { answerOf, envelope, found } from './helpers/answers.ts'
import { REVIEW_BIN, runBin, tempDir } from './helpers/run.ts'

const RESPOND_BIN = path.join(path.dirname(REVIEW_BIN), 'respond.js')
const SPEC_TEXT = '# Auth\n\nSome spec text.\n'
const sha = (s:string) => createHash('sha256').update(s).digest('hex')

const PERSONA_OF:Record<string, string> = {
    AUD: 'auditor', ADV: 'adversary'
}

// A finding as a Review File holds it.
const finding = (id:string) => ({
    id,
    ...found(),
    persona: PERSONA_OF[id.slice(0, 3)]
})

const VERDICTS = {
    auditor: 'conditional', adversary: 'approve', pragmatist: 'reject'
}

// `review.json` in a review directory of `docs/auth.md`.
const reviewJson = (extra:object = {}) => ({
    spec: '../../auth.md',
    specSha256: sha(SPEC_TEXT),
    model: 'claude-opus-5-5',
    harness: 'claude',
    effort: null,
    commit: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    verdicts: VERDICTS,
    summary: 's',
    findings: [finding('AUD-001'), finding('ADV-001')],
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

const VALID = wrap([answer('AUD-001'), answer('ADV-001', {
    verdict: 'rejected'
})])
// Each bad answer breaks a different thing.
const SKIPS = wrap([answer('AUD-001')])
const TWICE = wrap([answer('AUD-001'), answer('AUD-001'), answer('ADV-001')])
const UNKNOWN = wrap([answer('AUD-001'), answer('ADV-001'), answer('PRA-009')])

const REVIEW_DIR = path.join('docs', 'auth', 'review_01')
const RESPONSE = path.join(REVIEW_DIR, 'response_01.json')

function setup (
    outputs:string[] = [VALID],
    opts:FakeHarnessOptions = {}
) {
    const dir = tempDir()
    fs.mkdirSync(path.join(dir, 'docs'))
    const spec = path.join(dir, 'docs', 'auth.md')
    fs.writeFileSync(spec, SPEC_TEXT)
    const reviewDir = path.join(dir, REVIEW_DIR)
    fs.mkdirSync(reviewDir, { recursive: true })
    const review = path.join(reviewDir, 'review.json')
    fs.writeFileSync(review, JSON.stringify(reviewJson(), null, 4))
    const harness = installFakeHarness(dir, 'claude', { ...opts, outputs })
    const run = (args:string[]) => runBin(RESPOND_BIN, args, {
        cwd: dir, pathDirs: [harness.dir]
    })
    const list = () => fs.readdirSync(reviewDir).sort()
    const read = (name:string) => JSON.parse(
        fs.readFileSync(path.join(reviewDir, name), 'utf8'))
    return { dir, spec, reviewDir, review, harness, run, list, read }
}

const ARGS = [REVIEW_DIR, 'claude', '-m', 'claude-opus-5-5']

test('writes a Response File with one verdict per finding', () => {
    const { run, read } = setup()
    const res = run(ARGS)
    assert.equal(res.status, 0, res.stderr)
    const file = read('response_01.json')
    assert.deepEqual(file.responses.map((r:{ id:string }) => r.id),
        ['AUD-001', 'ADV-001'])
    assert.equal(file.responses[1].verdict, 'rejected')
})

test('a second run writes response_02 and leaves the first', () => {
    const { reviewDir, run, list } = setup()
    const first = run(ARGS)
    assert.equal(first.status, 0, first.stderr)
    assert.equal(first.stdout, `${RESPONSE}\n`)
    const written = path.join(reviewDir, 'response_01.json')
    const before = fs.readFileSync(written, 'utf8')
    assert.equal(run(ARGS).status, 0)
    assert.deepEqual(list(),
        ['response_01.json', 'response_02.json', 'review.json'])
    assert.equal(fs.readFileSync(written, 'utf8'), before)
})

test('the Response Number is one more than the highest', () => {
    const { reviewDir, run, list } = setup()
    fs.writeFileSync(path.join(reviewDir, 'response_99.json'), '{}')
    assert.equal(run(ARGS).status, 0)
    assert.deepEqual(list(),
        ['response_100.json', 'response_99.json', 'review.json'])
})

test('responses to different reviews are numbered independently', () => {
    const { dir, run } = setup()
    const other = path.join('docs', 'auth', 'review_02')
    fs.mkdirSync(path.join(dir, other))
    fs.writeFileSync(path.join(dir, other, 'review.json'),
        JSON.stringify(reviewJson()))
    assert.equal(run(ARGS).status, 0)
    const res = run([other, '-m', 'claude-opus-5-5'])
    assert.equal(res.status, 0, res.stderr)
    assert.equal(res.stdout, `${path.join(other, 'response_01.json')}\n`)
})

test('the Persona files are not read', () => {
    const { reviewDir, harness, run } = setup()
    fs.writeFileSync(path.join(reviewDir, 'auditor.json'), 'not json')
    assert.equal(run(ARGS).status, 0)
    assert.equal(harness.calls().length, 1)
})

test('records metadata with paths relative to the file', () => {
    const { dir, run, read } = setup()
    execFileSync('git', ['init', '-q'], { cwd: dir })
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t',
        'commit', '-q', '--allow-empty', '-m', 'x'], { cwd: dir })
    const head = execFileSync('git', ['rev-parse', 'HEAD'],
        { cwd: dir, encoding: 'utf8' }).trim()
    assert.equal(run([...ARGS, '--effort', 'high']).status, 0)
    const file = read('response_01.json')
    assert.equal(file.spec, '../../auth.md')
    assert.ok(!('review' in file))
    assert.equal(file.model, 'claude-opus-5-5')
    assert.equal(file.harness, 'claude')
    assert.equal(file.effort, 'high')
    assert.equal(file.commit, head)
    assert.ok(!Number.isNaN(Date.parse(file.createdAt)))
})

test('effort and commit are null when absent', () => {
    const { run, read } = setup()
    assert.equal(run(ARGS).status, 0)
    const file = read('response_01.json')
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
        assert.deepEqual(list(),
            ['response_01.failed.log', 'review.json'])
        const log = fs.readFileSync(path.join(
            dir, REVIEW_DIR, 'response_01.failed.log'), 'utf8')
        assert.equal(log, bad)
    })
}

test('an invalid answer then a valid one succeeds', () => {
    const { harness, run, list } = setup([SKIPS, VALID])
    assert.equal(run(ARGS).status, 0)
    assert.equal(harness.calls().length, 2)
    assert.ok(list().includes('response_01.json'))
})

test('specChanged is false when the spec is unchanged', () => {
    const { run, read } = setup()
    const res = run(ARGS)
    assert.equal(res.status, 0)
    assert.equal(read('response_01.json').specChanged, false)
})

test('an edited spec warns on stderr and sets specChanged', () => {
    const { spec, run, read } = setup()
    fs.appendFileSync(spec, 'more\n')
    const res = run(ARGS)
    assert.equal(res.status, 0, res.stderr)
    assert.ok(res.stderr.length > 0)
    assert.equal(read('response_01.json').specChanged, true)
})

test('bad inputs exit non-zero before any spawn', () => {
    type Setup = ReturnType<typeof setup>
    const cases:[string, (s:Setup) => string][] = [
        ['missing directory', () => 'docs/auth/review_09'],
        ['no review.json', s => {
            fs.rmSync(s.review)
            return REVIEW_DIR
        }],
        ['the review.json itself', s => s.review],
        ['an old-style Review File', s => {
            const old = path.join(s.dir, 'docs', 'auth.review-1.json')
            fs.writeFileSync(old,
                JSON.stringify(reviewJson({ spec: 'auth.md' })))
            return old
        }],
        ['not json', s => {
            fs.writeFileSync(s.review, 'not json')
            return REVIEW_DIR
        }],
        ['not a review file', s => {
            fs.writeFileSync(s.review, JSON.stringify({ spec: 'auth.md' }))
            return REVIEW_DIR
        }],
        ['missing spec', s => {
            fs.rmSync(s.spec)
            return REVIEW_DIR
        }]
    ]
    for (const [name, prep] of cases) {
        const s = setup()
        const first = prep(s)
        const res = s.run([first, 'claude', '-m', 'claude-opus-5-5'])
        assert.notEqual(res.status, 0, name)
        assert.equal(s.harness.calls().length, 0, name)
        assert.ok(!fs.readdirSync(s.dir, { recursive: true })
            .some(n => String(n).includes('response')), name)
    }
})

test('a missing harness binary exits non-zero', () => {
    const { dir } = setup()
    const res = runBin(RESPOND_BIN, ARGS, { cwd: dir, isolate: true })
    assert.notEqual(res.status, 0)
})

test('an alias with no harness runs claude with the full id', () => {
    const { harness, run, read } = setup()
    assert.equal(run([REVIEW_DIR, '-m', 'opus']).status, 0)
    const call = harness.calls()[0]!
    assert.equal(call[call.indexOf('--model') + 1], 'claude-opus-5-5')
    assert.equal(read('response_01.json').model,
        'claude-opus-5-5')
})

test('an unknown model with no harness exits non-zero before spawn', () => {
    const { harness, run } = setup()
    const res = run([REVIEW_DIR, '-m', 'mystery'])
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
    const res = run([REVIEW_DIR])
    assert.equal(res.status, 0, res.stderr)
    const call = harness.calls()[0]!
    assert.equal(call[call.indexOf('--model') + 1], 'claude-sonnet-5-5')
    assert.equal(call[call.indexOf('--effort') + 1], 'high')
    const file = read('response_01.json')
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
    const res = run([REVIEW_DIR, '--effort', 'low'])
    assert.equal(res.status, 0, res.stderr)
    const call = harness.calls()[0]!
    assert.equal(call[call.indexOf('--model') + 1], 'claude-sonnet-5-5')
    assert.equal(call[call.indexOf('--effort') + 1], 'low')
    const file = read('response_01.json')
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
    const res = run([REVIEW_DIR, '-m', 'opus'])
    assert.equal(res.status, 0, res.stderr)
    const call = harness.calls()[0]!
    assert.equal(call[call.indexOf('--model') + 1], 'claude-opus-5-5')
    assert.ok(!call.includes('--effort'))
    const file = read('response_01.json')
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
    const res = run([REVIEW_DIR])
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
    const res = runBin(RESPOND_BIN, ['auth/review_01'], {
        cwd: path.join(dir, 'docs'), pathDirs: [harness.dir]
    })
    assert.equal(res.status, 0, res.stderr)
    const call = harness.calls()[0]!
    assert.equal(call[call.indexOf('--model') + 1], 'claude-sonnet-5-5')
    assert.equal(call[call.indexOf('--effort') + 1], 'high')
    const file = read('response_01.json')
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
    const res = run([REVIEW_DIR, 'claude'])
    assert.equal(res.status, 0, res.stderr)
    const call = harness.calls()[0]!
    assert.equal(call[call.indexOf('--model') + 1], 'claude-sonnet-5-5')
    assert.equal(call[call.indexOf('--effort') + 1], 'high')
    const file = read('response_01.json')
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
        const res = run([REVIEW_DIR])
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
        const res = run([REVIEW_DIR])
        assert.equal(res.status, 0, res.stderr)
        assert.equal(harness.calls().length, 1)
        assert.ok(!harness.calls()[0]!.includes('--effort'))
        assert.equal(read('response_01.json').effort, null)
    }
})

// Two Personas report one finding each, so the ids are those of `VALID`.
const panel = () => ({
    auditor: [envelope(answerOf('auditor', { findings: [found()] }))],
    adversary: [envelope(answerOf('adversary', { findings: [found()] }))],
    pragmatist: [envelope(answerOf('pragmatist'))]
})

test('answers a spec review that was written with --out', () => {
    const { dir, run } = setup()
    const reviewer = installFakeHarness(dir, 'claude', {
        personas: panel()
    })
    const made = runBin(REVIEW_BIN,
        ['docs/auth.md', '-m', 'claude-opus-5-5', '--out', 'reviews'],
        { cwd: dir, pathDirs: [reviewer.dir] })
    assert.equal(made.status, 0, made.stderr)

    const res = run([made.stdout.trim(), '-m', 'claude-opus-5-5'])
    assert.equal(res.status, 0, res.stderr)
    const response = JSON.parse(fs.readFileSync(
        path.join(dir, res.stdout.trim()), 'utf8'))
    assert.equal(response.spec, '../../../docs/auth.md')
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

const KEPT = path.join('reviews', 'auth', 'review_01')

// A spec in a repo, with its Review File written outside that repo.
function reviewedOutsideRepo (outputs?:string[]) {
    const made = setup(outputs)
    const docs = path.join(made.dir, 'docs')
    const head = commitAll(docs)
    const out = path.join(made.dir, KEPT)
    fs.mkdirSync(out, { recursive: true })
    fs.writeFileSync(path.join(out, 'review.json'),
        JSON.stringify(reviewJson({ spec: '../../../docs/auth.md' })))
    return { ...made, docs, head }
}

test('a spec review kept elsewhere is answered from the spec', () => {
    const { dir, docs, head, harness, run } = reviewedOutsideRepo()
    const res = run([KEPT, '-m', 'claude-opus-5-5'])
    assert.equal(res.status, 0, res.stderr)
    assert.deepEqual(harness.cwds(), [docs])
    const response = JSON.parse(fs.readFileSync(path.join(
        dir, KEPT, 'response_01.json'), 'utf8'))
    assert.equal(response.commit, head)
})

const CODE_TEXT = 'export const a = 1\n'

// A code review is written by hand, in `.scratch/` as `review` would.
const CODE_REVIEW_DIR = path.join('.scratch', 'run.ts', 'review_01')
const codeReviewJson = (extra:object = {}) => reviewJson({
    spec: undefined,
    specSha256: undefined,
    code: '../../../src/run.ts',
    codeSha256: sha(CODE_TEXT),
    ...extra
})

function setupCode (extra:object = {}) {
    const dir = tempDir()
    fs.mkdirSync(path.join(dir, 'src'))
    const reviewDir = path.join(dir, CODE_REVIEW_DIR)
    fs.mkdirSync(reviewDir, { recursive: true })
    const code = path.join(dir, 'src', 'run.ts')
    fs.writeFileSync(code, CODE_TEXT)
    const review = path.join(reviewDir, 'review.json')
    fs.writeFileSync(review, JSON.stringify(codeReviewJson(extra), null, 4))
    const harness = installFakeHarness(dir, 'claude', { outputs: [VALID] })
    const run = () => runBin(RESPOND_BIN,
        [reviewDir, '-m', 'claude-opus-5-5'],
        { cwd: dir, pathDirs: [harness.dir] })
    const response = () => JSON.parse(fs.readFileSync(path.join(
        reviewDir, 'response_01.json'), 'utf8'))
    return { dir, code, reviewDir, review, harness, run, response }
}

test('answers a code review of a file', () => {
    const { code, review, harness, run, response } = setupCode()
    const res = run()
    assert.equal(res.status, 0, res.stderr)
    const file = response()
    assert.equal(file.code, '../../../src/run.ts')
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

/**
 * Review a directory with the real `review` bin, so that `codeSha256` is
 * the one it records. The harnesses are installed outside the Target.
 */
function reviewDirectory (
    target:string,
    // `seed` is a file that is there before the review.
    opts:{ git:boolean, out?:string, seed?:string }
) {
    const dir = tempDir()
    fs.mkdirSync(path.join(dir, 'src', 'abc'), { recursive: true })
    const file = path.join(dir, 'src', 'abc', 'a.ts')
    fs.writeFileSync(file, CODE_TEXT)
    if (opts.git) execFileSync('git', ['init', '-q'], { cwd: dir })
    if (opts.seed !== undefined) {
        const seed = path.join(dir, opts.seed)
        fs.mkdirSync(path.dirname(seed), { recursive: true })
        fs.writeFileSync(seed, 'seed\n')
    }

    const bins = tempDir()
    const reviewer = installFakeHarness(bins, 'claude', {
        personas: panel()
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
    assert.ok(fs.existsSync(path.join(
        dir, '.scratch', path.basename(dir), 'review_01', 'review.json')))
    assert.equal(respond().codeChanged, false)
    // The first Response File is in the Target too.
    assert.equal(respond().codeChanged, false)
})

test('files beside a review kept in the Target are not a change', () => {
    for (const target of ['src/abc', '.']) {
        const out = path.join(target, 'reviews')
        // Left out of the digest as part of the output directory.
        const { respond } = reviewDirectory(target, {
            git: true,
            out,
            seed: path.join(out, 'notes.md')
        })
        assert.equal(respond().codeChanged, false, target)
        assert.equal(respond().codeChanged, false, target)
    }
})

test('--out may name the reviewed directory itself', () => {
    for (const target of ['src/abc', '.']) {
        const { dir, file, review, respond } =
            reviewDirectory(target, { git: true, out: target })
        const reviewDir = path.join(dir, review)
        const written = path.join(reviewDir, 'review.json')
        const out = path.join(dir, target)
        assert.equal(reviewDir,
            path.join(out, path.basename(out), 'review_01'))
        const { code } = JSON.parse(fs.readFileSync(written, 'utf8'))
        assert.equal(path.resolve(reviewDir, code), out)
        // Neither the Review File, a Response File nor a failed log is
        // a change to the Code.
        fs.writeFileSync(path.join(reviewDir, 'auditor.failed.log'), 'raw\n')
        fs.writeFileSync(
            path.join(reviewDir, 'response_09.failed.log'), 'raw\n')
        assert.equal(respond().codeChanged, false)
        assert.equal(respond().codeChanged, false)
        fs.appendFileSync(file, 'export const b = 2\n')
        assert.equal(respond().codeChanged, true)
    }
})

test('a code review with a spec records the spec as well', () => {
    const { dir, harness, run, response } = setupCode({
        spec: '../../../docs/run.md',
        specSha256: sha(SPEC_TEXT)
    })
    fs.mkdirSync(path.join(dir, 'docs'))
    const spec = path.join(dir, 'docs', 'run.md')
    fs.writeFileSync(spec, SPEC_TEXT)
    const res = run()
    assert.equal(res.status, 0, res.stderr)
    const file = response()
    assert.equal(file.code, '../../../src/run.ts')
    assert.equal(file.codeChanged, false)
    assert.equal(file.spec, '../../../docs/run.md')
    assert.equal(file.specChanged, false)
    assert.ok(harness.calls()[0]!.join('\n').includes(spec))
})

test('a changed spec of a code review warns and sets specChanged', () => {
    const { dir, run, response } = setupCode({
        spec: '../../../run.md',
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
        const { code, reviewDir, harness, run } = setupCode(extra)
        fs.rmSync(code)
        const res = run()
        assert.notEqual(res.status, 0)
        assert.deepEqual(harness.calls(), [])
        assert.deepEqual(fs.readdirSync(reviewDir), ['review.json'])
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

test('on a terminal, respond draws progress and writes its file', async () => {
    const { dir, harness, list } = setup()
    const res = await runBinInPty(RESPOND_BIN, ARGS, {
        cwd: dir, pathDirs: [harness.dir]
    })
    assert.equal(res.status, 0, res.error + res.output)
    assert.ok(list().includes('response_01.json'))
    // Something was drawn, and it carried the model through.
    assert.ok(res.output.includes(CURSOR_HIDE))
    assert.ok(res.output.includes('claude-opus-5-5'))
})

const respondInPty = ({ dir, harness }:ReturnType<typeof setup>) =>
    runBinInPty(RESPOND_BIN, ARGS, { cwd: dir, pathDirs: [harness.dir] })

test('the cursor is back before respond prints the path', async () => {
    const res = await respondInPty(setup())
    assert.equal(res.status, 0, res.error + res.output)
    assert.ok(afterDisplay(res.output)
        .includes(RESPONSE))
})

test('on a terminal, a failed harness leaves its error', async () => {
    const res = await respondInPty(
        setup([''], { exitCode: 1, stderr: 'zebra-7731' }))
    assert.equal(res.status, 1, res.error + res.output)
    assert.ok(afterDisplay(res.output).includes('zebra-7731'))
})

test('on a terminal, the failed log note is not erased', async () => {
    const project = setup([SKIPS, TWICE, UNKNOWN])
    const res = await respondInPty(project)
    assert.equal(res.status, 1, res.error + res.output)
    assert.equal(project.harness.calls().length, 3)
    const rest = afterDisplay(res.output)
    assert.ok(rest.includes('response_01.failed.log'))
    // The problem with the last answer is still on screen.
    assert.ok(rest.includes('PRA-009'))
})

test('on a terminal, Ctrl-C gives the cursor back', async () => {
    // One call waiting for a second keeps the harness running.
    const { dir, harness, list } = setup([VALID], { waitFor: 2 })
    let typed = false
    const res = await runBinInPty(RESPOND_BIN, ARGS, {
        cwd: dir,
        pathDirs: [harness.dir],
        onOutput: (output, send) => {
            if (typed || !output.includes('claude-opus-5-5')) return
            typed = true
            send('\x03')
        }
    })
    // 128 plus SIGINT.
    assert.equal(res.status, 130, res.error + res.output)
    afterDisplay(res.output)
    assert.deepEqual(list(), ['review.json'])
})

test('off a terminal, respond prints only the written path', () => {
    const { run } = setup()
    const res = run(ARGS)
    assert.equal(res.status, 0, res.stderr)
    assert.equal(res.stdout, `${RESPONSE}\n`)
    assert.ok(!res.stderr.includes('\x1b'))
})

test('off a terminal, a retried and failed run draws nothing', () => {
    const { run } = setup([SKIPS, TWICE, UNKNOWN])
    const res = run(ARGS)
    assert.equal(res.status, 1)
    assert.equal(res.stdout, '')
    assert.ok(!res.stderr.includes('\x1b'))
})

test('reads the responses from a stream of events', () => {
    const responses = [answer('AUD-001'), answer('ADV-001')]
    const { run, read } = setup([streamJson({ responses })])
    const res = run(ARGS)
    assert.equal(res.status, 0, res.stderr)
    assert.equal(res.stdout.trim(), RESPONSE)
    const file = read('response_01.json')
    assert.deepEqual(file.responses, responses)
})

const toolUse = (name:string, input:object) => ({
    type: 'assistant',
    message: {
        role: 'assistant',
        content: [{ type: 'tool_use', id: 'toolu_1', name, input }]
    }
})

// A stream of `events`, ending in a valid answer.
const answering = (events:(object|string)[]) => streamJson(
    { responses: [answer('AUD-001'), answer('ADV-001')] },
    events)

test('on a terminal, respond shows the files claude reads', async () => {
    const res = await respondInPty(setup([answering([
        toolUse('Read', { file_path: 'src/quokka-4417.ts' })
    ])]))
    assert.equal(res.status, 0, res.error + res.output)
    assert.ok(res.output.includes('quokka-4417.ts'))
})

// Each is valid JSON of a shape the stream should never have.
const MALFORMED = [
    'null',
    '[1]',
    { type: 'assistant', message: null },
    { type: 'assistant', message: { content: 'text' } },
    { type: 'assistant', message: { content: [null, { type: 'text' }] } },
    toolUse('constructor', {}),
    toolUse('Read', { file_path: 7 }),
    { type: 'system', subtype: 'api_retry', error: {} }
]

test('a malformed event does not fail the run', () => {
    const { run } = setup([answering(MALFORMED)])
    const res = run(ARGS)
    assert.equal(res.status, 0, res.stderr)
})

test('on a terminal, a malformed event does not fail the run', async () => {
    const res = await respondInPty(setup([answering(MALFORMED)]))
    assert.equal(res.status, 0, res.error + res.output)
    afterDisplay(res.output)
})

test('on a terminal, respond shows what claude writes', async () => {
    const res = await respondInPty(setup([answering([
        {
            type: 'assistant',
            message: {
                content: [{ type: 'text', text: 'one\nquokka-text-4417' }]
            }
        },
        { type: 'system', subtype: 'api_retry', error: 'quokka-retry-4417' },
        'quokka-stray-4417',
        toolUse('Grep', { pattern: 'quokka-grep', path: 'quokka-dir' }),
        toolUse('Glob', { pattern: 'quokka-glob' })
    ])]))
    assert.equal(res.status, 0, res.error + res.output)
    for (const data of [
        'quokka-text-4417', 'quokka-retry-4417', 'quokka-stray-4417',
        'quokka-grep', 'quokka-dir', 'quokka-glob'
    ]) {
        assert.ok(res.output.includes(data), data)
    }
})

test('on a terminal, a line split across reads is shown', async () => {
    // Too long for one read of the pipe, and no newline at the end.
    const event = toolUse('Read', {
        padding: 'x'.repeat(200_000),
        file_path: 'quokka-4417.ts'
    })
    const res = await respondInPty(setup(
        [JSON.stringify(event)],
        { exitCode: 1 }))
    assert.equal(res.status, 1, res.error + res.output)
    assert.ok(res.output.includes('quokka-4417.ts'))
})

const STREAMED = answering([
    toolUse('Read', { file_path: 'src/quokka-4417.ts' }),
    {
        type: 'assistant',
        message: { content: [{ type: 'text', text: 'quokka-text-4417' }] }
    }
])

test('off a terminal, none of the streamed activity is written', () => {
    const { run } = setup([STREAMED])
    const res = run(ARGS)
    assert.equal(res.status, 0, res.stderr)
    assert.equal(res.stdout, `${RESPONSE}\n`)
    assert.ok(!res.stderr.includes('\x1b'))
    assert.ok(!res.stderr.includes('quokka'))
})

test('on a terminal, a streamed log is erased at the end', async () => {
    const res = await respondInPty(setup([STREAMED]))
    assert.equal(res.status, 0, res.error + res.output)
    assert.ok(afterDisplay(res.output)
        .includes(RESPONSE))
    // The last repaint starts by erasing the one before it.
    const last = res.output.slice(res.output.lastIndexOf('\x1b[0J'))
    assert.ok(!last.includes('quokka'), last)
})

test('on a terminal, narrowing erases every wrapped row', async () => {
    // One call waiting for a second keeps the harness running.
    const { dir, harness } = setup([VALID], { waitFor: 2 })
    const narrow = 30
    const isNarrow = ({ lines }:{ lines:string[] }) =>
        lines.every(line => line.length <= narrow)
    let resized = false
    let typed = false
    const res = await runBinInPty(RESPOND_BIN, ARGS, {
        cwd: dir,
        pathDirs: [harness.dir],
        onOutput: (output, send, resize) => {
            if (!resized && output.includes('claude-opus-5-5')) {
                resized = true
                resize(narrow)
            } else if (resized && !typed &&
                    paints(`${output}\x1b[?25h`).some(p =>
                        p.up && p.lines.length && isNarrow(p))) {
                typed = true
                send('\x03')
            }
        }
    })
    assert.equal(res.status, 130, res.error + res.output)
    const all = paints(res.output)
    const first = all.findIndex(isNarrow)
    assert.ok(first > 0, res.output)
    // A terminal that reflows wraps the wide lines already on screen.
    const rows = all[first - 1].lines.reduce(
        (sum, line) => sum + Math.max(1, Math.ceil(line.length / narrow)), 0)
    assert.ok(rows > all[first - 1].lines.length, 'nothing wrapped')
    assert.equal(all[first].up, rows, res.output)
})
