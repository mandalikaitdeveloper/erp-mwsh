# CODE review fe r2 — warehouse transfer scope and supply

- Reviewed commit: `34caf3b86` (feature/warehouse-transfer-fe). Verdict: REVISE. SF1-F1..F3 high fixed; 3 medium (SF2-F1..F3), 1 low. All accepted; fixed in `b14e5c9cb`..`6c12078f3`.
- Reviewer: `agy:gemini-4-neon-high` (AGY 1.5.12, `--mode plan --sandbox`). Author: `codex:gpt-6-luna`.

## Reply

Verdict: REVISE
Summary: Round 2 resolves all three Round 1 high findings (`SF1-F1`–`SF1-F3`) and most medium/low findings, but leaves three medium findings open: `SF1-F4` was not applied to `transfer-form.tsx` (or its test), `SF1-F9`'s 403 invalidation uses the compound idempotency `scope` instead of the transfer `slug` for six receipt/resolution hooks, and migrating `WarehouseSupplyDialog` to `useWarehouseSupplyOptions` dropped options-load error handling.

Findings:
- id: SF2-F1
  severity: medium
  rule: FF06
  path: apps/web/src/features/warehouse/transfer/components/transfer-form.tsx:93-96
  evidence: Unfixed half of `SF1-F4`. `WarehouseSupplyDialog` now handles `WAREHOUSE_SUPPLY_INVALID` by error code, but `TransferForm.save` still relies solely on `handleApiFormError(error, form.setError, ...)` and falls through to `root.server`. Because `handleApiFormError` (`apps/web/src/lib/utils/error.ts:83-85`) returns `false` unless `error.body.details` is an array, and backend `BadRequestError` (`apps/api/src/lib/errors.ts:19-23`, `apps/api/src/middleware/error.handler.ts:27-37`) sends `{ code: "STOCK_TRANSFER_ROUTE_INVALID", message }` with no `details` array, 400 `STOCK_TRANSFER_ROUTE_INVALID` still lands on `root.server` instead of `destination_warehouse_slug` (`docs/modules/warehouse/transfer/ui.md:362`, AC52/AC53). `apps/web/src/test/warehouse/transfer/components/transfer-form-screen.test.tsx:153` still mocks a `{ details: [...] }` payload rather than `{ code: "STOCK_TRANSFER_ROUTE_INVALID", message }`.
  fix: Import `ApiClientError` and `apiErrorCode` from `@/lib/api` in `transfer-form.tsx`; in the `catch` block of `save`, check `error instanceof ApiClientError && apiErrorCode(error) === "STOCK_TRANSFER_ROUTE_INVALID"`, call `form.setError("destination_warehouse_slug", { type: "server", message: error.message })`, and return before `handleApiFormError`. Update `transfer-form-screen.test.tsx:153-156` to reject with `new ApiClientError(400, "Gudang tujuan tidak dipasok dari gudang asal", { code: "STOCK_TRANSFER_ROUTE_INVALID", message: "Gudang tujuan tidak dipasok dari gudang asal" })` and assert the error renders on `Gudang tujuan`.

- id: SF2-F2
  severity: medium
  rule: FD05, FU10
  path: apps/web/src/features/warehouse/transfer/use.transfer.ts:126-129,164-170
  evidence: Incomplete fix of `SF1-F9` in the Round 2 delta. `useTransferAction` invalidates `warehouseTransferKeys.detail(scope)` on 403 `STOCK_TRANSFER_SCOPE_FORBIDDEN`, but `scope` is the idempotency-key scope rather than the transfer slug for six detail actions (`useActionTransferApproveReceipt`, `useActionTransferRejectReceipt`, `useActionTransferConfirmReturn`, `useActionTransferApproveLoss`, `useActionTransferRejectLoss`, `useActionTransferCancelResolution`), which pass `${slug}:${receipt}` or `${slug}:${id}`. For those six actions, `warehouseTransferKeys.detail(scope)` targets `["warehouse.transfer", "detail", "${slug}:${id}"]` instead of `["warehouse.transfer", "detail", slug]` (`transfer.queries.ts:10`), so the transfer detail never reloads (`docs/modules/warehouse/transfer/ui.md:373`). `use.transfer.test.tsx:248-255` only tested `useActionTransferSend("trf-a")` where `scope === slug`.
  fix: Pass a dedicated `detailSlug` parameter to `useTransferAction` (or invalidate `warehouseTransferKeys.all` / `warehouseTransferKeys.detail(detailSlug)` where `detailSlug` is always `slug`), and add a test in `use.transfer.test.tsx` asserting that a compound-scope hook (e.g., `useActionTransferApproveReceipt("trf-a", "receipt-1")`) invalidates `warehouseTransferKeys.detail("trf-a")` (or `warehouseTransferKeys.all`) on 403 `STOCK_TRANSFER_SCOPE_FORBIDDEN`.

