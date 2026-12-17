import { test, type TestContext } from 'node:test'
import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { createHash } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
import { streamJson } from './helpers/stream-json.ts'
import { answerOf, envelope, found } from './helpers/answers.ts'
import { frontMatter } from './helpers/front-matter.ts'
import { afterDisplay, paints, runBinInPty } from './helpers/pty.ts'
import {
    installFakeHarness,
    type FakeHarnessOptions,
    type Persona
} from './helpers/fake-harness.ts'
import {
    childEnv,
    REVIEW_BIN,
    runBin,
    tempDir
} from './helpers/run.ts'

const CODE_TEXT = 'export const one = 1\n'

const finding = (title:string) => found({ title })

const answer = (persona:string, extra:object = {}) =>
    [envelope(answerOf(persona, extra))]

const GOOD:Record<Persona, string[]> = {
    auditor: answer('auditor', {
        verdict: 'reject',
        summary: 'auditor-summary',
        findings: [finding('a1'), finding('a2')]
    }),
    adversary: answer('adversary', {
        verdict: 'approve',
        summary: 'adversary-summary',
        findings: [finding('b1')]
    }),
    pragmatist: answer('pragmatist', {
        verdict: 'conditional',
        summary: 'pragmatist-summary',
        findings: [finding('c1'), finding('c2')]
    })
}

const PERSONAS = ['auditor', 'adversary', 'pragmatist']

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
    // One Review Folder per Target, so there is no Review Number.
    const reviewDir = (_n = 1) =>
        path.join(dir, '.scratch', 'review', 'run.ts')
    // `README.md` is written last, so it marks a complete review.
    const reviewPath = (n = 1) => path.join(reviewDir(n), 'README.md')
    const personaText = (persona:string) => fs.readFileSync(
        path.join(reviewDir(), `${persona}.md`), 'utf8')
    // What the run records, from the front matter of a Persona file.
    const read = (_n = 1) => frontMatter(personaText('auditor'))
    // Whether each Persona file holds every title, one Persona's titles
    // in its own file.
    const titles = (byPersona:Record<string, string[]>) =>
        Object.entries(byPersona).every(([persona, list]) =>
            list.every(t => personaText(persona).includes(t)))
    const ids = () => new Set(PERSONAS.flatMap(persona =>
        personaText(persona).match(/\b(AUD|ADV|PRA)-\d{3}\b/g) ?? []))
    return {
        dir, code, harness, run, reviewDir, reviewPath, read, titles, ids
    }
}

const ARGS = ['src/run.ts', '-m', 'claude-opus-5-5']

const PANEL_FILES = [
    'README.md', 'adversary.md', 'auditor.md', 'pragmatist.md'
]

// What a folder holds, leaving out the lock of a run that is going.
const held = (folder:string) =>
    fs.readdirSync(folder).filter(name => name !== '.running').sort()

test('writes a code Review Folder into the Review Root', () => {
    const { dir, run, reviewDir } = setup()
    const res = run(ARGS)
    assert.equal(res.status, 0, res.stderr)
    assert.deepEqual(
        fs.readdirSync(path.join(dir, '.scratch')), ['review'])
    assert.deepEqual(
        fs.readdirSync(path.join(dir, '.scratch', 'review')), ['run.ts'])
    assert.deepEqual(fs.readdirSync(reviewDir()).sort(), PANEL_FILES)
})

test('a second run replaces the Review Folder', () => {
    const { run, reviewDir } = setup()
    assert.equal(run(ARGS).status, 0)
    fs.writeFileSync(path.join(reviewDir(), 'stray.txt'), 'old')
    assert.equal(run(ARGS).status, 0)
    assert.deepEqual(fs.readdirSync(reviewDir()).sort(), PANEL_FILES)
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
    assert.equal(read(1)['model'], 'claude-sonnet-5-5')
    assert.equal(read(1)['effort'], 'high')
})

test('records the code path and hash, and no spec fields', () => {
    const { code, run, read, reviewDir } = setup()
    assert.equal(run(ARGS).status, 0)
    const review = read(1)
    assert.equal(review['target'], '../../../src/run.ts')
    assert.equal(review['kind'], 'code')
    assert.equal(path.resolve(reviewDir(1), review['target'] as string), code)
    assert.equal(
        review['sha256'],
        createHash('sha256').update(CODE_TEXT).digest('hex'))
    assert.ok(!('spec' in review))
    assert.ok(!('specSha256' in review))
    assert.equal(review['harness'], 'claude')
    assert.equal(review['commit'], null)
    assert.ok(!Number.isNaN(Date.parse(review['createdAt'] as string)))
})

