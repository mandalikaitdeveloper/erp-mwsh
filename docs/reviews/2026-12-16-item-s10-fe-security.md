# Frontend security review — item S10 Outlet on items (fe track, T11–T13)

Scope: apps/web (diff `1a59b054c..HEAD`: T11 `c70c1c506`, T12 `ce93ee85d`, T13 `135d0e3e7`): `features/outlet`, `app/(application)/outlet`, `features/warehouse/stock/{outlet,outlet-sales,card}`, `components/layout/sidebar.config.ts`, `features/rbac/permission/permission-scopes.ts`
Skill: frontend-security-review
Findings: none open. No finding needs a fix. Two notes: (1) the sidebar entry "Stok Outlet" now needs only `outlet:item-stock:read`; a user who held only the old `outlet:stock:read` key loses the entry by design (BR10). (2) The old key `outlet:stock:read` still exists in `@erp/shared`; task T16 removes it, and no web code uses it now.
Remediation: none needed
Re-review: T13 head `135d0e3e7`. `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` exit 0 (conventions, arch, typecheck, logic 617 files and 6690 tests pass). `test:ui` over `src/test/outlet src/test/warehouse src/test/layout` 102 files and 1149 tests pass. `bun run --cwd apps/web build` exit 0. `verify-greps --include-ui` no hit. `check:parity` 0 error, 0 warn. `git grep` for `/outlet/item-stock`, `features/outlet/stock`, `OUTLET_STOCK_QUERY_ROOT`, and `outlet.stockRead` in `apps/web/src` prints nothing; the same grep on `1a59b054c` prints hits. The orchestrator runs `bun run check:security` on the committed head
Status: PASS

## Entry points reviewed: 10

| Entry point | Hook → service → backend route | Key |
|---|---|---|
| `/outlet/stock` list | `useOutletStock*` → `warehouse/stock/outlet` service → `GET /warehouse/stock/outlet` | `outlet:item-stock:read` |
| `/outlet/stock/$itemId` card | card hook → `GET …/outlet/:itemId/card` | `outlet:item-stock:read` |
| `/outlet/stock/condition/$slug` | condition detail hook → `GET …/condition/:slug` | `outlet:item-stock:read` |
| `/outlet/stock/transfer/new`, `/transfer/$slug/edit` | transfer form hooks → transfer routes | `outlet:item-stock:transfer` |
| `/outlet/stock/transfer/$slug` | transfer detail hook | `outlet:item-stock:read` |
| `/outlet/stock/sales-import/new`, `/$slug` | sales import hooks → S7g routes | `outlet:item-stock:sales-import` / read (unchanged guards) |
| `/outlet/$slug` | outlet detail hook → `GET /outlet/:slug` | `outlet:read` |
| "Lihat Stok" link | navigation only, `/outlet/stock?outlet=<slug>` | `outlet:item-stock:read` |
| Safety Stock scope panel (T11) | `useSafetyStock*` → `GET /outlet/sales/safety-stock` | `outlet:sales:read` |
| Sidebar "Stok Outlet" | navigation only | `outlet:item-stock:read` |

The T13 change moves routes and links. It adds no endpoint, no service, and no mutation. The backend route files of the `be` track merge later: every key above comes from `docs/modules/outlet/items/api.md` and the plan. Mark: verify after merge.

## Checklist

| Area | Result |
|---|---|
| Authorization (FS01) | The moved route files keep their `requirePermission` guards (read key for pages; transfer key for the Retur form), proved by `test/warehouse/stock/outlet/outlet-route-guards.test.ts` on the new paths. The sidebar entry has `perm: PERMISSIONS.outlet.itemStockRead`. "Lihat Stok" needs `outlet:item-stock:read` and a non-Trash outlet; the page guard needs `outlet:read`. Every key comes from `PERMISSIONS`. No super-admin logic inline. The old route and the old key leave the web code, so no guard points to a removed key |
| Tokens and session (FS02) | The track touches no token, no Web Storage, and no jotai store write on the server |
| Transport (FS07, FS08) | No new `fetch`. The removed `features/outlet/stock` service was the only change in transport; the item stock services stay on `apiFetch` |
| Env (FS05) | No `import.meta.env` and no `VITE_*` use added |
| Rendering (FS03) | No `dangerouslySetInnerHTML`. The two `window.open` calls (`outlet-adjust-panel`, `outlet-condition-panel`) open a same-origin path built with `encodeURIComponent` of an item id and an outlet slug |
| Redirects (FS04) | The track adds no `next` value. All `navigate` targets are fixed route paths with ids and slugs from API responses |
| Errors (FS06) | No change in error handling. The removed list had its own error state; the item stock screens keep theirs |
| Integrity (FF05, FS09–FS12) | No request body changed. No authority field added. Search params hold `outlet=<slug>` only (no name, phone, or address in a URL, FS11) |
| Old URL (BR10) | `/outlet/item-stock` has no route and no redirect: a user gets the not-found page. No open redirect is added |
| Cache (FD05) | The FG reject and RM stock hooks no longer invalidate the removed `["outlet-stock"]` root. The item stock lists have their own keys; no stale per-user data stays in a removed cache |
| Uploads and downloads | No change |
| Dependencies | No `package.json` or lock change |

