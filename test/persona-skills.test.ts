import { test } from 'node:test'
import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const SOURCES = path.join(ROOT, 'skills', 'review', 'personas')
const PERSONAS = ['auditor', 'adversary', 'pragmatist']

// copy name inside a Persona Skill folder -> source under the sources
function copies (persona:string):Record<string, string> {
    return {
        'code.md': path.join(SOURCES, 'code', `${persona}.md`),
        'spec.md': path.join(SOURCES, 'spec', `${persona}.md`),
        'rules.md': path.join(SOURCES, 'rules.md'),
        'NOTICE.md': path.join(SOURCES, 'code', 'NOTICE.md')
    }
}

for (const persona of PERSONAS) {
    const dir = path.join(ROOT, 'skills', persona)

    test(`${persona} skill copies match their sources`, () => {
        for (const [name, source] of Object.entries(copies(persona))) {
            assert.deepEqual(
                fs.readFileSync(path.join(dir, name)),
                fs.readFileSync(source),
                `${persona}/${name} differs from its source`)
        }
    })

    test(`${persona} skill front matter name is its folder`, () => {
        const text = fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8')
        const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
        assert.ok(front, 'SKILL.md has front matter')
        const name = /^name:\s*(.+?)\s*$/m.exec(front[1])
        assert.equal(name?.[1], persona)
        assert.match(front[1], /^disable-model-invocation:\s*true\s*$/m)
    })
}
