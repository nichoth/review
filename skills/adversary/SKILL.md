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
