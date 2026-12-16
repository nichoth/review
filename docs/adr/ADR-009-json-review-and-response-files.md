# ADR-009: Reviews and responses are single JSON files

**Date:** 2026-12-05

Superseded by [ADR-017](ADR-017-markdown-is-the-only-output.md): markdown is the only output, and JSON exists
only as the harness answer on its way in. The reason given here for
rejecting two formats still holds. The file naming is also superseded by
[ADR-018](ADR-018-review-root-and-review-folders.md).

Supersedes the file format and naming parts of
[ADR-005](ADR-005-one-review-per-run-numbered-file.md). One review per
run and never overwriting still hold.

Amended by [ADR-012](ADR-012-code-is-a-target.md),
[ADR-013](ADR-013-three-personas-review-code.md) and
[ADR-014](ADR-014-code-review-output-and-digest.md). The decision below
describes a spec review. A code review differs:

- The Review File has `code` and `codeSha256` (`null` for a directory
  outside git), and `spec` and `specSha256` only when a Spec was given.
  Each finding also has a `persona`. It is written to `./.scratch` as
  `<target>.review-<n>.json`.
- The Response File has `code` and `codeChanged` (`null` when
  `codeSha256` is `null`), and `spec` and `specChanged` only when the
  review had a Spec.
- For either kind, `spec` and `code` are paths relative to the Review
  File's directory, which `--out` may set.

The file names, both here and in the note above, are superseded by
[ADR-015](ADR-015-review-directories.md), as are the Finding ids and
fields, the name of the failed log and the `review` field of a Response
File. Single JSON files, validation, retries and never overwriting still
hold.

## Context

ADR-005 wrote each review as markdown. `respond` needs to answer each
finding of a review, and the tool should be able to check mechanically
that every finding got exactly one answer. Writing both a markdown and a
JSON file per run was considered and rejected: two copies drift, and
every reader has to know which one is the source of truth.

## Decision

- A review is one JSON file, `<spec>.review-<n>.json`, next to the spec.
  Its findings are in a `findings` array. Each finding has an `id`
  (`F-001`, ...), `title`, `severity` (`high`, `medium`, `low`),
  `description`, `evidence` and `recommendation`.
- A response is one JSON file, `<spec>.review-<n>.response-<m>.json`,
  next to the review it answers. `<m>` counts responses to that one
  review, starting at 1. Its `responses` array has exactly one entry per
  finding id, each with a `verdict` (`confirmed`, `partly-confirmed`,
  `rejected`, `needs-info`), `reasoning`, `evidence` and `action`.
- Both files record the spec, model, harness, effort, git commit and
  creation time. A review also records `specSha256`, the hash of the spec
  it read. A response names the review file it answers, and records
  `specChanged: true` when the spec's hash no longer matches; `respond`
  warns but does not fail.
- Files are never changed after they are written. Status lives in
  responses, not in mutable fields on findings.
- The model's output is constrained by a JSON schema where the harness
  supports one, and the tool validates every file before writing it. On
  invalid output it retries up to 2 times, feeding the errors back. If it
  still fails, it writes no review or response, keeps the raw output as
  `<name>.failed.log` and exits non-zero.

## Consequences

- People read reviews less comfortably than markdown, and long text
  sits on unwrapped lines.
- The tool can refuse a response that skips or duplicates a finding.
- Responding to the same review twice, or out of order, never collides.
