# 01: Record Persona Skills as an ADR, and add their glossary terms

**What to build:** A new ADR that records the decisions of
`.scratch/persona-skills/spec.md` before the code that depends on them
lands, so that no later ticket's agent works against ADR-010 as it
stands. Use the next free ADR number after the ones
scratch-review-layout 01 adds.

The decisions to record:

- The three Personas are also skills, each in a top-level folder named
  after it (`skills/auditor/`, `skills/adversary/`,
  `skills/pragmatist/`), so that `npx skills add nichoth/review --skill
  <persona>` can find them.
- `skills/review/personas/` stays the one source of the prompts. Each
  Persona Skill folder holds committed, byte-identical copies, kept in
  step by an npm script and a test, because `skills add` installs from
  the GitHub repo.
- A Persona Skill reviews in session (no subagent, no harness), shows
  its findings as markdown and saves only after the user agrees.
- `review init` installs five skills: `review`, `respond`, `auditor`,
  `adversary` and `pragmatist` (amends ADR-010).
- `review save` takes one Persona Answer as well as three (amends
  ADR-010). A single-Persona save is additive: it writes
  `<persona>.md` or the next free `<persona>-N.md` and never removes
  or edits another file, unlike a full re-review, which clears its
  Review Folder.

The glossary gains:

- **Persona Skill**: the installable skill for one Persona, which
  reviews a Target through that Persona's lane only.
- **Persona Answer**: the JSON one Persona produces, as `rules.md`
  describes it, before ids are added. Check first that no other term
  already covers it.

**Blocked by:** scratch-review-layout 01 (it claims the next ADR
numbers)

**Touches:** a new `docs/adr/ADR-0NN-*.md`, `docs/adr/INDEX.md`, the
header notes of `docs/adr/ADR-010-skills-installed-by-init.md`,
`docs/GLOSSARY.md`.

**Status:** ready-for-agent

- [x] The new ADR exists, names the five decisions above, and says it
      amends ADR-010
- [x] ADR-010's header and its row in `docs/adr/INDEX.md` note the
      amendment, and the index has a row for the new ADR
- [x] `docs/GLOSSARY.md` defines Persona Skill and Persona Answer
- [x] No code or test changes
