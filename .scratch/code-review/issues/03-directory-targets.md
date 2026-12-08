# 03: Directory Targets

**What to build:** `npx review ./src/abc/` and `npx review .` review every
file under a directory in one run and write one Review File.

Inference: a directory is Code. A directory that holds no files to review
is an error before any harness starts.

Naming: the Review File is named after the directory, so `./src/abc/`
gives `abc.review-<n>.json`, and `.` uses the name of the current
directory. Targets with the same base name share one number sequence in
the output directory.

`codeSha256` for a directory:

- Inside a git repo: a digest over the files git knows about under the
  directory (tracked, plus untracked and not ignored), built from their
  sorted relative paths and their content hashes.
- Outside a git repo: `null`.
- Files under the Review File's own directory are left out of the digest
  when that directory is inside the Target, so writing a review does not
  change the hash of what it reviewed. Reviewing `.` with the default
  `./.scratch` output is the common case.

Put the digest where `respond` (ticket 06) can reuse it to compute
`codeChanged`.

**Blocked by:** 02

**Touches:** `src/cli/review.ts`, `src/metadata.ts` (new directory digest
next to `sha256`), `src/files.ts` (directory naming), `test/review.test.ts`

**Status:** done

- [x] `review <dir>` writes `./.scratch/<dir name>.review-1.json` with a
      `code` field naming the directory
- [x] `review .` names the Review File after the current directory
- [x] An empty directory fails without calling the harness
- [x] Inside a git repo, `codeSha256` is a string that changes when a
      tracked file under the directory changes, and when an untracked,
      not-ignored file is added
- [x] Inside a git repo, adding a git-ignored file does not change
      `codeSha256`
- [x] Outside a git repo, `codeSha256` is `null`
- [x] Reviewing `.` twice in a row, with nothing else changed, gives the
      same `codeSha256` both times even though the first run wrote a
      Review File into the Target
