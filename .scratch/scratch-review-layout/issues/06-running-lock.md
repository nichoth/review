# 06: The `.running` lock on a Review Folder

**What to build:** A user who starts the same review twice by mistake
gets a clear failure from the second run instead of having it delete
the files the first is writing, and a user whose earlier run crashed
never has to clean up by hand.

A run of `review`, `review save` (either mode) or `respond` holds
`.running` in its Review Folder, containing its pid, from before the
ownership check until the run ends: on success, failure, SIGINT and
SIGTERM. The lock is taken with an exclusive write, so two runs cannot
both hold it. If `.running` names a live process, the run fails before
touching anything and says a run on that folder is already going. If
the pid is not alive, the lock is stale and the folder is treated as
left by a crashed run (replaced under the ownership rule). The exit
handler still removes a folder that holds nothing else.

`reviewrespond` holds the lock through each step and must not fail on
its own lock between them.

See `.scratch/scratch-review-layout/spec.md`, "`review`" (Lock).

**Blocked by:** 03, 04, 05

**Touches:** the Review Folder module (a lock take and release),
`src/review-run.ts` (`runReview` signal and exit handlers),
`src/respond-run.ts` (`runResponse`), `src/save.ts`,
`src/cli/reviewrespond.ts`, `test/review-code.test.ts` (`startReview`,
`holding`, `waitFor`), `test/review-signals.test.ts`,
`test/respond.test.ts`, `test/save.test.ts`, `AGENTS.md` lines this
makes false.

**Status:** ready-for-agent

- [ ] While a review is held mid-run, a second review of the same Target
      exits 1 without starting a harness, and the first run's files are
      untouched
- [ ] While a review is held, `respond` on its folder exits 1
- [ ] A `.running` naming a dead pid is replaced and the run succeeds
- [ ] After a successful run, a failed run and a SIGINT, `.running` is
      gone (the signals test counts no leftover handler as well)
- [ ] A run that fails before writing anything leaves no folder behind
- [ ] `reviewrespond` succeeds end to end with the lock in place
