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

Command `npx review init` also installs 2 skills: `review` and `respond`.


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
  * [Review directories](#review-directories)
  * [Set the reasoning effort](#set-the-reasoning-effort)
  * [Choose the harness](#choose-the-harness)
  * [Model names](#model-names)
  * [Use a `tiiny` device model with `pi`](#use-a-tiiny-device-model-with-pi)
- [Commands](#commands)
  * [`npx review init`](#npx-review-init)
  * [`npx review save`](#npx-review-save)
  * [`npx review`](#npx-review)
  * [`npx respond`](#npx-respond)
  * [`npx reviewrespond`](#npx-reviewrespond)
- [Skills](#skills)
  * [Install Both Skills](#install-both-skills)
  * [Review Skill](#review-skill)
  * [Respond Skill](#respond-skill)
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

This installs the `review` and `respond` skills in `.agents/skills/` and
links them from `.claude/skills/`. It then prompts for a model, harness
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
npx review docs/auth.md          # -> docs/auth/review_01
npx respond docs/auth/review_01
```

## Use

```sh
npx review <file> [harness] [-m <model>] [--effort <level>]
npx respond <review dir> [harness] [-m <model>] [--effort <level>]
```

By default this runs 1 review per invocation (does not run in a loop).

The `<file>` arg of `review` is a spec, a code file or a directory. The
`<review dir>` arg of `respond` is a directory that `review` wrote.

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

Will write a new [review directory](#review-directories),
`.scratch/abc/spec/review_01/`.

### Review with Codex

```sh
npx review .scratch/abc/spec.md -m gpt-6.1-terra --effort high
```

### Respond with Codex

```sh
npx respond .scratch/abc/spec/review_01 codex -m gpt-6.1-terra
```

Will write a new file, `.scratch/abc/spec/review_01/response_01.json`.

### Review a spec

Run an adversarial review of `docs/auth.md` with Opus. The harness is
inferred from the model name, so this runs through `claude`.

```sh
npx review docs/auth.md -m claude-opus-5-5
```

The review is written next to the spec, in `docs/auth/review_01/`. The
spec itself is never modified.

### Review code

With the models set in [`.review.json`](#reviewjson):

```sh
npx review src/run.ts              # -> .scratch/run.ts/review_01
npx review ./src/abc/              # -> .scratch/abc/review_01
npx review src/abc --spec docs/abc.md      # -> .scratch/abc/review_02
npx review src/abc --code --out reviews    # -> reviews/abc/review_01
npx respond .scratch/abc/review_01
```

Without a config file, name the model with `-m`:

```sh
npx review src/run.ts -m claude-opus-5-5  # -> .scratch/run.ts/review_01
npx review src/abc/ -m claude-opus-5-5    # -> .scratch/abc/review_01
npx review . -m claude-opus-5-5           # named after this directory
```

A code review is written under `.scratch/` in the current directory. The
harness starts in the current directory, so it loads the repo's own
instructions. Targets with the same base name share one folder and one
review number sequence.

The review of a directory covers every file under it. In a git repo,
`codeSha256` is a digest of the files git knows about there (tracked, plus
untracked and not ignored), leaving out the directory the review is written
to. If `--out` names the reviewed directory itself, only the review
directories of this target are left out. Outside a git
repo `codeSha256` is `null`. A directory with no files to review, including
one that git ignores entirely, is an error.

To check the code against what a spec requires, pass the spec with
`--spec`:

```sh
npx review src/run.ts --spec docs/run.md -m claude-opus-5-5
```

All three Personas are given the spec, and the Auditor also reports where
the code does not conform to it. `review.json` records `spec` and
`specSha256` beside `code` and `codeSha256`.

Answer a code review the same way as a spec review:

```sh
npx respond .scratch/run.ts/review_01 -m claude-opus-5-5
# -> .scratch/run.ts/review_01/response_01.json
```

The Persona prompts are adapted from
[addyosmani/adverse](https://github.com/addyosmani/adverse) (MIT).

### Review it again

Each run writes a new, numbered review directory.

```sh
npx review docs/auth.md -m claude-opus-5-5  # -> docs/auth/review_01
# ...revise the spec...
npx review docs/auth.md -m claude-opus-5-5  # -> docs/auth/review_02
npx review docs/auth.md -m gpt-6.1-terra    # -> docs/auth/review_03
```

The directory name does not say which model wrote the review. That is
recorded in each file in it.

### Review directories

Every review, of a spec or of code, is run by three reviewers, called
Personas, which read the target separately and at the same time:

| Persona    | Looks for, in code | Looks for, in a spec                 |
|------------|--------------------|--------------------------------------|
| Auditor    | correctness        | contradictions, gaps and ambiguity   |
| Adversary  | security           | abuse cases and failure modes        |
| Pragmatist | maintainability    | feasibility, scope and complexity    |

This starts the harness three times. A run writes one directory:

```
.scratch/run.ts/review_01/
    auditor.json       # each Persona's own report
    adversary.json
    pragmatist.json
    review.json        # all the findings, which `respond` reads
    response_01.json   # added by `respond`
```

A Persona file is written as soon as that Persona finishes. It has the
model, harness and effort of the run, a `verdict` (`approve`, `conditional`
or `reject`), a `summary` and `findings`. A finding has an `id`, such as
`AUD-001`, `ADV-001` or `PRA-001`, and a `severity` (`critical`, `warning`
or `info`).

`review.json` is written last, with every finding, the Persona that
reported it, and the three verdicts. There is no overall verdict.

If any Persona fails, the command exits with an error and writes no
`review.json`. The files of the Personas that finished are kept. A review
directory with nothing in it is removed.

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
`reviewrespond`. The words `init` and `save` are reserved as the first
argument to `review`, so they run the subcommands below instead of reviewing a file.


### `npx review init`

```sh
npx review init [--force] [--yes] [--skills]
```

Install the `review` and `respond` skills and write `.review.json`. See
[`init`](#init) for the details.

| Flag       | Meaning                                                 |
|------------|---------------------------------------------------------|
| `--yes`    | Write the default config without prompting.             |
| `--force`  | Overwrite `.review.json` and refresh the skills.        |
| `--skills` | Install the skills only. Cannot be combined with `--yes`. |

### `npx review save`

```sh
npx review save <auditor> <adversary> <pragmatist> [harness] \
    --target <path> [--spec <file>] -m <model> \
    [--effort <level>] [--out <dir>]

npx review save <response> [harness] --review <review dir> \
    -m <model> [--effort <level>]
```

Validate a review or response that an agent wrote, then save it as
`review` or `respond` would. This is what the installed skills call. It does
not start a harness, does not retry, and does not read `.review.json`, so
`-m` is required. The `harness` and `--effort` are recorded in the file
header.

Give exactly one of `--target` and `--review`.

* With `--target`, it saves a review of that spec or code. The three files
  are the Persona answers, in any order, and each one's `persona` field
  says which it is. Each is a JSON object with `persona`, `verdict`,
  `summary` and `findings`, and the shape is described in
  [rules.md](./skills/review/personas/rules.md). It writes the same
  [review directory](#review-directories) as `review` and prints its path.
  If any of the three is invalid or missing, nothing is written.
    - `--spec` and `--out` work as they do for [`review`](#npx-review).
* With `--review`, it saves a response. The file is a JSON object with a
  `responses` array, one entry for each finding in that directory's
  `review.json`. It writes `response_<MM>.json` there and prints its path.
  The code or spec that the review names must still exist. `--out` and
  `--spec` cannot be used.

```sh
npx review save /tmp/auditor.json /tmp/adversary.json \
    /tmp/pragmatist.json --target docs/auth.md -m claude-opus-5-5
# -> docs/auth/review_01

npx review save /tmp/response.json --review docs/auth/review_01 \
    -m claude-opus-5-5
# -> docs/auth/review_01/response_01.json
```

Run it from the repo root, since all paths are resolved from the current
directory.

### `npx review`

```sh
npx review <file> [harness] [-m <model>] [--effort <level>] [--code] [--spec <file>] [--out <dir>]
```

Run an adversarial review of a spec or of code. A `.md`, `.markdown` or
`.txt` file is a spec. A directory or any other file is code. The path of
the review directory is printed. What is reviewed is never modified.

A spec review is written next to the spec, in `<spec name>/review_<NN>/`,
where the name has no extension. A code review is written in
`.scratch/<target name>/review_<NN>/`, where the name of a file keeps its
extension. See [Review directories](#review-directories).

Use `--out <dir>` to write either kind of review into
`<dir>/<target name>/review_<NN>/`. It is relative to the current directory
and is created when missing. The `spec` or `code` path in `review.json` is
relative to the review directory, so `respond` can still find it.

```sh
npx review docs/auth.md -m claude-opus-5-5 --out reviews
# -> reviews/auth/review_01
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
| `--out <dir>`           | Directory to write the review into.             |

Without `-m`, the settings come from the `reviewer` block in
[`.review.json`](#reviewjson).

If a Persona's output is not a valid answer, that Persona is tried again,
up to 3 attempts in total, with the validation errors added to the prompt.
If every attempt fails, the raw output is kept in `<persona>.failed.log` in
the review directory, and the command exits with an error.

```sh
npx review docs/auth.md -m claude-opus-5-5
# -> docs/auth/review_01
```

### `npx respond`

```sh
npx respond <review dir> [harness] [-m <model>] [--effort <level>]
```

Answer each finding in the `review.json` of a review directory. A directory
without one is refused. The arguments work the same way as
for [`review`](#review), and the settings come from the `responder` block
in `.review.json` when `-m` is absent.

The response is written into the review directory as `response_<MM>.json`,
and its path is printed. A review can have any number of responses. If the
spec changed since the review was written, `respond` prints a warning and
records `specChanged: true` in the response. Failed output is kept in
`response_<MM>.failed.log` in the same directory.

The response to a code review has `code` and `codeChanged`, and has `spec`
and `specChanged` only when the review had a spec. `codeChanged` is `null`
when the review has no `codeSha256`. The harness starts in the current
directory, not the review's.

```sh
npx respond docs/auth/review_01 -m claude-opus-5-5
# -> docs/auth/review_01/response_01.json
```

### `npx reviewrespond`

Run the review then immediately run a `respond` on the output. A properly
configured `.review.json` file is required, because this does not take command
line arguments for model, harness, etc.

```sh
npx reviewrespond <target> [--code] [--spec <file>] [--out <dir>]
```

The review runs as [`review`](#npx-review) does, with the `reviewer` block of
[`.review.json`](#reviewjson).

Flags `--code`, `--spec` and `--out` work as they do for [`review`](#npx-review).

```sh
npx reviewrespond docs/auth.md
# -> docs/auth/review_01
# -> docs/auth/review_01/response_01.json

npx reviewrespond src/run.ts --spec docs/run.md
# -> .scratch/run.ts/review_01
# -> .scratch/run.ts/review_01/response_01.json

npx reviewrespond src/abc --code --out reviews
# -> reviews/abc/review_01
# -> reviews/abc/review_01/response_01.json
```

The review directory is printed when the review ends, and the path of the
response file when the response ends. A failure exits with status 1. If the
review fails, no response is started. If the response fails, the review is
kept, and [`respond`](#npx-respond) can be run on its directory.

`npx reviewrespond` only runs this package when it is installed in the
project, since another package on npm may have the same name.

## Skills

This comes with two skills, [review](./skills/review/SKILL.md) and
[respond](./skills/respond/SKILL.md). Both have `disable-model-invocation: true`,
so they will not be triggered unless explicitly called.

Both skills are installed by `npx review init`. You can also use the CLI
`npx skills add ...` to install either without installing the full package.

### Install Both Skills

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
node ./dist/cli/respond.js docs/auth/review_01 -m claude-opus-5-5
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

The review is written to `example/spec/review_<NN>/`, which git
ignores.

### Run the response

```sh
npm run respond
```

```sh
node ./dist/cli/respond.js ./example/spec/review_01 -m gpt-6.1-terra --effort high
```

## Requirements

The harness you use (`claude`, `codex`, `pi`, ...) must be installed and on
your `PATH`. `review` does not call model APIs or handle API keys; auth and
billing come from the harness you already have set up.

## See Also

* [Verification-Driven Development (VDD)](https://gist.github.com/dollspace-gay/45c95ebfb5a3a3bae84d8bebd662cc25)
* [addyosmani/adverse](https://github.com/addyosmani/adverse)
* [tstack/sol-loop](https://github.com/t3dotgg/tstack/blob/main/skills/sol-loop/SKILL.md)
