---
name: respond
disable-model-invocation: true
description: >
   Answer every finding of a spec or code review JSON file and save the verdicts as a
   numbered response JSON file. Use when asked to respond to a review.
---

# Respond to a review

1. Read the review file the user named. A review with a `code` field is
   a code review; any other is a spec review. Read the matching prompt in
   this folder and follow it, with one response for each Finding. It
   describes the JSON you must produce.
    - Spec review: `prompt.md`.
    - Code review: `code-prompt.md`.

   Where the prompt says a path is named at the end of it, use the
   review's `code` and `spec` fields. They are relative to the review
   file's folder. A code review without `spec` has no `Spec file:`.
2. Add a `review` field to that JSON object with the review file's
   path relative to the repo root. Write the object to a temp file,
   for example `/tmp/response-content.json`. The temp file is the only
   file you write.
3. Save it, passing the model you are running as, and optionally the
   harness and `--effort`:

   ```sh
   npx review save /tmp/response-content.json -m <model>
   ```

   Run this from the repo root. The command numbers, validates and
   writes `<review>.response-<m>.json`, and prints its path.
4. If it reports validation errors, fix the JSON and run it again.
