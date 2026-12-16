# ADR-021: The Personas are also skills, and `review save` takes one answer

**Date:** 2026-12-16

Amends [ADR-010](ADR-010-skills-installed-by-init.md) (which skills `init`
installs, and what `review save` takes).

## Context

The three Personas only run together, as a panel, through `review` or the
in-session `review` skill. A user who wants one lens pays for all three.
The `skills` CLI (`npx skills add nichoth/review --skill <name>`) finds a
skill only at `skills/<name>/SKILL.md`, and the Persona prompts sit under
`skills/review/personas/`, so it cannot find them.

## Decision

- The three Personas are also skills, each in a top-level folder named
  after it: `skills/auditor/`, `skills/adversary/` and
  `skills/pragmatist/`. Each can be installed alone with
  `npx skills add nichoth/review --skill <persona>`.
- `skills/review/personas/` stays the one source of the prompts, read by
  the CLI and the `review` skill. Each Persona Skill folder holds
  committed, byte-identical copies of the files it needs, because
  `skills add` copies only the chosen folder and installs from the GitHub
  repo, not the npm package. An npm script refreshes the copies and a
  test fails when one differs from its source.
- A Persona Skill reviews in session: no subagent and no harness. It
  shows its findings in the conversation as markdown, and saves them only
  after the user agrees, through `review save`.
- `review init` installs five skills: `review`, `respond`, `auditor`,
  `adversary` and `pragmatist`. This amends ADR-010, which names two.
- `review save` takes one Persona Answer as well as three. This amends
  ADR-010 and ADR-019, where `--target` takes three answers. A
  single-Persona save is additive: it writes `<persona>.md`, or the next
  free `<persona>-N.md`, and never removes or edits another file. A full
  re-review of the same Target still clears its Review Folder
  ([ADR-018](ADR-018-review-root-and-review-folders.md)); a
  single-Persona save does not.

## Consequences

- Prompt text is edited in one place, and the copies must be refreshed
  and committed after each edit.
- A file such as `auditor-2.md` is not part of a panel. A later full
  `review` run of the Target clears it.
- The names `auditor`, `adversary` and `pragmatist` may clash with skills
  a user already has. `skills add --rename` covers that case, and `init`
  skips an existing folder.
