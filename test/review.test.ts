import { test } from 'node:test'
import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import {
    installFakeHarness,
    type FakeHarnessOptions,
    type Persona
} from './helpers/fake-harness.ts'
import {
    afterDisplay,
    CURSOR_HIDE,
    runBinInPty
} from './helpers/pty.ts'
import { streamJson } from './helpers/stream-json.ts'
import { answerOf, envelope, found } from './helpers/answers.ts'
import { REVIEW_BIN, runBin, tempDir } from './helpers/run.ts'

const FINDING = found({
    severity: 'critical',
    file: 'auth.md',
    line: 3,
    title: 'No error handling',
    detail: 'Failure paths are not described.',
    fix: 'Describe failures.',
    evidence: ['auth.md:3']
})
const CONTENT = { summary: 'The spec is thin.', findings: [FINDING] }

const NAMES = ['auditor', 'adversary', 'pragmatist'] as const
const VERDICTS = ['conditional', 'approve', 'reject']
const LABELS = ['Auditor', 'Adversary', 'Pragmatist']
const PREFIXES = ['AUD', 'ADV', 'PRA']

// Each Persona answers `CONTENT` under its own name and verdict.
const answers = (wrap:(content:object) => string) => Object.fromEntries(
    NAMES.map((name, i) => [name, [wrap(
        answerOf(name, { ...CONTENT, verdict: VERDICTS[i] }))]])
) as Record<Persona, string[]>

// A single envelope, which is a stream of one line.
const GOOD = answers(envelope)

// What the three answers merge to.
const SUMMARY = LABELS
    .map(name => `${name}: ${CONTENT.summary}`)
    .join('\n\n')
const FINDINGS = NAMES.map((persona, i) => (
    { id: `${PREFIXES[i]}-001`, ...FINDING, persona }))
function setup (opts?:FakeHarnessOptions) {
    const dir = tempDir()
    fs.mkdirSync(path.join(dir, 'docs'))
    const spec = path.join(dir, 'docs', 'auth.md')
    fs.writeFileSync(spec, '# Auth\n\nSome spec text.\n')
    const harness = installFakeHarness(dir, 'claude', {
        ...opts,
        personas: opts?.personas ?? GOOD
    })
    const run = (args:string[]) => runBin(REVIEW_BIN, args, {
        cwd: dir,
        pathDirs: [harness.dir]
    })
    return { dir, spec, harness, run }
}

const ARGS = ['docs/auth.md', 'claude', '-m', 'claude-opus-5-5']

test('writes a review directory in a folder beside the spec', () => {
    const { dir, run } = setup()
    const res = run(ARGS)
    assert.equal(res.status, 0, res.stderr)
    assert.deepEqual(
        fs.readdirSync(path.join(dir, 'docs')).sort(), ['auth', 'auth.md'])
    assert.deepEqual(
        fs.readdirSync(path.join(dir, 'docs', 'auth')), ['review_01'])
    assert.deepEqual(
        fs.readdirSync(reviewDir(dir, 1)).sort(), PANEL_FILES)
})

test('each Persona file holds its answer and the run settings', () => {
    const { dir, run } = setup()
    const res = run([...ARGS, '--effort', 'high'])
    assert.equal(res.status, 0, res.stderr)
    const review = readJson(reviewFile(dir, 1))
    NAMES.forEach((persona, i) => {
        const file = readJson(path.join(reviewDir(dir, 1), `${persona}.json`))
        assert.deepEqual(Object.keys(file), [
            'persona', 'model', 'harness', 'effort', 'commit', 'createdAt',
            'verdict', 'summary', 'findings'
        ])
        const { findings, ...rest } = file
        assert.deepEqual(rest, {
            persona,
            model: 'claude-opus-5-5',
            harness: 'claude',
            effort: 'high',
            commit: review.commit,
            createdAt: review.createdAt,
            verdict: VERDICTS[i],
            summary: CONTENT.summary
        })
        // The same finding in both places; the Review File names whose.
        assert.deepEqual(
            findings.map((found:object) => ({ ...found, persona })),
            review.findings.filter(
                (found:{ persona:string }) => found.persona === persona))
        assert.equal(findings.length, 1)
    })
})

