# ADR-013: Code is reviewed by three Personas, all or nothing

**Date:** 2026-12-08

Two decisions are superseded by [ADR-015](ADR-015-review-directories.md): a
Spec is now reviewed by the Personas too, and a failed Persona no longer
loses the work of the other two. Finding ids also have a prefix per
Persona, in place of `F-001` onward.

## Context

One general prompt over a body of code spreads its attention thin. The
[adverse](https://github.com/addyosmani/adverse) project (MIT) splits the
work between reviewer roles, then has them cross-review and a synthesizer
rank the result. This tool already has a second look: `respond`.

Copying and adapting the `adverse` Personas was asked for. These points
are the spec author's reading of that request and have not been confirmed
one by one: Personas apply to `review` of Code only, each Finding names
its Persona, one failed Persona fails the run, and the cross-review round
and synthesizer are left out.

## Decision

- Code is reviewed by an Auditor (correctness, and conformance when there
  is a Spec), an Adversary (security) and a Pragmatist (maintainability).
  Spec review and `respond` have no Personas.
- The prompts are copied and adapted from `adverse`, with its attribution
  and licence kept in `skills/review/personas/NOTICE.md`. Rules common to
  all three are in `rules.md` beside them.
- The prompt names the Target and Spec paths; the source is not inlined.
  The Reviewer is read-only and does not run tests or linters.
- One run starts the harness once per Persona, concurrently, from the
  current directory, with the same model, harness and effort. No Persona
  sees another's output. Each has its own attempt, validate and retry
  loop ([ADR-009](ADR-009-json-review-and-response-files.md)).
- The tool merges the answers. It adds `persona` to each Finding, numbers
  ids from `F-001` in Persona order (Auditor, Adversary, Pragmatist), and
  builds `summary` from the three summaries, each labelled.
- If any Persona fails, no Review File is written. Raw output that failed
  validation is kept in the failed log; as for a spec review, a harness
  that exits non-zero leaves no log.

## Consequences

- A code review costs about three times a spec review, and a failure in
  one Persona throws away the work of the other two.
- A Review File never holds a partial panel.
- Overlapping Findings from different Personas are not merged or ranked.
  `respond` judges each one.
- Choosing a subset of Personas, or a model for each, is not possible.
- Changes to the `adverse` prompts upstream are not picked up.
