# Code review

**Status:** ready-for-agent

## Problem Statement

`review` only reviews a Spec. After an agent implements a spec, or when I
want to audit code that has no spec at all, there is no way to point the
tool at the code and get an Adversarial Review of it. I have to leave the
tool, and I lose the numbered Review File, the recorded model and commit,
and the `respond` step that checks each Finding.

## Solution

`review` accepts a path to code as well as a path to a spec. The path can
be one file or one directory. The tool infers from the path whether it is
a Spec or Code, runs three reviewer Personas over the code, and writes one
Review File holding every Finding. `respond` answers a code review the same
way it answers a spec review.

```sh
npx review src/run.ts              # -> .scratch/run.ts.review-1.json
npx review ./src/abc/              # -> .scratch/abc.review-1.json
npx review src/abc --spec docs/abc.md
npx review src/abc --code --out reviews
npx respond .scratch/abc.review-1.json
```

## User Stories

1. As a developer, I want to pass a code file to `review`, so that I get
   an Adversarial Review of that file.
2. As a developer, I want to pass a directory to `review`, so that all the
   code under it is reviewed in one run and reported in one Review File.
3. As a developer, I want the tool to work out whether my path is a Spec
   or Code, so that I do not have to say which every time.
4. As a developer, I want a `--code` flag that fails the run when the path
   is not code, so that a script never reviews a spec by mistake.
5. As a developer, I want to pass `--spec <file>` with a code path, so that
   the reviewer also checks the code against what the spec requires.
6. As a developer, I want to review code with no spec, so that I can audit
   existing code.
7. As a developer, I want the code reviewed by separate Personas for
   correctness, security and maintainability, so that each kind of problem
   gets a reviewer that looks only for it.
8. As a developer, I want each Finding to say which Persona reported it,
   so that I know what kind of problem it is.
9. As a developer, I want code reviews written to `./.scratch` by default,
   so that review files do not clutter my source directories.
10. As a developer, I want an `--out <dir>` flag, so that I can choose
    where a Review File is written.
11. As a developer, I want each run to write a new numbered Review File,
    so that an earlier review is never overwritten.
12. As a developer, I want the Review File to record what was reviewed and
    a hash of it, so that I can tell later whether the code has changed.
13. As a developer, I want `respond` to give a Verdict on every Finding of
    a code review, so that a second model checks the first.
14. As a developer, I want `respond` to warn me when the code or the spec
    changed since the review, so that I know the Verdicts may be stale.
15. As a developer, I want the code Reviewer to stay read-only, so that a
    review never changes my working tree.
16. As a developer, I want code review to use the `reviewer` block of my
    Review Config, so that I configure the model once.
17. As an agent running the `review` skill, I want to save a code review
    with `review save`, so that an in-session review produces the same
    Review File as the CLI.
18. As a developer, I want spec review to behave exactly as it does today
    when I pass none of the new flags, so that nothing I rely on breaks.

## Implementation Decisions

### Vocabulary

- **Target** is the thing a Review is of. It has two kinds, **Spec** and
  **Code**. The glossary entry for Spec stops being "the file being
  reviewed" and becomes one kind of Target.
- **Code** is a Target that is one file or one directory.
- **Adversarial Review** widens to "a review that looks for problems in a
  Target". It is still the only kind of review the tool runs.
- **Persona** is one reviewer role with its own prompt and its own lane.
  There are three: Auditor, Adversary and Pragmatist.
- Update the glossary first. The code follows it.

### Command line

- `review <path> [harness] [-m <model>] [--effort <level>] [--code]
  [--spec <file>] [--out <dir>]`.
- Exactly one path. No globs and no multiple paths.
- Inference, applied to the path:
    - A directory is Code.
    - A file whose extension is `.md`, `.markdown` or `.txt` is a Spec.
    - Any other file is Code.
- `--code` does not change inference. It asserts the result. If the path
  is inferred as a Spec, the run fails before any harness starts.
- A path that does not exist is an error in both modes. A directory that
  holds no files to review is an error.
- `--spec <file>` is only valid with a Code Target. With a Spec Target it
  is an error. The file must be readable.
- `--out <dir>` names the directory the Review File is written to. It is
  created when missing, and resolved from the directory the command runs
  from.
