import { test } from 'node:test'
import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import {
    installFakeHarness,
    type FakeHarnessOptions
} from './helpers/fake-harness.ts'
import { answerOf, envelope, found } from './helpers/answers.ts'
import {
    afterDisplay,
    CURSOR_HIDE,
    CURSOR_SHOW,
    paints,
    runBinInPty
} from './helpers/pty.ts'
import {
    RESPOND_BIN,
    REVIEW_BIN,
    REVIEWRESPOND_BIN,
    runBin,
    tempDir
} from './helpers/run.ts'

const CONFIG = {
    reviewer: { model: 'claude-opus-5-5' },
    responder: { model: 'gpt-5' }
}

const persona = (name:string) =>
    [envelope(answerOf(name, { findings: [found()] }))]

// One verdict for the finding of each Persona.
const RESPONSES = JSON.stringify({
    responses: ['AUD-001', 'ADV-001', 'PRA-001'].map(id => ({
        point: `the point of ${id}`,
        id,
        verdict: 'confirmed',
        reasoning: 'because',
        evidence: [],
        action: 'fix it'
    }))
})

const PANEL = {
    auditor: persona('auditor'),
    adversary: persona('adversary'),
    pragmatist: persona('pragmatist')
}

interface SetupOptions {
    config?:object|null;
    reviewer?:FakeHarnessOptions;
    answers?:string[];
    holdResponder?:boolean;
}

/**
 * A repo with a Spec, a Review Config and a fake harness for each role.
 * `config` is null for a repo without one. `reviewer` and `answers`
 * script the two fakes. `holdResponder` keeps the responder running: it
 * waits for a second call that never comes.
 */
function setup (
    {
        config = CONFIG,
        reviewer = {},
        answers = [RESPONSES],
        holdResponder = false
    }:SetupOptions = {}
) {
    const dir = tempDir()
    fs.mkdirSync(path.join(dir, '.git'))
    if (config) {
        fs.writeFileSync(
            path.join(dir, '.review.json'), JSON.stringify(config))
    }
    fs.writeFileSync(path.join(dir, 'auth.md'), '# Auth\n')
    const claude = installFakeHarness(dir, 'claude', {
        personas: PANEL,
        ...reviewer
    })
    const codex = installFakeHarness(dir, 'codex', {
        outputs: answers,
        waitFor: holdResponder ? 2 : undefined
    })
    const run = (args:string[]) => runBin(REVIEWRESPOND_BIN, args, {
        cwd: dir,
        pathDirs: [claude.dir, codex.dir]
    })
    return { dir, claude, codex, run }
}

test('writes a review, then a response to it', () => {
    const { dir, claude, codex, run } = setup()
    const res = run(['auth.md'])
    assert.equal(res.status, 0, res.stderr)

    const reviewDir = path.join('.scratch', 'review', 'auth.md')
    const response = path.join(reviewDir, 'response.md')
    assert.equal(res.stdout, `${reviewDir}\n${response}\n`)
    assert.deepEqual(fs.readdirSync(path.join(dir, reviewDir)).sort(), [
        'README.md',
        'adversary.md',
        'auditor.md',
        'pragmatist.md',
        'response.md',
        'review.json'
    ])
    assert.equal(claude.calls().length, 3)
    // The responder reads the README, so it ran after the panel.
    assert.equal(codex.calls().length, 1)
    const prompt = codex.calls()[0]!.at(-1)!
    assert.ok(prompt.includes(path.join(dir, reviewDir, 'README.md')))
})

// The run stopped before it started anything.
function nothingRan ({ dir, claude, codex }:ReturnType<typeof setup>) {
    assert.equal(claude.calls().length, 0)
    assert.equal(codex.calls().length, 0)
    assert.ok(!fs.existsSync(path.join(dir, '.scratch')))
}

test('no Review Config fails and points to review init', () => {
    const repo = setup({ config: null })
    const res = repo.run(['auth.md'])
    assert.equal(res.status, 1)
    assert.ok(res.stderr.includes('npx review init'), res.stderr)
    // There is no -m to offer here.
    assert.ok(!res.stderr.includes('-m '), res.stderr)
    nothingRan(repo)
})

for (const [missing, block] of [
    ['responder', { reviewer: CONFIG.reviewer }],
    ['reviewer', { responder: CONFIG.responder }]
] as const) {
    test(`a Review Config without ${missing} fails, naming it`, () => {
        const repo = setup({ config: block })
        const res = repo.run(['auth.md'])
        assert.equal(res.status, 1)
        assert.ok(res.stderr.includes(missing), res.stderr)
        nothingRan(repo)
    })
}

