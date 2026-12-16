import { test } from 'node:test'
import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { installFakeHarness } from './helpers/fake-harness.ts'
import { answerOf, envelope, found, panelOf } from './helpers/answers.ts'
import { frontMatter } from './helpers/front-matter.ts'
import { REVIEW_BIN, runBin, tempDir } from './helpers/run.ts'

const SPEC_TEXT = '# Auth\n\nSome spec text.\n'
const sha = (s:string) => createHash('sha256').update(s).digest('hex')

// A finding as a Review File holds it.
const finding = (id:string, persona = 'auditor') => ({
    id,
    ...found(),
    persona
})

const VERDICTS = {
    auditor: 'conditional', adversary: 'approve', pragmatist: 'reject'
}

// The part of a Review File that comes from the Personas.
const content = (extra:object = {}) => ({
    verdicts: VERDICTS,
    summary: 's',
    findings: [finding('AUD-001')],
    ...extra
})

const answer = (id:string, extra:object = {}) => ({
    id,
    verdict: 'confirmed',
    reasoning: 'because',
    evidence: [],
    action: 'fix it',
    ...extra
})

const reviewFileJson = () => ({
    spec: 'auth.md',
    specSha256: sha(SPEC_TEXT),
    model: 'claude-opus-5-5',
    harness: 'claude',
    effort: null,
    commit: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    verdicts: VERDICTS,
    summary: 's',
    findings: [finding('AUD-001'), finding('ADV-001')]
})

function setup () {
    const dir = tempDir()
    fs.mkdirSync(path.join(dir, 'docs'))
    fs.mkdirSync(path.join(dir, 'tmp'))
    const spec = path.join(dir, 'docs', 'auth.md')
    fs.writeFileSync(spec, SPEC_TEXT)
    const harness = installFakeHarness(dir, 'claude', { outputs: ['{}'] })
    const run = (args:string[]) => runBin(
        REVIEW_BIN, ['save', ...args], { cwd: dir, pathDirs: [harness.dir] })
    // Write the agent's temp file, outside the docs directory.
    const temp = (content:unknown, name = 'out.json') => {
        const file = path.join(dir, 'tmp', name)
        fs.writeFileSync(file, typeof content === 'string' ?
            content :
            JSON.stringify(content))
        return file
    }
    const list = () => fs.readdirSync(path.join(dir, 'docs')).sort()
    return { dir, spec, harness, run, temp, list }
}

const MODEL = ['-m', 'claude-opus-5-5']

const REVIEW_DIR = path.join('docs', 'auth', 'review_01')
const BOTH = [answer('AUD-001'), answer('ADV-001')]

// A saved spec review of `docs/auth.md`, in its review directory.
function setupReviewed () {
    const base = setup()
    const reviewDir = path.join(base.dir, REVIEW_DIR)
    fs.mkdirSync(reviewDir, { recursive: true })
    const review = path.join(reviewDir, 'review.json')
    fs.writeFileSync(review,
        JSON.stringify({ ...reviewFileJson(), spec: '../../auth.md' }))
    const answerIt = (responses:object[] = BOTH, args:string[] = []) =>
        base.run([base.temp({ responses }), '--review', REVIEW_DIR,
            ...MODEL, ...args])
    const files = () => fs.readdirSync(reviewDir).sort()
    const response = (n = 1) => JSON.parse(fs.readFileSync(
        path.join(reviewDir, `response_0${n}.json`), 'utf8'))
    return { ...base, reviewDir, review, answerIt, files, response }
}

test('--review writes the response into that directory', () => {
    const { harness, answerIt, files, response } = setupReviewed()
    const first = answerIt([
        answer('AUD-001'), answer('ADV-001', { verdict: 'rejected' })
    ])
    assert.equal(first.status, 0, first.stderr)
    assert.equal(first.stdout,
        `${path.join(REVIEW_DIR, 'response_01.json')}\n`)
    const second = answerIt()
    assert.equal(second.status, 0, second.stderr)
    assert.deepEqual(files(),
        ['response_01.json', 'response_02.json', 'review.json'])
    const file = response()
    assert.ok(!('review' in file))
    assert.equal(file.spec, '../../auth.md')
    assert.equal(file.specChanged, false)
    assert.equal(file.model, 'claude-opus-5-5')
    assert.equal(file.responses[1].verdict, 'rejected')
    assert.deepEqual(harness.calls(), [])
})

