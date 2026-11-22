# CODE review be r1 — warehouse transfer scope and supply (contract + be)

- Reviewed commit: `585228eef`. Verdict: REVISE. 1 medium (SB1-F1), 4 low. All accepted; fixed in `b92b2fe22` (with the commit security review finding F4 in `9b7b5a71c`).
- Reviewer: `agy:gemini-4-neon-high` (AGY 1.5.12, `--mode plan --sandbox`). Author: `claude:sonnet`.

## Reply

Verdict: REVISE
Summary: Transfer Warehouse scope (all 24 endpoints, lock order, scope-before-replay), supply route checks under `FOR SHARE`, both migrations (collision-free rename + composite FK), and carry lock renewal are sound and well tested. One medium bug in the Warehouse supply save leaks raw internal `Warehouse.id` UUIDs instead of Warehouse names on BR6 role-change rejections (`409 WAREHOUSE_HAS_SUPPLY`), alongside four low findings in activity-log line packing, unnecessary relation reads on plain updates, code structure, and test coverage.

Findings:
- id: SB1-F1
  severity: medium
  rule: E04, H04
  path: apps/api/src/modules/application/warehouse/warehouse.service.ts:304-317,361-369
  evidence: When `PUT /api/app/warehouse/:slug` changes `stock_role` away from `STANDARD` without removing a type (e.g. `{ stock_role: "QC_INCOMING" }` as in supply AC7, or clearing one side while the other side still holds a partner), `needed(unlockedLinks, hintRemovesType || lockAllPartners)` does not include partners of unchanged sides in `lockIds`, so `lockedRows`/`byId` (lines 313-317) contains only the edited Warehouse (and any replaced side). Because `removedTypes.length === 0`, line 328 does not trigger `SupplyLockSetStale`. At line 365-368, `nameOf = (id) => byId.get(id)?.name ?? id` falls back to the raw internal `Warehouse.id` UUID, returning `"Gudang masih punya relasi pasokan: <uuid>. Hapus relasi itu dulu."` instead of naming the related Warehouses (`docs/modules/warehouse/supply/api.md:28`). AC7 in `warehouse.supply.service.test.ts:2841-2849` only asserted `hasSupply` without checking `error.message`.
  fix: Before throwing `supplyHeld` at line 368 (or by querying missing partner names for `keptPartnerIds` from `tx.warehouse.findMany({ where: { id: { in: keptPartnerIds } }, select: { id: true, name: true }, orderBy: { name: "asc" } })`), resolve the real Warehouse names instead of falling back to `id`. Update AC7 in `apps/api/src/test/warehouse/warehouse.supply.service.test.ts` to assert the 409 message contains `"WH-SUP-A"` and does not contain `a.id`.

- id: SB1-F2
  severity: low
  rule: S14, S02
  path: apps/api/src/modules/application/warehouse/warehouse.shared.ts:49-64
  evidence: `supplyActivityLines` has three packing bugs when both `from` and `to` are present: (1) line 51 appends `segment` (`"; memasok"`) to `rows[rows.length - 1]` before checking whether the first token of `to` fits within `ACTIVITY_BUDGET`; when `from` filled the row (`tokensInRow > 0`) and `to`'s first token overflows, lines 56-59 open a new row and leave a dangling `"; memasok"` on the previous row (exceeding `ACTIVITY_BUDGET` by 9 chars); (2) when `from` has 0 tokens (`rows[0]` ends with `"; dipasok dari tanpa perubahan"`, `tokensInRow === 0`) and `to`'s first token overflows `ACTIVITY_BUDGET`, line 57 (`if (tokensInRow === 0) rows[0] = header`) silently erases `"; dipasok dari tanpa perubahan"`; (3) when `from` fills a row near `ACTIVITY_BUDGET` (175) and `to` has 0 tokens, lines 51-52 append `"; memasok tanpa perubahan"` (25 chars) without checking `ACTIVITY_BUDGET`, which exceeds 255 characters with an act-as prefix in `activity-logger.ts:37-38`.
  fix: Check the length with `segment` and the first token (or `" tanpa perubahan"`) against `ACTIVITY_BUDGET` before mutating `rows[rows.length - 1]`, track whether any segment has been written to the current row separately from token count, and add boundary tests in `apps/api/src/test/warehouse/warehouse.supply.activity.test.ts` (asserting no line ends with a bare `; memasok` / `; dipasok dari`, every line stays within `ACTIVITY_BUDGET`, and empty-`from` + overflowing-`to` preserves `dipasok dari tanpa perubahan`).

- id: SB1-F3
  severity: low
  rule: D10, S22
  path: apps/api/src/modules/application/warehouse/warehouse.service.ts:302-329
  evidence: `docs/modules/warehouse/supply/flow.md:37-38` specifies that an update with no relation field, no role change, and no removed type keeps the single-row lock order. `applyWarehouseUpdate` unconditionally calls `supplyLinksOf(tx, existing.id)` twice (lines 303 and 324) even on plain metadata updates like `{ name: "WH-SUP-A2" }`, adding two unused queries per edit and rejecting plain `name`/`address` updates with 409 when a Warehouse has >1000 relations (`warehouse.supply.service.test.ts:291`).
  fix: Guard `supplyLinksOf` (before and after the lock) behind `const checksSupply = fromSlugs !== undefined || toSlugs !== undefined || data.stock_role !== undefined || data.type !== undefined`, locking only `existing.id` when `checksSupply` is false. Update the F3 test in `warehouse.supply.service.test.ts:282-293` to trigger the 409 cap on a relation/role/type update while asserting a plain `name` update still succeeds.

