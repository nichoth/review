# 01: Prefactor `review` into an in-process run function

**What to build:** `review` keeps its behavior exactly, but its body
moves out of the entry point into a function another command can call
in the same process. Split it in two: a preflight (arguments and Review
Config to a resolved reviewer run with the Target read and the harness
binary found on PATH) and a run (review directory, panel, Persona
files, Review File, stdout line). A failure is reported by throwing a
command failure error, never by calling `process.exit`. The `review`
entry point becomes a thin wrapper that prints the error and exits 1.

The SIGINT/SIGTERM handlers the run adds (remove an empty review
directory, then re-raise the signal) are removed when the run ends,
whether it succeeded or failed, so a later step in the same process
does not inherit them. The `exit` handler that removes an empty
directory may stay, because it does nothing once the directory holds
a file.

`review init` and `review save` dispatch, and their behavior, are
untouched.

See `.scratch/reviewrespond/spec.md`, "Shared code, in-process".

**Blocked by:** None (can start immediately)

**Touches:** `src/cli/review.ts` (`main`, `fail`), a new module for the
review run functions (e.g. `src/review-run.ts`), a new module for the
shared command failure error (e.g. `src/command.ts`, `CommandError`),
`AGENTS.md` only if a convention line it states becomes false.

**Status:** done

- [x] Every existing test in `test/review.test.ts`,
      `test/review-code.test.ts`, `test/review-directory.test.ts`,
      `test/save.test.ts` and `test/init.test.ts` passes with no
      change to the tests.
- [x] No `process.exit` call remains in the review preflight or run
      functions; failures surface as the command failure error.
- [x] After the review run returns or throws, the process has no
      SIGINT/SIGTERM listener left from it (only the Progress
      Display's, which `finish` already removes).
- [x] `npm run build` and `npm run lint` succeed.
