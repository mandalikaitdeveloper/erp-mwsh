# Plan: Item master

Date: 2026-11-15 · Branch: `feature/item-master` (flow §2.0) · Tier: Full
Modules: [inventory/item-master](../modules/inventory/item-master/README.md) · ADR [0006](../architecture/0006-item-master.md) · coverage: [impact checklist](2026-11-14-item-master-impact-checklist.md)

## Change brief

- Store each physical good once as an item with an FG role, an RM role, or both ([README](../modules/inventory/item-master/README.md#purpose)).
- New tables, FK retarget, and backfill: [data.md](../modules/inventory/item-master/data.md). Old tables stay frozen (K1, K9).
- One SKU per item, reserved for ever (IM1, IM1a, IM1b). One stock balance per item (IM8).
- Role rules, locks, and guards: [flow.md](../modules/inventory/item-master/flow.md). Permission matrix and contract: [api.md](../modules/inventory/item-master/api.md). Screens: [ui.md](../modules/inventory/item-master/ui.md).
- One atomic release (K10). P1–P4 of the checklist are slices of this plan, not deployments.
- Non-goals: drop of old tables, Purchase Request and non-production purchases (ADR 0006 → Extension point), a new Integration API version, one combined Item screen, a unit conversion.
- The impact checklist IDs (`IM-*`) are the coverage list. Each task names the checklist sections it closes.

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | migration, shared contract | `apps/api/prisma/schema.prisma`; `apps/api/prisma/migrations/<ts>_item_master_tables/`, `<ts>_item_master_backfill/`, `<ts>_item_master_fk_retarget/` (see N2); `apps/api/src/test/migration/item-master.migration.test.ts`; `apps/api/src/test/setup.ts` (cleanup of new RESTRICT tables, L144); `packages/shared/src/enums.ts`; `packages/shared/src/inventory/fg/`, `inventory/rm/`, `inventory/fg/stock/`, `inventory/issuance/`, new `inventory/item/` (role endpoints), and their `*.schema.test.ts`; web narrowings of removed enum values (L115): `apps/web/src/features/inventory/fg/fg.labels.ts`, `apps/web/src/features/outlet/safety-stock/format.ts`, `apps/web/src/features/forecast/rm/components/rm-filter-row.tsx` | `backend-database`, `backend-module`, `backend-auth` | D01, D06, D07, D11, D13, H06, IM1, IM1b, IM8, IM17, IM18, IM21, IM22 | Two phases (`orchestrator` O4). `bun run test:migration` (the item-master test fails first; covers BF-P1..BF-P11 stop cases, AC7, AC12, RC1..RC8, K1 row counts); `cd packages/shared && bun test src/inventory src/enums` (fails first); `bun run --cwd packages/shared gate`; `bun run check:parity`. API typecheck is expected red outside `apps/api/prisma` (N1) | – |
| T2 | be-core | lib | `apps/api/src/lib/stock-ledger.ts` (one item table, lock order step 3, IM9, IM10, IM11), new `apps/api/src/lib/item-lock.ts` (sorted item lock, IM4), `apps/api/src/test/lib/stock-ledger*.test.ts`, `apps/api/src/test/lib/item-lock.test.ts` | `backend-database`, `backend-testing` | D08, D12, D13, D14, IM4, IM9, IM10, IM11, IM12 | `bun run --cwd apps/api test src/test/lib/` (fails first: HOLD on an FG-only item, 2.5 on an FG item, AC5, AC6 race with held lock T07); scoped typecheck (N1) | T1 |
| T3 | be-core | service, endpoint | `apps/api/src/modules/application/inventory/fg/fg.{schema,service,controller,route}.ts`, `inventory/shared/` (pair files removed, fg-group, prodev-member, rm-trash, rm-write), `apps/api/src/lib/fg-slug.ts`, `apps/api/src/test/inventory/fg/` (master files), `apps/api/src/test/inventory/pair-invariant*.test.ts` (removed or replaced) | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, S05, S10, D03, D11, D12, IM1a, IM2, IM3, IM5, IM12, IM16, IM19, IM20, IM21 | `bun run --cwd apps/api test src/test/inventory/fg/` (fails first: AB7 status by one role 403, AB9 stale role race, AB10 restore bypass, AB11 Prodev guard, AB12 no RM field, AB13 fragrance, AC14 SKU in Trash 409, FG restore needs `fg:delete`); 401/403 per endpoint; scoped typecheck (N1) | T2 |
| T4 | be-core | service, endpoint | `apps/api/src/modules/application/inventory/rm/rm.{schema,service,controller,route}.ts`, `apps/api/src/test/inventory/rm/` (master files) | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, D03, D11, IM1, IM1a, IM5, IM16, IM19, IM20, IM21 | `bun run --cwd apps/api test src/test/inventory/rm/` (fails first: SKU edit refused after an FG role row, registry 409 after clean, AC16 first clause, fragrance guard kept); scoped typecheck (N1) | T2 |
| T5 | be-core | endpoint | new `apps/api/src/modules/application/inventory/fg/rm-role/`, `inventory/rm/fg-role/` (route, controller, service); removed `inventory/fg/paired-rm/`; `apps/api/src/test/inventory/role/` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, S10, D12, D14, IM2, IM6, IM7, IM9, IM10, IM12, IM19 | `bun run --cwd apps/api test src/test/inventory/role/` (fails first: AC1, AC2, AC15, AB1, AB3 race, AB14, AB15, every guard row of flow.md#roles, last role 409); scoped typecheck (N1) | T3, T4 |
| T6 | be-core | jobs | `inventory/fg/import/`, `inventory/fg/builder/`, `inventory/fg/sheet/`, `inventory/rm/import/`, `inventory/rm/sheet/`, `apps/api/src/lib/get-or-create.ts`, new one-time sheet rekey job, `apps/api/src/worker.ts`, `apps/api/src/config/queue.ts` (only when a queue name is new), `apps/api/src/test/inventory/fg/{import,builder,sheet}/`, `apps/api/src/test/inventory/rm/{import,sheet}/` | `backend-jobs`, `import-pipeline`, `sheet-sync`, `backend-testing` | J01, J02, J03, D09, IM6, IM9, IM19, IM20 | `bun run --cwd apps/api test src/test/inventory/fg/import src/test/inventory/rm/import src/test/inventory/fg/sheet src/test/inventory/rm/sheet src/test/inventory/fg/builder` (fails first: AB6 role add by import, AB8, old headers accepted, sheet delete job on role removal, rekey job); scoped typecheck (N1) | T3, T4, T5 |
| T7 | be-core | service, endpoint | `inventory/fg/stock/`, `inventory/rm/stock/`, `inventory/stock-condition/`, `apps/api/src/modules/application/warehouse/warehouse.service.ts`, matching tests under `apps/api/src/test/inventory/` and `apps/api/src/test/warehouse/` | `backend-endpoint`, `import-pipeline`, `backend-testing` | D08, D14, H06, IM8, IM9, IM10, IM11 | `bun run --cwd apps/api test src/test/inventory/fg/stock src/test/inventory/rm/stock src/test/inventory/stock-condition src/test/warehouse` (fails first: AC13 `hold_qty`, absolute import on `item_stocks`); scoped typecheck (N1) | T2, T3, T4 |
| T8 | be-core | service, jobs | `inventory/issuance/fg/`, `inventory/issuance/rm/`, `apps/api/src/test/inventory/issuance/`, `apps/api/src/test/reports/stock-issuance-reports.service.test.ts` | `backend-endpoint`, `import-pipeline`, `backend-testing` | D09, D14, IM9 | `bun run --cwd apps/api test src/test/inventory/issuance src/test/reports/stock-issuance-reports.service.test.ts` (fails first: fractional issuance on an FG item refused, PENDING block gone, lock under item lock); scoped typecheck (N1) | T2, T3, T4 |
| T9 | be-core | service, endpoint | `apps/api/src/modules/application/master/fg-category/`, `master/rm-category/`, `master/size/`, `apps/api/src/test/master/`, `apps/api/src/test/reports/master-reports.*.test.ts` | `backend-endpoint`, `backend-testing` | S01 (BSEC001 global lookup), H06 | `bun run --cwd apps/api test src/test/master src/test/reports/master-reports.routes.test.ts src/test/reports/master-reports.service.test.ts` (both category routes return one list; 200 without a key); scoped typecheck (N1) | T1 |
| T10 | be-core | jobs | new `inventory/item-retention/` (queue, processor), `apps/api/src/worker.ts`, `apps/api/src/config/queue.ts`, `apps/api/src/test/inventory/item-retention/` | `backend-jobs`, `backend-testing` | D11 rules 5–7, J01, J03, IM22 | `bun run --cwd apps/api test src/test/inventory/item-retention` (fails first: old unreferenced item archived with role rows and legacy refs, referenced item kept, young item kept, old archive purged, tombstone written for an ex-FG item, SKU registry kept) | T3, T4 |
| T11 | be-core | tests, scripts | new `apps/api/src/test/arch/frozen-tables.arch.test.ts` (IM16, AB5), `apps/api/prisma/seed.ts`, `apps/api/prisma/seed-data/`, `apps/api/scripts/backfill-paired-rm.ts` and `apps/api/src/test/scripts/backfill-paired-rm.test.ts` (obsolete: refuse to run), `apps/api/scripts/repair-forecast-percentage-data.ts`, `apps/api/src/test/fixtures/` | `backend-testing`, `backend-database` | IM16, D01 | `bun run --cwd apps/api check:arch` (frozen-table test fails first on a seeded write); seed runs twice with no change on a `_test` database | T3–T10 |
| T12 | be-forecast | service | `apps/api/src/modules/application/forecast/forecast.percentage.engine.ts`, `forecast/internal/`, `forecast/settings/`, `forecast/forecast.service.ts`, `apps/api/src/test/forecast/` (root files, `settings/`), `apps/api/src/test/reports/forecast-reports.service.test.ts` | `backend-endpoint`, `backend-testing` | IM3, IM8, D09 | `bun run --cwd apps/api test src/test/forecast/forecast src/test/forecast/settings src/test/reports/forecast-reports.service.test.ts` (fails first: eligibility = active FG role and `ACTIVE`; stock from `item_stocks`); scoped typecheck (N1) | T2 |
| T13 | be-forecast | service, endpoint | `forecast/recipe/` (service, BOM, read, export, materials, import), `apps/api/src/test/forecast/recipe/` | `backend-endpoint`, `import-pipeline`, `backend-testing` | D14, IM4, IM14 | `bun run --cwd apps/api test src/test/forecast/recipe` (fails first: recipe item equal to its own FG refused; sorted item lock A→B and B→A); scoped typecheck (N1) | T2 |
| T14 | be-forecast | service | `forecast/rm/` (internal planning, run, anchor group, history, note, open PO, work order), `apps/api/src/test/forecast/rm/` | `backend-endpoint`, `backend-jobs`, `backend-testing` | IM13, D09, D14 | `bun run --cwd apps/api test src/test/forecast/rm` (fails first: AC3 counted once, own usage history without recipe, anchor member stock = item balance, `NEW_LAUNCHING` and `DISCONTINUE` excluded, RM_ENGINE stored forecast); scoped typecheck (N1); baseline output check of IM-RMF-C03 recorded in the ledger | T12, T13 |
| T15 | be-forecast | service | `forecast/discontinue/`, `apps/api/src/test/forecast/discontinue/` | `backend-endpoint`, `backend-testing` | IM3 | `bun run --cwd apps/api test src/test/forecast/discontinue` (fails first: `DISCONTINUE` read from `items.status`); scoped typecheck (N1) | T12 |
| T16 | be-ops | service, endpoint | `apps/api/src/modules/application/prodev/`, `apps/api/src/test/prodev/` | `backend-endpoint`, `backend-auth`, `backend-testing` | IM3, IM12, D14 | `bun run --cwd apps/api test src/test/prodev` (fails first: projection creates an FG-only item `NEW_LAUNCHING`; adoption refuses an item with an active RM role; finish re-checks under the item lock; FAVOURITE gone); scoped typecheck (N1) | T2 |
| T17 | be-ops | service, endpoint | `apps/api/src/modules/application/purchase/` (internal, po, amend, approval, candidates, receipt, suppliers), `apps/api/src/test/purchase/`, `apps/api/src/test/suppliers/` | `backend-endpoint`, `backend-testing` | IM9, IM15, D03, D14 | `bun run --cwd apps/api test src/test/purchase src/test/suppliers` (fails first: AC9, fractional line of an FG item refused on create, amend, and cancel; receipt through the ledger); scoped typecheck (N1) | T2 |
| T18 | be-ops | service | `apps/api/src/modules/application/qc/` (incoming, handover, issue, internal), `apps/api/src/test/qc/` | `backend-endpoint`, `backend-testing` | IM9, IM10, IM18, D12, D14 | `bun run --cwd apps/api test src/test/qc` (fails first: AC4 same-item transfer, AC10 legacy reverse through `item_legacy_refs`, whole quantity for an FG item); scoped typecheck (N1) | T2 |
| T19 | be-ops | service | `apps/api/src/modules/application/outlet/` (stock, safety-stock, upload, view), `apps/api/src/test/outlet/` | `backend-endpoint`, `backend-testing` | IM3, IM8 | `bun run --cwd apps/api test src/test/outlet` (fails first: outlet stock from `item_stocks`, status rank on `ItemStatus`); scoped typecheck (N1) | T2 |
| T20 | be-ops | endpoint | `apps/api/src/modules/integration/` (catalog, outlet-stock, stock-document), `apps/api/src/lib/integration-catalog.ts`, `apps/api/src/test/integration/` with baseline fixtures | `backend-endpoint`, `backend-auth`, `backend-testing` | H04, H06, S24, IM22, IM23 | `bun run --cwd apps/api test src/test/integration` (fails first: AC8 shape and value map, AC11 tombstone from an old watermark, AC16 cleaned SKU 422 and removed role accepted, tombstone filter before page limit); scoped typecheck (N1) | T2, T10 |
| T21 | fe | api-client | `apps/web/src/features/inventory/fg/` (service, queries, `use.fg.ts`), `apps/web/src/features/inventory/rm/` (service, queries, hooks), `apps/web/src/lib/rm-cache.ts`, `apps/web/src/test/inventory/` (logic) | `frontend-api-client`, `frontend-testing` | FA02, FQ07, FD05, IM20, L165 | `bun run --cwd apps/web test:logic src/test/inventory` (fails first: role add and remove mutations; every item mutation invalidates the FG and RM roots; `sku` field) | T1 |
| T22 | fe | ui, form | `apps/web/src/features/inventory/fg/components/` (table, toolbar, row actions, role dialogs, status labels, SKU label; paired RM section and paired stock setting removed), `apps/web/src/test/inventory/fg/` (ui) | `frontend-design`, `frontend-forms`, `frontend-ui`, `frontend-testing` | DS-F01, DS-F02, DS-F04, DS-W01, DS-N01, FU10 | `bun run --cwd apps/web test:ui src/test/inventory/fg` (role actions hidden without the key, ConfirmDialog wording of ui.md); visual: Daftar Produk | T21 |
| T23 | fe | ui, form | `apps/web/src/features/inventory/rm/components/`, `apps/web/src/test/inventory/rm/` (ui) | `frontend-design`, `frontend-forms`, `frontend-ui`, `frontend-testing` | DS-F01, DS-W01, FU10 | `bun run --cwd apps/web test:ui src/test/inventory/rm`; visual: Daftar RM | T21 |
| T24 | fe | ui | `apps/web/src/features/inventory/fg/stock/` (HOLD column), `apps/web/src/features/outlet/safety-stock/`, `apps/web/src/features/forecast/rm/`, `apps/web/src/features/forecast/settings/`, `apps/web/src/features/purchase/po/`, `apps/web/src/features/qc/handover/`, their tests under `apps/web/src/test/` | `frontend-ui`, `frontend-api-client`, `frontend-testing` | FU10, FA02 | `bun run --cwd apps/web test:ui src/test/outlet src/test/forecast src/test/purchase src/test/qc` and `test:logic` for the same folders; `bun run check:parity`; visual: Stok FG HOLD column | T21 |
| T25 | docs | docs | `docs/modules/inventory/item-master/` (status `implemented`), `docs/modules/inventory/fg/README.md`, `docs/modules/forecast/paired-fg-stock/README.md` (superseded), `docs/modules/forecast/anchor-group/README.md`, `docs/modules/qc/handover-to-fg/README.md`, `docs/modules/prodev/README.md`, `docs/product-context.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `docs/testing/item-master-fe-uit.md`, new `docs/testing/item-master-release-runbook.md` (flow.md#release, AC17), `.agents/skills/backend-dev-flow/references/rules/data.md` and `.agents/skills/backend-database/SKILL.md` (D07 text), the impact checklist | `module-documentation`, `lessons-learned` | D07, H06 | links resolve; status `implemented`; `bun run --cwd apps/api postman:validate`; `bun .agents/skills/lessons-learned/scripts/lessons.ts check`; runbook dry run on a copy of production recorded in the ledger (AC17); runs before the whole-branch CODE review | T1–T24 |

Notes (only decisions a skill template cannot show):

- **N1 — red window.** T1 retargets every child FK and replaces the FG and RM models in the Prisma client. From the contract SHA until the last `be-*` task, `bun run --cwd apps/api typecheck` fails outside the files already moved. Each `be-*` task checks only its own paths: run `bunx tsc --noEmit -p apps/api` and confirm that no error line names a path of the task (the worker pastes the filtered count, 0, in its report). The full API gate must be green before the security checkpoint of each `be-*` track and at O7. The web typecheck reads `apps/api/dist/rpc.d.ts`, so `fe` types against the `@erp/shared` DTOs of T1 until the merge.
- **N2 — T1 migrations.** Three folders, one logical change each (D01), applied in this order: tables and enums (additive); backfill (preconditions BF-P1..BF-P11 raise and abort, mapping, registry, legacy refs, KA-0.4MM tombstone); FK retarget (data.md#fk-graph, steps 2–5). The worker writes the backfill and retarget SQL by hand in `--create-only` folders with later timestamps (L072). The migration test runs on the real tables in one rolled-back transaction (L021).
- **N3 — lock helper.** `item-lock.ts` takes every item id of an operation, sorts them, and runs one `SELECT … FOR UPDATE` (flow.md#locks step 3). Every writer of T3–T8, T13, T16–T18 calls it before reading roles. `src/lib/` never imports a module (A08).
- **N4 — shared test infrastructure.** T1 owns `apps/api/src/test/setup.ts` and the migration test. Each `be-*` track owns the test folders of its modules. A fixture helper that two tracks need lives in `apps/api/src/test/fixtures/` and belongs to `be-core` (T11); `be-forecast` and `be-ops` read it after `be-core` merges, and create rows through Prisma directly before that.
- **N5 — task size.** T1, T3, and T14 are large. A worker that hits the cost cap ends with `Outcome: checkpoint`; the orchestrator dispatches a continuation on the same task. Still one commit per task.

## Coverage of the module docs (L007)

| Item | Task |
|---|---|
| IM1, IM1a, IM1b, IM21 | T1 (schema, registry, BF-P9), T3, T4, T6 (headers) |
| IM2, IM6, IM7 | T5 |
| IM3, IM5 | T3, T4, T12, T15, T16, T19 |
| IM4 | T2 (helper), every writer task |
| IM8 | T1, T7 |
| IM9 | T2, T5, T7, T8, T17, T18 |
| IM10, IM11 | T2, T7 |
| IM12 | T3, T5, T16 |
| IM13 | T14 |
| IM14 | T13 |
| IM15 | T17 |
| IM16 | T11 (arch test), T3–T20 (no old-table writes) |
| IM17 | T1 |
| IM18 | T1, T18 |
| IM19 | T3, T4, T5, T6 |
| IM20 | T6 (sheets), T21 (web roots) |
| IM22 | T1 (KA), T10, T20 |
| IM23 | T20 |
| AC1, AC2, AC15 | T5; AC1 visual in T22 |
| AC3 | T14 |
| AC4, AC10 | T18 |
| AC5, AC6 | T2 (AC6 also T5) |
| AC7, AC12 | T1 |
| AC8, AC11 | T20 |
| AC9 | T17 |
| AC13 | T7, T24 |
| AC14 | T3, T20 |
| AC16 | T4 (registry), T20 (documents) |
| AC17 | T25 (runbook dry run) |
| AB1, AB3, AB14, AB15 | T5 |
| AB2 | T3 (parallel create, 409 on SKU) |
| AB5 | T11 |
| AB6, AB8 | T6 (AB8 also T8) |
| AB7, AB9, AB10, AB11, AB12, AB13 | T3 (AB10 import revival in T6) |

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `claude:opus` (main executor) | `feature/item-master` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/migration/item-master.migration.test.ts`, `apps/api/src/test/setup.ts`, `packages/shared/src/inventory/`, `packages/shared/src/enums.ts`, the three web narrowing files of T1 (L115). No route (flow §6.2) | other `apps/api/src/`, other `apps/web/` |
| be-core | `claude:opus` | `feature/item-master-be-core` | `apps/api/src/lib/stock-ledger.ts`, `apps/api/src/lib/item-lock.ts`, `apps/api/src/lib/fg-slug.ts`, `apps/api/src/lib/get-or-create.ts`, `apps/api/src/modules/application/inventory/`, `master/fg-category/`, `master/rm-category/`, `master/size/`, `warehouse/`, `apps/api/src/worker.ts`, `apps/api/src/config/queue.ts`, `apps/api/src/test/{lib,inventory,master,warehouse,arch,fixtures,scripts}/`, `apps/api/src/test/reports/{master-reports.*,stock-issuance-reports.*}`, `apps/api/prisma/seed.ts`, `apps/api/prisma/seed-data/`, `apps/api/scripts/backfill-paired-rm.ts`, `apps/api/scripts/repair-forecast-percentage-data.ts`; after the contract SHA also `schema.prisma`, `migrations/`, `packages/shared/src/inventory/` (a change pauses `fe`) | `apps/web/`, `forecast/`, `prodev/`, `purchase/`, `qc/`, `outlet/`, `integration/` |
| be-forecast | `claude:opus` | `feature/item-master-be-forecast` | `apps/api/src/modules/application/forecast/`, `apps/api/src/test/forecast/`, `apps/api/src/test/reports/forecast-reports.service.test.ts` | `apps/web/`, `packages/`, `prisma/`, `apps/api/src/lib/`, other modules |
| be-ops | `claude:opus` | `feature/item-master-be-ops` | `apps/api/src/modules/application/{prodev,purchase,qc,outlet,suppliers}/`, `apps/api/src/modules/integration/`, `apps/api/src/lib/integration-catalog.ts`, `apps/api/src/test/{prodev,purchase,qc,outlet,integration,suppliers}/` | `apps/web/`, `packages/`, `prisma/`, other `apps/api/src/lib/` files, other modules |
| fe | `claude:sonnet` | `feature/item-master-fe` | `apps/web/src/features/{inventory,outlet/safety-stock,forecast/rm,forecast/settings,purchase/po,qc/handover}/` (except the T1 narrowing files until the contract SHA), `apps/web/src/lib/rm-cache.ts`, `apps/web/src/test/{inventory,outlet,forecast,purchase,qc,lib}/`, `apps/web/src/routeTree.gen.ts` | `apps/api/`, `packages/` |
| docs | orchestrator (this session) | `feature/item-master`, after the tracks merge | every file of T25, the plan ledger, `docs/prd/README.md` | `apps/*/src/`, `packages/` |

No permission key is added, so `fe` does not own `permission-scopes.ts`. `be-core` merges first in O7 because `be-forecast` and `be-ops` read its `item-lock.ts` and ledger (they depend on T2 and branch from the T2 commit, see Fork SHA).

## Execution Context

- Execution mode: `PENDING`
- Transport: `cli`
- Orchestrator: `claude:claude-opus-5-5` (this session)
- Doc author: `claude:claude-opus-5-5` (this session)
- Doc reviewer: `codex:gpt-6.1-sol` effort high
- Main executor (contract + be): `claude:opus` (contract, be-core)
- Parallel executors: be-forecast = `claude:opus`, be-ops = `claude:opus`, fe = `claude:sonnet`
- Code reviewer: `codex:gpt-6-luna` effort medium
- Review cap: 5 per stage (Full)
- Cost cap per Claude worker launch: $30 (`--max-budget-usd`)
- Finish: stop before push
- GitHub tracking: no
- Team mode: solo
- Contract SHA: `PENDING`
- Fork SHA (track worktrees start here): `PENDING` (be-core and fe from the contract SHA; be-forecast and be-ops from the be-core T2 commit)
- Base commit: `PENDING`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): `PENDING` (O3)

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| design | – | codex:gpt-6.1-sol high | 142c270a4 → b653dcf39 | DESIGN review r1–r6 (r6 fix-only) | closed at the cap; F36, F37 by user decision | `docs/reviews/2026-11-14-item-master-design-r1.md` … `-r6.md` |
