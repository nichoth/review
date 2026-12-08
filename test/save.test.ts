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

const CODE_TEXT = 'export const a = 1\n'

const seen = (id:string, persona:string) => ({ ...finding(id), persona })

const codeReview = (extra:object = {}) => ({
    code: 'src/run.ts',
    summary: 'sum',
    findings: [seen('F-001', 'Auditor'), seen('F-002', 'Pragmatist')],
    ...extra
})

function setupCode () {
    const base = setup()
    fs.mkdirSync(path.join(base.dir, 'src'))
    fs.writeFileSync(path.join(base.dir, 'src', 'run.ts'), CODE_TEXT)
    const readAt = (...parts:string[]) => JSON.parse(
        fs.readFileSync(path.join(base.dir, ...parts), 'utf8'))
    return { ...base, readAt }
}

test('a code review is saved into .scratch with its personas', () => {
    const { run, temp, harness, readAt } = setupCode()
    const res = run([temp(codeReview()), ...MODEL])
    assert.equal(res.status, 0, res.stderr)
    const file = readAt('.scratch', 'run.ts.review-1.json')
    assert.equal(file.code, '../src/run.ts')
    assert.equal(file.codeSha256, sha(CODE_TEXT))
    assert.equal(file.summary, 'sum')
    assert.deepEqual(file.findings.map((f:{ persona:string }) => f.persona),
        ['Auditor', 'Pragmatist'])
    assert.equal(file.spec, undefined)
    assert.equal(file.specSha256, undefined)
    assert.deepEqual(harness.calls(), [])
})

for (const target of ['src', './src/', '.']) {
    test(`saving ${target} names and hashes it as review does`, () => {
        const dir = tempDir()
        // Outside `dir`, so neither is ever part of the Target.
        const outside = tempDir()
        fs.mkdirSync(path.join(dir, 'src'))
        fs.writeFileSync(path.join(dir, 'src', 'run.ts'), CODE_TEXT)
        execFileSync('git', ['init', '-q'], { cwd: dir })
        const answers = [JSON.stringify({
            structured_output: { summary: 's', findings: [] }
        })]
        const harness = installFakeHarness(outside, 'claude', {
            personas: {
                auditor: answers, adversary: answers, pragmatist: answers
            }
        })
        const temp = path.join(outside, 'out.json')
        fs.writeFileSync(temp, JSON.stringify(codeReview({ code: target })))
        const run = (args:string[]) => {
            const res = runBin(REVIEW_BIN, [...args, ...MODEL],
                { cwd: dir, pathDirs: [harness.dir] })
            assert.equal(res.status, 0, res.stderr)
            const written = res.stdout.trim()
            return {
                written,
                file: JSON.parse(fs.readFileSync(
                    path.join(dir, written), 'utf8'))
            }
        }
        const reviewed = run([target])
        const saved = run(['save', temp])
        assert.equal(saved.written,
            reviewed.written.replace('review-1', 'review-2'))
        assert.equal(saved.file.code, reviewed.file.code)
        assert.equal(typeof saved.file.codeSha256, 'string')
        assert.equal(saved.file.codeSha256, reviewed.file.codeSha256)
    })
}

test('an empty directory is not saved as a code review', () => {
    const { dir, run, temp } = setupCode()
    fs.mkdirSync(path.join(dir, 'empty'))
    const res = run([temp(codeReview({ code: 'empty' })), ...MODEL])
    assert.notEqual(res.status, 0)
    assert.ok(!fs.existsSync(path.join(dir, '.scratch')))
})

test('a spec file given as code is rejected', () => {
    const { dir, run, temp } = setupCode()
    const res = run([temp(codeReview({ code: 'docs/auth.md' })), ...MODEL])
    assert.notEqual(res.status, 0)
    assert.ok(!fs.existsSync(path.join(dir, '.scratch')))
})

test('a spec beside the code is recorded with its hash', () => {
    const { run, temp, readAt } = setupCode()
    const out = temp(codeReview({ spec: 'docs/auth.md' }))
    const res = run([out, ...MODEL])
    assert.equal(res.status, 0, res.stderr)
    const file = readAt('.scratch', 'run.ts.review-1.json')
    assert.equal(file.code, '../src/run.ts')
    assert.equal(file.spec, '../docs/auth.md')
    assert.equal(file.specSha256, sha(SPEC_TEXT))
})

