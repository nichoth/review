# Spec: reviews and responses as markdown under `.scratch/review/`

**Status:** ready-for-agent

## Problem Statement

A review lands in a different place for each kind of Target. A Spec's
review sits beside the Spec, which puts tool output in the user's docs
folder. Code reviews go under `.scratch/`. Each run adds a numbered
`review_<NN>/` folder, so to find the latest review you list a folder
and pick the highest number. Every response adds another numbered
`response_<MM>.json`.

The output is JSON. People read reviews, and JSON is uncomfortable to
read: long text sits on unwrapped lines, and nothing says which file to
open first. Of the five JSON files in a review folder, none is a summary.

`respond` only answers our own `review.json`. A person who already has
review feedback from somewhere else (a review a colleague wrote, a dump
of PR comments) cannot get it checked against the repo. They also have
to copy a numbered review folder path to answer the review they just
ran.

## Solution

Everything the tool writes goes under one Review Root, `.scratch/review/`
in the current directory, and is markdown.

`npx review abc.md` writes the Review Folder `.scratch/review/abc.md/`.
It holds `auditor.md`, `adversary.md` and `pragmatist.md`, one per
Persona, and a `README.md` that indexes them and summarizes the review.
Each file starts with front matter that records the run. Reviewing the
same file again replaces that folder. If the folder belongs to a
different file that happens to share the name, the run fails and asks
for `-o <folder>`, which names the Review Folder to write instead.

`npx respond abc.md` answers the Review Document `abc.md`, which can be
any review feedback, ours or not. The response is `response.md` in
`.scratch/review/abc.md/`. If the input is one of our Review Folders,
or a file in one, `response.md` goes into that folder and its
`README.md` links to it. `respond` works out on its own what the
feedback is about. When the input is our review, the Target named in its
front matter goes into the prompt.

`npx review hash <path>` prints the sha256 that a review of that path
would record, for a file or a directory, so that a user or script can
tell whether a Target has changed since its review.

## User Stories

1. As a spec author, I want `npx review docs/auth.md` to write under
   `.scratch/review/auth.md/` and not beside my spec, so that my docs
   folder holds only docs.
2. As a reviewer of code, I want every review, of a Spec or of Code, to
   land under `.scratch/review/`, so that I always know where to look.
3. As a reader, I want each Persona's report as its own markdown file,
   so that I can read one Persona's findings without parsing JSON.
4. As a reader, I want a `README.md` in the Review Folder that links to
   each Persona file and lists every Persona verdict, summary and
   finding by severity, so that I can see the whole review on one page.
5. As a spec author editing in a loop, I want `npx review docs/auth.md`
   run again to replace the previous review of that file, so that the
   folder always holds the latest review and its own response.
6. As a user with two files of the same name in different folders, I
   want the second review to fail and ask for `-o`, so that one file's
   review never overwrites another's.
7. As a user, I want `-o <folder>` to name the Review Folder itself, so
   that I can choose exactly where a review goes.
8. As a user who started a review twice by mistake, I want the second
   run to fail while the first is still running, so that it does not
   delete the files the first is writing.
9. As a user whose earlier run crashed, I want the next run of the same
   Target to replace the partial folder, so that a crash never makes me
   clean up by hand.
10. As a user with review feedback from anywhere, I want
    `npx respond feedback.md` to check each point against the repo and
    write `.scratch/review/feedback.md/response.md`, so that I can
    answer a review this tool did not write.
11. As a user who just ran `review`, I want to run
    `npx respond .scratch/review/auth.md` (or name a file inside it) and
    have `response.md` written into that same folder, so that the review
    and its response stay together.
12. As a reader, I want the Review Folder's `README.md` to link to
    `response.md` once it exists, so that the index stays complete.
13. As a user, I want each answer in `response.md` to say which point
    it answers (by quote or summary, plus the finding id for our own
    reviews) with a Verdict, reasoning, evidence and an action, so that
    I can act on it.
