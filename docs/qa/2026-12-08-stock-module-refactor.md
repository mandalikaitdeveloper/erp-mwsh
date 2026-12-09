# QA: stock module refactor and SOP architecture rules

Date: 2026-12-09 · Branch: `bugfix/sop-gate-gaps` · Plan: [2026-12-08-stock-module-refactor](../plans/2026-12-08-stock-module-refactor.md)
Modules: [item stock](../modules/warehouse/item-stock/README.md), [item stock live](../modules/warehouse/item-stock-live/README.md)
Head commit: `8fcdf5874` (last code commit that QA tested; `c9754a210` after it adds review and plan records only) · Team mode: team · QA holder: Mikael Aditya N
Result: PASS · Sign-off: QA holder Mikael Aditya N, 2026-12-09 (end stop, black box OK); QA executor claude:sonnet-5.5

## Environment

- API: `http://localhost:3000` (`bun run --cwd apps/api dev`, no worker process) · Web: `http://localhost:3001` (`bun run --cwd apps/web dev`) · Database: `flamboyan_sopgate` (development clone, seeded: 3 accounts, 7 warehouses, 0 items; never production). Both processes were stopped after the run (checked with `lsof`).
- Accounts per role: developer (wildcard key set, "allowed") → seed account `mikaeladityan.99@gmail.com`; Staff Purchasing (no stock key, "missing key") → `staff-purchasing@flamboyan.local`. The harness reads the seed password at run time. No password, token, or cookie is in the evidence.
- Tools: Bun harness (`harness.ts`, fetch), Orca embedded browser (split pane), `rg`, `bun test`, Vitest. Evidence folder: `.design-board/qa/stock-module-refactor/` (`E/` below). It is gitignored (`git check-ignore`), so it stays local.
- Evidence files in `E/`: `harness.ts`, `harness-output.txt`, `harness-results.json` (37 assertions, one per Expected clause set, `H<n>`), `harness-notoken.ts` and `harness-notoken-output.txt` (H28, three more assertions), `browser-log.txt`, `shots/b01…b23.png`, `sidebar-snapshot.txt`, `command-checks.txt`, `api-arch-test.txt`, `api-gate.txt`, `web-gate.txt`, `shared-gate.txt`, `shared-rbac-test.txt`, `web-arch-conv-test.txt`, `api-targeted-tests.txt`, `api-d09-tests.txt`, `web-targeted-tests.txt`, `check-security.txt`, `q1-recheck.txt`.
- The database is empty of items. Data cases (a list with rows) are covered by the moved automated tests; the live cases check the contract shape, the status codes, and the empty state.

## Black box