## Elements and permission matrix (L230)

Source: `docs/modules/outlet/items/ui.md`. Paths are under `apps/web/src/`; T = `test/outlet/`; W = `test/warehouse/stock/`.

| # | Element or matrix line | Test or visual | Result |
|---|---|---|---|
| 1 | Sidebar entry "Stok Outlet" at `/outlet/stock`, `outlet:item-stock:read` (AC14) | `test/layout/sidebar.permissions.test.ts`: "outlet stock menu (AC14, BR10)" (3 cases: one entry for the read key, hidden without it, URL and key and no "Stok Item Outlet") | PASS |
| 2 | Outlet stock routes (8 routes, AC13) | T/outlet-stock-routes.test.ts: "has the route /outlet/stock…" for the 8 paths and "has no route under /outlet/item-stock and no redirect for it"; W/outlet/outlet-route-guards.test.ts guard cases per route; W/item-stock-route-loaders.test.ts; W/outlet-sales/{wizard,detail}-route.test.ts | PASS |
| 3 | Detail header action "Lihat Stok" (AC15) | T/components/outlet-detail.test.tsx: "AC15: the page has no stock card and shows Lihat Stok …" (href `/outlet/stock?outlet=out-1`); "AC15: no Lihat Stok with outlet:read only"; "AC15: no Lihat Stok for an outlet in Trash"; "AC15: no Lihat Stok while the outlet master data loads" | PASS |
| 4 | Detail page `outlet:read` (AC15) | T/outlet-detail-route.test.tsx: "redirects a user with outlet:item-stock:read only (AC15)"; "passes a user with outlet:read"; "loads only the outlet info …" | PASS |
| 5 | Safety Stock status select (AC7, AC8) | T/safety-stock/scope-panel.test.tsx: "the status select shows ACTIVE by default and lists the item statuses …(AC7)"; T/safety-stock/service.test.ts: "maps list filters to comma-separated wire parameters …" (the `status` query). No test is named for AC8 | PARTIAL (AC8 has no named FE test; T11 owns it) |
| 6 | Safety Stock category combobox (AC9) | T/safety-stock/scope-panel.test.tsx: "the category combobox lists item categories from useItemCategories …(AC9)" | PASS |
| 7 | Safety Stock Others switch (AC10) | T/safety-stock/state.test.ts and preferences.test.ts carry `include_others` in the query and the saved selection; no test is named for AC10 | PARTIAL (T11 owns it) |
| 8 | Safety Stock row status pill (AC7) | T/safety-stock/format.test.ts: "the pill tones follow ui.md: ACTIVE success, NEW_LAUNCHING primary, DISCONTINUE destructive" | PASS |
| 9 | Saved selection key `.v2` (BR8, AC11) | T/safety-stock/preferences.test.ts: "a selection saved under the v1 key, with FAVOURITE, is not read …(BR8, AC11)" | PASS |
| 10 | Upload invalid row (AC1–AC3) | No FE test names AC1–AC3: the reason text is a backend string shown unchanged; the T/upload tests cover the preview and execute flow | NOT FOUND (no FE change; the API track tests the reason) |
| 11 | Grid product name (AC5) | No FE test names AC5 for the grid column; T/view/grid-columns.test.ts covers the columns. The loader test "AC5: a missing outlet still rejects …" is a different case | NOT FOUND (no FE change; the API track tests the name) |
| 12 | Matrix: open `/outlet/$slug` needs `outlet:read` | row 4 | PASS |
| 13 | Matrix: "Lihat Stok" needs both keys | row 3 (both keys shows; `outlet:read` only hides) | PASS |
| 14 | Matrix: `/outlet/stock` and sub-routes need `outlet:item-stock:read` | row 2 guard cases: no key and another key redirect to `/` | PASS |
| 15 | Matrix: Safety Stock needs `outlet:sales:read` | unchanged guard, T/outlet-list-loaders.test.ts and the Safety Stock route tests | PASS (unchanged) |
| 16 | Matrix: upload needs the upload keys | unchanged T/upload tests | PASS (unchanged) |
| 17 | Visual: sidebar, `/outlet/stock`, one sub-route | Browser verification: skipped — not requested (FQ06). The joint QA live run covers it | PENDING |

## Coverage (owasp.md)

- Idempotency: not found: the track adds no mutation and changes no request body
- Race conditions: not found: no client state added
- N+1: not found: no API call in a loop or per row
- A01 Access control / API1 / API5 / API7: found: the guard, the sidebar key, and the "Lihat Stok" gate use the keys of `api.md`; UI is UX only, route files verify after merge
- A05 Misconfiguration: found: the old `/outlet/item-stock` URL gives the not-found page with no redirect, as BR10 decides
