<!-- redeye:review from=729ce05a175b24cbe403a2ac2543938a9a7884eb to=14b72d0ec422919a73e57062587c70e414979502 status=fixed -->
## 2026-12-14 00:28 -- review 729ce05..14b72d0 -- 1 of 2 fixed
- [ ] test/respond-run.test.ts imports dist modules directly, against the spec's "One seam: the built bin as a child process" and the AGENTS.md testing convention
    test/respond-run.test.ts:4-10 imports `CommandError`, `readReview`, `resolveResponder` and `responderSettings` from `../dist/*.js` and rewrites `process.env.PATH` of the test process. A refactor that keeps all command behavior (renaming or merging these functions) fails the suite. The behavior to keep is that a bad responder model or effort in `.review.json` stops `reviewrespond` before the `claude` fake is called, which test/reviewrespond.test.ts does not cover (only the missing binary, at line 179); add those cases there and drop this file
- [x] The glossary's Progress Display entry still names only `review` and `respond`
    docs/GLOSSARY.md:44 "The live status `review` and `respond` draw on stderr"; `reviewrespond` (added at line 23) draws two of these displays in turn, so the entry is out of date

### Fix
- attempts: 1 of 4
- effort: medium
- agent exit code: 0
- result: merged

# Notes

1. Finding 1 done: added bad model/effort cases to test/reviewrespond.test.ts, removed test/respond-run.test.ts. Red shown by temporarily moving resolveResponder after runReview. Unreadable review.json stays covered by test/respond.test.ts.
2. Finding 2 done: docs/GLOSSARY.md Progress Display entry. No test, since global instructions forbid doc tests. npm run lint clean, npm test 291/291. No AGENTS.md learnings added: the built-bin seam is already documented.
---