Live HTTP cases are the harness assertions `H<n>` (`E/harness-output.txt`). Screen cases are the browser steps in `E/browser-log.txt` and the screenshots. Command cases are in `E/command-checks.txt`. "Test" names an automated test that asserts the Expected clause.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | `ls` the warehouse module folder | `stock/` with `stock.route.ts` exists; `item-stock/` does not | `stock/stock.route.ts` listed; `ls item-stock` says no such file; `stock/` holds `condition`, `disposal`, `import`, `outlet`, `outlet-return`, `outlet-sales`, `tab` | PASS | `E/command-checks.txt` (AC1); `module-folders.arch.test.ts` |
| BB2 | AC2 | main | GET `/api/app/warehouse/stock/fg?page=1&take=25`, `/stock/rm`, `/stock/fg/summary`, `/stock/fg/locations` (developer) | 200; `data` has `items, locations, total, page, take` (summary: `items, period_month, total`; locations: `slug`, `name`) | all 200 with those keys | PASS | H1, H2, H3, H4 |
| BB3 | AC2 | negative | GET `/stock/fg?page=abc` | 422 `VALIDATION_ERROR` (the API stays strict) | 422 `VALIDATION_ERROR` | PASS | H5 |
| BB4 | AC2 | state | Open `/warehouse/stock/fg` and `/rm` with an empty database | List renders with the empty state "Belum ada item FG/RM" | Rendered, empty state shown, URL gets default search | PASS | `browser-log.txt` b02, b03; `shots/b02-stock-fg.png`, `b03-stock-rm.png` |
| BB5 | AC2 | permission | No token, then Staff Purchasing, on 29 routes of the module (lists, summary, adjust, report, card, condition, disposal, outlet-return, import, outlet, sales-import, tab) | 401 without token; 403 with a token without any stock key | 29 of 29 gave 401; 29 of 29 gave 403 | PASS | H16, H17 |
| BB6 | AC3 | negative | GET ten old paths `/warehouse/item-stock/{fg,rm,fg/summary,fg/locations,outlet,fg/condition,fg/disposal,fg/outlet-return,fg/import/template,outlet/sales-import/template}` (developer) | 404 `NOT_FOUND` each | 10 of 10 gave 404 `NOT_FOUND` | PASS | H6.1–H6.10 |
| BB7 | AC3 | negative | POST `/warehouse/item-stock/fg/adjust` (developer) | 404 | 404 | PASS | H6.11 |
| BB8 | AC3 | permission | Old path without token | 401 (the guard runs first), never data | 401 on all three paths | PASS | H28 (`E/harness-notoken-output.txt`, small second run of `harness-notoken.ts`); `warehouse.old-item-stock-paths.test.ts` → "AC3"; `api-targeted-tests.txt` (119 pass) |
| BB9 | AC4 | main | GET `/warehouse/stock/outlet?page=1&take=25`, `/stock/outlet/options` | 200 with `items, total, page, take` | 200, keys present; options 200 | PASS | H7, H9 |
| BB10 | AC4 | main | GET `/warehouse/stock/outlet/sales-import/template` | 200 and CSV header `OUTLET,SKU,QTY` | 200, first line `OUTLET,SKU,QTY` | PASS | H8 |
| BB11 | AC4 | permission | Outlet routes (list, options, report, adjust, condition, sales-import list, template, preview) without token and with Staff Purchasing | 401 and 403 | included in the 29 routes: all 401 and all 403 | PASS | H16, H17 |
| BB12 | AC5 | main | GET `/warehouse/gfg-bali/stock`; GET `/warehouse/grm-prd/stock?page=1&take=10` | 200; `warehouse{slug,name}, items, totals{total_good,total_hold,total_reject,total_return}, total, page, take`; `take` echoed | 200 with those keys; `take=10` | PASS | H10, H11 |
| BB13 | AC5 | state | Open `/warehouse/gfg-bali`, tab "Stok" | Tab shows the item stock list with the empty state "Belum ada stok di gudang ini" | Rendered as expected (the live page also reads totals "Good 0 · Reject 0") | PASS | `browser-log.txt` b19; Test `tab.service.test.ts` → "GETs /warehouse/:slug/stock …" |
| BB14 | AC6 | permission | GET `/warehouse/gfg-bali/stock` with Staff Purchasing | 403 | 403 `FORBIDDEN` | PASS | H12 |
| BB15 | AC6 | negative | GET tab of an unknown Warehouse slug | 404 `NOT_FOUND` | 404 `NOT_FOUND` | PASS | H13 |
| BB16 | AC6 | boundary | Token scoped to one Warehouse reads another | 404 | 404 | PASS | Test `tab.routes.test.ts` → "AB4 and AC25: a user with warehouse:read:gfg-sby only gets 404 for grm-prd" (19 pass in `api-targeted-tests.txt`) |
| BB17 | AC7 | negative | GET `/warehouse/gfg-bali/item-stock` (developer, and Staff Purchasing) | 404 for developer; 403 or 404, never 200, without the key | 404 and 404 | PASS | H14, H15 |
| BB18 | AC8 | main | `rg "@erp/shared/warehouse/item-stock" apps`; `rg "warehouse/item-stock" packages/shared/src`; `bun run --cwd packages/shared gate` | No import path of the old folder; shared gate passes | No import path (rg exit 1). The second `rg` matches only doc-folder links (BR17 keeps the doc folder names). The old URL comment (Q1) is fixed in `1653635b2`; recheck: no match outside doc links. Shared gate exit 0, 3104 pass | PASS | `command-checks.txt` (AC8); `q1-recheck.txt`; `shared-gate.txt` |
| BB19 | AC9 | main | Open `/warehouse/stock/fg` and `/warehouse/stock/rm` as developer | Lists render with titles "Stok Finish Goods" and "Stok Raw Material" | Rendered (see BB4) | PASS | `shots/b02-…`, `b03-…` |
| BB20 | AC9 | permission | A route without its key | The `beforeLoad` guard calls `requirePermission`; no session sends the user to login | Test asserts every `warehouse/stock` route calls `requirePermission` in `beforeLoad`. The browser had only the wildcard session, so the denied screen was not driven live (gap G1) | PASS | `warehouse-stock-route-guard.test.ts` → "AB10: every warehouse stock route calls requirePermission in beforeLoad" |
| BB21 | AC10 | main | Open the 10 route screens at the new URLs: fg import, fg condition, fg reject, fg disposal, fg disposal new, fg outlet-return, fg outlet-return new, rm import, Kartu Stok fg and rm | Each renders its screen under `/warehouse/stock/...` | import, condition, disposal, disposal new, outlet-return, rm import render their titles. Kartu Stok (unknown id) renders "Item tidak ditemukan" with the back link. `reject` redirects to condition and `outlet-return/new` redirects to the list: both are by design (route comments cite S7e and BR83) | PASS | `browser-log.txt` b04–b13; `shots/b04…b13` |
| BB22 | AC10 | main | Read the sidebar links at `/warehouse/stock/fg` | "Stok Finish Goods" → `/warehouse/stock/fg`; "Stok Raw Material" → `/warehouse/stock/rm` | Links as expected; "Stok Item Outlet" stays `/outlet/item-stock` | PASS | `sidebar-snapshot.txt`; `shots/b23-sidebar.png`; Test `navigation-search.test.ts` (urls `/warehouse/stock/fg`, `/rm`) |
| BB23 | AC11 | main | At `/warehouse/stock/fg`, read the style of "Daftar Gudang" and "Stok Finish Goods" | "Daftar Gudang" idle (weight 400, no accent); "Stok Finish Goods" active (weight 600, accent) | Daftar Gudang class idle, weight 400, transparent; Stok Finish Goods active class, weight 600. The router sets `aria-current` itself, so the class is the proof | PASS | `sidebar-snapshot.txt` (last line) |
| BB24 | AC12 | main | `rg -c` old ids in `routeTree.gen.ts`; count new ids and outlet ids | 0 old ids; 17 new ids; outlet `item-stock` ids stay | 0 old; 17 new; 8 outlet ids. The ledger rows T25 and T34 hold the commit that carries the file | PASS | `command-checks.txt` (AC12) |
| BB25 | AC13 | main | Open `/outlet/item-stock`; read the service path | List renders; calls use `/warehouse/stock/outlet/...` | Rendered "Stok Item Outlet", empty state "Belum ada stok item di outlet"; service file uses `/api/app/warehouse/stock/outlet` | PASS | `browser-log.txt` b14; `shots/b14-outlet-stock.png`; `apps/web/src/features/warehouse/stock/outlet/outlet.service.ts:25` |
| BB26 | AC14 | main | `ls` the feature folder | Former `shared/` files at its root or in one sub-feature; `item-stock/` absent | Root holds `download-url.ts`, `item-stock-attachment.service.ts`, `item-stock-date.ts`, `item-stock-file.ts`, `use.item-stock-command.ts`; `item-stock/` absent | PASS | `command-checks.txt` (AC14); `feature-folders.arch.test.ts` |
| BB27 | AC15 | negative | `rg "createStockRoute"` and `rg "fg_stocks\|rm_stocks"` in the warehouse module | No match | rg exit 1 and exit 1 | PASS | `command-checks.txt` (AC15) |
| BB28 | AC16 | negative | `rg "WarehouseStockSection\|useWarehouseStock\b\|warehouseStockQueries" apps/web/src` | No match; legacy test files gone | rg exit 1. `src/test/warehouse/stock/` holds only the moved item stock tests (`card`, `condition`, `disposal` …) | PASS | `command-checks.txt` (AC16) |
| BB29 | AC17 | negative | `rg "QueryWarehouseStockSchema\|ResponseWarehouseStockSchema" apps packages` | No match; shared gate passes | rg exit 1; gate exit 0 | PASS | `command-checks.txt` (AC17); `shared-gate.txt` |
| BB30 | AC18 | main | `bun test packages/shared/src/rbac`; diff of the three permission files | All pass; diff empty | 119 pass, 0 fail; `git diff --stat c7d64cd8d..HEAD` on the three files is empty | PASS | `shared-rbac-test.txt`; `command-checks.txt` (AC18) |
| BB31 | AC19 | permission | 401 and 403 per route family (see BB5, BB11) and the `S01` convention check | 401 without token; 403 without the key; every route has `requirePerm` or the documented exception | 29 routes all 401, all 403. `check:conventions` exit 0 (0 error, 4 warn of rule R007, not S01) | PASS | H16, H17; `api-conventions.txt`; `api-gate.txt` |
| BB32 | AC20 | main | `git diff --stat -- apps/api/prisma apps/api/src/config/queue.ts`; `rg` the stored strings | No migration; strings unchanged | No `prisma` change. `queue.ts` loses the unused `EXAMPLE` constant (slice 1 commit `6ec537157`, no user; Q2). Strings still present: `item-stock-import:`, `warehouse-item-stock-` (16), `item-stock/outlet-return` | PASS | `command-checks.txt` (AC20) |
| BB33 | AC21 | main | `find apps/api/src/modules apps/web/src/features -name shared -type d` | Empty output | Empty | PASS | `command-checks.txt` (AC21) |
| BB34 | AC22 | negative | N1 fixtures: new `shared/` folder, new `internal/` folder, existing `internal/` | First two fail and name the folder; the third passes | 8 N1 tests pass | PASS | `module-folders.arch.test.ts` → "N1 folders: a new shared/ folder fails and names the folder (AC22)", "… a new internal/ folder fails …", "… an existing internal/ folder passes (AC22)"; `api-arch-test.txt` (119 pass) |
| BB35 | AC23 | main | Run the API gate, the web gate, and the shared gate | All pass; no stale baseline | API gate exit 0 (arch 119 pass, `tsc`); web gate exit 0 (612 files, 6297 tests); shared gate exit 0 (3104 pass) | PASS | `api-gate.txt`, `web-gate.txt`, `shared-gate.txt` |
| BB36 | AC24 | main | Read `supplierAccess`; GET `/item/fg` and `/item/rm` | Parameter is the request user, no Hono `Context`; both lists answer as before | `supplierAccess(user: RequestUser \| undefined)`; both lists 200 | PASS | `item-supplier.service.ts:26`; H26, H27 |
| BB37 | AC24 | boundary | No user, user with one key, both keys, system user | No user fails closed; keys decide the kinds | 5 tests pass | PASS | `item-supplier.access.test.ts` → "no user fails closed" |
| BB38 | AC25 | main | POST `/warehouse` with name "Stock", then "Item Stock" | 201; slug not `stock`, not `item-stock` | 201 slug `stock-2`; 201 slug `item-stock-2` (both soft deleted after the run, Q5) | PASS | H22, H23; `warehouse.slug.test.ts` → "AC25: treats the reserved slug stock as taken and goes on to stock-2 (BR16)" |
| BB39 | AC25 | negative | GET `/warehouse/stock` and `/warehouse/stock/unknown` | Static mount wins: never the Warehouse detail with 200; 404 | `/stock` 404 ("Gudang tidak ditemukan": no list route, falls to `/:slug`, no row); `/stock/unknown` 404; no token 401 | PASS | H18–H21 |
| BB40 | AC26 | main | `bun run --cwd apps/api postman:validate`; `rg "warehouse/item-stock" apps/api/docs` | Validation passes; no request URL | `✓ JSON valid`; the two matches are a doc-folder link (`ERROR_HANDLING.md:105`) and a folder description, not URLs | PASS | `command-checks.txt` (AC26) |
| BB41 | AC27 | main | Full suites | Pass; only the legacy tab tests removed | Orchestrator verify at the branch: API 12410 pass in 786 files (ledger row O7). QA reran: web logic 612 files, 6297 tests; shared 3104; API arch 119; targeted API 119 + 112; web targeted 200 files, 2453 tests; all pass | PASS | `web-gate.txt`, `shared-gate.txt`, `api-arch-test.txt`, `api-targeted-tests.txt`, `api-d09-tests.txt`, `web-targeted-tests.txt`; plan Ledger O7 |
| BB42 | AC28 | negative | Open `/warehouse/item-stock/fg`, `/rm`, `/fg/condition` | App not-found page; no redirect | Title "404 / Halaman tidak ditemukan"; URL unchanged | PASS | `browser-log.txt` b16, b17, b21; `shots/b16-old-bookmark.png` |
| BB43 | AC29 | main | Check the worker imports; run the import worker tests | Both import workers resolve at the new paths | `worker.ts:14` and `:15` import the stock and sales import workers from `warehouse/stock/...`; `tsc` in the API gate passes; worker tests in the warehouse suite pass | PASS | `apps/api/src/worker.ts:14-15`; `api-gate.txt`; `import.worker.final-status.test.ts`, `import.worker.failure.test.ts` |
| BB44 | AC30 | main | Open the tab "Stok" of Detail Gudang; read the service call | One call: `GET /warehouse/:slug/stock` | Tab renders the item stock list. Service test asserts the exact call | PASS | `browser-log.txt` b19; `tab.service.test.ts` → "GETs /warehouse/:slug/stock with the exact query fields and no month (BR5)" |
| BB45 | AC31 | main | Read `S1_BASELINE`; run the S1 gate | Empty array; gate passes | `S1_BASELINE = [ ]`; arch 119 pass | PASS | `s1-baseline.ts:13`; `api-arch-test.txt` |
| BB46 | AC32 | negative | Fixture: a relative and an alias import into another feature | S1 fails and names file and target; the allow list covers the five edges only | 5 S1 fixture tests pass | PASS | `cross-feature-imports.test.ts` → "S1 finds a relative import into another top-level feature", "S1 reports an import that no baseline row covers" |
| BB47 | AC33 | main | Run the sign-off and work-order tests; approver without key | Pass; 403 without the approver key | `src/test/forecast/sign-off` all pass (112 pass in the D09 run); approver route tests pass | PASS | `api-d09-tests.txt`; `sign-off.approver.routes.test.ts` |
| BB48 | AC34 | main | Run purchase tracking arrival and QC incoming tests | Pass, unchanged | Pass in the full API suite of the orchestrator (ledger O7, 12410 pass) and in `qc.refresh-statuses.count.test.ts` | PASS | ledger O7; `api-d09-tests.txt` |
| BB49 | AC35 | main | Exchange rate read, supplier sheet enqueue, retention purge | Same answers as before: 503 with no rate; one `SUPPLIER_SHEET_SYNC` job; markers older than 7 days purged | Live: `/master/exchange-rate` page shows the empty state with no rate (BB52). Helpers sit in `lib/exchange-rate.ts`, `queues/supplier-sheet.queue.ts:22`, `lib/recipe-import-marker.ts:10`. Their tests pass in the full suite (ledger O7) | PASS | `exchange-rate-page.test.tsx` → "shows the empty state and dashes when the answer is 503"; ledger O7 |
| BB50 | AC36 | main | Run the FA01 route check | Only `Route`, one page component, optional pending and error; the three files pass | FA01 fixture tests pass; web conventions pass with an empty FA01 baseline | PASS | `fa01.test.ts` → "FA01: flags an exported helper"; `web-arch-conv-test.txt` (13 files, 78 pass) |
| BB51 | AC37 | main | Open `/` as developer | Dashboard shows the FG and RM counts and the permission-gated KPIs | "Dashboard", FG 24, RM 57 shown (the seed is the same as before) | PASS | `browser-log.txt` b01; `shots/b01-dashboard.png`; `dashboard-page.test.tsx` → "enables both queries and shows both counts for a holder of both permissions" |
| BB52 | AC37 | state | Open `/master/exchange-rate` (the API answers 404 for no stored rate in this clone; the page treats it as no data) | Empty state "Data kurs belum tersedia"; four currency cards with dashes | Empty state and four cards with "—" | PASS | `browser-log.txt` b15; `exchange-rate-page.test.tsx` → "returns null on 503 and rethrows other errors" |
| BB53 | AC37 | state | Open `/outlet/no-such-outlet` | Not-found message "Outlet tidak ditemukan" with a back link | Shown | PASS | `browser-log.txt` b20; `outlet-detail-route.test.tsx` |
| BB54 | AC37 | permission | Outlet detail without keys | Redirect for a user with neither key; either key passes | Tests pass (200 files of the web targeted run) | PASS | `outlet-detail-route.test.tsx` → "redirects a user with neither the outlet read nor the stock read key" |
| BB55 | AC38 | main | Run `unit-conversion-route.test.ts`, `issuance-routes.test.tsx`; the guard test | Helpers imported from features; a route without `beforeLoad` guard fails | Pass in the web gate (612 files) | PASS | `web-gate.txt`; `warehouse-stock-route-guard.test.ts` → "AB10: every warehouse stock route calls requirePermission in beforeLoad" |
| BB56 | AC39 | negative | `rg "apiFetch(Blob)?\("` outside services and tests | Only `lib/api.ts` | One match: `apps/web/src/lib/api.ts:355` | PASS | `command-checks.txt` (AC39) |
| BB57 | AC39 | negative | FA02 fixture hook with `apiFetch` | Fails | FA02 tests pass | PASS | `fa02.test.ts` → "FA02: flags apiFetch in a hook" |
| BB58 | AC40 | main | Upload a condition attachment through the helper | `POST <documentPath>/attachments` with `formData` and `throwOnUnknownOutcome: true` | Service test pass | PASS | `apps/web/src/test/warehouse/stock/item-stock-attachment.service.test.ts` |
| BB59 | AC41 | main | Read `use.po.ts:30` and `use.receipt.ts:9`; count `../../` imports outside tests | Both import `forecastRmKeys` from `@/features/forecast/rm/rm.queries`; zero deep imports | Both lines use `@/...`; 0 deep imports outside tests | PASS | `command-checks.txt` (AC41) |
| BB60 | AC41 | negative | FA05 fixture with one `../../x` import; `./x`, `../x` | Deep import fails; the others pass | FA05 tests pass | PASS | `fa05.test.ts` → "FA05: flags a ../../ import that leaves the feature folder", "FA05: passes ./x, ../x, and the @/ alias" |
| BB61 | AC42 | main | `rg "queryKey:\s*\[" features --glob 'use.*.ts*'` | No `useQuery` definition matches | 8 matches, all `invalidateQueries`/`findAll` calls with a root constant (`[WAREHOUSE_KEY]`, `[ITEM_STOCK_QUERY_ROOT]`); no `useQuery` definition (Q3) | PASS | `command-checks.txt` (AC42) |
| BB62 | AC42 | negative | FA06 fixtures: inline `queryKey`; literal root key | Both fail; root constants pass | FA06 tests pass; FA06 baseline empty | PASS | `fa06.test.ts` → "FA06: flags an inline queryKey in a useQuery definition of a hook" |
| BB63 | AC43 | main | Resync-all status hooks and pickers use the factory | Key and function from the factory; the root constant invalidates | Tests pass | PASS | `src/test/lib/use.fa06-query-roots.test.tsx`, `fa06-query-roots.test.ts` (in `web-gate.txt`) |
| BB64 | AC44 | boundary | Statement count for 3 and 30 rows: RM import lookups (1 vs 100 categories), candidates units, sign-off stages, QC incoming update, RM forecast run, reject purge | Same count for small and large input; row errors keep their row number | All count tests pass (112 pass) | PASS | `import.master-data.count.test.ts`, `candidates.units.count.test.ts`, `sign-off-stages.count.test.ts`, `qc.refresh-statuses.count.test.ts`, `rm-forecast.run.lookup-count.test.ts`, `purge.batch.test.ts` |
| BB65 | AC44 | boundary | Supplier import code assignment for 3 and 30 prefixes (both supplier workers share `assignSupplierCodes`) | Same statement count; codes continue after the highest sequence | 2 tests pass | PASS | `src/test/lib/supplier-code.assign.test.ts` → "runs the same number of statements for 3 and for 30 prefixes"; plan Ledger rows T20 and DRY fix |
| BB66 | AC45 | negative | GET `/master/unit?sortBy=nope` | 422 `VALIDATION_ERROR` (status as before, BR30) | 422 `VALIDATION_ERROR` with the enum list `name, slug, id` | PASS | H24 |
| BB67 | AC45 | main | GET `/master/unit?sortBy=slug&sortOrder=asc`; `rg "SORT_KEYS = new Set"` | 200 sorted by slug; no local set | 200, order `kg, ml, pcs`; `rg` no match | PASS | H25; `command-checks.txt` (AC45) |
| BB68 | AC45 | boundary | 14 list routes with a sort key outside the enum, in the enum, default | 422 (issuance 400); 200; 200 | Pass | PASS | `list-sort-key.routes.test.ts` (in `api-targeted-tests.txt`) |
| BB69 | AC46 | main | Compare the six rule texts and their checkers | Each statement is enforced or marked "review"; each changed checker has a fixture test | A06 → `prisma-client.arch.test.ts`; BSEC005 row says "worker or processor"; FD04 → `fd04.test.ts`; FD10 → `f002.test.ts`; A01/FA01b → `module-folders.arch.test.ts`; G06 text follows R012 (`r012.test.ts`). All pass | PASS | see WB31–WB33; `rules.md` lines in WB rows |
| BB70 | AC47 | boundary | Open `/warehouse/stock/fg?page=abc&foo=1&take=zzz&sortBy=nope` | Page renders; `page` 1; other defaults; valid keys stay; no route error page | URL became `?page=1&foo=1&take=25&sortBy=group&sortOrder=asc&tab=daftar`; list rendered | PASS | `browser-log.txt` b18; `shots/b18-lenient.png` |
| BB71 | AC47 | boundary | FG and RM issuance routes with a bad page | Valid keys stay; page 1 | Tests pass | PASS | `list-route-search.test.ts` → "FG issuance keeps the valid keys next to a bad page", "RM issuance keeps …" |
| BB72 | AC48 | negative | FD04 fixture `validateSearch: (s) => Schema.parse(s)`; `rg "\.parse\(search" apps/web/src/app` | The check fails the fixture; the branch has no such call in `validateSearch` | FD04 tests pass; the one `QueryUnitSchema.parse(search)` hit is in `loaderDeps` (`master/unit/index.tsx:13`), not `validateSearch`; every `validateSearch` is the helper or a validator | PASS | `fd04.test.ts` → "FD04: flags validateSearch that calls <Schema>.parse(search)"; `command-checks.txt` (AC48) |
| BB73 | AC49 | negative | Fixture with `new PrismaClient`; branch search | Fixture fails; only `config/prisma.ts` has it | 5 A06 tests pass; branch has `prisma.ts:11-12` only (non-test) | PASS | `prisma-client.arch.test.ts` → "A06: `new PrismaClient` outside src/config/prisma.ts fails and names the file (AC49)" |
| BB74 | AC50 | negative | F002 fixtures: direct `useMutation` hook `useSaveThing`; `useFormThing`; stale baseline | First fails; second passes; stale entry fails | F002 tests pass | PASS | `f002.test.ts` → "F002: a stale baseline entry fails when the hook now has a valid name" |
| BB75 | AC51 | main | Read the Rollout note; query the dev database | Note holds `select slug from warehouses where slug in ('stock','item-stock')`; dev result 0 rows | Rollout note holds the query. QA ran the check on `flamboyan_sopgate` before the harness created rows: slugs `dalam-perjalanan, gfg-bali, gfg-bdg, gfg-cbb, gfg-sby, grm-kdn, grm-prd` (0 rows for the two slugs) | PASS | plan → Rollout; psql output of this session (listed in Environment) |
| BB76 | AC52 | main | Read `s1-allowed-edges.ts` and ADR 0030 | Five edges, each with reason and doc; same five in the S1 allow list | E1–E5 with `reason` and `doc`; ADR `0030-cross-feature-imports-two-lanes.md` exists; module docs `wo-signature` and `tracking` are the doc targets | PASS | `s1-allowed-edges.ts:12-16`; `cross-feature-imports.test.ts` |
| BB77 | AC53 | main | Slug probe tests (Warehouse, Outlet, RM, charge category); read D09 text | Next free suffix as before; rule text names the bounded probe | `warehouse.slug.test.ts` passes (3 slug tests); rule D09 in `rules.md:122` | PASS | `warehouse.slug.test.ts`; `.agents/skills/backend-dev-flow/references/rules.md:122` |
| BB78 | AC54 | negative | `rg -e "warehouse/item-stock"` in code, tests, Postman, OpenAPI | No route, request URL, or import path of the old module | Matches are doc-folder links and the test file that asserts the 404. The old URL comment (Q1) is fixed in `1653635b2` and rechecked. OpenAPI: 13 paths, none with `item-stock` | PASS | `command-checks.txt` (AC54); `q1-recheck.txt` |

