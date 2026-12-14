// Builds stdout like `claude -p --output-format stream-json --verbose`
// with `--json-schema`: one JSON event per line, and the answer on the
// final `result` event.

const assistant = (block:object) => ({
    type: 'assistant',
    message: { role: 'assistant', content: [block] }
})

const EVENTS:object[] = [
    { type: 'system', subtype: 'init', tools: ['Read', 'Grep', 'Glob'] },
    assistant({
        type: 'tool_use',
        id: 'toolu_1',
        name: 'Read',
        input: { file_path: 'docs/auth.md' }
    }),
    assistant({ type: 'text', text: 'Looking at the file.' })
]

/**
 * `events` come before the `result` line. A string is written as is, to
 * put a line that is not JSON in the stream.
 */
export function streamJson (
    content:object,
    events:(object|string)[] = EVENTS
):string {
    const result = {
        type: 'result',
        subtype: 'success',
        is_error: false,
        result: JSON.stringify(content),
        structured_output: content
    }
    return [...events, result]
        .map(e => typeof e === 'string' ? e : JSON.stringify(e))
        .join('\n') + '\n'
}
