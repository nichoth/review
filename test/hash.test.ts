import { test } from 'node:test'
import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { execFileSync } from 'node:child_process'
import { installFakeHarness } from './helpers/fake-harness.ts'
import { envelope, panelOf } from './helpers/answers.ts'
import { frontMatter } from './helpers/front-matter.ts'
import { REVIEW_BIN, runBin, tempDir } from './helpers/run.ts'

function setup () {
    const dir = tempDir()
    // Outside `dir`, so its call records are never part of a Target.
    const harness = installFakeHarness(tempDir(), 'claude', {
        personas: panelOf({}, envelope)
    })
    const write = (name:string, text = 'x\n') => {
        const file = path.join(dir, name)
        fs.mkdirSync(path.dirname(file), { recursive: true })
        fs.writeFileSync(file, text)
    }
    const git = (...args:string[]) => execFileSync('git', args, {
        cwd: dir,
        stdio: 'ignore'
    })
    const hash = (...args:string[]) =>
        runBin(REVIEW_BIN, ['hash', ...args], { cwd: dir })
    // Review `args` and return the sha256 its Persona file recorded.
    const recorded = (name:string, ...args:string[]) => {
        const res = runBin(
            REVIEW_BIN,
            [...args, '-m', 'claude-opus-5-5'],
            { cwd: dir, pathDirs: [harness.dir] })
        assert.equal(res.status, 0, res.stderr)
        const folder = args.includes('-o') ?
            path.join(dir, args[args.indexOf('-o') + 1]!) :
            path.join(dir, '.scratch', 'review', name)
        return frontMatter(fs.readFileSync(
            path.join(folder, 'auditor.md'), 'utf8'))['sha256']
    }
    const ls = () => fs.readdirSync(dir).sort()
    return { dir, harness, write, git, hash, recorded, ls }
}

test('hash of a file equals the recorded sha256', () => {
    const { write, hash, recorded } = setup()
    write('abc.md', '# Spec\n')
    const res = hash('abc.md')
    assert.equal(res.status, 0, res.stderr)
    assert.match(res.stdout, /^[0-9a-f]{64}\n$/)
    assert.equal(res.stdout.trim(), recorded('abc.md', 'abc.md'))
})

test('hash of a directory in git equals the recorded sha256', () => {
    const { write, git, hash, recorded } = setup()
    git('init')
    write('src/abc/one.ts')
    write('src/abc/two.ts', 'y\n')
    git('add', '.')
    const res = hash('src/abc')
    assert.equal(res.status, 0, res.stderr)
    assert.equal(res.stdout.trim(), recorded('abc', 'src/abc'))
})

test('hash with -o equals the sha256 recorded with the same -o', () => {
    const { write, git, hash, recorded } = setup()
    git('init')
    write('src/abc/one.ts')
    git('add', '.')
    const res = hash('src/abc', '-o', 'src/abc/out')
    assert.equal(res.status, 0, res.stderr)
    assert.equal(res.stdout.trim(),
        recorded('abc', 'src/abc', '-o', 'src/abc/out'))
})

test('hash changes after a file inside the Target changes', () => {
    const { write, git, hash } = setup()
    git('init')
    write('src/abc/one.ts')
    git('add', '.')
    const before = hash('src/abc').stdout
    write('src/abc/one.ts', 'changed\n')
    const after = hash('src/abc')
    assert.equal(after.status, 0, after.stderr)
    assert.notEqual(after.stdout, before)
})

test('a directory outside git has no hash', () => {
    const { write, hash } = setup()
    write('src/abc/one.ts')
    const res = hash('src/abc')
    assert.equal(res.status, 1)
    assert.equal(res.stdout, '')
    assert.ok(res.stderr.length > 0)
})

test('a missing path exits 1 with empty stdout', () => {
    const { hash } = setup()
    const res = hash('nope.md')
    assert.equal(res.status, 1)
    assert.equal(res.stdout, '')
    assert.ok(res.stderr.length > 0)
})

test('a directory with no files exits 1 with empty stdout', () => {
    const { dir, git, hash } = setup()
    git('init')
    fs.mkdirSync(path.join(dir, 'empty'))
    const res = hash('empty')
    assert.equal(res.status, 1)
    assert.equal(res.stdout, '')
})

test('hash writes nothing and calls no harness', () => {
    const { write, git, hash, harness, ls } = setup()
    git('init')
    write('src/abc/one.ts')
    git('add', '.')
    const before = ls()
    const res = hash('src/abc')
    assert.equal(res.status, 0, res.stderr)
    assert.deepEqual(ls(), before)
    assert.equal(harness.calls().length, 0)
})

test('hash needs exactly one path', () => {
    const { hash } = setup()
    assert.equal(hash().status, 1)
    assert.equal(hash('a', 'b').status, 1)
})
