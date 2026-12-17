import { parseHashArgs } from './args.ts'
import { CommandError } from './command.ts'
import { readTarget, TargetError } from './review-directory.ts'

/**
 * The sha256 that a review of the path in `argv` would record. Uses the
 * same Target reading as `review`, so the two always agree.
 */
export function hash (argv:string[]):string {
    const { file, out } = parseHashArgs(argv)
    let target
    try {
        target = readTarget(file, { out })
    } catch (err) {
        if (err instanceof TargetError) throw new CommandError(err.message)
        throw err
    }
    if (target.hash === null) {
        throw new CommandError(
            `no hash for ${file}: a directory outside a git repo is ` +
            'not hashed')
    }
    return target.hash
}
