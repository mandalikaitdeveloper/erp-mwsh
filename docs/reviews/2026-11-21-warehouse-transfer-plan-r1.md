# PLAN review r1 — warehouse-transfer

- Reviewed commit: `452f90743` (branch `feature/warehouse-transfer`)
- Target: `docs/plans/2026-11-21-warehouse-transfer.md` with `docs/modules/warehouse/transfer/`
- Author: `claude:claude-fable-5-2`
- Reviewer: `agy:gemini-4-neon-high` (AGY 1.5.12, `--mode plan --sandbox`), effort high (roster of this run).
- Round: 1 of 5. Verdict: REVISE. Findings: 3 high, 5 medium, 1 low. All accepted.
- Fix commit: the commit that adds this file. It also records three user answers of 2026-11-21:
  execution mode 1, this branch before PR #391, and no change to the roster.
- Lessons: none new. F1 is covered by L148 (exact-object assertions), F2 by L115, F4 by L007.

## Reply with dispositions

Verdict: REVISE
Summary: The plan covers the module scope well and respects the no-`inventory` boundary, but it cannot execute cleanly as written. Three high-severity blockers will break the contract lock (T4) and the frontend route task (T18), and five medium-severity gaps leave AC4, the print-data service, `resetDatabase()` cleanup, Detail Gudang read/trash gating, and several integrity tests (T07, T08, T09) uncovered.

Findings:
- id: F1
  severity: high
  rule: H07, S01, L148
  path: /tmp/warehouse-transfer/plan-r1/plan.md:49, /tmp/warehouse-transfer/plan-r1/plan.md:127
  evidence: T4 adds 8 `warehouse:transfer:*` keys to `packages/shared/src/rbac/permissions.ts` and runs `bun run --cwd packages/shared gate` (`packages/shared/package.json:14`: `check:conventions && tsc --noEmit && bun test`). Both `packages/shared/src/rbac/permission-levels.ts:190` (`satisfies Record<PermissionKey, PermissionLevel>`) and `packages/shared/src/rbac/permission-dependencies.ts:167` (`satisfies Record<PermissionKey, readonly PermissionKey[]>`) require every registry key, and `permission-levels.test.ts:7-10` and `permission-dependencies.test.ts:8-9` assert exact key-set equality. Neither file is in T4 `Files` or `contract` `May write` (`plan.md:127` allows only `permissions.ts`), so `packages/shared gate` fails both `tsc --noEmit` and `bun test` at T4.
  fix: Add `packages/shared/src/rbac/permission-levels.ts`, `packages/shared/src/rbac/permission-dependencies.ts`, and their tests (`permissions.test.ts`, `permission-levels.test.ts`, `permission-dependencies.test.ts`) to T4 `Files`. Widen `contract` `May write` (and the §6.3 ownership note) from `packages/shared/src/rbac/permissions.ts` to `packages/shared/src/rbac/`. Specify any `PERMISSION_LEVEL_OVERRIDES` (with >10-char reasons if `prepare` or `send` are `manage` rather than default `full`) and the prerequisite entries for the 8 keys.

  disposition: accepted — fixed. T4 lists `permission-levels.ts`, `permission-dependencies.ts`, and the three tests; the `contract` track owns `packages/shared/src/rbac/`; N1 names the prerequisite rule.

