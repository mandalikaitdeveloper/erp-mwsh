# Forecast Test Coverage Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close Forecast test gaps `#22`, `#24`, `#25`, `#26`, `#27`, `#28`, `#29`, and `#30` with behavior-focused tests while preserving production behavior.

**Architecture:** Add coverage at the existing boundaries: Hono `app.request()` for backend routes, direct `apiFetch` assertions for frontend services, React Query mutation tests for hooks, pure engine invariants, exact service response semantics, actual TanStack route guards, and isolated shared-schema fixtures. Production files remain unchanged unless a test proves a small boundary fix is necessary and the user approves it. The approved exception is the finalized native-submit guard in `AddRatioPopover` discovered by Task 7.

**Tech Stack:** Bun, Hono, Prisma/Postgres, Redis, Vitest, jsdom, React Testing Library, TanStack Query, TanStack Router, Jotai, Zod.

**Execution status:** Implemented and verified 2026-07-30. Full backend: 1522
passed. Full frontend: 609 passed. Forecast backend targeted: 175 passed.
Shared Forecast schema: 37 passed. Typecheck/check passed in API and web.

---

## File Map

- Modify: `apps/api/src/test/forecast/forecast.routes.test.ts` for HTTP list filtering, sorting, pagination, horizon, and status-anchor behavior.
- Modify: `apps/api/src/test/forecast/forecast.engine.test.ts` for the ETS/THETA matrix and independent invariants.
- Modify: `apps/api/src/test/forecast/forecast.service.test.ts` for exact sales-history periods, zero-fill, rollover, and channel totals.
- Modify: `apps/web/src/test/forecast/forecast.service.test.ts` for six missing `apiFetch` transport contracts.
- Modify: `apps/web/src/test/forecast/use.forecast.test.tsx` for six missing mutation hooks and cache invalidation.
- Modify: `apps/web/src/test/forecast/rbac.test.ts` to execute actual route `beforeLoad` functions.
- Modify: `apps/web/src/test/forecast/components/forecast-components.test.tsx` to make the old popover test interactive.
- Modify: `packages/shared/src/forecast/forecast.schema.test.ts` to isolate invalid `model_used` failure.
- Create only if approved: a small pure production helper file if exact sales-history behavior cannot be tested without exposing a private implementation boundary. Stop and report before creating it.

## Task 1: Add Backend List Route Matrix

**Files:**
- Modify: `apps/api/src/test/forecast/forecast.routes.test.ts` near `describe("GET /api/app/forecast")`.

- [x] **Step 1: Add deterministic route fixtures.**

Seed at least three eligible FGs with distinct code/name values, two anchor-period forecast rows with equal `need_produce`, one different `need_produce`, and horizon rows whose statuses differ after the anchor. Use existing fixture cleanup prefixes and helpers. Ensure the seed data includes the start period used by the request and at least one prior issuance row for sales history.

- [x] **Step 2: Add a pagination test through `app.request()`.**

Request `/api/app/forecast?page=2&take=1&start_month=1&start_year=2026&horizon=2` with `readToken`; assert `200`, `data.page === 2`, `data.take === 1`, `data.items.length === 1`, and `data.query` contains the parsed request values.

- [x] **Step 3: Add search, status, and code-sort tests.**

Use separate requests for code/name search and status filtering. Assert only matching FG codes are returned, `total` reflects the filtered set, and code ascending/descending order is deterministic.

- [x] **Step 4: Add need-produce sort and tie-break assertions.**

Request `sortBy=need_produce` in both directions. Seed equal values and assert the equal-value rows are ordered by ascending `fg_id` as implemented by the service. Do not assert insertion order.

- [x] **Step 5: Add horizon and combined-filter assertions.**

Request a non-default `start_month`, `start_year`, and horizon with search, status, sort, page, and take together. Assert the selected FG is retained even when a later horizon month has a different status, and assert every returned monthly period crosses the expected year boundary correctly.

- [x] **Step 6: Run the focused backend route test.**

Run:

```bash
NODE_ENV=test bun test --serial src/test/forecast/forecast.routes.test.ts
```

Expected: all route tests pass, including the existing auth matrix and the new list cases.

## Task 2: Strengthen Engine Coverage

**Files:**
- Modify: `apps/api/src/test/forecast/forecast.engine.test.ts` in the ETS and THETA describes.

- [x] **Step 1: Define matrix inputs and independent invariants.**

Use explicit cases:

```typescript
const histories = {
  empty: [],
  single: [42],
  allZero: [0, 0, 0, 0],
  rising: [2, 4, 6, 8, 10, 12],
} as const;
```

For each `model` in `ETS` and `THETA`, call `runForecastEngine(model, history, 3)` and assert `modelActuallyUsed`, length `3`, finite values, and values `>= 0`.

- [x] **Step 2: Add zero and single-point semantics.**

Assert empty and all-zero cases equal `[0, 0, 0]`. Assert the single-point case produces three finite non-negative values without requiring an implementation-specific exact value.

