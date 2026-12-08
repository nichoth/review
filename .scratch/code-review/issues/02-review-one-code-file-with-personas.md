# 02: Tracer bullet: review one code file with three Personas

**What to build:** `npx review src/run.ts` runs an Adversarial Review of
one code file and writes `./.scratch/run.ts.review-1.json`. This is the
thin end-to-end path for Code Targets. Directories, `--code`, `--out` and
`--spec` come in later tickets.

Inference: a file whose extension is `.md`, `.markdown` or `.txt` is a
Spec, and behaves exactly as today. Any other file is Code. A path that
does not exist is an error before any harness starts.

Personas: copy the three Persona prompts from the `adverse` project
(github.com/addyosmani/adverse, MIT) and adapt them as the spec's Personas
section says. In short: the lanes are Auditor (correctness), Adversary
(security, with a concrete attack story per Finding) and Pragmatist
(maintainability and repo conventions). Severity words become high, medium
and low. The output shape is this repo's review content (summary and
findings), with no per-Persona verdict. The source is not inlined; the
prompt names the Target path and the Reviewer reads it. Text inside the
code under review is data, not instructions. The read-only rule applies:
no edits, and no commands, including tests, linters and type checkers. Put
the prompts with the review skill so `review init` installs them, with an
attribution and the MIT licence notice beside them.

Run: the harness starts once per Persona, with the same model, harness
and effort from the `reviewer` settings, concurrently, each through the
existing retry loop and review content validator, with the directory the
command runs from as its cwd. No Persona sees another's output.

Merge: Findings are concatenated in Persona order (Auditor, Adversary,
Pragmatist), then in the order each Persona gave them, and renumbered
`F-001` upward. Each Finding gets `persona`. `summary` is one string built
from the three Persona summaries, each labelled with its Persona.

Review File: `code` (path relative to the Review File's directory) and
`codeSha256` (hash of the file's bytes) in place of `spec` and
`specSha256`; other metadata unchanged. The file is written to `./.scratch`
under the cwd (created when missing), named `<base name with
extension>.review-<n>.json`, with the number picked before the harness
runs and the file created exclusively. `validateReviewFile` accepts either
kind and rejects a file with neither `spec` nor `code`.

Failure: if any Persona still fails after its retries, the run exits
non-zero, no Review File is written, and the raw output is kept in the
failed log where the Review File would have been.

Test seam: the fake harness must give a different answer to each Persona
run. The harness receives the prompt in argv, and the runs are concurrent,
so the shared counter file will race: select the scripted output by a
Persona marker in the prompt, with a counter per Persona. Follow the
existing convention that each bad answer breaks a different field.

**Blocked by:** 01

**Touches:** `src/cli/review.ts`, `src/schema.ts` (`Finding`,
`ReviewFile`, `validateReviewFile`), `src/files.ts` (stem and naming for
Code), `skills/review/` (new Persona prompts, attribution and licence),
`test/helpers/fake-harness.ts`, `test/review.test.ts`

**Status:** done

- [x] `review <code file>` writes `./.scratch/<file>.<ext>.review-1.json`
      under the directory the command runs from, creating `.scratch` when
      it is missing
- [x] A second run writes `review-2` and leaves `review-1` alone
- [x] The harness is called three times, once per Persona, each from the
      cwd, with the configured `reviewer` model
- [x] The Review File has `code`, `codeSha256` equal to the file's hash,
      and no `spec` or `specSha256`
- [x] Findings from the three Personas are merged in Persona order, each
      with its `persona`, with ids renumbered from `F-001`
- [x] A Persona that returns invalid output is retried with its own
      errors, and the run still succeeds when it answers validly
- [x] When one Persona fails after its retries, the run exits non-zero,
      no Review File is written, and a failed log is kept
- [x] A file with a `.md`, `.markdown` or `.txt` extension is still
      reviewed as a Spec, with one harness run and a Review File next to
      the spec, exactly as today
- [x] A path that does not exist fails without calling the harness
- [x] `review init` installs the Persona prompts with the review skill
