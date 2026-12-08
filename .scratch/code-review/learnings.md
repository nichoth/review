<!-- redeye:entry ticket=code-review:1 attempt=1 outcome=done -->
## 2026-12-08 13:32 -- code-review/01 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.41. Checked items: "The glossary defines Target, Code and Persona, and Spec and Adversarial Review read as the spec's Vocabulary section describes", "`npm test` passes with no test changed: spec review, respond, save, init and retry behaviour are all unchanged", "A harness that exits non-zero still fails the run without a retry, and invalid output is still retried up to 3 attempts".

### Agent notes
# Notes: 01 prefactor glossary and async harness

## Item 1: glossary (done)
- Docs only, so no test (test-first skipped on purpose).
- Added Target, Code, Persona; rewrote Spec and Adversarial Review.
- Widened "spec" to "Target" in Review, Review File, Finding, and also in
  `review`, Review Number, Response, Response File and Reviewer, where the
  meaning now covers both kinds.
- The glossary now leads the code: Code, Persona and `.scratch/` output are
  not implemented yet.

## Item 3: non-zero exit not retried, invalid output retried (done)
- No existing test set `exitCode`, so added `test/harness-exit.test.ts` (new
  file, so no existing test changed). It passes on the old code by design;
  checked it fails when `runWithRetry` is mutated to retry a non-zero exit.
- Retry-up-to-3 was already covered by `test/retry.test.ts`.

## Item 2: async harness loop, npm test passes (done)
- `src/harness/index.ts`: `spawn` replaces `spawnSync`. Kept stdin ignored,
  the 64 MB per-stream cap, and `ok: false` for a harness that cannot start.
- `src/run.ts`, `src/cli/review.ts`, `src/cli/respond.ts`: await the result.
- Read "no test changed" as: no existing test edited.
- Final gate: `npm test` 114/114, lint clean (one pre-existing deprecation
  warning from @stylistic).

## For later tickets
- The fake harness picks its answer with a read-then-write counter file,
  which races under concurrent Persona runs. It needs changing there.

---
<!-- redeye:entry ticket=code-review:2 attempt=1 outcome=done -->
## 2026-12-08 13:38 -- code-review/02 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.83. Checked items: "`review <code file>` writes `./.scratch/<file>.<ext>.review-1.json`", "A second run writes `review-2` and leaves `review-1` alone", "The harness is called three times, once per Persona, each from the", "The Review File has `code`, `codeSha256` equal to the file's hash,", "Findings from the three Personas are merged in Persona order, each", "A Persona that returns invalid output is retried with its own", "When one Persona fails after its retries, the run exits non-zero,", "A file with a `.md`, `.markdown` or `.txt` extension is still", "A path that does not exist fails without calling the harness", "`review init` installs the Persona prompts with the review skill".

### Agent notes
# Notes: 02 review one code file with three Personas

## Implemented
- `src/panel.ts` (new): runs the three Personas concurrently, merges.
- `src/cli/review.ts`: infers Spec or Code, writes Code reviews to
  `./.scratch`.
- `src/files.ts` (`isSpecPath`, `codeStem`), `src/schema.ts` (Persona,
  ReviewFile union, validator).
- `skills/review/personas/`: auditor, adversary, pragmatist, rules, NOTICE.
- Tests: `test/review-code.test.ts` (new file rather than growing
  review.test.ts), `test/init.test.ts`, fake harness.

## Readings and choices
- Prompts and LICENSE were fetched with `gh api` from addyosmani/adverse
  at 4b9eb7b764a9d55ea08dff4f1c960926e0691f2a, because the ticket says to
  copy them.
- Rules shared by all three Personas are in `rules.md`, not repeated.
- Dropped adverse's verdict and its 10-finding cap.
- The `--spec` conformance lane is not in the Auditor prompt (later ticket).
- Extension match ignores case.
- The failed log holds the raw output of the Personas that failed
  validation. A non-zero harness exit writes no log, as for spec review.
- `commit` for Code is HEAD of the repo holding the code file.
- `respond` and `review save` (for responses) reject a code review with a
  clean error. The later respond ticket replaces that guard.
- A directory path fails with "cannot read code" until the directory ticket.

## Changed existing test
- `test/init.test.ts` "./init and ./save" test: extensionless files are now
  Code by the ticket's rule, so it expects `.scratch/`. It still checks the
  words are taken as paths.

## Process
- First test was red before implementation. The later tests were written
  after it, and checked by mutating the code (sequential runs, no
  renumber, partial panel, wrong cwd, no neither-check).