- [x] **Step 3: Add rising-trend independent checks.**

Assert the rising case produces finite non-negative values and a non-decreasing forecast where the current engine contract guarantees that behavior. If the observed contract does not guarantee strict monotonicity for one model, assert only the invariant supported by the implementation and document that in the test name.

Add literal independent numerical oracles for ETS nonseasonal, ETS seasonal,
and THETA linear inputs. Expected values are derived in concise test comments
and are not produced by another model or a duplicated recurrence helper.

- [x] **Step 4: Run the focused engine test.**

Run:

```bash
NODE_ENV=test bun test --serial src/test/forecast/forecast.engine.test.ts
```

Expected: existing algorithm checks and the new matrix pass.

Final focused result: `29 pass, 0 fail`.

## Task 3: Strengthen Sales-History Semantics

**Files:**
- Modify: `apps/api/src/test/forecast/forecast.service.test.ts` in the anchor boundary, channel summation, and sales-history describes.

- [x] **Step 1: Replace length-only detail assertions with exact tuples.**

Seed known issuance quantities in the three months before the requested anchor and assert exact output:

```typescript
expect(result.sales_history).toEqual([
  { month: 11, year: 2025, actual_sales: 11 },
  { month: 12, year: 2025, actual_sales: 12 },
  { month: 1, year: 2026, actual_sales: 13 },
]);
```

Use the sales-history fixture with anchor `2026-02` and prior periods
`2025-11`, `2025-12`, and `2026-01`; seed quantities `11`, `12`, and `13` in
those periods, then assert the exact tuple shown above.

- [x] **Step 2: Strengthen January rollover coverage.**

For a January start, assert the anchor is December of the prior year and assert the returned three history periods include the correct October, November, and December year values where the detail/list response exposes them.

- [x] **Step 3: Strengthen zero-fill coverage.**

Seed only one of the three history periods, then assert the missing two periods have the exact expected `{ month, year, actual_sales: 0 }` entries and the present period retains its quantity.

- [x] **Step 4: Strengthen channel summation coverage.**

Seed two channels with distinct quantities for the same FG/month and assert the resulting `actual_sales` equals their sum. Verify at least two months so a wrong grouping key cannot pass accidentally.

- [x] **Step 5: Compare list and detail semantics.**

For one seeded FG and the same anchor, call `detail()` and `get()` and assert their `sales_history` arrays are equal.

For the same FG and anchor, call `detail()` with horizons 1 and 4. Assert
monthly-data lengths 1 and 4 while both responses retain identical exact
three-period sales-history tuples.

- [x] **Step 6: Run the focused service tests.**

Run:

```bash
NODE_ENV=test bun test --serial src/test/forecast/forecast.service.test.ts
```

Expected: all existing service/race tests and exact sales-history assertions pass.

Final focused result: `85 pass, 0 fail`.

## Task 4: Add Frontend Service Transport Tests

**Files:**
- Modify: `apps/web/src/test/forecast/forecast.service.test.ts`.

- [x] **Step 1: Add `upsertSafetyRatio` and `finalize` assertions.**

Mock resolved DTOs, call each function, and assert:

```typescript
expect(apiFetchMock).toHaveBeenCalledWith("/forecast/safety-ratio", {
  method: "PATCH",
  json: { fg_slug: "parfum-a", month: 1, year: 2026, add_ss_ratio: 7 },
});
```

Use the equivalent `/forecast/finalize` payload for finalize.

- [x] **Step 2: Add `resetByFg` and `bulkReset` assertions.**

Assert encoded FG slug path construction and validated numeric search parameters for reset; assert the bulk-reset `PATCH` body is forwarded unchanged.

- [x] **Step 3: Add settings get/update assertions.**

Assert `getSetting()` calls `/forecast/settings` with no options and `updateSetting()` calls the same URL with `PUT` and the exact JSON body. Assert each function returns the mocked value.

- [x] **Step 4: Run frontend service tests with Vitest.**

Run from `apps/web`:

```bash
bun run vitest run --config vitest.config.ts src/test/forecast/forecast.service.test.ts
```

Expected: no `document is not defined` or `vi.mocked is not a function` errors; all tests pass under Vitest 4.

## Task 5: Add Frontend Mutation Hook Tests

**Files:**
- Modify: `apps/web/src/test/forecast/use.forecast.test.tsx`.

- [x] **Step 1: Extend the service mock for all mutation functions.**

Keep the existing service-boundary mocks and add typed resolved values for finalize, delete period, reset FG, bulk reset, safety ratio, and settings update.

- [x] **Step 2: Add exact delegation tests.**

Render each hook with `makeWrapper()`, call `mutate()` with its expected body, await the service mock call, and assert exact variables. For reset FG, assert the hook splits `{ fg_slug, month, year }` into `resetByFg(fg_slug, { month, year })`.

- [x] **Step 3: Add success invalidation assertions.**

