# 07: `review hash <path>`

**What to build:** A user or script runs `npx review hash <path>` to
get the sha256 a review of that path would record, and compares it with
a Review Folder's front matter to tell whether the Target changed.

`review hash <path> [-o <folder>]` prints the sha256 on stdout followed
by a newline and nothing else, and exits 0. It is a `review`
subcommand dispatched on the first argument like `init` and `save`, so
`hash` becomes reserved there (a Target named `hash` needs `./hash`).
It calls the same hashing `review` uses: a file hashes its bytes, and a
directory gets the git-based digest with the same exclusions (the
Review Root under the cwd, and the `-o` folder when given).

A directory outside git has no hash: stdout is empty, stderr explains,
exit 1. A path that cannot be read, or a directory with no files to
review, fails as `review` does, exit 1. It spawns no harness, loads no
configuration, writes nothing and shows no Progress Display.

See `.scratch/scratch-review-layout/spec.md`, "`review hash`".

**Blocked by:** 03

**Touches:** `src/cli/review.ts` (`main` dispatch, a `runHash`), a new
module for the command (e.g. `src/hash.ts`), `src/review-directory.ts`
or `src/metadata.ts` (the shared hashing, `snapshotDirectory`),
`src/args.ts` (a parser for `hash`), a new `test/hash.test.ts`,
`AGENTS.md` lines this makes false.

**Status:** ready-for-agent

- [ ] For a file, stdout equals the `sha256` in the front matter of a
      review of the same path
- [ ] For a directory in a git repo, stdout equals the recorded
      `sha256`, without `-o` and with the same `-o`
- [ ] After a file inside the Target changes, it prints a different value
- [ ] A directory outside git exits 1 with empty stdout
- [ ] A missing path exits 1 with empty stdout
- [ ] No file or folder is created, and no harness is called
