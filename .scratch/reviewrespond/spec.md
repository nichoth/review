# Spec: `reviewrespond`, review a Target and respond to it in one run

**Status:** ready-for-agent

## Problem Statement

The usual loop is two commands: `review <target>`, wait, copy the review
directory it prints, then `respond <review dir>`, and wait again. The
models for both steps are already written down in the Review Config, so
the second command adds nothing but a hand-off that the user has to
watch for. A user who walks away during the review comes back to a
review with no response, and has to start the second slow run then.

## Solution

A third command, `reviewrespond <target>`, runs a review of the Target
with the Review Config's reviewer, and then, as soon as the Review File
is written, a response to that review with the Review Config's
responder. It takes no model, harness or effort: the Review Config is
its only source, and it fails without one. It checks everything both
steps need before the review starts, so a problem with the responder is
reported in seconds, not after the review.

## User Stories

1. As a developer, I want to run `reviewrespond <target>`, so that I get
   a review and a response to it from one command.
2. As a developer, I want `reviewrespond` to use the `reviewer` block of
   `.review.json` for the review and the `responder` block for the
   response, so that the models my repo chose are the ones that run.
3. As a developer without a `.review.json`, I want `reviewrespond` to
   exit with an error that points to `npx review init`, so that I know
   how to set it up.
4. As a developer whose `.review.json` lacks the `reviewer` or
   `responder` block, I want `reviewrespond` to fail before any harness
   runs and name each missing block, so that I do not wait for a review
   that cannot be answered.
5. As a developer whose responder harness is not installed, I want
   `reviewrespond` to fail before the review starts, so that I do not
   lose the time of a review.
6. As a developer, I want `--code`, `--spec <path>` and `--out <dir>` to
   mean what they mean for `review`, so that I can review Code against a
   Spec, or write somewhere else, in one command.
7. As a developer who passes `-m`, `--effort` or a harness, I want a
   usage error, so that I never think a flag chose a model when the
   Review Config did.
8. As a developer, I want stdout to carry the review directory as soon
   as the Review File is written, then the Response File path, so that
   scripts get the same lines the two commands would print.
9. As a developer whose review fails, I want `reviewrespond` to exit 1
   without running the responder, so that nothing responds to a review
   that was not written.
10. As a developer whose response fails, I want the review kept and its
    directory named, so that I can rerun `respond <review dir>` by hand.
11. As a developer on a terminal, I want the Progress Display of the
    review followed by the Progress Display of the response, each with
    its own harness, model and effort, so that I can see which step is
    running and with what.
12. As a developer who presses Ctrl-C during the response, I want the
    complete review kept and no Response File written, so that the
    interrupt costs me only the response.

## Implementation Decisions

- **Command shape.** `reviewrespond <target> [--code] [--spec <path>]
  [--out <dir>]`. It is a third bin of the package, next to `review` and
  `respond`, with its own entry point. Its argument parser is its own
  (one parser per command, as in the args module): one positional, the
  three Target flags of `review`, and no `-m`, `--effort` or positional
  harness. Any of those is a usage error.
- **Review Config.** Found as `review` and `respond` find it: walk up
  from the cwd to the first directory with `.git`, or the root. Strict
  validation is unchanged. No `.review.json` is an error that points to
  `npx review init`. Both the `reviewer` and the `responder` block are
  required, and the error names every missing block. No new config keys.
- **Preflight, before any directory is created or harness started.** In
  order: parse arguments, load and validate the Review Config, require
  both blocks, read the Target (including the `--code` check against a
  Spec, and `--spec`), resolve both roles (Model Alias expansion,
  Harness Inference, Effort Ladder check), look up both Harness Adapters
  and check that both harness binaries are on PATH.
- **Review step.** Behaves exactly as `review` with the reviewer
  settings: same Review Number, Target folder, Persona files, failed
  logs, Review File, cleanup of an empty review directory, and Progress
  Display. On success it writes the review directory, relative to the
  cwd, as a line on stdout, before the response starts.
- **Respond step.** Behaves exactly as `respond <review dir>` with the
  responder settings: same Response Number, Response File, failed log
  and Progress Display (its heading names the review directory). On
  success it writes the Response File path as a second stdout line.
- **Failures.** Any failure exits 1. A failed review stops the run; the
  responder is never started. A failed response leaves the review
  directory and its Review File in place, and stderr names the review
  directory along with the error `respond` would print.
- **Signals.** Ctrl-C or SIGTERM during the review behaves as in
  `review`. During the response, the review is complete and kept, no
  Response File is written, the cursor is restored and the exit status
  is 128+n, as in `respond`. The review step's own signal handlers are
  removed when that step ends, so during the response the respond
  display's handler is the one that acts.
