# CODE review fe — paged list take 500 (#694)

Reviewer: Claude Code subagent, claude:sonnet, effort medium, read-only (Read/Grep/Glob; no Bash, no git). Builder: codex gpt-6.1-terra (T9, T10, round-1 fixes); coordinator claude:opus (comment line, round-3 test fixtures).

## Round 1 — ab7c8ac86 (`git diff 57beef40f..ab7c8ac86`)

Verdict: APPROVED. Findings (all low):
- F1 `parseListSearch` retried once; two-failure shapes lost valid keys. Disposition: accepted, fixed in 19d2e64dd (loop until success or no key dropped).
- F2 helper tests covered one schema only. Accepted, fixed in 19d2e64dd (QC incoming case, take+page two-round case, parse({}) fallback).
- F3 anchor-group-section test fixture take 20 leaked; unused pageLength capture; no setPageSize(500) assert. Accepted, fixed in 19d2e64dd.
- F4 double blank lines; import placement in 11 routes. Accepted, fixed in 19d2e64dd.
Limitation: no grep available; sweep moved to round 2.

## Round 2 — 19d2e64dd (delta `ab7c8ac86..19d2e64dd`)

Verdict: APPROVED. F1–F4 fixed. New low: anchor test fixtures still `take: 20`. Accepted, fixed in f12046d3b. The coordinator ran the grep sweep (`take ?? 20`, `take: 20`, `pageLength` over apps/web/src/features): only the integration outlet-option lookup hits (out of scope).

## Round 3 — f12046d3b (delta `19d2e64dd..f12046d3b`)

Verdict: APPROVED. No findings. FE CODE gate closed at f12046d3b (cherry-picked to the branch as a1888b0e5; same apps/web tree).

Candidate lessons: a read-only Claude reviewer launched as an Explore subagent reported no Grep/Glob in round 1–2; the coordinator ran the sweep. Lesson to check at close-out.
