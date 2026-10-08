# Outlet Sales Safety Stock Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: `executing-plans` for inline execution, or `subagent-driven-development` for delegated execution after executor selection. Track steps with checkboxes. Do not restart the approved design.
>
> **Plan style (user instruction 2026-10-09):** this plan states files, behavior, contracts, test cases with concrete numbers, and verification. It deliberately contains no implementation code; the executor writes the code. Where a task names a function or field, that name is the binding contract for later tasks.

**Goal:** Add the read-only page `/outlet/sales/safety-stock` that computes outlet Safety Stock per FG from monthly Sales JSON (Thursday-owned Monday–Sunday weeks, sample SD × Z), with user-selectable service level and product scope persisted in `localStorage`.

**Architecture:** Backend reads up to three monthly Sales snapshots (selected month plus neighbors only when a week crosses), enriches with Outlet/FinishGood master by business code, builds weekly totals per outlet × FG, computes SS with pure functions, and returns paginated Detail and Summary views. Shared Zod contracts gate backend and frontend consumers. Frontend uses account-scoped TanStack Query factories and URL state; preferences come from `localStorage`.

**Tech Stack:** Bun 1.3.14, Hono, Prisma/PostgreSQL (read only), existing JSON storage helpers, Zod shared package, TanStack Start/Query/Router, React, shadcn.

## Execution Context

- Execution mode: `FULL EXECUTION` (user selected `1`, 2026-10-09 00:19 WIB)
- Executor: `PENDING` (not yet selected by user)
- Browser verification: `skip` (user selected `2`, 2026-10-09 00:19 WIB); T8 browser steps recorded as "visual behavior unverified".
- Branch: `feature/outlet-legacy-parity`; base/PR target: `main`.
- Approved spec: `docs/superpowers/specs/2026-10-09-outlet-sales-safety-stock-design.md` (commit `5bb3c57d`).
- Plan approval: pending user review.
- Scope: Stage 1 only. Forecast integration (Stage 2) gets its own spec and plan.

## Global Constraints

- Read-only. No Prisma schema change, migration, new table, Redis cache, snapshot, mutation, or `logActivity`. BARDAT is never read.
- Reuse `outlet:sales:read`. No new permission, no seed change.
- Follow spec §10–11 SOP Compliance in full: R001, R004, R005, R006, R008, R009/F007, CS1, D1, L1–L3, N1/N2, B1, C1, C2, S1, F001, F003 (advisory), F005, F006, FS1, FL1–FL3, FN1.
- Query/Response schemas only (GET query-only); Request/Param N/A. No `RequestCreate*`/`RequestUpdate*`. No `z.coerce`; use `zQueryNumber`/`zQueryBool` from the shared boundary helper.
- No cross-feature service import. The snapshot reader is shared through `outlet.shared.ts`, not by importing `view.service`.
- Z comes only from the shared 9-level table; no free Z anywhere (request, storage, UI).
- One file handle and one byte buffer per snapshot for rows and hash. Only ENOENT means "file absent". Corrupt file fails closed (sanitized 5xx). Years outside 2000–2100 are "absent" without calling the path resolver.
- GET responses send `Cache-Control: no-store`. No path, raw file, or stack in any response.
- Backend and shared TDD are mandatory (RED → GREEN → REFACTOR with evidence). Frontend TDD applies to service, query, preferences, state, and hooks; presentation uses browser evidence without placeholder component tests.
- Apply the bounded-execution rules in `docs/conventions/testing-policy.md`: scoped runners first, broad gates once stable, serialize heavy gates, never launch a DB/Redis runner without a recorded test slot, and never reset or seed development data.
- Test slot controller is the root executor. Record owner, PostgreSQL/Redis target, command and session before every DB runner; restore backups and release the slot only after all child processes exit.
- Browser verification: ask the user at execution time whether to run it. A skipped browser step is recorded as "visual behavior unverified", never as pass.
- Open decisions from spec §9 stay visible in code and docs: `MIN_ACTIVE_WEEKS = 3`; unknown/soft-deleted outlets and FG are excluded and counted. Do not silently change them.
- Do not touch the original legacy checkouts. Legacy was verified at GitHub HEAD `894a786` (spec §2); no further legacy work is needed.

