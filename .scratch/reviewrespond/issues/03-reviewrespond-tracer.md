# 03: `reviewrespond` runs a review, then a response, from the Review Config

**What to build:** a third bin, `reviewrespond <target> [--code]
[--spec <path>] [--out <dir>]`. It finds the Review Config as `review`
and `respond` do and requires it (the error points to
`npx review init`) and both its `reviewer` and `responder` blocks (the
error names every missing block). It takes no model, harness or effort:
`-m`, `--effort` and a positional harness are usage errors.

Before any directory is created or harness started it runs, in order:
parse arguments, load and validate the Review Config, require both
blocks, read the Target (with the `--code` check and `--spec`), resolve
both roles, look up both Harness Adapters and check both binaries are
on PATH. Then it runs the review step (01) and prints the review
directory, relative to the cwd, then the respond step (02) on that
directory and prints the Response File path. Any failure exits 1.

Its argument parser is its own, beside `parseReviewArgs` and
`parseCommandArgs`.

Test setup for this and later tickets: a temp repo with a `.git`
boundary and a `.review.json` naming a `claude` reviewer and a `codex`
responder; a `claude` fake with `personas` (answers from
`test/helpers/answers.ts`) and a `codex` fake with `outputs`, each
installed in its own directory, both on the search path. Using one
fake for both roles makes it exit 97 on the respond prompt.

See `.scratch/reviewrespond/spec.md`, "Command shape", "Review Config",
"Preflight", "Review step", "Respond step".

**Blocked by:** 01, 02

**Touches:** new `src/cli/reviewrespond.ts`, `src/args.ts` (new
`parseReviewRespondArgs`), `src/config.ts` (a check that names every
missing block, if `configSettings` cannot express it),
`package.json` (`bin`), `test/helpers/run.ts` (new
`REVIEWRESPOND_BIN`), new `test/reviewrespond.test.ts`.

**Status:** done

- [x] Success: exit 0; stdout is two lines, a review directory that
      exists and then a Response File inside it; the directory holds
      the three Persona files, `review.json` and `response_01.json`;
      the `claude` fake had three calls and the `codex` fake one, after
      them, whose prompt names the Review File.
- [x] No `.review.json`: exit 1, no harness calls, no Target folder
      created.
- [x] A Review Config with only `reviewer`: exit 1, no harness calls,
      stderr names `responder`. With only `responder`: the same, naming
      `reviewer`.
- [x] `--out <dir>` is accepted (shown first, so the rejections below
      fail for the right reason); `-m <model>`, `--effort <level>` and
      a positional harness are each rejected with exit 1, no harness
      calls, and stderr naming the flag.
- [x] Responder binary missing from PATH: exit 1 and the `claude` fake
      was never called.
- [x] `review` and `respond` suites still pass unchanged.
