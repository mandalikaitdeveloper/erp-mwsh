# Plan: List search loading

Date: 2026-12-07 · Branch: `bugfix/list-search-loading` (flow §2.0) · Tier: Standard (escalated
from Bug, flow §2.0 rule 4) · Job: bugfix
Modules: platform change in `apps/web` (12 modules: activity-log, forecast, integration-client,
inventory, master, outlet, prodev, purchase, user, warehouse; no module folder)

## Discovery

### Problem and impact

- Problem: on Forecast FG, a search or a filter change replaces the whole page with the page
  skeleton. The same happens on 31 other list screens when the list response takes more than 300 ms.
- Who: every user of a searchable list screen in the protected shell.
- Outcome: the page header, the search field, and the filters stay on screen. Only the table area
  waits.
- Success signal: no `RoutePending` ("Memuat halaman") after a search, filter, sort, or page change
  on an in-scope screen. The loader tests prove that each loader does not wait for its list.
- Non-goals: no backend or `@erp/shared` change. No change to the list query factories, the table
  state hooks, the permission guards in `beforeLoad`, or Purchase Tracking (Q2).
- Affected data: none. Read paths only.

### Codebase findings

- Root cause [Certain]: `apps/web/src/app/(application)/forecast/index.tsx:17` returns the awaited
  list query. With `loaderDeps: ({ search }) => ({ search })` each search change reruns the loader.
  The router waits for it; `defaultPendingMs: 300` shows `RoutePending` (`apps/web/src/router.tsx`).
- Repro [Certain]: scratch test in `forecast-route-loader.test.ts`. A search change with a slow list
  → loader `blocked` (2 failed). A probe fix → 857 forecast logic tests pass. A probe on
  `forecast/rm.tsx` with group `FFO` → `blocked` as well.
- Precedent [Certain]: commit `c98ee282c` (`docs/plans/2026-11-24-table-search-loading.md`) fixed 6
  routes with `void context.queryClient.query(opts).catch(() => undefined)` and an in-table
  `RouteError` with retry. Test pattern: `apps/web/src/test/ui/table-search-loading.test.tsx`.
- No component reads loader data (`useLoaderData` has no match). The `(application)` shell has
  `ssr: false` (`route.tsx:17`), so these loaders run in the browser only.