test('specChanged is true when the spec was edited after the review', () => {
    const { spec, answerIt, response } = setupReviewed()
    fs.writeFileSync(spec, SPEC_TEXT + 'edited\n')
    const res = answerIt()
    assert.equal(res.status, 0, res.stderr)
    assert.equal(response().specChanged, true)
})

test('--review without review.json writes nothing', () => {
    const { review, answerIt, files } = setupReviewed()
    fs.rmSync(review)
    const res = answerIt()
    assert.notEqual(res.status, 0)
    assert.deepEqual(files(), [])
})

test('--review with an invalid Review File writes nothing', () => {
    const { review, answerIt, files } = setupReviewed()
    fs.writeFileSync(review, JSON.stringify({ spec: '../../auth.md' }))
    const res = answerIt()
    assert.notEqual(res.status, 0)
    assert.deepEqual(files(), ['review.json'])
})

test('a response without --review writes nothing', () => {
    const { run, temp, files } = setupReviewed()
    const out = temp({
        review: path.join(REVIEW_DIR, 'review.json'), responses: BOTH
    })
    const res = run([out, ...MODEL])
    assert.notEqual(res.status, 0)
    assert.deepEqual(files(), ['review.json'])
})

test('--review with a review as input writes nothing', () => {
    const { run, temp, list, files } = setupReviewed()
    const before = list()
    const out = temp(content())
    const res = run([out, '--review', REVIEW_DIR, ...MODEL])
    assert.notEqual(res.status, 0)
    assert.deepEqual(list(), before)
    assert.deepEqual(files(), ['review.json'])
})

const BAD_RESPONSES:[string, () => object[]][] = [
    ['skipped', () => [answer('AUD-001')]],
    ['duplicated', () => [
        answer('AUD-001'), answer('AUD-001'), answer('ADV-001')
    ]],
    ['invented', () => [
        answer('AUD-001'), answer('ADV-001'), answer('PRA-009')
    ]]
]

for (const [name, make] of BAD_RESPONSES) {
    test(`a response with a ${name} finding id writes nothing`, () => {
        const { answerIt, files } = setupReviewed()
        const res = answerIt(make())
        assert.notEqual(res.status, 0)
        assert.deepEqual(files(), ['review.json'])
    })
}

const CODE_TEXT = 'export const a = 1\n'

function setupCode () {
    const base = setup()
    fs.mkdirSync(path.join(base.dir, 'src'))
    fs.writeFileSync(path.join(base.dir, 'src', 'run.ts'), CODE_TEXT)
    return base
}

test('--out with --review is a usage error', () => {
    const { dir, answerIt, files } = setupReviewed()
    const res = answerIt(BOTH, ['--out', 'reviews'])
    assert.notEqual(res.status, 0)
    assert.deepEqual(files(), ['review.json'])
    assert.ok(!fs.existsSync(path.join(dir, 'reviews')))
})

// A saved code review of `src/run.ts`, answered by a temp file.
function setupAnswer (reviewExtra:object = {}) {
    const base = setupCode()
    const review = {
        ...reviewFileJson(),
        spec: undefined,
        specSha256: undefined,
        code: '../../../src/run.ts',
        codeSha256: sha(CODE_TEXT),
        findings: [finding('AUD-001'), finding('ADV-001', 'adversary')],
        ...reviewExtra
    }
    const reviewDir = path.join(base.dir, '.scratch', 'run.ts', 'review_01')
    fs.mkdirSync(reviewDir, { recursive: true })
    fs.writeFileSync(path.join(reviewDir, 'review.json'),
        JSON.stringify(review))
    const out = base.temp({
        responses: [answer('AUD-001'), answer('ADV-001')]
    })
    const answerIt = () =>
        base.run([out, '--review', reviewDir, ...MODEL])
    const response = () => JSON.parse(fs.readFileSync(
        path.join(reviewDir, 'response_01.json'), 'utf8'))
    return { ...base, reviewDir, answerIt, response }
}

