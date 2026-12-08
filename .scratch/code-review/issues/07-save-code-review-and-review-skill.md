# 07: `review save` for code reviews, plus the review skill

**What to build:** An agent running the `review` skill in-session can
review Code and save the same Review File the CLI would write.

`review save` accepts review content with a `code` field in place of
`spec`, and an optional `spec` beside it. Both are resolved from the
directory the command runs from, as `spec` is today. It computes
`codeSha256` the way `review` does (file hash or directory digest), and
names and numbers the file the way `review` does for a file, a directory
and `.`. It accepts `--out` with the same defaults as `review`: `./.scratch`
for Code, the spec's directory for a Spec.

It requires `persona` on each Finding of a code review and checks it is
one of Auditor, Adversary and Pragmatist. A spec review's Findings have
no `persona`. It still starts no harness, reads no config, does not retry
and requires `-m`.

The `review` skill's instructions cover both Target kinds. For Code the
agent follows each Persona prompt in turn, merges the Findings with their
`persona`, and saves with a `code` field (and `spec` when the user gave
one).

**Blocked by:** 03, 04, 05

**Touches:** `src/save.ts` (`save`, `saveReview`), `skills/review/SKILL.md`,
`test/save.test.ts`

**Status:** done

- [x] `review save` with a `code` field writes
      `./.scratch/<name>.review-1.json` with `code`, `codeSha256` and the
      Findings with their `persona`
- [x] `review save` with `code` and `spec` also records `spec` and
      `specSha256`
- [x] `review save --out <dir>` writes into that directory, creating it
- [x] A code review Finding with a missing or unknown `persona` is
      rejected and nothing is written
- [x] Saving a spec review behaves exactly as today
- [x] `review init` installs the updated skill