## Names that bind across tasks

| Layer | Name | Meaning |
| --- | --- | --- |
| Shared | `SAFETY_STOCK_SERVICE_LEVEL_Z` | Table of the 9 levels → Z (spec §4) |
| Shared | `QueryOutletSafetyStockSchema` / `…DTO` | Query for both endpoints (summary ignores `outlet_code`) |
| Shared | `ResponseOutletSafetyStockSchema` / `…DTO` | Detail response |
| Shared | `ResponseOutletSafetyStockSummarySchema` / `…DTO` | Summary response |
| Shared | `OutletSafetyStockWeekSchema`, `…RevisionSchema`, `…RowSchema`, `…SummaryRowSchema`, `…ReconciliationSchema` (+ DTOs) | Supporting pairs |
| API | `readPeriodSnapshot(kind, year, month)` in `outlet.shared.ts` | Snapshot or `null` (ENOENT only) |
| API | `safety-stock.utils.ts`: `ownedWeeks`, `weeklyTotals`, `calculateSafetyStock`, `MIN_ACTIVE_WEEKS` | Pure functions, no I/O |
| API | `safety-stock.service.ts`: `detail(query)`, `summary(query)` | Functional exports returning shared DTOs |
| Web | `safetyStockQueries.detail/summary(accountScope, query)` | Query factories; root key `["outlet-safety-stock"]` |
| Web | `safety-stock-preferences.ts`: `readPreferences`, `writePreferences`, key `outlet.sales-safety-stock.prefs.v1` | Storage logic |

Spec §7 names the preferences file `safety-stock.preferences.ts`. This plan uses `safety-stock-preferences.ts` and `safety-stock-state.ts` to match the existing `view-state.ts` precedent and FN1; behavior is unchanged.

## File and dependency map

| Task | Owner/files | Depends |
| --- | --- | --- |
| T1 | Root: baseline and prerequisite evidence; no production edit | Approved plan + mode |
| T2 | Shared schema and tests | T1 |
| T3 | API: move snapshot reader to `outlet.shared.ts` (refactor) | T2 tested commit |
| T4 | API: pure week/calculation utils | T2 tested commit |
| T5 | API: service (read, enrich, scope, assemble, sort, paginate) | T3, T4 |
| T6 | API: controller, routes, mount, integration tests | T5 |
| T7 | Web: service, queries, preferences, state, hooks, upload invalidation | T2 tested commit |
| T8 | Web: route, components, sidebar, browser evidence | T7 (T6 for live checks) |
| T9 | Docs: API docs, Postman, UIT, CHANGELOG | T6 + T8 |
| T10 | Security/quality reviews and final gates | T3–T9 |

After T2, backend T3→T5→T6 (with T4 parallel to T3) and frontend T7→T8 are independent consumer tracks. The frontend does not wait for a running API. Root owns integration, approvals, and the evidence ledger. Shared registry/schema edits serialize.

### TASK 1: Baseline and prerequisite verification

**REQUIRED SKILL:** `feature-context-load`, `backend-database`, `backend-testing`, `verification-before-completion`.

**Files:** Read only: `apps/api/prisma/schema.prisma`, `apps/api/src/modules/application/outlet/**`, `apps/web/src/features/outlet/**`, test setup, package scripts. Update this plan's ledger only.

**Verification:** `bun --version`, `git status --short --branch`, then the scoped baseline commands below; every exit recorded before any edit.