- id: F2
  severity: high
  rule: H06, H07, flow §6.2, L115
  path: /tmp/warehouse-transfer/plan-r1/plan.md:49, /tmp/warehouse-transfer/plan-r1/plan.md:127
  evidence: T4 adds `IN_TRANSIT` to Prisma `WarehouseStockRole`, runs `bunx prisma generate`, narrows `packages/shared/src/integration/warehouse/warehouse.schema.ts:83` (`ResponseIntegrationWarehouseDetailSchema.stock_role`) to two values (`STANDARD`, `QC_INCOMING`) per `api.md:88`, and runs `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` while forbidding writes under `apps/api/src/`. In `apps/api/src/modules/integration/warehouse/warehouse.service.ts:36-39`, `toDetail` returns `stock_role: row.stock_role` (Prisma 3-value `WarehouseStockRole`), which fails `@erp/api` typecheck against the 2-value DTO until T8. In addition, if T4 also narrows `RequestWarehouseSchema.stock_role` (`packages/shared/src/warehouse/warehouse.schema.ts:27`) to two values while `ResponseWarehouseSchema.stock_role` (`line 58`) stays 3-valued, `apps/web/src/features/warehouse/components/warehouse-form-dialog.tsx:71` (`stock_role: warehouse.stock_role`) and `:214` (`form.setValue("stock_role", opt.value)` from `WAREHOUSE_STOCK_ROLE_OPTIONS` typed `WarehouseStockRoleDTO` in `warehouse.constants.ts:13`) fail `@erp/web` typecheck at T4 because `warehouse-form-dialog.tsx` is only in T22.
  fix: Move the `packages/shared/src/integration/warehouse/warehouse.schema.ts` and `.schema.test.ts` narrowing from T4 to T8 (`be` owns contract paths after the lock and edits `integration/warehouse/warehouse.service.ts`; `apps/web` does not consume integration schemas), or explicitly record `apps/api/src/modules/integration/warehouse/warehouse.service.ts:38` as the sole expected caller error at T4 per L115 / §6.2 step 4 to be fixed in T8. Clarify in N1/T4 whether `RequestWarehouseSchema.stock_role` is narrowed in T4; if yes, add `apps/web/src/features/warehouse/components/warehouse-form-dialog.tsx` (and narrow `WAREHOUSE_STOCK_ROLE_OPTIONS` in `warehouse.constants.ts`) to T4 `Files` and `contract` `May write` (solo mode L115); if no, state that T4 narrows only `QueryWarehouseSchema.stock_role` and `warehouse.service.ts` refuses `IN_TRANSIT` at runtime in T8.

  disposition: accepted — fixed. The integration schema narrowing moves to T8 with the service that maps the row. N1 states that T4 narrows only `QueryWarehouseSchema.stock_role`; request and response keep the shared enum, and the service refuses `IN_TRANSIT` at runtime in T8. `warehouse-form-dialog.tsx` leaves T22: its option list is explicit and does not change.

- id: F3
  severity: high
  rule: FA01, FA04, FD04
  path: /tmp/warehouse-transfer/plan-r1/plan.md:62-66
  evidence: T18 (`Depends: T17`) creates all 6 route files (`warehouse/transfer/index.tsx`, `new.tsx`, `$slug/index.tsx`, `$slug/edit.tsx`, `$slug/prepare.tsx`, `$slug/receive.tsx`) and runs `bun run --cwd apps/web typecheck:heap`. Those routes must render feature components created in later tasks: `TransferList` (T19), `TransferForm` / `TransferPrepare` / `TransferReceive` (T20), and `TransferDetail` (T21). Scenario: T18 fails `typecheck:heap` if it imports those components; if T18 uses placeholders instead, none of T19, T20, or T21 lists any route file under `apps/web/src/app/(application)/warehouse/transfer/` in `Files` to wire the real components. Furthermore, T18 states `useTransferTableState` lives in `use.transfer.ts` (created in T17), but TanStack Router's typed `useSearch({ from: "/(application)/warehouse/transfer/" })` (pattern in `apps/web/src/features/warehouse/use.warehouse.ts:18-19,122-123`) requires `routeTree.gen.ts` from T18.
  fix: Either create each route file in the task that builds its screen component (T19: list route, `sidebar.config.ts`, `useTransferTableState` in `use.transfer.ts`, `routeTree.gen.ts`; T20: `new`, `$slug/edit`, `$slug/prepare`, `$slug/receive` routes + `routeTree.gen.ts`; T21: `$slug/index` route + `routeTree.gen.ts`, with guard tests alongside each route), or move `useTransferTableState` from T17 into T18 and explicitly add the corresponding route files to T19, T20, and T21 `Files` to replace stubs and run `typecheck:heap` after wiring.

  disposition: accepted — fixed. Each route file is created in the task that builds its screen: T18 (list route, sidebar, TableState hook, list components), T20 (new, edit, prepare, receive routes with their forms), T21 (detail route with the detail and the printouts). Each task runs `typecheck:heap`.

