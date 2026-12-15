# Review — item S4-2a be track (main Warehouse), CODE rounds 1–3

- Reviewer: codex gpt-6-luna high (Orca, detached review worktree). Range: `73be20515..5134a1f14` (branch `feature/item-s4-2-qc-a-be`).
- Round 1 (`d0fafdb69`, 3 slices): b1 APPROVED (service: main move, BR12, BR13, BR35 guards); b2 APPROVED (route, activity log,
  holder reader, destination options; the kept permission keys of the destination endpoints match api.md); b3 REVISE.

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| BA1-b3-F1 | medium | Import tests call `ensureQcWarehouse()` but submit the hardcoded `QC_WAREHOUSE_SLUG` | Accepted. Fixed in `3381ecda1`: nine test files use the returned slug (warehouse, purchase, qc, inventory: 6423 pass) |
| BA2-b3-F1 | medium | `cleanupOpnames` (`stock-opname/fixtures.ts:41`) still matched the QC row by the fixed slug | Accepted. Fixed in `5134a1f14`: match by `stock_role` QC_INCOMING (opname 319 pass, tsc 0) |

- Round 2 (`3381ecda1`): b3 REVISE (BA2-b3-F1). Round 3 (`5134a1f14`): b3 APPROVED.
- Lesson: no lesson (N10 in the plan records the once-per-process reset; the fixtures carry the rule).

Closed: APPROVED (all slices) at `5134a1f14`.
