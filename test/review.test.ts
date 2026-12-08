import { test } from 'node:test'
import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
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

// What `claude -p --output-format json` prints.
const CLAUDE_OUTPUT = JSON.stringify({ structured_output: CONTENT })

function setup (opts?:{ outputs?:string[] }) {
    const dir = tempDir()
    fs.mkdirSync(path.join(dir, 'docs'))
    const spec = path.join(dir, 'docs', 'auth.md')
    fs.writeFileSync(spec, '# Auth\n\nSome spec text.\n')
    const harness = installFakeHarness(dir, 'claude', {
        outputs: opts?.outputs ?? [CLAUDE_OUTPUT]
    })
    const run = (args:string[]) => runBin(REVIEW_BIN, args, {
        cwd: dir,
        pathDirs: [harness.dir]
    })
    return { dir, spec, harness, run }
}

const ARGS = ['docs/auth.md', 'claude', '-m', 'claude-opus-5-5']

test('writes a Review File next to the spec', () => {
    const { dir, run } = setup()
    const res = run(ARGS)
    assert.equal(res.status, 0, res.stderr)

    const file = path.join(dir, 'docs', 'auth.review-1.json')
    const review = JSON.parse(fs.readFileSync(file, 'utf8'))
    assert.equal(review.summary, CONTENT.summary)
    assert.deepEqual(review.findings, CONTENT.findings)
})

const reviewFile = (dir:string, n:number) =>
    path.join(dir, 'docs', `auth.review-${n}.json`)

test('a second run writes review-2 and leaves review-1 alone', () => {
    const { dir, run } = setup()
    assert.equal(run(ARGS).status, 0)
    const first = fs.readFileSync(reviewFile(dir, 1), 'utf8')
    assert.equal(run(ARGS).status, 0)
    assert.ok(fs.existsSync(reviewFile(dir, 2)))
    assert.equal(fs.readFileSync(reviewFile(dir, 1), 'utf8'), first)
})

test('numbers after the highest existing review', () => {
    const { dir, run } = setup()
    fs.writeFileSync(reviewFile(dir, 1), 'one')
    fs.writeFileSync(reviewFile(dir, 3), 'three')
    assert.equal(run(ARGS).status, 0)
    assert.ok(fs.existsSync(reviewFile(dir, 4)))
    assert.equal(fs.readFileSync(reviewFile(dir, 1), 'utf8'), 'one')
    assert.equal(fs.readFileSync(reviewFile(dir, 3), 'utf8'), 'three')
})

test('a file that appears mid-run is not overwritten', () => {
    // The harness creates review-1 while it runs, after numbering
    // would already have picked 1.
    const { dir, spec, harness, run } = setup()
    const target = reviewFile(dir, 1)
    fs.writeFileSync(path.join(harness.dir, 'claude'), `#!${process.execPath}
require('node:fs').writeFileSync(${JSON.stringify(target)}, 'raced')
process.stdout.write(${JSON.stringify(CLAUDE_OUTPUT)})
`, { mode: 0o755 })
    assert.equal(run(ARGS).status, 0)
    assert.equal(fs.readFileSync(target, 'utf8'), 'raced')
    assert.ok(fs.existsSync(reviewFile(dir, 2)))
    assert.ok(fs.existsSync(spec))
})

test('records metadata outside a git repo', () => {
    const { dir, spec, run } = setup()
    assert.equal(run(ARGS).status, 0)
    const review = JSON.parse(fs.readFileSync(reviewFile(dir, 1), 'utf8'))
    assert.equal(review.spec, 'auth.md')
    assert.equal(
        review.specSha256,
        createHash('sha256').update(fs.readFileSync(spec)).digest('hex'))
    assert.equal(review.model, 'claude-opus-5-5')
    assert.equal(review.harness, 'claude')
    assert.equal(review.effort, null)
    assert.equal(review.commit, null)
    assert.ok(!Number.isNaN(Date.parse(review.createdAt)))
})

test('records HEAD as the commit inside a git repo', () => {
    const { dir, run } = setup()
    const git = (...a:string[]) => execFileSync('git', ['-C', dir, ...a], {
        encoding: 'utf8'
    }).trim()
    git('init', '-q')
    git('add', '.')
    git('-c', 'user.name=t', '-c', 'user.email=t@example.com',
        'commit', '-q', '-m', 'init')
    assert.equal(run(ARGS).status, 0)
    const review = JSON.parse(fs.readFileSync(reviewFile(dir, 1), 'utf8'))
    assert.equal(review.commit, git('rev-parse', 'HEAD'))
})

