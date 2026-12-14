import type { HarnessAdapter } from './index.ts'

function isObject (v:unknown):v is Record<string, unknown> {
    return typeof v === 'object' && v !== null && !Array.isArray(v)
}

// A line that is not JSON, such as a stray warning, is undefined.
function parseJson (text:string):unknown {
    try {
        return JSON.parse(text)
    } catch {
        return undefined
    }
}

function hasAnswer (event:unknown):event is Record<string, unknown> {
    return isObject(event) && (
        isObject(event['structured_output']) ||
        typeof event['result'] === 'string'
    )
}

// The input field that says what a tool call is about.
const MAIN_ARGUMENTS:Record<string, string[]> = {
    Read: ['file_path'],
    Grep: ['pattern', 'path'],
    Glob: ['pattern']
}

// Text of several lines is one display line each, without the blank ones.
function textLines (text:string):string[] {
    return text.split('\n').filter(line => line.trim())
}

function formatBlock (block:unknown):string[] {
    if (!isObject(block)) return []
    if (block['type'] === 'text') {
        return typeof block['text'] === 'string' ?
            textLines(block['text']) :
            []
    }
    if (block['type'] !== 'tool_use') return []
    const name = block['name']
    // The answer itself arrives as a StructuredOutput call.
    if (typeof name !== 'string' || name === 'StructuredOutput') return []
    const input = isObject(block['input']) ? block['input'] : {}
    const keys = Object.hasOwn(MAIN_ARGUMENTS, name) ?
        MAIN_ARGUMENTS[name]! :
        []
    const args = keys
        .map(key => input[key])
        .filter(value => typeof value === 'string')
    return [[name, ...args].join(' ')]
}

function formatEvent (event:unknown):string[] {
    if (!isObject(event)) return []
    if (event['type'] === 'system' && event['subtype'] === 'api_retry') {
        const error = event['error']
        return [typeof error === 'string' ? `retry: ${error}` : 'retry']
    }
    if (event['type'] !== 'assistant') return []
    const message = event['message']
    if (!isObject(message) || !Array.isArray(message['content'])) return []
    return message['content'].flatMap(formatBlock)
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
            '--output-format', 'stream-json',
            // claude requires this with `-p` and stream-json.
            '--verbose',
            '--json-schema', JSON.stringify(schema),
            ...(effort ? ['--effort', effort] : [])
        ]
    },

    // stdout is one JSON event per line. The answer is on the last event
    // that has one: in `structured_output` with a schema, otherwise in
    // `result`. A single envelope is a stream of one line.
    parseOutput (stdout) {
        const envelope = stdout.split('\n').map(parseJson).findLast(hasAnswer)
        if (!envelope) return undefined
        if (isObject(envelope['structured_output'])) {
            return envelope['structured_output']
        }
        return parseJson(String(envelope['result']))
    },

    formatLine (line) {
        const event = parseJson(line)
        // A line that is not JSON is shown as is.
        return event === undefined ? textLines(line) : formatEvent(event)
    }
}
