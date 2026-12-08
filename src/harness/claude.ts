import type { HarnessAdapter } from './index.ts'

function isObject (v:unknown):v is Record<string, unknown> {
    return typeof v === 'object' && v !== null && !Array.isArray(v)
}

export const claude:HarnessAdapter = {
    name: 'claude',
    bin: 'claude',

    // Non-interactive, read-only: plan mode, and only tools that read.
    buildArgs ({ model, prompt, effort, schema }) {
        return [
            '-p', prompt,
            '--model', model,
            '--permission-mode', 'plan',
            '--allowedTools', 'Read,Grep,Glob',
            '--output-format', 'json',
            '--json-schema', JSON.stringify(schema),
            ...(effort ? ['--effort', effort] : [])
        ]
    },

    // `--output-format json` wraps the answer in an envelope. With a
    // schema the answer is in `structured_output`, otherwise in `result`.
    parseOutput (stdout) {
        let envelope:unknown
        try {
            envelope = JSON.parse(stdout)
        } catch {
            return undefined
        }
        if (!isObject(envelope)) return undefined
        if (isObject(envelope['structured_output'])) {
            return envelope['structured_output']
        }
        if (typeof envelope['result'] === 'string') {
            try {
                return JSON.parse(envelope['result'])
            } catch {
                return undefined
            }
        }
        return undefined
    }
}
