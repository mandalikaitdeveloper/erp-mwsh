# CODE review r1 — warehouse-transfer, track be

- Reviewed commit: `ac023b422` (`feature/warehouse-transfer-be`, range `cf0fa53d3..ac023b422`)
- Builder: `claude:sonnet`. Reviewer: `agy:gemini-4-neon-high` (AGY 1.5.12, `--mode plan --sandbox`), 5 slices.
- Round: 1 of 5. Verdict: REVISE in every slice. 3 high, 13 medium, 6 low.
- Dispositions: every finding accepted. The orchestrator checked B1-F1 and B2-F1 (`assertVersion` skips a missing `expected_version`; the routes do not require it) and B1-F2 (the decider CHECK covers RETURN too, against `data.md`) at `ac023b422`. B1-F2 is fixed by the migration `20261122030000_stock_transfer_loss_decider_check` (orchestrator O4): the CHECK covers LOSS only, as `data.md` states; the service does not add a new rule for RETURN.

## Slice b1

Verdict: REVISE
Summary: Core state transitions, lock ordering (policy → transfer → sorted warehouses → stock ledger), atomic counter updates, BR6/BR13/BR17 actor rules, and single-query batching are largely solid, but slice b1 has two high-severity defects (optimistic locking silently bypassed when `expected_version` is omitted on 13 writes; `confirmReturn` crashes with HTTP 500 on the DB decider CHECK when the recorder confirms their own return) and three medium-severity defects (missing `FinishGood.deleted_at` filters, unhandled `P2002` on concurrent cross-transfer idempotency-key reuse, and bypassed `lineOf`/negative-qty guards in `saveReceipt` and `applyPrepared`).

Findings:
- id: B1-F1
  severity: high
  rule: D12
  path: apps/api/src/modules/application/warehouse/transfer/internal/transfer.shared.ts:175-177
  evidence: "`api.md:9-10`, `data.md:105`, and `README.md:268` require `expected_version` on every write to an existing transfer. `assertVersion` silently skips the check when `expected === undefined`: `if (expected !== undefined && expected !== locked.version) throw staleVersion();`. Only `edit` (`transfer.service.ts:315`) rejects missing `expected_version` with 422; the other 13 existing-document mutations (`submit` :353, `cancel` :369, `prepare` :400, `requestSend` :417, `approveSend`/`rejectSend` :439, `send` :480, `approveReceipt`/`rejectReceipt` :540, `confirmReturn`/`approveLoss`/`rejectLoss`/`cancelResolution` :601) accept optional `expected_version` (and `transfer.route.ts:43-60` mounts the base schemas without `.required({ expected_version: true })`), while `transition` (:302) compares against `locked.version` read from the DB. Scenario: User A reads transfer T at v3 (`PREPARED`, qty 35); User B updates qty to 40 (v4) and submits (v5); User A sends `POST /:slug/approve` (or `prepare`, `send`, `cancel`) omitting `expected_version` -> `assertVersion(locked, undefined)` passes -> HTTP 200 instead of 422 / 409 `STALE_VERSION`."
  fix: "Make `expected_version` required in `assertVersion` (or validate `if (input.expected_version === undefined) throw new ValidationError('Versi dokumen wajib diisi')` before opening the transaction in all 13 mutations, matching `edit` at `transfer.service.ts:315`) and narrow `assertVersion`'s second parameter to `expected: number` (coordinate with `transfer.route.ts` and tests in the other slices)."

- id: B1-F2
  severity: high
  rule: E01, E03, D13
  path: apps/api/src/modules/application/warehouse/transfer/transfer.service.ts:604-617
  evidence: "`apps/api/prisma/migrations/20261121130100_stock_transfers/migration.sql:345-346` enforces `stock_transfer_resolutions_decider_check` (`CHECK (\"decided_by_id\" IS NULL OR \"decided_by_id\" <> \"recorded_by_id\")`) on all rows of `stock_transfer_resolutions` (both `RETURN` and `LOSS`). In `decideResolutionStep` (`transfer.service.ts:604-609`), `resolution.recorded_by_id === actor.id` is checked only when `step === \"LOSS_APPROVE\" || step === \"LOSS_REJECT\"`, not for `step === \"RETURN_CONFIRM\"`. Scenario: an actor holding both `warehouse:transfer:receive` and `warehouse:transfer:send` (e.g., a superadmin or multi-key staff) calls `recordResolution` with `kind: \"RETURN\"` and then calls `confirmReturn` -> service guards pass -> `decideResolution` (:617) sets `decided_by_id = actor.id` -> PostgreSQL aborts with SQLSTATE `23514` (`stock_transfer_resolutions_decider_check`), unhandled by `errorHandler` -> HTTP 500 `INTERNAL_SERVER_ERROR`."
  fix: "Align service and database constraint: if the return recorder must not confirm their own return (matching the existing CHECK), check `if (resolution.recorded_by_id === actor.id) throw actorInvalid('Pencatat retur tidak dapat mengonfirmasi returnya sendiri')` for `step === 'RETURN_CONFIRM'` before `postMoves` (and update `flow.md`/`data.md`); otherwise, if BR16 allows the same actor to confirm a return, add a new forward migration narrowing `stock_transfer_resolutions_decider_check` to `kind <> 'LOSS' OR decided_by_id IS NULL OR decided_by_id <> recorded_by_id`."

