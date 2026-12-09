# review

[![semantic versioning](https://img.shields.io/badge/semver-2.0.0-blue?logo=semver&style=flat-square)](https://semver.org/)
[![types](https://img.shields.io/npm/types/msgpackr?style=flat-square)](README.md)
[![install size](https://flat.badgen.net/packagephobia/install/@nichoth/review?cache-control=no-cache)](https://packagephobia.com/result?p=@nichoth/review)
[![license](https://img.shields.io/badge/license-MIT-brightgreen.svg?style=flat-square)](LICENSE)


A command line tool for automated code review. This package includes two
commands: `review` and `respond`.

This uses the harness apps already on your machine. Command `npx review init`
will prompt you for the harness and models to use, and save settings in
a `.review.json` file.

Command `npx review init` also installs 2 skills: `review` and `respond`.


<details><summary><h2>Contents</h2></summary>

<!-- toc -->

- [Install](#install)
- [Use](#use)
- [`init`](#init)
- [`.review.json`](#reviewjson)
- [Examples](#examples)
  * [Review with Claude harness](#review-with-claude-harness)
  * [Respond with Codex](#respond-with-codex)
  * [Review a spec](#review-a-spec)
  * [Review code](#review-code)
  * [Review it again](#review-it-again)
  * [Set the reasoning effort](#set-the-reasoning-effort)
  * [Choose the harness](#choose-the-harness)
  * [Model names](#model-names)
  * [Use a `tiiny` device model with `pi`](#use-a-tiiny-device-model-with-pi)
- [Commands](#commands)
  * [`npx review init`](#npx-review-init)
  * [`npx review save`](#npx-review-save)
  * [`npx review`](#npx-review)
  * [`npx respond`](#npx-respond)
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

## Use

```sh
npx review <file> [harness] [-m <model>] [--effort <level>]
npx respond <file> [harness] [-m <model>] [--effort <level>]
```

By default this runs 1 review per invocation (does not run in a loop).

The `<file>` arg is a spec, a code file or a directory for `review`, or the review for
`respond`.

The `[harness]` arg is optional. When no harness is configured or given,
it is inferred from the model. If it cannot be inferred, the command exits
with an error. Inference maps known model names to harnesses.

Set the model in `.review.json` or pass it as `-m <model>` or
`--model <model>`. It can be a full model ID, eg `claude-opus-5-5`, or a
bare alias like `opus`. See [Model names](#model-names).

## `init`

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
[in .review.json](#reviewjson). The `harness` is optional, and `effort` may be a
string or `null`. Missing or null effort uses the harness default.
No other keys are allowed.

Both commands look for `.review.json` from the current directory upward.

With argument `-m`, all settings come from the command line, and the file
supplies none of them. The file is still validated strictly, including both
role blocks, even when `-m` is passed. `review save` does not read the config
and still requires `-m`.

Once configured, run:

```sh
npx review docs/auth.md
npx respond docs/auth.review-1.json
```

## Examples

### Review with Claude harness

```sh
npx review .scratch/abc/spec.md -m claude-opus-5-5 --effort high
```

Will write a new file, `./.scratch/abc/spec.review-1.json`.

### Respond with Codex

```sh
npx respond .scratch/abc/spec.review-1.json codex -m gpt-6.1-terra
```

Will write a new file, `.scratch/abc/spec.review-1.response-1.json`.

### Review a spec

Run an adversarial review of `docs/auth.md` with Opus. The harness is
inferred from the model name, so this runs through `claude`.

```sh
npx review docs/auth.md -m claude-opus-5-5
```

The review is written next to the spec, as `docs/auth.review-1.json`. The
spec itself is never modified.

### Review code

With the models set in [`.review.json`](#reviewjson):

```sh
npx review src/run.ts              # -> .scratch/run.ts.review-1.json
npx review ./src/abc/              # -> .scratch/abc.review-1.json
npx review src/abc --spec docs/abc.md
npx review src/abc --code --out reviews
npx respond .scratch/abc.review-1.json
```

Without a config file, name the model with `-m`:

```sh
npx review src/run.ts -m claude-opus-5-5  # -> .scratch/run.ts.review-1.json
npx review src/abc/ -m claude-opus-5-5    # -> .scratch/abc.review-1.json
npx review . -m claude-opus-5-5           # named after this directory
```

Three reviewers, called Personas, read the code separately: the Auditor
(correctness), the Adversary (security) and the Pragmatist
(maintainability). This starts the harness three times, so it costs about
three times a spec review. Their findings are merged into one review file,
written to `.scratch/` in the current directory, and each finding names its
`persona`. If any one of the three fails, no review is written. The
harness starts in the current directory, so it loads the repo's own
instructions. Targets with the same base name share one review number
sequence.

The review of a directory covers every file under it. In a git repo,
`codeSha256` is a digest of the files git knows about there (tracked, plus
untracked and not ignored), leaving out the directory the review is written
to. If `--out` names the reviewed directory itself, only the review,
response and failed log files directly in it are left out. Outside a git
repo `codeSha256` is `null`. A directory with no files to review, including
one that git ignores entirely, is an error.

To check the code against what a spec requires, pass the spec with
`--spec`:

```sh
npx review src/run.ts --spec docs/run.md -m claude-opus-5-5
```

All three Personas are given the spec, and the Auditor also reports where
the code does not conform to it. The review file records `spec` and
`specSha256` beside `code` and `codeSha256`.

Answer a code review the same way as a spec review:

```sh
npx respond .scratch/run.ts.review-1.json -m claude-opus-5-5
# -> .scratch/run.ts.review-1.response-1.json
```

The Persona prompts are adapted from
[addyosmani/adverse](https://github.com/addyosmani/adverse) (MIT).

### Review it again

Each run writes a new, numbered review file.

```sh
npx review docs/auth.md -m claude-opus-5-5  # -> docs/auth.review-1.json
# ...revise the spec...
npx review docs/auth.md -m claude-opus-5-5  # -> docs/auth.review-2.json
npx review docs/auth.md -m gpt-6.1-terra    # -> docs/auth.review-3.json
```

The file name does not say which model wrote the review. That is recorded
in the header of the review file.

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

The package installs two binaries, `review` and `respond`. The words
`init` and `save` are reserved as the first argument to `review`, so they
run the subcommands below instead of reviewing a file.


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
npx review save <file> [harness] -m <model> [--effort <level>] [--out <dir>]
```

Validate a review or response that an agent wrote, then save it as
the next numbered file. This is what the installed skills call. It does
not start a harness, does not retry, and does not read `.review.json`, so
`-m` is required. The `harness` and `--effort` are recorded in the file
header.

`<file>` is a JSON object with exactly one of `findings` or `responses`.

* With `findings`, it is a review of a spec or of code.
    - A spec review needs a `spec` field and is written next to the spec
      as `<spec>.review-<n>.json`.
    - A code review needs a `code` field, naming a file or a directory,
      and may have a `spec` field too. Each finding needs a `persona`:
      `Auditor`, `Adversary` or `Pragmatist`. It is written as
      `.scratch/<name>.review-<n>.json`.
    - The `spec` and `code` paths are relative to the current directory.
      Use `--out <dir>` to write the review into another directory.
* With `responses`, it is a response. It needs a `review` field, the
  path to an existing review file, and is written as
  `<review>.response-<m>.json`. It records the same fields as
  [`respond`](#npx-respond), and the code or spec that the review names
  must still exist.

```sh
npx review save /tmp/review-content.json -m claude-opus-5-5
```

Run it from the repo root, since `spec`, `code` and `review` are
resolved from the current directory.

### `npx review`

```sh
npx review <file> [harness] [-m <model>] [--effort <level>] [--code] [--spec <file>] [--out <dir>]
```

Run an adversarial review of a spec or of code. A `.md`, `.markdown` or
`.txt` file is a spec. A directory or any other file is code. The path of
the review is printed. What is reviewed is never modified.

A spec review is written next to the spec as `<spec>.review-<n>.json`. A
code review is described in [Review code](#review-code).

Use `--out <dir>` to write either kind of review, and any failed log, into
another directory. It is relative to the current directory and is created
when missing. The `spec` or `code` path in the review file is relative to
that file's directory, so `respond` can still find it.

```sh
npx review docs/auth.md -m claude-opus-5-5 --out reviews
# -> reviews/auth.review-1.json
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

If the harness output is not a valid review, the command tries again,
up to 3 attempts in total, with the validation errors added to the prompt.
If every attempt fails, the raw output is kept in
`<name>.review-<n>.failed.log`, where the review would have gone, and the
command exits with an error.

```sh
npx review docs/auth.md -m claude-opus-5-5
# -> docs/auth.review-1.json
```

### `npx respond`

```sh
npx respond <review> [harness] [-m <model>] [--effort <level>]
```

Answer each finding in a review file. The arguments work the same way as
for [`review`](#review), and the settings come from the `responder` block
in `.review.json` when `-m` is absent.

The response is written next to the review as
`<review>.response-<m>.json`. If the spec changed since the review was
written, `respond` prints a warning and records `specChanged: true` in the
response. Failed output is kept in `<review>.response-<m>.failed.log`.

The response to a code review has `code` and `codeChanged`, and has `spec`
and `specChanged` only when the review had a spec. `codeChanged` is `null`
when the review has no `codeSha256`. The harness starts in the current
directory, not the review's.

```sh
npx respond docs/auth.review-1.json -m claude-opus-5-5
# -> docs/auth.review-1.response-1.json
```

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
node ./dist/cli/respond.js docs/auth.review-1.json -m claude-opus-5-5
```

Or link the package so `review` and `respond` are on your `PATH`:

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

The review is written to `example/spec.review-<n>.json`, which git
ignores.

### Run the response

```sh
npm run respond
```

```sh
node ./dist/cli/respond.js ./example/spec.review-1.json -m gpt-6.1-terra --effort high
```

## Requirements

The harness you use (`claude`, `codex`, `pi`, ...) must be installed and on
your `PATH`. `review` does not call model APIs or handle API keys; auth and
billing come from the harness you already have set up.

## See Also

* [Verification-Driven Development (VDD)](https://gist.github.com/dollspace-gay/45c95ebfb5a3a3bae84d8bebd662cc25)
* [addyosmani/adverse](https://github.com/addyosmani/adverse)
* [tstack/sol-loop](https://github.com/t3dotgg/tstack/blob/main/skills/sol-loop/SKILL.md)
