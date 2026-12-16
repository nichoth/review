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

// The tool adds the id and, in the Review File, the Persona.
export interface Finding extends PersonaFinding {
    id:string;
    persona:Persona;
}

// What a Persona replies with.
export interface PersonaAnswer {
    persona:Persona;
    verdict:PersonaVerdict;
    summary:string;
    findings:PersonaFinding[];
}

// The part of a Review File that comes from the three Persona answers.
export interface ReviewContent {
    verdicts:Record<Persona, PersonaVerdict>;
    summary:string;
    findings:Finding[];
}

interface ReviewMetadata {
    model:string;
    harness:string;
    effort:string|null;
    commit:string|null;
    createdAt:string;
}

export interface SpecReviewFile extends ReviewContent, ReviewMetadata {
    spec:string;
    specSha256:string;
    code?:undefined;
}

// The presence of `code` is what tells the two kinds apart.
export interface CodeReviewFile extends ReviewContent, ReviewMetadata {
    code:string;
    codeSha256:string|null;
    spec?:string;
    specSha256?:string;
}

export type ReviewFile = SpecReviewFile|CodeReviewFile

// An id is its Persona's prefix and a number.
const ID_SOURCE = '^(AUD|ADV|PRA)-\\d{3}$'
const ID_PATTERN = new RegExp(ID_SOURCE)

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

// `summary` and `findings`, which an answer and a Review File share.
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

/**
 * Check the content of a Review File: the three verdicts, the summary and
 * findings that have their id and Persona.
 */
export function validateReviewContent (value:unknown):string[] {
    if (!isObject(value)) return ['review must be an object']
    const errors:string[] = []
    const verdicts = value['verdicts']
    if (!isObject(verdicts)) {
        errors.push('verdicts must be an object')
    } else {
        for (const persona of PERSONAS) {
            if (!oneOf(PERSONA_VERDICTS, verdicts[persona])) {
                errors.push(`verdicts.${persona} must be one of ` +
                    PERSONA_VERDICTS.join(', '))
            }
        }
    }
    const seen = new Set<string>()
    return [...errors, ...contentErrors(value, (f, at) => {
        const found = findingErrors(f, at)
        const id = f['id']
        if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
            found.push(`${at}.id must look like AUD-001`)
        } else if (seen.has(id)) {
            found.push(`${at}.id ${id} is not unique`)
        } else {
            seen.add(id)
        }
        if (!oneOf(PERSONAS, f['persona'])) {
            found.push(
                `${at}.persona must be one of ${PERSONAS.join(', ')}`)
        }
        return found
    })]
}

/**
 * Check a complete Review File, metadata included.
 */
export function validateReviewFile (value:unknown):string[] {
    const errors = validateReviewContent(value)
    if (!isObject(value)) return errors
    const required = ['model', 'harness', 'createdAt']
    const hasCode = value['code'] !== undefined
    const hasSpec = value['spec'] !== undefined
    if (hasCode) {
        required.push('code')
        const hash = value['codeSha256']
        if (hash !== null && (typeof hash !== 'string' || hash === '')) {
            errors.push('codeSha256 must be a non-empty string or null')
        }
    }
    if (hasSpec) required.push('spec', 'specSha256')
    if (!hasCode && !hasSpec) errors.push('spec or code is required')
    for (const key of required) {
        if (typeof value[key] !== 'string' || value[key] === '') {
            errors.push(`${key} must be a non-empty string`)
        }
    }
    for (const key of ['effort', 'commit']) {
        const v = value[key]
        if (v !== null && typeof v !== 'string') {
            errors.push(`${key} must be a string or null`)
        }
    }
    return errors
}

export const VERDICTS = [
    'confirmed', 'partly-confirmed', 'rejected', 'needs-info'
] as const

export interface Response {
    id:string;
    verdict:typeof VERDICTS[number];
    reasoning:string;
    evidence:string[];
    action:string;
}

// The part of a Response File the model writes.
export interface ResponseContent {
    responses:Response[];
}

export interface ResponseMetadata {
    model:string;
    harness:string;
    effort:string|null;
    commit:string|null;
    createdAt:string;
}

export interface SpecResponseFile extends ResponseContent, ResponseMetadata {
    spec:string;
    specChanged:boolean;
    code?:undefined;
}

export interface CodeResponseFile extends ResponseContent, ResponseMetadata {
    code:string;
    // Null when the review has no `codeSha256` to compare with.
    codeChanged:boolean|null;
    spec?:string;
    specChanged?:boolean;
}

export type ResponseFile = SpecResponseFile|CodeResponseFile

export const responseContentSchema = {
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
                    'id', 'verdict', 'reasoning', 'evidence', 'action'
                ],
                properties: {
                    id: { type: 'string', pattern: ID_SOURCE },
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
 * Check the fields the model writes, and that there is exactly one
 * response for each finding id of the review.
 */
export function validateResponseContent (
    value:unknown,
    findingIds:string[]
):string[] {
    if (!isObject(value)) return ['response must be an object']
    const responses = value['responses']
    if (!Array.isArray(responses)) return ['responses must be an array']
    const errors:string[] = []
    const seen = new Set<string>()
    responses.forEach((r, i) => {
        const at = `responses[${i}]`
        if (!isObject(r)) {
            errors.push(`${at} must be an object`)
            return
        }
        const id = r['id']
        if (typeof id !== 'string') {
            errors.push(`${at}.id must be a string`)
        } else if (!findingIds.includes(id)) {
            errors.push(`${at}.id ${id} is not a finding in the review`)
        } else if (seen.has(id)) {
            errors.push(`${at}.id ${id} is answered more than once`)
        } else {
            seen.add(id)
        }
        if (!(VERDICTS as readonly string[]).includes(r['verdict'] as string)) {
            errors.push(`${at}.verdict must be one of ${VERDICTS.join(', ')}`)
        }
        for (const key of ['reasoning', 'action']) {
            if (typeof r[key] !== 'string') {
                errors.push(`${at}.${key} must be a string`)
            }
        }
        if (!isStringArray(r['evidence'])) {
            errors.push(`${at}.evidence must be an array of strings`)
        }
    })
    for (const id of findingIds) {
        if (!seen.has(id)) errors.push(`finding ${id} has no response`)
    }
    return errors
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