test('a response to a code review is saved into its directory', () => {
    const { harness, answerIt, response } = setupAnswer()
    const res = answerIt()
    assert.equal(res.status, 0, res.stderr)
    const file = response()
    assert.equal(file.code, '../../../src/run.ts')
    assert.equal(file.codeChanged, false)
    assert.ok(!('review' in file))
    assert.equal(file.responses.length, 2)
    assert.ok(!('spec' in file))
    assert.ok(!('specChanged' in file))
    assert.deepEqual(harness.calls(), [])
})

test('a response keeps the spec of a code review', () => {
    const { spec, answerIt, response } = setupAnswer({
        spec: '../../../docs/auth.md', specSha256: sha(SPEC_TEXT)
    })
    fs.writeFileSync(spec, SPEC_TEXT + 'edited\n')
    const res = answerIt()
    assert.equal(res.status, 0, res.stderr)
    const file = response()
    assert.equal(file.spec, '../../../docs/auth.md')
    assert.equal(file.specChanged, true)
    assert.equal(file.codeChanged, false)
})

test('codeChanged is true after the reviewed file changes', () => {
    const { dir, answerIt, response } = setupAnswer()
    fs.appendFileSync(path.join(dir, 'src', 'run.ts'), '// edited\n')
    const res = answerIt()
    assert.equal(res.status, 0, res.stderr)
    assert.equal(response().codeChanged, true)
})

test('codeChanged is null when the review has no codeSha256', () => {
    const { answerIt, response } = setupAnswer({
        code: '../../../src', codeSha256: null
    })
    const res = answerIt()
    assert.equal(res.status, 0, res.stderr)
    assert.equal(response().codeChanged, null)
})

for (const codeSha256 of [sha(CODE_TEXT), null]) {
    const kind = codeSha256 === null ? 'no' : 'a'
    test(`missing code with ${kind} hash writes nothing`, () => {
        const { dir, reviewDir, answerIt } = setupAnswer({ codeSha256 })
        fs.rmSync(path.join(dir, 'src', 'run.ts'))
        const res = answerIt()
        assert.notEqual(res.status, 0)
        assert.deepEqual(fs.readdirSync(reviewDir), ['review.json'])
    })
}

test('a spec response records the commit of the spec', () => {
    const { dir, run, temp } = setup()
    const docs = path.join(dir, 'docs')
    const git = (...args:string[]) => execFileSync('git', [
        '-c', 'user.name=t', '-c', 'user.email=t@t', ...args
    ], { cwd: docs, encoding: 'utf8' }).trim()
    git('init', '-q')
    git('add', '.')
    git('commit', '-q', '-m', 'x')
    const reviews = path.join(dir, 'reviews', 'auth', 'review_01')
    fs.mkdirSync(reviews, { recursive: true })
    fs.writeFileSync(path.join(reviews, 'review.json'),
        JSON.stringify({
            spec: '../../../docs/auth.md',
            specSha256: sha(SPEC_TEXT),
            model: 'claude-opus-5-5',
            harness: 'claude',
            effort: null,
            commit: null,
            createdAt: '2026-01-01T00:00:00.000Z',
            ...content()
        }))
    const out = temp({
        responses: [{
            id: 'AUD-001',
            verdict: 'confirmed',
            reasoning: 'r',
            evidence: [],
            action: 'a'
        }]
    })
    const res = run([out, '--review', reviews, ...MODEL])
    assert.equal(res.status, 0, res.stderr)
    const file = JSON.parse(fs.readFileSync(
        path.resolve(dir, res.stdout.trim()), 'utf8'))
    assert.equal(file.commit, git('rev-parse', 'HEAD'))
})

