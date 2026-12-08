<!-- redeye:start -->
## Agent skills

### Issue tracker

Issues are tracked as local markdown files under `.scratch/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default label vocabulary. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout. See `docs/agents/domain.md`.
<!-- redeye:end -->

## Code conventions

* `typescript` is aliased to `@typescript/typescript6` because
  typescript-eslint needs the TS 6 API (TS 7.0 ships none); TS 7 is
  installed as `@typescript/native` and still owns the `tsc` binary.
  Drop the aliases once typescript-eslint supports TS 7.
* `npm run lint` uses `eslint.config.js`, copied from
  `template-ts-browser` with only `ignores` changed.
* TypeScript compiled by `tsc` (v7) to ESM in `dist/`; `tsconfig.json`
  must keep `"types": ["node"]`. Relative imports use `.ts` extensions and
  are rewritten on build.
* `npm test` builds, then runs `node --test test/`. Tests are `.ts` files
  run directly by Node's type stripping, so no enums or parameter
  properties in `test/`.
* Tests drive the built bin in `dist/cli/` as a child process, with a
  fake harness from `test/helpers/fake-harness.ts` first on the search
  path. Use `runBin(..., { isolate: true })` to simulate a missing
  harness binary.
* Review files are named from the spec without its extension:
  `docs/auth.md` -> `docs/auth.review-1.json`.
* Pick the file number before the harness runs and create with the `wx`
  flag, so concurrent runs never clobber each other.
* The attempt / validate / retry loop is `runWithRetry` in `src/run.ts`
  (3 attempts, validation errors appended to the prompt). Commands pass
  their own validator; `.failed.log` naming lives in `src/files.ts`.
* In tests, make each bad fake-harness answer break a different field,
  so a test can tell which attempt's errors reached the next prompt.
* Model alias expansion, Harness inference and `--effort` validation live
  in `src/resolve.ts` (`resolve()`), shared by every command. New
  harnesses add their Effort Ladder and inference prefix there, and an
  adapter in `src/harness/`.
* Harnesses without a schema flag (`pi`) get the schema appended to the
  prompt; their adapter's `parseOutput` accepts bare or fenced JSON. To
  test a missing binary, call `runBin` with `isolate: true` and no
  `pathDirs`.
* A harness that wants the schema as a file (codex) writes a temp file
  in `buildArgs` and removes it on process exit. Use `-c` overrides for
  harness settings that have no flag.
* Response files hang off the review path: `<review stem>.response-<m>.json`
  and `.response-<m>.failed.log` (`reviewStem`, `writeResponse`,
  `writeResponseFailedLog` in `src/files.ts`). `respond` validates the
  review with `validateReviewFile` and answers with
  `validateResponseContent(content, findingIds)` before any spawn.
* `review save` lives in `src/save.ts`; `src/cli/review.ts` dispatches on
  `process.argv[2] === 'save'` before normal parsing. It resolves `spec`
  and `review` from the cwd (not the temp file's directory), spawns no
  harness, and does not retry. Test it with `runBin(REVIEW_BIN,
  ['save', ...])` in `test/save.test.ts`.
* `review init` lives in `src/init.ts` and copies `skills/<name>/` (all
  files, so `SKILL.md` and `prompt.md`) into `.agents/skills/`, then links
  `.claude/skills/<name>`. Dispatched in `src/cli/review.ts` like `save`.
  Test it in `test/init.test.ts` with `runBin(REVIEW_BIN, ['init'])` in a
  temp dir. Add new skills to `SKILL_NAMES` in `src/init.ts`.
* Review Config lookup and basic parsing live in `src/config.ts`.
  The same module merges role settings for both CLIs. Exercise config
  through the built CLI and fake harness in `test/review.test.ts` or
  `test/respond.test.ts`; add a `.git` boundary to each temp repo.
  Validation covers both role blocks before CLI settings are merged;
  model aliases and harness/effort resolution remain in `resolve()`.
  `review save` does not load configuration.
* `review init` keeps config defaults and resolved file writing in
  `src/init-config.ts`, separate from the skill installer. CLI tests in
  `test/init.test.ts` run with non-TTY stdin; interactive prompts need a
  separate seam.
* Interactive init prompts live in `src/init-prompts.ts`. They derive
  harness choices from the adapter registry and effort choices from
  `EFFORT_LADDERS`; the shared config writer preserves field order.
* The interactive init regression test uses Python 3 and a pseudo-terminal
  to exercise the built CLI while prompts are pending. Config writes use
  exclusive creation unless `--force` is set.
