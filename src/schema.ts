// The order here is the order of the merged Findings.
export const PERSONAS = ['auditor', 'adversary', 'pragmatist'] as const

export type Persona = typeof PERSONAS[number]

const SEVERITIES = ['critical', 'warning', 'info'] as const

export const PERSONA_VERDICTS = ['approve', 'conditional', 'reject'] as const

export type PersonaVerdict = typeof PERSONA_VERDICTS[number]

// A finding as a Persona writes it.
export interface PersonaFinding {
    severity:typeof SEVERITIES[number];
    file:string|null;
    line:number|null;
    title:string;
    detail:string;
    fix:string|null;
    evidence:string[];
}

// What a Persona replies with.
export interface PersonaAnswer {
    persona:Persona;
    verdict:PersonaVerdict;
    summary:string;
    findings:PersonaFinding[];
}

const stringOrNull = { type: ['string', 'null'] } as const

// JSON schema handed to harnesses that can constrain their output.
export const personaAnswerSchema = {
    type: 'object',
    additionalProperties: false,
    required: ['persona', 'verdict', 'summary', 'findings'],
    properties: {
        persona: { type: 'string', enum: PERSONAS },
        verdict: { type: 'string', enum: PERSONA_VERDICTS },
        summary: { type: 'string' },
        findings: {
            type: 'array',
            items: {
                type: 'object',
                additionalProperties: false,
                required: [
                    'severity', 'file', 'line', 'title', 'detail', 'fix',
                    'evidence'
                ],
                properties: {
                    severity: { type: 'string', enum: SEVERITIES },
                    file: stringOrNull,
                    line: { type: ['integer', 'null'] },
                    title: { type: 'string' },
                    detail: { type: 'string' },
                    fix: stringOrNull,
                    evidence: { type: 'array', items: { type: 'string' } }
                }
            }
        }
    }
} as const

function isObject (v:unknown):v is Record<string, unknown> {
    return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function isStringArray (v:unknown):boolean {
    return Array.isArray(v) && v.every(s => typeof s === 'string')
}

function oneOf (values:readonly string[], v:unknown):boolean {
    return (values as readonly unknown[]).includes(v)
}

// The fields a Persona writes in a finding.
function findingErrors (
    f:Record<string, unknown>,
    at:string
):string[] {
    const errors:string[] = []
    if (!oneOf(SEVERITIES, f['severity'])) {
        errors.push(`${at}.severity must be one of ${SEVERITIES.join(', ')}`)
    }
    for (const key of ['title', 'detail']) {
        if (typeof f[key] !== 'string') {
            errors.push(`${at}.${key} must be a string`)
        }
    }
    for (const key of ['file', 'fix']) {
        if (f[key] !== null && typeof f[key] !== 'string') {
            errors.push(`${at}.${key} must be a string or null`)
        }
    }
    if (f['line'] !== null && !Number.isInteger(f['line'])) {
        errors.push(`${at}.line must be an integer or null`)
    }
    if (!isStringArray(f['evidence'])) {
        errors.push(`${at}.evidence must be an array of strings`)
    }
    return errors
}

// `summary` and `findings`, of a Persona answer.
function contentErrors (
    value:Record<string, unknown>,
    each:(f:Record<string, unknown>, at:string) => string[]
):string[] {
    const errors:string[] = []
    if (typeof value['summary'] !== 'string') {
        errors.push('summary must be a string')
    }
    const findings = value['findings']
    if (!Array.isArray(findings)) {
        errors.push('findings must be an array')
        return errors
    }
    findings.forEach((f, i) => {
        const at = `findings[${i}]`
        if (!isObject(f)) {
            errors.push(`${at} must be an object`)
            return
        }
        errors.push(...each(f, at))
    })
    return errors
}

/**
 * Check the answer of the Persona that was asked, or of any Persona when
 * none is named. Returns a list of problems, empty when the value is valid.
 */
export function validatePersonaAnswer (
    value:unknown,
    persona?:Persona
):string[] {
    if (!isObject(value)) return ['review must be an object']
    const errors:string[] = []
    if (persona === undefined) {
        if (!oneOf(PERSONAS, value['persona'])) {
            errors.push(`persona must be one of ${PERSONAS.join(', ')}`)
        }
    } else if (value['persona'] !== persona) {
        errors.push(`persona must be "${persona}"`)
    }
    if (!oneOf(PERSONA_VERDICTS, value['verdict'])) {
        errors.push(`verdict must be one of ${PERSONA_VERDICTS.join(', ')}`)
    }
    return [...errors, ...contentErrors(value, findingErrors)]
}

export const VERDICTS = [
    'confirmed', 'partly-confirmed', 'rejected', 'needs-info'
] as const

export interface ResponseMetadata {
    model:string;
    harness:string;
    effort:string|null;
    commit:string|null;
    createdAt:string;
}

// One answer to a point of any Review Document.
export interface DocumentResponse {
    point:string;
    id:string|null;
    verdict:typeof VERDICTS[number];
    reasoning:string;
    evidence:string[];
    action:string;
}

export interface DocumentResponseContent {
    responses:DocumentResponse[];
}

export const documentResponseSchema = {
    type: 'object',
    additionalProperties: false,
    required: ['responses'],
    properties: {
        responses: {
            type: 'array',
            items: {
                type: 'object',
                additionalProperties: false,
                required: [
                    'point', 'id', 'verdict', 'reasoning', 'evidence',
                    'action'
                ],
                properties: {
                    point: { type: 'string' },
                    id: { type: ['string', 'null'] },
                    verdict: { type: 'string', enum: VERDICTS },
                    reasoning: { type: 'string' },
                    evidence: { type: 'array', items: { type: 'string' } },
                    action: { type: 'string' }
                }
            }
        }
    }
} as const

/**
 * Check the shape of an answer to a Review Document. Ids are not checked
 * against anything, and no answer is required.
 */
export function validateDocumentResponse (value:unknown):string[] {
    if (!isObject(value)) return ['response must be an object']
    const responses = value['responses']
    if (!Array.isArray(responses)) return ['responses must be an array']
    const errors:string[] = []
    responses.forEach((r, i) => {
        const at = `responses[${i}]`
        if (!isObject(r)) {
            errors.push(`${at} must be an object`)
            return
        }
        const id = r['id']
        if (id !== null && typeof id !== 'string') {
            errors.push(`${at}.id must be a string or null`)
        }
        if (!(VERDICTS as readonly string[]).includes(r['verdict'] as string)) {
            errors.push(`${at}.verdict must be one of ${VERDICTS.join(', ')}`)
        }
        for (const key of ['point', 'reasoning', 'action']) {
            if (typeof r[key] !== 'string') {
                errors.push(`${at}.${key} must be a string`)
            }
        }
        if (!isStringArray(r['evidence'])) {
            errors.push(`${at}.evidence must be an array of strings`)
        }
    })
    return errors
}
