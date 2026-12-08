import { test } from 'node:test'
import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { createHash } from 'node:crypto'
import {
    installFakeHarness,
    type FakeHarnessOptions,
    type Persona
} from './helpers/fake-harness.ts'
import {
    RESPOND_BIN,
    REVIEW_BIN,
    runBin,
    tempDir
} from './helpers/run.ts'

const CODE_TEXT = 'export const one = 1\n'

const finding = (id:string, title:string) => ({
    id,
    title,
    severity: 'medium',
    description: 'd',
    evidence: ['src/run.ts:1'],
    recommendation: 'r'
})

const output = (content:object) =>
    JSON.stringify({ structured_output: content })

const GOOD:Record<Persona, string[]> = {
    auditor: [output({
        summary: 'auditor-summary',
        findings: [finding('F-001', 'a1'), finding('F-002', 'a2')]
    })],
    adversary: [output({
        summary: 'adversary-summary',
        findings: [finding('F-001', 'b1')]
    })],
    pragmatist: [output({
        summary: 'pragmatist-summary',
        findings: [finding('F-007', 'c1'), finding('F-003', 'c2')]
    })]
}

function setup (opts:FakeHarnessOptions = { personas: GOOD }) {
    const dir = tempDir()
    fs.mkdirSync(path.join(dir, 'src'))
    const code = path.join(dir, 'src', 'run.ts')
    fs.writeFileSync(code, CODE_TEXT)
    const harness = installFakeHarness(dir, 'claude', opts)
    const run = (args:string[]) => runBin(REVIEW_BIN, args, {
        cwd: dir,
        pathDirs: [harness.dir]
    })
    const reviewPath = (n:number) =>
        path.join(dir, '.scratch', `run.ts.review-${n}.json`)
    const read = (n:number) =>
        JSON.parse(fs.readFileSync(reviewPath(n), 'utf8'))
    return { dir, code, harness, run, reviewPath, read }
}

const ARGS = ['src/run.ts', '-m', 'claude-opus-5-5']

test('writes a code review into .scratch under the cwd', () => {
    const { run, reviewPath } = setup()
    const res = run(ARGS)
    assert.equal(res.status, 0, res.stderr)
    assert.ok(fs.existsSync(reviewPath(1)))
})

test('a second run writes review-2 and leaves review-1 alone', () => {
    const { run, reviewPath } = setup()
    assert.equal(run(ARGS).status, 0)
    const first = fs.readFileSync(reviewPath(1), 'utf8')
    assert.equal(run(ARGS).status, 0)
    assert.ok(fs.existsSync(reviewPath(2)))
    assert.equal(fs.readFileSync(reviewPath(1), 'utf8'), first)
})

test('runs each Persona once, from the cwd, as the reviewer', () => {
    const { dir, harness, run, read } = setup({
        personas: GOOD,
        // Fails unless all three runs are in flight at once.
        waitFor: 3
    })
    fs.mkdirSync(path.join(dir, '.git'))
    fs.writeFileSync(path.join(dir, '.review.json'), JSON.stringify({
        reviewer: { model: 'claude-sonnet-5-5', effort: 'high' },
        responder: { model: 'claude-opus-5-5' }
    }))
    const res = run(['src/run.ts'])
    assert.equal(res.status, 0, res.stderr)

    const calls = harness.calls()
    assert.equal(calls.length, 3)
    assert.deepEqual(harness.cwds(), [dir, dir, dir])
    for (const call of calls) {
        assert.equal(call[call.indexOf('--model') + 1], 'claude-sonnet-5-5')
        assert.equal(call[call.indexOf('--effort') + 1], 'high')
    }
    assert.equal(read(1).model, 'claude-sonnet-5-5')
    assert.equal(read(1).effort, 'high')
})

test('records the code path and hash, and no spec fields', () => {
    const { run, read } = setup()
    assert.equal(run(ARGS).status, 0)
    const review = read(1)
    assert.equal(review.code, '../src/run.ts')
    assert.equal(
        review.codeSha256,
        createHash('sha256').update(CODE_TEXT).digest('hex'))
    assert.ok(!('spec' in review))
    assert.ok(!('specSha256' in review))
    assert.equal(review.harness, 'claude')
    assert.equal(review.commit, null)
    assert.ok(!Number.isNaN(Date.parse(review.createdAt)))
})

