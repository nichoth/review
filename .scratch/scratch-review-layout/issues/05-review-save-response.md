# 05: `review save --response` writes `response.md`

**What to build:** An agent using the in-session `respond` skill saves
its answer with
`review save <answer> --response <file> [harness] -m <model> [--effort <level>] [-o <folder>]`.
It writes `response.md` exactly as `respond` would for that input: a
foreign file goes to `.scratch/review/<basename>/response.md`, a Review
Folder or a file in one writes into that folder and updates its
`README.md` link, and `-o` names the folder. The same ownership rule
applies. It validates the answer with the new schema from ticket 02,
spawns no harness, does not retry and loads no configuration.

`--review` is removed, along with the `--spec` and `--out` checks tied
to it.

Update `skills/respond/SKILL.md` to the new layout and arguments (any
Review Document, `--response`, one prompt), then run the commands it
names against the built bin.

See `.scratch/scratch-review-layout/spec.md`, "`review save`".

**Blocked by:** 04

**Touches:** `src/save.ts` (`save`, `saveResponse`, the `answerSpec` and
`answerCode` helpers go away), `src/args.ts` (`parseSaveArgs`), the
response writing shared with `src/respond-run.ts`,
`skills/respond/SKILL.md`, `test/save.test.ts` (response half),
`AGENTS.md` lines this makes false.

**Status:** ready-for-agent

- [ ] `review save <answer> --response feedback.md -m <model>` writes
      `.scratch/review/feedback.md/response.md` with the same front
      matter fields `respond` records for that input
- [ ] `--response` on a Review Folder, and on a file inside one, writes
      into that folder and adds the `README.md` link
- [ ] `-o` names the folder
- [ ] An invalid answer exits 1, writes nothing and reports its problems
- [ ] A folder owned by a different input exits 1 and stderr names `-o`
- [ ] `--review` is rejected (seen accepted before the change, so the
      test fails for the right reason)
- [ ] Neither `--target` nor `--response`, and both together, are usage
      errors whose stderr names the flags
