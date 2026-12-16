# 08: Remove the numbered layout and JSON outputs

**What to build:** The contract step of the expand-contract sequence.
After tickets 03 to 05 nothing produces or needs the old layout, so it
goes:

- `review` and `review save --target` stop writing `review.json`.
- `respond` drops its old directory path: an old `review_<NN>`
  directory is now a folder that is not a Review Folder, so it is an
  error like any other.
- Review Numbers and Response Numbers go: `createReviewDir`,
  `REVIEW_DIR_NAME`, `nextResponseNumber`, `writeResponse`,
  `writeResponseFailedLog` and the review-directory exclusion in the
  digest.
- `compareCode`, `codeResponse`, `specResponse` and the code-changed
  and spec-changed warnings go.
- The Review File and Response File types, schemas and validators
  (`ReviewFile`, `ResponseFile`, `validateReviewFile`, the old
  `validateResponseContent` and `responseContentSchema`) go, along with
  `merge` if nothing renders from it.
- The old `skills/respond/prompt.md` and `code-prompt.md` go once
  nothing names them.
- Tests that exercised only the old layout are deleted, not ported.

Nothing reads or migrates old `review_<NN>` folders.

**Blocked by:** 04, 05

**Touches:** `src/files.ts`, `src/response.ts`, `src/schema.ts`,
`src/panel.ts` (`merge`), `src/metadata.ts`, `src/review-directory.ts`
(`writeReviewFile`), `src/respond-run.ts` (old `Target`, `readSpec`,
`readCode`, `checkSpec`), `src/save.ts`, `skills/respond/prompt.md`,
`skills/respond/code-prompt.md`, `src/init.ts` if it copies them,
`test/respond.test.ts`, `test/save.test.ts`,
`test/review-directory.test.ts`, `AGENTS.md` lines this makes false.

**Status:** ready-for-agent

- [ ] A review folder holds no `.json` file after `review`, `review
      save`, `respond` or `reviewrespond`
- [ ] `respond` on an old `review_<NN>` directory with a `review.json`
      exits 1 before any harness starts
- [ ] `npm run build`, `npm run lint` and `npm test` pass, and no source
      file refers to `review.json`, `review_` numbering or
      `response_<MM>`
