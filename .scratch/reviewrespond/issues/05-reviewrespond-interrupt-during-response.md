# 05: Ctrl-C during the response keeps the review

**What to build:** on a terminal, Ctrl-C (or SIGTERM) while the
response is running ends the run with the complete review kept, no
Response File written, the cursor restored, and an exit by the signal
(128+n), as in `respond`. During the response, the respond Progress
Display's handler is the one that acts; the review step's own signal
handlers were removed when that step ended (01). Ctrl-C during the
review behaves as in `review`.

The terminal shows the review's Progress Display, left with its
heading when it finishes, followed by the response's.

See `.scratch/reviewrespond/spec.md`, "Signals" and "Progress Display".

**Blocked by:** 03

**Touches:** `test/reviewrespond.test.ts` (pty via `runBinInPty` and
`afterDisplay` in `test/helpers/pty.ts`; the `codex` fake held with
`waitFor`), `src/cli/reviewrespond.ts` and the review run module from
01 only if the test shows a handler left behind.

**Status:** done

- [x] Under a pty, with the `codex` fake held, typing `\x03` once the
      response has started: the review directory's `review.json` and
      Persona files are kept, there is no `response_*.json`, the
      cursor came back, and the process exited by SIGINT.
- [x] The same run shows two Progress Displays in sequence, the first
      finished before the second starts (compare rows with a plain
      `review` run, not our wording).
