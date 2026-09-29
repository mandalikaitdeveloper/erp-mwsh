# Forecast Others Bulk Reset and Table Consistency Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Do not create a worktree; the user asked to continue on the active branch.

**Goal:** Add an FG-Others-only bulk reset and align Forecast Others table interactions with Forecast Master while retaining Others-specific columns.

**Architecture:** Add an Others-scoped service operation and `PATCH /forecast/others/bulk-reset` that reuses the established transactional reset rules and shared request/response DTOs, but resolves only non-deleted `is_others=true` FGs. Extend the existing Forecast service, Others action hook, and page with multi-select, confirmation, and the active Forecast Master table pattern. Update the existing Forecast Others API docs and Postman collection. No database or shared DTO changes are expected.

**Tech Stack:** Bun, Hono, Prisma, PostgreSQL, `@erp/shared` Zod DTOs, TanStack Query/Router, React, TanStack Table, Vitest.

---

## Execution Context

- Execution mode: `FULL EXECUTION`
- Executor: `Codex`
- Branch: `feature/forecast-member-order` (continue in place; no worktree)
- Spec: `docs/superpowers/specs/2026-09-29-forecast-others-bulk-reset-table-design.md`
- Database prerequisite: verify `FinishGood.is_others`, Forecast, and FGSafetyStock models already support the feature; record **no migration / no Prisma generation**.
- Shared-contract prerequisite: verify `RequestForecastSchema` already supports `fg_slugs`, `month`, `year` and `ResponseForecastResetSchema` already supports `forecast`, `safety_stock`, `skipped_count`; record **no shared schema change** and reference the current HEAD as the contract handoff. Backend and frontend implementation may then proceed in parallel; frontend must not wait for the API implementation or a running API.
- User explicitly requested no worktree and no separate UAT/browser QA deliverable. Do not create or run a UAT checklist or Playwright flow. Perform source-level table comparison and automated tests; report if a visual/browser check cannot be performed under this constraint.

## File Map

