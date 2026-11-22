# DESIGN+PLAN review r1 — warehouse transfer scope and supply

- Reviewed commit: `b3862c5ff`. Verdict: REVISE. 4 medium (S1-F1..S1-F4), 5 low. All accepted; fixed in `dbe997b1d`.
- Reviewer: `agy:gemini-4-neon-high` (AGY 1.5.12, `--mode plan --sandbox`). Author: `claude:claude-opus-5-5` (doc author agent).

## Reply

Verdict: REVISE
Summary: [Certain] The per-side transfer scope mapping, lock-before-replay ordering, supply invariants, and new AC math are solid, but four medium design/plan gaps need fixes before approval: T14 omits `permission-scope-panel.tsx` and contradicts AC51 on clearing legacy transfer keys; `POST /api/app/warehouse` with supply fields has no transaction/locking flow or test; `PUT /api/app/warehouse/:slug` does not specify BR2/BR6 validation when `stock_role` or `type` changes alongside relation fields; and the edited migration rename block has three production SQL hazards with PR #391 `warehouse:read:<slug>` keys.

Findings:
- id: S1-F1
  severity: medium
  rule: feature-plan (Files, Task rules), module-documentation
  path: docs/plans/2026-11-22-warehouse-transfer-scope-supply.md:69,128-133; docs/modules/warehouse/transfer/ui.md:330-331
  evidence: `T14` lists `permissions-dialog.tsx` and `transfer-access-steps.tsx`, and `N5` states `transfer-access-steps.tsx` renders above `PermissionScopePanel` while disabling the scope's action controls when Cakupan is "Tidak ada akses". However, `apps/web/src/features/rbac/role/components/permission-scope-panel.tsx:11-30,50,52,63,70` accepts no prop to disable controls and is omitted from `T14`'s `Files`. In addition, `transfer/ui.md:330` (AC51) requires "The keys stay selected; the administrator can clear them", whereas `transfer/ui.md:331` and `N5` disable all action controls while step 1 is "Belum diatur", which would prevent clearing already-selected legacy transfer keys.
  fix: Add `apps/web/src/features/rbac/role/components/permission-scope-panel.tsx` to `T14` `Files`. Specify in `transfer/ui.md:331` and `N5` that while step 1 is "Belum diatur", selecting new transfer keys (unticked checkboxes, "Pilih semua", and non-`"none"` levels) is disabled, while already-selected transfer keys stay enabled so the administrator can clear them (same pattern as retired keys at `permission-scope-panel.tsx:63`).