- id: F4
  severity: medium
  rule: L007
  path: /tmp/warehouse-transfer/plan-r1/plan.md:54, /tmp/warehouse-transfer/plan-r1/plan.md:56, /tmp/warehouse-transfer/plan-r1/plan.md:111
  evidence: `README.md:209` defines AC4 (BR4): "Given a line with condition REJECT qty 5 and A REJECT stock 5, when T is sent and fully received, then A REJECT is 0 and B REJECT is 5; B GOOD is unchanged." `plan.md:54` (T9) and `plan.md:111` (N7) assign `AC1–AC11` to T9, but T9 only implements draft/approval (`send` and `receive` are not implemented until T11, which omits AC4). Similarly, AC7 (cancel a sent transfer → 409) relies on `send` in T11, and AC5 (HOLD → 422 `VALIDATION_ERROR`) / AB7 (extra body fields stripped or 422) are enforced at the Zod schema (T4) and HTTP route validator (T12) rather than a service call in T9.
  fix: Add AC4 (send and full receive of REJECT stock) and the end-to-end sent-transfer cancel case of AC7 to T11 `Verification`, add AC5 (422) and AB7 (HTTP body tampering) to T4/T12 `Verification`, and update N7 accordingly.

  disposition: accepted — fixed. AC4 and AC7 move to T11; AC5 and AB7 to T4 (schema test) and T12 (route test); N7 updated.

- id: F5
  severity: medium
  rule: A04, T01
  path: /tmp/warehouse-transfer/plan-r1/plan.md:56-57
  evidence: `api.md:23` defines `GET /:slug/print` (returns print data per `kind`/`receipt` and 409 before the step allowed by BR22). Neither T9 nor T11 mentions print-data service logic. T12 includes `print-report` in `REQUIRED SKILL` and verifies "the print data per kind and step" (AC29, AC30), yet T12 `Files` lists only controller, route, `rpc.ts`, and route test files — no `transfer.service.ts` (or `transfer.print.service.ts`) and no service test (T01). Also, `feature-plan/SKILL.md:116` requires the cross-track `print-report` skill on every task of that feature, but T4 (print contract schemas) and T17 (FE print client) omit `print-report`.
  fix: Add `apps/api/src/modules/application/warehouse/transfer/transfer.service.ts` (or `transfer.print.service.ts`) and its service test to T12 `Files` and `Verification` (or implement and service-test print data in T11), and add `print-report` to `REQUIRED SKILL` on T4 and T17.

  disposition: accepted — fixed. T12 lists the print data read in `transfer.service.ts` and `transfer.print.service.test.ts`; `print-report` is on T4, T12, T17, and T21.

- id: F6
  severity: medium
  rule: S11, T08, D12, D14, T07, D09, T09
  path: /tmp/warehouse-transfer/plan-r1/plan.md:53-58
  evidence: Three integrity classes have uncovered scenarios:
    1) Idempotency (`S11`, `T08`, `testing.md:112-136`): T10 lists `S11, T08` in Rules for `PUT /settings/approval-policy`, but T10 Verification tests zero idempotency scenarios (replay → `replayed: true`, same key + different payload → 409 `IDEMPOTENCY_CONFLICT`, parallel identical calls, per-actor key scoping). T9 and T11 only name AC31 (send replay) and "the event and idempotency record", omitting 409 `IDEMPOTENCY_CONFLICT`, parallel identical calls, and per-actor scope on draft, receipt, and resolution writes.
    2) Races (`D12–D14`, `T07`): (a) `flow.md:91-93` relies on `warehouse.softDelete`/`update` (`FOR UPDATE`) serializing against `transfer.create`/`edit` (`FOR SHARE`), which T8 cannot test (transfer service does not exist yet) and T9 Verification omits, along with parallel `create` sequence allocation (`StockDocumentSequence` `TRF`); (b) `flow.md:82-83` requires the shared policy advisory lock on both `submit` and `saveReceipt`, but T10 only tests `policy.update` vs parallel `submit` (`saveReceipt` does not exist until T11), and T11 omits `policy.update` vs parallel `saveReceipt`; (c) `flow.md:133` guards the carry job with a Redis `SET NX` lock and runs two passes (RM and FG), but T13 omits testing parallel carry runs (`SET NX` lock), the FG pass, and worker `job.data` validation (`J06`).
    3) N+1 (`D09`, `T09`): `testing.md:145-146` requires recording `"T09 helper missing"` as a gap in the plan when a list or detail function changes. T9 adds `list` (with grouped `status_group` counts, `api.md:59`), `detail`, and `item-options` (stock lookup across items), yet the plan omits the `T09 helper missing` note and any D09 check on `item-options` and `list`.
  fix: Add the missing test cases to T9 (T08 matrix on draft actions; held-lock race `warehouse.softDelete`/`update` vs `transfer.create`/`edit`; parallel `create` sequence test; batched `list` grouped counts and `item-options`), T10 (T08 matrix on policy update), T11 (T08 matrix on receipt/resolution writes; held-lock race `policy.update` vs parallel `saveReceipt`), and T13 (FG pass, parallel carry `SET NX` lock, worker `job.data` validation). Add a note recording `"T09 helper missing"` (manual D09 check + `EXPLAIN ANALYZE` on `list`, `detail`, `item-options`).

  disposition: accepted — fixed. T9, T10, T11, and T13 name the T08 matrix, the Warehouse lock race, the parallel number test, the policy change against a saved receipt check, the FG pass, the parallel carry, and the worker payload check. N10 records "T09 helper missing".

