<!-- redeye:review from=514cbb37f697a7b9ab6c877b3a88ce526046ca8f to=a26198cc67b1d0a467333c3ea256cc0e0a176993 status=fixed -->
## 2026-12-08 14:07 -- review 514cbb3..a26198c -- 4 of 4 fixed
- [x] `--out` naming the Code directory itself fails only after all three Persona runs, and discards their output
    src/cli/review.ts:215 (also src/save.ts:204): `review src/abc --out src/abc` or `review . --out .` makes `path.relative(outDir, targetPath)` return `''`, so `validateReviewFile` fails with "code must be a non-empty string". Reproduced: 3 harness calls, then exit 1, no Review File and no failed log. `review save --out <code dir>` fails the same way. Record `.` for this case, and also leave the tool's own review, response and log files out of the digest: `isInside` (src/metadata.ts:11) is false when reviewDir equals the Target, so writing the review would otherwise make `respond` report `codeChanged: true`. No test covers this case.
- [x] `respond` on a spec review written with `--out` starts the harness and reads `commit` in the output directory, not the spec's
    src/cli/respond.ts:73-74 (`cwd: reviewDir`, `repoDir: reviewDir`) and src/save.ts:285 (`headCommit(reviewDir)`): after `review docs/a.md --out out`, `respond out/a.review-1.json` runs the harness in `out/` (reproduced; `review` ran it in `docs/`). With `--out` outside the repo, the Responder does not load the repo's instructions and `commit` is `null`. Use the resolved spec's directory. ADR-014 records this under Consequences, so update it too.
- [x] The directory digest includes review files when the output directory is inside a submodule or nested repo under the Target
    src/metadata.ts:66-76 and 96-102: `wanted` filters only the top-level `git ls-files` list, and `entrySha256` then hashes a nested repo in full. With Target `abc`, where `abc/nested` is its own repo, `review abc --out abc/nested/reviews` followed by `respond` reports `codeChanged: true` although no code changed. The spec requires files under the Review File's directory to be left out; pass the skip filter down into the nested `gitDigest`.
- [x] `review save` crashes with a raw stack trace when a file in a Code directory cannot be read
    src/save.ts:201 and 247: `hashCode` calls `snapshotDirectory` without a catch, and `runSave` only handles `SaveError`. A directory Target holding a mode-000 file gives an uncaught `EACCES` (reproduced), whereas `review` reports "cannot read code: <path>". Wrap it in a `SaveError`.

### Fix
- attempts: 1 of 4
- effort: medium
- agent exit code: 0
- result: merged

# Fix attempt notes

All four review findings are fixed, each with a test that failed first.
`npm test` (189 pass, 0 fail) and `npm run lint` are clean.

1. `--out` = Code directory: `code` is recorded as `.` (`src/cli/review.ts`,
   `src/save.ts`). `src/metadata.ts` leaves out review, response and failed
   log files directly in that directory (`OWN_FILE`). Any file there with
   such a name is left out, whatever its stem.
2. Spec `respond` takes the harness cwd and `commit` from the spec's
   directory. `review save` takes a spec Response File's `commit` there
   too. ADR-014 updated. One test was renamed to match ("from the spec
   directory"); its assertions are unchanged.
3. The digest filter is passed into nested repos. Reading of the spec:
   when the output directory is a nested repo's root, everything under it
   is left out, as for any output directory inside the Target.
4. `hashCode` in `src/save.ts` turns a snapshot error into `SaveError`.

Docs also touched: README (digest paragraph), ADR-014, AGENTS.md.
---
