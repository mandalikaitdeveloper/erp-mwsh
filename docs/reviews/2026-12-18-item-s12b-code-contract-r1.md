# Item S12b — CODE review contract (T26) r1

Reviewed SHA: 6df4d2ea7 · agy (Gemini) effort high, plan mode, read-only checkout (Codex quota exhausted; user chose another reviewer) · diff 5e161c903..6df4d2ea7 in 2 slices · Verdict: REVISE

## Slice a

Verdict: REVISE
Summary: Core RBAC removal, dependency/level consistency, live-key retention (`inventory:issuance-channel:manage`), deleted-file import cleanup, and all three worker decisions (dropping `inventory:rm:read` from PO write prerequisites/draft bundle, removing transitional `PERMISSIONS.*` legacy negative tests, and keeping raw legacy strings in `channel.routes.test.ts:77`) are sound and widen no permissions. However, a dead `forecast-recipe` scope remains in production web code, PO draft component tests still seed the removed `"inventory:rm:read"` key, and several non-negative test fixtures in `packages/shared` and `apps/web` still reference removed legacy keys.

Findings:
- id: F1
  severity: medium
  rule: BR15
  path: apps/web/src/features/rbac/permission/permission-scopes.ts:48
  evidence: `SCOPE_DEFINITIONS` still defines `{ id: "forecast-recipe", module: "forecast", family: "recipe", label: "Forecast — Recipe", breadcrumb: ["Forecast", "Recipe"], prefixes: ["forecast:recipe:"] }` after `forecast:recipe:read` and `forecast:recipe:write` were removed from `packages/shared/src/rbac/permissions.ts`.
  fix: Delete the `forecast-recipe` scope entry at `apps/web/src/features/rbac/permission/permission-scopes.ts:48`.
- id: F2
  severity: medium
  rule: BR15
  path: apps/web/src/test/purchase/po/components/po-list-page.test.tsx:94
  evidence: PO draft UI tests still grant the removed `"inventory:rm:read"` string in `heldPermissions` / `WRITE_KEYS`: `apps/web/src/test/purchase/po/components/po-list-page.test.tsx:94` (T26 removed `PERMISSIONS.inventory.rmRead` at line 260 of the same file but missed line 94), `apps/web/src/test/purchase/po/components/po-detail.test.tsx:808,857,1015`, and `apps/web/src/test/purchase/po/components/po-detail.financials-flow.test.tsx:58`. Keeping the removed key in draft test fixtures leaves removed-key references in `apps/web` and obscures proof that draft actions work with the reduced S12b draft bundle.
  fix: Remove `"inventory:rm:read"` from the permission arrays at `po-list-page.test.tsx:94`, `po-detail.test.tsx:808,857,1015`, and `po-detail.financials-flow.test.tsx:58`.
- id: F3
  severity: low
  rule: BR15
  path: packages/shared/src/auth/auth.schema.test.ts:12
  evidence: Non-negative test fixtures in `packages/shared` still embed removed legacy permission strings: `packages/shared/src/auth/auth.schema.test.ts:12` (`"inventory:rm-issuance:read"`) and `packages/shared/src/rbac/role/role.schema.test.ts:35` (`"inventory:fg:read"`).
  fix: Replace `"inventory:rm-issuance:read"` with `"item:rm-issuance:read"` at `packages/shared/src/auth/auth.schema.test.ts:12` and `"inventory:fg:read"` with `"item:fg:read"` at `packages/shared/src/rbac/role/role.schema.test.ts:35`.
