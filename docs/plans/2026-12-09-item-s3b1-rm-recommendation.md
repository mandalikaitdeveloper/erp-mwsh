# Plan: item slice S3b-1 — RM Recommendation on items (FG mode)

Date: 2026-12-09 · Branch: `feature/item-s3b-rm-recommendation` (flow §2.0) · Tier: Full
Modules: [forecast rm-items](../modules/forecast/rm-items/README.md) ([ui](../modules/forecast/rm-items/ui.md),
[api](../modules/forecast/rm-items/api.md), [data](../modules/forecast/rm-items/data.md),
[flow](../modules/forecast/rm-items/flow.md)), [ADR 0029](../architecture/0029-item-key-on-legacy-tables.md)

## Change brief

RM Recommendation moves from `raw_materials` to items in place, FG mode first (README BR1–BR21; S3b-2 = BR22–BR27,
own plan after this PR merges). One migration gives the eleven RM planning tables `item_id` and `item_type`; old RM
rows keep `rm_id` (BR2, `data.md`). The read path plans RM items and FG items with "Rencanakan Pembelian" from the
S8 item FG forecast × the item recipe, converted by the item unit conversion (BR4–BR7), with the live item stock as
one "Stok" value (BR8) and Open PO 0 until S4 (BR9). Groups come from `item_suppliers` and the KT/KA SKU prefixes
(BR10, BR11). The anchor group feature goes (BR12). Work Orders, notes, overrides, visibility, corrections, and the
RM_GROUP sign-off move to item keys (BR13–BR16); Prodev, Discontinue, and Purchase keep the legacy helpers until S4
and S9 (BR21, `flow.md` → Legacy helpers). Recommendation Sementara moves with the rest (BR18). The contract names an
item by `item_id` (BR19). Non-goals: RM_ENGINE mode (S3b-2), PO and QC (S4), Prodev and Discontinue (S9), the S12
script. Intended differences: README ID1–ID8. Precondition: the back-merge of main #843 (Sementara pages,
`temporary_view`) is merged into `staging`, and this branch merges `origin/staging` before T4 (N1).

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA. One holder holds every position
(mikaeladityan.99@gmail.com); the orchestrator session asks the boundary question at each hand-off.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | mikaeladityan.99@gmail.com | T1–T3 | Ready stop passed (2026-12-09); SA hand-off note in README `## Ready` | ARC |
| ARC | mikaeladityan.99@gmail.com | T4–T6, T23–T25 | Start bundle approved, `self-review ARC` row, contract SHA (T4) with the shared gate green and app type errors only in the N3 callers. After both tracks: anchor schema removal (T23), records (T24) | BE, FE; after T24: QA |
| BE | mikaeladityan.99@gmail.com | T30, T7–T16 | `be` tasks in the ledger, affected tests and API type check green, security evidence, track merged into the branch | ARC |
| FE | mikaeladityan.99@gmail.com | T17–T22 | `fe` tasks in the ledger, affected tests and web type check green, security evidence, track merged into the branch | ARC |
| QA | mikaeladityan.99@gmail.com | T26–T29 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in `branch-finish` §2, in the QA
holder's session. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/forecast/rm-items/README.md`, `docs/modules/forecast/rm-items/ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-12-09 (`12907860b`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from the SA hand-off note (README `## Ready`) | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | SA hand-off note at `00fe8571c`; next ARC. SA stops | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_rm_planning_item_key/migration.sql`; `packages/shared/src/forecast/rm/{rm-forecast,rm-planning,work-order,note,rm-model-history}.schema.ts` (+ `.schema.test.ts`), `packages/shared/src/forecast/rm/planning-constants.ts` (new: `KERTAS_TESTER_SKU_PREFIXES`, `EXCLUDED_FORECAST_SKUS`) (+ test), `packages/shared/src/forecast/rm/index.ts` | `backend-database`, `backend-endpoint`, `backend-testing` | D01, D02, D11, D13, H01, H06, H07 | One contract-lock commit (L111), two phases (`orchestrator` O4): schema → `migrate diff` or `migrate dev --create-only` by the orchestrator → SQL reviewed per `data.md` → Migration (no `DROP` of data, no row write). From `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; the SQL holds no `UPDATE`, `INSERT`, or `DELETE` (the AC3 test is T30, flow §6.2 step 2: the lock writes nothing under `apps/api/src/`). Then `cd packages/shared && bun test src/forecast/rm` (fail first); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` with errors only in the N3 files (L115, L247). Rehearsal on a clone of the dev DB (data.md) | T5 |
| T30 | be | BE | tests | `apps/api/src/test/migration/rm-planning-item-key.migration.test.ts` (new), the N2 migration tests when an exact constraint list fails, `apps/api/src/test/setup.ts` (N2: explicit deletes of `rm_forecasts`, `rm_safety_stocks`, `rm_forecast_model_decisions` before `items`) | `backend-database`, `backend-testing` | D13, T03 | First `be` task. AC3 test: counts and values kept, `item_id` NULL; CHECKs refuse a row with both keys and a PRODEV row with `item_id`; the item partial unique refuses a second GENERAL row. `bun run --cwd apps/api test:migration` green; `bun run --cwd apps/api test src/test/setup.reset.test.ts` green; API type check shows no error in these files | T6 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, `references/plan-checks.md` greps (N2), every endpoint in `api.md` has a consumer in `ui.md` | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Hand-off: contract SHA, the N3 caller list with type errors, next BE and FE. ARC stops until T16 and T22 | T4, T5 |
| T7 | be | BE | service | legacy readers per N3 part A: `forecast/discontinue/**`, `prodev/{recommendation,work-order,sign-off}/**`, `purchase/po/candidates/**`, `purchase/po/{po.service,approval/approval.service}.ts`, `purchase/internal/purchase-order.shared.ts`, `inventory/rm/**`, `inventory/shared/rm-write.shared.ts`, `forecast/recipe/recipe-bom.shared.ts` (legacy export stays), `forecast/rm/internal/rm-planning.scope.shared.ts` legacy exports (`fetchPlanningGroupMap`, `EXCLUDED_FORECAST_RM_BARCODES`) moved to `forecast/rm/internal/rm-planning.legacy.shared.ts`; tests under `apps/api/src/test/{forecast/discontinue,prodev,purchase,inventory/rm}` only for `rm_id` non-null narrowing | `backend-dev-flow`, `backend-testing` | A02, D03 | Narrow to old rows (`item_id: null` or `rm_id: { not: null }`) with no behavior change (N4). AC26: an old Discontinue Work Order still shows. `bun run --cwd apps/api test src/test/forecast/discontinue src/test/prodev src/test/purchase/po` green; API type check shows no error in these files | T30 |
| T8 | be | BE | service | `forecast/recipe/recipe-bom.item.shared.ts` (new item projection), `apps/api/src/lib/planning/recipe-bom.utils.ts`, `production/recipe/recipe-report.shared.ts` (private copy → shared helper, N5), `apps/api/src/test/forecast/recipe/recipe-bom.item.test.ts` (new), `apps/api/src/test/forecast/rm/fixtures/item-planning.fixture.ts` (new) | `backend-database`, `backend-testing` | D09, D04, T03 | Tests fail first: AC6 (0.4 KG), AC7 (0 and 100), AC15 (`KA-0.6MM` 1 KG), AC9 safety part (Model and Percentage on item rows), AC23 (safety 10 / 30 with `temporary_view`), BOM magnitude guard 400 (BR7). `bun run --cwd apps/api test src/test/forecast/recipe src/test/production/recipe` green; API type check shows no error in these files | T7 |
| T9 | be | BE | service | `forecast/internal/forecast.stock.shared.ts` (item stock reader for FG and RM; S8 `loadLiveItemStock` unchanged for FG), `forecast/rm/internal/rm-planning.item-scope.shared.ts` (new: planned items, group map from `item_suppliers` and category, KT/KA prefixes, excluded SKU), `apps/api/src/test/forecast/rm/rm-planning.item-scope.test.ts` (new), `apps/api/src/test/forecast/forecast.stock.shared.test.ts` | `backend-database`, `backend-testing` | D04, D09 | Tests fail first: AC1 (R1 and C only), AC2 (old RM X absent), AC10 (73), AC11 (0), AC13 (groups), AC14 (TESTER rows; `KA-0.6MM` not in FP Local), AC22 (`FO-ALK` absent). `bun run --cwd apps/api test src/test/forecast/rm/rm-planning.item-scope.test.ts src/test/forecast/forecast.stock.shared.test.ts` green; API type check shows no error in these files | T7 |
| T10 | be | BE | endpoint | `forecast/rm/rm-forecast.{route,controller,service,schema}.ts` (reads), `forecast/rm/internal/rm-planning.{scope,source,read,report,snapshot,utils}.shared.ts`, `forecast/rm/internal/rm-forecast.{read,mapper,db,types}.shared.ts`, `forecast/rm/internal/{rm-open-po,rm-note.read,rm-recommendation-settings}.shared.ts`, tests `apps/api/src/test/forecast/rm/{rm-forecast.routes,rm-forecast.read.shared,rm-forecast.mapper,rm-planning.read,rm-planning.report,rm-planning.scope,rm-planning.source,rm-planning.utils,rm-category-filter,prodev-supply}.test.ts`, `apps/api/src/test/reports/forecast-reports.{routes,service}.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing`, `export-csv`, `print-report` | A01, S01, D05, D09, H06, T03 | Tests fail first: AC1 and AC8 (C need 50, rec 40) through `GET /`, AC9 (49), AC12 (Open PO 0), AC4 list part, `GET /:item_id` 404 for an unknown id and for an FG item without the flag, `sortBy=sku`, CSV and print columns `sku`, `name`, no `in_qc`, AC23 on the list with `temporary_view`, FG Forecast inactive → empty list. Removed paired-stock and anchor read tests listed with their rule (L234). `bun run --cwd apps/api test src/test/forecast/rm src/test/reports` green; API type check shows no error in these files | T8, T9 |
| T11 | be | BE | endpoint | `forecast/rm/rm-forecast.{route,controller,service}.ts` (writes), `forecast/rm/internal/{rm-planning.mutation,rm-work-order,rm-work-order-source,rm-write-eligibility,rm-forecast.mutation}.shared.ts` (finalize, unfinalize, period delete), `forecast/rm/note/**`, tests `apps/api/src/test/forecast/rm/{rm-forecast.mutation.shared,rm-forecast.work-order.service,rm-forecast.work-order-correction.service,rm-forecast.work-order.signature,rm-planning.mutation,rm-reset-work-order-eligibility,rm-write-eligibility,rm-write-eligibility.race,work-order-source,rm-recommendation-settings.routes}.test.ts`, `apps/api/src/test/forecast/rm/note/**` | `backend-endpoint`, `backend-auth`, `backend-database`, `backend-testing` | S01, S02, D03, D12, D13, D14, T07 | Tests fail first: AC17 (one row, one change row with `item_id`), AC21 (409, no revision), AC24 (`DELETE /workorder/:item_id`, 404 unknown id), AC25 (403 without `workorder-write`), AC4 (only item Work Orders), AB3 parallel save → one row. Finalize, unfinalize, and period delete for 2027-01 with an old RM row and an item row in the same tables: only the item row changes (BR3, BR20; test in `rm-forecast.mutation.shared.test.ts`). The held-lock race test of the write gate stays green on item rows (L381). Activity log names the SKU. `bun run --cwd apps/api test src/test/forecast/rm` green; API type check shows no error in these files | T10 |
| T12 | be | BE | service | `forecast/internal/sign-off/{sign-off-content,recommendation-stage,recommendation-gate,sign-off,sign-off.approver}.shared.ts`, `forecast/rm/sign-off/**`, tests `apps/api/src/test/forecast/sign-off/**`, `apps/api/src/test/forecast/rm/sign-off/**`, `apps/api/src/test/purchase/po/candidates/candidates.{service,workflow-gates}.test.ts` | `backend-database`, `backend-testing` | D12, D14, T07 | Tests fail first: AC5 (fingerprint covers R1 only), AC18 (old sign-off STALE, stage DRAFT), AC19 (Prodev sign-off stays VALID), AC20 (item Work Order absent from Kandidat WO), wo-signature BR22 on an item Work Order (409 while DIAJUKAN). `bun run --cwd apps/api test src/test/forecast/sign-off src/test/forecast/rm/sign-off src/test/purchase/po/candidates src/test/prodev/sign-off src/test/forecast/discontinue/sign-off` green; API type check shows no error in these files | T11 |
| T13 | be | BE | endpoint | remove `forecast/rm/anchor-group/**` and its mount in `forecast/rm/rm-forecast.route.ts` or `forecast/forecast.route.ts`; remove `forecast/rm/internal/rm-planning.paired-stock.shared.ts`; tests `apps/api/src/test/forecast/rm/anchor-group/**`, `rm-planning.anchor.test.ts`, `rm-planning.paired-stock*.test.ts` (removed, L234); `item/shared/item-trash.shared.ts` + `apps/api/src/test/item/**` trash test | `backend-endpoint`, `backend-testing` | A01, D11 | Tests fail first: AC16 (`GET /api/app/forecast/rm/anchor-groups` → 404), item permanent delete with an item Work Order or note → 409 `ITEM_HAS_FORECAST`, with only an override row → deleted (Cascade). Each removed test file is listed with the rule it proved (L234). `bun run --cwd apps/api test src/test/item src/test/forecast/rm` green; `bun run --cwd apps/api typecheck` green | T10 |
| T14 | be | BE | tests | `apps/api/src/test/arch/rm-item-readers.arch.test.ts` (new) | `backend-testing` | A02 | Test fails first if a file of `flow.md` → Readers and writers imports a legacy export (`loadBomProjection`, `fetchPlanningGroupMap`, `EXCLUDED_FORECAST_RM_BARCODES`, `loadOperationalRmStock`, `loadQcRmStock`) or reads `rm_stocks`, `fg_recipe_items`, `supplier_materials` (AB1). `bun run --cwd apps/api test src/test/arch/rm-item-readers.arch.test.ts` green | T10, T11, T12, T13 |
| T15 | be | BE | self-review | – | `backend-security-review` | – | `bun run --cwd apps/api typecheck` green; `bun run --cwd apps/api test src/test/forecast src/test/item src/test/prodev src/test/purchase src/test/reports src/test/arch` green; security evidence file `docs/reviews/2026-12-09-item-s3b1-rm-recommendation-be-security.md`; ledger row `self-review BE` | T14 |
| T16 | be | BE | hand-off | – | none (hand-off) | – | Track branch `feature/item-s3b-rm-recommendation-be` merged into the branch after its CODE track review (codex); next ARC. BE stops | T15 |
| T17 | fe | FE | api-client | `apps/web/src/features/forecast/rm/{rm.service,rm.queries,planning.service,use.rm,use.rm-tmp,use.planning,use.planning-report,use.planning-report-sign-off,use.recommendation-bulk,use.source-cache,planning-navigation,planning-state,recommendation-state}.ts`, `apps/web/src/features/forecast/rm/note/*.ts`, `apps/web/src/features/forecast/rm/sign-off/*.ts`, `apps/web/src/test/forecast/rm/**` (logic) | `frontend-api-client`, `frontend-testing` | FA02, FT02, FQ07 | `item_id` and `selected_item_ids` in every request and path (BR19); exact call assertions; `temporary_view` kept on `rm-tmp` calls (BR18). `bun run --cwd apps/web test:logic src/test/forecast/rm` (fails first) green; web type check shows no error in these files. List loading modes unchanged (`ui.md` → List loading mode) | T6 |
| T18 | fe | FE | ui | `apps/web/src/features/forecast/rm/components/**` (list, columns, Kertas Tester, rm-tmp list, Alert for FG Forecast inactive), `apps/web/src/test/forecast/rm/components/**`, `apps/web/src/test/forecast/rm/{paired-fg-stock-cells,paired-fg-stock.labels,paired-fg-stock.report,anchor-role.labels,work-order-po-gap}.test.ts(x)` (removed or rewritten, L234) | `frontend-ui`, `frontend-design`, `frontend-testing` | DS-G02, DS-W01, DS-M, FU08 | UI tests fail first: column "SKU" first, "Nama" with chip FG or RM (AC1), one "Stok" value and no "Di QC" (AC10), Kertas Tester rows KA first then KT, no pack or yield columns (AC14, AC16), no Finalize, Unfinalize, or sign-off on `rm-tmp` (AC23), Alert text when FG Forecast is inactive. `bun run --cwd apps/web test:ui src/test/forecast/rm` green; visual: `/forecast/rm`, `?group=TESTER`, `/forecast/rm-tmp` | T17 |
| T19 | fe | FE | ui | `apps/web/src/features/forecast/rm/components/` dialogs (work-order, recommendation-work-order, work-order-history, need-override, model-history, open-po, total-need, bulk-horizon, finalize, reset) and `apps/web/src/features/forecast/rm/note/components/**`, `apps/web/src/features/forecast/rm/sign-off/components/**`, tests under `apps/web/src/test/forecast/rm/{components,note,sign-off}/**` | `frontend-ui`, `frontend-forms`, `frontend-testing` | FF02, FF05, DS-M | UI tests fail first: dialog title and body name the item by SKU and name (AC17, AC21, AC24), note 409 shows the reload message (AC21). `bun run --cwd apps/web test:ui src/test/forecast/rm` green; visual: Work Order dialog, note dialog | T17 |
| T20 | fe | FE | ui | remove `apps/web/src/features/forecast/settings/{anchor-group-form.schema,anchor-group.queries,anchor-group.service,use.anchor-group}.ts`, `.../components/anchor-group-{form-dialog,preview-dialog,section}.tsx`; edit `settings-page.tsx`; tests `apps/web/src/test/forecast/settings/**` (anchor tests removed, L234) | `frontend-ui`, `frontend-testing` | FA01, DS-W01 | UI test fails first: Settings shows no "Grup Anchor" section (AC16). Removed tests listed with their rule (L234). `bun run --cwd apps/web test:ui src/test/forecast/settings` green; visual: `/forecast/settings` | T6 |
| T21 | fe | FE | self-review | – | `frontend-security-review` | – | `bun run --cwd apps/web typecheck` green; `bun run --cwd apps/web build` green; each `ui.md` Elements row and permission matrix line checked against its component (L230); `bun run check:parity` (warnings only); security evidence file `docs/reviews/2026-12-09-item-s3b1-rm-recommendation-fe-security.md`; ledger row `self-review FE` | T18, T19, T20 |
| T22 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `feature/item-s3b-rm-recommendation-fe` merged into the branch after its CODE track review (codex); next ARC. FE stops | T21 |
| T23 | contract | ARC | shared contract | remove `packages/shared/src/forecast/rm/anchor-group.schema.ts` (+ `.schema.test.ts`), its export in `index.ts`, and `RmAnchorRoleSchema` use in `rm-planning.schema.ts` | `backend-endpoint` | H06 | Runs after T16 and T22 merge (L246). `bun run --cwd packages/shared gate`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` green; `bun scripts/check-parity.ts --strict` | T16, T22 |
| T24 | docs | ARC | docs | `docs/modules/forecast/rm-items/`, `docs/modules/forecast/README.md`, `docs/modules/forecast/anchor-group/README.md` (status: removed in S3b), `docs/modules/item/slices-todo.md` (S3b-1 done), `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Links resolve; status `implemented` for BR1–BR21; PRD row `qa`, `Next: QA`; `bun run --cwd apps/api postman:validate`; `bun scripts/check-parity.ts --strict`; committed before the CODE branch review | T23 |
| T25 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA. ARC stops | T24 |
| T26 | qa | QA | black box | `docs/qa/2026-12-09-item-s3b1-rm-recommendation.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC1–AC26, with negative and permission cases; live browser on a QA database with RM and FG items, recipes with units, conversions, suppliers, item stock, and S8 item forecasts; every row PASS | T25 |
| T27 | qa | QA | white box | `docs/qa/2026-12-09-item-s3b1-rm-recommendation.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR21 with `path:line` and its test; security evidence files PASS; CODE branch review `APPROVED` | T25 |
| T28 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` (codex) | T26, T27 |
| T29 | qa | QA | hand-off | `docs/qa/2026-12-09-item-s3b1-rm-recommendation.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish` (push + draft PR to `staging` + CI check), end stop to the user | T28 |

T4 is the contract lock: one commit for the migration and the shared schemas (L111). T23 removes the anchor schema
only after both tracks merge (L246).

Notes:
- N1 (precondition). The back-merge PR of main #843 (`chore/back-merge-forecast-fg-tmp`) brings `/forecast/rm-tmp`,
  `use.rm-tmp.ts`, and `temporary_view` on the old RM code into `staging`. Before T4 the orchestrator merges
  `origin/staging` into this branch (`git merge --no-ff`, default subject) and records the SHA as `Base commit`.
  T8, T10, T17, and T18 then move that code to items. Without the back-merge, T4 does not start.
- N2 (plan-checks greps, run 2026-12-09). Constraint-name tests (L148): `apps/api/src/test/migration/{forecast-discontinue,prodev,recommendation-sign-off.migration,rm-forecast-buffer,rm-forecast-period-check.migration,rm-planning-notes,rm-planning-visibility,rm-recommendation,rm-work-order-correction-history}.test.ts` name these tables; T30 runs them and fixes an exact list that the new CHECKs break. Restrict FK cleanup (L290): `apps/api/src/test/setup.ts` deletes Work Orders, changes, corrections, notes, revisions, and overrides (`:98-118`) before `items` (`:172`), but `rm_forecasts`, `rm_safety_stocks`, and `rm_forecast_model_decisions` go only through the RM cascade; item rows need explicit deletes before `items` (T30). Tests outside the module that assert `rm_slug`, `rm_code`, `in_qc_quantity`, `paired_fg_stock`, or anchor fields (L174): the API lists in T7, T10, T12; web hits outside `features/forecast/rm` are Discontinue and Prodev, which keep their own schemas (N3).
- N3 (lock callers, L115). The lock makes `rm_id` nullable on eleven tables and renames the RM DTO identity fields
  (BR19). A shared schema that Discontinue, Prodev, or Purchase imports keeps its old shape; S3b adds the item field
  beside it or a new item schema (`api.md` → Contract rule). Expected type errors after T4: part A (legacy readers,
  T7) `forecast/discontinue/**`, `prodev/**`, `purchase/**`, `inventory/rm/**`, `inventory/shared/rm-write.shared.ts`,
  `forecast/recipe/recipe-bom.shared.ts`; part B (moved readers, T8–T13) the files of `flow.md` → Readers and writers
  and `item/shared/item-trash.shared.ts`; part C (web, T17–T20) `features/forecast/rm/**`, `features/forecast/settings/**`.
  Any error outside these lists fails T4; the orchestrator assigns it to a task here before T6.
- N4 (legacy helpers, `flow.md` → Legacy helpers). The legacy exports keep their behavior for Prodev, Discontinue,
  and Purchase. Their queries on the eleven tables add `item_id: null` (old rows only). T14 forbids them in S3b readers.
- N5 (unit helper). `quantityInItemUnit` (`packages/shared/src/lib/unit-ratio.ts:145`) is the one conversion path.
  `recipe-report.shared.ts:119,145` holds a private copy; T8 replaces it with the shared helper and keeps the
  production recipe tests green. No new conversion helper (DRY, Coding guidelines 3).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC (contract executor) | `feature/item-s3b-rm-recommendation` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `packages/shared/src/forecast/rm/` (team mode: ARC keeps these after the lock) | `apps/web/`, `apps/api/src/modules/` |
| be | BE (be executor) | `feature/item-s3b-rm-recommendation-be` | `apps/api/src/modules/application/{forecast,item,prodev,purchase,inventory,production/recipe}/`, `apps/api/src/lib/planning/recipe-bom.utils.ts`, `apps/api/src/test/{forecast,item,prodev,purchase,inventory,production,reports,arch,golden,migration}/`, `apps/api/src/test/setup.ts` | `apps/web/`, `packages/`, `apps/api/prisma/` |
| fe | FE (fe executor) | `feature/item-s3b-rm-recommendation-fe` | `apps/web/src/features/forecast/{rm,settings}/`, `apps/web/src/app/(application)/forecast/{rm,rm-tmp}.tsx`, `apps/web/src/test/forecast/{rm,settings}/`, `apps/web/src/routeTree.gen.ts` | `apps/api/`, `packages/` |
| docs | ARC (orchestrator session) | `feature/item-s3b-rm-recommendation`, after the tracks merge | `docs/modules/forecast/`, `docs/modules/item/slices-todo.md`, `docs/prd/README.md`, Postman collection, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | QA | `feature/item-s3b-rm-recommendation`, after the records commit | `docs/qa/2026-12-09-item-s3b1-rm-recommendation.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (Full execution; start bundle approved by the user 2026-12-09; executors contract, be, fe = claude:sonnet confirmed)
- Transport: `orca` (workers through `orca worker-start`; codex reviewers through the `cli` read-only row)
- Orchestrator: `claude:opus-5.5` (this session)
- Doc author: `claude:opus-5.5`
- Doc reviewer: `codex:gpt-6-luna` effort medium
- Main executor (contract): `claude:sonnet` (user, `start-feature` step 4, 2026-12-09)
- Parallel executors: `be = claude:sonnet; fe = claude:sonnet` (user, 2026-12-09). No task starts before the start bundle approves the plan and records the execution mode (flow §5)
- Per-position fields: `SA executor = claude:opus-5.5; Contract executor = claude:sonnet; be run shape = pipeline worker; fe run shape = pipeline worker; Code reviewer (branch) = codex:gpt-6-luna medium; QA final reviewer = codex:gpt-6-luna medium`
- Code reviewer: `codex:gpt-6-luna` effort medium; fallback `codex:gpt-6.1-terra` effort high (same family as the primary; user choice 2026-12-09)
- Review cap: 3
- Finish: push + draft PR + CI check
- GitHub tracking: yes
- Team mode: team
- Positions: `SA=mikaeladityan.99@gmail.com; ARC=mikaeladityan.99@gmail.com; BE=mikaeladityan.99@gmail.com; FE=mikaeladityan.99@gmail.com; QA=mikaeladityan.99@gmail.com`
- QA report: `docs/qa/2026-12-09-item-s3b1-rm-recommendation.md` (black box AC1–AC26; white box BR1–BR21)
- Contract SHA: `PENDING`
- Fork SHA (track worktrees start here): `PENDING`
- Base commit: `PENDING` (N1: merge of `origin/staging` after the back-merge)
- Environment per track (O3, 2026-12-09; Redis 6382 started for this job without persistence, because 6379 indexes 3–15 hold data, L105): contract = `flamboyan_s3b_contract` / `flamboyan_s3b_contract_test`, Redis 6382 DB 0 / 1, API 3310 (feature worktree); be = `flamboyan_s3b_be` / `flamboyan_s3b_be_test`, Redis 6382 DB 3 / 2, API 3311 (be worktree, set up at O5); fe = no database, Vite 3013 for browser QA. Parallel suite: test Redis 6380 by worker index (ADR 0011). One runner per slot

## GitHub

- Milestone: #73
- Phase issues: SA #844 (closed at the SA hand-off), ARC #845, BE #846, FE #847, QA #848
- Issues: contract #849, be #850, fe #851, docs #852, qa #853
- Branch cleanup: ask after merge (repo setting off, `POLICY.md`); a `keep` choice is a ledger `cleanup` row

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus-5.5 | `12907860b` → `00fe8571c` | README `## Ready` SA hand-off note | PASS | Every 2026-12-09 answer in a BR, AC, or `ui.md`; ASSUMPTION A1–A3; Elements and matrix complete |
| review-DESIGN | r1 | codex:gpt-6-luna medium | `00fe8571c` | `codex exec -s read-only` | REVISE (1 medium, 1 low) | `docs/reviews/2026-12-09-item-s3b-rm-recommendation-design-r1.md` |
| review-DESIGN | r2 | codex:gpt-6-luna medium | `0556bad84` | `codex exec -s read-only` (delta) | APPROVED (0 open) | `docs/reviews/2026-12-09-item-s3b-rm-recommendation-design-r2.md` |
| self-review ARC | T5 | claude:opus-5.5 | `fb35f7577` → plan commit | plan checklist; `references/plan-checks.md` greps (N2) | PASS | Every task has Owner, REQUIRED SKILL, Rules, Verification; AC1–AC26 and BR1–BR21 map to a task; no path in two tracks; every `api.md` endpoint has a `ui.md` consumer (`/export` via `use.planning-report.ts`); N2 hits assigned to T4 |
| review-PLAN | r1 | codex:gpt-6-luna medium | `9fab84ab8` | `codex exec -s read-only` | REVISE (2 medium) | `docs/reviews/2026-12-09-item-s3b-rm-recommendation-plan-r1.md`; lesson L520 |
| review-PLAN | r2 | codex:gpt-6-luna medium | `126ea0d70` | `codex exec -s read-only` (delta) | APPROVED (0 open) | `docs/reviews/2026-12-09-item-s3b-rm-recommendation-plan-r2.md` |
| readiness | O3 | claude:opus-5.5 | `1106707df` | probes: codex luna read-only (4 review rounds this session); orca claude sonnet worker (probe 2026-12-05, Claude 2.1.332, `docs/testing/agent-transport-probes.md:53`) | PASS | DBs created and migrated (contract); Redis 6382 PONG |