- Commits are grouped by layer, not one per checklist item.

## Not done here
- `skills/review/SKILL.md` still covers Specs only (later ticket).

---
<!-- redeye:entry ticket=code-review:4 attempt=1 outcome=done -->
## 2026-12-08 13:41 -- code-review/04 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.51. Checked items: "`review --code <spec.md>` exits non-zero and the harness is never called", "`review --code <code file>` writes the same kind of Review File as without the flag", "`review <code file> --out reviews` writes `reviews/<name>.review-1.json` under the cwd, creating `reviews`", "`review <spec> --out reviews` writes the spec review into `reviews`, with `spec` as a path relative to that directory", "`respond` on a spec review written with `--out` reads the spec and writes its Response File next to the Review File", "A spec review with no new flags still writes beside its spec with `spec` as the base name".

### Agent notes
# Notes: 04 `--code` and `--out`

## Implemented
- `src/args.ts`: new `parseReviewArgs` (`--code`, `--out`).
  `parseCommandArgs` is unchanged in behaviour, so `respond` and
  `review save` gain no flags.
- `src/cli/review.ts`: `--code` check, output directory, spec stem built
  from the output directory.
- Tests in `test/review.test.ts`, `test/review-code.test.ts` (code file
  cases), `test/respond.test.ts`.
- README, one sentence in the glossary, AGENTS.md.

## Readings and choices
- "Same kind of Review File": identical apart from `createdAt`.
- An `--out` that cannot be created fails cleanly before the harness.
- `src/cli/respond.ts` needed no change. Its test was green on first run;
  checked by mutating the recorded `spec` path (test went red).
- "No new flags" spec review item: already covered by existing tests, no
  new test added.
- `review save --out` is not part of this ticket (later ticket).

## Worth a look (not changed)
- `respond` starts the harness, and reads `commit`, in the Review File's
  directory. With `--out` that is no longer the spec's directory: `commit`
  is null if `--out` is outside the repo, and a harness that limits reads
  to its cwd may not reach the spec. Not verified against a real harness;
  the ticket and spec do not ask for a change.
- `isSpecPath` looks only at the extension, so a directory named `x.md`
  would be taken as a Spec. For the directory ticket.

---
<!-- redeye:entry ticket=code-review:5 attempt=1 outcome=done -->
## 2026-12-08 13:42 -- code-review/05 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.47. Checked items: "`review <code> --spec <file>` writes a Review File with `code`,", "Each of the three harness calls is given the spec path", "`review <spec.md> --spec <file>` exits non-zero without calling the", "`review <code> --spec <missing file>` exits non-zero without", "A code review without `--spec` has no `spec` or `specSha256`".

### Agent notes
# Notes: 05 --spec with a Code Target

## Implemented
All five checklist items.

* `src/args.ts`: `--spec` is opt-in, so `respond` and `save` reject it.
* `src/cli/review.ts`: checks `--spec` before any harness starts or
  `.scratch/` is made; records `spec` and `specSha256`.
* `src/panel.ts`: adds a `Spec:` line to each Persona prompt.
* `skills/review/personas/auditor.md` (conformance lane) and `rules.md`
  (what the `Spec:` line means for all three).
* Tests are in `test/review-code.test.ts`, where code review tests live,
  not `test/review.test.ts` as the ticket's Touches line says.
* README documents the flag.

## Choices
* `--spec` accepts any readable file, whatever its extension.
* `src/schema.ts` needed no change: ticket 02 already typed and validated
  the optional `spec` fields.
* No test for item 5: the existing test "records the code path and hash,
  and no spec fields" covers it.