- id: SF2-F3
  severity: medium
  rule: FU04, FD03
  path: apps/web/src/features/warehouse/components/warehouse-supply-dialog.tsx:35,92-98
  evidence: Regression introduced in the Round 2 delta when replacing `warehouseService.list(...).catch(setError)` with `useWarehouseSupplyOptions(open)`. `optionsQuery.isError` is never checked or rendered. If `GET /api/app/warehouse?stock_role=STANDARD&take=500` fails (`isError: true`, `isLoading: false`, `data: undefined`), `filteredOptions` is `[]` and line 98 (`{!optionsQuery.isLoading && filteredOptions.length === 0 && ...}`) displays `"Tidak ada gudang lain yang dapat dipilih."` instead of an error state with retry (`FU04`, `FD03`).
  fix: Guard the empty-options message with `!optionsQuery.isError`, render a destructive `<Alert>` (or inline error alert) with an Indonesian error message and `"Coba Lagi"` button calling `void optionsQuery.refetch()` when `optionsQuery.isError` is true, and add an error-state test in `warehouse-supply-dialog.test.tsx`.

- id: SF2-F4
  severity: low
  rule: FU10
  path: apps/web/src/features/warehouse/transfer/components/transfer-list.tsx:71
  evidence: In the four components updated for `SF1-F12` (`transfer-list.tsx:71`, `transfer-prepare.tsx:68`, `transfer-receive.tsx:66`, `warehouse-transfer-section.tsx:61`), `<Button>` is placed as a direct child of `<Alert variant="destructive">` without `className="flex flex-col items-start gap-3"` (unlike `transfer-route-error.tsx:12`). Because `Alert` (`apps/web/src/components/ui/alert.tsx:7`) uses `grid grid-cols-[0_1fr] gap-y-0.5` while only `AlertDescription` has `col-start-2`, the retry button auto-places into the `0px` first column with only `2px` vertical spacing.
  fix: Add `className="flex flex-col items-start gap-3"` on `<Alert variant="destructive">` (matching `transfer-route-error.tsx:12`) or place the retry `<Button>` inside `<AlertDescription>` in those four components.

Coverage:
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/docs/plans/2026-11-22-warehouse-transfer-scope-supply.md`
- `/private/tmp/warehouse-transfer/s2/code-fe-r2/prev.md`
- `/private/tmp/warehouse-transfer/s2/code-fe-r2/delta.diff`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/docs/modules/warehouse/transfer/ui.md`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/docs/modules/warehouse/supply/ui.md`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/docs/reviews/2026-11-22-warehouse-transfer-scope-supply-fe-security.md`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/.agents/skills/frontend-dev-flow/references/rules.md`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/packages/shared/src/warehouse/warehouse.schema.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/packages/shared/src/warehouse/transfer/transfer.schema.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/packages/shared/src/rbac/warehouse-access.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/api/src/lib/errors.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/api/src/middleware/error.handler.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/vitest.config.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/setup.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/lib/utils/error.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/components/{route-error,ui/alert,ui/button,ui/form/select,ui/form/multi.select}.tsx`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/rbac/role/{permission-selection,use.permission-editor}.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/rbac/role/components/{permissions-dialog,permission-scope-panel,permission-level-control,transfer-access-steps}.tsx`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/{warehouse.service,warehouse.queries,use.warehouse}.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/components/{detail,warehouse-supply-section,warehouse-supply-dialog}.tsx`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/{transfer.service,transfer.queries,transfer.labels,transfer-print,use.transfer}.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/{transfer-form,transfer-edit-page,transfer-detail,transfer-detail-sections,transfer-list,transfer-prepare,transfer-receive,transfer-route-error,warehouse-transfer-section}.tsx`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/rbac/{permission-selection.test.ts,permission-scope-panel.test.tsx,permissions-dialog.test.tsx,transfer-access-steps.test.tsx}`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/{warehouse.service.test.ts,warehouse.schema.test.ts,use.warehouse.test.tsx,components/warehouse-supply-section.test.tsx,components/warehouse-supply-dialog.test.tsx}`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/{transfer.service.test.ts,use.transfer.test.tsx,transfer-print.test.ts,transfer.routes.test.ts,components/transfer-detail.test.tsx,components/transfer-form-screen.test.tsx,components/transfer-list.test.tsx}`

Limitations:
- Read-only review with no shell execution: Vitest suites (`test:logic`, `test:ui`, `check:arch`), `check:conventions`, `typecheck`, `vite build`, `check:parity`, and live browser rendering were not run.
