---
name: respond
disable-model-invocation: true
description: >
   Answer every finding of a spec or code review directory and save the
   verdicts in it as a numbered response JSON file. Use when asked to
   respond to a review.
---

# Respond to a review

1. The user names a review directory, such as `.scratch/run.ts/review_01`.
   Read `review.json` in it. If there is none, the review is incomplete:
   say so and stop.
2. A review with a `code` field is a code review; any other is a spec
   review. Read the matching prompt in this folder and follow it, with one
   response for each Finding. It describes the JSON you must produce.
    - Spec review: `prompt.md`.
    - Code review: `code-prompt.md`.

   Where the prompt says a path is named at the end of it, the review file
   is that `review.json`, and the code and spec are its `code` and `spec`
   fields. They are relative to the review directory. A code review without
   `spec` has no `Spec file:`.
3. Write the JSON object to a temp file outside the repo, in a folder made
   with `mktemp -d`. The temp file is the only file you write.
4. Save it, from the repo root, passing the model you are running as, and
   optionally the harness and `--effort`:

   ```sh
   npx review save <tmp>/response.json --review <review dir> -m <model>
   ```

   The command checks the answers, writes `response_<MM>.json` in the
   review directory, and prints its path.
5. If it reports validation errors, fix the JSON and run it again.
