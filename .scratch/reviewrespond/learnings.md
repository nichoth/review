<!-- redeye:entry ticket=reviewrespond:1 attempt=1 outcome=done -->
## 2026-12-13 23:57 -- reviewrespond/01 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.43. Checked items: "Every existing test in `test/review.test.ts`, `test/review-code.test.ts`, `test/review-directory.test.ts`, `test/save.test.ts` and `test/init.test.ts` passes with no change to the tests.", "No `process.exit` call remains in the review preflight or run functions; failures surface as the command failure error.", "After the review run returns or throws, the process has no SIGINT/SIGTERM listener left from it (only the Progress Display's, which `finish` already removes).", "`npm run build` and `npm run lint` succeed.".

### Agent notes
# 01-review-run-function notes

Done, all checklist items. npm test (273), build and lint pass.

- New: src/command.ts (CommandError), src/review-run.ts
  (preflightReview(args, config) -> ReviewRun, runReview(run) ->
  Promise<reviewDir>, which also writes the stdout line).
- src/cli/review.ts is a wrapper: parses args, loads config, and catches
  CommandError, UsageError and ConfigError.
- preflightReview takes parsed args (parseReviewArgs shape) and the
  loaded config, so reviewrespond can require both blocks first and pass
  args with no model, effort or harness (set them to undefined).
- runReview returns the absolute review directory.
- A failed panel still writes the "raw output kept in" lines to stderr
  itself before throwing.
- New test: test/review-signals.test.ts (red first for the listener item).
  The other items are a pure refactor, covered by the existing suites,
  which are unchanged.
- Items 1-3 share one commit, since the extraction and the handler
  removal are the same code.

---
<!-- redeye:entry ticket=reviewrespond:2 attempt=1 outcome=done -->
## 2026-12-14 00:03 -- reviewrespond/02 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.46. Checked items: "Every existing test in `test/respond.test.ts`, `test/codex.test.ts`, `test/pi.test.ts`, `test/retry.test.ts` and `test/harness-exit.test.ts` passes with no change to the tests.", "Responder role resolution can be called with no review directory and fails, without spawning anything, on a bad model, effort or missing harness binary.", "No `process.exit` call remains in the respond functions; failures surface as the command failure error.", "`npm run build` and `npm run lint` succeed.".

### Agent notes
# 02-respond-run-function notes

Done, all checklist items. npm test (276), build and lint pass.

- New: src/respond-run.ts
  - responderSettings(args, config): Review Config settings
  - resolveResponder(settings) -> Responder {resolved, adapter}
  - readReview(dirAsGiven) -> ReviewInput
  - runResponse(input, responder) -> Promise<path>, also writes stdout
  All failures are CommandError.
- src/cli/respond.ts is now a wrapper, same order of checks as before.
- For reviewrespond:
  - Call resolveResponder(responderSettings(flags, config)) in preflight,
    with flags = {model, harness, effort} all undefined.
  - Pass readReview a cwd-relative path (runReview returns an absolute
    one), since it is shown in the Progress Display heading.
  - readReview warns on stderr if the Target changed since the review.
  - The respond preflight needs no review directory; readReview belongs
    to the run step, after runReview.
- New test: test/respond-run.test.ts imports the built module, not a
  bin, because "callable with no review directory" cannot be seen through
  `respond`. It was red first for role resolution and for readReview.
  The rest is a pure refactor, covered by the unchanged suites.

---
<!-- redeye:entry ticket=reviewrespond:3 attempt=1 outcome=done -->
## 2026-12-14 00:08 -- reviewrespond/03 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.59. Checked items: "Success: exit 0; stdout is two lines, a review directory that exists and then a Response File inside it; the directory holds the three Persona files, `review.json` and `response_01.json`; the `claude` fake had three calls and the `codex` fake one, after them, whose prompt names the Review File.", "No `.review.json`: exit 1, no harness calls, no Target folder created.", "A Review Config with only `reviewer`: exit 1, no harness calls, stderr names `responder`. With only `responder`: the same, naming `reviewer`.", "`--out <dir>` is accepted (shown first, so the rejections below fail for the right reason); `-m <model>`, `--effort <level>` and a positional harness are each rejected with exit 1, no harness calls, and stderr naming the flag.", "Responder binary missing from PATH: exit 1 and the `claude` fake was never called.", "`review` and `respond` suites still pass unchanged.".

### Agent notes
# 03-reviewrespond-tracer notes

Done, all checklist items. npm test (286), build and lint pass.

- New: src/cli/reviewrespond.ts, test/reviewrespond.test.ts,
  requireRoles (src/config.ts), parseReviewRespondArgs (src/args.ts),
  REVIEWRESPOND_BIN. `bin` added in package.json and package-lock.json.
