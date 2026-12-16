# 09: Docs and repo housekeeping for the Review Root

**What to build:** The project's docs describe the new layout and
commands, and the repo's own config stops pointing at the old one.

- The README: the Review Root, Review Folder contents, `-o`, `respond`
  on any Review Document, `review save --target` and `--response`,
  `review hash`, and `reviewrespond`'s one folder. Then `npm run toc`.
- `docs/GLOSSARY.md`: add Review Root, Review Folder and Review
  Document; retire Review Number, Response Number, Review File,
  Response File and review directory (pointing at their replacements).
- A final pass over `AGENTS.md`, so no convention line describes the
  old layout, `review.json`, numbering or `compareCode`.
- `.gitignore`: replace `example/**/review_*/` to match the new layout,
  and consider `.scratch/review/` and `.running`.
- The `start` and `respond` npm scripts, which point at
  `example/spec/review_01`, and anything under `example/` that assumes
  the old layout.

No version bump; that happens at release.

**Blocked by:** 06, 07, 08

**Touches:** `README.md`, `docs/GLOSSARY.md`, `AGENTS.md`, `.gitignore`,
`package.json` (`scripts` only), `example/`.

**Status:** ready-for-agent

- [ ] Every command and path in the README runs as written against the
      built bins (fake or real harness)
- [ ] The glossary has the three new terms and marks the five retired
      ones
- [ ] `grep` over `README.md`, `AGENTS.md`, `docs/GLOSSARY.md`,
      `skills/` and `package.json` finds no `review_<NN>`,
      `review.json` or `response_<MM>` outside a retired-term note
- [ ] `npm run start` and `npm run respond` name paths in the new layout
- [ ] `npm run lint` and `npm test` pass
