# CODE review fe r1 — warehouse transfer scope and supply

- Reviewed commit: `a726820c2` (feature/warehouse-transfer-fe). Verdict: REVISE. 3 high, 6 medium, 3 low. All accepted; fix dispatched to the fe owner.
- Reviewer: `agy:gemini-4-neon-high` (AGY 1.5.12, `--mode plan --sandbox`). Author: `codex:gpt-6-luna`.

## Reply

Verdict: REVISE
Summary: Commit `a726820c2` has 3 high, 6 medium, and 3 low findings across Warehouse supply, the Role editor step-1 lock, transfer form/list/detail behavior, and T26 load-error handling. The highest-impact issues are an unguarded `WarehouseSupplySection` on `QC_INCOMING`/trashed Warehouses, direct service fetching in `useEffect` inside `WarehouseSupplyDialog` (`FA04`/`FA06`/`FT05`), and a broken step-1 lock in `PermissionsDialog` when "Gudang tertentu" has no Warehouses selected yet.

Findings:
- id: SF1-F1
  severity: high
  rule: FU04, FU10
  path: apps/web/src/features/warehouse/components/warehouse-supply-section.tsx:15-43
  evidence: `WarehouseSupplySection` renders unconditionally (mounted at `apps/web/src/features/warehouse/components/detail.tsx:254`) with no check on `warehouse.stock_role === "STANDARD"` or `warehouse.deleted_at == null`. `docs/modules/warehouse/supply/ui.md:47-48` states: "It shows only for a Warehouse with the `STANDARD` stock role that is not in the trash" (compare `warehouse-transfer-section.tsx:21`). A `QC_INCOMING` or trashed Warehouse displays the card and enabled "Ubah" buttons.
  fix: Return `null` at the top of `WarehouseSupplySection` when `warehouse.stock_role !== "STANDARD" || warehouse.deleted_at != null`, and add tests in `detail.test.tsx` and `warehouse-supply-section.test.tsx` asserting the card is hidden for `QC_INCOMING` and trashed Warehouses.

- id: SF1-F2
  severity: high
  rule: FA04, FA06, FT05, FQ03
  path: apps/web/src/features/warehouse/components/warehouse-supply-dialog.tsx:15,34-42
  evidence: `WarehouseSupplyDialog` imports `* as warehouseService from "../warehouse.service"` directly and fetches options inside `useEffect` (`void warehouseService.list({ stock_role: "STANDARD", take: 500 }).then((result) => setOptions(result.items))`) into local `useState`. This bypasses `warehouse.queries.ts` and TanStack Query (`FA04`, `FA06`), fetches server data in `useEffect` without cancellation (`FT05`), omits `isLoading` on `MultiSelectForm`, and forces `warehouse-supply-dialog.test.tsx:12` to mock `warehouse.service` directly instead of the hook layer (`FQ03`).
  fix: Add a `supplyOptions` entry to `warehouseQueries` (`warehouse.queries.ts`), expose a `skipToken`-gated read hook in `use.warehouse.ts` (`open ? queryFn : skipToken`), consume it in `WarehouseSupplyDialog`, and mock the feature hook in `warehouse-supply-dialog.test.tsx`.

- id: SF1-F3
  severity: high
  rule: FS01, FU10
  path: apps/web/src/features/rbac/role/components/permissions-dialog.tsx:132-133
  evidence: `PermissionsDialog` passes `blockNewSelection={editor.warehouseChoice.scope === "none"}`. When an admin selects "Gudang tertentu" in the Gudang panel without choosing any Warehouse yet, `editor.selected` has no Warehouse keys so `TransferAccessSteps` (`warehouseAccessChoiceOf(selected)`) shows `"Langkah 1 Akses Gudang: Belum diatur"` and the warning Alert, while `editor.warehouseChoice` falls back to `warehouseDraft` (`use.permission-editor.ts:102-107`) with `scope: "specific"` and `slugs: []`. `blockNewSelection` becomes `false`, leaving all transfer checkboxes, "Pilih semua", and levels enabled while Step 1 is `"Belum diatur"` (violating `transfer/ui.md:329,333`).
  fix: Compute `blockNewSelection` from `warehouseAccessChoiceOf(editor.selected).scope === "none"` (or `editor.warehouseChoice.scope === "none" || editor.warehouseIncomplete`), matching `TransferAccessSteps`, and add a regression test in `permissions-dialog.test.tsx`.

