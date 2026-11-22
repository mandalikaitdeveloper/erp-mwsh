# CODE review r1 — warehouse-transfer, whole branch

- Reviewed commit: `f7588960c` (base `1d77d8fc0`, origin/main). Slices: ca contract lock (T4, first review), cb integration contract ↔ backend ↔ web, cc records.
- Reviewer: `agy:gemini-4-neon-high` (AGY 1.5.12, `--mode plan --sandbox`). Round 1 of 5. Verdict: REVISE in every slice; no high finding.
- Dispositions (all accepted, except two low items accepted as risks):
  - CA-F1, CA-F5 (D13): migration `20261122040000_stock_transfer_decider_checks` (orchestrator O4); tests dispatched to the be owner.
  - CA-F3 = CB-F1 = CC-F1, CB-F4: difference report gating and rows in the web app; fix dispatched to the fe owner.
  - CA-F2 = CB-F3 = CC-F2, CA-F4, CB-F2, CB-F6, CC-F3, CC-F4, CC-F5: records fixed by the orchestrator (ui.md, README, data.md, api.md, flow.md, QA report, PRD row back to `qa`).
  - Risks accepted (low): the composite FK of a resolution to its line and transfer (the service checks the pair under the transfer lock); the slug rename `transfer-1` collision of the T4 migration (check before the production deploy, named in the PR).

## Slice ca

Verdict: REVISE
Summary: [Certain] The core contract lock (4 migrations, Prisma schema models/indexes, `@erp/shared` schemas/enums, 8 permission keys with levels/prerequisites, and integration OpenAPI H06 preservation) is consistent across BE and FE, with no breaking H06 changes and no enum or permission-key drift. However, three medium findings remain open across the contract boundary: missing DB CHECK guards for `decided_by_id` on approved/rejected receipts and rejected losses (D13), four direct contradictions between `ui.md` (marked `implemented`) and the locked strict contract, and a BE↔FE eligibility mismatch on `GET /:slug/print?kind=DIFFERENCE_REPORT` that triggers HTTP 409 from an offered UI menu item.

Findings:
- id: CA-F1
  severity: medium
  rule: D13
  path: apps/api/prisma/migrations/20261121130100_stock_transfers/migration.sql:325-330,341-344; apps/api/prisma/migrations/20261122030000_stock_transfer_loss_decider_check/migration.sql:4
  evidence: |
    `README.md:183` marks BR13 as enforced in `service, DB CHECK`, and `data.md:134-135` states that the decider of a receipt differs from its checker and the decider of a loss differs from its recorder. However:
    1. On `stock_transfer_receipts`, `stock_transfer_receipts_accepted_check` (`status <> 'ACCEPTED' OR posting_group_id IS NOT NULL`) and `stock_transfer_receipts_rejected_check` (`status <> 'REJECTED' OR (reject_reason IS NOT NULL AND length(btrim(reject_reason)) > 0)`) never require `decided_by_id IS NOT NULL` when `approval_required = TRUE` (for `ACCEPTED`) or when `status = 'REJECTED'`. Because `stock_transfer_receipts_decider_check` is `decided_by_id IS NULL OR decided_by_id <> checked_by_id`, a row with `approval_required = TRUE, status = 'ACCEPTED', posting_group_id = <uuid>, decided_by_id = NULL` (or `status = 'REJECTED', decided_by_id = NULL`, or `approval_required = FALSE, status IN ('PENDING_APPROVAL', 'REJECTED')`) passes all DB CHECKs and bypasses the BR13/AB5 decider invariant.
    2. On `stock_transfer_resolutions`, `stock_transfer_resolutions_done_check` requires `decided_by_id IS NOT NULL`, but `stock_transfer_resolutions_rejected_check` does not require `decided_by_id IS NOT NULL` or `kind = 'LOSS'`. Thus a `LOSS` row with `status = 'REJECTED', decided_by_id = NULL` bypasses `stock_transfer_resolutions_decider_check`, and a `RETURN` row with `status = 'REJECTED'` passes the DB despite `flow.md:56-61` and `transfer.service.ts:606` forbidding rejection of a `RETURN`.
    The service writes in `transfer.service.ts:515,521,549-558,614-627` already satisfy all of these invariants.
  fix: |
    Add a new forward migration (D01 — do not edit applied migrations) adding named CHECK constraints:
    - On `stock_transfer_receipts`: require `decided_by_id IS NOT NULL` when `(approval_required AND status = 'ACCEPTED') OR status = 'REJECTED'`, and require `approval_required OR status = 'ACCEPTED'`.
    - On `stock_transfer_resolutions`: require `kind = 'LOSS' AND decided_by_id IS NOT NULL` when `status = 'REJECTED'`.

