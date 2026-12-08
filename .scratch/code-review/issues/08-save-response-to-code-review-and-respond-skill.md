# 08: `review save` for responses to code reviews, plus the respond skill

**What to build:** An agent running the `respond` skill in-session can
answer a code review and save the same Response File the CLI would write.

Today the response path of `review save` reads `review.spec` and would
fail on a code review. It must instead write the same fields `respond`
writes (ticket 06): `code` and `codeChanged` for a code review, `spec`
and `specChanged` only when the review had a spec, and `codeChanged` as
`null` when `codeSha256` is `null`. A missing Code path is an error. The
spec does not name this case; it follows from "`respond` answers a code
review the same way it answers a spec review".

The `respond` skill's instructions cover code reviews and point at the
code response prompt.

**Blocked by:** 06

**Touches:** `src/save.ts` (`saveResponse`), `skills/respond/SKILL.md`,
`test/save.test.ts`

**Status:** done

- [x] `review save` of a response to a code review writes a Response File
      with `code` and `codeChanged`, and no `spec` fields when the review
      had none
- [x] `codeChanged` is `true` after the reviewed code changes, and `null`
      when the review's `codeSha256` is `null`
- [x] A response to a code review whose Code path is missing is rejected
      and nothing is written
- [x] Saving a response to a spec review behaves exactly as today