- id: SF1-F4
  severity: medium
  rule: FF06
  path: apps/web/src/features/warehouse/transfer/components/transfer-form.tsx:84-87
  evidence: `transfer-form.tsx:85-86` and `warehouse-supply-dialog.tsx:57-60` rely solely on `handleApiFormError` to map server 400 errors to fields. `handleApiFormError` (`apps/web/src/lib/utils/error.ts:83-85`) returns `false` unless `error.body.details` is an array. Backend `BadRequestError` (`apps/api/src/lib/errors.ts:19-23`, `error.handler.ts:27-37`) carries `{ code, message }` with no `details` array. Consequently, 400 `STOCK_TRANSFER_ROUTE_INVALID` lands on `root.server` instead of `destination_warehouse_slug` (`transfer/ui.md:362`), and 400 `WAREHOUSE_SUPPLY_INVALID` falls through to a toast instead of the supply field (`supply/ui.md:103`). Both UI tests (`transfer-form-screen.test.tsx:128`, `warehouse-supply-dialog.test.tsx:38`) mocked a `details` array that `BadRequestError` does not send.
  fix: In `transfer-form.tsx`, check `apiErrorCode(error) === "STOCK_TRANSFER_ROUTE_INVALID"` and call `form.setError("destination_warehouse_slug", { type: "server", message: error.message })`; in `warehouse-supply-dialog.tsx`, check `apiErrorCode(error) === "WAREHOUSE_SUPPLY_INVALID"` and call `form.setError(fieldName, { type: "server", message: error.message })`. Update both tests to mock the real `{ code, message }` body without `details`.

- id: SF1-F5
  severity: medium
  rule: FU04, FU10
  path: apps/web/src/features/warehouse/transfer/components/transfer-form.tsx:40,100-101
  evidence: Two defects on the `Gudang tujuan` picker: (1) When `source` is empty, `useTransferWarehouses(undefined)` uses `skipToken`, for which TanStack Query v5 keeps `isPending === true` (`fetchStatus === "idle"`). Passing `isLoading={destinationWarehouses.isPending}` renders a spinning loader on `Gudang tujuan` before any source is chosen, and while actively loading it shows `"Pilih gudang tujuan"` instead of `"Memuat..."` (`transfer/ui.md:409`). (2) In edit mode when a draft's saved destination is no longer in `destinationWarehouses.data` (AC53, `transfer/ui.md:364-365`), `options` omits `transfer.destination_warehouse`, so `SelectForm` (`select.tsx:79-80`) shows the placeholder instead of the saved destination name.
  fix: Use `const destinationLoading = Boolean(source) && destinationWarehouses.isPending` for `isLoading`, `disabled`, and `placeholder={destinationLoading ? "Memuat..." : "Pilih gudang tujuan"}`. In edit mode when `source === transfer?.source_warehouse.slug` and `transfer.destination_warehouse` is absent from `destinationWarehouses.data`, include `{ value: transfer.destination_warehouse.slug, label: transfer.destination_warehouse.name }` in `options` (matching the existing `savedOptions` pattern for `items`) and guard the empty-destination helper text against that saved fallback.

- id: SF1-F6
  severity: medium
  rule: FU04, FU10
  path: apps/web/src/features/warehouse/transfer/components/transfer-list.tsx:16-21,66
  evidence: `TransferList` always renders `"Belum ada transfer stok. Buat transfer dari halaman Detail Gudang atau tombol Buat Transfer Stok."` when `total === 0` with no filters/search. It never checks whether the actor has Warehouse read access to show the AC48 empty message `"Belum ada transfer stok di gudang yang dapat Anda akses."` (`transfer/ui.md:385`, plan T16), and `transfer-list.test.tsx` has no AC48 test.
  fix: Compute `warehouseScopeOf(permissions.perms, permissions.isSuperAdmin)` in `TransferList`; when `!scope.all && scope.slugs.length === 0`, return `"Belum ada transfer stok di gudang yang dapat Anda akses."` from `emptyMessage` and add a test in `transfer-list.test.tsx`.

- id: SF1-F7
  severity: medium
  rule: FU04, DS-W03
  path: apps/web/src/app/(application)/warehouse/transfer/index.tsx:9-16
  evidence: All six transfer route files (`index.tsx`, `new.tsx`, `$slug/index.tsx`, `$slug/edit.tsx`, `$slug/prepare.tsx`, `$slug/receive.tsx`) call `context.queryClient.query(...)` in `loader` with no route `errorComponent`. When the API is stopped during navigation (QA Q7 / BB41), the loader rejects with `TypeError: Failed to fetch` before the page component mounts, and TanStack Router renders `defaultErrorComponent` (`apps/web/src/router.tsx:41` → `apps/web/src/components/route-error.tsx:17,38`), which outputs the raw `"Failed to fetch"` string instead of `"Data transfer stok gagal dimuat. Periksa koneksi, lalu coba lagi."` (`transfer/ui.md:427`).
  fix: Add a feature-local transfer route error component (preserving 403 `"Akses Ditolak"` / 404 not-found handling, and rendering `<Alert variant="destructive">` with `"Data transfer stok gagal dimuat. Periksa koneksi, lalu coba lagi."` and `"Coba Lagi"` for network/load failures) and attach it as `errorComponent` on the six transfer routes (plus a test in `transfer.routes.test.ts`).