- id: B1-F3
  severity: medium
  rule: D11
  path: apps/api/src/modules/application/warehouse/transfer/transfer.service.ts:143-153, 181-183
  evidence: "`finish_goods` is a soft-delete table with `deleted_at` (see `inventory/fg/stock/stock.service.ts:487-489` and `rules/data.md:204`), so every normal read must filter `deleted_at: null`. In `itemOptions`, the RM SQL branch (`:138`) includes `AND i.deleted_at IS NULL`, but the FG SQL branch (`:148-150`) omits it. In `resolveLines` (`:181-183`), `tx.rawMaterial.findMany` filters `deleted_at: null`, while `tx.finishGood.findMany({ where: { slug: { in: slugs } }, select: { id: true, slug: true } })` omits `deleted_at: null`. Scenario: a trashed FG item with positive stock at the source warehouse appears in `GET /item-options?entity_type=FG` and is accepted by `create`/`edit` into a new transfer draft instead of returning 400 `STOCK_TRANSFER_INVALID`."
  fix: "Add `AND i.deleted_at IS NULL` to the FG query in `itemOptions` (`transfer.service.ts:148-149`) and add `deleted_at: null` to `tx.finishGood.findMany` in `resolveLines` (`transfer.service.ts:183`)."

- id: B1-F4
  severity: medium
  rule: E03, S11
  path: apps/api/src/modules/application/warehouse/transfer/internal/transfer.shared.ts:113-129
  evidence: "`withTransfer` (`transfer.service.ts:285-289`) locks only the target transfer row (`lockTransfer(tx, slug)`), checks `findReplay`, executes `run`, and inserts the event via `writeEvent` (`transfer.shared.ts:113-129`). `writeEvent` does not catch `P2002` (and neither slice file imports `src/lib/prisma-errors.ts`). Scenario: the same actor fires two parallel requests with the same `idempotency_key` `K` for the same action on two different transfers (e.g., `POST /trf-1/submit` and `POST /trf-2/submit`). `lockTransfer` locks two distinct rows, so both transactions pass `findReplay` concurrently; the first commits `(idempotency_scope, K)` and the second hits unique index `stock_transfer_events_idempotency_key` (`P2002`), returning HTTP 500 `INTERNAL_SERVER_ERROR` instead of 409 `IDEMPOTENCY_CONFLICT`."
  fix: "In `writeEvent` (`transfer.shared.ts:113-129`), wrap `tx.stockTransferEvent.create` in `try/catch` and map `isPrismaUniqueError(err)` (from `src/lib/prisma-errors.ts`) to `throw idempotencyConflict()` so the transaction rolls back and responds 409 `IDEMPOTENCY_CONFLICT`."

- id: B1-F5
  severity: medium
  rule: E01, E03, S12
  path: apps/api/src/modules/application/warehouse/transfer/transfer.service.ts:503, 382-390
  evidence: "In `saveReceipt` (`transfer.service.ts:503`): `const received = input.items.filter((item) => item.qty > 0).map((item) => ({ line: lineOf(lines, item.line_id), qty: dec(item.qty) }));`. Because `filter((item) => item.qty > 0)` runs before `lineOf`, an HTTP payload containing `{ line_id: validLineId, qty: 5 }` plus `{ line_id: foreignLineUuid, qty: 0 }` passes Zod validation (`RMStockNonnegativeQuantitySchema` allows 0) and skips `lineOf`, returning HTTP 201 instead of 400 `STOCK_TRANSFER_INVALID`; a direct service call with negative `qty` is also silently dropped. Similarly, in `applyPrepared` (`transfer.service.ts:386-389`), `entry.qty < 0` is not checked before `savePrepared`, so a direct service call with `prepared_qty: -1` crashes with an unhandled Postgres `23514` check violation (`stock_transfer_items_counters_nonnegative_check`, HTTP 500) instead of 400 `STOCK_TRANSFER_QUANTITY_INVALID`."
  fix: "In `saveReceipt`, validate every entry in `input.items` with `lineOf(lines, item.line_id)` and `if (item.qty < 0) throw quantityInvalid('Qty diterima tidak boleh negatif')` before filtering `qty > 0`. In `applyPrepared`, check `if (entry.qty < 0) throw quantityInvalid('Qty disiapkan tidak boleh negatif')` before the `requested_qty` comparison."

- id: B1-F6
  severity: low
  rule: BR3
  path: apps/api/src/modules/application/warehouse/transfer/transfer.service.ts:125-127
  evidence: "`itemOptions` queries `prisma.warehouse.findFirst({ where: { slug: query.source_warehouse, deleted_at: null, stock_role: \"STANDARD\" }, select: { id: true } })` without checking that `warehouse.type` includes `RAW_MATERIAL` (for `RM`) or `FINISH_GOODS` (for `FG`). Querying an FG-only warehouse with `entity_type=RM` returns 200 (and could surface stale RM rows if the warehouse type was previously removed) instead of rejecting with 400 `STOCK_TRANSFER_INVALID`."
  fix: "Include `type: { has: query.entity_type === 'RM' ? 'RAW_MATERIAL' : 'FINISH_GOODS' }` in the `warehouse.findFirst` filter (or call `assertWarehouseUsable` on the fetched warehouse)."

- id: B1-F7
  severity: low
  rule: -
  path: apps/api/src/modules/application/warehouse/transfer/transfer.service.ts:277, 328
  evidence: "Three minor dead-code items in the slice: (1) `withTransfer<T>` (`transfer.service.ts:277`) declares an unused type parameter `<T>`; (2) `edit` (`transfer.service.ts:328`) selects `items: { select: { rm_id: true, fg_id: true } }` on `current`, which is never referenced (an extra query of up to 100 rows on every draft edit); (3) `TRANSFER_ACTIONS` (`transfer.shared.ts:76`) includes `\"COMPLETE\"`, which is never emitted by any write."
  fix: "Remove the unused `<T>` on `withTransfer`, drop the unused `items` selection in `edit`, and remove `\"COMPLETE\"` from `TRANSFER_ACTIONS` (or comment why it is reserved)."