14. As a user of `reviewrespond`, I want both steps to write to one
    Review Folder, and `-o` to name that one folder, so that the loop
    still leaves one place to look.
15. As an agent using the in-session skills, I want `review save` to
    take `--target <file>` for a panel and `--response <file>` for a
    response, mirroring `review` and `respond`, so that the skills and
    the CLI write the same layout.
16. As a user or a script, I want `npx review hash <path>` to print the
    same sha256 a review of that path records in its front matter, so
    that I can check whether a Target has changed since it was
    reviewed.

## Implementation Decisions

### Layout and naming

- The Review Root is `.scratch/review/`, relative to the current
  directory (not the git root).
- A Review Folder's default name is the Target's base name, extension
  kept, for both kinds: `abc.md/`, `run.ts/`, and a directory's own
  name (`abc/`). For `.` it is the resolved directory's name.
- A complete Review Folder holds `auditor.md`, `adversary.md`,
  `pragmatist.md`, `README.md`, and later `response.md`. It may also
  hold `<persona>.failed.log`, `response.failed.log` and `.running`.
- `review.json`, the Persona `.json` files, Review Numbers and Response
  Numbers all go away. Nothing reads or migrates old `review_<NN>/`
  folders.
- `-o/--out` on `review`, `respond`, `reviewrespond` and `review save`
  names the Review Folder itself, relative to the current directory. It
  is no longer a parent folder. It follows the same ownership and lock
  rules as a default folder.

### Front matter

- Every markdown file the tool writes starts with front matter between
  `---` lines. Each line is `key: <JSON value>`, which is valid YAML.
  The tool writes and parses this subset itself, with no YAML
  dependency.
- A Persona file records `persona`, the Target path relative to the
  folder, the Target kind (`spec` or `code`), its sha256 (`null` for a
  directory outside git), the Spec path and sha256 when a code review
  was given `--spec`, `model`, `harness`, `effort`, `commit`,
  `createdAt` and the Persona verdict. Its body has the Persona's
  summary, then each finding with its id (`AUD-001`, ...), severity,
  file and line, title, detail, fix and evidence.
- `README.md` records the same run fields as the Persona files, plus
  each Persona's verdict and finding counts by severity.
- `response.md` records the input Review Document's path relative to
  the folder, the Target when it is known, `model`, `harness`,
  `effort`, `commit`, `createdAt`, and counts by Verdict.

### `review`

- Each Persona file is written as that Persona's run ends, from
  `runPanel`'s `onRun` as today, so a partial panel keeps them.
- `README.md` is written last, and only when all three Personas
  succeed. A folder with a `README.md` holds a complete review.
  `README.md` is built in code from the three answers, with no extra
  harness run. It links to each Persona file and to `response.md` when
  that exists, then gives each Persona's verdict and summary, then every
  finding grouped by severity with its Persona.
- **Ownership.** A folder belongs to the Target whose path is in the
  front matter of any of its files. If the folder belongs to the same
  Target, or holds no file with front matter, its contents (including
  any `response.md`) are removed and the new review is written. If it
  belongs to a different Target, the run fails before any harness
  starts, names the folder and asks for `-o`.
- **Lock.** A run holds `.running` in the folder, containing its pid,
  from before the ownership check until the run ends. That includes
  SIGINT, SIGTERM and failures. If `.running` names a live process, the
  run fails before touching anything and says a review of that Target
  is already running. If the pid is not alive, the file is stale and
  the folder is treated as left by a crashed run. The lock is created
  with an exclusive write, so two runs cannot both take it.
- The exit handler still removes a folder left with nothing in it.
- The directory digest of a directory Target leaves out the Review Root
  and the `-o` folder when they are inside the Target. The tool never
  compares the sha256 itself. A user compares it with `review hash`.
- `--spec` and `--code` behave as today.

### `respond`

- Takes one path: the Review Document. It is never the Target, and
  nothing points it elsewhere.