test('every missing block is named', () => {
    const repo = setup({ config: {} })
    const res = repo.run(['auth.md'])
    assert.equal(res.status, 1)
    assert.ok(res.stderr.includes('reviewer'), res.stderr)
    assert.ok(res.stderr.includes('responder'), res.stderr)
    nothingRan(repo)
})

test('--out is accepted', () => {
    const { dir, run } = setup()
    const res = run(['auth.md', '--out', 'reviews'])
    assert.equal(res.status, 0, res.stderr)
    assert.ok(fs.existsSync(path.join(dir, res.stdout.split('\n')[0]!)))
    assert.equal(res.stdout.split('\n')[0], 'reviews')
})

// Each would run, were the argument not rejected: `--out` above shows the
// parser takes flags.
for (const [name, extra] of [
    ['-m', ['-m', 'opus']],
    ['--effort', ['--effort', 'high']],
    ['claude', ['claude']]
] as const) {
    test(`${name} is a usage error`, () => {
        const repo = setup()
        const res = repo.run(['auth.md', ...extra])
        assert.equal(res.status, 1)
        assert.ok(res.stderr.includes(name), res.stderr)
        nothingRan(repo)
    })
}

for (const [problem, responder, named] of [
    ['model', { model: 'mystery-1' }, 'mystery-1'],
    ['effort', { model: 'gpt-5', effort: 'turbo' }, 'turbo']
] as const) {
    test(`a bad responder ${problem} fails before the review`, () => {
        const repo = setup({ config: { ...CONFIG, responder } })
        const res = repo.run(['auth.md'])
        assert.equal(res.status, 1)
        assert.ok(res.stderr.includes(named), res.stderr)
        nothingRan(repo)
    })
}

test('no responder binary on PATH fails before the review', () => {
    const { dir, claude } = setup()
    const res = runBin(REVIEWRESPOND_BIN, ['auth.md'], {
        cwd: dir,
        pathDirs: [claude.dir],
        // A real codex must not be found.
        isolate: true
    })
    assert.equal(res.status, 1)
    assert.ok(res.stderr.includes('codex'), res.stderr)
    assert.equal(claude.calls().length, 0)
    assert.ok(!fs.existsSync(path.join(dir, '.scratch')))
})

test('on a terminal, Ctrl-C during the response keeps the review',
    async () => {
        const { dir, claude, codex } = setup({ holdResponder: true })
        let typed = false
        const res = await runBinInPty(REVIEWRESPOND_BIN, ['auth.md'], {
            cwd: dir,
            pathDirs: [claude.dir, codex.dir],
            onOutput: (output, send) => {
                // The responder has started, and its display is drawn.
                if (typed || !codex.calls().length ||
                    !output.includes(CONFIG.responder.model)) return
                typed = true
                send('\x03')
            }
        })
        // 128 plus SIGINT.
        assert.equal(res.status, 130, res.error + res.output)
        afterDisplay(res.output)
        const reviewDir = path.join(dir, '.scratch', 'review', 'auth.md')
        assert.deepEqual(fs.readdirSync(reviewDir).sort(), [
            'README.md',
            'adversary.md',
            'auditor.md',
            'pragmatist.md',
            'review.json'
        ])

        // Two displays, the first ended before the second started.
        const end = res.output.indexOf(CURSOR_SHOW) + CURSOR_SHOW.length
        const start = res.output.indexOf(CURSOR_HIDE, end)
        assert.ok(start > 0, res.output)
        const first = res.output.slice(0, end)
        assert.equal(first.split(CURSOR_HIDE).length, 2, res.output)

        // The first is left as `review` leaves its own.
        const plain = setup()
        const alone = await runBinInPty(REVIEW_BIN, ['auth.md'], {
            cwd: plain.dir, pathDirs: [plain.claude.dir]
        })
        assert.equal(alone.status, 0, alone.error + alone.output)
        const left = (output:string) => paints(output).at(-1)!.lines
        const rows = (lines:string[]) => lines.filter(line =>
            /^(Auditor|Adversary|Pragmatist)/.test(line))
        assert.equal(rows(left(alone.output)).length, 3, alone.output)
        assert.deepEqual(rows(left(first)), rows(left(alone.output)))
        // The heading stays too.
        assert.equal(left(first).length, left(alone.output).length)
        assert.ok(left(first)[0]!.includes('auth.md'), res.output)

        // Between them, the review directory was printed.
        const relative = path.join('.scratch', 'review', 'auth.md')
        assert.ok(res.output.slice(end, start).includes(relative))
        // The second display's heading names it.
        assert.ok(left(res.output.slice(start))[0]!.includes(relative),
            res.output)
    })