- id: CA-F2
  severity: medium
  rule: module-documentation (rules 2, 10, 11)
  path: docs/modules/warehouse/transfer/ui.md:109-110,142,177,262
  evidence: |
    `ui.md` is marked `implemented` (`ui.md:8`), but contradicts the locked shared contract, backend routes/services, and frontend implementation in four places:
    1. `ui.md:142` documents `GET …/:slug/print?kind=bukti-penerimaan&receipt`. `QueryStockTransferPrintSchema` (`packages/shared/src/warehouse/transfer/transfer.schema.ts:45,268-273`) accepts only `PACKING_LIST | DELIVERY_NOTE | RECEIPT_PROOF | DIFFERENCE_REPORT` (`kind=bukti-penerimaan` returns HTTP 422); both BE (`transfer.service.ts:667`) and FE (`transfer-detail.tsx:64,93`) use `RECEIPT_PROOF`.
    2. `ui.md:177` (Receive wireframe: `Catatan pemeriksaan`) and `ui.md:262` (Forms table: `receipt check | items with the received quantity, notes | ... | implemented`) claim receipt checks carry `notes`. `RequestStockTransferReceiptSchema` (`transfer.schema.ts:115-119`) is a `z.strictObject` with only `{ items, expected_version, idempotency_key }` (sending `notes` returns HTTP 422), `StockTransferReceipt` (`schema.prisma:1523-1548`) and `ResponseStockTransferReceiptSchema` (`transfer.schema.ts:165-177`) have no `notes`, and `transfer-receive.tsx:20-77` has no `notes` input.
    3. `ui.md:109` specifies `GET /api/app/warehouse/transfer/warehouse-options?entity_type`. `transfer.route.ts:45`, `transfer.service.ts:108-116`, and `apps/web/src/features/warehouse/transfer/transfer.service.ts:25-26` take no query parameter (`transfer-form.tsx:91-92` filters by `warehouse.type` client-side).
    4. `ui.md:110` states the Barang picker shows `item code, name, unit, available quantity per condition at the source`. `ResponseStockTransferItemOptionSchema` (`transfer.schema.ts:319-325`) and `itemOptions` (`transfer.service.ts:135-157`) return `{ slug, code, name, good_qty, reject_qty }` with no `unit` field (and `transfer-form.tsx:108` renders no `unit`).
  fix: |
    Update `docs/modules/warehouse/transfer/ui.md` to match the locked contract and code: change line 142 to `kind=RECEIPT_PROOF&receipt`, remove `Catatan pemeriksaan` (line 177) and `, notes` (line 262), remove `?entity_type` from `/warehouse-options` (line 109), and remove `unit` from the Barang picker row (line 110).

- id: CA-F3
  severity: medium
  rule: BR22, H05
  path: apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx:78,83; apps/api/src/modules/application/warehouse/transfer/transfer.service.ts:673-676
  evidence: |
    The frontend and backend disagree on the eligibility condition for `GET /:slug/print?kind=DIFFERENCE_REPORT` (BR22):
    - `transfer-detail.tsx:78`: `const canPrintDifferenceReport = transfer.summary.total_open > 0 || (transfer.resolutions?.length ?? 0) > 0;`
    - `transfer.service.ts:675-676`: `const differs = row.receipts.some((receipt) => receipt.status === "ACCEPTED") && row.items.some((item) => item.sent_qty.minus(item.received_qty).greaterThan(0)); if (row.sent_at === null || (!differs && resolutions.length === 0)) throw notYet(...);`
    Scenario: transfer T1 is sent (`status: "IN_TRANSIT"`, `sent_qty: 35`, `received_qty: 0`, `receipts: []` or only a `PENDING_APPROVAL` receipt, `resolutions: []`). `ResponseStockTransferSchema.summary.total_open` is `35 > 0` (`transfer.shared.ts:295`), so `TransferDetail` renders `"Berita Acara Selisih"` in the `Cetak` dropdown (`transfer-detail.tsx:83`). Clicking it calls `GET /:slug/print?kind=DIFFERENCE_REPORT`, which the backend rejects with HTTP 409 `STOCK_TRANSFER_STATE_INVALID` (`"Berita acara selisih tersedia saat ada selisih, retur, atau kehilangan"`).
  fix: |
    Align `canPrintDifferenceReport` in `transfer-detail.tsx:78` with the backend rule (`transfer.service.ts:674-676`): check `(acceptedReceipts.length > 0 && (transfer.items?.some((item) => item.sent_qty > item.received_qty) ?? false)) || (transfer.resolutions?.length ?? 0) > 0` (and add a component test verifying `"Berita Acara Selisih"` is hidden on an `IN_TRANSIT` transfer with no accepted receipt and no resolutions).

- id: CA-F4
  severity: low
  rule: module-documentation (rules 2, 6, 10)
  path: docs/modules/warehouse/transfer/README.md:253-261,293; docs/modules/warehouse/transfer/data.md:67; docs/modules/warehouse/transfer/api.md:20,46; docs/modules/warehouse/transfer/ui.md:277
  evidence: |
    Minor documentation drift after implementation:
    1. `README.md:253-261` leaves the `Test` column of `AB1`–`AB9` as `PENDING` while `Status` is `implemented` (only `AB10` at `:262` names its test files), and `README.md:293` (`Coverage` row C8) still lists `AB1–AB9` instead of `AB1–AB10`.
    2. `data.md:67` (`StockTransferApprovalPolicyChange`) omits the `response` JSONB column added by `20261122020000_stock_transfer_event_response/migration.sql:3` (unlike `StockTransferEvent` at `data.md:65`).
    3. `api.md:20` lists `Errors: 401, 403` for `GET /item-options`, omitting `400` (`STOCK_TRANSFER_INVALID` at `transfer.service.ts:130`) and `422` (`validate("query", ...)` at `transfer.route.ts:46`); `api.md:46` cites stale line numbers `warehouse.service.ts:114-120` (actual lines are `155-166`).
    4. `ui.md:277` states `STOCK_INSUFFICIENT` at Kirim shows an `Alert` "with the short lines", whereas `postStockEntries` (`apps/api/src/lib/stock-ledger.ts:131`, unchanged by user decision) throws `BadRequestError("Saldo kondisi stok tidak mencukupi", "STOCK_INSUFFICIENT")` without a `details` list.
  fix: |
    Fill in the concrete test file names for `AB1`–`AB9` and update `C8` to `AB1–AB10` in `README.md`; mention `response` on `StockTransferApprovalPolicyChange` in `data.md:67`; add `400, 422` to `GET /item-options` and update the line reference in `api.md`; adjust `ui.md:277` to match the generic `STOCK_INSUFFICIENT` alert message.

