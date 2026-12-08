# ADR-007: Expect full model IDs and expand bare aliases

**Date:** 2026-12-05

## Context

A model can be named by its full ID, e.g. `claude-opus-5-5`, or by a bare
alias, e.g. `opus`. A full ID names one exact model. An alias names
whichever model is current, so the same command can run a different model
after a new release, and a review header that says `opus` does not say
which version wrote it.

Harness inference ([ADR-004](ADR-004-infer-harness-from-model.md)) is
mechanical. It needs a model name it can match without guessing.

## Decision

- Docs, examples and code use full model IDs, e.g. `claude-opus-5-5`.
- The tool keeps a fixed table of bare aliases. Before harness inference,
  a model that exactly matches an alias (case-sensitive) is replaced by its
  full ID:

  | Alias    | Full model ID       |
  |----------|---------------------|
  | `opus`   | `claude-opus-5-5`   |
  | `sonnet` | `claude-sonnet-5-5` |
  | `haiku`  | `claude-haiku-5-5`  |
  | `fable`  | `claude-fable-5-2`  |

- Expansion applies when the harness is omitted or is `claude`. With any
  other explicit harness (e.g. `pi`, `codex`), the model is passed as
  written, because those harnesses name models their own way.
- The full ID is what is passed to the harness and what is recorded in the
  review file header.
- Any other name is not an alias and is not changed. For example,
  `claude-opus` or `Opus` stay as written and go through inference as
  usual.

## Consequences

- `review spec.md -m opus` runs `claude --model claude-opus-5-5`. The short
  form keeps working, and the review header always names an exact model.
- The alias table is code that has to be updated when a new model ships.
  Until it is, an alias keeps pointing at the older model.
- The table ships with the package, so the model an alias runs depends on
  the installed version of `review`, not on the harness's own alias
  resolution. Two machines on the same version of `review` run the same
  model for `opus`.
- An alias is never inferred to a harness by itself; it is expanded first,
  and inference only sees full IDs.
