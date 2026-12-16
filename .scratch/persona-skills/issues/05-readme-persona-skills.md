# 05: README for Persona Skills

**What to build:** A reader of the README learns how to install one
Persona with `npx skills add nichoth/review --skill <persona>`, how to
use `/auditor`, `/adversary` and `/pragmatist` (Target, optional Spec,
the save question and where the report goes), that `npx review init`
installs all five skills, and the one-answer form of `review save`
with `--file` and `--dry-run`. Then `npm run toc`.

Write on top of the README as scratch-review-layout 09 leaves it, so
the `review save` section describes the new layout.

**Blocked by:** 03, 04, scratch-review-layout 09 (it rewrites the
README's `review save` section)

**Touches:** `README.md`.

**Status:** ready-for-agent

- [ ] Every `review save` and `review init` command added to the README
      runs as written against the built bin (with a fake or real
      harness where one is needed)
- [ ] The README's contents list matches its headings after
      `npm run toc`
- [ ] `npm run lint` passes