Coverage:
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be/apps/api/src/modules/application/warehouse/transfer/transfer.service.ts` (full, 674 lines)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be/apps/api/src/modules/application/warehouse/transfer/internal/transfer.shared.ts` (full, 550 lines)
- Context & neighbors read in full: `transaction/docs/modules/warehouse/transfer/{README,flow,api,data}.md`, `transaction/docs/plans/2026-11-21-warehouse-transfer.md`, `ERP-FLAMBOYAN-whtransfer-be/docs/reviews/2026-11-21-warehouse-transfer-be-security.md`, `packages/shared/src/warehouse/transfer/transfer.schema.ts`, `apps/api/src/lib/{stock-ledger,idempotency,prisma-errors,errors}.ts`, `apps/api/src/middleware/error.handler.ts`, `apps/api/prisma/migrations/20261121130100_stock_transfers/migration.sql`, `apps/api/prisma/migrations/20261122020000_stock_transfer_event_response/migration.sql`, `apps/api/src/modules/application/warehouse/transfer/{transfer.route,transfer.controller,policy/policy.service}.ts`, `apps/api/src/modules/application/purchase/internal/purchase-approval-policy.shared.ts`, `transaction/.agents/skills/backend-dev-flow/references/rules.md`, `transaction/.agents/skills/backend-code-review/SKILL.md`.

Limitations:
- Read-only review under the NO-SHELL rule: could not execute tests, `tsc`, `check:conventions`, `check:arch`, or `check:security`; relied on static analysis of commit `ac023b422` and the track security evidence report.
- Scope restricted to slice b1 (`transfer.service.ts` and `internal/transfer.shared.ts`); route handlers, policy service, carry job, warehouse guards, and full test suites belong to slices b2–b5 (neighbor files were read only where needed to verify contracts and constraints).

## Slice b2

Verdict: REVISE
Summary: Policy service, policy routes/controller/schema, transfer controller/schema, warehouse route mount, and worker/queue registration are clean and follow all rules and security dispositions. However, `transfer.route.ts` passes un-narrowed base schemas to `validate("json", ...)`, allowing callers to omit `expected_version` and bypass optimistic concurrency checks on 13 existing-document write routes, and weakening per-operation schema validation.

Findings:
- id: B2-F1
  severity: high
  rule: D12, H02
  path: apps/api/src/modules/application/warehouse/transfer/transfer.route.ts:43-60
  evidence: `api.md:8-10` and `data.md:105` require `expected_version` on every write to an existing transfer (D12). `RequestStockTransferPrepareSchema` (`packages/shared/src/warehouse/transfer/transfer.schema.ts:107-111`) and `RequestStockTransferActionSchema` (`:136-140`) intentionally declare `expected_version` as `.optional()` on the base object so each route narrows it with `.required({ expected_version: true })` (as documented at `transfer.schema.ts:134-135`, tested in `transfer.schema.test.ts:124-125,139,171-176`, and done in `qc/handover/handover.route.ts:26-55`). `transfer.route.ts:43-50,53-54,57-60` passes `RequestStockTransferActionSchema` and `RequestStockTransferPrepareSchema` directly without `.required({ expected_version: true })`. Because `assertVersion` (`transfer.shared.ts:175-177`) skips the check when `expected === undefined`, all 13 routes (`submit`, `cancel`, `prepare`, `request-send`, `approve`, `reject`, `send`, `receipts/:receipt/approve`, `receipts/:receipt/reject`, `resolutions/:id/confirm`, `resolutions/:id/approve`, `resolutions/:id/reject`, `resolutions/:id/cancel`) accept requests without `expected_version`. Scenario: a transfer moves from v3 (`PENDING_SEND_APPROVAL`, prepared 10) to v6 (`PENDING_SEND_APPROVAL`, prepared 100); a stale caller sends `POST /:slug/approve` with `{ "idempotency_key": "<uuid>" }` (no `expected_version`) -> passes `validate`, passes `assertVersion(locked, undefined)`, and approves v6 with HTTP 200 instead of 422/409. `transfer.routes.test.ts:152,163,204,206,208,211,215,225,245-248,252` currently call these routes without `expected_version` and receive 200.
  fix: Derive narrowed route schemas in `transfer.route.ts` with `.required({ expected_version: true })` for `PrepareTransferSchema` (`RequestStockTransferPrepareSchema.required({ items: true, expected_version: true }).superRefine(validateStockTransferLines)`), `RequestSendTransferSchema` (`RequestStockTransferPrepareSchema.required({ expected_version: true }).superRefine(validateStockTransferLines)`), `PlainActionSchema` (`RequestStockTransferActionSchema.pick({ expected_version: true, idempotency_key: true }).required({ expected_version: true })`), and `ReasonActionSchema` (`RequestStockTransferActionSchema.required({ expected_version: true, reason: true })`). Also tighten `assertVersion` in `transfer.shared.ts` (outside this slice) or ensure service calls require `expected_version`, and update `transfer.routes.test.ts` to send `expected_version` and assert 422 when omitted.

