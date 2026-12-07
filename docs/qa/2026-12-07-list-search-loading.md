# QA: List search loading

Date: 2026-12-07 · Branch: `bugfix/list-search-loading` · Plan: [2026-12-07-list-search-loading](../plans/2026-12-07-list-search-loading.md)
Modules: platform change in `apps/web` (forecast, inventory, outlet, prodev, master, activity-log, integration-client, user, purchase, warehouse)
Tested build: `195ce5c8f` (code equal to `41254017c`, the CODE r1 commit; later commits change docs only). First report commit: `14e54bcda`; QA final review r1 fixes: the commit that adds `docs/reviews/2026-12-07-list-search-loading-qa-final-r1.md` · Team mode: team · QA holder: Mikael Aditya N
Result: PASS · Sign-off: Mikael Aditya N (QA holder and user), 2026-12-07

## Environment

- API: `http://localhost:3000` (main checkout at `04325cb9e`, the merge base; no backend change on this branch). Web: this branch on `http://localhost:3011`, started with `VITE_API_URL=http://localhost:3013`.
- QA delay proxy `http://localhost:3013` → API (`/tmp/list-search-loading/qa/slow-api-proxy.ts`, outside the repo): every `GET /api/*` with `search` or `page` waits 2 s; a `search` that contains `qa500` answers HTTP 500 while the fail mode is on.
- Database: development database `flamboyan` on `localhost:5432` (never production). It was 4 migrations behind `main`; `prisma migrate deploy` ran on it with the user's approval, then the API restarted.
- Account: `qa-list-search@local.test`, role `dev` (created for this QA run on the user's request; no password in this report).
- Tools: Orca embedded browser (split pane), `orca snapshot` / `eval` / `screenshot`, driven by a `claude:haiku` subagent; screenshots checked by the QA holder.
- Probe: `orca eval` during the 2 s wait reads `pagePending` (the `RoutePending` element `[role="status"][aria-label="Memuat halaman"]`), the skeleton count (`[data-slot="skeleton"]`), the search inputs, the heading, and the in-table error text.

## Black box

Pass rule of a list search case: during the wait `pagePending` is false, the search input keeps the typed value, the heading stays, and the table area shows a skeleton.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | Forecast FG, type `alpha` in Cari; probe at 0.8 s and 1.5 s | Page, Cari with `alpha`, filters stay; table skeleton; no page skeleton | `pagePending:false`, `skeletons:66`, input `alpha`, heading "Forecast FG" at both probes; URL got `search=alpha` | PASS | `/tmp/list-search-loading/qa/shots/r2-ac1-forecast-alpha.png` |
| BB2 | AC1 | main | Forecast FG, change Status to "Finalized"; probe | Same as BB1 | `pagePending:false`, `skeletons:66`, input kept `alpha`; URL got `status=FINALIZED` | PASS | `r2-ac1b-forecast-status-filter.png` |
| BB3 | BR1 | main | Forecast RM (Rekomendasi FFO), type `alpha`; probe | Same as BB1 | `pagePending:false`, `skeletons:66`, input `alpha`, heading "Rekomendasi FFO" | PASS | `r2-rm-search-alpha.png` |
| BB4 | AC2 | boundary | Satuan UOM, change the page size (only 4 units exist, so no page 2); probe | Header and search stay; table skeleton | `pagePending:false`, `skeletons:66` at 0, 0.8, 1.5 s; URL `take=100` | PASS | `r2-ac2-satuan-page-size.png` |
| BB5 | AC3 | negative | Satuan UOM, search `qa500` (HTTP 500) | "Gagal memuat data satuan. Silakan coba lagi." and "Coba Lagi" in the table; header and search stay | Text and button shown; `pagePending:false`; input `qa500` | PASS | `r2-ac3-satuan-qa500-error.png` |
| BB6 | AC3 | recovery | Fail mode off, click "Coba Lagi" | Error gone; result shows | Error gone; "Tidak ada data ditemukan." (no unit matches `qa500`) | PASS | `r2-ac3-satuan-after-coba-lagi.png` |
| BB7 | BR3 | negative | Forecast FG, search `qa500` | "Gagal memuat data forecast FG. Silakan coba lagi." and "Coba Lagi"; page stays | As expected; `pagePending:false` | PASS | `r2-br3-forecast-qa500-error.png` |
| BB8 | BR3 | recovery | Fail mode off, click "Coba Lagi" on Forecast FG | Error gone | Error gone | PASS | `r2-br3-forecast-after-coba-lagi.png` |
| BB9 | BR3 | negative | Toko / Outlet and Log Aktivitas, search `qa500` | "Gagal memuat data outlet. …" and "Gagal memuat data log aktivitas. …" with "Coba Lagi" | As expected on both; `pagePending:false` | PASS | `br3-outlet-qa500-error.png`, `br3-activity-log-qa500-error.png` |
| BB10 | AC4 | main | Open `/forecast/rm` without `group` (`fg_forecast_active` true) | URL changes to `group=FFO`, as before | Final URL ends with `group=FFO`; heading "Rekomendasi FFO" | PASS | `r2-ac4-rm-redirect.png` |
| BB11 | AC5 | negative | Open `/outlet/qa-does-not-exist-404` on `:3011` | 404 page of the outlet detail, as before | "Outlet tidak ditemukan" with "Kembali ke Daftar" | PASS | `ac5-B-branch-3011.png` |
| BB12 | AC8 | main | Dashboard, reload, sidebar → Satuan UOM; probe at 0.5 s and 1.5 s | Header and search at once; table skeleton | `pagePending:false`, `skeletons:66`, heading "Satuan UOM" at both probes | PASS | `ac8-first-visit-satuan-loaded.png` |
| BB13 | AC6 | main | Covered by BB1: Forecast FG search with cached settings | The loader does not wait for the settings re-read | No page skeleton during the search (BB1); the unit test proves the key uses the cached horizon | PASS | BB1; WB5 |
| BB14 | AC7 | negative | First visit with a failing settings request | Route error page, as before | Not run in the browser (needs a settings outage); automated test WB5 | PASS (automated) | WB5 |
| BB15 | AC9 | main | Purchase Tracking search with a slow response | Route pending view after 300 ms, as before | Not run: the QA account (role `dev`) has no tracking permission ("Akses Ditolak"). The route file is unchanged on this branch; WB7 proves the loader still waits | PASS (automated) | `ac7-purchase-tracking-access-denied.png`; WB7 |

Notes: the first live round ran before the development database was migrated; Forecast FG then failed in `getGlobalSettings` (environment, not this branch). The first proxy also bypassed and reloaded the page; the outlet 404 FAIL of that round came from the proxy path and passed on `:3011` directly (BB11). Only the second round counts for BB1–BB8 and BB10.

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1, BR6 | `apps/web/src/lib/loader-prefetch.ts` (`startQuery`, `startInfiniteQuery`) | Returns `void`; attaches `.catch`; `staleTime: "static"` unless `revalidate` | `src/test/lib/loader-prefetch.test.ts` → "returns undefined and starts one query while the list never resolves", "swallows a rejected request and leaves the error in the cache for the table", "revalidate keeps the staleTime of the factory" | PASS | 14 tests |
| WB2 | BR1, BR6 | 32 route loaders (plan inventory) | Loader returns while the list never resolves; exact key | `src/test/forecast/forecast-list-loaders.test.ts` → "Others starts its list under the table key and returns at once", "Recipe starts the with-recipe and the missing-recipe lists without a wait"; `src/test/inventory/inventory-list-loaders.test.ts` → "${name}: the loader does not wait for a pending list query"; `src/test/outlet/outlet-list-loaders.test.ts` → "starts the list query and returns at once"; `src/test/prodev/logic/prodev-list-loader.test.ts` → "starts the projection list query and returns at once while the list never resolves"; `src/test/purchase/po/po-list-loaders.test.ts` → "approvals starts the approvals query and returns at once"; `src/test/warehouse/warehouse-list-loaders.test.ts` → "warehouse list starts the list query and returns at once"; `src/test/activity-log/activity-log-loader.test.ts`, `src/test/integration-client/integration-client-loader.test.ts`, `src/test/master-unit/unit-route-loader.test.ts`, `src/test/master/charge-category/charge-category-route-loader.test.ts` → "returns at once while the list request never resolves, under the table query key"; `src/test/master-unit/unit-route-loader.test.ts` → "returns at once for the first visit with an empty cache (AC8)" | PASS | RED `expected 'blocked' to be 'resolved'` recorded per track (plan ledger) |
| WB3 | BR2 | `TableSkeleton` branches; swaps in `features/activity-log/components/index.tsx`, `features/user/components/index.tsx`, `features/me/act-as/components/act-as-target-table.tsx` | `isLoading` → `TableSkeleton` | `src/test/activity-log/activity-log-load-error.test.tsx` → "shows TableSkeleton, not the old block, while the list loads"; `src/test/master-unit/components/unit-list-load-error.test.tsx` → "shows TableSkeleton while the list loads and no error text (BR2)"; `src/test/user/user-act-as-views.test.tsx` → "shows a skeleton while the targets load" (asserts skeleton cells in `table tbody`) | PASS | |
| WB4 | BR3 | `apps/web/src/components/table-load-error.tsx` and 15 screens (11 of D3 + 4 of finding O2) | `isError` → `TableLoadError` with the hook's `refetch` | `src/test/components/table-load-error.test.tsx` → "calls onRetry once when the user clicks Coba Lagi"; `src/test/master-unit/components/unit-list-load-error.test.tsx` → "shows the rows after Coba Lagi when the API answers (AC3)"; `src/test/forecast/forecast-list-load-error.test.tsx` → "%s shows the shared error and retries through refetch" (FG, Others, RM), "Recipe table shows the shared error and retries through refetch"; `src/test/inventory/issuance/issuance-load-error.test.tsx` → "${name}: shows the exact text and keeps the page title and the filters", "${name}: Coba Lagi calls refetch of the screen query"; `src/test/outlet/components/outlet-list-load-error.test.tsx` → "shows the outlet text and Coba Lagi in the table area, and no skeleton or table", "Coba Lagi calls refetch of the outlet query"; `src/test/integration-client/integration-client-list-load-error.test.tsx` and `src/test/master/charge-category/charge-category-list-load-error.test.tsx` → "shows the error text and Coba Lagi; the header and the search field stay", "calls refetch once when the user clicks Coba Lagi"; `src/test/user/user-list-load-error.test.tsx` → "shows the error text and Coba Lagi; the header, the search field, and Tambah User stay"; `src/test/purchase/po/po-approval-load-error.test.tsx` → "fetches the list again on Coba Lagi and shows the rows when the API answers"; `src/test/activity-log/activity-log-load-error.test.tsx` → "calls refetch once when the user clicks Coba Lagi" | PASS | |
| WB5 | BR4, BR5 | `apps/web/src/app/(application)/forecast/index.tsx` loader | Cached settings → no wait + background re-read; no cache → await settings; list `startQuery` | `src/test/forecast/forecast-route-loader.test.ts` → "a search change keeps the page: the cached horizon answers and the list loads in the table (AC6)", "the first visit waits for the shared horizon only, not for the list", "a settings failure on the first load still reaches the route error, also with a URL horizon" (AC7) | PASS | |
| WB6 | BR4 | `forecast/rm.tsx` (settings, redirect, recommendation settings awaited); `outlet/$slug/index.tsx` (info awaited) | Redirect and 404 still reach the router | `src/test/forecast/forecast-route-loader.test.ts` → "opening without a group while the FG forecast is active redirects to FFO (AC4)", "a search change with a group and cached settings keeps the page and lists under the group horizon"; `src/test/outlet/outlet-list-loaders.test.ts` → "AC5: a missing outlet still rejects the loader with the 404, so the route shows its 404 page", "waits for the outlet info, then starts the stock query without waiting for it" | PASS | BB10, BB11 live |
| WB7 | BR7 | `apps/web/src/app/(application)/purchase/tracking/index.tsx` (unchanged), `forecast/recipe/materials/$rm_slug.tsx` (unchanged) | Tracking loader still waits | `src/test/purchase/tracking/tracking-loader-guard.test.ts` → "is still pending while the list request never resolves" | PASS | No diff in either route file |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| fe-core | `docs/reviews/2026-12-07-list-search-loading-fe-core-security.md` | 0 | PASS |
| fe-forecast | `docs/reviews/2026-12-07-list-search-loading-fe-forecast-security.md` | 0 | PASS |
| fe-inventory | `docs/reviews/2026-12-07-list-search-loading-fe-inventory-security.md` | 0 | PASS |
| fe-outlet | `docs/reviews/2026-12-07-list-search-loading-fe-outlet-security.md` | 0 | PASS |
| fe-admin | `docs/reviews/2026-12-07-list-search-loading-fe-admin-security.md` | 0 | PASS (2 remarks) |
| fe-purchase-warehouse | `docs/reviews/2026-12-07-list-search-loading-fe-purchase-warehouse-security.md` | 0 | PASS |

`bun run check:security` on the merged branch: `security-quality: PASS (104 changed files, 1 security scope(s))` (O7 baseline, plan ledger).

CODE review (another model family): `codex:gpt-6-luna` effort `high`, round 1 (9 slices) `APPROVED` at `41254017c`
(`docs/reviews/2026-12-07-list-search-loading-code-branch-r1.md`), round 2 (docs delta) `APPROVED` at `dcc9caef9`
(`docs/reviews/2026-12-07-list-search-loading-code-branch-r2.md`).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | BB5, BB7, BB9 | `TableLoadError` renders `RouteError`, whose heading reads "Gagal Memuat Halaman" although only the table failed and the page stays. The body text names the object correctly. Same wording as the Supplier precedent (`c98ee282c`) | FE | fixed in `5e53f35c3` (user decision 2026-12-07: fix on this branch): `RouteError` takes an optional `title`; `TableLoadError` passes "Gagal Memuat Data"; route error pages keep "Gagal Memuat Halaman". Tests: `src/test/components/table-load-error.test.tsx`, `src/test/components/route-error.test.tsx` |
| Q2 | low | BB5, BB7 | The in-table error appears after the query retries (global `retry` of the query client), not after the first failure. With the 2 s proxy delay it took 10–15 s; with a real API it adds the retry backoff only. Before the change a failed loader showed the route error after one attempt | FE | accepted risk — the query defaults are a non-goal of the plan |
| Q3 | info | fe-admin security remark 1 | A 403 on a list now shows the generic in-table text instead of the route "Akses Ditolak" view. `beforeLoad` still stops a user without the key before the request; a 403 needs a permission change during the session | FE | accepted risk |

## Sign-off

- [x] Every BB and WB row is PASS (BB14 and BB15 by automated test, with the reason).
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael Aditya N, 2026-12-07 (QA final review r2 APPROVED). Black box sign-off: Mikael Aditya N, 2026-12-07 (end stop). Q1 fix `5e53f35c3` checked by its UI tests; the browser cases do not depend on the heading text.