| File | Responsibility |
|---|---|
| `apps/api/src/modules/application/forecast/internal/forecast.reset.shared.ts` | Add the Others-scoped transactional bulk reset while preserving generic FG behavior. |
| `apps/api/src/modules/application/forecast/forecast.service.ts` | Export a typed `bulkResetOthers` service wrapper. |
| `apps/api/src/modules/application/forecast/forecast.controller.ts` | Validate the existing request DTO, call service, and log the Others bulk reset. |
| `apps/api/src/modules/application/forecast/forecast.route.ts` | Register the static Others bulk-reset route with `forecast:adjust`. |
| `apps/api/src/test/forecast/forecast.service.test.ts` | Real-DB service coverage for Others isolation and reset semantics. |
| `apps/api/src/test/forecast/forecast.routes.test.ts` | Authenticated route validation, permission, response, and audit-log coverage. |
| `apps/web/src/features/forecast/forecast.service.ts` | Add the typed API client for the dedicated endpoint. |
| `apps/web/src/features/forecast/others/use.others.ts` | Add a bulk-reset action hook and invalidate Others + regular forecast cache namespaces. |
| `apps/web/src/features/forecast/others/components/bulk-reset-confirm-dialog.tsx` | Confirm selected FG Others and execute the Others-only bulk reset. |
| `apps/web/src/features/forecast/others/components/columns.tsx` | Align code sorting and reset action presentation with Forecast Master while retaining Others cells. |
| `apps/web/src/features/forecast/others/components/index.tsx` | Add controlled selection, selected action, permission gating, and shared DataTable presentation. |
| `apps/web/src/test/forecast/forecast.service.test.ts` | Assert request path/body and parse the existing reset response schema. |
| `apps/web/src/test/forecast/others/use.others.test.tsx` | Assert hook mutation payload, notification, and cache invalidation. |
| `apps/web/src/test/forecast/others/components/index.test.tsx` | Assert critical interactive permission/selection affordances on the Others page. |
| `apps/api/docs/application/forecast/others/README.md` | Add endpoint to the existing backend scope and routing contract. |
| `apps/api/docs/application/forecast/others/frontend-integration.md` | Add service/action endpoint contract and invalidation behavior. |
| `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | Add one Others Bulk Reset request under the existing Forecast folder. |

## Dependency Order

1. Complete the database and shared-contract no-change checks and record evidence.
2. Backend service and route work can proceed independently from frontend consumers.
3. Frontend API client and hook tests can proceed against the already-existing shared DTOs without a running backend.
4. Integrate the UI only after the FE service/action names and request shape are fixed.
5. Update contract docs/Postman, run relevant gates, then perform the fixed security and code-review gates.

## Task 1: Verify prerequisites and freeze the existing DTO contract

**Files:** Read `apps/api/prisma/schema.prisma`, `packages/shared/src/forecast/forecast.schema.ts`, `apps/api/docs/application/forecast/others/README.md`.

**REQUIRED SKILL:** `feature-context-load`, `backend-dev-flow`, `frontend-dev-flow`, `backend-database`, `backend-schema-dto`, `frontend-schema-dto`.

**Verification:**

- Run from repository root: `rg -n "is_others|model Forecast|model FGSafetyStock" apps/api/prisma/schema.prisma` → existing FG discriminator and forecast relations are present.
- Run from repository root: `rg -n "fg_slugs|ResponseForecastResetSchema|ResponseForecastResetDTO" packages/shared/src/forecast/forecast.schema.ts` → current request/response covers this endpoint.
- Run from repository root: `git status --short --branch` → stay on `feature/forecast-member-order`; preserve any user changes.

- [ ] Record `no migration / no Prisma generation` and `no shared-contract change` in the completion evidence. Do not edit Prisma or `packages/shared`.
- [ ] Use the current commit as the no-change contract handoff; allow backend and frontend consumers to proceed without waiting on one another.

## Task 2: Add failing service tests for Others isolation and reset rules

**Files:** Test `apps/api/src/test/forecast/forecast.service.test.ts`.

**REQUIRED SKILL:** `backend-dev-flow`, `backend-service`, `backend-type-safety`, `backend-testing`.

**Verification:** Run from `apps/api`: `bun test --serial src/test/forecast/forecast.service.test.ts --test-name-pattern="bulkResetOthers"` → new tests fail because the Others-scoped service operation is absent.

- [ ] Add a service test that seeds two eligible Others FGs and one regular FG. Give Others A a resettable June 2026 row and resettable July 2026 row, plus a historical May 2026 row; give Others B a `FINALIZED` June 2026 row with safety stock; give the regular FG a resettable June 2026 row. Call the planned service as:

```ts
bulkResetOthers([othersA.slug, othersB.slug, regular.slug], 6, 2026, ACTOR)
```

Assert that only Others A's June/July forecast and matching safety rows are deleted; its May row, Others B's finalized row and safety stock, and the regular FG row remain; response is `{ forecast: 2, safety_stock: 2, skipped_count: 2 }` (regular FG plus Others B without a resettable row).
- [ ] Add a second test for unknown/deleted slugs and duplicate slugs; request `[unknownSlug, deletedOthers.slug, deletedOthers.slug]`, assert no unrelated data is deleted and `skipped_count` is `2` after deduplication.
- [ ] Run the focused command above and confirm the failure is due to the missing operation, not test DB setup or a fixture error.

## Task 3: Implement the Others-only transactional service operation

**Files:** Modify `apps/api/src/modules/application/forecast/internal/forecast.reset.shared.ts`, `apps/api/src/modules/application/forecast/forecast.service.ts`.

**REQUIRED SKILL:** `backend-dev-flow`, `backend-service`, `backend-type-safety`, `backend-testing`.

**Verification:** Run from `apps/api`: `bun test --serial src/test/forecast/forecast.service.test.ts --test-name-pattern="bulkResetOthers"` → all new Others service tests pass; existing generic bulk-reset tests remain unchanged and pass.

- [ ] Add a separately named service function. Its resolved FinishGood query must contain `slug in unique requested slugs`, `is_others: true`, and `deleted_at: null`. Keep the existing `bulkResetForecast` behavior unchanged.
- [ ] In the transaction, use the resolved Others FG IDs with the existing `resettablePeriod(month, year)` and existing row-lock/delete helpers. Continue deleting forecast and safety-stock rows atomically; compute skipped count from unique requested slugs minus FGs with resettable forecast rows.
- [ ] Implement that boundary using this service shape; keep the reset predicates and lock/delete helpers already used by the generic bulk reset:

```ts
export const bulkResetOthersForecast = async (
    db: ForecastResetDb,
    fgSlugs: string[],
    month: number,
    year: number,
    actorEmail: string,
): Promise<ResponseForecastResetDTO> => {
    const requestedFgSlugs = [...new Set(fgSlugs)];
    const fgs = await db.finishGood.findMany({
        where: { slug: { in: requestedFgSlugs }, is_others: true, deleted_at: null },
        select: { id: true },
    });
    const requestedFgIds = fgs.map((fg) => fg.id);

    return db.$transaction(async (tx) => {
        const where: Prisma.ForecastWhereInput = {
            fg_id: { in: requestedFgIds },
            ...resettablePeriod(month, year),
        };
        const resettableRows = await lockResetForecasts(tx, where);
        const touchedFgIds = new Set(resettableRows.map((row) => row.fg_id));
        const forecastResult = resettableRows.length > 0
            ? await tx.forecast.deleteMany({ where: buildForecastKeyWhere(resettableRows) })
            : { count: 0 };
        const safetyStockResult = resettableRows.length > 0
            ? await tx.fGSafetyStock.deleteMany({ where: buildSafetyStockResetWhere(resettableRows) })
            : { count: 0 };
        const result = {
            forecast: forecastResult.count,
            safety_stock: safetyStockResult.count,
            skipped_count: requestedFgSlugs.length - touchedFgIds.size,
        };
        await logActivityForTransaction(
            tx,
            actorEmail,
            "DELETE",
            `Forecast Others Bulk Reset: ${requestedFgSlugs.length} FG diminta, ${result.forecast} forecast + ${result.safety_stock} safety-stock terhapus, ${result.skipped_count} dilewati (bukan Others, tidak ditemukan, atau tidak resettable)`,
        );
        return result;
    });
};
```

- [ ] Export the wrapper with this exact signature and argument order:

```ts
export const bulkResetOthers = async (
    fg_slugs: string[],
    month: number,
    year: number,
    actorEmail: string,
): Promise<ResponseForecastResetDTO> =>
    bulkResetOthersForecast(prisma, fg_slugs, month, year, actorEmail);