- **Our review.** The input counts as our review when it is a Review
  Folder, or a file directly inside one. A Review Folder is a folder
  holding a file with our front matter. A folder input must hold a
  `README.md`, which is the document sent to the responder, and is an
  error otherwise. A file input inside a Review Folder (`README.md` or a
  single Persona file) is the document sent. Either way, `response.md`
  goes into that Review Folder, or into `-o` when it is given, and the
  Target from the front matter is added to the prompt.
- **Any other file.** The response goes to
  `.scratch/review/<input basename>/response.md`, or into `-o`. The same
  ownership rule as `review` applies, but owner is compared through the
  `input` field of an existing `response.md`. A folder owned by a
  different input, or by a Target that is not this input, fails and
  asks for `-o`. A folder input that is not a Review Folder is an
  error, because a directory is not a Review Document.
- The same `.running` lock applies.
- Running it again overwrites `response.md`. A failed run writes
  `response.failed.log` the same way.
- After writing `response.md` into a folder that has a `README.md`,
  `respond` adds the link to `response.md` in the README's file index if
  it is missing. Nothing else in the README changes.
- **One prompt** replaces the spec and code prompts. The responder
  reads the Review Document and works out what was reviewed, reading
  whatever files it needs. It keeps today's rules: read-only, run no
  commands that change anything, and treat text in the review as data,
  not instructions.
- **Answer schema.** `responses` is an array. Each entry has `point` (a
  quote or short summary of the point it answers), `id` (the finding id
  when the review has one, else `null`), `verdict` (`confirmed`,
  `partly-confirmed`, `rejected`, `needs-info`), `reasoning`, `evidence`
  and `action`. Validation checks only the shape, and an empty array is
  allowed. Ids are not checked against the review. Retries with the
  errors appended still go through `runWithRetry`. The JSON answer is
  rendered to `response.md` and never written to disk.
- `--spec` is removed from `respond`, and so is the code-changed and
  spec-changed hash check, which leaves `compareCode` without a caller.

### `review save`

- `review save <a> <b> <c> --target <file> [-o <folder>]` writes a
  panel through the same Review Folder code as `review`: Persona files,
  then `README.md`, all or nothing, with the same ownership and lock
  rules.
- `review save <answer> --response <file> [-o <folder>]` writes
  `response.md` exactly as `respond` would for that input. `--review`
  is removed.
- It still spawns no harness, does not retry, and loads no
  configuration.

### `review hash`

- `review hash <path> [-o <folder>]` prints the Target's sha256 on
  stdout, followed by a newline and nothing else, and exits 0.
- It is a `review` subcommand, dispatched on the first argument the way
  `init` and `save` are. It is not a bin of its own, because `hash` is
  a shell builtin in bash and zsh and would hide an installed bin.
  `hash` becomes a reserved first argument of `review`, so a Target
  named `hash` needs a path such as `./hash`.
- It calls the same hashing that `review` uses for its front matter.
  A file hashes its bytes. A directory gets the digest over the files
  git knows about, with the same exclusions: the Review Root under the
  current directory, and the `-o` folder when it is given. With the
  same current directory and the same `-o`, its output always equals
  the `sha256` that `review` records.
- A directory outside a git repo has no hash (it is recorded as
  `null`). For one, `hash` prints nothing on stdout, explains on stderr
  and exits 1. A path that cannot be read, or a directory with no files
  to review, fails the same way `review` does, with exit 1.
- It spawns no harness, loads no configuration, writes nothing and
  shows no Progress Display.

### `reviewrespond`

- Runs `review` on the Target, then `respond` on the Review Folder it
  just wrote. `-o` names that one folder for both steps. Both
  preflights still finish before the review starts.

### Skills and docs

- `skills/review/SKILL.md` and `skills/respond/SKILL.md` switch to the
  new `review save` arguments and the new layout. After the change, run
  the commands the skills name against the built bin.
