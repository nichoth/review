import { test } from 'node:test'
import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { installFakeHarness } from './helpers/fake-harness.ts'
import { answerOf, envelope, found, panelOf } from './helpers/answers.ts'
import { frontMatter } from './helpers/front-matter.ts'
import { links } from './helpers/markdown-links.ts'
import { REVIEW_BIN, runBin, tempDir } from './helpers/run.ts'

const ARGS = ['-m', 'claude-opus-5-5']
const PERSONAS = ['auditor', 'adversary', 'pragmatist']
const sha = (s:string) => createHash('sha256').update(s).digest('hex')

function setup (personas = panelOf({}, envelope)) {
    const dir = tempDir()
    // Outside `dir`, so its call records are never part of a Target.
    const harness = installFakeHarness(tempDir(), 'claude', { personas })
    const write = (name:string, text = 'x\n') => {
        const file = path.join(dir, name)
        fs.mkdirSync(path.dirname(file), { recursive: true })
        fs.writeFileSync(file, text)
    }
    const run = (args:string[]) => runBin(
        REVIEW_BIN, [...args, ...ARGS], { cwd: dir, pathDirs: [harness.dir] })
    const folder = (...parts:string[]) =>
        path.join(dir, '.scratch', 'review', ...parts)
    const fields = (file:string) =>
        frontMatter(fs.readFileSync(file, 'utf8'))
    const names = (d:string) => fs.readdirSync(d).sort()
    return { dir, harness, write, run, folder, fields, names }
}

const COMPLETE = [
    ...PERSONAS.map(p => `${p}.md`), 'README.md'
].sort()

test('a spec review lands in the Review Root, not beside the spec', () => {
    const { dir, write, run, folder, names } = setup()
    write('docs/auth.md', '# Auth\n')
    const res = run(['docs/auth.md'])
    assert.equal(res.status, 0, res.stderr)
    assert.deepEqual(names(folder('auth.md')), COMPLETE)
    assert.deepEqual(names(path.join(dir, 'docs')), ['auth.md'])
    assert.equal(res.stdout.trim(), path.join('.scratch', 'review', 'auth.md'))
})

test('code reviews land in the Review Root under their name', () => {
    const { dir, write, run, folder, names } = setup()
    write('src/run.ts')
    write('src/abc/one.ts')
    assert.equal(run(['src/run.ts']).status, 0)
    assert.equal(run(['src/abc/']).status, 0)
    assert.equal(run(['.']).status, 0)
    for (const name of ['run.ts', 'abc', path.basename(dir)]) {
        assert.deepEqual(names(folder(name)), COMPLETE, name)
    }
})

test('a Persona file records the Persona, Target and run', () => {
    const { dir, write, run, folder, fields } = setup(panelOf({
        verdict: 'conditional',
        findings: [found()]
    }, envelope))
    write('docs/auth.md', '# Auth\n')
    assert.equal(run(['docs/auth.md']).status, 0)
    for (const persona of PERSONAS) {
        const f = fields(folder('auth.md', `${persona}.md`))
        assert.equal(f['persona'], persona)
        assert.equal(f['kind'], 'spec')
        assert.equal(f['sha256'], sha('# Auth\n'))
        assert.equal(f['verdict'], 'conditional')
        assert.equal(f['model'], 'claude-opus-5-5')
        assert.equal(f['harness'], 'claude')
        assert.equal(f['effort'], null)
        assert.ok('commit' in f)
        assert.ok(!Number.isNaN(Date.parse(f['createdAt'] as string)))
        assert.equal(
            path.resolve(folder('auth.md'), f['target'] as string),
            path.join(dir, 'docs', 'auth.md'))
    }
})

test('a Code Persona file has the kind code, and --spec adds the Spec', () => {
    const { dir, write, run, folder, fields } = setup()
    write('run.ts', 'one\n')
    write('spec.md', 'the spec\n')
    assert.equal(run(['run.ts', '--spec', 'spec.md']).status, 0)
    const f = fields(folder('run.ts', 'auditor.md'))
    assert.equal(f['kind'], 'code')
    assert.equal(f['sha256'], sha('one\n'))
    assert.equal(f['specSha256'], sha('the spec\n'))
    assert.equal(
        path.resolve(folder('run.ts'), f['spec'] as string),
        path.join(dir, 'spec.md'))
})

test('README records the run, verdicts and counts, and links', () => {
    const { write, run, folder, fields } = setup({
        auditor: [envelope(answerOf('auditor', {
            verdict: 'reject',
            findings: [found({ severity: 'critical' }), found()]
        }))],
        adversary: [envelope(answerOf('adversary', {
            findings: [found({ severity: 'info' })]
        }))],
        pragmatist: [envelope(answerOf('pragmatist'))]
    })
    write('docs/auth.md', '# Auth\n')
    assert.equal(run(['docs/auth.md']).status, 0)
    const readme = path.join(folder('auth.md'), 'README.md')
    const f = fields(readme)
    assert.equal(f['model'], 'claude-opus-5-5')
    assert.equal(f['sha256'], sha('# Auth\n'))
    assert.deepEqual(f['verdicts'], {
        auditor: 'reject', adversary: 'approve', pragmatist: 'approve'
    })
    assert.deepEqual(f['counts'], {
        auditor: { critical: 1, warning: 1, info: 0 },
        adversary: { critical: 0, warning: 0, info: 1 },
        pragmatist: { critical: 0, warning: 0, info: 0 }
    })
    const found_ = links(fs.readFileSync(readme, 'utf8'))
    for (const persona of PERSONAS) {
        assert.ok(found_.includes(`${persona}.md`), persona)
    }
})

