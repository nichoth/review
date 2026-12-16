/**
 * Parse the front matter of a markdown file the tool wrote: `---` lines
 * around `key: <JSON value>` lines. Returns its fields.
 */
export function frontMatter (text:string):Record<string, unknown> {
    const lines = text.split('\n')
    if (lines[0] !== '---') throw new Error('no front matter')
    const end = lines.indexOf('---', 1)
    if (end === -1) throw new Error('front matter is not closed')
    const fields:Record<string, unknown> = {}
    for (const line of lines.slice(1, end)) {
        const at = line.indexOf(': ')
        if (at === -1) throw new Error(`bad front matter line: ${line}`)
        fields[line.slice(0, at)] = JSON.parse(line.slice(at + 2))
    }
    return fields
}