- id: F7
  severity: medium
  rule: D13, T04, T06
  path: /tmp/warehouse-transfer/plan-r1/plan.md:52, /tmp/warehouse-transfer/plan-r1/plan.md:91-94
  evidence: `data.md:60-67,145` gives `stock_transfers` `ON DELETE RESTRICT` FKs to `warehouses` and `stock_transfer_items` FKs to `raw_materials`/`finish_goods`, while `apps/api/src/test/setup.ts:101-107` deletes `rawMaterial`, `finishGood`, and `warehouse` in `resetDatabase()`. N2 (`plan.md:91-94`) only states that `resetDatabase()` keeps or recreates the system Warehouse row and the policy row. Scenario: a failed test that leaves a `stock_transfers` row breaks the next suite's `resetDatabase()` with a `RESTRICT` FK violation; a test that flips `stock_transfer_approval_policies` to `false` without cleanup leaks `false` defaults into later test files (violating BR21/AC39).
  fix: Update T7 and N2 so `resetDatabase()` deletes `stockTransferEvent`, `stockTransferResolution`, `stockTransferReceiptItem`, `stockTransferReceipt`, `stockTransferItem`, `stockTransfer`, and `stockTransferApprovalPolicyChange` before `rawMaterial`/`finishGood`/`warehouse` (filtering `stock_role: { not: "IN_TRANSIT" }` on `warehouse.deleteMany`), and resets `stockTransferApprovalPolicy` (`id = 1`) back to `send_approval_enabled: true, receive_approval_enabled: true, revision: 1`, verified in `setup.reset.test.ts`.

  disposition: accepted — fixed. T7 and N2 give the delete order, keep the system row, and reset the policy row; `setup.reset.test.ts` proves it.

- id: F8
  severity: medium
  rule: FS01, FD10, FQ02
  path: /tmp/warehouse-transfer/plan-r1/plan.md:64
  evidence: `ui.md:40,53-54,67` requires the Detail Gudang "Transfer Stok" section to appear only for a non-trashed `STANDARD` Warehouse and gates the transfer list read on `warehouse:transfer:read` (whereas `/warehouse/$slug` only requires `warehouse:read` in `apps/web/src/app/(application)/warehouse/$slug/index.tsx:14`). T19 Verification (`plan.md:64`) only checks "only for a `STANDARD` Warehouse" and `"Buat Transfer Stok" only with the write key`. Scenario: a user with `warehouse:read` and without `warehouse:transfer:read` opens Detail Gudang → `WarehouseTransferSection` queries `GET /api/app/warehouse/transfer` and receives 403; or a trashed `STANDARD` Warehouse still renders the section.
  fix: Add both cases to T19 `Verification` (`detail.test.tsx`): (1) a trashed `STANDARD` Warehouse (`deleted_at != null`) hides the Transfer Stok section; (2) a user with `warehouse:read` only (no `warehouse:transfer:read`) hides the section and triggers zero `GET /api/app/warehouse/transfer` requests (`skipToken` / `<Can>`).

  disposition: accepted — fixed. T19 tests a trashed Warehouse and a user with `warehouse:read` only (no section, no list request).

