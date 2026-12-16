# ADR-018: Everything goes under the Review Root, one Review Folder per Target

**Date:** 2026-12-16

Supersedes the numbering and never-replace rules of
[ADR-005](ADR-005-one-review-per-run-numbered-file.md) and
[ADR-015](ADR-015-review-directories.md), and the output locations of
[ADR-014](ADR-014-code-review-output-and-digest.md). Amends
[ADR-016](ADR-016-reviewrespond.md): `reviewrespond` writes both steps to
one Review Folder.

## Context

A Spec's review sat beside the Spec, which put tool output in the user's
docs folder. Code reviews went under `.scratch/`. Each run added a
numbered `review_<NN>/` folder, so finding the latest review meant listing
a folder and picking the highest number, and every response added another
numbered file. Earlier ADRs kept every review so that none was lost. In
practice git, or a different output folder, keeps history better than a
growing pile of numbered folders.

## Decision

### Layout

- The Review Root is `.scratch/review/`, relative to the current
  directory, not the git root.
- A Review Folder's default name is the Target's base name, extension
  kept, for both kinds: `abc.md/`, `run.ts/`, and a directory's own name.
  For `.` it is the resolved directory's name.
- A complete Review Folder holds `auditor.md`, `adversary.md`,
  `pragmatist.md`, `README.md`, and later `response.md`. It may also hold
  `<persona>.failed.log`, `response.failed.log` and `.running`.
- `-o/--out` on `review`, `respond`, `reviewrespond` and `review save`
  names the Review Folder itself, relative to the current directory. It is
  no longer a parent folder, and follows the same ownership and lock rules
  as a default folder.
- Review Numbers and Response Numbers go away.

### Replacing

- Reviewing the same Target again replaces its Review Folder, including
  any `response.md`. A response overwrites `response.md`.
- Each Persona file is still written as that Persona's run ends, so a
  partial panel keeps them. `README.md` is written last, and only when all
  three Personas succeed, so a folder with a `README.md` holds a complete
  review.

### Ownership

A folder belongs to the Target whose path is in the front matter of any of
its files. If it belongs to the same Target, or holds no file with front
matter, its contents are removed and the new review is written. If it
belongs to a different Target, the run fails before any harness starts,
names the folder and asks for `-o`.

### Lock

A run holds `.running` in the folder, containing its pid, from before the
ownership check until the run ends, including SIGINT, SIGTERM and
failures. It is created with an exclusive write, so two runs cannot both
take it. If it names a live process, the run fails before touching
anything and says a review of that Target is already running. If the pid
is not alive the file is stale, and the folder is treated as left by a
crashed run. The exit handler still removes a folder left with nothing in
it.

### `reviewrespond`

It runs `review` on the Target, then `respond` on the Review Folder it
just wrote. `-o` names that one folder for both steps. Both preflights
still finish before the review starts.

## Alternatives considered

- **Keep numbered folders and add a `latest` pointer.** It keeps history,
  but adds a link that breaks on some systems, and the pile still grows.
- **Keep Spec reviews beside the Spec.** It mixes tool output into the
  user's docs and gives the two kinds different layouts.
- **Fail when the folder exists, or ask before replacing.** Re-reviewing
  after an edit is the normal loop, so replacing is the useful default.
  The ownership check covers the one case that destroys unrelated work.
- **Name the folder by a hash of the Target path.** Safe from collisions,
  but unreadable. A readable base name plus the ownership check, with `-o`
  as the way out, is enough.

## Consequences

- The latest review of a Target is at a fixed, predictable path.
- Earlier reviews of a Target live only in git or under a different `-o`
  folder.
- Two Targets that share a base name collide, and the second run fails
  until it is given `-o`.
- Old `review_<NN>/` folders are neither read nor migrated.
- `.gitignore` may want `.scratch/review/` and `.running` entries.
