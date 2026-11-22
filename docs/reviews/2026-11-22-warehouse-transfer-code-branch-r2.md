# CODE review r2 — warehouse-transfer, whole branch

- Reviewed commit: `f2791bd1e` (delta `f7588960c..f2791bd1e`). Verdict: REVISE. 1 medium (B2-F1), 2 low. All accepted; B2-F1 fixed in `49c1660fd` (fe owner, codex exec), B2-F2 and B2-F3 in `2c62dfef0`.
- Reviewer: `agy:gemini-4-neon-high` (AGY 1.5.12, `--mode plan --sandbox`).

## Reply

Verdict: REVISE
Summary: [Certain] Round 1 findings CA-F1, CA-F2/CB-F3/CC-F2, CA-F3/CB-F1/CC-F1, CA-F4/CB-F6/CC-F4, CA-F5/CB-F5 (with the two accepted low risks remaining open by decision), and CB-F2 are confirmed fixed at commit `f2791bd1e`. However, the CB-F4 fix in `transfer-print.ts` introduces a medium regression that double-counts pending resolutions as `"Belum ditindaklanjuti"` and uses unrounded float subtraction on RM decimals; two low documentation carryovers from CC-F3 and CC-F5 also remain open.

Findings:
- id: B2-F1
  severity: medium
  rule: BR22, FD08
  path: apps/web/src/features/warehouse/transfer/transfer-print.ts:40-54; apps/web/src/test/warehouse/transfer/transfer-print.test.ts:11,73-80
  evidence: |
    1. Replacing `item.free_qty` with `const difference = item.sent_qty - item.received_qty - item.returned_qty - item.lost_qty;` (`transfer-print.ts:52-53`) double-counts every `PENDING` resolution on `DIFFERENCE_REPORT`. In the backend (`transfer.service.ts:584,622-624`), a `PENDING` return or loss increments `pending_qty` and does not increment `returned_qty` or `lost_qty` until `DONE`. For a line with `sent_qty: 35, received_qty: 30, returned_qty: 0, lost_qty: 0, pending_qty: 5, free_qty: 0` and one `PENDING` loss of `5`, `printRows` (`transfer-print.ts:40-54`) emits both `{ kind: "Kehilangan", qty: 5, status: "Menunggu Tindakan" }` and `{ sent: 35, received: 30, returned: 0, lost: 0, difference: 5, kind: "Belum ditindaklanjuti", qty: 5, status: "Terbuka" }` (reporting 10 units of discrepancy on a 5-unit open difference). Similarly, a `PENDING_APPROVAL` receipt of 5 is labeled `"Belum ditindaklanjuti"` / `"Terbuka"` rather than awaiting receipt approval.
    2. Line 52 performs unrounded JS float subtraction on `@db.Decimal(18, 2)` RM quantities (unlike `transfer-detail-sections.tsx:41`, which rounds with `.toFixed(2)`). On a closed RM line with `sent_qty: 1.3, received_qty: 0.1, returned_qty: 0.2, lost_qty: 1.0`, `1.3 - 0.1 - 0.2 - 1.0 === 2.220446049250313e-16 > 0`, emitting a phantom `"Belum ditindaklanjuti"` row; on `sent_qty: 0.3, received_qty: 0.1`, it prints `0.19999999999999998`.
    3. The new test in `transfer-print.test.ts:73-80` spreads `...transfer` from line 11 (`pending_qty: 0, free_qty: 5`) without setting `items` to `pending_qty: 5, free_qty: 0`, so it does not actually exercise the CB-F4 pending-receipt (`free_qty === 0`) case.
  fix: |
    In `transfer-print.ts:40-54`, round derived quantities to 2 decimal places (`const roundQty = (n: number) => Number(n.toFixed(2)) || 0;`) and split each line's open difference without double-counting `PENDING` resolutions:
    - Compute `pendingResQty` per line from `data.resolutions` with `status === "PENDING"`.
    - Compute `pendingReceiptQty = roundQty(item.pending_qty - pendingResQty)` and emit a row with `kind: "Menunggu persetujuan penerimaan"`, `qty: pendingReceiptQty`, `status: "Menunggu Persetujuan"` when `> 0`.
    - Emit the `"Belum ditindaklanjuti"` / `"Terbuka"` row only when `item.free_qty > 0`, with `qty: item.free_qty` (and `difference: roundQty(item.sent_qty - item.received_qty - item.returned_qty - item.lost_qty)`).
    Update `transfer-print.test.ts:73-92` to set `pending_qty: 5, free_qty: 0` on the item, and add assertions for (a) a `PENDING` resolution not being double-counted as `"Belum ditindaklanjuti"` and (b) fractional RM quantities (`1.3 - 0.1 - 0.2 - 1.0` producing no phantom row and `0.3 - 0.1` printing `0.2`).

