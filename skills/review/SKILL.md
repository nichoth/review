---
name: review
disable-model-invocation: true
description: >
   Run an Adversarial Review of a spec file and save the findings as a
   numbered review JSON file. Use when asked to review a spec.
---

# Review a spec

1. Read `prompt.md` in this folder and follow it to review the spec
   the user named. It describes the JSON you must produce.
2. Add a `spec` field to that JSON object with the spec's path
   relative to the repo root. Write the object to a temp file, for
   example `/tmp/review-content.json`. Do not edit the spec or any other file.
3. Save it, passing the model you are running as, and optionally the
   harness and `--effort`:

   ```sh
   npx review save /tmp/review-content.json -m <model>
   ```

   Run this from the repo root. The command numbers, validates and
   writes `<spec>.review-<n>.json`, and prints its path.
4. If it reports validation errors, fix the JSON and run it again.