- [ ] Confirm branch `feature/outlet-legacy-parity`, clean status, and the selected execution mode.
- [ ] Confirm existing unique indexes on `Outlet.code` and `FinishGood.code`, and indexes on `FinishGood.status`, `category_slug`, `is_others`, `deleted_at`. Record "no migration needed" or stop and report.
- [ ] Confirm shared exports for `FGStatus`, `zQueryNumber`, `zQueryBool`, and how list-valued query params are handled today. Record the chosen format for `status` and `category_slug` lists (spec §5: comma-separated) before T2.
- [ ] Validate test DB/Redis identity without printing credentials; reserve the exclusive slot; back up before any destructive suite setup.
- [ ] Run baselines: shared `bun run check` and `bun run test`; API `bun run gate` plus the focused `src/test/outlet/view/` and `src/test/outlet/upload/` suites with the validated test env; web `bun run check` and `bun run test:logic src/test/outlet/`. A failing baseline is diagnosed before code, not hidden.
- [ ] Restore backups, release the slot after all child processes exit, record commands and results.

### TASK 2: Shared contract

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `backend-testing`.

**Files:** Create `packages/shared/src/outlet/safety-stock/safety-stock.schema.ts` and `safety-stock.schema.test.ts`. Add a barrel export only if the existing convention requires it.

**Verification:** From `packages/shared`: `bun test src/outlet/safety-stock/` then `bun run check`.

Contract to implement (spec §4–6):

- Service-level table: 80, 85, 90, 95, 97.5, 98, 99, 99.5, 99.9 with the exact Z values in spec §4. Query accepts only these levels; default 80.
- Query: `month` 1–12, `year` 2000–2100, `service_level`, `status` (non-empty list of `FGStatus`, default `ACTIVE,FAVOURITE`), `category_slug` (comma-separated FG category slugs, optional; matches the existing FG list filter because the shared category response carries no id), `include_others` (default true), `outlet_code` (≤50), `product_code` (≤100), `search` (≤100), `page` (default 1), `take` (default 50, max 100), `sortBy` (whitelist), `order` (default asc). Empty strings normalize to absent. Indonesian messages.
- Detail response and Summary response fields exactly as spec §6. Invariants enforced in the schema: 4 or 5 weeks; each row's `weeks` length equals the week count; `has_data` agrees with revisions (data present means at least the selected month has a non-null revision); `rows.length ≤ take` and `≤ total`; `safety_stock` is a non-negative integer; nullable ratios/buffers; `delta = counted − calendar`.

RED cases (write first, watch fail):

- [ ] Query: accepts defaults; rejects level 82, month 13, year 1999, empty `status`, unknown status, non-positive `category_slug`, `take` 101; empty `outlet_code` becomes absent; `include_others` parses `true`/`false` only.
- [ ] Response: rejects 3 or 6 weeks, row `weeks` length mismatch, negative or non-finite numbers, non-integer `safety_stock`, `has_data: true` with no selected-month revision, and `has_data: false` with non-empty data.
- [ ] Z table: each of the 9 levels maps to the exact Z; no other key exists.
- [ ] GREEN, refactor, then commit the tested contract. Record the commit SHA as the consumer fork gate.

### TASK 3: Move the snapshot reader to the shared outlet helper

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`.

**Files:** Modify `apps/api/src/modules/application/outlet/outlet.shared.ts` (receives `ACTIVE_JSON_MAX_BYTES`, `OutletSnapshot`, `parseSnapshot`, and the new `readPeriodSnapshot`); modify `view/view.shared.ts` (remove or re-export) and `view/view.service.ts` (consume the shared helper). Extend `apps/api/src/test/outlet/view/view.snapshot.test.ts`; do not change upload behavior.

**Verification:** API `NODE_ENV=test bun test --serial src/test/outlet/view/ src/test/outlet/upload/` with the approved test env, then `bun run check`.

- [ ] Run the view and upload suites first and confirm they pass unchanged (pre-refactor evidence).
- [ ] RED for `readPeriodSnapshot`: returns `null` only for ENOENT; any other I/O error is a sanitized `StorageError`; corrupt/empty/wrong-period/duplicate-tuple files fail closed; a year outside 2000–2100 returns `null` without touching the path resolver; revision and rows come from the same bytes.
- [ ] Implement by moving the existing logic, not rewriting it. `readBoundedFile` stays in `lib/atomic-json-file.ts` and `lib` must not import modules (B1).
- [ ] GREEN; the full view and upload suites still pass with no behavior change; architecture/convention checks pass (N1/N2, S1, C1/C2). Commit as a refactor.

### TASK 4: Pure week assignment and calculation

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`.

