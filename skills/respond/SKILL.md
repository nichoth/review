---
name: respond
disable-model-invocation: true
description: >
   Answer every finding of a review JSON file and save the verdicts as a
   numbered response JSON file. Use when asked to respond to a review.
---

# Respond to a review

1. Read `prompt.md` in this folder and follow it to answer the review
   file the user named, with one response for each Finding. It
   describes the JSON you must produce.
2. Add a `review` field to that JSON object with the review file's
   path relative to the repo root. Write the object to a temp file,
   for example `/tmp/response-content.json`. Do not edit the spec or any other
   file.
3. Save it, passing the model you are running as, and optionally the
   harness and `--effort`:

   ```sh
   npx review save /tmp/response-content.json -m <model>
   ```

   Run this from the repo root. The command numbers, validates and
   writes `<review>.response-<m>.json`, and prints its path.
4. If it reports validation errors, fix the JSON and run it again.
