import { test } from 'node:test'
import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { installFakeHarness } from './helpers/fake-harness.ts'
import { REVIEW_BIN, runBin, tempDir } from './helpers/run.ts'

test('a harness that exits non-zero fails without a retry', () => {
    const dir = tempDir()
    fs.writeFileSync(path.join(dir, 'auth.md'), '# Auth\n')
    const harness = installFakeHarness(dir, 'claude', {
        outputs: ['not a review'],
        exitCode: 1
    })
    const res = runBin(
        REVIEW_BIN,
        ['auth.md', 'claude', '-m', 'claude-opus-5-5'],
        { cwd: dir, pathDirs: [harness.dir] })
    assert.notEqual(res.status, 0)
    // One run for each Persona, and no second attempt.
    assert.equal(harness.calls().length, 3)
    // No review and no failed log.
    assert.deepEqual(
        fs.readdirSync(dir).filter(f => f.startsWith('auth')),
        ['auth.md'])
})