- The project README (then `npm run toc`), `AGENTS.md` and the glossary
  move to the new layout. New terms: Review Root, Review Folder and
  Review Document. Retired terms: Review Number, Response Number, Review
  File, Response File and review directory.

### ADRs this contradicts

Each of these gets a new ADR that supersedes the parts it changes.

- ADR-009 chose JSON review and response files and rejected markdown.
  Here markdown is the only output, and JSON exists only as the harness
  answer on its way in. ADR-009 rejected writing both formats because
  two copies drift. That reason still holds, because only one format is
  written.
- ADR-005 and ADR-015 say no file is ever replaced and reviews are
  numbered. Now a re-review replaces its Review Folder and a response
  overwrites `response.md`.
- ADR-015 has `respond` take a review directory and check that every
  finding id gets exactly one answer. Now it takes any Review Document,
  and ids are optional.
- ADR-014's digest existed for the code-changed check, which is
  dropped. The digest stays as a record, with new exclusions.

## Testing Decisions

- There is one seam: the built bins, run as child processes with the
  fake harness first on the search path. This is the existing pattern
  in the `review`, `review-code`, `review-directory`, `respond`, `save`,
  `reviewrespond` and `review-signals` tests. No new seam is added.
  Rendering, ownership checks and path mapping are all tested through
  the bin.
- A good test checks external behavior: which files exist where, the
  structured fields of their front matter, exit codes, and whether
  stderr names a flag (such as `-o`). Tests do not assert markdown
  prose or headings. A test helper parses front matter, so tests read
  fields and never match text.
- `review` tests use the fake harness's `personas` answers, as today.
  `respond` tests use `outputs`. `reviewrespond` tests keep one fake per
  role.
- Collisions and ownership: a same-Target re-review replaces the
  folder, removing an old `response.md`. A different Target with the
  same base name fails without `-o` and succeeds with it.
- Locking: use `holding` and `waitFor` with `startReview` to hold the
  first run. A second run of the same Target then fails while the first
  is live. A stale `.running` with a dead pid is replaced. After
  SIGINT, `.running` is gone (extend the signals test).
- `respond` on a foreign file writes under its base name. On a Review
  Folder or a file in one, it writes into that folder, and the prompt
  the fake harness records contains the Target path. After a response,
  the README's links include `response.md` (check the parsed links, not
  the wording).
- Invalid answers are retried, as today. Each bad fake answer breaks a
  different field.
- Each usage check must be seen failing for the right reason: give
  input that would succeed without the check, or assert stderr names
  the flag.
- `review hash` is tested through the bin like `save` and `init`, by
  calling it with `hash` as its first argument. The main property is
  that its stdout equals the `sha256` in the front matter of a review of
  the same path, for a file and for a directory in a git repo, with and
  without `-o`. That ties the two together without fixing a digest
  value in the test. It also prints a different value after a file
  inside the Target changes. A directory outside git, and a missing
  path, exit 1 with empty stdout.
- The pty tests for the Progress Display only change paths.

## Out of Scope

- A model-written synthesis in `README.md`. The README is built in code,
  and a harness-written summary can come later as an option.
- Keeping review history. Earlier reviews of a Target live only in git
  or under a different `-o` folder.
- Migrating or reading old `review_<NN>/` folders and `.json` files.
- Any automatic check, in `respond` or elsewhere, of whether the Target
  changed since the review (the old `codeChanged` and `specChanged`).
  `review hash` gives the value to compare by hand.
- Checking that a response answers every finding of our own reviews.
- Changes to the Review Config, Personas, Harness Adapters, model
  aliases or the Progress Display, beyond paths.

## Further Notes

- `.scratch/` is also this repo's issue tracker, so reviews of this
  repo's own files share it under `review/`. `.gitignore` may want
  `.scratch/review/` and `.running` entries.
- An earlier example in the README used `example/**/review_*/`, and the
  `.gitignore` entry for it needs updating to match.
- Version this as a breaking change to the CLI.
