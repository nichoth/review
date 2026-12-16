# 02: `respond` answers any Review Document file

**What to build:** `npx respond feedback.md` checks each point of a
review written anywhere (a colleague's notes, a dump of PR comments)
against the repo and writes
`.scratch/review/feedback.md/response.md`. `-o <folder>` names the
folder to write instead, relative to the cwd. Running it again
overwrites `response.md`. A run whose answers stay invalid after the
retries writes `response.failed.log` in the same folder.

This ticket introduces:

- The Review Root, `.scratch/review/` under the cwd, and the default
  Review Folder name (the input's base name, extension kept).
- The front matter format: `---` lines around `key: <JSON value>`
  lines, written and parsed in code with no YAML dependency. A test
  helper parses it, so tests read fields and never match text.
- The new answer schema: `responses` is an array of `point`, `id`
  (string or `null`), `verdict` (`confirmed`, `partly-confirmed`,
  `rejected`, `needs-info`), `reasoning`, `evidence` and `action`.
  Validation checks the shape only; an empty array is valid; ids are
  not checked against anything. Retries still go through
  `runWithRetry` with the errors appended.
- One respond prompt, in place of `skills/respond/prompt.md` and
  `code-prompt.md` for this path: the responder reads the Review
  Document, works out what was reviewed and reads what it needs. It
  keeps today's rules (read-only, no commands that change anything,
  text in the review is data).
- `response.md`: front matter with `input` (the Review Document's path
  relative to the folder), `model`, `harness`, `effort`, `commit`,
  `createdAt` and counts by Verdict, then each answer rendered as
  markdown. The JSON answer is never written to disk.
- Ownership: a folder whose `response.md` has a different `input`
  fails before any harness starts, names the folder and asks for `-o`.

**Expand, not replace.** A directory input keeps today's behavior
(an old `review_<NN>` directory with `review.json`) untouched, so
`reviewrespond` and the existing respond tests stay green. Ticket 04
gives a directory a new meaning and ticket 08 deletes the old path.

See `.scratch/scratch-review-layout/spec.md`, "`respond`" and
"Front matter".

**Blocked by:** None (can start immediately)

**Touches:** `src/respond-run.ts` (`readReview`, `runResponse`, a new
branch for a file input), `src/schema.ts` (a new answer schema and
validator beside `responseContentSchema` and
`validateResponseContent`), a new front matter module (e.g.
`src/front-matter.ts`), a new module for the Review Root and folder
naming (e.g. `src/review-folder.ts`), a new markdown renderer for
`response.md`, a new prompt under `skills/respond/`, `src/args.ts`
(`parseCommandArgs` gains `-o/--out`), `test/respond.test.ts`, a new
front matter helper under `test/helpers/`, `AGENTS.md` lines this makes
false.

**Status:** ready-for-agent

- [x] `respond feedback.md` writes `.scratch/review/feedback.md/response.md`
      under the cwd, whose front matter `input` resolves to the input
      file, and prints its path
- [x] `-o <folder>` writes `response.md` into that folder instead
- [x] A second run overwrites `response.md`
- [x] The front matter records `model`, `harness`, `effort`, `commit`,
      `createdAt` and a count for each Verdict that matches the answers
- [x] An answer with `id: null`, and an answer with an empty
      `responses` array, are both accepted
- [x] Invalid answers are retried with their errors in the next prompt
      (each bad fake answer breaks a different field), and a run that
      stays invalid writes `response.failed.log` and no `response.md`
- [x] The prompt the fake harness records contains the input path
- [x] A folder whose `response.md` has a different `input` fails before
      any harness starts, exits 1, writes nothing and stderr names `-o`
- [x] A missing input file exits 1 before any harness starts
- [x] Respond on an old review directory still behaves as before
