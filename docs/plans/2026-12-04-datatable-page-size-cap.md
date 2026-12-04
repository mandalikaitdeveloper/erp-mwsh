# Plan: DataTable page size within the query take cap

Date: 2026-12-04 · Branch: `bugfix/warehouse-stock-page-size` (flow §2.0) · Tier: Full · Job: bugfix (escalated)
Modules: platform (`apps/web/src/components/ui/table/`), screens in forecast, prodev,
integration-client, outlet, me/act-as, warehouse/stock-opname, qc
Origin: issue #694 and its plan mini `docs/plans/2026-12-04-warehouse-stock-page-size.md`

Tier reason: the fix crosses several modules (flow §2: Standard is one module; Full is bigger).
It changes the `@erp/shared` take cap of 7 list queries (contract), their backend services (query
review at take 500), and the web screens. No migration or permission change is planned; an index
migration is possible after the query review.

## Change brief

Every paged list of ADR 0026 §2 takes `take` 1–500 with default 25, like the Forecast lists, and
its query stays cheap at 500 rows. One `zListTake` field in `@erp/shared` sets the cap. The web
keeps the `DataTable` default 10–500 and a shared `parseListSearch` gives a bad URL key its
default. Design: `docs/architecture/0026-paged-list-take-500.md` (approved DESIGN review r2,
`docs/reviews/2026-12-04-datatable-page-size-cap-design-r2.md`); requirements: `## Discovery` below.
Earlier work on this branch: plan mini `docs/plans/2026-12-04-warehouse-stock-page-size.md`
(d54be8f4c). T10 reverts its 10–100 page sizes. Non-goals: list modes, Prodev option lookups,
the Stock Opname item query, integration API v1 cursor lists.