- id: S1-F2
  severity: medium
  rule: D03, D14, T01, T02
  path: docs/modules/warehouse/supply/flow.md:1-50; docs/plans/2026-11-22-warehouse-transfer-scope-supply.md:62
  evidence: `docs/modules/warehouse/supply/api.md:14` states that `POST /api/app/warehouse` accepts optional `supplied_from_warehouse_slugs` and `supplies_to_warehouse_slugs`. However, `supply/flow.md` documents only `PUT /api/app/warehouse/:slug`, and `apps/api/src/modules/application/warehouse/warehouse.service.ts:207-231` (`create`) currently runs outside `prisma.$transaction`, takes no partner `FOR UPDATE` locks, and returns `{ ...mapResponse(created), outlets: [] }`. Without a transaction and sorted `FOR UPDATE` locks on the named partner Warehouses, a concurrent `softDelete` or `QC_INCOMING` role change on a partner Warehouse can commit while `create` attaches a `warehouse_supplies` row (breaking BR2/BR5/BR6). Neither `supply/README.md` ACs nor `T7` tests `POST /api/app/warehouse` with relation fields.
  fix: Either document `POST /api/app/warehouse` in `supply/flow.md` (single `$transaction`, resolve slugs, lock named partners `FOR UPDATE` in sorted id order, validate BR2 against the new Warehouse's `stock_role`/`type` and locked partners, insert rows, return `supplied_from`/`supplies_to`) and add `POST` success + invalid-partner tests to `T7`, or explicitly exclude those two fields from `POST /api/app/warehouse` (via `.omit(...)` on the POST route validator) and update `supply/api.md:14`.

- id: S1-F3
  severity: medium
  rule: D12, D14
  path: docs/modules/warehouse/supply/flow.md:27,38; docs/modules/warehouse/supply/api.md:27
  evidence: `PUT /api/app/warehouse/:slug` accepts `RequestWarehouseSchema.partial()`, so one request can combine `stock_role` (e.g. `QC_INCOMING`), `type`, and `supplied_from_warehouse_slugs`/`supplies_to_warehouse_slugs` (`apps/api/src/modules/application/warehouse/warehouse.service.ts:233-274`). `supply/flow.md:27,38` does not specify checking BR2 against the edited Warehouse's effective post-update `nextRole = data.stock_role ?? locked.stock_role`, `nextType = data.type ?? locked.type`, and `locked.deleted_at === null` (note `warehouse.service.ts:239,247-250` does not currently filter or select `deleted_at`), nor ordering BR6 against the relation replacement. A single request `{ stock_role: "QC_INCOMING", supplied_from_warehouse_slugs: ["a"] }` on a Warehouse with no prior supply rows would pass an early BR6 check and, if BR2 reads `locked.stock_role` (`STANDARD`), commit a supply relation on a `QC_INCOMING` Warehouse; similarly, narrowing `type` while adding a relation in one `PUT` could save a pair with no shared type.
  fix: Specify in `supply/flow.md` (and `supply/api.md:27`) that `update` selects `deleted_at` under the `FOR UPDATE` lock, validates BR2 for non-empty relation fields against `locked.deleted_at === null`, `nextRole === "STANDARD"`, and `nextType` (refusing with 400 `WAREHOUSE_SUPPLY_INVALID` otherwise), and runs BR6 (409 `WAREHOUSE_HAS_SUPPLY`) against the relations that remain after any side replacement in the same request.

- id: S1-F4
  severity: medium
  rule: D01, D13, S05
  path: docs/modules/warehouse/transfer/data.md:188-198; docs/plans/2026-11-22-warehouse-transfer-scope-supply.md:59,144-151
  evidence: Three concrete SQL hazards exist for the edited rename block in `apps/api/prisma/migrations/20261122150100_stock_transfers/migration.sql:282-284` on a production DB holding PR #391 `warehouse:read:<slug>` keys: (1) `warehouses.id` is `TEXT` (`apps/api/prisma/schema.prisma:794`), and `parseWarehouseReadKey` (`packages/shared/src/rbac/scoped-keys.ts:20`) enforces `/^[a-z0-9-]+$/`; taking 8 chars of `id` without lowercasing and hex/slug sanitization (e.g. `left(md5(id), 8)` or `lower(left(regexp_replace(id, '[^a-fA-F0-9]', '', 'g'), 8))`) can emit invalid slugs/Role keys for uppercase or non-UUID `TEXT` ids. (2) If a single Role holds both `warehouse:read:transfer` and `warehouse:read:dalam-perjalanan`, a PostgreSQL `UPDATE roles SET permissions = array_replace(...) FROM renamed` silently applies only one of the two matches per target row, leaving the other key stale. (3) `N8` runs the edited block in a rolled-back transaction on a test DB where the system row (`slug = 'dalam-perjalanan'`, `stock_role = 'IN_TRANSIT'`) already exists; without `AND "stock_role" <> 'IN_TRANSIT'`, the rename also renames the system row.
  fix: Specify in `transfer/data.md` and `N8` that the rename block filters `AND "stock_role" <> 'IN_TRANSIT'`, derives 8 lowercase hex characters safely from `TEXT` ids (e.g. `left(md5("id"), 8)` or `lower(left(regexp_replace("id", '[^a-fA-F0-9]', '', 'g'), 8))`), rewrites `roles.permissions` in a way that updates all matched keys per Role (e.g. `DO $$` loop over renamed rows or `unnest`/`array_agg`), and tests a Role holding both reserved keys in `T4`.

- id: S1-F5
  severity: low
  rule: writing-standard (rule 1: one term for one meaning)
  path: docs/modules/warehouse/transfer/README.md:378; docs/modules/warehouse/transfer/ui.md:303,317,328
  evidence: `transfer/README.md:378` (AC50) names the button `"Atur Akses Gudang"`, whereas `transfer/ui.md:303,317,328` and `docs/plans/2026-11-22-warehouse-transfer-scope-supply.md:69` (`T14`) name it `"Buka Akses Gudang"`.
  fix: Use one label across `transfer/README.md` AC50, `transfer/ui.md`, and `T14` (e.g. `"Buka Akses Gudang"`).

- id: S1-F6
  severity: low
  rule: module-documentation (one fact, one place)
  path: docs/modules/warehouse/transfer/README.md:407; docs/plans/2026-11-22-warehouse-transfer-scope-supply.md:59,176
  evidence: `transfer/README.md:407` (AB17) cites test file `transfer.integrity.migration.test.ts`, while `T4` (`plan:59`) and `Ownership` (`plan:176`) name `apps/api/src/test/migration/warehouse-transfer-scope-supply.migration.test.ts`.
  fix: Update the `Test` cell of AB17 in `transfer/README.md:407` to `warehouse-transfer-scope-supply.migration.test.ts`.

- id: S1-F7
  severity: low
  rule: feature-plan (step 5, Checklist)
  path: docs/plans/2026-11-22-warehouse-transfer-scope-supply.md:190
  evidence: `Execution Context` sets `Execution mode: 1 (...)` prior to the start bundle. `feature-plan/SKILL.md:73,231` and `docs/ai-development-flow.md:279` require `Execution mode` to remain `PENDING` until recorded at the start bundle.
  fix: Set `Execution mode: PENDING` in `docs/plans/2026-11-22-warehouse-transfer-scope-supply.md:190` until the start bundle confirms it.

- id: S1-F8
  severity: low
  rule: module-documentation (rule 10)
  path: docs/modules/warehouse/transfer/api.md:19,27
  evidence: In the main endpoint table, `GET /warehouse-options` (`api.md:19`) lists errors `401, 403` (missing `422` added at `api.md:86` and `supply/api.md:18`), and `POST /:slug/submit` (`api.md:27`) lists `401, 403, 404, 409` (missing `400` from BR34 `STOCK_TRANSFER_ROUTE_INVALID` at `api.md:60,118` and the BR3 check in `plan N3`).
  fix: Add `422` to `GET /warehouse-options` (`api.md:19`) and `400` to `POST /:slug/submit` (`api.md:27`).

- id: S1-F9
  severity: low
  rule: module-documentation (one fact, one place)
  path: docs/modules/warehouse/transfer/flow.md:114-116; docs/plans/2026-11-22-warehouse-transfer-scope-supply.md:111-113
  evidence: `transfer/flow.md:114` orders `create` as "the idempotency key lock; the source slug in the actor's scope ...; the replay check", while `plan N2` (`plan:111-113`) states "Create and the item options check the source slug against the scope before any lock". Neither allows a replay bypass, but the two disagree on whether `lockIdempotencyKey` runs before the in-memory scope check.
  fix: Align `transfer/flow.md:114` with `N2` so `create` checks the source slug against the actor's scope before taking `lockIdempotencyKey` (avoiding a DB transaction/advisory lock on out-of-scope requests).

Coverage:
- `/private/tmp/warehouse-transfer/docplan-s1-r1/a/delta.diff`
- `docs/modules/warehouse/transfer/{README,api,data,flow,ui}.md`
- `docs/modules/warehouse/supply/{README,api,data,flow,ui}.md` (via delta and direct reads of `api.md`, `flow.md`)
- `docs/modules/warehouse/access-scope/README.md`
- `docs/plans/2026-11-22-warehouse-transfer-scope-supply.md`
- `docs/qa/2026-11-22-warehouse-transfer.md`
- `docs/ai-development-flow.md` (§5–§8.2)
- `docs/conventions/writing-standard.md`
- `.agents/skills/{backend-dev-flow/references/rules.md,frontend-dev-flow/references/rules.md,module-documentation/SKILL.md,feature-plan/SKILL.md}`
- `apps/api/docs/ERROR_HANDLING.md`
- `apps/api/prisma/schema.prisma` (Warehouse, OutletWarehouse, StockTransfer models)
- `apps/api/prisma/migrations/20261122150100_stock_transfers/migration.sql`
- `apps/api/prisma/migrations/20260907090000_harden_purchase_database/migration.sql` (L50–80)
- `apps/api/prisma/migrations/20261118080000_finish_goods_search_trgm/migration.sql`
- `apps/api/src/test/setup.ts` (L1–150)
- `apps/api/src/middleware/permission.ts`
- `apps/api/src/modules/application/warehouse/{warehouse.shared.ts,warehouse.service.ts,warehouse.controller.ts,warehouse.route.ts,warehouse.schema.ts}`
- `apps/api/src/modules/application/warehouse/transfer/{transfer.route.ts,transfer.controller.ts,transfer.service.ts,transfer.schema.ts,internal/transfer.shared.ts,carry/carry.service.ts,carry/queue/carry.queue.ts,carry/queue/carry.worker.ts}`
- `apps/api/src/modules/application/rbac/{role/role.service.ts,permission/permission.service.ts}`
- `apps/api/src/modules/application/outlet/outlet.service.ts`
- `packages/shared/src/rbac/{permission-dependencies.ts,warehouse-access.ts,scoped-keys.ts}`
- `packages/shared/src/warehouse/{warehouse.schema.ts,transfer/transfer.schema.ts}`
- `apps/web/src/features/rbac/permission/permission-scopes.ts`
- `apps/web/src/features/rbac/role/{permission-selection.ts,use.permission-editor.ts,components/permissions-dialog.tsx,components/permission-scope-panel.tsx,components/warehouse-access-panel.tsx}`
- `apps/web/src/features/warehouse/{warehouse.schema.ts,warehouse.service.ts,use.warehouse.ts,components/detail.tsx}`
- `apps/web/src/features/warehouse/transfer/{transfer.service.ts,transfer.queries.ts,transfer.labels.ts,transfer-print.ts,components/transfer-form.tsx,components/transfer-detail.tsx,components/transfer-detail-sections.tsx,components/transfer-list.tsx,components/transfer-prepare.tsx,components/transfer-receive.tsx,components/transfer-edit-page.tsx,components/warehouse-transfer-section.tsx}`
- `apps/web/src/app/(application)/warehouse/transfer/{index.tsx,new.tsx,$slug/index.tsx,$slug/edit.tsx,$slug/prepare.tsx,$slug/receive.tsx}`

Limitations:
- Read-only review with no shell: could not run git history/diff verification, `prisma validate`, `check:parity`, or grep across unrelated test files for additional exact-object assertions (L148/L174).
- Did not read `docs/reviews/2026-11-22-warehouse-transfer-code-branch-r3.md` or existing test files (`transfer-print.test.ts`, `warehouse.service.test.ts`, `permission-dependencies.test.ts`) to confirm every existing assertion referenced by N1/N11.
