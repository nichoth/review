# ADR-006: redeye is a dev tool only, not a runtime library

**Date:** 2026-12-05

## Context

`@substrate-system/redeye` is in `devDependencies`. It already spawns the
same harnesses this tool needs (`claude`, `codex`, `pi`, `hermes`) and
knows each one's effort ladder. Importing that code would save work, but
redeye publishes no `exports` API; it is a CLI, and its internals can
change without notice.

## Decision

redeye stays a `devDependency`, used to build this repo (running tickets).
This package has its own harness adapter code and does not import from
redeye at runtime.

## Consequences

- No coupling to redeye internals; this package's install size stays small.
- Some harness-spawning logic is duplicated. Behavior in redeye (effort
  ladders, non-interactive flags) is a useful reference, but not a contract.
- If redeye later publishes a stable library API, this decision can be
  revisited in a superseding ADR.
