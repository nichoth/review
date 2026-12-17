import { test } from 'node:test'
import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { installFakeHarness } from './helpers/fake-harness.ts'
import { frontMatter } from './helpers/front-matter.ts'
import { links } from './helpers/markdown-links.ts'
import { REVIEW_BIN, runBin, tempDir } from './helpers/run.ts'

const RESPOND_BIN = path.join(path.dirname(REVIEW_BIN), 'respond.js')
const ARGS = ['-m', 'claude-opus-5-5']

const VALID = JSON.stringify({
    structured_output: {
        responses: [{
            point: 'p',
            id: 'AUD-001',
            verdict: 'confirmed',
            reasoning: 'because',
            evidence: [],
            action: ''
        }]
    }
})

const front = (fields:Record<string, unknown>) =>
    '---\n' + Object.entries(fields)
        .map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join('\n') +
    '\n---\n\n'

// A repo with a Target and a hand-made Review Folder for it.
function setup (readme = true) {
    const dir = tempDir()
    fs.writeFileSync(path.join(dir, 'auth.md'), '# Auth\n')
    const folder = path.join(dir, '.scratch', 'review', 'auth.md')
    fs.mkdirSync(folder, { recursive: true })
    const run = { persona: 'auditor', target: '../../../auth.md' }
    fs.writeFileSync(path.join(folder, 'auditor.md'),
        front(run) + '# Auditor\n')
    if (readme) {
        fs.writeFileSync(path.join(folder, 'README.md'),
            front({ target: run.target, kind: 'spec' }) +
            '# Review\n\n## Files\n\n- [Auditor](auditor.md)\n\n' +
            '## Verdicts\n\nNone.\n')
    }
    const harness = installFakeHarness(dir, 'claude', { outputs: [VALID] })
    const respond = (args:string[]) => runBin(RESPOND_BIN, args, {
        cwd: dir, pathDirs: [harness.dir]
    })
    const prompt = () => harness.calls()[0]!.join('\n')
    const readmeText = () =>
        fs.readFileSync(path.join(folder, 'README.md'), 'utf8')
    return { dir, folder, harness, respond, prompt, readmeText }
}

const here = (p:string) => fs.realpathSync(p)

test('a Review Folder gets response.md, and the prompt has the Target',
    () => {
        const { dir, folder, respond, prompt } = setup()
        const res = respond([path.join('.scratch', 'review', 'auth.md'), ...ARGS])
        assert.equal(res.status, 0, res.stderr)
        const fields = frontMatter(
            fs.readFileSync(path.join(folder, 'response.md'), 'utf8'))
        assert.equal(here(path.resolve(folder, fields['target'] as string)),
            here(path.join(dir, 'auth.md')))
        assert.equal(fields['input'], 'README.md')
        assert.ok(prompt().includes(path.join(folder, 'README.md')))
        assert.ok(prompt().includes(here(path.join(dir, 'auth.md'))) ||
        prompt().includes(path.join(dir, 'auth.md')))
    })

test('a Persona file in a Review Folder is the document sent', () => {
    const { folder, respond, prompt } = setup()
    const file = path.join('.scratch', 'review', 'auth.md', 'auditor.md')
    const res = respond([file, ...ARGS])
    assert.equal(res.status, 0, res.stderr)
    assert.ok(fs.existsSync(path.join(folder, 'response.md')))
    assert.ok(prompt().includes(path.join(folder, 'auditor.md')))
    assert.ok(!prompt().includes(path.join(folder, 'README.md')))
})

test('a Review Folder without README.md fails before any harness', () => {
    const { folder, harness, respond } = setup(false)
    const res = respond([folder, ...ARGS])
    assert.equal(res.status, 1)
    assert.equal(harness.calls().length, 0)
    assert.ok(!fs.existsSync(path.join(folder, 'response.md')))
})

test('the README gains one link to response.md and nothing else', () => {
    const { folder, respond, readmeText } = setup()
    const before = readmeText()
    assert.equal(respond([folder, ...ARGS]).status, 0)
    const after = readmeText()
    assert.deepEqual(links(after), [...links(before), 'response.md'])
    assert.deepEqual(frontMatter(after), frontMatter(before))
    assert.equal(respond([folder, ...ARGS]).status, 0)
    assert.equal(links(readmeText()).filter(l => l === 'response.md').length,
        1)
})

test('-o puts response.md in the named folder', () => {
    const { dir, folder, respond, prompt } = setup()
    const res = respond([folder, ...ARGS, '-o', 'out/here'])
    assert.equal(res.status, 0, res.stderr)
    assert.ok(fs.existsSync(path.join(dir, 'out', 'here', 'response.md')))
    assert.ok(!fs.existsSync(path.join(folder, 'response.md')))
    assert.ok(prompt().includes('auth.md'))
})

test('a foreign file in a folder owned by a Target names -o', () => {
    const { dir, harness, respond } = setup()
    // Same base name as the reviewed Target, but another file.
    fs.mkdirSync(path.join(dir, 'other'))
    fs.writeFileSync(path.join(dir, 'other', 'auth.md'), 'feedback')
    const res = respond([path.join('other', 'auth.md'), ...ARGS])
    assert.equal(res.status, 1)
    assert.ok(res.stderr.includes('-o'), res.stderr)
    assert.equal(harness.calls().length, 0)
})

test('a directory that is not a Review Folder is an error', () => {
    const { dir, harness, respond } = setup()
    fs.mkdirSync(path.join(dir, 'plain'))
    fs.writeFileSync(path.join(dir, 'plain', 'README.md'), 'x')
    const res = respond(['plain', ...ARGS])
    assert.equal(res.status, 1)
    assert.equal(harness.calls().length, 0)
})
