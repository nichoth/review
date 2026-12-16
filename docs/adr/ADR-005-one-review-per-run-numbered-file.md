# ADR-005: One review per run, written to a numbered sibling file

**Status:** File format and naming superseded by [ADR-009](ADR-009-json-review-and-response-files.md).

**Date:** 2026-12-05

Superseded by [ADR-018](ADR-018-review-root-and-review-folders.md) for numbering and never replacing: a
re-review now replaces its Review Folder under `.scratch/review/`. The
file format is superseded by [ADR-017](ADR-017-markdown-is-the-only-output.md).

Amended by [ADR-013](ADR-013-three-personas-review-code.md) and
[ADR-014](ADR-014-code-review-output-and-digest.md): one run still writes
one Review File, though a code review starts the harness three times, once
per Persona. A code review goes to `./.scratch`, not next to its Target,
and `--out` can move either kind.

The file naming is superseded by
[ADR-015](ADR-015-review-directories.md): a run now writes a review directory,
and a code review is no longer the only kind that starts the harness once
per Persona.

## Context

Reviews are meant to accumulate: a spec gets reviewed, revised and reviewed
again, possibly by different models. Earlier reviews must not be lost, and
the spec must not be changed by the tool.

## Decision

- By default, one run produces exactly one review.
- The review is written to a new file in the same directory as the spec,
  named `<spec>.review-<n>.md`, where `<spec>` is the spec's file name
  without its extension and `<n>` is one more than the highest existing
  number for that spec, starting at 1. For example, `auth.md` gets
  `auth.review-1.md`, then `auth.review-2.md`.
- The tool never overwrites an existing file and never modifies the spec.

## Consequences

- Reviews sort in order next to their spec, and history is kept for free.
- The file name does not record which model or harness wrote the review,
  so that goes in the review file's own header.
- Two runs started at the same moment could pick the same `<n>`. Creating
  the file with an exclusive-create flag and retrying with the next number
  avoids a clobber.
- Running more than one review per run is left for a later decision; it
  would reuse this naming scheme.
