# Plan: DataTable page size within the query take cap

Date: 2026-12-04 · Branch: `bugfix/warehouse-stock-page-size` (flow §2.0) · Tier: Full · Job: bugfix (escalated)
Modules: platform (`apps/web/src/components/ui/table/`), screens in forecast, prodev,
integration-client, outlet, me/act-as, warehouse/stock-opname, qc
Origin: issue #694 and its plan mini `docs/plans/2026-12-04-warehouse-stock-page-size.md`

Tier reason: the fix crosses several modules (flow §2: Standard is one module; Full is bigger).
It changes the `@erp/shared` take cap of 7 list queries (contract), their backend services (query
review at take 500), and the web screens. No migration or permission change is planned; an index
migration is possible after the query review.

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
