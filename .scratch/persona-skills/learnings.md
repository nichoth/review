<!-- redeye:entry ticket=persona-skills:2 attempt=1 outcome=done -->
## 2026-12-16 15:29 -- persona-skills/02 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.35. Checked items: none.

### Agent notes
Ticket 02: skills folders, scripts/copy-personas.js (npm run personas), test/persona-skills.test.ts, AGENTS.md note. skills add check not run (no network). init untouched (later ticket).

---
<!-- redeye:entry ticket=persona-skills:1 attempt=1 outcome=done -->
## 2026-12-16 15:34 -- persona-skills/01 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.24. Checked items: "The new ADR exists, names the five decisions above, and says it amends ADR-010", "ADR-010's header and its row in `docs/adr/INDEX.md` note the amendment, and the index has a row for the new ADR", "`docs/GLOSSARY.md` defines Persona Skill and Persona Answer", "No code or test changes".

### Agent notes
# Ticket 01 notes
Docs only, no test-first (ADR prose tests would be brittle).
Added ADR-021, amended ADR-010 header and INDEX rows, added Persona Skill and Persona Answer to the glossary (no existing term covered the answer). No code changes.

---
<!-- redeye:entry ticket=persona-skills:4 attempt=1 outcome=done -->
## 2026-12-16 16:02 -- persona-skills/04 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.27. Checked items: none.

### Agent notes
Ticket 04: SKILL_NAMES extended to five; init tests cover all five plus names and skip/force for Persona Skills. npm pack lists the new folders (15 files). Tests: 313 pass, lint clean.

---
<!-- redeye:entry ticket=persona-skills:3 attempt=1 outcome=done -->
## 2026-12-17 12:36 -- persona-skills/03 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $1.53. Checked items: none.

### Agent notes
# persona-skills 03 notes

- Single form: `--target` with one positional, or one plus a known harness
  name (`adapterNames()`), is a single-Persona save. Two files with no
  harness stay a panel (so "missing <file>" is still reported).
- `--file`/`--dry-run` only with the single form; `-o` with single is a
  usage error, and `--file` with `-o` is a usage error.
- Default folder goes through `claimFolder(folder, target, '--file <path>')`
  (ownership + lock), never `clearFolder`. Name: first free
  `<persona>.md`, `<persona>-N.md`, each written with `wx`.
- `--file` skips the folder lock and ownership check (not a Review Folder).
- Dry run on a folder that does not exist yet does not create it.
- Item 1 done (commit "one Persona Answer writes a Persona file").
- All items done. Tests: 9 new in test/save.test.ts (single-Persona
  section at the end). Mutation-checked: clearing the folder, ignoring
  --dry-run, and removing the --file/-o check each turn tests red.
- `-o` with a single answer says "-o takes three answers, not one" (no
  --file mention) so the --file/-o test pins its own check.
- `claimFolder` gained an optional third arg naming the flag in its
  "write somewhere else" hint.
- SKILL.md save steps run by hand against dist/cli/review.js: dry-run,
  save, -2 suffix, --file, existing --file -> exit 1. All as described.
- test/helpers/answers.ts needed no change. README not updated (later
  docs ticket per spec).
- npm run lint and npm test (309/309) pass.

---