for (const out of [undefined, path.join('src', 'reviews')]) {
    const where = out ?? '.scratch'
    test(`a response to a review kept in ${where} sees no change`, () => {
        const dir = tempDir()
        // Outside `dir`, so neither is ever part of the Target.
        const outside = tempDir()
        fs.mkdirSync(path.join(dir, 'src', 'reviews'), { recursive: true })
        fs.writeFileSync(path.join(dir, 'src', 'run.ts'), CODE_TEXT)
        fs.writeFileSync(path.join(dir, 'src', 'reviews', 'a.md'), 'a\n')
        execFileSync('git', ['init', '-q'], { cwd: dir })
        const harness = installFakeHarness(outside, 'claude', {
            personas: panelOf({}, envelope)
        })
        const temp = path.join(outside, 'out.json')
        fs.writeFileSync(temp, JSON.stringify({ responses: [] }))
        const run = (args:string[]) => {
            const res = runBin(REVIEW_BIN, [...args, ...MODEL],
                { cwd: dir, pathDirs: [harness.dir] })
            assert.equal(res.status, 0, res.stderr)
            return res.stdout.trim()
        }
        const reviewDir = run(
            ['src', ...(out === undefined ? [] : ['--out', out])])
        const written = run(['save', temp, '--review', reviewDir])
        const file = JSON.parse(
            fs.readFileSync(path.join(dir, written), 'utf8'))
        assert.equal(file.codeChanged, false)
    })
}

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
    // review.json, the bridge for the old `respond`.
    const reviewJson = (folder:string) => JSON.parse(fs.readFileSync(
        path.join(dir, folder, 'review.json'), 'utf8'))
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
        reviewJson,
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
            'README.md', 'adversary.md', 'auditor.md', 'pragmatist.md',
            'review.json'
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
    ['a merged review', content()]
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
    const { files, made, contents, reviewJson } = setupPanel()
    const args = ['--spec', 'docs/auth.md', ...MODEL]
    const reviewed = made(['src/run.ts', ...args])
    const before = contents(reviewed)
    const saved = made(
        ['save', ...files, '--target', 'src/run.ts', ...args])
    const file = reviewJson(saved)
    assert.equal(file.spec, '../../../docs/auth.md')
    assert.equal(file.specSha256, sha(SPEC_TEXT))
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
        const { files, made, reviewJson } = setupPanel()
        const args = ['--out', out, ...MODEL]
        const save = ['save', ...files, '--target', 'src', ...args]
        const first = reviewJson(made(save))
        const reviewed = reviewJson(made(['src', ...args]))
        const again = reviewJson(made(save))
        assert.equal(typeof first.codeSha256, 'string')
        assert.equal(first.codeSha256, reviewed.codeSha256)
        assert.equal(again.codeSha256, reviewed.codeSha256)
    })
}

// The usage error for the two flags names both, unlike a crash or
// whatever a later step would report.
function namesBothFlags (stderr:string) {
    assert.ok(stderr.includes('--target'), stderr)
    assert.ok(stderr.includes('--review'), stderr)
    assert.doesNotMatch(stderr, /^\s+at /m)
}

test('neither --target nor --review writes nothing', () => {
    namesBothFlags(refused(files => [...files, ...MODEL]))
    namesBothFlags(refused(files => [files[0]!, ...MODEL]))
})

test('both --target and --review write nothing', () => {
    const { dir, run, temp, files } = setupReviewed()
    const auditor = temp(ANSWERS.auditor, 'auditor.json')
    const adversary = temp(ANSWERS.adversary, 'adversary.json')
    const pragmatist = temp(ANSWERS.pragmatist, 'pragmatist.json')
    const flags = ['--review', REVIEW_DIR, '--target', 'docs/auth.md']
    // Three files suit `--target`; a response first suits `--review`.
    for (const first of [auditor, temp({ responses: BOTH })]) {
        const res = run(
            [first, adversary, pragmatist, ...flags, ...MODEL])
        assert.equal(res.status, 1, res.stdout)
        namesBothFlags(res.stderr)
        assert.deepEqual(files(), ['review.json'])
        assert.deepEqual(
            fs.readdirSync(path.join(dir, 'docs', 'auth')), ['review_01'])
    }
})

test('--spec with --review writes nothing', () => {
    const { answerIt, files } = setupReviewed()
    const res = answerIt(BOTH, ['--spec', 'docs/auth.md'])
    assert.equal(res.status, 1, res.stdout)
    assert.deepEqual(files(), ['review.json'])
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