test('when one Persona fails, the others are kept and no README', () => {
    const { write, run, folder, names } = setup({
        ...panelOf({}, envelope),
        adversary: ['not json']
    })
    write('docs/auth.md')
    const res = run(['docs/auth.md'])
    assert.equal(res.status, 1)
    const kept = names(folder('auth.md'))
    assert.ok(kept.includes('auditor.md'))
    assert.ok(kept.includes('pragmatist.md'))
    assert.ok(!kept.includes('adversary.md'))
    assert.ok(!kept.includes('README.md'))
})

test('a second review replaces the folder, and its response.md', () => {
    const { write, run, folder, names } = setup()
    write('docs/auth.md')
    assert.equal(run(['docs/auth.md']).status, 0)
    fs.writeFileSync(folder('auth.md', 'response.md'), 'old')
    fs.writeFileSync(folder('auth.md', 'stray.txt'), 'old')
    assert.equal(run(['docs/auth.md']).status, 0)
    assert.deepEqual(names(folder('auth.md')), COMPLETE)
})

test('a folder of other files with no front matter is refused', () => {
    const { harness, write, run, folder, names } = setup()
    write('docs/auth.md')
    fs.mkdirSync(folder('auth.md'), { recursive: true })
    fs.writeFileSync(folder('auth.md', 'notes.txt'), 'mine')
    fs.mkdirSync(folder('auth.md', 'sub'))
    const res = run(['docs/auth.md'])
    assert.equal(res.status, 1)
    assert.ok(res.stderr.includes('-o'), res.stderr)
    assert.equal(harness.calls().length, 0)
    assert.deepEqual(names(folder('auth.md')), ['notes.txt', 'sub'])
    assert.equal(
        fs.readFileSync(folder('auth.md', 'notes.txt'), 'utf8'), 'mine')
})

test('an empty folder is written into', () => {
    const { write, run, folder, names } = setup()
    write('docs/auth.md')
    fs.mkdirSync(folder('auth.md'), { recursive: true })
    assert.equal(run(['docs/auth.md']).status, 0)
    assert.deepEqual(names(folder('auth.md')), COMPLETE)
})

test('a failed run keeps the earlier review', () => {
    const { dir, write, run, folder, names } = setup()
    write('docs/auth.md')
    assert.equal(run(['docs/auth.md']).status, 0)
    const before = names(folder('auth.md'))
    const text = fs.readFileSync(folder('auth.md', 'auditor.md'), 'utf8')
    const broken = installFakeHarness(tempDir(), 'claude', {
        personas: panelOf({}, envelope), exitCode: 1
    })
    const res = runBin(REVIEW_BIN, ['docs/auth.md', ...ARGS], {
        cwd: dir, pathDirs: [broken.dir]
    })
    assert.equal(res.status, 1)
    assert.deepEqual(names(folder('auth.md')), before)
    assert.equal(
        fs.readFileSync(folder('auth.md', 'auditor.md'), 'utf8'), text)
})

test('a fresh empty lock is held, not stale', () => {
    const { harness, write, run, folder, names } = setup()
    write('docs/auth.md')
    assert.equal(run(['docs/auth.md']).status, 0)
    const before = names(folder('auth.md'))
    // What a run that has made its lock but not yet written its pid shows.
    fs.writeFileSync(folder('auth.md', '.running'), '')
    const calls = harness.calls().length
    const res = run(['docs/auth.md'])
    assert.equal(res.status, 1)
    assert.equal(harness.calls().length, calls)
    assert.deepEqual(names(folder('auth.md')), [...before, '.running'].sort())
})

test('a different Target with the same name needs -o', () => {
    const { dir, harness, write, run, folder, names } = setup()
    write('a/auth.md', 'a\n')
    write('b/auth.md', 'b\n')
    assert.equal(run(['a/auth.md']).status, 0)
    const before = names(folder('auth.md'))
    const text = fs.readFileSync(folder('auth.md', 'auditor.md'), 'utf8')
    const calls = harness.calls().length
    const res = run(['b/auth.md'])
    assert.equal(res.status, 1)
    assert.ok(res.stderr.includes('-o'), res.stderr)
    assert.equal(harness.calls().length, calls)
    assert.deepEqual(names(folder('auth.md')), before)
    assert.equal(
        fs.readFileSync(folder('auth.md', 'auditor.md'), 'utf8'), text)
    const ok = run(['b/auth.md', '-o', 'elsewhere'])
    assert.equal(ok.status, 0, ok.stderr)
    assert.deepEqual(names(path.join(dir, 'elsewhere')), COMPLETE)
})

test('-o names the Review Folder itself', () => {
    const { dir, write, run, names } = setup()
    write('run.ts')
    const res = run(['run.ts', '-o', 'out/here'])
    assert.equal(res.status, 0, res.stderr)
    assert.deepEqual(names(path.join(dir, 'out', 'here')), COMPLETE)
    assert.ok(!fs.existsSync(path.join(dir, '.scratch', 'review')))
})

test('a directory Target keeps its sha256 once a review is in it', () => {
    const { dir, write, run, folder, fields } = setup()
    write('one.ts')
    execFileSync('git', ['init', '-q'], { cwd: dir })
    execFileSync('git', ['add', '.'], { cwd: dir })
    assert.equal(run(['.']).status, 0)
    const first = fields(folder(path.basename(dir), 'auditor.md'))['sha256']
    assert.equal(run(['.']).status, 0)
    const second = fields(folder(path.basename(dir), 'auditor.md'))['sha256']
    assert.equal(first, second)
    assert.equal(run(['.', '-o', 'out']).status, 0)
    assert.equal(fields(path.join(dir, 'out', 'auditor.md'))['sha256'],
        first)
    assert.equal(run(['.', '-o', 'out']).status, 0)
    assert.equal(fields(path.join(dir, 'out', 'auditor.md'))['sha256'],
        first)
})
