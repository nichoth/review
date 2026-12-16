# Architecture Decision Records

Read this index first. Open an individual ADR only when it bears on the
task at hand. See [the glossary](../GLOSSARY.md) for terms.

| # | Decision | Date |
|---|----------|------|
| [ADR-001](ADR-001-npm-package-on-node.md) | Distribute as an npm package that runs on Node | 2026-12-05 |
| [ADR-002](ADR-002-cli-interface.md) | CLI interface: `review <file> <model> [harness] --effort <level>` (superseded by ADR-008) | 2026-12-05 |
| [ADR-003](ADR-003-review-through-harness-clis.md) | Run reviews through agent harness CLIs, not provider APIs | 2026-12-05 |
| [ADR-004](ADR-004-infer-harness-from-model.md) | Infer the harness from the model when it is omitted | 2026-12-05 |
| [ADR-005](ADR-005-one-review-per-run-numbered-file.md) | One review per run, written to a numbered sibling file (format superseded by ADR-009, amended by ADR-013 and ADR-014, file naming superseded by ADR-015, numbering superseded by ADR-018) | 2026-12-05 |
| [ADR-006](ADR-006-redeye-is-a-dev-tool-only.md) | redeye is a dev tool only, not a runtime library | 2026-12-05 |
| [ADR-007](ADR-007-expand-model-aliases.md) | Expect full model IDs and expand bare aliases | 2026-12-05 |
| [ADR-008](ADR-008-cli-model-flag-and-respond.md) | CLI interface: `<file> [harness] -m <model>`, shared by `review` and `respond` (amended by ADR-011, ADR-015, ADR-016 and ADR-019) | 2026-12-05 |
| [ADR-009](ADR-009-json-review-and-response-files.md) | Reviews and responses are single JSON files (amended by ADR-012, ADR-013 and ADR-014, file naming superseded by ADR-015, superseded by ADR-017) | 2026-12-05 |
| [ADR-010](ADR-010-skills-installed-by-init.md) | Skills are installed by `review init`, and finish through `review save` (amended by ADR-011, ADR-012, ADR-013, ADR-015, ADR-019 and ADR-021) | 2026-12-05 |
| [ADR-011](ADR-011-review-config-file.md) | Project defaults live in a Review Config, `.review.json`, written by `review init` (amended by ADR-016) | 2026-12-05 |
| [ADR-012](ADR-012-code-is-a-target.md) | Code is a Target, inferred from the path | 2026-12-08 |
| [ADR-013](ADR-013-three-personas-review-code.md) | Code is reviewed by three Personas, all or nothing (partly superseded by ADR-015) | 2026-12-08 |
| [ADR-014](ADR-014-code-review-output-and-digest.md) | Code reviews go to `./.scratch`, and the directory digest skips them (output location superseded by ADR-015, amended by ADR-020) | 2026-12-08 |
| [ADR-015](ADR-015-review-directories.md) | Every review is run by the three Personas, into a review directory (superseded in part by ADR-017, ADR-018, ADR-019 and ADR-020) | 2026-12-12 |
| [ADR-016](ADR-016-reviewrespond.md) | `reviewrespond` runs review then respond from the Review Config (amended by ADR-018) | 2026-12-14 |
| [ADR-017](ADR-017-markdown-is-the-only-output.md) | Markdown is the only output, with front matter; JSON is only the harness answer | 2026-12-16 |
| [ADR-018](ADR-018-review-root-and-review-folders.md) | Everything goes under the Review Root, one replaceable Review Folder per Target, with ownership and a lock | 2026-12-16 |
| [ADR-019](ADR-019-respond-takes-any-review-document.md) | `respond` takes any Review Document, ids are optional, and `review save` takes `--target` or `--response` | 2026-12-16 |
| [ADR-020](ADR-020-review-hash.md) | The digest stays as a record, the changed checks are dropped, and `review hash` prints it | 2026-12-16 |
| [ADR-021](ADR-021-persona-skills.md) | The Personas are also installable skills, and `review save` takes one Persona Answer (amends ADR-010) | 2026-12-16 |
