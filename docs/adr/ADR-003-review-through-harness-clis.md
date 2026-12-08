# ADR-003: Run reviews through agent harness CLIs, not provider APIs

**Date:** 2026-12-05

## Context

A review could be produced by calling a model provider's HTTP API
directly, or by spawning an agent harness CLI (`claude`, `codex`, `pi`,
...) non-interactively. The CLI interface already exposes a `[harness]`
argument ([ADR-002](ADR-002-cli-interface.md)), and a good spec review
benefits from an agent that can read the surrounding repo, not only the
spec text.

## Decision

The review is run by spawning a harness CLI as a child process, with the
model and effort translated into that harness's flags. The tool does not
call provider APIs and does not hold API keys.

## Consequences

- Auth, billing and model access are whatever the user's installed harness
  already has. No credentials are handled here.
- The chosen harness must be installed and on `PATH`; the tool checks for
  it before starting and fails with a clear message if it is missing.
- Each supported harness needs a small adapter that maps model and effort
  to its command line. Effort ladders differ per harness.
- The reviewer must not edit the repo. Each adapter runs its harness in a
  read-only or restricted mode where the harness supports one.
- Output parsing depends on harness behavior, which can drift between
  harness versions.
