# Plan: SOP architecture refactor (stock module and cross-module rules)

Date: 2026-12-08 · Branch: `bugfix/sop-gate-gaps` (continues slice 1, [plan](2026-12-08-sop-gate-gaps.md)) · Tier: Full · Job: refactor on a bugfix branch (user decision) · Position: SA
Modules: `warehouse` (item stock, legacy stock tab), `item`, `inventory` (the `shared/` moves), `outlet` (imports only); addendum 2026-12-08: `forecast`, `prodev`, `purchase`, `qc`, `master`, `suppliers`, `production`, `suppliers/fragrance`, and `apps/web` routes, services, and hooks.
The file name keeps the first scope (`stock-module-refactor`). Part 1 is the stock module. Part 2 (the addendum) is every module that misses the SOP architecture and code rules.

`feature-plan` fills the rest of this file later. Discovery writes requirements only: no table, endpoint design, or screen layout beyond the paths the user chose.

## Discovery

### Problem and impact

- Problem: the module `warehouse/item-stock` carries the name of the old stock. The old stock keeps `warehouse/stock` (backend module and frontend feature) and the contract folder `warehouse/stock` in `@erp/shared`. The user wants the item stock to own the name `stock`. Four folders named `shared/` also break the module layout (`.service.ts` and `.utils.ts` are the approved suffixes).
- Who: developers and agents who read and change the code. Users of the screens see only changed URLs.
- Outcome: the item stock module lives at `warehouse/stock` in the backend, the contract, and the frontend. The legacy stock tab code is gone. No folder named `shared/` remains under `apps/api/src/modules` or `apps/web/src/features`.
- Success signal: every acceptance row below passes. Behavior, wire bodies, and permission keys do not change. The gates `backend-verify` and `frontend-verify` are green.
- Affected modules and data: see Codebase findings. No table, column, or migration changes.
- Scope addendum (user, 2026-12-08, later): the refactor covers every module that misses the SOP architecture and code rules, not only items and stock. Five groups are selected: (1) backend A02, the 30 cross-feature imports; (2) frontend FA01, FA02, FA05, FA06; (3) database D09 and D05 with no migration; (4) cleanup of six rule texts and their checkers; (5) part 1 (stock module and `shared/` folders). Each group is fixed in code on this branch.
- Outcome of the addendum: `s1-baseline.ts` is empty. The frontend gates have no baseline for the selected rules. Each rule text says what its checker checks. Behavior and wire bodies do not change.
- Success signal of the addendum: AC31–AC46 pass, and the gates `backend-verify` and `frontend-verify` are green.
- Non-goals "Not selected" (user, 2026-12-08; they stay Deferred as debt in [the slice 1 plan](2026-12-08-sop-gate-gaps.md)):
  - J03, J04, J06.
  - E04, E05, H05, C01, C04.
  - The code sweeps of G06, G07, G09, and G14 (the G06 rule text is in scope; its code sweep is not).
  - FT02, FD01, FU07.
  - The sweeps of FD05, FD10, FT05, and FT08 (the FD10 rule text is in scope; the rename of the 22 QC hooks and the nine direct hooks is not).
  - FF01, FF06, FF08, FD08, FU01, FA10.
  - The migrations D02, D13, and G12.
  - S11 disposal approve idempotency.
  - The test gaps T02, T07, T08, T04, and T05.
- Non-goals of part 1:
  - Move of legacy FG and RM to items (S8, S3b, S4, S9, S5, S10, S11, S12). Only a document records it (`docs/modules/item/slices-todo.md`).
  - Rename of the outlet URL `/outlet/item-stock` (slice S10), and removal of the legacy outlet stock (S10). The integration `outlet-stock` belongs to S11.
  - Rename of any permission key (RBAC naming is tech debt for later).
  - Rename of any table, column, enum, or Prisma model, and any migration.
  - Change of a wire body, a query, a status code, or a screen layout.

### Codebase findings

Paths: `A/` is `apps/api/src/modules/application/`, `W/` is `apps/web/src/`, `S/` is `packages/shared/src/`. Facts verified with `rg` and `sed` on 2026-12-08 at `a315e6ad7`. No `.codegraph/` exists in this worktree, so `rg` is the source.

**Backend module and mounts**

- Exists: module `A/warehouse/item-stock/` with sub-folders `condition`, `disposal`, `import` (+`queue`), `outlet`, `outlet-return`, `outlet-sales` (+`queue`), `shared`, `stock`, `tab`, and `item-stock.route.ts`.
- Exists: mount chain `apps/api/src/app.ts:149` (`/api/app`) → `A/app.routes.ts:32` (`/warehouse`) → `A/warehouse/warehouse.route.ts:28` (`/item-stock`). Inside `A/warehouse/item-stock/item-stock.route.ts:17-23`: `/outlet/sales-import`, `/outlet`, then condition, outlet-return, disposal, stock, and import at `/`.
- Exists: the Detail Gudang tab route `GET /:slug/item-stock` in `A/warehouse/item-stock/tab/tab.route.ts:22`, mounted at `A/warehouse/warehouse.route.ts:53`. It uses `PERMISSIONS.warehouse.stockRead` (`tab.route.ts:23`).
- Exists: the reserved slug comment at `A/warehouse/warehouse.route.ts:27` and the set `RESERVED_WAREHOUSE_SLUGS = ["transfer", "stock-opname", "dalam-perjalanan", "item-stock"]` at `A/warehouse/warehouse.service.ts:193`. The set is read only when a new Warehouse slug is generated (`warehouse.service.ts:199`). It does not protect an existing row.
- Exists: the item stock URLs under `/api/app/warehouse/item-stock/`: `{fg,rm}` list, summary, locations, adjust, report (`A/warehouse/item-stock/stock/stock.route.ts:58-82`), `/:itemId/card`, `/fg/condition`, `/fg/disposal`, `/fg/outlet-return`, `/{fg,rm}/import/*`, `/outlet/*`, `/outlet/sales-import/*`; and `GET /api/app/warehouse/:slug/item-stock`.
- Affected: workers import the item stock queue code by path: `apps/api/src/worker.ts:14-15`.
- Affected: `A/warehouse/stock-opname/count/count.service.ts:14` and `A/warehouse/stock-opname/plan/plan.service.ts:8` import `../../item-stock/stock/stock-read.shared.js`. Those are the only two imports of the module from outside it, besides `warehouse.route.ts:14-15` and `worker.ts`.
- Exists: the folder `A/warehouse/item-stock/shared/` holds `document-attachment.shared.ts` (used by condition, disposal, and outlet-return attachment files) and `document-date.shared.ts` (used by `condition.service.ts:36`, `disposal.service.ts:43`, `outlet.service.ts:14`, `outlet-sales-post.shared.ts:4`).
- Exists: three more `shared/` folders: `A/item/shared`, `A/inventory/shared`, and the web folder `W/features/warehouse/item-stock/shared`. The approved placement map is in Clarifications. `find apps/api/src/modules apps/web/src/features -name shared -type d` returns exactly these four.
- Exists: `internal/` folders in 10 places (for example `A/warehouse/transfer/internal`). The user decided "no new `shared/` or `internal/` folder"; the existing `internal/` folders are not in scope.
- Exists: the naming gate allows the suffixes `schema|service|controller|route|routes|shared|utils|worker|queue|upsert|engine` (`apps/api/src/test/arch/naming.arch.test.ts:11`). The map moves code to `.service.ts` and `.utils.ts`, so `.shared.ts` files stay allowed but no longer need a `shared/` folder.

**Dead legacy proof (names to free)**

- Exists: legacy backend module `A/warehouse/stock/` (`stock.route.ts`, `stock.controller.ts`, `stock.service.ts`, `stock.schema.ts`, `stock.utils.ts`). One endpoint: `GET /:slug/stock` with `requirePerm("warehouse:stock:read")` (`stock.route.ts:15-16`). It reads `fg_stocks` and `rm_stocks` (`stock.service.ts:31,37`). It is mounted at `warehouse.route.ts:50` (import at `:9`).
- Proof the endpoint has no caller: `rg "warehouse/stock/stock\.(route|service|schema|controller|utils)"` outside the folder finds only `warehouse.route.ts:9`, its own `stock.schema.ts:1` (re-export), and two test files `apps/api/src/test/warehouse/stock/stock.service.test.ts` and `stock.routes.test.ts`. The only frontend caller of `GET /warehouse/:slug/stock` is `W/features/warehouse/stock/stock.service.ts:11`. The integration API has its own routes (see Practice below).
- Exists: legacy frontend feature `W/features/warehouse/stock/` (`components/stock-section.tsx`, `components/stock-columns.tsx`, `stock.queries.ts`, `stock.service.ts`, `use.stock.ts`).
- Proof the feature is never rendered: `rg "features/warehouse/stock(/|\"|')" apps/web/src` finds only `W/test/warehouse/stock/{stock.service.test.ts,use.stock.test.tsx,stock-section.test.tsx}`. The Detail Gudang renders `WarehouseItemStockTabSection` (`W/features/warehouse/components/detail.tsx:16,86`). The permission check at `detail.tsx:52` gives the `stock` tab.
- Exists (not named by the user): the legacy contract folder `S/warehouse/stock/` (`stock.schema.ts`, `stock.schema.test.ts`). It is imported by `A/warehouse/stock/stock.schema.ts:1`, `W/features/warehouse/stock/*`, `W/test/lib/list-search.test.ts:4`, `S/lib/list-take.contract.test.ts:3`, and the two API test files above. `S/warehouse/item-stock/tab/tab.schema.ts:8` mentions it only in a comment. Moving `S/warehouse/item-stock` to `S/warehouse/stock` needs this folder removed first.
- Exists: the same legacy files are on `origin/main` (5 files under `features/warehouse/stock/`, 5 under `application/warehouse/stock/`). `origin/main` has 0 paths under `warehouse/item-stock` (`git ls-tree -r origin/main`). Production does not have the item stock.
- Conflict with an approved record: `docs/modules/warehouse/item-stock/README.md` BR30 (line 606) says the old FG and RM stock screens stay live and unchanged. AC23 (line 706) says the 85 old stock test files pass without a change. Line 40 says "The old stock files do not change." The removal of the legacy Warehouse stock tab changes these three rows. The design amends them (a changed-row note), and the removed tests leave AC23's count.

**Frontend routes, links, and generated files**

