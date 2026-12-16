# Review — item slice S9 DESIGN, round 2 (delta)

- Stage: DESIGN, round 2 (delta `0568f64b5..3c0476ed4`)
- Reviewed SHA: 3c0476ed4
- Reviewer: agy:gemini-4-neon-high (AGY 1.5.28, cli `--mode plan --sandbox`, no-shell spec, detached scratch checkout; `git status --short` empty after)
- Author: claude:claude-opus-5-5 (SA + ARC, Mikael)
- Slices: data, prodev, disc (parallel)
- Result: data APPROVED (1 low), disc APPROVED (1 low), prodev REVISE (1 medium, 2 low). Fixes in the next commit; round 3 re-runs slice prodev only.

## Slice data

Verdict: APPROVED
Summary: All five Round 1 findings for slice `data` (F1–F5) are fixed across `docs/modules/prodev/items/data.md` and `docs/modules/forecast/discontinue-items/data.md`, and the cited source lines match the codebase. One low-severity factual discrepancy remains in the delta: `rm-planning-item-key.migration.test.ts` tests the historical S3b-1 migration in an isolated schema and does not need to change when S9 drops `rm_work_orders_item_source_check`.

Findings:
- id: F1
  severity: low
  rule: D01
  path: docs/modules/prodev/items/data.md:68-70
  evidence: Lines 68–70 state that `apps/api/src/test/migration/rm-planning-item-key.migration.test.ts:319,416,424` (`item_source_check`) changes in the plan alongside `forecast-discontinue.test.ts:213-219`. Unlike `forecast-discontinue.test.ts:5,208-219` (which queries the live `public` schema and will fail when the two new `rm_work_orders_%_period_key` partial uniques are added), `apps/api/src/test/migration/rm-planning-item-key.migration.test.ts:6-10,129-130` creates an isolated private schema (`CREATE SCHEMA "test_rm_planning_item_key_..."`) and applies only the historical `20261209120000_rm_planning_item_key/migration.sql` file, which still creates `rm_work_orders_item_source_check`. Editing lines 319, 416, and 424 of that historical migration test is unnecessary and would weaken or break it.
  fix: Update `docs/modules/prodev/items/data.md:68-70` to name only `apps/api/src/test/migration/forecast-discontinue.test.ts:213-219` as changing in the plan, and note that `rm-planning-item-key.migration.test.ts` stays unchanged because it runs the historical S3b-1 migration SQL in a private schema.


## Slice prodev

Verdict: REVISE
Summary: Ten of eleven Round 1 findings for slice "prodev" are resolved and their source citations match the codebase, including lock order (BR20), `use_size_calc`/cap 100, BR14 writers, `gender`, item-unit Prodev supply, Purchase `GENERAL` gates, and legacy Projection 404s. However, Round 1 F4's batched recipe-write requirement remains unfixed in `flow.md:22` (still looping single-FG `findRecipeLoop` and `replaceRecipe` per member under `PRODUCTION_RECIPE_GRAPH`, violating D09 and missing mutual cycles between adopted members), Round 1 F2 left `BOM cap 200 unchanged` in `README.md:251`, and `README.md:179` over-claims that `"Termasuk Prodev"` (`po/prodev-source`) carries member SKUs.

Findings:
- id: F1
  severity: medium
  rule: D09, BR20
  path: docs/modules/prodev/items/flow.md:22
  evidence: Round 1 F4 required batched writes for both items and recipes (D09) and its disposition claimed "batched writes", but `flow.md:22` still specifies `P->>R: findRecipeLoop, then replaceRecipe per member (batched line writes, unit per line, use_size_calc)`. In `apps/api/src/lib/recipe-write.ts:179-202`, `replaceRecipe` operates on one `itemId` and runs three statements (`productionRecipe.upsert`, `productionRecipeLine.deleteMany`, `productionRecipeLine.createMany`); `findRecipeLoop` (`:212-229`) also runs one recursive SQL query per `fgId`. Looping both per member over up to 20 members runs up to 80 sequential queries while holding the global `PRODUCTION_RECIPE_GRAPH` advisory lock (violating `rules/data.md:170-171` "Never loop `prisma.x.upsert()` per row" and regressing from old `projection.service.ts:400-418` `replaceBoms`, which batched all members in 4 statements). In addition, running `findRecipeLoop` against DB state per member before writes misses a mutual cycle between two adopted `NEW_LAUNCHING` members with `plan_purchase = true` edited in the same Projection save (`componentReason` at `recipe-write.ts:117-124` permits live `FG` with `plan_purchase = true`), whereas `readReachableLoopEdges` (`recipe-write.ts:238-254`, used by `production/recipe/import/bulk/bulk.upsert.ts:214-239`) handles multi-FG batches in one recursive query plus an in-memory graph check.
  fix: Update `flow.md:22,45,59` (and `README.md:180` BR20) to use `readReachableLoopEdges` (`src/lib/recipe-write.ts:238`) with an in-memory multi-member loop check, followed by a batched `replaceRecipes` helper in `src/lib/recipe-write.ts` (4 statements across all members, matching `projection.service.ts:406-417`: header `createMany` with `skipDuplicates`, header `updateMany`, line `deleteMany`, line `createMany`).

