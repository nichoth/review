---
name: review
disable-model-invocation: true
description: >
   Run an Adversarial Review of a spec file or of code and save the
   findings in a numbered review directory. Use when asked to review a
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

For Code checked against a spec, add `--spec <spec path>`. Add `--out <dir>`
if the user asked for another directory, and `--effort <level>` if you know
the effort the Personas ran at. The harness is inferred from the model; you
may also name it, after the three files.

The command checks all three answers and prints the path of the review
directory it wrote. It holds `auditor.json`, `adversary.json`,
`pragmatist.json` and the merged `review.json`. For a Spec such as
`docs/auth.md` it is `docs/auth/review_<NN>/`. For Code such as
`src/run.ts` it is `.scratch/run.ts/review_<NN>/`.

If it reports validation errors, nothing was saved. Fix the shape of the
JSON in the files it names, or run those Personas again, then run the
command again. Do not change what a Persona concluded.

Tell the user the path of the review directory.