- id: F9
  severity: low
  rule: FQ01, FQ04, L007
  path: /tmp/warehouse-transfer/plan-r1/plan.md:57-68, /tmp/warehouse-transfer/plan-r1/plan.md:128-129
  evidence: Several minor file-list, ownership, and coverage omissions:
    - T14 (`plan.md:59`): tests RM Recommendation and Stok RM (AC32, AC33, AC40), but omits the FG half of BR24/BR25 (`loadOpeningFgStock` and `fg/stock/stock.service.ts` showing "Dalam Perjalanan").
    - T17 (`plan.md:62`): edits `permission-scopes.ts` and runs `test:logic src/test/rbac`, but omits `apps/web/src/test/rbac/permission-scopes.test.ts` from T17 `Files`.
    - T18 (`plan.md:63`): converts "Gudang" in `sidebar.config.ts` into a group, but omits `FQ04` and does not verify `filterSidebarItems` for users holding only `warehouse:transfer:read`, only `warehouse:read`, or neither.
    - T22 (`plan.md:67`): adds `policy.queries.ts` and `use.policy.ts` without a `use.policy.test.tsx` (`FQ01`), omits `frontend-design` / `frontend-auth` from `REQUIRED SKILL` for the new `/system-settings` card, and verifies "the Warehouse form offers no `IN_TRANSIT`" without listing a test file for `warehouse-form-dialog.tsx`.
    - T15 & T23 (`plan.md:60,68,128-129`): write `docs/reviews/2026-11-21-warehouse-transfer-{be,fe}-security.md`, which are not listed in `be` or `fe` `May write`.
    - T12 (`plan.md:57`): lists `apps/api/src/rpc.ts`, which is a 3-line type re-export (`export type { AppType } from "./app.js"`) requiring no edit.
  fix: Add the FG check to T14, list `permission-scopes.test.ts` in T17, add `FQ04` sidebar-filter verification to T18, add `use.policy.test.tsx` and a `warehouse-form-dialog.test.tsx` check (plus `frontend-design`, `frontend-auth`) to T22, add the two `docs/reviews/*-security.md` paths to `be`/`fe` `May write` if tracks commit them, and drop `apps/api/src/rpc.ts` from T12 `Files` if untouched.

  disposition: accepted — fixed (low). T14 adds the FG readers; T17 lists `permission-scopes.test.ts`; T18 has FQ04 and the sidebar filter cases; T22 has `use.policy.test.tsx`, `frontend-design`, and `frontend-auth`; the security evidence files are in the `be` and `fe` write lists; `rpc.ts` is dropped.

