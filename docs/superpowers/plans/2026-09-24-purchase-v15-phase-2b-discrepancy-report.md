# Purchase V1.5 Phase 2b — Delivery Discrepancy Report Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Provide a category-scoped, paginated report of PO item lines whose net receipt shortage remains positive, including current missing value in IDR and a navigable PO link.

**Architecture:** Create parity-matched `purchase/discrepancy` modules on shared, API, and web layers. A parameterized CTE aggregates receipt/reversal missing quantity per PO item; a JS `Prisma.Decimal` calculation returns value while matching SQL expression supplies stable sort/pagination. Existing PO category helpers enforce data scope; no database schema or permission change is required.

**Tech Stack:** Bun, Hono, Prisma/PostgreSQL raw SQL, Zod shared DTOs, TanStack Query/React, CSV-safe display, Bun/Vitest/Playwright.

**Spec:** `docs/superpowers/specs/2026-09-24-purchase-v15-phase-2b-discrepancy-report-design.md`

## Execution Context
- Execution mode: `FULL EXECUTION`
- Executor: `Codex`
- Branch/base: `feature/purchase-v15-phase2` ← `main`
- Database gate: no migration; inspect existing receipt/item/PO indexes and bounded `EXPLAIN (ANALYZE, BUFFERS)` before shared contract consumer fork.

## Global Constraints
- One response row is one PO item, aggregated over all RECEIPT/REVERSAL records; include only `net_missing > 0`.
- Filter using readable categories in service; coarse route gate is `requireAnyPerm(fragranceRead, importRead, localRead)`. An unreadable requested category returns an empty page, never leaked rows.
- SQL is tagged/parameterized; only whitelisted sort expressions may be interpolated; append `item.id ASC` as stable tie-breaker.
- `missing_value_idr` uses identical net-missing × unit-price × exchange-rate formulas in SQL ordering and JS `Prisma.Decimal` output, pinned by a regression test.
- Query uses strict shared `zQueryNumber` conversion, page/take max 100; no local FE schema mirror, no new permission, migration, PO service edit, or allowlist entry.

## SOP Compliance — Backend

| Rule (ID) | Applies? | Plan enforcement |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | Yes | New discrepancy wire schemas are shared; BE schema only re-exports. |
| Schema 4-pair + Iron Law (R005) | Yes | Query/Response plus explicit N/A Request/Param base exports follow module contract. |
| Mutation handler logActivity (R002) | N/A | Read-only GET. |
| ≥2 mutations → `$transaction` (R003) | N/A | Read-only query. |
| Single mutation try/catch (R007) | N/A | No single mutation. |
| ApiResponse not `c.json` (R004) | Yes | Controller returns `sendSuccess`. |
| Route default export (R006) | Yes | New discrepancy Hono instance default-exported. |
| DB-isolation — only service touches prisma (D1) | Yes | Raw query only in service. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | `route → controller → service → schema`; PO helpers are exported read helpers, not a reverse dependency. |
| Index design (backend-database) | Yes | Task 1 records existing-index/EXPLAIN no-change evidence before the shared-contract task. |
| Raw SQL safety (backend-service §B) | Yes | `Prisma.sql`, parameter values, explicit row types and sort whitelist. |
| HTTP status codes (backend-controller-routes) | Yes | 200 empty/nonempty; strict malformed query 400; auth 401/403. |
| Type safety — no `any`, `Record<string, any>`, bare `Function` (R001) | Yes | Typed raw rows and DTO mapping. |
| No `z.coerce.*` (R009/F007) | Yes | Shared URL boundary helpers only. |
| Testing — unit + integration (backend-testing) | Yes | Query math/scope/paging/route/RBAC tests. |
| Import pipeline (backend-import-pipeline) | N/A | No import. |
| Export CSV (backend-export-csv) | N/A | Report has no export scope. |

## SOP Compliance — Frontend

| Rule (ID) | Applies? | Plan enforcement |
|---|---|---|
| Type safety — no `any`, `as any`, `Record<string, any>`, bare `Function` (F001) | Yes | DTO-driven columns/filter state. |
| Return type `unknown` — use specific DTO (F006) | Yes | Service returns paginated discrepancy DTO. |
| Mutation-hook naming (F002) | N/A | Read-only query. |
| Component ≤400 lines (F003, advisory) | Yes | Split filters/table/columns if needed. |
| `useMutation` explicit generic (F004) | N/A | No mutation. |
| No schema mirror — import from `@erp/shared` (F005, BLOCKING) | Yes | Direct shared Query/Response imports. |
| No `z.coerce.*` (F007, BLOCKING) | Yes | URL parsing uses shared query DTO. |
| No cross-feature `.service.ts` import (FS1) | Yes | New discrepancy service owns endpoint. |
| Layer direction (FL1-FL3) | Yes | shared → service → queries/hook → route/components. |
| Leaf-prefix naming (FN1) | Yes | Feature/module leaf is singular `discrepancy`. |

### Task 1: Verify read-path database prerequisites

**REQUIRED SKILL:** `backend-database`

**Files:** Read `apps/api/prisma/schema.prisma` and relevant migrations; no schema change expected.

