# CODE review r4 — warehouse-transfer, whole branch

- Reviewed commit: `548823d8a` (the merge of origin/main `2bf608bca`, PR #391 warehouse access scope; input: `git show --remerge-diff`, the hand resolution compared with the automatic merge). Verdict: REVISE. 2 medium (B4-F1, B4-F2), 1 low (B4-F3). All accepted; fixed by the be owner (claude:sonnet) in `c60145d52`.
- Reviewer: `agy:gemini-4-neon-high` (AGY 1.5.12, `--mode plan --sandbox`).
- Same session: the final verify on `548823d8a` showed a failing shared test (`permissions.test.ts`, "the five legacy warehouse keys": main added `warehouse:stock:read`), fixed in the same commit. The arch test AC28 timed out at 60 s under load and passed 33/33 on an idle machine (127 s).

## Reply

Verdict: REVISE
Summary: [Certain] The textual merge resolutions in `warehouse.{service,route,controller}.ts`, RBAC shared helpers, `permission-scopes.ts`, `sidebar.config.ts`, `detail.tsx`, and the tests preserve every guard and test of both branches, and a Role save from the "Gudang" panel never drops `warehouse:transfer:*` keys. However, merging PR #391 introduced three new `warehouses` readers/validators that do not exclude the hidden `IN_TRANSIT` system Warehouse (`dalam-perjalanan`), causing it to appear in the Role permission editor, pass Role save validation, and answer 422 instead of 404 on `GET /api/app/warehouse/dalam-perjalanan/stock`.

Findings:
- id: B4-F1
  severity: medium
  rule: S05
  path: apps/api/src/modules/application/rbac/permission/permission.service.ts:21-27, apps/api/src/modules/application/rbac/role/role.service.ts:178-187
  evidence: |
    PR #391 added two `warehouses` queries that filter only `deleted_at IS NULL` without excluding `stock_role = 'IN_TRANSIT'` (ADR 0009 decision 4 and consequences: every list/reader of `warehouses` must exclude the system Warehouse):
    1. `permission.service.ts:22-27` (`listWarehouseItems`) runs `prisma.warehouse.findMany({ where: { deleted_at: null }, ... })`, so `GET /api/app/rbac/permissions` returns `{ key: "warehouse:read:dalam-perjalanan", description: "Lihat gudang Dalam Perjalanan", ... }`, and `WarehouseAccessPanel` (`warehouse-access-panel.tsx:40`) offers the hidden system Warehouse under "Gudang tertentu".
    2. `role.service.ts:180-181` (`assertWarehouseKeysActive`) runs `SELECT slug FROM warehouses WHERE slug = ANY(${slugs}::text[]) AND deleted_at IS NULL ORDER BY id FOR SHARE`, so `PUT /api/app/rbac/roles/:id/permissions` accepts and persists `warehouse:read:dalam-perjalanan` onto a Role. A user with that key gets the "Daftar Gudang" sidebar entry (`orScoped: WAREHOUSE_READ_BASE`) opening an empty list and 404 on `GET /api/app/warehouse/dalam-perjalanan`.
  fix: Add `stock_role: { not: "IN_TRANSIT" }` to `permission.service.ts:23` and `AND stock_role <> 'IN_TRANSIT'` to `role.service.ts:181`. Add route tests in `apps/api/src/test/rbac/permission.route.test.ts` (asserting `warehouse:read:dalam-perjalanan` is omitted) and `apps/api/src/test/rbac/role.route.test.ts` (asserting saving `warehouse:read:dalam-perjalanan` returns 422), and add both files to `docs/modules/warehouse/transfer/flow.md` → "Affected readers and writers of the system Warehouse".

- id: B4-F2
  severity: medium
  rule: S05, E01
  path: apps/api/src/modules/application/warehouse/stock/stock.service.ts:69-79
  evidence: |
    `stock.service.ts:69-72` looks up the Warehouse with `where: { AND: [scopedSlugWhere(slug, scope), { deleted_at: null }] }` and does not apply `NOT_SYSTEM_WAREHOUSE` (`stock_role: { not: "IN_TRANSIT" }`). Because `dalam-perjalanan` has `deleted_at: null` and `type: []`, `GET /api/app/warehouse/dalam-perjalanan/stock` (for an actor with `warehouse:read` + `warehouse:stock:read`, or a system user) finds the row and falls into lines 75–79, returning 422 `VALIDATION_ERROR` ("Tipe item tidak sesuai dengan tipe gudang") instead of 404 `NOT_FOUND` ("Gudang tidak ditemukan"), breaking ADR 0009 decision 4 and diverging from `warehouse.service.ts:206,243,308,346`.
  fix: Export `NOT_SYSTEM_WAREHOUSE` from `apps/api/src/modules/application/warehouse/warehouse.shared.ts` (or inline `{ stock_role: { not: "IN_TRANSIT" } }`) and include it in `stock.service.ts:70` (`where: { AND: [scopedSlugWhere(slug, scope), { deleted_at: null }, NOT_SYSTEM_WAREHOUSE] }`). Add a test in `apps/api/src/test/warehouse/stock/stock.routes.test.ts` asserting `GET /api/app/warehouse/dalam-perjalanan/stock` returns 404, and record `warehouse/stock/stock.service.ts` in `docs/modules/warehouse/transfer/flow.md` → "Affected readers and writers of the system Warehouse".

- id: B4-F3
  severity: low
  rule: -
  path: docs/modules/warehouse/transfer/flow.md:97,142,155; docs/modules/warehouse/transfer/api.md:46
  evidence: |
    The merge shifted line numbers in `apps/api/src/modules/application/warehouse/warehouse.service.ts`, leaving stale line citations in the transfer module docs:
    - `flow.md:97` cites `warehouse.service.ts:244, :304` (now `:250` and `:326`, plus `:366-368` for `clean`).
    - `flow.md:142` and `api.md:46` cite `warehouse.service.ts:155-166` (now `:158-169`).
    - `flow.md:155` cites `warehouse.service.ts:170 list, :200 detail, :232 update, :285 soft delete, :319 restore, :335 clean` (now `:173, :205, :237, :307, :345, :361`).
  fix: Refresh the `warehouse.service.ts` line citations in `flow.md:97,142,155` and `api.md:46` alongside the B4-F1/B4-F2 updates.

Coverage:
- `/private/tmp/warehouse-transfer/code-branch-r4/a/remerge.diff` (lines 1–598, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/warehouse.service.ts` (lines 1–413, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/warehouse.route.ts` (lines 1–73, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/warehouse.controller.ts` (lines 1–60, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/warehouse.shared.ts` (lines 1–26, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/stock/stock.route.ts` (lines 1–24, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/stock/stock.service.ts` (lines 1–150, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/transfer/transfer.route.ts` (lines 1–73, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/transfer/transfer.service.ts` (lines 580–678)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/rbac/role/role.service.ts` (lines 1–248, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/rbac/permission/permission.service.ts` (lines 1–96, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/lib/rbac/role-assignment.ts` (lines 1–134, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/packages/shared/src/rbac/permissions.ts` (lines 1–259, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/packages/shared/src/rbac/permission-levels.ts` (lines 1–207, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/packages/shared/src/rbac/permission-dependencies.ts` (lines 1–224, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/packages/shared/src/rbac/warehouse-access.ts` (lines 1–97, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/packages/shared/src/rbac/scoped-keys.ts` (lines 1–64, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/rbac/permission/permission-scopes.ts` (lines 1–133, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/rbac/role/permission-selection.ts` (lines 1–207, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/rbac/role/use.permission-editor.ts` (lines 1–244, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/rbac/role/components/permission-scope-panel.tsx` (lines 1–89, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/rbac/role/components/warehouse-access-panel.tsx` (lines 1–159, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/rbac/role/components/permissions-dialog.tsx` (lines 1–205, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/rbac/role/components/permission-navigation.tsx` (lines 1–27, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/components/layout/sidebar.config.ts` (lines 1–300, 600–811)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/components/layout/use.navigation.ts` (lines 1–32, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/app/(application)/warehouse/index.tsx` (lines 1–17, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/app/(application)/warehouse/$slug/index.tsx` (lines 1–66, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/components/detail.tsx` (lines 1–262, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/stock/components/stock-section.tsx` (lines 1–100)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/transfer/components/warehouse-transfer-section.tsx` (lines 1–87, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/test/warehouse/warehouse.routes.test.ts` (lines 1–365, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/test/warehouse/warehouse.service.test.ts` (lines 1–150, 301–614)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/test/warehouse/stock/stock.routes.test.ts` (lines 1–108, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/test/warehouse/stock/stock.service.test.ts` (lines 1–150)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/test/warehouse/transfer/transfer.draft.service.test.ts` (lines 250–315)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/test/rbac/permission.route.test.ts` (lines 1–214, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/test/rbac/role.route.test.ts` (lines 1–300)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/test/warehouse/components/detail.test.tsx` (lines 1–246, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/test/layout/sidebar.permissions.test.ts` (lines 1–300, 600–746)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/test/rbac/permission-scopes.test.ts` (lines 1–213, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/test/rbac/permission-selection.test.ts` (lines 1–291, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/test/rbac/permissions-dialog.test.tsx` (lines 1–150)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/test/rbac/use.permission-editor.test.tsx` (lines 1–150)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/packages/shared/src/rbac/warehouse-access.test.ts` (lines 1–150)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/packages/shared/src/rbac/permission-dependencies.test.ts` (lines 1–150)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/modules/warehouse/transfer/{README.md (1–457, full), flow.md (1–158, full), api.md (1–92, full)}`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/modules/warehouse/access-scope/README.md` (lines 1–300)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/architecture/{0009-in-transit-warehouse.md (1–78, full), README.md (1–21, full)}`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/lessons/{README.md (225–255), L222-apply-placement-answer-everywhere.md, L223-new-stock-location-month-row.md, L224-idempotency-record-per-action.md, L225-worker-evidence-checker-format.md}`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/modules/README.md` (lines 1–40, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/prd/README.md` (lines 60–100)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/plans/{2026-11-20-warehouse-access-scope.md (1–150), 2026-11-21-warehouse-transfer.md (151–243)}`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/reviews/2026-11-22-warehouse-transfer-code-branch-r3.md` (lines 1–57, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/.agents/skills/{backend-dev-flow/references/rules.md (1–150), frontend-dev-flow/references/rules.md (1–142, full), module-documentation/SKILL.md (1–150)}`

Limitations:
- Read-only review under the NO-SHELL RULE: could not run `bun test`, Vitest, `tsc`, `check:conventions`, `check:parity`, `check:security`, or `git`; verification is by static inspection of `remerge.diff` and the files at commit `548823d8a` in `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction`.
- Known release-1 gap accepted by user decision (BR20, documented in `docs/modules/warehouse/transfer/README.md` → `SOP decisions` S05 and `Open questions`, and `docs/architecture/0009-in-transit-warehouse.md`): the transfer routes do not apply the per-Warehouse read scope (`warehouse:read:<slug>`), gating only on `warehouse:transfer:*` permission keys. Not reported as a finding.