- id: CA-F5
  severity: low
  rule: D13
  path: apps/api/prisma/migrations/20261121130100_stock_transfers/migration.sql:67,269-272,282-284,303-305; apps/api/prisma/schema.prisma:1565-1589
  evidence: |
    Secondary DB constraint hardening gaps:
    1. `stock_transfers_cancel_check` (`migration.sql:303-305`) checks `"cancel_reason" IS NOT NULL` without `length(btrim("cancel_reason")) > 0`, unlike `stock_transfer_receipts_rejected_check` (`:328`) and `stock_transfer_resolutions_rejected_check` (`:344`).
    2. `stock_transfer_resolutions` (`schema.prisma:1565-1589`, `migration.sql:269-272`) holds both `transfer_id` and `transfer_item_id` with independent FKs rather than a composite FK `(transfer_item_id, transfer_id) -> stock_transfer_items(id, transfer_id)` (compare `qc_returns` and `qc_loan_settlements` in `schema.prisma:3039,3061`), and `stock_transfer_receipts.sequence` (`migration.sql:67`) has no `CHECK ("sequence" > 0)`.
    3. `migration.sql:282-284` (`UPDATE "warehouses" SET "slug" = "slug" || '-1' WHERE "slug" IN ('transfer', 'dalam-perjalanan')`) would fail on `warehouses_slug_key` if a pre-existing warehouse already uses slug `transfer-1` or `dalam-perjalanan-1`.
  fix: |
    Include `length(btrim("cancel_reason")) > 0`, `sequence > 0`, and (if desired) a composite FK `(transfer_item_id, transfer_id) -> stock_transfer_items(id, transfer_id)` in the follow-up forward migration for CA-F1 (do not modify applied migrations). Before production deploy, verify no warehouse holds slug `transfer-1` or `dalam-perjalanan-1`.

Coverage:
- Slice files (all 10 read in full in <= 150-line chunks):
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/prisma/schema.prisma` (lines 1-3260)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/prisma/migrations/20261121130000_stock_transfer_enum_values/migration.sql` (lines 1-7)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/prisma/migrations/20261121130100_stock_transfers/migration.sql` (lines 1-359)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/prisma/migrations/20261122020000_stock_transfer_event_response/migration.sql` (lines 1-7)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/prisma/migrations/20261122030000_stock_transfer_loss_decider_check/migration.sql` (lines 1-4)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/packages/shared/src/warehouse/transfer/transfer.schema.ts` (lines 1-338)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/packages/shared/src/warehouse/transfer/policy/policy.schema.ts` (lines 1-37)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/packages/shared/src/enums.ts` (lines 1-276)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/packages/shared/src/rbac/permissions.ts` (lines 1-255)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/packages/shared/src/rbac/permission-dependencies.ts` (lines 1-187)
- Diff, design, plan, rules, and cross-boundary context files read:
  - `/private/tmp/warehouse-transfer/code-branch-r1/ca/delta.diff` (lines 1-150, 350-1191)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/modules/warehouse/transfer/{README,data,api,flow,ui}.md` (all full)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/plans/2026-11-21-warehouse-transfer.md` (full)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/architecture/0009-in-transit-warehouse.md` (full)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/modules/README.md` (full), `docs/prd/README.md` (full)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/reviews/2026-11-22-warehouse-transfer-code-{be-r1,be-r2,fe-r5}.md` (all full)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/.agents/skills/backend-dev-flow/references/{rules,rules/data,rules/api,rules/security}.md` (rules, data, api full; security 1-300)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/.agents/skills/frontend-dev-flow/references/rules.md` (full)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/.agents/skills/module-documentation/SKILL.md` (lines 1-150)
  - Contract neighbors: `packages/shared/src/{index.ts,lib/boundary.ts,rbac/permission-levels.ts,warehouse/warehouse.schema.ts,integration/warehouse/warehouse.schema.ts,inventory/stock-condition/stock-condition.schema.ts,warehouse/transfer/transfer.schema.test.ts (1-150, 251-358),warehouse/transfer/policy/policy.schema.test.ts}`
  - Backend consumers: `apps/api/prisma/seed-data/rbac.ts`, `apps/api/src/modules/application/warehouse/{warehouse.route.ts,warehouse.schema.ts,warehouse.service.ts}`, `apps/api/src/modules/application/warehouse/transfer/{transfer.route.ts,transfer.controller.ts,transfer.schema.ts,transfer.service.ts,internal/transfer.shared.ts,carry/carry.service.ts,policy/policy.{route,controller,service}.ts}`, `apps/api/src/modules/integration/warehouse/warehouse.service.ts`, `apps/api/src/lib/{stock-ledger.ts (100-160, 240-310),integration-openapi.ts (620-685),errors.ts}`, `apps/api/src/middleware/error.handler.ts`, `apps/api/src/test/{setup.ts (1-150),warehouse/transfer/transfer.routes.test.ts (1-150)}`, `apps/api/prisma/migrations/20261019090000_qc_incoming/migration.sql` (880-962)
  - Frontend consumers: `apps/web/src/shared/permissions.ts`, `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/components/layout/sidebar.config.ts` (1-150), `apps/web/src/features/warehouse/{warehouse.constants.ts,components/detail.tsx (1-150),components/warehouse-form-dialog.tsx (1-150)}`, `apps/web/src/features/warehouse/transfer/{transfer.service.ts,transfer.queries.ts,use.transfer.ts,transfer.labels.ts,transfer-form.schema.ts,transfer-print.ts,components/{transfer-form,transfer-edit-page,transfer-prepare,transfer-receive,transfer-detail,transfer-detail-sections,transfer-resolution-dialog,transfer-decision-dialog,transfer-list,transfer-list-table,warehouse-transfer-section}.tsx,policy/{policy.service.ts,policy.queries.ts,use.policy.ts,components/policy-card.tsx}}`, `apps/web/src/app/(application)/{system-settings.tsx,warehouse/transfer/{index,new,$slug/index,$slug/edit,$slug/prepare,$slug/receive}.tsx}`

Limitations:
- Read-only review under the NO-SHELL RULE: could not run `prisma validate`, `prisma migrate status`, `bun run test:migration`, `bun run --cwd packages/shared gate`, `bun run check:parity --strict`, `turbo run typecheck`, or `git diff`; all verification is by static inspection of commit `f7588960c` in `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction` and `delta.diff`.
- `apps/api/docs/postman/erp-flamboyan.postman_collection.json` and `docs/product-context.md` were not inspected (they belong to the T25 docs/records slice rather than slice `ca`).