- id: SF1-F8
  severity: medium
  rule: FF01, FF02, FF03, FU04, FU10, DS-W03
  path: apps/web/src/features/warehouse/components/warehouse-supply-dialog.tsx:18,33,56-85
  evidence: `WarehouseSupplyDialog` deviates from `FF01`/`FF02` and `docs/modules/warehouse/supply/ui.md`: (1) uses a local `type FormValues = { warehouse_slugs: string[] }` with no `zodResolver` and no schema derived from `UpdateWarehouseSchema` (which enforces max 50 unique trimmed slugs); (2) omits helper text `"Hanya gudang STANDARD dengan tipe yang sama yang dapat dipilih."` (`supply/ui.md:84`); (3) omits loading `"Memuat..."` state and empty-options copy `"Tidak ada gudang lain yang dapat dipilih."` (`supply/ui.md:110-112`); (4) disables combobox search (`canSearching={false}` vs `supply/ui.md:17,76`); (5) does not invalidate/reload detail on 404 (`supply/ui.md:103`); (6) `use.warehouse.ts:75` always shows `"Gudang berhasil diperbarui"` instead of `"Gudang pemasok disimpan."` or `"Gudang yang dipasok disimpan."` (`supply/ui.md:113`, `DS-W03`).
  fix: Validate the dialog form with `zodResolver` derived from `UpdateWarehouseSchema.pick(...)`, render the helper text and loading/empty states from `supply/ui.md`, enable `canSearching`, pass `label` to `MultiSelectForm` instead of wrapping it in a raw `<label>`, invalidate warehouse detail on 404, and emit the direction-specific success toast without "berhasil".

- id: SF1-F9
  severity: medium
  rule: FU10
  path: apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx:82-83
  evidence: `TransferDetail` computes `sourceInScope` and `destinationInScope` inline with `permissions.has(PERMISSIONS.warehouse.read) || permissions.perms.includes(buildWarehouseReadKey(...))` instead of using the shared `warehouseScopeOf(permissions.perms, permissions.isSuperAdmin)` helper (`transfer/ui.md:376`, README A02). Furthermore, when an action returns 403 `STOCK_TRANSFER_SCOPE_FORBIDDEN` (after a Role change in another session), `useTransferAction` (`apps/web/src/features/warehouse/transfer/use.transfer.ts:126`) shows the error toast but never invalidates/reloads the transfer detail (`transfer/ui.md:373`, AC42).
  fix: Use `warehouseScopeOf(permissions.perms, permissions.isSuperAdmin)` from `@erp/shared/rbac/warehouse-access` in `TransferDetail`, and in `useTransferAction`'s `onError` invalidate `warehouseTransferKeys.all` (or the detail key) when `error.status === 403 && apiErrorCode(error) === "STOCK_TRANSFER_SCOPE_FORBIDDEN"`.

- id: SF1-F10
  severity: low
  rule: FU02, DS-C08
  path: apps/web/src/features/rbac/role/components/transfer-access-steps.tsx:33-35
  evidence: `<Alert variant="destructive" className="border-warning/25 bg-warning/10 text-warning">` applies `variant="destructive"`, which sets `*:data-[slot=alert-description]:text-destructive/90` in `apps/web/src/components/ui/alert.tsx:13`. The warning alert therefore renders destructive red text on an amber warning surface, mixing two semantic states on one element (`DS-C08`).
  fix: Use either `variant="default"` with `className="border-warning/25 bg-warning/10 text-warning *:data-[slot=alert-description]:text-warning"` for warning styling, or `variant="destructive"` without warning surface overrides to match the wireframe `@danger`.

