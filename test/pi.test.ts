import { test } from 'node:test'
import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { installFakeHarness } from './helpers/fake-harness.ts'
import { REVIEW_BIN, runBin, tempDir } from './helpers/run.ts'

const CONTENT = {
    summary: 'The spec is thin.',
    findings: [{
        id: 'F-001',
        title: 'No error handling',
        severity: 'high',
        description: 'Failure paths are not described.',
        evidence: ['auth.md:3'],
        recommendation: 'Describe failures.'
    }]
}
const MODEL = 'tiiny/RadixArk/DaisyRose-27B-Turbo'

function setup () {
    const dir = tempDir()
    fs.writeFileSync(path.join(dir, 'auth.md'), '# Auth\n')
    const harness = installFakeHarness(dir, 'pi', {
        outputs: [JSON.stringify(CONTENT)]
    })
    const run = (args:string[]) => runBin(REVIEW_BIN, args, {
        cwd: dir,
        pathDirs: [harness.dir]
    })
    const review = () => JSON.parse(fs.readFileSync(
        path.join(dir, 'auth.review-1.json'), 'utf8'))
    return { dir, harness, run, review }
}

const modelArg = (call:string[]) => call[call.indexOf('--model') + 1]

test('pi gets the model unchanged and the review records pi', () => {
    const { harness, run, review } = setup()
    assert.equal(run(['auth.md', 'pi', '-m', MODEL]).status, 0)
    assert.equal(modelArg(harness.calls()[0]!), MODEL)
    assert.equal(review().harness, 'pi')
    assert.equal(review().model, MODEL)
})

test('pi -m opus passes opus as written', () => {
    const { harness, run, review } = setup()
    assert.equal(run(['auth.md', 'pi', '-m', 'opus']).status, 0)
    assert.equal(modelArg(harness.calls()[0]!), 'opus')
    assert.equal(review().model, 'opus')
})

test('pi is never inferred from a model', () => {
    const { harness, run } = setup()
    assert.notEqual(run(['auth.md', '-m', MODEL]).status, 0)
    assert.equal(harness.calls().length, 0)
})

test('pi receives a restricted tool set', () => {
    const { harness, run } = setup()
    assert.equal(run(['auth.md', 'pi', '-m', MODEL]).status, 0)
    const call = harness.calls()[0]!
    assert.ok(call.includes('--tools'))
    const tools = call[call.indexOf('--tools') + 1]!.split(',')
    for (const writer of ['write', 'edit', 'bash']) {
        assert.ok(!tools.includes(writer))
    }
})

test('a pi effort level reaches pi; one off its ladder does not', () => {
    const ok = setup()
    assert.equal(
        ok.run(['auth.md', 'pi', '-m', MODEL, '--effort', 'high']).status,
        0)
    assert.equal(ok.review().effort, 'high')
    assert.ok(ok.harness.calls()[0]!.includes('high'))

    const bad = setup()
    assert.notEqual(
        bad.run(['auth.md', 'pi', '-m', MODEL, '--effort', 'max']).status,
        0)
    assert.equal(bad.harness.calls().length, 0)
})

test('no pi on PATH exits non-zero', () => {
    const { dir } = setup()
    const res = runBin(REVIEW_BIN, ['auth.md', 'pi', '-m', MODEL], {
        cwd: dir,
        isolate: true
    })
    assert.notEqual(res.status, 0)
})