- id: F4
  severity: low
  rule: BR15
  path: apps/web/src/test/rbac/permissions-dialog.test.tsx:82
  evidence: Non-negative web test fixtures still reference removed legacy permission strings: `apps/web/src/test/rbac/permissions-dialog.test.tsx:82` (`{ key: "inventory:rm:read", ... }` left in `warehouseCatalog` from the old PO write bundle), `apps/web/src/test/rbac/role.service.test.ts:23,33,51,54` (`"inventory:fg:read"`, `"inventory:rm:read"`), `apps/web/src/test/rbac/use.rbac.test.tsx:175,178,179` (`"inventory:fg:read"`), `apps/web/src/test/rbac/rbac-access.test.ts:51` (`"inventory:fg:read"`), `apps/web/src/test/auth/auth.schema.test.ts:9` (`"inventory:rm-issuance:read"`), `apps/web/src/test/auth/auth.shell.test.ts:259,264` (`"inventory:rm-issuance:read"`), and `apps/web/src/test/lib/api.test.ts:132` (`"Permission required: inventory:fg:read"`).
  fix: Remove the stale `{ key: "inventory:rm:read", ... }` entry from `warehouseCatalog` at `permissions-dialog.test.tsx:82` and replace the remaining legacy strings with their live `item:*` equivalents (`"item:fg:read"`, `"item:rm:read"`, `"item:rm-issuance:read"`).
- id: F5
  severity: low
  rule: -
  path: scripts/check-security-quality.ts:34
  evidence: `GLOBAL_LOOKUP_READ_ROUTES` still lists the deleted legacy routes `apps/api/src/modules/application/master/fg-category/fg-category.route.ts` (line 34) and `apps/api/src/modules/application/master/rm-category/rm-category.route.ts` (line 35).
  fix: Remove lines 34–35 from `GLOBAL_LOOKUP_READ_ROUTES` in `scripts/check-security-quality.ts`.
- id: F6
  severity: low
  rule: -
  path: apps/web/src/test/layout/sidebar.permissions.test.ts:279
  evidence: After dropping `PERMISSIONS.forecastRecipe.read`, `const both = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.production.recipeRead]))` at line 279 and the assertion at line 280 duplicate `reader` at lines 277–278 identically.
  fix: Remove the redundant `both` variable and duplicate assertion at lines 279–280, and check `itemsOf(reader, "Resep (BOM) (Lama)")` directly on `reader`.

Coverage: Read `docs/plans/2026-12-18-item-s12b-removal.md`, `docs/modules/item/release/README.md` (BR14, BR15, AC24), `docs/architecture/0031-item-release-migration.md` (29-key map), all 6 diff chunks (`d-part-000` through `d-part-005`) in order, `deleted.txt` (44 deleted files), `packages/shared/src/rbac/{permissions,permission-dependencies,permission-levels,purchase-capabilities,satellite}.ts` and their test suites, `apps/api/src/modules/application/purchase/po/item-options/{item-options.route,item-options.service}.ts`, `apps/api/src/modules/application/item/issuance/channel/channel.route.ts`, `apps/api/src/test/item/issuance/channel/channel.routes.test.ts`, `apps/api/src/modules/application/rbac/role/role.service.ts`, `apps/web/src/features/rbac/permission/{permission-scopes,use.permission}.ts`, `apps/web/src/features/purchase/po/po-capability-guard.tsx`, and `apps/api/prisma/seed.ts`. Searched `apps/`, `packages/`, `scripts/`, and `apps/api/prisma/seed*` for all 44 deleted file imports and all 29 removed permission keys. Confirmed `inventory:issuance-channel:manage` is preserved, all 29 ADR 0031 legacy keys are absent from `permissions.ts` / `permission-dependencies.ts` / `permission-levels.ts` / `purchase-capabilities.ts` / `prisma/seed*`, no live key depends on a removed key, PO item-options is gated by PO category read keys only, and web channel/PO gating matches backend `requirePerm` / `requireAnyPerm`.
Limitations: Did not run tests, typecheck, or git commands (read-only review without git). Reviewed slice a (`d-part-000`–`d-part-005`); diff chunks beyond `d-part-005` (e.g., remaining hunks of `permission-selection.test.ts` and direct diff hunks of `packages/shared/src/rbac/`) were verified via current file contents on disk rather than diff hunks. Historical migration files under `apps/api/prisma/migrations/`, migration tests under `apps/api/src/test/migration/`, and legacy docs under `apps/api/docs/` were excluded from removed-key failure checks.


## Slice b