test('passes model, a read-only mode and the schema to the harness', () => {
    const { harness, run } = setup()
    assert.equal(run(ARGS).status, 0)
    const [call] = harness.calls()
    assert.ok(call)
    const at = call.indexOf('--model')
    assert.equal(call[at + 1], 'claude-opus-5-5')
    assert.equal(call[call.indexOf('--permission-mode') + 1], 'plan')
    const schema = JSON.parse(call[call.indexOf('--json-schema') + 1]!)
    assert.ok(schema.properties.findings)
})

test('does not change the spec', () => {
    const { spec, run } = setup()
    const before = fs.readFileSync(spec)
    assert.equal(run(ARGS).status, 0)
    assert.deepEqual(fs.readFileSync(spec), before)
})

test('a missing spec fails without calling the harness', () => {
    const { harness, run } = setup()
    const res = run(['docs/nope.md', 'claude', '-m', 'claude-opus-5-5'])
    assert.notEqual(res.status, 0)
    assert.equal(harness.calls().length, 0)
})

test('an unreadable spec fails without calling the harness', (t) => {
    if (process.getuid?.() === 0) return t.skip('root can read anything')
    const { spec, harness, run } = setup()
    fs.chmodSync(spec, 0o000)
    const res = run(ARGS)
    assert.notEqual(res.status, 0)
    assert.equal(harness.calls().length, 0)
})

test('fails when claude is not on PATH', () => {
    const { dir, run: _run } = setup()
    const empty = fs.mkdtempSync(path.join(dir, 'empty-'))
    const res = runBin(REVIEW_BIN, ARGS, {
        cwd: dir,
        pathDirs: [empty],
        isolate: true
    })
    assert.notEqual(res.status, 0)
    assert.equal(fs.readdirSync(path.join(dir, 'docs')).length, 1)
})

test('invalid output exits non-zero and writes no review', () => {
    const bad = JSON.stringify({ structured_output: { summary: 'x' } })
    const { dir, run } = setup({ outputs: [bad] })
    const res = run(ARGS)
    assert.notEqual(res.status, 0)
    assert.ok(!fs.existsSync(reviewFile(dir, 1)))
})

test('uses reviewer settings from the config', () => {
    const { dir, harness, run } = setup()
    fs.mkdirSync(path.join(dir, '.git'))
    fs.writeFileSync(path.join(dir, '.review.json'), JSON.stringify({
        reviewer: {
            model: 'claude-sonnet-5-5',
            harness: 'claude',
            effort: 'high'
        }
    }))
    const res = run(['docs/auth.md'])
    assert.equal(res.status, 0, res.stderr)
    const call = harness.calls()[0]!
    assert.equal(call[call.indexOf('--model') + 1], 'claude-sonnet-5-5')
    assert.equal(call[call.indexOf('--effort') + 1], 'high')
    const review = JSON.parse(fs.readFileSync(reviewFile(dir, 1), 'utf8'))
    assert.equal(review.model, 'claude-sonnet-5-5')
    assert.equal(review.harness, 'claude')
    assert.equal(review.effort, 'high')
})

test('command line effort overrides reviewer effort', () => {
    const { dir, harness, run } = setup()
    fs.mkdirSync(path.join(dir, '.git'))
    fs.writeFileSync(path.join(dir, '.review.json'), JSON.stringify({
        reviewer: {
            model: 'claude-sonnet-5-5',
            harness: 'claude',
            effort: 'low'
        }
    }))
    const res = run(['docs/auth.md', '--effort', 'high'])
    assert.equal(res.status, 0, res.stderr)
    const call = harness.calls()[0]!
    assert.equal(call[call.indexOf('--model') + 1], 'claude-sonnet-5-5')
    assert.equal(call[call.indexOf('--effort') + 1], 'high')
    const review = JSON.parse(fs.readFileSync(reviewFile(dir, 1), 'utf8'))
    assert.equal(review.harness, 'claude')
    assert.equal(review.effort, 'high')
})

test('positional harness overrides the configured harness', () => {
    const { dir } = setup()
    const pi = installFakeHarness(dir, 'pi', {
        outputs: [JSON.stringify(CONTENT)]
    })
    fs.mkdirSync(path.join(dir, '.git'))
    fs.writeFileSync(path.join(dir, '.review.json'), JSON.stringify({
        reviewer: { model: 'custom-model', harness: 'claude', effort: 'low' }
    }))
    const res = runBin(REVIEW_BIN, ['docs/auth.md', 'pi'], {
        cwd: dir, pathDirs: [pi.dir]
    })
    assert.equal(res.status, 0, res.stderr)
    const call = pi.calls()[0]!
    assert.equal(call[call.indexOf('--model') + 1], 'custom-model')
    assert.equal(call[call.indexOf('--thinking') + 1], 'low')
    const review = JSON.parse(fs.readFileSync(reviewFile(dir, 1), 'utf8'))
    assert.equal(review.model, 'custom-model')
    assert.equal(review.harness, 'pi')
    assert.equal(review.effort, 'low')
})

