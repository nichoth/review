---
name: review
disable-model-invocation: true
description: >
   Run an Adversarial Review of a spec file or of code and save the
   findings in a Review Folder under `.scratch/review/`. Use when asked to review a
   spec, a source file or a directory of code.
---

# Review a spec or code

The Target is the one path the user named. A directory is Code. A `.md`,
`.markdown` or `.txt` file is a Spec. Any other file is Code. `<kind>`
below is `spec` for a Spec and `code` for Code. For Code, the user may also
give a spec to check the code against.

Do not edit the Target or any other file in the repo. You write only temp
files, outside the repo, and `review save` writes the review.

## Review with three Personas

A Spec and Code are both reviewed by three Personas: Auditor, Adversary and
Pragmatist. Each one reviews on its own, without seeing what the others
found.

1. Read `personas/rules.md` in this folder. It applies to every Persona and
   describes the JSON each one produces.
2. Read `personas/<kind>/auditor.md`, `personas/<kind>/adversary.md` and
   `personas/<kind>/pragmatist.md`.
3. Make a temp folder outside the repo with `mktemp -d`. It will hold
   `auditor.json`, `adversary.json` and `pragmatist.json`.
4. Run the three Personas, in one of the two ways below.

### With subagents

If you can start subagents, start three, one for each Persona, all at once
so that they run in parallel. Do not review the Target yourself.

The prompt of each subagent is, in this order:

1. the full text of its Persona file
2. the full text of `personas/rules.md`
3. the line `Target: <path>`
4. the line `Spec: <path>`, only when the user gave a spec for Code

Add nothing about the Target or about the other Personas. Each subagent
runs on the model of this session, unless the user asks for another one.
It is read-only and replies with the JSON object only. Write each reply to
that Persona's temp file yourself, unchanged apart from removing a code
fence around it.

### Without subagents

Review the Target yourself as one Persona at a time: Auditor, then
Adversary, then Pragmatist. Where the rules say the Target path is at the
end of the prompt, use the path the user named. A spec given for Code is the
`Spec:` path.

Finish each Persona and write its temp file before starting the next. Stay
in that Persona's lane, and do not add, drop or reword a finding because of
what another Persona reported.

### Check the answers

If a Persona's reply is not valid JSON, run that Persona again before
saving.

## Save the review

Run this from the repo root, with the three temp files, the Target's path
and the model the Personas ran on:

```sh
npx review save <tmp>/auditor.json <tmp>/adversary.json \
    <tmp>/pragmatist.json --target <path> -m <model>
```

For Code checked against a spec, add `--spec <spec path>`. Add `-o <folder>`
if the user asked for another folder: it names the Review Folder itself, not
a parent. Add `--effort <level>` if you know the effort the Personas ran at.
The harness is inferred from the model; you may also name it, after the three
files.

The command checks all three answers and prints the path of the Review
Folder it wrote. By default that is `.scratch/review/<name>/` under the
current directory, where `<name>` is the Target's base name with its
extension: `.scratch/review/auth.md/` for `docs/auth.md`,
`.scratch/review/run.ts/` for `src/run.ts`. It holds `auditor.md`,
`adversary.md` and `pragmatist.md`, and a `README.md` that links to them and
summarizes the review. Open `README.md` first. Saving the same Target again
replaces the folder.

If it reports validation errors, nothing was saved. Fix the shape of the
JSON in the files it names, or run those Personas again, then run the
command again. Do not change what a Persona concluded.

If it says the folder belongs to a different Target, run it again with
`-o <folder>`. If it says a review of that Target is already running, wait
for that run to end.

Tell the user the path of the Review Folder.