- id: SF1-F11
  severity: low
  rule: FQ01, FQ02
  path: apps/web/src/test/rbac/transfer-access-steps.test.tsx:7-17
  evidence: `transfer-access-steps.test.tsx:16` asserts a static constant (`expect(PERMISSIONS.warehouse.read).toBe("warehouse:read")`) while omitting tests for `"Semua gudang"`, `"Gudang tertentu: <names>"`, and the AC51 Alert when transfer keys are held with no Warehouse access. Additionally, `apps/web/src/test/rbac/use.permission-editor.test.tsx` was not updated with the T14 editor hook tests (checkbox, bulk, level, `copyFrom`, and `warehouse:read:<slug>` meeting the prerequisite).
  fix: Replace line 16 with test cases covering `"Semua gudang"`, `"Gudang tertentu: <names>"`, and the AC51 Alert in `transfer-access-steps.test.tsx`, and add the T14 hook tests to `use.permission-editor.test.tsx`.

- id: SF1-F12
  severity: low
  rule: FU10, DS-M01
  path: apps/web/src/features/warehouse/transfer/components/transfer-list.tsx:64
  evidence: `transfer-list.tsx:64`, `transfer-prepare.tsx:68`, `transfer-receive.tsx:65`, and `warehouse-transfer-section.tsx:60` render load errors with a raw `<div role="alert">` instead of `<Alert variant="destructive">`, unlike `transfer-detail.tsx:65`, `transfer-edit-page.tsx:14`, `transfer-form.tsx:97`, and `transfer/ui.md:427`.
  fix: Render the load error in those four components using `<Alert variant="destructive">` and `<AlertDescription>` for consistency with `transfer/ui.md:427`.

Coverage:
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/docs/plans/2026-11-22-warehouse-transfer-scope-supply.md`
- `/private/tmp/warehouse-transfer/s2/code-fe-r1/delta.diff`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/docs/modules/warehouse/transfer/ui.md`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/docs/modules/warehouse/transfer/api.md`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/docs/modules/warehouse/supply/ui.md`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/docs/modules/warehouse/supply/api.md`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/docs/qa/2026-11-22-warehouse-transfer.md`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/docs/DESIGN.md`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/docs/reviews/2026-11-22-warehouse-transfer-scope-supply-fe-security.md`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/.agents/skills/frontend-dev-flow/references/rules.md`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/docs/conventions/frontend-architecture-tests.md`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/packages/shared/src/warehouse/warehouse.schema.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/packages/shared/src/warehouse/transfer/transfer.schema.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/packages/shared/src/rbac/warehouse-access.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/packages/shared/src/rbac/permission-dependencies.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/api/src/lib/errors.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/api/src/middleware/error.handler.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/api/src/modules/application/warehouse/transfer/internal/transfer.shared.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/router.tsx`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/app/(application)/route.tsx`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/app/(application)/warehouse/transfer/{index,new,$slug/index,$slug/edit,$slug/prepare,$slug/receive}.tsx`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/components/providers/page-title.tsx`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/components/layout/topbar.tsx`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/components/route-error.tsx`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/components/ui/alert.tsx`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/components/ui/form/{select,multi.select}.tsx`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/lib/{api,utils/error}.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/auth/use.permissions.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/rbac/permission/permission-scopes.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/rbac/role/{permission-selection,use.permission-editor}.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/rbac/role/components/{permissions-dialog,permission-scope-panel,warehouse-access-panel,transfer-access-steps}.tsx`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/{warehouse.service,warehouse.queries,warehouse.schema,use.warehouse}.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/components/{detail,warehouse-form-dialog,warehouse-supply-section,warehouse-supply-dialog}.tsx`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/{transfer.service,transfer.labels,transfer-print,transfer-form.schema,use.transfer}.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/{transfer-form,transfer-edit-page,transfer-detail,transfer-detail-sections,transfer-list,transfer-prepare,transfer-receive,warehouse-transfer-section}.tsx`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/rbac/{permission-selection.test.ts,use.permission-editor.test.tsx,permissions-dialog.test.tsx,transfer-access-steps.test.tsx}`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/{warehouse.service.test.ts,components/detail.test.tsx,components/warehouse-supply-dialog.test.tsx}`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/{transfer.service.test.ts,use.transfer.test.tsx,transfer-print.test.ts,transfer.routes.test.ts,components/transfer-detail.test.tsx,components/transfer-form-screen.test.tsx,components/transfer-list.test.tsx}`

Limitations:
- Read-only review with no shell execution: Vitest suites (`test:logic`, `test:ui`, `check:arch`), `check:conventions`, `typecheck`, `vite build`, and live browser rendering were not run.
- Checked `BadRequestError` shape from the FE worktree's `apps/api/src/lib/errors.ts` and `error.handler.ts` (contract commit `9c195b666`); the BE track's `warehouse.service.ts` / `transfer.service.ts` implementations on `feature/warehouse-transfer-be` were not read per the worktree rule.