test('explicit model ignores all configured reviewer settings', () => {
    const { dir, harness, run } = setup()
    fs.mkdirSync(path.join(dir, '.git'))
    fs.writeFileSync(path.join(dir, '.review.json'), JSON.stringify({
        reviewer: { model: 'other-model', harness: 'pi', effort: 'low' }
    }))
    const res = run(['docs/auth.md', '-m', 'claude-sonnet-5-5',
        '--effort', 'high'])
    assert.equal(res.status, 0, res.stderr)
    const call = harness.calls()[0]!
    assert.equal(call[call.indexOf('--model') + 1], 'claude-sonnet-5-5')
    assert.equal(call[call.indexOf('--effort') + 1], 'high')
    const review = JSON.parse(fs.readFileSync(reviewFile(dir, 1), 'utf8'))
    assert.equal(review.model, 'claude-sonnet-5-5')
    assert.equal(review.harness, 'claude')
    assert.equal(review.effort, 'high')
})

test('finds config from a subfolder', () => {
    const { dir, harness } = setup()
    fs.mkdirSync(path.join(dir, '.git'))
    fs.writeFileSync(path.join(dir, '.review.json'), JSON.stringify({
        reviewer: { model: 'claude-sonnet-5-5' }
    }))
    const res = runBin(REVIEW_BIN, ['auth.md'], {
        cwd: path.join(dir, 'docs'), pathDirs: [harness.dir]
    })
    assert.equal(res.status, 0, res.stderr)
    const call = harness.calls()[0]!
    assert.equal(call[call.indexOf('--model') + 1], 'claude-sonnet-5-5')
    const review = JSON.parse(fs.readFileSync(reviewFile(dir, 1), 'utf8'))
    assert.equal(review.model, 'claude-sonnet-5-5')
})

test('does not search above a git boundary', () => {
    for (const gitFile of [false, true]) {
        const { dir, harness } = setup()
        fs.writeFileSync(path.join(dir, '.review.json'), JSON.stringify({
            reviewer: { model: 'claude-sonnet-5-5' }
        }))
        const docs = path.join(dir, 'docs')
        const git = path.join(docs, '.git')
        if (gitFile) fs.writeFileSync(git, 'gitdir: elsewhere')
        else fs.mkdirSync(git)
        const res = runBin(REVIEW_BIN, ['auth.md'], {
            cwd: docs, pathDirs: [harness.dir]
        })
        assert.notEqual(res.status, 0)
        assert.match(res.stderr, /missing -m/)
        assert.deepEqual(harness.calls(), [])
    }
})

test('expands a configured model alias', () => {
    const { dir, harness, run } = setup()
    fs.mkdirSync(path.join(dir, '.git'))
    fs.writeFileSync(path.join(dir, '.review.json'), JSON.stringify({
        reviewer: { model: 'opus' }
    }))
    const res = run(['docs/auth.md'])
    assert.equal(res.status, 0, res.stderr)
    const call = harness.calls()[0]!
    assert.equal(call[call.indexOf('--model') + 1], 'claude-opus-5-5')
    const review = JSON.parse(fs.readFileSync(reviewFile(dir, 1), 'utf8'))
    assert.equal(review.model, 'claude-opus-5-5')
    assert.equal(review.harness, 'claude')
})

test('missing model and config fails before spawning', () => {
    const { dir, harness, run } = setup()
    fs.mkdirSync(path.join(dir, '.git'))
    const res = run(['docs/auth.md'])
    assert.notEqual(res.status, 0)
    assert.match(res.stderr, /missing -m <model>/)
    assert.match(res.stderr, /reviewer/)
    assert.deepEqual(harness.calls(), [])
})

test('invalid config fails even with an explicit model', () => {
    for (const [content, field] of [
        ['{', /\.review\.json/],
        [JSON.stringify({ reviewer: {} }), /reviewer\.model/],
        [JSON.stringify({ responder: { model: 42 } }), /responder\.model/]
    ] as const) {
        const { dir, harness, run } = setup()
        fs.mkdirSync(path.join(dir, '.git'))
        fs.writeFileSync(path.join(dir, '.review.json'), content)
        const res = run(ARGS)
        assert.notEqual(res.status, 0)
        assert.match(res.stderr, /\.review\.json/)
        assert.match(res.stderr, field)
        assert.deepEqual(harness.calls(), [])
    }
})

