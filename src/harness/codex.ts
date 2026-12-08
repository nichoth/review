import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import type { HarnessAdapter } from './index.ts'

// codex takes the output schema as a file path, so write one.
function writeSchemaFile (schema:object):string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'review-codex-'))
    process.once('exit', () => {
        fs.rmSync(dir, { recursive: true, force: true })
    })
    const file = path.join(dir, 'schema.json')
    fs.writeFileSync(file, JSON.stringify(schema))
    return file
}

export const codex:HarnessAdapter = {
    name: 'codex',
    bin: 'codex',

    // Non-interactive `codex exec` in its read-only sandbox.
    buildArgs ({ model, prompt, effort, schema }) {
        return [
            'exec',
            '--model', model,
            '--sandbox', 'read-only',
            '--skip-git-repo-check',
            '--ephemeral',
            '--output-schema', writeSchemaFile(schema),
            ...(effort ? ['-c', `model_reasoning_effort="${effort}"`] : []),
            prompt
        ]
    },

    // The final message is printed to stdout; with a schema it is JSON.
    parseOutput (stdout) {
        try {
            return JSON.parse(stdout.trim())
        } catch {
            return undefined
        }
    }
}
