# ADR-001: Distribute as an npm package that runs on Node

**Date:** 2026-12-05

## Context

The tool is meant to be invoked as `npx review ...`. That ties distribution
to npm: `npx` resolves a package and runs its `bin` entry, and a JavaScript
`bin` runs on Node. So npm and Node are both hard dependencies of the user's
machine, not just of development.

The unscoped npm name `review` is already taken by an unrelated package
("Regression testing visual review tool", v0.9.2) that also ships a `review`
bin. A bare `npx review` in a directory that does not have this package
installed would download and run that package instead.

## Decision

- Ship as an npm package written in TypeScript and compiled to ESM
  JavaScript. The package declares a `bin` named `review`.
- Publish as `@substrate-system/review`, since `review` is taken.
  The bin name stays `review`.
- Node is the only runtime. Set `engines.node` to `>=24` as the initial
  floor, which matches the sibling tooling (redeye) used to build this repo.

## Consequences

- `npx review` works as written only when the package is a dependency of
  the current project (or installed globally). Docs must show the scoped
  form for one-off use, e.g. `npx @substrate-system/review <file> <model>`.
- No Deno/Bun/browser support is planned; Node built-ins (`node:fs`,
  `node:child_process`) can be used freely.
- The Node floor can be lowered later if nothing depends on 24-only APIs.
