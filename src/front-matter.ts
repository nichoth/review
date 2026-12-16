// Front matter of the markdown the tool writes: `---` lines around
// `key: <JSON value>` lines. That is a subset of YAML, written and read
// here so that there is no YAML dependency.

/**
 * The front matter block for `fields`, ending with a blank line.
 */
export function writeFrontMatter (fields:Record<string, unknown>):string {
    const lines = Object.entries(fields)
        .filter(([, value]) => value !== undefined)
        .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
    return ['---', ...lines, '---', '', ''].join('\n')
}

/**
 * The fields of a file's front matter, or null when it has none or it
 * is not in the format `writeFrontMatter` writes.
 */
export function parseFrontMatter (
    text:string
):Record<string, unknown>|null {
    const lines = text.split('\n')
    if (lines[0] !== '---') return null
    const end = lines.indexOf('---', 1)
    if (end === -1) return null
    const fields:Record<string, unknown> = {}
    for (const line of lines.slice(1, end)) {
        const at = line.indexOf(': ')
        if (at < 1) return null
        try {
            fields[line.slice(0, at)] = JSON.parse(line.slice(at + 2))
        } catch {
            return null
        }
    }
    return fields
}
