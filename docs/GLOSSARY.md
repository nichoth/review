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

**`respond`** -- The command that writes a response to a Review Document.
Takes one path and the same other arguments as `review`. See
[ADR-008](adr/ADR-008-cli-model-flag-and-respond.md) and
[ADR-019](adr/ADR-019-respond-takes-any-review-document.md).

**`review hash`** -- The subcommand that prints the sha256 a review of a
path would record. `hash` is a reserved first argument of `review`. See
[ADR-020](adr/ADR-020-review-hash.md).

**`reviewrespond`** -- The command that writes a review of a Target and
then a response to that review, with the reviewer and responder from the
Review Config. Takes the Target flags of `review`, and no model, harness
or effort. See [ADR-016](adr/ADR-016-reviewrespond.md).

**Review Root** -- `.scratch/review/` in the current directory, where
everything the tool writes goes. See
[ADR-018](adr/ADR-018-review-root-and-review-folders.md).

**Review Number** -- Retired. Reviews are no longer numbered; a re-review
replaces its Review Folder.

**Response Number** -- Retired. A response overwrites `response.md`.

**Review Config** -- The `.review.json` file at the root of a repo. It
names the model, and optionally the harness and effort, for the
reviewer (used by `review` and `reviewrespond`) and the responder (used
by `respond` and `reviewrespond`), so `-m` can be left out. Written by
`review init`. See [ADR-011](adr/ADR-011-review-config-file.md) and
[ADR-016](adr/ADR-016-reviewrespond.md).

**Progress Display** -- The live status `review`, `respond` and
`reviewrespond` draw on stderr when it is a terminal. It has a heading
that says what is running, with which harness, model and effort, and how
long it has taken. There is one status row per run and, for some
harnesses, a running log. It is erased when the run ends, except for the
heading. `reviewrespond` draws two in turn, one for the review and one for
the response. When stderr is not a terminal, nothing is drawn.

## Product

**Target** -- The thing a review is of. It has two kinds, Spec and Code.
The tool reads it and never modifies it.

**Spec** -- One kind of Target: a markdown or text file that describes
what to build. A code review may also be given a Spec to check the Code
against.

**Code** -- The other kind of Target: one file or one directory of code.

**Adversarial Review** -- A review that looks for problems in a Target
rather than approving it. This is the only kind of review the tool runs.

**Review** -- The output of one run: findings about a Target from the
three Personas, all with the same model, written to a Review Folder.

**Review Folder** -- The folder one review is written to,
`.scratch/review/<target base name>/`, or the folder `-o` names. It holds
the three Persona files, `README.md`, a `response.md` once `respond` has
run, and any failed logs. A folder with a `README.md` holds a complete
review. A re-review of the same Target replaces it; a folder that belongs to
a different Target is refused. A `.running` file holds its lock. See
[ADR-018](adr/ADR-018-review-root-and-review-folders.md).

**Review directory** -- Retired. Use Review Folder. The old numbered
`review_<NN>` directories are not read.

**Review Document** -- The input of `respond`: any review feedback, such as
a Review Folder, a file in one, a colleague's review or a dump of PR
comments. It is never the Target. See
[ADR-019](adr/ADR-019-respond-takes-any-review-document.md).

**Persona file** -- One Persona's report, `auditor.md`, `adversary.md` or
`pragmatist.md`, written as soon as that Persona finishes. Front matter
records the run; the body has the Persona's verdict, summary and Findings.
See [ADR-017](adr/ADR-017-markdown-is-the-only-output.md).

**Review File** -- Retired. `review.json` no longer exists; `README.md` in
the Review Folder indexes and summarizes the review.

**Finding** -- One problem a Persona reports about a Target, with a
severity of critical, warning or info. Its id has a prefix for its
Persona, such as `AUD-001`, `ADV-001` or `PRA-001`. In `README.md` it
also names the Persona. Findings have no status of their own; whether one
holds up is said in a response.

**Response** -- The output of one `respond` run, `response.md`: a verdict
on each point of a Review Document, checked against the repo. Read-only,
like a review.

**Verdict** -- A response's judgment of one finding: confirmed, partly
confirmed, rejected or needs info. Not to be confused with a Persona
verdict.

**Persona verdict** -- One Persona's judgment of the whole Target from its
lane: approve, conditional or reject. The tool does not combine the three.

**Response File** -- Retired. Use Response: `response.md` in a Review
Folder.

**Reviewer** -- The model and harness that produce a review. It is read-only:
it reads the Target and the repo and changes nothing.

**Persona** -- One reviewer role with its own lane, and a prompt for each
kind of Target. Every review is run by all three: Auditor (correctness,
and gaps in a Spec), Adversary (security and abuse) and Pragmatist
(maintainability and feasibility). See
[ADR-015](adr/ADR-015-review-directories.md).

**Persona Skill** -- The installable skill for one Persona (`auditor`,
`adversary` or `pragmatist`), which reviews a Target through that
Persona's lane only. See [ADR-021](adr/ADR-021-persona-skills.md).

**Persona Answer** -- The JSON one Persona produces, as `rules.md`
describes it, before ids are added: a verdict, a summary and Findings.
See [ADR-021](adr/ADR-021-persona-skills.md).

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

**Run Reporter** -- The object one harness run reports to: each attempt's
start, an invalid answer, an activity line, and the end. A review has one
per Persona, and `respond` has one.
