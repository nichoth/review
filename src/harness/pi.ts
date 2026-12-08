import type { HarnessAdapter } from './index.ts'

// pi has no output-schema flag, so the schema is appended to the prompt
// and the answer is read back as JSON from stdout.
export const pi:HarnessAdapter = {
    name: 'pi',
    bin: 'pi',

    // Non-interactive (`-p`), restricted to read-only tools. The model
    // string is passed exactly as written.
    buildArgs ({ model, prompt, effort, schema }) {
        const full = `${prompt}\nAnswer with only a JSON object that ` +
            `matches this JSON schema:\n${JSON.stringify(schema)}\n`
        return [
            '-p', full,
            '--model', model,
            '--tools', 'read,grep,find,ls',
            ...(effort ? ['--thinking', effort] : [])
        ]
    },

    parseOutput (stdout) {
        const text = stdout.trim()
        const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text)
        for (const candidate of [text, fenced?.[1]]) {
            if (candidate === undefined) continue
            try {
                return JSON.parse(candidate)
            } catch {
                // try the next candidate
            }
        }
        return undefined
    }
}
