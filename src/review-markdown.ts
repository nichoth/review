// The markdown of a Review Folder: a file per Persona, and a README.
import { writeFrontMatter } from './front-matter.ts'
import { LABELS, numbered } from './panel.ts'
import type { PersonaAnswer, PersonaFinding } from './schema.ts'

// The severities, most serious first.
const SEVERITIES = ['critical', 'warning', 'info'] as const

type Severity = typeof SEVERITIES[number]

// What every file of one run records.
export type RunFields = Record<string, unknown>

type Numbered = ReturnType<typeof numbered>[number]

function where (f:PersonaFinding):string|null {
    if (f.file === null) return null
    return f.line === null ? f.file : `${f.file}:${f.line}`
}

function renderFinding (f:Numbered, level:string):string {
    const location = where(f)
    const lines = [
        `${level} ${f.id}: ${f.title}`,
        '',
        `Severity: ${f.severity}`,
        ...(location ? ['', `Location: ${location}`] : []),
        '',
        f.detail,
        ...(f.fix ? ['', `Fix: ${f.fix}`] : [])
    ]
    if (f.evidence.length) {
        lines.push('', 'Evidence:', '', ...f.evidence.map(e => `- ${e}`))
    }
    return lines.join('\n')
}

/**
 * The text of a Persona file. `run` has the fields the README shares.
 */
export function renderPersonaFile (
    run:RunFields,
    answer:PersonaAnswer
):string {
    const { persona, verdict, summary } = answer
    const front = writeFrontMatter({ persona, ...run, verdict })
    const findings = numbered(answer)
        .map(f => renderFinding(f, '###'))
    const body = [`# ${LABELS[persona]}`, '', summary]
    if (findings.length) body.push('', '## Findings', '', ...findings)
    return `${front}${body.join('\n')}\n`
}

function countsOf (answer:PersonaAnswer):Record<Severity, number> {
    return Object.fromEntries(SEVERITIES.map(s =>
        [s, answer.findings.filter(f => f.severity === s).length])
    ) as Record<Severity, number>
}

/**
 * The text of `README.md`, from the three answers in Persona order.
 */
export function renderReadme (
    run:RunFields,
    answers:PersonaAnswer[]
):string {
    const verdicts = Object.fromEntries(
        answers.map(a => [a.persona, a.verdict]))
    const counts = Object.fromEntries(
        answers.map(a => [a.persona, countsOf(a)]))
    const front = writeFrontMatter({ ...run, verdicts, counts })

    const files = answers.map(a =>
        `- [${LABELS[a.persona]}](${a.persona}.md)`)
    const people = answers.flatMap(a => [
        `### ${LABELS[a.persona]}: ${a.verdict}`, '', a.summary, ''
    ])
    const all = answers.flatMap(a => numbered(a)
        .map(f => ({ ...f, label: LABELS[a.persona] })))
    const grouped = SEVERITIES.flatMap(severity => {
        const here = all.filter(f => f.severity === severity)
        if (!here.length) return []
        return [
            `### ${severity}`, '',
            ...here.flatMap(f => [
                renderFinding(f, '####') + `\n\nFound by: ${f.label}`, ''
            ])
        ]
    })
    const body = [
        '# Review', '', '## Files', '', ...files, '',
        '## Verdicts', '', ...people,
        '## Findings', '',
        ...(grouped.length ? grouped : ['None.', ''])
    ]
    return `${front}${body.join('\n').trimEnd()}\n`
}

/**
 * `README.md` with a link to `response.md` added to its file index, when
 * it has none. Nothing else changes.
 */
export function addResponseLink (readme:string):string {
    if (readme.includes('](response.md)')) return readme
    const lines = readme.split('\n')
    const heading = lines.indexOf('## Files')
    if (heading === -1) return readme
    let last = -1
    for (let i = heading + 1; i < lines.length; i++) {
        if (lines[i]!.startsWith('- ')) last = i
        else if (lines[i]!.startsWith('#')) break
    }
    if (last === -1) return readme
    lines.splice(last + 1, 0, '- [Response](response.md)')
    return lines.join('\n')
}
