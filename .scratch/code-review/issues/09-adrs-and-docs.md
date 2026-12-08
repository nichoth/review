# 09: ADRs and docs for code review

**What to build:** Record the decisions this feature made, now that it is
implemented, and bring the user and contributor docs up to date.

New ADRs (add each to `docs/adr/INDEX.md`):

- Code is a Target: inference from the path, `--code` as an assertion,
  `--spec` for conformance, and the presence of `code` telling the two
  Review File kinds apart.
- Code is reviewed by three Personas adapted from `adverse`, run
  concurrently, merged by the tool, and all-or-nothing on failure.
- Code reviews default to `./.scratch`, with `--out` for both kinds, and
  the directory digest that leaves the output directory out.

Amend ADR-005 (one Review File per run still holds, with three harness
runs for Code), ADR-009 (new Review and Response File fields) and ADR-010
(Persona and code response prompts installed by `init`; `review save`
handles code).

Update the README usage and the `AGENTS.md` code conventions so they
describe the code review paths, where Persona prompts live, the async
retry loop and the fake harness's per-Persona answers.

**Blocked by:** 02, 03, 04, 05, 06, 07, 08

**Touches:** `docs/adr/`, `docs/adr/INDEX.md`, `README.md`, `AGENTS.md`,
`docs/GLOSSARY.md` (only if the implementation drifted from ticket 01)

**Status:** done

- [x] Each decision listed above has an ADR, linked from the index
- [x] ADR-005, ADR-009 and ADR-010 note what this feature changed
- [x] The README shows the code review commands from the spec
- [x] `AGENTS.md` describes where the new code and prompts live