- Only `poQueries.list`, `lines`, and `approvals` set `keepPreviousData` (`po.queries.ts:47,61,75`).
- Practice: "Kick off the fetching of some slower data, but do not await it" with
  `void queryClient.query(slowDataOptions()).catch(noop)`
  (https://tanstack.com/router/latest/docs/framework/react/guide/deferred-data-loading).
- Practice: when loader deps change, "it will cause the route to reload regardless of
  `staleTime`s" (https://tanstack.com/router/latest/docs/framework/react/guide/data-loading).
- Practice: without placeholder data, "each new page is treated like a brand new query"
  (https://tanstack.com/query/latest/docs/framework/react/guides/paginated-queries).
- DS-M04 (`docs/DESIGN.md`): "A busy state MUST cover only the region that waits."

Route inventory (audit of 2026-12-07; R = `apps/web/src/app/(application)/`):

| # | Route (R) | Change | In-table error state |
|---|---|---|---|
| 1 | `activity-log/index.tsx` | list `void` | add |
| 2 | `forecast/discontinue.tsx` | list `void` (one query per tab) | exists |
| 3 | `forecast/index.tsx` | settings: cached answer + background re-read; list `void` (BR5) | exists |
| 4 | `forecast/others.tsx` | list `void` | exists |
| 5 | `forecast/recipe/index.tsx` | two lists `void` | exists |
| 6 | `forecast/rm.tsx` | keep settings, redirect, and recommendation settings; list `void` | exists |
| 7 | `forecast/sales-analytics.tsx` | list and summary `void` | exists |
| 8 | `integration-client/index.tsx` | list `void` | add |
| 9 | `inventory/fg/index.tsx` | list `void` | exists |
| 10 | `inventory/fg/stock/index.tsx` | list `void` | exists |
| 11 | `inventory/fg/stock/summary/index.tsx` | summary `void` | exists |
| 12 | `inventory/issuance/channels/index.tsx` | list `void` | add |
| 13 | `inventory/issuance/fg/rekap/index.tsx` | rekap `void` | add |
| 14 | `inventory/issuance/rm/index.tsx` | helper call `void` at the route | add |
| 15 | `inventory/issuance/rm/rekap/index.tsx` | helper call `void` at the route | add |
| 16 | `inventory/rm/index.tsx` | list `void` | exists |
| 17 | `inventory/rm/stock/summary/index.tsx` | summary `void` | exists |
| 18 | `master/charge-category/index.tsx` | list `void` | add |
| 19 | `master/unit/index.tsx` | list `void` | add |
| 20 | `outlet/$slug/index.tsx` | keep the info read; stock prefetch `void` (Q3) | exists |
| 21 | `outlet/bardat/index.tsx` | grid `void` | exists |
| 22 | `outlet/index.tsx` | list `void` | add |
| 23 | `outlet/sales/index.tsx` | grid `void` | exists |
| 24 | `outlet/stock/index.tsx` | list `void` | exists |
| 25 | `prodev/index.tsx` | list `void` | exists |
| 26 | `purchase/po/approvals/index.tsx` | list `void` | add |
| 27 | `purchase/po/deleted-drafts/index.tsx` | list `void` | exists |
| 28 | `purchase/po/index.tsx` | infinite feed `void`; keep the early returns | exists |
| 29 | `user/index.tsx` | helper call `void` at the route | add (full view) |
| 30 | `warehouse/index.tsx` | list `void` | exists |
| 31 | `warehouse/stock-opname/index.tsx` | list `void` | exists |
| 32 | `warehouse/transfer/index.tsx` | list `void` | exists |

Out of scope: `purchase/tracking/index.tsx` (Q2: its loader sends 401, 403, 404, and denied-scope
errors to the route error on purpose, `tracking.queries.ts:509-522`) and
`forecast/recipe/materials/$rm_slug.tsx` (Q3: a detail page without an in-page search; its route
error holds the 404 and 403 messages).

Risks from the audit:
- `forecast/index.tsx`: the list key needs the settings horizon. Without a cached horizon, the
  table hook falls back to 4 (`use.forecast.ts:81`) and sends a wrong first request. BR5 handles it.
- `forecast/rm.tsx`: the loader throws the group redirect. That part stays awaited.
- Helper tests that await the helper: `issuance-routes.test.tsx:115-137`,
  `user.route-guard.test.ts:115-135`, `routes.test.ts:232-243` (PO), `transfer.routes.test.ts:61-88`.
- Unverified [Guessing]: the activity-log and forecast RM loader keys may differ from their hook
  keys. A different key only costs a second request; the design checks each one.

### Business rules

| BR | Rule | Source |
|---|---|---|
| BR1 | A search, filter, sort, page, or page-size change on an in-scope list keeps the page header, the search field, and the filters on screen. The route does not show the page skeleton for it | User request; DS-M04; Q1 |
| BR2 | While the new list has no cached data, the table area shows `TableSkeleton` | Q1; precedent `c98ee282c` |
| BR3 | When the list request fails, the table area shows `RouteError` with "Gagal memuat data <objek>. Silakan coba lagi." and "Coba Lagi". "Coba Lagi" fetches the list again. The page stays | Q4; precedent `c98ee282c` |
| BR4 | Data that decides the list key, a redirect, or access still loads before the list. Only the list request runs without the wait | Audit; Q3 |
| BR5 | Forecast FG: a cached shared horizon answers at once, and the settings re-read runs in the background. Only a visit without cached settings waits for the settings | Forecast BR18 (shared horizon); audit row 3 |
| BR6 | The first visit to an in-scope list also shows the page at once, with `TableSkeleton` in the table area | Precedent `c98ee282c` |
| BR7 | Purchase Tracking and the recipe material detail keep their current loader | Q2, Q3 |

### Acceptance criteria

| AC | BR | Given / When / Then |
|---|---|---|
| AC1 | BR1, BR2 | Given the Forecast FG list is on screen. When the user types "alpha" in Cari and the list response takes 2 s. Then the header, Cari with "alpha", and the filters stay; the table area shows `TableSkeleton`; no "Memuat halaman" status shows |
| AC2 | BR1, BR2 | Given the Satuan list is on screen. When the user opens page 2 and the response takes 2 s. Then the header and the search field stay, and the table area shows `TableSkeleton` |
| AC3 | BR3 | Given the Satuan list is on screen. When a search returns HTTP 500. Then the table area shows "Gagal memuat data satuan. Silakan coba lagi." and "Coba Lagi"; the header and the search field stay. When the user clicks "Coba Lagi" and the API answers, the rows show |
| AC4 | BR4 | Given `fg_forecast_active` is true. When the user opens Forecast RM without `group`. Then the URL changes to `group=FFO`, as today |
| AC5 | BR4 | Given an outlet slug that does not exist. When the user opens its detail page. Then the 404 page of the outlet detail route shows, as today |
| AC6 | BR5 | Given the cached shared horizon is 6. When the user searches on Forecast FG. Then the loader does not wait for the settings re-read, and the list request uses horizon 6 |
| AC7 | BR5 | Given no cached settings and a settings request that fails. When the user opens Forecast FG. Then the route error page shows, as today |
| AC8 | BR6 | Given no cached Satuan list. When the user opens Satuan from the sidebar and the response takes 2 s. Then the header and the search field show at once, with `TableSkeleton` in the table area |
| AC9 | BR7 | Given Purchase Tracking is on screen. When a search response takes 2 s. Then the page behaves as today (the route pending view after 300 ms) |

### Abuse cases

None found. The change touches read paths only. The permission guards stay in `beforeLoad`, and
the backend `requirePerm` stays the authority. A failed request shows a generic message
(`RouteError` with a fixed text), not the server error text.

### Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | User request; repro |
| C2 | Actors, permissions, scope | Clear | No permission change; guards stay in `beforeLoad` (audit) |
| C3 | Scope and non-goals | Clear | Q2, Q3; route inventory |
| C4 | Rules and examples | Clear | BR1–BR7, AC1–AC9 |
| C5 | Data, lifecycle, delete strategy | N/A | Read paths only |
| C6 | States and transitions | N/A | No business status changes |
| C7 | UX flow and list mode | Clear | Q1, Q4; list modes stay as they are |
| C8 | Edge, failure, and abuse cases | Clear | BR3, AC3, AC7; abuse cases above |
| C9 | Integrations and background work | N/A | No job, sheet, or storage change |
| C10 | Non-functional, privacy, compliance | Clear | No new data; the page shows sooner (BR6) |
| C11 | Impact on modules and the contract | Clear | Route inventory; no `@erp/shared` change |
| C12 | Terminology | Clear | Existing UI terms only |
| C13 | Completion signal | Clear | Loader tests per route; AC1–AC9 as QA black-box cases |

### Clarifications

#### Session 2026-12-07

- Scope → all modules, tier Standard (user: "Semua, naik Standard").
- Q1 Loading during a search change → `TableSkeleton` in the table area.
- Q2 Purchase Tracking → out of scope.
- Q3 Detail pages → Outlet detail: only the stock prefetch runs without the wait; recipe material
  detail stays as it is.
- Q4 Error state → `RouteError` in the table area with "Coba Lagi".
- ASSUMPTION: PO Approvals keeps its `keepPreviousData` (`po.queries.ts:75`). Its old rows stay
  until the new rows arrive. The query factories are a non-goal.

### Ready

Ready: 2026-12-07, Mikael Aditya N (SA)

SA hand-off: self-review done (BR/AC quality per `feature-discovery/references/coverage.md` §2;
every AC names its BR). No open question. Platform change without a module `ui.md`: the design
states the in-table error text per screen. Next: ARC (design delta and plan).