test('writes the merged Review File', () => {
    const { dir, run } = setup()
    const res = run(ARGS)
    assert.equal(res.status, 0, res.stderr)

    const review = readJson(reviewFile(dir, 1))
    assert.deepEqual(review.verdicts, {
        auditor: 'conditional',
        adversary: 'approve',
        pragmatist: 'reject'
    })
    assert.ok(!('verdict' in review))
    assert.equal(review.summary, SUMMARY)
    assert.deepEqual(review.findings, FINDINGS)
    // The id is the first field of a finding.
    assert.equal(Object.keys(review.findings[0])[0], 'id')
})

const reviewDir = (dir:string, n:number) =>
    path.join(dir, 'docs', 'auth', `review_0${n}`)
const reviewFile = (dir:string, n:number) =>
    path.join(reviewDir(dir, n), 'review.json')

const readJson = (file:string) => JSON.parse(fs.readFileSync(file, 'utf8'))

const PANEL_FILES = [
    'adversary.json', 'auditor.json', 'pragmatist.json', 'review.json'
]

test('a second run writes review_02 and leaves review_01 alone', () => {
    const { dir, run } = setup()
    assert.equal(run(ARGS).status, 0)
    const first = fs.readFileSync(reviewFile(dir, 1), 'utf8')
    assert.equal(run(ARGS).status, 0)
    assert.ok(fs.existsSync(reviewFile(dir, 2)))
    assert.equal(fs.readFileSync(reviewFile(dir, 1), 'utf8'), first)
})

// The Target folder of the spec, with these entries already made.
function targetFolder (dir:string, ...names:string[]):string {
    const folder = path.join(dir, 'docs', 'auth')
    for (const name of names) {
        fs.mkdirSync(path.join(folder, name), { recursive: true })
    }
    return folder
}

test('numbers after the highest existing review', () => {
    const { dir, run } = setup()
    const folder = targetFolder(dir, 'review_01', 'review_03')
    const res = run(ARGS)
    assert.equal(res.status, 0, res.stderr)
    assert.deepEqual(fs.readdirSync(folder).sort(),
        ['review_01', 'review_03', 'review_04'])
    assert.deepEqual(fs.readdirSync(path.join(folder, 'review_03')), [])
})

test('a Review Number past 99 is written in full', () => {
    const { dir, run } = setup()
    targetFolder(dir, 'review_99')
    const res = run(ARGS)
    assert.equal(res.status, 0, res.stderr)
    assert.equal(res.stdout.trim(), path.join('docs', 'auth', 'review_100'))
})

test('a name that is taken moves on to the next number', () => {
    const { dir, run } = setup()
    const folder = targetFolder(dir)
    fs.mkdirSync(folder)
    // Not a directory, so it does not count, but the name is not free.
    fs.writeFileSync(path.join(folder, 'review_01'), 'mine')
    const res = run(ARGS)
    assert.equal(res.status, 0, res.stderr)
    assert.ok(fs.existsSync(reviewFile(dir, 2)))
    assert.equal(
        fs.readFileSync(path.join(folder, 'review_01'), 'utf8'), 'mine')
})

test('a directory that appears mid-run is not written into', () => {
    // The harness creates review_02 while it runs, and fails unless the
    // directory of its own run is there already.
    const { dir, harness, run } = setup()
    const own = reviewDir(dir, 1)
    const raced = reviewDir(dir, 2)
    fs.writeFileSync(path.join(harness.dir, 'claude'), `#!${process.execPath}
const fs = require('node:fs')
if (!fs.existsSync(${JSON.stringify(own)})) process.exit(96)
fs.mkdirSync(${JSON.stringify(raced)}, { recursive: true })
const name = process.argv.join('\\n').match(/^# Persona: (\\w+)$/m)[1]
process.stdout.write(${JSON.stringify(GOOD)}[name.toLowerCase()][0])
`, { mode: 0o755 })
    const res = run(ARGS)
    assert.equal(res.status, 0, res.stderr)
    assert.deepEqual(fs.readdirSync(raced), [])
    assert.deepEqual(fs.readdirSync(own).sort(), PANEL_FILES)
})

