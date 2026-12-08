---
name: review
disable-model-invocation: true
description: >
   Run an Adversarial Review of a spec file or of code and save the
   findings as a numbered review JSON file. Use when asked to review a
   spec, a source file or a directory of code.
---

# Review a spec or code

The Target is the one path the user named. A directory is Code. A `.md`,
`.markdown` or `.txt` file is a Spec. Any other file is Code. Follow the
section for its kind.

Do not edit the Target or any other file in the repo. The only file you
write is the temp file, outside the repo.

## Review a spec

1. Read `prompt.md` in this folder and follow it to review the spec.
   It describes the JSON you must produce.
2. Add a `spec` field to that JSON object with the spec's path
   relative to the repo root. Write the object to a temp file, for
   example `/tmp/review-content.json`.
3. [Save it](#save-the-review).

## Review code

Code is reviewed by three Personas: Auditor, Adversary and Pragmatist.

1. Read `personas/rules.md` in this folder. It applies to every Persona.
2. For each of `personas/auditor.md`, `personas/adversary.md` and
   `personas/pragmatist.md`, in that order, read the file and review the
   Target as that Persona. Where the rules say the Target path is at the
   end of the prompt, use the path the user named. If the user also gave
   a spec to check the code against, that is the `Spec:` path.
3. Finish each Persona's JSON before starting the next. Stay in that
   Persona's lane, and do not drop or reword a finding because of what
   another Persona reported. Keep the JSON to merge instead of replying
   with it.
4. Merge the three into one object:

   ```json
   {
     "code": "src/abc",
     "spec": "docs/abc.md",
     "summary": "Auditor: ...\n\nAdversary: ...\n\nPragmatist: ...",
     "findings": [{
       "id": "F-001",
       "persona": "Auditor",
       "title": "short title",
       "severity": "high|medium|low",
       "description": "what is wrong and why it matters",
       "evidence": ["path:line"],
       "recommendation": "what to change"
     }]
   }
   ```

   * `code` is the Target's path relative to the repo root.
   * `spec` is the spec's path relative to the repo root. Leave the field
     out when the user gave no spec.
   * `summary` holds the three summaries, each labelled with its Persona.
   * `findings` holds all of them in Persona order, each with the
     `persona` that reported it. Number the ids again from `F-001`, so
     that they are unique.
5. Write the object to a temp file, for example
   `/tmp/review-content.json`, and [save it](#save-the-review).

## Save the review

Pass the model you are running as, and optionally the harness and
`--effort`:

```sh
npx review save /tmp/review-content.json -m <model>
```

Run this from the repo root. The command validates, numbers and writes the
review, and prints its path. A spec review goes next to the spec as
`<spec>.review-<n>.json`. A code review goes to
`.scratch/<name>.review-<n>.json`. Add `--out <dir>` if the user asked for
another directory.

If it reports validation errors, fix the JSON and run it again.
