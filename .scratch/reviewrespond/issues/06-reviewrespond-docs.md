# 06: Document `reviewrespond`

**What to build:** the docs for the new command.

- Glossary, CLI section: add "**`reviewrespond`** -- The command that
  writes a review of a Target and then a response to that review, with
  the reviewer and responder from the Review Config. Takes the Target
  flags of `review`, and no model, harness or effort."
- Glossary, Review Config entry: the reviewer block is used by `review`
  and `reviewrespond`, the responder block by `respond` and
  `reviewrespond`.
- ADR-016, "`reviewrespond` runs review then respond from the Review
  Config", amending ADR-008 (a third command, with a different shape)
  and ADR-011 (a command that requires the Review Config and takes no
  `-m`). Record the alternatives: a `review` subcommand, a
  `review --respond` flag, and per-role model flags. Add it to the ADR
  index.
- README: a section for the command, including that `npx
  reviewrespond` only runs this package when it is installed in the
  project. Run `npm run toc` after.
- AGENTS.md: one convention line on where the shared run functions
  live and that the review step's signal handlers are scoped to it.

No em dashes or arrow characters (house style). No tests for docs.

**Blocked by:** 03

**Touches:** `docs/GLOSSARY.md`, new
`docs/adr/ADR-016-reviewrespond.md`, `docs/adr/INDEX.md`, `README.md`,
`AGENTS.md`.

**Status:** done

- [x] The glossary, ADR-016 and its index row, the README section and
      the AGENTS.md line exist as described.
- [x] `npm run toc` has been run and the README contents list includes
      the new section.
- [x] Every command the README shows for `reviewrespond` runs against
      the built bin as described.