**Files:** Create `apps/api/src/modules/application/outlet/safety-stock/safety-stock.schema.ts` (shared re-export only) and `safety-stock.utils.ts`; create `apps/api/src/test/outlet/safety-stock/safety-stock.weeks.test.ts` and `safety-stock.calc.test.ts`.

**Verification:** API `bun test src/test/outlet/safety-stock/safety-stock.weeks.test.ts src/test/outlet/safety-stock/safety-stock.calc.test.ts` then `bun run check`. Pure tests need no DB or Redis.

Behavior (spec §4): `ownedWeeks(year, month)` returns one week per Thursday of that month, each Monday–Sunday, plus which neighbor periods are needed. `weeklyTotals` assigns rows to weeks and returns zero for weeks without rows. `calculateSafetyStock` implements sample SD, CEIL, buffer, and the quality flags. No I/O, no Prisma, no dates from the clock (current date is a parameter).

RED cases with expected values (calendar facts verified from 1 Jan 2026 = Thursday):

- [ ] Oct 2026 → 5 weeks starting 2026-09-28, 10-05, 10-12, 10-19, 10-26; needs September (first Monday is 28 Sep) and November (last Sunday is 1 Nov).
- [ ] Nov 2026 → 4 weeks starting 11-02, 11-09, 11-16, 11-23; last Sunday 11-29; needs neither neighbor.
- [ ] Jan 2026 → 5 weeks; first week starts 2025-12-29 (needs December 2025); last week ends 2026-02-01 (needs February).
- [ ] Dec 2026 → 5 weeks; first Monday 11-30 (needs November 2026) and last week ends 2027-01-03 (needs January 2027). Verified with an independent calendar computation.
- [ ] Feb 2026 → 4 weeks starting 02-02; last Sunday 03-01 (needs March). Feb 2028 (leap) → 4 weeks, first Monday 01-31 (needs January 2028), last Sunday 02-27 (no February neighbor needed). Verified with an independent calendar computation.
- [ ] Boundary year: Jan 2000 needs December 1999, treated as absent; Dec 2100 needs January 2101, treated as absent.
- [ ] Every day of 2026 lands in exactly one week, and each week is owned by exactly one month (property check across consecutive months: no day lost, none counted twice).
- [ ] Calculation: weeks `[11,9,15,10]` at 80% → mean 11.25, sample SD ≈ 2.63, SS 3, buffer ≈ 0.2667. Weeks `[10,10,10,10,20]` at 80% → mean 12, SD ≈ 4.4721, SS 4 (n = 5 uses `n − 1`). All zeros → SS 0, buffer `null`. Constant weeks → SD 0, SS 0.
- [ ] No rounding before CEIL: a case where rounding SD to two decimals would change the CEIL result.
- [ ] Summary aggregation: two outlets with identical `[11,9,15,10]` → SS 6 (CEIL per outlet, summed), not CEIL of the combined SD.
- [ ] Ratio and buffer percentage return `null` when the denominator is zero.
- [ ] `insufficient_history` true when fewer than `MIN_ACTIVE_WEEKS` (3) weeks have quantity > 0; false at exactly 3.
- [ ] `incomplete` for a week whose Sunday is after the supplied "today" (Asia/Jakarta calendar date) and for a week needing an absent neighbor file.
- [ ] GREEN, refactor, commit.

