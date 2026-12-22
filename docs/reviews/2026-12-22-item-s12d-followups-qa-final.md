# Item S12d follow-ups — QA final review

- Report: `docs/qa/2026-12-22-item-s12d-followups.md`. Reviewer worktree `item-s12d-review` (detached); `git status --short` empty after
  each round.
- Reviewers: `codex:gpt-6-luna`, effort medium (rounds 1–3). Fallback `antigravity:gemini-4-neon-high` (the roster fallback) for
  the round 3 slices that codex could not finish.
- Result: **APPROVED** at `129a875e7f` (agy r3b delta and agy r3c). No high or medium finding is open.

## Rounds

| Round | SHA | Slices | Verdicts | Dispositions |
|---|---|---|---|---|
| r1 | `144eda3dc`, then `5ce4f4612` | 3, then 5 | 3 BLOCKED or REVISE without findings: the spec said "not the raw file", and reviewers read it as a ban on repository reads (lesson L642). 5 slices: REVISE | QF1-1 (plan b Discovery missing) rejected: section at `docs/plans/2026-12-22-paged-list-take-staging.md:70`. QF2-1 (BB36) rejected in r1, accepted in r2. QF2-2 (BB33 second run) rejected: title cited, `qc-category-scope-keys.test.ts:70`. QF5-1 (sign-off pending) rejected: the QA holder signs after this review. QF2-3 (n/a rows without source) accepted |
| r2 | `8a57d5cc2` | 6 | REVISE | QF-s1-1/2/3 accepted: live checks of plan b AC3, AC6, AC8. QF-s1-4 rejected: BB10 cites the API test `stock.card.test.ts:299`. QF-s3b-1/2 accepted: route 201 evidence for BB19, BB21. QF-s4b-1 accepted: both BR8 branches in WB14. QF-s6-1 accepted: the named AC12 test (`3df902616`, `15e923bb9`) |
| r3 | `b121b2873` | codex 3, agy 2 | codex r3a REVISE, r3b and r3c incomplete; agy r3c APPROVED; agy r3b REVISE | QF-r3a-1 rejected: BB17 is c-AC6 (README:106); AC7 is BB18. QF-r3b-1..4 accepted: citations of existing tests in WB5, WB7, WB8 and the line range `:64-70` |
| r3 delta | `129a875e7` | agy 1 | APPROVED | – |

## Final reply (agy, r3b delta)

Verdict: APPROVED
Summary: Verified review worktree at 129a875e7f. All 18 newly added test citations across WB5 (7), WB7 (4), and WB8 (7) plus the
updated code reference fg-builder-step-pembelian.tsx:64-70 match their exact describe/test titles, line numbers, and assertions.
Findings: - None.
Limitations: static inspection; test suites were not re-run in this check.