test('records metadata outside a git repo', () => {
    const { dir, spec, run } = setup()
    assert.equal(run(ARGS).status, 0)
    const review = JSON.parse(fs.readFileSync(reviewFile(dir, 1), 'utf8'))
    assert.equal(review.spec, '../../auth.md')
    assert.equal(path.resolve(reviewDir(dir, 1), review.spec), spec)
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

test('asks claude for a stream of events', () => {
    const { harness, run } = setup()
    assert.equal(run(ARGS).status, 0)
    const [call] = harness.calls()
    assert.ok(call)
    assert.equal(call[call.indexOf('--output-format') + 1], 'stream-json')
    assert.ok(call.includes('--verbose'))
    assert.ok(!call.includes('json'))
})

test('a spec review runs the three Personas at once', () => {
    // Fails unless all three runs are in flight together.
    const { harness, run } = setup({ waitFor: 3 })
    const res = run(ARGS)
    assert.equal(res.status, 0, res.stderr)
    const told = harness.calls()
        .map(c => c[c.indexOf('-p') + 1]!.split('\n')
            .find(line => line.startsWith('# Persona: ')))
    assert.deepEqual(told.sort(), [
        '# Persona: Adversary',
        '# Persona: Auditor',
        '# Persona: Pragmatist'
    ])
})

test('each Persona of a spec review starts beside the Spec', () => {
    const { dir, harness, run } = setup()
    const res = run(ARGS)
    assert.equal(res.status, 0, res.stderr)
    const docs = path.join(dir, 'docs')
    assert.deepEqual(harness.cwds(), [docs, docs, docs])
})

test('numbers findings per Persona, in the order it listed them', () => {
    const answer = (name:string, ...titles:string[]) => [envelope(
        answerOf(name, {
            summary: `${titles[0]}-summary`,
            // An id the model writes is dropped.
            findings: titles.map(title => found({ title, id: 'F-042' }))
        }))]
    const { dir, run } = setup({
        personas: {
            auditor: answer('auditor', 'a1', 'a2'),
            adversary: answer('adversary', 'b1'),
            pragmatist: answer('pragmatist', 'c1', 'c2')
        }
    })
    const res = run(ARGS)
    assert.equal(res.status, 0, res.stderr)
    const { findings, summary } = JSON.parse(
        fs.readFileSync(reviewFile(dir, 1), 'utf8'))
    assert.deepEqual(
        findings.map((f:{ id:string, title:string, persona:string }) =>
            [f.id, f.title, f.persona]),
        [
            ['AUD-001', 'a1', 'auditor'],
            ['AUD-002', 'a2', 'auditor'],
            ['ADV-001', 'b1', 'adversary'],
            ['PRA-001', 'c1', 'pragmatist'],
            ['PRA-002', 'c2', 'pragmatist']
        ])
    assert.match(summary, new RegExp('Auditor.*a1-summary.*' +
        'Adversary.*b1-summary.*Pragmatist.*c1-summary', 's'))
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

test('harnesses that all exit non-zero leave no directory', () => {
    const { dir, harness, run } = setup({ exitCode: 1 })
    const res = run(ARGS)
    assert.notEqual(res.status, 0)
    assert.equal(harness.calls().length, 3)
    assert.deepEqual(fs.readdirSync(path.join(dir, 'docs')), ['auth.md'])
})

test('a failed run keeps a Target folder that holds other files', () => {
    const { dir, run } = setup({ exitCode: 1 })
    const folder = targetFolder(dir)
    fs.mkdirSync(folder)
    fs.writeFileSync(path.join(folder, 'notes.md'), 'mine')
    assert.notEqual(run(ARGS).status, 0)
    assert.deepEqual(fs.readdirSync(folder), ['notes.md'])
})

test('invalid output exits non-zero and writes no review', () => {
    const bad = JSON.stringify({ structured_output: { summary: 'x' } })
    const { dir, run } = setup({
        personas: { auditor: [bad], adversary: [bad], pragmatist: [bad] }
    })
    const res = run(ARGS)
    assert.notEqual(res.status, 0)
    assert.deepEqual(fs.readdirSync(reviewDir(dir, 1)).sort(), [
        'adversary.failed.log',
        'auditor.failed.log',
        'pragmatist.failed.log'
    ])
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
        personas: answers(content => JSON.stringify(content))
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
        assert.equal(harness.calls().length, 3)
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
    const review = readJson(
        path.join(dir, 'reviews', 'auth', 'review_01', 'review.json'))
    assert.equal(review.spec, '../../../docs/auth.md')
    assert.deepEqual(fs.readdirSync(path.join(dir, 'docs')), ['auth.md'])
    const docs = path.join(dir, 'docs')
    assert.deepEqual(harness.cwds(), [docs, docs, docs])
})

test('numbers a spec review by what is in --out', () => {
    const { dir, run } = setup()
    const out = path.join(dir, 'reviews', 'auth')
    fs.mkdirSync(path.join(out, 'review_03'), { recursive: true })
    targetFolder(dir, 'review_07')
    assert.equal(run([...ARGS, '--out', 'reviews']).status, 0)
    assert.ok(fs.existsSync(path.join(out, 'review_04', 'review.json')))
})

test('on a terminal, a spec review draws progress and writes', async () => {
    const { dir, harness } = setup()
    const res = await runBinInPty(REVIEW_BIN, ARGS, {
        cwd: dir, pathDirs: [harness.dir]
    })
    assert.equal(res.status, 0, res.error + res.output)
    assert.ok(fs.existsSync(reviewFile(dir, 1)))
    // Something was drawn, and it carried the model through.
    assert.ok(res.output.includes(CURSOR_HIDE))
    assert.ok(res.output.includes('claude-opus-5-5'))
})

const reviewInPty = ({ dir, harness }:ReturnType<typeof setup>) =>
    runBinInPty(REVIEW_BIN, ARGS, { cwd: dir, pathDirs: [harness.dir] })

test('the cursor is back before a spec review prints', async () => {
    const res = await reviewInPty(setup())
    assert.equal(res.status, 0, res.error + res.output)
    assert.ok(afterDisplay(res.output)
        .includes(path.join('docs', 'auth', 'review_01')))
})

test('on a terminal, a failed spec review keeps its error', async () => {
    const res = await reviewInPty(
        setup({ exitCode: 1, stderr: 'zebra-7731' }))
    assert.equal(res.status, 1, res.error + res.output)
    assert.ok(afterDisplay(res.output).includes('zebra-7731'))
})

test('off a terminal, a spec review prints only the path', () => {
    const { run } = setup()
    const res = run(ARGS)
    assert.equal(res.status, 0, res.stderr)
    assert.equal(res.stdout, `${path.join('docs', 'auth', 'review_01')}\n`)
    assert.ok(!res.stderr.includes('\x1b'))
})

test('reads the review from a stream of events', () => {
    const { dir, run } = setup({ personas: answers(streamJson) })
    const res = run(ARGS)
    assert.equal(res.status, 0, res.stderr)
    assert.equal(res.stdout.trim(), path.join('docs', 'auth', 'review_01'))
    const review = JSON.parse(fs.readFileSync(reviewFile(dir, 1), 'utf8'))
    assert.equal(review.summary, SUMMARY)
    assert.deepEqual(review.findings, FINDINGS)
})

test('skips a line in the stream that is not JSON', () => {
    const noise = 'Warning: not an event {'
    // Before the answer and after it.
    const stdout = (content:object) =>
        streamJson(content, [noise]) + noise + '\n'
    const { dir, run } = setup({ personas: answers(stdout) })
    const res = run(ARGS)
    assert.equal(res.status, 0, res.stderr)
    const review = JSON.parse(fs.readFileSync(reviewFile(dir, 1), 'utf8'))
    assert.deepEqual(review.findings, FINDINGS)
})

test('on a terminal, a long path keeps the run settings', async () => {
    const { dir, harness } = setup()
    const nested = path.join('docs', 'features', 'authentication-and-sessions')
    const spec = path.join(nested, 'session-manager-lifecycle.md')
    fs.mkdirSync(path.join(dir, nested), { recursive: true })
    fs.writeFileSync(path.join(dir, spec), '# Sessions\n')
    const res = await runBinInPty(
        REVIEW_BIN,
        [spec, 'claude', '-m', 'claude-quokka-4417', '--effort', 'high'],
        { cwd: dir, pathDirs: [harness.dir] })
    assert.equal(res.status, 0, res.error + res.output)
    // The last paint is the record that stays on screen.
    const record = res.output.slice(res.output.lastIndexOf('\x1b[0J'))
    assert.ok(record.includes('claude-quokka-4417'), record)
    assert.ok(record.includes('high'), record)
})
