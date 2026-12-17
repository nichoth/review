import { test } from 'node:test'
import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
import { installFakeHarness } from './helpers/fake-harness.ts'
import { frontMatter } from './helpers/front-matter.ts'
import { childEnv, REVIEW_BIN, runBin, tempDir } from './helpers/run.ts'

const RESPOND_BIN = path.join(path.dirname(REVIEW_BIN), 'respond.js')
const ARGS = ['-m', 'claude-opus-5-5']

const answer = (extra:object = {}) => ({
    point: 'the cache is never cleared',
    id: null,
    verdict: 'confirmed',
    reasoning: 'because',
    evidence: ['src/a.ts:1'],
    action: 'clear it',
    ...extra
})

const wrap = (responses:object[]) =>
    JSON.stringify({ structured_output: { responses } })

const VALID = wrap([
    answer(),
    answer({ id: 'AUD-001', verdict: 'rejected' }),
    answer({ verdict: 'rejected' })
])
// Each bad answer breaks a different field.
const NO_POINT = wrap([answer({ point: undefined })])
const BAD_VERDICT = wrap([answer({ verdict: 'maybe' })])
const BAD_ID = wrap([answer({ id: 7 })])

function setup (outputs:string[] = [VALID], waitFor?:number) {
    const dir = tempDir()
    fs.writeFileSync(path.join(dir, 'feedback.md'), 'Some feedback.\n')
    const harness = installFakeHarness(dir, 'claude', { outputs, waitFor })
    const run = (args:string[]) => runBin(RESPOND_BIN, args, {
        cwd: dir, pathDirs: [harness.dir]
    })
    const folder = path.join(dir, '.scratch', 'review', 'feedback.md')
    const response = path.join(folder, 'response.md')
    const fields = () => frontMatter(fs.readFileSync(response, 'utf8'))
    return { dir, harness, run, folder, response, fields }
}

test('writes response.md under the Review Root and prints it', () => {
    const { dir, run, response, fields } = setup()
    const res = run(['feedback.md', ...ARGS])
    assert.equal(res.status, 0, res.stderr)
    assert.equal(res.stdout,
        `${path.join('.scratch', 'review', 'feedback.md', 'response.md')}\n`)
    const input = path.resolve(
        path.dirname(response), fields()['input'] as string)
    assert.equal(fs.realpathSync(input),
        fs.realpathSync(path.join(dir, 'feedback.md')))
})

test('-o names the folder to write', () => {
    const { dir, run, folder } = setup()
    const res = run(['feedback.md', ...ARGS, '-o', 'out/here'])
    assert.equal(res.status, 0, res.stderr)
    assert.ok(fs.existsSync(path.join(dir, 'out', 'here', 'response.md')))
    assert.ok(!fs.existsSync(folder))
})

test('a second run overwrites response.md', () => {
    const { run, folder, harness } = setup()
    assert.equal(run(['feedback.md', ...ARGS]).status, 0)
    fs.writeFileSync(path.join(folder, 'response.md'), 'stale')
    assert.equal(run(['feedback.md', ...ARGS]).status, 0)
    assert.equal(harness.calls().length, 2)
    assert.deepEqual(fs.readdirSync(folder), ['response.md'])
    assert.notEqual(
        fs.readFileSync(path.join(folder, 'response.md'), 'utf8'), 'stale')
})

test('front matter records the run and counts by verdict', () => {
    const { dir, run, fields } = setup()
    execFileSync('git', ['init', '-q'], { cwd: dir })
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t',
        'commit', '-q', '--allow-empty', '-m', 'x'], { cwd: dir })
    const head = execFileSync('git', ['rev-parse', 'HEAD'],
        { cwd: dir, encoding: 'utf8' }).trim()
    assert.equal(run(['feedback.md', ...ARGS, '--effort', 'high']).status, 0)
    const f = fields()
    assert.equal(f['model'], 'claude-opus-5-5')
    assert.equal(f['harness'], 'claude')
    assert.equal(f['effort'], 'high')
    assert.equal(f['commit'], head)
    assert.ok(!Number.isNaN(Date.parse(f['createdAt'] as string)))
    assert.deepEqual(f['counts'], {
        confirmed: 1,
        'partly-confirmed': 0,
        rejected: 2,
        'needs-info': 0
    })
})

test('effort and commit are null when absent', () => {
    const { run, fields } = setup()
    assert.equal(run(['feedback.md', ...ARGS]).status, 0)
    assert.equal(fields()['effort'], null)
    assert.equal(fields()['commit'], null)
})

test('a null id and an empty responses array are accepted', () => {
    const a = setup([wrap([answer()])])
    assert.equal(a.run(['feedback.md', ...ARGS]).status, 0)
    const b = setup([wrap([])])
    assert.equal(b.run(['feedback.md', ...ARGS]).status, 0)
    assert.ok(fs.existsSync(b.response))
})