for (const spec of ['docs/gone.md', '', null]) {
    test(`a code review with spec ${JSON.stringify(spec)} fails`, () => {
        const { dir, run, temp } = setupCode()
        const res = run([temp(codeReview({ spec })), ...MODEL])
        assert.notEqual(res.status, 0)
        assert.ok(!fs.existsSync(path.join(dir, '.scratch')))
    })
}

test('--out writes a code review into that directory', () => {
    const { dir, run, temp, readAt } = setupCode()
    const res = run([temp(codeReview()), ...MODEL, '--out', 'out/reviews'])
    assert.equal(res.status, 0, res.stderr)
    const file = readAt('out', 'reviews', 'run.ts.review-1.json')
    assert.equal(file.code, '../../src/run.ts')
    assert.ok(!fs.existsSync(path.join(dir, '.scratch')))
})

test('--out writes a spec review into that directory', () => {
    const { run, temp, list, readAt } = setupCode()
    const out = temp({
        spec: 'docs/auth.md', summary: 's', findings: [finding('F-001')]
    })
    const res = run([out, ...MODEL, '--out', 'reviews'])
    assert.equal(res.status, 0, res.stderr)
    const file = readAt('reviews', 'auth.review-1.json')
    assert.equal(file.spec, '../docs/auth.md')
    assert.equal(file.specSha256, sha(SPEC_TEXT))
    assert.deepEqual(list(), ['auth.md'])
})

test('--out is rejected when saving a response', () => {
    const { dir, run, temp, list } = setup()
    fs.writeFileSync(path.join(dir, 'docs', 'auth.review-1.json'),
        JSON.stringify(reviewFileJson()))
    const before = list()
    const out = temp({
        review: 'docs/auth.review-1.json',
        responses: [answer('F-001'), answer('F-002')]
    })
    const res = run([out, ...MODEL, '--out', 'reviews'])
    assert.notEqual(res.status, 0)
    assert.deepEqual(list(), before)
    assert.ok(!fs.existsSync(path.join(dir, 'reviews')))
})

const BAD_PERSONAS:[string, object][] = [
    ['missing', finding('F-002')],
    ['unknown', seen('F-002', 'Optimist')],
    ['lower case', seen('F-002', 'auditor')]
]

for (const [name, bad] of BAD_PERSONAS) {
    test(`a code finding with a ${name} persona writes nothing`, () => {
        const { dir, run, temp } = setupCode()
        const out = temp(codeReview({
            findings: [seen('F-001', 'Adversary'), bad]
        }))
        const res = run([out, ...MODEL])
        assert.notEqual(res.status, 0)
        assert.ok(!fs.existsSync(path.join(dir, '.scratch')))
    })
}

// A saved code review of `src/run.ts`, answered by a temp file.
function setupAnswer (reviewExtra:object = {}) {
    const base = setupCode()
    const review = {
        ...reviewFileJson(),
        spec: undefined,
        specSha256: undefined,
        code: '../src/run.ts',
        codeSha256: sha(CODE_TEXT),
        findings: [seen('F-001', 'Auditor'), seen('F-002', 'Adversary')],
        ...reviewExtra
    }
    const scratch = path.join(base.dir, '.scratch')
    fs.mkdirSync(scratch)
    fs.writeFileSync(path.join(scratch, 'run.ts.review-1.json'),
        JSON.stringify(review))
    const out = base.temp({
        review: '.scratch/run.ts.review-1.json',
        responses: [answer('F-001'), answer('F-002')]
    })
    const answerIt = () => base.run([out, ...MODEL])
    const response = () =>
        base.readAt('.scratch', 'run.ts.review-1.response-1.json')
    return { ...base, scratch, answerIt, response }
}

test('a response to a code review is saved next to it', () => {
    const { harness, answerIt, response } = setupAnswer()
    const res = answerIt()
    assert.equal(res.status, 0, res.stderr)
    const file = response()
    assert.equal(file.code, '../src/run.ts')
    assert.equal(file.codeChanged, false)
    assert.equal(file.review, 'run.ts.review-1.json')
    assert.equal(file.responses.length, 2)
    assert.ok(!('spec' in file))
    assert.ok(!('specChanged' in file))
    assert.deepEqual(harness.calls(), [])
})

test('a response keeps the spec of a code review', () => {
    const { spec, answerIt, response } = setupAnswer({
        spec: '../docs/auth.md', specSha256: sha(SPEC_TEXT)
    })
    fs.writeFileSync(spec, SPEC_TEXT + 'edited\n')
    const res = answerIt()
    assert.equal(res.status, 0, res.stderr)
    const file = response()
    assert.equal(file.spec, '../docs/auth.md')
    assert.equal(file.specChanged, true)
    assert.equal(file.codeChanged, false)
})

