import {
    runHarness,
    type HarnessAdapter,
    type HarnessRequest
} from './harness/index.ts'

// The first attempt plus 2 retries (ADR-009).
export const MAX_ATTEMPTS = 3

export type AttemptResult<T> =
    | { ok:true, value:T }
    | { ok:false, error:string, raw:string, validation:boolean }

/**
 * Run the harness, validate the answer, and call it again with the
 * validation errors when the answer is invalid. `validate` returns the
 * parsed value, or a list of problems. A harness that exits non-zero is
 * not retried. `raw` is the last stdout, for the failed log.
 */
export async function runWithRetry<T> (
    adapter:HarnessAdapter,
    req:HarnessRequest,
    cwd:string,
    validate:(content:unknown) => { value:T }|{ problems:string[] }
):Promise<AttemptResult<T>> {
    let problems:string[] = []
    let raw = ''
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        const prompt = problems.length ?
            `${req.prompt}\nYour previous answer was invalid. Fix these ` +
                'problems and answer again:\n' +
                problems.map(p => `- ${p}`).join('\n') + '\n' :
            req.prompt
        const result = await runHarness(adapter, { ...req, prompt }, cwd)
        raw = result.stdout
        if (!result.ok) {
            return {
                ok: false,
                error: `${adapter.name} failed:\n${result.stderr}`,
                raw,
                validation: false
            }
        }
        const content = adapter.parseOutput(result.stdout)
        const checked = validate(content)
        if ('value' in checked) return { ok: true, value: checked.value }
        problems = checked.problems
    }
    return {
        ok: false,
        error: `invalid output after ${MAX_ATTEMPTS} attempts:\n` +
            problems.join('\n'),
        raw,
        validation: true
    }
}
