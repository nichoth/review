# ADR-008: CLI interface: `<file> [harness] -m <model>`, shared by `review` and `respond`

**Date:** 2026-12-05

Amended by [ADR-019](ADR-019-respond-takes-any-review-document.md): `respond` takes any Review Document, and
`--spec` is removed from it.

Supersedes [ADR-002](ADR-002-cli-interface.md).

Amended by [ADR-011](ADR-011-review-config-file.md): `-m` is optional
for `review` and `respond` when the Review Config supplies the model.

Amended by [ADR-015](ADR-015-review-directories.md):
the file `respond` takes is a review directory.

Amended by [ADR-016](ADR-016-reviewrespond.md): a third command,
`reviewrespond`, has a different shape.

## Context

ADR-002 made the model the second positional argument. The package now
installs a second command, `respond`, which takes the same arguments as
`review`. A flag for the model reads better and leaves the positionals
for the file and the optional harness.

## Decision

Both commands take the same shape:

```sh
review  <spec-file>   [harness] -m <model> [--effort <level>]
respond <review-file> [harness] -m <model> [--effort <level>]
```

- `<file>` (required) -- the spec for `review`, the review file for
  `respond`. `respond` finds the spec through the review file's `spec`
  field, so it takes no spec argument.
- `[harness]` (optional) -- inferred from the model when omitted
  ([ADR-004](ADR-004-infer-harness-from-model.md)).
- `-m <model>` / `--model <model>` (required) -- full model ID, or a bare
  alias expanded first ([ADR-007](ADR-007-expand-model-aliases.md)).
- `--effort <level>` (optional) -- forwarded in the harness's own
  vocabulary.

## Consequences

- The harness is the only optional positional, so there is no ordering
  trap between model and harness.
- Model, harness and effort resolution is shared code between the two
  commands.
- The unscoped `review` and `respond` packages on npm are other tools, so
  `npx review` and `npx respond` only run this package when it is
  installed in the project.
