<!-- redeye:review from=9a11cd171e5a83ce3e8c1cf86e672cbdc0503652 to=10ea3c44fa573bab042eb6d871ba7d27c043c467 status=fixed -->
## 2026-12-16 16:38 -- review 9a11cd1..10ea3c4 -- 3 of 3 fixed
- [x] takeLock treats a lock file that is momentarily empty as stale and deletes it, so two runs can both hold the lock
    src/review-folder.ts:62-69 -- `writeFileSync(lock, pid, {flag:'wx'})` creates the file before writing the pid. A second run that gets EEXIST in that window reads '' -> NaN, is not "alive", and `rmSync`s the live lock, then takes it. Run A and B on the same Target at once: both pass `claimFolder`, and B's `rmSync` of the folder contents races A's Persona writes. Fix: write the pid to a temp file and `link`/`rename` it into place, or treat an empty or unparsable lock as held for a short retry instead of stale.
- [x] `claimFolder` wipes a folder that holds no front matter, whatever else is in it, including subdirectories
    src/review-folder.ts:180-185 -- `review x.ts -o docs` (or a default folder that holds user files) with no tool-written `.md` in `docs/` runs `rmSync(..., {recursive:true})` on every entry. The spec allows emptying such a folder, but nothing limits it to files the tool wrote, so a mistyped `-o notes` loses the user's notes. Consider refusing a non-empty folder that has no tool front matter unless it is empty or `.running`-only.
- [x] A failed `review` run destroys the previous review before the new one exists
    src/review-run.ts (runReview -> claimFolder) -- the old Persona files, README and response.md are removed before any harness starts. If all three Personas fail (bad model, network), the Target's earlier complete review is gone and only failed logs remain.

### Fix
- attempts: 1 of 4
- effort: medium
- agent exit code: 0
- result: merged

All three findings fixed in one commit (shared code in src/review-folder.ts).
1. takeLock: an empty/unparsable lock younger than 5s is held, not stale.
2. claimFolder refuses a non-empty folder with no tool front matter
   (lock and *.failed.log allowed). Replaced the old test that asserted wiping.
3. claimFolder no longer empties; clearFolder runs at the first successful
   Persona in review, and right after claim in review save.
   Old failed logs are removed before a new one is written.
Not done: atomic link-based lock creation (mtime rule covers the race).
---
