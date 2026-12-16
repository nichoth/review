import * as fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { HarnessAdapter, HarnessRequest } from './harness/index.ts'
import type { ProgressDisplay } from './progress.ts'
import { runWithRetry, type AttemptResult } from './run.ts'
import {
    PERSONAS,
    validatePersonaAnswer,
    type Persona,
    type PersonaAnswer,
    type PersonaVerdict,
    type ReviewContent
} from './schema.ts'

const PROMPT_DIR = fileURLToPath(
    new URL('../skills/review/personas/', import.meta.url))

// Which prompt set a Persona gets.
export type TargetKind = 'code'|'spec'

function readPrompt (name:string):string {
    return fs.readFileSync(`${PROMPT_DIR}${name}.md`, 'utf8')
}

// How a Persona is named in the Progress Display, summaries and errors.
export const LABELS:Record<Persona, string> = {
    auditor: 'Auditor',
    adversary: 'Adversary',
    pragmatist: 'Pragmatist'
}

const ID_PREFIXES:Record<Persona, string> = {
    auditor: 'AUD',
    adversary: 'ADV',
    pragmatist: 'PRA'
}

/**
 * Give a Persona's findings their ids, in the order it listed them. Only
 * the fields a Persona writes are kept, so an id of its own is dropped.
 */
export function numbered ({ persona, findings }:PersonaAnswer) {
    return findings.map((f, i) => ({
        id: `${ID_PREFIXES[persona]}-${String(i + 1).padStart(3, '0')}`,
        severity: f.severity,
        file: f.file,
        line: f.line,
        title: f.title,
        detail: f.detail,
        fix: f.fix,
        evidence: f.evidence
    }))
}

/**
 * Join the Persona answers, given in Persona order, into one: a verdict
 * each, one summary labelled by Persona, and all the findings.
 */
export function merge (answers:PersonaAnswer[]):ReviewContent {
    const verdicts = Object.fromEntries(
        answers.map(a => [a.persona, a.verdict])
    ) as Record<Persona, PersonaVerdict>
    const summary = answers
        .map(a => `${LABELS[a.persona]}: ${a.summary}`)
        .join('\n\n')
    const findings = answers.flatMap(a =>
        numbered(a).map(f => ({ ...f, persona: a.persona })))
    return { verdicts, summary, findings }
}

export interface PersonaRun {
    persona:Persona;
    result:AttemptResult<PersonaAnswer>;
}

/**
 * Review a Target once per Persona, concurrently. Returns how each run
 * ended, in Persona order. Each Persona reports to its own row of
 * `progress`, and `onRun` hears of its run as soon as it ends, without
 * waiting for the others.
 */
export async function runPanel (
    adapter:HarnessAdapter,
    req:Omit<HarnessRequest, 'prompt'>,
    kind:TargetKind,
    targetPath:string,
    cwd:string,
    progress:ProgressDisplay,
    onRun:(run:PersonaRun) => void,
    specPath?:string
):Promise<PersonaRun[]> {
    const rules = readPrompt('rules')
    const targets = `Target: ${targetPath}\n` +
        (specPath ? `Spec: ${specPath}\n` : '')
    return Promise.all(PERSONAS.map(async persona => {
        const lane = readPrompt(`${kind}/${persona}`)
        const prompt = `${lane}\n${rules}\n${targets}`
        const result = await runWithRetry<PersonaAnswer>(
            adapter, { ...req, prompt }, cwd, content => {
                const problems = validatePersonaAnswer(content, persona)
                return problems.length ?
                    { problems } :
                    { value: content as PersonaAnswer }
            },
            progress.reporter(LABELS[persona]))
        onRun({ persona, result })
        return { persona, result }
    }))
}

export type Panel =
    { ok:true, answers:PersonaAnswer[] }|
    // `invalid` lists the Personas whose final answer failed validation.
    { ok:false, error:string, invalid:Persona[] }

/**
 * The answers of a panel, when every Persona gave one, or else what went
 * wrong with each that did not.
 */
export function collect (runs:PersonaRun[]):Panel {
    const answers:PersonaAnswer[] = []
    const errors:string[] = []
    const invalid:Persona[] = []
    for (const { persona, result } of runs) {
        if (result.ok) {
            answers.push(result.value)
            continue
        }
        errors.push(`${LABELS[persona]}: ${result.error}`)
        if (result.validation) invalid.push(persona)
    }
    return errors.length ?
        { ok: false, error: errors.join('\n'), invalid } :
        { ok: true, answers }
}
