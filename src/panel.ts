import * as fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { HarnessAdapter, HarnessRequest } from './harness/index.ts'
import { runWithRetry, type AttemptResult } from './run.ts'
import {
    PERSONAS,
    validateReviewContent,
    type Persona,
    type ReviewContent
} from './schema.ts'

const PROMPT_DIR = fileURLToPath(
    new URL('../skills/review/personas/', import.meta.url))

function readPrompt (name:string):string {
    return fs.readFileSync(`${PROMPT_DIR}${name}.md`, 'utf8')
}

function validate (content:unknown) {
    const problems = validateReviewContent(content)
    return problems.length ?
        { problems } :
        { value: content as ReviewContent }
}

/**
 * Join the Persona reviews into one: Findings in Persona order with
 * fresh ids, and one summary labelled by Persona.
 */
function merge (
    reviews:{ persona:Persona, content:ReviewContent }[]
):ReviewContent {
    const findings = reviews
        .flatMap(({ persona, content }) =>
            content.findings.map(f => ({ ...f, persona })))
        .map((f, i) => ({ ...f, id: `F-${String(i + 1).padStart(3, '0')}` }))
    const summary = reviews
        .map(r => `${r.persona}: ${r.content.summary}`)
        .join('\n\n')
    return { summary, findings }
}

/**
 * Review code once per Persona, concurrently, and merge the answers.
 * Fails when any Persona fails, so a review never holds a partial panel.
 */
export async function runPanel (
    adapter:HarnessAdapter,
    req:Omit<HarnessRequest, 'prompt'>,
    codePath:string,
    cwd:string,
    specPath?:string
):Promise<AttemptResult<ReviewContent>> {
    const rules = readPrompt('rules')
    const targets = `Target: ${codePath}\n` +
        (specPath ? `Spec: ${specPath}\n` : '')
    const runs = await Promise.all(PERSONAS.map(async persona => {
        const prompt = `${readPrompt(persona.toLowerCase())}\n${rules}\n` +
            targets
        const result = await runWithRetry<ReviewContent>(
            adapter, { ...req, prompt }, cwd, validate)
        return { persona, result }
    }))

    const reviews:{ persona:Persona, content:ReviewContent }[] = []
    const errors:string[] = []
    let raw = ''
    let validation = false
    for (const { persona, result } of runs) {
        if (result.ok) {
            reviews.push({ persona, content: result.value })
            continue
        }
        errors.push(`${persona}: ${result.error}`)
        if (result.validation) {
            validation = true
            raw += `--- ${persona} ---\n${result.raw}\n`
        }
    }
    if (errors.length) {
        return { ok: false, error: errors.join('\n'), raw, validation }
    }
    return { ok: true, value: merge(reviews) }
}
