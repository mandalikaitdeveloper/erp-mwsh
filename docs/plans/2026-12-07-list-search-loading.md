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

## Design

Standard tier delta of a platform change. No module folder exists, so the design lives here
(`feature-design` → platform row). It adds no ADR: topology, dependencies, and tables do not
change. Session scope: `product` (one pattern for ten module areas, designed in one pass).

Path shorthand: `R` = `apps/web/src/app/(application)/`, `F` = `apps/web/src/features/`,
`T` = `apps/web/src/test/`. A line number is the line today, before this plan.

### D0 Approach

| Option | Cost | Risk | Reversible |
|---|---|---|---|
| A. Non-blocking loader: the loader starts the list query and returns at once. The table owns loading and error | One helper, one shared error component, 32 small route edits | Loader key and hook key can differ (D6) | Yes, per route |
| B. Delete the list loader. Only the table hook fetches | 32 route edits | The request starts after render, not at navigation. Hover preload no longer warms the list | Yes, per route |

Recommendation: A. [Certain] It matches the TanStack guide quoted in Discovery, the precedent
`c98ee282c` (`R/suppliers/index.tsx:11-13`), and keeps the hover preload (`defaultPreload: "intent"`,
`router.tsx`). No component reads loader data (Discovery), so a loader that returns nothing is safe.

### D1 Shared helper `loader-prefetch`

AGENTS.md Coding guideline 3: the pattern already appears 6 times inline (`R/suppliers/index.tsx:12`,
`R/suppliers/fragrance/index.tsx`, `R/inventory/rm/stock/index.tsx`, `R/qc/incoming`, `R/qc/issue`,
`R/qc/handover`). This plan adds more than 30 call sites. The pattern moves to one shared place.

| Item | Decision |
|---|---|
| File | `apps/web/src/lib/loader-prefetch.ts` (new). `apps/web/src/lib/` is a one-writer area (flow §6.3). Only T7 writes it |
| `startQuery(queryClient, options, { revalidate })` | Calls `queryClient.query({ ...options, staleTime: "static" })`, drops the promise, and swallows a rejection. The table shows the error (BR3) |
| `revalidate: true` | Keeps the `staleTime` of the factory and skips `"static"`. Use it where today's code sets `revalidateIfStale: true` on a `staleTime: 0` factory: the outlet grids (`R/outlet/bardat/index.tsx:21`, `R/outlet/sales/index.tsx:21`) and the Forecast FG settings re-read (D2 route 3) |
| `startInfiniteQuery(queryClient, options)` | Same, for `queryClient.infiniteQuery`. Used by PO (route 28) |
| Return value | `void`. A loader never returns the promise |
| Types | Take the parameter types of `QueryClient.query` and `QueryClient.infiniteQuery`. No `any` (FT01) |
| Rule fit | FD05: the helper calls `query` / `infiniteQuery` with `staleTime: "static"`. `frontend-verify` step 6d flags only the deprecated forms. FD07: the helper gets `context.queryClient` and imports no service and nothing from `src/features/` |
| Hover preload | The router runs the route loader on intent (`defaultPreload: "intent"`, `apps/web/src/router.tsx`). Preload calls the same `startQuery` with the same factory call as the table hook (D5 key table). Each loader test asserts that exact key. No new mechanism |
| Old inline routes | The 6 routes of `c98ee282c` stay as they are (Coding guideline 6). A later change can move them to the helper |
| Skill text | `frontend-route/SKILL.md` lines 64-66 and 72-73 name the inline form. T21b names the helper in both files (D8 Q1) |

### D2 Loader pattern per route kind

`beforeLoad` stays as it is in all 32 routes (BR4). That keeps these guards and redirects:
the permission guards, the Recipe redirect (`R/forecast/recipe/index.tsx:15-21`), the month and
year redirect of the outlet grids (`R/outlet/bardat/index.tsx:13-16`, `R/outlet/sales/index.tsx:13-16`),
the PO category redirect (`R/purchase/po/index.tsx:17`), and the `/user` guard
(`F/user/user-access.ts:42-48`).

