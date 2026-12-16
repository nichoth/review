# 01: Record the Review Root layout as ADRs

**What to build:** New ADRs that record the decisions of
`.scratch/scratch-review-layout/spec.md` before any code changes, so
that no later ticket's agent works against an ADR the spec overturns.
Each new ADR names the parts of the older ADRs it supersedes, and those
older ADRs and the ADR index get the usual "superseded by" or "amended
by" note.

The decisions to record, from the spec's "ADRs this contradicts":

- Markdown is the only output; JSON exists only as the harness answer
  on its way in (supersedes the format of ADR-009; its reason for
  rejecting two formats still holds, because only one is written).
- Everything goes under the Review Root `.scratch/review/`, one Review
  Folder per Target named after its base name; a re-review replaces its
  folder and a response overwrites `response.md`; ownership, `-o` and
  the `.running` lock (supersedes the numbering and never-replace rules
  of ADR-005 and ADR-015).
- `respond` takes any Review Document, and finding ids are optional
  (supersedes the `respond` input and the one-answer-per-id check of
  ADR-015, and amends ADR-008).
- `review save` takes `--target` or `--response`, and `-o` names the
  Review Folder (amends ADR-010 and ADR-015).
- The directory digest stays as a record with new exclusions, the
  code-changed and spec-changed checks are dropped, and `review hash`
  prints the digest (amends ADR-014).
- `reviewrespond` writes both steps to one Review Folder, named by `-o`
  (amends ADR-016).

One ADR or several is a judgment call; group by decision, not by the
ADR superseded.

**Blocked by:** None (can start immediately)

**Touches:** new `docs/adr/ADR-017-*.md` (and later numbers if split),
`docs/adr/INDEX.md`, the header notes of `docs/adr/ADR-005-*`,
`ADR-008-*`, `ADR-009-*`, `ADR-010-*`, `ADR-014-*`, `ADR-015-*` and
`ADR-016-*`.

**Status:** ready-for-agent

- [ ] Every decision listed above is recorded in a new ADR with its
      context, the decision and the alternatives the spec rejected
- [ ] Each older ADR whose decision changes names the ADR that
      supersedes or amends it, and `docs/adr/INDEX.md` lists the new
      ADRs and the new notes
- [ ] No code or test changes