```

- [ ] Re-run the focused tests and then `bun test --serial src/test/forecast/forecast.service.test.ts` from `apps/api` → targeted and existing reset regression tests pass against `.env.test` services.

## Task 4: Add failing route/permission tests, then expose the endpoint

**Files:** Test `apps/api/src/test/forecast/forecast.routes.test.ts`; modify `apps/api/src/modules/application/forecast/forecast.controller.ts` and `apps/api/src/modules/application/forecast/forecast.route.ts`.

**REQUIRED SKILL:** `backend-dev-flow`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `rbac-permissions`.

**Verification:** Run from `apps/api`: `bun test --serial src/test/forecast/forecast.routes.test.ts --test-name-pattern="forecast/others/bulk-reset"` → new route tests first fail with 404, then pass with `200`/`422`/`403` as asserted.

- [ ] Add route tests using the real test DB and test tokens. Cover: a valid mixed FG slug request returns HTTP 200 and the parsed `ResponseForecastResetSchema`; regular FG rows are preserved; empty `fg_slugs` returns 422; caller lacking `forecast:adjust` receives 403; activity entry starts with `Forecast Others Bulk Reset:`.
- [ ] Add `othersBulkResetHandler` to the controller. Parse `{ fg_slugs, month, year }` from `RequestForecastDTO`, read actor email from the authenticated user, call `forecastService.bulkResetOthers(...)`, log the Others-specific DELETE activity, and return `sendSuccess(c, result, 200)`.
- [ ] Keep the handler thin and follow the existing controller pattern:

```ts
const body = getValidated<Required<Pick<RequestForecastDTO, "fg_slugs" | "month" | "year">>>(c, "json");
const actorEmail = (c.get("user") as RequestUser).email;
const result = await forecastService.bulkResetOthers(body.fg_slugs, body.month, body.year, actorEmail);
await logActivity(c, "DELETE", `Forecast Others Bulk Reset: ${body.fg_slugs.length} FG untuk ${body.month}/${body.year}`);
return sendSuccess(c, result, 200);
```
- [ ] Register `PATCH /others/bulk-reset` before generic parameterized routes, guarded by `requirePerm("forecast:adjust")` and the existing request validator:

```ts
RequestForecastSchema
    .pick({ fg_slugs: true, month: true, year: true })
    .required({ fg_slugs: true, month: true, year: true })
