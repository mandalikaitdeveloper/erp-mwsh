# Plan: item FG Builder recipe step (Foundation F2, S3a-2)

Branch: `feature/item-fg-builder-recipe` (from `origin/staging` 452a5f658). Tier: Full (README → Ready, F2).
Requirements: [production/recipe/README.md](../modules/production/recipe/README.md) BR27, BR49–BR55; AC45, AC54, AC55, AC71, AC72, AC75, AC108–AC119; AB13, AB17, AB24–AB27.

## Change brief

- **What.** The item FG Builder gets the optional step "Resep" after "Detail" (BR49). One Builder save writes the FG item, its recipe with F1 line units, and new RM items in one transaction (BR27). Designs: [ui.md → F2 delta](../modules/production/recipe/ui.md), [api.md → F2 delta](../modules/production/recipe/api.md), [flow.md → F2 delta](../modules/production/recipe/flow.md), [data.md → F2 delta](../modules/production/recipe/data.md).
- **Why.** Editors create a complete FG item in one save (slices-todo F2). Today the recipe and each new RM item need separate screens and saves.
- **How (ARC answer 1).** The recipe write steps and the loop check move from `production/recipe/recipe-write.shared.ts` and `recipe-loop.shared.ts` to `src/lib/recipe-write.ts`. The production recipe service and the item FG create and edit call them (A02, A08).
- **Contract.** Optional `recipe` on `POST /api/app/item/fg` and `PUT /api/app/item/fg/:id` (additive, H06). No Prisma change: the inspected models `Item`, `ProductionRecipe`, `ProductionRecipeLine` (`apps/api/prisma/schema.prisma`) already hold every row (data.md → F2 delta). No migration, no permission key, no queue, no route.
- **Non-goals.** README → Problem and impact → F2 non-goals: S3b, S4, S8, S9 readers; anchor group; purchase unit; conversion edit from the Builder; a recipe delete from the Builder; the legacy FG Builder.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs). One holder, Mikael, holds every position.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | T1–T3 | Ready stop passed; SA hand-off note (README → Ready, F2) | ARC (Mikael) |
| ARC | Mikael | T4–T6, T14–T15 | Start bundle approved, `self-review ARC`, contract SHA with the shared gate and both type checks green. Records: module docs `implemented`, PRD row, Postman | BE, FE (Mikael); after T15: QA (Mikael) |
| BE | Mikael | T7–T9 | `be` tasks in the ledger, affected tests and API type check green, security self-review, track merged | ARC (Mikael) |
| FE | Mikael | T10–T13 | `fe` tasks in the ledger, affected tests and web type check green, security self-review, track merged | ARC (Mikael) |
| QA | Mikael | T16–T19 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in `branch-finish` §2. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/production/recipe/README.md` (F2 rows), `docs/modules/production/recipe/ui.md` (F2 delta) | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-12-07 (commit `bf186b7e3`); ui.md delta (commit `7368223f7`); DESIGN review APPROVED at `c5d712918` | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from the F2 SA hand-off note | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in README → Ready (F2); next ARC (Mikael) | T2 |
| T4 | contract | ARC | shared contract | `packages/shared/src/item/item.schema.ts`, `packages/shared/src/item/item.schema.test.ts`, `packages/shared/src/production/recipe/recipe.schema.ts` (export the line schema parts the item schema composes, N1) | `backend-dev-flow`, `backend-endpoint` | H06, A05, S10, FF02 | Test first: `item.schema.test.ts` cases for a valid `recipe`, zero lines, a repeat new SKU and name (path of the second), a new SKU equal to the FG SKU, a `unit_id` on a new line, extra RM fields, `recipe` with status NEW_LAUNCHING (AC110, AC112, AC113, AC119, AB25) fail, then pass. `bun run --cwd packages/shared gate`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (L247) | T3 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, `references/plan-checks.md` greps, every changed endpoint has a consumer (ui.md F2 Elements) | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA in Execution Context; next BE and FE (Mikael); boundary question | T4, T5 |
| T7 | be | BE | lib (refactor) | `apps/api/src/lib/recipe-write.ts` (new), `apps/api/src/modules/application/production/recipe/recipe-write.shared.ts`, `recipe-loop.shared.ts`, and every caller of the moved functions (`recipe.service.ts`, `recipe-read.shared.ts`, `recipe-lookup.shared.ts`, `import/import.service.ts`, `import/bulk/bulk.upsert.ts`; grep 2026-12-07); tests `apps/api/src/test/lib/recipe-write.test.ts` (new), the existing `apps/api/src/test/production/recipe/` suites unchanged | `backend-dev-flow`, `backend-testing` | A02, A08, B1, D14 | Behavior-neutral move (N2): `bun test apps/api/src/test/production/recipe` all green before and after with the same count; new `recipe-write.test.ts` green; `bun run --cwd apps/api check:arch`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | service, endpoint | `apps/api/src/modules/application/item/shared/item.shared.ts`, `item/shared/item-log.shared.ts`, `item/fg/fg.controller.ts`; tests `apps/api/src/test/item/fg/builder-recipe.test.ts` (new), `apps/api/src/test/item/fg/builder-recipe.race.test.ts` (new), `apps/api/src/test/item/fg/routes.test.ts` | `backend-endpoint`, `backend-database`, `backend-auth`, `backend-testing` | S01, S02, S10, D12, D13, D14, T07, A02 | Test first (N3, N4): route tests for AC45, AC54, AC55, AC71, AC72, AC74, AC75, AC109–AC117 (AC114: the saved line holds `1 PCS KTP`, `unit_id` of PCS KTP), AC119, AB13, AB17, AB24, AB25 (401, 403 per key, 409, 400, 422) fail, then pass; held-lock race tests for AB26 (same new SKU) and AB27 (Builder against the recipe sheet) (L381); activity log rows (A-F2-2); `bun test apps/api/src/test/item apps/api/src/test/production/recipe` green; API typecheck (L319) | T7 |
| T9 | be | BE | self-review, hand-off | – | `backend-security-review` | – | Affected tests and API typecheck green; `bun run check:security` evidence file; ledger row `self-review BE`; track merged after its CODE review; next ARC (Mikael) | T8 |
| T10 | fe | FE | form, api-client | `apps/web/src/features/item/fg/builder/builder.schema.ts`, `builder.utils.ts`, a new `builder-recipe.ts` (form rows → `recipe` body, edit dirty rule, error path → step, N5); `apps/web/src/features/item/fg/use.fg.ts` (success toast with the new RM count, invalidation of the production recipe queries); `apps/web/src/features/production/recipe/recipe-form.ts` (export the reused quantity and unit helpers only if needed); tests `apps/web/src/test/item/fg/builder/builder.schema.test.ts`, `builder.utils.test.ts`, `builder-recipe.test.ts` (new), `apps/web/src/test/item/fg/use.fg.test.tsx` | `frontend-forms`, `frontend-api-client`, `frontend-testing` | FF02, FF03, FF04, FA03, FS1 | Test first: converter sends no `recipe` for an unchanged edit step and for an empty create step (BR50), the full set after a change, `new_item` lines without `unit_id` (BR51), NEW_LAUNCHING sends none (BR55); `recipe.items.N.*` paths open the step "Resep"; `bun run --cwd apps/web test:logic` green; web typecheck | T6 |
| T11 | fe | FE | ui | `apps/web/src/features/item/fg/builder/components/fg-builder-form.tsx`, a new `fg-builder-step-resep.tsx`, `fg-builder-step-review.tsx`, a new `fg-builder-recipe-new-row.tsx`; `apps/web/src/features/production/recipe/components/recipe-sheet-lines.tsx`, `recipe-item-row.tsx` (generalize for the Builder field prefix, no copy, N6); tests `apps/web/src/test/item/fg/builder/fg-builder-form.test.tsx`, `fg-builder-step-resep.test.tsx` (new), `apps/web/src/test/production/recipe/components/recipe-sheet.test.tsx`, `recipe-item-row.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-auth`, `frontend-testing` | DS-W01, DS-O01–O05, DS-M01–M03, DS-N01–N04, FA03, FAU | UI tests for AC45 (edit: change the loaded recipe, Simpan sends the full `recipe`), AC54 (create with a new RM row, Tambah sends FG, `new_item`, and lines), AC55 (409 `SKU_TAKEN` on a new row shows at its SKU in the step "Resep"), AC71 (two lines of one component render and send), AC109 (create with an empty step sends no `recipe`), AC108 (stepper per key), AC111 (no "Tambah Bahan Baru" without `item:rm:write`), AC113 (unit text), AC114 (preview "= 0,001437 KG"), AC118 (Tinjau section), AC119 (locked step), AC110 (step error), the edit load and its failure `Alert`; the recipe sheet tests stay green; `bun run --cwd apps/web test:ui` green; web typecheck; visual: FG Builder create and edit with the step (L331) | T10 |
| T12 | fe | FE | self-review | – | `frontend-security-review` | – | Each `ui.md` F2 Elements row and both permission matrix rows checked against the components (L230); `bun run --cwd apps/web gate` green; security evidence file; ledger row `self-review FE` | T11 |
| T13 | fe | FE | hand-off | – | none (hand-off) | – | Track merged after its CODE review; next ARC (Mikael) | T12 |
| T14 | docs | ARC | docs | `docs/modules/production/recipe/` (F2 rows `implemented`, header status), `docs/modules/item/ui.md`, `api.md`, `flow.md`, `docs/modules/item/slices-todo.md` (F2 status, S3a-2 ticks), `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (FG create and edit with `recipe`) | `module-documentation` | – | Links resolve; F2 statuses `implemented`; PRD row `qa`, `Next: QA` | T9, T13 |
| T15 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA (Mikael) | T14 |
| T16 | qa | QA | black box | `docs/qa/2026-12-07-item-fg-builder-recipe.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC45, AC54, AC55, AC71, AC72, AC75, AC108–AC119 with negative and boundary cases; every row PASS; live browser check of the Builder (Haiku subagent, screenshots checked) | T15 |
| T17 | qa | QA | white box | `docs/qa/2026-12-07-item-fg-builder-recipe.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR27, BR49–BR55 with `path:line` and its test; security evidence PASS; CODE branch review `APPROVED` | T15 |
| T18 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` | T16, T17 |
| T19 | qa | QA | hand-off | `docs/qa/2026-12-07-item-fg-builder-recipe.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`, end stop to the user | T18 |

Notes:
- N1 (T4, contract): `packages/shared/src/production/recipe/recipe.schema.ts:40-43` holds the strict save schema with `items` 1 to `PRODUCTION_RECIPE_MAX_LINES`. T4 adds to `item.schema.ts` an optional `recipe` on the FG create and update request schemas: `description`, and `items[]` as a union of the existing strict `RecipeLineInputSchema` and a strict new-item line `{ new_item: { sku, name, category, unit }, quantity, use_size_calc }`. `new_item` picks the four fields of the RM create schema. A `superRefine` refuses a repeat new SKU, a repeat new name (trimmed, case-insensitive), a new SKU equal to the FG `sku`, and `recipe` with status NEW_LAUNCHING (path `recipe`). Export the unrefined base too (L397): `FgBuilderFormSchema` (`apps/web/src/features/item/fg/builder/builder.schema.ts:21`) extends `RequestCreateFgItemSchema` and overrides `recipe` with its form rows (T10). Callers of the two request schemas (grep 2026-12-07): `fg.schema.ts`, `fg.controller.ts`, `item.shared.ts` (be); `builder.schema.ts`, `builder.utils.ts`, `fg.service.ts`, `use.fg.ts`, `item-supplier-form.ts` and their tests (fe). An optional field changes none of them at the lock. No response change.
- N2 (T7, move): move `lockItemsInOrder`, `lockConversionsInOrder`, `conversionIdsOf`, `readConversionTrees`, `unitOptionsByComponent`, `optionsOfComponent`, `componentRefusals`, `invalidComponentError`, `invalidUnitError`, `normalizeLineUnits`, `replaceRecipe`, and the loop check of `recipe-loop.shared.ts` into `src/lib/recipe-write.ts`. Keep `requireFgRecipeTarget`, `requireVersion`, `bumpItemVersion`, `readSavedRecipe`, and the log text in the production feature unless the item path needs them; then they move too. `src/lib/` imports only `@prisma/client`, `@erp/shared`, and `src/lib/` (A08). The F1 lock order stays (flow.md → F1 delta → Save).
- N3 (T8, lock order): `item.shared.ts:345-460` today: `createItem` resolves suppliers, then creates; `updateItem` locks suppliers (step 1), then the item row `FOR UPDATE` (step 2). With `recipe`: take `takeDomainLock(PRODUCTION_RECIPE_GRAPH)` as the first statement, then the supplier step, then one `lockItemsInOrder` over the FG id (edit) and every existing component id, replacing the single-row lock of step 2. Then the item checks, the item write (one version bump), the new RM item inserts (`createItem` columns for RM: ACTIVE, Others off, no conversion), the conversions `FOR SHARE`, `componentRefusals`, `normalizeLineUnits`, the loop check (edit), `replaceRecipe` (flow.md → F2 delta). Without `recipe` the path stays as today.
- N4 (T8, errors and permissions): the controller checks `hasPerm(production.recipeWrite)` when `recipe` exists and `hasPerm(item.rmWrite)` when a line has `new_item`, before the service call (`fg.controller.ts:74` pattern). A P2002 on `sku` rolls back; one read of the sent SKUs after the rollback builds one `SKU_TAKEN` issue per taken SKU with its path (`item.shared.ts:122-130` shape). Map the recipe `details.lines[].index` to the `recipe.items` index. Log rows after the commit: the item row as today, one CREATE per new RM item, one recipe row "Resep <SKU>: n bahan" (A-F2-2).
- N5 (T10, edit dirty rule): the step sends `recipe` only when its fields are dirty against the loaded recipe; a load failure or a NEW_LAUNCHING status sends none (BR50, BR55). The edit load reads `GET /api/app/production/recipe/:item_id` through the production queries (FA03; no import of `recipe.service.ts`, FS1).
- N6 (T11, reuse): `recipe-sheet-lines.tsx:34-47` types its rows to `Control<RecipeFormValues>` at `items.<i>`. Generalize it to a field-path prefix (or extract the row parts) so the sheet and the Builder render the same row, picker, unit select, and preview. The recipe sheet tests prove the sheet does not change.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC: Mikael (claude:sonnet worker) | `feature/item-fg-builder-recipe` | `packages/shared/src/item/item.schema.ts`, `packages/shared/src/item/item.schema.test.ts`, `packages/shared/src/production/recipe/recipe.schema.ts`. ARC keeps them after the lock (team mode) | `apps/` |
| be | BE: Mikael (claude:sonnet worker) | `feature/item-fg-builder-recipe-be` | `apps/api/src/lib/recipe-write.ts`, `apps/api/src/modules/application/production/recipe/`, `apps/api/src/modules/application/item/shared/item.shared.ts`, `item/shared/item-log.shared.ts`, `item/fg/fg.controller.ts`, `apps/api/src/test/lib/recipe-write.test.ts`, `apps/api/src/test/item/fg/`, `apps/api/src/test/production/recipe/` | `packages/`, `apps/web/`, `docs/` |
| fe | FE: Mikael (claude:sonnet worker) | `feature/item-fg-builder-recipe-fe` | `apps/web/src/features/item/fg/builder/`, `apps/web/src/features/item/fg/use.fg.ts`, `apps/web/src/test/item/fg/use.fg.test.tsx`, `apps/web/src/features/production/recipe/recipe-form.ts`, `apps/web/src/features/production/recipe/components/recipe-sheet-lines.tsx`, `recipe-item-row.tsx`, `apps/web/src/test/item/fg/builder/`, `apps/web/src/test/production/recipe/components/recipe-sheet.test.tsx`, `recipe-item-row.test.tsx` | `packages/`, `apps/api/`, `docs/` |
| docs | ARC: Mikael (this session) | `feature/item-fg-builder-recipe`, after the tracks merge | `docs/modules/production/recipe/`, `docs/modules/item/`, `docs/prd/README.md`, Postman collection, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | QA: Mikael | `feature/item-fg-builder-recipe`, after the records commit | `docs/qa/2026-12-07-item-fg-builder-recipe.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

