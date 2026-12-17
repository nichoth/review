import { test } from 'node:test'
import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { installFakeHarness } from './helpers/fake-harness.ts'
import { answerOf, envelope, found } from './helpers/answers.ts'
import { frontMatter } from './helpers/front-matter.ts'
import { REVIEW_BIN, runBin, tempDir } from './helpers/run.ts'

const SPEC_TEXT = '# Auth\n\nSome spec text.\n'
const sha = (s:string) => createHash('sha256').update(s).digest('hex')

const MODEL = ['-m', 'claude-opus-5-5']

const CODE_TEXT = 'export const a = 1\n'

// Three answers that differ, so that a mix-up between them shows.
const ANSWERS = {
    auditor: answerOf('auditor', {
        verdict: 'conditional',
        summary: 'one',
        findings: [found({ title: 'a' }), found({ file: null, line: null })]
    }),
    adversary: answerOf('adversary', { summary: 'two' }),
    pragmatist: answerOf('pragmatist', {
        verdict: 'reject',
        summary: 'three',
        findings: [found({ fix: null, evidence: [] })]
    })
}

// A repo with a Spec and Code, and the answers in files outside it.
function setupPanel () {
    const dir = tempDir()
    const outside = tempDir()
    fs.mkdirSync(path.join(dir, 'docs'))
    fs.mkdirSync(path.join(dir, 'src'))
    fs.writeFileSync(path.join(dir, 'docs', 'auth.md'), SPEC_TEXT)
    fs.writeFileSync(path.join(dir, 'src', 'run.ts'), CODE_TEXT)
    const git = (...args:string[]) => execFileSync('git', [
        '-c', 'user.name=t', '-c', 'user.email=t@t', ...args
    ], { cwd: dir, encoding: 'utf8' }).trim()
    git('init', '-q')
    git('add', '.')
    git('commit', '-q', '-m', 'x')
    const harness = installFakeHarness(outside, 'claude', {
        personas: {
            auditor: [envelope(ANSWERS.auditor)],
            adversary: [envelope(ANSWERS.adversary)],
            pragmatist: [envelope(ANSWERS.pragmatist)]
        }
    })
    const temp = (content:unknown, name:string) => {
        const file = path.join(outside, name)
        fs.writeFileSync(file, typeof content === 'string' ?
            content :
            JSON.stringify(content))
        return file
    }
    const files = [
        temp(ANSWERS.auditor, 'auditor.json'),
        temp(ANSWERS.adversary, 'adversary.json'),
        temp(ANSWERS.pragmatist, 'pragmatist.json')
    ]
    const run = (args:string[]) => runBin(
        REVIEW_BIN, args, { cwd: dir, pathDirs: [harness.dir] })
    // The review directory a successful run printed.
    const made = (args:string[]) => {
        const res = run(args)
        assert.equal(res.status, 0, res.stderr)
        return res.stdout.trim()
    }
    const save = (args:string[], answers = files) =>
        run(['save', ...answers, ...args])
    // Every file of a Review Folder, without its time.
    const contents = (folder:string) => Object.fromEntries(
        fs.readdirSync(path.join(dir, folder)).sort().map(name => {
            const text = fs.readFileSync(
                path.join(dir, folder, name), 'utf8')
            assert.ok(/"?createdAt"?: "/.test(text), name)
            return [name, text.replace(/^\s*"?createdAt"?: .*\n/m, '')]
        }))
    // What the run recorded, from the front matter of a Persona file.
    const recorded = (folder:string) => frontMatter(fs.readFileSync(
        path.join(dir, folder, 'auditor.md'), 'utf8'))
    const exists = (...parts:string[]) =>
        fs.existsSync(path.join(dir, ...parts))
    return {
        dir,
        harness,
        temp,
        files,
        run,
        made,
        save,
        contents,
        recorded,
        exists
    }
}

const PANEL_TARGETS:[string, string, string[]][] = [
    ['a Spec', 'docs/auth.md', [path.join('.scratch', 'review', 'auth.md')]],
    ['Code', 'src/run.ts', [path.join('.scratch', 'review', 'run.ts')]],
    ['a directory', 'src', [path.join('.scratch', 'review', 'src')]]
]

for (const [name, target, [folder]] of PANEL_TARGETS) {
    test(`a saved panel on ${name} matches what review writes`, () => {
        const { files, made, contents, harness } = setupPanel()
        const reviewed = made([target, ...MODEL])
        const before = contents(reviewed)
        const calls = harness.calls().length
        const saved = made(
            ['save', ...files, '--target', target, ...MODEL])
        assert.equal(reviewed, folder)
        assert.equal(saved, folder)
        assert.deepEqual(contents(saved), before)
        assert.deepEqual(Object.keys(contents(saved)), [
            'README.md', 'adversary.md', 'auditor.md', 'pragmatist.md'
        ])
        assert.equal(harness.calls().length, calls)
    })
}

for (const [name, target] of PANEL_TARGETS) {
    test(`the answers on ${name} are taken in any order`, () => {
        const { files, made, save, contents } = setupPanel()
        const args = ['--target', target, ...MODEL]
        const first = made(['save', ...files, ...args])
        const before = contents(first)
        const [auditor, adversary, pragmatist] = files
        const res = save(args, [pragmatist!, auditor!, adversary!])
        assert.equal(res.status, 0, res.stderr)
        assert.deepEqual(contents(res.stdout.trim()), before)
    })
}

test('model, harness, effort and commit are recorded', () => {
    const { dir, files, made } = setupPanel()
    const head = execFileSync('git', ['rev-parse', 'HEAD'],
        { cwd: dir, encoding: 'utf8' }).trim()
    const saved = made(['save', ...files, 'claude', '--target',
        'docs/auth.md', '-m', 'opus', '--effort', 'high'])
    for (const persona of ['auditor', 'adversary', 'pragmatist']) {
        const file = frontMatter(fs.readFileSync(
            path.join(dir, saved, `${persona}.md`), 'utf8'))
        assert.equal(file['model'], 'claude-opus-5-5')
        assert.equal(file['harness'], 'claude')
        assert.equal(file['effort'], 'high')
        assert.equal(file['commit'], head)
    }
})

// Run `save` expecting it to be refused, with nothing written.
function refused (
    args:(files:string[], panel:ReturnType<typeof setupPanel>) => string[]
):string {
    const panel = setupPanel()
    const res = panel.run(['save', ...args(panel.files, panel)])
    assert.equal(res.status, 1, res.stdout)
    // Reported by the command, not thrown out of it.
    assert.ok(res.stderr.startsWith('review: '), res.stderr)
    assert.ok(!panel.exists('.scratch'))
    assert.deepEqual(panel.harness.calls(), [])
    return res.stderr
}

const ON_CODE = ['--target', 'src/run.ts', ...MODEL]

test('a missing Persona writes nothing', () => {
    refused(files => [files[0]!, files[1]!, ...ON_CODE])
})

test('a Persona given twice writes nothing', () => {
    const stderr = refused(files =>
        [files[0]!, files[1]!, files[1]!, ...ON_CODE])
    assert.ok(stderr.includes('pragmatist'), stderr)
})

const BAD_ANSWERS:[string, unknown][] = [
    ['invalid JSON', '{ nope'],
    ['not an object', []],
    ['no persona', { ...ANSWERS.pragmatist, persona: undefined }],
    ['an unknown persona', { ...ANSWERS.pragmatist, persona: 'optimist' }],
    ['no verdict', { ...ANSWERS.pragmatist, verdict: undefined }],
    ['an old severity', {
        ...ANSWERS.pragmatist, findings: [found({ severity: 'high' })]
    }],
    ['a merged review', {
        verdicts: { auditor: 'conditional' },
        summary: 's',
        findings: []
    }]
]

for (const [name, bad] of BAD_ANSWERS) {
    test(`an answer with ${name} writes nothing`, () => {
        refused((files, { temp }) =>
            [files[0]!, files[1]!, temp(bad, 'bad.json'), ...ON_CODE])
    })
}

test('the problems of every file are reported', () => {
    let bad:string[] = []
    const stderr = refused((_, { temp }) => {
        bad = [
            temp('{ nope', 'first.json'),
            temp({ ...ANSWERS.adversary, summary: 1 }, 'second.json'),
            temp({ ...ANSWERS.pragmatist, verdict: 'no' }, 'third.json')
        ]
        return [...bad, ...ON_CODE]
    })
    for (const file of bad) assert.ok(stderr.includes(file), stderr)
})

test('an answer file that cannot be read writes nothing', () => {
    refused(files => [files[0]!, files[1]!, 'gone.json', ...ON_CODE])
})

for (const target of ['docs/gone.md', 'docs/auth.md/x']) {
    test(`a missing Target ${target} writes nothing`, () => {
        refused(files => [...files, '--target', target, ...MODEL])
    })
}

test('an empty directory is not saved', () => {
    refused((files, { dir }) => {
        fs.mkdirSync(path.join(dir, 'empty'))
        return [...files, '--target', 'empty', ...MODEL]
    })
})

test('--spec with Code records the Spec as review does', () => {
    const { files, made, contents, recorded } = setupPanel()
    const args = ['--spec', 'docs/auth.md', ...MODEL]
    const reviewed = made(['src/run.ts', ...args])
    const before = contents(reviewed)
    const saved = made(
        ['save', ...files, '--target', 'src/run.ts', ...args])
    const file = recorded(saved)
    assert.equal(file['spec'], '../../../docs/auth.md')
    assert.equal(file['specSha256'], sha(SPEC_TEXT))
    assert.deepEqual(contents(saved), before)
})

test('a missing --spec writes nothing', () => {
    refused(files => [...files, '--spec', 'docs/gone.md', ...ON_CODE])
})

for (const target of ['docs/auth.md', 'src/run.ts']) {
    test(`--out names the Review Folder of ${target}`, () => {
        const { files, made, contents, exists } = setupPanel()
        const args = ['--out', 'out/reviews', ...MODEL]
        const saved = made(['save', ...files, '--target', target, ...args])
        const before = contents(saved)
        assert.equal(saved, path.join('out', 'reviews'))
        assert.ok(!exists('.scratch'))
        assert.deepEqual(contents(made([target, ...args])), before)
    })
}

test('a saved panel obeys the ownership rule, all or nothing', () => {
    const { dir, files, run, save, exists } = setupPanel()
    fs.mkdirSync(path.join(dir, 'other'))
    fs.writeFileSync(path.join(dir, 'other', 'run.ts'), 'other\n')
    const mine = ['--target', 'src/run.ts', ...MODEL]
    assert.equal(save(mine).status, 0)
    const folder = path.join(dir, '.scratch', 'review', 'run.ts')
    const before = fs.readdirSync(folder).sort()
    const res = run(['save', ...files, '--target', 'other/run.ts', ...MODEL])
    assert.equal(res.status, 1, res.stdout)
    assert.ok(res.stderr.includes('-o'), res.stderr)
    assert.deepEqual(fs.readdirSync(folder).sort(), before)
    const ok = run(['save', ...files, '--target', 'other/run.ts',
        '-o', 'elsewhere', ...MODEL])
    assert.equal(ok.status, 0, ok.stderr)
    assert.ok(exists('elsewhere', 'README.md'))
})

for (const out of [path.join('src', 'reviews'), path.join('src', 'a', 'b')]) {
    test(`a directory saved into ${out} has review's digest`, () => {
        const { files, made, recorded } = setupPanel()
        const args = ['--out', out, ...MODEL]
        const save = ['save', ...files, '--target', 'src', ...args]
        const first = recorded(made(save))
        const reviewed = recorded(made(['src', ...args]))
        const again = recorded(made(save))
        assert.equal(typeof first['sha256'], 'string')
        assert.equal(first['sha256'], reviewed['sha256'])
        assert.equal(again['sha256'], reviewed['sha256'])
    })
}

// The usage error for the two flags names both, unlike a crash or
// whatever a later step would report.
function namesBothFlags (stderr:string) {
    assert.ok(stderr.includes('--target'), stderr)
    assert.ok(stderr.includes('--response'), stderr)
    assert.doesNotMatch(stderr, /^\s+at /m)
}

test('neither --target nor --response writes nothing', () => {
    namesBothFlags(refused(files => [...files, ...MODEL]))
    namesBothFlags(refused(files => [files[0]!, ...MODEL]))
})

test('both --target and --response write nothing', () => {
    const { dir, run, temp, files } = setupPanel()
    const feedback = path.join(dir, 'feedback.md')
    fs.writeFileSync(feedback, 'x\n')
    const answer = temp({ responses: [] }, 'answer.json')
    // Three files suit `--target`; one suits `--response`.
    for (const first of [files, [answer]]) {
        const res = run(['save', ...first, '--target', 'docs/auth.md',
            '--response', feedback, ...MODEL])
        assert.equal(res.status, 1, res.stdout)
        namesBothFlags(res.stderr)
        assert.ok(!fs.existsSync(path.join(dir, '.scratch')))
    }
})

test('--spec with a Spec Target writes nothing', () => {
    refused(files => [
        ...files, '--target', 'docs/auth.md', '--spec', 'docs/auth.md',
        ...MODEL
    ])
})

test('save requires a model even with reviewer config', () => {
    const stderr = refused((files, { dir }) => {
        fs.writeFileSync(path.join(dir, '.review.json'), JSON.stringify({
            reviewer: { model: 'claude-opus-5-5' }
        }))
        return [...files, '--target', 'src/run.ts']
    })
    assert.match(stderr, /-m /)
})

test('the answer files are left as they were', () => {
    const { files, made } = setupPanel()
    const before = files.map(file => fs.readFileSync(file, 'utf8'))
    made(['save', ...files, '--target', 'docs/auth.md', ...MODEL])
    assert.deepEqual(
        files.map(file => fs.readFileSync(file, 'utf8')), before)
})

test('an unreadable file in a Code directory is reported', {
    // The mode does not stop root from reading.
    skip: process.getuid?.() === 0
}, () => {
    refused((files, { dir }) => {
        fs.chmodSync(path.join(dir, 'src', 'run.ts'), 0)
        return [...files, '--target', 'src', ...MODEL]
    })
})

const ANSWER = {
    responses: [{
        point: 'the cache is never cleared',
        id: null,
        verdict: 'confirmed',
        reasoning: 'because',
        evidence: ['src/a.ts:1'],
        action: 'clear it'
    }]
}

function setupResponse () {
    const base = setupPanel()
    fs.writeFileSync(path.join(base.dir, 'feedback.md'), 'Feedback.\n')
    const answer = base.temp(ANSWER, 'answer.json')
    const saveResponse = (input:string, args:string[] = []) =>
        base.run(['save', answer, '--response', input, ...MODEL, ...args])
    const responseAt = (...folder:string[]) => path.join(
        base.dir, ...folder, 'response.md')
    return { ...base, answer, saveResponse, responseAt }
}

const REVIEW_ROOT = ['.scratch', 'review']

test('--response on a foreign file writes under its base name', () => {
    const { saveResponse, responseAt } = setupResponse()
    const res = saveResponse('feedback.md')
    assert.equal(res.status, 0, res.stderr)
    assert.equal(res.stdout.trim(),
        path.join(...REVIEW_ROOT, 'feedback.md', 'response.md'))
    const fields = frontMatter(fs.readFileSync(
        responseAt(...REVIEW_ROOT, 'feedback.md'), 'utf8'))
    assert.equal(fields['model'], 'claude-opus-5-5')
    assert.equal(fields['harness'], 'claude')
    assert.equal(typeof fields['createdAt'], 'string')
    assert.equal(typeof fields['input'], 'string')
})

test('--response on a Review Folder writes into it and links it', () => {
    const { made, files, saveResponse, responseAt } = setupResponse()
    made(['save', ...files, '--target', 'src/run.ts', ...MODEL])
    const folder = path.join(...REVIEW_ROOT, 'run.ts')
    for (const input of [folder, path.join(folder, 'README.md'),
        path.join(folder, 'auditor.md')]) {
        fs.rmSync(responseAt(folder), { force: true })
        const res = saveResponse(input)
        assert.equal(res.status, 0, res.stderr)
        const fields = frontMatter(fs.readFileSync(responseAt(folder),
            'utf8'))
        assert.equal(typeof fields['target'], 'string')
        const readme = fs.readFileSync(
            path.resolve(path.dirname(responseAt(folder)), 'README.md'),
            'utf8')
        assert.ok(readme.includes('response.md'))
    }
})

test('--response -o names the folder', () => {
    const { dir, saveResponse, exists } = setupResponse()
    const res = saveResponse('feedback.md', ['-o', 'out/here'])
    assert.equal(res.status, 0, res.stderr)
    assert.ok(fs.existsSync(path.join(dir, 'out', 'here', 'response.md')))
    assert.ok(!exists('.scratch'))
})

test('an invalid answer writes nothing and says why', () => {
    const { temp, run, exists } = setupResponse()
    const bad = temp({ responses: [{ point: 'p', verdict: 'maybe' }] }, 'b')
    const res = run(['save', bad, '--response', 'feedback.md', ...MODEL])
    assert.equal(res.status, 1, res.stdout)
    assert.match(res.stderr, /verdict/)
    assert.ok(!exists('.scratch'))
})

test('a folder owned by a different input fails and names -o', () => {
    const { dir, saveResponse, responseAt } = setupResponse()
    fs.mkdirSync(path.join(dir, 'b'))
    fs.writeFileSync(path.join(dir, 'b', 'feedback.md'), 'Other.\n')
    assert.equal(saveResponse('feedback.md').status, 0)
    const before = fs.readFileSync(
        responseAt(...REVIEW_ROOT, 'feedback.md'), 'utf8')
    const res = saveResponse(path.join('b', 'feedback.md'))
    assert.equal(res.status, 1, res.stdout)
    assert.ok(res.stderr.includes('-o'), res.stderr)
    assert.equal(fs.readFileSync(
        responseAt(...REVIEW_ROOT, 'feedback.md'), 'utf8'), before)
})

test('--review is rejected', () => {
    const { run, answer, exists } = setupResponse()
    const res = run(['save', answer, '--review', 'x', ...MODEL])
    assert.equal(res.status, 1, res.stdout)
    assert.ok(!exists('.scratch'))
})

// A single-Persona save: one answer, written beside whatever is there.
const RUN_FOLDER = path.join(...REVIEW_ROOT, 'run.ts')

function setupOne () {
    const base = setupPanel()
    const saveOne = (args:string[] = [], answer = base.files[0]!) =>
        base.run(['save', answer, ...ON_CODE, ...args])
    const at = (...parts:string[]) => path.join(base.dir, ...parts)
    const read = (...parts:string[]) => fs.readFileSync(at(...parts), 'utf8')
    return { ...base, saveOne, at, read }
}

test('one answer writes its Persona file in the Review Folder', () => {
    const { saveOne, read, exists } = setupOne()
    const res = saveOne()
    assert.equal(res.status, 0, res.stderr)
    assert.equal(res.stdout.trim(), path.join(RUN_FOLDER, 'auditor.md'))
    const fields = frontMatter(read(RUN_FOLDER, 'auditor.md'))
    assert.equal(fields['persona'], 'auditor')
    assert.equal(fields['target'], '../../../src/run.ts')
    assert.ok(!exists(RUN_FOLDER, 'README.md'))
})

test('a second save of a Persona writes a new file', () => {
    const { saveOne, read } = setupOne()
    assert.equal(saveOne().status, 0)
    const first = read(RUN_FOLDER, 'auditor.md')
    const res = saveOne()
    assert.equal(res.status, 0, res.stderr)
    assert.equal(res.stdout.trim(), path.join(RUN_FOLDER, 'auditor-2.md'))
    assert.equal(frontMatter(read(RUN_FOLDER, 'auditor-2.md'))['persona'],
        'auditor')
    assert.equal(read(RUN_FOLDER, 'auditor.md'), first)
})

test('a save beside a full review leaves its files as they were', () => {
    const { files, made, saveOne, at, read } = setupOne()
    made(['save', ...files, ...ON_CODE])
    fs.writeFileSync(at(RUN_FOLDER, 'response.md'), 'answered\n')
    const before = Object.fromEntries(fs.readdirSync(at(RUN_FOLDER))
        .map(name => [name, read(RUN_FOLDER, name)]))
    const res = saveOne([], files[1]!)
    assert.equal(res.status, 0, res.stderr)
    assert.equal(res.stdout.trim(),
        path.join(RUN_FOLDER, 'adversary-2.md'))
    for (const [name, text] of Object.entries(before)) {
        assert.equal(read(RUN_FOLDER, name), text, name)
    }
    assert.deepEqual(fs.readdirSync(at(RUN_FOLDER)).sort(),
        [...Object.keys(before), 'adversary-2.md'].sort())
})

test('--file names the file, and never replaces one', () => {
    const { saveOne, read, exists, at } = setupOne()
    const file = path.join('notes', 'mine.md')
    const res = saveOne(['--file', file])
    assert.equal(res.status, 0, res.stderr)
    assert.equal(res.stdout.trim(), file)
    const fields = frontMatter(read(file))
    assert.equal(fields['persona'], 'auditor')
    assert.equal(fields['target'], '../src/run.ts')
    assert.ok(!exists('.scratch'))
    fs.writeFileSync(at('taken.md'), 'mine\n')
    const again = saveOne(['--file', 'taken.md'])
    assert.equal(again.status, 1, again.stdout)
    assert.equal(read('taken.md'), 'mine\n')
})

test('--dry-run prints the path a save then writes', () => {
    const { saveOne, exists, read } = setupOne()
    for (const expected of ['auditor.md', 'auditor-2.md']) {
        const dry = saveOne(['--dry-run'])
        assert.equal(dry.status, 0, dry.stderr)
        const said = dry.stdout.trim()
        assert.equal(said, path.join(RUN_FOLDER, expected))
        assert.ok(!exists(said))
        const res = saveOne()
        assert.equal(res.stdout.trim(), said)
        assert.ok(exists(said))
    }
    const dry = saveOne(['--dry-run', '--file', 'out.md'])
    assert.equal(dry.stdout.trim(), 'out.md')
    assert.ok(!exists('out.md'))
    assert.ok(!exists(RUN_FOLDER, 'auditor-3.md'))
    assert.ok(read(RUN_FOLDER, 'auditor.md'))
})

test('a dry run on a new Target leaves no folder', () => {
    const { saveOne, exists } = setupOne()
    const dry = saveOne(['--dry-run'])
    assert.equal(dry.status, 0, dry.stderr)
    assert.ok(!exists('.scratch'))
})

test('an invalid single answer writes nothing and names it', () => {
    const { saveOne, temp, exists } = setupOne()
    const bad = temp(answerOf('auditor', {
        findings: [found({ title: 7 })]
    }), 'bad-title.json')
    const res = saveOne([], bad)
    assert.equal(res.status, 1, res.stdout)
    assert.ok(res.stderr.includes(bad), res.stderr)
    assert.ok(!exists('.scratch'))
})

test('a folder of a different Target fails and names --file', () => {
    const { dir, saveOne, run, files, at } = setupOne()
    fs.mkdirSync(path.join(dir, 'other'))
    fs.writeFileSync(path.join(dir, 'other', 'run.ts'), 'other\n')
    assert.equal(saveOne().status, 0)
    const before = fs.readdirSync(at(RUN_FOLDER)).sort()
    const res = run(['save', files[0]!, '--target', 'other/run.ts',
        ...MODEL])
    assert.equal(res.status, 1, res.stdout)
    assert.ok(res.stderr.includes('--file'), res.stderr)
    assert.deepEqual(fs.readdirSync(at(RUN_FOLDER)).sort(), before)
})

test('a live run on the folder fails and writes nothing', () => {
    const { saveOne, at } = setupOne()
    fs.mkdirSync(at(RUN_FOLDER), { recursive: true })
    // This test's own pid, which is alive.
    fs.writeFileSync(at(RUN_FOLDER, '.running'), `${process.pid}\n`)
    for (const args of [[], ['--dry-run']]) {
        const res = saveOne(args)
        assert.equal(res.status, 1, res.stdout)
        assert.deepEqual(fs.readdirSync(at(RUN_FOLDER)), ['.running'])
    }
})

test('--file with -o is a usage error', () => {
    const { saveOne, exists } = setupOne()
    assert.equal(saveOne(['--file', 'a.md']).status, 0)
    const res = saveOne(['--file', 'b.md', '-o', 'out'])
    assert.equal(res.status, 1, res.stdout)
    assert.ok(res.stderr.includes('--file'), res.stderr)
    assert.ok(res.stderr.includes('-o'), res.stderr)
    assert.ok(!exists('b.md'))
    assert.ok(!exists('out'))
})
