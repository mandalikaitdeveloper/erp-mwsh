# Item S12d follow-ups — CODE review be-736 r1

- Reviewed SHA: `e92b7ab1b5` (track `feature/item-s12d-followups-be-736`), diff `ed3861075..e92b7ab1b5` (199 lines).
- Reviewer: `codex:gpt-6-luna`, effort medium, Orca worker `ctx_e41e3ef48ac0`, detached review worktree `item-s12d-review`.
- Result: **REVISE** (1 medium).

## Dispositions

| Finding | Disposition |
|---|---|
| B736-F1 medium T02: take=500 cases use tiny fixtures; no 500-row result | Partly accepted. AC1 needs 30 FG items and 30 rows; the FG case seeded one item and could not tell take 500 from the default 25. Fix dispatch: seed 30 items, assert 30 rows. Rejected part: no AC asks for 500 returned rows (AC3 is QA black box); the other routes keep their echo cases (AC5, AC7, AC9 ask 200 and the echoed take) |

## Reviewer reply

Verdict: REVISE
Summary: Test cases cover the required route/status pairs, but they do not prove 500 rows are returned where Discovery
requires that outcome. The review found one medium coverage gap.

Findings:
- id: B736-F1
  severity: medium
  rule: T02
  path: apps/api/src/test/item/fg/routes.test.ts:232
  evidence: The take=500 case seeds one matching row and asserts items length 1; other T7 500 cases likewise use tiny
  fixtures or only assert echoed take. No fixture demonstrates a 500-row result.
  fix: Add or reuse fixtures that yield 500 matching rows and assert the returned row count for each route whose AC
  promises that many rows.

Coverage: Plan b T7 and Discovery BR1–BR6, AC1–AC10, AB1; reviewed diff and changed route tests for FG, RM, issuance,
outlet view, safety stock, tracking; checked testing policy and T01–T13; security evidence includes Scope, Re-review, and
Status PASS.
Limitations: Did not run tests, per instruction; no runtime verification.