* No test for the prompt wording (spec's Testing Decisions).
* Directory Targets (the ticket's `src/abc` example) are another ticket.

---
<!-- redeye:entry ticket=code-review:3 attempt=1 outcome=done -->
## 2026-12-08 13:42 -- code-review/03 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.57. Checked items: "`review <dir>` writes `./.scratch/<dir name>.review-1.json` with a `code` field naming the directory", "`review .` names the Review File after the current directory", "An empty directory fails without calling the harness", "Inside a git repo, `codeSha256` is a string that changes when a tracked file under the directory changes, and when an untracked, not-ignored file is added", "Inside a git repo, adding a git-ignored file does not change `codeSha256`", "Outside a git repo, `codeSha256` is `null`", "Reviewing `.` twice in a row, with nothing else changed, gives the same `codeSha256` both times even though the first run wrote a Review File into the Target".

### Agent notes
# Notes: 03 directory Targets

## Implemented
- `src/metadata.ts`: `snapshotDirectory(dir, reviewDir)` returns
  `{ fileCount, sha256 }`; sha256 is null outside git.
- `src/cli/review.ts`: a directory is Code (whatever its extension),
  `commit` is HEAD of the repo holding the directory.
- Naming needed no change: `codeStem` on the resolved path already gives
  the directory name for `./src/abc/` and `.`.
- `test/review-directory.test.ts` (new), README, AGENTS.md.

## Readings and choices
- "Files to review": in git, the same files the digest covers, so a
  wholly git-ignored directory is "no files". Outside git, every file
  except under `.git` and the review directory.
- Deleted tracked files are not counted. Symlinks hash their target
  string. Submodules and nested repos are digested recursively.
- The review directory is only left out when strictly inside the Target.
  If it IS the Target (`review .scratch`, or `--out .` with `review .` in
  a later ticket), writing a review changes the digest. The spec does not
  cover this; the `--out` ticket should decide.
- Ticket 06: `snapshotDirectory(codePath, path.dirname(reviewFile))`.

## Process
- Red first for: directory review, empty directory, git digest.
- `review .` and ignored / non-git / rerun tests passed on first run; the
  last three were checked by mutating `metadata.ts`.
- README and AGENTS.md: docs, no test.

---
<!-- redeye:entry ticket=code-review:7 attempt=1 outcome=done -->
## 2026-12-08 13:50 -- code-review/07 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.66. Checked items: "`review save` with a `code` field writes", "`review save` with `code` and `spec` also records `spec` and", "`review save --out <dir>` writes into that directory, creating it", "A code review Finding with a missing or unknown `persona` is", "Saving a spec review behaves exactly as today", "`review init` installs the updated skill".

### Agent notes
# Notes: 07 `review save` for code reviews, and the review skill

## Implemented
All six checklist items. `npm test` (166 pass) and `npm run lint` clean.

* `src/save.ts`: `saveCodeReview`, `--out`, shared `writeReview`.
* `src/args.ts`: new `parseSaveArgs`. `parseCommandArgs` is now only
  `respond`'s, so its unused model-required overload was removed (one
  line changed in `src/cli/respond.ts`).
* `src/schema.ts`: `PERSONAS` moved here from `panel.ts`;
  `validatePersonas`.
* `skills/review/SKILL.md`, README, AGENTS.md, `test/save.test.ts`.

## Readings and choices
* A `code` field naming a `.md`/`.markdown`/`.txt` file is rejected, as
  `review` would read it as a Spec. A directory is always Code.
* Empty directory is rejected, as in `review`.
* `--out` with a response is an error: Response Files stay beside their
  Review File.
* `save` does not renumber ids or build the summary. The skill tells the
  agent to; duplicate ids are rejected by the existing validator.
* A `persona` on a spec review Finding is still passed through, as before
  ("behaves exactly as today").

## Test-first
* No new test for "spec review behaves as today": existing tests cover it.
* No new test for "`review init` installs the updated skill": docs only,
  and `init` already copies the folder. Checked by hand with `diff -r`.

## For others
* Answering a code review through `review save` still fails with "code
  reviews cannot be answered yet" (`saveResponse`). Not in this ticket;
  likely goes with the `respond` ticket (06).
* An existing install needs `review init --force` to get the new skill.

---
<!-- redeye:entry ticket=code-review:6 attempt=1 outcome=done -->
## 2026-12-08 13:53 -- code-review/06 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.76. Checked items: "`respond` on a code review of a file writes a Response File with", "After the reviewed file changes, `codeChanged` is `true` and a", "For a directory review inside a git repo, changing a file under the", "For a directory review whose `codeSha256` is `null`, `codeChanged`", "A Review File written into the reviewed directory does not make", "A code review with `spec` gives a Response File with `spec` and", "A code review whose Code path no longer exists fails without", "The harness runs from the cwd for a code review; a spec review is".

### Agent notes
# Notes: 06 respond to a code review

## Implemented
All checklist items. `npm test` 161/161, lint clean (one pre-existing
deprecation warning from @stylistic).

- `src/cli/respond.ts`: `readSpec` / `readCode` return what differs
  between the two kinds (prompt, cwd, repo for `commit`, Response File).
- `src/schema.ts`: `ResponseFile` is now a union told apart by `code`.
- `skills/respond/code-prompt.md` (new; `review init` already copies it).
- `test/respond.test.ts`, one test in `test/init.test.ts`, README,
  AGENTS.md.

## Readings and choices
- `commit` for a code review is HEAD of the repo holding the Code, as
  `review` records it. A spec review still uses the Review File's
  directory.
- A code review whose spec is missing fails before the harness, like a
  spec review.
- A directory that was in git at review time and no longer is gives
  `codeChanged: true`, since its digest cannot be matched.
- Spec Response Files keep their key order.

## Process
- Red first for: file review, directory digest, null hash, spec fields.
- Changed file, review inside Target, missing path and cwd tests passed
  on first run; each was checked by mutating `respond.ts`.
- The init prompt test was written after the prompt existed and was not
  mutation checked.
- README and AGENTS.md: docs, no test.
- This notes file was written at the end, not after each item.

## For ticket 08
- `review save` still rejects responses to code reviews (`src/save.ts`).
  The hash comparison lives in `readCode` in `src/cli/respond.ts`; move
  it somewhere shared rather than copying it.
- `skills/respond/SKILL.md` still covers spec reviews only.

---
<!-- redeye:entry ticket=code-review:8 attempt=1 outcome=done -->
## 2026-12-08 13:56 -- code-review/08 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.47. Checked items: "`review save` of a response to a code review writes a Response File with `code` and `codeChanged`, and no `spec` fields when the review had none", "`codeChanged` is `true` after the reviewed code changes, and `null` when the review's `codeSha256` is `null`", "A response to a code review whose Code path is missing is rejected and nothing is written", "Saving a response to a spec review behaves exactly as today".

### Agent notes
# Notes: 08 save response to code review

## Implemented
All checklist items. `npm test` 183/183, lint clean (one pre-existing
@stylistic deprecation warning).

- `src/response.ts` (new): `compareCode` and `codeResponse`, shared by
  `src/cli/respond.ts` and `src/save.ts`.
- `src/save.ts`: `saveResponse` handles both kinds.
- `skills/respond/SKILL.md`, README, AGENTS.md.
- `test/save.test.ts`: 6 new tests.

## Readings and choices
- `commit` for a code response is HEAD of the repo holding the Code, as
  `respond` records it.
- A code review with a spec that is now missing is rejected.
- Saving does not warn on stderr about a changed Target, matching what
  saving a spec response already did.

## Process
- Red first for item 1 (and the with-spec case).
- The changed, null and missing-path tests passed on first run, since the
  shared comparison already covered them. Each was checked by mutation.
- Item 4 (spec unchanged): no new test; existing spec tests pass.
- Skill, README, AGENTS.md: docs, no test.

---
<!-- redeye:entry ticket=code-review:9 attempt=1 outcome=done -->
## 2026-12-08 13:59 -- code-review/09 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.54. Checked items: "Each decision listed above has an ADR, linked from the index", "ADR-005, ADR-009 and ADR-010 note what this feature changed", "The README shows the code review commands from the spec", "`AGENTS.md` describes where the new code and prompts live".

### Agent notes
# Notes: 09 ADRs and docs

## Implemented
All four checklist items.

- New: ADR-012 (Code is a Target), ADR-013 (Personas), ADR-014 (output
  directory and digest). Index updated.
- Amended: ADR-005, ADR-009, ADR-010.
- README: the spec's command block, harness cwd, shared numbering. Most
  of the code review docs were already there from earlier tickets.
- AGENTS.md: code review file names, fake harness `personas`, test files,
  `rules.md` and `PERSONAS`. The async retry loop was already described.
- GLOSSARY.md: checked, no drift, unchanged.

## Process
- Docs only, so no test-first and no new tests.
- `npm test` 183/183; lint clean apart from the existing @stylistic
  deprecation warning.
- The commit for the new ADRs includes all of INDEX.md, so it also holds
  the "amended by" index notes of the next commit.

## Found, not fixed (outside this ticket), recorded in ADR-014
- `snapshotDirectory` does not leave out an output directory inside a
  submodule or nested repo under the Target. Verified with a probe: the
  digest changes after writing into it. `entrySha256` in
  `src/metadata.ts` digests nested repos without the filter.
- An output directory that is the Target itself is not left out either.
- `respond` on a spec review written with `--out` starts the harness in
  the Review File's directory.

## For a human
- ADR-013 says four Persona points from the spec's Further Notes are
  still unconfirmed. Edit that paragraph once they are confirmed.

---
