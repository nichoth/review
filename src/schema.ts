// The order here is the order of the merged Findings.
export const PERSONAS = ['Auditor', 'Adversary', 'Pragmatist'] as const

export type Persona = typeof PERSONAS[number]

export interface Finding {
    id:string;
    title:string;
    severity:'high'|'medium'|'low';
    description:string;
    evidence:string[];
    recommendation:string;
    // Set by the tool, on the Findings of a code review only.
    persona?:Persona;
}

// The part of a Review File the model writes.
export interface ReviewContent {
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

const SEVERITIES = ['high', 'medium', 'low']
const ID_PATTERN = /^F-\d{3}$/

// JSON schema handed to harnesses that can constrain their output.
export const reviewContentSchema = {
    type: 'object',
    additionalProperties: false,
    required: ['summary', 'findings'],
    properties: {
        summary: { type: 'string' },
        findings: {
            type: 'array',
            items: {
                type: 'object',
                additionalProperties: false,
                required: [
                    'id', 'title', 'severity', 'description',
                    'evidence', 'recommendation'
                ],
                properties: {
                    id: { type: 'string', pattern: '^F-\\d{3}$' },
                    title: { type: 'string' },
                    severity: { type: 'string', enum: SEVERITIES },
                    description: { type: 'string' },
                    evidence: { type: 'array', items: { type: 'string' } },
                    recommendation: { type: 'string' }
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

/**
 * Check the fields the model writes. Returns a list of problems,
 * empty when the value is valid.
 */
export function validateReviewContent (value:unknown):string[] {
    if (!isObject(value)) return ['review must be an object']
    const errors:string[] = []
    if (typeof value['summary'] !== 'string') {
        errors.push('summary must be a string')
    }
    const findings = value['findings']
    if (!Array.isArray(findings)) {
        errors.push('findings must be an array')
        return errors
    }
    const seen = new Set<string>()
    findings.forEach((f, i) => {
        const at = `findings[${i}]`
        if (!isObject(f)) {
            errors.push(`${at} must be an object`)
            return
        }
        const id = f['id']
        if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
            errors.push(`${at}.id must look like F-001`)
        } else if (seen.has(id)) {
            errors.push(`${at}.id ${id} is not unique`)
        } else {
            seen.add(id)
        }
        for (const key of ['title', 'description', 'recommendation']) {
            if (typeof f[key] !== 'string') {
                errors.push(`${at}.${key} must be a string`)
            }
        }
        if (!SEVERITIES.includes(f['severity'] as string)) {
            errors.push(`${at}.severity must be high, medium or low`)
        }
        if (!isStringArray(f['evidence'])) {
            errors.push(`${at}.evidence must be an array of strings`)
        }
    })
    return errors
}

/**
 * Check that each Finding of a code review names its Persona. Expects
 * content that passed `validateReviewContent`.
 */
export function validatePersonas (findings:Finding[]):string[] {
    return findings.flatMap((f, i) => PERSONAS.includes(f.persona!) ?
        [] :
        [`findings[${i}].persona must be one of ${PERSONAS.join(', ')}`])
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
    review:string;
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
                    id: { type: 'string', pattern: '^F-\\d{3}$' },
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