Verdict: REVISE
Summary: The 29 legacy keys in `@erp/shared/src/rbac/` are removed accurately against ADR 0031, `inventory:issuance-channel:manage` stays intact, prerequisites/levels remain type-checked and consistent, and dropping `inventory:rm:read` from PO draft capabilities plus keeping the negative check in `channel.routes.test.ts:74-81` are both sound [Certain]. However, a dead `forecast-recipe` scope remains in `permission-scopes.ts:48`, and removed legacy keys still appear in PO/RBAC/auth/shared test fixtures [Certain].

Findings:
- id: F1
  severity: medium
  rule: BR15
  path: apps/web/src/features/rbac/permission/permission-scopes.ts:48
  evidence: `SCOPE_DEFINITIONS` still contains `{ id: "forecast-recipe", module: "forecast", family: "recipe", label: "Forecast — Recipe", breadcrumb: ["Forecast", "Recipe"], prefixes: ["forecast:recipe:"] }`, although `forecast:recipe:read` and `forecast:recipe:write` were removed from `CATALOG` in `packages/shared/src/rbac/permissions.ts:89-92`. No live key matches this prefix, so the scope is dead code and classifies removed `forecast:recipe:*` strings into `"forecast-recipe"` instead of `"unknown"`.
  fix: Remove line 48 from `SCOPE_DEFINITIONS` in `apps/web/src/features/rbac/permission/permission-scopes.ts` and assert `classifyPermission(permission("forecast:recipe:read")).id === "unknown"` in `apps/web/src/test/rbac/permission-scopes.test.ts`.
- id: F2
  severity: medium
  rule: BR15
  path: apps/web/src/test/purchase/po/components/po-list-page.test.tsx:94
  evidence: PO draft permission fixtures still grant the removed `"inventory:rm:read"` key at `apps/web/src/test/purchase/po/components/po-list-page.test.tsx:94`, `apps/web/src/test/purchase/po/components/po-detail.test.tsx:808`, `:857`, `:1015`, and `apps/web/src/test/purchase/po/components/po-detail.financials-flow.test.tsx:58`. Leaving `"inventory:rm:read"` in the draft permission arrays retains references to a removed key and would hide any regression that re-adds it to `purchaseCapabilityPermissions`.
  fix: Remove `"inventory:rm:read"` from the permission sets at all five locations so the tests exercise the updated 4-key draft bundle (`purchase:po:local:read`, `purchase:po:local:write`, `supplier:read`, `master:charge_category:read`).
- id: F3
  severity: medium
  rule: BR15
  path: apps/web/src/test/rbac/permissions-dialog.test.tsx:82
  evidence: `warehouseCatalog` still declares `{ key: "inventory:rm:read", description: "Lihat RM", module: "inventory" }`. Because `inventory:rm:read` is removed from both `CATALOG` and `SCOPE_DEFINITIONS`, the test dialog fixture carries a dead legacy key that falls through to `"Lainnya"`.
  fix: Remove `{ key: "inventory:rm:read", ... }` from `warehouseCatalog` at `apps/web/src/test/rbac/permissions-dialog.test.tsx:82` (or replace it with a live key if a test expects a non-warehouse item).
- id: F4
  severity: low
  rule: BR15
  path: packages/shared/src/auth/auth.schema.test.ts:12
  evidence: Generic unit test fixtures outside migrations and deliberate negative tests still reference removed legacy keys as sample permission strings: `packages/shared/src/auth/auth.schema.test.ts:12` (`"inventory:rm-issuance:read"`), `packages/shared/src/rbac/role/role.schema.test.ts:35` (`"inventory:fg:read"`), `apps/web/src/test/auth/auth.schema.test.ts:9` (`"inventory:rm-issuance:read"`), `apps/web/src/test/auth/auth.shell.test.ts:259` and `:264` (`"inventory:rm-issuance:read"`), `apps/web/src/test/rbac/rbac-access.test.ts:51` (`"inventory:fg:read"`), `apps/web/src/test/rbac/role.service.test.ts:23`, `:33`, `:51`, `:54` (`"inventory:fg:read"`, `"inventory:rm:read"`), `apps/web/src/test/rbac/use.rbac.test.tsx:175`, `:178`, `:179` (`"inventory:fg:read"`), and `apps/web/src/test/lib/api.test.ts:132` (`"Permission required: inventory:fg:read"`).
  fix: Replace these sample fixture strings with live keys (`item:rm-issuance:read`, `item:fg:read`, `item:rm:read`) so no removed key remains outside historical migrations, migration tests, legacy docs, and deliberate negative tests.
