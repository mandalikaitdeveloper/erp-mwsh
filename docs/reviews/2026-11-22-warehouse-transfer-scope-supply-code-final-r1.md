# CODE review final delta r1 — warehouse transfer scope and supply

- Reviewed commit: `16c273d04` (delta `473a32913..16c273d04`: `03832e73c`, `38c20a691`, `e107a832b`, `3cb0f112b`). Verdict: APPROVED. 2 low, both fixed: SX1-F1 in `946166610`, SX1-F2 in `feb193aaa` (merged in `2cadb5443`).
- Reviewer: `agy:gemini-4-neon-high` (AGY 1.5.12, `--mode plan --sandbox`).

## Reply

Verdict: APPROVED
Summary: All four commits in the final delta (`03832e73c`, `38c20a691`, `e107a832b`, `3cb0f112b`) are sound and meet the frontend, backend, and design rules with no high or medium findings. `TransferRouteError` scopes resets to failed `warehouse.transfer` queries only, preserves successful cache and `403`/`404` handling, reloads the route via `router.invalidate()`, and is exercised without mocking the component under test; all four `WAREHOUSE_HAS_SUPPLY` refusals and three Postman examples match `supply/ui.md` and `DS-W01` verbatim, and the Role editor doc alert matches `transfer-access-steps.tsx`.

Findings:
- id: SX1-F1
  severity: low
  rule: T01
  path: apps/api/src/test/warehouse/warehouse.supply.service.test.ts:187-195
  evidence: The `clean` refusal at `apps/api/src/modules/application/warehouse/warehouse.service.ts:600` uses the updated verbatim wording (`"Gudang masih terhubung di jaringan pasokan: ${supplyReferenced.map((r) => r.slug).join(", ")}. Keluarkan hubungan itu dulu."`), but unlike the `softDelete`, role-change, and type-change tests (`warehouse.supply.service.test.ts:178,208,234-235`; `warehouse.supply.routes.test.ts:149`), neither `warehouse.supply.service.test.ts:193` nor `apps/api/src/test/warehouse/warehouse.supply.routes.test.ts:165` asserts the `message` text on the 409 `WAREHOUSE_HAS_SUPPLY` error.
  fix: Assert the exact `message` (`${REFUSAL_HEAD}${a.slug}${REFUSAL_TAIL}`) in the `clean` service test and `DELETE /clean` route test so all four `WAREHOUSE_HAS_SUPPLY` refusal messages are guarded against regression.
- id: SX1-F2
  severity: low
  rule: FQ02
  path: apps/web/src/test/warehouse/transfer/transfer.routes.test.ts:109-138
  evidence: The retry test proves a new fetch, success render (`TRF-202611-00019`), `routerMock.invalidate()`, `reset()`, and retention of a successful transfer cache (`trf-cached`), but waits on `expect(queryFn).toHaveBeenCalledTimes(1)` at line 129 instead of explicitly waiting for `queryClient.getQueryState(warehouseTransferKeys.list({}))?.status === "error"`, and does not seed a failed non-transfer query (outside `warehouseTransferKeys.all`) or an inactive failed loader query to assert the scope and `type: "all"` filter directly.
  fix: Assert `queryClient.getQueryState(warehouseTransferKeys.list({}))?.status === "error"` in `waitFor` before clicking `"Coba Lagi"`, and optionally seed a failed non-transfer query to verify it stays in `"error"` state after retry.

Coverage:
- `/private/tmp/warehouse-transfer/s2/code-final-r1/delta.diff`
- `apps/web/src/features/warehouse/transfer/components/transfer-route-error.tsx`
- `apps/web/src/test/warehouse/transfer/transfer.routes.test.ts`
- `apps/web/src/features/warehouse/transfer/components/transfer-detail-sections.tsx`
- `apps/web/src/features/warehouse/transfer/transfer.queries.ts`
- `apps/web/src/features/warehouse/transfer/use.transfer.ts`
- `apps/web/src/features/warehouse/transfer/components/transfer-list.tsx`
- `apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx`
- `apps/web/src/features/warehouse/transfer/components/transfer-edit-page.tsx`
- `apps/web/src/features/warehouse/transfer/components/transfer-prepare.tsx`
- `apps/web/src/features/warehouse/transfer/components/transfer-receive.tsx`
- `apps/web/src/features/warehouse/transfer/components/transfer-form.tsx`
- `apps/web/src/app/(application)/warehouse/transfer/index.tsx`
- `apps/web/src/app/(application)/warehouse/transfer/new.tsx`
- `apps/web/src/app/(application)/warehouse/transfer/$slug/index.tsx`
- `apps/web/src/app/(application)/warehouse/transfer/$slug/edit.tsx`
- `apps/web/src/app/(application)/warehouse/transfer/$slug/prepare.tsx`
- `apps/web/src/app/(application)/warehouse/transfer/$slug/receive.tsx`
- `apps/web/src/components/route-error.tsx`
- `apps/web/src/components/ui/alert.tsx`
- `apps/web/src/lib/query.ts`
- `apps/web/src/router.tsx`
- `apps/web/src/features/rbac/role/components/transfer-access-steps.tsx`
- `apps/web/src/test/rbac/transfer-access-steps.test.tsx`
- `apps/web/src/test/warehouse/transfer/components/transfer-detail.test.tsx`
- `apps/web/vitest.config.ts`, `apps/web/vitest.logic.config.ts`, `apps/web/vitest.ui.config.ts`, `apps/web/package.json`
- `apps/api/src/modules/application/warehouse/warehouse.service.ts`
- `apps/api/src/test/warehouse/warehouse.supply.service.test.ts`
- `apps/api/src/test/warehouse/warehouse.supply.routes.test.ts`
- `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (lines 3380–3700)
- `docs/modules/warehouse/supply/ui.md`, `api.md`, `README.md`, `flow.md`
- `docs/modules/warehouse/transfer/ui.md` (lines 290–380)
- `docs/DESIGN.md` (lines 1–800)
- `docs/qa/2026-11-22-warehouse-transfer.md`
- `docs/plans/2026-11-22-warehouse-transfer-scope-supply.md`
- `.agents/skills/frontend-dev-flow/references/rules.md`
- `.agents/skills/backend-dev-flow/references/rules.md`
- `node_modules/.bun/@tanstack+query-core@5.104.0/node_modules/@tanstack/query-core/build/modern/{queryClient,query,utils,retryer}.js`
- `apps/web/node_modules/@tanstack/react-router/dist/esm/{CatchBoundary,Match,useRouter}.js`

Limitations:
- Read-only review (no shell, git, or test execution): commit SHAs, test execution results (`bun test`, Vitest, typecheck, `postman:validate`), and live browser retry behavior against a stopped/restarted API were verified by static code inspection rather than runtime execution.
- Only lines 3380–3700 of `apps/api/docs/postman/erp-flamboyan.postman_collection.json` were inspected (covering the Warehouse supply and soft-delete/clean entries touched by the delta); any unrelated occurrences elsewhere in the 20,168-line collection were not scanned without shell search tools.