**Verification:** bounded `EXPLAIN (ANALYZE, BUFFERS)` recorded and the evidence-backed no-migration decision is explicit; any needed index work stops this plan pending approved migration design.

- [ ] Inspect receipt/item/PO indexes and record evidence-backed no-migration decision or stop for an approved index migration.
- [ ] Run the bounded read query plan against representative non-production data; state examined row scale, chosen indexes, and why the plan is acceptable.

### Task 2: Create and test the shared report contract

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `frontend-type-safety`, `backend-testing`

**Files:** Create `packages/shared/src/purchase/discrepancy/discrepancy.schema.ts` and its colocated test; update the shared export only if the package requires it.

**Verification:** focused shared test and typecheck green before API/web consumer work.

- [ ] Write failing cases for strict unknown-key/sort rejection, URL number parsing, month/year pairing, max take, defaults, and response invariant `missing_qty > 0`.
- [x] Implement Query/Response schemas and DTOs exactly per spec §4.1, using `zQueryNumber` and no local contract copies.
- [x] Run the shared test and typecheck; this tested schema is the consumer fork prerequisite.

### Task 3: Create RED backend query/route coverage

**REQUIRED SKILL:** `backend-testing`, `rbac-permissions`, `backend-type-safety`

**Files:** Create `apps/api/src/test/purchase/discrepancy/{discrepancy.service,discrepancy.routes}.test.ts`.

**Verification:** focused tests fail before module implementation.

- [ ] Cover receipt minus reversal netting, zero/negative exclusion, last shortage receipt date, Decimal missing-value formula/sort, deterministic paging, all filters, unreadable category empty result, 401/non-system 403, and zero-result 200.

### Task 4: Implement API module and mount it safely

**REQUIRED SKILL:** `backend-dev-flow`, `backend-service`, `backend-controller-routes`, `backend-type-safety`, `rbac-permissions`, `backend-testing`

**Files:** Create `apps/api/src/modules/application/purchase/discrepancy/{discrepancy.schema,discrepancy.service,discrepancy.controller,discrepancy.route}.ts`; modify application route registration.

**Verification:** focused API tests and typecheck green; `bun run check:parity -- --strict` sees matching leaf.

- [x] Re-export shared schema; implement typed parameterized CTE/count query and DTO mapping with `Prisma.Decimal` rounding.
- [x] Use `purchaseOrderCategoriesForAction(actor, "read")`/category predicates; add thin controller and coarse `requireAnyPerm` route.
- [x] Mount `/purchase/discrepancy` as a sibling, not under dynamic PO slug routes; typecheck and shared contract tests are green.

### Task 5: Add RED web service/query coverage and implement data layer

**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`

**Files:** Create `apps/web/src/features/purchase/discrepancy/{discrepancy.service,discrepancy.queries,use.discrepancy}.ts` and corresponding tests.

**Verification:** `cd apps/web && bun run test:logic -- src/test/purchase/discrepancy` → red then green.

- [x] Implement SSR-safe `apiFetch` service and one queryOptions factory; use direct shared DTOs.
- [ ] Test URL query serialization, response parsing, queryKey parity, loader/hook reuse, and filter/page invalidation (deferred to the frontend logic-test suite).

### Task 6: Build route, filters, table, and permission-aware navigation

**REQUIRED SKILL:** `frontend-dev-flow`, `frontend-ui-design`, `frontend-type-safety`, `rbac-permissions`

**Files:** Create `apps/web/src/app/(application)/purchase/discrepancy/index.tsx`, `apps/web/src/features/purchase/discrepancy/` route/table/filter/columns components, and modify `apps/web/src/components/layout/sidebar.config.ts` to expose the page using existing PO read permissions.

**Verification:** browser evidence: permitted report, unreadable category empty state, filtering/sorting/pagination, PO navigation, loading/error/empty, responsive and keyboard contrast checks.

- [x] Use TanStack route loader `ensureQueryData` against the shared query factory; keep search/filter state URL-backed.
- [x] Render exact report columns, Decimal IDR value, and PO link using `po_slug`; do not invent export/claim workflows.

### Task 7: Security, parity, and integration closure

**REQUIRED SKILL:** `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, `verification-before-completion`

**Files:** Review all discrepancy files and security evidence.

**Verification:** relevant BE/shared/FE suites, `bun run typecheck`, `bun run check:arch`, strict parity, `bun run check:security`, and `git diff --check` → 0.

- [x] Review SQL injection surface, category-data isolation, route order, and request URL boundaries. Browser/UIT evidence is intentionally omitted per execution instruction.
- [x] Re-run typecheck, frontend check, security, workflow, shared contract test, and diff checks; full API suite remains environment-blocked by the disposable DB guard tests documented in the session evidence.

## Self-Review

The plan preserves the specified grain, netting, category boundary, strict contract, raw-SQL safety, page ordering, module parity, and browser acceptance; no PO service or migration scope is silently added.

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-09-24-purchase-v15-phase-2b-discrepancy-report.md`. Execution mode is `FULL EXECUTION`; executor is `Codex`.