## Slice cb

Verdict: REVISE
Summary: Cross-layer integration of the 24 transfer and policy endpoints, the 8 new permission keys/levels/dependencies/scopes, the Prisma/shared enum parity, and the H06 non-breaking integration contract is consistent across `packages/shared`, `apps/api`, and `apps/web`. Three medium integration mismatches remain open: the detail page offers `DIFFERENCE_REPORT` before any receipt is accepted or resolution exists (returning 409 from the API), `STOCK_INSUFFICIENT` short-line details documented in `ui.md` and parsed by the web detail view are never emitted by the backend, and `ui.md` contradicts the implemented contract in four places. Three low-severity findings are also listed below.

Findings:
- id: CB-F1
  severity: medium
  rule: -
  path: apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx:78; apps/api/src/modules/application/warehouse/transfer/transfer.service.ts:673-676
  evidence: `transfer-detail.tsx:78` gates the "Berita Acara Selisih" print menu item with `const canPrintDifferenceReport = transfer.summary.total_open > 0 || (transfer.resolutions?.length ?? 0) > 0;`. However, `transfer.service.ts:675-676` rejects `GET /:slug/print?kind=DIFFERENCE_REPORT` with 409 `STOCK_TRANSFER_STATE_INVALID` unless `row.receipts.some((receipt) => receipt.status === "ACCEPTED") && row.items.some((item) => item.sent_qty.minus(item.received_qty).greaterThan(0))` or `resolutions.length > 0` (also asserted in `transfer.print.service.test.ts:54` and `:79`). Because `summary.total_open` equals `total_sent > 0` immediately after `send` (and while a first receipt check is `PENDING_APPROVAL` or `REJECTED`), every newly sent `IN_TRANSIT` transfer shows "Berita Acara Selisih" in the Cetak dropdown and fails with 409 when clicked.
  fix: Update `canPrintDifferenceReport` in `transfer-detail.tsx:78` to match the backend rule: `transfer.sent_at !== null && ((acceptedReceipts.length > 0 && (transfer.items ?? []).some((item) => item.sent_qty > item.received_qty)) || (transfer.resolutions?.length ?? 0) > 0)`.

- id: CB-F2
  severity: medium
  rule: -
  path: apps/api/src/modules/application/warehouse/transfer/transfer.service.ts:485-487; apps/api/src/lib/stock-ledger.ts:131; apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx:28-40,92,94; docs/modules/warehouse/transfer/ui.md:277
  evidence: `ui.md:277` states "`STOCK_INSUFFICIENT` at Kirim shows an `Alert` on the detail page with the short lines." `transfer-detail.tsx:28-40` implements `stockShortLines(error.body)` expecting `body.details` entries with `{ message }` or `{ item_name, available_qty, required_qty }`. On the backend, `transfer.service.ts:487` calls `postMoves` → `postStockEntries` (`stock-ledger.ts:131`), which throws `new BadRequestError("Saldo kondisi stok tidak mencukupi", "STOCK_INSUFFICIENT")`. `BadRequestError` (`apps/api/src/lib/errors.ts:19-23`) carries no `details` property, so `errorHandler` (`apps/api/src/middleware/error.handler.ts:27-37`) never returns `details`. Consequently `stockShortLines` always returns `[]` and the short lines are never shown.
  fix: Either enrich `STOCK_INSUFFICIENT` in `transfer.service.ts` `send` with per-line shortage details (`{ item_name, available_qty, required_qty }` via a `details`-capable 400 `AppError`) so the backend fulfills `ui.md:277` and `transfer-detail.tsx`, or (if only the generic message is intended) update `ui.md:277` and remove the dead `stockShortLines` parsing in `transfer-detail.tsx`.

- id: CB-F3
  severity: medium
  rule: module-documentation
  path: docs/modules/warehouse/transfer/ui.md:109,110,142,177,262
  evidence: Four statements in `ui.md` (marked `implemented` after the records commit) contradict the shared contract, backend routes, and web implementation: (1) `:177` wireframe ("Catatan pemeriksaan") and `:262` Forms row (`receipt check | items with the received quantity, notes | ... | implemented`) document a receipt `notes` field that does not exist in `StockTransferReceipt` (`schema.prisma:1523-1548`), `RequestStockTransferReceiptSchema` (`transfer.schema.ts:115-119`, `z.strictObject`), `transfer.service.ts`, or `transfer-receive.tsx`; (2) `:142` writes `GET …/:slug/print?kind=bukti-penerimaan&receipt`, whereas `QueryStockTransferPrintSchema` (`transfer.schema.ts:272`), `transfer.service.ts:667`, and `transfer-detail.tsx:83,93` require `kind=RECEIPT_PROOF` (`bukti-penerimaan` fails with 422); (3) `:109` writes `GET /api/app/warehouse/transfer/warehouse-options?entity_type`, whereas `transfer.route.ts:45`, `transfer.service.ts:108`, and `apps/web/src/features/warehouse/transfer/transfer.service.ts:25-26` take no `entity_type` query parameter; (4) `:110` states the Barang picker shows `unit`, which is absent from `ResponseStockTransferItemOptionSchema` (`transfer.schema.ts:319-325`), `transfer.service.ts:135-157`, and `transfer-form.tsx:108`.
  fix: Update `docs/modules/warehouse/transfer/ui.md` to remove `Catatan pemeriksaan` / `notes` from the receipt wireframe and Forms table, change `kind=bukti-penerimaan` to `kind=RECEIPT_PROOF`, remove `?entity_type` from the `/warehouse-options` reference, and remove `unit` from the Barang picker row.

