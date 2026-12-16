# 04: `review init` installs the Persona Skills

**What to build:** After `npx review init`, `/auditor`, `/adversary`
and `/pragmatist` work in the user's repo, installed and linked the
same way as `review` and `respond`.

- `init` and `init --skills` copy `auditor`, `adversary` and
  `pragmatist` into `.agents/skills/` and link each from
  `.claude/skills/`, with today's skip, `--force` and real-folder
  rules.
- The package's `files` (`skills/*`) already ships the new folders.
  Confirm that `npm pack --dry-run` lists them.

See `.scratch/persona-skills/spec.md`, "`review init`".

**Blocked by:** 01, 02

**Touches:** `src/init.ts` (`SKILL_NAMES`), `test/init.test.ts`
(`SKILLS`), `AGENTS.md` lines about `review init`.

**Status:** ready-for-agent

All through `runBin(REVIEW_BIN, ['init', ...])` in a temp dir
(Seam 2):

- [ ] The existing loops over skill names cover all five: each folder
      is installed under `.agents/skills/`, and its link in
      `.claude/skills/` points at it, for `init`, `init --force` and
      `init --skills`
- [ ] An installed Persona Skill folder holds a `SKILL.md` and the
      same file names as its source folder in the package (compare
      names, not contents)
- [ ] A Persona Skill folder already installed is skipped without
      `--force` and replaced with it, as for `review`
- [ ] `npm run lint` and `npm test` pass
