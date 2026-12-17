import { test } from 'node:test'
import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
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
import { frontMatter } from './helpers/front-matter.ts'
import { REVIEW_BIN, runBin, tempDir } from './helpers/run.ts'

const RESPOND_BIN = path.join(path.dirname(REVIEW_BIN), 'respond.js')

const answer = (id:string|null, extra:object = {}) => ({
    point: 'the cache is never cleared',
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
// Each bad answer breaks a different field.
const BAD_VERDICT = wrap([answer('AUD-001', { verdict: 'maybe' })])
const BAD_ID = wrap([answer(7 as unknown as string)])
const NO_POINT = wrap([answer(null, { point: undefined })])

// A Review Document that is not one of our own reviews.
const DOCUMENT = 'feedback.md'
const REVIEW_DIR = DOCUMENT
const RESPONSE = path.join('.scratch', 'review', DOCUMENT, 'response.md')

function setup (
    outputs:string[] = [VALID],
    opts:FakeHarnessOptions = {}
) {
    const dir = tempDir()
    const review = path.join(dir, DOCUMENT)
    fs.writeFileSync(review, 'Some feedback.\n')
    const reviewDir = path.join(dir, '.scratch', 'review', DOCUMENT)
    const harness = installFakeHarness(dir, 'claude', { ...opts, outputs })
    const run = (args:string[]) => runBin(RESPOND_BIN, args, {
        cwd: dir, pathDirs: [harness.dir]
    })
    const list = () => fs.readdirSync(reviewDir).sort()
    // What the response records, from its front matter.
    const read = () => frontMatter(
        fs.readFileSync(path.join(reviewDir, 'response.md'), 'utf8'))
    return { dir, reviewDir, review, harness, run, list, read }
}

const ARGS = [REVIEW_DIR, 'claude', '-m', 'claude-opus-5-5']

test('an invalid answer then a valid one succeeds', () => {
    const { harness, run, list } = setup([BAD_VERDICT, VALID])
    assert.equal(run(ARGS).status, 0)
    assert.equal(harness.calls().length, 2)
    assert.ok(list().includes('response.md'))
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
    assert.equal(read().model,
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
    const { review, harness, run } = setup()
    const before = fs.readFileSync(review)
    assert.equal(run(ARGS).status, 0)
    const call = harness.calls()[0]!
    assert.equal(call[call.indexOf('--permission-mode') + 1], 'plan')
    const schema = JSON.parse(call[call.indexOf('--json-schema') + 1]!)
    assert.ok(schema.properties.responses)
    assert.deepEqual(fs.readFileSync(review), before)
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
    const file = read()
    assert.equal(file['model'], 'claude-sonnet-5-5')
    assert.equal(file['harness'], 'claude')
    assert.equal(file['effort'], 'high')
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
    const file = read()
    assert.equal(file['model'], 'claude-sonnet-5-5')
    assert.equal(file['harness'], 'claude')
    assert.equal(file['effort'], 'low')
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
    const file = read()
    assert.equal(file['model'], 'claude-opus-5-5')
    assert.equal(file['harness'], 'claude')
    assert.equal(file['effort'], null)
})

test('a reviewer-only config cannot provide a responder model', () => {
    const { dir, reviewDir, harness, run } = setup()
    fs.mkdirSync(path.join(dir, '.git'))
    fs.writeFileSync(path.join(dir, '.review.json'), JSON.stringify({
        reviewer: { model: 'claude-opus-5-5' }
    }))
    const res = run([REVIEW_DIR])
    assert.notEqual(res.status, 0)
    assert.match(res.stderr, /missing -m <model>.*"responder"/)
    assert.equal(harness.calls().length, 0)
    assert.ok(!fs.existsSync(reviewDir))
})

test('finds responder config from a subfolder', () => {
    const { dir, harness } = setup()
    fs.mkdirSync(path.join(dir, '.git'))
    fs.mkdirSync(path.join(dir, 'docs'))
    fs.writeFileSync(path.join(dir, 'docs', 'notes.md'), 'Notes.\n')
    fs.writeFileSync(path.join(dir, '.review.json'), JSON.stringify({
        responder: {
            model: 'claude-sonnet-5-5', harness: 'claude', effort: 'high'
        }
    }))
    const res = runBin(RESPOND_BIN, ['notes.md'], {
        cwd: path.join(dir, 'docs'), pathDirs: [harness.dir]
    })
    assert.equal(res.status, 0, res.stderr)
    const call = harness.calls()[0]!
    assert.equal(call[call.indexOf('--model') + 1], 'claude-sonnet-5-5')
    assert.equal(call[call.indexOf('--effort') + 1], 'high')
    const file = frontMatter(fs.readFileSync(path.join(
        dir, 'docs', '.scratch', 'review', 'notes.md', 'response.md'),
    'utf8'))
    assert.equal(file['model'], 'claude-sonnet-5-5')
    assert.equal(file['harness'], 'claude')
    assert.equal(file['effort'], 'high')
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
    const file = read()
    assert.equal(file['harness'], 'claude')
    assert.equal(file['model'], 'claude-sonnet-5-5')
    assert.equal(file['effort'], 'high')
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
        assert.equal(read().effort, null)
    }
})

test('the harness runs from the cwd', () => {
    const { dir, harness, run } = setup()
    assert.equal(run(ARGS).status, 0)
    assert.deepEqual(harness.cwds(), [dir])
})

test('on a terminal, respond draws progress and writes its file', async () => {
    const { dir, harness, list } = setup()
    const res = await runBinInPty(RESPOND_BIN, ARGS, {
        cwd: dir, pathDirs: [harness.dir]
    })
    assert.equal(res.status, 0, res.error + res.output)
    assert.ok(list().includes('response.md'))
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
    const project = setup([BAD_VERDICT, BAD_ID, NO_POINT])
    const res = await respondInPty(project)
    assert.equal(res.status, 1, res.error + res.output)
    assert.equal(project.harness.calls().length, 3)
    const rest = afterDisplay(res.output)
    assert.ok(rest.includes('response.failed.log'))
    // The problem with the last answer is still on screen.
    assert.ok(rest.includes('point'))
})

test('on a terminal, Ctrl-C gives the cursor back', async () => {
    // One call waiting for a second keeps the harness running.
    const { dir, reviewDir, harness } = setup([VALID], { waitFor: 2 })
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
    assert.ok(!fs.existsSync(path.join(reviewDir, 'response.md')))
})

test('off a terminal, respond prints only the written path', () => {
    const { run } = setup()
    const res = run(ARGS)
    assert.equal(res.status, 0, res.stderr)
    assert.equal(res.stdout, `${RESPONSE}\n`)
    assert.ok(!res.stderr.includes('\x1b'))
})

test('off a terminal, a retried and failed run draws nothing', () => {
    const { run } = setup([BAD_VERDICT, BAD_ID, NO_POINT])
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
    assert.ok(read()['createdAt'])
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

test('an old review directory is not a review document', () => {
    const { dir, harness, run } = setup()
    const old = path.join(dir, 'docs', 'auth', 'review_01')
    fs.mkdirSync(old, { recursive: true })
    fs.writeFileSync(path.join(old, 'review.json'), '{}')
    const res = run([path.join('docs', 'auth', 'review_01'), ...ARGS.slice(1)])
    assert.equal(res.status, 1)
    assert.equal(harness.calls().length, 0)
    assert.deepEqual(fs.readdirSync(old), ['review.json'])
})

test('a response folder holds no .json file', () => {
    const { reviewDir, run, list } = setup()
    assert.equal(run(ARGS).status, 0)
    assert.deepEqual(list().filter(n => n.endsWith('.json')), [])
    assert.ok(fs.existsSync(path.join(reviewDir, 'response.md')))
})
