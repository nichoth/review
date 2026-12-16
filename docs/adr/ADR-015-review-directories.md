# ADR-015: Every review is run by the three Personas, into a review directory

**Date:** 2026-12-12

Superseded in part: [ADR-017](ADR-017-markdown-is-the-only-output.md) replaces the JSON files, [ADR-018](ADR-018-review-root-and-review-folders.md)
replaces the numbered layout and the rule that nothing is replaced, and
[ADR-019](ADR-019-respond-takes-any-review-document.md) replaces the `respond` input and the one-answer-per-id check.
The digest exclusions are amended by [ADR-020](ADR-020-review-hash.md).

Supersedes the file naming of
[ADR-005](ADR-005-one-review-per-run-numbered-file.md) and
[ADR-009](ADR-009-json-review-and-response-files.md), the output location
details of [ADR-014](ADR-014-code-review-output-and-digest.md), and two
decisions of [ADR-013](ADR-013-three-personas-review-code.md): that
Personas apply to Code only, and that one failed Persona leaves nothing.

Also amends the `respond` argument of
[ADR-008](ADR-008-cli-model-flag-and-respond.md) and the `review save`
input of [ADR-010](ADR-010-skills-installed-by-init.md).

## Context

A code review ran three Personas and kept only the merged result. Each
Persona's own report was lost, nobody could read what one of them had
concluded, and one failure threw away the finished work of the other two.
A spec review was a single run with a short generic prompt, so it was
thinner than a code review and had a different shape that every reader
had to handle. A review and its responses were loose sibling files that
only their names tied together.

## Decision

### Layout

```
<out>/<target name>/review_<NN>/
    auditor.json
    adversary.json
    pragmatist.json
    review.json
    response_01.json
    response_02.json
```

- `<out>` is the Spec's directory for a Spec and `./.scratch` for Code,
  and `--out` names another for either. The target name is a Spec's file
  name without its extension, a code file's name with its extension, or a
  directory's own name. `<out>/<target name>` is the Target folder.
- `<NN>` is one more than the highest `review_<n>` in the Target folder,
  and `<MM>` counts the responses in one review directory the same way.
- A review directory holds only the files above, plus
  `<persona>.failed.log` and `response_<MM>.failed.log`. No file in it is
  changed after it is written, and nothing is replaced.
- The old `<target>.review-<n>.json` layout is neither written nor read.

### The panel

- Every review, of a Spec or of Code, is run by the Auditor, Adversary
  and Pragmatist. There is no single-reviewer mode. Each Persona has one
  prompt for Code and one for a Spec, and the shared rules are appended
  to both.
- A Persona answers with `persona`, `verdict`, `summary` and `findings`.
  A finding has `severity` (`critical`, `warning`, `info`), `file`,
  `line`, `title`, `detail`, `fix` and `evidence`.
- Each Persona file is written when its Persona finishes. It adds the
  model, harness, effort, commit, time and finding ids.
- `review.json` is written last, and only when all three succeeded. It
  holds every finding, each with its `persona`, and one verdict per
  Persona. There is no overall verdict.
- A failed Persona leaves the other Persona files, and a failed log when
  its answer was invalid. A review directory with nothing in it is
  removed.

### Finding ids

Ids are numbered per Persona: `AUD-001`, `ADV-001`, `PRA-001`. Numbering
`F-001` onward across the panel cannot be done when the first Persona
finishes, since a later Persona's ids would depend on an earlier one's
count. A prefix per Persona lets each Persona file be written at once
with its final ids.

### Responding and saving

- `respond` takes a review directory and reads its `review.json`. A
  Response File has no `review` field: the review is the one beside it.
- `review save` takes either three Persona answers with `--target`, or one
  response with `--review <review dir>`. It saves all of a panel or none
  of it.
- The `review` skill runs each Persona as a subagent where the harness has
  subagents, and saves the same directory through `review save`.

## Consequences

- One Persona's report can be read on its own, along with the model that
  wrote it, and a partial panel is kept. A directory without
  `review.json` is not a complete review.
- The Persona file shape comes from the reviewer template of
  [adverse](https://github.com/addyosmani/adverse). There it is temporary
  input to a cross-review round, but here it is the permanent record.
- A spec review costs about three times what it did. On a short Spec a
  Persona may well return no findings.
- A Target folder can share its name with an existing folder, such as
  `docs/auth/` beside `docs/auth.md`. Targets with the same name in one
  output directory share a folder and a number sequence.
- A directory Target's digest still leaves out the output directory when
  it is inside the Target. When the output directory is the Target itself,
  only the review directories of its Target folder are left out. The
  digest still depends on where the review directory is, so moving one can
  make an unchanged Target read as changed.
- Only a whole panel can be run again, not the one Persona that failed.
- Existing Review Files cannot be answered and are not migrated.