test('nearest config takes precedence over a parent config', () => {
    const { dir, harness } = setup()
    fs.mkdirSync(path.join(dir, '.git'))
    fs.writeFileSync(path.join(dir, '.review.json'), JSON.stringify({
        reviewer: { model: 'claude-opus-5-5' }
    }))
    fs.writeFileSync(path.join(dir, 'docs', '.review.json'), JSON.stringify({
        reviewer: { model: 'claude-sonnet-5-5' }
    }))
    const res = runBin(REVIEW_BIN, ['auth.md'], {
        cwd: path.join(dir, 'docs'), pathDirs: [harness.dir]
    })
    assert.equal(res.status, 0, res.stderr)
    const call = harness.calls()[0]!
    assert.equal(call[call.indexOf('--model') + 1], 'claude-sonnet-5-5')
})

test('rejects invalid config fields before spawning', () => {
    const fixtures:[string, string][] = [
        ['{', '.review.json'],
        ['[]', '.review.json'],
        [JSON.stringify({ extra: {} }), 'extra'],
        [JSON.stringify({ reviewer: { model: 'opus', extra: 1 } }),
            'reviewer.extra'],
        [JSON.stringify({ reviewer: {} }), 'reviewer.model'],
        [JSON.stringify({ reviewer: { model: 1 } }), 'reviewer.model'],
        [JSON.stringify({ reviewer: null }), 'reviewer'],
        [JSON.stringify({ reviewer: { model: 'opus', harness: 1 } }),
            'reviewer.harness'],
        [JSON.stringify({ reviewer: { model: 'opus', effort: 1 } }),
            'reviewer.effort']
    ]
    for (const [content, field] of fixtures) {
        const { dir, harness, run } = setup()
        fs.mkdirSync(path.join(dir, '.git'))
        const configPath = path.join(dir, '.review.json')
        fs.writeFileSync(configPath, content)
        const res = run(['docs/auth.md'])
        assert.notEqual(res.status, 0, content)
        assert.ok(res.stderr.includes(configPath), res.stderr)
        assert.ok(res.stderr.includes(field), res.stderr)
        assert.deepEqual(harness.calls(), [])
    }
})

test('explicit model still rejects invalid optional config fields', () => {
    const { dir, harness, run } = setup()
    fs.mkdirSync(path.join(dir, '.git'))
    const configPath = path.join(dir, '.review.json')
    fs.writeFileSync(configPath, JSON.stringify({
        reviewer: { model: 'opus', effort: 42 }
    }))
    const res = run(['docs/auth.md', '-m', 'opus'])
    assert.notEqual(res.status, 0)
    assert.ok(res.stderr.includes(configPath))
    assert.ok(res.stderr.includes('reviewer.effort'))
    assert.deepEqual(harness.calls(), [])
})

test('null and absent configured effort use the harness default', () => {
    for (const block of [
        { model: 'opus', effort: null },
        { model: 'opus' }
    ]) {
        const { dir, harness, run } = setup()
        fs.mkdirSync(path.join(dir, '.git'))
        fs.writeFileSync(path.join(dir, '.review.json'), JSON.stringify({
            reviewer: block
        }))
        const res = run(['docs/auth.md'])
        assert.equal(res.status, 0, res.stderr)
        assert.equal(harness.calls().length, 1)
        assert.ok(!harness.calls()[0]!.includes('--effort'))
        const review = JSON.parse(fs.readFileSync(reviewFile(dir, 1), 'utf8'))
        assert.equal(review.effort, null)
    }
})

test('--code on a spec fails before the harness starts', () => {
    const { dir, harness, run } = setup()
    const res = run([...ARGS, '--code'])
    assert.notEqual(res.status, 0)
    assert.equal(harness.calls().length, 0)
    assert.ok(!fs.existsSync(reviewFile(dir, 1)))
})

test('--out writes the spec review there, with a relative spec', () => {
    const { dir, harness, run } = setup()
    const res = run([...ARGS, '--out', 'reviews'])
    assert.equal(res.status, 0, res.stderr)
    const review = JSON.parse(fs.readFileSync(
        path.join(dir, 'reviews', 'auth.review-1.json'), 'utf8'))
    assert.equal(review.spec, '../docs/auth.md')
    assert.deepEqual(fs.readdirSync(path.join(dir, 'docs')), ['auth.md'])
    assert.deepEqual(harness.cwds(), [path.join(dir, 'docs')])
})

test('numbers a spec review by what is in --out', () => {
    const { dir, run } = setup()
    fs.mkdirSync(path.join(dir, 'reviews'))
    fs.writeFileSync(path.join(dir, 'reviews', 'auth.review-3.json'), '')
    fs.writeFileSync(reviewFile(dir, 7), '')
    assert.equal(run([...ARGS, '--out', 'reviews']).status, 0)
    assert.ok(fs.existsSync(
        path.join(dir, 'reviews', 'auth.review-4.json')))
})
