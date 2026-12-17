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
    const [file, ...others] = values
    const harness = others[0] as string|undefined
    const rest = others.slice(1)
    if (!file) throw new UsageError('missing <file> argument')
    if (rest.length) throw new UsageError('too many arguments')
    return { file, harness }
}

/**
 * Parse `<file> [harness] -m <model>`, the arguments of `respond`, which
 * may take its model from the config file.
 */
export function parseCommandArgs (argv:string[]) {
    const parsed = parse(argv, {
        ...COMMON_OPTIONS,
        out: { type: 'string', short: 'o' }
    })
    const { file, harness } = positionals(parsed.positionals)
    const { model, effort, out } = parsed.values
    if (out === '') throw new UsageError('--out needs a folder')
    return { file, harness, model, effort, out }
}

/**
 * Parse the arguments of `review save`: three Persona answer files with
 * `--target`, or one response file with `--response`.
 */
export function parseSaveArgs (argv:string[]) {
    const parsed = parse(argv, {
        ...COMMON_OPTIONS,
        target: { type: 'string' },
        spec: { type: 'string' },
        out: { type: 'string', short: 'o' },
        response: { type: 'string' }
    })
    const { model, effort, target, spec, out, response } = parsed.values
    // Which of the two is being saved.
    if ((target === undefined) === (response === undefined)) {
        throw new UsageError('one of --target or --response is required')
    }
    if (target === '') throw new UsageError('--target needs a path')
    if (response === '') throw new UsageError('--response needs a file')
    if (out === '') throw new UsageError('--out needs a folder')
    // A Review Document is not a Target, so it has no Spec.
    if (response !== undefined && spec !== undefined) {
        throw new UsageError('--spec cannot be used with --response')
    }
    const count = target === undefined ? 1 : 3
    const files = parsed.positionals.slice(0, count)
    const [harness, ...rest] = parsed.positionals.slice(count)
    if (files.length < count) throw new UsageError('missing <file> argument')
    if (rest.length) throw new UsageError('too many arguments')
    if (!model) throw new UsageError('missing -m <model>')
    return { files, harness, model, effort, target, spec, out, response }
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
        out: { type: 'string', short: 'o' }
    })
    const { file, harness } = positionals(parsed.positionals)
    const { model, effort, code, spec, out } = parsed.values
    return { file, harness, model, effort, code, spec, out }
}

/**
 * Parse the arguments of `reviewrespond`: the Target and its flags. The
 * Review Config is the only source of a model, harness or effort.
 */
export function parseReviewRespondArgs (argv:string[]) {
    const parsed = parse(argv, {
        code: { type: 'boolean' },
        spec: { type: 'string' },
        out: { type: 'string', short: 'o' }
    })
    const [file, ...rest] = parsed.positionals
    if (!file) throw new UsageError('missing <file> argument')
    if (rest.length) throw new UsageError(`unexpected argument: ${rest[0]}`)
    const { code, spec, out } = parsed.values
    return { file, code, spec, out }
}

/**
 * Parse the arguments of `review hash`: one path, and the `-o` folder the
 * review would write, which the digest of a directory leaves out.
 */
export function parseHashArgs (argv:string[]) {
    const parsed = parse(argv, {
        out: { type: 'string', short: 'o' }
    })
    const [file, ...rest] = parsed.positionals
    if (!file) throw new UsageError('missing <path> argument')
    if (rest.length) throw new UsageError(`unexpected argument: ${rest[0]}`)
    const { out } = parsed.values
    if (out === '') throw new UsageError('--out needs a folder')
    return { file, out }
}