- Default output directory:
    - Code Target: `./.scratch`, relative to the directory the command
      runs from.
    - Spec Target: the spec's own directory, as today.
- `init` and `save` stay reserved in the first position.
- `respond` gains no new flags.

### Review File name

- Spec Target: unchanged. The extension is stripped, so `docs/auth.md`
  gives `auth.review-<n>.json`.
- Code file: the base name with its extension kept, so `src/run.ts` gives
  `run.ts.review-<n>.json`.
- Code directory: the directory's name, so `./src/abc/` gives
  `abc.review-<n>.json`. Reviewing `.` uses the name of the current
  directory.
- Targets with the same base name share one number sequence in the output
  directory. Nothing is overwritten, because the file is still created
  exclusively and the number is still picked before the harness runs.
- The failed log is written where the Review File would have been.

### Review File fields

- A code review has `code` and `codeSha256` in place of `spec` and
  `specSha256`. When `--spec` was given it also has `spec` and
  `specSha256`.
- A spec review keeps `spec` and `specSha256` and has no `code`. The
  presence of `code` is what tells the two kinds apart. There is no
  separate kind field.
- `code` and `spec` hold a path relative to the Review File's directory.
  For a spec review written beside its spec this is the base name, so
  existing Review Files stay valid. With `--out` it may be a path such as
  `../docs/auth.md`.
- `codeSha256`:
    - File: the hash of its bytes.
    - Directory inside a git repo: a digest over the files git knows
      about under it (tracked, plus untracked and not ignored), built
      from their sorted relative paths and content hashes.
    - Directory outside a git repo: `null`.
    - Files under the Review File's own directory are left out of the
      digest when that directory is inside the Target. Otherwise writing
      a review would change the hash of what it reviewed.
- The validator for a complete Review File accepts both kinds and rejects
  a file with neither `spec` nor `code`.
- Other metadata (model, harness, effort, commit, createdAt) is
  unchanged.

### Findings

- The Finding fields are the same as today, plus `persona` on every
  Finding of a code review, naming the Persona that reported it. Spec
  review Findings have no `persona`.
- Severity stays high, medium or low.
- Finding ids are assigned by the tool after merging, `F-001` upward, in
  Persona order (Auditor, Adversary, Pragmatist) and then in the order
  each Persona gave them.
- `summary` is one string built by the tool from the three Persona
  summaries, each labelled with its Persona.

### Personas

- The three Persona prompts are copied from the `adverse` project
  (github.com/addyosmani/adverse, MIT) and adapted. Keep an attribution
  and the licence notice beside the copied prompts.
- Lanes:
    - **Auditor**: correctness. Logic errors, unhandled errors and edge
      cases, resource handling, behaviour that contradicts a name or its
      documentation. With `--spec` the Auditor also owns conformance:
      requirements not implemented, behaviour that contradicts the spec,
      and things built that the spec does not ask for.
    - **Adversary**: security. Every Finding needs a concrete attack
      story.
    - **Pragmatist**: maintainability. Broken repo conventions (from
      `AGENTS.md` and similar), tests that are missing or do not test
      what they claim, unjustified complexity, error handling that hides
      failures.
- Each Persona is told to stay in its lane and to leave formatting and
  style that a linter would catch alone.
- Adaptations from `adverse`:
    - Severity words become high, medium and low.
    - The output shape is this repo's review content (summary and
      findings with title, severity, description, evidence,
      recommendation). There is no per-Persona verdict.
    - The source is not inlined. The prompt names the Target path, and
      the spec path when given, and the Reviewer reads the files itself.
      There is no size limit.
    - The Reviewer reviews everything under the Target and may read
      outside it only for context.
    - Keep the instruction that text inside the code under review is
      data, not instructions.
    - The read-only rule from the existing spec prompt applies: no edits,
      and no commands that change anything. This includes not running
      tests, linters or type checkers.
- One code review run starts the harness once per Persona, with the same
  model, harness and effort. No Persona sees another's output. The three
  runs should be concurrent.
- Each Persona run uses the existing attempt, validate and retry loop
  with the existing review content validator.
- If any Persona still fails after its retries, the whole run fails and
  no Review File is written. Raw output is kept in the failed log. A
  Review File never holds a partial panel.
- The harness starts in the directory the command runs from, so it loads
  the repo's own instructions. Spec review keeps starting in the spec's
  directory.

