# Spec: the three Personas as skills of their own

**Status:** ready-for-agent

**Blocked by:** scratch-review-layout 03, 06 (the markdown Review Folder,
its Persona files and front matter, and the `.running` lock)

## Problem Statement

The Auditor, Adversary and Pragmatist only run together, as a panel,
through `npx review` or the in-session `review` skill. A user who wants
one lens, such as a quick correctness pass or a security look at a
single file, has to pay for all three and read all three.

Nobody can install a Persona from outside the package either. The
`skills` CLI (`npx skills add nichoth/review --skill auditor`) finds a
skill only at `skills/<name>/SKILL.md`, and a shallower `SKILL.md`
hides any below it. The Persona prompts live under
`skills/review/personas/`, inside the `review` skill's folder, so the
`skills` CLI can never find them. In Claude Code there is no
`/auditor`, `/adversary` or `/pragmatist` to type.

## Solution

Each Persona becomes a skill with its own top-level folder in the repo:
`auditor`, `adversary` and `pragmatist`. Each one can be installed
alone with `npx skills add nichoth/review --skill <persona>`, and
`npx review init` installs all three next to `review` and `respond`.

In Claude Code, `/auditor src/run.ts` reviews that Target through the
Auditor's lane only. A Spec Target (`.md`, `.markdown`, `.txt`) gets
the Auditor's spec prompt, and anything else gets its code prompt, the
same as in `review`. For Code, a second path names a Spec to check
the code against.

The findings appear in the conversation as readable markdown. The
skill then asks whether to save the report and shows the path it would
write, by default `.scratch/review/<target name>/auditor.md`. The user
answers yes or no, or types another path, relative to the repo root.
Saving never replaces a file. If `auditor.md` is already there, the
report goes to the next free name, such as `auditor-2.md`, and the
Review Folder's other files stay as they are.

The prompt text stays where the CLI and the `review` skill read it,
under `skills/review/personas/`. Each Persona skill folder holds
committed copies of the files it needs. An npm script refreshes the
copies, and a test fails when a copy differs from its source.

## User Stories

1. As a developer, I want to run
   `npx skills add nichoth/review --skill auditor`, so that I can
   install just the Auditor in any repo without the rest of the tool.
2. As a Claude Code user, I want to type `/auditor src/run.ts`, so
   that I get a correctness review of that file alone.
3. As a Claude Code user, I want `/adversary` and `/pragmatist` to
   work the same way, so that I can pick the lens I need.
4. As a spec author, I want `/auditor docs/auth.md` to use the
   Auditor's spec prompt, so that a Spec is reviewed as a Spec.
5. As a developer, I want `/auditor src/run.ts docs/auth.md` to check
   the code against that Spec, so that I get conformance findings as
   `review --spec` would give them.
6. As a reader, I want the findings shown as markdown in the
   conversation, so that I can read them without parsing JSON.
7. As a user, I want to be asked whether to save the report, with the
   path shown, so that nothing is written without my consent.
8. As a user, I want to type my own path at that question, so that I
   can keep the report where I want it.
9. As a user who already has a full review of a Target, I want a
   saved `/auditor` report to go to a new file, so that it never
   overwrites the panel's files, `README.md` or `response.md`.
10. As a user of `npx review init`, I want the three Persona skills
    installed and linked like `review` and `respond`, so that
    `/auditor` works in my repo right after init.
11. As a maintainer, I want one place to edit a Persona prompt, so
    that the CLI, the `review` skill and the Persona skills never
    review by different rules.

## Implementation Decisions

### Persona Skill folders

- A Persona Skill is a top-level skill folder named after its Persona
  in lower case: `auditor`, `adversary`, `pragmatist`. These are its
  `name` in the front matter of its `SKILL.md`, which is what
  `skills add --skill` matches.
- Each folder is self-contained, because `skills add` copies only the
  chosen folder. It holds the `SKILL.md`, a copy of the Persona's code
  prompt, a copy of its spec prompt, a copy of `rules.md`, and a copy
  of the `adverse` attribution `NOTICE.md` (the MIT licence requires
  it to travel with the prompts).
