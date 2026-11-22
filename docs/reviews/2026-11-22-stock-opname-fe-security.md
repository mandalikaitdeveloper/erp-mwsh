# Frontend security evidence — stock-opname

Skill: frontend-security-review
Scope: apps/web/src/features/warehouse/stock-opname, apps/web/src/app/(application)/warehouse/stock-opname, apps/web/src/features/warehouse/components/detail.tsx, apps/web/src/features/rbac/permission/permission-scopes.ts, apps/web/src/components/layout/sidebar.config.ts
Findings: 1. [Medium] apps/web/src/features/warehouse/stock-opname/components/plan-dialog/index.tsx:41,77 and apps/web/src/features/warehouse/stock-opname/components/detail/dialogs.tsx:66 (FS01, FD10, L073) — `StockOpnamePlanDialog` is mounted closed on `/warehouse/stock-opname/$slug` with `opname` populated, causing `useStockOpnamePjOptions(selectedWarehouseSlug)` (`GET /warehouse/stock-opname/pj-options`, gated on `warehouse:opname:write`) and `useWarehouse(...)` to fire while the dialog is closed; read-only users (`warehouse:opname:read` without `warehouse:opname:write`) receive a 403 on every detail page load. Proposed fix: pass `open ? selectedWarehouseSlug : ""` to `useStockOpnamePjOptions` and `open ? { stock_role: "STANDARD", take: 100, sortBy: "name", sortOrder: "asc" } : undefined` to `useWarehouse`, and mount `StockOpnamePlanDialog` on the detail page only when `hasWrite && opname.status === "PLANNED"`. 2. [Medium] apps/web/src/features/warehouse/stock-opname/components/plan-dialog/index.tsx:60-71 (FS10, FF06) — `idempotencyKey` is in the dependency array of the `useEffect` that calls `form.reset(...)` and `setServerError(null)`; when a user edits a field after a failed create attempt and resubmits, `useFormStockOpname` rotates `idempotencyKey` for the changed payload, which re-triggers the effect while `open === true` and resets the form values and server error state. Proposed fix: remove `idempotencyKey` from the `form.reset` effect dependency array (sync `form.setValue("idempotency_key", idempotencyKey)` separately without resetting user fields or server errors). 3. [Low] apps/web/src/features/warehouse/stock-opname/components/detail/index.tsx:194-205 and note-dialog.tsx:48-55,134-141 (FF06, DS-M01) — `handleReturn` and `handleCancel` route through `runAction` → `handleActionError`, which emits an `errorAtom` toast before `note-dialog.tsx` catches and maps 422 `details` onto the `note`/`reason` field, producing a duplicate toast on validation errors. Proposed fix: handle 409 `STOCK_OPNAME_STATUS_CONFLICT` (toast + refetch) in `handleReturn` / `handleCancel` and let 422 errors bubble directly to `handleApiFormError` in `note-dialog.tsx`.
Remediation: Fixed all 3 accepted findings test-first — #1 `f4df14b8f` (gate `useStockOpnamePjOptions` and `useWarehouse` on `open`, mount `StockOpnamePlanDialog` on detail page only for edit modal of `PLANNED` opname with `warehouse:opname:write`), #2 `6e43717ca` (remove `idempotencyKey` from `form.reset` effect and sync `idempotency_key` separately), #3 `28e1bcf96` (skip duplicate `errorAtom` toast on 422 in return/cancel note dialogs while preserving toast and refetch on 409 `STOCK_OPNAME_STATUS_CONFLICT`).
Re-review: Head `28e1bcf96` re-reviewed after all 3 fixes. Track checks passed: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` (exit 0 — `check:conventions`: 0 error / 2 pre-existing warn, `check:arch`: 4/4 files / 10 tests, `tsc --noEmit`: 0 errors, `test:logic`: 402/402 files / 3494 tests), `bun run --cwd apps/web test:ui src/test/warehouse` (exit 0 — 9/9 files / 58 tests), `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` (exit 0 — 0 hits on 5575 added lines), `bun run check:parity` (exit 0 — `enum-parity`: 0 error, `module-parity`: 2 expected pre-merge orphan warnings). Post-merge `bun run check:security` runs after BE+FE integration. Integrated scan on feature/stock-opname-gudang `d2ae0b4b8` (after merging origin/main `339a1e2ed`): `bun run check:security -- --base 339a1e2edfdd5e344bf890c84bc8a5fbfb054b9d --head HEAD` → `security-quality: PASS (145 changed files, 2 security scope(s))`; backend-verify 11/11 (API 6936 pass), web check, test:logic 3534 pass, test:ui 2467 pass, build ok. Revision 2026-11-23 on HEAD `9765cd139` (scope in the section "Revision 2026-11-23"): `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` → `security-quality: PASS (193 changed files, 2 security scope(s))`. Revision 2026-11-23 (route error retry) on HEAD `16a2fc2ef`: same command → `security-quality: PASS (199 changed files, 2 security scope(s))`; web gate (test:logic 3626) and test:ui 2589 pass.
Status: PASS

## Frontend Security Review — Warehouse Stock Opname (FE Track)

Entry points reviewed: 18 (route/component → hook → service → planned BE route in `docs/modules/warehouse/stock-opname/api.md`; backend routes not present in `fe` worktree — **verify after merge**)

1. `/warehouse/stock-opname` (`StockOpnameList`) → `useStockOpnameQuery` → `stockOpnameService.list` → `GET /api/app/warehouse/stock-opname` (`warehouse:opname:read`, verify after merge)
2. `StockOpnamePlanDialog` → `useStockOpnamePjOptions` → `stockOpnameService.pjOptions` → `GET /api/app/warehouse/stock-opname/pj-options` (`warehouse:opname:write`, verify after merge)
3. `StockOpnamePlanDialog` (create) → `useFormStockOpname.create` → `stockOpnameService.create` → `POST /api/app/warehouse/stock-opname` (`warehouse:opname:write`, `idempotency_key`, verify after merge)
4. `StockOpnamePlanDialog` (edit) → `useFormStockOpname.update` → `stockOpnameService.update` → `PUT /api/app/warehouse/stock-opname/:slug` (`warehouse:opname:write`, verify after merge)
5. `/warehouse/stock-opname/$slug` (`StockOpnameDetail`) → `useStockOpname` → `stockOpnameService.detail` → `GET /api/app/warehouse/stock-opname/:slug` (`warehouse:opname:read`, verify after merge)
6. `StockOpnameDetail` (`StockOpnameItemTable`) → `useStockOpnameItems` → `stockOpnameService.items` → `GET /api/app/warehouse/stock-opname/:slug/items` (`warehouse:opname:read`, verify after merge)
7. `StockOpnameDetail` (`Mulai hitung`) → `useActionStockOpname.start` → `stockOpnameService.start` → `POST /api/app/warehouse/stock-opname/:slug/start` (`warehouse:opname:write`, PJ, verify after merge)
8. `StockOpnameDetail` (`Simpan hitungan`) → `useActionStockOpname.saveCounts` → `stockOpnameService.saveCounts` → `PUT /api/app/warehouse/stock-opname/:slug/counts` (`warehouse:opname:write`, PJ, verify after merge)
9. `StockOpnameDetail` (`Unduh template`) → `useActionStockOpname.downloadTemplate` → `stockOpnameService.downloadTemplate` → `GET /api/app/warehouse/stock-opname/:slug/count-template` (`warehouse:opname:write`, verify after merge)
10. `StockOpnameUploadDialog` (`Pilih file`) → `useActionStockOpname.previewCounts` → `stockOpnameService.previewCounts` → `POST /api/app/warehouse/stock-opname/:slug/counts/preview` (`warehouse:opname:write`, PJ, verify after merge)
11. `StockOpnameUploadDialog` (`Terapkan`) → `useActionStockOpname.saveCounts` → `stockOpnameService.saveCounts` → `PUT /api/app/warehouse/stock-opname/:slug/counts` (`warehouse:opname:write`, PJ, verify after merge)
12. `StockOpnameDetail` (`Selesai hitung`) → `useActionStockOpname.finish` → `stockOpnameService.finish` → `POST /api/app/warehouse/stock-opname/:slug/finish` (`warehouse:opname:write`, PJ, verify after merge)
13. `StockOpnameDetail` (`Posting`) → `useActionStockOpname.post` → `stockOpnameService.post` → `POST /api/app/warehouse/stock-opname/:slug/post` (`warehouse:opname:write`, PJ, `idempotency_key`, verify after merge)
14. `StockOpnameDetail` (`Approve`) → `useActionStockOpname.approve` → `stockOpnameService.approve` → `POST /api/app/warehouse/stock-opname/:slug/approve` (`warehouse:opname:approve`, not PJ, `idempotency_key`, verify after merge)
15. `StockOpnameReturnDialog` → `useActionStockOpname.returnOpname` → `stockOpnameService.returnOpname` → `POST /api/app/warehouse/stock-opname/:slug/return` (`warehouse:opname:approve`, not PJ, verify after merge)
16. `StockOpnameCancelDialog` → `useActionStockOpname.cancel` → `stockOpnameService.cancel` → `POST /api/app/warehouse/stock-opname/:slug/cancel` (`warehouse:opname:write` or `warehouse:opname:approve`, verify after merge)
17. `/warehouse/$slug` (`WarehouseDetail` → `StockOpnameToleranceDialog`) → `useFormStockOpnameTolerance.update` → `stockOpnameService.updateTolerance` → `PUT /api/app/warehouse/:slug/opname-tolerance` (`warehouse:opname:tolerance`, verify after merge)
18. `permission-scopes.ts` (`Stock Opname` scope) + removed `/inventory/fg/stock/import` and `/inventory/rm/stock/import` routes/links (BR25, BR26).

### 🟡 Should fix (Medium)
1. **`apps/web/src/features/warehouse/stock-opname/components/plan-dialog/index.tsx:41,77` and `apps/web/src/features/warehouse/stock-opname/components/detail/dialogs.tsx:66` — Ungated `pj-options` query fires on closed edit dialog for read-only users (FS01, FD10, L073)**
   - Risk: When a user with only `warehouse:opname:read` opens `/warehouse/stock-opname/$slug`, `StockOpnamePlanDialog` is mounted with `open={false}` and `opname` populated, so `selectedWarehouseSlug` is non-empty and `useStockOpnamePjOptions` immediately sends `GET /api/app/warehouse/stock-opname/pj-options` (`requirePerm(warehouse:opname:write)`), resulting in a spurious 403 error on every detail page view and unnecessary `GET /api/app/warehouse` traffic.
   - Fix: Gate both `useStockOpnamePjOptions(open ? selectedWarehouseSlug : "", ...)` and `useWarehouse(open ? { stock_role: "STANDARD", take: 100, sortBy: "name", sortOrder: "asc" } : undefined)` on `open`, and mount `<StockOpnamePlanDialog>` in `StockOpnameDetailDialogs` only when `canEditPlan && activeModal === "edit"` (`canEditPlan = hasWrite && opname.status === "PLANNED"`).
   - Disposition: Accepted as proposed (orchestrator, 2026-11-22).
   - Fix commit: `f4df14b8f` (`detail.test.tsx` + `plan-dialog.test.tsx` regression tests pass).

2. **`apps/web/src/features/warehouse/stock-opname/components/plan-dialog/index.tsx:60-71` — `form.reset` effect depends on `idempotencyKey` and resets user edits on payload-change retry (FS10, FF06)**
   - Risk: After a failed create submit, if the user changes a field and submits again, `useFormStockOpname` rotates `idempotencyKey` per FS10; the `useEffect` watching `idempotencyKey` immediately calls `form.reset(...)` and `setServerError(null)` while the dialog is still open, wiping user input and hiding any error from the retry.
   - Fix: Remove `idempotencyKey` from the `form.reset` effect dependency array (sync `form.setValue("idempotency_key", idempotencyKey)` independently, without resetting form fields or `serverError`).
   - Disposition: Accepted as proposed (orchestrator, 2026-11-22).
   - Fix commit: `6e43717ca` (`plan-dialog.test.tsx` regression test passes).

### 🔵 Minor (Low)
3. **`apps/web/src/features/warehouse/stock-opname/components/detail/index.tsx:194-205` and `note-dialog.tsx:48-55,134-141` — Duplicate error toast on 422 validation errors in Return/Cancel dialogs (FF06, DS-M01)**
   - Risk: `runAction` emits a global `errorAtom` toast before `note-dialog.tsx` maps 422 field `details` via `handleApiFormError`, surfacing both a field error and a redundant toast.
   - Fix: In `handleReturn` and `handleCancel`, pass `{ skipToastOn422: true }` to `runAction` so 422 maps only to the form field while 409 `STOCK_OPNAME_STATUS_CONFLICT` keeps the toast and detail reload.
   - Disposition: Accepted as proposed (orchestrator, 2026-11-22).
   - Fix commit: `28e1bcf96` (`detail.test.tsx` regression tests for 422 field-only and 409 toast+refetch pass).

### Coverage (owasp.md)
- Idempotency: resolved (`6e43717ca` fixed Medium #2 `form.reset` on key rotation); `useFormStockOpname` (`create`) and `useActionStockOpname` (`post`, `approve`) generate one UUID per dialog open, reuse on identical retry, rotate on payload change, and reset after success (FS10, verified in `use.stock-opname.test.tsx` and `plan-dialog.test.tsx`). Backend uniqueness/replay checks live in the `be` track (verify after merge).
- Race conditions: n/a for browser beyond FS10 double-submit idempotency and disabled pending buttons; DB row locks and partial unique index live in the `be` track (verify after merge).
- N+1: not found; checked all 16 service functions in `stock-opname.service.ts` and asserted exact `apiFetch`/`apiFetchBlob` calls in `stock-opname.service.test.ts` (FD06, FQ07). Count edits batch into one `PUT /:slug/counts` request; no per-row API calls.
- A01 Access control / API1 / API5 / API7: resolved (`f4df14b8f` fixed Medium #1 so closed edit dialog never fetches `pj-options` or warehouses and detail page mounts `StockOpnamePlanDialog` only for `PLANNED` opname edit modal with `warehouse:opname:write`); checked all 3 UI layers (`beforeLoad` `requirePermission`, `<Can>` / actor guards including `Approve` hidden from PJ per BR18, sidebar `perm: PERMISSIONS.warehouse.opnameRead`); all keys come from `PERMISSIONS`; no unchecked `next` redirect or SSRF URL fetch. Tenant isolation: n/a (S09). Backend `requirePerm` and warehouse scope 404: verify after merge.
- A02 Misconfiguration / API8: not found; no changes to CORS, headers, or `vite.config.ts`. Known gap: `apps/web` sets no CSP or security headers (FS08).
- A03 Supply chain: n/a; no `package.json` or `bun.lock` changes in this track.
- A04 Cryptography: not found; access token stays in memory (`accessTokenAtom`), refresh token in httpOnly cookie, zero Web Storage or `document.cookie` usage (`verify-greps` 6f = 0 hits).
- A05 Injection: not found; zero `dangerouslySetInnerHTML`, zero `eval`/`new Function`, zero HTML print builders added; template CSV download comes from backend `apiFetchBlob` (backend owns formula escaping, verify after merge).
- A06 Insecure design / API6: not found; client never sends `system_qty`, `difference`, `tolerance_pct`, `status`, or actor authority fields (strict `@erp/shared` schemas); blind count fields (`system_qty`, `difference`, `difference_pct`, `within_tolerance`, `outside_count`, `accuracy_pct`, and tolerance filter) remain hidden in round 1 `COUNTING` and `CANCELLED` before first finish (BR10, AC40); Approve/Return hidden from PJ even if PJ holds `warehouse:opname:approve` (BR18).
- A07 Authentication / API2: not found; no changes to auth store, refresh lock, 401 retry, or 429 handling (FS07, FS08).
- A08 Data integrity: not found; posted and cancelled opnames expose no edit/count/cancel controls; all mutations go through service + hook and invalidate `[STOCK_OPNAME_KEY]` (`type: "all"`). Backend activity log and immutability: verify after merge.
- A09 Logging and alerting: not found; zero `console.*` logging of tokens or request/response bodies in added files.
- A10 Exceptional conditions: resolved (`28e1bcf96` fixed Low #3 duplicate toast on 422 in note dialogs); no `error.stack` rendered, unknown errors display Indonesian messages (FS06), 413 CSV upload displays clear size-limit message, 409 `STOCK_OPNAME_STATUS_CONFLICT` reloads header.
- API3 Object properties: not found; all request and response types imported directly from `@erp/shared/warehouse/stock-opname/stock-opname.schema` with no local schema mirror (FT02, FD01, F005 = 0 hits).
- API4 Resource consumption: not found; list paged at 25, detail items infinite+virtual at `take: 100` with `maxPages: 10` cap, search inputs debounced via `useDebouncedUrlInput`, CSV preview handles 413. Backend body/line caps: verify after merge.
- API9 Inventory: not found; removed obsolete `/inventory/fg/stock/import` and `/inventory/rm/stock/import` routes, feature code, sidebar links, and tests (`rg` 0 hits).
- API10 Third-party APIs: n/a; no third-party API calls added.

### ✅ Checked, no issue
- Tokens & SSR safety: no Web Storage tokens, no `document.cookie`, no server-side `jotaiStore` writes (FS02, FA07).
- Transport & service boundary: all API calls confined to `stock-opname.service.ts` via `apiFetch` / `apiFetchBlob`; `verify-greps` 6e = 0 hits (FA02).
- Env & rendering: zero `VITE_*` secrets added; zero `dangerouslySetInnerHTML`, `eval`, or unvalidated `href`/`src` (FS03, FS05).
- URLs & privacy: search params contain only slugs, document search, status, period, boolean filters, sort, and paging; no personal data in URLs (FS11).
- Uploads & downloads: hidden `<input type="file" accept=".csv,text/csv">` behind shadcn `Button` (DS-N03), FormData upload to preview endpoint, `apiFetchBlob` + `downloadBlob` for CSV template, no `exportToCSV`.

## Revision 2026-11-23

Skill: frontend-security-review (solo run: the fe owner). Fixes: none in this launch.

### Scope

The frontend code added after the integrated scan of `d2ae0b4b8` (the file diff from `3097099f5~1` to `9765cd139`, limited to this list):

- `apps/web/src/features/warehouse/stock-opname/components/detail/` (`item-columns.tsx`, `item-table.tsx`, `dialogs.tsx`): QA1–QA4 (count cell context, dialog wording, difference format).
- `apps/web/src/features/rbac/role/` (`components/{permissions-dialog,permission-scope-panel,permission-level-control,transfer-access-steps}.tsx`, `permission-selection.ts`) and `rbac/permission/permission-scopes.ts`: the access steps of the Role editor (`fc40ea475`).
- `apps/web/src/components/layout/sidebar.config.ts`: Stock Opname under the group Gudang (`3f2f6b7e4`).
- `apps/web/src/features/qc/incoming/use.incoming.ts` and `apps/web/src/features/purchase/tracking/` (`tracking.service.ts`, `tracking.queries.ts`, `components/tracking-arrival-dialog.tsx`, `components/tracking-shipments-section.tsx`): Tandai Tiba without a Warehouse key (`a8d3c2e23`, `8b06f1e33`, `224caaca0`).

Entry point added: `TrackingArrivalDialog` → `useQCWarehouseOptions` → `trackingQueries.qcWarehouses` → `trackingService.qcWarehouses` → `GET /api/app/purchase/tracking/qc-warehouses` (`purchase:tracking:write` and `qc:incoming:create`, route exists on this branch and is checked). The other changed files add no entry point.

### Findings

No high finding. No medium finding. Two low points; none needs a fix before the merge.

**F1 — The Role editor blocks new opname and transfer grants without Warehouse access in the browser only (FS01, FS09).** Low, by design.
`permissions-dialog.tsx` passes `blockNewSelection` and `permission-selection.ts` `prerequisitesFor` drops `warehouse:read` for the 12 keys of `WAREHOUSE_ACCESS_REQUIRED_KEYS`. The backend `role.service.ts` does not enforce that prerequisite. A forged request can save a Role with `warehouse:opname:write` and no Warehouse key. The opname and transfer services then compute an empty Warehouse scope and answer 404 (BE evidence, AB4 tests), so the Role gains no data. Proposed fix: none for the merge. If the product wants the rule as a server rule, add a check to `role.service.ts` with a 422 and one test, as a separate task.

**F2 — Tandai Tiba shows the QC lookup error with a retry, but a Role with `purchase:tracking:write` and `qc:incoming:create` and no category receive key sees no button (FS01, UX).** Low, informational.
`tracking-shipments-section.tsx` computes `canArrive = canWrite && hasAll(qcIncomingCreatePermissions(category))`. The helper holds `qc:incoming:create` and the category receive key. The backend lookup needs `trackingWrite` and `qc:incoming:create`. The browser rule is the stricter one, so a user never sees the dialog without the lookup key. No leak and no 403 loop. Proposed fix: none.

### What the review checked

1. **Three permission layers (FS01).** The Tandai Tiba button needs `canWrite` and the QC create key and the category receive key; the lookup route needs two of these keys. The browser rule includes the backend keys, so the dialog never calls the lookup without them. The route `beforeLoad` of the tracking pages is unchanged. The new sidebar parent "Gudang" has no `perm`; `filterSidebarGroups` shows it only when a child passes (`sidebar.permissions.test.ts`: a Role with the Tandai Tiba keys and no Warehouse key sees no "Gudang"; `warehouse-sidebar.test.ts`: each key shows only its leaf). "Stock Opname" keeps `perm: PERMISSIONS.warehouse.opnameRead`, and its routes keep `requirePermission(..., opnameRead)`. All keys come from `PERMISSIONS`.
2. **Backend keys match.** The lookup uses the same two keys as the browser rule (see the BE section of this date).
3. **The query does not run early (FD10, L073).** `useQCWarehouseOptions({ enabled })` uses `skipToken` while the dialog is closed (`use.qc-warehouse-options.test.tsx`: no request when disabled). The old branch that read the Warehouse master, and the fallback that read recent QC incomings, are removed. The hook no longer calls `/api/app/warehouse`.
4. **Transport.** The new call goes through `read(...)` in `tracking.service.ts` and `apiFetch` (FA02). The response is parsed with the shared `ResponsePurchaseTrackingQcWarehouseListSchema`. No local schema mirror. The query key holds no personal data (FS11).
5. **Role editor.** The access steps are UX only (F1). `disabledExceptNone` and `blockNewSelection` let an admin clear held keys. They never add a key or send an authority field. The save still goes through the existing mutation, and the backend `role.service.ts` applies the delegation and BR17 rules.
6. **Detail components (QA1–QA4).** `StockOpnameCountContext` moves the count cell state into context. The cell shows blind fields as before: `detail/index.tsx` sets `showResults = !isBlindRound` and `canEditCount = status COUNTING && canActAsPj`, and `item-table.tsx` only passes them on. The server also returns the blind fields as null (BE evidence). No new input sends `system_qty`, a total, or an actor. The dialog text change removes repeated question text only. The difference format uses `Intl.NumberFormat("id-ID")` on numbers; no HTML string.
7. **Rendering, tokens, redirects, env.** `grep` over the added lines of the changed non-test files finds no `dangerouslySetInnerHTML`, `eval`, `new Function`, `localStorage`, `sessionStorage`, `window.location`, `navigate(` with a user value, or `import.meta.env`. No `package.json` or `bun.lock` change in this scope.

### Coverage lines that changed (owasp.md)

- Idempotency: unchanged. The new call is a read. Tandai Tiba keeps its `idempotency_key` rule (arrival dialog unchanged in that part).
- Race conditions: n/a for the browser; the lookup is a read.
- N+1: not found. One lookup call per dialog open (`take` 100 on the server). The old second query is removed.
- A01 Access control / API1 / API5 / API7: found none open. Layers match the backend keys. F1 is by design.
- A06 Insecure design / API6: found F1 (browser-only prerequisite; no data leak).
- A08 Data integrity: not found. No new field sent as an authority.
- API3 Object properties: not found. The lookup type comes from `@erp/shared`.
- API4 Resource consumption: not found. The lookup is bounded and runs only while the dialog is open.
- All other lines (A02–A05, A07, A09, A10, API2, API8–API10): unchanged. No new env value, dependency, token path, or third-party call.

Remediation: none in this launch. Dispositions of F1 and F2: for the coordinator.

## Revision 2026-11-23 (route error retry)

Skill: frontend-security-review (solo run: the fe owner). Fixes: none needed.

### Scope

`16a2fc2ef`: `apps/web/src/components/route-error.tsx` (new `DefaultRouteError`) and `apps/web/src/router.tsx` (`defaultErrorComponent: DefaultRouteError`). QA BB56 found that "Coba Lagi" sent no request after a loader error (L250). No entry point is added.

### Findings

No high, medium, or low finding.

### What the review checked

1. **Permission layers (FS01).** A 403 still renders "Akses Ditolak" with no retry button (`route-error.test.tsx` → `shows no Coba Lagi for a 403`). `router.invalidate()` reruns `beforeLoad`, so `requirePermission` runs again on a retry.
2. **Error leakage (FS06).** The message path is unchanged: `cleanErrorMessage` on `Error.message`, rendered as text. No stack trace.
3. **Resource use (API4).** A retry runs the loaders of the current matches once per click. There is no automatic loop.
4. **Rendering, tokens, redirects, env.** The added lines have no `dangerouslySetInnerHTML`, Web Storage, `window.location`, or `import.meta.env`. No dependency change.

### Coverage lines that changed (owasp.md)

- API4 Resource consumption: not found (user-driven retry only).
- All other lines: unchanged.