test('invalid answers are retried, then fail with a log', () => {
    const { harness, run, folder } = setup([NO_POINT, BAD_VERDICT, BAD_ID])
    const res = run(['feedback.md', ...ARGS])
    assert.notEqual(res.status, 0)
    assert.equal(harness.calls().length, 3)
    assert.deepEqual(fs.readdirSync(folder), ['response.failed.log'])
    const prompt = (n:number) => harness.calls()[n]!.join('\n')
    assert.ok(prompt(1).includes('point'))
    assert.ok(prompt(2).includes('verdict'))
})

test('the prompt names the input file', () => {
    const { dir, harness, run } = setup()
    assert.equal(run(['feedback.md', ...ARGS]).status, 0)
    const prompt = harness.calls()[0]!.join('\n')
    assert.ok(prompt.includes(path.join(dir, 'feedback.md')) ||
        prompt.includes(fs.realpathSync(path.join(dir, 'feedback.md'))))
})

test('a folder owned by another input fails and names -o', () => {
    const { dir, harness, run, folder } = setup()
    fs.mkdirSync(folder, { recursive: true })
    fs.mkdirSync(path.join(dir, 'other'))
    fs.writeFileSync(path.join(dir, 'other', 'feedback.md'), 'x')
    const mine = path.join(folder, 'response.md')
    const owned = '---\ninput: "../../../other/feedback.md"\n---\n'
    fs.writeFileSync(mine, owned)
    const res = run(['feedback.md', ...ARGS])
    assert.equal(res.status, 1)
    assert.ok(res.stderr.includes('-o'))
    assert.equal(harness.calls().length, 0)
    assert.equal(fs.readFileSync(mine, 'utf8'), owned)
    assert.deepEqual(fs.readdirSync(folder), ['response.md'])
})

test('a missing input exits 1 before any harness starts', () => {
    const { harness, run, dir } = setup()
    const res = run(['nope.md', ...ARGS])
    assert.equal(res.status, 1)
    assert.equal(harness.calls().length, 0)
    assert.ok(!fs.existsSync(path.join(dir, '.scratch')))
})

test('the lock is gone after a failed run', () => {
    const { run, folder } = setup([NO_POINT, BAD_VERDICT, BAD_ID])
    const failed = run(['feedback.md', ...ARGS])
    assert.equal(failed.status, 1)
    assert.ok(fs.existsSync(path.join(folder, 'response.failed.log')))
    assert.ok(!fs.existsSync(path.join(folder, '.running')))
})

test('the lock is gone after a successful run', () => {
    const { run, folder } = setup()
    assert.equal(run(['feedback.md', ...ARGS]).status, 0)
    assert.ok(!fs.existsSync(path.join(folder, '.running')))
})

test('a run that fails before writing leaves no folder', () => {
    const { run, dir, folder } = setup([NO_POINT, NO_POINT, NO_POINT])
    // Not a valid answer, and an exit with no raw log is not needed:
    // the folder must not outlive a run that wrote nothing else.
    fs.rmSync(path.join(dir, 'feedback.md'))
    assert.equal(run(['feedback.md', ...ARGS]).status, 1)
    assert.ok(!fs.existsSync(folder))
})

test('a second respond while one runs fails, the first is kept', async (t) => {
    const { dir, harness, run, folder } = setup([VALID], 2)
    const child = spawn(
        process.execPath, [RESPOND_BIN, 'feedback.md', ...ARGS], {
            cwd: dir,
            env: childEnv({ pathDirs: [harness.dir] }),
            stdio: 'ignore',
            detached: true
        })
    t.after(() => {
        try {
            process.kill(-child.pid!, 'SIGKILL')
        } catch {
            // Already ended.
        }
    })
    const deadline = Date.now() + 30000
    while (harness.calls().length < 1) {
        assert.ok(Date.now() < deadline, 'waited too long')
        await sleep(20)
    }
    const lock = path.join(folder, '.running')
    assert.equal(fs.readFileSync(lock, 'utf8').trim(), String(child.pid))
    const res = run(['feedback.md', ...ARGS])
    assert.equal(res.status, 1)
    assert.equal(harness.calls().length, 1)
    assert.equal(child.exitCode, null)
    assert.equal(fs.readFileSync(lock, 'utf8').trim(), String(child.pid))
})

test('a lock left by a process that is gone is replaced', () => {
    const { run, folder } = setup()
    const gone = spawnSync(process.execPath, ['-e', ''])
    fs.mkdirSync(folder, { recursive: true })
    fs.writeFileSync(path.join(folder, '.running'), `${gone.pid}\n`)
    const res = run(['feedback.md', ...ARGS])
    assert.equal(res.status, 0, res.stderr)
    assert.deepEqual(fs.readdirSync(folder), ['response.md'])
})
