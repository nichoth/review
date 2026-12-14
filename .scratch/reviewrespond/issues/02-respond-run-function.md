# 02: Prefactor `respond` into an in-process run function

**What to build:** `respond` keeps its behavior exactly, but its body
moves out of the entry point into functions another command can call
in the same process, reporting failure with the command failure error
from 01.

It splits in three, because `reviewrespond` must check the responder
before any review exists:

1. Role resolution: Review Config settings for `responder`, then
   `resolve()` (Model Alias, Harness Inference, Effort Ladder), the
   Harness Adapter lookup and the PATH check. Needs no review
   directory.
2. Reading the review directory: read and validate `review.json`, and
   build the Spec or Code `Target` (`readSpec`, `readCode`,
   `checkSpec`, which now throw instead of calling `fail`).
3. The run: Response Number, prompt, Progress Display, `runWithRetry`,
   failed log, Response File, stdout line.

The `respond` wrapper calls these in today's order of checks (config,
then review file, then resolve, then adapter and PATH), so which error
`respond` reports when several things are wrong does not change.

See `.scratch/reviewrespond/spec.md`, "Shared code, in-process".

**Blocked by:** 01 (shares its command failure error)

**Touches:** `src/cli/respond.ts` (`main`, `fail`, `readSpec`,
`readCode`, `checkSpec`, `warnChanged`), a new module for the respond
run functions (e.g. `src/respond-run.ts`), the command failure error
from 01.

**Status:** done

- [x] Every existing test in `test/respond.test.ts`,
      `test/codex.test.ts`, `test/pi.test.ts`, `test/retry.test.ts`
      and `test/harness-exit.test.ts` passes with no change to the
      tests.
- [x] Responder role resolution can be called with no review directory
      and fails, without spawning anything, on a bad model, effort or
      missing harness binary.
- [x] No `process.exit` call remains in the respond functions; failures
      surface as the command failure error.
- [x] `npm run build` and `npm run lint` succeed.