const SPEC_TEXT = '# Run\n\nExport the number one.\n'

function writeSpec (dir:string):string {
    fs.mkdirSync(path.join(dir, 'docs'))
    const spec = path.join(dir, 'docs', 'run.md')
    fs.writeFileSync(spec, SPEC_TEXT)
    return spec
}

test('--spec records the spec path and hash beside the code', () => {
    const { dir, run, read, reviewDir } = setup()
    const spec = writeSpec(dir)
    const res = run([...ARGS, '--spec', 'docs/run.md'])
    assert.equal(res.status, 0, res.stderr)
    const review = read(1)
    assert.equal(review['target'], '../../../src/run.ts')
    assert.equal(
        review['sha256'],
        createHash('sha256').update(CODE_TEXT).digest('hex'))
    assert.equal(review['spec'], '../../../docs/run.md')
    assert.equal(
        path.resolve(reviewDir(1), review['spec'] as string), spec)
    assert.equal(
        review['specSha256'],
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
    assert.ok(!fs.existsSync(path.join(dir, 'docs', 'run')))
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

test('each Persona file holds its own verdict, ids and findings', () => {
    const { run, reviewDir } = setup()
    assert.equal(run(ARGS).status, 0)
    const expected:Record<string, [string, string[][]]> = {
        auditor: ['reject', [['AUD-001', 'a1'], ['AUD-002', 'a2']]],
        adversary: ['approve', [['ADV-001', 'b1']]],
        pragmatist: [
            'conditional', [['PRA-001', 'c1'], ['PRA-002', 'c2']]
        ]
    }
    for (const persona of PERSONAS) {
        const [verdict, findings] = expected[persona]!
        const text = fs.readFileSync(
            path.join(reviewDir(), `${persona}.md`), 'utf8')
        assert.equal(frontMatter(text)['verdict'], verdict)
        assert.ok(text.includes(`${persona}-summary`))
        // Numbered in the order the Persona listed them.
        let at = 0
        for (const [id, title] of findings) {
            const found = text.indexOf(id!, at)
            assert.ok(found >= at && found !== -1, `${id} after ${at}`)
            assert.ok(text.includes(title!), title)
            at = found
        }
    }
})

// Each bad answer breaks a different field.
const bad = (persona:string) => ({
    summary: answer(persona, { summary: 1 })[0]!,
    findings: answer(persona, { findings: 'none' })[0]!,
    severity: answer(persona, {
        findings: [found({ severity: 'high' })]
    })[0]!
})

const ADVERSARY = bad('adversary')
const PRAGMATIST = bad('pragmatist')
const ALWAYS_BAD = [
    PRAGMATIST.summary, PRAGMATIST.findings, PRAGMATIST.severity
]

test('a Persona with invalid output is retried with its errors', () => {
    const { harness, run, ids } = setup({
        personas: {
            ...GOOD,
            adversary: [ADVERSARY.findings, ...GOOD.adversary]
        }
    })
    const res = run(ARGS)
    assert.equal(res.status, 0, res.stderr)
    assert.equal(ids().size, 5)

    const calls = harness.calls()
    assert.equal(calls.length, 4)
    // Only the Adversary's retry is told about its bad field.
    const told = calls.map(c => c[c.indexOf('-p') + 1]!)
        .filter(p => p.includes('findings must be an array'))
    assert.equal(told.length, 1)
    assert.ok(told[0]!.split('\n').includes('# Persona: Adversary'))
})

test('one failing Persona fails the run and keeps its raw output', () => {
    const { harness, run, reviewDir } = setup({
        personas: {
            ...GOOD,
            pragmatist: ALWAYS_BAD
        }
    })
    const res = run(ARGS)
    assert.notEqual(res.status, 0)
    assert.equal(harness.calls().length, 5)
    assert.deepEqual(fs.readdirSync(reviewDir(1)).sort(), [
        'adversary.md', 'auditor.md', 'pragmatist.failed.log'
    ])
    const log = path.join(reviewDir(1), 'pragmatist.failed.log')
    assert.equal(fs.readFileSync(log, 'utf8'), PRAGMATIST.severity)
    assert.ok(res.stderr.includes(path.join('review', 'run.ts')))
})

test('markdown and text files are still reviewed as a Spec', () => {
    for (const name of ['auth.md', 'auth.markdown', 'auth.txt']) {
        const { dir, harness, run } = setup()
        const docs = path.join(dir, 'docs')
        fs.mkdirSync(docs)
        fs.writeFileSync(path.join(docs, name), '# Auth\n')
        const res = run([`docs/${name}`, '-m', 'claude-opus-5-5'])
        assert.equal(res.status, 0, res.stderr)
        assert.equal(harness.calls().length, 3)
        assert.deepEqual(harness.cwds(), [docs, docs, docs])
        const review = frontMatter(fs.readFileSync(path.join(
            dir, '.scratch', 'review', name, 'auditor.md'), 'utf8'))
        assert.equal(review['target'], `../../../docs/${name}`)
        assert.equal(review['kind'], 'spec')
        assert.ok(review['sha256'])
        assert.deepEqual(fs.readdirSync(docs), [name])
    }
})

test('a code path that does not exist fails before the harness', () => {
    const { dir, harness, run } = setup()
    const res = run(['src/nope.ts', '-m', 'claude-opus-5-5'])
    assert.notEqual(res.status, 0)
    assert.equal(harness.calls().length, 0)
    assert.ok(!fs.existsSync(path.join(dir, '.scratch')))
})

test('--code on a code file writes the same review as without it', () => {
    const { run, read } = setup()
    assert.equal(run(ARGS).status, 0)
    const first = read(1)
    const res = run([...ARGS, '--code'])
    assert.equal(res.status, 0, res.stderr)
    const { createdAt: _first, ...plain } = first
    const { createdAt: _second, ...flagged } = read(1)
    assert.deepEqual(flagged, plain)
})

test('--out writes the code review there, creating the directory', () => {
    const { dir, run } = setup()
    const res = run([...ARGS, '--out', 'reviews'])
    assert.equal(res.status, 0, res.stderr)
    const review = frontMatter(fs.readFileSync(
        path.join(dir, 'reviews', 'auditor.md'), 'utf8'))
    assert.equal(review['target'], '../src/run.ts')
    assert.ok(!fs.existsSync(path.join(dir, '.scratch')))
})

test('--out takes the failed log too', () => {
    const { dir, run } = setup({
        personas: {
            ...GOOD,
            pragmatist: ALWAYS_BAD
        }
    })
    assert.notEqual(run([...ARGS, '--out', 'a/b']).status, 0)
    const written = path.join(dir, 'a', 'b')
    assert.deepEqual(fs.readdirSync(written).sort(), [
        'adversary.md', 'auditor.md', 'pragmatist.failed.log'
    ])
})

test('an --out that is a file fails before the harness starts', () => {
    const { dir, harness, run } = setup()
    fs.writeFileSync(path.join(dir, 'reviews'), '')
    const res = run([...ARGS, '--out', 'reviews'])
    assert.notEqual(res.status, 0)
    assert.match(res.stderr, /^review: /)
    assert.equal(harness.calls().length, 0)
})

test('reads each Persona review from a stream of events', () => {
    const stream = (persona:string, title:string) => [streamJson(
        answerOf(persona, { findings: [finding(title)] }))]
    const { run, titles } = setup({
        personas: {
            auditor: stream('auditor', 'a1'),
            adversary: stream('adversary', 'b1'),
            pragmatist: stream('pragmatist', 'c1')
        }
    })
    const res = run(ARGS)
    assert.equal(res.status, 0, res.stderr)
    assert.equal(res.stdout.trim(),
        path.join('.scratch', 'review', 'run.ts'))
    assert.ok(titles({
        auditor: ['a1'], adversary: ['b1'], pragmatist: ['c1']
    }))
})

test('off a terminal, a code review prints only the path', () => {
    const { run } = setup()
    const res = run(ARGS)
    assert.equal(res.status, 0, res.stderr)
    assert.equal(res.stdout,
        `${path.join('.scratch', 'review', 'run.ts')}\n`)
    assert.ok(!res.stderr.includes('\x1b'))
})

test('on a terminal, a code review draws and writes its file', async () => {
    const { dir, harness, reviewPath } = setup({
        personas: GOOD,
        waitFor: 3
    })
    const res = await runBinInPty(REVIEW_BIN, ARGS, {
        cwd: dir, pathDirs: [harness.dir]
    })
    assert.equal(res.status, 0, res.error + res.output)
    assert.ok(fs.existsSync(reviewPath(1)))
    // One row for each Persona was drawn.
    for (const name of ['Auditor', 'Adversary', 'Pragmatist']) {
        assert.ok(res.output.includes(name), name)
    }
    assert.ok(afterDisplay(res.output)
        .includes(path.join('review', 'run.ts')))
})

test('on a terminal, one failing Persona keeps its error', async () => {
    const { dir, harness, reviewPath } = setup({
        personas: GOOD,
        waitFor: 3,
        failing: 'adversary',
        exitCode: 1,
        stderr: 'zebra-7731'
    })
    const res = await runBinInPty(REVIEW_BIN, ARGS, {
        cwd: dir, pathDirs: [harness.dir]
    })
    assert.equal(res.status, 1, res.error + res.output)
    assert.ok(afterDisplay(res.output).includes('zebra-7731'))
    assert.ok(!fs.existsSync(reviewPath(1)))
})

test('Personas that finish out of order still make a review', async () => {
    // The Auditor is first in order, and its retry makes it end last.
    const { dir, harness, titles } = setup({
        personas: {
            ...GOOD,
            auditor: [bad('auditor').findings, ...GOOD.auditor]
        },
        waitFor: 3
    })
    writeSpec(dir)
    const res = await runBinInPty(
        REVIEW_BIN,
        [...ARGS, '--spec', 'docs/run.md'],
        { cwd: dir, pathDirs: [harness.dir] })
    assert.equal(res.status, 0, res.error + res.output)
    assert.equal(harness.calls().length, 4)
    assert.ok(titles({
        auditor: ['a1', 'a2'], adversary: ['b1'], pragmatist: ['c1', 'c2']
    }))
    afterDisplay(res.output)
})

test('on a terminal, a Persona log line names its Persona', async () => {
    const { dir, harness } = setup({
        personas: {
            ...GOOD,
            adversary: [streamJson(answerOf('adversary'), [{
                type: 'assistant',
                message: {
                    role: 'assistant',
                    content: [{
                        type: 'tool_use',
                        id: 'toolu_1',
                        name: 'Read',
                        input: { file_path: 'src/quokka-4417.ts' }
                    }]
                }
            }])]
        }
    })
    const res = await runBinInPty(REVIEW_BIN, ARGS, {
        cwd: dir, pathDirs: [harness.dir]
    })
    assert.equal(res.status, 0, res.error + res.output)
    const line = res.output.split('\n')
        .find(l => l.includes('quokka-4417.ts'))
    assert.ok(line?.includes('Adversary'), res.output)
})

test('an interrupted review records its Personas as failed', async () => {
    const names = ['Auditor', 'Adversary', 'Pragmatist']
    // The row for each Persona in the record left on screen.
    const record = (output:string) => names.map(name => paints(output)
        .at(-1)!.lines.find(line => line.startsWith(name)))

    const broken = setup({ personas: GOOD, waitFor: 3, exitCode: 1 })
    const failed = await runBinInPty(REVIEW_BIN, ARGS, {
        cwd: broken.dir, pathDirs: [broken.harness.dir]
    })
    assert.equal(failed.status, 1, failed.error + failed.output)

    // Waiting for a fourth call keeps all three runs going.
    const held = setup({ personas: GOOD, waitFor: 4 })
    let typed = false
    const interrupted = await runBinInPty(REVIEW_BIN, ARGS, {
        cwd: held.dir,
        pathDirs: [held.harness.dir],
        onOutput: (output, send) => {
            if (typed || !output.includes('Pragmatist')) return
            typed = true
            send('\x03')
        }
    })
    assert.equal(interrupted.status, 130,
        interrupted.error + interrupted.output)
    assert.deepEqual(record(interrupted.output), record(failed.output))
})

test('a Persona whose harness exits non-zero keeps the others', () => {
    const { run, reviewDir } = setup({
        personas: GOOD,
        failing: 'adversary',
        exitCode: 1
    })
    const res = run(ARGS)
    assert.notEqual(res.status, 0)
    assert.deepEqual(fs.readdirSync(reviewDir(1)).sort(),
        ['auditor.md', 'pragmatist.md'])
    assert.ok(res.stderr.includes(path.join('review', 'run.ts')))
})

test('the run after a partial panel replaces it', () => {
    const { run, reviewDir } = setup({
        personas: {
            ...GOOD,
            pragmatist: [...ALWAYS_BAD, ...GOOD.pragmatist]
        }
    })
    assert.notEqual(run(ARGS).status, 0)
    assert.ok(held(reviewDir()).includes('pragmatist.failed.log'))
    const res = run(ARGS)
    assert.equal(res.status, 0, res.stderr)
    assert.deepEqual(held(reviewDir()), PANEL_FILES)
})

// Start `review` off a terminal and leave it running. It leads its own
// process group, so the harnesses it starts can be killed after it.
function startReview (t:TestContext, dir:string, harnessDir:string) {
    const child = spawn(process.execPath, [REVIEW_BIN, ...ARGS], {
        cwd: dir,
        env: childEnv({ pathDirs: [harnessDir] }),
        stdio: 'ignore',
        detached: true
    })
    t.after(() => {
        try {
            process.kill(-child.pid!, 'SIGKILL')
        } catch {
            // Every process in the group has already ended.
        }
    })
    return { child, closed: once(child, 'close') }
}

// Wait for something a running bin does. The deadline only guards
// against a hang: on a loaded machine, starting takes seconds.
async function until (done:() => boolean):Promise<void> {
    const deadline = Date.now() + 30000
    while (!done()) {
        assert.ok(Date.now() < deadline, 'waited too long')
        await sleep(20)
    }
}

test('a Persona file is written while others still run', async (t) => {
    // Waiting for a fourth call keeps the held runs going.
    const { dir, harness, reviewDir } = setup({
        personas: GOOD,
        waitFor: 4,
        holding: ['adversary', 'pragmatist']
    })
    const { child } = startReview(t, dir, harness.dir)
    const file = path.join(reviewDir(1), 'auditor.md')
    await until(() => fs.existsSync(file) && harness.calls().length === 3)
    assert.equal(child.exitCode, null)
    assert.deepEqual(held(reviewDir()), ['auditor.md'])
})

// Ctrl-C on a terminal, once `ready` says so. The display repaints every
// second, so `ready` is asked at least that often.
function interruptWhen (
    dir:string,
    harnessDir:string,
    ready:() => boolean
) {
    let typed = false
    return runBinInPty(REVIEW_BIN, ARGS, {
        cwd: dir,
        pathDirs: [harnessDir],
        onOutput: (_output, send) => {
            if (typed || !ready()) return
            typed = true
            send('\x03')
        }
    })
}

test('an interrupt keeps the finished Persona file', async () => {
    const { dir, harness, reviewDir } = setup({
        personas: GOOD,
        waitFor: 4,
        holding: ['adversary', 'pragmatist']
    })
    const file = path.join(reviewDir(1), 'auditor.md')
    const res = await interruptWhen(dir, harness.dir,
        () => fs.existsSync(file))
    assert.equal(res.status, 130, res.error + res.output)
    // No lock is left behind either.
    assert.deepEqual(fs.readdirSync(reviewDir()), ['auditor.md'])
})

test('an interrupt before any Persona ends leaves nothing', async () => {
    const { dir, harness } = setup({ personas: GOOD, waitFor: 4 })
    const res = await interruptWhen(dir, harness.dir,
        () => harness.calls().length === 3)
    assert.equal(res.status, 130, res.error + res.output)
    assert.ok(!fs.existsSync(path.join(dir, '.scratch', 'review', 'run.ts')))
})

test('a signal off a terminal leaves no empty directory', async (t) => {
    for (const signal of ['SIGINT', 'SIGTERM'] as const) {
        const { dir, harness } = setup({ personas: GOOD, waitFor: 4 })
        const { child, closed } = startReview(t, dir, harness.dir)
        await until(() => harness.calls().length === 3)
        // Only `review` is signalled, so no harness can end the run first.
        child.kill(signal)
        const [, killedBy] = await closed
        assert.equal(killedBy, signal)
        assert.ok(!fs.existsSync(path.join(dir, '.scratch', 'review', 'run.ts')))
    }
})

test('a second run of a Target that is running fails', async (t) => {
    const { dir, harness, run, reviewDir } = setup({
        personas: GOOD,
        waitFor: 4,
        holding: ['adversary', 'pragmatist']
    })
    const { child } = startReview(t, dir, harness.dir)
    // The Auditor is done, so what the folder holds no longer changes.
    await until(() => harness.calls().length === 3 &&
        fs.existsSync(path.join(reviewDir(), '.running')) &&
        fs.existsSync(path.join(reviewDir(), 'auditor.md')))
    const before = fs.readdirSync(reviewDir()).sort()
    const res = run(ARGS)
    assert.equal(res.status, 1)
    assert.equal(harness.calls().length, 3)
    assert.match(res.stderr, /already running/)
    // The first run keeps its folder and its lock.
    assert.equal(child.exitCode, null)
    assert.deepEqual(fs.readdirSync(reviewDir()).sort(), before)
    assert.equal(
        fs.readFileSync(path.join(reviewDir(), '.running'), 'utf8').trim(),
        String(child.pid))
})

test('a lock left by a process that is gone is replaced', () => {
    const { run, reviewDir } = setup()
    // A pid that is no longer alive: a process that has ended.
    const gone = spawnSync(process.execPath, ['-e', ''])
    fs.mkdirSync(reviewDir(), { recursive: true })
    fs.writeFileSync(path.join(reviewDir(), '.running'), `${gone.pid}\n`)
    const res = run(ARGS)
    assert.equal(res.status, 0, res.stderr)
    assert.deepEqual(fs.readdirSync(reviewDir()).sort(), PANEL_FILES)
})
