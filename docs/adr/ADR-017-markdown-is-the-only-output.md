# ADR-017: Markdown is the only output

**Date:** 2026-12-16

Supersedes the file format of
[ADR-009](ADR-009-json-review-and-response-files.md) and of
[ADR-015](ADR-015-review-directories.md). The reason ADR-009 gave for
rejecting two formats still holds, because only one is written.

## Context

Reviews and responses were JSON. People read them, and JSON is
uncomfortable to read: long text sits on unwrapped lines, and of the five
JSON files in a review directory none is a summary or says which to open
first. ADR-009 chose JSON so that `respond` could read a review back
without parsing prose, and it rejected markdown for that reason.

## Decision

- Every file the tool writes is markdown: `auditor.md`, `adversary.md`,
  `pragmatist.md`, `README.md` and `response.md`. `review.json`, the
  Persona `.json` files and `response_<MM>.json` are no longer written or
  read.
- JSON exists only as the harness answer on its way in. A Persona's answer
  and a response's answer are validated as JSON, then rendered to
  markdown. The JSON answer is never written to disk.
- Each markdown file starts with front matter between `---` lines. Each
  line is `key: <JSON value>`, which is valid YAML. The tool writes and
  parses this subset itself, with no YAML dependency. The front matter
  records the run (Persona, Target, hashes, model, harness, effort,
  commit, time, verdicts, counts), so that a later command can read it
  without parsing prose.
- A Persona file has the Persona's summary, then each finding with its id,
  severity, file and line, title, detail, fix and evidence. `README.md` is
  built in code from the three answers, with no extra harness run: links
  to the files, each Persona's verdict and summary, and every finding
  grouped by severity.
- Old `review_<NN>/` folders and their `.json` files are not read or
  migrated.

## Alternatives considered

- **Keep JSON and add a markdown summary.** ADR-009 rejected writing both
  formats because two copies drift. The reason holds, so only one format
  is written.
- **JSON with a viewer command.** Reading a review would then need the
  tool, and the files would still be unreadable in an editor or on a
  forge.
- **A YAML dependency for the front matter.** The subset needed is one
  JSON value per line, which is cheap to write and parse here.
- **A model-written synthesis in `README.md`.** Deferred. The README is
  built in code, and a harness-written summary can come later as an
  option.

## Consequences

- A review can be read, searched and diffed as plain text, and
  `README.md` says which file to open first.
- Code that read `review.json` now reads front matter. `respond` no longer
  needs a machine-readable review at all (see
  [ADR-019](ADR-019-respond-takes-any-review-document.md)).
- Front matter is a small format the tool owns, and must stay stable.
