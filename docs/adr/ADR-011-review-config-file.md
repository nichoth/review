# ADR-011: Project defaults live in a Review Config, `.review.json`, written by `review init`

**Date:** 2026-12-05

Amends [ADR-008](ADR-008-cli-model-flag-and-respond.md) and
[ADR-010](ADR-010-skills-installed-by-init.md).

Amended by [ADR-016](ADR-016-reviewrespond.md): `reviewrespond` requires
the Review Config and takes no `-m`.

## Context

Which model reviews and which model responds is a project decision, but
[ADR-008](ADR-008-cli-model-flag-and-respond.md) makes every run name it
with `-m`, and often the harness and `--effort` too. There is nowhere to
write the choice down, so contributors and agents retype it and drift.
`review init` ([ADR-010](ADR-010-skills-installed-by-init.md)) already
sets a repo up, but only installs skills.

## Decision

- A repo may have a Review Config, `.review.json`, with two optional
  blocks: `reviewer`, used by `review`, and `responder`, used by
  `respond`. Each block has a required `model` and optional `harness`
  and `effort` (`null` means the harness default). No other keys are
  allowed.
- `review` and `respond` find it by walking up from the cwd, stopping at
  the first directory that contains `.git` or at the filesystem root.
- If the file is present it is validated strictly on every `review` and
  `respond` run. Any problem fails the run with the path and field.
- `-m` is optional for `review` and `respond`:
  - with `-m`, the Review Config is not used for that run;
  - without `-m`, the role's block supplies model, harness and effort,
    a positional harness or `--effort` replaces that one field, and the
    result goes through the same alias expansion, Harness Inference and
    Effort Ladder check as CLI arguments;
  - without `-m` and without the block, the run fails and points to
    `npx review init`.
- `review save` still requires `-m` and never reads the Review Config:
  it records the model that did the work, not the configured one.
- `review init` installs the skills and then writes `.review.json` in
  the cwd, prompting for each role with `@inquirer/prompts` and writing
  fully resolved values. Defaults: reviewer `claude-opus-5-5` / `claude`
  / `high`, responder `gpt-6.1-terra` / `codex` / `high`.
  - An existing `.review.json` is skipped unless `--force` is given.
  - `--yes` writes the defaults without prompting.
  - With no TTY and no `--yes`, the config step is skipped with a
    message and `init` still exits 0.
  - `--skills` installs only the skills and skips the config step.
    `--skills --yes` is a usage error.

## Consequences

- Day-to-day runs shrink to `npx review <spec>` and
  `npx respond <review>`, and the model choice is versioned with the
  repo.
- An explicit `-m` behaves exactly as before, so existing scripts and
  the skills are unaffected.
- Model and harness are never mixed across sources: `-m` takes all
  three settings from the command line.
- A broken `.review.json` breaks every `review` and `respond` run in the
  repo, even runs with `-m`, until it is fixed.
- The package gains its first runtime dependency, `@inquirer/prompts`.
- The shipped defaults age like the Model Alias table
  ([ADR-007](ADR-007-expand-model-aliases.md)), but only affect newly
  written files; an existing `.review.json` keeps its values.
