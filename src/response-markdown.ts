import { writeFrontMatter } from './front-matter.ts'
import {
    VERDICTS,
    type DocumentResponse,
    type ResponseMetadata
} from './schema.ts'

function renderAnswer (r:DocumentResponse):string {
    const heading = r.id === null ? r.point : `${r.id}: ${r.point}`
    const lines = [`## ${heading}`, '', `Verdict: ${r.verdict}`, '',
        r.reasoning]
    if (r.evidence.length) {
        lines.push('', 'Evidence:', '', ...r.evidence.map(e => `- ${e}`))
    }
    if (r.action) lines.push('', `Action: ${r.action}`)
    return lines.join('\n')
}

/**
 * The text of `response.md`. `input` is the Review Document's path
 * relative to the folder, and `target` the Target it answers about, when
 * known.
 */
export function renderResponse (
    input:string,
    target:string|undefined,
    meta:ResponseMetadata,
    responses:DocumentResponse[]
):string {
    const counts = Object.fromEntries(VERDICTS.map(
        v => [v, responses.filter(r => r.verdict === v).length]))
    const front = writeFrontMatter({ input, target, ...meta, counts })
    return `${front}# Response\n\n` +
        responses.map(renderAnswer).join('\n\n') + '\n'
}