- id: B2-F2
  severity: medium
  rule: H02, S10
  path: apps/api/src/modules/application/warehouse/transfer/transfer.route.ts:37,41,43-60
  evidence: `transfer.route.ts` reuses the un-narrowed base schemas for `POST /` (line 37), `PUT /:slug` (line 41), `POST /:slug/prepare` (line 46), plain actions (lines 44, 48, 50, 53, 57, 58, 60), and reason-required actions (lines 45, 49, 54, 59). Consequences: (1) plain action routes (`submit`, `approve`, `send`, `receipts/:receipt/approve`, `resolutions/:id/confirm`, `resolutions/:id/approve`, `resolutions/:id/cancel`) silently accept an extraneous `reason` field in the JSON body, contradicting the strict contract (`transfer.schema.ts:134-135`, `transfer.schema.test.ts:179`, AB7); (2) `POST /` accepts `expected_version` or missing `entity_type`/`source_warehouse_slug`/`destination_warehouse_slug`/`items` past `validate("json", ...)` into `transfer.service.ts:248`, which throws a generic `ValidationError("Data transfer belum lengkap")` with no Zod `details` issues; (3) `PUT /:slug`, `POST /:slug/prepare`, and reason-required actions (`cancel`, `reject`, `receipts/:receipt/reject`, `resolutions/:id/reject`) similarly bypass Zod field-level validation and return service `ValidationError` without field `details`.
  fix: Define per-operation schemas at the top of `transfer.route.ts` (matching `qc/handover/handover.route.ts:26-55` and `transfer.schema.test.ts:41-47,124-125,171-172`): `CreateTransferSchema = RequestStockTransferSchema.pick({ entity_type: true, source_warehouse_slug: true, destination_warehouse_slug: true, notes: true, items: true, idempotency_key: true }).required({ entity_type: true, source_warehouse_slug: true, destination_warehouse_slug: true, items: true }).superRefine(validateStockTransferLines)`, `EditTransferSchema = RequestStockTransferSchema.required({ expected_version: true }).superRefine(validateStockTransferLines)`, plus the four prepare/action schemas from B2-F1, and bind each route to its exact schema.

