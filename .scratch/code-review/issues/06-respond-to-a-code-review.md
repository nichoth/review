# 06: `respond` to a code review

**What to build:** `npx respond .scratch/abc.review-1.json` gives a
Verdict on every Finding of a code review.

`respond` reads the Review File and sees `code`. It then uses a second
prompt written for answering code Findings, which lives with the respond
skill so `review init` installs it. A spec review keeps the existing
prompt. `respond` runs once, with one prompt, and does not use Personas.
The prompt names the Review File, the Code path and, when the review has
one, the Spec path.

The Code and Spec paths are resolved from the Review File's directory. A
missing Code path is an error before any harness starts. For a code
review the harness starts in the directory the command runs from.

The Response File, still next to its Review File and named as today,
gains `code` and `codeChanged` for a code review. It has `spec` and
`specChanged` only when the review had a spec. `codeChanged` compares the
current hash of the Target (file hash, or the directory digest from
ticket 03) with `codeSha256`, and is `null` when `codeSha256` is `null`. A
changed Target or spec warns on stderr and the run continues.

Tests may write a code Review File by hand, including one with `spec`, so
this ticket does not depend on ticket 05.

**Blocked by:** 02, 03

**Touches:** `src/cli/respond.ts`, `src/schema.ts` (`ResponseFile`),
`skills/respond/` (new code response prompt), `test/respond.test.ts`

**Status:** done

- [x] `respond` on a code review of a file writes a Response File with
      `code` and `codeChanged: false`, and no `spec` or `specChanged`
- [x] After the reviewed file changes, `codeChanged` is `true` and a
      warning is written to stderr, and the run still succeeds
- [x] For a directory review inside a git repo, changing a file under the
      directory makes `codeChanged` `true`
- [x] For a directory review whose `codeSha256` is `null`, `codeChanged`
      is `null`
- [x] A Review File written into the reviewed directory does not make
      `codeChanged` `true`
- [x] A code review with `spec` gives a Response File with `spec` and
      `specChanged` as well
- [x] A code review whose Code path no longer exists fails without
      calling the harness
- [x] The harness runs from the cwd for a code review; a spec review is
      answered exactly as today
