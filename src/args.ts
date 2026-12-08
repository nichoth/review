import { parseArgs, type ParseArgsOptionsConfig } from 'node:util'

export class UsageError extends Error {}

const COMMON_OPTIONS = {
    model: { type: 'string', short: 'm' },
    effort: { type: 'string' }
} as const

function parse<T extends ParseArgsOptionsConfig> (argv:string[], options:T) {
    try {
        return parseArgs({ args: argv, allowPositionals: true, options })
    } catch (err) {
        throw new UsageError((err as Error).message)
    }
}

function positionals (values:string[]) {
    const [file, harness, ...rest] = values
    if (!file) throw new UsageError('missing <file> argument')
    if (rest.length) throw new UsageError('too many arguments')
    return { file, harness }
}

/**
 * Parse `<file> [harness] -m <model>`, the arguments of `respond`, which
 * may take its model from the config file.
 */
export function parseCommandArgs (argv:string[]) {
    const parsed = parse(argv, COMMON_OPTIONS)
    const { file, harness } = positionals(parsed.positionals)
    const { model, effort } = parsed.values
    return { file, harness, model, effort }
}

/**
 * Parse the arguments of `review save`: those of `parseCommandArgs`, plus
 * `--out`.
 */
export function parseSaveArgs (argv:string[]) {
    const parsed = parse(argv, {
        ...COMMON_OPTIONS,
        out: { type: 'string' }
    })
    const { file, harness } = positionals(parsed.positionals)
    const { model, effort, out } = parsed.values
    if (!model) throw new UsageError('missing -m <model>')
    return { file, harness, model, effort, out }
}

/**
 * Parse the arguments of `review`, which has flags of its own and may
 * take its model from the config file.
 */
export function parseReviewArgs (argv:string[]) {
    const parsed = parse(argv, {
        ...COMMON_OPTIONS,
        code: { type: 'boolean' },
        spec: { type: 'string' },
        out: { type: 'string' }
    })
    const { file, harness } = positionals(parsed.positionals)
    const { model, effort, code, spec, out } = parsed.values
    return { file, harness, model, effort, code, spec, out }
}
