# ADR-020: The digest stays as a record, and `review hash` prints it

**Date:** 2026-12-16

Amends [ADR-014](ADR-014-code-review-output-and-digest.md) (the directory
digest and its exclusions, and the checks built on it) and
[ADR-015](ADR-015-review-directories.md) (the digest exclusions).

## Context

ADR-014's directory digest existed so that `respond` could tell that a
Target changed since its review (the code-changed and spec-changed
checks). With `respond` taking any Review Document
([ADR-019](ADR-019-respond-takes-any-review-document.md)), there is
often no Target of ours to compare with. A person who still wants to know
whether a Target has changed has no way to get the value to compare.

## Decision

- The digest stays as a record in the front matter of a review.
  The code-changed and spec-changed checks are dropped, and `respond` no
  longer compares anything. The tool never compares the sha256 itself.
- The digest of a directory Target leaves out the Review Root and the `-o`
  folder when they are inside the Target.
- `review hash <path> [-o <folder>]` prints the Target's sha256 on stdout,
  followed by a newline and nothing else, and exits 0. A file hashes its
  bytes. A directory gets the digest over the files git knows about, with
  the same exclusions, so with the same current directory and the same
  `-o` its output equals the `sha256` that `review` records.
- A directory outside a git repo has no hash (it is recorded as `null`).
  For one, `hash` prints nothing on stdout, explains on stderr and exits
  1. A path that cannot be read, or a directory with no files to review,
  fails the same way `review` does, with exit 1.
- `hash` is a `review` subcommand, dispatched on the first argument like
  `init` and `save`. It spawns no harness, loads no configuration, writes
  nothing and shows no Progress Display. `hash` becomes a reserved first
  argument of `review`, so a Target named `hash` needs a path such as
  `./hash`.

## Alternatives considered

- **Keep the automatic check in `respond`.** It needs the Target, which a
  foreign Review Document does not name.
- **Drop the digest.** A recorded digest is cheap and lets a user or
  script compare by hand.
- **A separate `hash` bin.** `hash` is a shell builtin in bash and zsh and
  would hide an installed bin.
- **Hash with a tool such as `sha256sum`.** It cannot reproduce the
  directory digest, which depends on git's file list and the exclusions.

## Consequences

- A user or script compares `review hash <path>` with a review's recorded
  `sha256` to see whether the Target changed.
- The digest depends on where the Review Root and `-o` folder are, so
  comparing across different `-o` values can read an unchanged Target as
  changed.
- `compareCode` has no caller and goes away with the code that used it.
