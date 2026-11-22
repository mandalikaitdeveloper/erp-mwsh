# QA final review r1 — warehouse transfer scope and supply

- Reviewed commit: `9d8e63486`. Verdict: APPROVED. 5 low (QA1-F1..F5), all fixed in the following records commit.
- Reviewer: `agy:gemini-4-neon-high` (AGY 1.5.12, `--mode plan --sandbox`). Author: QA agent session (`claude:claude-opus-5-5`).

## Reply

Verdict: APPROVED
Summary: The QA report covers every transfer AC (AC1–AC55), supply AC (AC1–AC15), transfer BR (BR1–BR35, with BR20 removed by design), supply BR (BR1–BR8), and UI state with evidence matching `run1`–`run3`, both new security reviews at `PASS`, and all findings Q1–Q11 closed with commits and no open high or medium issues. Every sampled white-box code location (WB28–WB43 and 13 earlier rows) and test file exists and proves its rule, and no password, token, cookie, or reset link appears in the report or evidence. Only minor low-severity documentation and ledger polish items remain.

Findings:
- id: QA1-F1
  severity: low
  rule: -
  path: docs/qa/2026-11-22-warehouse-transfer.md:5
  evidence: Line 5 states `Head commit: 946166610 (code), records after it`, and line 253 lists targeted verification at `16c273d04` and `946166610`, whereas line 249 and `docs/plans/2026-11-22-warehouse-transfer-scope-supply.md:272` show `feb193aaa` (web test `transfer.routes.test.ts`, SX1-F2) was merged later in `2cadb5443`.
  fix: Update line 5 to record `2cadb5443` (or `946166610` plus web-test merge `2cadb5443`) and note the web test run for `feb193aaa` in the automated verify list.
