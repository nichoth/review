# review

[![semantic versioning](https://img.shields.io/badge/semver-2.0.0-blue?logo=semver&style=flat-square)](https://semver.org/)
[![types](https://img.shields.io/npm/types/msgpackr?style=flat-square)](README.md)
[![install size](https://flat.badgen.net/packagephobia/install/@nichoth/review?cache-control=no-cache)](https://packagephobia.com/result?p=@nichoth/review)
[![license](https://img.shields.io/badge/license-MIT-brightgreen.svg?style=flat-square)](LICENSE)


A command line tool for automated code review. This package includes three
commands: `review`, `respond` and `reviewrespond`, which runs the other two
in turn.

This uses the harness apps already on your machine. Command `npx review init`
will prompt you for the harness, and ask which models to use,
then save settings in a `.review.json` file.

Command `npx review init` also installs 5 skills: `review`, `respond`, and
one for each Persona, `auditor`, `adversary` and `pragmatist`. See
[Skills](#skills).


<details><summary><h2>Contents</h2></summary>

<!-- toc -->

- [Install](#install)
- [Start](#start)
- [`.review.json`](#reviewjson)
- [Use](#use)
- [Examples](#examples)
  * [Review with Claude](#review-with-claude)
  * [Review with Codex](#review-with-codex)
  * [Respond with Codex](#respond-with-codex)
  * [Review a spec](#review-a-spec)
  * [Review code](#review-code)
  * [Review it again](#review-it-again)
  * [Review Folders](#review-folders)
  * [Set the reasoning effort](#set-the-reasoning-effort)
  * [Choose the harness](#choose-the-harness)
  * [Model names](#model-names)
  * [Use a `tiiny` device model with `pi`](#use-a-tiiny-device-model-with-pi)
- [Commands](#commands)
  * [`npx review init`](#npx-review-init)
  * [`npx review save`](#npx-review-save)
  * [`npx review hash`](#npx-review-hash)
  * [`npx review`](#npx-review)
  * [`npx respond`](#npx-respond)
  * [`npx reviewrespond`](#npx-reviewrespond)
- [Skills](#skills)
  * [Install All Skills](#install-all-skills)
  * [Review Skill](#review-skill)
  * [Respond Skill](#respond-skill)
  * [Persona Skills](#persona-skills)
- [Develop](#develop)
  * [Build](#build)
  * [Test](#test)
  * [Run the CLI locally](#run-the-cli-locally)
  * [Run the example](#run-the-example)
  * [Run the response](#run-the-response)
- [Requirements](#requirements)
- [See Also](#see-also)

<!-- tocstop -->

</details>

## Install

```sh
npm i -D @nichoth/review
```

## Start

```sh
npx review init
```

This installs the five [skills](#skills) (`review`, `respond`, `auditor`,
`adversary` and `pragmatist`) in `.agents/skills/` and links them from
`.claude/skills/`. It then prompts for a model, harness
and effort for each role and writes `.review.json` in the current directory.
The prompts accept model aliases and offer the harness default for effort.
The file records resolved model IDs and explicit harnesses.

Use `--yes` to write the defaults without prompting:

```sh
npx review init --yes
```

## `.review.json`

The resulting `.review.json` is meant to be committed and looks like this:

```json
{
  "reviewer": {
    "model": "claude-opus-5-5",
    "harness": "claude",
    "effort": "high"
  },
  "responder": {
    "model": "gpt-6.1-terra",
    "harness": "codex",
    "effort": "high"
  }
}
```

An existing `.review.json` is skipped. Use `--force` to overwrite it and
refresh the installed skills. Directories under `.claude/skills/`
are left in place. If stdin is not a TTY and `--yes` is absent, the
config step is skipped and `init` exits successfully.

Use `npx review init --skills` to **install the skills only**, without touching
`.review.json`. Combine it with `--force` to refresh the skills. The
combination `--skills --yes` is an error.

`review` uses the `reviewer` block and `respond` uses `responder` section
[in .review.json](#reviewjson).
[`reviewrespond`](#npx-reviewrespond) uses both. The `harness` is optional,
and `effort` may be a string or `null`. Missing or null effort uses the
harness default. No other keys are allowed.

All three commands look for `.review.json` from the current directory upward.

With argument `-m`, all settings come from the command line, and the file
supplies none of them. The file is still validated strictly, including both
role blocks, even when `-m` is passed. `review save` does not read the config
and still requires `-m`.

Once configured, run:

```sh
npx review docs/auth.md          # -> .scratch/review/auth.md
npx respond .scratch/review/auth.md
```

## Use

```sh
npx review <file> [harness] [-m <model>] [--effort <level>]
npx respond <review document> [harness] [-m <model>] [--effort <level>]
```

By default this runs 1 review per invocation (does not run in a loop).

The `<file>` arg of `review` is a spec, a code file or a directory. The
`<review document>` arg of `respond` is any review feedback, such as a
Review Folder that `review` wrote or a file from somewhere else.

The `[harness]` arg is optional. When no harness is configured or given,
it is inferred from the model. If it cannot be inferred, the command exits
with an error.

Set the model in `.review.json` or pass it as `-m <model>` or
`--model <model>`. It can be a full model ID, eg `claude-opus-5-5`, or a
bare alias like `opus`. See [Model names](#model-names).

---

## Examples

### Review with Claude

```sh
npx review .scratch/abc/spec.md -m claude-opus-5-5 --effort high
```

Will write the [Review Folder](#review-folders),
`.scratch/review/spec.md/`.

### Review with Codex

```sh
npx review .scratch/abc/spec.md -m gpt-6.1-terra --effort high
```

### Respond with Codex

```sh
npx respond .scratch/review/spec.md codex -m gpt-6.1-terra
```

Will write `.scratch/review/spec.md/response.md`.

### Review a spec

Run an adversarial review of `docs/auth.md` with Opus. The harness is
inferred from the model name, so this runs through `claude`.

```sh
npx review docs/auth.md -m claude-opus-5-5
```

The review is written to `.scratch/review/auth.md/`, not next to the spec.
The spec itself is never modified.

### Review code

With the models set in [`.review.json`](#reviewjson):

```sh
npx review src/run.ts              # -> .scratch/review/run.ts
npx review ./src/abc/              # -> .scratch/review/abc
npx review src/abc --spec docs/abc.md
npx review src/abc --code -o reviews/abc    # -> reviews/abc
npx respond .scratch/review/abc
```

Without a config file, name the model with `-m`:

```sh
npx review src/run.ts -m claude-opus-5-5  # -> .scratch/review/run.ts
npx review src/abc/ -m claude-opus-5-5    # -> .scratch/review/abc
npx review . -m claude-opus-5-5           # named after this directory
```

Reviews are written under `.scratch/review/` in the current directory. The
harness starts in the current directory, so it loads the repo's own
instructions.

The review of a directory covers every file under it. In a git repo, its
`sha256` is a digest of the files git knows about there (tracked, plus
untracked and not ignored), leaving out the Review Root and the `-o` folder
when they are inside the directory. Outside a git repo `sha256` is `null`. A
directory with no files to review, including one that git ignores entirely,
is an error. [`npx review hash`](#npx-review-hash) prints the same value, so
you can tell whether the code changed since the review.

To check the code against what a spec requires, pass the spec with
`--spec`:

```sh
npx review src/run.ts --spec docs/run.md -m claude-opus-5-5
```

All three Personas are given the spec, and the Auditor also reports where
the code does not conform to it. The front matter records the spec and its
sha256 beside the code and its sha256.

Answer a code review the same way as a spec review:

```sh
npx respond .scratch/review/run.ts -m claude-opus-5-5
# -> .scratch/review/run.ts/response.md
```

The Persona prompts are adapted from
[addyosmani/adverse](https://github.com/addyosmani/adverse) (MIT).

### Review it again

Reviewing the same file again replaces its Review Folder, including any
`response.md`.

```sh
npx review docs/auth.md -m claude-opus-5-5  # -> .scratch/review/auth.md
# ...revise the spec...
npx review docs/auth.md -m gpt-6.1-terra    # replaces .scratch/review/auth.md
```

Earlier reviews are not kept. Commit them, or write each to its own folder
with `-o`. Which model wrote a review is recorded in the front matter of each
file.

If the folder belongs to a different file with the same base name (say
`docs/auth.md` and `old/auth.md`), the run fails before any harness starts
and asks for `-o`. A run holds a `.running` file in the folder, so a second
review of the same file fails while the first is still going.

### Review Folders

Every review, of a spec or of code, is run by three reviewers, called
Personas, which read the target separately and at the same time:

| Persona    | Looks for, in code | Looks for, in a spec                 |
|------------|--------------------|--------------------------------------|
| Auditor    | correctness        | contradictions, gaps and ambiguity   |
| Adversary  | security           | abuse cases and failure modes        |
| Pragmatist | maintainability    | feasibility, scope and complexity    |

Everything the tool writes goes under the Review Root, `.scratch/review/` in
the current directory, and is markdown. This starts the harness three times.
A run writes one Review Folder:

```
.scratch/review/run.ts/
    auditor.md         # each Persona's own report
    adversary.md
    pragmatist.md
    README.md          # the index and summary of the review
    response.md        # added by `respond`
```

Each file starts with front matter that records the run: the Target, its
kind and sha256, the model, harness, effort, commit and time. A Persona file
is written as soon as that Persona finishes, and has the Persona's verdict,
summary and findings. A finding has an id, such as `AUD-001`, `ADV-001` or
`PRA-001`, and a severity (`critical`, `warning` or `info`).

`README.md` is written last. It links to each Persona file, then gives each
Persona's verdict and summary and every finding grouped by severity. There is
no overall verdict. Open it first.

If any Persona fails, the command exits with an error and writes no
`README.md`. The files of the Personas that finished are kept, so a folder
with a `README.md` holds a complete review. A Review Folder with nothing in it
is removed.

Add `.scratch/review/` to your `.gitignore` if you do not want to commit the
reviews.

### Set the reasoning effort

`--effort` is passed to the harness, using that harness's own levels
(for example `low` to `max` for `claude`, `low` to `high` for `codex`).
Leave it out to use the configured effort when running without `-m`.
Otherwise, or if no effort is configured, the harness default is used.

```sh
npx review docs/auth.md -m claude-opus-5-5 --effort high
```

### Choose the harness

Give the harness as the second positional arg, after the file. An explicit
harness always wins over inference.

```sh
npx review docs/auth.md codex -m gpt-5
```

This is required when the model name is not one the tool knows how to map,
for example a model routed through a multi-provider harness like `pi`.
If the harness is omitted and the model is unknown, `review` exits with an
error asking for an explicit harness. It does not guess.

### Model names

Use the full model ID, eg `claude-opus-5-5`, not just `opus`. A full ID
names one exact model, and it is what gets recorded in the review header.

If you pass a bare alias, `review` expands it to a full ID before it does
anything else:

| Alias    | Runs as             |
|----------|---------------------|
| `opus`   | `claude-opus-5-5`   |
| `sonnet` | `claude-sonnet-5-5` |
| `haiku`  | `claude-haiku-5-5`  |
| `fable`  | `claude-fable-5-2`  |

```sh
npx review docs/auth.md -m opus
# same as: npx review docs/auth.md -m claude-opus-5-5
```

The match is exact and case-sensitive, so `Opus` or `claude-opus` are not
aliases. They are treated as model IDs, and inference fails with an error.

Aliases are only expanded when the harness is omitted or is `claude`. With
another harness, like `pi` or `codex`, the model is passed as written.

The table ships with `review`, so an alias points at whatever model was
current when your installed version was released. Use the full ID if you
need a specific model.

### Use a `tiiny` device model with `pi`

Models on a `tiiny` device are served through the `pi` harness. The model
string is passed to `pi` as written, so name the harness explicitly:

```sh
npx review docs/auth.md pi -m tiiny/RadixArk/DaisyRose-27B-Turbo
```

## Commands

The package installs three binaries, `review`, `respond` and
`reviewrespond`. The words `init`, `save` and `hash` are reserved as the
first argument to `review`, so they run the subcommands below instead of
reviewing a file. To review a file named `hash`, write `./hash`.

### `npx review init`

```sh
npx review init [--force] [--yes] [--skills]
```

Install the five [skills](#skills) and write `.review.json`. See
[`init`](#start) for the details.

| Flag       | Meaning                                                 |
|------------|---------------------------------------------------------|
| `--yes`    | Write the default config without prompting.             |
| `--force`  | Overwrite `.review.json` and refresh the skills.        |
| `--skills` | Install the skills only. Cannot be combined with `--yes`. |

```sh
npx review init --skills
# -> .agents/skills/{review,respond,auditor,adversary,pragmatist}
#    linked from .claude/skills/
```

### `npx review save`

```sh
npx review save <auditor> <adversary> <pragmatist> [harness] \
    --target <path> [--spec <file>] -m <model> \
    [--effort <level>] [-o <folder>]

npx review save <answer> [harness] --target <path> [--spec <file>] \
    -m <model> [--effort <level>] [--file <path>] [--dry-run]

npx review save <answer> [harness] --response <file> \
    -m <model> [--effort <level>] [-o <folder>]
```

Validate a review or response that an agent wrote, then save it as
`review` or `respond` would. This is what the installed skills call. It does
not start a harness, does not retry, and does not read `.review.json`, so
`-m` is required. The `harness` and `--effort` are recorded in the front
matter.

Give exactly one of `--target` and `--response`.

* With `--target`, it saves a review of that spec or code. The three files
  are the Persona answers, in any order, and each one's `persona` field
  says which it is. Each is a JSON object with `persona`, `verdict`,
  `summary` and `findings`, and the shape is described in
  [rules.md](./skills/review/personas/rules.md). It writes the same
  [Review Folder](#review-folders) as `review`, Persona files first and
  then `README.md`, and prints its path. If any of the three is invalid or
  missing, nothing is written.
    - `--spec` and `-o` work as they do for [`review`](#npx-review).
* With `--target` and one answer, it saves that one Persona's review. The
  [Persona Skills](#persona-skills) call this form. See
  [One Persona](#one-persona) below.
* With `--response`, it saves the answer to a Review Document. The file is
  a JSON object with a `responses` array. It writes `response.md` exactly
  as [`respond`](#npx-respond) would for `<file>`, and prints its path.
  `--spec` cannot be used.

```sh
npx review save /tmp/auditor.json /tmp/adversary.json \
    /tmp/pragmatist.json --target docs/auth.md -m claude-opus-5-5
# -> .scratch/review/auth.md

npx review save /tmp/response.json \
    --response .scratch/review/auth.md -m claude-opus-5-5
# -> .scratch/review/auth.md/response.md
```

Run it from the repo root, since all paths are resolved from the current
directory.

#### One Persona

Given one answer file with `--target`, `review save` writes a single
Persona file, named after the answer's `persona` field. It goes in the
Target's default Review Folder as `<persona>.md`. If that name is taken,
it uses the first free one of `<persona>-2.md`, `<persona>-3.md` and so on.
It never overwrites a file, and never removes or edits the other files in
the folder, such as `README.md`, `response.md` or another Persona's file.
It does not write a `README.md`.

| Flag            | Meaning                                                  |
|-----------------|----------------------------------------------------------|
| `--file <path>` | Write to this file instead, relative to the current directory. An existing file there is an error. |
| `--dry-run`     | Check the answer and print the path it would write. Writes nothing. |

`-o` is for the three-answer form only, and cannot be combined with
`--file`. If the default folder holds a review of a different Target, or a
review of the Target is running, nothing is written. Use `--file` to save
somewhere else.

```sh
npx review save /tmp/auditor.json --target docs/auth.md \
    -m claude-opus-5-5 --dry-run
# -> .scratch/review/auth.md/auditor.md

npx review save /tmp/auditor.json --target docs/auth.md -m claude-opus-5-5
# -> .scratch/review/auth.md/auditor.md

npx review save /tmp/auditor.json --target docs/auth.md -m claude-opus-5-5
# -> .scratch/review/auth.md/auditor-2.md

npx review save /tmp/adversary.json claude --target src/run.ts \
    --spec docs/auth.md -m claude-opus-5-5 --effort high
# -> .scratch/review/run.ts/adversary.md

npx review save /tmp/auditor.json --target docs/auth.md \
    -m claude-opus-5-5 --file notes/auth-auditor.md
# -> notes/auth-auditor.md
```

### `npx review hash`

```sh
npx review hash <path> [-o <folder>]
```

Print the sha256 that a review of `<path>` would record, followed by a
newline, and nothing else. Compare it with the `sha256` in the front matter
of a review to tell whether the Target has changed since.

```sh
npx review hash docs/auth.md
npx review hash src/abc -o reviews/abc
```

A file hashes its bytes. A directory in a git repo gets a digest of the
files git knows about, leaving out the Review Root and the `-o` folder, so
pass the same `-o` you gave `review`. A directory outside a git repo has no
hash: the command prints nothing on stdout, explains on stderr and exits 1.
A path that cannot be read, or a directory with no files to review, also
exits 1. It starts no harness, reads no config and writes nothing.

### `npx review`

```sh
npx review <file> [harness] [-m <model>] [--effort <level>] [--code] [--spec <file>] [-o <folder>]
```

Run an adversarial review of a spec or of code. A `.md`, `.markdown` or
`.txt` file is a spec. A directory or any other file is code. The path of
the Review Folder is printed. What is reviewed is never modified.

The review is written to `.scratch/review/<base name>/`, for both kinds. The
base name keeps its extension, so `docs/auth.md` is reviewed in
`.scratch/review/auth.md/`. See [Review Folders](#review-folders).

Use `-o <folder>` (or `--out`) to name the Review Folder itself. It is
relative to the current directory and is created when missing.

```sh
npx review docs/auth.md -m claude-opus-5-5 -o reviews/auth
# -> reviews/auth
```

`--code` asserts that the path is code. It does not change how the path is
read: given a spec, the command fails before any harness starts.

| Argument                | Meaning                                         |
|-------------------------|-------------------------------------------------|
| `<file>`                | The file or directory to review. Required.      |
| `[harness]`             | `claude`, `codex` or `pi`. Inferred if omitted. |
| `-m`, `--model <model>` | Model ID or alias. Required without config.     |
| `--effort <level>`      | Reasoning effort, in the harness's own levels.  |
| `--spec <file>`         | Spec to check code against. Code review only.   |
| `--code`                | Fail unless the file is code.                   |
| `-o`, `--out <folder>`  | The Review Folder to write.                     |

Without `-m`, the settings come from the `reviewer` block in
[`.review.json`](#reviewjson).

If a Persona's output is not a valid answer, that Persona is tried again,
up to 3 attempts in total, with the validation errors added to the prompt.
If every attempt fails, the raw output is kept in `<persona>.failed.log` in
the Review Folder, and the command exits with an error.

```sh
npx review docs/auth.md -m claude-opus-5-5
# -> .scratch/review/auth.md
```

### `npx respond`

```sh
npx respond <review document> [harness] [-m <model>] [--effort <level>] [-o <folder>]
```

Check a Review Document against the repo and answer each point in it. The
document can be any review feedback: one of ours, a colleague's review, a
dump of PR comments. `respond` works out on its own what the feedback is
about. It is read-only. The arguments work the same way as for
[`review`](#npx-review), and the settings come from the `responder` block
in `.review.json` when `-m` is absent.

The response is `response.md`, and its path is printed. Running it again
overwrites `response.md`. Failed output is kept in `response.failed.log`
beside it.

* Our own review: give the Review Folder, or a file in it (`README.md` or a
  Persona file). A folder must hold a `README.md`. `response.md` goes into
  that folder, its `README.md` links to it, and the Target named in the front
  matter is added to the prompt.
* Any other file: `response.md` goes into
  `.scratch/review/<base name>/`, where the base name keeps its extension.
  A directory that is not a Review Folder is an error.

`-o <folder>` names the folder that `response.md` goes into. A folder that
belongs to a different input or Target is refused, and the error asks for
`-o`.

```sh
npx respond .scratch/review/auth.md -m claude-opus-5-5
# -> .scratch/review/auth.md/response.md

npx respond pr-comments.md -m claude-opus-5-5
# -> .scratch/review/pr-comments.md/response.md
```

### `npx reviewrespond`

Run the review then immediately run a `respond` on the output. A properly
configured `.review.json` file is required, because this does not take command
line arguments for model, harness, etc.

```sh
npx reviewrespond <target> [--code] [--spec <file>] [-o <folder>]
```

The review runs as [`review`](#npx-review) does, with the
`reviewer` block of [`.review.json`](#reviewjson), and the response then
runs on the Review Folder it wrote, with the `responder` block.

Flags `--code`, `--spec` and `-o` work as they do for
[`review`](#npx-review). `-o` names the one folder that both steps write.

```sh
npx reviewrespond docs/auth.md
# -> .scratch/review/auth.md
# -> .scratch/review/auth.md/response.md

npx reviewrespond src/abc --code -o reviews/abc
# -> reviews/abc
# -> reviews/abc/response.md
```

The Review Folder is printed when the review ends, and the path of
`response.md` when the response ends. A failure exits with status 1. If the
review fails, no response is started. If the response fails, the review is
kept, and [`respond`](#npx-respond) can be run on its folder.

`npx reviewrespond` only runs this package when it is installed in the
project, since another package on npm may have the same name.

## Skills

This comes with five skills: [review](./skills/review/SKILL.md),
[respond](./skills/respond/SKILL.md), and one Persona Skill for each
reviewer, [auditor](./skills/auditor/SKILL.md),
[adversary](./skills/adversary/SKILL.md) and
[pragmatist](./skills/pragmatist/SKILL.md). All of them have
`disable-model-invocation: true`, so they will not be triggered unless
explicitly called.

All five are installed by `npx review init`. You can also use the CLI
`npx skills add ...` to install any of them without installing the full
package.

### Install All Skills

```sh
npx skills add nichoth/review --all
```

### Review Skill

```sh
npx skills add nichoth/review --skill review
```

### Respond Skill

```sh
npx skills add nichoth/review --skill respond
```

### Persona Skills

Each Persona is also a skill of its own, for when you want one lens
instead of the full panel: the Auditor for technical correctness, the
Adversary for security, or the Pragmatist for maintainability. Install one
with:

```sh
npx skills add nichoth/review --skill auditor
npx skills add nichoth/review --skill adversary
npx skills add nichoth/review --skill pragmatist
```

In Claude Code, call one with a Target, and for code an optional Spec to
check it against:

```
/auditor docs/auth.md
/adversary src/run.ts
/pragmatist src/run.ts docs/auth.md
```

The Target kind is picked as `review` picks it: a `.md`, `.markdown` or
`.txt` file is a Spec, and any other file or a directory is Code. The agent
does the review itself, in the session, through that Persona's lane only.
It edits nothing in the repo.

The findings are shown in the conversation. Then the skill asks one
question: save the report to a path such as
`.scratch/review/auth.md/auditor.md`? Answer yes, no, or another path,
relative to the repo root. Saving goes through
[`review save`](#one-persona) with one answer, so it never replaces a file:
if `auditor.md` is already there, the report goes to `auditor-2.md`, and
the rest of the Review Folder is left as it is.

These names are generic, so they may clash with a skill you already have.
`npx skills add` can install one under another name with `--rename`.

## Develop

### Build

```sh
npm run build
```

### Test

Build, then run every file in `test/` with `node --test`.

```sh
npm test
```

The tests run the built CLI as a child process, with a fake harness from
`test/helpers/fake-harness.ts` first on the `PATH`, so no real harness or
model is needed.

To run a single test file, build first, then:

```sh
node --test test/review.test.ts
```

### Run the CLI locally

Run the built binaries directly from `dist/cli/`:

```sh
node ./dist/cli/review.js docs/auth.md -m claude-opus-5-5
node ./dist/cli/respond.js .scratch/review/auth.md -m claude-opus-5-5
```

Or link the package so `review`, `respond` and `reviewrespond` are on your
`PATH`:

```sh
npm link
```

### Run the example

Build, then review `example/spec.md` with Claude Sonnet. This calls the
real `claude` harness, so it must be installed and signed in.

```sh
npm start
```

Pass a different model after `--`:

```sh
npm start -- -m opus
```

The review is written to `.scratch/review/spec.md/`.

### Run the response

```sh
npm run respond
```

```sh
node ./dist/cli/respond.js .scratch/review/spec.md -m gpt-6.1-terra --effort high
```

## Requirements

The harness you use (`claude`, `codex`, `pi`, ...) must be installed and on
your `PATH`. `review` does not call model APIs or handle API keys; auth and
billing come from the harness you already have set up.

## See Also

* [Verification-Driven Development (VDD)](https://gist.github.com/dollspace-gay/45c95ebfb5a3a3bae84d8bebd662cc25)
* [addyosmani/adverse](https://github.com/addyosmani/adverse)
* [tstack/sol-loop](https://github.com/t3dotgg/tstack/blob/main/skills/sol-loop/SKILL.md)
