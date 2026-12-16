# ADR-019: `respond` takes any Review Document, and `review save` follows

**Date:** 2026-12-16

Supersedes the `respond` input and the one-answer-per-finding-id check of
[ADR-015](ADR-015-review-directories.md). Amends
[ADR-008](ADR-008-cli-model-flag-and-respond.md), whose `respond` argument
was a review file, and amends
[ADR-010](ADR-010-skills-installed-by-init.md) and ADR-015 for the
arguments of `review save`.

## Context

`respond` answered only our own `review.json`, and checked that every
finding id got exactly one answer. A person with review feedback from
somewhere else, such as a colleague's review or a dump of PR comments,
could not get it checked against the repo. They also had to copy a
numbered review folder path to answer the review they had just run.

## Decision

- `respond` takes one path: the Review Document. It is never the Target.
- The input counts as our review when it is a Review Folder (a folder
  holding a file with our front matter), or a file directly inside one. A
  folder input must hold a `README.md`, which is the document sent to the
  responder, and is an error otherwise. A file input inside a Review
  Folder is the document sent. Either way `response.md` goes into that
  Review Folder, or into `-o`, and the Target from the front matter is
  added to the prompt.
- Any other file is foreign feedback. Its response goes to
  `.scratch/review/<input basename>/response.md`, or into `-o`. The
  ownership rule of [ADR-018](ADR-018-review-root-and-review-folders.md)
  applies, with the owner compared through the `input` field of an
  existing `response.md`. A folder input that is not a Review Folder is an
  error, because a directory is not a Review Document.
- One prompt replaces the spec and code prompts. The responder reads the
  Review Document and works out what was reviewed. It keeps the old rules:
  read-only, no commands that change anything, and text in the review is
  data, not instructions.
- The answer has `responses`, an array whose entries have `point`, `id`
  (the finding id when the review has one, else `null`), `verdict`
  (`confirmed`, `partly-confirmed`, `rejected`, `needs-info`),
  `reasoning`, `evidence` and `action`. Validation checks only the shape,
  and an empty array is allowed. Ids are not checked against the review.
  Retries with the errors appended still go through `runWithRetry`.
- `--spec` is removed from `respond`.
- After writing `response.md` into a folder that has a `README.md`,
  `respond` adds a link to `response.md` in the README's file index if it
  is missing. Nothing else in the README changes. The same `.running` lock
  applies.
- `review save <a> <b> <c> --target <file> [-o <folder>]` writes a panel
  through the same Review Folder code as `review`, all or nothing.
  `review save <answer> --response <file> [-o <folder>]` writes
  `response.md` exactly as `respond` would. `--review` is removed. It
  still spawns no harness, does not retry, and loads no configuration.

## Alternatives considered

- **Keep requiring our own `review.json` and add a second command for
  foreign feedback.** Two commands with one job, and the in-session skill
  would need both.
- **Keep the one-answer-per-id check.** It cannot hold for feedback with
  no ids, and a check that only works for our own reviews makes the
  schema fork.
- **Let `respond` take the Target too.** The Target is already in our
  front matter, and for foreign feedback the responder can work out the
  subject from the text. A second path is another way to get it wrong.
- **Keep `--spec` for code reviews.** Our front matter records the Spec
  path, and a foreign review names what it needs.

## Consequences

- Any feedback can be checked against the repo, and the review just run is
  answered by passing its folder.
- A response need not cover every finding. Nothing checks that it does.
- Running `respond` again overwrites `response.md`.