Coverage:
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be/apps/api/src/modules/application/warehouse/transfer/transfer.controller.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be/apps/api/src/modules/application/warehouse/transfer/transfer.route.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be/apps/api/src/modules/application/warehouse/transfer/transfer.schema.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be/apps/api/src/modules/application/warehouse/transfer/policy/policy.service.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be/apps/api/src/modules/application/warehouse/transfer/policy/policy.route.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be/apps/api/src/modules/application/warehouse/transfer/policy/policy.controller.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be/apps/api/src/modules/application/warehouse/transfer/policy/policy.schema.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be/apps/api/src/modules/application/warehouse/warehouse.route.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be/apps/api/src/worker.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be/apps/api/src/config/queue.ts`
- Context and neighbor files read in full: `README.md`, `flow.md`, `api.md`, `data.md`, `2026-11-21-warehouse-transfer.md`, `2026-11-21-warehouse-transfer-be-security.md`, `rules.md`, `backend-code-review/SKILL.md`, `packages/shared/src/warehouse/transfer/transfer.schema.ts`, `packages/shared/src/warehouse/transfer/policy/policy.schema.ts`, `transfer.shared.ts`, `transfer.service.ts`, `carry.service.ts`, `carry.queue.ts`, `carry.worker.ts`, `transfer.policy.service.test.ts`, `transfer.policy.routes.test.ts`, `transfer.routes.test.ts`, `transfer.carry.worker.test.ts`, `act-as.ts`, `idempotency.ts`, `validator.ts`, `errors.ts`, `activity-logger.ts`, `api.response.ts`, `prisma-errors.ts`, `error.handler.ts`, `app.routes.ts`, `permissions.ts`, `boundary.ts`, `20261121130100_stock_transfers/migration.sql`, `20261122020000_stock_transfer_event_response/migration.sql`, `handover.route.ts`, `settings.service.ts`, `settings.route.ts`, `settings.controller.ts`.

Limitations:
- Read-only review with no shell access: could not run `bun test`, `check:conventions`, `check:arch`, `check:security`, or `typecheck`, nor verify git commit contents beyond the checked-out files in `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be`.
- Only slice b2 files were reviewed for findings; other slices (`transfer.service.ts`, `transfer.shared.ts`, `warehouse.service.ts`, carry service/worker, and test suites) were read only as neighbor context to verify slice b2 behavior.

## Slice b3

Verdict: REVISE
Summary: Nine of the ten files in slice b3 are clean and match the module docs, lock order, OpenAPI preservation, and job rules. One medium race/error-handling gap exists in `warehouse.service.ts` `clean()`, plus one low daily scan/lock inefficiency in `carry.service.ts`.

Findings:
- id: B3-F1
  severity: medium
  rule: D14, E03
  path: apps/api/src/modules/application/warehouse/warehouse.service.ts:335-384
  evidence: `flow.md:94-95` requires `clean` to lock the Warehouse rows `FOR UPDATE` before reading `stock_transfers`. Instead, `clean()` runs four separate reads (`count`, `outlet_supplies`, QC refs, `transferReferenced` at lines 371-374) and then `prisma.warehouse.deleteMany({ where: trashed })` (line 382) outside any `$transaction`, with no `FOR UPDATE` lock and no `P2003` catch (`isPrismaForeignKeyError`). Scenario: `W1` is in trash (unreferenced) and `W2` is live with a `CANCELLED` or `COMPLETED` transfer (`ON DELETE RESTRICT` in `20261121130100_stock_transfers/migration.sql:245,248`). `clean()` sees `count = 1` and `transferReferenced = []`; concurrently `softDelete(W2)` passes `assertNoOpenTransfer` and commits `deleted_at = NOW()`; `clean()` executes `deleteMany({ where: trashed })`, sweeps in `W2`, hits `P2003`, and returns 500 instead of deleting `W1` or returning 409 `WAREHOUSE_HAS_TRANSFER`. (Also, `referenced` at line 341 and `qcReferenced` at line 353 omit `...NOT_SYSTEM_WAREHOUSE` unlike `trashed` at line 336.)
  fix: Wrap `clean()` in `prisma.$transaction`, lock the trashed non-system warehouses in sorted id order (`SELECT id FROM warehouses WHERE deleted_at IS NOT NULL AND stock_role <> 'IN_TRANSIT' ORDER BY id FOR UPDATE`), run the outlet, QC, and transfer reference checks scoped to `{ id: { in: lockedIds } }`, delete by `{ id: { in: lockedIds } }`, and map `isPrismaForeignKeyError(err)` to `ConflictError` as defense-in-depth.
- id: B3-F2
  severity: low
  rule: S22
  path: apps/api/src/modules/application/warehouse/transfer/carry/carry.service.ts:22-30
  evidence: `nextItemIds()` selects `DISTINCT rm_id/fg_id` where `location_id = transitId AND period_month < month AND qty > 0`, without excluding items whose latest earlier balance is 0 or whose current month row already exists. Because `carry.queue.ts:22` runs daily (`5 0 * * *`), on days 2-31 of every month `runPass()` repeatedly selects every item that ever had positive in-transit stock, locks its `raw_materials`/`finish_goods` parent rows `FOR UPDATE` in `carryChunk()` (line 40), and inserts 0 rows.
  fix: Filter `nextItemIds()` to items that have at least one `(item, stock_condition)` whose latest balance before `month` is `> 0` and has no row yet for `month`, while keeping the authoritative check inside `carryChunk()` under the parent `FOR UPDATE` lock.

Coverage: apps/api/src/modules/application/warehouse/warehouse.service.ts, apps/api/src/modules/integration/warehouse/warehouse.service.ts, packages/shared/src/integration/warehouse/warehouse.schema.ts, apps/api/src/modules/application/warehouse/transfer/carry/carry.service.ts, apps/api/src/modules/application/warehouse/transfer/carry/queue/carry.queue.ts, apps/api/src/modules/application/warehouse/transfer/carry/queue/carry.worker.ts, apps/api/src/test/setup.ts, apps/api/prisma/migrations/20261122020000_stock_transfer_event_response/migration.sql, apps/api/src/test/fixtures/system-warehouse.ts, apps/api/src/test/fixtures/race.ts (plus full reads of module docs README.md, flow.md, api.md, data.md, plan 2026-11-21-warehouse-transfer.md, security review 2026-11-21-warehouse-transfer-be-security.md, stock-ledger.ts, prisma-errors.ts, config/queue.ts, worker.ts, 20261121130100_stock_transfers/migration.sql, warehouse/warehouse.{route,controller,schema}.ts, integration/warehouse/warehouse.{route,controller,schema}.ts, shared warehouse.schema.ts, policy.service.ts, and slice-related test files setup.reset.test.ts, warehouse.routes.test.ts, integration/warehouse.routes.test.ts, transfer.carry.service.test.ts, transfer.carry.worker.test.ts, transfer.cross-module.test.ts, and shared warehouse.schema.test.ts)
Limitations: No shell or git commands were run (NO-SHELL RULE), so `check:conventions`, `check:arch`, `typecheck`, `check:security`, and test execution were not re-verified directly, and the full git diff file list was not checked to confirm `inventory/` and `forecast/` remain untouched outside slice b3. Only slice b3 files were reviewed for findings; transfer.service.ts and its routes/tests belong to other slices.

## Slice b4

Verdict: REVISE
Summary: Slice b4 covers the transfer draft, posting, carry, and worker service suites with real Postgres/Redis tests and good held-lock race patterns, but four medium defects remain open: a flaky synchronization gate in the worker lock test, leaked `stock_movements` rows on the system Warehouse during fixture cleanup, an untested BR6/A15 `REQUEST_SEND`-only separation-of-duties branch, and incomplete T08 idempotency matrix checks contradicting both a test title and security finding F4's closure.

Findings:
- id: B4-F1
  severity: medium
  rule: T06, T07
  path: apps/api/src/test/warehouse/transfer/transfer.carry.worker.test.ts:44-56
  evidence: |
    In `"two parallel jobs run the carry once"`, `release()` is called synchronously on line 51 immediately after starting `first` and `second`, before either call completes its async `acquireTransferCarryLock` Redis `SET NX` or invokes `carryService.runMonthCarry`:
    `const first = processTransferCarryJob(job()); const second = processTransferCarryJob(job()); release();`
    Because `gate` is already resolved before `spy` executes, `first` is not held inside `runMonthCarry` while `second` attempts `SET NX`. Under scheduling or Redis RTT jitter, `first` can acquire the lock, pass `await gate`, and delete the lock in `finally` before `second`'s `SET NX` reaches Redis, causing both jobs to execute (`skipped` = 0, `spy` called twice) instead of deterministically testing lock contention.
  fix: |
    Add an `entered` promise resolved at the start of `mockImplementation` before `await gate`. Start `first`, `await entered` (proving `first` holds the Redis lock), then run `const second = await processTransferCarryJob(job())` and assert `second` is `{ rm: 0, fg: 0, skipped: true }`, then call `release()` and `await first`.

- id: B4-F2
  severity: medium
  rule: T06
  path: apps/api/src/test/fixtures/transfer.ts:60-68
  evidence: |
    `cleanupTransferFixtures()` deletes movements only by `location_id` of `trf-t-*` warehouses (line 63: `await prisma.stockMovement.deleteMany({ where: { location_id: { in: warehouses } } });`). Every posting test (`send`, `approveReceipt`, `saveReceipt` with switch off, `confirmReturn`, `approveLoss`) also writes `stock_movements` rows with `location_id = transit.id` (`dalam-perjalanan`) and `entity_id` equal to the fixture RM/FG id. Because `dalam-perjalanan` does not start with `"trf-t-"` and `stock_movements.entity_id` has no FK constraint, deleting `rawMaterial`/`finishGood` succeeds while leaving orphaned `stock_movements` rows on the shared system Warehouse after every test (and `src/test/setup.ts` `resetDatabase()` only deletes movements where `condition_document_id` is non-null).
  fix: |
    Extend line 63 to delete movements for the fixture item ids as well:
    `await prisma.stockMovement.deleteMany({ where: { OR: [{ location_id: { in: warehouses } }, { entity_id: { in: [...rms, ...fgs] } }] } });`

- id: B4-F3
  severity: medium
  rule: S14, T01
  path: apps/api/src/test/warehouse/transfer/transfer.posting.service.test.ts:136-181
  evidence: |
    BR6 and A15 bar any actor who saved prepared quantities OR who submitted `request-send` from approving or rejecting the send (`preparerIds` in `transfer.shared.ts:500-506` checks `action: { in: ["PREPARE", "REQUEST_SEND"] }`). In the test suite, `AC9` (lines 161-169) uses `U.preparer` for both `prepare` and `requestSend`, `AC38` (lines 171-181) tests `U.editor` who called `prepare`, and `"Simpan dan Ajukan"` (lines 136-143, which writes only a `REQUEST_SEND` event and no `PREPARE` event) never calls `approveSend`/`rejectSend`. Scenario: removing `"REQUEST_SEND"` from `preparerIds` allows an actor who only called `requestSend` (including via "Simpan dan Ajukan") to self-approve/self-reject, yet every test in `transfer.posting.service.test.ts` still passes.
  fix: |
    Add tests asserting `409 STOCK_TRANSFER_ACTOR_INVALID` on `approveSend` and `rejectSend` for: (1) an actor who only called `requestSend` (no `prepare`) after another actor prepared, and (2) an actor who used "Simpan dan Ajukan" (`requestSend` with `items`).

- id: B4-F4
  severity: medium
  rule: T08, S11
  path: apps/api/src/test/warehouse/transfer/transfer.posting.service.test.ts:626-695
  evidence: |
    The T08 matrix is incomplete despite security evidence F4 marking T08 gaps closed:
    1. Lines 626-640 title every case `"${c.name}: ...; parallel identical calls run once"`, yet the test body only executes sequential `first`, `second`, and `tweak` calls (no `Promise.all`). Since lines 642-652 only cover `request-send without items` and `approveSend` (and line 278 covers `send`), `prepare`, `request-send with items`, and `rejectSend` have no parallel-identical test.
    2. Lines 662-695 omit `409 IDEMPOTENCY_CONFLICT` (same key, different payload) for three stock-posting writes: `approveReceipt` (lines 673-676), `approveLoss` (lines 685-688), and `confirmReturn` (lines 690-695).
    3. `saveReceipt` (lines 665-670), `recordResolution` (lines 678-682), and `edit` in `apps/api/src/test/warehouse/transfer/transfer.draft.service.test.ts:210-216` omit parallel-identical (`Promise.all`) tests.
  fix: |
    Add parallel identical `Promise.all` assertions inside the loop at lines 626-640 (or per case), add `409 IDEMPOTENCY_CONFLICT` checks for `approveReceipt`, `approveLoss`, and `confirmReturn` plus parallel identical checks for `saveReceipt` and `recordResolution` in lines 662-695, and add a parallel identical check for `edit` in `transfer.draft.service.test.ts:210-216`.

- id: B4-F5
  severity: low
  rule: T06, T07
  path: apps/api/src/test/warehouse/transfer/transfer.posting.service.test.ts:421-434
  evidence: |
    1. In `"AB3: two receipts in parallel for one line never receive more than was sent"` (lines 430-433), after line 425 already received 20 of 35 (`free_qty = 15`), `distinctVersions` runs two calls with the same `await versionOf(t.slug)` and `qty = 20` (> `15`). Both calls reject (`fulfilled.length === 0`), so `expect(...).toBeLessThanOrEqual(1)` and `expect(after.received_qty.toNumber()).toBeLessThanOrEqual(35)` pass vacuously without exercising a second race. Also, neither line 425 nor line 582 (`AB3: parallel outcomes`) asserts the rejection `statusCode`/`code` of failed `Promise.allSettled` calls as required by T07.
    2. Line 87's test name claims `"AC12: a quantity above the packing list, a negative one, a foreign line, or a fraction on FG is refused"`, but lines 88-95 never test a negative `prepared_qty` (and FG fractions are tested in the separate test on line 97).
  fix: |
    Assert that every rejected result at lines 425 and 582 matches `{ statusCode: 409, code: "STALE_VERSION" }`. Replace lines 430-433 with two parallel calls of `qty = 10` (within `free_qty = 15`) asserting exactly 1 fulfills (`received_qty === 30`) and 1 rejects with `STALE_VERSION`, followed by a `qty = 10` call rejecting with `400 STOCK_TRANSFER_QUANTITY_INVALID`. Update line 87's title to match its actual assertions (or add the negative-quantity check at the appropriate validation layer).

Coverage:
- Slice files read in full:
  - [transfer.posting.service.test.ts](file:///Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be/apps/api/src/test/warehouse/transfer/transfer.posting.service.test.ts) (1-877)
  - [transfer.draft.service.test.ts](file:///Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be/apps/api/src/test/warehouse/transfer/transfer.draft.service.test.ts) (1-376)
  - [transfer.carry.service.test.ts](file:///Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be/apps/api/src/test/warehouse/transfer/transfer.carry.service.test.ts) (1-126)
  - [transfer.carry.worker.test.ts](file:///Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be/apps/api/src/test/warehouse/transfer/transfer.carry.worker.test.ts) (1-65)
  - [transfer.ts](file:///Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be/apps/api/src/test/fixtures/transfer.ts) (1-69)
- Context, evidence, rules, and neighbors read in full:
  - [README.md](file:///Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/modules/warehouse/transfer/README.md) (1-447)
  - [flow.md](file:///Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/modules/warehouse/transfer/flow.md) (1-158)
  - [api.md](file:///Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/modules/warehouse/transfer/api.md) (1-91)
  - [data.md](file:///Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/modules/warehouse/transfer/data.md) (1-149)
  - [2026-11-21-warehouse-transfer-be-security.md](file:///Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be/docs/reviews/2026-11-21-warehouse-transfer-be-security.md) (1-173)
  - [rules.md](file:///Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/.agents/skills/backend-dev-flow/references/rules.md) (1-197)
  - [testing.md](file:///Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/.agents/skills/backend-dev-flow/references/rules/testing.md) (1-179)
  - [SKILL.md](file:///Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/.agents/skills/backend-code-review/SKILL.md) (1-149)
  - [SKILL.md](file:///Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/.agents/skills/backend-testing/SKILL.md) (1-143)
  - [integrity.md](file:///Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/.agents/skills/backend-testing/references/integrity.md) (1-230)
  - [transfer.service.ts](file:///Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be/apps/api/src/modules/application/warehouse/transfer/transfer.service.ts) (1-674)
  - [transfer.shared.ts](file:///Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be/apps/api/src/modules/application/warehouse/transfer/internal/transfer.shared.ts) (1-550)
  - [policy.service.ts](file:///Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be/apps/api/src/modules/application/warehouse/transfer/policy/policy.service.ts) (1-94)
  - [carry.service.ts](file:///Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be/apps/api/src/modules/application/warehouse/transfer/carry/carry.service.ts) (1-83)
  - [carry.worker.ts](file:///Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be/apps/api/src/modules/application/warehouse/transfer/carry/queue/carry.worker.ts) (1-31)
  - [carry.queue.ts](file:///Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be/apps/api/src/modules/application/warehouse/transfer/carry/queue/carry.queue.ts) (1-43)
  - [race.ts](file:///Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be/apps/api/src/test/fixtures/race.ts) (1-48)
  - [system-warehouse.ts](file:///Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be/apps/api/src/test/fixtures/system-warehouse.ts) (1-28)
  - [transfer.policy.service.test.ts](file:///Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be/apps/api/src/test/warehouse/transfer/transfer.policy.service.test.ts) (1-125)

Limitations:
- Read-only review under NO-SHELL RULE: could not execute `bun test`, `typecheck`, `check:conventions`, `check:arch`, or `git` commands; runtime pass/fail counts rely on the track security review evidence.
- Non-slice files (`2026-11-21-warehouse-transfer.md` lines 1-150, `transfer.schema.ts` lines 1-300, `schema.prisma` lines 1270-1370, `setup.ts` lines 1-150, `stock-ledger.ts` lines 1-150, `transfer.routes.test.ts` lines 1-150) were read only for the sections needed to verify slice b4; route/controller/migration/other test slices are reviewed by other slice reviewers.

## Slice b5

Verdict: REVISE
Summary: Slice b5 covers the route, policy, print, cross-module, warehouse, reset, and act-as tests with real Postgres/Redis and no Prisma mocks, but has three medium test gaps: an order-dependent `loggingActivity` leak between `transfer.routes.test.ts` and `transfer.policy.routes.test.ts`, six mutating transfer endpoints that never execute their controller handler in route tests, and missing middleware-order (`FORBIDDEN` before `ACT_AS_BLOCKED`) coverage plus an unreplaced `:receipt` placeholder for the 17 transfer write routes in the act-as suite.

Findings:
- id: B5-F1
  severity: medium
  rule: T06
  path: apps/api/src/test/warehouse/transfer/transfer.routes.test.ts:48,84-88; apps/api/src/test/warehouse/transfer/transfer.policy.routes.test.ts:18,50-64
  evidence: "`preload.ts:17-29` runs `resetDatabase()` only once per `bun test` invocation, not between files. `transfer.routes.test.ts:48,84-88` sends a valid `PUT /settings/approval-policy` (`expected_revision: 1`) as `staff@test.local`, which succeeds (200) and inserts a `loggingActivity` row (`activity: \"UPDATE\"`, `description: \"Approval transfer stok: ...\"`) that `afterEach` never deletes. When `transfer.routes.test.ts` runs before `transfer.policy.routes.test.ts` (such as the order in plan T12 Verification or `--randomize`), `transfer.policy.routes.test.ts:61-62` (`expect(logs).toHaveLength(1)`) sees 2 rows and fails."
  fix: "In `transfer.routes.test.ts:48`, use `{}` as the `ENDPOINTS` body for `PUT /settings/approval-policy` (matching the other 17 write entries so the permission-pass test stops at 422 without writing a log row). In `transfer.policy.routes.test.ts:50-64`, assert the delta against a `before` count or clean scoped `loggingActivity` rows in `beforeEach`/`afterEach`."