No new route, permission key, queue, migration, or feature folder: `app.routes.ts`, `routeTree.gen.ts`, `permission-scopes.ts`, and `schema.prisma` do not change.

## Execution Context

- Execution mode: `1` (Full execution; user, start bundle 2026-12-07)
- Transport: `orca` (user, start bundle: F1 roster)
- Orchestrator: `claude:opus-5-5` (this session)
- Doc author: `claude:opus-5-5` (this session)
- Doc reviewer: `codex:gpt-6-luna` effort high (user, Q-F2-1: F1 roster)
- Main executor (contract): `claude:sonnet` (Orca worker; user, start bundle)
- Parallel executors: `be = claude:sonnet; fe = claude:sonnet` (Orca workers, own worktrees; user, start bundle)
- Code reviewer: `codex:gpt-6-luna` medium (per track and branch; the BE track by `cli` with saved diffs; QA final reviewer the same; user, start bundle)
- Review cap: `5` (Full)
- Finish: `push + PR into staging` (no CI watch: CI billing blocked; user, start bundle)
- GitHub tracking: `yes` (standing user rule: keep issues and milestones in sync)
- Team mode: `team` (from `docs/team.md` at `origin/staging`)
- Positions: `SA=Mikael; ARC=Mikael; BE=Mikael; FE=Mikael; QA=Mikael`
- QA report: `docs/qa/2026-12-07-item-fg-builder-recipe.md` (black box AC45, AC54, AC55, AC71, AC72, AC75, AC108–AC119; white box BR27, BR49–BR55)
- Contract SHA: `1d0c0246b`
- Fork SHA: `ff2985531` (the contract SHA plus the docs-only hand-off commits)
- Base commit: `607a61d4e` (baseline: `packages/shared gate` exit 0, 3085 tests; `turbo typecheck` api+web exit 0)
- Environment per track: contract = this worktree, no database or Redis (shared schemas only); be = `../item-fg-builder-recipe-be`, dev DB `flamboyan_ifbr_be`, test DB `flamboyan_ifbr_be_test`, test Redis 6380 index 9 (dbsize 0), dev Redis 6380 index 15, API port 3121; fe = `../item-fg-builder-recipe-fe`, Vitest only (no DB, no Redis), Vite port 3122