- id: SB1-F4
  severity: low
  rule: T01, T07
  path: apps/api/src/test/warehouse/warehouse.supply.service.test.ts:281-294
  evidence: Two behaviors lack direct backend test coverage: (1) the `SupplyLockSetStale` rollback-and-retry path (`warehouse.service.ts:329, 435-438`) is never exercised because both race tests (AB5, AB6) already have the full partner set in `unlockedLinks` before locking; (2) supply BR7 (independence of `warehouse_supplies` and `outlet_warehouses`, `supply/README.md:93`, plan N7 `BR7 -> T7, T15`) has no backend test verifying that modifying or clearing `supplies_to_warehouse_slugs` keeps existing `outlet_warehouses` rows and `detail().outlets` intact.
  fix: Add a held-lock test in `warehouse.supply.service.test.ts` where a type-narrowing update on B starts with no links, waits on B while another transaction inserts `(B, A)`, triggers `SupplyLockSetStale`, retries with `{A, B}` locked, and returns `409 WAREHOUSE_HAS_SUPPLY`; add a BR7 test seeding both an outlet supply and a warehouse supply on A, clearing `supplies_to_warehouse_slugs: []`, and asserting `detail(a.slug).outlets` is unchanged.

- id: SB1-F5
  severity: low
  rule: G09, G11
  path: apps/api/src/modules/application/warehouse/warehouse.service.ts:284-411
  evidence: `applyWarehouseUpdate` is 128 lines long with 5 positional parameters and takes a boolean behavior switch (`lockAllPartners: boolean`, line 289, called with `attempt > 1` at line 431); its inner helper `needed` also takes `allPartners: boolean` (line 304). G09 forbids boolean behavior flags and G11 recommends functions <= 50 lines and <= 4 positional parameters.
  fix: Replace the boolean flags with a small options object or string-literal union (`lockScope: "changed-sides" | "all-partners"`) and extract the lock-set acquisition and BR2/BR6/BR8 validation helpers into focused module-private functions.

Coverage:
- Plan: `docs/plans/2026-11-22-warehouse-transfer-scope-supply.md`
- Diff: `/private/tmp/warehouse-transfer/s2/code-be-r1/delta.diff`
- Module docs: `docs/modules/warehouse/supply/{README,data,api,flow}.md`, `docs/modules/warehouse/transfer/{README,api,flow,data}.md`
- Security record: `docs/reviews/2026-11-22-warehouse-transfer-scope-supply-be-security.md`
- Rules: `.agents/skills/backend-dev-flow/references/rules.md`, `.agents/skills/backend-dev-flow/references/rules/typescript-code.md`, `apps/api/scripts/check-conventions.ts`
- Full source & migrations at `585228eef` (`transaction` worktree): `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261122150100_stock_transfers/migration.sql`, `apps/api/prisma/migrations/20261122150500_warehouse_supplies_resolution_fk/migration.sql`, `apps/api/src/modules/application/warehouse/warehouse.{service,controller,route,schema,shared}.ts`, `apps/api/src/modules/application/warehouse/transfer/transfer.{service,controller,route}.ts`, `apps/api/src/modules/application/warehouse/transfer/internal/transfer.shared.ts`, `apps/api/src/modules/application/warehouse/transfer/policy/policy.route.ts`, `apps/api/src/modules/application/warehouse/transfer/carry/carry.service.ts`, `apps/api/src/modules/application/warehouse/transfer/carry/queue/carry.{queue,worker}.ts`, `apps/api/src/lib/stock-ledger.ts`, `apps/api/src/lib/activity-logger.ts`, `packages/shared/src/warehouse/warehouse.schema.ts`, `packages/shared/src/warehouse/transfer/transfer.schema.ts`, `packages/shared/src/rbac/{permission-dependencies,warehouse-access}.ts`
- Full test files at `585228eef`: `apps/api/src/test/migration/warehouse-transfer-scope-supply.migration.test.ts`, `apps/api/src/test/warehouse/warehouse.{service,routes}.test.ts`, `apps/api/src/test/warehouse/warehouse.supply.{service,routes,activity}.test.ts`, `apps/api/src/test/warehouse/transfer/transfer.{draft.service,route-check.service,routes,scope.routes,scope.service,carry.service,carry.worker}.test.ts`, `apps/api/src/test/fixtures/{transfer,transfer-api,race}.ts`, plus the shared test diffs in `packages/shared/src/warehouse/` and `packages/shared/src/rbac/`

Limitations:
- Read-only review with no shell access: did not run `bun test`, `tsc`, `check:conventions`, `check:arch`, `check:parity`, `check:security`, or `prisma migrate status`.
- `/private/tmp/warehouse-transfer/s2/code-be-r1/delta.diff` predated the F4 fix commit present in the `transaction` worktree (`585228eef`: `supplyActivityLines` in `warehouse.shared.ts`, `warehouse.controller.ts:36`, `warehouse.supply.activity.test.ts`, and the F4 row in `docs/reviews/2026-11-22-warehouse-transfer-scope-supply-be-security.md`); those files were read directly from the `transaction` worktree at `585228eef`.
- Did not read unchanged `transfer.posting.service.test.ts` or `transfer.cross-module.test.ts` in full (only their absence from `delta.diff` was noted; fixture updates in `transfer.ts` supply their default scope and routes).
