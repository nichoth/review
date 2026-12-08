# 05: `--spec` with a Code Target

**What to build:** `npx review src/abc --spec docs/abc.md` reviews code
against what a spec requires.

The spec path is named in each Persona prompt alongside the Target path.
With a spec, the Auditor also owns conformance: requirements not
implemented, behaviour that contradicts the spec, and things built that
the spec does not ask for. The other Personas keep their lanes.

The Review File gains `spec` (relative to the Review File's directory)
and `specSha256` beside `code` and `codeSha256`. It is still a code
review, because `code` is present.

`--spec` with a Spec Target is an error. The `--spec` file must be
readable. Both checks fail before any harness starts.

**Blocked by:** 02

**Touches:** `src/args.ts`, `src/cli/review.ts`, the Persona prompts in
`skills/review/` (Auditor conformance lane), `src/schema.ts`
(`ReviewFile`, `validateReviewFile`), `test/review.test.ts`

**Status:** done

- [x] `review <code> --spec <file>` writes a Review File with `code`,
      `codeSha256`, `spec` and `specSha256`, where `specSha256` is the
      spec's hash
- [x] Each of the three harness calls is given the spec path
- [x] `review <spec.md> --spec <file>` exits non-zero without calling the
      harness
- [x] `review <code> --spec <missing file>` exits non-zero without
      calling the harness
- [x] A code review without `--spec` has no `spec` or `specSha256`
