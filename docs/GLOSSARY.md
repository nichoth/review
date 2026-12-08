# Glossary

The canonical vocabulary for this project. The glossary leads and the code
follows: if a file or identifier disagrees with an entry here, rename the
code. Decisions live in [ADRs](adr/INDEX.md).

Sections are ordered by who uses the word. Users say Product and CLI terms;
only contributors say Backend terms. Within a section, terms are in
conceptual order, not alphabetical.

## CLI

**`review`** -- The command that writes a review of a Target. Takes the
path of a Target, an optional harness, a model and an optional effort
level. See
[ADR-008](adr/ADR-008-cli-model-flag-and-respond.md).

**`respond`** -- The command that writes a response to a review. Takes a
review file and the same other arguments as `review`. See
[ADR-008](adr/ADR-008-cli-model-flag-and-respond.md).

**Review Number** -- The `<n>` in a review file name. It counts the
reviews written for one Target name in one directory, starting at 1. See
[ADR-005](adr/ADR-005-one-review-per-run-numbered-file.md).

**Response Number** -- The `<m>` in a response file name. It counts the
responses written to one review, starting at 1. See
[ADR-009](adr/ADR-009-json-review-and-response-files.md).

**Review Config** -- The `.review.json` file at the root of a repo. It
names the model, and optionally the harness and effort, for the
reviewer (used by `review`) and the responder (used by `respond`), so
`-m` can be left out. Written by `review init`. See
[ADR-011](adr/ADR-011-review-config-file.md).

## Product

**Target** -- The thing a review is of. It has two kinds, Spec and Code.
The tool reads it and never modifies it.

**Spec** -- One kind of Target: a markdown or text file that describes
what to build. A code review may also be given a Spec to check the Code
against.

**Code** -- The other kind of Target: one file or one directory of code.

**Adversarial Review** -- A review that looks for problems in a Target
rather than approving it. This is the only kind of review the tool runs.

**Review** -- The output of one run: findings about a Target from one
model, written to a review file.

**Review File** -- The JSON file a review is written to, named
`<target>.review-<n>.json`. A spec review is written next to its Spec, and
a code review in `.scratch/` by default. `--out` names another directory
for either. Never changed after it is written. See [ADR-009](adr/ADR-009-json-review-and-response-files.md).

**Finding** -- One problem the reviewer reports about a Target, with an id
such as `F-001` and a severity of high, medium or low. In a code review it
also names the Persona that reported it. Findings have no status of their
own; whether one holds up is said in a response.

**Response** -- The output of one `respond` run: a verdict on every
finding of one review, checked against the Target and the repo. Read-only,
like a review.

**Verdict** -- A response's judgment of one finding: confirmed, partly
confirmed, rejected or needs info.

**Response File** -- The JSON file a response is written to, next to the
review it answers, named `<target>.review-<n>.response-<m>.json`. See
[ADR-009](adr/ADR-009-json-review-and-response-files.md).

**Reviewer** -- The model and harness that produce a review. It is read-only:
it reads the Target and the repo and changes nothing.

**Persona** -- One reviewer role with its own prompt and its own lane,
used to review Code. There are three: Auditor (correctness), Adversary
(security) and Pragmatist (maintainability).

**Model** -- The LLM that does the review, named by its full model ID
(e.g. `claude-opus-5-5`). Required.

**Model Alias** -- A bare short name for a model, e.g. `opus`. The tool
expands it to a full model ID before running, e.g. `opus` ->
`claude-opus-5-5`. See
[ADR-007](adr/ADR-007-expand-model-aliases.md).

**Harness** -- The agent CLI that runs the model, e.g. `claude`, `codex`,
`pi`. Optional; inferred from the model when omitted. See
[ADR-003](adr/ADR-003-review-through-harness-clis.md) and
[ADR-004](adr/ADR-004-infer-harness-from-model.md).

**Effort** -- How hard the model reasons, set with `--effort`. Each harness
accepts its own set of levels.

## Backend

**ADR (Architecture Decision Record)** -- One recorded design decision, in
`docs/adr/`. See [the index](adr/INDEX.md).

**Harness Adapter** -- The code for one harness that turns a model and an
effort level into that harness's non-interactive command line, and reads
the review back from its output.

**Harness Inference** -- Choosing a harness from the model name when none
is given. An unknown model is an error, never a guess. See
[ADR-004](adr/ADR-004-infer-harness-from-model.md).

**Effort Ladder** -- The ordered effort levels one harness accepts, e.g.
`low` to `max` for `claude`, `low` to `high` for `codex`.