- id: F2
  severity: low
  rule: H01
  path: docs/modules/prodev/items/README.md:251
  evidence: Round 1 F2 flagged `README.md:242` (now line 251, Coverage row `C10`) for keeping a 200-line BOM cap. After the delta, `README.md:251` still reads `| C10 | Non-functional, privacy, compliance | Clear | member cap 20, BOM cap 200 unchanged; activity log on every write |`, contradicting BR7 (`:167`), ID3 (`:129`), ID7 (`:133`), Clarifications (`:283`), `api.md:17`, and `ui.md:12`, which set the cap to 100 (`PRODUCTION_RECIPE_MAX_LINES`).
  fix: Update `README.md:251` (row `C10`) from `BOM cap 200 unchanged` to `BOM cap 100 (PRODUCTION_RECIPE_MAX_LINES, ID7)`.

- id: F3
  severity: low
  rule: BR19, H06
  path: docs/modules/prodev/items/README.md:179
  evidence: `README.md:179` (BR19) states `The Prodev bucket label in the PO Candidate and the "Termasuk Prodev" source show the member SKUs ("Prodev · MAGNETISM · PW110E-MAG, V2E-MAG"); the wire key fg_names stays and holds the SKUs of the item members`. Checking the `"Termasuk Prodev"` endpoint shows `packages/shared/src/purchase/po/po-prodev-source.schema.ts:22-24` and `apps/api/src/modules/application/purchase/po/prodev-source/prodev-source.service.ts:38-45` return only `{ projection_id, name, finished }` (where `name` is `forecast_group.name`, `prodev-projection.shared.ts:26`) with no `fg_names` field, and `api.md:55` declares no schema change to `po/prodev-sources`. Only the PO Candidate bucket (`workOrderSourceOf` in `prodev-projection.shared.ts:40`) carries `fg_names` and displays member SKUs (`ui.md:14,64`, `AC29`).
  fix: Narrow `README.md:179` (BR19) to state that the PO Candidate Prodev bucket label shows the member SKUs via `fg_names` (`"Prodev · MAGNETISM · PW110E-MAG, V2E-MAG"`), while `"Termasuk Prodev"` (`po/prodev-sources`) keeps returning `{ projection_id, name, finished }` for item-member Prodev allocations (unless adding `fg_names` to `ResponsePurchaseOrderProdevSourceSchema` is intended and documented in `api.md:55` and `ui.md`).


## Slice disc

Verdict: APPROVED
Summary: All ten accepted round-1 findings (F1–F10) for slice `disc` are fixed in commit `3c0476ed4`, and every cited `path:line` matches the source code and schema. The delta introduces no high- or medium-severity defects; one low-severity shorthand omission remains in `api.md:14` where `anchor` omits its retained `equivalent_fg` and `valid` fields.

Findings:
- id: F1
  severity: low
  rule: H01
  path: docs/modules/forecast/discontinue-items/api.md:14
  evidence: Line 14 states `` `anchor` becomes `{ item_id, sku, name, uom, quantity }` (so an invalid anchor still shows) ``, omitting `equivalent_fg` and `valid`, which currently live inside `ResponseDiscontinueFgSchema.anchor` (`packages/shared/src/forecast/discontinue/discontinue.schema.ts:61-67`) and are read as `row.original.anchor.equivalent_fg` and `anchor.valid` (`apps/web/src/features/forecast/discontinue/components/fg-columns.tsx:31,89`).
  fix: Write `` `anchor` becomes `{ item_id, sku, name, uom, quantity, equivalent_fg, valid }` `` in `docs/modules/forecast/discontinue-items/api.md:14` so the contract lock does not read as dropping or hoisting those two fields.


## Dispositions

| Slice | Finding | Disposition |
|---|---|---|
| data | F1 (low) | accepted — `data.md` names only `forecast-discontinue.test.ts:213-219`; the S3b-1 migration test runs the historical SQL in a private schema and stays |
| prodev | F1 (medium) | accepted — `flow.md` and BR20: one multi-member loop check (`readReachableLoopEdges` `recipe-write.ts:238` + in-memory graph) and one batched `replaceRecipes` (4 statements, as old `replaceBoms` `projection.service.ts:400-417`) |
| prodev | F2 (low) | accepted — README C10 says BOM cap 100 |
| prodev | F3 (low) | accepted — BR19: only the PO Candidate bucket shows member SKUs (`fg_names`); `po/prodev-sources` keeps `{ projection_id, name, finished }` |
| disc | F1 (low) | accepted — `api.md` anchor keeps `equivalent_fg` and `valid` |

Candidate lessons: none new (prodev F1 is the r1 F4 fix that was incomplete; the r1 disposition said "batched" but the flow kept a per-member loop — covered by the review-loop rule to check each disposition against the text).