### TASK 5: Service — read, enrich, scope, assemble

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`.

**Files:** Create `apps/api/src/modules/application/outlet/safety-stock/safety-stock.service.ts`; create `apps/api/src/test/outlet/safety-stock/safety-stock.service.test.ts`.

**Verification:** API `NODE_ENV=test bun test --serial src/test/outlet/safety-stock/safety-stock.service.test.ts` with the approved test targets; then `bun run gate`.

Behavior (spec §3–5), functional exports `detail(query)` and `summary(query)`, explicit return DTO types, Prisma only here (D1):

- [ ] RED fixtures using a temporary storage root with Sales JSON for three consecutive months, plus test-DB outlets and FGs covering each `FGStatus`, two categories, `is_others` true/false, and a soft-deleted outlet and FG.
- [ ] Reads the selected month, and neighbor files only when `ownedWeeks` says a week crosses. An absent neighbor marks the affected weeks `incomplete` and the call still succeeds. An absent selected month returns `has_data: false` with empty data. A corrupt file anywhere returns a storage error.
- [ ] Master lookup is batched by business code (1000 per query) with no per-row queries. Unknown or soft-deleted outlet/FG are excluded and counted in the two `excluded_unknown_*` fields.
- [ ] Scope: default status gives only ACTIVE and FAVOURITE; selecting NEW_LAUNCHING, DISCONTINUE, or PENDING adds them; category and `include_others` filter as specified; `search` is case-insensitive over outlet/FG code and name; `outlet_code` applies to detail only.
- [ ] Only pairs with at least one Sales row in the week range appear; a row with quantity 0 still makes the pair appear with SS 0.
- [ ] Summary: per-FG SS equals the sum of per-outlet CEIL values, `outlet_count` counts contributing outlets, and the outlet filter is ignored (the echoed query drops it).
- [ ] Ordering: status group (ACTIVE/FAVOURITE, then NEW_LAUNCHING, then DISCONTINUE/PENDING) before pagination, then `sortBy`, then outlet code, then FG code. Totals and reconciliation are computed before pagination, so changing page never changes totals.
- [ ] Reconciliation: `calendar_month_sales` is the filtered sum of the selected month's file; `counted_week_sales` is the filtered sum over all owned weeks; `delta` is their difference and is non-zero in a boundary-week fixture.
- [ ] Response passes the shared response schema before returning. Revisions list one entry per file used.
- [ ] GREEN, refactor, commit.

### TASK 6: HTTP adapters, routes, mount

**REQUIRED SKILL:** `backend-controller-routes`, `backend-type-safety`, `rbac-permissions`, `backend-testing`.

**Files:** Create `safety-stock.controller.ts` and `safety-stock.route.ts` in the same folder; modify `apps/api/src/modules/application/outlet/outlet.route.ts` (mount before the existing `/sales` view mount and before `/:slug`); create `apps/api/src/test/outlet/safety-stock/safety-stock.routes.test.ts`.

**Verification:** API `NODE_ENV=test bun test --serial src/test/outlet/safety-stock/safety-stock.routes.test.ts src/test/outlet/view/view.routes.test.ts` with isolated targets; then `bun run gate`.

- [ ] RED with real authenticated requests: `GET /api/app/outlet/sales/safety-stock` and `.../summary` return 200 and parse against the shared response schema; no token → 401; a non-system user without `outlet:sales:read` (including upload-only and BARDAT-read-only) → 403; invalid query (level, month, empty status) → 422; absent file → 200 empty; corrupt file → sanitized 5xx with no path in the body.
- [ ] Controller: read validated query, call the service, set `no-store`, `sendSuccess` with 200. Route: `requirePerm("outlet:sales:read")` before `validate("query", …)`, default export per R006.
- [ ] The new mount must not shadow `/sales/grid` or `/sales/upload`; regression-test both plus the master `/:slug` route.
- [ ] GREEN, commit.

### TASK 7: Frontend transport, queries, preferences, state

**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-schema-dto`, `frontend-type-safety`, `frontend-testing`.

**Files:** Create in `apps/web/src/features/outlet/safety-stock/`: `safety-stock.service.ts`, `safety-stock.queries.ts`, `safety-stock-preferences.ts`, `safety-stock-state.ts`, `use.safety-stock.ts`. Modify `apps/web/src/features/outlet/upload/use.upload.ts` (invalidate the new query root after a successful Sales upload). Create tests in `apps/web/src/test/outlet/safety-stock/` and extend `use.upload.test.tsx`.

