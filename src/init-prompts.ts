import { input, select } from '@inquirer/prompts'
import { adapterNames } from './harness/index.ts'
import { INIT_DEFAULTS } from './init-config.ts'
import {
    EFFORT_LADDERS,
    inferHarness,
    MODEL_ALIASES,
    resolve,
    ResolveError,
    type Resolved
} from './resolve.ts'

type Role = keyof typeof INIT_DEFAULTS

async function promptRole (role:Role):Promise<Resolved> {
    const defaults = INIT_DEFAULTS[role]
    for (;;) {
        const model = await input({
            message: `${role} model`, default: defaults.model
        })
        const expanded = Object.hasOwn(MODEL_ALIASES, model) ?
            MODEL_ALIASES[model]! : model
        const harness = await select({
            message: `${role} harness`,
            choices: adapterNames().map(name => ({ name, value: name })),
            default: inferHarness(expanded)
        })
        const ladder = EFFORT_LADDERS[harness] ?? []
        const effort = await select({
            message: `${role} effort`,
            choices: [
                { name: 'harness default', value: '' },
                ...ladder.map(level => ({ name: level, value: level }))
            ],
            default: ladder.includes(defaults.effort) ? defaults.effort : ''
        })
        try {
            return resolve({ model, harness, effort: effort || undefined })
        } catch (err) {
            if (!(err instanceof ResolveError)) throw err
            process.stderr.write(`${err.message}\n`)
        }
    }
}

export async function promptConfig ():Promise<{
    reviewer:Resolved; responder:Resolved;
}> {
    const reviewer = await promptRole('reviewer')
    const responder = await promptRole('responder')
    return { reviewer, responder }
}