## Per position

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| ARC | Mikael Aditya N | T1, T2a, T2, T12 | Contract SHA committed; records set at the end | BE, FE (contract SHA) |
| BE | Mikael Aditya N | T3–T7, T8a, T8, T17 | API tests green, EXPLAIN in the ledger, BE CODE review APPROVED | ARC (records) |
| FE | Mikael Aditya N | T9, T10, T11a, T11 | Web gate and UI tests green, FE CODE review APPROVED | ARC (records) |
| QA | Mikael Aditya N | T13–T16 | QA report PASS, user black box sign-off | user (end stop) |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | contract | ARC | shared contract | `packages/shared/src/lib/boundary.ts` (+ `boundary.test.ts`); the query and response schemas of ADR 0026 §2 and their `.schema.test.ts`: `warehouse/stock/`, `outlet/stock/`, `warehouse/stock-opname/stock-opname.schema.ts`, `qc/incoming/`, `qc/issue/`, `qc/handover/`, `forecast/settings/history.schema.ts`, `forecast/rm/anchor-group.schema.ts`, `forecast/rm/buffer.schema.ts`, `prodev/prodev.fields.ts` + `projection.schema.ts` + `recommendation.schema.ts`, `integration/client/client.schema.ts`, `me/act-as/act-as.schema.ts`, `user/user.schema.ts` (default 25) | `backend-dev-flow`, `backend-testing` | D10, H06, B04 | New schema tests fail first (500 accepted, 501 rejected, default 25); then `bun run --cwd packages/shared gate` green; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (errors only in the callers listed in N1) | – |
| T2a | contract | ARC | self-review | ledger | `backend-dev-flow` | – | `self-review ARC` ledger row (contract checklist) | T1 |
| T2 | contract | ARC | hand-off | contract SHA in the ledger | none (hand-off) | – | ledger row with the contract SHA; BE and FE start from it | T2a |
| T3 | be | BE | tests | `apps/api/src/test/warehouse/stock/stock.routes.test.ts`, `apps/api/src/test/outlet/stock/stock.routes.test.ts`, `apps/api/src/test/me/act-as/act-as.route.test.ts`, `apps/api/src/test/prodev/prodev.routes.test.ts`, `apps/api/src/test/warehouse/stock-opname/stock-opname.routes.test.ts`, `apps/api/src/test/qc/incoming/incoming.routes.test.ts`, `apps/api/src/test/qc/issue/issue.routes.test.ts`, `apps/api/src/test/qc/handover/handover.routes.test.ts`, `apps/api/src/test/forecast/settings/settings.routes.test.ts`, `apps/api/src/test/forecast/rm/anchor-group/anchor-group.routes.test.ts`, `apps/api/src/test/forecast/rm/buffer/buffer.routes.test.ts`, `apps/api/src/test/integration-client/integration-client.routes.test.ts` (see N1) | `backend-testing`, `backend-endpoint` | T02, D10 | Per list: `take=500` → 200 with `take: 500`, `take=501` → 422, no `take` → 25 (AC3, AC4, AC5); `bun run --cwd apps/api test src/test/warehouse/stock/stock.routes.test.ts src/test/outlet/stock/stock.routes.test.ts src/test/me/act-as/act-as.route.test.ts src/test/prodev/prodev.routes.test.ts src/test/warehouse/stock-opname/stock-opname.routes.test.ts src/test/qc/incoming/incoming.routes.test.ts src/test/qc/issue/issue.routes.test.ts src/test/qc/handover/handover.routes.test.ts src/test/forecast/settings/settings.routes.test.ts src/test/forecast/rm/anchor-group/anchor-group.routes.test.ts src/test/forecast/rm/buffer/buffer.routes.test.ts src/test/integration-client/integration-client.routes.test.ts`; `bun run --cwd apps/api typecheck` | T2 |
| T4 | be | BE | endpoint (service) | `apps/api/src/modules/application/qc/handover/handover.service.ts`, `qc/issue/issue.service.ts`, their service tests in `apps/api/src/test/qc/` | `backend-database`, `backend-testing` | D09, D10, S22, H06 | Test first: the list response of a seeded handover and issue (every aggregate, status and type cases) equals today's output; then the slim list read (N2); `bun run --cwd apps/api test src/test/qc`; API typecheck | T3 |
| T5 | be | BE | endpoint (service) | `apps/api/src/modules/application/qc/incoming/incoming.service.ts`, `apps/api/src/modules/application/purchase/internal/purchase.coverage.shared.ts`, tests in `apps/api/src/test/qc/incoming/` and `apps/api/src/test/purchase/` | `backend-database`, `backend-testing` | D09, L132, H06 | Test first: list output and coverage of a seeded page equal today's; then the slim list read and the array bind (N3); `bun run --cwd apps/api test src/test/qc/incoming src/test/purchase`; API typecheck | T3 |
| T6 | be | BE | endpoint (service) | `apps/api/src/modules/application/prodev/recommendation/recommendation.service.ts`, `apps/api/src/test/prodev/` | `backend-dev-flow`, `backend-testing` | D09 | Existing recommendation tests stay green after `groupByRm` appends in place (N4); `bun run --cwd apps/api test src/test/prodev`; API typecheck | T3 |
| T7 | be | BE | migration | EXPLAIN notes in the ledger; `apps/api/prisma/schema.prisma` + `apps/api/prisma/migrations/<ts>_paged_list_indexes/` only when N5 needs one | `backend-database` | D02, L302, ADR 0026 §3 | EXPLAIN (ANALYZE, BUFFERS) of page and count query per list at take 500 in the ledger (AC8); when a migration exists: `bun run --cwd apps/api test:migration` and `bunx prisma validate` | T4, T5, T6 |
| T8a | be | BE | self-review | ledger, BE security evidence `docs/reviews/2026-12-04-datatable-page-size-cap-be-security.md` | `backend-security-review`, `backend-code-review` | – | `self-review BE` ledger row; security evidence PASS | T17 |
| T8 | be | BE | hand-off | BE CODE review record | none (hand-off) | – | BE CODE review APPROVED (codex luna); hand-off to ARC records | T8a |
| T17 | be | BE | endpoint (service) | `apps/api/src/modules/application/qc/internal/qc.shared.ts` (a helper that says when the categories cover every category), `qc/issue/issue.service.ts`, `qc/handover/handover.service.ts`, tests in `apps/api/src/test/qc/issue/` and `apps/api/src/test/qc/handover/` | `backend-auth`, `backend-database`, `backend-testing` | S01, S05, D09, ADR 0026 §3 (Q1) | Test first: an actor with all three category read keys and `is_system` get the same list and total as today (the literal pins of 209b3abd0 stay green); an actor with one category (for example LOCAL) still does not see an issue or handover that holds a FRAGRANCE lot, and a mixed-category document stays hidden from a two-category actor; `bun run --cwd apps/api test src/test/qc/issue src/test/qc/handover`; API typecheck; EXPLAIN of the count before and after in the ledger (see N6) | T7 |
| T9 | fe | FE | route | `apps/web/src/lib/list-search.ts` (new) + `apps/web/src/test/lib/list-search.test.ts`; routes: `warehouse/$slug/index.tsx`, `user/index.tsx`, `warehouse/stock-opname/index.tsx`, `forecast/settings.tsx`, `prodev/index.tsx`, `integration-client/index.tsx`, `outlet/stock/index.tsx`, `outlet/$slug/index.tsx`, `qc/incoming/index.tsx`, `qc/issue/index.tsx`, `qc/handover/index.tsx`; route tests (`apps/web/src/test/warehouse/warehouse-detail-route.test.ts` 500 → 501; new `apps/web/src/test/prodev/logic/prodev-list-route.test.ts`: `take=500` stays 500, `take=900&search=x` → take 25 and search `x`) | `frontend-route`, `frontend-testing` | FD04, F002 | Test first: `parseListSearch` keeps valid keys and defaults a bad key (AC7); the Prodev route test (AC6); `bun run --cwd apps/web test:logic -- src/test/lib/list-search.test.ts src/test/warehouse src/test/prodev/logic/prodev-list-route.test.ts`; web typecheck | T2 |
| T10 | fe | FE | ui | `stock-section.tsx` (drop `STOCK_PAGE_SIZES`), `anchor-group-section.tsx`, `buffer-section.tsx`, `prodev/components/recommendation/index.tsx` (drop capped `pageLength`); default 20 → 25 in `user/use.user.ts` (`useUserTableState`, ADR 0026 §2), `prodev/use.projection.ts`, `prodev/detail-search.schema.ts`, `prodev/components/recommendation/index.tsx`; `forecast/settings/settings.service.ts` `parsePage` 500; tests: `stock-section.test.tsx`, `anchor-group-section.test.tsx`, `settings.service.test.ts`, `apps/web/src/test/user/use.user.test.tsx` (default 25), `apps/web/src/test/prodev/ui/list.test.tsx` (options include 500; picking 500 asks the list with `take: 500`) | `frontend-ui`, `frontend-testing` | L129, FU06 | UI tests: page-size options 10–500 on warehouse stock and anchor group (AC2, AC9); the Prodev list picks 500 (AC1); `bun run --cwd apps/web test:ui -- <files>`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun scripts/check-parity.ts --strict` | T9 |
| T11a | fe | FE | self-review | ledger, FE security evidence `docs/reviews/2026-12-04-datatable-page-size-cap-fe-security.md` | `frontend-security-review`, `frontend-code-review` | – | `self-review FE` ledger row; security evidence PASS | T10 |
| T11 | fe | FE | hand-off | FE CODE review record | none (hand-off) | – | FE CODE review APPROVED (claude:sonnet); hand-off to ARC records | T11a |
| T12 | docs | ARC | docs | `docs/modules/**` lines marked `ADR 0026, planned` → implemented; ADR 0026 → Accepted; ledger | `module-documentation` | – | `rg -n "ADR 0026, planned" docs/modules` returns nothing; hand-off to QA | T8, T11 |
| T13 | qa | QA | tests | `docs/qa/2026-12-04-datatable-page-size-cap.md` black box: live browser per AC (Haiku, user's Orca split pane) | `frontend-testing` | – | Each AC row PASS with a screenshot path | T12 |
| T14 | qa | QA | tests | same QA report, white box per BR1–BR6 | `backend-security-review`, `frontend-security-review` | – | Each BR row cites its test or EXPLAIN | T13 |
| T15 | qa | QA | self-review | ledger | none (QA checklist: docs/qa/README.md) | – | `self-review QA` row | T14 |
| T16 | qa | QA | hand-off | end stop | none (hand-off) | – | user black box sign-off, then `branch-finish` | T15 |

Notes:

- N1: Callers of the shared caps. Contract tests that assert 101 → error move to 501: `packages/shared/src/outlet/stock/stock.schema.test.ts:20,59`, `warehouse/stock/stock.schema.test.ts:67,138-141`, `warehouse/stock-opname/stock-opname.schema.test.ts:125-128`, `qc/incoming/incoming.schema.test.ts:335`, `me/act-as/act-as.schema.test.ts:46-48`, `prodev/projection.schema.test.ts:179-180`, `prodev/recommendation.schema.test.ts:16-17`. API tests: `apps/api/src/test/warehouse/stock/stock.routes.test.ts:113`, `outlet/stock/stock.routes.test.ts:95`, `me/act-as/act-as.route.test.ts:305`, `prodev/prodev.routes.test.ts:202` (T3). Prodev option schemas keep `prodevPageFields` 1–100 (`options.schema.test.ts` unchanged); the projection list and recommendation use the new list field.
- N2: Present code: `handover.service.ts:354` and `issue.service.ts:297` read `findMany` with the detail include (`handoverInclude` `:97-107`, `issueInclude` `:73-92`). Change (T4): the list reads a `select` of the list columns plus the item rows needed for the aggregates (or a grouped aggregate), with no lot chain, approvals, audit events, or attachments. The mapper output stays equal (`issue.service.ts:122` aggregates).
- N3: Present code: `incoming.service.ts:501` list with `incomingListInclude` (`:150-165`); `purchase.coverage.shared.ts:116` binds `IN (${Prisma.join(ids)})`. Change (T5): slim list select; coverage binds one array (`= ANY(${ids}::<column type>[])`, L132). Other callers of `loadSupplierCoverageForItems` keep their output (grep them in T5).
- N4: Present code: `recommendation.service.ts:38-42` copies the array per push. Change (T6): push into the existing array.
- N6: Q1 (user, 2026-12-04, at the end stop). Present code: `issue.service.ts:319` and `handover.service.ts:374` always add the `every` category filter. Order: T17 runs before T8a and T8; the BE security evidence and the BE CODE review are rerun on the T17 commit (a delta round), and T12 waits for that T8. Change (T17): skip it only when the readable categories equal all of `PurchaseOrderCategory` (`packages/shared/src/enums.ts:89`). Keep the early return for zero categories. No change to detail reads, writes, or `assertLotCategories`.
- N5: EXPLAIN every list of ADR 0026 §2 at take 500 with each filter, search, and sort, on the test database. Known candidates: Stock Opname default sort `updated_at desc` (only `(status, updated_at)` exists) and `document_number` search (no trigram). An index migration is add-only. A worker cannot run `bunx prisma migrate dev`: the main session runs `--create-only`, then the worker reviews and applies it (flow §6.2, `orchestrator` O4).

## Ownership

| Track | May write | Never writes |
|---|---|---|
| contract | `packages/shared/src/lib/boundary.ts` and its test; the schemas and tests named in T1 | `apps/api/src/`, `apps/web/src/` |
| be | `apps/api/src/modules/application/{qc,prodev,purchase/internal}/` files named in T4–T6, `apps/api/src/test/**` files named in T3–T6, `apps/api/prisma/` (T7 only), the BE security evidence | `packages/shared/`, `apps/web/` |
| fe | `apps/web/src/lib/list-search.ts`, the route and feature files named in T9–T10, `apps/web/src/test/**` files named there, `apps/web/src/routeTree.gen.ts`, the FE security evidence | `packages/shared/`, `apps/api/` |
| docs | `docs/modules/**`, `docs/architecture/0026-*`, `docs/architecture/README.md`, this plan | code |
| qa | `docs/qa/2026-12-04-datatable-page-size-cap.md` | code |

## Execution Context

- Plan approved: user, 2026-12-04 (start bundle, flow §5)
- Execution mode: 1 (Full execution, user 2026-12-04)
- Transport: `inline` (subagents for Claude; `codex exec` for terra)
- Orchestrator: none
- Doc author: claude:opus (this session)
- Doc reviewer: codex:gpt-6-luna high
- Main executor (contract and be): claude:sonnet (user, 2026-12-04)
- Parallel executors: be = claude:sonnet (with contract); fe = codex:gpt-6.1-terra (user, 2026-12-04; short path-only spec, L391)
- Code reviewer: be = codex:gpt-6-luna medium; fe = claude:sonnet medium, read-only (user, 2026-12-04)
- Review cap: 5 per stage
- Finish: push + PR to `main` + CI check (user, 2026-12-04)
- GitHub tracking: no (user, 2026-12-04)
- Team mode: solo
- Positions: SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N
- QA report: `docs/qa/2026-12-04-datatable-page-size-cap.md` (endpoints and screens change)
- Contract SHA: 6359b23eb
- Fork SHA: the contract SHA (FE runs in `/tmp/wh-limit/fe`, a detached worktree)
- Base commit: 9868cdb27
- Environment per track: one worktree, tracks in turn for `apps/api` tests. Dev DB `flamboyan_wh694`, test DB `flamboyan_wh694_test`, test Redis 127.0.0.1:6391 index 2 (own server, no persistence; 6379 indexes 5–15 were in use, L105). FE runs Vitest only

## Discovery

### Problem and impact

- Problem: a list screen offers a page size ("per halaman") above the `take` cap of its query
  schema. A user who picks it gets the route error state, a 400, or a silent reset of the filters.
- Who: every user of the 10 screens below. #694 showed it on Warehouse detail → Stok.
- Outcome: every reachable page-size choice is accepted by its query; a new screen cannot repeat the bug.
- Success signal: no page-size choice above the cap on any screen; a guard test fails on a new violation.
- Non-goals: list modes, infinite lists without a page-size select, caps of screens not named in BR2.

### Codebase findings

- `apps/web/src/components/ui/table/data-table-pagination.tsx:30`: default `pageLength = [10, 25, 50, 100, 250, 500]`; line 40 adds the current `take` to the options.
- `apps/web/src/components/ui/table/data.tsx:423-433`: the select shows whenever `showPagination` is not `false`; `onPageSizeChange` is required.
- Shared `take` caps on table screens are only 100 and 500 (audit of 52 page-size selects, 2026-12-04).
- Cap 500, reachable select, default options: 28 screens, all correct today (for example `packages/shared/src/inventory/fg/fg.schema.ts:149`).
- Cap 100, reachable select, default options (BROKEN, 10):
  1. `apps/web/src/features/forecast/settings/components/history-panel.tsx:352` → `packages/shared/src/forecast/settings/history.schema.ts:107`; route `.parse` throws.
  2. `apps/web/src/features/prodev/components/list/index.tsx:108` → `packages/shared/src/prodev/prodev.fields.ts:14`; route throws.
  3. `apps/web/src/features/integration-client/components/index.tsx:49` → `packages/shared/src/integration/client/client.schema.ts:40`; route throws.
  4. `apps/web/src/features/outlet/stock/components/summary-table.tsx:181` → `packages/shared/src/outlet/stock/stock.schema.ts:8`; route throws.
  5. `apps/web/src/features/outlet/stock/components/stock-card.tsx:230` → same schema; route throws.
  6. `apps/web/src/features/me/act-as/components/act-as-target-table.tsx:99` → `packages/shared/src/me/act-as/act-as.schema.ts:30`; the `/user` route accepts 500, the API answers 400.
  7. `apps/web/src/features/warehouse/stock-opname/components/list/index.tsx:223` → `packages/shared/src/warehouse/stock-opname/stock-opname.schema.ts:141`; route throws.
  8. `apps/web/src/features/qc/handover/components/handover-list-table.tsx:51` → `packages/shared/src/qc/handover/handover.schema.ts:188`; route `safeParse` resets the whole search.
  9. `apps/web/src/features/qc/issue/components/issue-list-table.tsx:77` → `packages/shared/src/qc/issue/issue.schema.ts:213`; same reset.
  10. `apps/web/src/features/qc/incoming/components/incoming-list-table.tsx:92` → `packages/shared/src/qc/incoming/incoming.schema.ts:367`; same reset.
- Fixed on this branch: warehouse stock (`stock-section.tsx`, `$slug/index.tsx` `parseStockSearch`, commit d54be8f4c).
- Local page-size constants exist per screen (`PAGE_LENGTH`, `PAGE_SIZES`, `STOCK_PAGE_SIZES`); no shared one. No arch test checks `pageLength`; one component test does (`apps/web/src/test/forecast/settings/components/anchor-group-section.test.tsx:334`).
- Lesson L129 (`.agents/skills/frontend-ui/references/data-table.md:55`) states the rule as text only. #694 is its repeat.
- Practice: TanStack Router recommends `.catch()` defaults or a fallback so a bad search param does not throw into the error boundary (TanStack Router docs, "Search Params" → validating with Zod, `fallback`/`.catch`). The same-route precedent is `OpnamePageSchema ... .catch(1)` (`apps/web/src/app/(application)/warehouse/$slug/index.tsx:18`).

### Weak points

0. Raising 7 caps reverses recorded D10 decisions (for example `docs/modules/qc/` and `docs/modules/warehouse/` list caps). The user decided it (Q2/Q4); each module doc changes with it.
1. The default of 500 is unsafe: a new screen with cap 100 fails unless its author remembers L129. The text rule failed twice (evidence: #694, the 10 screens).
2. A fix of only the 10 screens leaves no guard; the next screen can repeat it.
3. A default cut to 100 removes the 250/500 choices from 28 screens that support them today, unless those screens pass them explicitly.
4. Old URLs with `take` 250/500 on the 6 throwing routes still open the error state after any page-size fix.

### Business rules

| ID | Rule | Source |
|---|---|---|
| BR1 | A page-size select offers only sizes that the screen's query `take` cap accepts | L129, #694 |
| BR2 | Every paged list in ADR 0026 §2 (the 10 BROKEN rows, Warehouse stock, Anchor group, Buffer, Prodev recommendation) accepts `take` 1–500 with default 25, like the Forecast lists. Its select offers the `DataTable` default 10/25/50/100/250/500 | user, 2026-12-04 ("paged: default 25, bisa dipilih hingga 500"); `docs/modules/forecast/README.md:80` |
| BR3 | Removed: no list keeps cap 100 (user, 2026-12-04) | user |
| BR4 | A URL with an invalid list search key opens the screen with that key's default and keeps the valid keys | user Q3 |
| BR5 | A BR2 list at take 500 reads each page with a bounded number of queries (no per-row query), and its count and page query get an index where EXPLAIN shows a sequential scan or full sort on a growing table (ADR 0026 §3; D02, D09, D10, L302) | user Q2 ("optimalisasi query") |
| BR6 | The `DataTable` default page sizes stay 10/25/50/100/250/500 | user Q2 ("seperti forecast") |

### Acceptance criteria

| ID | BR | Given / When / Then |
|---|---|---|
| AC1 | BR1, BR2 | Given the Prodev list, when the user picks 500, then the list loads without an error state |
| AC2 | BR2 | Given Warehouse detail → Stok, when the user picks 500, then the list loads 500 rows per page without an error |
| AC3 | BR2 | Given `GET /api/app/warehouse/:slug/stock?take=500`, then 200 with `take: 500`; with `take=501`, then 422 `VALIDATION_ERROR` (status from the route tests, L292) |
| AC4 | BR2 | Each other BR2 list: `take=500` → 200; `take=501` → 422; no `take` → 25 rows |
| AC5 | BR2 | Given `GET /api/app/me/act-as/targets?take=500` (opened from the User list), then 200 |
| AC6 | BR4 | Given `/prodev?take=500&search=x`, when the page opens, then it shows take 25 and search `x`, not the error state |
| AC7 | BR4 | Negative: given `/qc/incoming?take=900&<valid filter>`, when the page opens, then the filter stays (no full reset) and take is the default |
| AC8 | BR5 | Each BR2 list read at take 500 has no per-row query (N+1 review by hand, T09: no statement-count helper) and its EXPLAIN (ANALYZE, BUFFERS) at take 500 is in the ledger; a sequential scan or full sort on a growing table gets an index (ADR 0026 §3) |
| AC9 | BR6 | Given the FG inventory list (cap 500), when the user opens "per halaman", then 250 and 500 are present |

### Abuse cases

- A crafted URL with a huge `take`: the backend `validate` stays the authority (cap 100/500); the client fallback never widens a value.

### Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | #694, audit 2026-12-04 |
| C2 | Actors, permissions, scope | N/A | no permission change |
| C3 | Scope and non-goals | Clear | user Q2–Q4 |
| C4 | Rules and examples | Clear | BR1–BR6, AC1–AC9 |
| C5 | Data, lifecycle, delete | N/A | read only |
| C6 | States and transitions | N/A | none |
| C7 | UX flow and list mode | Clear | list modes unchanged; screens listed above |
| C8 | Edge, failure, abuse | Clear | Abuse cases above |
| C9 | Integrations, jobs | N/A | none |
| C10 | Non-functional | Partial | BR5: query budget at take 500 is measured in design |
| C11 | Impact on modules, contract | Clear | 7 `@erp/shared` query schemas + response `take` caps; warehouse, outlet, qc services |
| C12 | Terminology | Clear | "per halaman" is the existing UI label |
| C13 | Completion signal | Clear | AC1–AC6 as tests plus live QA |

### Clarifications

#### Session 2026-12-04

- Include the other screens in this branch? → Yes, on this branch (user).
- Run shape → Inline; fe executor `codex:gpt-6.1-terra`; doc reviewer `codex:gpt-6-luna` high; GitHub tracking: no; finish: push + PR to `main` + CI check (user).
- Live QA before the PR → yes, Haiku; stop app-ascloth on port 3001 (user).
- CODE reviewer for the fe track (terra code) → `claude:sonnet` medium, read-only (user).
- Default page sizes → like Forecast; lists need up to 500 → raise the cap with the latest rules and query optimization (user).
- Which lists need 500 → Warehouse stock, Outlet stock (2 tables), Stock Opname list, QC incoming, issue, handover (user).
- Old URLs → shared per-key fallback helper on every listed route (user).
- Which lists → all 11 lists that reject `take` above 100 (user).
- Default → 25 for every list this branch changes (user).
- Forecast settings history shares the URL `take` with Anchor group and Buffer → raise all three to 500 (user).
- Prodev → "seperti Rekomendasi/Forecast untuk paginated, disesuaikan dengan optimalisasi" (user). Read as: the projection list and the recommendation tab take 1–500, default 25; the option lookups (comboboxes) keep 1–100. Shown in the start bundle for correction.
- Index migration → allowed only when EXPLAIN needs it; add-only, rehearsed on a `_test` database (user).
- Earlier answer "4 lists keep cap 100" and the ASSUMPTION on defaults are replaced by the two answers above.
- Warehouse stock: the 10/25/50/100 limit of commit d54be8f4c is reverted to the `DataTable` default; its URL fallback stays.

### Ready

Ready: 2026-12-04, user

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review ARC | plan | claude:opus | 3dc4271ad | plan checklist (`feature-plan`) | 0 | every task has Owner, skill, rules, Verification; AC1–AC9 map to T3, T9, T10, T7, T13; no shared path between tracks |
| build | T1 | claude:sonnet | 4d25968f0 → 6359b23eb | `bun run --cwd packages/shared gate`; `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web --force` | 1 → 0 | RED 18 fail → GREEN 2265 pass; typecheck 3/3. Extra file `packages/shared/src/lib/list-take.contract.test.ts` (table test, inside the contract track); buffer and anchor-group tests also moved 101 → 501. First typecheck without NODE_OPTIONS hit OOM (L067, no lesson) |
| self-review ARC | T2a | claude:opus | 6359b23eb | diff review against ADR 0026 §1–§2 | 0 | `zListTake` 1–500 default 25; option lookups, opname item query, integration outlet option keep 100; response caps widened; widening only, plus defaults 20 → 25 on Prodev, act-as, user (ADR §2) |
| hand-off | T2 | claude:opus | 6359b23eb | contract SHA recorded | 0 | BE and FE start from 6359b23eb |
| build | T3 | claude:sonnet | 57beef40f → f226fcf88 | `bun run --cwd apps/api test` (12 route files of T3) | 0 | 298 pass; typecheck clean. Anchor group answers 400 for `take=501` (route-level `validate(..., 400)`, unchanged; ADR note) |
| build | T4 | claude:sonnet | f226fcf88 → 97bd8231a | `bun run --cwd apps/api test src/test/qc` | 0 | 263 pass; typecheck clean; list `select` for handover and issue |
| build | T5 | claude:sonnet | 97bd8231a → d58f1b3d7 | `bun run --cwd apps/api test src/test/qc src/test/purchase` | 0 | 1607 pass; `= ANY(ids::text[])` (`purchase_order_items.id` is TEXT); callers po, amend, tracking, incoming, arrival green |
| build | T6 | claude:sonnet | d58f1b3d7 → 72be4b0ef | `bun run --cwd apps/api test src/test/prodev` | 0 | 262 pass |
| explain | T7 | claude:sonnet | 72be4b0ef | EXPLAIN (ANALYZE, BUFFERS) page + count at LIMIT 500, scratch clone of the test DB (30k opnames, 30k incomings, 20k issues, 10k handovers, 100k histories, 650k fg_stocks, 162k rm_stocks), raw output `/tmp/wh-limit/explain/explain.txt` | 0 | Seq scan + top-N sort on growing tables: `stock_opnames` default sort (10–26 ms), `qc_incomings` default sort (17–26 ms); seq scan on search: `stock_opnames.document_number`, `forecast_config_histories.actor_email` count (17–20 ms). Indexed or small master tables (no index): warehouse stock, outlet stock detail, history default, QC issue and handover page, anchor, buffer, projection, integration client, act-as. Outlet summary 40–47 ms aggregates all outlets regardless of take. QC issue and handover count 20–50 ms from the category-scope anti-join: not an index problem (open item for the end stop) |
| build | T7 | claude:sonnet | 72be4b0ef → 24b86f60b | `prisma migrate dev --create-only`; `migrate deploy` (test); `bun run --cwd apps/api test:migration`; typecheck; EXPLAIN after | 0 | 4 add-only indexes (3 drift DROPs removed). After: opname default sort 16.7 → 5.3 ms (Index Scan Backward), QC incoming 47.7 → 38.5 ms; trigram indexes unused at 8 % selectivity probes, kept for selective document-number and actor searches [Likely]. test:migration 486 pass |
| merge | T9–T10 | claude:opus | fe track b9cc6660e..f12046d3b → ea0f9cd93..a1888b0e5 | `git cherry-pick` | 0 | same apps/web tree as the reviewed f12046d3b |
| self-review BE | T8a | claude:opus | 41ab8abf9 | `docs/reviews/2026-12-04-datatable-page-size-cap-be-security.md` | 0 | PASS; scope `where` unchanged, tagged SQL only |
| build | T9 | codex:gpt-6.1-terra | 57beef40f → b9cc6660e (fe track) → ea0f9cd93 | `bun run --cwd apps/web test:logic -- src/test/lib/list-search.test.ts src/test/warehouse src/test/prodev/logic/prodev-list-route.test.ts`; web typecheck | 1 → 0 | RED: prodev route fallback, list-search missing; GREEN 26 files 189 tests; typecheck 0. First run refused on a detached HEAD (start-feature gate); rerun on a track branch (lesson candidate) |
| build | T10 | codex:gpt-6.1-terra | b9cc6660e → ab7c8ac86 → 943d97585 | `test:ui` and `test:logic` scoped; `bun run --cwd apps/web gate` | 1 → 0 | RED: page-size and default tests; GREEN UI 355, logic 326; gate 4,277 logic tests. Also changed `use.settings.ts` (anchor and buffer default 25, inside the fe track) |
| review | T11 | claude:sonnet medium | ab7c8ac86, 19d2e64dd, f12046d3b | read-only subagent (CODE fe r1–r3) | 0 | r1 APPROVED with 4 lows (fixed 19d2e64dd), r2 APPROVED with 1 low (fixed f12046d3b), r3 APPROVED; `docs/reviews/2026-12-04-datatable-page-size-cap-code-fe.md` |
| self-review FE | T11a | claude:opus | a1888b0e5 | `docs/reviews/2026-12-04-datatable-page-size-cap-fe-security.md` | 0 | PASS |
| fix | T4 | claude:sonnet | 41ab8abf9 → 209b3abd0 | `bun run --cwd apps/api test src/test/qc/issue src/test/qc/handover`; typecheck | 0 | literal pre-T4 output pinned; bite check fails at `issue.service.test.ts:391`; 79 pass |
| review | T8 | codex:gpt-6-luna medium | 24b86f60b, 209b3abd0 | `codex exec -s read-only`, 5 slices then delta | 0 | r1 3 APPROVED, 2 REVISE (S1, S3 medium, fixed); r2 APPROVED; `docs/reviews/2026-12-04-datatable-page-size-cap-code-be-r1.md`, `-r2.md` |
| hand-off | T8, T11 | claude:opus | 5b12e76ce | gates closed | 0 | BE and FE hand off to ARC records |
| records | T12 | claude:opus | 5b12e76ce → HEAD | `rg -n "ADR 0026, planned" docs/modules` | 1 (no match) | module doc deltas implemented; ADR 0026 Accepted with the index result and the anchor 400 note |
| qa | T13 | claude:haiku + claude:opus | f51f0c051 | Orca browser live QA (`:3002` → `:3100`, `flamboyan_wh694`) | 0 | BB1–BB13 PASS; screenshots checked by the coordinator; `docs/qa/2026-12-04-datatable-page-size-cap.md` |
| qa | T14 | claude:opus | f51f0c051 | white box per BR1–BR6 | 0 | WB1–WB9 PASS; Q1 (QC count, pre-existing) open for the user |
| self-review QA | T15 | claude:opus | f51f0c051 | `docs/qa/README.md` checklist | 0 | Result PENDING (user black box sign-off) |
| merge | – | claude:opus | b7cf677f7 → c979440c4 | `git merge origin/main` | 0 | clean merge (#708 and later); our migration still sorts last (L138) |
| verify | all | claude:opus | c979440c4 | `check:bun`; `apps/api gate`; `packages/shared gate`; `apps/api test`; `test:migration`; `check-parity --strict`; `apps/web gate`; `test:ui`; `apps/web build`; `check:security`; `verify-greps --include-ui` | 0 | api gate 0 error, 74 arch; shared 2265; api 8919 pass; migration 486; parity 0; web logic 4283; UI 3295; build ok; security PASS (110 files, 2 scopes); greps no hit |
| lessons | close-out | claude:opus | c979440c4 → HEAD | `lessons.ts check` | 0 | L383 (characterization test pins literal output), L384 (worker worktree on a track branch); fold due: 44 active lessons |
| hand-off | T16 | user | 5555de741 | end stop | 0 | black box OK; push + PR to main; Q1 (QC count scope anti-join) to be done on this branch before the PR is ready |
| design | T17 | codex:gpt-6-luna high | bacef3250, c19ff7c49 | DESIGN+PLAN delta r1–r2 | 0 | r1 REVISE (order T17 before BE gates, fixed), r2 APPROVED; tautology confirmed by the reviewer |
| build | T17 | claude:sonnet | aa96268a5 → fae0ab981 | `bun run --cwd apps/api test src/test/qc/issue src/test/qc/handover src/test/qc/qc.shared.categories.test.ts`; typecheck | 1 → 0 | RED helper export missing; GREEN 86 pass; EXPLAIN all-category actor: issue page 140 → 2 ms, count 100 → 4 ms, handover page 50 → 2 ms, count 77 → 2 ms (`/tmp/wh-limit/explain/t17_*.txt`) |
| self-review BE | T8a | claude:opus | fae0ab981 | BE security evidence updated for T17 | 0 | PASS; restricted actors keep the filter |
| review | T8 | codex:gpt-6-luna medium | fae0ab981 | CODE be r3 (delta) | 0 | first account hit the usage limit; second account APPROVED; `docs/reviews/2026-12-04-datatable-page-size-cap-code-be-r3.md` |
| merge | – | claude:opus | 48bfffcb8 → HEAD | `git merge origin/main` (#717 team mode, docs only); `check:positions`; `check:security`; `check-commit-msg` | 0 | `docs/team.md` now `Mode: team`; this holder holds SA, ARC, BE, FE, QA; positions 46 commits 0 error; security PASS (119 files); verify of 48bfffcb8 stands (docs-only merge): api 8926 pass, api gate, parity, web typecheck exit 0 |
| fix | CI | claude:opus | 396d333f9 → fa5151762 | repro with `GIT_CONFIG_GLOBAL=/dev/null ... bun test scripts/__tests__/check-positions.test.ts`; `bun run test:scripts` | 1 → 0 | CI `workflow` red on main and PR (empty merge message, no git identity on the hosted runner); fixed per user (2026-12-04, on this branch); 60 then 260 pass; L385; review codex APPROVED (`docs/reviews/2026-12-04-datatable-page-size-cap-scripts-r1.md`) |
| fix | CI | claude:opus | d637eba86 → d12e59d18 | `NODE_OPTIONS=--max-old-space-size=6144 bunx turbo run gate --concurrency=1 --force`; `bun scripts/check-workflow.ts` | 0 | CI `sop-gate` OOM (exit 137) on main and PR; serial gate 4/4 in 2m17s, max RSS 6.5 GB; workflow-check 0 error; L386; codex r1 REVISE (unsupported R013 claim, removed), r2 APPROVED |
| back-merge | – | claude:opus | main 69f0ec979 → staging | `chore/back-merge-paged-list-take` | 0 | Lesson ids renumbered on staging (L118): L383 → L422, L384 → L423, L385 → L424, L386 → L425 (staging already uses L383–L386). Review records keep the old ids as written. On staging the Detail Gudang Stok tab is item stock (`QueryItemStockTabSchema`, cap 100): the route uses `parseListSearch` (URL fallback only); ADR 0026 for staging-only lists follows on its own branch (user, 2026-12-04) |
| verify | back-merge | claude:opus | 5e8c2df3c → HEAD | `check:bun`; shared gate; api gate; api test; `test:migration`; parity; web gate; `test:ui`; web build; `test:scripts`; `verify-greps --base origin/staging` | 0 | shared 2814; api gate 0 error; api 10685 pass; migration 611; parity 0; web gate first red (2 route tests assumed main's warehouse stock schema; staging uses item stock) → fixed, 5278 pass; UI 4198; build ok; scripts 323; greps no hit. Review codex APPROVED (`docs/reviews/2026-12-04-back-merge-paged-list-take-r1.md`) |