**Verification:** Web `bun run test:logic src/test/outlet/safety-stock/ src/test/outlet/upload/` then `bun run check`.

- [ ] RED/GREEN for the service: path and query-string mapping (including list params), shared response parsing, `ApiClientError` on failure. No local wire mirror (F005).
- [ ] Queries: separate Detail and Summary factories; key = root, account scope, tab, and all normalized filters; `staleTime` 0 and refetch on mount and focus like the existing view factory.
- [ ] Preferences: read returns defaults for missing, malformed, wrong-type, wrong-version, or unknown-level values and when storage throws; write never throws; defaults are not written until the user changes something; stored values never include a Z, only the level.
- [ ] State: URL normalization (empty → absent, Jakarta current period default, page reset to 1 on any filter change, scope written explicitly to the URL, URL wins over storage), and a one-time clamp of an out-of-range page.
- [ ] Upload invalidation: only on successful Sales upload, not on preview or error; BARDAT upload does not invalidate.
- [ ] GREEN; account switch never shares cache; commit.

### TASK 8: Page, components, navigation, browser evidence

**REQUIRED SKILL:** `frontend-dev-flow`, `frontend-ui-design`, `frontend-query-hooks`, `frontend-type-safety`, `rbac-permissions`, `component-refactoring` (if any component nears 400 lines), `webapp-testing`.

**Files:** Create route `apps/web/src/app/(application)/outlet/sales/safety-stock.tsx`; create components under `apps/web/src/features/outlet/safety-stock/components/` (entry, scope/service-level panel, detail table, summary table, reconciliation block, badges); modify `apps/web/src/components/layout/sidebar.config.ts` and extend `apps/web/src/test/layout/sidebar.permissions.test.ts`. Read `docs/DESIGN.md`, `apps/web/src/styles.css`, and reuse existing shadcn/app components and the view page patterns.

**Verification:** Web `bun run check`, `bun run test:logic src/test/layout/sidebar.permissions.test.ts`, `bun run build`; plus the browser evidence ledger.

- [ ] Route guard `PERMISSIONS.outlet.salesRead`; thin route with shared `validateSearch`, `loaderDeps`, and a loader that uses the same account-scoped factory as the hook. Missing period redirects to the current Jakarta period like the Sales view.
- [ ] Two tabs (Detail Outlet, Ringkasan Produk). The outlet filter is disabled on the Summary tab with the "seluruh outlet" scope stated.
- [ ] Panel for service level (each option shows its Z) and scope (status, category, Others), persisted through the preferences module; the effective values are always in the URL.
- [ ] Detail table with grouped week columns showing week start dates; status badges (New Launching, Discontinue, Pending); "histori kurang" and "minggu tidak lengkap" badges; reconciliation block explaining that boundary weeks cause `delta ≠ 0`; the simulation note from spec §4; nullable values render as an em dash.
- [ ] Loading, empty ("belum ada upload" vs "filter tanpa hasil"), and error-with-retry states; sidebar leaf under Sales with the parent union including the read key; no write handlers anywhere.
- [ ] Ask the user whether to run the browser check. If yes: verify URL → network request → parsed JSON → rendered values, filter and page flow, reload/back/forward, `localStorage` persistence across reload, 375px and desktop layout, keyboard/focus, contrast in light and dark, and a Sales re-upload refresh. Record screenshots and request paths without tokens. If no: record "visual behavior unverified".
- [ ] Commit UI only after scoped gates pass.

### TASK 9: Documentation

**REQUIRED SKILL:** `module-documentation`, `postman:api-documentation`, `verification-before-completion`.

