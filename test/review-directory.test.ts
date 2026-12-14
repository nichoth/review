import { test } from 'node:test'
import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { execFileSync } from 'node:child_process'
import { installFakeHarness } from './helpers/fake-harness.ts'
import { envelope, panelOf } from './helpers/answers.ts'
import { afterDisplay, runBinInPty } from './helpers/pty.ts'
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
    const run = (target:string, cwd = dir) => runBin(
        REVIEW_BIN,
        [target, '-m', 'claude-opus-5-5'],
        { cwd, pathDirs: [harness.dir] })
    const read = (name:string, n = 1) => JSON.parse(fs.readFileSync(
        path.join(dir, '.scratch', name, `review_0${n}`, 'review.json'),
        'utf8'))
    const git = (...args:string[]) => execFileSync('git', args, {
        cwd: dir,
        stdio: 'ignore'
    })
    // The Review File in a review directory.
    const recorded = (reviewDir:string) => JSON.parse(fs.readFileSync(
        path.join(reviewDir, 'review.json'), 'utf8'))
    // Review `target` and return the hash the Review File recorded.
    const hashOf = (target:string, name = path.basename(target)) => {
        const res = run(target)
        assert.equal(res.status, 0, res.stderr)
        const written = path.join(dir, res.stdout.trim())
        assert.equal(path.basename(path.dirname(written)), name)
        return recorded(written).codeSha256
    }
    return { dir, harness, write, run, read, git, hashOf, recorded }
}

test('reviews a directory into .scratch, named after it', () => {
    const { harness, write, run, read } = setup()
    write('src/abc/one.ts')
    write('src/abc/deep/two.ts')
    const res = run('./src/abc/')
    assert.equal(res.status, 0, res.stderr)
    assert.equal(harness.calls().length, 3)
    assert.equal(read('abc').code, '../../../src/abc')
})

test('on a terminal, a directory review draws the display', async () => {
    const { dir, harness, write, read } = setup()
    write('src/abc/one.ts')
    const res = await runBinInPty(
        REVIEW_BIN,
        ['src/abc', '-m', 'claude-opus-5-5'],
        { cwd: dir, pathDirs: [harness.dir] })
    assert.equal(res.status, 0, res.error + res.output)
    assert.ok(afterDisplay(res.output)
        .includes(path.join('abc', 'review_01')))
    assert.equal(read('abc').code, '../../../src/abc')
})

test('a directory with a spec extension is still Code', () => {
    const { write, run, read } = setup()
    write('notes.md/one.ts')
    const res = run('notes.md')
    assert.equal(res.status, 0, res.stderr)
    assert.equal(read('notes.md').code, '../../../notes.md')
})

test('directories with the same name share a number sequence', () => {
    const { write, run, read } = setup()
    write('a/abc/one.ts')
    write('b/abc/one.ts')
    assert.equal(run('a/abc').status, 0)
    assert.equal(run('b/abc').status, 0)
    assert.equal(read('abc', 2).code, '../../../b/abc')
})

test('review . is named after the current directory', () => {
    const { dir, write, run, read } = setup()
    write('one.ts')
    const res = run('.')
    assert.equal(res.status, 0, res.stderr)
    assert.equal(read(path.basename(dir)).code, '../../..')
})

test('an empty directory fails without calling the harness', () => {
    const { dir, harness, run } = setup()
    fs.mkdirSync(path.join(dir, 'abc', 'nested'), { recursive: true })
    const res = run('abc')
    assert.notEqual(res.status, 0)
    assert.equal(harness.calls().length, 0)
    assert.ok(!fs.existsSync(path.join(dir, '.scratch')))
})

test('a directory holding only earlier reviews is empty', () => {
    const { harness, write, run } = setup()
    write('.scratch/old.review-1.json', '{}')
    const res = run('.')
    assert.notEqual(res.status, 0)
    assert.equal(harness.calls().length, 0)
})

test('in git, codeSha256 follows tracked and untracked files', () => {
    const { write, git, hashOf } = setup()
    git('init')
    write('abc/one.ts', 'one\n')
    git('add', 'abc')
    const first = hashOf('abc')
    assert.equal(typeof first, 'string')
    assert.equal(hashOf('abc'), first)

    write('abc/one.ts', 'changed\n')
    const changed = hashOf('abc')
    assert.notEqual(changed, first)

    write('abc/deep/new.ts')
    assert.notEqual(hashOf('abc'), changed)
})

test('in git, an ignored file does not change codeSha256', () => {
    const { write, git, hashOf } = setup()
    git('init')
    write('.gitignore', '*.log\n')
    write('abc/one.ts')
    const first = hashOf('abc')
    write('abc/debug.log')
    assert.equal(hashOf('abc'), first)
})

test('in git, deleting or renaming a file changes codeSha256', () => {
    const { dir, write, git, hashOf } = setup()
    git('init')
    write('abc/one.ts', 'one\n')
    write('abc/two.ts', 'two\n')
    git('add', 'abc')
    const first = hashOf('abc')
    fs.rmSync(path.join(dir, 'abc', 'two.ts'))
    const deleted = hashOf('abc')
    assert.notEqual(deleted, first)
    fs.renameSync(
        path.join(dir, 'abc', 'one.ts'), path.join(dir, 'abc', 'uno.ts'))
    assert.notEqual(hashOf('abc'), deleted)
})

