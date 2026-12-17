---
name: respond
disable-model-invocation: true
description: >
   Answer a Review Document, our own review or any review feedback, and
   save the answers as response.md. Use when asked to respond to a review.
---

# Respond to a review

1. The user names a Review Document: a markdown file with review
   feedback, or one of our Review Folders under `.scratch/review/`. For a
   Review Folder, read its `README.md`; if there is none, the review is
   incomplete: say so and stop. For a file inside a Review Folder, read
   that file.
2. Read `document-prompt.md` in this folder and follow it. It describes the
   JSON you must produce. Where it says the document is named at the end of
   it, that is the file you read. When the document is one of ours, its
   front matter has a `target`, the path of what was reviewed, relative to
   the folder; read it too.
3. Write the JSON object to a temp file outside the repo, in a folder made
   with `mktemp -d`. The temp file is the only file you write.
4. Save it, from the repo root, passing the model you are running as, and
   optionally the harness and `--effort`:

   ```sh
   npx review save <tmp>/response.json --response <document> -m <model>
   ```

   `<document>` is the path the user named. The command checks the answers
   and writes `response.md`: in the Review Folder when the document is one
   of ours (adding its link to `README.md`), else in
   `.scratch/review/<base name>/`. `-o <folder>` names the folder instead.
   It prints the path.
5. If it reports validation errors, fix the JSON and run it again. If it
   says the folder belongs to something else, run it again with `-o`.