## Abuse cases

| ID | Evidence | Result |
|---|---|---|
| AB1 (tab key does not open item stock lists) | `stock.routes.test.ts` → "AB1: the tab key warehouse:stock:read does not open the item stock routes" | PASS |
| AB2 (no route without `requirePerm`) | H18–H21 and H16 (no 200 without a key); `check:conventions` exit 0 | PASS |
| AB3 (slug shadowing) | BB38, BB39; dev DB has no row with slug `stock` or `item-stock`; production clone is a Rollout note | PASS |
| AB4 (scope bypass via the tab path) | BB16 | PASS |
| AB5, AB7 (old paths) | BB6, BB7, BB17 | PASS |
| AB6 (queue and idempotency) | BB32: strings unchanged; `warehouse-item-stock-*`, `item-stock-import:`, `item-stock/outlet-return` still present | PASS |
| AB8 (sign-off check) | BB47 | PASS |
| AB9 (batching keeps row errors) | BB64 | PASS |
| AB10 (route guard) | BB20, BB55 | PASS |
| AB11 (queue and marker move) | BB49 | PASS |

Gaps that the browser could not close (each case has an automated test above): G1 the denied screen and the login redirect for a user without a key (the browser session is a wildcard account; the seed has no role with only one stock key); G2 data states with rows (the database has 0 items by design).

