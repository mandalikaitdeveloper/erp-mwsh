# CODE review of the whole branch, round 1: quality decision and Penyerahan with the count

Reviewer: Codex CLI, `gpt-6.1-sol`, effort high, read-only, a new session.
Reviewed commit: `ed74e130c`. Base: `0fc278f2e83fdc8ee0f054ee6ab26a96426c22c6`.
Scope: the joints that no slice could see. They are contract against use, web calls against routes, permissions, one story per lot kind,
the joints of the two plans, the deploy order, and the module docs.

Verdict: **REVISE**, one medium finding.

## Findings

- **branch-1 (medium; the reply names it f4c-1): a Koreksi Hitung passed while a decision was active.**
  Accepted. The loan of a lot of the old rule returns as HOLD. After a loan and a return of the whole GOOD, the balances looked undecided.
  `lot-release/flow.md` says that an active decision blocks the correction. The gap is older than this branch.
  `assertUndecided` now also counts the decisions without a correction, under the lot lock. It guards the count and the receipt.
  QC can still work back: reverse the return, reverse the loan, correct the decision, and then correct the count.
  Tests: `issue.lot-place.test.ts` → "a lot of the old rule whose whole GOOD came back from a loan as HOLD" (2 tests). The refusal failed before the fix.

Lesson: L544.

## Round 2

A new session of the same reviewer read the delta `ed74e130c` → `38a18d5f6` (2 files).
Verdict: **APPROVED**. branch-1 is closed, and there is no new finding.