- id: CB-F4
  severity: low
  rule: -
  path: apps/web/src/features/warehouse/transfer/transfer-print.ts:39-47
  evidence: For `DIFFERENCE_REPORT`, `transfer-print.ts:40-46` builds `printRows` from `data.resolutions` plus `items.filter((item) => item.free_qty > 0)`. Because `transfer.service.ts:675` authorizes `DIFFERENCE_REPORT` whenever an `ACCEPTED` receipt exists and `sent_qty - received_qty > 0`, a transfer with an accepted partial receipt (e.g., 30 of 35) and a follow-up `PENDING_APPROVAL` receipt for the remaining 5 (`free_qty === 0`, `resolutions === []`) receives 200 from the API but renders an empty table (`printRows = []`) in the printout.
  fix: Include pending-receipt open quantities in `transfer-print.ts:39-47` (computing `pendingReceiptQty = sent_qty - received_qty - returned_qty - lost_qty - free_qty - pendingResolutionQty` per line and emitting a row such as `"Menunggu persetujuan penerimaan"` when `> 0`).

- id: CB-F5
  severity: low
  rule: D13
  path: apps/api/prisma/migrations/20261121130100_stock_transfers/migration.sql:303-305
  evidence: `stock_transfers_cancel_check` enforces `CHECK ("status" <> 'CANCELLED' OR ("cancel_reason" IS NOT NULL AND "cancelled_by_id" IS NOT NULL AND "cancelled_at" IS NOT NULL))`, omitting `length(btrim("cancel_reason")) > 0`. Every other reason CHECK in the same migration (`stock_transfer_receipts_rejected_check` `:328`, `stock_transfer_resolutions_reason_check` `:340`, `stock_transfer_resolutions_rejected_check` `:344`, `stock_transfer_approval_policy_changes_reason_check` `:354`) checks `length(btrim(...)) > 0`. While the route schema and service currently reject blank reasons, the DB constraint alone permits whitespace-only `cancel_reason`.
  fix: Add a small follow-up migration tightening `stock_transfers_cancel_check` to include `AND length(btrim("cancel_reason")) > 0` (consistent with the other four reason CHECKs).

- id: CB-F6
  severity: low
  rule: module-documentation
  path: docs/modules/warehouse/transfer/README.md:253-261; docs/prd/README.md:76
  evidence: (1) In `docs/modules/warehouse/transfer/README.md:253-261`, abuse cases `AB1`–`AB9` have `Status: implemented` after T25, yet their `Test` column still reads `PENDING` (only `AB10` at `:262` lists its test files). (2) In `docs/prd/README.md:76`, the `warehouse/transfer` row already has `Status: implemented` and `Next: -` before QA (`T27`–`T30`) and `branch-finish`, contradicting `docs/prd/README.md:28-30` (`qa | QA` after the ARC records commit; `implemented | -` at `branch-finish` step 3) and plan `T26` (`docs/plans/2026-11-21-warehouse-transfer.md:71`: "Records commit; PRD row `Next: QA`; next QA (solo)").
  fix: Populate the `Test` column of `AB1`–`AB9` in `docs/modules/warehouse/transfer/README.md` with their implementing test files (`transfer.posting.service.test.ts`, `transfer.routes.test.ts`, `transfer.draft.service.test.ts`), and set `docs/prd/README.md:76` to `qa | QA` until `branch-finish` step 3.