- id: B5-F2
  severity: medium
  rule: T02, S02
  path: apps/api/src/test/warehouse/transfer/transfer.routes.test.ts:43-68,159-165,198-256
  evidence: "Six mutating transfer endpoints never run a happy-path (200) request through `app.request()` and never reach their controller handler or `logActivity`: `POST /:slug/prepare` (only `{}` at line 58 and extra-field 422 at line 134), `POST /:slug/reject` (line 56 `{}` only), `POST /:slug/receipts/:receipt/reject` (line 62 `{}` only), `POST /:slug/resolutions/:id/confirm` (line 64 `{}` and 404 fake UUID at line 254; line 240 claims \"a return and a loss go through the resolution routes\" but never creates a `RETURN`), `POST /:slug/resolutions/:id/reject` (line 66 `{}` only), and `POST /:slug/resolutions/:id/cancel` (line 67 `{}` only). Line 159 claims \"every write route logs one activity row\" while invoking only 3 of the 17 write routes."
  fix: "Add happy-path route tests through `app.request()` for all six endpoints (`prepare`, `reject`, `receipts/:receipt/reject`, creating a `RETURN` and calling `resolutions/:id/confirm`, `resolutions/:id/reject`, and `resolutions/:id/cancel`), asserting HTTP 200, updated status/DTO, and one `loggingActivity` row per write (none on replay)."
