# Plan: Stock module refactor (item stock becomes `warehouse/stock`)

Date: 2026-12-08 · Branch: `bugfix/sop-gate-gaps` (continues slice 1, [plan](2026-12-08-sop-gate-gaps.md)) · Tier: Full · Job: refactor on a bugfix branch (user decision) · Position: SA
Modules: `warehouse` (item stock, legacy stock tab), `item`, `inventory` (the `shared/` moves), `outlet` (imports only)

`feature-plan` fills the rest of this file later. Discovery writes requirements only: no table, endpoint design, or screen layout beyond the paths the user chose.

## Discovery

### Problem and impact

- Problem: the module `warehouse/item-stock` carries the name of the old stock. The old stock keeps `warehouse/stock` (backend module and frontend feature) and the contract folder `warehouse/stock` in `@erp/shared`. The user wants the item stock to own the name `stock`. Four folders named `shared/` also break the module layout (`.service.ts` and `.utils.ts` are the approved suffixes).
- Who: developers and agents who read and change the code. Users of the screens see only changed URLs.
- Outcome: the item stock module lives at `warehouse/stock` in the backend, the contract, and the frontend. The legacy stock tab code is gone. No folder named `shared/` remains under `apps/api/src/modules` or `apps/web/src/features`.
- Success signal: every acceptance row below passes. Behavior, wire bodies, and permission keys do not change. The gates `backend-verify` and `frontend-verify` are green.
- Affected modules and data: see Codebase findings. No table, column, or migration changes.
- Non-goals:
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
| BR10 | The legacy contract folder `@erp/shared` `warehouse/stock/` and its users (two `list-search` and `list-take` test lines, the schema test) are removed, so the new folder can use the name. | F; derived from U-3 (name must be free) — see ASSUMPTION A3 | package layout |
| BR11 | No permission key changes: `warehouse:item-stock:*`, `outlet:item-stock:*`, and `warehouse:stock:read` stay. No route gains or loses a `requirePerm`. | U-4 | `requirePerm` on each route |
| BR12 | The refactor changes no table, column, enum, migration, queue name, Redis key, rate-limit namespace, S3 key prefix, or stored string. | U-3 (only paths); F (stored identifiers) | review |
| BR13 | No folder named `shared/` exists under `apps/api/src/modules` or `apps/web/src/features`. Each `shared/` file moves to its owner as `.service.ts` or `.utils.ts` per the placement map. | U-2 | folder layout, gate N1 |
| BR14 | Gate N1 refuses a `shared/` folder, and a new `internal/` folder, under `src/modules`. The existing `internal/` folders stay. | U-2 | arch test |
| BR15 | `supplierAccess` takes the request user, not the Hono `Context` (rule A04). | U-2 (map row `item-supplier.shared.ts`) | service signature |
| BR16 | After the move, the slug `stock` is a reserved Warehouse slug beside `/warehouse/stock`. The reserved list keeps `item-stock`. | F (`warehouse.service.ts:193`); see ASSUMPTION A2 | `RESERVED_WAREHOUSE_SLUGS` |
| BR17 | The Postman collection, `ERROR_HANDLING.md`, the PRD row, and the module docs show the new paths. The doc folders keep their names (see ASSUMPTION A5). | module-documentation rule; F | docs |
| BR18 | The behavior is the same before and after. Every moved test keeps its assertion. Only an import path, a URL string, or a file path changes. | U-3 | test run |
| BR19 | An old item stock URL gives the standard not-found result: `404` for an old API path, and the app not-found page for an old frontend path. No redirect exists. | ASSUMPTION A1 (open question Q1) | route table |
| BR20 | The generated `routeTree.gen.ts` is regenerated and committed in the same commit as the route move. | F (`frontend-verify` step 5) | commit |

### Acceptance criteria

QA scope: black box AC1–AC20; white box BR1–BR20; the QA report is `docs/qa/2026-12-08-stock-module-refactor.md` (team mode, `docs/team.md` → QA).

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

### Abuse cases

The refactor touches permissions, stock routes, imports, and uploads. Each row becomes one test or one QA step.

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Access widening by key move | A role with only `warehouse:stock:read` (the tab key) calls `GET /api/app/warehouse/stock/fg`. | 403: the key `warehouse:stock:read` does not open the item stock screens. Only `warehouse:item-stock:fg:read` opens them. | S01 | route test (moved) | planned |
| AB2 | Route without `requirePerm` after a removal | The removal of the legacy `GET /:slug/stock` leaves a route or a fall-through to `/:slug` that answers without a key. | Each route in the table after the move has `requirePerm` or the S01 exception. `GET /warehouse/stock` and `GET /warehouse/stock/unknown` answer 404 or 403, never 200 without a key. | S01, S05 | route test; `check-conventions` | planned |
| AB3 | Slug shadowing | A Warehouse row with the slug `stock` exists. `GET /warehouse/stock` meets the static mount, not the Warehouse. | The static mount wins. The reserved list blocks a new Warehouse with that slug. The migration check of existing rows is open (ASSUMPTION A2). | S05 | service test; data check | planned |
| AB4 | Scope bypass through the tab path | A user with `warehouse:stock:read` for Warehouse A requests `GET /warehouse/B/stock`. | 404 `NOT_FOUND` (same scope rule as before the move). | S05 | moved tab test | planned |
| AB5 | Old path as a bypass | A client calls `/api/app/warehouse/item-stock/...` hoping an old alias skips a new check. | 404. No alias exists. | S01 | route test (AC3) | planned |
| AB6 | Queue and idempotency break | A queued import job that exists at deploy time runs under a renamed module path. | The job runs: queue names and job names did not change. A repeated outlet-return upload with the same key still replays (hash namespace did not change). | S11, J03 | white box on strings (AC20) | planned |
| AB7 | Token on a removed endpoint | A client sends a valid token to the removed legacy endpoint `GET /warehouse/:slug/item-stock`. | 404. No data. | S01 | route test (AC7) | planned |

### Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user answers 2, 3, 5 (Clarifications); Problem and impact |
| C2 | Actors, permissions, scope | Clear | user answer 4 (keys unchanged); `tab.route.ts:23`; BR3, BR11 |
| C3 | Scope and non-goals | Clear | user answers 1, 5; Non-goals |
| C4 | Rules and examples | Clear | BR1–BR20, AC1–AC30; each rule has an example, each rejecting rule has a negative one (AC3, AC6, AC7, AC22, AC28) |
| C5 | Data, lifecycle, delete strategy | Clear | No table or data change (BR12). The legacy tables `fg_stocks` and `rm_stocks` stay (only the dead tab code goes) |
| C6 | States and transitions | N/A | No status or transition changes. |
| C7 | UX flow and list mode | Partial | URLs change only; no screen layout changes (BR5). The old bookmark result is open (Q1). List modes are unchanged (`docs/modules/warehouse/item-stock/ui.md`) |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB7; Hono routing order (Practice) |
| C9 | Integrations and background work | Clear | The integration API does not use these paths (Practice). Queue and job names stay (BR12, AB6). The workers import by path (`worker.ts:14-15`) |
| C10 | Non-functional, privacy, compliance | Clear | Audit (S02) unchanged: controllers keep `logActivity`. No limit, volume, or export change (BR18) |
| C11 | Impact on modules and the contract | Clear | Codebase findings (backend, contract, frontend, docs, tests, Postman) |
| C12 | Terminology | Clear | "item stock" stays the product term (`docs/product-context.md`); only the path name changes. Identifiers such as `ItemStockType` keep their names (ASSUMPTION A4) |
| C13 | Completion signal | Clear | AC1–AC30 and both gates |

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

Open questions for the Ready stop (each has a default; the default applies if the user says "cukup"):

- Q1 — Bookmarks: an old frontend URL `/warehouse/item-stock/*` (and an old API path) after the move. Options: (1) 404 and the app not-found page, no redirect (recommended default; `origin/main` has no `item-stock` path, so only staging users hold bookmarks); (2) a temporary redirect route per old URL (needs 17 redirect files that the router must keep; cost with no production user); (3) redirect for the two sidebar entry URLs only (`/warehouse/item-stock/fg`, `/rm`). Source: `git ls-tree origin/main` (0 paths), W3C "Cool URIs" (general practice). [Likely]
- Q2 — Slug `stock`: a Warehouse row with the slug `stock` would be shadowed by `/warehouse/stock`. Default: add `stock` to the reserved set, keep `item-stock`, and check the development and production-clone `warehouses.slug` read-only before design. The development check did not run here (the `.env` URL uses a `schema` parameter that `psql` refuses). [Guessing] that no row has this slug.
- Q3 — Docs folders `docs/modules/warehouse/item-stock/` and `item-stock-live/`: keep the folder names and update their path text (default), or rename the folders. Source: 117 approved review files link the old names (`AGENTS.md` → Writing standard). [Likely]
- Q4 — The satellite DRP app and the Postman collection are outside the code that this repository tests. Default: the DRP app does not call `/api/app/warehouse/item-stock` (it uses the integration API). The user confirms or names a client. [Guessing]

ASSUMPTION rows (each applies if the user says "cukup"; the start bundle shows them):

- A1: ASSUMPTION: old URLs → 404 and the app not-found page, no redirect or alias (Q1, option 1).
- A2: ASSUMPTION: the reserved slug set gets `stock` and keeps `item-stock`; a data check of existing slugs runs in the design phase (Q2).
- A3: ASSUMPTION: the legacy contract folder `@erp/shared` `warehouse/stock/` is removed with its users, because the new folder needs the name. The user named the backend module and the frontend feature only (U-3). Derived from the user's own rule "legacy dead parts are removed to free the name". Confirm at Ready.
- A4: ASSUMPTION: identifiers keep their names: schema, DTO, enum, component, hook, and test names that contain `ItemStock` or `item-stock-` as a word, query-key roots `warehouse.item-stock*`, DataTable ids, Redis keys and rate-limit namespaces, queue and job names, the hash namespace, and the S3 key prefix. Reason: they are not paths, and stored data or in-flight jobs use some of them (BR12).
- A5: ASSUMPTION: the doc folder names stay (Q3). The module README header lines "Owner modules" and "Base path" change to the new paths in the design phase.
- A6: ASSUMPTION: the archive of `docs/reviews/` and `docs/plans/` files that name the old path is not edited (approved history).
- A7: ASSUMPTION: the permission keys `warehouse:item-stock:*` and the labels "Stok Finish Goods" and "Stok Raw Material" stay (U-4); the menu labels do not change.
- A8: ASSUMPTION: the sub-folder named `stock/` inside the moved module (the list, summary, adjust, card code) goes to the module root as the user said. The design decides each file name at the root, and the backend schema file re-exports the shared contract as before.

### Ready

PENDING (orchestrator asks the user)