## White box

Code locations are at head `8fcdf5874`. `A/` is `apps/api/src/modules/application/`, `W/` is `apps/web/src/`.

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `A/warehouse/stock/stock.route.ts:1`, `A/warehouse/warehouse.route.ts:13` | Module root holds the route; `item-stock/` absent | `module-folders.arch.test.ts` (N1 folders baselines); BB1 | PASS | |
| WB2 | BR2 | `A/warehouse/warehouse.route.ts:27` | Mount `/stock` before `/:slug`; old prefix has no mount | `warehouse.old-item-stock-paths.test.ts` → "BR2: the old outlet prefix … answers 404" | PASS | |
| WB3 | BR3 | `A/warehouse/stock/tab/tab.route.ts:22-23`, `warehouse.route.ts:49` | `/:slug/stock` with `warehouse:stock:read`; 403 without; 404 outside scope | `tab.routes.test.ts` → "403 without the stock key", "AB4 and AC25 …"; `warehouse.old-item-stock-paths.test.ts` → "BR3" | PASS | |
| WB4 | BR4 | `packages/shared/src/warehouse/stock/stock/stock.schema.ts:1` | Contract folder at the new path; names and shapes unchanged | `bun run --cwd packages/shared gate` (3104 pass); both `tsc` pass | PASS | Q1 fixed in `1653635b2`: the comment at `stock.schema.ts:10` names `/warehouse/stock/{fg,rm}` |
| WB5 | BR5 | `W/app/(application)/warehouse/stock/**` (19 files); `W/components/layout/sidebar.config.ts:162,169` | Route folder and sidebar URLs at `/warehouse/stock/...` | `navigation-search.test.ts` (urls); `warehouse-stock-route-guard.test.ts`; BB21, BB22 | PASS | |
| WB6 | BR6 | `W/features/warehouse/stock/outlet/outlet.service.ts:25`; `sidebar.config.ts:572` | Outlet URL stays; service calls the new prefix | BB25; `outlet-return.service.test.ts`; web gate | PASS | |
| WB7 | BR7 | `W/features/warehouse/stock/` root (`download-url.ts`, `item-stock-date.ts`, `item-stock-file.ts`, `use.item-stock-command.ts`) | No `shared/` folder; single-user helpers inside their sub-feature | `feature-folders.arch.test.ts` | PASS | |
| WB8 | BR8 | `A/warehouse/warehouse.route.ts` (no legacy import) | Legacy `warehouse/stock` endpoint, tests, mount removed | BB27 (`rg createStockRoute`, `fg_stocks` no match) | PASS | |
| WB9 | BR9 | `W/features/warehouse/stock/` (no `stock-section`, `use.stock` legacy) | Legacy feature and its 3 tests removed | BB28 | PASS | |
| WB10 | BR10 | `packages/shared/src/warehouse/` (no legacy `stock.schema` of the old tab) | Legacy contract folder removed; name reused | BB29 | PASS | |
| WB11 | BR11 | `packages/shared/src/rbac/permissions.ts` (unchanged); every route `requirePerm` | No key change; no route gains or loses a key | `shared-rbac-test.txt` (119 pass); `stock.routes.test.ts` → AB1; `command-checks.txt` (AC18 empty diff); H16, H17 | PASS | |
| WB12 | BR12 | `apps/api/src/config/queue.ts` (no stock queue change); `A/warehouse/stock/import/import-state.shared.ts`; `outlet-return.service.ts:212` | No migration; stored strings unchanged | BB32 (`command-checks.txt` AC20) | PASS | Q2: unused `EXAMPLE` queue constant removed by slice 1 |
| WB13 | BR13 | `find apps/api/src/modules apps/web/src/features -name shared -type d` (empty) | No `shared/` folder; placement map applied | `module-folders.arch.test.ts` → "the baselines hold no shared/ …" | PASS | |
| WB14 | BR14 | `apps/api/src/test/arch/module-folders.ts` | Gate N1 refuses `shared/` and a new `internal/`; existing `internal/` passes | `module-folders.arch.test.ts` (8 tests, three named in BB34) | PASS | |
| WB15 | BR15 | `A/item/item-supplier.service.ts:26` | Takes `RequestUser \| undefined`; no user fails closed | `item-supplier.access.test.ts` → "no user fails closed" | PASS | |
| WB16 | BR16 | `A/warehouse/warehouse.service.ts:193,199` | `stock` and `item-stock` reserved; loop skips reserved slugs | `warehouse.slug.test.ts` → "AC25: treats the reserved slug stock as taken …"; H22, H23 | PASS | |
| WB17 | BR17 | `apps/api/docs/postman/erp-flamboyan.postman_collection.json`; `apps/api/docs/ERROR_HANDLING.md:105` | New paths in docs; doc folder names stay | `postman:validate` (BB40) | PASS | |
| WB18 | BR18 | Whole branch | Same behavior; moved tests keep assertions | BB41 (suites green); the CODE reviews check the moves (see Security review) | PASS | |
| WB19 | BR19 | `A/warehouse/warehouse.route.ts` (no alias); `W/routeTree.gen.ts` (no old id) | Old API path 404; old web path not-found page; no redirect | `warehouse.old-item-stock-paths.test.ts` → "AC3 …", "AC7 …"; BB42 | PASS | |
| WB20 | BR20 | `W/routeTree.gen.ts` | Generated file holds 17 new ids, 0 old ids, outlet ids stay | BB24; web `build` in ledger O7 | PASS | |
| WB21 | BR21 | `apps/api/src/test/arch/s1-baseline.ts:13`; `s1-allowed-edges.ts:12-16`; `cross-feature-imports.ts` | Empty baseline; allow list of five edges; relative and alias imports both read | `cross-feature-imports.test.ts` (5 tests); `slices.arch.test.ts` | PASS | |
| WB22 | BR22 | Lane L: `apps/api/src/lib/purchase-coverage/coverage.ts`, `lib/exchange-rate.ts:16`, `queues/supplier-sheet.queue.ts:22`, `lib/recipe-import-marker.ts:10`. Lane E: `s1-allowed-edges.ts:12-16` | Four lifts; five declared edges; behavior unchanged | `purchase-coverage.test.ts`; sign-off tests (BB47); BB49 | PASS | |
| WB23 | BR23 | `apps/web/scripts/conventions/fa01-route-file-shape.ts`; `W/features/dashboard/`; `master/exchange-rate/` feature | Route files hold `Route` plus one page component | `fa01.test.ts` (5 tests); `dashboard-page.test.tsx`; `exchange-rate-page.test.tsx`; `outlet-detail-route.test.tsx` | PASS | |
| WB24 | BR24 | `W/features/warehouse/stock/item-stock-attachment.service.ts:4`; `W/lib/api.ts:355` | `apiFetch` only in services and `lib/api.ts` | `fa02.test.ts`; `item-stock-attachment.service.test.ts` | PASS | |
| WB25 | BR25 | `apps/web/scripts/conventions/fa05-deep-relative-import.ts`; `W/features/purchase/po/use.po.ts:30` | `./x`, `../x`, `@/` only | `fa05.test.ts`; BB59 (0 deep imports) | PASS | |
| WB26 | BR26 | `apps/web/scripts/conventions/fa06-literal-query-key.ts`; query root constants in the `*.queries.ts` factories | Keys only in factories; literal roots fail also in `invalidateQueries` | `fa06.test.ts`; `use.fa06-query-roots.test.tsx` | PASS | |
| WB27 | BR27 | `A/purchase/po/candidates/candidates.units.shared.ts:62`; `A/forecast/internal/sign-off/sign-off-content.shared.ts:140`; `A/qc/internal/qc.shared.ts:335-350`; `purge.service.ts`; `rm-forecast.run.shared.ts`; the three import workers | Lookups batched (`in`, grouped `updateMany`, `unnest`) | The six count tests of BB64; `sign-off-batch.test.ts` (batched equals per-unit result) | PASS | Supplier workers: `supplier-code.assign.test.ts` (BB65) |
| WB28 | BR28 | `A/warehouse/warehouse.service.ts:199`; `A/outlet/outlet.service.ts`; `charge-category.service.ts` | Probe loops stay; rule text names the bounded probe | `warehouse.slug.test.ts`; `rules.md:122` | PASS | |
| WB29 | BR29 | `A/warehouse/warehouse.service.ts:207,264` (`WAREHOUSE_SORT_COLUMN` keyed by the shared enum) and 9 more services | No `*_SORT_KEYS = new Set`; sort key outside the enum gives 422 | `list-sort-key.routes.test.ts` → "…: a sort key outside the enum answers 422 VALIDATION_ERROR"; H24, H25 | PASS | |
| WB30 | BR30 | Whole addendum | No table, enum, key, wire body, or status change | `git diff --stat` shows no `prisma` change; BB30, BB32; suites green | PASS | |
| WB31 | BR31 | `.agents/skills/backend-dev-flow/references/rules.md:27,42-43,51,122`; `frontend-dev-flow/references/rules.md:19,45-46,78` | Each rule text matches its checker or says "review" | `module-folders.arch.test.ts`, `prisma-client.arch.test.ts`, `fd04.test.ts`, `f002.test.ts`; DESIGN review records (`…-design-r1…r4`, `…-t6-design-r1-r4`) | PASS | |
| WB32 | BR32 | `apps/api/src/test/arch/*`, `apps/web/src/test/conventions/*` | New or tightened gates each have a fixture test | `cross-feature-imports.test.ts`, `module-folders.arch.test.ts`, `fa01/fa02/fa05/fa06/fd04/f002.test.ts` (all pass); RED proofs in the ledger | PASS | |
| WB33 | BR33 | `W/lib/list-search.ts:22` (`parseListSearch`) | Lenient helper: every known key, default for a bad value, never throws; no `.parse(search)` in `validateSearch` | `list-route-search.test.ts`; `fd04.test.ts`; BB70 | PASS | |
| WB34 | BR34 | `apps/api/src/config/prisma.ts:11-12` | One data client and one `advisoryLockPrisma`; no other `new PrismaClient` | `prisma-client.arch.test.ts` (5 tests) | PASS | |
| WB35 | BR35 | `rules.md` (G06, FD10, BSEC005, A01 and FA01b rows, see WB31); `apps/web/scripts/conventions/f002-mutation-hook-naming.ts` | Rule texts follow the user choices QR1, QR3, QR5, QR6 | `f002.test.ts`; `r012.test.ts` | PASS | |
| WB36 | BR36 | `s1-allowed-edges.ts:12-16`; `docs/architecture/0030-cross-feature-imports-two-lanes.md` | Five edges recorded in module docs and the ADR | `cross-feature-imports.test.ts`; `module-folders.arch.test.ts` → "an internal/ baseline entry without a doc fails" | PASS | |
| WB37 | BR37 | plan → Rollout (the production-clone query) | Dev DB has no Warehouse with the two slugs; production check is the user's | BB75 | PASS | The production-clone result stays with the user (deploy owner) |
| WB38 | BR38 | `apps/api/docs/postman/erp-flamboyan.postman_collection.json`; `docs/integration/openapi.v1.json` | Postman shows the new paths; OpenAPI has none of the old module | BB40, BB78 | PASS | The satellite DRP app is outside this repository: user answer Q4 |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-08-stock-module-refactor-be-security.md` (`Status: PASS`) | 0 | PASS |
| fe | `docs/reviews/2026-12-08-stock-module-refactor-fe-security.md` (`Status: PASS`) | 0 | PASS |

`check:security` rerun by QA at this branch: `security-quality: PASS (1128 changed files, 2 security scope(s))` (`E/check-security.txt`, base = merge-base with `origin/staging`, no fetch). The orchestrator's backend-verify run reads 1127 files; the one-file difference comes from the local `origin/staging` ref and the later records commit. Both runs pass.

CODE review (another model family): `codex:gpt-6-luna` medium. Verdicts:

| Scope | Rounds | Verdict | Record |
|---|---|---|---|
| contract | r1 | APPROVED | `docs/reviews/2026-12-09-stock-module-refactor-code-contract-r1.md` |
| fe track | r1 (REVISE), r2 | APPROVED | `…-code-fe-r1.md`, `…-code-tracks-r2.md` |
| be track | r1 (REVISE), r2 | APPROVED | `…-code-be-r1.md`, `…-code-tracks-r2.md` |
| whole branch | r1 (REVISE), r2, r3 | APPROVED (r3 at `8fcdf5874`) | `…-code-branch-r1-r2.md` |

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | BB18, BB78, WB4 | The comment at `packages/shared/src/warehouse/stock/stock/stock.schema.ts:10` still names the old URL `/warehouse/item-stock/{fg,rm}`. It is text, not a route or an import, so AC8 and AC54 hold. | ARC (contract) | fixed in `1653635b2` (rechecked: `E/q1-recheck.txt`) |
| Q2 | info | BB32, WB12 | `git diff` of `apps/api/src/config/queue.ts` shows one deleted line: the unused `EXAMPLE` queue constant, removed by slice 1 commit `6ec537157`. No stock queue name changed and nothing uses `QUEUES.EXAMPLE`. | – | accepted: not part of this refactor |
| Q3 | info | BB61 | The literal AC42 command also lists 8 `invalidateQueries` and `findAll` lines. They use root constants. The AC text covers `useQuery` definitions, and the FA06 gate is green. | – | no action |
| Q4 | info | BB39 | `GET /warehouse/stock` with a key reaches the `/:slug` detail and answers 404 "Gudang tidak ditemukan". It never answers 200. AB2 allows 404. | – | no action |
| Q5 | info | BB38 | The AC25 live cases created two Warehouses (`stock-2`, `item-stock-2`) in `flamboyan_sopgate`. QA soft deleted both. They stay in Trash. | QA | left in the development clone |
| Q6 | info | Gaps G1, G2 | Browser cases for a denied user and for data rows are covered by automated tests, not by a screenshot (no seed role with one key; 0 items). | – | gap marked in the report |

No high or medium finding exists.

## Self-review (T39)

- [x] Every AC (AC1–AC54) has at least one BB case: AC1 BB1 · AC2 BB2–BB5 · AC3 BB6–BB8 · AC4 BB9–BB11 · AC5 BB12–BB13 · AC6 BB14–BB16 · AC7 BB17 · AC8 BB18 · AC9 BB19–BB20 · AC10 BB21–BB22 · AC11 BB23 · AC12 BB24 · AC13 BB25 · AC14 BB26 · AC15 BB27 · AC16 BB28 · AC17 BB29 · AC18 BB30 · AC19 BB31 · AC20 BB32 · AC21 BB33 · AC22 BB34 · AC23 BB35 · AC24 BB36–BB37 · AC25 BB38–BB39 · AC26 BB40 · AC27 BB41 · AC28 BB42 · AC29 BB43 · AC30 BB44 · AC31 BB45 · AC32 BB46 · AC33 BB47 · AC34 BB48 · AC35 BB49 · AC36 BB50 · AC37 BB51–BB54 · AC38 BB55 · AC39 BB56–BB57 · AC40 BB58 · AC41 BB59–BB60 · AC42 BB61–BB62 · AC43 BB63 · AC44 BB64–BB65 · AC45 BB66–BB68 · AC46 BB69 · AC47 BB70–BB71 · AC48 BB72 · AC49 BB73 · AC50 BB74 · AC51 BB75 · AC52 BB76 · AC53 BB77 · AC54 BB78.
- [x] Every BR (BR1–BR38) has a WB row (WB1–WB38, same numbers).
- [x] Every abuse case (AB1–AB11) has evidence.
- [x] Every finding has a severity and a status.
- [x] Counts: 78 BB rows, 78 PASS, 0 FAIL; 38 WB rows, 38 PASS, 0 FAIL; 40 live HTTP assertions (37 in the main run, 3 in the no-token run), 40 PASS.
- [x] A saved assertion checks each Expected clause (L379): harness output, browser log, command checks, or a named automated test.

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No finding is open (Q1 fixed in `1653635b2`; Q2–Q6 are info and need no action).
- [x] No password, token, cookie, or reset link appears in the evidence.

QA executor claude:sonnet-5.5 for QA holder Mikael Aditya N, 2026-12-09. QA final review r1 (`docs/reviews/2026-12-09-stock-module-refactor-qa-final-r1.md`): QF-F1 resolved here.

- [x] Holder sign-off: Mikael Aditya N, 2026-12-09, at the end stop ("Black box OK? — Ya, sign-off").