```

- [ ] Run the focused route command and `bun test --serial src/test/forecast/forecast.routes.test.ts` from `apps/api` → status, response schema, authorization, and audit assertions pass.

## Task 5: Add the frontend API method and request-contract test

**Files:** Test `apps/web/src/test/forecast/forecast.service.test.ts`; modify `apps/web/src/features/forecast/forecast.service.ts`.

**REQUIRED SKILL:** `frontend-dev-flow`, `frontend-service`, `frontend-schema-dto`, `frontend-type-safety`, `frontend-testing`.

**Verification:** Run from `apps/web`: `bunx vitest run src/test/forecast/forecast.service.test.ts` → the new test fails before implementation, then passes and verifies Zod parsing.

- [ ] Add a test that mocks `apiFetch`, calls:

```ts
forecastService.bulkResetOthers({ fg_slugs: ["others-a", "others-b"], month: 6, year: 2026 })
```

and asserts `PATCH /forecast/others/bulk-reset` with the unchanged body and a response parsed by `ResponseForecastResetSchema`.
- [ ] Add a typed `bulkResetOthers` function to `forecast.service.ts`; use `RequestForecastDTO` for the picked request fields and parse with the existing `ResponseForecastResetSchema`. Do not add a local FE DTO or alter the shared schema.
- [ ] Use the existing service transport/parser pattern:

```ts
export const bulkResetOthers = (
    body: Required<Pick<RequestForecastDTO, "fg_slugs" | "month" | "year">>,
): Promise<ResponseForecastResetDTO> =>
    apiFetch<ResponseForecastResetDTO>(`${BASE}/others/bulk-reset`, {
        method: "PATCH",
        json: body,
    }).then((response) => ResponseForecastResetSchema.parse(response));
```

- [ ] Run `bunx vitest run src/test/forecast/forecast.service.test.ts` from `apps/web` → all service contract tests pass.

## Task 6: Add the frontend action hook with cache and notification tests

**Files:** Test `apps/web/src/test/forecast/others/use.others.test.tsx`; modify `apps/web/src/features/forecast/others/use.others.ts`.

**REQUIRED SKILL:** `frontend-dev-flow`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`.

**Verification:** Run from `apps/web`: `bunx vitest run src/test/forecast/others/use.others.test.tsx` → new test first fails, then passes with action payload, notification, and cache invalidations asserted.

- [ ] Extend the existing mocked service in `use.others.test.tsx`, then test the new action hook with a `QueryClientProvider`: mutate with `{ fg_slugs, month, year }`, assert the service receives exactly that object, success notification reports forecast and skipped totals, and both `forecastOthersKeys.all` and `forecastKeys.all` are invalidated.
- [ ] Implement `useActionBulkResetForecastOthers()` in `use.others.ts`, using the existing Jotai notification/error pattern, the new `forecastService.bulkResetOthers`, and the current two-namespace invalidation helper.
- [ ] Implement the mutation with the typed request shape and report both result counts:

