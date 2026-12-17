<!-- redeye:start -->
## Agent skills

### Issue tracker

Issues are tracked as local markdown files under `.scratch/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default label vocabulary. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout. See `docs/agents/domain.md`.
<!-- redeye:end -->

## Code conventions

* `typescript` is aliased to `@typescript/typescript6` because
  typescript-eslint needs the TS 6 API (TS 7.0 ships none); TS 7 is
  installed as `@typescript/native` and still owns the `tsc` binary.
  Drop the aliases once typescript-eslint supports TS 7.
* The README's contents list is generated: run `npm run toc` after
  changing a heading.
* `npm run lint` uses `eslint.config.js`, copied from
  `template-ts-browser` with only `ignores` changed.
* TypeScript compiled by `tsc` (v7) to ESM in `dist/`; `tsconfig.json`
  must keep `"types": ["node"]`. Relative imports use `.ts` extensions and
  are rewritten on build.
* `npm test` builds, then runs `node --test test/`. Tests are `.ts` files
  run directly by Node's type stripping, so no enums or parameter
  properties in `test/`.
* Tests drive the built bin in `dist/cli/` as a child process, with a
  fake harness from `test/helpers/fake-harness.ts` first on the search
  path. Use `runBin(..., { isolate: true })` to simulate a missing
  harness binary.
* `review` writes the Review Folder `.scratch/review/<base name>/` (or
  `-o <folder>`, which names the folder itself): `<persona>.md` for each
  Persona as its run ends, then `README.md` only when all three succeed
  (`src/review-markdown.ts`, `src/review-directory.ts`). Until ticket 08
  removes the old `respond` path, `review.json` is also written, so the
  old directory path of `respond` and `reviewrespond` keeps working.
  `review save --target` writes the same folder.
* `claimFolder` and `releaseFolder` in `src/review-folder.ts` own a Review
  Folder: an exclusive `.running` lock holding the pid (a dead pid is
  stale), the ownership check by `target` or `input` in any file's front
  matter, and emptying the folder. A folder that holds the Target or the
  cwd is refused, since emptying it would delete what is reviewed. Release
  from the exit handler, from the signal handlers and in `finally`. A
  signal does not emit `exit`, so `review` also handles SIGINT and
  SIGTERM, registered after `createProgress` so that the display's handler
  runs first on a terminal. Tests that list a running folder must ignore
  `.running`.
* A run that only adds to a folder (`respond`, `review save --response`)
  holds the lock with `lockFolder` (via `holdFolder` in
  `src/respond-run.ts`), which empties nothing, and releases it with
  `releaseFolder`. `runDocumentResponse` also releases on exit and on
  SIGINT/SIGTERM. `reviewrespond` works because `runReview` releases
  before the response takes the lock again.
* A Persona file or failed log is written by `runPanel`'s `onRun`, as that
  run ends, so a partial panel keeps them. Settle anything they record
  before the panel starts.
* The attempt / validate / retry loop is `runWithRetry` in `src/run.ts`
  (3 attempts, validation errors appended to the prompt). Commands pass
  their own validator. `review` names a failed log
  `<persona>.failed.log` in its Review Folder.
* `runWithRetry` and `runHarness` are async, so harness runs can overlap.
  `runHarness` never rejects; a harness that cannot start or exits
  non-zero resolves with `ok: false`. Keep its stdin ignored.
* In tests, make each bad fake-harness answer break a different field,
  so a test can tell which attempt's errors reached the next prompt.
* Model alias expansion, Harness inference and `--effort` validation live
  in `src/resolve.ts` (`resolve()`), shared by every command. New
  harnesses add their Effort Ladder and inference prefix there, and an
  adapter in `src/harness/`.
* Harnesses without a schema flag (`pi`) get the schema appended to the
  prompt; their adapter's `parseOutput` accepts bare or fenced JSON. To
  test a missing binary, call `runBin` with `isolate: true` and no
  `pathDirs`.
* A harness that wants the schema as a file (codex) writes a temp file
  in `buildArgs` and removes it on process exit. Use `-c` overrides for
  harness settings that have no flag.
* `respond` on a file (not a directory) answers any Review Document: it
  writes `.scratch/review/<base name>/response.md` (or `-o <folder>`),
  rendered from the JSON answer (`src/response-markdown.ts`) and never
  kept as JSON. Front matter is `src/front-matter.ts`; tests read it with
  `test/helpers/front-matter.ts` (`test/respond-document.test.ts`). The
  prompt is `skills/respond/document-prompt.md`; the schema and
  `validateDocumentResponse` check shape only. Our own review is a Review
  Folder (a folder holding a `.md` with a `target` in its front matter,
  `isReviewFolder`) or a file directly in one: `readDocument` sends its
  `README.md` (or that file), writes `response.md` beside it (or to `-o`),
  adds `Target:` to the prompt, and `addResponseLink` adds the README
  link. `reviewrespond` calls the same two functions on the folder. A
  directory with `review.json` and no markdown still takes the old path
  below until it is removed; tests of that path strip the `.md` files
  that `review` writes (`asOldReview` in `test/respond.test.ts`).
* `respond` on a review directory takes a review directory and reads its `review.json`. Response
  files go beside it: `response_<MM>.json` and
  `response_<MM>.failed.log` (`writeResponse`, `writeResponseFailedLog`
  in `src/files.ts`). `respond` validates the review with
  `validateReviewFile` before any spawn and the answers with
  `validateResponseContent(content, findingIds)`. What differs between a
  spec and a code review is behind `Target` (`readSpec`, `readCode`) in
  `src/respond-run.ts`; the code prompt is
  `skills/respond/code-prompt.md`.
* The preflight and run of `respond` are in `src/respond-run.ts`, under
  the same rules as `src/review-run.ts` below. Settings, resolving the
  responder and reading the review are separate calls:
  `src/cli/respond.ts` reads the review between the first two, which
  decides the error reported when both are wrong.
* A failed `npm run build` still emits `dist/`, so check that it
  succeeded before trusting a `node --test` run on its own.
* `review save` lives in `src/save.ts`; `src/cli/review.ts` dispatches on
  `process.argv[2] === 'save'` before normal parsing. `--target` saves a
  panel and `--response` an answer to a Review Document. It resolves paths
  from the cwd (not the temp file's directory), spawns no harness, and
  does not retry. `--response` calls `readDocument` and
  `writeDocumentResponse` in `src/respond-run.ts`, the same two steps as
  `respond`, so keep them the only writers of `response.md`. Test it with
  `runBin(REVIEW_BIN, ['save', ...])` in `test/save.test.ts`.
* The in-session counterpart of `respond` is `skills/respond/SKILL.md`.
* `review` and `review save` both build the Review Folder through
  `src/review-directory.ts` (Target reading and hashing, Review Folder,
  Persona files, `README.md`, `review.json`). Change fields, naming or hashing there.
  It throws `TargetError`, which each command turns into its own
  failure. The in-session counterpart of `review` is
  `skills/review/SKILL.md`, which leaves ids and the merge to
  `review save`. Skill files have no tests: after changing a command's
  arguments, run the commands the skills name against the built bin.
* `review hash <path> [-o <folder>]` is `src/hash.ts`, dispatched in
  `src/cli/review.ts` like `save`, so `hash` is reserved as a first
  argument. It calls `readTarget`, the same reading and hashing `review`
  uses, so its output equals the recorded `sha256`; keep it that way by
  never hashing anywhere else. Test it in `test/hash.test.ts` by
  comparing with a Persona file's front matter, not a fixed digest.
* `review init` lives in `src/init.ts` and copies `skills/<name>/` (all
  files and nested folders) into `.agents/skills/`, then links
  `.claude/skills/<name>`. Dispatched in `src/cli/review.ts` like `save`.
  Test it in `test/init.test.ts` with `runBin(REVIEW_BIN, ['init'])` in a
  temp dir. Add new skills to `SKILL_NAMES` in `src/init.ts` (five:
  `review`, `respond` and the three Persona Skills).
* Review Config lookup and basic parsing live in `src/config.ts`.
  The same module merges role settings for both CLIs. Exercise config
  through the built CLI and fake harness in `test/review.test.ts` or
  `test/respond.test.ts`; add a `.git` boundary to each temp repo.
  Validation covers both role blocks before CLI settings are merged;
  model aliases and harness/effort resolution remain in `resolve()`.
  `review save` does not load configuration.
* `review init` keeps config defaults and resolved file writing in
  `src/init-config.ts`, separate from the skill installer. CLI tests in
  `test/init.test.ts` run with non-TTY stdin; interactive prompts need a
  separate seam.
* Interactive init prompts live in `src/init-prompts.ts`. They derive
  harness choices from the adapter registry and effort choices from
  `EFFORT_LADDERS`; the shared config writer preserves field order.
* The interactive init regression test uses Python 3 and a pseudo-terminal
  to exercise the built CLI while prompts are pending. Config writes use
  exclusive creation unless `--force` is set.
* A Target is a Spec or Code by extension (`isSpecPath` in
  `src/files.ts`), so an extensionless file is Code. `review` runs once
  per Persona for both kinds (`src/panel.ts`). The prompts are in
  `skills/review/personas/code/` and `personas/spec/`. The code ones are
  adapted from `adverse` (keep `code/NOTICE.md`). The CLI and the `review`
  skill share them, so both compose a prompt as Persona file, `rules.md`,
  then the `Target:` and `Spec:` lines.
* Each Persona prompt starts with a `# Persona: <Name>` line. The fake
  harness picks its scripted answers by that line (`personas` option),
  so keep it. `waitFor` makes a test fail unless the runs overlap.