- **Shared code, in-process.** The bodies of the `review` and `respond`
  entry points become run functions that report a failure by throwing a
  command failure error, not by calling `process.exit`. Each splits into
  a preflight part (settings to a resolved run) and a run part.
  `review`, `respond` and `reviewrespond` are thin wrappers that turn the
  error into a message and exit 1. `reviewrespond` runs the two
  preflights, then the two runs, in one process. `review` and `respond`
  behave exactly as before; `review init` and `review save` are
  untouched.
- **Progress Display.** No new display code: two displays in sequence,
  each left with its heading when it finishes.
- **Docs.**
  - Glossary, CLI section: add "**`reviewrespond`** -- The command that
    writes a review of a Target and then a response to that review,
    with the reviewer and responder from the Review Config. Takes the
    Target flags of `review`, and no model, harness or effort."
  - Glossary, Review Config entry: the reviewer block is used by
    `review` and `reviewrespond`, the responder block by `respond` and
    `reviewrespond`.
  - ADR-016, "`reviewrespond` runs review then respond from the Review
    Config", amending ADR-008 (a third command, with a different shape)
    and ADR-011 (a command that requires the Review Config and takes no
    `-m`). Record the alternatives: a `review` subcommand, a
    `review --respond` flag, and per-role model flags. Add it to the ADR
    index.
  - README: a section for the command; run `npm run toc` after.
  - AGENTS.md: one convention line on where the shared run functions
    live and that the review step's signal handlers are scoped to it.

## Testing Decisions

- **One seam: the built bin as a child process**, as with every other
  command. Tests run `dist/cli/reviewrespond.js` through `runBin` with
  fake harnesses first on the search path; the pty helper covers the
  terminal cases. Add a bin path constant for it next to `REVIEW_BIN`
  and `RESPOND_BIN`.
- **Two fakes, one per role.** The Review Config in each temp repo (with
  a `.git` boundary) names a `claude` reviewer and a `codex` responder.
  Install a `claude` fake with `personas` (answers from the answers
  helper) and a `codex` fake with `outputs`, each in its own directory.
  Their call records show which role ran, how often and in what order.
- **Good tests assert behavior, not wording**: exit status, which
  files exist in the review directory, stdout lines as paths that
  exist, which fake was called and how many times, and that a stderr
  message names a flag or block where that is the point of the test.
- **Cases.**
  - Success: exit 0; stdout is the review directory, then a Response
    File inside it; the directory holds the Persona files, the Review
    File and `response_01.json`; the `claude` fake had three calls and
    the `codex` fake one, after them, whose prompt names the Review
    File.
  - No `.review.json`: exit 1, no harness calls, no Target folder.
  - A config with only `reviewer`, and one with only `responder`: exit
    1, no harness calls, stderr names the missing block.
  - `-m`, `--effort` and a positional harness are each rejected. First
    show the parser accepts `--out`, so the test can fail for the right
    reason.
  - Responder harness missing from PATH: exit 1 and the `claude` fake
    was never called.
  - A failing Persona (`failing`): exit 1, the `codex` fake was never
    called, no Review File.
  - Invalid responder answers on every attempt: exit 1, stdout still has
    the review directory, its Review File is intact, a failed log is
    kept, no Response File.
  - `--out`, `--spec` and `--code` reach the review step: the review
    directory is where `review` would put it, and the Review File
    records the Spec.
  - Ctrl-C during the response (pty, with the `codex` fake held by
    `waitFor`): the Review File is kept, there is no Response File, the
    cursor came back, and the exit is by signal.
- **Regression.** The `review` and `respond` suites pass unchanged after
  the refactor; that is what shows the refactor kept their behavior.
- **Prior art.** `test/review.test.ts` and `test/respond.test.ts` for
  Review Config cases; `test/review-code.test.ts` for `personas`,
  `failing`, `startReview` and pty use; `test/save.test.ts` for one
  usage check per test.

## Out of Scope

- Model, harness or effort flags for either role.
- A skill counterpart in `skills/`.
- A combined Progress Display for both steps.
- Responding to a review that did not complete, or retrying the review.
- More than one response per run.
- A `review` subcommand or `--respond` flag as another way to do this.
- Any change to `review init`, `review save` or the Review Config format.

## Further Notes

- The unscoped name `reviewrespond` may be taken on npm by another
  package, like `review` and `respond` (ADR-008), so `npx reviewrespond`
  only runs this package when it is installed in the project.
- The fake harness exits 97 when it has `personas` and a prompt without
  a Persona line. A test that used one fake for both roles would hit
  that; the two-fake setup above avoids it.
