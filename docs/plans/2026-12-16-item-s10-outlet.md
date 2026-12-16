# Plan: item slice S10 — Outlet on items

Date: 2026-12-16 · Branch: `feature/item-s10-outlet` (flow §2.0) · Tier: Full
Modules: [outlet items](../modules/outlet/items/README.md) ([ui](../modules/outlet/items/ui.md),
[api](../modules/outlet/items/api.md), [data](../modules/outlet/items/data.md), [flow](../modules/outlet/items/flow.md))

## Change brief

The Sales and BARDAT upload, the Sales and BARDAT grids, and "Safety Stock Sales" match the outlet product code to
the SKU of an FG item, not to `finish_goods.code` (README BR1–BR4). The Safety Stock filters use the item status
(default ACTIVE), the item category, and `Item.is_others` (BR5–BR8). The old FG outlet stock (API, contract, screen, and
key `outlet:stock:read`) is removed; the outlet item stock moves from `/outlet/item-stock/*` to `/outlet/stock/*`
without a redirect (BR9, BR10, BR12). The outlet detail page gets the action "Lihat Stok" (BR11).
Schema: no Prisma model change. Inspected models `Item`, `ItemCategory`, `Role` (`schema.prisma`): they already hold every
field (flow §6.2 step 1). One data-only migration removes the key from `roles.permissions` (data.md → Role key
migration). ADR 0029 does not apply: the outlet files hold codes, not FG ids (README weak point 1).
Non-goals: README → Non-goals (JSON files, FG Forecast, integration paths S11, old `fg_stocks` rows, the S7g import).

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (removal, records) → QA. One holder holds every position
(mikaeladityan.99@gmail.com, GitHub `mikaeladityan`).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | mikaeladityan.99@gmail.com | T1–T3 | Ready stop passed (`341f6de8a`); SA hand-off note in README `## Ready` (`87d54413f`) | ARC |
| ARC | mikaeladityan.99@gmail.com | T4–T6, T16–T18 | `self-review ARC` row; contract SHA (T4); removal commit (T16); records (T17) | BE (T7), FE (T11); after T17: QA |
| BE | mikaeladityan.99@gmail.com | T7–T10 | `be` tasks in the ledger, affected tests and API type check green, security evidence, track merged into the branch | ARC (T16) |
| FE | mikaeladityan.99@gmail.com | T11–T15 | `fe` tasks in the ledger, affected tests and web type check green, security evidence, track merged into the branch | ARC (T16) |
| QA | mikaeladityan.99@gmail.com | T19–T22 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in `branch-finish` §2, in the QA
holder's session (flow §1 principle 8). It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/outlet/items/README.md` (BR1–BR13, AC1–AC18, AB1–AB4), `docs/modules/outlet/items/ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-12-16 (`341f6de8a`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from the SA hand-off note (README `## Ready`, `87d54413f`) | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | SA hand-off note at `87d54413f`; next ARC. SA stops | T2 |
| T4 | contract | ARC | shared contract | `packages/shared/src/outlet/safety-stock/safety-stock.schema.ts`, `packages/shared/src/outlet/safety-stock/safety-stock.schema.test.ts` | `backend-endpoint` | H06 | One contract-lock commit (L111). Tests fail first: `status` accepts only `ACTIVE`, `NEW_LAUNCHING`, `DISCONTINUE`, 1–3 values, no duplicate, default `["ACTIVE"]`, "Status item tidak valid"; `product_status` of detail and summary rows is an item status (AC8). `bun test packages/shared/src/outlet/safety-stock` (from the repo root); `bun run --cwd packages/shared gate`. `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` with errors only in the N1 callers (flow §6.2 step 4, L247, L566); `bun run check:parity` | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, `references/plan-checks.md` greps (N3), every endpoint of `api.md` has a consumer in `ui.md` | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Hand-off message: contract SHA (Fork SHA), the N1 caller errors per track, next BE (T7) and FE (T11). ARC stops until T10 and T15 | T4, T5 |
| T7 | be | BE | service | `apps/api/src/modules/application/outlet/safety-stock/safety-stock.service.ts`, `apps/api/src/modules/application/outlet/upload/upload.service.ts`, `apps/api/src/modules/application/outlet/view/view.service.ts`, `apps/api/src/test/outlet/safety-stock/`, `apps/api/src/test/outlet/upload/`, `apps/api/src/test/outlet/view/` (fixtures: FG items in place of `finish_goods`) | `backend-endpoint`, `backend-database`, `backend-testing` | D09, H06, S01, T02 | First task of the track: the N1 API caller (`safety-stock.service.ts`) type-checks. Tests fail first: AC1 (DISCONTINUE item `GOR-30` valid), AC2 (FG code without item invalid, BARDAT), AC3 (RM SKU and item in Trash invalid), AC4 (item to Trash after preview → 409, file not replaced), AC5 (name from item in Trash; `ZZZ-1` null), AC6 (excluded total 2), AC7 (default only A; order A, B, C with sort `product_code` desc), AC8 (`status=FAVOURITE` → 422), AC9 (`category_slug=parfum`), AC10 (`include_others=false`), lookups batched by 1000 (D09, no query per code). `bun run --cwd apps/api test src/test/outlet/safety-stock src/test/outlet/upload src/test/outlet/view` green; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | endpoint removal | delete `apps/api/src/modules/application/outlet/stock/`, `apps/api/src/test/outlet/stock/`; `apps/api/src/modules/application/outlet/outlet.route.ts` (mount at line 46); `apps/api/src/test/outlet/outlet.routes.test.ts`; `apps/api/src/test/inventory/fg/stock/reject/reject.routes.test.ts:43`; `apps/api/src/test/warehouse/stock/outlet/outlet.routes.test.ts:188` | `backend-endpoint`, `backend-auth`, `backend-testing` | S01, T02, H06 | Tests fail first: AC12 (`GET /api/app/outlet/stock` and `/stock/<slug>` → 404 for a token with every outlet key). AC16 and AC17 land in T16 with the key removal (N2, N4). The two outside tests stop using `outlet:stock:read` and the old stock read. `git grep -n -e "outlet/stock/stock" -e "createStockRoute" -- apps/api/src` prints nothing; positive control: the same grep on `HEAD~1` prints hits. `bun run --cwd apps/api test src/test/outlet src/test/inventory/fg/stock/reject src/test/warehouse/stock/outlet` green; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` green; security evidence file `docs/reviews/2026-12-16-item-s10-be-security.md`; ledger row `self-review BE` | T8 |
| T10 | be | BE | hand-off | – | none (hand-off) | – | Track branch `feature/item-s10-outlet-be` merged into the branch; CODE track review per Full; next ARC (T16). BE stops | T9 |
| T11 | fe | FE | ui, api-client | `apps/web/src/features/outlet/safety-stock/{format.ts,safety-stock-preferences.ts,safety-stock-state.ts}`, `apps/web/src/features/outlet/safety-stock/components/{scope-panel.tsx,columns.tsx,tables.tsx,kpi-summary.tsx}`, `apps/web/src/test/outlet/safety-stock/` | `frontend-design`, `frontend-ui`, `frontend-api-client`, `frontend-testing` | FA02, FT02, FU08, DS-N01 | First task of the track: the N1 web callers type-check. Tests fail first: status select lists "Active", "New Launching", "Discontinue" (`ITEM_STATUS_LABEL`), default ACTIVE (AC7); category combobox lists item categories from `useItemCategories` (AC9); status pill colors per ui.md; AC11 (a v1 storage value with FAVOURITE is not read; key `.v2`; default selection applies). `bun run --cwd apps/web test:logic src/test/outlet/safety-stock` and `bun run --cwd apps/web test:ui src/test/outlet/safety-stock` green; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck`; visual: `/outlet/sales/safety-stock` scope panel | T6 |
| T12 | fe | FE | route, ui | `apps/web/src/app/(application)/outlet/$slug/index.tsx`, `apps/web/src/features/outlet/components/{detail.tsx,detail-header.ts}`, `apps/web/src/test/outlet/components/outlet-detail.test.tsx`, `apps/web/src/test/outlet/outlet-detail-route.test.tsx`, `apps/web/src/test/outlet/outlet-list-loaders.test.ts`, `apps/web/src/test/outlet/stock/detail-header.test.ts` → `apps/web/src/test/outlet/components/detail-header.test.ts` | `frontend-route`, `frontend-auth`, `frontend-ui`, `frontend-testing` | FS01, FU08, DS-B01 | Tests fail first: AC15 (no stock card; "Lihat Stok" links `/outlet/stock?outlet=out-1` for `outlet:read` + `outlet:item-stock:read`; none for `outlet:read` only; none for an outlet in Trash; `outlet:item-stock:read` only → no-access page); "Kembali ke Daftar" → `/outlet`; the route has no stock search schema and no stock prefetch. `/outlet/stock?outlet=<slug>` is a typed link to the route that T13 moves: until T13, write it against the old item-stock screen path in a typed `to` that T13 renames (N5). `bun run --cwd apps/web test:ui src/test/outlet/components` and `bun run --cwd apps/web test:logic src/test/outlet` green; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck`; visual: `/outlet/<slug>` | T11 |
| T13 | fe | FE | route | delete `apps/web/src/app/(application)/outlet/stock/index.tsx`, `apps/web/src/features/outlet/stock/`, `apps/web/src/test/outlet/stock/` (after T12 moved `detail-header.test.ts`); move `apps/web/src/app/(application)/outlet/item-stock/**` → `apps/web/src/app/(application)/outlet/stock/**` (8 files); `apps/web/src/routeTree.gen.ts`; `apps/web/src/components/layout/sidebar.config.ts`; links in `apps/web/src/features/warehouse/stock/outlet/**`, `apps/web/src/features/warehouse/stock/outlet-sales/**`, `apps/web/src/features/warehouse/stock/card/components/card-columns.tsx`; `apps/web/src/features/inventory/fg/stock/reject/use.reject.ts`, `apps/web/src/features/inventory/rm/stock/use.stock.ts` (drop `OUTLET_STOCK_QUERY_ROOT`); `apps/web/src/features/rbac/permission/permission-scopes.ts` (comment); tests: `apps/web/src/test/layout/sidebar.permissions.test.ts`, `apps/web/src/test/lib/list-search.test.ts`, `apps/web/src/test/rbac/permission-scopes.test.ts`, `apps/web/src/test/warehouse/stock/**` (every hit of N3) | `frontend-route`, `frontend-auth`, `frontend-testing` | FS01, FD04, FD05, FA02 | One commit, so the old `/outlet/stock` route never meets the moved routes (weak point 5). Tests fail first: AC13 (`/outlet/stock`, `/$itemId`, `/condition/$slug`, `/transfer/new`, `/transfer/$slug`, `/transfer/$slug/edit`, `/sales-import/new`, `/sales-import/$slug` exist with their S7f/S7g guards; `/outlet/item-stock` is absent from the route tree); AC14 (one "Stok Outlet" entry, `/outlet/stock`, `outlet:item-stock:read`; no "Stok Item Outlet"). `git grep -n -e "/outlet/item-stock" -e "features/outlet/stock" -e "OUTLET_STOCK_QUERY_ROOT" -e "outlet.stockRead" -- apps/web/src` prints nothing; positive control: the same grep on the Fork SHA prints hits. `bun run --cwd apps/web test:logic src/test/outlet src/test/warehouse src/test/layout src/test/lib src/test/rbac src/test/inventory` and `bun run --cwd apps/web test:ui src/test/outlet src/test/warehouse` green; `bun run --cwd apps/web build`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck`; `bun run check:parity`; last `fe` task: each `ui.md` Elements row and permission matrix line has a named test (L230); visual: sidebar, `/outlet/stock` and one sub-route | T12 |
| T14 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck` green; security evidence file `docs/reviews/2026-12-16-item-s10-fe-security.md`; ledger row `self-review FE` | T13 |
| T15 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `feature/item-s10-outlet-fe` merged into the branch; CODE track review per Full; next ARC (T16). FE stops | T14 |
| T16 | contract | ARC | shared contract removal, migration | delete `packages/shared/src/outlet/stock/`; `packages/shared/src/rbac/{permissions.ts,permissions.test.ts,permission-dependencies.ts,permission-levels.ts}`; `packages/shared/src/inventory/fg/stock/reject/reject.schema.test.ts:155`; `apps/api/prisma/migrations/<ts>_remove_outlet_stock_role_permission/migration.sql` (data only, N2); `apps/api/src/test/migration/remove-outlet-stock-role-permission.migration.test.ts` (new); AC17 test in `apps/api/src/test/rbac/role.route.test.ts` (ARC writes these here: the key leaves in this commit, N4) | `backend-auth`, `backend-database`, `backend-testing` | S01, H06, D01, L246 | After T10 and T15 merged (L246). Tests fail first: AC16 (role R keeps `["supplier:read","outlet:item-stock:read"]`, role S unchanged, second run no change; pattern `remove-handover-role-permissions.migration.test.ts`); AC17 (`PUT /api/app/rbac/role/:id/permissions` with `outlet:stock:read` → 422 "Permission key tidak valid: outlet:stock:read"). `git grep -n -e "outlet:stock:read" -e "outlet/stock/stock.schema" -e "outlet.stockRead" -- apps packages ':!apps/api/prisma/migrations' ':!apps/api/src/test/migration' ':!packages/shared/src/integration/scope.test.ts'` prints nothing; positive control on `HEAD~1`. `bun run --cwd packages/shared gate`; migration (no schema change, so no `migrate dev`): from `apps/api`, `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`, then `migrate status`, then the same deploy on the contract test db; `bun run --cwd apps/api test:migration` (disposable `_test` db); `bun run --cwd apps/api test src/test/rbac/role.route.test.ts`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`; `bun scripts/check-parity.ts --strict` | T10, T15 |
| T17 | docs | ARC | docs | `docs/modules/outlet/items/` (status `implemented`), `docs/modules/README.md`, `docs/prd/README.md` (row `qa`, `Next: QA`), `docs/modules/item/slices-todo.md` (§S10 done), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (remove "Outlet Stock", update Safety Stock status text) | `module-documentation` | – | Links resolve; status `implemented`; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T16 |
| T18 | docs | ARC | hand-off | – | none (hand-off) | – | Hand-off message: records commit, next QA. ARC stops | T17 |
| T19 | qa | QA | black box | `docs/qa/2026-12-16-item-s10-outlet.md` → Black box | `frontend-testing`, `backend-testing` | – | Per `docs/qa/README.md` → Black box testing: one BB case per AC1–AC18 with negative, boundary, and permission cases; every row PASS. Live browser QA only after the user says yes | T18 |
| T20 | qa | QA | white box | `docs/qa/2026-12-16-item-s10-outlet.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR13 with `path:line` and its test; security evidence files PASS; CODE branch review `APPROVED` | T18 |
| T21 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a BB case, every BR has a WB row, every finding has a status; QA final review round `APPROVED` (`.agents/prompt-review.md` → Team mode) | T19, T20 |
| T22 | qa | QA | hand-off | `docs/qa/2026-12-16-item-s10-outlet.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish` (push + draft PR into `staging`), end stop to the user. QA stops | T21 |

T4 is the contract lock: one commit for the Safety Stock contract (L111). No Prisma schema change (change brief). The
removal of the old contract, the key, and the role data migration waits for both tracks (T16, L246): the key leaves the
roles in the same commit that removes it from the registry, after its last route is gone (PLAN r1 PA F1).

Notes (only decisions a skill template cannot show):
- N1: Expected caller errors of the T4 lock (grep of `FGStatusEnumDTO` and the Safety Stock DTOs; the contract executor
  confirms them with the typecheck, L566): API `outlet/safety-stock/safety-stock.service.ts:3,10-17,125` (FG status type,
  `STATUS_RANK`) → T7. Web `features/outlet/safety-stock/format.ts:1-24`, `safety-stock-preferences.ts:10` (default
  with FAVOURITE), `components/scope-panel.tsx:19,218-249`, `components/columns.tsx:67-70,241-244` (FAVOURITE and PENDING compares; added
  2026-12-16 after the T4 typecheck, L566) → T11. Any other error stops the lock.
- N2: The migration copies `20261214120000_remove_handover_role_permissions/migration.sql` with an exact match
  `t.p <> 'outlet:stock:read'` and `WHERE 'outlet:stock:read' = ANY("permissions")`. It runs after
  `20261205170727_item_stock_s7f_outlet_columns`; the S7f migration test keeps its own fixture.
- N3: Plan-check greps (2026-12-16, at `87d54413f`): `/outlet/item-stock` in 8 route files, 19 feature and layout files, and 14 web test files,
  plus `routeTree.gen.ts`; `features/outlet/stock` imported by `features/inventory/fg/stock/reject/use.reject.ts:11`,
  `features/inventory/rm/stock/use.stock.ts:10`, `features/outlet/components/detail.tsx`, `app/(application)/outlet/$slug/index.tsx`,
  `app/(application)/outlet/stock/index.tsx`; `outlet/stock/stock.schema` also in `test/lib/list-search.test.ts:4`;
  `outlet:stock:read` in `packages/shared/src/rbac/{permissions.ts:175,permissions.test.ts:346-348,permission-dependencies.ts:147,permission-levels.ts:174}`,
  `packages/shared/src/inventory/fg/stock/reject/reject.schema.test.ts:155`, `apps/web/src/test/rbac/permission-scopes.test.ts:318-320`,
  `apps/api/src/test/inventory/fg/stock/reject/reject.routes.test.ts:43`, `apps/api/src/test/warehouse/stock/outlet/outlet.routes.test.ts:188`,
  `apps/api/src/test/outlet/stock/stock.routes.test.ts`. Kept on purpose: the S7f migration and its test, and
  `packages/shared/src/integration/scope.test.ts:40` (asserts the string is not an integration scope).
- N4: AC16 and AC17 need the key out of the registry and the roles, so their tests land with the removal (T16), not in
  the `be` track.
- N5: T12 and T13 are one track in order. T12 links "Lihat Stok" to the item stock screen path that exists at its commit
  (`/outlet/item-stock?outlet=<slug>`); T13 renames that link with the route move. The T13 grep proves no old path is left.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC holder; executor `claude:sonnet` | `feature/item-s10-outlet` | T4: `packages/shared/src/outlet/safety-stock/`; T16: `packages/shared/src/outlet/stock/`, `packages/shared/src/rbac/`, `packages/shared/src/inventory/fg/stock/reject/reject.schema.test.ts`, `apps/api/prisma/migrations/`, `apps/api/src/test/migration/remove-outlet-stock-role-permission.migration.test.ts`, `apps/api/src/test/rbac/role.route.test.ts` | `apps/web/`, other `apps/api/src/` paths |
| be | BE holder; executor `claude:sonnet` | `feature/item-s10-outlet-be` | `apps/api/src/modules/application/outlet/`, `apps/api/src/test/outlet/`, `apps/api/src/test/inventory/fg/stock/reject/reject.routes.test.ts`, `apps/api/src/test/warehouse/stock/outlet/outlet.routes.test.ts`, `apps/api/src/test/warehouse/stock/outlet-sales/` (added 2026-12-16: the isolation test seeds the old upload with a `finishGood`; security finding 1 of the be track), `apps/api/scripts/benchmark/fixtures.ts`, `apps/api/scripts/benchmark/imports.ts`, `apps/api/src/test/scripts/benchmark-{imports,runner}.test.ts` (added 2026-12-16: the benchmark outlet upload used `finish_goods` codes) | `apps/web/`, `packages/`, `apps/api/prisma/` |
| fe | FE holder; executor `claude:sonnet` | `feature/item-s10-outlet-fe` | `apps/web/src/features/outlet/`, `apps/web/src/app/(application)/outlet/`, `apps/web/src/test/outlet/`, `apps/web/src/features/warehouse/stock/{outlet,outlet-sales}/`, `apps/web/src/features/warehouse/stock/card/components/card-columns.tsx`, `apps/web/src/features/inventory/fg/stock/reject/use.reject.ts`, `apps/web/src/features/inventory/rm/stock/use.stock.ts`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/routeTree.gen.ts`, `apps/web/src/test/{layout,lib,rbac,warehouse,inventory}/` hits of N3 | `apps/api/`, `packages/` |
| docs | ARC (orchestrator session) | `feature/item-s10-outlet`, after the tracks merge | `docs/modules/outlet/items/`, `docs/modules/README.md`, `docs/modules/item/slices-todo.md`, `docs/prd/README.md`, Postman collection | `apps/*/src/`, `packages/`, the plan's ledger (orchestrator only) |
| qa | QA holder | `feature/item-s10-outlet`, after the records commit | `docs/qa/2026-12-16-item-s10-outlet.md`, its review records in `docs/reviews/` | `apps/`, `packages/`, `docs/modules/`, the plan's ledger (orchestrator only) |

The plan's `## Ledger` has one writer: the orchestrator session (`orchestrator` → Rules). Tracks and QA report their
rows; they do not edit the ledger.

