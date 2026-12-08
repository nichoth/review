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
  * [Review it again](#review-it-again)
  * [Set the reasoning effort](#set-the-reasoning-effort)
  * [Choose the harness](#choose-the-harness)
  * [Model names](#model-names)
  * [Use a `tiiny` device model with `pi`](#use-a-tiiny-device-model-with-pi)
- [Commands](#commands)
  * [`npx review`](#npx-review)
  * [`npx review init`](#npx-review-init)
  * [`npx review save`](#npx-review-save)
  * [`npx respond`](#npx-respond)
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

The `<file>` arg is the spec for `review` or the review for `respond`.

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

The long form of the flag works the same way:

```sh
npx review docs/auth.md pi --model tiiny/RadixArk/DaisyRose-27B-Turbo
```

## Commands

The package installs two binaries, `review` and `respond`. The words
`init` and `save` are reserved as the first argument to `review`, so they
run the subcommands below instead of reviewing a file.

### `npx review`

```sh
npx review <spec> [harness] [-m <model>] [--effort <level>]
```

Run an adversarial review of a spec. The review is
written next to the spec as `<spec>.review-<n>.json`, and its path is
printed. The spec is never modified.

| Argument                | Meaning                                         |
|-------------------------|-------------------------------------------------|
| `<spec>`                | The file to review. Required.                   |
| `[harness]`             | `claude`, `codex` or `pi`. Inferred if omitted. |
| `-m`, `--model <model>` | Model ID or alias. Required without config.     |
| `--effort <level>`      | Reasoning effort, in the harness's own levels.  |

Without `-m`, the settings come from the `reviewer` block in
[`.review.json`](#reviewjson).

If the harness output is not a valid review, the command tries again,
up to 3 attempts in total, with the validation errors added to the prompt.
If every attempt fails, the raw output is kept in
`<spec>.review-<n>.failed.log` and the command exits with an error.

```sh
npx review docs/auth.md -m claude-opus-5-5
# -> docs/auth.review-1.json
```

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
npx review save <file> [harness] -m <model> [--effort <level>]
```

Validate a review or response that an agent wrote, then save it as
the next numbered file. This is what the installed skills call. It does
not start a harness, does not retry, and does not read `.review.json`, so
`-m` is required. The `harness` and `--effort` are recorded in the file
header.

`<file>` is a JSON object with exactly one of `findings` or `responses`.

* With `findings`, it is a review. It needs a `spec` field, a path
  relative to the current directory, and is written as
  `<spec>.review-<n>.json`.
* With `responses`, it is a response. It needs a `review` field, the
  path to an existing review file, and is written as
  `<review>.response-<m>.json`.

```sh
npx review save /tmp/review-content.json -m claude-opus-5-5
```

Run it from the repo root, since `spec` and `review` are resolved from
the current directory.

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

```sh
npx respond docs/auth.review-1.json -m claude-opus-5-5
# -> docs/auth.review-1.response-1.json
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