```ts
useMutation<ResponseForecastResetDTO, ApiClientError,
    Required<Pick<RequestForecastDTO, "fg_slugs" | "month" | "year">>>({
    mutationFn: forecastService.bulkResetOthers,
    onSuccess: (data) => {
        setNotif({ title: "Bulk Reset Others", message: `${data.forecast} forecast direset, ${data.skipped_count} FG dilewati` });
        invalidate();
    },
    onError: (err) => setError({ message: err.message || "Gagal bulk reset Forecast Others" }),
});
```

- [ ] Run `bunx vitest run src/test/forecast/others/use.others.test.tsx` from `apps/web` → the hook behavior tests pass without an API server.

## Task 7: Align Forecast Others table and add the confirmation interaction

**Files:** Create `apps/web/src/features/forecast/others/components/bulk-reset-confirm-dialog.tsx`; modify `apps/web/src/features/forecast/others/components/columns.tsx` and `apps/web/src/features/forecast/others/components/index.tsx`; add `apps/web/src/test/forecast/others/components/index.test.tsx` only for the critical selection/permission interaction.

**REQUIRED SKILL:** `frontend-dev-flow`, `frontend-ui-design`, `frontend-type-safety`, `rbac-permissions`, `frontend-testing` (permission/interaction risk only; presentation styling is visually/source reviewed, not component-TDD).

**Verification:** Run from `apps/web`: `bunx vitest run src/test/forecast/others/components/index.test.tsx` → selected rows expose Bulk Reset to authorized users only, and selected IDs/codes are passed to confirmation; run `bun run typecheck` → no FE errors.

- [ ] Implement a confirmation dialog accepting `{ open, onOpenChange, rows, month, year, onSuccess }`, where rows are `{ fg_slug, fg_code }`. Confirm calls `useActionBulkResetForecastOthers().mutate({ fg_slugs: rows.map(r => r.fg_slug), month, year })`; success closes the dialog and invokes `onSuccess`; pending state disables confirmation. Text states reset starts at the selected start period and moves forward, while historical/finalized data is preserved.
- [ ] In `ForecastOthersList`, add controlled `RowSelectionState`, derive IDs using `getSelectedIds`, and derive selected rows only from current `forecasts`. Clear selection when `table.start_month`, `table.start_year`, or `table.queryParams.page` changes, matching Forecast Master. Use `usePermissions().has(PERMISSIONS.forecast.adjust)` to pass a boolean to `DataTable.enableMultiSelect`; keep the action itself wrapped in `<Can perm={PERMISSIONS.forecast.adjust}>`.
- [ ] Derive the selection using the existing table helper/pattern:

```ts
const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
const selectedIds = getSelectedIds(rowSelection);
const selectedRows = (forecasts ?? []).filter((row) => selectedIds.includes(row.fg_slug));
const canAdjust = usePermissions().has(PERMISSIONS.forecast.adjust);
```

- [ ] Show Forecast Master’s selected count and Bulk Reset action when rows are selected. Wrap the action in `<Can perm={PERMISSIONS.forecast.adjust}>`; pass `enableMultiSelect={canAdjust}` to DataTable; do not add or change permission keys. On reset success clear selection.
- [ ] Pass `enableMultiSelect`, `rowSelection`, `onRowSelectionChange`, and `getRowId={(row) => row.fg_slug}` to `DataTable`. Use the current Forecast Master table presentation/selection pattern while retaining all existing Others-specific cells and filters.
- [ ] Add `SortableHeader` for the code column wired to the existing Others table state (`sortBy`, `sortOrder`, `onSort`); preserve supported sort keys and page reset semantics. Keep Others columns and per-row behavior otherwise unchanged.
- [ ] Keep the persisted Others table ID distinct from `forecast-table`; use one stable ID so visibility/order settings persist across visits.
- [ ] Add an interaction test (not a screenshot/snapshot suite) using the existing Jotai/QueryClient test wrapper pattern from `apps/web/src/test/forecast/components/index.test.tsx`. With `forecast:adjust`, select the fixture row, assert `1 terpilih`, click Bulk Reset and assert the dialog receives that row's slug/code. Without the permission, assert no row-selection checkbox and no Bulk Reset button render. Do not add a test only for styles, spacing, typography, or labels.
- [ ] Run the focused UI test and `bun run typecheck` from `apps/web` → interaction and static type checks pass. Compare source structure against `apps/web/src/features/forecast/components/index.tsx` and `columns.tsx`; no UAT or browser session is run.