- id: B5-F3
  severity: medium
  rule: T02, S01
  path: apps/api/src/test/middleware/forbid-act-as.routes.test.ts:126-130,192-199; apps/api/src/test/warehouse/transfer/transfer.routes.test.ts:260-272
  evidence: "`transfer.routes.test.ts:269-271` is named `\"%s %s carries forbidActAs after the permission check\"`, but `expect(registered().has(...)).toBe(true)` checks only presence in a `Set`, not middleware order. `forbid-act-as.routes.test.ts:192-199` tests `FORBIDDEN` before `ACT_AS_BLOCKED` for PO, QC, and `SETTINGS_ROUTES`, but omits all 17 `TRANSFER_ROUTES` (despite `docs/reviews/2026-11-21-warehouse-transfer-be-security.md:158` claiming unauthorized calls answer `403 FORBIDDEN` before `ACT_AS_BLOCKED` for them). Scenario: moving `forbidActAs` before `requirePerm` on any of the 17 transfer write routes passes every test in both files. Additionally, `forbid-act-as.routes.test.ts:128` (`concrete`) does not replace `:receipt`, sending literal `/receipts/:receipt/approve` and `/receipts/:receipt/reject` URLs."
  fix: "In `forbid-act-as.routes.test.ts:128`, add `.replace(\":receipt\", \"00000000-0000-4000-8000-000000000000\")` to `concrete()`. Add `...TRANSFER_ROUTES` to the unauthorized `actAsToken(\"tono\")` loop in `forbid-act-as.routes.test.ts:192-199` so every transfer write route proves `403 FORBIDDEN` precedes `403 ACT_AS_BLOCKED`."
