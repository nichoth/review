# ADR-004: Infer the harness from the model when it is omitted

**Date:** 2026-12-05

## Context

`[harness]` is optional ([ADR-002](ADR-002-cli-interface.md)). When it is
omitted, the tool needs a rule for which harness runs. A fixed default
(e.g. always `claude`) would fail or misbehave for models that harness
cannot run.

## Decision

When no harness is given, map the full model ID to a harness (for example,
`claude-*` -> `claude`, OpenAI model IDs -> `codex`). If the model
does not match any known mapping, exit with an error that asks for an
explicit harness. Do not guess.

Bare aliases such as `opus` are expanded to full IDs before this step
([ADR-007](ADR-007-expand-model-aliases.md)), so inference only ever
sees full IDs.

## Consequences

- The common case stays short: `review spec.md claude-opus-5-5`.
- The model-to-harness map is code that has to be maintained as new models
  ship. Unknown models are never silently routed to the wrong harness.
- An explicit harness always wins, which covers multi-provider harnesses
  (e.g. `pi` with an OpenRouter model) that inference cannot know about.