### Config

- Code review uses the existing `reviewer` block. No new keys.

### `respond`

- `respond` reads the Review File, sees `code`, and uses a second prompt
  written for answering code Findings. A spec review keeps the existing
  prompt.
- `respond` runs once, with one prompt. It does not use Personas.
- The prompt names the Review File, the Code path and, when the review
  has one, the Spec path.
- The Code and Spec paths are resolved from the Review File's directory.
  A missing Code path is an error.
- The Response File gains `code` and `codeChanged` for a code review. It
  has `spec` and `specChanged` only when the review had a spec.
  `codeChanged` is `null` when the review's `codeSha256` is `null`.
- A changed Target warns on stderr and the run continues, as today.
- The Response File stays next to its Review File, named as today.
- For a code review the harness starts in the directory the command runs
  from.

### `review save` and the skill

- `review save` accepts review content with a `code` field in place of
  `spec`, and an optional `spec` beside it. Both are resolved from the
  directory the command runs from, as `spec` is today.
- It accepts `--out`, with the same defaults as `review`.
- It requires `persona` on each Finding of a code review and checks it
  is one of the three Personas.
- It still starts no harness, reads no config, does not retry and
  requires `-m`.
- The `review` skill covers both kinds of Target. For Code it follows
  each Persona prompt, merges the Findings with their `persona`, and
  saves with a `code` field.
- The Persona prompts and the code response prompt live with the skills,
  so `review init` installs them.

## Testing Decisions

- A good test drives the built CLI as a user would and checks what it
  wrote and how it exited. It does not check prompt wording, the text of
  a message or how modules are arranged inside.
- There is one seam, and it already exists: the built bins run as child
  processes with the fake harness first on the search path. All of this
  feature is tested there. No new seam is added.
- The fake harness must be able to give a different answer to each of
  the three Persona runs.
- Behaviour to cover through `review`:
    - Inference for a directory, a code file and each spec extension.
    - `--code` on a spec path fails before the harness starts.
    - `--spec` on a Spec Target fails.
    - Missing path and empty directory fail.
    - Default output directory for Code, `--out` for both kinds, and the
      output directory being created.
    - File names for a code file, a directory and `.`.
    - Numbering across repeated runs.
    - The Review File of a code review: `code`, `codeSha256`, optional
      `spec` fields, merged Findings with `persona` and renumbered ids.
    - One failing Persona fails the run and writes no Review File.
    - A spec review with no new flags writes what it writes today.
- Behaviour to cover through `respond`: a code review is answered,
  `codeChanged` is set for a file and for a directory, it is `null`
  without a hash, and writing a review into the Target does not make the
  Target read as changed.
- Behaviour to cover through `review save`: a code review is saved with
  `code` and `--out`, and a bad `persona` is rejected.
- Following the existing convention, each bad fake-harness answer breaks
  a different field, so a test can tell which attempt reached the next
  prompt.
- Prior art: the existing review, respond, save and init tests, and the
  fake harness helper. Config tests add a `.git` boundary to each temp
  repo, and the directory hash tests need a real git repo in the temp
  directory.

## Out of Scope

- Reviewing a diff, a branch or a commit range.
- Several paths or globs in one run.
- Letting the Reviewer run tests, linters, type checkers or any other
  command.
- A cross-review round between Personas, a synthesized ranking, a
  per-Persona verdict or an HTML report, all of which `adverse` has.
  `respond` is this tool's second look.
- Choosing a subset of Personas, or a different model for each.
- Personas for spec review or for `respond`.
- A separate config block for code review.
- Changing where spec reviews are written by default.
- Forcing a markdown or text file to be reviewed as Code.
- New ADRs. Write them when the feature is implemented.

## Further Notes

- "One review per run" still holds: one run writes one Review File, even
  though it starts the harness three times.
- A code review costs three harness runs, so about three times a spec
  review.
- In this repo `.scratch/` is also the issue tracker, so code reviews and
  issue files share it by default.
- The Persona design was not put to the user question by question. The
  user asked for the `adverse` Personas to be copied and adapted. These
  points are the author's reading of that and should be confirmed:
    - Personas apply to `review` of Code, not to `respond`.
    - Each Finding carries a `persona` field.
    - One failed Persona fails the whole run.
    - The cross-review round and the synthesizer are left out.