## GitHub

- Milestone: #69
- Phase issues: SA #800 (closed at the SA hand-off), ARC #801, BE #802, FE #803, QA #804
- Issues: contract #805, be #806, fe #807, docs #808
- Branch cleanup: ask after merge (repo setting off, `POLICY.md`)

## Ledger

| Date | Task | Commit | Result |
|---|---|---|---|
| 2026-12-07 | self-review SA (T2) | `7368223f7` | pass: copied from the F2 SA hand-off note (README → Ready); Q-F2-1–Q-F2-9 and A-F2-1–A-F2-3 in BR49–BR55 and ui.md F2 delta; every BR has an AC; decisions table before the Elements table; permission matrix without an empty cell |
| 2026-12-07 | DESIGN review | `c5d712918` | APPROVED in round 3 (codex gpt-6-luna high; [record](../reviews/2026-12-07-item-fg-builder-recipe-design-r1.md)); r1 6 findings (5 fixed, 1 rejected with evidence), r2 1 finding (rejected with evidence, accepted in r3) |
| 2026-12-07 | self-review ARC (T5) | (plan commit) | pass: plan checklist; plan-checks greps (callers of the moved functions and of the FG request schemas listed in T7 and N1); every changed endpoint has a consumer (ui.md F2 Elements: Tambah, Simpan); no new route, key, queue, migration; one owner per path |
| 2026-12-07 | PLAN review | `a7aa94fae` | APPROVED in round 2 (codex gpt-6-luna high; [record](../reviews/2026-12-07-item-fg-builder-recipe-plan-r1.md)); r1 2 findings fixed |
| 2026-12-07 | start bundle | (this commit) | approved by the user: design and plan, mode 1, executors claude:sonnet (Orca), code reviewer codex gpt-6-luna medium, finish push + PR into staging |
| 2026-12-07 | T4 contract (Orca worker claude:sonnet, dispatch ctx_fd8e78e4194f) | `1d0c0246b` | succeeded: 10 new schema tests RED then 79/79 GREEN; shared gate exit 0 (3100 pass); turbo typecheck api+web exit 0; orchestrator reran `item.schema.test.ts` (79 pass). Note: the worker edited with python, not Edit (spec deviation, no effect on the result) |
| 2026-12-07 | launch be T7 (Orca worker claude:sonnet, dispatch ctx_56366fa22116) and fe T10–T12 (Orca worker claude:sonnet, dispatch ctx_b084f52ebde1) | `ff2985531` | started in parallel; worktrees `../item-fg-builder-recipe-be`, `../item-fg-builder-recipe-fe` |
| 2026-12-07 | T7 be lib move (dispatch ctx_56366fa22116) | `2ecd81087` | succeeded: production/recipe suite 202 pass before and after; new `recipe-write.test.ts` 10 pass (orchestrator rerun: 10 pass); check:arch, api gate, check:parity exit 0; `recipe-loop.shared.ts` removed |
| 2026-12-07 | launch be T8 (Orca worker claude:sonnet, dispatch ctx_dcb4afb0927e) | `2ecd81087` | started |
| 2026-12-07 | fe ownership extension (worker question msg_879c6e0a9748) | – | allowed: `apps/web/src/test/item/ui/fg-builder.test.tsx`, `fg-save-outcome.test.tsx`, `item-refresh-notice.test.tsx` get the `useFgBuilderRecipe` mock export (no assertion change); missed by plan-checks L055 (tests outside the module that mock `use.fg`); no other track writes them |
| 2026-12-07 | T8 be Builder save (dispatch ctx_dcb4afb0927e) | `4dd7ebba3` | succeeded: 50 new tests (31 RED, then 50 GREEN); item + recipe + recipe-write suites 997 pass; api gate and check:parity exit 0; orchestrator rerun `src/test/item/fg` 79 pass. Note: the new RM log rows are written in a bounded sequential loop (at most 100 lines, D09 comment) |
| 2026-12-07 | T10 fe form, api-client (dispatch ctx_b084f52ebde1) | `9ff399f65` | succeeded: RED then 189 green; web gate exit 0 |
| 2026-12-07 | T11 fe ui (same dispatch) | `858f3c439` | succeeded: UI tests AC45, AC54, AC55, AC71, AC108–AC111, AC113, AC114, AC118, AC119 green; test:ui 433 files 4962 pass; web gate exit 0; verify-greps no hit; visual pending (orchestrator after merge) |
| 2026-12-07 | self-review FE, security checkpoint (T12) | `db911ffd4` | checkpoint: no high or medium; Low 1 (Tinjau under New Launching edit), Low 2 (403 text), Info 4 (nil GUID, duplicate labels) accepted for the continuation (fe ownership extended to `recipe-component-picker.tsx`, `recipe-sheet.tsx`); Info 3 rejected (BR12: write depends on read), Info 5 checked after the be merge |
| 2026-12-07 | self-review BE, security checkpoint (T9, dispatch ctx_b4bab57bfd34) | `932b12c5a` | checkpoint: no must-fix; Low 1 (raw SKU in the log text, S26) and Low 2 (sequential log inserts, D09) accepted for the continuation (strip also applied to `describeRecipeSave`); Info 3 and 4 need no change |
| 2026-12-07 | fe continuation (dispatch ctx_f442d5525266) | `a3e628b4d`, `3087f0ee8`, `0755cee9c` | succeeded: security findings 1, 2, 4 fixed test-first (4 new UI tests RED then GREEN); web gate exit 0 (6122 tests); test:ui exit 0 (4967 tests); verify-greps no hit; check:parity exit 0; evidence `Status: PASS`; orchestrator rerun `test:ui src/test/item/fg/builder` 42 pass |
| 2026-12-07 | CODE review fe r1 (codex gpt-6-luna medium, cli, 2 slices) | `0755cee9c` | started |
| 2026-12-07 | CODE review fe r1 | `0755cee9c` | APPROVED, both slices, no finding ([record](../reviews/2026-12-07-item-fg-builder-recipe-code-fe-r1.md)); fe track settled |
| 2026-12-07 | be continuation (dispatch ctx_b30139d03b24) | `c6f93e3a7`, `412143a04`, `1647ae4a6` | succeeded: security findings 1 (control-character strip in the recipe log texts) and 2 (one `createMany` batch log) fixed test-first; scoped api tests 1426 pass; api gate, check:parity, check:security exit 0; evidence `Status: PASS`; orchestrator rerun batch and builder tests 49 pass |
| 2026-12-07 | CODE review be r1 (codex gpt-6-luna medium, cli, 3 slices) | `1647ae4a6` | started |
| 2026-12-07 | CODE review be r1 | `1647ae4a6` | APPROVED, all 3 slices, no finding ([record](../reviews/2026-12-07-item-fg-builder-recipe-code-be-r1.md)); be track settled |
| 2026-12-07 | O7 merge | `6cc7f700e`, `1a10e516a` | be and fe merged with `--no-ff`, no conflict |
| 2026-12-07 | T14 records (ARC) | (this commit) | F2 rows `implemented`; module and item docs statuses; slices-todo F2 row and S3a-2 ticks; PRD row `qa`, `Next: QA`; Postman "Create with recipe (FG Builder, F2)"; `postman:validate` and `git diff --check` pass |
| 2026-12-07 | CODE review branch r1 (codex gpt-6-luna medium, cli, 2 integration slices) | `9d003f2b2` | APPROVED, both slices, no finding ([record](../reviews/2026-12-07-item-fg-builder-recipe-code-branch-r1.md)) |
| 2026-12-07 | baseline O7 (QA) | `9d003f2b2` | check:bun; api build, gate, test (parallel); shared gate; check-parity --strict; web gate, test:ui; check:security: all exit 0. api 12423 pass 0 fail; shared 3100; parity 0/0; web gate 6122; test:ui 4967; security PASS (59 files); no migration changed; logs /tmp/item-fg-builder-recipe/o7/ |
| 2026-12-07 | live QA (Haiku subagent in the Orca tab, screenshots checked by QA) | `9e8db8915` | C1–C9 PASS; findings Q1 duplicate React key (BR35 repeated component), Q2 dot decimal in the edit load |
| 2026-12-07 | QA fix dispatch (dispatch ctx_02574d11bb55) | `585cfb3be`, `f33b6b899` | succeeded: Q1 and Q2 fixed test-first; web gate, test:ui scoped (357), verify-greps exit 0 |
| 2026-12-07 | CODE review QA-fix r1 | `f33b6b899` | REVISE: F1 FT08 (key with an array index) accepted |
| 2026-12-07 | line id dispatch (dispatch ctx_e53afccdd2c8; worker skipped `worker_done`, report read from its transcript) | `421f0c41a`, `e9e9520f5`, `0b8e879da` | succeeded: optional response line `id` (ARC, additive), api reads return it (BE), web keys by it (FE); shared gate 3101, api recipe+fg tests 287, api gate, web gate, test:ui, verify-greps, check:parity exit 0 |
| 2026-12-07 | CODE review QA-fix r2 | `0b8e879da` | APPROVED ([record](../reviews/2026-12-07-item-fg-builder-recipe-code-qafix.md)) |
| 2026-12-07 | QA black box and white box (T16, T17) | `0b8e879da` | BB1–BB23 PASS (live and API, `/tmp/item-fg-builder-recipe/qa-bb.out`), WB1–WB11 PASS; report `docs/qa/2026-12-07-item-fg-builder-recipe.md` |
| 2026-12-07 | QA final review r1 | `9e322810c` | REVISE: F1 white box rows without exact paths and titles, F2 evidence outside `.design-board/qa/`; both accepted and fixed |
| 2026-12-07 | QA final review r2 | `1a08b54b8` | APPROVED ([record](../reviews/2026-12-07-item-fg-builder-recipe-qa-final-r1.md)) |
| 2026-12-07 | self-review QA (T18) | `1a08b54b8` | pass: docs/qa/README.md checklist; every F2 AC has a BB row and every F2 BR a WB row with existing paths and exact test titles; no high or medium finding open; no secret in the evidence |
| 2026-12-07 | QA sign-off (T19) | `1a08b54b8` | PASS: Mikael (QA holder), 2026-12-07; next: branch-finish (fresh verify on the final commit, push + PR into staging) |
| 2026-12-07 | merge of the PR base | `b5f684908` | `origin/staging` merged without conflict (62 commits; no migration, no lesson or AC id collision) |
| 2026-12-07 | lessons close-out | (this commit) | Lessons: L505 (rule text before "deviation", design r2), L506 (stop only recorded PIDs), L507 (repeated lines need a line id, QA-fix r1), L508 (QA evidence in `.design-board/qa/`, QA final r1), L509 (grep test mocks of a hook module, fe ownership extension). Plan review r1 findings, the security lows, and Q2: no lesson (covered by L268, L139, L007). Fold due: 120 active lessons |