const SPEC_TEXT = '# Run\n\nExport the number one.\n'

function writeSpec (dir:string):string {
    fs.mkdirSync(path.join(dir, 'docs'))
    const spec = path.join(dir, 'docs', 'run.md')
    fs.writeFileSync(spec, SPEC_TEXT)
    return spec
}

test('--spec records the spec path and hash beside the code', () => {
    const { dir, run, read } = setup()
    writeSpec(dir)
    const res = run([...ARGS, '--spec', 'docs/run.md'])
    assert.equal(res.status, 0, res.stderr)
    const review = read(1)
    assert.equal(review.code, '../src/run.ts')
    assert.equal(
        review.codeSha256,
        createHash('sha256').update(CODE_TEXT).digest('hex'))
    assert.equal(review.spec, '../docs/run.md')
    assert.equal(
        review.specSha256,
        createHash('sha256').update(SPEC_TEXT).digest('hex'))
})

test('--spec gives every Persona run the spec path', () => {
    const { dir, harness, run } = setup()
    const spec = writeSpec(dir)
    const res = run([...ARGS, '--spec', 'docs/run.md'])
    assert.equal(res.status, 0, res.stderr)
    const prompts = harness.calls().map(c => c[c.indexOf('-p') + 1]!)
    assert.equal(prompts.length, 3)
    for (const prompt of prompts) assert.ok(prompt.includes(spec))
})

test('--spec with a Spec Target fails before the harness', () => {
    const { dir, harness, run } = setup({ outputs: GOOD.adversary })
    writeSpec(dir)
    fs.writeFileSync(path.join(dir, 'docs', 'other.md'), '# Other\n')
    const res = run([
        'docs/run.md', '-m', 'claude-opus-5-5', '--spec', 'docs/other.md'
    ])
    assert.notEqual(res.status, 0)
    assert.equal(harness.calls().length, 0)
    assert.ok(!fs.existsSync(path.join(dir, 'docs', 'run.review-1.json')))
})

test('an unreadable --spec file fails before the harness', () => {
    const { dir, harness, run } = setup()
    const res = run([...ARGS, '--spec', 'docs/nope.md'])
    assert.notEqual(res.status, 0)
    // A reported error, not a crash.
    assert.match(res.stderr, /^review: /)
    assert.equal(harness.calls().length, 0)
    assert.ok(!fs.existsSync(path.join(dir, '.scratch')))
})

test('merges findings in Persona order with new ids', () => {
    const { run, read } = setup()
    assert.equal(run(ARGS).status, 0)
    const { findings, summary } = read(1)
    assert.deepEqual(
        findings.map((f:{ id:string, title:string, persona:string }) =>
            [f.id, f.title, f.persona]),
        [
            ['F-001', 'a1', 'Auditor'],
            ['F-002', 'a2', 'Auditor'],
            ['F-003', 'b1', 'Adversary'],
            ['F-004', 'c1', 'Pragmatist'],
            ['F-005', 'c2', 'Pragmatist']
        ])
    // Each summary is present, labelled, in Persona order.
    assert.match(summary, new RegExp('Auditor.*auditor-summary.*' +
        'Adversary.*adversary-summary.*' +
        'Pragmatist.*pragmatist-summary', 's'))
})

// Each bad answer breaks a different field.
const BAD_SUMMARY = output({ summary: 1, findings: [] })
const BAD_FINDINGS = output({ summary: 'x', findings: 'none' })
const BAD_ID = output({ summary: 'x', findings: [finding('nope', 't')] })

test('a Persona with invalid output is retried with its errors', () => {
    const { harness, run, read } = setup({
        personas: { ...GOOD, adversary: [BAD_FINDINGS, ...GOOD.adversary] }
    })
    const res = run(ARGS)
    assert.equal(res.status, 0, res.stderr)
    assert.equal(read(1).findings.length, 5)

    const calls = harness.calls()
    assert.equal(calls.length, 4)
    // Only the Adversary's retry is told about its bad field.
    const told = calls.map(c => c[c.indexOf('-p') + 1]!)
        .filter(p => p.includes('findings must be an array'))
    assert.equal(told.length, 1)
    assert.ok(told[0]!.split('\n').includes('# Persona: Adversary'))
})

