import * as fs from 'node:fs'
import * as path from 'node:path'

export interface ConfigBlock {
    model:string;
    harness?:string;
    effort?:string|null;
}

export interface ReviewConfig {
    reviewer?:ConfigBlock;
    responder?:ConfigBlock;
}

export class ConfigError extends Error {}

export function configSettings (
    args:{ model?:string, harness?:string, effort?:string },
    config:ReviewConfig|undefined,
    role:'reviewer'|'responder'
):{ model:string, harness:string|undefined, effort:string|undefined } {
    const block = args.model ? undefined : config?.[role]
    const model = args.model ?? block?.model
    if (!model) {
        throw new ConfigError(`missing -m <model> (or add "${role}" to ` +
            '.review.json, see: npx review init)')
    }
    return {
        model,
        harness: args.harness ?? block?.harness,
        effort: args.effort ?? block?.effort ?? undefined
    }
}

/**
 * Require a Review Config with a block for each role, for a command that
 * takes no model of its own.
 */
export function requireRoles (config:ReviewConfig|undefined):ReviewConfig {
    if (!config) {
        throw new ConfigError('no .review.json found, see: npx review init')
    }
    const missing = (['reviewer', 'responder'] as const)
        .filter(role => !config[role])
        .map(role => `"${role}"`)
    if (missing.length) {
        throw new ConfigError('.review.json is missing ' +
            `${missing.join(' and ')}, see: npx review init`)
    }
    return config
}

export function loadConfig (start:string):{
    path:string, config:ReviewConfig
}|undefined {
    let dir = path.resolve(start)
    while (true) {
        const file = path.join(dir, '.review.json')
        if (fs.existsSync(file)) {
            let config:unknown
            try {
                config = JSON.parse(fs.readFileSync(file, 'utf8'))
            } catch {
                throw new ConfigError(`${file}: invalid JSON`)
            }
            if (typeof config !== 'object' || config === null ||
                Array.isArray(config)) {
                throw new ConfigError(`${file}: expected an object`)
            }
            const entries = config as Record<string, unknown>
            for (const key of Object.keys(entries)) {
                if (key !== 'reviewer' && key !== 'responder') {
                    throw new ConfigError(`${file}: unknown field ${key}`)
                }
            }
            for (const role of ['reviewer', 'responder'] as const) {
                const block = entries[role]
                if (block === undefined) continue
                if (typeof block !== 'object' || block === null ||
                    Array.isArray(block)) {
                    throw new ConfigError(`${file}: ${role} must be an object`)
                }
                const fields = block as Record<string, unknown>
                for (const key of Object.keys(fields)) {
                    if (!['model', 'harness', 'effort'].includes(key)) {
                        throw new ConfigError(
                            `${file}: unknown field ${role}.${key}`)
                    }
                }
                if (typeof fields.model !== 'string') {
                    throw new ConfigError(`${file}: ${role}.model is required`)
                }
                if ('harness' in fields && typeof fields.harness !== 'string') {
                    throw new ConfigError(
                        `${file}: ${role}.harness must be a string`)
                }
                if ('effort' in fields && fields.effort !== null &&
                    typeof fields.effort !== 'string') {
                    throw new ConfigError(
                        `${file}: ${role}.effort must be a string or null`)
                }
            }
            return { path: file, config: config as ReviewConfig }
        }
        const parent = path.dirname(dir)
        if (fs.existsSync(path.join(dir, '.git')) || parent === dir) return
        dir = parent
    }
}
