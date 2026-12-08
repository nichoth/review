# ADR-012: Code is a Target, inferred from the path

**Date:** 2026-12-08

Extends the CLI of
[ADR-008](ADR-008-cli-model-flag-and-respond.md).

## Context

`review` only reviewed a Spec. Reviewing what was built from a spec, or
code that has no spec, meant leaving the tool and losing the numbered
Review File, the recorded model and commit, and the `respond` step.

A separate command or a required `--code` flag would work, but the path
almost always says which kind it is.

## Decision

- A Target is a Spec or Code. Code is one file or one directory. `review`
  takes exactly one path, with no globs.
- The kind is inferred from the path:
  - a directory is Code;
  - a `.md`, `.markdown` or `.txt` file (ignoring case) is a Spec;
  - any other file, including one with no extension, is Code.
- `--code` does not change inference. It asserts the result: on a path
  inferred as a Spec, the run fails before any harness starts. There is
  no way to force a markdown or text file to be reviewed as Code.
- `--spec <file>` gives a Code Target a Spec to conform to. It is an
  error with a Spec Target.
- A code review records `code` and `codeSha256`, plus `spec` and
  `specSha256` when `--spec` was given. The presence of `code` tells the
  two kinds of Review File apart. There is no kind field, and `spec` alone
  does not mean a spec review.

## Consequences

- Existing spec commands and Review Files keep working unchanged.
- Anything that reads a Review File must test for `code` before using
  `spec`.
- A path whose extension is not a spec extension is now reviewed as Code
  at the cost of a panel
  ([ADR-013](ADR-013-three-personas-review-code.md)), including a spec
  written as, say, `.rst`.
- Reviewing a diff, a branch or several paths is left for a later
  decision.
