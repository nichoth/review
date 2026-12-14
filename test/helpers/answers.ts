import type { Persona } from './fake-harness.ts'

// A finding as a Persona writes it: no id.
export const found = (extra:object = {}) => ({
    severity: 'warning',
    file: 'src/run.ts',
    line: 1,
    title: 't',
    detail: 'd',
    fix: 'f',
    evidence: ['src/run.ts:1'],
    ...extra
})

// One Persona's answer.
export const answerOf = (persona:string, extra:object = {}) => ({
    persona,
    verdict: 'approve',
    summary: 's',
    findings: [] as object[],
    ...extra
})

/**
 * A valid answer for each Persona, all with the fields of `extra`. `wrap`
 * turns one into harness stdout.
 */
export function panelOf (
    extra:object = {},
    wrap:(content:object) => string = content => JSON.stringify(content)
):Record<Persona, string[]> {
    return {
        auditor: [wrap(answerOf('auditor', extra))],
        adversary: [wrap(answerOf('adversary', extra))],
        pragmatist: [wrap(answerOf('pragmatist', extra))]
    }
}

// The claude envelope, as a stream of one line.
export const envelope = (content:object) =>
    JSON.stringify({ structured_output: content })