- id: B5-F4
  severity: low
  rule: T01
  path: apps/api/src/test/warehouse/transfer/transfer.print.service.test.ts:42-83
  evidence: "BR22 offers `DIFFERENCE_REPORT` when a line has a difference or a return/loss outcome (`transfer.service.ts:671-673`: `differs` or `resolutions.length > 0`). `transfer.print.service.test.ts:66-68` only exercises `differs` with `resolutions: []`, never testing the `resolutions.length > 0` branch or non-empty `report.resolutions`."
  fix: "Add a test in `transfer.print.service.test.ts` that records a return or loss resolution (including before an accepted receipt) and verifies `printData(slug, { kind: \"DIFFERENCE_REPORT\" })` succeeds, parses `ResponseStockTransferPrintDataSchema`, and includes the resolution in `report.resolutions`."
- id: B5-F5
  severity: low
  rule: T06, T07
  path: apps/api/src/test/warehouse/transfer/transfer.policy.service.test.ts:100-110; apps/api/src/test/warehouse/warehouse.service.test.ts:456-479
  evidence: "Both held-lock race tests call `await holder.release()` outside a `try / finally` block. If `waitForLockWaiters(1)` times out or an assertion before `release()` fails, the transaction keeps holding the DB lock until the 30 s timeout expires, risking cascading lock timeouts in `afterEach` cleanup."
  fix: "Release `holder` inside a `finally` block (guarded so it releases once) after `await holdLock(...)` in both tests."

Coverage:
- Slice files (all 10 read in full):
  - `apps/api/src/test/warehouse/transfer/transfer.routes.test.ts`
  - `apps/api/src/test/warehouse/transfer/transfer.policy.routes.test.ts`
  - `apps/api/src/test/warehouse/transfer/transfer.policy.service.test.ts`
  - `apps/api/src/test/warehouse/transfer/transfer.print.service.test.ts`
  - `apps/api/src/test/warehouse/transfer/transfer.cross-module.test.ts`
  - `apps/api/src/test/warehouse/warehouse.service.test.ts`
  - `apps/api/src/test/warehouse/warehouse.routes.test.ts`
  - `apps/api/src/test/integration/warehouse.routes.test.ts`
  - `apps/api/src/test/setup.reset.test.ts`
  - `apps/api/src/test/middleware/forbid-act-as.routes.test.ts`
- Context, rules, security evidence, and neighbors read in full:
  - `docs/modules/warehouse/transfer/README.md`, `flow.md`, `api.md`, `data.md`
  - `docs/plans/2026-11-21-warehouse-transfer.md`
  - `docs/reviews/2026-11-21-warehouse-transfer-be-security.md`
  - `.agents/skills/backend-dev-flow/references/rules.md`, `backend-code-review/SKILL.md`, `backend-security-review/SKILL.md`
  - `packages/shared/src/warehouse/transfer/transfer.schema.ts`
  - `apps/api/src/modules/application/warehouse/transfer/transfer.route.ts`, `transfer.controller.ts`, `transfer.service.ts`
  - `apps/api/src/modules/application/warehouse/transfer/policy/policy.route.ts`, `policy.controller.ts`, `policy.service.ts`
  - `apps/api/src/modules/application/warehouse/warehouse.route.ts`, `warehouse.controller.ts`, `warehouse.service.ts`
  - `apps/api/src/modules/integration/warehouse/warehouse.service.ts`
  - `apps/api/src/middleware/act-as.ts`
  - `apps/api/src/test/preload.ts`, `setup.ts`, `fixtures/transfer.ts`, `fixtures/system-warehouse.ts`, `fixtures/race.ts`
- Neighbors read partially (for cross-module check verification):
  - `apps/api/src/modules/application/forecast/rm/internal/rm-planning.scope.shared.ts` (lines 1-150)
  - `apps/api/src/modules/application/inventory/rm/stock/import/import.service.ts` (lines 1-150)
  - `apps/api/src/modules/application/inventory/fg/stock/import/import.service.ts` (lines 1-150)
  - `apps/api/src/modules/application/inventory/fg/stock/reject/reject.service.ts` (lines 80-150)

Limitations:
- Read-only review under the NO-SHELL rule: `bun test`, `check:conventions`, `check:arch`, `check:security`, `check:parity`, and `typecheck` were not executed; runtime behavior and exact test execution order were verified by static trace only.
- Review scope was restricted to slice b5 (10 test files); production files and other test suites (`transfer.draft.service.test.ts`, `transfer.posting.service.test.ts`, `transfer.carry.*.test.ts`, migrations, shared schemas) belong to slices b1–b4 and were inspected only where needed as neighbors.

