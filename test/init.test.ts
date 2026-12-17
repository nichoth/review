import { test } from 'node:test'
import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { installFakeHarness } from './helpers/fake-harness.ts'
import { envelope, panelOf } from './helpers/answers.ts'
import { runBinInPty } from './helpers/pty.ts'
import { REVIEW_BIN, runBin, tempDir } from './helpers/run.ts'

const PERSONAS = ['auditor', 'adversary', 'pragmatist']
const SKILLS = ['review', 'respond', ...PERSONAS]
const shipped = (name:string, file:string) => path.resolve(
    import.meta.dirname, '..', 'skills', name, file)

function setup () {
    const dir = tempDir()
    const run = (args:string[]) => runBin(REVIEW_BIN, args, { cwd: dir })
    return { dir, run }
}

test('init installs all five skills and relative links', () => {
    const { dir, run } = setup()
    const res = run(['init'])
    assert.equal(res.status, 0)
    assert.ok(!fs.existsSync(path.join(dir, '.review.json')))
    assert.match(res.stdout, /skipped \.review\.json.*not a TTY/)
    for (const name of SKILLS) {
        const installed = path.join(dir, '.agents', 'skills', name)
        assert.deepEqual(
            fs.readFileSync(path.join(installed, 'SKILL.md')),
            fs.readFileSync(shipped(name, 'SKILL.md')))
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
    const file = path.join(
        dir, '.agents', 'skills', 'review', 'personas', 'rules.md')
    fs.writeFileSync(file, 'edited')
    run(['init'])
    assert.equal(fs.readFileSync(file, 'utf8'), 'edited')
    assert.equal(run(['init', '--force']).status, 0)
    assert.deepEqual(fs.readFileSync(file),
        fs.readFileSync(shipped('review', 'personas/rules.md')))
})

test('--force recreates a missing or wrong link', () => {
    const { dir, run } = setup()
    run(['init'])
    const skills = path.join(dir, '.claude', 'skills')
    fs.rmSync(path.join(skills, 'review'))
    fs.rmSync(path.join(skills, 'respond'))
    fs.symlinkSync('../../nowhere', path.join(skills, 'respond'))
    fs.rmSync(path.join(skills, 'auditor'))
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
    const harness = installFakeHarness(dir, 'claude', {
        personas: panelOf({}, envelope)
    })
    for (const name of ['init', 'save']) {
        fs.writeFileSync(path.join(dir, name), '#!/bin/sh\n')
        const res = runBin(REVIEW_BIN,
            [`./${name}`, 'claude', '-m', 'claude-opus-5-5'],
            { cwd: dir, pathDirs: [harness.dir] })
        assert.equal(res.status, 0, res.stderr)
        // No extension, so these are Code and go to `.scratch`.
        assert.ok(fs.existsSync(path.join(
            dir, '.scratch', 'review', name, 'README.md')))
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
    const harness = installFakeHarness(dir, 'claude', {
        personas: panelOf({}, envelope)
    })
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

test('init preserves a config created while prompting', async () => {
    const { dir } = setup()
    const file = path.join(dir, '.review.json')
    const names = ['reviewer model', 'reviewer harness', 'reviewer effort',
        'responder model', 'responder harness', 'responder effort']
    let answered = 0
    const res = await runBinInPty(REVIEW_BIN, ['init'], {
        cwd: dir,
        onOutput: (output, send) => {
            const name = names[answered]
            if (name === undefined || !output.includes(name)) return
            if (answered === 0) {
                fs.writeFileSync(file, 'created by another process\n')
            }
            send('\n')
            answered++
        }
    })
    assert.equal(res.status, 0, res.error + res.output)
    assert.equal(fs.readFileSync(file, 'utf8'),
        'created by another process\n')
    assert.match(res.output, /skipped \.review\.json/)
})

test('init installs the Persona prompts with the review skill', () => {
    const { dir, run } = setup()
    assert.equal(run(['init']).status, 0)
    const names = ['auditor', 'adversary', 'pragmatist']
    const files = [
        'rules',
        path.join('code', 'NOTICE'),
        ...['code', 'spec'].flatMap(
            kind => names.map(name => path.join(kind, name)))
    ]
    for (const file of files) {
        const rel = path.join('personas', `${file}.md`)
        assert.deepEqual(
            fs.readFileSync(
                path.join(dir, '.agents', 'skills', 'review', rel)),
            fs.readFileSync(shipped('review', rel)))
    }
})

test('init installs the document prompt with the respond skill', () => {
    const { dir, run } = setup()
    assert.equal(run(['init']).status, 0)
    assert.deepEqual(
        fs.readFileSync(path.join(
            dir, '.agents', 'skills', 'respond', 'document-prompt.md')),
        fs.readFileSync(shipped('respond', 'document-prompt.md')))
})

function listFiles (dir:string, base = dir):string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
        const full = path.join(dir, e.name)
        return e.isDirectory() ? listFiles(full, base) :
            [path.relative(base, full)]
    }).sort()
}

test('an installed Persona Skill holds its source file names', () => {
    const { dir, run } = setup()
    assert.equal(run(['init']).status, 0)
    for (const name of PERSONAS) {
        const installed = path.join(dir, '.agents', 'skills', name)
        assert.ok(fs.existsSync(path.join(installed, 'SKILL.md')))
        assert.deepEqual(listFiles(installed), listFiles(shipped(name, '')))
    }
})

test('an installed Persona Skill is skipped, and --force replaces it', () => {
    const { dir, run } = setup()
    run(['init'])
    for (const name of PERSONAS) {
        const file = path.join(
            dir, '.agents', 'skills', name, 'SKILL.md')
        fs.writeFileSync(file, 'edited')
        run(['init'])
        assert.equal(fs.readFileSync(file, 'utf8'), 'edited')
        assert.equal(run(['init', '--force']).status, 0)
        assert.deepEqual(fs.readFileSync(file),
            fs.readFileSync(shipped(name, 'SKILL.md')))
    }
})