test('codeChanged is true after the reviewed file changes', () => {
    const { dir, answerIt, response } = setupAnswer()
    fs.appendFileSync(path.join(dir, 'src', 'run.ts'), '// edited\n')
    const res = answerIt()
    assert.equal(res.status, 0, res.stderr)
    assert.equal(response().codeChanged, true)
})

test('codeChanged is null when the review has no codeSha256', () => {
    const { answerIt, response } = setupAnswer({
        code: '../src', codeSha256: null
    })
    const res = answerIt()
    assert.equal(res.status, 0, res.stderr)
    assert.equal(response().codeChanged, null)
})

for (const codeSha256 of [sha(CODE_TEXT), null]) {
    const kind = codeSha256 === null ? 'no' : 'a'
    test(`missing code with ${kind} hash writes nothing`, () => {
        const { dir, scratch, answerIt } = setupAnswer({ codeSha256 })
        fs.rmSync(path.join(dir, 'src', 'run.ts'))
        const res = answerIt()
        assert.notEqual(res.status, 0)
        assert.deepEqual(fs.readdirSync(scratch), ['run.ts.review-1.json'])
    })
}

test('a code review can be saved into the directory it is of', () => {
    const { dir, run, temp } = setup()
    execFileSync('git', ['init', '-q'], { cwd: dir })
    fs.mkdirSync(path.join(dir, 'src'))
    fs.writeFileSync(path.join(dir, 'src', 'a.ts'), 'a\n')
    const out = temp({
        code: 'src',
        summary: 'sum',
        findings: [{ ...finding('F-001'), persona: 'Auditor' }]
    })
    const save = () => {
        const res = run([out, '--out', 'src', ...MODEL])
        assert.equal(res.status, 0, res.stderr)
        return JSON.parse(fs.readFileSync(
            path.resolve(dir, res.stdout.trim()), 'utf8'))
    }
    const first = save()
    assert.equal(first.code, '.')
    assert.equal(save().codeSha256, first.codeSha256)
})

test('a spec response records the commit of the spec', () => {
    const { dir, run, temp } = setup()
    const docs = path.join(dir, 'docs')
    const git = (...args:string[]) => execFileSync('git', [
        '-c', 'user.name=t', '-c', 'user.email=t@t', ...args
    ], { cwd: docs, encoding: 'utf8' }).trim()
    git('init', '-q')
    git('add', '.')
    git('commit', '-q', '-m', 'x')
    const reviews = path.join(dir, 'reviews')
    fs.mkdirSync(reviews)
    fs.writeFileSync(path.join(reviews, 'auth.review-1.json'),
        JSON.stringify({
            spec: '../docs/auth.md',
            specSha256: sha(SPEC_TEXT),
            model: 'claude-opus-5-5',
            harness: 'claude',
            effort: null,
            commit: null,
            createdAt: '2026-01-01T00:00:00.000Z',
            summary: 's',
            findings: [finding('F-001')]
        }))
    const out = temp({
        review: 'reviews/auth.review-1.json',
        responses: [{
            id: 'F-001',
            verdict: 'confirmed',
            reasoning: 'r',
            evidence: [],
            action: 'a'
        }]
    })
    const res = run([out, ...MODEL])
    assert.equal(res.status, 0, res.stderr)
    const file = JSON.parse(fs.readFileSync(
        path.resolve(dir, res.stdout.trim()), 'utf8'))
    assert.equal(file.commit, git('rev-parse', 'HEAD'))
})

test('an unreadable file in a Code directory is reported', {
    // The mode does not stop root from reading.
    skip: process.getuid?.() === 0
}, () => {
    const { dir, run, temp } = setup()
    execFileSync('git', ['init', '-q'], { cwd: dir })
    fs.mkdirSync(path.join(dir, 'src'))
    fs.writeFileSync(path.join(dir, 'src', 'a.ts'), 'a\n', { mode: 0 })
    const res = run([temp({
        code: 'src',
        summary: 'sum',
        findings: []
    }), ...MODEL])
    assert.equal(res.status, 1)
    // Reported by the command, not thrown out of it.
    assert.ok(res.stderr.startsWith('review: '), res.stderr)
    assert.ok(!fs.existsSync(path.join(dir, '.scratch')))
})