- The copies are byte-identical to their sources under
  `skills/review/personas/`. That folder stays the one source of truth,
  and the CLI (`runPanel`) and the `review` skill go on reading it
  unchanged.
- An npm script copies the sources into the three folders. The copies
  are committed, because `skills add` installs from the GitHub repo,
  not from the npm package.
- `SKILL.md` sets `disable-model-invocation: true`, like `review`, so
  a Persona runs only when the user calls it.

### What a Persona Skill does

- Arguments: the Target path, then for Code an optional Spec path.
  With no Target, the skill asks the user for one and does nothing
  else.
- It picks the Target kind the same way `review` does: a directory is
  Code, a `.md`, `.markdown` or `.txt` file is a Spec, and any other
  file is Code. It then follows that kind's Persona prompt and
  `rules.md`, with the Target path, and the Spec path when given, as
  the prompt's `Target:` and `Spec:` lines.
- It is read-only on the repo, as the rules already say. The agent
  does the review itself, in session. It does not start a subagent or
  a harness.
- The agent writes the Persona Answer JSON that `rules.md` asks for to
  a temp file outside the repo. It does not print the JSON. It shows
  the same content in the conversation as markdown: the verdict, the
  summary, then each finding with its severity, file and line, title,
  detail, fix and evidence, most severe first.
- It then asks one question: save to `<path>`? The answer is yes, no,
  or a path relative to the repo root. `<path>` is the one
  `review save --dry-run` reports (below). On no, it stops and deletes
  the temp file.
- On yes or a path, it runs `review save` with the temp file and
  reports the path that was written.

### `review save` with one Persona Answer

`review save --target` takes three answers today. It gains a
one-answer form, so the write goes through code, as ADR-010 requires:

```
review save <answer> --target <path> [--spec <path>] [harness]
    -m <model> [--effort <level>] [--file <path>] [--dry-run]
```

- One answer file means a single-Persona save. The Persona comes from
  the answer's `persona` field. The answer is validated with the
  existing Persona Answer validator. On failure, nothing is written
  and the errors are printed as for a panel save.
- The written file is a Persona file, the same format a `review` run
  writes in the new layout: front matter that records the run, then
  the summary and findings with ids (`AUD-001`, ...).
- Default path: the Target's default Review Folder, with the file
  `<persona>.md`. If that name is taken, it uses `<persona>-2.md`,
  `<persona>-3.md` and so on, the first free one. The file is created
  with an exclusive write, so a name taken between the check and the
  write moves on to the next number and never overwrites.
- `--file <path>` names the output file, relative to the cwd. An
  existing file there is an error. Nothing is overwritten. `-o`
  (a Review Folder) stays for the three-answer form only. Giving both
  `--file` and `-o` is a usage error.
- A single-Persona save never removes or edits any other file. It does
  not touch `README.md`, `response.md` or another Persona's file, and
  it does not write a `README.md`.
- Default-folder ownership follows the layout spec: if the default
  folder belongs to a different Target, the save fails before writing
  and asks for `--file`. It also respects `.running`: while a run on
  that folder is live, it fails and writes nothing.
- `--dry-run` validates the answer and the arguments, prints the path
  it would write, and writes nothing. The skill uses it to show the
  path before asking.
- It still spawns no harness, does not retry and loads no
  configuration.

### `review init`

- `init` installs five skills: `review`, `respond`, `auditor`,
  `adversary` and `pragmatist`. Each is copied into `.agents/skills/`
  and linked from `.claude/skills/` with the same skip, `--force` and
  real-folder rules as today. `init --skills` installs all five too.

### Docs and decisions

- A new ADR records that the Personas are also installable skills, that
  their folders hold committed copies kept in step by a script and a
  test, that `init` installs them, and the one-answer `review save`. It
  amends ADR-010 (which skills `init` installs, and what `save` takes)
  and notes that a single-Persona save never clears a folder, unlike a
  full re-review.
