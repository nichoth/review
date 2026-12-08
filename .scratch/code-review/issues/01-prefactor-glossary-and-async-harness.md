# 01: Prefactor: glossary terms and an async harness loop

**What to build:** Make the code review feature easy to add, with no
change in behaviour. The glossary gains the new vocabulary first, because
the code follows the glossary. The harness run and the attempt / validate
/ retry loop become async, so a later ticket can run three Persona runs
concurrently.

Glossary changes, per the spec's Vocabulary section:

- **Target**: the thing a Review is of. Two kinds, Spec and Code.
- **Code**: a Target that is one file or one directory.
- **Spec**: no longer "the file being reviewed"; it becomes one kind of
  Target.
- **Adversarial Review**: widens to "a review that looks for problems in a
  Target". Still the only kind of review the tool runs.
- **Persona**: one reviewer role with its own prompt and its own lane.
  There are three: Auditor, Adversary and Pragmatist.
- Review, Review File and Finding entries that say "spec" are widened to
  "Target" where the meaning now covers both kinds.

Harness changes: `runHarness` spawns the harness without blocking and
resolves with the same result shape. `runWithRetry` becomes async with the
same semantics (3 attempts, validation errors appended to the prompt, a
non-zero exit is not retried). `review`, `respond` and anything else that
calls them await the result.

**Blocked by:** None (can start immediately)

**Touches:** `docs/GLOSSARY.md`, `src/harness/index.ts` (`runHarness`,
`HarnessResult`), `src/run.ts` (`runWithRetry`, `AttemptResult`),
`src/cli/review.ts`, `src/cli/respond.ts`

**Status:** done

- [x] The glossary defines Target, Code and Persona, and Spec and
      Adversarial Review read as the spec's Vocabulary section describes
- [x] `npm test` passes with no test changed: spec review, respond, save,
      init and retry behaviour are all unchanged
- [x] A harness that exits non-zero still fails the run without a retry,
      and invalid output is still retried up to 3 attempts
