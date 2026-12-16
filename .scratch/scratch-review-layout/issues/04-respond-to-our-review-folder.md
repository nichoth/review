# 04: `respond` answers our own Review Folder, and `reviewrespond` uses one folder

**What to build:** A user who just ran `review` can run
`npx respond .scratch/review/auth.md`, or name a file inside it, and
get `response.md` in that same folder.

- The input counts as our review when it is a Review Folder (a folder
  holding a file with our front matter) or a file directly inside one.
  A folder input must hold `README.md`, which is the document sent; a
  folder without one is an error. A file input inside a Review Folder
  (`README.md` or one Persona file) is the document sent.
- `response.md` goes into that Review Folder, or into `-o` when given.
  The Target from the front matter is added to the prompt, and
  `response.md`'s front matter records it.
- After writing `response.md` into a folder with a `README.md`, the
  README's file index gains a link to `response.md` if it is missing.
  Nothing else in the README changes.
- For any other input (ticket 02), a folder owned by a Target that is
  not this input fails and asks for `-o`. A folder input that is not a
  Review Folder is an error, except an old `review_<NN>` directory,
  which keeps its old behavior until ticket 08.

`reviewrespond` runs `review`, then `respond` on the Review Folder it
just wrote, so both steps write one folder and `-o` names it. Both
preflights still finish before the review starts.

See `.scratch/scratch-review-layout/spec.md`, "`respond`" (Our review)
and "`reviewrespond`".

**Blocked by:** 03

**Touches:** `src/respond-run.ts` (`readReview`, `runResponse`),
`src/cli/reviewrespond.ts` (`respondTo`, `main`), the Review Folder and
front matter modules from tickets 02 and 03, the `README.md` renderer
(link insertion), `src/args.ts` (`parseReviewRespondArgs`),
`test/respond.test.ts`, `test/reviewrespond.test.ts`, `AGENTS.md` lines
this makes false.

**Status:** ready-for-agent

- [ ] `respond` on a Review Folder writes `response.md` into it, and the
      prompt the fake harness records contains the Target path and the
      folder's `README.md`
- [ ] `respond` on a Persona file inside a Review Folder writes
      `response.md` into that folder, and the prompt contains that file
- [ ] `respond` on a Review Folder with no `README.md` exits 1 before
      any harness starts
- [ ] After a response, the parsed links of the folder's `README.md`
      include `response.md`, and its other links and front matter are
      unchanged; a second response does not add a second link
- [ ] `-o` puts `response.md` in the named folder instead
- [ ] A foreign file whose default folder is owned by a Target exits 1
      before any harness starts and stderr names `-o`
- [ ] A directory that is not a Review Folder is an error
- [ ] `reviewrespond` leaves the Persona files, `README.md` and
      `response.md` in one Review Folder, and with `-o` in that folder
