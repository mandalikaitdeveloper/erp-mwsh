# Outlet inventory view — visual evidence

- Date: 2026-10-15. Branch `feature/outlet-inventory-view` at `c2de135e`.
- Runner: Playwright (Python) with the installed Google Chrome (`channel="chrome"`), headless, 1440×900 and 375×812.
- Servers: API `bun src/server.ts` on :3000 (dev database), web `vite dev` on :3001. The coordinator started both and stopped both after the run.
- Actors: the seeded dev account (system position: all permissions); `staff-purchasing@flamboyan.local` (seeded position, no `outlet:*` key).
- Temporary data change, approved by the user: `outlet:stock:read` was added to position `staff-purchasing` for cases C1–C3 and removed in a `finally` block. After each run the position has its original 10 permissions (verified through `GET /api/app/rbac/positions`).
- `results.json` holds the first run. The C1 assertion failed in that run because the "Toko / Outlet" group was collapsed; the rerun expands the group (`c1-stock-only-sidebar-expanded.png`) and passes.

## Fixture facts (dev database)

- 29 active outlets, 4 with type ONLINE, 0 in trash.
- 0 `fg_stocks` rows at an outlet location. All summary rows show 0 and `—`, and every detail card shows the empty state.

## Cases

| Case | Actor | Result | File |
|---|---|---|---|
| A1 Sidebar hides the "Toko / Outlet" group | staff, no outlet key | PASS | `a1-staff-no-perm-sidebar.png` |
| A2 `/outlet/stock` redirects to `/` | staff, no outlet key | PASS | `a2-staff-no-perm-redirect.png` |
| B1 Summary default, 29 outlets | dev | PASS | `b1-stock-summary-default.png` |
| B2 `type=ONLINE` shows 4 rows | dev | PASS | `b2-stock-summary-filter-online.png` |
| B3 Search without a match shows "Tidak ada outlet yang cocok." | dev | PASS | `b3-stock-summary-empty.png` |
| B4 Summary at 375 px, no page-level horizontal scroll | dev | PASS | `b4-stock-summary-mobile.png` |
| B5 Outlet list links code and name to `/outlet/$slug` | dev | PASS | `b5-outlet-list-link.png` |
| B6 Detail shows the info card and the stock card | dev | PASS | `b6-detail-both-permissions.png` |
| B7 Detail with `include_zero=true` | dev | PASS | `b7-detail-include-zero.png` |
| B8 Detail at 375 px, no page-level horizontal scroll | dev | PASS | `b8-detail-mobile.png` |
| C1 Group "Toko / Outlet" shows only "Stok Outlet" | staff + `outlet:stock:read` | PASS (rerun) | `c1-stock-only-sidebar.png`, `c1-stock-only-sidebar-expanded.png` |
| C2 Summary renders | staff + `outlet:stock:read` | PASS | `c2-stock-only-summary.png` |
| C3 Detail hides the info card; header comes from the stock response ("MP KARAWACI") | staff + `outlet:stock:read` | PASS | `c3-stock-only-detail.png` |

Console errors: the only error in both runs is `401 POST /api/auth/refresh` on `/login` before submit (the app tries to refresh a session that does not exist yet). After login there were 0 HTTP 401 responses and 0 page errors.

## Fixture run on `flamboyan_test` (closes the blocked cases)

Whole-branch review r1 (Codex) returned BLOCKED because the trash matrix and a detail table with stock were not shown in a browser. The user chose option A: a temporary fixture on the disposable test database, so the dev database stays unchanged.

- Fixture script: coordinator scratch `fixture.ts` (`setup` / `cleanup`). It refuses any database other than `flamboyan_test`.
- Fixture: three accounts `vis-both@vis.test` (`outlet:read`, `outlet:stock:read`), `vis-info@vis.test` (`outlet:read`), `vis-stock@vis.test` (`outlet:stock:read`), all with `is_system: false`; outlet `vis-a` (active) with FG qty 25, 0 and -3 for 2026-10; outlet `vis-t` (in trash) with one stock row.
- Servers: API `NODE_ENV=test bun src/server.ts` on :3000 (test database, Redis db 2), web `vite dev` on :3001. Both stopped after the run.
- Cleanup: `fixture.ts cleanup` ran after each run. Remaining rows: 0 outlets `VIS-*`, 0 accounts `@vis.test`, 0 FG `VIS-*`.
- `results-fixture.json` holds the run results. The layout scrolls inside the app shell, so full-page screenshots show the top of the page; the `*-table.png` files are element screenshots of the table.

| Case | Actor | Result | File |
|---|---|---|---|
| D1 Summary shows only the active outlet, SKU 1, total 25; the trashed outlet is absent | both | PASS | `d1-summary-with-stock.png`, `d1-summary-with-stock-table.png` |
| D2 Detail default hides qty ≤ 0 (1 row) | both | PASS | `d2-detail-with-stock-default.png`, `d2-detail-with-stock-default-table.png` |
| D3 Switch "Tampilkan qty 0" shows 25, 0 and -3 (3 rows) | both | PASS | `d3-detail-include-zero-toggle.png`, `d3-detail-include-zero-table.png` |
| D4 Detail with stock at 375 px, no page-level horizontal scroll | both | PASS | `d4-detail-with-stock-mobile.png` |
| D5 Detail of an active outlet: header from the stock response, info card hidden, table visible | stock only | PASS | `d5-stock-only-detail-with-stock.png`, `d5-stock-only-detail-table.png` |
| T1 Trashed outlet: "Di trash" badge, no stock card | info only | PASS | `t1-trash-info-only.png` |
| T2 Trashed outlet: full-page "Outlet tidak ditemukan", no info card | stock only | PASS | `t2-trash-stock-only.png` |
| T3 Trashed outlet: "Di trash" badge and "Stok tidak tersedia untuk outlet di trash." | both | PASS | `t3-trash-both-permissions.png` |

HTTP errors: none in D1–D5 and T1–T3, except the expected 404 from the stock endpoint in T2 and `/auth/refresh` on `/login` before submit.

All spec §6.3 permission × trash combinations and spec §7 visual cases now have browser evidence.
