# 04: `--code` and `--out`

**What to build:** Two `review` flags.

`--code` does not change inference; it asserts it. When the path is
inferred as a Spec, the run fails before any harness starts. With a Code
Target it changes nothing.

`--out <dir>` names the directory the Review File (and any failed log) is
written to, for both Target kinds. It is resolved from the directory the
command runs from and created when missing. Without it, Code goes to
`./.scratch` and a Spec goes to its own directory, as today.

`code` and `spec` in the Review File hold a path relative to the Review
File's directory. For a spec review written beside its spec this is still
the base name, so existing Review Files stay valid. With `--out` it may be
a path such as `../docs/auth.md`, and `respond` must still find the spec.

`init` and `save` stay reserved in the first position.

**Blocked by:** 02

**Touches:** `src/args.ts` (`parseCommandArgs` or a review-specific
parser; `respond` gains no flags), `src/cli/review.ts`,
`test/review.test.ts`, `test/respond.test.ts`

**Status:** done

- [x] `review --code <spec.md>` exits non-zero and the harness is never
      called
- [x] `review --code <code file>` writes the same kind of Review File as
      without the flag
- [x] `review <code file> --out reviews` writes `reviews/<name>.review-1.json`
      under the cwd, creating `reviews`
- [x] `review <spec> --out reviews` writes the spec review into
      `reviews`, with `spec` as a path relative to that directory
- [x] `respond` on a spec review written with `--out` reads the spec and
      writes its Response File next to the Review File
- [x] A spec review with no new flags still writes beside its spec with
      `spec` as the base name