Seed a Forecast query key in the wrapper's `QueryClient`, invoke each mutation, await completion, and assert the Forecast query is invalidated/refetchable. For settings update, assert the settings key is invalidated as part of the shared Forecast invalidation behavior.

- [x] **Step 4: Add one error-preservation assertion for the new mutations.**

Reject one service mock with a typed `ApiClientError`, await `isError`, and assert `result.current.error` is the same error object.

Final closure extends this baseline to all six hooks: assert exact returned
payload and notification content on success, plus typed error identity and
exact `errorAtom` content on failure.

- [x] **Step 5: Run the focused hook tests.**

Run from `apps/web`:

```bash
bun run vitest run --config vitest.config.ts src/test/forecast/use.forecast.test.tsx
```

Expected: all hook tests pass under jsdom with the existing setup file.

Final focused result: `28 pass, 0 fail`.

## Task 6: Test Actual Route Guards

**Files:**
- Modify: `apps/web/src/test/forecast/rbac.test.ts`.
- Reference: `apps/web/src/app/(application)/forecast/index.tsx`.
- Reference: `apps/web/src/app/(application)/forecast/settings.tsx`.

- [x] **Step 1: Import the actual route objects.**

Import `Route` from both route files using aliases so the test invokes the route definitions rather than duplicating permission keys.

- [x] **Step 2: Create a route-context helper.**

Build `{ context: { store } }` with a Jotai store containing the current user, matching the shape expected by `beforeLoad`. Keep user fixtures typed as `AuthUser`.

- [x] **Step 3: Invoke list and settings `beforeLoad`.**

Call `Route.options.beforeLoad?.({ context: { store } } as the narrow test context)` for allow, deny, and system-user cases. Assert allowed calls do not throw and denied calls throw the redirect produced by the actual guard.

- [x] **Step 4: Run the route RBAC test.**

Run from `apps/web`:

```bash
bun run vitest run --config vitest.config.ts src/test/forecast/rbac.test.ts
```

If importing the route causes an unavoidable route-tree dependency or requires a production-only adapter, stop here and report the exact issue before any production refactor.

## Task 7: Fix Schema Fixture and Component Regression Test

**Files:**
- Modify: `packages/shared/src/forecast/forecast.schema.test.ts`.
- Modify: `apps/web/src/test/forecast/components/forecast-components.test.tsx`.

- [x] **Step 1: Isolate invalid model failure.**

Change the invalid-model fixture to use three valid `sales_history` entries, then parse with `safeParse` and assert an issue path containing `monthly_data`, index `0`, and `model_used`.

- [x] **Step 2: Make the old read-only test interact with the trigger.**

In the `AddRatioPopover` finalized case, click the trigger first, await the popover content, then assert the save button is absent. Also assert the popover content is present so the test cannot pass without opening the component.

The test exposed a native-submit bypass after `Simpan` was hidden. With user
approval, add a failing Enter/native-submit assertion and then guard the
validated submit callback for `month.status === "FINALIZED"`. Keep the input,
preview, and `Batal` unchanged.

- [x] **Step 3: Run schema and component tests.**

Run:

```bash
bun test packages/shared/src/forecast/forecast.schema.test.ts
cd apps/web && bun run vitest run --config vitest.config.ts src/test/forecast/components/forecast-components.test.tsx
```

Expected: invalid model fails for the model path specifically, and the component test proves the popover was opened.

## Task 8: Refactor Checkpoint and Full Verification

**Files:**
- No production files by default.

- [x] **Step 1: Inspect the diff for accidental production changes.**

Run:

```bash
git diff -- apps/api/src apps/web/src/features apps/web/src/app packages/shared/src
```

Expected: only test files plus the explicitly approved finalized submit guard
in `apps/web/src/features/forecast/components/add-ratio-popover.tsx` changed.
Any other production refactor still requires confirmation.

- [x] **Step 2: Run package-level checks.**

Run:

```bash
cd apps/web && bun run typecheck && bun run check
cd ../api && bun run typecheck && bun run check
```

Expected: typecheck, convention, and architecture checks pass.

- [x] **Step 3: Run the full relevant test suites.**

Run:

```bash
cd apps/web && bun run test
cd ../api && NODE_ENV=test bun run test
cd ../../packages/shared && bun test
```

Expected: frontend, backend, shared, and scoped Forecast suites pass. During
verification, the stale RM route assertion was aligned with the established
shared contract: the bulk eligibility endpoint accepts up to 500 slugs and
rejects 501 with `422`.

- [x] **Step 4: Perform layer reviews.**

Invoke `backend-testing`, `frontend-testing`, `backend-type-safety`,
`frontend-type-safety`, `backend-code-review`, `frontend-code-review`, and
`verification-before-completion` against the final diff. Fix findings only in
scope; do not change unrelated existing worktree changes.

- [x] **Step 5: Inspect final status and diff.**

Run:

```bash
git status --short
```

Expected: only intended Forecast test/spec/plan files are modified, with no whitespace errors.