| Kind | Routes (#) | New loader | Stays awaited |
|---|---|---|---|
| K1 Single list or summary | 1, 4, 8, 9, 10, 11, 12, 13, 16, 17, 18, 19, 22, 25, 26, 27, 30, 31, 32 | One `startQuery` with the same factory call as today. A block body returns nothing. Route 32 keeps its `status_group` mapping (`R/warehouse/transfer/index.tsx:18-21`) | Nothing |
| K1b Query chosen by tab | 2 | One `startQuery` per tab branch (`R/forecast/discontinue.tsx:14-16`) | Nothing |
| K2 Two queries | 5 (`recipes` and `missing`), 7 (list and summary) | Two `startQuery` calls. No `Promise.all` and no inner `.catch` (`R/forecast/recipe/index.tsx:11-14`, `R/forecast/sales-analytics.tsx:15-21`) | Nothing |
| K3 Helper-backed loader | 14, 15, 29 | The exported helper becomes synchronous and returns `void`. It keeps its gate: the RM Issuance flag (`R/inventory/issuance/rm/index.tsx:24-30`, `R/inventory/issuance/rm/rekap/index.tsx:24-30`) and the `user:read` branch (`F/user/user-access.ts:51-60`) | The `/user` guard `requireUserManagementAccess` (`beforeLoad`) |
| K4 Infinite feed | 28 | The last line becomes `startInfiniteQuery`. The early returns stay: no user, tab `wo`, item view mode (`R/purchase/po/index.tsx:18-26`) | Nothing |
| K5 Key needs the user id | 21, 23, 24 | Keep `if (!user) return`: without a user the key does not exist (BR4). Then one `startQuery`. Routes 21 and 23 pass `{ revalidate: true }` | Nothing |
| K6 Preamble stays awaited | 3, 6, 20 | See the three notes below | The data that decides the key, a redirect, or a 404 |

Route 3, Forecast FG (`R/forecast/index.tsx:13-18`). Use the proven diff
`/tmp/list-search-loading/scratch-fg-fix.diff` as the behavior. RED before the fix (loader
`blocked`), GREEN after (857 forecast logic tests). Read the cached settings with `getQueryData`.
With a cache, use it for the horizon and start the settings re-read with
`startQuery(..., { revalidate: true })`. Without a cache, await `query(settings)` (BR5, AC7). Start the
list with `startQuery`. T9 copies the scratch tests (`loaderOutcome` race, two new cases).

Route 6, Forecast RM (`R/forecast/rm.tsx:14-26`). Lines 15-24 stay as they are: the settings read,
the `throw redirect` for `rmMasterRedirectGroup` (AC4), and the recommendation settings read with
`revalidateIfStale`. Both return the cached value at once when a cache exists. Only line 25 changes to
`startQuery(context.queryClient, forecastRmQueries.list(query))`. The loader stays `async`. Coding
guideline 6: do not touch the untouched `ensureQueryData` lines. FD05 and step 6d judge added lines only.

Route 20, Outlet detail (`R/outlet/$slug/index.tsx:22-33`). The info read at line 29 stays awaited.
A 404 reaches `OutletDetailError` (AC5). Line 31 (`await prefetchQuery`) becomes `startQuery` for
`outletStockQueries.detail(user.id, slug, search)`. `shouldFetchOutletStock` stays the gate.

### D3 In-table error state (BR3)

New shared component `apps/web/src/components/table-load-error.tsx` (T8). Props: `object: string`
and `onRetry: () => void`. It renders `RouteError` (`apps/web/src/components/route-error.tsx:15-52`)
with the error `Gagal memuat data <object>. Silakan coba lagi.` and `reset = onRetry`. `RouteError` shows
the "Coba Lagi" button and the link "Kembali ke Beranda". This is the Supplier precedent
(`F/suppliers/components/index.tsx:255-256`) in one place. Eleven screens use it, so Coding guideline 3
applies. The `components/ui/` folder is not used: it holds shadcn primitives only.

Rules for every screen:
1. The error branch is the first branch inside the table area. It comes before the loading branch.
2. The header, the search field, and the filters stay outside the branch (BR3, DS-M04).
3. Retry is `refetch()` of the screen's own query hook. It is not `router.invalidate()`: the loader no
   longer holds the fetch (L250).
4. DS-W03: the text says what happened and what to do. It shows no error code and no server text.

| # | Screen | Component and insert point | `<objek>` source | Exact text | Retry source |
|---|---|---|---|---|---|
| 1 | Log Aktivitas | `F/activity-log/components/index.tsx:70-71` | Title, line 18 | `Gagal memuat data log aktivitas. Silakan coba lagi.` | `useActivityLogs` returns the `useQuery` result (`use.activity-log.ts:113`): `isError`, `refetch` exist |
| 8 | Integrasi API | `F/integration-client/components/index.tsx:46-47` | Search label "Cari client integrasi", line 42 | `Gagal memuat data client integrasi. Silakan coba lagi.` | Gap: `useIntegrationClients` (`use.integration-client.ts:24-27`) has no `refetch`. T16 adds it |
| 12 | Channel Pengeluaran FG | `F/inventory/issuance/channel/components/index.tsx:109-110` | Title, line 19 | `Gagal memuat data channel pengeluaran FG. Silakan coba lagi.` | `useIssuanceChannelQuery` (`use.channel.ts:99`) returns `isError`, `refetch` |
| 13 | Rekap Pengeluaran FG | `F/inventory/issuance/fg/components/rekap.tsx:175-177` | Title, line 32 | `Gagal memuat data rekap pengeluaran FG. Silakan coba lagi.` | `useIssuanceRekapQuery` (`fg/use.issuance.ts:287-297`) |
| 14 | Pengeluaran RM | `F/inventory/issuance/rm/components/index.tsx:244-245` | Title, line 41 | `Gagal memuat data pengeluaran RM. Silakan coba lagi.` | `useRMIssuanceQuery` (`rm/use.issuance.ts:254-264`) |
| 15 | Rekap Pengeluaran RM | `F/inventory/issuance/rm/components/rekap.tsx:183-185` | Title, line 40 | `Gagal memuat data rekap pengeluaran RM. Silakan coba lagi.` | `useRMIssuanceRekapQuery` (`rm/use.issuance.ts:340-350`) |
| 18 | Jenis Biaya PO | `F/master/charge-category/components/index.tsx:60-61` | Title, line 17 | `Gagal memuat data jenis biaya PO. Silakan coba lagi.` | `useChargeCategoryQuery` (`use.charge-category.ts:138-141`) spreads `isError`, `refetch` |
| 19 | Satuan UOM | `F/master/unit/components/index.tsx:86-88` | Title, line 21; AC3 names "satuan" | `Gagal memuat data satuan. Silakan coba lagi.` | `useInventoryUnitQuery` (`use.unit.ts:160-163`) spreads `isError`, `refetch` |
| 22 | Toko / Outlet | `F/outlet/components/index.tsx:213-215` | Title, line 24; same word as "Gagal memuat data outlet" in `R/outlet/$slug/index.tsx:66` | `Gagal memuat data outlet. Silakan coba lagi.` | The component already reads `isError` and `refetch` (line 38). Only the branch is missing |
| 26 | Persetujuan PO | `F/purchase/po/components/po-approval-table.tsx:16-37, 107` and `approval-route.tsx:37, 53-61` | Heading, `approval-route.tsx:43` | `Gagal memuat data persetujuan PO. Silakan coba lagi.` | `usePurchaseOrderApprovalQuery` returns `isError`, `refetch` (`use.po.ts:166-176`). The table needs two new props: `isError`, `onRetry` |
| 29 | Manajemen User (full view) | `F/user/components/index.tsx:180-181` | Title, line 91; button "Tambah User" | `Gagal memuat data user. Silakan coba lagi.` | Gap: `useUserQuery` (`use.user.ts:176-185`) has `isError` but no `refetch`. T18 adds it |

BR2 gap: Log Aktivitas (`index.tsx:70-71`) and the `/user` full view (`index.tsx:180-181`) show
`<Skeleton className="h-64 …">`, not `TableSkeleton`. T15 and T18 swap in `TableSkeleton` while they edit
the branch. The `/user` target view (`F/me/act-as/components/act-as-target-table.tsx:79`) also swaps its
`Skeleton` for `TableSkeleton` while it loads (D8 Q2, answer yes). Its existing error state (line 80) stays.
That component belongs to another feature. T18 changes it, and changes the skeleton assertion in
`T/user/user-act-as-views.test.tsx:286-291` to `TableSkeleton`.

The other 21 screens already have an in-table error state and a `TableSkeleton` (or the PO card
skeleton). Evidence of the error branch: Forecast FG `F/forecast/components/index.tsx:286`; Others
`F/forecast/others/components/index.tsx:198`; RM `F/forecast/rm/components/index.tsx:280`; Recipe
`F/forecast/recipe/components/recipe-table.tsx:63`; Discontinue `fg-tab.tsx:55`, `material-tab.tsx:112`;
Sales analytics `F/forecast/sales-analytics/components/index.tsx:169`; Inventory FG `fg/components/index.tsx:267`;
FG stock `fg/stock/components/index.tsx:155`; FG and RM summary `stock-summary.tsx:65`; Inventory RM
`rm/components/index.tsx:202`; Outlet grids `F/outlet/view/components/index.tsx:115`; Outlet stock
`F/outlet/stock/components/summary-table.tsx:154`; Prodev `F/prodev/components/list/index.tsx:91`;
Warehouse `F/warehouse/components/index.tsx:177`; Stock Opname `…/stock-opname/components/list/index.tsx:165`;
Transfer `…/transfer/components/transfer-list.tsx:126`; Deleted drafts `po-deletion-audit-page.tsx:65`; PO list
`po-infinite-lists.tsx:59,113`. T9 to T20 change none of these components. Outlet detail (route 20) keeps
its awaited info read and its own states.

### D4 Route `pendingComponent` and `errorComponent`

A `pendingComponent` shows only when a loader or an async `beforeLoad` outlasts `defaultPendingMs`
(300 ms, `router.tsx:47`). After this change the loader of a K1 to K5 route returns at once, so its
`pendingComponent` can never show. It is dead code made by this plan (Coding guideline 6).

| Entry | Decision | Reason and evidence |
|---|---|---|
| `pendingComponent` of routes 1, 2, 7, 11, 12, 13, 14, 15, 17, 21, 23, 25, 26, 27, 28, 31, 32 | Remove, with the imports it alone used | Loader no longer waits. Lines: `R/activity-log/index.tsx:17-19`, `R/forecast/discontinue.tsx:18`, `R/forecast/sales-analytics.tsx:23`, the two summary routes `:16`, `R/inventory/issuance/channels/index.tsx:32,36-47`, `…/fg/rekap/index.tsx:33,37-48`, `…/rm/index.tsx:42,46-57`, `…/rm/rekap/index.tsx:49,53-64`, `R/outlet/bardat/index.tsx:23`, `R/outlet/sales/index.tsx:23`, `R/prodev/index.tsx:17`, `R/purchase/po/approvals/index.tsx:13`, `…/deleted-drafts/index.tsx:14`, `R/purchase/po/index.tsx:28`, `R/warehouse/stock-opname/index.tsx:20`, `R/warehouse/transfer/index.tsx:22` |
| Exported pending components in features (`ViewPending`, `PurchaseOrderRoutePending`) | Keep | Other callers exist: `ViewPending` is used in `F/outlet/view/components/index.tsx:139`. `PurchaseOrderRoutePending` is used by the PO guard, detail, and other PO routes. No test asserts a `pendingComponent` (grep of `T/` and `F/` tests: no match) |
| `pendingComponent` of route 20 (`R/outlet/$slug/index.tsx:35`) | Keep | The info read stays awaited |
| `errorComponent` of routes 12-15, 20, 21, 23, 26, 27, 28, 32 | Keep | Still reachable: a `beforeLoad` guard throw, a `validateSearch` error, and (routes 6, 20) a failed awaited read. `T/warehouse/transfer/transfer.routes.test.ts:93` asserts the transfer `errorComponent` on every transfer route, so it must stay. Lesson L250: a route error retry is `router.invalidate()`; these components keep their retry as it is |
| Default `RoutePending` and `NavigationProgress` | No change | They still cover awaited loaders (routes 3, 6, 20, Purchase Tracking). A search change on K1 to K5 routes no longer shows the thin top bar either: the table skeleton is the busy state (DS-M04) |

### D5 Test strategy

Policy: `docs/conventions/testing-policy.md`. Loader and helper logic are test-first (FQ01).
Component tests only where the new error state adds behavior risk (FQ02, L217). No snapshot tests.
No browser run before the user says yes (FQ06).

| Layer | Test | File (owner task) | Proof |
|---|---|---|---|
| Helper | `startQuery` and `startInfiniteQuery` | `T/lib/loader-prefetch.test.ts` (T7) | Returns `undefined` with a never-resolving query. Calls `query` once with `staleTime: "static"` after the options. `revalidate: true` keeps the factory `staleTime`. A rejection raises no unhandled rejection |
| Test support | `loaderOutcome`, `recordingQueryClient` | `T/lib/loader-probe.ts` (T7). No `.test.` suffix, so Vitest does not run it | `loaderOutcome` is `Promise.race` against a 50 ms timer, as in the scratch diff lines 62-65. `recordingQueryClient` returns a fake client whose `query` and `infiniteQuery` record the options and never resolve |
| Loader, per route | One case per route (key table below) | New `*-loaders.test.ts` files and the five changed files (T9, T10, T12, T14, T19) | The loader returns `undefined`, or settles within the race, while its list query never resolves. The recorded `queryKey` equals the exact key of the table below |
| Loader, preamble routes 3, 6, 20 | Real `QueryClient`, mocked services, cache seeded | `T/forecast/forecast-route-loader.test.ts` (T9), `T/outlet/outlet-list-loaders.test.ts` (T12) | Route 3: the scratch cases (AC6, AC7). Route 6: no `group` and `fg_forecast_active` true throws a redirect to `group=FFO` (AC4); with a cache, the list never blocks. Route 20: the info read rejects with 404 and the loader rejects (AC5); the stock query starts without a wait |
| Loader guard, BR7 | Purchase Tracking loader still waits | `T/purchase/tracking/tracking-loader-guard.test.ts` (T19) | Race outcome is `blocked` while its list query never resolves (AC9) |
| Component, BR3 | Shared component | `T/components/table-load-error.test.tsx` (T8) | Exact text from `object`; click "Coba Lagi" calls `onRetry`; header link stays |
| Component, BR3 per screen | Eleven screens, hook module mocked (FQ03) | One file per module: `T/inventory/issuance/issuance-load-error.test.tsx` (T11), `T/outlet/components/outlet-list-load-error.test.tsx` (T13), `T/activity-log/activity-log-load-error.test.tsx` (T15), `T/integration-client/integration-client-list-load-error.test.tsx` (T16), `T/master-unit/components/unit-list-load-error.test.tsx` and `T/master/charge-category/charge-category-list-load-error.test.tsx` (T17), `T/user/user-list-load-error.test.tsx` (T18), `T/purchase/po/po-approval-load-error.test.tsx` (T20) | Each screen with `isError: true`: its exact text from D3, the retry calls `refetch`, and the page title and search field stay. Unit also proves AC3: after `refetch` the hook returns rows and the rows show |
| Component, BR2 | `TableSkeleton` swap | Same files as T15 and T18 | With `isLoading: true` the table area shows `TableSkeleton`, not the old `Skeleton` |

AC1, AC2, AC8: the in-table skeleton branches exist and do not change (`F/forecast/components/index.tsx:285`,
`F/master/unit/components/index.tsx:86-88`). The loader tests prove that the router no longer replaces the
page. T25 proves the rendered skeleton in the browser. The component tests cover the branches this plan
changes: the BR3 error state and the BR2 skeleton swap (L217).

Existing tests that await a helper or a loader. Each must change in the task that edits its route:

| Test | Lines | Today | Change |
|---|---|---|---|
| `T/forecast/forecast-route-loader.test.ts` | 66-93 | Asserts the list cache right after `await runLoader` | Use `await vi.waitFor` for the cache check. Add the two scratch cases (cached horizon; first visit). Keep line 95 (AC7) |
| `T/inventory/issuance/issuance-routes.test.tsx` | 115-137 | `await loadRMIssuanceList(...)`, then asserts the service call | The helper returns `void`: drop `await` and assert with `await vi.waitFor`. Keep the "flag false: no query" case. Add the never-resolving case |
| `T/user/user.route-guard.test.ts` | 115-135 | `await prefetchUserManagement(...)`, then asserts the service call | Same change as above. Both branches (`user:read`, target list) stay covered |
| `T/purchase/po/routes.test.ts` | 223-243 | `infiniteQuery = vi.fn()` returns `undefined`. The helper calls `.catch` on it and throws a `TypeError` | The mock returns a never-resolving promise. Keep the key checks. Add: the loader returns `undefined` with a pending feed |
| `T/warehouse/transfer/transfer.routes.test.ts` | 61-88 | `query` resolves `{}` for six routes and the loop awaits each loader | Still passes for the list route. Add a never-resolving case for `listRoute` only. The other five routes stay awaited |

Loader key per route (the exact key each loader test asserts):

| # | Key (factory call, same as the hook) |
|---|---|
| 1 | `activityLogQueries.list(search)` |
| 2 | `discontinueQueries.fgList(toFgQuery(search))`, or `materialList(toMaterialQuery(search))` |
| 3 | `forecastQueries.list({ ...search, horizon })` (`forecastKeys.list`) |
| 4 | `forecastOthersQueries.list(search)` |
| 5 | `recipeQueries.list(recipeTableQuery(search, "recipes"))` and `"missing"` |
| 6 | `forecastRmQueries.list(query)`: `search`, or with `horizon` and `po_months` of the group setting |
| 7 | `salesAnalyticsQueries.list(toListQuery(search))` and `.summary(...)` |
| 8 | `integrationClientQueries.list(search)` |
| 9 | `inventoryFgQueries.list(search)` |
| 10, 11 | FG `stockQueries.list(search)`, `stockQueries.summary(search)` |
| 12 | `channelQueries.list(search)` |
| 13 | `issuanceQueries.rekap(search)` |
| 14, 15 | `rmIssuanceQueries.list(search)`, `.rekap(search)`; none when the flag is false |
| 16, 17 | `inventoryRmQueries.list(search)`, RM `stockQueries.summary(search)` |
| 18, 19 | `chargeCategoryQueries.list(search)`, `inventoryUnitQueries.list(search)` |
| 20 | Awaited: `outletQueries.detail(slug)`. Not awaited: `outletStockQueries.detail(user.id, slug, search)` |
| 21, 23 | `viewQueries.grid(user.id, "BARDAT" or "SALES", search)`. None without a user |
| 22, 24 | `outletQueries.list(search)`, `outletStockQueries.list(user.id, search)` |
| 25 | `projectionQueries.list(search)` |
| 26, 27 | `poQueries.approvals(search)`, `deletionAuditQueries.list(search)` |
| 28 | `poQueries.feed(purchaseOrderFeedQuery(search))`. None on tab `wo`, without a user, or in item view mode |
| 29 | `userQueries.list(search)` with `user:read`; else `actAsQueries.targets({ search, page, take })` |
| 30, 31, 32 | `warehouseQueries.list(search)`, `stockOpnameQueries.list(search)`, `transferQueries.list({ ...search, status_group })` |

The fake client in a loader test must return a promise from `query` and `infiniteQuery`. The helper
calls `.catch` on the result, as the real client always returns a promise.

### D6 Risks from Discovery and their answers

| Risk | Answer |
|---|---|
| `forecast/index.tsx`: the list key needs the settings horizon | BR5. With a cache, the cached horizon builds the list key and the re-read runs in the background. If the re-read returns another horizon, the table hook reads the new cache value and sends one more request under the new key [Likely]. Without a cache the loader awaits the settings (AC7). Tests: AC6, AC7 |
| `forecast/rm.tsx`: redirect and key-deciding settings | They stay awaited and use the cache when one exists, so a search change does not wait on them. AC4 has its own loader test |
| Loader key against hook key, Activity Log [Certain] | The keys are equal when the URL has no date filter. With a date filter they differ: the hook adds one day to `date_to` (`F/activity-log/activity-log.utils.ts:11-15`), the loader passes the URL value. The cost is one extra request in parallel. No wrong rows show, because the table reads its own key. The factories and hooks are a non-goal, so the key stays. T14 asserts the key for a URL without dates |
| Loader key against hook key, Forecast RM [Certain] | `is_others` is in the URL schema (`rm-forecast.schema.ts:55`) but the hook drops it from `queryParams` (`F/forecast/rm/use.rm.ts:203-222`). A URL with `is_others` gets one extra request. Other URLs match: both sides use `normalizeForecastRmQuery`, and the group setting gives `horizon` and `po_months` on both sides. T9 asserts the key for a URL with and without `group` |
| Loader key against hook key, other routes [Likely] | Each loader test asserts the exact key of D5. The hook-side equality is reviewed in the code review, not tested for every screen |
| Helper tests that await the helper | D5 lists the four tests and the changes |
| Preload on hover (L078) | `defaultPreload: "intent"` runs the loader on hover. The loader now only starts a fetch, only when the cache is empty (`"static"`). No navigation result depends on it |
| Skeleton on background refetch (L130) | Ten list components show `TableSkeleton` while `isLoading or isFetching`. This plan does not change those branches |
| URL list toggles (L163) | No table-state hook changes. Not affected |
| Unhandled rejection from a dropped promise | The helper always attaches the `catch` |

### D7 Lessons used

`lessons.ts find` returned L078, L130, L163, L250 (and L254, L387 as context). L078 and L250 shape D6
and D3. L130 and L163 are checked and not affected. No lesson is added now: the Record keeps one open
candidate ("a list loader never awaits its list; the table owns loading and error").

### D8 Open questions for the start bundle

Neither question blocks the work. Each has a default. Both are design choices, not business rules.

| # | Question | Default | Answer and effect |
|---|---|---|---|
| Q1 | Name the helper in `frontend-route/SKILL.md` (lines 64-66, 72-73) and in `frontend-dev-flow` rule FD05? | No. This branch edits no skill. A later `docs` branch adds it (a skill edit needs a reviewer of another model family and a new session, `AGENTS.md` → Skills) | Answer: yes (user, 2026-12-07). Task T21b names the helper in both files. The CODE branch review also covers this skill diff with the workflow-docs checks (`.agents/prompt-review.md` → When to use, Workflow docs row), by a reviewer of another model family |
| Q2 | Does BR2 cover the `/user` target view (`act-as-target-table.tsx:79`, a `Skeleton`)? | No. Only the full view changes. The target view already has its own loading and error state | Answer: yes (user, 2026-12-07). The target view file is in the fe-admin `May write` paths and in T18. T18 also changes `T/user/user-act-as-views.test.tsx:286-291` |

## Change brief

- Change: 32 list routes in `apps/web` start their list query and return at once. The table area shows
  `TableSkeleton` while it waits and `RouteError` with "Coba Lagi" when the request fails.
- Why: a search, filter, sort, or page change reruns the loader, and after 300 ms the router replaces the
  whole page with `RoutePending` (Discovery, root cause). DS-M04 says a busy state covers only the region
  that waits.
- Design: `## Design` above (helper D1, loader kinds D2, error state D3, tests D5, risks D6).
- Rules and acceptance: BR1–BR7 and AC1–AC9 in `## Discovery`. Each AC maps to a task Verification
  (see `## Tasks`: AC1, AC6, AC7 → T9; AC2, AC8 → T14; AC3 → T17; AC4 → T9; AC5 → T12; AC9 → T19).
- Non-goals: no backend or `@erp/shared` change; no change to query factories, table-state hooks,
  `beforeLoad` guards, Purchase Tracking, or the recipe material detail.
- Module docs: none to create. T23 updates two lines of `docs/modules/forecast/fg-safety-stock/`.

## Per position

Hand-off order: SA → ARC → FE → ARC (records) → QA (`docs/team.md` → Hand-offs). `BE` is `n/a`
(no backend change): its task group is left out. There is no contract task, so no `fe` task waits for a
contract SHA.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed (2026-12-07); SA hand-off note in `## Ready` | ARC (Mikael Aditya N) |
| ARC | Mikael Aditya N | T4–T6, T23–T24 | DESIGN+PLAN review `APPROVED`; start bundle approved; ledger rows `self-review SA` and `self-review ARC`; approval commit is the hand-off SHA. Records: Forecast docs lines updated, `## Record` set | FE (Mikael Aditya N); after T24: QA (Mikael Aditya N) |
| FE | Mikael Aditya N | T7–T22 | Every `fe` group in the ledger; affected tests and web typecheck green; one security evidence file per group; the group branches merged into `<branch>` | ARC (Mikael Aditya N) for records |
| QA | Mikael Aditya N | T25–T28 | CODE branch review `APPROVED`; QA report PASS; no open high or medium finding; sign-off | User (end stop) |

The full gate (`frontend-verify`) runs once on the final commit in `branch-finish` §2, in the QA
holder's session. It is not a task.

## Tasks

One table, grouped by position in hand-off order. FE code tasks run in parallel `fe` track groups with
disjoint files (Ownership). `fe-core` merges first. Every other group forks from the merge commit
(Execution Context → Fork SHA). `self-review` and `hand-off` rows are administrative: the holder's
session runs them, never a worker.

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `## Discovery` of this plan | `feature-discovery` | – | Ready stop recorded 2026-12-07 (done before this plan) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied by ARC from the SA hand-off note in `## Ready`: every AC names its BR | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in `## Ready`: next ARC (Mikael Aditya N). SA stops. Done | T2 |
| T4 | docs | ARC | design, plan | `docs/plans/2026-12-07-list-search-loading.md` (`## Design`, tasks, ownership, Execution Context) | `feature-design`, `feature-plan` | – | One DESIGN+PLAN review by `codex:gpt-6-luna medium`, `APPROVED` within cap 5. Run `references/plan-checks.md` greps: no file in two tracks; every AC and BR maps to a task | T3 |
| T5 | docs | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, ownership grep, AC and BR map | T4 |
| T6 | docs | ARC | hand-off | – | none (hand-off) | – | Start bundle answered. Approval commit `docs(plan): list search loading approved` is the hand-off SHA (no contract lock). Hand-off to FE (Mikael Aditya N). Open questions Q1 and Q2 go to the user in the bundle. ARC stops | T5 |
| T7 | fe-core | FE | api-client | `apps/web/src/lib/loader-prefetch.ts`, `apps/web/src/test/lib/loader-prefetch.test.ts`, `apps/web/src/test/lib/loader-probe.ts` | `frontend-dev-flow`, `frontend-route`, `frontend-api-client`, `frontend-testing` | FD05, FD07, FA04, FT01, FQ01, FQ03 | `bun run --cwd apps/web test:logic src/test/lib/loader-prefetch.test.ts` (fails first: the module does not exist); `bun run --cwd apps/web typecheck:heap` | T6 |
| T8 | fe-core | FE | ui | `apps/web/src/components/table-load-error.tsx`, `apps/web/src/test/components/table-load-error.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-testing` | FU04, FU05, FU08, FQ02, DS-M04, DS-W03 | `bun run --cwd apps/web test:ui src/test/components/table-load-error.test.tsx` (fails first); `bun run --cwd apps/web typecheck:heap` | T6 |
| T9 | fe-forecast | FE | route | `apps/web/src/app/(application)/forecast/index.tsx`, `forecast/rm.tsx`, `forecast/others.tsx`, `forecast/discontinue.tsx`, `forecast/sales-analytics.tsx`, `forecast/recipe/index.tsx`, `apps/web/src/test/forecast/forecast-route-loader.test.ts`, `apps/web/src/test/forecast/forecast-list-loaders.test.ts` | `frontend-dev-flow`, `frontend-route`, `frontend-testing` | FD04, FD05, FD07, FA01, FQ01, FQ03, FQ07 | `bun run --cwd apps/web test:logic src/test/forecast/forecast-route-loader.test.ts src/test/forecast/forecast-list-loaders.test.ts` (new cases fail first, copied from the scratch diff for route 3); AC4, AC6, AC7 cases pass; `bun run --cwd apps/web test:logic src/test/forecast` green; `bun run --cwd apps/web typecheck:heap`; `rg -n -e startQuery "apps/web/src/app/(application)/forecast"` lists all six routes | T7 |
| T10 | fe-inventory | FE | route | `apps/web/src/app/(application)/inventory/fg/index.tsx`, `inventory/fg/stock/index.tsx`, `inventory/fg/stock/summary/index.tsx`, `inventory/issuance/channels/index.tsx`, `inventory/issuance/fg/rekap/index.tsx`, `inventory/issuance/rm/index.tsx`, `inventory/issuance/rm/rekap/index.tsx`, `inventory/rm/index.tsx`, `inventory/rm/stock/summary/index.tsx`, `apps/web/src/test/inventory/inventory-list-loaders.test.ts`, `apps/web/src/test/inventory/issuance/issuance-routes.test.tsx` | `frontend-dev-flow`, `frontend-route`, `frontend-testing` | FD04, FD05, FD07, FA01, FQ01, FQ03, FQ07 | `bun run --cwd apps/web test:logic src/test/inventory/inventory-list-loaders.test.ts` and `bun run --cwd apps/web test:ui src/test/inventory/issuance/issuance-routes.test.tsx` (new cases fail first); `bun run --cwd apps/web typecheck:heap`; the four issuance `pendingComponent` functions and their unused imports are gone | T7 |
| T11 | fe-inventory | FE | ui | `apps/web/src/features/inventory/issuance/channel/components/index.tsx`, `apps/web/src/features/inventory/issuance/fg/components/rekap.tsx`, `apps/web/src/features/inventory/issuance/rm/components/index.tsx`, `apps/web/src/features/inventory/issuance/rm/components/rekap.tsx`, `apps/web/src/test/inventory/issuance/issuance-load-error.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-testing` | FU04, FU08, FA08, FQ02, FQ03, DS-M04, DS-W03 | `bun run --cwd apps/web test:ui src/test/inventory/issuance/issuance-load-error.test.tsx` (fails first): the four texts of D3 rows 12–15, retry calls `refetch`; `bun run --cwd apps/web test:ui src/test/inventory/issuance` green; `bun run --cwd apps/web typecheck:heap` | T8, T10 |
| T12 | fe-outlet | FE | route | `apps/web/src/app/(application)/outlet/index.tsx`, `outlet/$slug/index.tsx`, `outlet/bardat/index.tsx`, `outlet/sales/index.tsx`, `outlet/stock/index.tsx`, `apps/web/src/app/(application)/prodev/index.tsx`, `apps/web/src/test/outlet/outlet-list-loaders.test.ts`, `apps/web/src/test/prodev/logic/prodev-list-loader.test.ts` | `frontend-dev-flow`, `frontend-route`, `frontend-testing` | FD04, FD05, FD07, FA01, FQ01, FQ03, FQ07 | `bun run --cwd apps/web test:logic src/test/outlet/outlet-list-loaders.test.ts src/test/prodev/logic/prodev-list-loader.test.ts` (new cases fail first); AC5 case passes (404 still rejects the loader); `bun run --cwd apps/web test:logic src/test/outlet` green; `bun run --cwd apps/web typecheck:heap` | T7 |
| T13 | fe-outlet | FE | ui | `apps/web/src/features/outlet/components/index.tsx`, `apps/web/src/test/outlet/components/outlet-list-load-error.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-testing` | FU04, FU08, FQ02, FQ03, DS-M04, DS-W03 | `bun run --cwd apps/web test:ui src/test/outlet/components/outlet-list-load-error.test.tsx` (fails first): D3 row 22; `bun run --cwd apps/web test:ui src/test/outlet` green; `bun run --cwd apps/web typecheck:heap` | T8, T12 |
| T14 | fe-admin | FE | route | `apps/web/src/app/(application)/activity-log/index.tsx`, `integration-client/index.tsx`, `master/charge-category/index.tsx`, `master/unit/index.tsx`, `user/index.tsx`, `apps/web/src/features/user/user-access.ts`, `apps/web/src/test/activity-log/activity-log-loader.test.ts`, `apps/web/src/test/integration-client/integration-client-loader.test.ts`, `apps/web/src/test/master-unit/unit-route-loader.test.ts`, `apps/web/src/test/master/charge-category/charge-category-route-loader.test.ts`, `apps/web/src/test/user/user.route-guard.test.ts` | `frontend-dev-flow`, `frontend-route`, `frontend-testing` | FD04, FD05, FD07, FA01, FQ01, FQ03, FQ04, FQ07 | `bun run --cwd apps/web test:logic src/test/activity-log/activity-log-loader.test.ts src/test/integration-client/integration-client-loader.test.ts src/test/master-unit/unit-route-loader.test.ts src/test/master/charge-category/charge-category-route-loader.test.ts src/test/user/user.route-guard.test.ts` (new cases fail first; the AC8 case uses an empty cache); the `user.route-guard` guard cases still pass; `bun run --cwd apps/web typecheck:heap` | T7 |
| T15 | fe-admin | FE | ui | `apps/web/src/features/activity-log/components/index.tsx`, `apps/web/src/test/activity-log/activity-log-load-error.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-testing` | FU04, FU08, FQ02, FQ03, DS-M04, DS-W03 | `bun run --cwd apps/web test:ui src/test/activity-log/activity-log-load-error.test.tsx` (fails first): D3 row 1 text, retry, and `TableSkeleton` while loading (BR2); `bun run --cwd apps/web test:logic src/test/activity-log` and `bun run --cwd apps/web test:ui src/test/activity-log` green; `bun run --cwd apps/web typecheck:heap` | T8, T14 |
| T16 | fe-admin | FE | ui | `apps/web/src/features/integration-client/components/index.tsx`, `apps/web/src/features/integration-client/use.integration-client.ts`, `apps/web/src/test/integration-client/integration-client-list-load-error.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-api-client`, `frontend-testing` | FU04, FU08, FQ01, FQ02, FQ03, DS-M04, DS-W03 | `bun run --cwd apps/web test:ui src/test/integration-client/integration-client-list-load-error.test.tsx` (fails first): D3 row 8; `bun run --cwd apps/web test:logic src/test/integration-client` green (the hook gains `refetch`); `bun run --cwd apps/web typecheck:heap` | T8, T14 |
| T17 | fe-admin | FE | ui | `apps/web/src/features/master/unit/components/index.tsx`, `apps/web/src/features/master/charge-category/components/index.tsx`, `apps/web/src/test/master-unit/components/unit-list-load-error.test.tsx`, `apps/web/src/test/master/charge-category/charge-category-list-load-error.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-testing` | FU04, FU08, FQ02, FQ03, DS-M04, DS-W03 | `bun run --cwd apps/web test:ui src/test/master-unit/components/unit-list-load-error.test.tsx src/test/master/charge-category/charge-category-list-load-error.test.tsx` (fail first): AC3 case (text, header and search stay, rows show after retry) and D3 row 18; `bun run --cwd apps/web test:ui src/test/master-unit` green; `bun run --cwd apps/web typecheck:heap` | T8, T14 |
| T18 | fe-admin | FE | ui | `apps/web/src/features/user/components/index.tsx`, `apps/web/src/features/user/use.user.ts`, `apps/web/src/features/me/act-as/components/act-as-target-table.tsx`, `apps/web/src/test/user/user-list-load-error.test.tsx`, `apps/web/src/test/user/user-act-as-views.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-api-client`, `frontend-testing` | FU04, FU08, FQ01, FQ02, FQ03, DS-M04, DS-W03 | `bun run --cwd apps/web test:ui src/test/user/user-list-load-error.test.tsx` (fails first): D3 row 29 and `TableSkeleton` while loading; `bun run --cwd apps/web test:ui src/test/user/user-act-as-views.test.tsx` (fails first): its skeleton assertion (lines 286-291) changes to `TableSkeleton` and passes; `bun run --cwd apps/web test:logic src/test/user` green; `bun run --cwd apps/web typecheck:heap` | T8, T14 |
| T19 | fe-purchase-warehouse | FE | route | `apps/web/src/app/(application)/purchase/po/index.tsx`, `purchase/po/approvals/index.tsx`, `purchase/po/deleted-drafts/index.tsx`, `warehouse/index.tsx`, `warehouse/stock-opname/index.tsx`, `warehouse/transfer/index.tsx`, `apps/web/src/test/purchase/po/routes.test.ts`, `apps/web/src/test/purchase/po/po-list-loaders.test.ts`, `apps/web/src/test/purchase/tracking/tracking-loader-guard.test.ts`, `apps/web/src/test/warehouse/transfer/transfer.routes.test.ts`, `apps/web/src/test/warehouse/warehouse-list-loaders.test.ts` | `frontend-dev-flow`, `frontend-route`, `frontend-testing` | FD04, FD05, FD07, FA01, FQ01, FQ03, FQ07 | `bun run --cwd apps/web test:logic src/test/purchase/po/routes.test.ts src/test/purchase/po/po-list-loaders.test.ts src/test/purchase/tracking/tracking-loader-guard.test.ts src/test/warehouse/transfer/transfer.routes.test.ts src/test/warehouse/warehouse-list-loaders.test.ts` (new cases fail first); AC9 guard case passes against the untouched tracking route; `bun run --cwd apps/web typecheck:heap` | T7 |
| T20 | fe-purchase-warehouse | FE | ui | `apps/web/src/features/purchase/po/components/po-approval-table.tsx`, `apps/web/src/features/purchase/po/components/approval-route.tsx`, `apps/web/src/test/purchase/po/po-approval-load-error.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-testing` | FU04, FU08, FQ02, FQ03, DS-M04, DS-W03 | `bun run --cwd apps/web test:ui src/test/purchase/po/po-approval-load-error.test.tsx` (fails first): D3 row 26, and old rows stay while the new page loads (ASSUMPTION `keepPreviousData`); `bun run --cwd apps/web test:ui src/test/purchase/po` green; `bun run --cwd apps/web typecheck:heap` | T8, T19 |
| T21 | fe | FE | self-review | – | `frontend-security-review` | – | Group tests and `bun run --cwd apps/web typecheck:heap` green. One security evidence file per group: `docs/reviews/2026-12-07-list-search-loading-<group>-security.md`. Check each D3 text row against its component with `rg -n -e "Gagal memuat data" apps/web/src/features` (all eleven texts match D3). Ledger row `self-review FE`. No full gate here | T9, T11, T13, T15, T16, T17, T18, T20 |
| T21b | docs | ARC | skill docs | `.agents/skills/frontend-route/SKILL.md` (the loader rows at lines 64-66 and 72-73, and the Loaders section), `.agents/skills/frontend-dev-flow/references/rules.md` (row FD05) | `frontend-route`, `frontend-dev-flow` | AGENTS.md → Skills (edit only `.agents/skills/`), Writing standard | Both files state: a list loader whose list follows the URL search starts its query with `startQuery` or `startInfiniteQuery` from `apps/web/src/lib/loader-prefetch.ts` and never awaits it; data that decides the key, a redirect, or a 404 stays awaited; the table owns `TableSkeleton` and `TableLoadError`. Links resolve. `git diff --check` is clean. Twin-file check of `.agents/prompt-review.md` → Workflow docs self-check: `rg -n -e "startQuery" -e "ensureQueryData" .agents AGENTS.md docs/conventions docs/ai-development-flow.md`; every hit says the same. The CODE branch review also covers this skill diff with the workflow-docs checks (`.agents/prompt-review.md` → When to use, Workflow docs row), by a reviewer of another model family | T7 |
| T22 | fe | FE | hand-off | – | none (hand-off) | – | Group PRs `<branch>-fe-<group>` → `<branch>`, merged by the orchestrator in the order of N2; next ARC (Mikael Aditya N) for records. FE stops | T21 |
| T23 | docs | ARC | docs | `docs/modules/forecast/fg-safety-stock/README.md` (line 37), `docs/modules/forecast/fg-safety-stock/ui.md` (line 258), `docs/lessons/` (one lesson if the reviews give one), `docs/plans/2026-12-07-list-search-loading.md` (`## Record`) | `module-documentation`, `lessons-learned` | – | The two Forecast lines state the non-blocking list and the cached-horizon rule (BR5) with the new `path:line`; links resolve; no PRD row and no Postman change (no endpoint change; `rg -n -e "list search" docs/prd/README.md` finds none). Committed before the CODE branch review | T22 |
| T24 | docs | ARC | hand-off | – | none (hand-off) | – | Hand-off message: records commit, next QA (Mikael Aditya N). ARC stops | T23 |
| T25 | qa | QA | black box | `docs/qa/2026-12-07-list-search-loading.md` → Black box | `frontend-testing` | – | Per `docs/qa/README.md` → Black box testing: one BB case per AC1–AC9 with a 2 s slow response, plus a 500 case and a retry case. The browser run needs the user's yes (FQ06). Every row PASS | T24 |
| T26 | qa | QA | white box | `docs/qa/2026-12-07-list-search-loading.md` → White box, Security review | `frontend-security-review`, `frontend-code-review` | – | Per `docs/qa/README.md` → White box testing: one WB row per BR1–BR7 with `path:line` and its test; security evidence files PASS; CODE branch review `APPROVED` | T24 |
| T27 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a BB case, every BR has a WB row, every finding has a status; QA final review round `APPROVED` | T25, T26 |
| T28 | qa | QA | hand-off | `docs/qa/2026-12-07-list-search-loading.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish` (its gate sees every self-review row and the sign-off). End stop to the user. QA stops | T27 |

AC and BR map (L007, L268): BR1 and AC1, AC2 → T9, T10, T12, T14, T19 (loader tests) and the
existing loading branches. BR2 and AC8 → T14 (empty cache), T15, T18 (`TableSkeleton` swap). BR3 and
AC3 → T8 and the eleven screen tests T11, T13, T15–T18, T20. BR4 and AC4, AC5 → T9 (route 6), T12
(route 20). BR5 and AC6, AC7 → T9. BR6 → T14 (AC8). BR7 and AC9 → T19.

Notes (only decisions a skill template cannot show):
- N1: Loader shapes, helper contract, error texts, and keys are in `## Design` D1–D5. A task does not
  restate them. A worker reads its D2 rows, D3 rows, and D5 key rows.
- N2: Merge order: `fe-core` (T7, T8) first. The orchestrator then records the merge commit as the
  Fork SHA. The five other groups fork from it and run in parallel. They merge in any order: their
  files are disjoint.
- N3: Callers of the hooks that gain `refetch` (L229), found with `rg` because this worktree has no
  CodeGraph index: `useIntegrationClients` → `F/integration-client/components/index.tsx:19` only.
  `useUserQuery` → `F/user/components/index.tsx:96` only; `T/user/user-act-as-views.test.tsx` mocks it.
  Adding a field changes no caller. `PurchaseOrderApprovalTable` has one caller (`approval-route.tsx:53`).
  `loadRMIssuanceList` and `loadRMIssuanceRekap` have only their route files and
  `T/inventory/issuance/issuance-routes.test.tsx` as callers. `prefetchUserManagement` has only `R/user/index.tsx`
  and `T/user/user.route-guard.test.ts`.
- N4: `routeTree.gen.ts` does not change: no route is added or renamed. No `check:parity` run is needed:
  no feature folder is added.
- N5: `docs/plans/` is the only doc file that this branch edits before T21b. The tests need no database
  and no Redis. Run web commands from the repo root with `--cwd apps/web`.
- N6: T21b edits two skill files. A running session keeps the skill text it loaded first
  (`AGENTS.md` → Skills). Workers launched before T21b do not need the new text, because this plan
  states the pattern.

## Ownership

One row per track. A worker writes only its `May write` paths. `apps/web/src/lib/` is a one-writer area
(flow §6.3): only `fe-core` writes it. No generated file changes.

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| fe-core | `claude:sonnet`; FE holder Mikael Aditya N | `bugfix/list-search-loading-fe-core` | `apps/web/src/lib/loader-prefetch.ts`, `apps/web/src/components/table-load-error.tsx`, `apps/web/src/test/lib/`, `apps/web/src/test/components/table-load-error.test.tsx`, `docs/reviews/2026-12-07-list-search-loading-fe-core-security.md` | `apps/api/`, `packages/`, every other `apps/web/src/` path, `apps/web/src/components/ui/` |
| fe-forecast | `claude:sonnet`; FE holder Mikael Aditya N | `bugfix/list-search-loading-fe-forecast` | `apps/web/src/app/(application)/forecast/index.tsx`, `rm.tsx`, `others.tsx`, `discontinue.tsx`, `sales-analytics.tsx`, `recipe/index.tsx`; `apps/web/src/test/forecast/`; `docs/reviews/2026-12-07-list-search-loading-fe-forecast-security.md` | `forecast/settings.tsx`, `forecast/recipe/materials/` (out of scope, BR7), `apps/web/src/features/`, `apps/api/`, `packages/` |
| fe-inventory | `claude:sonnet`; FE holder Mikael Aditya N | `bugfix/list-search-loading-fe-inventory` | `apps/web/src/app/(application)/inventory/` (the nine routes of T10), `apps/web/src/features/inventory/issuance/` (the four components of T11), `apps/web/src/test/inventory/`; `docs/reviews/2026-12-07-list-search-loading-fe-inventory-security.md` | Other `apps/web/src/app/` folders, `apps/api/`, `packages/` |
| fe-outlet | `claude:sonnet`; FE holder Mikael Aditya N | `bugfix/list-search-loading-fe-outlet` | `apps/web/src/app/(application)/outlet/`, `apps/web/src/app/(application)/prodev/index.tsx`, `apps/web/src/features/outlet/components/index.tsx`, `apps/web/src/test/outlet/`, `apps/web/src/test/prodev/logic/`; `docs/reviews/2026-12-07-list-search-loading-fe-outlet-security.md` | `apps/web/src/features/prodev/`, other `apps/web/src/features/outlet/` files, `apps/api/`, `packages/` |
| fe-admin | `claude:sonnet`; FE holder Mikael Aditya N | `bugfix/list-search-loading-fe-admin` | `apps/web/src/app/(application)/activity-log/index.tsx`, `integration-client/index.tsx`, `master/charge-category/index.tsx`, `master/unit/index.tsx`, `user/index.tsx`; `apps/web/src/features/activity-log/components/index.tsx`, `apps/web/src/features/integration-client/components/index.tsx`, `apps/web/src/features/integration-client/use.integration-client.ts`, `apps/web/src/features/master/unit/components/index.tsx`, `apps/web/src/features/master/charge-category/components/index.tsx`, `apps/web/src/features/user/components/index.tsx`, `apps/web/src/features/user/use.user.ts`, `apps/web/src/features/user/user-access.ts`, `apps/web/src/features/me/act-as/components/act-as-target-table.tsx` (only that file); `apps/web/src/test/activity-log/`, `apps/web/src/test/integration-client/`, `apps/web/src/test/master-unit/`, `apps/web/src/test/master/charge-category/`, `apps/web/src/test/user/`; `docs/reviews/2026-12-07-list-search-loading-fe-admin-security.md` | Other files under `apps/web/src/features/me/`, `apps/api/`, `packages/` |
| fe-purchase-warehouse | `claude:sonnet`; FE holder Mikael Aditya N | `bugfix/list-search-loading-fe-purchase-warehouse` | `apps/web/src/app/(application)/purchase/po/index.tsx`, `purchase/po/approvals/index.tsx`, `purchase/po/deleted-drafts/index.tsx`, `warehouse/index.tsx`, `warehouse/stock-opname/index.tsx`, `warehouse/transfer/index.tsx`; `apps/web/src/features/purchase/po/components/po-approval-table.tsx`, `apps/web/src/features/purchase/po/components/approval-route.tsx`; `apps/web/src/test/purchase/po/`, `apps/web/src/test/purchase/tracking/tracking-loader-guard.test.ts`, `apps/web/src/test/warehouse/`; `docs/reviews/2026-12-07-list-search-loading-fe-purchase-warehouse-security.md` | `apps/web/src/app/(application)/purchase/tracking/` (out of scope, BR7), other `apps/web/src/features/purchase/` files, `apps/api/`, `packages/` |
| docs | `ARC` holder (inline session or orchestrator) | `bugfix/list-search-loading`, after the tracks merge | `docs/modules/forecast/fg-safety-stock/README.md`, `docs/modules/forecast/fg-safety-stock/ui.md`, `docs/lessons/`, `.agents/skills/frontend-route/SKILL.md`, `.agents/skills/frontend-dev-flow/references/rules.md`, the plan's `## Record` and ledger | `apps/`, `packages/`, other `.agents/` files |
| qa | `QA` holder | `bugfix/list-search-loading`, after the records commit | `docs/qa/2026-12-07-list-search-loading.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Plan approved: `user, 2026-12-07 (start bundle)`
- Execution mode: `1 (Full execution)`
- Transport: `orca`
- Orchestrator: `claude:opus-5-5` (this pipeline's main session)
- Doc author: `claude:sonnet`
- Doc reviewer: `codex:gpt-6-luna` effort `medium` for r1–r2, `high` from r3 (user, 2026-12-07)
- Main executor: `n/a` (no contract track; Standard frontend-only)
- Parallel executors: fe tracks = `claude:sonnet` (one worker per fe track group)
- Code reviewer: `codex:gpt-6-luna high` (user, 2026-12-07)
- Review cap: `5` (user choice; combined DESIGN+PLAN and whole-branch CODE)
- Finish: `push + draft PR + CI check`; PR base `main`, not `staging` (user, 2026-12-07)
- GitHub tracking: `no`
- Team mode: `team`
- Positions: `SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=n/a; FE=Mikael Aditya N; QA=Mikael Aditya N`
- QA report: `docs/qa/2026-12-07-list-search-loading.md` (scope: AC1–AC9 of `## Discovery` as black-box cases, C13)
- Contract SHA: `n/a` (no contract lock)
- Base commit: `84562ac49` (approval). Fork SHA: fe-core `84562ac49`; other fe groups `d48ffe3ba` (fe-core merge)
- Environment per track: one worktree per group at `~/orca/workspaces/ERP-FLAMBOYAN/list-search-loading-fe-<group>`; frontend Vitest only, no database and no Redis slot

## Record

- QA report: `docs/qa/2026-12-07-list-search-loading.md` — PASS (15 BB, 7 WB; Q1 low open for the user, Q2 low and Q3 info accepted)
- Lessons (staging ids; main ids L501–L503): L502 (list loader never awaits), L503 (check each rule condition per screen, finding O2), L504 (follow up an unfinished Orca review). Slip without a lesson: one RED run piped through `tee` (fe-forecast), covered by L110. Fold due: 112 active lessons (separate `docs/` branch)

## Ledger

Format and writer: `docs/ai-development-flow.md` §7. Each position adds its own self-review row
before its hand-off. The first row is `self-review SA`, copied by `ARC` from the SA hand-off note.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| Docs | T1–T3 | claude:opus-5-5 (orchestrator, SA) | `04325cb9e` → `efdc4a270` | discovery, Ready stop | 0 | Ready 2026-12-07; transport orca (Orca 1.4.294); CLIs claude 2.1.332, codex 0.172.0 |
| Docs | T4 | claude:sonnet (Orca dispatch `ctx_e3c1e8a14e4f`) | `efdc4a270` → `3e4d00e85` | design + plan, docs mode | 0 | worker_done succeeded; 1 file, 369 insertions, Discovery unchanged |
| review-PLAN | r1 | codex:gpt-6-luna medium | `b950ecdc9` | Orca `ctx_bfb4a0299bde`, read-only review worktree | REVISE, 1 high (rejected), partial | `docs/reviews/2026-12-07-list-search-loading-plan-r1.md` |
| review-PLAN | r2 | codex:gpt-6-luna medium (3 slices) | `018415a9a` | Orca `ctx_ae590ef05316`, `ctx_7b2ac8aa2e6b`, `ctx_1fbc80acffae` | REVISE, 3 medium (A1 accepted, B1 rejected, C1 accepted modified) | `docs/reviews/2026-12-07-list-search-loading-plan-r2.md` |
| Docs | T4 fix r2 | claude:sonnet (Orca `ctx_1e174dc7f4e1`) | `1beff6a97` → `076137f83` | A1, C1 | 0 | 16 insertions, 15 deletions, plan only |
| review-PLAN | r3 | codex:gpt-6-luna high (3 slices) | `c3cd5f735` | Orca `ctx_e13ed8d0f5fc`, `ctx_d67757a61967`/`ctx_d92dc5302ad0`, `ctx_1c6dbf2b0c9a`/`ctx_0990668e2df8` | A REVISE (A1 high, rejected); B APPROVED; C APPROVED | `docs/reviews/2026-12-07-list-search-loading-plan-r3.md` |
| review-PLAN | r4 | codex:gpt-6-luna high (slice A) | `41eda08a6` | Orca `ctx_4452f26dc12e` | APPROVED, 0 open | `docs/reviews/2026-12-07-list-search-loading-plan-r4.md` |
| self-review SA | T2 | claude:opus-5-5 (SA Mikael Aditya N) | `efdc4a270` | BR/AC quality check, coverage §2 | 0 | SA hand-off note in `## Ready`: every AC names its BR; no open question |
| self-review ARC | T5 | claude:opus-5-5 (ARC Mikael Aditya N) | `41eda08a6` | plan checklist, ownership, AC/BR map | 0 | 32 routes in one task each (r3 C); disjoint `May write`; fe-core first; DESIGN+PLAN loop APPROVED (r3, r4) |
| Start bundle | T6 | user | f07460e94 | approve + mode 1 + D8 Q1 yes, Q2 yes | 0 | AskUserQuestion answers, 2026-12-07 |
| review-PLAN | r5 | codex:gpt-6-luna high | `93156cb7f` | Orca `ctx_5fa5cf13cd50`, delta | APPROVED, 0 open (1 low, no action) | `docs/reviews/2026-12-07-list-search-loading-plan-r5.md` |
| Build | T7, T8 + security | claude:sonnet (Orca `ctx_78723ca40804`) | `84562ac49` → `35105d49a` | T7, T8, track checks, frontend-security-review | 0 | `992f9fbb6`, `b2c95ea47`; web gate 4483 tests; Status PASS, 0 findings |
| Fix | O1 (orchestrator, medium: optional `revalidate`) | claude:sonnet (Orca `ctx_caf2563cec16`) | `35105d49a` → `26c53bdb1` | loader-prefetch test, typecheck:heap, verify-greps | 0 | RED (TypeError on the default call) → GREEN 14 tests; orchestrator rerun 14 passed |
| Merge | fe-core | claude:opus-5-5 (orchestrator) | `26c53bdb1` → `d48ffe3ba` | `git merge --no-ff --no-edit` | 0 | Fork SHA of the other groups |
| Launch | T9 / T10–T11 / T14–T18 / T19–T20 | claude:sonnet (Orca `ctx_c5544b7f3093`, `ctx_265377fa7d1f`, `ctx_ac10c0cca326`, `ctx_68b0189f59aa`) | `d48ffe3ba` | fe-forecast, fe-inventory, fe-admin, fe-purchase-warehouse | – | fe-outlet launches when a slot frees (Orca: about 4 parallel workers) |
| Launch | T12–T13 | claude:sonnet (Orca `ctx_0b95e01d056e`) | `d48ffe3ba` | fe-outlet | – | launched when fe-forecast freed a slot |
| Build | T9 + security | claude:sonnet (Orca `ctx_c5544b7f3093`) | `d48ffe3ba` → `3bf618761` | T9, track checks, frontend-security-review | 0 | `7f477ed61`; RED `expected 'blocked' to be 'resolved'` (routes 3, 6, and four more), GREEN 13 + 864 forecast; PASS, 0 findings. Slip: one RED run piped through `tee` (L110) |
| Fix | O2 (orchestrator, medium, BR3: FG, Others, RM, Recipe tables had no "Coba Lagi") | claude:sonnet (Orca `ctx_6ae41a925048`) | `3bf618761` → `a8e0662d1` | forecast-list-load-error UI test, test:logic forecast, gate, verify-greps | 0 | `653fd02da`; RED 4/4 → GREEN; ui forecast 791, logic 864, gate 4494; ownership extended to the four feature files (orchestrator decision: D3 marked them "exists", but their error branch had no retry) |
| Build | T10–T11 + security | claude:sonnet (Orca `ctx_265377fa7d1f`) | `d48ffe3ba` → `c03dc448b` | T10, T11, track checks, security | 0 | `04673bc7c`, `ab676d689`; orchestrator rerun 14 logic + 150 ui; PASS |
| Build | T19–T20 + security | claude:sonnet (Orca `ctx_68b0189f59aa`) | `d48ffe3ba` → `21689f91f` | T19, T20, track checks, security | 0 | `4443a1cc7`, `0297cbed2`; orchestrator rerun 35 logic + 6 ui; PASS |
| Build | T12–T13 + security | claude:sonnet (Orca `ctx_0b95e01d056e`) | `d48ffe3ba` → `a9d41991e` | T12, T13, track checks, security | 0 | `cb83b606f`, `25605166e`; orchestrator rerun 17 logic + 5 ui; PASS |
| Build | T14–T18 + security | claude:sonnet (Orca `ctx_ac10c0cca326`) | `d48ffe3ba` → `e0c1d8630` | T14–T18, track checks, security | 0 | `1d2cc54d0`, `7949073f1`, `38b2c5f52`, `6ffd0331d`, `fd9163ac2`; orchestrator rerun 23 logic + 117 ui; PASS with 2 remarks (403 view, `/user` bootstrap race) for QA |
| Merge | fe-inventory, fe-purchase-warehouse, fe-outlet, fe-admin, fe-forecast | claude:opus-5-5 (orchestrator) | → `969ee89f6` | `git merge --no-ff --no-edit` each | 0 | `c5fff9285`, `b1d5978c0`, `2d73b637f`, `ab03c3851`, `969ee89f6`; no conflict |
| Docs | T21b | claude:opus-5-5 (ARC) | `969ee89f6` → `243a3815e` | skill edits; `git diff --check`; twin-file grep | 0 | frontend-route SKILL.md, errors-and-pending.md, templates/list-route.md, rules.md FD05, frontend-code-review FD05 row, architecture.md, frontend-api-client loaders line (twin files of the same rule) |
| Verify | O7 baseline | claude:opus-5-5 (orchestrator) | `d5088af11` | `frontend-verify` steps 1, 3–7 | 0 | check 0 error (1 F005 warn in an untouched file); test:logic 490 files / 4552 tests; test:ui 342 files / 3697 tests; build ✅; route tree unchanged; verify-greps no hit (2595 added lines); `check:security` PASS (104 files, 1 scope). Steps 0, 8 skipped: no `packages/shared` or dependency change |
| review-CODE | r1 | codex:gpt-6-luna high (9 slices) | `41254017c` | Orca `ctx_c01805529040`, `ctx_fb429b43710e`, `ctx_56b00d2fba76`, `ctx_95e4a32501f4`, `ctx_eec0e997062d`, `ctx_7bf451176d98`, `ctx_2c92640339ee`, `ctx_8e36f93f6130`, `ctx_3215d9d9f747` | APPROVED, 0 findings | `docs/reviews/2026-12-07-list-search-loading-code-branch-r1.md` |
| Docs | T23 | claude:opus-5-5 (ARC) | `f41cb52e9` → (this commit) | Forecast doc lines, lessons, review-lessons line | 0 | `fg-safety-stock/README.md` root-cause line, `ui.md` state lines; L501–L503 (staging ids L502–L504); `lessons.ts check` ok (pre-existing index warnings) |
| review-CODE | r2 | codex:gpt-6-luna high | `dcc9caef9` | Orca `ctx_5816eccabc59`, delta (docs) | APPROVED, 0 findings | `docs/reviews/2026-12-07-list-search-loading-code-branch-r2.md` |
| QA setup | T25 | claude:opus-5-5 (QA) | `dcc9caef9` | dev account `qa-list-search@local.test` (role `dev`, local dev DB, user request "Buatkan akun saja"); web on :3011; QA delay proxy :3013 (`/tmp/list-search-loading/qa/slow-proxy.ts`: list GET + 2 s, `qa500` → HTTP 500) | 0 | live run by claude:haiku subagent in the Orca browser split pane |
| QA | T25–T26 | claude:haiku (live browser) + claude:opus-5-5 (QA holder) | `195ce5c8f` | live rounds 1–2, A/B outlet 404, screenshot check; QA report | 0 | `docs/qa/2026-12-07-list-search-loading.md` PASS; env fixes: dev DB `migrate deploy`, main checkout `prisma generate`, API restart, QA proxy gzip header fix |
| self-review QA | T27 | claude:opus-5-5 (QA Mikael Aditya N) | `14e54bcda` | QA checklist `docs/qa/README.md` | 0 | every AC has a BB row (AC6, AC7, AC9 automated with the reason); every BR has a WB row; every finding has a status; test paths checked to exist |
| review-QA | r1 | codex:gpt-6-luna high | `14e54bcda` | Orca `ctx_07b3ba1b321f` | REVISE, 1 medium (QF1 accepted), 1 low (QF2 accepted) | `docs/reviews/2026-12-07-list-search-loading-qa-final-r1.md` |
| review-QA | r2 | codex:gpt-6-luna high | `fc905ea0b` | Orca `ctx_422182576598`, delta | APPROVED, 0 findings | `docs/reviews/2026-12-07-list-search-loading-qa-final-r2.md` |
| End stop | T28 | user | `0b31f288f` | Q1 decision, black box sign-off | 0 | Q1: fix on this branch; sign-off: Setuju |
| Fix | Q1 (QA, low) | claude:sonnet (Orca `ctx_d61db7596589`, fe-core) | `0b31f288f` → `59be8ae78` | components UI tests, related UI tests, web gate, verify-greps, check:security | 0 | `5e53f35c3`; RED 2 failing → GREEN; gate 4552; orchestrator rerun 44 files / 313 tests |
| review-CODE | r3 | codex:gpt-6-luna high | `caf1b4257` | Orca `ctx_b8018f74426b`, delta (Q1) | APPROVED, 0 findings | `docs/reviews/2026-12-07-list-search-loading-code-branch-r3.md` |
| Verify | final (branch-finish §2) | claude:opus-5-5 (QA) | `63dda92ed` | `frontend-verify` 1, 3–7; check:parity --strict; check:bun; branch-finish §1 checks | 0 | check 0 error (1 F005 warn, untouched file); logic 490 / 4552; ui 342 / 3701; build ✅; route tree unchanged; verify-greps no hit (2632 lines); check:security PASS (119 files); parity 0/0; Bun 1.4.5; protected-branch, positions (55 commits, 0 error), commit-msg, plan-gate, golden ok; lessons check ok (Fold due: 112 active lessons) |