Coverage:
- Plan and module docs (commit-pinned copies): `/tmp/warehouse-transfer/plan-r1/plan.md` (1–173), `README.md` (1–434, BR1–BR27, AC1–AC40, AB1–AB9), `api.md` (1–90, all 23 endpoints and error codes), `data.md` (1–149, 8 tables, 6 enums, CHECKs, indexes), `flow.md` (1–155, transitions, lock order, idempotency, carry job, affected readers/writers), `ui.md` (1–274, all screens, elements, URL state, forms, states), `adr-0009.md` (1–77).
- Plan & workflow rules: `.agents/skills/feature-plan/SKILL.md` (1–244), `docs/ai-development-flow.md` (301–525, §6.2, §6.3, §7), `.agents/skills/backend-dev-flow/SKILL.md` (1–151), `.agents/skills/frontend-dev-flow/SKILL.md` (1–149), `.agents/skills/backend-dev-flow/references/rules.md` (1–197), `.agents/skills/backend-dev-flow/references/rules/architecture.md` (1–150), `.agents/skills/backend-dev-flow/references/rules/testing.md` (1–150), `.agents/skills/frontend-dev-flow/references/rules.md` (1–142), `.agents/skills/print-report/SKILL.md` (1–150).
- Repository files verified: `package.json`, `apps/api/package.json`, `apps/web/package.json`, `packages/shared/package.json`, `apps/web/vitest.logic.config.ts`, `apps/web/vitest.ui.config.ts`, `scripts/check-parity.ts`, `scripts/parity/enum-parity.ts`, `scripts/parity/module-parity.ts`, `packages/shared/src/index.ts`, `packages/shared/src/enums.ts`, `packages/shared/src/rbac/permissions.ts`, `packages/shared/src/rbac/permissions.test.ts`, `packages/shared/src/rbac/permission-levels.ts`, `packages/shared/src/rbac/permission-levels.test.ts`, `packages/shared/src/rbac/permission-dependencies.ts`, `packages/shared/src/rbac/permission-dependencies.test.ts`, `packages/shared/src/warehouse/warehouse.schema.ts`, `packages/shared/src/warehouse/warehouse.stock-role.schema.test.ts`, `packages/shared/src/integration/warehouse/warehouse.schema.ts`, `packages/shared/src/integration/warehouse/warehouse.schema.test.ts`, `apps/api/prisma/schema.prisma` (lines 120–200), `apps/api/prisma/seed.ts` (1–150), `apps/api/prisma/seed-data/rbac.ts`, `apps/api/prisma/seed-data/warehouses.json`, `apps/api/src/test/setup.ts`, `apps/api/src/app.ts`, `apps/api/src/rpc.ts`, `apps/api/src/config/queue.ts`, `apps/api/src/worker.ts`, `apps/api/src/lib/stock-ledger.ts` (1–150), `apps/api/src/lib/warehouse-destination.ts`, `apps/api/src/lib/integration-openapi.ts` (620–685), `apps/api/src/modules/application/app.routes.ts`, `apps/api/src/modules/application/warehouse/warehouse.{route,controller,service,schema}.ts`, `apps/api/src/modules/integration/warehouse/warehouse.service.ts`, `apps/api/src/modules/application/inventory/{rm,fg}/stock/stock.service.ts` (selected ranges), `apps/api/src/modules/application/inventory/fg/stock/reject/reject.service.ts` (80–150), `apps/api/src/modules/application/forecast/internal/forecast.stock.shared.ts` (1–120), `apps/api/src/modules/application/qc/handover/handover.route.ts`, `apps/api/src/modules/application/purchase/po/settings/settings.{route,schema}.ts`, `apps/api/src/test/warehouse/warehouse.{service,routes}.test.ts`, `apps/api/src/test/integration/{warehouse.routes,openapi}.test.ts`, `apps/api/src/test/arch/{naming,layers,slices,dependencies}.arch.test.ts`, `apps/api/scripts/check-conventions.ts`, `apps/api/scripts/conventions/{index,r005-schema-dto}.ts`, `packages/shared/scripts/check-conventions.ts`, `packages/shared/scripts/conventions/{index,r005-schema-dto}.ts`, `apps/web/scripts/check-conventions.ts`, `apps/web/scripts/conventions/{index,f002-mutation-hook-naming,fs1-no-cross-feature-service-import}.ts`, `apps/web/src/test/arch/{naming,layers,palette}.arch.test.ts`, `apps/web/src/features/warehouse/{warehouse.constants,warehouse.service,warehouse.queries,use.warehouse}.ts`, `apps/web/src/features/warehouse/components/{index,detail,warehouse-card-grid,warehouse-form-dialog}.tsx`, `apps/web/src/app/(application)/warehouse/{index,$slug/index}.tsx`, `apps/web/src/app/(application)/system-settings.tsx`, `apps/web/src/features/purchase/po/settings/components/approval-policy-page.tsx`, `apps/web/src/components/layout/sidebar.config.ts` (1–150), `apps/web/src/shared/permissions.ts`, `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/features/rbac/role/permission-selection.ts`, `apps/web/src/test/rbac/permission-scopes.test.ts`, `apps/web/src/test/warehouse/warehouse.service.test.ts`, `apps/web/src/test/warehouse/components/detail.test.tsx`, `apps/web/src/test/layout/sidebar.redirect-active.test.ts`.

Limitations:
- No shell/grep tool was available (NO-SHELL RULE), so repo-wide searches for additional callers of `WarehouseStockRole`, `stock_role`, `warehouses` inserts, or sidebar label `"Gudang"` in unrelated tests/scripts could not be run exhaustively; only known files and callers referenced by the plan, docs, and imports were inspected directly.
- Existing files under `apps/api/src/test/migration/` could not be listed without directory listing/shell access, so `bun run test:migration` was verified against `apps/api/package.json:28` rather than inspecting each migration test file's assertions.

