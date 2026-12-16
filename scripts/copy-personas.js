// Copy the Persona prompts from skills/review/personas/ into each Persona
// Skill folder. The sources stay the single place to edit.
import * as fs from 'node:fs'
import * as path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const sources = path.join(root, 'skills', 'review', 'personas')

for (const persona of ['auditor', 'adversary', 'pragmatist']) {
    const dir = path.join(root, 'skills', persona)
    fs.mkdirSync(dir, { recursive: true })
    const copies = {
        'code.md': path.join(sources, 'code', `${persona}.md`),
        'spec.md': path.join(sources, 'spec', `${persona}.md`),
        'rules.md': path.join(sources, 'rules.md'),
        'NOTICE.md': path.join(sources, 'code', 'NOTICE.md')
    }
    for (const [name, source] of Object.entries(copies)) {
        fs.copyFileSync(source, path.join(dir, name))
    }
}