test('in git, a link to a directory and a nested repo are hashed', () => {
    const { dir, write, git, hashOf } = setup()
    git('init')
    write('lib/one.ts')
    write('abc/one.ts')
    fs.symlinkSync('../lib', path.join(dir, 'abc', 'link'))
    write('abc/nested/two.ts', 'two\n')
    git('init', 'abc/nested')
    const first = hashOf('abc')
    write('abc/nested/two.ts', 'changed\n')
    assert.notEqual(hashOf('abc'), first)
})

test('outside a git repo codeSha256 is null', () => {
    const { write, hashOf } = setup()
    write('abc/one.ts')
    assert.equal(hashOf('abc'), null)
})

test('writing a review into the Target keeps codeSha256', () => {
    const { dir, write, git, hashOf } = setup()
    git('init')
    write('one.ts')
    // Tracked files in the review directory are left out too.
    write('.scratch/issue.md')
    git('add', '.')
    const name = path.basename(dir)
    const first = hashOf('.', name)
    assert.ok(fs.existsSync(path.join(
        dir, '.scratch', name, 'review_01', 'review.json')))
    write('.scratch/issue.md', 'changed\n')
    assert.equal(hashOf('.', name), first)
})

test('an --out directory inside the Target keeps codeSha256', () => {
    const { dir, harness, write, git, recorded } = setup()
    git('init')
    write('abc.md/one.ts')
    const hash = () => {
        const res = runBin(
            REVIEW_BIN,
            ['abc.md', '--code', '--out', 'abc.md/reviews',
                '-m', 'claude-opus-5-5'],
            { cwd: dir, pathDirs: [harness.dir] })
        assert.equal(res.status, 0, res.stderr)
        return recorded(path.join(dir, res.stdout.trim())).codeSha256
    }
    assert.equal(hash(), hash())
})

test('an --out directory in a nested repo keeps codeSha256', () => {
    // Everything under an output directory is left out, so the file edited
    // at the end must be outside it.
    for (const [out, edit] of [
        ['abc/nested/reviews', 'abc/nested/two.ts'],
        ['abc/nested', 'abc/one.ts']
    ] as const) {
        const { dir, harness, write, git, recorded } = setup()
        git('init')
        write('abc/one.ts')
        write('abc/nested/two.ts', 'two\n')
        git('init', 'abc/nested')
        const hash = () => {
            const res = runBin(
                REVIEW_BIN,
                ['abc', '--out', out, '-m', 'claude-opus-5-5'],
                { cwd: dir, pathDirs: [harness.dir] })
            assert.equal(res.status, 0, res.stderr)
            return recorded(path.join(dir, res.stdout.trim())).codeSha256
        }
        const first = hash()
        assert.equal(hash(), first, out)
        write(edit, 'changed\n')
        assert.notEqual(hash(), first, out)
    }
})

test('a directory reviewed into or beside itself keeps codeSha256', () => {
    // Into the Target, a directory inside it, and its parent, which makes
    // the Target its own Target folder.
    for (const out of ['src/abc', 'src/abc/reviews', 'src']) {
        for (const useGit of [true, false]) {
            const { dir, harness, write, git, recorded } = setup()
            if (useGit) git('init')
            write('src/abc/one.ts', 'one\n')
            const hash = () => {
                const res = runBin(
                    REVIEW_BIN,
                    ['src/abc', '--out', out, '-m', 'claude-opus-5-5'],
                    { cwd: dir, pathDirs: [harness.dir] })
                assert.equal(res.status, 0, res.stderr)
                return recorded(path.join(dir, res.stdout.trim())).codeSha256
            }
            const first = hash()
            assert.equal(hash(), first, out)
            if (!useGit) continue
            write('src/abc/one.ts', 'changed\n')
            assert.notEqual(hash(), first, out)
        }
    }
})

test('only review directories are left out of the Target folder', () => {
    const { dir, harness, write, git, recorded } = setup()
    git('init')
    write('one.ts')
    const name = path.basename(dir)
    const hash = () => {
        const res = runBin(
            REVIEW_BIN,
            ['.', '--out', '.', '-m', 'claude-opus-5-5'],
            { cwd: dir, pathDirs: [harness.dir] })
        assert.equal(res.status, 0, res.stderr)
        return recorded(path.join(dir, res.stdout.trim())).codeSha256
    }
    const first = hash()
    assert.equal(hash(), first)
    write(`${name}/notes.md`)
    const noted = hash()
    assert.notEqual(noted, first)
    write(`${name}/review_notes/one.ts`)
    assert.notEqual(hash(), noted)
})

test('a directory holding only its review directories is empty', () => {
    const { dir, harness, write } = setup()
    write(`${path.basename(dir)}/review_01/review.json`, '{}')
    const res = runBin(
        REVIEW_BIN,
        ['.', '--out', '.', '-m', 'claude-opus-5-5'],
        { cwd: dir, pathDirs: [harness.dir] })
    assert.notEqual(res.status, 0)
    assert.equal(harness.calls().length, 0)
    assert.deepEqual(
        fs.readdirSync(path.join(dir, path.basename(dir))), ['review_01'])
})
