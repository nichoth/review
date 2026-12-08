# ADR-010: Skills are installed by `review init`, and finish through `review save`

**Date:** 2026-12-05

Amended by [ADR-011](ADR-011-review-config-file.md): `init` also
writes the Review Config, and `init --skills` installs only the skills.

## Context

Besides the CLI, a review or response can be run in-session: an agent
already working in a repo is given the review instructions as a skill and
does the work itself, with no harness subprocess. Agents do not discover
skills inside `node_modules`, and the numbering, schema and never-overwrite
rules of [ADR-009](ADR-009-json-review-and-response-files.md) should be
enforced by code, not by an agent following prose.

## Decision

- The instructions and template for each command live in one prompt file
  per command in the package. The CLI sends that file to the harness, and
  the skill of the same name wraps the same file.
- `npx review init` copies both skills, `review` and `respond`, into
  `.agents/skills/` in the current repo, and links each skill folder into
  `.claude/skills/` with one relative symlink, e.g.
  `.claude/skills/review -> ../../.agents/skills/review`.
- `init` skips anything already present and prints what it skipped.
  `--force` overwrites files in `.agents/skills/`, but never replaces a
  real folder at `.claude/skills/<name>`; that is skipped with a warning.
- An in-session agent writes its output to a temp file and runs
  `npx review save <tmp>`, which numbers, validates and writes the review
  or response file exactly as the CLI would. It tells the two apart by
  the `findings` or `responses` array, and names the file from the JSON's
  `spec` or `review` field.
- Only `review` has `init` and `save`. `respond` keeps the plain shape of
  [ADR-008](ADR-008-cli-model-flag-and-respond.md).

## Consequences

- Skills are per repo and versioned with the installed package, not per
  machine.
- `.agents/` is the source and `.claude/` holds only links, so other agent
  tools can read the same skills.
- `init` and `save` are reserved words in the `<file>` position. A spec
  with one of those names is given as `./init` or `./save`.
- Upgrading the package does not change installed skills until
  `init --force` is run, so local edits are never lost by accident.
