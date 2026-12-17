# 03: `review save` with one Persona Answer, and the Persona Skills' save step

**What to build:** After `/auditor src/run.ts` shows its findings, the
skill asks "save to `.scratch/review/run.ts/auditor.md`?" The user
answers yes, no, or a path relative to the repo root. On yes or a
path, the report is written as a Persona file through `review save`.
A saved report never replaces a file: if `auditor.md` is taken, it
goes to `auditor-2.md`, and the rest of the Review Folder stays as it
is.

The command:

```
review save <answer> --target <path> [--spec <path>] [harness]
    -m <model> [--effort <level>] [--file <path>] [--dry-run]
```

- One answer file means a single-Persona save. The Persona comes from
  the answer's `persona` field. The existing Persona Answer validator
  checks it. On failure nothing is written, and the errors are
  printed as for a panel save.
- The file written is a Persona file in the layout of
  scratch-review-layout 03: front matter that records the run, then
  the summary and findings with ids (`AUD-001`, ...). Reuse that
  ticket's renderer and front matter module.
- Default path: the Target's default Review Folder, file
  `<persona>.md`, or else the first free `<persona>-2.md`,
  `<persona>-3.md` and so on. Create it with an exclusive write, so a
  name taken between the check and the write moves on to the next
  number.
- `--file <path>` names the output file, relative to the cwd. An
  existing file there is an error. `-o` stays for the three-answer
  form only. `--file` with `-o` is a usage error.
- It never removes or edits any other file, and it writes no
  `README.md`.
- Ownership: if the default folder belongs to a different Target, it
  fails before writing and stderr names `--file`. While a live
  `.running` holds the folder, it fails and writes nothing.
- `--dry-run` validates the answer and the arguments, prints the path
  it would write on stdout, and writes nothing.
- It spawns no harness, does not retry and loads no configuration.

The three `SKILL.md` files gain the save step. The agent writes the
Persona Answer JSON to a temp file outside the repo and gets the path
from `review save --dry-run`. It asks the one question. On no, it
deletes the temp file and stops. On yes or a path, it runs
`review save` (with `--file` for a typed path) and reports the path
written. Afterwards, run the commands the skills name against the
built bin, as `AGENTS.md` says.

See `.scratch/persona-skills/spec.md`, "`review save` with one Persona
Answer" and "What a Persona Skill does".

**Blocked by:** 01, 02, scratch-review-layout 03, scratch-review-layout 06

**Touches:** `src/save.ts`, `src/args.ts` (`parseSaveArgs`), the Review
Folder, front matter, Persona file renderer and lock modules from
scratch-review-layout 03 and 06, `test/save.test.ts`,
`test/helpers/answers.ts`, `skills/auditor/SKILL.md`,
`skills/adversary/SKILL.md`, `skills/pragmatist/SKILL.md`, `AGENTS.md`
lines about `review save`.

**Status:** ready-for-agent

All through `runBin(REVIEW_BIN, ['save', ...])` (Seam 1):

- [ ] One valid answer writes `<persona>.md` in the default Review
      Folder, and its front matter names that Persona and the Target
- [ ] A second save of the same Persona writes a new file, and the
      first is unchanged byte for byte
- [ ] A save into a folder holding a full review (and a
      `response.md`) leaves `README.md`, the other Persona files and
      `response.md` unchanged
- [ ] `--file` writes there, and an existing file at `--file` exits 1
      and is unchanged
- [ ] `--dry-run` prints the path that a real save then writes, and
      writes nothing
- [ ] An invalid answer exits 1 and writes nothing. Break a field the
      other save tests do not break.
- [ ] A default folder owned by a different Target exits 1, and
      stderr names `--file`
- [ ] A `.running` naming a live pid exits 1 and writes nothing
- [ ] `--file` with `-o` is a usage error. First see `--file` accepted
      alone, so the test cannot pass on an unknown option.
- [ ] The three-answer form's tests still pass
- [ ] `npm run lint` and `npm test` pass
