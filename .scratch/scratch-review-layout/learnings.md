<!-- redeye:entry ticket=scratch-review-layout:1 attempt=1 outcome=done -->
## 2026-12-16 15:26 -- scratch-review-layout/01 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.34. Checked items: none.

### Agent notes
# Ticket 01 notes
Docs only, so no test-first (a test of ADR prose would be brittle).
Added ADR-017 (markdown only), ADR-018 (Review Root, replace, ownership,
lock, reviewrespond -o), ADR-019 (respond any document, review save),
ADR-020 (digest, review hash). Added notes to ADR-005/008/009/010/014/015/016
and INDEX.md. No code changes.

---
<!-- redeye:entry ticket=scratch-review-layout:2 attempt=1 outcome=done -->
## 2026-12-16 15:32 -- scratch-review-layout/02 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.62. Checked items: "`respond feedback.md` writes `.scratch/review/feedback.md/response.md` under the cwd, whose front matter `input` resolves to the input file, and prints its path", "`-o <folder>` writes `response.md` into that folder instead", "A second run overwrites `response.md`", "The front matter records `model`, `harness`, `effort`, `commit`, `createdAt` and a count for each Verdict that matches the answers", "An answer with `id: null`, and an answer with an empty `responses` array, are both accepted", "Invalid answers are retried with their errors in the next prompt (each bad fake answer breaks a different field), and a run that stays invalid writes `response.failed.log` and no `response.md`", "The prompt the fake harness records contains the input path", "A folder whose `response.md` has a different `input` fails before any harness starts, exits 1, writes nothing and stderr names `-o`", "A missing input file exits 1 before any harness starts", "Respond on an old review directory still behaves as before".

### Agent notes
Ticket 02: file input to respond writes response.md in .scratch/review/<name>/.
New: src/front-matter.ts, src/review-folder.ts, src/response-markdown.ts,
skills/respond/document-prompt.md, test/respond-document.test.ts,
test/helpers/front-matter.ts. Directory input keeps old path (-o rejected there).
Tests were written together with the code, all 10 pass.
Removed two file-input cases from respond.test.ts 'bad inputs' (a file is now a valid Review Document).

---
<!-- redeye:entry ticket=scratch-review-layout:3 attempt=1 outcome=done -->
## 2026-12-16 15:55 -- scratch-review-layout/03 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $2.07. Checked items: none.

### Agent notes
# Ticket 03 notes

Implemented: Review Folder `.scratch/review/<base name>/` (or `-o`, now the
folder itself, short flag added to review/save/reviewrespond parsers).
Persona `.md` files from `runPanel` onRun, `README.md` last, plus bridge
`review.json` (removed in ticket 08). New: `src/review-markdown.ts`,
`claimFolder`/`releaseFolder`/`digestSkips` in `src/review-folder.ts`,
`test/review-folder.test.ts`, `test/helpers/markdown-links.ts`.
`snapshotDirectory(dir, skip[])` now takes folders to skip. `compareCode`
skips the Review Root and the review folder. Removed numbering helpers in
`src/files.ts`.

Decisions: ownership counts `target` and `input` front matter keys of any
.md file. A folder that holds the Target or cwd is refused (-o . would
empty it). Tests of removed behavior (review numbers, `--out` naming the
Target itself) were deleted or rewritten. Project README not updated (a
later docs ticket); SKILL.md and AGENTS.md updated.

---
<!-- redeye:entry ticket=scratch-review-layout:7 attempt=1 outcome=done -->
## 2026-12-16 16:04 -- scratch-review-layout/07 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.36. Checked items: "For a file, stdout equals the `sha256` in the front matter of a review of the same path", "For a directory in a git repo, stdout equals the recorded `sha256`, without `-o` and with the same `-o`", "After a file inside the Target changes, it prints a different value", "A directory outside git exits 1 with empty stdout", "A missing path exits 1 with empty stdout", "No file or folder is created, and no harness is called".

### Agent notes
# Ticket 07 notes
Implemented `review hash` in src/hash.ts (reuses readTarget), parseHashArgs
in src/args.ts, dispatch in src/cli/review.ts, tests in test/hash.test.ts.
Impl and tests were written together, so no separate red run was seen.
Lint clean, npm test 320/320.

---
<!-- redeye:entry ticket=scratch-review-layout:4 attempt=1 outcome=done -->
## 2026-12-16 16:11 -- scratch-review-layout/04 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.87. Checked items: none.

### Agent notes
# Ticket 04 notes

Implemented: `respond` on a Review Folder or a file directly in one
(`readDocument` in src/respond-run.ts), response.md in that folder or -o,
Target line in prompt and `target` in response front matter, README link
via `addResponseLink` (src/review-markdown.ts). `reviewrespond` uses the
same two functions on the folder. Foreign file in a folder owned by a
Target fails naming -o. Old review_NN dirs (review.json, no .md) keep the
old path.

Decisions: a Review Folder is any dir with a .md whose front matter has
`target`. Tests of the old respond path now strip .md files from folders
that `review` wrote (bridge review.json is otherwise taken as a Review
Folder). No .running lock for respond (not in this ticket).

---
<!-- redeye:entry ticket=scratch-review-layout:5 attempt=1 outcome=done -->
## 2026-12-16 16:15 -- scratch-review-layout/05 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.61. Checked items: none.

### Agent notes
# Ticket 05 notes

review save --response implemented via readDocument + writeDocumentResponse (src/respond-run.ts). Old --review path and its tests removed. --spec with --response still rejected (meaningless); -o allowed. README save section still mentions --review (not in ticket Touches). Skill run against built bin: ok.

---
<!-- redeye:entry ticket=scratch-review-layout:6 attempt=1 outcome=done -->
## 2026-12-16 16:23 -- scratch-review-layout/06 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.45. Checked items: none.

### Agent notes
Ticket 06: review/save already had claimFolder lock. Added lockFolder/holdFolder for respond and save --response, tests in respond-document.test.ts. Full suite passed except my own test bug, fixed.

---
<!-- redeye:entry ticket=scratch-review-layout:8 attempt=1 outcome=done -->
## 2026-12-16 16:27 -- scratch-review-layout/08 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $1.54. Checked items: none.

### Agent notes
# Ticket 08 notes

Removed review.json and the old respond directory path, Review/Response
Numbers, compareCode/codeResponse/specResponse (src/response.ts), the old
Review/Response File types, schemas and validators, `merge`, and the old
respond prompts. `writeReviewFile` became `writeReadme` (no validation, no
JSON). Tests: deleted old-layout-only ones; ported the rest to front matter
(Persona file `auditor.md`) or to a plain `feedback.md` Review Document.
Added tests: old review_NN dir exits 1 before harness; no .json in folders.
Not done: README.md still describes the old layout (not in Touches; the
docs ticket owns it), docs/GLOSSARY.md likewise.

---
<!-- redeye:entry ticket=scratch-review-layout:9 attempt=1 outcome=done -->
## 2026-12-16 16:30 -- scratch-review-layout/09 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.48. Checked items: none.

### Agent notes
# Ticket 09 notes
Docs/config only, so no test-first (per instructions). README rewritten for
Review Root/Folder, -o, respond on any Review Document, save --target/--response,
review hash, reviewrespond one folder; toc regenerated. Glossary: 3 new terms,
5 retired marked. .gitignore: .scratch/review/ and .running replace example/**/review_*/.
package.json respond script -> ./.scratch/review/spec.md. Removed old-layout
example/*.json. AGENTS.md needed no change (only retired-term note remains).
lint clean, npm test 296/296. Spot-checked `review hash` on the built bin; did
not run real-harness commands.

---