- id: QA1-F2
  severity: low
  rule: -
  path: docs/qa/2026-11-22-warehouse-transfer.md:6
  evidence: Line 6 sets `Result: PASS` while lines 6 and 284 state `the user confirms at merge`. Under `docs/qa/README.md:62-65`, solo-mode reports stay `PENDING` until the user signs the black-box part (though the user's upfront 17:15 WIB instruction delegated black-box execution and requested PR without confirmation).
  fix: Confirm the user's black-box sign-off at the end stop / merge, or mark `Result: PENDING` until that confirmation if strict `docs/qa/README.md` solo-mode wording is preferred.
- id: QA1-F3
  severity: low
  rule: -
  path: docs/qa/2026-11-22-warehouse-transfer.md:142
  evidence: Row `S-AC6` (line 141) notes `(run-2 text was the old wording; see Q11)`, whereas rows `S-AC7` (line 142), `S-AC12` (line 147), and `S-AC14` (line 149) state `As expected` without cross-referencing Q11 even though `run2/result.md:58,63,65` recorded the old `"Hapus relasi itu dulu."` wording for those rows and Q11 (line 269) lists all four.
  fix: Add `(old run-2 wording; see Q11)` to `S-AC7`, `S-AC12`, and `S-AC14` so all four rows affected by Q11 are cross-referenced consistently.
- id: QA1-F4
  severity: low
  rule: -
  path: docs/qa/2026-11-22-warehouse-transfer.md:205
  evidence: WB16 (BR16: "A return moves stock only when the source confirms.") cites only `transfer/transfer.posting.service.test.ts → the decider rule covers a LOSS only` (lines 888–901), which verifies stock moves on `confirmReturn` but does not assert that stock stays unchanged when the return is first recorded; the complete proof is `returns, losses, and completion → AC21: a return waits for the source to confirm; then the source rises and in transit falls` (`transfer.posting.service.test.ts:481-495`).
  fix: Add `returns, losses, and completion → AC21` to the test column of WB16.
- id: QA1-F5
  severity: low
  rule: -
  path: docs/qa/2026-11-22-warehouse-transfer.md:222
  evidence: WB33 honestly discloses `The AC51 "save 200" part has no named API route test; black box BB-AC51 proves it`, while `docs/modules/warehouse/transfer/README.md:379` lists `Covered by: UI test, route test` for AC51. Additionally, `docs/plans/2026-11-22-warehouse-transfer-scope-supply.md:242,252` log T11 and T18 under stage `security` instead of `self-review BE` and `self-review FE` (as required by plan T11/T18 and `.agents/prompt-review.md:221`).
  fix: Either add a named API route test for saving a Role holding `warehouse:transfer:send` without a Warehouse key or update AC51's `Covered by` cell to `UI test, QA black box`; add explicit `self-review BE`, `self-review FE`, and `self-review QA` ledger rows in `docs/plans/2026-11-22-warehouse-transfer-scope-supply.md` during T24.

Coverage:
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/qa/README.md` (L1–67)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/qa/template.md` (L1–58)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/qa/2026-11-22-warehouse-transfer.md` (L1–284)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/.agents/prompt-review.md` (L1–255)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/.design-board/qa/warehouse-transfer/run1/result.md` (L1–64)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/.design-board/qa/warehouse-transfer/run2/result.md` (L1–131)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/.design-board/qa/warehouse-transfer/run3/result.md` (L1–30)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/modules/warehouse/transfer/README.md` (L1–693)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/modules/warehouse/transfer/ui.md` (L200–400)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/modules/warehouse/supply/README.md` (L1–217)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/modules/warehouse/supply/ui.md` (L1–116)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/plans/2026-11-21-warehouse-transfer.md` (L180–257)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/plans/2026-11-22-warehouse-transfer-scope-supply.md` (L1–272)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/reviews/2026-11-21-warehouse-transfer-be-security.md` (L1–150)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/reviews/2026-11-21-warehouse-transfer-fe-security.md` (L1–13)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/reviews/2026-11-22-warehouse-transfer-scope-supply-be-security.md` (L1–114)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/reviews/2026-11-22-warehouse-transfer-scope-supply-fe-security.md` (L1–29)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/reviews/2026-11-22-warehouse-transfer-scope-supply-code-be-r4.md` (L1–30)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/reviews/2026-11-22-warehouse-transfer-scope-supply-code-fe-r4.md` (L1–43)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/reviews/2026-11-22-warehouse-transfer-scope-supply-code-final-r1.md` (L1–68)
- White-box code locations verified (WB1–WB4, WB6, WB11, WB16–WB17, WB21–WB22, WB24–WB43):
  - `apps/api/src/modules/application/warehouse/transfer/transfer.route.ts` (L1–73)
  - `apps/api/src/modules/application/warehouse/transfer/internal/transfer.shared.ts` (L1–120, L161–310, L445–585)
  - `apps/api/src/modules/application/warehouse/transfer/transfer.service.ts` (L31–720)
  - `apps/api/src/modules/application/warehouse/transfer/policy/policy.service.ts` (L1–94)
  - `apps/api/src/modules/application/warehouse/transfer/carry/carry.service.ts` (L80–99)
  - `apps/api/src/modules/application/warehouse/warehouse.route.ts` (L1–73)
  - `apps/api/src/modules/application/warehouse/warehouse.service.ts` (L1–65, L200–250, L315–420, L505–615)
  - `apps/api/src/modules/application/forecast/internal/forecast.stock.shared.ts` (L1–70)
  - `apps/api/src/modules/application/inventory/rm/stock/stock.service.ts` (L45–80)
  - `apps/api/src/modules/application/inventory/fg/stock/stock.service.ts` (L40–75)
  - `apps/api/src/lib/stock-ledger.ts` (L115–150)
  - `apps/api/prisma/schema.prisma` (L880–920)
  - `apps/api/prisma/migrations/20261122150500_warehouse_supplies_resolution_fk/migration.sql` (L1–31)
  - `packages/shared/src/rbac/warehouse-access.ts` (L1–120)
  - `packages/shared/src/rbac/permission-dependencies.ts` (L80–150)
  - `packages/shared/src/warehouse/transfer/transfer.schema.ts` (L1–50, L250–310)
  - `apps/web/src/features/rbac/role/permission-selection.ts` (L45–120)
  - `apps/web/src/features/rbac/role/components/transfer-access-steps.tsx` (L1–43)
  - `apps/web/src/features/rbac/role/components/permission-scope-panel.tsx` (L1–92)
  - `apps/web/src/features/rbac/role/components/permissions-dialog.tsx` (L100–180)
  - `apps/web/src/features/warehouse/transfer/components/transfer-form.tsx` (L90–147)
  - `apps/web/src/features/warehouse/transfer/components/warehouse-transfer-section.tsx` (L1–40)
  - `apps/web/src/features/warehouse/components/detail.tsx` (L190–230)
  - `apps/web/src/features/warehouse/components/warehouse-supply-section.tsx` (L1–44)
  - `apps/web/src/components/layout/sidebar.config.ts` (L105–140)
  - `apps/web/src/app/(application)/warehouse/transfer/index.tsx` (L1–18)
- White-box test files verified (all of WB28–WB43 plus sampled earlier rows and Q10):
  - `packages/shared/src/rbac/warehouse-access.test.ts` (L1–213)
  - `packages/shared/src/rbac/permission-dependencies.test.ts` (L1–177)
  - `apps/api/src/test/warehouse/transfer/transfer.scope.service.test.ts` (L1–313)
  - `apps/api/src/test/warehouse/transfer/transfer.scope.routes.test.ts` (L1–125)
  - `apps/api/src/test/warehouse/transfer/transfer.route-check.service.test.ts` (L1–197)
  - `apps/api/src/test/warehouse/transfer/transfer.draft.service.test.ts` (L1–150)
  - `apps/api/src/test/warehouse/transfer/transfer.posting.service.test.ts` (L1–150, L450–1051)
  - `apps/api/src/test/warehouse/transfer/transfer.policy.service.test.ts` (L1–100)
  - `apps/api/src/test/warehouse/transfer/transfer.print.service.test.ts` (L1–107)
  - `apps/api/src/test/warehouse/transfer/transfer.cross-module.test.ts` (L1–138)
  - `apps/api/src/test/warehouse/transfer/transfer.carry.service.test.ts` (L1–100)
  - `apps/api/src/test/warehouse/transfer/transfer.carry.worker.test.ts` (L1–100)
  - `apps/api/src/test/warehouse/warehouse.supply.service.test.ts` (L1–393)
  - `apps/api/src/test/warehouse/warehouse.supply.routes.test.ts` (L1–209)
  - `apps/web/src/test/rbac/permission-selection.test.ts` (L1–308)
  - `apps/web/src/test/rbac/use.permission-editor.test.tsx` (L1–495)
  - `apps/web/src/test/rbac/transfer-access-steps.test.tsx` (L1–47)
  - `apps/web/src/test/rbac/permission-scope-panel.test.tsx` (L1–150)
  - `apps/web/src/test/rbac/permissions-dialog.test.tsx` (L1–394)
  - `apps/web/src/test/warehouse/transfer/components/transfer-form-screen.test.tsx` (L1–150)
  - `apps/web/src/test/warehouse/transfer/components/transfer-list.test.tsx` (L1–100)
  - `apps/web/src/test/warehouse/transfer/transfer.routes.test.ts` (L1–150)
  - `apps/web/src/test/warehouse/transfer/transfer-print.test.ts` (L1–150)
  - `apps/web/src/test/warehouse/components/warehouse-supply-section.test.tsx` (L1–42)
  - `apps/web/src/test/warehouse/components/detail.test.tsx` (L1–150)
  - `apps/web/src/test/layout/warehouse-sidebar.test.ts` (L1–27)

Limitations:
- Read-only review with no shell, git, or directory-listing tool: could not run `git log`/`git show` to verify individual commit SHAs (such as `9d8e63486`, `946166610`, `03832e73c`, `e107a832b`, `14e6a22ef`, `585c8831f`, `c60145d52`, `a894e39b8`, `ea5440590`), could not list `.design-board/qa/warehouse-transfer/run1|run2|run3/shots/` directories on disk (verified screenshot filenames against `run1/result.md`, `run2/result.md`, and `run3/result.md` only), and could not execute automated tests or live browser checks.
- Did not read raw `/private/tmp/warehouse-transfer/bb*/http.log` files (checked the QA report and all three `result.md` evidence files for secrets/tokens/cookies/passwords/reset links).
- Sampled all 16 new white-box rows (WB28–WB43) and 13 earlier rows (WB1–WB4, WB6, WB11, WB16–WB17, WB21–WB22, WB24–WB27); did not open the test sections for the remaining earlier rows (WB5, WB7–WB10, WB12–WB15, WB18–WB19, WB23) individually, though their cited code locations in `transfer.service.ts` and `transfer.shared.ts` were verified.