- Exists: route files under `W/app/(application)/warehouse/item-stock/`: `fg/index`, `fg/import`, `fg/$itemId/kartu-stok`, `fg/condition/{index,$slug}`, `fg/reject/{index,$slug}`, `fg/disposal/{index,new,$slug,$slug_.edit}`, `fg/outlet-return/{index,new,$slug}`, `rm/index`, `rm/import`, `rm/$itemId/kartu-stok` (17 files).
- Exists: route files under `W/app/(application)/outlet/item-stock/` (`index`, `$itemId`, `condition/$slug`, `sales-import/{new,$slug}`, `transfer/{new,$slug/index,$slug/edit}`). Their URLs stay (S10). Their imports change because they use `features/warehouse/item-stock`.
- Exists: the generated `W/routeTree.gen.ts` holds 325 lines with `item-stock`. It is tracked in git. The router plugin writes it (`apps/web/vite.config.ts:33` sets `routesDirectory: 'app'`). `.agents/skills/frontend-verify/SKILL.md:54-56,89` requires the regenerated file in the same commit.
- Exists: feature folder `W/features/warehouse/item-stock/` (`card`, `condition`, `disposal`, `import`, `outlet`, `outlet-return`, `outlet-sales`, `shared`, `stock`, `tab`; 123 files in `W/features` contain the string `item-stock`). `W/features/warehouse/item-stock/shared/` holds `components/{item-lines-table,item-stock-attachment-list,leave-guard}.tsx`, `download-url.ts`, `item-line-form.schema.ts`, `item-stock-date.ts`, `item-stock-file.ts`, `item-stock-upload.ts`, `use.item-stock-command.ts`.
- Exists: importers of those helpers: `use.item-stock-command.ts` by condition, disposal, outlet, outlet-return, and outlet-sales; `item-stock-date.ts` by condition, disposal (2), and outlet; `item-stock-file.ts` and `item-stock-upload.ts` by condition and disposal; `item-line-form.schema.ts` by disposal only; `shared/components` by disposal (4) and outlet-return (1).
- Exists: hard-coded paths in frontend code: `W/components/layout/sidebar.config.ts:162` (`/warehouse/item-stock/fg`), `:169` (`/warehouse/item-stock/rm`), `:579` (`/outlet/item-stock`, stays), and `"item-stock"` in `BLOCKED_SUBMODULES` (`:682`, entry `:729`, comment `:726`). Services: `stock/stock.service.ts:26`, `import/import.service.ts:16`, `card/card.service.ts:15`, `tab/tab.service.ts:10`. Links and navigation: `stock-documents-menu.tsx:33,36,39`, `import-entry-link.tsx:18,20`, `stock-columns.tsx:27,31`, `stock-list-screen.tsx:124,127`, `item-stock-import-page.tsx:39,44`. Route ids: `import/use.import-search.ts:9,10,17,18` and `condition/use.condition-search.ts:8`. Other features import by path: `W/features/warehouse/stock-opname/use.stock-opname.ts:34-35`, `W/app/(application)/warehouse/$slug/index.tsx:5`.
- Exists: the parity gate allowlist names the outlet route and the backend module path in a comment: `scripts/parity/allowlist.ts:14`.
- Exists: 127 frontend test files and 124 backend test files contain `item-stock` (112 backend files use the URL prefix `/warehouse/item-stock`, 272 lines). Example: `apps/api/src/test/warehouse/item-stock/isolation.test.ts:33` sets `const ITEM = "/api/app/warehouse/item-stock"`.

**Documents and the Postman collection**

- Exists: `apps/api/docs/postman/erp-flamboyan.postman_collection.json` has 275 lines with `item-stock` (for example the folder description at line 3555 and the URL at line 3568). `apps/api/docs/ERROR_HANDLING.md:104` names the import path.
- Exists: module docs `docs/modules/warehouse/item-stock/` (`README.md`, `api.md`, `data.md`, `flow.md`, `ui.md`) and `docs/modules/warehouse/item-stock-live/` (same five files). Other docs that name the path: `stock-opname`, `transfer`, `supply`, `docs/modules/item/slices-todo.md`, `docs/modules/production/recipe`, `docs/modules/item/issuance/ui.md`.
- Exists: 117 files in `docs/reviews/` name `item-stock`. They are approved history and do not change (`AGENTS.md` → Writing standard: do not rewrite approved historical records).
- PRD: `docs/prd/README.md` has item stock rows for S7a to S7g (lines 82–89).

**Identifiers that look like paths but are stored or keyed**

- Exists: Redis rate-limit namespaces `warehouse-item-stock-*` (for example `A/warehouse/item-stock/stock/stock.route.ts:26,34,41`), Redis key prefixes `item-stock-import:*` (`import-state.shared.ts:9-10`, `import-preview.shared.ts:9,52`), the queue names `ITEM_STOCK_IMPORT` and `ITEM_STOCK_SALES_IMPORT` (`apps/api/src/config/queue.ts:41-42`), the job name (`import.queue.ts:8`), the hash namespace `item-stock-outlet-return-attachment` (`outlet-return-attachment.shared.ts:14`), and the S3 key prefix `item-stock/outlet-return` (`outlet-return.service.ts:212`). A stored S3 key and an in-flight queue job depend on these strings.
- Exists: frontend query-key roots `warehouse.item-stock*` (`stock.queries.ts:7`, `tab.queries.ts:6`, `import.queries.ts:7`, and six more) and DataTable ids such as `item-stock-${type}-daftar` (`stock-daftar.tsx:87`). They are not URLs.
- Exists: permission keys `warehouse:item-stock:*` and `outlet:item-stock:*` (`S/rbac/permissions.ts:151-160,173-177`). Migrations copy them into stored roles (`apps/api/prisma/migrations/20261130215634_item_stock_s7a/migration.sql:109-110`, `20261205170727_item_stock_s7f_outlet_columns/migration.sql:52-53`). The user keeps them.

**Not found**

- No link or notification text that stores an `item-stock` URL: `rg` over `apps/api/src` (non-test) finds no stored `link` or `href` value with the path, and `W/features/warehouse/next-step.labels.ts` and the `my-tasks` feature hold no `item-stock` route.
- No user of `/api/app/warehouse/item-stock` in the integration API: `apps/api/src/modules/integration/` and `docs/integration/openapi.v1.json` name no such path.
- No `.codegraph/` directory in this worktree.

**Practice**

