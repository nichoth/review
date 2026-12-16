# 03: `review` writes a markdown Review Folder

**What to build:** `npx review docs/auth.md` writes the Review Folder
`.scratch/review/auth.md/` under the cwd, not beside the Spec, and a
Code Target lands in the same Review Root (`run.ts/`, a directory's own
name, the resolved name for `.`). `review save --target` writes the same
folder through the same code.

The folder holds `auditor.md`, `adversary.md` and `pragmatist.md`, each
written as that Persona's run ends (from `runPanel`'s `onRun`, as
today), and `README.md`, written last and only when all three succeed.
`README.md` is built in code from the three answers: it links to each
Persona file (and to `response.md` when one exists), gives each
Persona's verdict and summary, then every finding grouped by severity
with its Persona.

Front matter, using the module from ticket 02:

- A Persona file records `persona`, the Target path relative to the
  folder, the Target kind (`spec` or `code`), its `sha256` (`null` for
  a directory outside git), the Spec path and `sha256` when a code
  review had `--spec`, `model`, `harness`, `effort`, `commit`,
  `createdAt` and the Persona verdict. The body has the summary, then
  each finding with its id, severity, file and line, title, detail, fix
  and evidence.
- `README.md` records the same run fields, plus each Persona's verdict
  and finding counts by severity.

`-o <folder>` names the Review Folder itself, relative to the cwd (not
a parent folder), on `review`, `review save --target` and
`reviewrespond`.

Ownership: a folder belongs to the Target named in the front matter of
any of its files. If it is the same Target, or no file has front
matter, its contents (including any `response.md`) are removed and the
new review is written. A different Target fails before any harness
starts, names the folder and asks for `-o`. `review save --target`
applies the same rule and writes all or nothing.

The directory digest leaves out the Review Root under the cwd and the
`-o` folder when they are inside the Target. The exit and signal
handlers still remove a folder left empty.

**Bridge.** `review.json` is still written last, beside `README.md`, so
the old directory path of `respond` (and so `reviewrespond`) keeps
working on the new folder. Ticket 08 removes it. The Persona `.json`
files are not written.

Update `skills/review/SKILL.md` for the new folder and the `-o`
meaning, then run the commands it names against the built bin.

See `.scratch/scratch-review-layout/spec.md`, "Layout and naming",
"Front matter" and "`review`".

**Blocked by:** 02 (front matter module, Review Root naming)

**Touches:** `src/review-directory.ts` (`readTarget`, `writePersonaFile`,
`writeReviewFile`, `Target.folder`), `src/review-run.ts` (`runReview`,
`writeReview`), `src/save.ts` (`savePanel`), `src/files.ts`
(`createReviewDir`, `removeIfEmpty`), `src/metadata.ts`
(`snapshotDirectory` exclusions), the Review Folder module from ticket
02, a new markdown renderer for Persona files and `README.md`,
`skills/review/SKILL.md`, `test/review.test.ts`,
`test/review-code.test.ts`, `test/review-directory.test.ts`,
`test/save.test.ts` (panel half), `test/reviewrespond.test.ts` (paths
only), the pty tests (paths only), `AGENTS.md` lines this makes false.

**Status:** ready-for-agent

- [ ] A Spec review of `docs/auth.md` writes `.scratch/review/auth.md/`
      under the cwd with the three Persona files and `README.md`, and
      nothing beside the Spec
- [ ] A Code review of a file, of a directory and of `.` each lands in
      `.scratch/review/<name>/`
- [ ] Each Persona file's front matter holds its Persona, Target path
      (resolving to the Target), kind, `sha256`, run fields and verdict;
      with `--spec` it also holds the Spec path and `sha256`
- [ ] `README.md`'s front matter holds the run fields, every Persona's
      verdict and finding counts by severity that match the answers,
      and its parsed links include each Persona file
- [ ] When one Persona fails, the others' files are kept and no
      `README.md` is written
- [ ] A second review of the same Target replaces the folder, removing
      an old `response.md`
- [ ] A folder holding no front matter is replaced
- [ ] A different Target with the same base name exits 1 before any
      harness starts, stderr names `-o`, and the folder is unchanged;
      with `-o` it succeeds
- [ ] `-o <folder>` writes the Review Folder at exactly that path
- [ ] A directory Target that contains the Review Root, or the `-o`
      folder, records the same `sha256` before and after a review is
      written into it
- [ ] `review save --target` writes the same files and fields as
      `review`, all or nothing, under the same ownership rule