- id: F5
  severity: low
  rule: -
  path: packages/shared/src/rbac/permissions.test.ts:45
  evidence: `permissions.test.ts` adds negative removal checks for `forecast:recipe:read`/`write` (`:213-214`) and for every earlier key removal (`purchase:po:read` at `:69-83`, `outlet:stock:read` at `:316-320`, `qc:handover:*` at `:357-358`, `qc:sampling-standard:manage` at `:395-399`, `sso:`/`drp:` at `:461-475`), but has no assertion in `packages/shared` verifying that `inventory:issuance-channel:manage` is the sole `inventory:` key in `getAllPermissionKeys()` or that the 27 removed `inventory:*` keys return `false` from `isValidPermissionKey(...)` (that check only exists in `apps/web/src/test/rbac/permission-scopes.test.ts:20-24`).
  fix: Add a test in `packages/shared/src/rbac/permissions.test.ts` asserting `getAllPermissionKeys().filter((k) => k.startsWith("inventory:"))` equals `["inventory:issuance-channel:manage"]` and `isValidPermissionKey` returns `false` for representative removed `inventory:*` keys.

Coverage: Read `docs/plans/2026-12-18-item-s12b-removal.md`, `docs/modules/item/release/README.md`, `docs/architecture/0031-item-release-migration.md`, all slice b diff chunks (`d-part-006` through `d-part-010`) in order, and all core RBAC files in `packages/shared/src/rbac/` (`permissions.ts`, `permission-levels.ts`, `permission-dependencies.ts`, `purchase-capabilities.ts`, `warehouse-access.ts`, `warehouse-roles.ts`, `satellite.ts`, `scoped-keys.ts`, and their tests). Verified the 29 removed keys match ADR 0031 Key map and T6 migration SQL 1-to-1 with no live key removed (`inventory:issuance-channel:manage` and `warehouse:stock:read` kept). Verified `PERMISSION_PREREQUISITES` and `PERMISSION_LEVELS` `satisfies` invariants have no dangling dependency on any removed key. Verified worker decisions: (1) dropping `inventory:rm:read` from `purchase:po:*:write` prerequisites and `purchaseCapabilityPermissions` matches backend `apps/api/src/modules/application/purchase/po/item-options/item-options.route.ts:13` and `item-options.service.ts:32` (gated by PO category read keys only; no widening); (2) removing `inventory:rm-issuance:*` positive-pinning blocks in `use.permission-editor.test.tsx:125-129, 696-757` is covered by `isRmIssuanceKey` negative assertions in `permission-selection.test.ts:2-4` and API `role.service.ts:189`; (3) keeping `["inventory:fg-issuance:read", "inventory:rm-issuance:read"]` in `apps/api/src/test/item/issuance/channel/channel.routes.test.ts:74-81` is a deliberate 403 regression test matching `apps/api/src/modules/application/item/issuance/channel/channel.route.ts:17-50` and web `channel-route-guards.ts:9` / `sidebar.config.ts:437,459`. Grepped all of `apps/`, `packages/`, `apps/api/prisma/` (excluding `migrations/`), and `scripts/` for removed keys and deleted `@erp/shared/{inventory,master/fg-category,master/rm-category}` imports.
Limitations: Did not read slice a diff chunks (`d-part-001` through `d-part-005`), so any legacy-key negative tests removed in slice a API/shared files were not inspected line-by-line (only current workspace files were grepped). Did not execute `git`, `bun test`, `tsc`, or `scripts/check-parity.ts` in this read-only review.


## Dispositions

All findings accepted (a-F1..F6, b-F1..F5; duplicates merged). Worker decisions judged sound by both slices.