## Execution Context

- Execution mode: `1` (Full execution). Start bundle approved by the user on 2026-12-16 with "Lanjut hingga push pr" after the DESIGN (r3) and PLAN (r2) reviews closed APPROVED; read as approval of the module docs and this plan, mode 1, and the roster of 2026-12-16 (memory rule: "hingga PR push" = no further questions)
- Transport: `orca` (Orca chat session: parent `orca-provider-exec`, `orca status` app running, 2026-12-16)
- Orchestrator: `claude:claude-opus-5-5` (this session)
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6-luna`, effort `low` (user, 2026-12-16), parallel slices of at most 140 lines (L513)
- Main executor (contract): `claude:sonnet` (user "Sonnet semua", 2026-12-16)
- Parallel executors: `be = claude:sonnet; fe = claude:sonnet` (user, 2026-12-16)
- Per-position fields: `SA executor = claude:claude-opus-5-5; Contract executor = claude:sonnet; be run shape = Orca worker; fe run shape = Orca worker; Code reviewer (branch) = codex:gpt-6-luna low; QA final reviewer = codex:gpt-6-luna low`
- Code reviewer: `codex:gpt-6-luna`, effort `low`; fallback `antigravity` (AGY, Gemini), probe in O3
- Cost cap per Claude launch: `$15` (applies only on the `cli` transport; `transports.md` §3)
- Review cap: `5` (Full)
- Finish: `push + draft PR + CI check` (PR into `staging`)
- GitHub tracking: `yes`
- Team mode: `team`
- Positions: `SA=mikaeladityan; ARC=mikaeladityan; BE=mikaeladityan; FE=mikaeladityan; QA=mikaeladityan`
- QA report: `docs/qa/2026-12-16-item-s10-outlet.md`
- Contract SHA: `1a59b054c`
- Fork SHA (track worktrees start here): `1a59b054c`
- Base commit: `6bfc8f73e` (approval commit; PR base `origin/staging` 5eaa57f82)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): Redis `6382` (private, no persistence) for dev and scoped tests; the parallel full suite uses the shared test Redis `6380` with its run lock.

  | Owner | Worktree | Dev database | Test database | Dev `REDIS_DB` | Test `REDIS_DB` | API port | Command scope |
  |---|---|---|---|---|---|---|---|
  | contract (ARC), records, O7 | `~/orca/workspaces/ERP-FLAMBOYAN/osprey` | `flamboyan_s10_contract` | `flamboyan_s10_contract_test` | 10 | 1 | 3110 | shared tests, `test:migration`, O7 baseline after the be track settles |
  | be | `~/orca/workspaces/ERP-FLAMBOYAN/s10-be` | `flamboyan_s10_be` | `flamboyan_s10_be_test` | 11 | 2 | 3111 | scoped `bun run --cwd apps/api test <path>` |
  | fe | `~/orca/workspaces/ERP-FLAMBOYAN/s10-fe` | – | – | – | – | – | Vitest only |

## GitHub

- Milestone: #83
- Phase issues: SA #968 (closed at the SA hand-off), ARC #969, BE #970, FE #971, QA #972
- Issues: contract #973, be #974, fe #975, docs #976
- Branch cleanup: ask after merge (repo setting `delete_branch_on_merge` off, `POLICY.md`)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | `341f6de8a` → `87d54413f` | SA hand-off note (README `## Ready`) | 0 | Part A PASS: every answer applied, 0 ASSUMPTION, every AC testable, ui.md decisions before Elements, no empty matrix cell |
| DESIGN r1 | – | codex:gpt-6-luna low (Orca, 4 slices) | `87d54413f` | `orca orchestration worker-start` ×4, run `run_fe3431f1f47c` | 0 | S2 APPROVED; S1, S3, S4 REVISE; 7 accepted, 4 rejected with evidence (`docs/reviews/2026-12-16-item-s10-design-r1.md`); fixes `74c8084af` |
| DESIGN r2 | – | codex:gpt-6-luna low (Orca) | `74c8084af` | delta round, dispatch `ctx_15b6d6195a9d` | 0 | REVISE, 1 medium rejected in substance, text clarified (`docs/reviews/2026-12-16-item-s10-design-r2.md`); fix `27a3c1585` |
| DESIGN r3 | – | codex:gpt-6-luna low (Orca) | `27a3c1585` | delta round, dispatch `ctx_45d72d091d71` | 0 | APPROVED (`docs/reviews/2026-12-16-item-s10-design-r3.md`) |
| self-review ARC | – | claude:claude-opus-5-5 | `27a3c1585` | plan checklist, `plan-checks.md` greps (N1, N3), `bun run check:workflow`, board render | 0 | Every task has Owner, REQUIRED SKILL, Rules, Verification; groups end with self-review and hand-off; ownership rows disjoint; BR1–BR13 and AC1–AC18 mapped (AC17 in T16, AC18 by the unchanged S8 suite in the final verify); `check:workflow` 0 error |
| PLAN r1 | – | codex:gpt-6-luna low (Orca, 2 slices) | `fe4fa821e` | run `run_80da7ba40561` | 0 | PA REVISE, PB REVISE; 2 accepted, 1 rejected with evidence (`docs/reviews/2026-12-16-item-s10-plan-r1.md`) |
| PLAN r2 | – | codex:gpt-6-luna low (Orca) | `3582f0d9d` | delta round, dispatch `ctx_94af11135c6e` | 0 | APPROVED (`docs/reviews/2026-12-16-item-s10-plan-r2.md`) |
| start bundle | – | user | `3582f0d9d` | "Lanjut hingga push pr" | – | Design and plan approved, mode 1; GitHub milestone #83, issues #968–#976 |
| O3 readiness | – | claude:claude-opus-5-5 | – | probes table `docs/testing/agent-transport-probes.md` rows 2026-12-16 (Sonnet Orca), 2026-12-05 (AGY Orca reviewer); Codex luna in use this run | 0 | No new probe needed; Redis 6382 started; DBs `flamboyan_s10_{contract,be}` and `_test` created |
| T4 | T4 | claude:sonnet (Orca, dispatch `ctx_2f24e0330f7d`) | `6bfc8f73e` → `1a59b054c` | `bun test packages/shared/src/outlet/safety-stock`; shared gate; turbo typecheck; `check:parity` | 0 / 0 / 1 (N1 callers only) / 0 | RED 3 fail → GREEN 11 pass; first run stopped on `columns.tsx` (missing from N1, fixed `0feb255cd`); orchestrator rerun 11 pass; issue #973 T4 ticked |
| hand-off ARC | T6 | claude:claude-opus-5-5 | `1a59b054c` | worktrees `s10-be`, `s10-fe` from the contract SHA | 0 | N1 errors: API `safety-stock.service.ts` 64, 163, 208 → T7; web `columns.tsx` 67, 70, 241, 244, `scope-panel.tsx` 220, 221, `safety-stock-preferences.ts` 10 → T11 |
| T7 | T7 | claude:sonnet (Orca `ctx_34379753c453`) | `1a59b054c` → `3bad58dff` | scoped outlet tests; API typecheck; check:conventions | 0 | RED → GREEN AC1–AC10, D09; 106 pass; orchestrator rerun upload 44 pass. Process gap: two skills skimmed, one `sed` edit in a test (candidate lesson) |
| T8, T9 | T8, T9 | claude:sonnet (Orca `ctx_76cb1a508aec`) | `3bad58dff` → `a83fb8e08`, `2ac84b28a` | scoped tests; API gate; T8 grep; parity | 0 / 0 / 1 (no hit) / 0 | AC12 RED → GREEN; security evidence PASS with finding 1 (outlet-sales isolation test, missed caller) |
| be fix 1 | – | claude:sonnet (Orca `ctx_1ec5b8f2ab12`) | `2ac84b28a` → `f4bc8bf41` | outlet-sales isolation test | 0 | Finding 1 fixed; found the benchmark regression (T7 missed caller) |
| be fix 2 | – | claude:sonnet (Orca `ctx_11891730a0cf`) | `f4bc8bf41` → `2d35fb908` | benchmark runner and imports tests; track tests; gate | 0 | Benchmark fixture seeds FG items; one flaky race test in `outlet.service.test.ts` passed 3 of 3 reruns |
| CODE be r1 | – | codex:gpt-6-luna low (Orca, 4 slices) | `2d35fb908` | run `run_a420aa51dfdf` | 0 | C1 APPROVED; C2–C4 REVISE; 4 accepted, 1 rejected (`docs/reviews/2026-12-16-item-s10-code-be-r1.md`) |
| be fix 3 | – | claude:sonnet (Orca `ctx_a6016c6b460a`) | `2d35fb908` → `303c81e92`, `9fdff5469` | track tests 496 pass; benchmarks; gate; parity | 0 | AC4 route case, Safety Stock D09 over 1000 codes, evidence format |
| CODE be r2 | – | codex:gpt-6-luna low (Orca `ctx_4c628157bdca`) | `9fdff5469` | delta | 0 | REVISE: 1 accepted, 1 rejected (`docs/reviews/2026-12-16-item-s10-code-be-r2.md`) |
| be fix 4 | – | claude:sonnet (Orca `ctx_558386582584`) | `9fdff5469` → `b1423d144` | track tests; benchmarks; gate | 0 | One current `Re-review:` line |
| CODE be r3 | – | codex:gpt-6-luna low (Orca `ctx_6e6f382ee18d`) | `b1423d144` | delta | 0 | APPROVED (`docs/reviews/2026-12-16-item-s10-code-be-r3.md`) |
| T11, T12 | T11, T12 | claude:sonnet (Orca `ctx_ac3f30e5ea7d`) | `1a59b054c` → `c70c1c506`, `ce93ee85d` | web gate; test:ui outlet; verify-greps | 0 | RED → GREEN AC7, AC9, AC11, AC15; orchestrator rerun test:ui components 24 pass. Process gap: skills not read in full, `sed` in tests (candidate lesson) |
| T13, T14 | T13, T14 | claude:sonnet (Orca `ctx_e1dc0bb04dbd`) | `ce93ee85d` → `135d0e3e7`, `3411b52a9` | web gate; test:logic and test:ui; build; verify-greps; parity; T13 grep | 0 | AC13, AC14 RED → GREEN; also edited `test/qc/qc.render.tsx` (removed key); security evidence PASS |
| CODE fe r1 | – | codex:gpt-6-luna low (Orca, 9 slices) | `3411b52a9` | run per `docs/reviews/2026-12-16-item-s10-code-fe-r1.md` | 0 | APPROVED in all slices |
| merge fe | – | claude:claude-opus-5-5 | `fd6e82d15` → `460233791` | `git merge --no-ff feature/item-s10-outlet-fe` | 0 | No conflict |
| merge be | – | claude:claude-opus-5-5 | `f730ab0f1` → `5b70516a7` | `git merge --no-ff feature/item-s10-outlet-be` | 0 | No conflict |
| T16 | T16 | claude:sonnet (Orca `ctx_62fe0b17fc32`) | `5b70516a7` → `126c3c15b` | shared gate; migrate deploy and status (dev, test); test:migration; role route test; turbo typecheck (8 GB heap) | 0 | AC16, AC17 RED → GREEN; also edited `packages/shared/src/lib/list-take.contract.test.ts` (imported the removed schema). Remaining key hits: legacy `apps/api/docs/application/` (history) and tests that must name the key |
| parity fix | – | claude:sonnet (Orca `ctx_1fa3376ce3d1`) | `126c3c15b` → `cb5722c7d` | `check-parity --strict`; test:scripts; check:workflow | 0 | Allowlist entry renamed `(application)/outlet/item-stock` → `(application)/outlet/stock` (BR10); missed in T13 |
| T17 | T17 | claude:claude-opus-5-5 | `cb5722c7d` → this commit | `bun run --cwd apps/api postman:validate` | 0 | Module docs `implemented`, PRD `qa`, slices-todo S10 status, Postman "Outlet/Stock" folder removed and Safety Stock text updated, data.md upload batching |
| O7 baseline | – | claude:claude-opus-5-5 | `76ee219da` | `backend-verify.ts` (all steps); web gate; `test:ui`; `build`; `verify-greps --include-ui` | 0 | backend-verify 11 of 11 green (test, parity strict, web typecheck, security included); frontend gate, ui, build, greps exit 0 |
| CODE branch r1 | – | codex:gpt-6-luna low (Orca, 3 slices) | `76ee219da` | run per `docs/reviews/2026-12-16-item-s10-code-branch-r1.md` | 0 | W1, W2 APPROVED; W3 REVISE (1 medium, accepted as a clarification, `dd9d50318`) |
| CODE branch r2 | – | codex:gpt-6-luna low (Orca `ctx_804e63ba937a`) | `dd9d50318` | delta | 0 | APPROVED |
| T19, T20 | T19, T20 | claude:claude-opus-5-5 (QA) | `dd9d50318` | `test:migration` 1100 pass; QA report from the test map | 0 | `docs/qa/2026-12-16-item-s10-outlet.md`: 18 BB, 13 WB, all PASS; Q1–Q3 fixed, Q4 low accepted; live browser QA not run (job rule: ask first) |
| self-review BE | T9 | claude:sonnet (BE executor) | `2ac84b28a`, updated `b1423d144` | `backend-security-review` checklist | 0 | Evidence `docs/reviews/2026-12-16-item-s10-be-security.md` Status PASS; finding 1 fixed (`f4bc8bf41`), benchmark regression fixed (`2d35fb908`) |
| self-review FE | T14 | claude:sonnet (FE executor) | `3411b52a9` | `frontend-security-review` checklist | 0 | Evidence `docs/reviews/2026-12-16-item-s10-fe-security.md` Status PASS; L230 Elements mapping listed in the evidence |
| self-review QA | T21 | claude:claude-opus-5-5 (QA) | `e5c52fb4e` → this commit | `docs/qa/README.md` checklist; QA final review r1 (`ctx_07fcc67c2b84`) | 0 | Every AC has a BB case, every BR a WB row, every finding a status; r1 REVISE fixed here (ledger rows, Result scope) |
| QA final r2 | T21 | codex:gpt-6-luna low (Orca `ctx_5b82cfd1acd5`) | `50ad7a585` | delta | 0 | APPROVED (`docs/reviews/2026-12-16-item-s10-qa-final-r2.md`) |
| lessons | – | claude:claude-opus-5-5 | `17023c66a` → `8a6628397` | `lessons.ts check`; `check:workflow` | 0 | L567 (parity allowlist on a route move; parity fix row), L568 (endpoint path callers outside the module; be fix 1 and 2 rows); plan-checks lines added. No lesson for: N1 miss of `columns.tsx` (L566 covers it, not followed), `sed`-derived r3 prompt (L282), worker `sed` edits (L532 in every spec), worktree path relative to `-C` (one-step slip, fixed at once with `git worktree move`), denied `git reset --hard` (user permission, not a mistake) |
| lessons review | – | codex:gpt-6-luna low (Orca `ctx_59e447761380`) | `8a6628397` | DESIGN (workflow docs) | 0 | APPROVED (`docs/reviews/2026-12-16-item-s10-lessons-r1.md`) |
| branch-finish | – | claude:claude-opus-5-5 | final | protected-branch, positions, commit-msg, plan-gate, golden, `lessons.ts check`, `check:bun`; `check:security` and `check-parity --strict` on `8a6628397`; O7 baseline reused (no code change after `76ee219da`; `git diff --stat 76ee219da..HEAD -- apps packages` = docs only) | 0 | Readiness: Ready for PR (live browser QA pending the user) |