test('a failing Persona stops the run before the responder', () => {
    const { dir, codex, run } = setup({
        reviewer: { exitCode: 1, failing: 'adversary' }
    })
    const res = run(['auth.md'])
    assert.equal(res.status, 1)
    assert.equal(res.stdout, '')
    assert.equal(codex.calls().length, 0)
    const reviewDir = path.join(dir, '.scratch', 'review', 'auth.md')
    assert.ok(!fs.existsSync(path.join(reviewDir, 'review.json')))
})

test('a failed response keeps the review and names its directory', () => {
    const { dir, codex, run } =
        setup({ answers: [JSON.stringify({})] })
    const res = run(['auth.md'])
    assert.equal(res.status, 1)

    const reviewDir = path.join('.scratch', 'review', 'auth.md')
    assert.equal(res.stdout, `${reviewDir}\n`)
    assert.equal(codex.calls().length, 3)
    assert.deepEqual(fs.readdirSync(path.join(dir, reviewDir)).sort(), [
        'README.md',
        'adversary.md',
        'auditor.md',
        'pragmatist.md',
        'response.failed.log',
        'review.json'
    ])
    const review = JSON.parse(
        fs.readFileSync(path.join(dir, reviewDir, 'review.json'), 'utf8'))
    assert.equal(review.findings.length, 3)

    // The error itself, not only the display's heading or the log's path.
    const error = res.stderr.slice(res.stderr.indexOf('reviewrespond: '))
    assert.ok(error.includes(reviewDir), res.stderr)
    // It carries what `respond` prints for the same review.
    const byHand = runBin(RESPOND_BIN, [reviewDir], {
        cwd: dir,
        pathDirs: [codex.dir]
    })
    const theirs = byHand.stderr.slice(
        byHand.stderr.indexOf('respond: ') + 'respond: '.length).trim()
    assert.ok(theirs.length > 0, byHand.stderr)
    assert.ok(error.includes(theirs), res.stderr)
})

test('--out puts the review where review --out would', () => {
    const args = ['auth.md', '--out', path.join('a', 'b')]
    const alone = setup()
    const theirs = runBin(REVIEW_BIN, args, {
        cwd: alone.dir,
        pathDirs: [alone.claude.dir]
    })
    assert.equal(theirs.status, 0, theirs.stderr)

    const { dir, run } = setup()
    const res = run(args)
    assert.equal(res.status, 0, res.stderr)
    const reviewDir = res.stdout.split('\n')[0]!
    assert.equal(reviewDir, theirs.stdout.trim())
    assert.ok(fs.existsSync(path.join(dir, reviewDir, 'review.json')))
    assert.ok(!fs.existsSync(path.join(dir, '.scratch')))
})

test('--code --spec records the Spec in the Review File', () => {
    const { dir, run } = setup()
    fs.writeFileSync(path.join(dir, 'run.ts'), 'export const one = 1\n')
    const res = run(['run.ts', '--code', '--spec', 'auth.md'])
    assert.equal(res.status, 0, res.stderr)
    const reviewDir = path.join(dir, res.stdout.split('\n')[0]!)
    const review = JSON.parse(
        fs.readFileSync(path.join(reviewDir, 'review.json'), 'utf8'))
    assert.equal(
        path.resolve(reviewDir, review.code), path.join(dir, 'run.ts'))
    assert.equal(
        path.resolve(reviewDir, review.spec), path.join(dir, 'auth.md'))
})

test('--code on a Spec is rejected before any harness runs', () => {
    const repo = setup()
    const res = repo.run(['auth.md', '--code'])
    assert.equal(res.status, 1)
    assert.ok(res.stderr.includes('--code'), res.stderr)
    nothingRan(repo)
})

test('--out holds the review and the response together', () => {
    const { dir, run } = setup()
    const res = run(['auth.md', '--out', path.join('a', 'b')])
    assert.equal(res.status, 0, res.stderr)
    const files = fs.readdirSync(path.join(dir, 'a', 'b'))
    assert.ok(files.includes('response.md'), files.join())
    assert.ok(files.includes('README.md'), files.join())
    assert.ok(!fs.existsSync(path.join(dir, '.scratch')))
})
