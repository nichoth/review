---
name: adversary
disable-model-invocation: true
description: >
   Review a spec file or code through the Adversary lane alone. Its lens is security, what an attacker can do. Use when
   the user asks for the Adversary's review of a path, optionally with a spec to
   check code against.
---

# Review through the Adversary lane

The Target is the first path the user named. For Code, a second path is an
optional Spec to check the code against. If there is no Target, ask the user
for one and do nothing else.

A directory is Code. A `.md`, `.markdown` or `.txt` file is a Spec. Any
other file is Code. `<kind>` below is `spec` for a Spec and `code` for
Code.

Do not edit the Target or any other file in the repo. You write only a temp
file, outside the repo. Do the review yourself, in this session. Do not
start a subagent or a harness.

## Review

1. Read `<kind>.md` in this folder. It is the Adversary prompt for that kind.
2. Read `rules.md` in this folder. It describes the JSON a Persona
   produces.
3. Follow the prompt and then the rules, with the Target path where the
   rules say it is given at the end. For Code with a Spec, the Spec path is
   the `Spec:` path.
4. Stay in the Adversary lane. Do not cover what the other two Personas would.

## Show the findings

Form the Persona Answer that `rules.md` asks for, and write it to a temp
file made with `mktemp -d`, outside the repo. Do not print the JSON.

Show the same content in the conversation as markdown: the verdict and the
summary, then each finding, most severe first, with its severity, file and
line, title, detail, fix and evidence. If there are no findings, say what
was checked.

## Offer to save

Run this from the repo root, with the temp file, the Target's path and the
model you ran on:

```sh
npx review save <tmp>/adversary.json --target <path> -m <model> --dry-run
```

For Code checked against a Spec, add `--spec <spec path>`. Add
`--effort <level>` if you know the effort you ran at. The command checks
the answer and prints the path it would write, by default
`.scratch/review/<name>/adversary.md`, or `adversary-2.md` and so on if that name is
taken. It writes nothing. If it reports validation errors, fix the shape of
the JSON, not what it concludes, and run it again.

Then ask the user one question: save to `<path>`? They answer yes, no, or
another path, relative to the repo root.

1. No: delete the temp folder and stop.
2. Yes: run the same command without `--dry-run`.
3. A path: run the same command without `--dry-run`, with
   `--file <their path>`.

Report the path the command prints, then delete the temp folder. Saving
never replaces a file, and leaves the rest of the Review Folder as it is.
If `--file` names a file that is already there, ask for another path.

If the command says the folder holds a review of a different Target, ask
the user for a path and use `--file`. If it says a review of that Target is
already running, wait for it to end, or save with `--file`.
