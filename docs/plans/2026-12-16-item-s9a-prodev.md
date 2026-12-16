# Plan: item slice S9a — Prodev on items

Date: 2026-12-16 · Branch: `feature/item-s9-prodev` (flow §2.0) · Tier: Full
Modules: [prodev items](../modules/prodev/items/README.md) ([ui](../modules/prodev/items/ui.md),
[api](../modules/prodev/items/api.md), [data](../modules/prodev/items/data.md), [flow](../modules/prodev/items/flow.md)),
[discontinue items](../modules/forecast/discontinue-items/README.md) (contract and shared readers only),
[ADR 0029](../architecture/0029-item-key-on-legacy-tables.md), [ADR 0030](../architecture/0030-cross-feature-imports-two-lanes.md) (edge E6)

Order: plan 1 of 2 on one branch. [S9b](2026-12-16-item-s9b-discontinue.md) runs beside it. This plan holds the one
contract lock for both slices (T4), the shared backend readers of both slices (T13, T14), the records (T22, T23), and
the joint QA (T25–T28). One PR into `staging` at the end.

## Change brief

Prodev moves from `finish_goods`, `fg_recipes`, `fg_issuances`, and `raw_materials` to items, in place (README →
Purpose). One migration `<ts>_prodev_item_key` serves S9a and S9b ([data.md → Migration](../modules/prodev/items/data.md#migration-data-preserving),
[S9b data](../modules/forecast/discontinue-items/data.md)): the member PK moves to `id`, the Prodev tables and
`discontinue_anchors` get item keys with their CHECKs and FKs, the PRODEV and DISCONTINUE item partial uniques come in,
and `rm_work_orders_item_source_check` leaves; no row is written. The `@erp/shared` contracts of `prodev` and
`forecast/discontinue` name items by `item_id` with `sku` and `name` (api.md → Contract rule, H06 breaking for the web
only). A Projection creates `NEW_LAUNCHING` FG items from ACTIVE reference items through the batched helper
`item/item-create.shared.ts` (edge E6), writes member recipes through `src/lib/recipe-write.ts` (batched, one
multi-member loop check, BR7, BR20), copies sales from item issuance (BR6), and moves removed created items to Trash
(BR17). Prodev need, Recommendation, corrections, Work Orders, finish, and sign-off run on items (BR8–BR11, BR15, BR18).
The item, production recipe, and Forecast Settings writers refuse a change to an `OPEN` member (BR14). The FG item run
gets the sales copy seed back (BR16), RM Recommendation gets the Prodev reservation and finished supply on items
(BR13), and the item PO Candidate lists PRODEV and DISCONTINUE item Work Orders (BR12, S9b BR11). Design: DESIGN review
closed APPROVED at `f2666bf93` ([r1](../reviews/2026-12-16-item-s9-design-r1.md), [r2](../reviews/2026-12-16-item-s9-design-r2.md),
[r3](../reviews/2026-12-16-item-s9-design-r3.md)). Non-goals: README → Non-goals (no pick of existing `NEW_LAUNCHING`
items, no purchase data on Prodev items, old FG and RM tables untouched, the old FG guard stays on old rows).

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA. One holder holds every position
(mikaeladityan.99@gmail.com, GitHub `mikaeladityan`); the orchestrator session asks the boundary question at each hand-off.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | mikaeladityan.99@gmail.com | T1–T3 | Ready stop passed (`6a5d0e105`); SA hand-off note in README `## Ready` (`440dd5590`) | ARC |
| ARC | mikaeladityan.99@gmail.com | T4–T6, T22–T24 | Start bundle approved, `self-review ARC` row, contract SHA (T4) with the shared gate green, the API and web type errors only in the N3 callers. Records after both plans' tracks merge (T22, T23) | BE and FE of both plans (T6); after T24: QA |
| BE | mikaeladityan.99@gmail.com | T7–T17 | `be` tasks in the ledger, affected tests and API type check green, security evidence, track merged into the branch; T15 after both BE tracks merge | ARC |
| FE | mikaeladityan.99@gmail.com | T18–T21 | `fe` tasks in the ledger, affected tests and web type check green, security evidence, track merged into the branch | ARC |
| QA | mikaeladityan.99@gmail.com | T25–T28 | CODE branch review `APPROVED`, joint QA report PASS (S9a and S9b), no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in `branch-finish` §2, in the QA
holder's session. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/prodev/items/README.md` (BR1–BR20, AC1–AC29, AB1–AB6), `docs/modules/prodev/items/ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-12-16 (`6a5d0e105`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from the SA hand-off note (README `## Ready`, `440dd5590`) | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | SA hand-off note at `440dd5590`; next ARC. SA stops | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma` (N1), `apps/api/prisma/migrations/<ts>_prodev_item_key/migration.sql`; `packages/shared/src/prodev/{prodev.fields,options.schema,projection.schema,forecast.schema,recommendation.schema,work-order.schema,finish.schema}.ts` with their `.schema.test.ts`; `packages/shared/src/forecast/discontinue/discontinue.schema.ts` and `discontinue.schema.test.ts`; `packages/shared/src/item/item.schema.ts` and its test (additive optional `prodev_projection` on the FG item detail, N2) | `backend-database`, `backend-module` | D01, D13, H01, H06, L212 | One contract-lock commit (L111), two phases (`orchestrator` O4, N1): schema edit → `migrate diff --script` (non-interactive session, L085) into the migration file → SQL reviewed against data.md (no unintended `DROP`; old rows pass every CHECK). Then from `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration` (the existing migration tests may fail only at `forecast-discontinue.test.ts:213-219`, fixed in T7). Then `cd packages/shared && bun test src/prodev src/forecast/discontinue src/item` (new cases fail first); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` with errors only in the N3 callers (flow §6.2 step 4, L247) | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, `references/plan-checks.md` greps (N4), every endpoint of `api.md` has a consumer in `ui.md` | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Hand-off: contract SHA (= Fork SHA of both plans), the N3 caller list with its type errors, next BE (T7, S9b T6) and FE (T18, S9b T11). ARC stops until T17, T21, S9b T10, S9b T14 | T4, T5 |
| T7 | be | BE | tests | `apps/api/src/test/migration/prodev-item-key.migration.test.ts` (new), `apps/api/src/test/migration/forecast-discontinue.test.ts` (`:213-219` period key list), `apps/api/src/test/migration/prodev.test.ts` (member PK) | `backend-database`, `backend-testing` | D01, D13, T03 | First `be` task. Migration test on a seeded old Projection (members, copies, forecasts, corrections, a PRODEV Work Order) and an old anchor with a DISCONTINUE Work Order: counts and sample values equal before and after; each new CHECK rejects its broken row (owner, pair, reference pair, type FG, anchor owner) with 23514; a composite FK rejects an RM item as a member; the PRODEV and DISCONTINUE item partial uniques reject a second row (23505); an item Work Order with source PRODEV now inserts. `bun run --cwd apps/api test:migration` green; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` shows errors only in the N3 callers | T6 |
| T8 | be | BE | lib, item | `apps/api/src/lib/recipe-write.ts` (`replaceRecipes` batched, a multi-member loop check over `readReachableLoopEdges`, a `NEW_LAUNCHING` target option, N5), `apps/api/src/modules/application/item/item-create.shared.ts` (new, extracted from `item/item.service.ts` near `:565`, batched, N6), `apps/api/src/modules/application/item/item.service.ts`, `apps/api/src/test/arch/s1-allowed-edges.ts` (E6 entry), `apps/api/src/test/lib/recipe-write.test.ts`, `apps/api/src/test/production/recipe/recipe.loop.test.ts` (multi-member case) | `backend-database`, `backend-testing`, `backend-code-review` | A02, A08, D09, D14 | Tests fail first: `replaceRecipes` writes three recipes in 4 statements (query count) with units and `use_size_calc`; a loop A→B→A across two recipes of one batch is refused with the existing loop error. Existing tests green unchanged: `bun run --cwd apps/api test src/test/item src/test/production src/test/lib/recipe-write.test.ts src/test/arch` (no behavior change of the item create, L234); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | service | `apps/api/src/modules/application/prodev/options/**`, `apps/api/src/modules/application/prodev/internal/{prodev.fg.shared,prodev.lock.shared,prodev.role.utils,prodev.code.utils}.ts`, `apps/api/src/test/prodev/options/options.service.test.ts`, `apps/api/src/test/prodev/prodev.fixtures.ts`, `apps/api/src/test/prodev/prodev.seed.ts` (item fixtures; item deletes after Prodev rows, L290) | `backend-endpoint`, `backend-database`, `backend-testing` | A04, D09, H01, S10 | Tests fail first: AC2 (Trash reference member hidden), AC3 (DISCONTINUE reference → 400, route part in T11), AC6 (`PW110E-MAG`; `DIFFUSER-MAG`), AC8 (adoptable group of 3 `NEW_LAUNCHING` items; not with an ACTIVE member; not a group used by any Projection), BR2 reference groups of ACTIVE items with sales from item issuance, `component-options` follows the production recipe lookup rule, `reference-items/:item_id/recipe` returns lines with units and `use_size_calc` and 400 over 100 lines (ID7). `bun run --cwd apps/api test src/test/prodev/options` green; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` | T8 |
| T10 | be | BE | service | `apps/api/src/modules/application/prodev/projection/{projection.service,projection.controller,projection.route}.ts` (create, edit, delete, detail, list; not `finish.service.ts`), `apps/api/src/test/prodev/projection/projection.service.test.ts`, `apps/api/src/test/prodev/projection/projection.lock.test.ts` (new) | `backend-endpoint`, `backend-database`, `backend-testing` | A02, D09, D12, D14, S10, S11 | Tests fail first: AC4 (copied product data and forecast params incl. both distribution params, gender from Step 1, `plan_purchase` off, no supplier), AC5 and AB1 (strict body; route part in T11), AC7 (SKU of a Trash item → 400 at the row), AC9 (sales copy 100 and 80), AC10 (recipe lines with units copied and saved), AB2 (recipe of a non-member `NEW_LAUNCHING` item → 400), AC23 (adopted member removal 400; created member → Trash), AC28 (old Projection 404 on every `/projections/:id` route of this task), BR1 old member rows hidden in list and detail; query count of a 20-member save is constant (D09); held-lock tests (N7): a Projection save holding the BR20 locks blocks a production recipe save of a component and an item status edit of a member until commit, with no deadlock. `bun run --cwd apps/api test src/test/prodev/projection` green; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` | T9 |
| T11 | be | BE | service, endpoint | `apps/api/src/modules/application/prodev/{forecast,recommendation,work-order,sign-off}/**`, `apps/api/src/modules/application/prodev/projection/finish.service.ts`, `apps/api/src/modules/application/forecast/internal/sign-off/sign-off-content.shared.ts` (PRODEV and DISCONTINUE parts, N8), `apps/api/src/test/prodev/{forecast,recommendation,work-order,sign-off}/`, `apps/api/src/test/prodev/projection/finish.service.test.ts`, `apps/api/src/test/prodev/prodev.routes.test.ts`, `apps/api/src/test/prodev/prodev.item-params.test.ts`, `apps/api/src/test/forecast/sign-off/sign-off.item-key.test.ts` | `backend-endpoint`, `backend-database`, `backend-auth`, `backend-testing` | D12, D14, S01, S02, S11, S14 | Tests fail first: AC12 (KA need = 100 ÷ 232 KG through the S3b helper; a `use_size_calc` line × FG size), AC13 (80, then 120, then 0), AC14 (draft Work Order row with `item_id`, PRODEV, Projection id, `rm_id` NULL), AB3 (same `idempotency_key` twice and in parallel: one effect, replay returns the first result; held-lock test on the idempotency key, N7), AC16 and AB4 (self-approval 403 / `SELF_APPROVAL`), AC21 (finish: items ACTIVE, Projection FINISHED; second 409; draft 409), AB6 (finish against a member status edit, held-lock test, N7), AC24 (PRODEV and DISCONTINUE sign-off over item Work Orders turns STALE on a quantity change; old `rm_id` rows not hashed; the migration ends no sign-off), AC25 (`item_id`, `sku`, `name`, no slug; `fg_slug` body → 422), AC27 (every Prodev route 401 without a token, 403 without a key), AC28 (old Projection 404 on run, forecast, recommendation, corrections, work orders, finish, sign-off), AC3 and AC5 route cases. `bun run --cwd apps/api test src/test/prodev src/test/forecast/sign-off` green; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` | T10 |
| T12 | be | BE | service | `apps/api/src/modules/application/item/{item.service,item-status.service,item-others.service,item-trash.service}.ts`, `apps/api/src/modules/application/item/import/{import.service.ts,bulk/bulk.upsert.ts}`, `apps/api/src/modules/application/item/fg/**` (detail field `prodev_projection`), `apps/api/src/modules/application/production/recipe/{recipe.service.ts,import/**}`, `apps/api/src/modules/application/forecast/settings/settings.service.ts`, `apps/api/src/test/item/item-prodev-guard.test.ts` (new), `apps/api/src/test/item/item-trash-planning-history.test.ts`, `apps/api/src/test/production/recipe/recipe-prodev-guard.test.ts` (new), `apps/api/src/test/forecast/settings/prodev-group.test.ts` | `backend-database`, `backend-endpoint`, `backend-testing` | D12, D14, A02 | Tests fail first: AC20 (item edit to ACTIVE, Trash by `trashItem` and `trashItemWithRecipe`, Forecast Group change, bulk status, bulk others → 409 "Item dikelola Prodev"; detail has `prodev_projection { id, name }`; null for a non-member), FG item import marks the member row as an error with its reason (N9), AC11 (production recipe save and delete of an `OPEN` member → 409 before `requireFgRecipeTarget`; the recipe import marks the row), Forecast Settings guard reads item members and still refuses the delete of a group any Projection uses, `HAS_FORECAST_SQL` counts members (`item_id`, `reference_item_id`), corrections, and both anchor columns (permanent delete → 409 `ITEM_HAS_FORECAST`, `cleanItemTrash` skips them). Held-lock test (N7): a member status edit waits on a Projection save lock and then sees the membership. `bun run --cwd apps/api test src/test/item src/test/production src/test/forecast/settings` green; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` | T11 |
| T13 | be | BE | service | `apps/api/src/modules/application/forecast/internal/forecast.run.shared.ts` (seed `:671`), `apps/api/src/modules/application/forecast/rm/internal/{rm-open-po.shared,rm-forecast.read.shared,rm-planning.read.shared}.ts`, `apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts` (`approveItemWorkOrder` GENERAL only, N10), `apps/api/src/test/forecast/prodev-seed.test.ts`, `apps/api/src/test/forecast/rm/prodev-supply.test.ts`, `apps/api/src/test/forecast/rm/work-order-source.test.ts` | `backend-database`, `backend-testing` | D09, D13 | Tests fail first: AC22 (seed 100, then item issuance 70), AC18 (reservation 100 on an `ORDERED` item PO line in ROLL converted to the item unit; result equals the result without that PO), AC19 (finished supply 100, 100 on DRAFT PO, 0 once ORDERED with Open PO 100), AC1 (an old Projection gives no reservation), AC15 (General save and reset change only the General row), `approveItemWorkOrder` refuses a PRODEV or DISCONTINUE item Work Order (404). `bun run --cwd apps/api test src/test/forecast/prodev-seed.test.ts src/test/forecast/rm` green; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` | T12 |
| T14 | be | BE | service | `apps/api/src/modules/application/purchase/po/candidates/{candidates.service,candidates.open-work-orders.shared,candidates.units.shared}.ts`, `apps/api/src/modules/application/purchase/po/prodev-source/prodev-source.service.ts`, `apps/api/src/modules/application/purchase/internal/prodev-projection.shared.ts`, `apps/api/src/test/purchase/po/candidates/candidates.item-sources.test.ts` (new), `apps/api/src/test/purchase/po/prodev-sources.routes.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | S01, S05, S14, D12 | Tests fail first: AC17 (General and Prodev buckets of item KA; add-to-draft one PO line with two allocations; "Termasuk Prodev" source), AC29 (label `fg_names` holds `PW110E-MAG`, `V2E-MAG`), AC26 (old `rm_id` Prodev Work Order not listed, not allocatable), S9b AC13 (submitted Discontinue item Work Order listed with source DISCONTINUE and no correction; old `rm_id` one not listed), bulk approve and add-to-draft accept PRODEV and DISCONTINUE item rows, `prodev-sources` reads item-member Projections only. `bun run --cwd apps/api test src/test/purchase/po` green; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` | T13 |
| T16 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` green; security evidence file `docs/reviews/2026-12-16-item-s9a-be-security.md`; ledger row `self-review BE`. No full gate here | T14 |
| T17 | be | BE | hand-off | – | none (hand-off) | – | Track branch `feature/item-s9-prodev-be` merged into the branch (orchestrator O7, `--no-ff`); CODE track review per Full; next ARC. BE stops until T15 | T16 |
| T15 | be | BE | service | `apps/api/src/modules/application/purchase/po/candidates/candidates.bulk-approve.shared.ts` (old `lockFinalizedItemPeriods` removed), `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts` (import from `forecast/rm/internal/rm-work-order.shared.ts`, edge E3), `apps/api/src/test/purchase/po/candidates/` | `backend-code-review`, `backend-testing` | A02, L246 | Removal task of the transitional form (rule 12, N11). Runs on the branch after T17 and S9b T10 merged. `rg -n "lockFinalizedItemPeriods" apps/api/src` finds the function only in `forecast/rm/internal/rm-work-order.shared.ts` (positive control: one hit there); `bun run --cwd apps/api test src/test/purchase/po/candidates src/test/forecast/discontinue src/test/arch` green; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck`. Cross-plan: also waits for S9b T10 (N13) | T17 |
| T18 | fe | FE | api-client, form | `apps/web/src/features/prodev/{option,projection,forecast,recommendation,work-order,bom-copy}*.ts`, `apps/web/src/features/prodev/{projection-form,recommendation-form}.schema.ts`, `apps/web/src/features/prodev/use.*.ts`, `apps/web/src/features/prodev/sign-off/**`, `apps/web/src/app/(application)/prodev/**`, `apps/web/src/test/prodev/logic/`, `apps/web/src/test/prodev/sign-off/` | `frontend-api-client`, `frontend-forms`, `frontend-testing` | FA02, FF02, FT02, F001 | First `fe` task: the N3 web callers type-check against the T4 DTOs (`item_id`, `sku`, `component_item_id`, `use_size_calc`, `reference_size`). Tests fail first: services call the renamed paths (`/component-options`, `/reference-items/:item_id/recipe`) with exact call lists; the form converter sends `{ sku, reference_item_id }` or `{ item_id, reference_item_id }` and recipe lines with `unit_id`; list modes and `staleTime` unchanged (paged, 20, 30 s; ui.md of Prodev). `bun run --cwd apps/web test:logic src/test/prodev` green; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck` | T6 |
| T19 | fe | FE | ui | `apps/web/src/features/prodev/components/**`, `apps/web/src/features/prodev/recommendation-print.ts`, `apps/web/src/features/item/fg/builder/components/**` (note "Dikelola Prodev", N12), `apps/web/src/test/prodev/ui/`, `apps/web/src/test/item/fg/` (note case) | `frontend-design`, `frontend-ui`, `frontend-testing` | DS-G02, DS-N01, FU08 | Tests fail first: step 2 shows reference SKU + name and "Baru · <grup> · <size> ml"; step 3 material combobox (`sku` + `name` + unit), unit select from the conversion, "Hitung per ukuran" kept; detail tabs show SKU columns; tab "Rekomendasi Material" headers of ui.md; finish text "FG item akan berstatus ACTIVE dan masuk forecast reguler."; print headers SKU and Nama Material; item detail note shows the Projection name and links only with `prodev:read`. Every `Elements` row and permission matrix line of `docs/modules/prodev/items/ui.md` checked against the component (L230). `bun run --cwd apps/web test:ui src/test/prodev src/test/item/fg` green; `bun run --cwd apps/web test:logic src/test/prodev` green; `bun run check:parity` green; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck`; visual: `/prodev` modal steps 1–4 and detail tabs | T18 |
| T20 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck` green; security evidence file `docs/reviews/2026-12-16-item-s9a-fe-security.md`; ledger row `self-review FE` | T19 |
| T21 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `feature/item-s9-prodev-fe` merged into the branch; CODE track review per Full; next ARC. FE stops | T20 |
| T22 | docs | ARC | docs | `docs/modules/prodev/items/`, `docs/modules/forecast/discontinue-items/`, `docs/modules/item/slices-todo.md` (S9 status), `docs/prd/README.md` (S9a and S9b rows → `qa`, Next QA), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (renamed Prodev and Discontinue paths and bodies) | `module-documentation` | – | Runs after T15, T21, S9b T14. Links resolve; statuses `implemented`; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review. Cross-plan: also waits for S9b T14 (N13) | T15, T21 |
| T23 | docs | ARC | docs | `.agents/skills/feature-discovery/SKILL.md` (step 6 line for L564, beside the L170 and L367 lines), `.agents/skills/orchestrator/references/transports.md` (AGY reviewer row: L565), `docs/testing/agent-transport-probes.md` (AGY 1.5.28 cli reviewer run 2026-12-16; Codex 0.172.0 usage-limit failure), `docs/lessons/L564-option-removal-claim-checked.md`, `docs/lessons/L565-agy-sandbox-allows-shell.md` (Guard lines) | `lessons-learned`, `module-documentation` | – | `bun run check:workflow` green (AGENTS.md budget unchanged); `bun .agents/skills/lessons-learned/scripts/lessons.ts check` green; each lesson names its guard file | T22 |
| T24 | docs | ARC | hand-off | – | none (hand-off) | – | Hand-off: records commits (T22, T23), next QA. ARC stops | T23 |
| T25 | qa | QA | black box | `docs/qa/2026-12-16-item-s9.md` → Black box | `frontend-testing`, `backend-testing` | – | Per `docs/qa/README.md` → Black box testing: one case per AC of S9a (AC1–AC29) and S9b (AC1–AC3, AC5–AC17), with negative, boundary, and permission cases; live browser QA on Haiku with screenshots checked by the main session; every row PASS | T24 |
| T26 | qa | QA | white box | `docs/qa/2026-12-16-item-s9.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | Per `docs/qa/README.md` → White box testing: one row per BR of S9a (BR1–BR20) and S9b (BR1–BR14) with `path:line` and its test; the four security evidence files PASS; CODE branch review `APPROVED` | T24 |
| T27 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a black box case, every BR a white box row, every finding a status; QA final review round `APPROVED` (`.agents/prompt-review.md` → Team mode) | T25, T26 |
| T28 | qa | QA | hand-off | `docs/qa/2026-12-16-item-s9.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`, end stop to the user. QA stops | T27 |

T4 is the contract lock for S9a and S9b: one task and one commit (L111). S9b has no contract task.

Notes (only decisions a skill template cannot show):
- N1: Schema and migration (data.md of both slices). Present: `ProdevProjectionMember` PK `fg_id` (`schema.prisma:1316`),
  copies and forecasts FK to `prodev_projection_members(fg_id)`, `rm_work_orders_item_source_check`
  (`20261209120000_rm_planning_item_key/migration.sql:194`). Change (T4), in this order inside one migration: drop the two
  child FKs; drop the member PK; add `id SERIAL` and its PK; unique `fg_id`; nullable `fg_id`, `reference_fg_id`; recreate
  the two child FKs on the unique; add the item columns, composite FKs `ON DELETE RESTRICT ON UPDATE RESTRICT`, pair and
  type CHECKs (`IS NULL OR = 'FG'`), uniques and indexes of both data.md files; drop `rm_work_orders_item_source_check`;
  add `rm_work_orders_prodev_item_period_key` and `rm_work_orders_discontinue_item_period_key`. Kept CHECKs:
  `rm_work_orders_prodev_quantity_positive`, `prodev_recommendation_corrections_quantity_nonnegative`,
  `discontinue_anchors_quantity_check`, `source_projection_check`, `approval_snapshot_check`. Phase A (schema) and
  phase B (SQL review, deploy, generate) both run in this session (contract executor), as `orchestrator` O4 describes.
  `apps/api/src/test/setup.ts` needs no change: `resetDatabase()` already deletes the Prodev and Discontinue rows before
  `items` (`setup.ts:118-128,191`; inspected 2026-12-16).
- N2: The lock is additive for `apps/api` (L212): new response fields are optional (`prodev_projection` on the FG item
  detail, `reference_size` on the fg-options row). The renamed request and response fields of `prodev` and
  `forecast/discontinue` are breaking by design (api.md → Contract rule) and their callers are the N3 list.
- N3: Expected type errors after T4 (flow §6.2 step 4; ARC writes none of them):
  `apps/api/src/modules/application/prodev/**` (T9–T11), `apps/api/src/modules/application/forecast/discontinue/**`
  (S9b T6–T8), `apps/api/src/test/prodev/**`, `apps/api/src/test/forecast/discontinue/**`,
  `apps/web/src/features/prodev/**` and `apps/web/src/app/(application)/prodev/index.tsx` (T18),
  `apps/web/src/features/forecast/discontinue/**` (S9b T11), `apps/web/src/test/prodev/**`,
  `apps/web/src/test/forecast/discontinue/**`. The hand-off T6 lists each file with its error count.
- N4: plan-checks run at T5: exact-list assertion of period keys (`forecast-discontinue.test.ts:213-219`, T7); report
  column keys `DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS` lose `in_qc` (T4, S9b T8); `_count` uses of `Item` grepped for
  the new back-relations (none found); every file of one ownership row checked against the other rows of both plans.
  Constraint-name assertions: `forecast-discontinue.test.ts` (T7), `forecast/rm/work-order-source.test.ts` (T13);
  `rm-planning-item-key.migration.test.ts` stays (private schema). Web callers outside the two feature folders:
  `purchase/po/candidates/components/candidates-units.tsx`, `forecast/rm/note/use.rm-note.ts`, and the tests
  `forecast/rm/sign-off/{use.approver-sign-off.test.tsx,approver.service.test.ts}`, `forecast/rm/note/use.rm-note.test.tsx`,
  `purchase/po/candidates/components/candidates-units.test.tsx` import only the sign-off hooks and query keys, whose
  exports do not change (no owner row); `forecast/forecast-list-loaders.test.ts` reads the discontinue query builders
  and goes to S9b T11.
- N5: `src/lib/recipe-write.ts` present: `replaceRecipe` one item (`:179`), `findRecipeLoop` one FG (`:212`),
  `readReachableLoopEdges` (`:238`). Change (T8): `replaceRecipes(tx, rows)` in 4 statements (as old `replaceBoms`,
  `prodev/projection/projection.service.ts:400-417`) and a loop check over all members of one write; callers
  `item/item.service.ts` and `production/recipe/recipe.service.ts` keep `replaceRecipe` (no behavior change).
- N6: `item/item-create.shared.ts` holds the FG item create core now inside `item/item.service.ts` near `:565`, as a batch
  (`createMany` plus params), without a log (controllers log after commit, `item/fg/fg.controller.ts:88`). Edge E6 entry
  `{ from: prodev/, to: item/item-create.shared.js }` in `s1-allowed-edges.ts`, doc = prodev items README.
- N7: Held-lock tests (rule 11): BR20 order (Projection save vs production recipe save vs member status edit), AB6
  (finish vs member edit), the Work Order idempotency key (AB3), the BR14 guard after the item lock. Each test holds the
  first lock in one transaction, starts the second writer, and asserts it waits and then sees the final state.
- N8: `sign-off-content.shared.ts` present: PRODEV and DISCONTINUE parts read `rm_work_orders.rm_id`
  (`:55,102-129`). Change (T11): both parts read `ITEM_WO_COLUMNS` with `wo.item_id IS NOT NULL`, corrections by
  `item_id`. The DISCONTINUE part belongs to this plan because one file has one owner; S9b BR13 and AC15 are proved here.
- N9: FG item import shape decides the member-row refusal: the row result uses the existing item import error list
  (`item/import/import.service.ts:105-116` preview, `bulk/bulk.upsert.ts:276-293` execute), with the reason "Item dikelola
  Prodev"; the other rows import.
- N10: `approveItemWorkOrder` (`forecast/rm/rm-forecast.service.ts:441-454`) checks `source = 'GENERAL'` before it calls
  `approveWorkOrderWithClient`; `forecast/rm/internal/rm-work-order.shared.ts` belongs to S9b (one owner).
- N11: Transitional form (rule 12): S9b T7 adds `lockFinalizedItemPeriods` to `forecast/rm/internal/rm-work-order.shared.ts`;
  the purchase copy (`purchase/po/candidates/candidates.bulk-approve.shared.ts:9-22`) stays until T15 removes it after
  both BE tracks merge.
- N13: Cross-plan dependencies (the board reads only local ids, L037): T15 waits for S9b T10; T22 waits for S9b T14;
  S9b T5 waits for T6 here (the contract SHA).
- N12: The FG item detail note reads the additive `prodev_projection` field; the link to `/prodev/$id` shows only with
  `prodev:read` (ui.md → Other modules).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC (claude:claude-opus-5-5, this session) | `feature/item-s9-prodev` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `packages/shared/src/prodev/`, `packages/shared/src/forecast/discontinue/`, `packages/shared/src/item/item.schema.ts` (+ test). ARC keeps them after the lock | `apps/web/`, `apps/api/src/` |
| be | BE (claude:sonnet) | `feature/item-s9-prodev-be` | `apps/api/src/modules/application/prodev/`, `apps/api/src/modules/application/item/` (files in T8, T12), `apps/api/src/modules/application/production/recipe/` (T12), `apps/api/src/modules/application/forecast/{internal/forecast.run.shared.ts,internal/sign-off/sign-off-content.shared.ts,settings/settings.service.ts,rm/rm-forecast.service.ts,rm/internal/rm-open-po.shared.ts,rm/internal/rm-forecast.read.shared.ts,rm/internal/rm-planning.read.shared.ts}`, `apps/api/src/modules/application/purchase/{po/candidates,po/prodev-source,internal/prodev-projection.shared.ts}`, `apps/api/src/lib/recipe-write.ts`, `apps/api/src/test/arch/s1-allowed-edges.ts`, the test files of T7–T15 | `apps/web/`, `packages/`, `apps/api/prisma/`, `apps/api/src/modules/application/forecast/discontinue/`, `apps/api/src/modules/application/forecast/rm/internal/rm-work-order.shared.ts` (S9b), `apps/api/src/test/setup.ts` (ARC) |
| fe | FE (claude:sonnet) | `feature/item-s9-prodev-fe` | `apps/web/src/features/prodev/`, `apps/web/src/app/(application)/prodev/`, `apps/web/src/features/item/fg/builder/components/`, `apps/web/src/test/prodev/`, `apps/web/src/test/item/fg/` | `apps/api/`, `packages/`, `apps/web/src/features/forecast/discontinue/` (S9b) |
| docs | ARC (orchestrator session) | `feature/item-s9-prodev`, after the tracks merge | `docs/modules/prodev/items/`, `docs/modules/forecast/discontinue-items/`, `docs/modules/item/slices-todo.md`, `docs/prd/README.md`, Postman collection, `.agents/skills/feature-discovery/SKILL.md`, `.agents/skills/orchestrator/references/transports.md`, `docs/testing/agent-transport-probes.md`, `docs/lessons/L564*`, `docs/lessons/L565*`, both plans' ledgers | `apps/*/src/`, `packages/` |
| qa | QA | `feature/item-s9-prodev`, after the records commit | `docs/qa/2026-12-16-item-s9.md`, its review records in `docs/reviews/`, both plans' ledgers | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `PENDING` (start bundle)
- Transport: `orca` for workers (`orca orchestration worker-start`, claude); reviewers on the `cli` row (`codex exec -s read-only -o`, or AGY `--mode plan --sandbox` with a no-shell spec), because Orca cuts a `gpt-6-luna` `worker_done` body (L526)
- Orchestrator: claude:claude-opus-5-5 (this session)
- Doc author: claude:claude-opus-5-5 (SA and ARC, this session)
- Doc reviewer: roster codex:gpt-6-luna, effort high, parallel slices. DESIGN r1–r3 ran on agy:gemini-4-neon-high after the Codex usage limit (user choice 2026-12-16)
- Main executor (contract): ARC = mikaeladityan.99@gmail.com (claude:claude-opus-5-5, this session)
- Parallel executors: `be = mikaeladityan.99@gmail.com (claude:sonnet); fe = mikaeladityan.99@gmail.com (claude:sonnet)`; one large `be` task per worker launch (L215)
- Per-position fields: `SA executor = claude:claude-opus-5-5 (this session); Contract executor = this session; be run shape = Orca worker per task; fe run shape = Orca worker per task; Code reviewer (branch) = codex:gpt-6-luna; QA final reviewer = codex:gpt-6-luna`
- Code reviewer: codex:gpt-6-luna, effort medium (roster), parallel slices; the start bundle asks whether to raise it to high (L557, `review-loop.md`). Fallback: agy:gemini-4-neon-high (probe 2026-12-16: write refused; shell not blocked by the runtime, L565)
- Review cap: 5 per stage
- Finish: push + draft PR to `staging` + CI check
- GitHub tracking: `yes`
- Team mode: `team`
- Positions: `SA=mikaeladityan.99@gmail.com; ARC=mikaeladityan.99@gmail.com; BE=mikaeladityan.99@gmail.com; FE=mikaeladityan.99@gmail.com; QA=mikaeladityan.99@gmail.com`
- QA report: joint with plan S9b, `docs/qa/2026-12-16-item-s9.md` (README QA scope: black box S9a AC1–AC29 and S9b AC1–AC3, AC5–AC17; white box S9a BR1–BR20 and S9b BR1–BR14)
- Contract SHA: `PENDING` (T4)
- Fork SHA (track worktrees of both plans start here): `PENDING` (= contract SHA)
- Base commit: `PENDING`
- Environment per track (planned; O3 checks each `REDIS_DB` with `dbsize` and the `.env*` grep, L105; never index 2, 11, or 13): contract = this worktree, `flamboyan_s9_contract` / `flamboyan_s9_contract_test`; be = `S9-Items-be`, `flamboyan_s9a_be` / `flamboyan_s9a_be_test`, Redis 6382 DB 8/9, API 3331; fe = `S9-Items-fe` (no database; Vite 3341 only for a visual check)

## GitHub

Only when `GitHub tracking: yes`. Filled by `github-tracking` after the approval.

- Milestone: `PENDING`
- Issues: `PENDING`
- Branch cleanup: `PENDING`

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | `6a5d0e105` → `440dd5590` | SA checklist (part A) | 0 | Copied from README `## Ready` SA hand-off: PASS; every answer applied, 0 ASSUMPTION, every AC testable, ui.md decisions before Elements, permission matrix complete |
| review-DESIGN | r1 | codex:gpt-6-luna high | `0568f64b5` | `codex exec -s read-only`, 3 slices | 1 (usage limit) | No reply; user chose AGY |
| review-DESIGN | r1 | agy:gemini-4-neon-high | `0568f64b5` → `3c0476ed4` | AGY cli `--mode plan --sandbox`, 3 slices | REVISE, 26 findings, all accepted | `docs/reviews/2026-12-16-item-s9-design-r1.md` |
| review-DESIGN | r2 | agy:gemini-4-neon-high | `3c0476ed4` → `a3263432f` | 3 slices, delta | data, disc APPROVED; prodev REVISE (1 medium) | `docs/reviews/2026-12-16-item-s9-design-r2.md` |
| review-DESIGN | r3 | agy:gemini-4-neon-high | `a3263432f` → `f2666bf93` | slice prodev, delta | APPROVED, 0 high/medium open | `docs/reviews/2026-12-16-item-s9-design-r3.md` |
| self-review ARC | T5 | claude:claude-opus-5-5 | `f2666bf93` → plan commit | feature-plan checklist + `references/plan-checks.md` greps (N4) | 0 | PASS: every task has Owner, REQUIRED SKILL, Rules, Verification; groups in hand-off order with self-review and hand-off rows; QA group joint (T25–T28); every §6.3 file one owner (`setup.ts` ARC, unchanged N1; `s1-allowed-edges.ts` be); no path in two tracks of either plan; AC1–AC29 and BR1–BR20 mapped to T7–T19; S9b proofs T11, T12, T13, T14 named; held-lock tests N7; app typecheck in every test task; Execution mode PENDING |