test('one failing Persona fails the run and keeps its raw output', () => {
    const { dir, harness, run, reviewPath } = setup({
        personas: {
            ...GOOD,
            pragmatist: [BAD_SUMMARY, BAD_FINDINGS, BAD_ID]
        }
    })
    const res = run(ARGS)
    assert.notEqual(res.status, 0)
    assert.equal(harness.calls().length, 5)
    assert.ok(!fs.existsSync(reviewPath(1)))
    const log = path.join(dir, '.scratch', 'run.ts.review-1.failed.log')
    assert.ok(fs.readFileSync(log, 'utf8').includes(BAD_ID))
})

test('markdown and text files are still reviewed as a Spec', () => {
    for (const name of ['auth.md', 'auth.markdown', 'auth.txt']) {
        const { dir, harness, run } = setup({ outputs: GOOD.adversary })
        fs.mkdirSync(path.join(dir, 'docs'))
        fs.writeFileSync(path.join(dir, 'docs', name), '# Auth\n')
        const res = run([`docs/${name}`, '-m', 'claude-opus-5-5'])
        assert.equal(res.status, 0, res.stderr)
        assert.equal(harness.calls().length, 1)
        assert.deepEqual(harness.cwds(), [path.join(dir, 'docs')])
        const review = JSON.parse(fs.readFileSync(
            path.join(dir, 'docs', 'auth.review-1.json'), 'utf8'))
        assert.equal(review.spec, name)
        assert.ok(review.specSha256)
        assert.ok(!('code' in review))
        assert.ok(!('persona' in review.findings[0]))
        assert.ok(!fs.existsSync(path.join(dir, '.scratch')))
    }
})

test('a code path that does not exist fails before the harness', () => {
    const { dir, harness, run } = setup()
    const res = run(['src/nope.ts', '-m', 'claude-opus-5-5'])
    assert.notEqual(res.status, 0)
    assert.equal(harness.calls().length, 0)
    assert.ok(!fs.existsSync(path.join(dir, '.scratch')))
})

test('respond rejects a review with neither spec nor code', () => {
    const { dir, harness, run, read, reviewPath } = setup()
    assert.equal(run(ARGS).status, 0)
    const { code: _code, ...neither } = read(1)
    fs.writeFileSync(reviewPath(1), JSON.stringify(neither))
    const res = runBin(RESPOND_BIN, [reviewPath(1), '-m', 'opus'], {
        cwd: dir,
        pathDirs: [harness.dir]
    })
    assert.notEqual(res.status, 0)
    // The validator names the two fields, rather than crashing later.
    assert.match(res.stderr, /spec or code/)
    assert.equal(harness.calls().length, 3)
})

test('--code on a code file writes the same review as without it', () => {
    const { run, read } = setup()
    assert.equal(run(ARGS).status, 0)
    const res = run([...ARGS, '--code'])
    assert.equal(res.status, 0, res.stderr)
    const { createdAt: _first, ...plain } = read(1)
    const { createdAt: _second, ...flagged } = read(2)
    assert.deepEqual(flagged, plain)
})

test('--out writes the code review there, creating the directory', () => {
    const { dir, run } = setup()
    const res = run([...ARGS, '--out', 'reviews'])
    assert.equal(res.status, 0, res.stderr)
    const review = JSON.parse(fs.readFileSync(
        path.join(dir, 'reviews', 'run.ts.review-1.json'), 'utf8'))
    assert.equal(review.code, '../src/run.ts')
    assert.ok(!fs.existsSync(path.join(dir, '.scratch')))
})

test('--out takes the failed log too', () => {
    const { dir, run } = setup({
        personas: {
            ...GOOD,
            pragmatist: [BAD_SUMMARY, BAD_FINDINGS, BAD_ID]
        }
    })
    assert.notEqual(run([...ARGS, '--out', 'a/b']).status, 0)
    assert.deepEqual(fs.readdirSync(path.join(dir, 'a', 'b')),
        ['run.ts.review-1.failed.log'])
})

test('an --out that is a file fails before the harness starts', () => {
    const { dir, harness, run } = setup()
    fs.writeFileSync(path.join(dir, 'reviews'), '')
    const res = run([...ARGS, '--out', 'reviews'])
    assert.notEqual(res.status, 0)
    assert.match(res.stderr, /^review: /)
    assert.equal(harness.calls().length, 0)
})
