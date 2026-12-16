# 02: Persona Skill folders that review in session

**What to build:** A developer runs
`npx skills add nichoth/review --skill auditor` and gets the Auditor
alone. In Claude Code, `/auditor src/run.ts` reviews that file through
the Auditor's lane and shows the findings in the conversation as
markdown. `/adversary` and `/pragmatist` work the same way. This
ticket has no save step yet. Ticket 03 adds it.

- Three top-level skill folders, `skills/auditor/`,
  `skills/adversary/` and `skills/pragmatist/`, siblings of
  `skills/review/` (a deeper `SKILL.md` would be hidden from
  `skills add`).
- Each folder is self-contained. It holds a `SKILL.md`, plus copies of
  that Persona's code prompt, its spec prompt, `rules.md` and the
  `adverse` attribution `NOTICE.md` (MIT requires it to travel with
  the prompts). Choose short names inside the folder, e.g. `code.md`
  and `spec.md`.
- The copies are byte-identical to their sources under
  `skills/review/personas/`, which stays the one source of truth. The
  CLI (`runPanel`) and the `review` skill keep reading it unchanged.
- An npm script copies the sources into the three folders. The copies
  are committed.
- `SKILL.md` front matter: `name` equals the folder name,
  `disable-model-invocation: true`, and a description of the Persona's
  lane.
- The `SKILL.md` behaviour:
  - Arguments are the Target path, then for Code an optional Spec path.
    With no Target, it asks the user for one and does nothing else.
  - A directory is Code. A `.md`, `.markdown` or `.txt` file is a Spec.
    Any other file is Code, the same as `review`.
  - It composes the prompt as `skills/review/SKILL.md` does: the
    kind's Persona prompt, then `rules.md`, then the `Target:` line
    and, when given, the `Spec:` line.
  - The agent reviews in session. It does not start a subagent or a
    harness, and it is read-only on the repo.
  - It forms the Persona Answer that `rules.md` asks for but does not
    print the JSON. It shows the verdict and the summary, then each
    finding most severe first, with its severity, file and line,
    title, detail, fix and evidence.
- `AGENTS.md` notes that Persona prompts are edited only under
  `skills/review/personas/`, and that the copy script runs after any
  edit there.

See `.scratch/persona-skills/spec.md`, "Persona Skill folders" and
"What a Persona Skill does".

**Blocked by:** None (can start immediately)

**Touches:** new `skills/auditor/`, `skills/adversary/`,
`skills/pragmatist/`, `package.json` (`scripts` only, plus a copy
script if it lives in a file), a new test such as
`test/persona-skills.test.ts`, `AGENTS.md`.

**Status:** ready-for-agent

- [ ] Each Persona Skill folder holds a `SKILL.md` and the four copied
      files
- [ ] A test (Seam 3) reads each Persona Skill folder and finds every
      copied file byte-identical to its source under
      `skills/review/personas/`. It fails after a one-byte edit to a
      copy. Check this, then revert the edit.
- [ ] The same test checks that each `SKILL.md` front matter `name`
      equals its folder name
- [ ] After a source prompt is edited, the npm script brings every
      copy back in step and the test passes again
- [ ] `npx skills add <local path to the repo> --skill auditor`, or
      the CLI's list mode, finds `auditor`, `adversary` and
      `pragmatist`. Check by hand. There is no automated test for it.
- [ ] `npm run lint` and `npm test` pass
