# ADR-014: Code reviews go to `./.scratch`, and the directory digest skips them

**Date:** 2026-12-08

Amended by [ADR-020](ADR-020-review-hash.md): the digest stays as a record with new
exclusions, the code-changed and spec-changed checks are dropped, and
`review hash` prints the digest. The output location is further
superseded by [ADR-018](ADR-018-review-root-and-review-folders.md).

The output location details are superseded by
[ADR-015](ADR-015-review-directories.md): a review is a directory in a Target
folder, not a file beside its Spec or in `./.scratch`. When the output
directory is the Target itself, the digest now leaves out only the review
directories of its Target folder.

## Context

A spec review sits next to its spec
([ADR-005](ADR-005-one-review-per-run-numbered-file.md)). Doing the same
for code would scatter review files through the source tree, and for a
directory Target there is no obvious "next to". `respond` also needs to
know whether the Code changed since the review.

## Decision

- A code review is written to `./.scratch`, relative to the current
  directory. A spec review is still written next to its spec.
- `--out <dir>` names another directory for either kind. It is created
  when missing.
- A code file keeps its extension in the review name
  (`run.ts.review-1.json`). A directory gives its own name.
- `code` and `spec` in a Review File are paths relative to the Review
  File's directory.
- `codeSha256` is the hash of a file's bytes. For a directory in a git
  repo it is a digest over the paths and content hashes of the files git
  knows about there (tracked, plus untracked and not ignored). Outside
  git it is `null`.
- Files under the Review File's directory are left out of the digest when
  that directory is inside the Target, so writing a review does not make
  the Target read as changed.
- When that directory is the Target itself, `code` is `.` and only the
  review, response and failed log files directly in it are left out.

## Consequences

- Targets with the same base name share one number sequence in an output
  directory.
- Ignored files, and build output among them, never affect the digest. A
  wholly ignored directory has no files to review and is an error.
- The digest depends on the output directory, so it is only comparable
  from the directory the Review File is in. Moving a Review File can make
  an unchanged Target read as changed.
- The exclusion reaches into a submodule or nested repo under the
  Target, so an output directory inside one is left out too.
- `respond` starts a spec review's harness, and reads its `commit`, in
  the spec's directory, which with `--out` is not the Review File's.
  `review save` reads the `commit` of a spec Response File there too.
- In a repo that also keeps other things in `.scratch/`, code reviews
  share it.
