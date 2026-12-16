# ADR-016: `reviewrespond` runs review then respond from the Review Config

**Date:** 2026-12-14

Amended by [ADR-018](ADR-018-review-root-and-review-folders.md): both steps write to one Review Folder, named by
`-o`.

Amends [ADR-008](ADR-008-cli-model-flag-and-respond.md), with a third
command of a different shape, and
[ADR-011](ADR-011-review-config-file.md), with a command that requires the
Review Config and takes no `-m`.

## Context

The usual loop was two commands: `review`, wait, copy the review directory
it prints, then `respond`, and wait again. The Review Config already names
the model for both steps, so the second command added only a hand-off that
someone had to watch for. A person who walked away during the review came
back to a review with no response.

## Decision

A third bin in the package:

```sh
reviewrespond <target> [--code] [--spec <file>] [--out <dir>]
```

- It runs `review` with the reviewer block and then, once the Review File
  is written, `respond` on that review directory with the responder block.
  Both run in one process, on the same run functions as the two commands.
- The Review Config is its only source of model, harness and effort. It
  takes no `-m`, `--effort` or positional harness, and fails without a
  `.review.json` that has both blocks.
- Everything both steps need is checked before the review starts, so a
  problem with the responder is reported in seconds.
- Any failure exits 1. A failed review stops the run. A failed response
  keeps the review directory and its Review File.
- `review` and `respond` behave as before.

## Alternatives

- A `review` subcommand. The words `init` and `save` are already reserved
  as the first argument of `review`, and another would reserve one more
  file name.
- A `review --respond` flag. `review` would then take settings for two
  roles, and its `-m`, `--effort` and positional harness would apply to
  only one of them.
- Per-role model flags. They repeat what the Review Config is for, and
  double the settings on the command line.

## Consequences

- One command leaves both a review and a response, with nothing to watch
  for in between.
- A repo needs a Review Config to use it. Trying another model for one run
  takes `review` and `respond`, or an edit to the file.
- A review that succeeded is never lost to a failed response, which
  `respond` can run again.
- The unscoped name `reviewrespond` may be taken on npm, like `review` and
  `respond`, so `npx reviewrespond` only runs this package when it is
  installed in the project.