Coverage:
- `/private/tmp/warehouse-transfer/code-branch-r1/cb/delta.diff` (full, lines 1-959)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/packages/shared/src/warehouse/transfer/transfer.schema.ts` (full, lines 1-338)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/packages/shared/src/warehouse/transfer/policy/policy.schema.ts` (full, lines 1-37)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/packages/shared/src/warehouse/warehouse.schema.ts` (full, lines 1-95)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/packages/shared/src/integration/warehouse/warehouse.schema.ts` (full, lines 1-97)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/packages/shared/src/inventory/stock-condition/stock-condition.schema.ts` (lines 1-150 of 152)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/packages/shared/src/lib/boundary.ts` (full, lines 1-66)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/packages/shared/src/enums.ts` (full, lines 1-276)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/packages/shared/src/index.ts` (full, lines 1-21)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/packages/shared/src/rbac/permissions.ts` (lines 1-150)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/packages/shared/src/rbac/permission-levels.ts` (full, lines 1-204)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/packages/shared/src/rbac/permission-dependencies.ts` (lines 1-150)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/prisma/schema.prisma` (lines 101-250, 601-1200, 1251-1850, 1901-2350, 2901-3260)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/prisma/migrations/20261121130000_stock_transfer_enum_values/migration.sql` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/prisma/migrations/20261121130100_stock_transfers/migration.sql` (full, lines 1-359)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/prisma/migrations/20261122020000_stock_transfer_event_response/migration.sql` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/prisma/migrations/20261122030000_stock_transfer_loss_decider_check/migration.sql` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/prisma/seed-data/rbac.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/app.routes.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/warehouse.route.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/warehouse.controller.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/warehouse.service.ts` (full, lines 1-387)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/warehouse.schema.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/transfer/transfer.route.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/transfer/transfer.controller.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/transfer/transfer.service.ts` (full, lines 1-678)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/transfer/transfer.schema.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/transfer/internal/transfer.shared.ts` (full, lines 1-560)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/transfer/policy/policy.route.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/transfer/policy/policy.controller.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/transfer/policy/policy.service.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/transfer/policy/policy.schema.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/transfer/carry/carry.service.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/transfer/carry/queue/carry.queue.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/transfer/carry/queue/carry.worker.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/integration/warehouse/warehouse.service.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/lib/stock-ledger.ts` (lines 1-300)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/lib/errors.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/lib/validator.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/lib/integration-openapi.ts` (lines 601-685)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/middleware/error.handler.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/worker.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/test/setup.ts` (lines 1-150)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/test/fixtures/system-warehouse.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/test/warehouse/transfer/transfer.routes.test.ts` (lines 1-150)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/test/warehouse/transfer/transfer.policy.routes.test.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/test/warehouse/transfer/transfer.print.service.test.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/test/warehouse/transfer/transfer.cross-module.test.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/transfer/transfer.service.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/transfer/transfer.queries.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/transfer/use.transfer.ts` (full, lines 1-164)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/transfer/transfer.labels.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/transfer/transfer-form.schema.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/transfer/transfer-print.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/transfer/policy/policy.service.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/transfer/policy/policy.queries.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/transfer/policy/use.policy.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/transfer/policy/components/policy-card.tsx` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/transfer/components/transfer-detail-sections.tsx` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/transfer/components/transfer-form.tsx` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/transfer/components/transfer-edit-page.tsx` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/transfer/components/transfer-prepare.tsx` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/transfer/components/transfer-receive.tsx` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/transfer/components/transfer-list.tsx` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/transfer/components/transfer-list-table.tsx` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/transfer/components/transfer-resolution-dialog.tsx` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/transfer/components/transfer-decision-dialog.tsx` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/transfer/components/warehouse-transfer-section.tsx` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/warehouse.constants.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/warehouse.service.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/components/detail.tsx` (lines 1-150)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/components/warehouse-form-dialog.tsx` (lines 1-150)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/app/(application)/warehouse/transfer/{index,new}.tsx` and `$slug/{index,edit,prepare,receive}.tsx` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/app/(application)/system-settings.tsx` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/shared/permissions.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/rbac/permission/permission-scopes.ts` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/components/layout/sidebar.config.ts` (lines 1-150)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/lib/{api,query}.ts` (lines 1-150, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/lib/utils/print-report.ts` (full, lines 1-431)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/inventory/{rm,fg}/stock/{use.stock,stock.queries}.ts` and `fg/stock/reject/use.reject.ts` (lines 1-150)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/qc/handover/use.handover.ts` (lines 1-150)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/app/(application)/qc/handover/index.tsx` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/test/warehouse/transfer/{transfer.service.test.ts,use.transfer.test.tsx,transfer-print.test.ts}` (lines 1-150, 1-150, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/modules/warehouse/transfer/{README,api,data,flow,ui}.md` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/plans/2026-11-21-warehouse-transfer.md` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/architecture/{0009-in-transit-warehouse,README}.md` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/{modules/README,prd/README,product-context}.md` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/reviews/2026-11-22-warehouse-transfer-code-{be-r2,fe-r5}.md` (full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/.agents/skills/{backend-dev-flow/references/rules,frontend-dev-flow/references/rules,module-documentation/SKILL}.md` (full, full, lines 1-150)

Limitations:
- Read-only review under the NO-SHELL RULE: could not run `bun run check:parity`, `bun test`, Vitest, `tsc --noEmit`, `postman:validate`, or `git` commands.
- Could not locate or inspect the Warehouse Transfer entries inside the 18,625-line `apps/api/docs/postman/erp-flamboyan.postman_collection.json` without a search tool.

## Slice cc

Verdict: REVISE
Summary: [Certain] The migrations, CHECK constraints, enums, permission keys, act-as BR7 list, ADR 0009, and `docs/product-context.md` match the backend and shared contract at commit `f7588960c`, including the one-way `warehouses_in_transit_type_check` and LOSS-only decider CHECK. Four medium issues remain: a cross-track print availability bug where FE offers `DIFFERENCE_REPORT` while BE returns 409, four contract contradictions in `ui.md`, script-truncated text and wrong/missing `path:line` entries in the QA report, and `Test: PENDING` left on `AB1`–`AB9` in the module README.

Findings:
- id: CC-F1
  severity: medium
  rule: module-documentation rule 2 (BR22)
  path: apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx:78; apps/api/src/modules/application/warehouse/transfer/transfer.service.ts:674-676
  evidence: Backend `printData` (`transfer.service.ts:675-676`) allows `DIFFERENCE_REPORT` only when `row.sent_at !== null` and (`(row.receipts.some((r) => r.status === "ACCEPTED") && row.items.some((i) => i.sent_qty.minus(i.received_qty).greaterThan(0)))` or `resolutions.length > 0`), throwing `409 STOCK_TRANSFER_STATE_INVALID` otherwise. Frontend `TransferDetail` (`transfer-detail.tsx:78`) computes `const canPrintDifferenceReport = transfer.summary.total_open > 0 || (transfer.resolutions?.length ?? 0) > 0;`. Because `summary.total_open` is `sent - received - returned - lost` (`transfer.shared.ts:295`), every freshly sent `IN_TRANSIT` transfer with zero accepted receipts and zero resolutions (or with only a `PENDING_APPROVAL` receipt) has `total_open > 0`, so the Cetak menu offers "Berita Acara Selisih" and clicking it fails with `409 STOCK_TRANSFER_STATE_INVALID` (contradicting `ui.md:148, 278` and BR22).
  fix: Gate `canPrintDifferenceReport` in `transfer-detail.tsx:78` on `transfer.sent_at !== null && ((acceptedReceipts.length > 0 && (transfer.items?.some((item) => item.sent_qty > item.received_qty) ?? transfer.summary.total_open > 0)) || (transfer.resolutions?.length ?? 0) > 0)` and add a UI test verifying "Berita Acara Selisih" is hidden when `status === "IN_TRANSIT"` with no accepted receipt and no resolution.

- id: CC-F2
  severity: medium
  rule: module-documentation rule 2
  path: docs/modules/warehouse/transfer/ui.md:109, 110, 142, 177, 262
  evidence: Four statements in `ui.md` contradict `@erp/shared`, BE routes, and FE code: (1) `ui.md:142` documents `GET …/:slug/print?kind=bukti-penerimaan&receipt`, while `QueryStockTransferPrintSchema` (`packages/shared/src/warehouse/transfer/transfer.schema.ts:45, 268-273`), `transfer.service.ts:667`, and `transfer-detail.tsx:64, 93` require `kind=RECEIPT_PROOF` (`bukti-penerimaan` answers `422 VALIDATION_ERROR`). (2) `ui.md:177` shows `Catatan pemeriksaan` and `ui.md:262` lists `receipt check | items with the received quantity, notes | ... | implemented`, whereas `RequestStockTransferReceiptSchema` (`transfer.schema.ts:115-119`) is a `z.strictObject` with only `{ items, expected_version, idempotency_key }` (sending `notes` returns 422), `stock_transfer_receipts` (`schema.prisma:1523-1548`) has no `notes` column, and `transfer-receive.tsx:20-77` has no notes field. (3) `ui.md:109` documents `GET /api/app/warehouse/transfer/warehouse-options?entity_type`, whereas `transfer.route.ts:45`, `transfer.controller.ts:26`, `transfer.service.ts:108-116`, and FE `transfer.service.ts:25-26` take no query parameter (FE filters client-side in `transfer-form.tsx:91-92`). (4) `ui.md:110` states the Barang picker displays `unit`, whereas `ResponseStockTransferItemOptionSchema` (`transfer.schema.ts:319-325`), `transfer.service.ts:135-157`, and `transfer-form.tsx:108` return and show only `{ slug, code, name, good_qty, reject_qty }`.
  fix: Update `docs/modules/warehouse/transfer/ui.md`: change `:142` to `?kind=RECEIPT_PROOF&receipt`, remove `Catatan pemeriksaan` (`:177`) and `, notes` (`:262`), remove `?entity_type` (`:109`), and remove `unit,` (`:110`).

- id: CC-F3
  severity: medium
  rule: docs/qa/README.md (White box / Black box format)
  path: docs/qa/2026-11-22-warehouse-transfer.md:29, 31, 57, 67-93
  evidence: (1) Twelve rows are truncated mid-word or mid-sentence: `BB9` (`:29`, missing closing quote on `"Penyiap barang tidak dapat menyetujui persiapannya sendiri`), `BB11` (`:31`, `requested quanti`), `BB37` (`:57`, `no stock moveme`), `WB6` (`:72`, `of the transf`), `WB8` (`:74`, `and the re`), `WB10` (`:76`, `A line with pr`), `WB13` (`:79`, `entered the check`), `WB17` (`:83`, `of the tran`), `WB19` (`:85`, `at the`), `WB21` (`:87`, `when, a`), `WB22` (`:88`, stops before berita acara selisih), `WB27` (`:93`, `no stock moveme`). (2) Every row `WB1`–`WB27` (`:67-93`) repeats the same generic folder string `` `apps/api/src/modules/application/warehouse/transfer/` (service and `internal/transfer.shared.ts`) `` with no `:line` numbers (`docs/qa/README.md:53` requires `path:line`), and points to the wrong files for `WB11` (`apps/api/src/lib/stock-ledger.ts`), `WB20` (`transfer.route.ts:44-71`, `policy/policy.route.ts:13-20`), `WB21` (`policy/policy.service.ts:14-94`, migration `20261121130100_stock_transfers`), `WB24` (`forecast/internal/forecast.stock.shared.ts:18-55`), `WB25` (`inventory/rm/stock/stock.service.ts:58-61, 136-147`, `inventory/fg/stock/stock.service.ts:55-58`), `WB26` (`apps/web/src/features/warehouse/components/detail.tsx`, `warehouse-transfer-section.tsx`, `transfer-list.tsx`, `sidebar.config.ts:111-118`), and `WB27` (`carry/carry.service.ts:26-97`, `carry/queue/carry.queue.ts`, `carry/queue/carry.worker.ts`, `worker.ts:111-116`).
  fix: Restore the full untruncated text in `BB9`, `BB11`, `BB37`, `WB6`, `WB8`, `WB10`, `WB13`, `WB17`, `WB19`, `WB21`, `WB22`, `WB27`, and replace the copy-pasted `Code location` in `WB1`–`WB27` with the exact `path:line` of each rule's implementation.

- id: CC-F4
  severity: medium
  rule: module-documentation rule 6 (T11)
  path: docs/modules/warehouse/transfer/README.md:253-261, 293
  evidence: In `README.md` (`Status: implemented`), abuse cases `AB1`–`AB9` (`:253-261`) still list `PENDING` in the `Test` column while `Status` is `implemented`, whereas `AB10` (`:262`) names its test files (`transfer.routes.test.ts`, `forbid-act-as.routes.test.ts`) and `docs/reviews/2026-11-21-warehouse-transfer-be-security.md:20-22` already maps `AB1`–`AB9` to `transfer.posting.service.test.ts`, `transfer.routes.test.ts`, and `transfer.draft.service.test.ts`. `Coverage` row `C8` (`:293`) also still reads `AB1–AB9` instead of `AB1–AB10`.
  fix: Replace `PENDING` in `AB1`–`AB9` (`README.md:253-261`) with the exact test file names covering each case, and update `C8` (`:293`) to `AB1–AB10`.

- id: CC-F5
  severity: low
  rule: module-documentation rules 3, 10
  path: docs/modules/warehouse/transfer/ui.md:4-5; docs/modules/warehouse/transfer/api.md:46, 81; docs/modules/warehouse/transfer/flow.md:97, 142, 147-149, 156-160; docs/modules/warehouse/transfer/data.md:148-149; docs/qa/2026-11-22-warehouse-transfer.md:49-50
  evidence: Stale pre-implementation notes and shifted line references remain after T25: (1) `ui.md:4-5` still says `QA report (black box per AC): PENDING (feature-plan)` instead of linking to `docs/qa/2026-11-22-warehouse-transfer.md` (and `docs/plans/2026-11-21-warehouse-transfer.md:72-75, 156, 180` still references `2026-11-21-warehouse-transfer.md`). (2) `api.md:46` and `flow.md:142` cite `warehouse.service.ts:114-120` (now `:155-166`); `flow.md:97` cites `:197, :249` (now `:244, :304`); `flow.md:157-158` cites pre-T8 line ranges in `warehouse.service.ts`, `integration/warehouse/warehouse.service.ts`, and `integration/warehouse/warehouse.schema.ts`. (3) `flow.md:147-149, 156, 160` and `data.md:148-149` retain future-tense planning text (`feature-plan checks...`, `verified in the plan`, `the plan decides (L137)`). (4) `api.md:81` describes `404 NOT_FOUND` only for the system Warehouse, omitting missing transfer slug, receipt id, and resolution id (`transfer.shared.ts:26`). (5) `docs/qa/2026-11-22-warehouse-transfer.md:49-50` (`BB29`, `BB30`) puts `automated: QA black box` in `Evidence` instead of naming `transfer.print.service.test.ts` / `transfer-print.test.ts` / `transfer-detail.test.tsx`.
  fix: Refresh the stale line numbers and future-tense notes in `api.md`, `flow.md`, `data.md`, and `ui.md`, link the QA report from `ui.md`, include missing transfer/receipt/resolution lookups in `api.md:81`, and name the automated print tests in `BB29`/`BB30`.

Coverage:
- Slice files (all read in full):
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/modules/warehouse/transfer/README.md` (lines 1-453)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/modules/warehouse/transfer/api.md` (lines 1-92)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/modules/warehouse/transfer/data.md` (lines 1-149)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/modules/warehouse/transfer/flow.md` (lines 1-160)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/modules/warehouse/transfer/ui.md` (lines 1-278)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/architecture/0009-in-transit-warehouse.md` (lines 1-77)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/product-context.md` (lines 1-179)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/modules/act-as/README.md` (lines 1-279)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/prd/README.md` (lines 1-111)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/qa/2026-11-22-warehouse-transfer.md` (lines 1-121)
  - `/private/tmp/warehouse-transfer/code-branch-r1/cc/delta.diff` (lines 1-150, 1150-1298)
- Rules, plan, indexes, and reviews:
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/.agents/skills/module-documentation/SKILL.md` (full)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/.agents/skills/backend-dev-flow/references/rules.md` (full)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/.agents/skills/frontend-dev-flow/references/rules.md` (full)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/plans/2026-11-21-warehouse-transfer.md` (full)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/modules/README.md` (full)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/architecture/README.md` (full)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/qa/README.md` (full)
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/reviews/2026-11-21-warehouse-transfer-be-security.md` (lines 1-150), `2026-11-21-warehouse-transfer-fe-security.md` (full), `2026-11-22-warehouse-transfer-code-be-r2.md` (full), `2026-11-22-warehouse-transfer-code-fe-r5.md` (full)
- Code cross-checked at commit `f7588960c`:
  - Migrations: `20261121130000_stock_transfer_enum_values/migration.sql`, `20261121130100_stock_transfers/migration.sql`, `20261122020000_stock_transfer_event_response/migration.sql`, `20261122030000_stock_transfer_loss_decider_check/migration.sql` (all full)
  - Prisma & seeds: `apps/api/prisma/schema.prisma` (enums, `Warehouse`, `StockTransfer*` models), `apps/api/prisma/seed-data/rbac.ts`, `apps/api/src/test/setup.ts`, `apps/api/src/test/fixtures/system-warehouse.ts`
  - Shared contract: `packages/shared/src/enums.ts`, `packages/shared/src/rbac/permissions.ts`, `permission-levels.ts`, `permission-dependencies.ts`, `packages/shared/src/warehouse/transfer/transfer.schema.ts`, `policy/policy.schema.ts`, `packages/shared/src/warehouse/warehouse.schema.ts`, `packages/shared/src/integration/warehouse/warehouse.schema.ts`
  - Backend: `apps/api/src/modules/application/warehouse/warehouse.route.ts`, `warehouse.service.ts`, `warehouse.schema.ts`, `transfer/transfer.route.ts`, `transfer.controller.ts`, `transfer.service.ts`, `transfer.schema.ts`, `internal/transfer.shared.ts`, `policy/policy.{route,controller,service,schema}.ts`, `carry/carry.service.ts`, `carry/queue/carry.{queue,worker}.ts`, `apps/api/src/modules/integration/warehouse/warehouse.service.ts`, `apps/api/src/config/queue.ts`, `apps/api/src/worker.ts`, `apps/api/src/lib/integration-openapi.ts`, `apps/api/src/modules/application/forecast/internal/forecast.stock.shared.ts`, `apps/api/src/modules/application/inventory/{rm,fg}/stock/stock.service.ts`, `apps/api/src/test/middleware/forbid-act-as.routes.test.ts`, `apps/api/src/test/warehouse/transfer/transfer.routes.test.ts` (1-150), `transfer.cross-module.test.ts` (1-50)
  - Frontend: `apps/web/src/features/warehouse/transfer/{transfer.service,transfer.queries,use.transfer,transfer-form.schema,transfer.labels,transfer-print}.ts`, `policy/{policy.service,policy.queries,use.policy}.ts`, `policy/components/policy-card.tsx`, `components/{transfer-list,transfer-list-table,transfer-form,transfer-prepare,transfer-receive,transfer-detail,transfer-detail-sections,transfer-decision-dialog,transfer-resolution-dialog,warehouse-transfer-section}.tsx`, `apps/web/src/features/warehouse/{warehouse.constants.ts,components/detail.tsx,components/warehouse-form-dialog.tsx}`, `apps/web/src/app/(application)/warehouse/transfer/{index,new,$slug/index,$slug/edit,$slug/prepare,$slug/receive}.tsx`, `apps/web/src/app/(application)/system-settings.tsx`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/shared/permissions.ts`, `apps/web/src/features/rbac/permission/permission-scopes.ts`, and targeted web test headers (`transfer-list.test.tsx`, `detail.test.tsx`, `transfer-detail.test.tsx`, `warehouse-sidebar.test.ts`, `transfer-print.test.ts`)

Limitations:
- Read-only review under the NO-SHELL RULE: could not run `git`, `bun test`, `check:parity`, `postman:validate`, `check:security`, or `tsc`; all findings are from static inspection of commit `f7588960c`.
- `apps/api/docs/postman/erp-flamboyan.postman_collection.json` was not in this slice's file list and was not read.

