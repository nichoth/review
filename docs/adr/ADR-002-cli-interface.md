# ADR-002: CLI interface: `review <file> <model> [harness] --effort <level>`

**Status:** Superseded by [ADR-008](ADR-008-cli-model-flag-and-respond.md).

**Date:** 2026-12-05

## Context

The tool has one job: run an adversarial review of a spec file with a
chosen model. The common case should be a short command line.

## Decision

The command shape is:

```sh
review <file> <model> [harness] [--effort <level>]
```

- `<file>` (required) -- path to the spec to review.
- `<model>` (required) -- full model ID, e.g. `claude-opus-5-5`, passed
  through to the harness. A bare alias such as `opus` is expanded to a
  full ID first ([ADR-007](ADR-007-expand-model-aliases.md)).
- `[harness]` (optional) -- which agent harness runs the review. When
  omitted, it is inferred from the model
  ([ADR-004](ADR-004-infer-harness-from-model.md)).
- `--effort <level>` (optional) -- reasoning effort, forwarded to the
  harness in that harness's own vocabulary. Omitted means the harness
  default.

Model comes before harness because the model is always required and the
harness usually is not.

## Consequences

- Positional order matters: the harness can only be given after the model.
- Validation of `--effort` depends on the harness, so it happens after the
  harness is resolved.
- Further options (e.g. multiple reviews per run) are added as flags, not
  new positionals, to keep this shape stable.