* `personas` takes a list of answers for each of `auditor`, `adversary`
  and `pragmatist`, with a separate call counter for each. Code review
  tests are in `test/review-code.test.ts` and
  `test/review-directory.test.ts`. A `review` run is three overlapping
  calls, and an answer must name the Persona that was asked, so a `review`
  run needs `personas`; `outputs` (one shared counter) is for `respond`.
  Build answers with `test/helpers/answers.ts`.
* The fake harness's `exitCode` and `stderr` apply to every call; add
  `failing: '<persona>'` to fail only that Persona's calls, and
  `holding: [...]` to make `waitFor` hold only those. To look at a run
  while it is held, or to signal it off a terminal, use `startReview` in
  `test/review-code.test.ts`, which also kills the orphaned harnesses.
* On a loaded machine, starting a bin and its harnesses can take
  several seconds. A deadline that only guards against a hang (`until`,
  the fake harness's `waitFor`) is 30s; a short one fails the suite at
  random. The pty driver's covers a whole run, those waits included, so
  it is 60s.
* `skills/review/personas/rules.md` is appended to every Persona prompt of
  both kinds, and holds the output shape. A sentence that fits only one
  kind belongs in that kind's three prompts. `PERSONAS` in `src/schema.ts` sets the
  merge order.
* A Persona writes a `PersonaAnswer` (`validatePersonaAnswer`,
  `personaAnswerSchema`): no finding ids. `merge` in `src/panel.ts` adds
  the ids and `persona`, copying findings field by field, and
  `validateReviewContent` checks that merged shape for `respond` and
  `review save`. `numbered` gives the findings of a Persona file. A new
  finding field goes in all of these, `rules.md`,
  and both `respond` prompts. Persona names are lowercase in files; the
  labels for people are `LABELS` in `src/panel.ts`.
* `ReviewFile` is a union told apart by `code`. Check `review.code`
  before using `review.spec`.
* A code review may carry a Spec (`--spec`), so `spec` being present does
  not make a Spec review. Test for `code`.
* Each command has its own parser in `src/args.ts`: `parseReviewArgs`,
  `parseSaveArgs`, `parseCommandArgs` (`respond`) and
  `parseReviewRespondArgs`. Add a flag only to the commands that take it. A test for a flag that must fail can
  pass before the flag exists (unknown option), so first see the flag
  accepted somewhere.
* A rejected run also exits 1 and writes nothing when a later step fails,
  so that alone does not test one usage check. Give input that would
  succeed without the check, or assert that stderr names the flags, then
  delete the check to see the test fail.
* The Review Folder may be anywhere (`-o`). Resolve `spec` and `code` from
  the folder, not from the cwd.
* A directory Target goes through `snapshotDirectory(dir, skip)` in
  `src/metadata.ts`, which gives its file count and `sha256`. `skip` is
  `digestSkips(folder)`: the Review Root under the cwd and the `-o` folder,
  each left out when inside the Target. `compareCode` passes the review
  folder. Install the fake harness outside the Target in such tests, or
  its call records change the digest.
* The Review File's directory may be outside the Target's repo. Take the
  harness cwd and `commit` from the Target or Spec path, not from it.
* `runSave` only handles `SaveError`, so wrap anything in `src/save.ts`
  that reads the file system, and turn a `TargetError` into one. Outside git a directory snapshot reads only
  names, so a test for an unreadable file needs a git repo.
* The Progress Display is `src/progress.ts`. `runWithRetry` takes an
  optional Run Reporter and calls its `finish`; the command calls the
  display's `finish` before it writes anything else, so call it ahead of
  any new `fail()`, thrown `CommandError` or output that follows a harness
  run.
* The preflight and run of `review` are in `src/review-run.ts`, so another
  command can call them in its own process; `src/cli/review.ts` is a thin
  wrapper. There, throw `CommandError` (`src/command.ts`) and never call
  `process.exit`. Remove any signal handler the run adds when it ends.
  `test/review-signals.test.ts` counts what is left with a `--import`
  preload on the built bin.
* `test/helpers/pty.ts` runs a built bin under a pseudo-terminal
  (Python 3): `runBinInPty` returns all terminal output, and `onOutput`
  can type input such as `\x03`. `afterDisplay` asserts the cursor came
  back and returns what was printed after. A test of piped output uses
  `runBin`.
* claude runs with `--output-format stream-json --verbose`, so its stdout
  is one JSON event per line and the answer is on the final `result`
  event. Build such stdout in tests with `streamJson` in
  `test/helpers/stream-json.ts`. Hook events can come before the `init`
  event, and the answer also shows up as a `StructuredOutput` tool call.
* An adapter's optional `formatLine` feeds the Progress Display's log,
  and `runHarness` calls it from a stdout handler, so it must never
  throw (look up event-supplied keys with `Object.hasOwn`). It runs off a
  terminal too, so a piped `runBin` test exercises it. In a pty test,
  what follows the last `\x1b[0J` is the final paint.
* `paints` in `test/helpers/pty.ts` splits pty output into repaints, and
  `onOutput`'s third argument resizes the terminal. To check a row's
  status without asserting our wording, compare it with the row from a
  run that reached that status another way.
* `paints` and `afterDisplay` read one Progress Display. For a run with
  two (`reviewrespond`), split the output after the first `CURSOR_SHOW`
  and give `paints` one part at a time.
* ESLint rejects a line break right after the `:` of a parameter's type
  annotation. Name the type instead of wrapping it.
* The run functions that `review`, `respond` and `reviewrespond` share are
  in `src/review-run.ts` and `src/respond-run.ts`. `runReview`'s SIGINT and
  SIGTERM handlers are scoped to the review step, so none is left during a
  response in the same process.
* `reviewrespond` (`src/cli/reviewrespond.ts`) finishes both preflights
  before the review starts, so a new responder check belongs in
  `resolveResponder` or earlier, not in `readReview` or `runResponse`. Its
  tests (`test/reviewrespond.test.ts`) need one fake per role: `claude`
  with `personas` and `codex` with `outputs`, since a single fake with
  `personas` exits 97 on the respond prompt. After a failed response,
  stderr already holds the review directory (display heading, failed log
  path), so test the error from the `reviewrespond:` prefix on.
* The `bin` map is repeated in the root entry of `package-lock.json`;
  change it with `package.json`.
* Persona prompts, `rules.md` and `NOTICE.md` are edited only under
  `skills/review/personas/`. `skills/auditor/`, `skills/adversary/` and
  `skills/pragmatist/` hold committed copies (`code.md`, `spec.md`,
  `rules.md`, `NOTICE.md`) for `skills add`, which reads only a skill's own
  folder. After any edit there, run `npm run personas` and commit the
  copies; `test/persona-skills.test.ts` fails on drift. Never edit a copy.
