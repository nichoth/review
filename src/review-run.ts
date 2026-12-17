import * as fs from 'node:fs'
import * as path from 'node:path'
import type { parseReviewArgs } from './args.ts'
import { CommandError } from './command.ts'
import { configSettings, ConfigError, type ReviewConfig } from './config.ts'
import { resolve, ResolveError, type Resolved } from './resolve.ts'
import {
    getAdapter,
    isOnPath,
    type HarnessAdapter
} from './harness/index.ts'
import { personaAnswerSchema, type Persona } from './schema.ts'
import {
    claimFolder,
    clearFolder,
    FolderError,
    releaseFolder
} from './review-folder.ts'
import {
    isSpecTarget,
    readTarget,
    runMeta,
    TargetError,
    writePersonaFile,
    writeReadme,
    type Target
} from './review-directory.ts'
import { collect, runPanel, type PersonaRun } from './panel.ts'
import { createProgress, type ProgressDisplay } from './progress.ts'

export interface ReviewRun {
    // The Target as it was given, for the Progress Display.
    name:string;
    target:Target;
    resolved:Resolved;
    adapter:HarnessAdapter;
}

/**
 * Turn the arguments and the Review Config into a run of the reviewer.
 * Nothing is written and no harness is started.
 */
export function preflightReview (
    args:ReturnType<typeof parseReviewArgs>,
    config:ReviewConfig|undefined
):ReviewRun {
    let settings
    try {
        settings = configSettings(args, config, 'reviewer')
    } catch (err) {
        if (err instanceof ConfigError) throw new CommandError(err.message)
        throw err
    }
    // `--code` asserts what the path is inferred to be; it never forces it.
    if (args.code && isSpecTarget(path.resolve(args.file))) {
        throw new CommandError(
            `--code was given, but ${args.file} is a spec`)
    }
    let target
    try {
        target = readTarget(args.file, args)
    } catch (err) {
        if (err instanceof TargetError) throw new CommandError(err.message)
        throw err
    }

    let resolved
    try {
        resolved = resolve(settings)
    } catch (err) {
        if (err instanceof ResolveError) throw new CommandError(err.message)
        throw err
    }
    const adapter = getAdapter(resolved.harness)
    if (!adapter) {
        throw new CommandError(`unknown harness: ${resolved.harness}`)
    }
    if (!isOnPath(adapter.bin)) {
        throw new CommandError(`${adapter.bin} was not found on PATH`)
    }

    return { name: args.file, target, resolved, adapter }
}

/**
 * Write a Review Folder and print it, relative to the cwd.
 * Returns the directory.
 */
export async function runReview (run:ReviewRun):Promise<string> {
    const { folder } = run.target
    const reviewDir = folder
    try {
        claimFolder(folder, run.target.path)
    } catch (err) {
        if (err instanceof FolderError) throw new CommandError(err.message)
        throw new CommandError('cannot create a review folder in: ' +
            path.relative(process.cwd(), folder))
    }
    // However the run ends from here, the lock goes and an empty folder
    // is not left.
    const release = () => releaseFolder(reviewDir)
    process.on('exit', release)
    const progress = createProgress({
        action: 'Reviewing',
        name: run.name,
        harness: run.adapter.name,
        model: run.resolved.model,
        effort: run.resolved.effort
    })
    // A signal ends the process without `exit`. On a terminal the Progress
    // Display's handler, added first, exits and the one above does the work.
    // Off one, release the folder and let the signal take its course.
    const onSignal = (signal:NodeJS.Signals) => {
        release()
        process.kill(process.pid, signal)
    }
    const signals = ['SIGINT', 'SIGTERM'] as const
    for (const signal of signals) process.once(signal, onSignal)
    try {
        await writeReview(run, reviewDir, progress)
    } finally {
        // A later step in this process must not inherit them.
        for (const signal of signals) process.off(signal, onSignal)
        process.off('exit', release)
        release()
    }
    process.stdout.write(`${path.relative(process.cwd(), reviewDir)}\n`)
    return reviewDir
}

// Run the panel, then write its Persona files and `README.md`.
async function writeReview (
    { target, resolved, adapter }:ReviewRun,
    reviewDir:string,
    progress:ProgressDisplay
):Promise<void> {
    const failedLog = (persona:Persona) =>
        path.join(reviewDir, `${persona}.failed.log`)
    const req = {
        model: resolved.model,
        effort: resolved.effort,
        schema: personaAnswerSchema
    }
    // Shared by the Persona files and `README.md` of this run.
    const meta = runMeta(target, { ...resolved, harness: adapter.name })
    // Written as each Persona ends, so a later failure or an interrupt
    // does not lose it.
    // The earlier review goes only once this run has something to put in
    // its place, so a run that fails outright leaves it alone.
    const written = new Set<string>()
    let cleared = false
    const clear = () => {
        if (cleared) return
        cleared = true
        clearFolder(reviewDir, written)
    }
    const keep = ({ persona, result }:PersonaRun) => {
        if (result.ok) {
            clear()
            writePersonaFile(reviewDir, target, meta, result.value)
            written.add(`${persona}.md`)
        } else if (result.validation) {
            // An earlier run's log may still be there.
            fs.rmSync(failedLog(persona), { force: true })
            fs.writeFileSync(
                failedLog(persona), result.raw, { flag: 'wx' })
            written.add(`${persona}.failed.log`)
        }
    }
    const runs = await runPanel(
        adapter,
        req,
        target.isSpec ? 'spec' : 'code',
        target.path,
        target.isSpec ? target.dir : process.cwd(),
        progress,
        keep,
        target.against?.path)
    const panel = collect(runs)
    progress.finish(panel.ok)
    if (!panel.ok) {
        for (const persona of panel.invalid) {
            const log = path.relative(process.cwd(), failedLog(persona))
            process.stderr.write(`raw output kept in ${log}\n`)
        }
        throw new CommandError(`${panel.error}\nno review was written in ` +
            path.relative(process.cwd(), reviewDir))
    }

    writeReadme(reviewDir, target, meta, panel.answers)
}