**Files:** Create `apps/api/docs/application/outlet/safety-stock/README.md` and `frontend-integration.md`; create `docs/testing/outlet-sales-safety-stock-fe-uit.md`; modify the Postman collection `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (new requests under the existing Outlet folder), `CHANGELOG.md`, and any TODO or product-status document that the previous outlet view task updated.

**Verification:** API `bun run postman:validate`; root `bun run check:workflow`, `bun run check:parity`, `git diff --check`, and a reference scan.

- [ ] Document the real shared schemas, both endpoints with auth, query, response, and error table; the week rule with the Oct/Nov 2026 example; the formula; the difference from legacy (spec §2 table) stated plainly, with no parity claim; and the open decisions.
- [ ] Postman: Detail and Summary requests with Bearer variable, query defaults, and status/schema assertions. No cloud push.
- [ ] UIT document covers RBAC, URL/request/render proof, `localStorage` persistence, boundary weeks, loading/error/empty, responsive, and accessibility, with honest sign-off status.
- [ ] CHANGELOG Added entry; mark completed checklist items. No unrelated docs rewrites. Commit.

### TASK 10: Security, quality, final verification

**REQUIRED SKILL:** `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, `requesting-code-review`, `receiving-code-review`, `verification-before-completion`.

**Files:** Create `docs/superpowers/reviews/2026-10-09-outlet-sales-safety-stock-{be-security-evidence,fe-security-evidence,verification}.md`; update this plan's ledger. Fix only verified, scoped findings.

**Verification:** Fresh shared, API, and web gates/tests/builds plus root workflow, parity, and security checks, with actual exits recorded separately from browser and remote CI.

- [ ] Backend review: path safety (no user path input), read bounds, auth on both routes, error leakage, master exclusion behavior, no mutation. Frontend review: storage validation, cache and account separation, URL-state injection, escaped cell rendering. Present findings and honor the fixed checkpoint before fixes.
- [ ] Spec-compliance review then quality review, then a whole-branch review from base to HEAD. Rerun only evidence affected by fixes.
- [ ] Run shared `bun run gate`; API `bun run gate`, `bun run test`, `bun run build`; web `bun run gate`, `bun run test:ui` if UI tests exist, `bun run build`; root `bun run check:workflow`, `bun run check:parity`, `bun run check:security`, `git diff --check`.
- [ ] Restore test backups after all runner children exit and release the lease. Confirm a clean intended diff and no credentials. Report implementation, browser, docs, and remote-CI status separately; do not equate a passing build with UI verification.

## Verification ledger

| Scope | Owner | Command/target | Status/evidence |
| --- | --- | --- | --- |
| Planning | Root | workflow/parity/diff checks | Pending |
| DB prerequisite | Root | schema unique/index inspection | Pending |
| Test lease | Root | PostgreSQL/Redis identity + backups | Pending |
| Shared contract SHA | Root | T2 tests/check | Pending |
| Backend | Root | T3–T6 + T10 | Pending |
| Frontend | Root | T7–T8 + T10 | Pending |
| Browser | Root | URL/request/render/UIT | Pending user choice |
| Reviews/docs | Root | T9–T10 | Pending |
| Remote CI | Root | Exact branch workflow | Outside delivery scope unless requested |

## Plan self-review

- Spec §1 → Global Constraints and T1; §2 → T9 docs; §3 → T3, T5; §4 → T4; §5 → T2, T5; §6 → T2, T6; §7 → T7, T8; §8 → test lists in T2–T7 and T10; §9 → Global Constraints and T9; §10–11 → Global Constraints and per-task skills.
- Names in "Names that bind across tasks" are used unchanged in T2–T8. The only deviation from the spec is the preferences/state file naming, stated above.
- No task depends on a running API except live browser checks. Shared tested commit gates both consumer tracks.
- Mode and executor are intentionally `PENDING`. No implementation has started.

## Completion checklist

- [ ] T1 baseline and prerequisites.
- [ ] T2 shared contract and tested fork commit.
- [ ] T3 shared snapshot reader, view/upload regressions green.
- [ ] T4 week assignment and calculation.
- [ ] T5 service.
- [ ] T6 routes and integration tests.
- [ ] T7 frontend logic.
- [ ] T8 page and navigation, browser evidence or recorded skip.
- [ ] T9 documentation.
- [ ] T10 reviews and final gates.
- [ ] Push/PR/remote CI (only if requested).