- The glossary gains Persona Skill and Persona Answer if they are not
  already there.
- The README documents `npx skills add nichoth/review --skill <persona>`,
  the three slash commands, and the one-answer `review save`. Then
  `npm run toc`.
- `AGENTS.md` notes that Persona prompts are edited only under
  `skills/review/personas/`, and that the copy script runs after any
  edit there.

## Testing Decisions

- A good test checks external behaviour: which files exist where,
  parsed front matter fields, exit codes, and whether stderr names a
  flag. Tests do not assert prose, headings or the wording of
  `SKILL.md`. Skill instructions are not tested. After changing them,
  run the commands they name against the built bin, as `AGENTS.md`
  says.
- **Seam 1: `review save` through the built bin**, as in
  `test/save.test.ts`. Cases:
  - One valid answer writes `<persona>.md` in the default Review
    Folder. Its front matter names that Persona and the Target.
  - A second save of the same Persona writes a new file. The first
    file is unchanged, byte for byte.
  - A save into a folder holding a full review leaves `README.md`, the
    other Persona files and `response.md` unchanged.
  - `--file` writes there. An existing file at `--file` exits 1 and is
    unchanged.
  - `--dry-run` prints the path that a real save then writes, and
    writes nothing.
  - An invalid answer exits 1 and writes nothing. Make it fail on a
    field the other tests do not break.
  - A folder owned by a different Target fails and stderr names
    `--file`.
  - A live `.running` fails and writes nothing (use the lock helpers
    from the layout tickets).
  - `--file` with `-o` is a usage error. First see `--file` accepted,
    so the test does not pass on an unknown option.
- **Seam 2: `review init` through the built bin**, as in
  `test/init.test.ts`. Extend the existing loop over skill names to
  all five: each folder is installed and its link points at it. One
  test checks that an installed Persona Skill folder holds a
  `SKILL.md` and the same file names as its source folder in the
  package. Compare names, not contents.
- **Seam 3: copies match their sources.** One test reads each Persona
  Skill folder in the repo and checks that each copied file is
  byte-identical to its source under `skills/review/personas/`. It
  also checks that each `SKILL.md` front matter `name` equals its
  folder name. It does not run a bin. It exists because `skills add`
  reads the committed copies, and nothing else would notice drift.
- Prior art: `test/save.test.ts` for `runBin(REVIEW_BIN, ['save', ...])`,
  `test/init.test.ts` for init in a temp dir, and
  `test/helpers/answers.ts` for building Persona Answers.

## Out of Scope

- Running a Persona Skill through a harness, or a CLI command such as
  `review --persona auditor`. The CLI keeps running the full panel.
- Choosing a subset of Personas in `review`, or a model per Persona.
- Merging single-Persona reports into a panel `README.md`, or having
  `respond` treat an extra file such as `auditor-2.md` specially.
- A Claude Code plugin manifest (`.claude-plugin/`) or a marketplace
  entry. Discovery is through the `skills/` folder only.
- Changes to the Persona prompts themselves. The Persona Skill
  wraps them as they are.
- Publishing to skills.sh beyond what `skills add` from GitHub already
  gives.

## Further Notes

- This builds on the markdown Review Folder of
  `.scratch/scratch-review-layout/spec.md`. A full `review` re-run of
  the same Target still clears its Review Folder, including any
  `auditor-2.md`, under that spec's ownership rule. Only a
  single-Persona save is additive.
- `rules.md` tells a Persona that two other reviewers cover the other
  lanes. That still holds for a Persona Skill, since its lane is still
  the same, so the copy stays byte-identical. `SKILL.md` adds the
  markdown and save steps on top of it.
- `auditor`, `adversary` and `pragmatist` are generic names and may
  clash with a skill a user already has. `skills add --rename` covers
  that case for `skills add`. `init` already skips an existing
  folder and warns about a real one.
- `.agents/` and `.claude/` are gitignored in this repo, so
  `skills add nichoth/review` finds only the five folders under
  `skills/`.