- Practice: an API path that only the repository's own client uses can change without a version or an alias. Here the paths are under `/api/app` (`apps/api/src/app.ts:149`), which needs a user token. The server-to-server API is a separate mount, `/api/integration/v1` (`app.ts:150`), with its own API-key auth (`app.ts:15`). The OpenAPI file `docs/integration/openapi.v1.json` lists 13 paths (`/catalog/...`, `/outlets...`, `/forecast-groups`, `/purchase-orders...`, `/stock-documents`, `/warehouses...`) and none under `/warehouse/item-stock` or `/api/app`. Source: repository code and the OpenAPI file (checked 2026-12-08). [Certain] for this repository. The satellite DRP app is outside this repository: [Guessing] that it does not call these paths; the user decides at the Ready stop (question Q4).
- Practice: Hono runs handlers in registration order, so a static path must register before `/:slug`. Source: Hono docs, "Routing" → "Routing priority", <https://hono.dev/docs/api/routing> (checked 2026-12-08). The repository applies this at `warehouse.route.ts:20-28`. The new static `/stock` mount must stay before `/:slug`, and the `/:slug/stock` tab route must not meet `/stock/...`.
- Practice: TanStack Router builds routes from the files and folders of the routes directory, and a folder name becomes the URL segment. Source: TanStack Router docs, "File-Based Routing", <https://tanstack.com/router/latest/docs/framework/react/routing/file-based-routing> (checked 2026-12-08). The repository's `routeTree.gen.ts` is generated and tracked (header: "automatically generated by TanStack Router"). A folder move therefore means: move the files, regenerate the tree (`bun run --cwd apps/web build` or `dev`), commit the generated file in the same commit (`frontend-verify` step 5). Do not edit the generated file by hand.
- Practice: old URLs. Normal web practice keeps a URL working after a move (W3C, "Cool URIs don't change", <https://www.w3.org/Provider/Style/URI>, checked 2026-12-08). The cost here is low: `origin/main` has no `item-stock` path, so only staging users can hold a bookmark. The user's answers do not state a bookmark rule. This is open question Q1 with a default.

### Codebase findings: SOP architecture groups (addendum)

Paths: `A/` is `apps/api/src/modules/application/`, `W/` is `apps/web/src/`. Verified with `rg`, `sed`, and one script (`/tmp/stock-refactor/rel.py`) on 2026-12-08 at `478d1bd79`.

**Group 1: backend A02 (cross-feature imports)**

- Exists: `apps/api/src/test/arch/s1-baseline.ts` holds 30 entries (one per import line). Gate S1 is `apps/api/src/test/arch/slices.arch.test.ts`. A stale entry fails; the list only shrinks.
- Exists: the rule text A02 (`.agents/skills/backend-dev-flow/references/rules.md:89`): "MUST NOT import another top-level feature from a service; share through `src/lib/` or `@erp/shared`". Rule A08 (`:95`): "MUST keep `src/lib/**` business-agnostic: it never imports `src/modules/**`" (gate B1, `apps/api/src/test/arch/dependencies.arch.test.ts:5-6`). The two rules conflict for domain code: a domain helper cannot go to `src/lib/` if it is "business" code.
- Exists: precedent of domain code in `src/lib/` that imports no module: `lib/stock-ledger.ts` (440 lines, takes the transaction from the caller), `lib/item-stock-ledger.ts` (793 lines), `lib/recipe-usage.ts`, `lib/recipe-write.ts`, `lib/warehouse-destination.ts`, `lib/outlet-safety-stock.ts`, `lib/planning/`. Precedent of a shared queue helper outside the modules: `apps/api/src/queues/fg-sheet.queue.ts` (it declares its own payload type, `:7-9`; used by `inventory/fg/builder/builder.service.ts:18`, `prodev/projection/projection.service.ts:10`).
- Exists: the 30 hits split into seven groups (sum 17 + 1 + 4 + 5 + 1 + 1 + 1 = 30):

| Group | Helper (owner, lines) | Importers (hits) | Evidence |
|---|---|---|---|
| G1 sign-off gate | `A/forecast/internal/sign-off/{recommendation-gate,recommendation-stage,sign-off-content,sign-off.approver,sign-off}.shared.ts` (129+173+94+127+202 = 725 lines) | `A/prodev/recommendation/recommendation.service.ts:6-8`, `A/prodev/sign-off/sign-off.service.ts:2-4`, `A/prodev/work-order/work-order.service.ts:6-8` (9); `A/purchase/po/candidates/candidates.approvers.service.ts:5`, `candidates.service.ts:30-32`, `candidates.units.shared.ts:4,5,8`, `A/purchase/po/po.service.ts:17` (8) | The functions take the client as a parameter (`sign-off.shared.ts:32` `db: Prisma.TransactionClient`). Outside their folder they import `lib/errors`, `lib/prisma-errors`, `lib/s3`, `@erp/shared`, and `forecast/rm/internal/rm-planning.scope.shared` (two imports; a move must take that file along). Forecast itself uses them in `forecast/rm`, `forecast/discontinue`. They hold work-order sign-off rules and the approver keys (`sign-off.approver.shared.ts:23`), so they are domain code |
| G2 work-order helper | `A/forecast/rm/internal/rm-work-order.shared.ts` (259) | `A/purchase/po/candidates/candidates.service.ts:28` (1). Forecast own users: `rm-forecast.service.ts:48`, `discontinue/material/material.service.ts:12`, `discontinue/discontinue.read.shared.ts:4` | The same work-order domain as G1 |
| G3 QC arrival helpers | `A/qc/incoming/internal/incoming-arrival{,-files,-lock}.shared.ts` (267+93+77) | `A/purchase/tracking/tracking.service.ts:17,26,27`, `tracking.controller.ts:7` (4) | Purchase tracking creates the arrival incoming (`createArrivalIncoming`), a write into QC tables |
| G4 purchase coverage and reject follow-up | `A/purchase/internal/{purchase.coverage.shared,purchase.coverage.utils,reject-followup.shared}.ts` (296+63+144) | `A/qc/incoming/incoming.service.ts:15-17`, `A/qc/incoming/internal/incoming-arrival.shared.ts:4`, `A/forecast/rm/internal/rm-open-po.shared.ts:2` (5). Also `apps/api/src/modules/integration/purchase-order/purchase-order.service.ts:9-10` (not counted by S1, which reads `modules/application` only) | G3 and G4 form a cycle: `qc/incoming` imports purchase coverage, and `purchase/tracking` imports `qc/incoming` helpers. `purchase.coverage.utils.ts` imports only `@prisma/client` |
| G5 exchange rate | `A/master/exchange-rate/exchange-rate.service.ts` (79); `getLatest` reads `exchangeRateHistory` | `A/inventory/rm/rm.controller.ts:7` (4 calls, `:100-125`) (1). Also `apps/api/src/queues/exchange-rate.processor.ts:4` (outside S1) | `A/purchase/internal/purchase-order.shared.ts:832` copies the 26-hour stale limit (`exchange-rate.service.ts:7`) |
| G6 supplier sheet queue | `A/suppliers/sheet/sheet.queue.ts` (59): `enqueueSupplierSheetSync`, queue `QUEUES.SUPPLIER_SHEET_SYNC` | `A/inventory/fg/builder/builder.service.ts:17` (1); the other importers are inside `suppliers` | The payload types come from `suppliers/sheet/sheet.schema.ts` |
| G7 recipe import marker | `A/production/recipe/import/import-marker.service.ts` (32): `purgeImportMarkers` | `A/item/retention/item-retention.worker.ts:10`, call at `:39` (1); owner users `recipe-import.worker.ts:7`, `bulk.upsert.ts:25` | The daily item retention job purges markers older than 7 days (`import-marker.service.ts` `MARKER_RETENTION_DAYS`) |

- Exists: the module graph has cycles today: `purchase` ↔ `qc` (G3, G4) and `purchase` ↔ `forecast` (G1 and G2 one way, `rm-open-po.shared.ts:2` the other way). A rule that only forbids a cycle would fail today.
- Not found: a published-entry convention (for example a `<feature>.public.ts`) in any module. A02 and S1 know no allowlist.

**Group 2: frontend FA01, FA02, FA05, FA06**

- Exists: the rule texts. FA01 (`.agents/skills/frontend-dev-flow/references/rules.md:45`): route files "only declare `beforeLoad`, `validateSearch`, `loaderDeps`, `loader`, `pendingComponent`, and a page component that renders the feature component". FA02 (`:46`): API calls only from `<feature>.service.ts`. FA05 (`:49`): "No `../../` across feature folders". FA06 (`:50`): "`queryKey` and `queryFn` live only in the query factory".
- Exists (FA01): `W/app/(application)/master/exchange-rate/index.tsx` is 159 lines: `CURRENCIES` table (`:27`), a loader with its own error mapping (`:13-25`), and the page body. `W/app/(application)/index.tsx` is 88 lines: `Dashboard` holds the permission-gated KPI logic (`:13-88`). `W/app/(application)/outlet/$slug/index.tsx:23-34` holds loader logic with permission checks (74 lines).
- Exists (FA01): helpers exported from route files: `master/unit/index.tsx:17` (`parseUnitSearch`), `inventory/issuance/index.tsx:9`, `channels/index.tsx:16`, `rm/index.tsx:18,23`, `rm/import/index.tsx:10`, `rm/rekap/index.tsx:18,23`, `fg/index.tsx:16` (nine exports). Tests import them: `W/test/master-unit-conversion/unit-conversion-route.test.ts` and `W/test/inventory/issuance/issuance-routes.test.tsx`.
- Exists (FA02): one real call outside a service: `W/features/warehouse/item-stock/shared/item-stock-upload.ts:1,10` (`apiFetch` with `formData`). Eight more files contain the word `apiFetch` only in comments (for example `W/features/auth/auth.bridge.ts:36`).
- Exists (FA05): the count depends on the definition of "feature folder". Script result: 1,315 relative `../` imports in 632 files under `W/features`; 412 start with `../../` (215 files); 3 leave the top-level module: `W/features/purchase/po/use.po.ts:30` and `W/features/purchase/po/receipt/use.receipt.ts:9` (both `forecast/rm/rm.queries`), and `integration-client/integration-docs.openapi.ts:3` (a `?raw` import of `docs/integration/openapi.v1.json`); 366 cross a sub-feature folder inside one module. The addendum states 258 imports in 137 files; I could not reproduce that figure with these definitions (open question QF1).
- Exists (FA06): inline `queryKey` and `queryFn` in hooks: `W/features/master/unit/use.unit.ts:27,31` (two `useQuery` calls with `["inventory.unit", ...]`), the four `use.sheet.ts` files (`inventory/fg/sheet:74`, `inventory/rm/sheet:73`, `suppliers/fragrance/sheet:75`, `suppliers/sheet:71`, key `[..., "resyncAllStatus"]`), the four pickers `master/{unit/use.unit-picker.ts:9, fg-category/use.fg-category-picker.ts:10, size/use.size-picker.ts:10}` and `master/rm-category/use.rm-category.ts:9`. Literal keys in `invalidateQueries` also exist (for example `W/features/user/use.user.ts:41,64,79,80`, `W/features/warehouse/use.warehouse.ts:86,87,126`); FA06 does not say whether they count (question QF2).
- Not found: a machine check for FA01, FA02, FA05, or FA06. The rule catalog marks FA02 "verify (6e) + review" (a grep in `frontend-verify`) and FA01, FA05, FA06 "review".

**Group 3: database D09 and D05 (no migration)**

- Exists: the rule texts. D09 (`.agents/skills/backend-dev-flow/references/rules.md:120`): "MUST NOT run a query inside a loop over rows (N+1) … Never loop a per-row database helper in a bulk writer (L145)". D05 (`:116`): sort columns "from a `z.enum` whitelist in `@erp/shared`".
- Exists (D09, main): `A/purchase/po/candidates/candidates.units.shared.ts:63` (a `Promise.all` of `computeUnit…` per unit), `:82` (`rMWorkOrder.count` per unit), `:91` (`unitHasPoAllocation` per unit); `A/forecast/internal/sign-off/recommendation-stage.shared.ts:118` (`await computeUnitStage` in a `for` loop); `A/inventory/rm/import/queue/rm-import.worker.ts:77,81` (`getOrCreateRMCategory`, `getOrCreateUnit` per row); `A/suppliers/import/queue/supplier-import.worker.ts:80` and `A/suppliers/fragrance/import/queue/supplier-fragrance-import.worker.ts:76` (`supplier.findMany` per chunk row).
- Exists (D09, minor): `A/qc/internal/qc.shared.ts:339` (`qCIncoming.update` per incoming in a `for`), `A/inventory/fg/stock/reject/purge/purge.service.ts:47` (`updateMany` per attachment), `A/forecast/rm/internal/rm-forecast.run.shared.ts:375` (`rawMaterial.findMany` per id).
- Exists (slug probes): `A/outlet/outlet.service.ts:50,64`, `A/warehouse/warehouse.service.ts:199`, `A/inventory/shared/rm-write.shared.ts:21`, `A/master/charge-category/charge-category.service.ts:59`. Each is a `while` loop that calls `findFirst` until a slug or code is free. The loop runs over attempts, not over rows (question QD1).
- Exists (D05): 12 local sets: `A/warehouse/warehouse.service.ts:206`, `A/outlet/outlet.service.ts:100`, `A/inventory/rm/stock/stock.service.ts:210`, `A/suppliers/fragrance/fragrance.service.ts:61`, `A/suppliers/supplier.service.ts:64`, `A/inventory/fg/fg.service.ts:43`, `A/master/unit/unit.service.ts:10`, `A/inventory/fg/stock/stock.service.ts:193`, `A/inventory/issuance/fg/issuance.service.ts:112,113`, `A/inventory/issuance/rm/issuance.service.ts:110,111`. The unit set `["id","name","slug"]` duplicates the shared enum `packages/shared/src/master/unit/unit.schema.ts:6` (`z.enum(["name","slug","id"])`).
- Reuse: `apps/api/src/lib/get-or-create.ts` (the source of `getOrCreateRMCategory` and `getOrCreateUnit` used by the RM import worker); `Prisma.join`, `in` filters, and `unnest` (D09 text).

**Group 4: rule texts and checkers**

| Rule | Current text (file:line) | Checker | Gap |
|---|---|---|---|
| G06 | "MUST NOT leave a floating promise. `await` it, or write `void` with a comment when the callee catches its own errors" (`backend-dev-flow/references/rules.md:63`) | R012 (`apps/api/scripts/conventions/r012-void-best-effort.ts`; rules `:34`) reads no comment. It proves structurally that the callee catches (`:181`) or that `.catch(h)` follows | The text asks for a comment; the checker does not read it |
| FD04 | "`validateSearch: (search) => QueryXSchema.parse(search)` with the shared query schema … Return every known key from `validateSearch`, `undefined` when invalid" (`frontend-dev-flow/references/rules.md:77`) | none (review) | One rule gives two readings: strict `parse` throws on an unknown key; the second sentence returns `undefined` for an invalid key (L324). The slice 1 plan lists the same conflict |
| FD10 | "A hook that calls `useMutation` is named `useForm*` or `useAction*`" (`:83`) | F002 (`apps/web/scripts/conventions/f002-mutation-hook-naming.ts`, baseline `f002-baseline.ts:1-5`) | F002 follows wrappers `use*Mutation` and keeps a baseline of the 22 QC hooks; nine direct hooks with other names are not checked |
| A06 | "MUST create singletons only in `src/config/` (`prisma`, `redisClient`, `bullConnection`, `env`) … no second `PrismaClient`" (`rules.md:93`) | review | `apps/api/src/config/prisma.ts:12` creates a second `PrismaClient`, `advisoryLockPrisma` (own pool, max 5). Used by `A/purchase/po/po.service.ts:1602` and `A/purchase/po/candidates/candidates.service.ts:436` |
| BSEC005 | "BSEC005 worker does not validate `job.data`" (`rules.md:49`); J06 (`:181`): "keep processors thin" | `scripts/check-security-quality.ts:139` (reads `*.worker.ts` and, since slice 1, `*.processor.ts`) | The row says "worker" only |
| A01 | "MUST follow the module layout: `<feature>.{schema,service,controller,route}.ts`, approved suffixes only" (`rules.md:88`) | N1, N2 (`apps/api/src/test/arch/naming.arch.test.ts:7-11`), R006 | The text names no `shared/` or `internal/` folder. 4 `shared/` and 10 `internal/` folders exist today. The frontend layout rule FA01 has no equivalent for a `shared/` folder |

- Exists: rule texts live in `.agents/skills/` (canonical). A skill change needs a DESIGN review by another model family and a new session after the commit (`AGENTS.md` → Skills, L013).

### Business rules

Source column: `U-n` is the user answer n of `/tmp/sop-audit/p0-decisions.md` (the file lists the answers 1 to 5; see Clarifications). `F` is a finding above.

| ID | Rule | Source | Enforced in |
|---|---|---|---|
| BR1 | The backend module `warehouse/item-stock` moves to `warehouse/stock`. The content of `item-stock/stock/` (list, summary, adjust, card) moves to the module root. | U-3 | folder layout, arch test |
| BR2 | Every item stock API path changes its prefix from `/api/app/warehouse/item-stock/` to `/api/app/warehouse/stock/`. This includes `/outlet/*` and `/outlet/sales-import/*`. No old path stays as an alias. | U-3; F (no other client) | route mount |
| BR3 | The Detail Gudang tab endpoint changes from `GET /warehouse/:slug/item-stock` to `GET /warehouse/:slug/stock`. It keeps `warehouse:stock:read` and its Warehouse scope. | U-3, U-4 | route, service |
| BR4 | The contract folder `@erp/shared` `warehouse/item-stock` becomes `warehouse/stock`. The import path of each schema, DTO, and enum changes. Schema, DTO, and enum names and their shapes do not change. | U-3; F | package layout |
| BR5 | The frontend feature folder `features/warehouse/item-stock` becomes `features/warehouse/stock`. The route folder `/warehouse/item-stock/...` becomes `/warehouse/stock/...` (all 17 route files). The sidebar URLs follow. | U-3 | folder layout, route tree, sidebar |
| BR6 | The outlet URLs `/outlet/item-stock/...` do not change in this work. Their files import the new feature path. | U-5 | route files |
| BR7 | The frontend `shared/` helpers move to the root of `features/warehouse/stock/`. A helper used by one sub-feature only moves into that sub-feature. | U-3 | folder layout |
| BR8 | The legacy backend module `warehouse/stock/` (endpoint `GET /warehouse/:slug/stock` on `fg_stocks` and `rm_stocks`), its two test files, and its mount are removed. | U-3; F (no caller) | folder layout |
| BR9 | The legacy frontend feature `features/warehouse/stock/` and its three test files are removed. | U-3; F (never rendered) | folder layout |
| BR10 | The legacy contract folder `@erp/shared` `warehouse/stock/` and its users (two `list-search` and `list-take` test lines, the schema test) are removed, so the new folder can use the name. | F; derived from U-3 (name must be free); confirmed at the Ready stop (2026-12-08) | package layout |
| BR11 | No permission key changes: `warehouse:item-stock:*`, `outlet:item-stock:*`, and `warehouse:stock:read` stay. No route gains or loses a `requirePerm`. | U-4 | `requirePerm` on each route |
| BR12 | The refactor changes no table, column, enum, migration, queue name, Redis key, rate-limit namespace, S3 key prefix, or stored string. | U-3 (only paths); F (stored identifiers) | review |
| BR13 | No folder named `shared/` exists under `apps/api/src/modules` or `apps/web/src/features`. Each `shared/` file moves to its owner as `.service.ts` or `.utils.ts` per the placement map. | U-2 | folder layout, gate N1 |
| BR14 | Gate N1 refuses a `shared/` folder, and a new `internal/` folder, under `src/modules`. The existing `internal/` folders stay. | U-2 | arch test |
| BR15 | `supplierAccess` takes the request user, not the Hono `Context` (rule A04). | U-2 (map row `item-supplier.shared.ts`) | service signature |
| BR16 | After the move, the slug `stock` is a reserved Warehouse slug beside `/warehouse/stock`. The reserved list keeps `item-stock`. | F (`warehouse.service.ts:193`); user, Ready stop Q2 (2026-12-08) | `RESERVED_WAREHOUSE_SLUGS` |
| BR17 | The Postman collection, `ERROR_HANDLING.md`, the PRD row, and the module docs show the new paths. The doc folders keep their names; their path text changes. | module-documentation rule; F; user, Ready stop Q3 and Q4 (2026-12-08) | docs |
| BR18 | The behavior is the same before and after. Every moved test keeps its assertion. Only an import path, a URL string, or a file path changes. | U-3 | test run |
| BR19 | An old item stock URL gives the standard not-found result: `404` for an old API path, and the app not-found page for an old frontend path. No redirect exists. | user, Ready stop Q1 (2026-12-08, recommended default) | route table |
| BR20 | The generated `routeTree.gen.ts` is regenerated and committed in the same commit as the route move. | F (`frontend-verify` step 5) | commit |
| BR21 | `apps/api/src/test/arch/s1-baseline.ts` is an empty list. Gate S1 fails on any import from one top-level feature into another in a non-test file, relative or alias, unless the pair is on the S1 allow list. The allow list holds the five declared provider edges of lane E (BR22). Each edge has a reason and a doc link. A stale edge fails. | Addendum (A02 goal); user, Ready stop QA0 (two lanes); F (30 entries today) | arch test S1 |
| BR22 | The seven A02 groups follow two lanes. Lane L (lift): the purchase coverage trio (G4), the exchange rate read (G5), the supplier sheet queue helper (G6), and the recipe import marker (G7) move to `src/lib/` or `src/queues/`. Lane E (declared provider edge, code stays): G1 and G2 (`prodev` and `purchase` import `forecast`), G3 (`purchase/tracking` imports `qc/incoming`), and G4 `reject-followup` (`qc/incoming` imports `purchase`). The behavior of the code does not change. | Addendum; user, Ready stop QA0–QA7 (option 1 each) | design, tests |
| BR23 | A route file under `apps/web/src/app/(application)` holds only `Route` with `beforeLoad`, `validateSearch`, `loaderDeps`, `loader`, `pendingComponent`, and one page component that renders a feature component. Business logic, data tables, and exported helpers live in `src/features/<module>/`. | Addendum (FA01 group); rule FA01 | route files, new check |
| BR24 | `apiFetch` and `apiFetchBlob` are called only in `*.service.ts` files and in `lib/api.ts` (and `features/auth/auth.service.ts` for auth). The upload helper `item-stock-upload.ts` calls a service. | Addendum (FA02); rule FA02 | service layer, gate |
| BR25 | A relative import in `apps/web/src` is `./x` or `../x` only. No `../../` or deeper. Every other cross-folder import uses the `@/` alias (412 imports in 215 files today, the two cross-module imports `use.po.ts:30` and `use.receipt.ts:9` included). | Addendum (FA05); rule FA05; user, Ready stop QF1 (option 1) | imports, gate |
| BR26 | `queryKey` and `queryFn` are defined only in `*.queries.ts` factories. The unit hook, the four sheet hooks, the four pickers, and the RM category hook use a factory. A string literal as a `queryKey` is a violation also in `invalidateQueries`, `refetchQueries`, and `setQueryData`: those calls use the root constants of the factories. | Addendum (FA06); rule FA06; user, Ready stop QF2 (option 1) | query factories, gate |
| BR27 | No `await` of a database call runs inside a loop over rows in the listed main files (`candidates.units.shared.ts`, `recommendation-stage.shared.ts`, `rm-import.worker.ts`, `supplier-import.worker.ts`, `supplier-fragrance-import.worker.ts`) and the three minor files (`qc.shared.ts`, `purge.service.ts`, `rm-forecast.run.shared.ts`). The read or write is batched (`in`, `Prisma.join`, `unnest`, or one `updateMany`). Per-row result and error reporting stay the same. | Addendum (D09); rule D09 | services, workers |
| BR28 | The five slug and code probe loops stay. The D09 text says that a bounded probe for a free slug or code is not "a query inside a loop over rows". A bulk writer still batches. | Addendum; user, Ready stop QD1 (option 1) | rule text |
| BR29 | The 12 local `*_SORT_KEYS` sets are removed. Each service maps the keys of the shared `z.enum` of `@erp/shared`. A sort value outside the enum gives 400 `VALIDATION_ERROR`. | Addendum (D05); rule D05 | services, shared schema |
| BR30 | The addendum changes no table, column, enum, migration, permission key, wire body, or status code. Every moved test keeps its assertions. | Addendum ("no migration"); BR12, BR18 | test run |
| BR31 | The text of each of the six rules (G06, FD04, FD10, A06, BSEC005, A01 and its frontend layout rule) says what its checker enforces, or says "review" for the part that no checker reads. The skill and checker change is one commit, with a DESIGN review by another model family and a new session after the commit. | Addendum (rule text cleanup); `AGENTS.md` → Skills (L013) | `.agents/skills/`, checkers |
| BR32 | A new or tightened gate (S1 empty baseline, FA01, FA02, FA05, FA06, N1 for `shared/` and new `internal/`) has a fixture test that fails before the change and passes after it. | slice 1 plan T1 (precedent); `docs/conventions/testing-policy.md` | gate tests |
| BR33 | Every `validateSearch` in `apps/web/src/app` uses one lenient search helper. The helper returns every known key and uses the schema default for a missing or invalid value. It never throws and never shows the route error page for a bad URL value. No `validateSearch` calls `<Schema>.parse(search)`. All list routes change now (31 files hold `.parse(search)` today). | User, Ready stop QR2 (option 1) and round B follow-up | `lib/list-search.ts`, routes, gate |
| BR34 | Rule A06 says: one `PrismaClient` for data and one `advisoryLockPrisma` for advisory-lock transactions, both created in `apps/api/src/config/prisma.ts`. An arch test fails when `new PrismaClient` appears in another non-test file. | User, Ready stop QR4 (option 1) | rule text, arch test |
| BR35 | The rule texts G06 (text follows R012), FD10 (F002 also checks direct `useMutation` hooks, baseline of the nine direct hooks), BSEC005 ("worker or processor"), and A01 with the frontend layout row (no `shared/` folder; `internal/` only with a recorded decision) change as the user chose. A01 says "`shared/` folder" and "new `internal/` folder" exactly as BR13 and BR14. | User, Ready stop QR1, QR3, QR5, QR6 (option 1 each) | `rules.md`, checkers |
| BR36 | The five lane E edges are the recorded decision for the `internal/` folders that keep an edge (`forecast/internal`, `forecast/rm/internal`, `purchase/internal`, `qc/incoming/internal`). Each edge sits in the module docs of its owner and in ADR 0029. | User, Ready stop QR6 and QA1–QA3 | module docs, ADR |
| BR37 | The development database (`flamboyan`, 10 warehouses) has 0 Warehouse rows with the slug `stock` and 0 with the slug `item-stock` (read-only check, orchestrator, 2026-12-08). The same check on a production clone is a Rollout note for the user, who owns deploys. | User, Ready stop Q2; orchestrator check 2026-12-08 | Rollout note |
| BR38 | No client outside this repository calls `/api/app/warehouse/item-stock`. The Postman collection of this repository is updated. | User, Ready stop Q4 | Postman, docs |

### Acceptance criteria

QA scope: black box AC1–AC52; white box BR1–BR38; the QA report is `docs/qa/2026-12-08-stock-module-refactor.md` (team mode, `docs/team.md` → QA).

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given the branch, when `ls apps/api/src/modules/application/warehouse`, then `stock/` exists with `stock.route.ts` at its root, and `item-stock/` does not exist. | - | arch test / QA white box |
| AC2 | BR2 | Given a token with `warehouse:item-stock:fg:read`, when `GET /api/app/warehouse/stock/fg?page=1&take=25`, then 200 with the same body shape as before the move. | `/warehouse/stock/fg` | moved route test |
| AC3 | BR2, BR19 | Given the same token, when `GET /api/app/warehouse/item-stock/fg`, then 404 `NOT_FOUND`. | - | route test |
| AC4 | BR2 | Given a token with `outlet:item-stock:read`, when `GET /api/app/warehouse/stock/outlet/...` (the S7f list), then 200. And `GET /api/app/warehouse/stock/outlet/sales-import/template` with the sales-import key still answers 200. | `/outlet/item-stock` | moved route tests |
| AC5 | BR3 | Given a token with `warehouse:stock:read` and the scope of Warehouse `W1`, when `GET /api/app/warehouse/W1/stock`, then 200 with the item stock tab body (items of both types, from the live balance). | Detail Gudang tab "Stok" | moved `tab.routes.test.ts` |
| AC6 | BR3 | Given a token without `warehouse:stock:read`, when `GET /api/app/warehouse/W1/stock`, then 403. Given a token outside the scope of `W1`, then 404. | Detail Gudang | route test |
| AC7 | BR3, BR19 | Given a token with `warehouse:stock:read`, when `GET /api/app/warehouse/W1/item-stock`, then 404 (no route; the old tab path is gone). | - | route test |
| AC8 | BR4 | Given the branch, when `rg "warehouse/item-stock" packages/shared/src` and `rg "@erp/shared/warehouse/item-stock" apps`, then both return no match in code. `packages/shared` gate and both app typechecks pass. | - | `bun run --cwd packages/shared gate`, typecheck |
| AC9 | BR5 | Given a user with `warehouse:item-stock:fg:read`, when the user opens `/warehouse/stock/fg`, then the FG stock list renders. The same for `/warehouse/stock/rm` with `warehouse:item-stock:rm:read`. | `/warehouse/stock/fg`, `/warehouse/stock/rm` | frontend test; QA black box |
| AC10 | BR5 | Given the user opens each route of the 17 files at its new URL (fg index, import, Kartu Stok, condition, reject, disposal, outlet-return; rm index, import, Kartu Stok), then each renders its screen, and each in-page link and the sidebar items "Stok Finish Goods" and "Stok Raw Material" point to `/warehouse/stock/...`. | all | QA black box; `sidebar` test |
| AC11 | BR5 | Given a user at `/warehouse/stock/fg` (a Warehouse child), when the sidebar renders, then "Daftar Gudang" is not active (the blocked-submodule entry is `stock`). | sidebar | sidebar test |
| AC12 | BR5, BR20 | Given the route move, when `bun run --cwd apps/web build`, then `routeTree.gen.ts` contains `/warehouse/stock/` routes and no `/warehouse/item-stock/`, and `git status` shows the file in the same commit. | - | `frontend-verify` step 5 |
| AC13 | BR6 | Given a user with `outlet:item-stock:read`, when the user opens `/outlet/item-stock`, then the outlet stock list renders and its API calls use `/warehouse/stock/outlet/...`. | `/outlet/item-stock` | frontend test; QA black box |
| AC14 | BR7 | Given the branch, when `ls apps/web/src/features/warehouse/stock`, then the former `shared/` files are at its root or in their single sub-feature, and `apps/web/src/features/warehouse/item-stock` does not exist. | - | arch test |
| AC15 | BR8 | Given the branch, when `rg "createStockRoute" apps/api/src/modules/application/warehouse`, then no import of the legacy `stock/stock.route.js` exists. The module `warehouse/stock/` is the former item stock (it has `condition/`, `disposal/`, and the other sub-folders), and `fg_stocks` and `rm_stocks` appear nowhere under it. | - | white box |
| AC16 | BR9 | Given the branch, when `rg "WarehouseStockSection|useWarehouseStock\b|warehouseStockQueries"`, then no match exists in `apps/web/src`, and the three legacy test files are gone. | - | white box; frontend gate |
| AC17 | BR10 | Given the branch, when `rg "QueryWarehouseStockSchema|ResponseWarehouseStockSchema" apps packages`, then no match exists. The `packages/shared` gate passes. | - | shared gate |
| AC18 | BR11 | Given the branch, when `bun test packages/shared/src/rbac` and the diff of `permissions.ts`, `permission-levels.ts`, and `permission-dependencies.ts`, then all tests pass and the diff is empty. | - | shared tests |
| AC19 | BR11 | Given each moved route (the table of routes before and after the move), when the backend route test of each runs without a token, then 401; with a token without the key, then 403 where the route checks a key. Every route has `requirePerm` or the documented exception. | - | route tests; `check-conventions` S01 |
| AC20 | BR12 | Given the branch, when `git diff --stat -- apps/api/prisma apps/api/src/config/queue.ts` and a search of the changed non-path strings (`item-stock-import:`, `warehouse-item-stock-`, `item-stock/outlet-return`), then no migration exists, and those strings are unchanged. | - | white box |
| AC21 | BR13 | Given the branch, when `find apps/api/src/modules apps/web/src/features -name shared -type d`, then the output is empty. | - | arch test (N1) |
| AC22 | BR14 | Given a temporary folder `apps/api/src/modules/application/item/shared/` with one file, when the arch gate runs, then it fails and names the folder. Given a new folder `internal/`, then it fails too. Given an existing `internal/` folder, then it passes. | - | arch fixture test |
| AC23 | BR13 | Given the branch, when `bun run --cwd apps/api gate` and `bun run --cwd apps/web gate`, then both pass with no `shared/` baseline entry and no `s1-baseline.ts` entry that the move made stale. | - | gates |
| AC24 | BR15 | Given `item/item-supplier.service.ts`, when its `supplierAccess` is read, then its parameters have the request user type and no Hono `Context` (rule A04), and the FG and RM supplier routes return the same bodies as before. | - | service test |
| AC25 | BR16 | Given a Warehouse create request with the name "Stock", when the server generates the slug, then the slug is not `stock` (suffix added). The same for the name "Item Stock" and the slug `item-stock`. | `/warehouse` create | service test |
| AC26 | BR17 | Given the Postman collection, when `bun run --cwd apps/api postman:validate`, then it passes, and `rg "warehouse/item-stock" apps/api/docs` returns no request URL. | - | `postman:validate` |
| AC27 | BR18 | Given the full API and web test suites, when they run on the branch, then they pass. The only removed tests are the legacy tab tests (API 2 files, web 3 files, shared 1 file). | - | `backend-verify`, `frontend-verify` |
| AC28 | BR19 | Given a user opens the old URL `/warehouse/item-stock/fg`, when the page loads, then the app not-found page shows (no redirect, no error from a missing route). | - | QA black box |
| AC29 | BR1, BR5 | Given the worker process, when it starts, then the stock import worker and the sales import worker register (the imports of `worker.ts:14-15` resolve), and the existing import tests of both queues pass. | - | worker test; QA |
| AC30 | BR8, BR9 | Given the Detail Gudang of a Warehouse, when the user opens the tab "Stok", then the tab shows the item stock list, and the network log shows one call: `GET /warehouse/:slug/stock`. | Detail Gudang | frontend test; QA |
| AC31 | BR21 | Given the branch, when `apps/api/src/test/arch/s1-baseline.ts` is read, then `S1_BASELINE` is an empty array, and `bun test src/test/arch/slices.arch.test.ts` passes. | - | arch test |
| AC32 | BR21, BR32 | Given a fixture service in feature A that imports a file of feature B (once relative, once through an alias), when gate S1 runs, then it fails and names the file and the target. | - | arch fixture test |
| AC33 | BR22, BR30 | Given the sign-off and work-order flows (prodev recommendation, prodev sign-off, prodev work order, PO candidates approve and revoke, forecast RM work order), when their existing test files run, then they pass with unchanged assertions and the approver check still answers 403 for a user without the approver key. | - | existing tests (G1, G2) |
| AC34 | BR22, BR30 | Given the purchase tracking arrival and the QC incoming receive flows, when their existing tests run, then they pass unchanged, including the arrival lock and the over-receipt class. | - | existing tests (G3, G4) |
| AC35 | BR22, BR30 | Given a Rupiah RM price calculation that reads the latest exchange rate, when `rm.controller` runs with a stored rate, then the answer equals the answer before the move; with no stored rate it answers 503 as before. Given an FG builder save with supplier sheet sync enabled, then one `SUPPLIER_SHEET_SYNC` job is enqueued. Given the daily item retention job, then it purges recipe import markers older than 7 days. | - | existing tests (G5, G6, G7) |
| AC36 | BR23 | Given each file under `apps/web/src/app/(application)`, when the FA01 check runs, then the only top-level declarations are `Route`, one page component, optional pending and error components, and no exported helper. The three files `master/exchange-rate/index.tsx`, `(application)/index.tsx`, and `outlet/$slug/index.tsx` pass. | - | route check |
| AC37 | BR23, BR30 | Given a user opens `/master/exchange-rate`, `/` (Dashboard), and `/outlet/<slug>`, when each page loads, then it shows the same data, the same empty state (exchange rate answers 503 → empty state), and the same permission gating as before. | `/master/exchange-rate`, `/`, `/outlet/$slug` | frontend tests; QA black box |
| AC38 | BR23 | Given the nine helpers formerly exported from route files, when the tests `unit-conversion-route.test.ts` and `issuance-routes.test.tsx` run, then they import the helpers from the feature folders and pass. A route without its `beforeLoad` permission guard fails the test. | - | frontend logic tests |
| AC39 | BR24 | Given the branch, when `rg "apiFetch(Blob)?\(" apps/web/src --glob '!**/*.service.ts' --glob '!**/test/**'`, then it matches only `lib/api.ts`. A fixture hook that calls `apiFetch` fails the FA02 check. | - | gate test |
| AC40 | BR24 | Given a user uploads a condition document attachment, when the upload runs, then the request is the same `POST <documentPath>/attachments` with `formData` and `throwOnUnknownOutcome: true`. | `/warehouse/stock/fg/condition/$slug` | frontend logic test |
| AC41 | BR25 | Given `W/features/purchase/po/use.po.ts` and `receipt/use.receipt.ts`, when read, then `forecastRmKeys` comes from `@/features/forecast/rm/rm.queries`. Given a fixture file with one `../../x` import (inside or outside its own feature), when the FA05 check runs, then it fails. A `./x` and a `../x` import pass. | - | gate test |
| AC42 | BR26 | Given the branch, when `rg "queryKey:\s*\[" apps/web/src/features --glob 'use.*.ts*'`, then no `useQuery` definition matches. A fixture hook with an inline `queryKey` fails the FA06 check. | - | gate test |
| AC43 | BR26, BR30 | Given the four resync-all status hooks and the four pickers, when each hook mounts, then it uses the key and the function of its factory, and a save in the sheet or master screen invalidates it (the key equals the root constant). | `/inventory/fg`, `/master/unit` | frontend logic tests |
| AC44 | BR27 | Given an RM import of 300 rows with 100 distinct categories, when the worker runs, then the number of category and unit lookups is the same as for 3 rows with 1 category (batched), and each row error is still reported with its row number. The same count test for the candidates unit list (3 units and 30 units) and for the supplier import chunk. | - | worker and service tests with a query counter |
| AC45 | BR29 | Given the branch, when `rg "SORT_KEYS = new Set" apps/api/src/modules`, then no match exists. Given `GET /api/app/master/unit?sortBy=nope`, then 400 `VALIDATION_ERROR`; with `sortBy=slug` then 200 sorted by slug. | `/master/unit` | route tests |
| AC46 | BR31, BR32 | Given each of the six rule texts and its checker, when QA compares them, then every statement of the text is enforced by the checker or is marked "review", and each changed checker has a fixture test that failed before the change. | - | QA white box; gate tests |
| AC47 | BR33 | Given a list route URL with a bad value and an unknown key (`?page=abc&foo=1`), when the route loads, then the page renders with `page` 1 and the other defaults, the valid keys stay, and no route error page shows. This holds for the issuance routes (FG and RM) too. | all list routes | frontend logic tests; QA black box |
| AC48 | BR33, BR32 | Given a fixture route file with `validateSearch: (search) => QueryXSchema.parse(search)`, when the FD04 check runs, then it fails. Given the branch, when `rg "validateSearch" apps/web/src/app` is read, then every value is the lenient helper or a function that calls it. | - | gate test |
| AC49 | BR34 | Given a fixture file with `new PrismaClient(...)` outside `src/config/prisma.ts`, when the arch gate runs, then it fails. Given the branch, then only `config/prisma.ts` has the call (two clients). | - | arch fixture test |
| AC50 | BR35, BR32 | Given a fixture direct `useMutation` hook named `useSaveThing`, when F002 runs, then it fails. Given a hook named `useFormThing` or `useAction`-prefixed, then it passes. Given a baseline entry whose hook was renamed, then F002 fails (stale). | - | gate test |
| AC51 | BR37 | Given the Rollout note, when the user reads it, then it holds the query `select slug from warehouses where slug in ('stock','item-stock')` for the production clone, and the development result (0 rows). | - | QA white box |
| AC52 | BR36 | Given the module docs of forecast, purchase, and qc and ADR 0029, when read, then each of the five lane E edges names its importer, its target, and its reason, and the S1 allow list has the same five entries. | - | QA white box; arch test |

### Abuse cases

The refactor touches permissions, stock routes, imports, and uploads. Each row becomes one test or one QA step.

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Access widening by key move | A role with only `warehouse:stock:read` (the tab key) calls `GET /api/app/warehouse/stock/fg`. | 403: the key `warehouse:stock:read` does not open the item stock screens. Only `warehouse:item-stock:fg:read` opens them. | S01 | route test (moved) | planned |
| AB2 | Route without `requirePerm` after a removal | The removal of the legacy `GET /:slug/stock` leaves a route or a fall-through to `/:slug` that answers without a key. | Each route in the table after the move has `requirePerm` or the S01 exception. `GET /warehouse/stock` and `GET /warehouse/stock/unknown` answer 404 or 403, never 200 without a key. | S01, S05 | route test; `check-conventions` | planned |
| AB3 | Slug shadowing | A Warehouse row with the slug `stock` exists. `GET /warehouse/stock` meets the static mount, not the Warehouse. | The static mount wins. The reserved list blocks a new Warehouse with that slug. The development database has no such row (BR37); the production-clone check is a Rollout note. | S05 | service test; data check | planned |
| AB4 | Scope bypass through the tab path | A user with `warehouse:stock:read` for Warehouse A requests `GET /warehouse/B/stock`. | 404 `NOT_FOUND` (same scope rule as before the move). | S05 | moved tab test | planned |
| AB5 | Old path as a bypass | A client calls `/api/app/warehouse/item-stock/...` hoping an old alias skips a new check. | 404. No alias exists. | S01 | route test (AC3) | planned |
| AB6 | Queue and idempotency break | A queued import job that exists at deploy time runs under a renamed module path. | The job runs: queue names and job names did not change. A repeated outlet-return upload with the same key still replays (hash namespace did not change). | S11, J03 | white box on strings (AC20) | planned |
| AB7 | Token on a removed endpoint | A client sends a valid token to the removed legacy endpoint `GET /warehouse/:slug/item-stock`. | 404. No data. | S01 | route test (AC7) | planned |
| AB8 | Sign-off check lost in the move (G1, G2) | After the sign-off code moves, a user without the approver key or with a revoked signature signs, approves a work order, or revokes. | 403 or the same domain error code as before (`SIGN_OFF_ERROR_CODE`, `RECOMMENDATION_ERROR_CODE`). Self-approval and the stage gates still refuse. The lock order of `lockUnits` stays. | S01, S11, D12 | existing sign-off tests (AC33) | planned |
| AB9 | Batching changes the partial-failure result (D09) | An import file has one bad row among many. After the loop is batched, the bad row must still be reported, and the good rows must still follow the old all-or-nothing or per-row rule of that import. | Same per-row error list and same commit rule as before. A batched lookup never hides a row error. | D09, S10 | worker tests (AC44) | planned |
| AB10 | Route guard lost in a route split (FA01) | A route file moves its logic into a feature component and drops `beforeLoad`. A user without the key opens the URL. | The route still has its `beforeLoad` guard (UX); the API answers 403 and is the authority. A frontend test fails when `beforeLoad` is missing on a protected route. | S01 | route tests (AC38) | planned |
| AB11 | Duplicate enqueue or lost purge after a queue or marker move (G6, G7) | The FG builder saves twice in a row, or the retention job runs after the marker helper moved. | The builder enqueues the same jobs as before. The retention job still purges markers older than 7 days and no other row. | J03, S11 | existing tests (AC35) | planned |

### Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user answers 2, 3, 5 (Clarifications); Problem and impact |
| C2 | Actors, permissions, scope | Clear | user answer 4 (keys unchanged); `tab.route.ts:23`; BR3, BR11 |
| C3 | Scope and non-goals | Clear | user answers 1, 5 and the addendum; Non-goals (part 1, and the "Not selected" list) |
| C4 | Rules and examples | Clear | BR1–BR38, AC1–AC52; each rule has an example, each rejecting rule has a negative one (AC3, AC6, AC7, AC22, AC28, AC32, AC39, AC41, AC42, AC48, AC49, AC50). All design questions are answered (Session 2026-12-08, Ready stop) |
| C5 | Data, lifecycle, delete strategy | Clear | No table or data change (BR12). The legacy tables `fg_stocks` and `rm_stocks` stay (only the dead tab code goes) |
| C6 | States and transitions | N/A | No status or transition changes. |
| C7 | UX flow and list mode | Clear | URLs change only; no screen layout changes (BR5, BR23). An old bookmark gives the not-found page (BR19, user Q1). A bad search value falls back to its default (BR33). List modes are unchanged (`docs/modules/warehouse/item-stock/ui.md`). The route splits (BR23) keep each page as it is (AC37) |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB11; Hono routing order (Practice) |
| C9 | Integrations and background work | Clear | The integration API does not use these paths (Practice). Queue and job names stay (BR12, AB6). The workers import by path (`worker.ts:14-15`). The supplier sheet queue and the recipe import marker purge move in G6 and G7 (AB11); the integration `purchase-order` service imports purchase coverage (G4, outside S1) |
| C10 | Non-functional, privacy, compliance | Clear | Audit (S02) unchanged: controllers keep `logActivity`. No limit, volume, or export change (BR18) |
| C11 | Impact on modules and the contract | Clear | Codebase findings (backend, contract, frontend, docs, tests, Postman; the seven A02 groups; the frontend, database, and rule-text groups) |
| C12 | Terminology | Clear | "item stock" stays the product term (`docs/product-context.md`); only the path name changes. Identifiers such as `ItemStockType` keep their names (ASSUMPTION A4) |
| C13 | Completion signal | Clear | AC1–AC46 and both gates |

### Clarifications

#### Session 2026-12-08

The orchestrator ran the question rounds with the user (Mikael). The answers below come from `/tmp/sop-audit/p0-decisions.md`, in the order given.

- Q: What is the scope of this branch? → A: "Slice 1 (T1–T3, CODE review r3 APPROVED at 96e930793; plan docs/plans/2026-12-08-sop-gate-gaps.md) stays." (U-1)
- Q: Where do the `shared/` folders go? → A: "BE `shared/` folders move to their owner module or sub-module as `.service.ts` / `.utils.ts`; no new `shared/` or `internal/` folder. Gate N1 refuses a `shared/` folder (and a new `internal/` folder) under src/modules." The approved map is below. (U-2)
- Q: Where does the module `warehouse/item-stock` go? → A: "Module `warehouse/item-stock` moves to `warehouse/stock`: BE folder, FE feature folder and routes, @erp/shared folder; API URLs `/api/app/warehouse/item-stock/...` → `/api/app/warehouse/stock/...`; FE routes `/warehouse/item-stock/...` → `/warehouse/stock/...`; the Detail Gudang tab endpoint `GET /warehouse/:slug/item-stock` → `/warehouse/:slug/stock`. The content of `item-stock/stock/` (list, summary, adjust, card) goes to the module root. FE `features/warehouse/item-stock/shared/` helpers go to the root of the new `features/warehouse/stock/` (disposal-only helpers into disposal). The legacy dead parts are removed to free the name: BE `warehouse/stock/` module (only endpoint GET /warehouse/:slug/stock, read fg_stocks/rm_stocks) and FE `features/warehouse/stock/` (never rendered; imported only by its tests)." (U-3)
- Q: What happens to the permission keys? → A: First "Rename + migrasi role". Then, in the same session, "sementara lanjut saja; RBAC tech debt" (the user: "RBAC juga akan menjadi tech debt ketika semua module sudah dibangun dengan baik"). Final: "Permission keys do NOT change: `warehouse:item-stock:*`, `outlet:item-stock:*`, `warehouse:stock:read` (tab) stay." The user confirmed it. (U-4)
- Q: What is the scope of the legacy FG and RM move to items (S4, S8, S10, S11, S12)? → A: First "Semua (S4+S8+S10+S11+S12)". Then "Semua di branch ini, bertahap". Then withdrawn: "jangan, cukup lempar ke dokumen saja kalau kita harus memindahkan FG/RM legacy ke items, sekarang fokus refactory architecture dan codebase". Final: "Legacy FG/RM → items (S8, S3b, S4, S9, S5, S10, S11, S12) is NOT done now: only recorded in docs/modules/item/slices-todo.md. Outlet `/outlet/item-stock` → `/outlet/stock` and removal of legacy outlet stock belong to S10 (integration outlet-stock to S11). The slice order and Decision 2026-12-07 item 7 stay." (U-5)
- Q: Which FE target folder? → A: First `features/warehouse/stock`. The path was rejected while it held the legacy feature. The module move (answer 3) resolved it.
- Q: Who writes the docs, who reviews? → A: Doc author claude:sonnet-5.5. Roster: pipeline through Orca; doc reviewer codex:gpt-6-luna high; executors all claude:sonnet-5.5; code reviewer codex:gpt-6-luna medium (cli, read-only); review cap 5; finish with a push and a draft PR to `staging`; GitHub tracking no; positions SA, ARC, BE, FE, QA = Mikael Aditya N (team mode).
- Q: Does the scope stay on items and stock? → A (addendum, user, 2026-12-08, later): "not only items — every module that misses the SOP architecture and code rules". The "rule versus code" decision of the audit ("decide per rule later") is made: the groups below are fixed in code on this branch, and six rule texts and their checkers are cleaned up.
- Q: Which groups are selected? → A: (1) "BE A02: the 30 cross-feature imports … Needs a design per group (A08 forbids business code in src/lib) … Goal: s1-baseline.ts empty"; (2) "FE FA01/FA02/FA05/FA06" (business logic in route files, `apiFetch` outside services, `../../` imports, inline `queryKey`/`queryFn`); (3) "DB D09 + D05 (no migration)"; (4) rule text cleanup "G06 text vs checker R012; FD04 two readings (QueryXSchema.parse vs 'every known key, undefined when invalid', L324); FD10 direct useMutation hook naming vs F002; A06 advisoryLockPrisma exception; BSEC005 row says 'worker' (now also processors); A01 folder rule (no shared/ folders; internal/ only with a recorded decision) and FE layout equivalent", which "needs a cross-family DESIGN review and a new session after the skill commit, L013".
- Q: Which groups stay out? → A: "Not selected (stay Deferred as debt): J03/J04/J06, E04/E05/H05/C01/C04, G06/G07/G09/G14 code sweeps, FD05/FD10/FT05/FT08 sweeps, FT02/FD01/FU07, FF01/FF06/FF08/FD08/FU01/FA10, migrations D02/D13/G12, S11 disposal, test gaps T02/T07/T08/T04/T05." They are non-goals above.
- Note (A01 line of the addendum): "internal/ only with a recorded decision" is a rule for later folders. The user's answer 2 already says "no new `shared/` or `internal/` folder"; the existing 10 `internal/` folders are not moved in part 1.
- Ready stop, round A (user, 2026-12-08), applied to BR21, BR22, BR25, BR33, BR34, BR35, BR36:
  - Q: QA0 — which rule shape decides where shared domain code lives? → A: option 1, two lanes. Lane L lifts small closures to `src/lib/` or `src/queues/` (G4 coverage trio, G5, G6, G7). Lane E declares provider edges (G1, G2, G3, G4 `reject-followup`). The S1 baseline is empty and an explicit allow list holds the decided edges. A08 text says "imports no module".
  - Q: QF1 — what is a "feature folder" in FA05? → A: option 1. Ban every `../../` and deeper. Only `./` and `../` stay. Rewrite the rest to `@/`.
  - Q: QR2 — FD04 two readings? → A: option 1. `validateSearch` is lenient for every route: it returns every known key and `undefined`/the default when a value is invalid. Remove the `QueryXSchema.parse(search)` sentence.
  - Q: QR4 — A06 and `advisoryLockPrisma`? → A: option 1. The A06 text allows `advisoryLockPrisma` in `src/config/prisma.ts`. An arch test fails when `new PrismaClient` appears elsewhere.
- Ready stop, round B (user, 2026-12-08):
  - Q: QR2 follow-up — which routes change? → A: every list route now. One shared lenient helper serves every `validateSearch`. A gate checks that no `validateSearch` calls `.parse(search)`.
  - Q: Q2 — the slug `stock`? → A: reserve `stock` and keep `item-stock`. Orchestrator read-only check on the development database `flamboyan` (10 warehouses), 2026-12-08: 0 rows with slug `stock`, 0 rows with slug `item-stock`. The production-clone check is a Rollout note for the user (the user owns deploys).
  - Q: Q4 — a client outside this repository? → A: no client outside this repository calls `/api/app/warehouse/item-stock`. The Postman collection of this repository is updated.
  - Q: the legacy contract folder `@erp/shared` `warehouse/stock/` (former ASSUMPTION A3)? → A: removed with its users, as written in the discovery.
  - Q: Q1, Q3, QA1–QA7, QF2, QD1, QD2, QR1, QR3, QR5, QR6? → A: the recommended default of each (option 1). Q1: old URLs give 404 and the app not-found page, no redirect. Q3: doc folder names stay; path text updates. QA1–QA7: the lane of QA0 per group. QF2: literal keys count. QD1: slug probes are not N+1. QD2: batch the unit loops. QR1: G06 text follows R012. QR3: F002 checks direct hooks (baseline of nine). QR5: BSEC005 row says "worker or processor". QR6: A01 and the frontend layout row ban `shared/`; the five lane E edges are the recorded decision for `internal/`.

Approved placement map (U-2, verbatim):

| Now | Used by | Target |
|---|---|---|
| item/shared/item.shared.ts (681 lines) | fg, rm, import, issuance/import | item/item.service.ts |
| item/shared/item-supplier.shared.ts | fg, rm, import | item/item-supplier.service.ts; supplierAccess takes the request user, not the hono Context (A04) |
| item/shared/item-log, item-others, item-status, item-trash, item-report | fg, rm (+issuance/import for report) | item/item-<topic>.service.ts |
| item/shared/item-recipe-usage | import, item.shared | item/item-recipe-usage.service.ts |
| item/shared/item-plan-purchase | fg only | item/fg/ (fg.service.ts or fg-plan-purchase.service.ts) |
| inventory/shared/fg-group, pair-rm, prodev-member | inventory/fg and its children | inventory/fg/ |
| inventory/shared/rm-write, supplier-resolve, rm-trash | inventory/rm, fg/builder | inventory/rm/ |
| inventory/shared/pair-invariant | fg and rm | inventory/inventory-pair.service.ts |
| inventory/shared/write-body-limit | rm and builder routes | inventory/rm/rm-write-body-limit.utils.ts |
| warehouse/item-stock/shared/document-attachment | condition, disposal, outlet-return | root of the stock module (…-attachment.service.ts) |
| warehouse/item-stock/shared/document-date | condition, disposal, outlet, outlet-sales | root of the stock module (…-date.utils.ts) |

Questions asked at the Ready stop (all answered 2026-12-08; see the answers in Session 2026-12-08; the options are kept as the record):

- Q1 — Bookmarks: an old frontend URL `/warehouse/item-stock/*` (and an old API path) after the move. Options: (1) 404 and the app not-found page, no redirect (recommended default; `origin/main` has no `item-stock` path, so only staging users hold bookmarks); (2) a temporary redirect route per old URL (needs 17 redirect files that the router must keep; cost with no production user); (3) redirect for the two sidebar entry URLs only (`/warehouse/item-stock/fg`, `/rm`). Source: `git ls-tree origin/main` (0 paths), W3C "Cool URIs" (general practice). [Likely]
- Q2 — Slug `stock`: a Warehouse row with the slug `stock` would be shadowed by `/warehouse/stock`. Default: add `stock` to the reserved set, keep `item-stock`, and check the development and production-clone `warehouses.slug` read-only before design. The development check did not run here (the `.env` URL uses a `schema` parameter that `psql` refuses). [Guessing] that no row has this slug.
- Q3 — Docs folders `docs/modules/warehouse/item-stock/` and `item-stock-live/`: keep the folder names and update their path text (default), or rename the folders. Source: 117 approved review files link the old names (`AGENTS.md` → Writing standard). [Likely]
- Q4 — The satellite DRP app and the Postman collection are outside the code that this repository tests. Default: the DRP app does not call `/api/app/warehouse/item-stock` (it uses the integration API). The user confirms or names a client. [Guessing]

Design questions of the addendum (asked at the Ready stop and answered 2026-12-08; the options are kept as the record).

Evidence for all A02 questions: the size of what a lift to `src/lib/` would drag. Script `/tmp/stock-refactor/closure.py` follows relative imports inside `src/modules` from each helper (files, lines, top-level features reached):

| Group | Closure |
|---|---|
| G1 sign-off gate | 29 files, 4,123 lines, `forecast` and `purchase` (it reaches `rm-planning.scope.shared.ts`, 468 lines, with anchor groups, BOM, buffer, and safety scope) |
| G2 work-order helper | 33 files, 4,456 lines, `forecast` and `purchase` |
| G3 QC arrival | 8 files, 1,245 lines, `qc` and `purchase` |
| G4 coverage trio (`purchase.coverage.{shared,utils}`, `purchase-document-number.shared`) | 3 files, 382 lines, `purchase` only |
| G4 `reject-followup.shared` | 5 files, 1,438 lines (it imports `purchase-order.shared.ts`, 912 lines) |
| G5 exchange rate | 3 files, 205 lines, `master` only |
| G6 supplier sheet queue | 2 files, 93 lines, `suppliers` only |
| G7 import marker | 1 file, 32 lines, `production` only |

- QA0 — A02 and A08 (all groups): which rule shape decides where shared domain code lives?
  Why it matters: A02 says "share through `src/lib/`" and A08 says `src/lib/` is business-agnostic. A domain helper cannot satisfy both. The answer sets the lane of every group below.
  1. (recommended) Two lanes. Lane L: lift to `src/lib/` (or `src/queues/`) when the closure stays inside one module and is small: G4 coverage trio, G5, G6, G7. A08 text then says "imports no module" (what B1 checks). Lane E: a declared provider edge for the rest (G1, G2, G3, G4 `reject-followup`): S1 keeps an explicit allow list of edges, each with a reason and a doc link; the baseline file is empty. Evidence: `lib/stock-ledger.ts`, `lib/item-stock-ledger.ts`, `lib/recipe-usage.ts`, `lib/recipe-write.ts`, and `lib/planning/` already hold domain code that imports no module, and gate B1 passes (`dependencies.arch.test.ts:5-6`); the closure table shows G1 to G3 cannot lift. [Likely]
  2. Lift every group to `src/lib/`. Drags 4,123 and 4,456 lines of forecast planning and purchase code into `lib` and bends A08 far. Cost: very large; risk of a second business layer in `lib`.
  3. Merge each shared domain into one top-level feature (move the consumers). Largest change: prodev and purchase candidates move into forecast, or the reverse.
  4. Keep the 30 entries as recorded exceptions in `s1-baseline.ts`. This contradicts the goal "s1-baseline.ts empty".
- QA1 — G1 sign-off gate (17 hits; prodev 9, purchase 8): how does prodev and purchase reach the forecast sign-off code?
  Why it matters: 17 of the 30 hits.
  1. (recommended) Declared provider edges `prodev → forecast/internal/sign-off` and `purchase → forecast/internal/sign-off`, recorded in `docs/modules/forecast/wo-signature/` (the baseline reason already cites "by design", `s1-baseline.ts` row 5). The code does not move. Evidence: closure 29 files, 4,123 lines. [Likely]
  2. Lift the five files to `src/lib/work-order-sign-off/`. Drags `rm-planning.scope.shared.ts` and its readers into `lib` (they import module code, so B1 fails unless all 29 files move).
  3. Move the prodev recommendation, sign-off, and work-order services into forecast (merge). 9 import sites, and prodev loses its own module.
  4. Keep as baseline entries (contradicts the goal).
- QA2 — G2 work-order helper (1 hit, `candidates.service.ts:28`): how does PO candidates reach `rm-work-order.shared`?
  Why it matters: it calls `approveWorkOrderWithClient` and `deleteCorrectionWithClient` inside its own transaction, so the call cannot split.
  1. (recommended) Declared provider edge `purchase → forecast/rm/internal/rm-work-order`, in the same record as QA1. Evidence: closure 33 files, 4,456 lines; the helper also serves `forecast/discontinue` (`material.service.ts:12`, `discontinue.read.shared.ts:4`). [Likely]
  2. Lift to `src/lib/` (as QA1 option 2).
  3. Baseline entry (contradicts the goal).
- QA3 — G3 QC arrival helpers (4 hits, `purchase/tracking`): how does purchase tracking create the arrival incoming?
  Why it matters: it writes QC rows from a purchase service, and G4 imports the other way (a cycle `purchase` ↔ `qc`).
  1. (recommended) Declared provider edge `purchase/tracking → qc/incoming/internal`, after QA4 option 1 removes the reverse `qc → purchase coverage` edge, so the dependency is one-way. Evidence: closure 8 files, 1,245 lines (imports `qc.shared`); `tracking.service.ts:17,26,27`. [Likely]
  2. Lift to `src/lib/` (drags `qc.shared`, `incoming.schema`, and purchase coverage).
  3. Move the arrival create into a QC route that purchase tracking calls through the controller. The create must stay in one transaction with tracking state, so this splits a transaction (D12). Not advised.
  4. Baseline entry (contradicts the goal).
- QA4 — G4 purchase coverage and reject follow-up (5 hits: qc 4, forecast 1): where does the shared coverage code live?
  Why it matters: 7 consumers across `purchase`, `qc`, `forecast`, and the integration `purchase-order` service (not counted by S1).
  1. (recommended) Lane L for the coverage trio: lift `purchase.coverage.shared.ts`, `purchase.coverage.utils.ts`, and `purchase-document-number.shared.ts` to `src/lib/purchase-coverage/`. Lane E for `reject-followup.shared.ts` (imports `purchase-order.shared.ts`, 912 lines): declared edge `qc/incoming → purchase/internal/reject-followup`. Evidence: closure 3 files, 382 lines (imports `lib/errors` and `@prisma/client` only) versus 5 files, 1,438 lines. [Likely]
  2. Lift all four files (drags `purchase-order.shared.ts` and the mapper, 1,438 lines).
  3. Declared edges for all (keeps the cycle with QA3 option 1).
  4. Baseline entries (contradicts the goal).
- QA5 — G5 exchange rate (1 hit, `inventory/rm/rm.controller.ts:7`): how does the RM controller read the latest rate?
  Why it matters: the helper is a 79-line read; `purchase-order.shared.ts:832` already copies its 26-hour limit.
  1. (recommended) Lane L: lift `getLatest` and the rate types to `src/lib/exchange-rate.ts`; `master/exchange-rate` keeps `refresh` and imports the lib; the RM controller and `queues/exchange-rate.processor.ts` import the lib; the purchase copy of the limit uses the lib constant. Evidence: closure 3 files, 205 lines, `master` only. [Likely]
  2. The RM module reads `exchangeRateHistory` with its own query. Duplicates the read and the stale rule.
  3. Declared edge `inventory → master/exchange-rate`.
- QA6 — G6 supplier sheet queue (1 hit, `inventory/fg/builder/builder.service.ts:17`): where does the builder enqueue the supplier sheet sync?
  Why it matters: the FG sheet queue already sits in `src/queues/`.
  1. (recommended) Lane L: move `enqueueSupplierSheetSync` (and the queue getter) to `src/queues/supplier-sheet.queue.ts` with its own payload type. Evidence: exact precedent `queues/fg-sheet.queue.ts:7-9`, used by `inventory/fg/builder/builder.service.ts:18` and `prodev/projection/projection.service.ts:10`; closure 2 files, 93 lines. [Likely]
  2. The builder stops enqueuing the supplier sync and the supplier module syncs on its own change. Changes behavior (BR30).
  3. Declared edge `inventory/fg/builder → suppliers/sheet`.
- QA7 — G7 recipe import marker (1 hit, `item/retention/item-retention.worker.ts:10`): where does the daily purge of old markers live?
  Why it matters: the item retention job purges rows of the `production` recipe import.
  1. (recommended) Lane L: lift `import-marker.service.ts` to `src/lib/recipe-import-marker.ts`. Evidence: `lib/recipe-usage.ts` and `lib/recipe-write.ts` already hold recipe domain code; closure 1 file, 32 lines. [Likely]
  2. Move the purge into a production-owned repeatable job (a new job and registration: J01–J03 and `queue.arch`; more code).
  3. Declared edge `item → production/recipe/import`.
- QF1 — FA05: what is a "feature folder" in "No `../../` across feature folders"?
  Why it matters: the count changes from 3 to 412 imports.
  1. (recommended) Ban `../../` (and deeper); allow `./` and `../`. Evidence: the rule text names `../../`; script: 412 such imports in 215 files under `W/features` (the addendum states 258 in 137 files; I could not reproduce it); 3 of them leave the top-level module. A regex gate is simple. Cost: a mechanical rewrite to `@/` in 215 files. [Likely]
  2. The feature folder is the top-level module `features/<module>/`: only 3 imports change (`use.po.ts:30`, `use.receipt.ts:9`, and the `?raw` JSON import). Cheapest; leaves 366 cross-sub-feature relative imports.
  3. The feature folder is the sub-feature folder: 366 imports in 200 files to rewrite.
- QF2 — FA06: do literal keys in `invalidateQueries`, `refetchQueries`, and `setQueryData` count as "queryKey outside the factory"?
  Why it matters: 46 such lines in 21 files (56 literal-key lines in 30 `use.*` files in all).
  1. (recommended) Yes: the definitions (unit hook, four sheet hooks, four pickers, RM category hook) move to factories now; the literal invalidation keys use the root constants of the factories (the slice 1 FD05 fix used this form, for example `ITEM_STOCK_QUERY_ROOT`). The gate flags a string literal in `queryKey`. Evidence: `W/features/user/use.user.ts:41,64,79,80` use literal keys today. [Likely]
  2. No: only `useQuery` and `queryOptions` definitions count. Invalidation keys stay literal (the dead-key bug of FD05 can come back).
- QD1 — D09: do the slug and code probe loops (`outlet.service.ts:50,64`, `warehouse.service.ts:199`, `rm-write.shared.ts:21`, `charge-category.service.ts:59`) count as "a query inside a loop over rows"?
  Why it matters: five places; the loop runs over attempts, not rows.
  1. (recommended) No. Change the D09 text: "a loop over rows" excludes a bounded probe for a free slug; a bulk writer still batches (`generateUniqueFGSlugs` is the example). A write race is still handled by P2002, as today. Evidence: D09 text says "over rows" and names bulk writers (`rules.md:120`).
  2. Yes: replace each probe with one `findMany` of `slug startsWith base` and pick the next free suffix in memory (more code, same race rule).
  3. Record the five as exceptions in the rule text.
- QD2 — D09: do the unit loops of `candidates.units.shared.ts:63,82,91` and `recommendation-stage.shared.ts:118` need a batched query?
  Why it matters: they loop over distinct sign-off units, not rows; the count of units per request is bounded by the list page.
  1. (recommended) Batch: one query per kind for all units (`in` lists), because the same loop shape ships in two files and the page size is up to the list `take`. Evidence: `distinct` map at `candidates.units.shared.ts:63`; D09 text. [Guessing] on the real size of `distinct` (not measured).
  2. Keep, document the bound (units per page) in the rule text and in a test that proves the bound.
- QR1 — G06 versus R012. Current G06: "MUST NOT leave a floating promise. `await` it, or write `void` with a comment when the callee catches its own errors". R012 reads no comment; it proves the callee catches (`r012-void-best-effort.ts:181`) or `.catch(h)` follows.
  1. (recommended) Change the text to the checker: "write `void` only when the callee catches its own errors (`runBestEffort`) or a `.catch(h)` follows; R012 checks it. A comment is optional." [Likely]
  2. Change R012 to require a comment too (extra gate, little value).
  3. Keep both; the text wins in review only.
- QR2 — FD04. Current text holds two statements: `validateSearch: (search) => QueryXSchema.parse(search)` and "Return every known key from `validateSearch`, `undefined` when invalid" (L324; `rules.md:77`). The slice 1 plan says strict `parse` shows the route error page for an unknown URL key.
  1. (recommended) Keep the second statement as the rule (a parent route merges the raw search, L324). `validateSearch` uses a non-throwing parser that returns every known key and `undefined` when a value is invalid. Remove the `QueryXSchema.parse(search)` sentence. [Guessing]: L324 is later than L254, and the user did not rule on the FG and RM issuance routes.
  2. Keep strict `parse` for leaf list routes; use the lenient form only for routes that a child merges. State the split in the text.
  3. Keep strict `parse` everywhere and delete the second statement.
- QR3 — FD10 versus F002. Current: "A hook that calls `useMutation` is named `useForm*` or `useAction*`". F002 (`f002-mutation-hook-naming.ts`) follows local `use*Mutation` wrappers and keeps a baseline of 22 QC hooks (`f002-baseline.ts:1-5`). The nine direct hooks with other names are not checked.
  1. (recommended) Extend F002 to direct `useMutation` hooks with a baseline of the nine (rename is a non-goal; the baseline only shrinks); state "directly or through a local `use*Mutation` wrapper" in the FD10 text. [Likely]
  2. Change the FD10 text to "wrappers only" (the rule gets weaker).
  3. Keep both as they are.
- QR4 — A06. Current: "singletons only in `src/config/` … no second `PrismaClient`". `apps/api/src/config/prisma.ts:12` creates `advisoryLockPrisma` (own pool, max 5), used by `po.service.ts:1602` and `candidates.service.ts:436`.
  1. (recommended) Change the text: "one `PrismaClient` for data and one named `advisoryLockPrisma` for advisory-lock transactions, both created in `src/config/prisma.ts`"; add an arch test that `new PrismaClient` appears only in that file. [Guessing] on the reason (a separate pool keeps long lock holders from taking the main pool); the user or ARC confirms.
  2. Remove the second client and use `prisma.$transaction`. Risk: pool starvation under lock waits. Needs a load check.
  3. Keep the text; list the exception in the review checklist only.
- QR5 — BSEC005. Current row: "BSEC005 worker does not validate `job.data`" (`rules.md:49`). The checker reads `*.worker.ts` and `*.processor.ts` (`scripts/check-security-quality.ts:139`).
  1. (recommended) Rename the row: "worker or processor does not validate `job.data`". [Certain] that the checker reads both (slice 1 T1).
  2. Add a second row for processors.
- QR6 — A01 and the frontend layout rule. Current A01 names no folder rule. Today: 4 `shared/` and 10 `internal/` folders.
  1. (recommended) A01 gains: "No `shared/` folder under `src/modules`. Shared code goes to its owner as `<topic>.service.ts` or `<topic>.utils.ts`. A new `internal/` folder needs a recorded decision in the module docs." A matching frontend row: "No `shared/` folder under `src/features`; helpers live at the root of the feature or in the one sub-feature that uses them." Gate N1 enforces both (BR13, BR14). The answers QA1–QA7 are the recorded decision for the `internal/` folders of forecast, purchase, and qc that keep provider edges. [Likely]
  2. Ban `internal/` completely and move the 10 existing folders (a later, larger refactor).
  3. Allow `shared/` when two sub-modules use it (contradicts the user's answer 2).

ASSUMPTION rows (the user answered every design question at the Ready stop, 2026-12-08, so the rows A1, A2, A3, A5, and A9–A12 are removed; their answers are in Session 2026-12-08. The rows below stay; the start bundle shows them):

- A4: ASSUMPTION: identifiers keep their names: schema, DTO, enum, component, hook, and test names that contain `ItemStock` or `item-stock-` as a word, query-key roots `warehouse.item-stock*`, DataTable ids, Redis keys and rate-limit namespaces, queue and job names, the hash namespace, and the S3 key prefix. Reason: they are not paths, and stored data or in-flight jobs use some of them (BR12).
- A6: ASSUMPTION: the archive of `docs/reviews/` and `docs/plans/` files that name the old path is not edited (approved history).
- A7: ASSUMPTION: the permission keys `warehouse:item-stock:*` and the labels "Stok Finish Goods" and "Stok Raw Material" stay (U-4); the menu labels do not change.
- A8: ASSUMPTION: the sub-folder named `stock/` inside the moved module (the list, summary, adjust, card code) goes to the module root as the user said. The design decides each file name at the root, and the backend schema file re-exports the shared contract as before.
- A13: ASSUMPTION: the integration `purchase-order` service imports of purchase coverage (`apps/api/src/modules/integration/purchase-order/purchase-order.service.ts:9-10`) follow the lift of QA4 (they import `src/lib/purchase-coverage/`). S1 does not read `modules/integration`, so no gate changes there.
- A14: ASSUMPTION: the lenient search helper is the existing `parseListSearch` of `apps/web/src/lib/list-search.ts` (ADR 0026 §4), widened with the `textKeys` and `defaults` options of `parseSearchFieldByField` (`apps/web/src/lib/search-params.ts`), which then goes away. The helper stays in the frontend: it changes no wire schema, so it is not a contract task. The design phase fixes this (see the design note in the plan).
- A15: ASSUMPTION: the count "412 imports in 215 files" of BR25 is the work size, not a rule. The addendum figure (258 in 137) is replaced by the script result.

### Ready

Ready: 2026-12-08, user (Mikael Aditya N). The Definition of Ready holds (`feature-discovery` step 7): every category of Coverage is Clear or N/A, every BR has an AC, every question is answered or an ASSUMPTION row (A4, A6, A7, A8, A13, A14, A15). Summary at the stop: 38 rules (BR1–BR38), 52 examples (AC1–AC52), 11 abuse cases (AB1–AB11), 7 ASSUMPTION rows.

SA hand-off note (team mode; no screen changes except routes, so no `ui.md` requirements part):
- SA executor: claude:sonnet-5.5 (doc author).
- Self-review (part A): every user answer of Session 2026-12-08 is in a BR or an AC; no business rule or term is invented; each AC is a test or a QA black-box step; no screen is new (routes and a lenient search fallback only).
- Open questions for `ARC`: (1) the file names at the new module root (A8); (2) the exact shape of the S1 allow list entry (importer prefix, target prefix, reason, doc link); (3) the nine direct hooks that F002 baselines (the checker lists them); (4) the Rollout note text for the production-clone slug check; (5) whether `parseListSearch` widening (A14) breaks the nine users of `parseSearchFieldByField`.
- Next: `ARC`.
