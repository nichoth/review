import * as fs from 'node:fs'
import * as path from 'node:path'
import { resolve, type Resolved } from './resolve.ts'

export const INIT_DEFAULTS = {
    reviewer: {
        model: 'claude-opus-5-5', harness: 'claude', effort: 'high'
    },
    responder: {
        model: 'gpt-6.1-terra', harness: 'codex', effort: 'high'
    }
}

export function writeDefaultConfig (cwd:string, force:boolean):boolean {
    const config = {
        reviewer: ordered(INIT_DEFAULTS.reviewer),
        responder: ordered(INIT_DEFAULTS.responder)
    }
    return writeConfig(cwd, config, force)
}

export function writeConfig (cwd:string, config:{
    reviewer:Resolved; responder:Resolved;
}, force:boolean):boolean {
    const { reviewer, responder } = config
    const orderedConfig = {
        reviewer: fields(reviewer), responder: fields(responder)
    }
    try {
        fs.writeFileSync(path.join(cwd, '.review.json'),
            JSON.stringify(orderedConfig, null, 4) + '\n',
            { flag: force ? 'w' : 'wx' })
        return true
    } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'EEXIST') return false
        throw err
    }
}

function ordered (settings:{
    model:string, harness:string, effort:string
}):{ model:string, harness:string, effort:string|null } {
    const { model, harness, effort } = resolve(settings)
    return { model, harness, effort }
}

function fields ({ model, harness, effort }:Resolved):Resolved {
    return { model, harness, effort }
}
