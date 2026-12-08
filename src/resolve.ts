export const MODEL_ALIASES:Readonly<Record<string, string>> = {
    opus: 'claude-opus-5-5',
    sonnet: 'claude-sonnet-5-5',
    haiku: 'claude-haiku-5-5',
    fable: 'claude-fable-5-2'
}

// Effort levels each harness accepts, lowest first. Copied from redeye's
// EFFORT_LADDERS for reference, not imported (ADR-006).
export const EFFORT_LADDERS:Readonly<Record<string, readonly string[]>> = {
    claude: ['low', 'medium', 'high', 'xhigh', 'max'],
    pi: ['off', 'minimal', 'low', 'medium', 'high', 'xhigh'],
    codex: ['low', 'medium', 'high']
}

// Model ID prefix -> harness, used only when no harness is given.
const INFERENCE:readonly (readonly [string, string])[] = [
    ['claude-', 'claude'],
    ['gpt-', 'codex'],
    ['o1', 'codex'],
    ['o3', 'codex'],
    ['o4', 'codex'],
    ['codex-', 'codex']
]

export class ResolveError extends Error {}

export interface Resolved {
    harness:string;
    model:string;
    effort:string|null;
}

export function inferHarness (model:string):string|undefined {
    return INFERENCE.find(([prefix]) => model.startsWith(prefix))?.[1]
}

/**
 * The one resolution step shared by `review` and `respond`: expand a
 * Model Alias, infer the Harness, then validate `--effort`.
 */
export function resolve (input:{
    harness:string|undefined;
    model:string;
    effort:string|undefined;
}):Resolved {
    let model = input.model
    if (input.harness === undefined || input.harness === 'claude') {
        if (Object.hasOwn(MODEL_ALIASES, model)) model = MODEL_ALIASES[model]!
    }

    const harness = input.harness ?? inferHarness(model)
    if (!harness) {
        throw new ResolveError(
            `cannot infer a harness for model "${model}"; name one`)
    }

    const effort = input.effort ?? null
    if (effort !== null) {
        const ladder = EFFORT_LADDERS[harness]
        if (!ladder) {
            throw new ResolveError(
                `effort is not supported for harness "${harness}"`)
        }
        if (!ladder.includes(effort)) {
            throw new ResolveError(
                `effort "${effort}" is not one of: ${ladder.join(', ')}`)
        }
    }
    return { harness, model, effort }
}
