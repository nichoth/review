import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILLS_DIR = fileURLToPath(new URL('../skills/', import.meta.url))
const SKILL_NAMES = [
    'review', 'respond', 'auditor', 'adversary', 'pragmatist'
]

export interface InitResult {
    skipped:string[];
    warnings:string[];
    created:string[];
}

function copyDir (
    from:string,
    to:string,
    force:boolean,
    cwd:string,
    result:InitResult
):void {
    fs.mkdirSync(to, { recursive: true })
    for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
        const src = path.join(from, entry.name)
        const dest = path.join(to, entry.name)
        if (entry.isDirectory()) {
            copyDir(src, dest, force, cwd, result)
            continue
        }
        const rel = path.relative(cwd, dest)
        if (fs.existsSync(dest) && !force) {
            result.skipped.push(rel)
            continue
        }
        fs.copyFileSync(src, dest)
        result.created.push(rel)
    }
}

/**
 * Copy the shipped skills into `.agents/skills/` and link each from
 * `.claude/skills/` (ADR-010).
 */
export function init (cwd:string, force:boolean):InitResult {
    const result:InitResult = { skipped: [], warnings: [], created: [] }
    const linkDir = path.join(cwd, '.claude', 'skills')
    for (const name of SKILL_NAMES) {
        copyDir(path.join(SKILLS_DIR, name),
            path.join(cwd, '.agents', 'skills', name), force, cwd, result)

        const link = path.join(linkDir, name)
        const rel = path.relative(cwd, link)
        const target = path.join('..', '..', '.agents', 'skills', name)
        let stat:fs.Stats|undefined
        try {
            stat = fs.lstatSync(link)
        } catch {
            stat = undefined
        }
        if (stat && !stat.isSymbolicLink()) {
            result.warnings.push(`${rel} is a real folder, left as is`)
            continue
        }
        if (stat) {
            if (!force) {
                result.skipped.push(rel)
                continue
            }
            fs.rmSync(link)
        }
        fs.mkdirSync(linkDir, { recursive: true })
        fs.symlinkSync(target, link)
        result.created.push(rel)
    }
    return result
}
