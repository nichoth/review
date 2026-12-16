# ADR-010: Skills are installed by `review init`, and finish through `review save`

**Date:** 2026-12-05

Amended by [ADR-021](ADR-021-persona-skills.md): `init` installs five
skills (`review`, `respond`, `auditor`, `adversary`, `pragmatist`), and
`review save` also takes one Persona Answer.

Amended by [ADR-019](ADR-019-respond-takes-any-review-document.md): `review save` takes `--target` or `--response`
(not `--review`), and `-o` names the Review Folder.

Amended by [ADR-011](ADR-011-review-config-file.md): `init` also
writes the Review Config, and `init --skills` installs only the skills.

Amended by [ADR-012](ADR-012-code-is-a-target.md) and
[ADR-013](ADR-013-three-personas-review-code.md):

- A skill is a folder with more than one prompt. `init` also installs the
  Persona prompts (`review/personas/`) and the code response prompt
  (`respond/code-prompt.md`).
- The `review` skill covers code. The agent follows the three Persona
  prompts in turn and merges the Findings itself, since there is no tool
  step to do it.
- `review save` takes a `code` field in place of `spec`, with `spec`
  optional beside it, requires a known `persona` on each Finding, and
  accepts `--out` for a review. It does not renumber ids or build the
  summary. It also saves a response to a code review.
- A file named `init` or `save` has no spec extension, so `./init` and
  `./save` are now reviewed as Code.

Amended by [ADR-015](ADR-015-review-directories.md):
the `review` skill runs the Personas as subagents where it can, and
`review save` takes three Persona answers with `--target`, or a response
with `--review`, in place of one JSON file that names its Target.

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
