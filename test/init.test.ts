import { test } from 'node:test'
import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { spawnSync } from 'node:child_process'
import { installFakeHarness } from './helpers/fake-harness.ts'
import { REVIEW_BIN, runBin, tempDir } from './helpers/run.ts'

const SKILLS = ['review', 'respond']
const shipped = (name:string, file:string) => path.resolve(
    import.meta.dirname, '..', 'skills', name, file)

function setup () {
    const dir = tempDir()
    const run = (args:string[]) => runBin(REVIEW_BIN, args, { cwd: dir })
    return { dir, run }
}

test('init installs both skills and relative links', () => {
    const { dir, run } = setup()
    const res = run(['init'])
    assert.equal(res.status, 0)
    assert.ok(!fs.existsSync(path.join(dir, '.review.json')))
    assert.match(res.stdout, /skipped \.review\.json.*not a TTY/)
    for (const name of SKILLS) {
        const installed = path.join(dir, '.agents', 'skills', name)
        assert.ok(fs.existsSync(path.join(installed, 'SKILL.md')))
        assert.deepEqual(
            fs.readFileSync(path.join(installed, 'prompt.md')),
            fs.readFileSync(shipped(name, 'prompt.md')))
        const link = path.join(dir, '.claude', 'skills', name)
        assert.ok(fs.lstatSync(link).isSymbolicLink())
        assert.equal(fs.readlinkSync(link),
            path.join('..', '..', '.agents', 'skills', name))
        assert.ok(fs.existsSync(path.join(link, 'SKILL.md')))
    }
})

test('init twice changes nothing and lists skipped paths', () => {
    const { dir, run } = setup()
    run(['init'])
    const file = path.join(dir, '.agents', 'skills', 'review', 'SKILL.md')
    const before = fs.statSync(file).mtimeMs
    const res = run(['init'])
    assert.equal(res.status, 0)
    assert.equal(fs.statSync(file).mtimeMs, before)
    assert.match(res.stdout + res.stderr, /\.agents\/skills\/review/)
})

test('a local edit survives init and --force overwrites it', () => {
    const { dir, run } = setup()
    run(['init'])
    const file = path.join(dir, '.agents', 'skills', 'review', 'prompt.md')
    fs.writeFileSync(file, 'edited')
    run(['init'])
    assert.equal(fs.readFileSync(file, 'utf8'), 'edited')
    assert.equal(run(['init', '--force']).status, 0)
    assert.deepEqual(fs.readFileSync(file),
        fs.readFileSync(shipped('review', 'prompt.md')))
})

test('--force recreates a missing or wrong link', () => {
    const { dir, run } = setup()
    run(['init'])
    const skills = path.join(dir, '.claude', 'skills')
    fs.rmSync(path.join(skills, 'review'))
    fs.rmSync(path.join(skills, 'respond'))
    fs.symlinkSync('../../nowhere', path.join(skills, 'respond'))
    assert.equal(run(['init', '--force']).status, 0)
    for (const name of SKILLS) {
        assert.equal(fs.readlinkSync(path.join(skills, name)),
            path.join('..', '..', '.agents', 'skills', name))
    }
})

test('a real folder at .claude/skills/review is never replaced', () => {
    const { dir, run } = setup()
    const real = path.join(dir, '.claude', 'skills', 'review')
    fs.mkdirSync(real, { recursive: true })
    fs.writeFileSync(path.join(real, 'mine.md'), 'mine')
    for (const args of [['init'], ['init', '--force']]) {
        const res = run(args)
        assert.equal(res.status, 0)
        assert.ok(res.stderr.length > 0)
        assert.ok(!fs.lstatSync(real).isSymbolicLink())
        assert.equal(fs.readFileSync(path.join(real, 'mine.md'), 'utf8'),
            'mine')
        assert.deepEqual(fs.readdirSync(real), ['mine.md'])
    }
})

test('files named init and save are reviewable as ./init', () => {
    const { dir } = setup()
    const content = JSON.stringify({
        structured_output: {
            summary: 's', findings: []
        }
    })
    const harness = installFakeHarness(dir, 'claude', { outputs: [content] })
    for (const name of ['init', 'save']) {
        fs.writeFileSync(path.join(dir, name), '#!/bin/sh\n')
        const res = runBin(REVIEW_BIN,
            [`./${name}`, 'claude', '-m', 'claude-opus-5-5'],
            { cwd: dir, pathDirs: [harness.dir] })
        assert.equal(res.status, 0, res.stderr)
        // No extension, so these are Code and go to `.scratch`.
        assert.ok(fs.existsSync(
            path.join(dir, '.scratch', `${name}.review-1.json`)))
    }
})

