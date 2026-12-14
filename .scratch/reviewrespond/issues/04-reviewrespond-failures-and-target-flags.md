# 04: `reviewrespond` failure paths and Target flags

**What to build:** the failure behavior and the Target flags of
`reviewrespond`, end to end through the built bin.

A failed review stops the run: the responder is never started and no
Review File is written. A failed response leaves the review directory
and its Review File in place, keeps the failed log as `respond` does,
and stderr names the review directory along with the error `respond`
would print, so the user can rerun `respond <review dir>` by hand.
`--out`, `--spec` and `--code` mean exactly what they mean for
`review`.

See `.scratch/reviewrespond/spec.md`, "Failures" and the Testing
Decisions cases.

**Blocked by:** 03

**Touches:** `src/cli/reviewrespond.ts`, `test/reviewrespond.test.ts`
(the two-fake setup from 03; `failing` on the `claude` fake).

**Status:** done

- [x] A failing Persona (`failing: '<persona>'`): exit 1, the `codex`
      fake was never called, no `review.json`.
- [x] Invalid responder answers on every attempt: exit 1; stdout still
      has the review directory; its `review.json` is intact; a
      `response_01.failed.log` exists; no `response_*.json`; stderr
      names the review directory.
- [x] `--out <dir>` puts the review directory where `review --out
      <dir>` would put it.
- [x] `--code --spec <path>` on a Code Target writes a Review File
      that records the Spec; `--code` on a Spec path is rejected before
      any harness runs.