## Task 8: Update existing API contract docs and Postman

**Files:** Modify `apps/api/docs/application/forecast/others/README.md`, `apps/api/docs/application/forecast/others/frontend-integration.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`.

**REQUIRED SKILL:** `module-documentation`, `backend-controller-routes`.

**Verification:** Run from `apps/api`: `bun run postman:validate` → collection is valid; run `git diff --check` from repository root → no whitespace errors.

- [ ] Add the endpoint to the existing scope feature table and routing table with `PATCH /forecast/others/bulk-reset`, `forecast:adjust`, HTTP 200, selected slugs plus month/year, existing reset response schema, Others-only protection, forward reset semantics, and finalized/history preservation.
- [ ] Add the frontend integration service/action behavior and cache invalidation details; do not duplicate the shared schema or create a new DTO.
- [ ] Upsert a request inside the existing Forecast → Others Postman folder; include bearer auth and JSON body `{ "fg_slugs": ["{{fg_slug}}"], "month": 6, "year": 2026 }`. Do not rewrite the collection root or create a new Postman collection.
- [ ] Preserve the existing documented decision to omit standalone UAT/browser checklist per user instruction.

## Task 9: Run package gates and fixed review gates

**Files:** All files listed above; no unrelated changes.

**REQUIRED SKILL:** `verification-before-completion`, `backend-security-review`, `backend-code-review`, `frontend-security-review`, `frontend-code-review`, `backend-testing`, `frontend-testing`, `frontend-ui-design`.

**Verification:**

- Run from `apps/api`: `bun test --serial src/test/forecast/forecast.service.test.ts src/test/forecast/forecast.routes.test.ts` → Forecast service and route suites pass against `.env.test` DB/Redis.
- Run from `apps/api`: `bun run gate` → conventions, architecture and typecheck pass.
- Run from `apps/web`: `bun run gate` → conventions, architecture, typecheck and logic tests pass.
- Run from `apps/web`: `bun run test:ui` → existing UI suite remains green; do not remove or repartition existing tests.
- Run from repository root: `git diff --check` → no whitespace errors; review `git status --short` and diff to ensure only scoped files changed.

- [ ] Record baseline/final commands and results. If backend tests cannot reach local Postgres/Redis in the sandbox, follow `backend-testing` escalation instructions; do not replace the real test DB with mocks or skip the tests.
- [ ] Invoke `backend-security-review` and `frontend-security-review` as fixed gates; present findings and stop for the user's approval before applying any review findings or continuing.
- [ ] Invoke `backend-code-review` and `frontend-code-review` as fixed gates after tests/gates; present findings and stop for the user's approval before applying fixes or claiming completion.
- [ ] Complete focused source-level visual comparison of the Others table with Forecast Master; explicitly report that browser/UAT QA was not run because the user declined it.

## Self-review Coverage

- Bulk reset request, response, permission, transaction, audit and Others-only server boundary: Tasks 2–4.
- Start-period-forward reset, historical preservation, finalized preservation and skipped counts: Tasks 2–3.
- Frontend service/action, notifications, cache invalidation and confirmation: Tasks 5–7.
- Table selection, current-page selected rows, selection reset, sorting, permissions and Master consistency with Others-specific columns retained: Task 7.
- Database/shared contract no-change evidence: Task 1.
- Existing contract docs and Postman entry: Task 8.
- Tests, typecheck, package gates, security/code-review gates, and user-requested no-UAT boundary: Task 9.
- Spec gap check: none. Plan contains no migration, shared DTO, UAT, or unrelated Forecast Master behavior changes.
