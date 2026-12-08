import { parseArgs } from 'node:util'

export interface ParsedArgs {
    file:string;
    harness:string|undefined;
    model:string;
    effort:string|undefined;
}

export class UsageError extends Error {}

/**
 * Parse `<file> [harness] -m <model>`. Shared by `review` and `respond`.
 */
export function parseCommandArgs (
    argv:string[], options:{ modelOptional:true }
):Omit<ParsedArgs, 'model'>&{ model:string|undefined }
export function parseCommandArgs (argv:string[]):ParsedArgs
export function parseCommandArgs (
    argv:string[], options?:{ modelOptional:true }
):Omit<ParsedArgs, 'model'>&{ model:string|undefined } {
    let parsed
    try {
        parsed = parseArgs({
            args: argv,
            allowPositionals: true,
            options: {
                model: { type: 'string', short: 'm' },
                effort: { type: 'string' }
            }
        })
    } catch (err) {
        throw new UsageError((err as Error).message)
    }
    const [file, harness, ...rest] = parsed.positionals
    if (!file) throw new UsageError('missing <file> argument')
    if (rest.length) throw new UsageError('too many arguments')
    const model = parsed.values.model
    if (!model && !options?.modelOptional) {
        throw new UsageError('missing -m <model>')
    }
    return { file, harness, model, effort: parsed.values.effort }
}