test('init --yes writes resolved defaults accepted by review', () => {
    const { dir, run } = setup()
    const res = run(['init', '--yes'])
    assert.equal(res.status, 0, res.stderr)
    const file = path.join(dir, '.review.json')
    const contents = fs.readFileSync(file, 'utf8')
    assert.equal(contents, JSON.stringify({
        reviewer: {
            model: 'claude-opus-5-5', harness: 'claude', effort: 'high'
        },
        responder: {
            model: 'gpt-6.1-terra', harness: 'codex', effort: 'high'
        }
    }, null, 4) + '\n')
    assert.match(res.stdout, /created \.review\.json/)
    fs.writeFileSync(path.join(dir, 'spec.md'), '# spec\n')
    const output = JSON.stringify({
        structured_output: {
            summary: 's', findings: []
        }
    })
    const harness = installFakeHarness(dir, 'claude', { outputs: [output] })
    const review = runBin(REVIEW_BIN, ['spec.md'], {
        cwd: dir, pathDirs: [harness.dir]
    })
    assert.equal(review.status, 0, review.stderr)
})

test('init --yes preserves an existing config', () => {
    const { dir, run } = setup()
    const file = path.join(dir, '.review.json')
    fs.writeFileSync(file, 'existing config\n')
    const res = run(['init', '--yes'])
    assert.equal(res.status, 0, res.stderr)
    assert.equal(fs.readFileSync(file, 'utf8'), 'existing config\n')
    assert.match(res.stdout, /skipped \.review\.json/)
})

test('init --yes --force replaces an existing config', () => {
    const { dir, run } = setup()
    const file = path.join(dir, '.review.json')
    fs.writeFileSync(file, 'existing config\n')
    const res = run(['init', '--yes', '--force'])
    assert.equal(res.status, 0, res.stderr)
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), {
        reviewer: {
            model: 'claude-opus-5-5', harness: 'claude', effort: 'high'
        },
        responder: {
            model: 'gpt-6.1-terra', harness: 'codex', effort: 'high'
        }
    })
    assert.match(res.stdout, /created \.review\.json/)
})

test('init --skills installs skills without touching config', () => {
    const { dir, run } = setup()
    const res = run(['init', '--skills'])
    assert.equal(res.status, 0, res.stderr)
    for (const name of SKILLS) {
        assert.ok(fs.existsSync(path.join(
            dir, '.agents', 'skills', name, 'SKILL.md')))
    }
    assert.ok(!fs.existsSync(path.join(dir, '.review.json')))
    assert.doesNotMatch(res.stdout + res.stderr, /\.review\.json/)
})

test('init rejects --skills with --yes before writing anything', () => {
    const { dir, run } = setup()
    const res = run(['init', '--skills', '--yes'])
    assert.notEqual(res.status, 0)
    assert.deepEqual(fs.readdirSync(dir), [])
})

test('init rejects unknown flags before writing anything', () => {
    const { dir, run } = setup()
    const res = run(['init', '--bogus'])
    assert.notEqual(res.status, 0)
    assert.deepEqual(fs.readdirSync(dir), [])
})

test('init preserves a config created while prompting', () => {
    const { dir } = setup()
    const script = `
import os, pty, select, subprocess, sys, time
master, slave = pty.openpty()
proc = subprocess.Popen([sys.argv[1], sys.argv[2], 'init'],
    cwd=sys.argv[3], stdin=slave, stdout=slave, stderr=slave)
os.close(slave)
output = b''
answered = 0
names = [b'reviewer model', b'reviewer harness', b'reviewer effort',
         b'responder model', b'responder harness', b'responder effort']
deadline = time.monotonic() + 15
while proc.poll() is None and time.monotonic() < deadline:
    ready, _, _ = select.select([master], [], [], 0.1)
    if not ready:
        continue
    try:
        output += os.read(master, 65536)
    except OSError:
        break
    if answered < len(names) and names[answered] in output:
        if answered == 0:
            with open(os.path.join(sys.argv[3], '.review.json'), 'w') as f:
                f.write('created by another process\\n')
        os.write(master, b'\\n')
        answered += 1
if proc.poll() is None:
    proc.kill()
    proc.wait()
    sys.exit('interactive init timed out')
print(output.decode(errors='replace'))
sys.exit(proc.returncode)
`
    const res = spawnSync('python3',
        ['-c', script, process.execPath, REVIEW_BIN, dir], {
            encoding: 'utf8', timeout: 20000
        })
    assert.equal(res.status, 0, res.stderr + res.stdout)
    assert.equal(fs.readFileSync(path.join(dir, '.review.json'), 'utf8'),
        'created by another process\n')
    assert.match(res.stdout, /skipped \.review\.json/)
})

test('init installs the Persona prompts with the review skill', () => {
    const { dir, run } = setup()
    assert.equal(run(['init']).status, 0)
    const files = ['auditor', 'adversary', 'pragmatist', 'rules', 'NOTICE']
    for (const file of files) {
        const rel = path.join('personas', `${file}.md`)
        assert.deepEqual(
            fs.readFileSync(
                path.join(dir, '.agents', 'skills', 'review', rel)),
            fs.readFileSync(shipped('review', rel)))
    }
})

test('init installs the code response prompt with the respond skill', () => {
    const { dir, run } = setup()
    assert.equal(run(['init']).status, 0)
    assert.deepEqual(
        fs.readFileSync(path.join(
            dir, '.agents', 'skills', 'respond', 'code-prompt.md')),
        fs.readFileSync(shipped('respond', 'code-prompt.md')))
})