- id: B2-F2
  severity: low
  rule: docs/qa/README.md (White box / Black box format)
  path: docs/qa/2026-11-22-warehouse-transfer.md:49-50,90-92
  evidence: |
    Three items from round 1 CC-F3 and CC-F5 remain unaddressed in the QA report:
    1. `WB24` (`:90`, BR24 Forecast and RM Recommendation) and `WB25` (`:91`, BR25 Stok RM and Stok FG screens) still cite only `apps/api/src/modules/application/warehouse/transfer/internal/transfer.shared.ts:484` (`systemWarehouseId`) instead of the reader locations (`forecast/internal/forecast.stock.shared.ts:18-55`, `inventory/rm/stock/stock.service.ts:58-61,136`, `inventory/fg/stock/stock.service.ts:55-58`).
    2. `WB26` (`:92`) lists a directory and a file path with no `:line` numbers (`docs/qa/README.md:53` requires `path:line`) and omits `detail.tsx` and `sidebar.config.ts`.
    3. `BB29` and `BB30` (`:49-50`) still read `automated: QA black box` in `Evidence` instead of naming the automated print tests (`transfer.print.service.test.ts`, `transfer-print.test.ts`, `transfer-detail.test.tsx`).
  fix: Update `WB24`–`WB26` with exact `path:line` references for the Forecast, Stok RM/FG, Detail Gudang, and sidebar/list implementations, and name the automated print test files in `BB29` and `BB30`.

- id: B2-F3
  severity: low
  rule: module-documentation (rules 3, 10)
  path: docs/modules/warehouse/transfer/flow.md:147-149,156-160; docs/modules/warehouse/transfer/data.md:149-150; docs/modules/warehouse/transfer/api.md:81
  evidence: |
    Three items from round 1 CC-F5 remain unaddressed in the module docs:
    1. `flow.md:157` still cites stale pre-T8 line ranges in `warehouse/warehouse.service.ts` (`:130-135 list, :154-158 detail, :197-217 update, :249 soft delete, :279-315 clean`; current lines are `:170-198`, `:200-204`, `:232-283`, `:285-315`).
    2. `flow.md:147-149,156,160` and `data.md:149-150` retain future-tense planning text (`feature-plan checks...`, `verified in the plan`, `the plan decides (L137)`, `Before the migration adds a CHECK... the plan greps...`).
    3. `api.md:81` still describes `404 NOT_FOUND` only for the system Warehouse, omitting missing transfer slug, receipt id, and resolution id lookups (`transfer.service.ts:532,592,654,669`, `transfer.shared.ts:179`).
  fix: Refresh the `warehouse.service.ts` line numbers in `flow.md:157`, replace the future-tense planning notes in `flow.md:147-149,156,160` and `data.md:149-150` with implemented facts, and include missing transfer/receipt/resolution lookups in `api.md:81`.

Coverage:
- `/private/tmp/warehouse-transfer/code-branch-r2/prev.md` (lines 1-328, full)
- `/private/tmp/warehouse-transfer/code-branch-r2/a/delta.diff` (lines 1-606, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/prisma/migrations/20261122040000_stock_transfer_decider_checks/migration.sql` (lines 1-15, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/prisma/migrations/20261121130100_stock_transfers/migration.sql` (lines 280-359)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/prisma/migrations/20261122030000_stock_transfer_loss_decider_check/migration.sql` (lines 1-4, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/prisma/schema.prisma` (lines 1475-1615)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/test/warehouse/transfer/transfer.checks.migration.test.ts` (lines 1-123, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/transfer/transfer.service.ts` (lines 175-678)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/transfer/internal/transfer.shared.ts` (lines 135-360, 395-545)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/transfer/transfer.route.ts` (lines 1-73, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/transfer/policy/policy.route.ts` (lines 1-22, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/transfer/policy/policy.service.ts` (lines 1-94, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/transfer/carry/carry.service.ts` (lines 1-97, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/warehouse.service.ts` (lines 150-315)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/test/warehouse/transfer/transfer.posting.service.test.ts` (lines 1-150)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/test/warehouse/transfer/transfer.draft.service.test.ts` (lines 1-150)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/packages/shared/src/warehouse/transfer/transfer.schema.ts` (lines 1-50)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx` (lines 1-100, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/transfer/components/transfer-detail-sections.tsx` (lines 1-84, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/transfer/transfer-print.ts` (lines 1-67, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/test/warehouse/transfer/components/transfer-detail.test.tsx` (lines 1-45, 150-220)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/test/warehouse/transfer/transfer-print.test.ts` (lines 1-93, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/modules/warehouse/transfer/{README.md (240-310), api.md (1-92), data.md (1-150), flow.md (80-160), ui.md (1-276)}`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/prd/README.md` (lines 65-85)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/qa/2026-11-22-warehouse-transfer.md` (lines 1-121, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/qa/README.md` (lines 1-66, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/.agents/skills/{backend-dev-flow/references/rules.md (1-150), frontend-dev-flow/references/rules.md (1-142), module-documentation/SKILL.md (1-150)}`

Limitations:
- Read-only review under the NO-SHELL RULE: could not run `bun test`, Vitest, `prisma migrate status`, `tsc`, or `git`; verification is by static inspection of `delta.diff` and commit `f2791bd1e` in `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction`.
- Did not re-inspect files outside the `f7588960c..f2791bd1e` delta except where needed for context.
