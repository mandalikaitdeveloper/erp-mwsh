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

## Not covered visually (blocked)

- Outlet in trash (spec §6.3 matrix): the dev database has no trashed outlet; a soft delete is a data write that was not approved. Covered by `apps/web/src/test/outlet/stock/stock-access.test.ts` and `detail-header.test.ts`.
- Table with stock rows: the dev database has no outlet stock. Covered by the API service and route tests (`apps/api/src/test/outlet/stock/`).