- src/args.ts `positionals` now types `harness` as string|undefined.
- "Preflight order": as in the spec, the two preflights run in turn, so
  the reviewer is resolved and found on PATH before the responder is
  resolved.
- "Codex ran after claude" is shown by success: readReview needs the
  Review File before the codex spawn.
- Positional harness: stderr names the argument (`claude`), there being
  no flag to name.
- The rejection and PATH tests passed on first run; each was seen to fail
  with the code temporarily broken.
- For 04: a failed response prints only what `respond` prints; stderr
  does not yet name the review directory.
- For 06: docs and the AGENTS.md line about the shared run functions are
  left to that ticket.

---
<!-- redeye:entry ticket=reviewrespond:6 attempt=1 outcome=done -->
## 2026-12-14 00:15 -- reviewrespond/06 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.48. Checked items: "The glossary, ADR-016 and its index row, the README section and", "`npm run toc` has been run and the README contents list includes", "Every command the README shows for `reviewrespond` runs against".

### Agent notes
# 06-reviewrespond-docs notes

Done, all checklist items, one commit. npm test (286) and lint pass.
No test-first: docs only, and the ticket says no tests for docs.

- Changed: docs/GLOSSARY.md, docs/adr/ADR-016-reviewrespond.md (new),
  docs/adr/INDEX.md, README.md, AGENTS.md.
- Also added "Amended by ADR-016" notes to ADR-008 and ADR-011, and to
  their index rows, following the repo's convention for amendments.
  These two files are outside the ticket's "Touches" list.
- Each README `reviewrespond` command was run against the built bin with
  fake harnesses: exit 0 and the stdout paths as shown.
- Ticket 04 was not done here. The README does not say that a failed
  response names the review directory on stderr, because it does not yet.
  If 04 wants that documented, add it to the README section.

---
<!-- redeye:entry ticket=reviewrespond:4 attempt=1 outcome=done -->
## 2026-12-14 00:16 -- reviewrespond/04 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.43. Checked items: "A failing Persona (`failing: '<persona>'`): exit 1, the `codex` fake was never called, no `review.json`.", "Invalid responder answers on every attempt: exit 1; stdout still has the review directory; its `review.json` is intact; a `response_01.failed.log` exists; no `response_*.json`; stderr names the review directory.", "`--out <dir>` puts the review directory where `review --out <dir>` would put it.", "`--code --spec <path>` on a Code Target writes a Review File that records the Spec; `--code` on a Spec path is rejected before any harness runs.".

### Agent notes
# 04-reviewrespond-failures-and-target-flags notes

Done, all checklist items. npm test (291) and lint pass.

- Changed: src/cli/reviewrespond.ts (`respondTo` wraps readReview and
  runResponse, and prefixes a CommandError with the review directory),
  test/reviewrespond.test.ts, AGENTS.md.
- Only the stderr review directory needed new code (test seen failing
  first). The failing Persona, --out, --spec and --code behavior came
  from 03, so those tests passed on first run; each was seen to fail with
  the code temporarily broken.
- "stderr names the review directory": read as the error message itself,
  since the display heading and failed log path already contain it.
- An unexpected (non-CommandError) throw during the response still
  surfaces as a stack trace, as in `respond`, without the added line.
- Not done here: signals during the response, and docs (later tickets).

---
<!-- redeye:entry ticket=reviewrespond:5 attempt=1 outcome=done -->
## 2026-12-14 00:17 -- reviewrespond/05 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.47. Checked items: "Under a pty, with the `codex` fake held, typing `\x03` once the response has started: the review directory's `review.json` and Persona files are kept, there is no `response_*.json`, the cursor came back, and the process exited by SIGINT.", "The same run shows two Progress Displays in sequence, the first finished before the second starts (compare rows with a plain `review` run, not our wording).".

### Agent notes
# 05-reviewrespond-interrupt-during-response notes

Done, both checklist items. Test and AGENTS.md changes only; no source
change was needed, the behaviour came from tickets 01-03.

- test/reviewrespond.test.ts: one pty test covering both items, plus a
  `holdResponder` option on `setup`.
- The test passed on first run, so each half was seen to fail with the
  code broken temporarily: the signal handler removed from progress.ts
  (cursor left hidden), and the review display not finished.
- "Compare rows with a plain review run": the Persona rows and the line
  count of the final paint. Headings differ by elapsed time.
- "Response has started": the codex fake recorded a call and the
  responder model was drawn.
- SIGTERM during the response has no test of its own; the checklist asks
  for \x03, and progress.ts handles both signals in one loop.

---
