# Forecast — Discontinue FG in Recipes

Status: implemented ([plan](../../../plans/2026-11-23-recipe-discontinue.md))
Owner modules: backend `apps/api/src/modules/application/forecast/recipe/`, contract `packages/shared/src/forecast/recipe/`, frontend `apps/web/src/features/forecast/recipe/`
Base path: `/api/app/forecast/recipe`
Files: [ui](ui.md) · [api](api.md)
Branch: `bugfix/recipe-show-discontinue` (Bug job escalated to Full: business rule change, `@erp/shared` contract change, `apps/api` and `apps/web`, L143)

## Purpose

The Recipes (BOM) screen hides every FG with status `DISCONTINUE`. Forecast Discontinue lists only a
`DISCONTINUE` FG that has a recipe. So a `DISCONTINUE` FG without a recipe shows on no screen, and PPIC
cannot give it a recipe. This change shows `DISCONTINUE` FG on the Recipes screen again.

## Problem and impact

- Problem: a `DISCONTINUE` FG without a recipe is invisible on Recipes (tab "recipes" and tab "missing")
  and on Forecast Discontinue. Example: `PW110P-PRI`, `DW110P-PRI`, `V2P-PRI` (PRINCESS Parfum Intense).
- Who: PPIC, who keeps the recipes and plans the use-up of RM of Discontinue FG.
- Outcome: PPIC finds a `DISCONTINUE` FG on Recipes, gives it a recipe, and then plans it on Forecast
  Discontinue.
- Success signal: `PW110P-PRI` shows in tab "missing"; after its recipe is saved, it shows on
  `/forecast/discontinue`.
- Non-goals: `NEW_LAUNCHING` FG stay hidden (Prodev owns them). The BOM projection, RM planning, Materials,
  and Forecast FG keep their status rule. No change in the Forecast Discontinue module.
- Affected: forecast recipe list, count, detail, CSV and print reports (backend, contract, web).

## Codebase findings

- Exists: `recipeWhereSql` excludes `DISCONTINUE` and `NEW_LAUNCHING` (`apps/api/src/modules/application/forecast/recipe/recipe-read.shared.ts:37`). The list (`recipe.service.ts:78`), the CSV export (`recipe-export.service.ts:39,96`), and the table report (`recipe.service.ts:269`) use it.
- Exists: the detail returns 404 for `DISCONTINUE` and `NEW_LAUNCHING` (`recipe.service.ts:152`).
- Exists: the recipe upsert and delete have no status filter (`recipe.service.ts:167,224`). The recipe import has no status filter (`recipe/import/import.service.ts:136`).
- Exists: the BOM projection reads only `BOM_ELIGIBLE_FG_STATUSES` = `ACTIVE`, `FAVOURITE` (`recipe-bom.shared.ts:58,85`; `forecast/internal/forecast.types.shared.ts:3`). A row without a projection shows "not available" (`recipe.service.ts:17,34-42`). RM planning and Materials use the same constant (`rm-planning.scope.shared.ts:150,267`, `rm-planning.source.shared.ts:98`, `materials/materials.service.ts:54`).
- Exists: Forecast Discontinue BR1 needs one counted recipe line (`forecast/discontinue/discontinue.read.shared.ts:29`; [plan BR1](../../../plans/2026-11-11-forecast-discontinue.md)). Its plan assumed that recipes of `DISCONTINUE` FG exist (plan line 62).
- History: commit `c2f50e0c3` (2026-10-07, "hide discontinued FG from recipes") added the filter and its tests in `apps/api/src/test/forecast/recipe/` (`recipe.service.test.ts`, `recipe.routes.test.ts`, `recipe.export.test.ts`). Commit `d76e8b4d9` added `NEW_LAUNCHING`. Legacy docs repeat the rule (`apps/api/docs/application/forecast/recipe/README.md:10`, `frontend-integration.md:22`).
- Exists: the screen exports through the table report: `POST /report/csv` and `/report/print` (`use.recipe-report.ts:8-23`, `GenericReportActions` in `recipe-table.tsx:65`). `GET /export/csv` and `/export/print` have web callers only in `useActionRecipeExport` (`use.recipe.ts:174-183`), and no screen renders it or `RecipeExportActions` (dead code, reported). The report body uses its own strict query object without `fg_status` (`packages/shared/src/forecast/recipe/recipe.schema.ts:160-170`).
- Affected tests: the `c2f50e0c3` cases assert the hiding (`apps/api/src/test/forecast/recipe/recipe.service.test.ts:67-96,206-211`, `recipe.export.test.ts:54-75`, `recipe.routes.test.ts:123-135`). The change inverts them for `DISCONTINUE` and keeps the `NEW_LAUNCHING` exclusion.
- Exists: `ResponseFGRecipeDTO` has no FG status (`recipe-read.shared.ts:15-31`). `QueryFGRecipeSchema` has no status filter (`packages/shared/src/forecast/recipe/recipe.schema.ts:107`).
- Reuse: the Inventory FG list filters one `status` with `FG_STATUS` options (`apps/web/src/features/inventory/fg/components/fg-filters.tsx:23`). `FG_STATUS_LABEL` has the label "Discontinue" (`apps/web/src/features/inventory/fg/fg.labels.ts:3`). `StatusPill` exists in `apps/web/src/components/ui/status-pill`.
- Data (development database `flamboyan`, read-only queries, 2026-11-23): live FG by status and recipe: `ACTIVE` 183 with, 17 without; `DISCONTINUE` 63 with, 102 without; `NEW_LAUNCHING` 9 with. Tab "missing" grows from 17 to 119 rows. Production is not checked.
- Practice: ERP systems keep the BOM of a discontinued item so planning can use up the remaining components. Sources: [SAP Discontinued Parts](https://help.sap.com/SAPHelp_46c/helpdata/EN/f4/7d2bd444af11d182b40000e829fbfe/content.htm), [Oracle PeopleSoft Component Use Up](https://docs.oracle.com/en/applications/peoplesoft/financials-and-supply-chain-management/9.2.056/peoplesoft-manufacturing/component-use.html), [Infor LN use up remaining stock](https://docs.infor.com/ln/10.8/en-us/lnolh/tialternatmatug/tiom000420.html).
- Recommendation: remove `DISCONTINUE` from the recipe status filter and the detail guard; keep `NEW_LAUNCHING`. Add `fg_status` to the recipe response and an optional `fg_status` query filter. Keep `BOM_ELIGIBLE_FG_STATUSES` unchanged.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| PPIC | See `DISCONTINUE` FG in the recipe list, reports, and detail | `forecast:recipe:read` (unchanged) | all FG | implemented |
| PPIC | Create, edit, delete the recipe of a `DISCONTINUE` FG | `forecast:recipe:write` (unchanged) | all FG | implemented |

No new permission key.

## Scope

In scope:
- Recipe list (tab "recipes" and tab "missing"), count, detail, CSV export, and table report show `DISCONTINUE` FG.
- `fg_status` in the recipe response; a "Discontinue" badge next to the FG name of a `DISCONTINUE` FG.
- An optional single-select `fg_status` filter on the list, export, and report.

Out of scope:
- `NEW_LAUNCHING` FG (Prodev owns them; user answer Q1).
- A BOM projection for `DISCONTINUE` FG (user answer Q3).
- Changes in Forecast Discontinue, RM planning, Materials, or Forecast FG.
- Bulk data entry of the 102 missing recipes (PPIC uses the screen or the existing recipe import).

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | The recipe list, count, CSV export, and table report include live FG of every status except `NEW_LAUNCHING`. | user 2026-11-23; Q1 | service (`recipeWhereSql`) | implemented |
| BR2 | The recipe detail of a live `DISCONTINUE` FG returns the recipe; a `NEW_LAUNCHING` or deleted FG returns 404. | user 2026-11-23; Q1 | service | implemented |
| BR3 | A `forecast:recipe:write` holder creates, edits, and deletes the recipe of a `DISCONTINUE` FG with the rules of any other FG. | user 2026-11-23; `recipe.service.ts:167,224` | service (no change) | implemented |
| BR4 | The BOM projection of a `DISCONTINUE` FG row is not available (the screen shows "FG tidak memenuhi syarat"); `BOM_ELIGIBLE_FG_STATUSES` stays `ACTIVE`, `FAVOURITE`. | Q3 | service (no change) | implemented |
| BR5 | Each recipe row carries `fg_status`. The web shows the badge "Discontinue" next to the FG name only for `DISCONTINUE`. | Q2, Q5 | contract, web | implemented |
| BR6 | An optional `fg_status` filter takes one of `PENDING`, `ACTIVE`, `FAVOURITE`, `DISCONTINUE`; empty means all. Another value is a validation error (422 `VALIDATION_ERROR`, the default of `validate(...)`). List, export, and report apply it. | Q4, Q6 | contract, service, web | implemented |
| BR7 | A `DISCONTINUE` FG whose saved recipe has a counted RM shows on Forecast Discontinue (Discontinue BR1, unchanged). | `discontinue.read.shared.ts:29` | discontinue service (no change) | implemented |

## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given `PW110P-PRI` is `DISCONTINUE` without recipe, when PPIC opens tab "missing" and searches "PRI", then the row `PW110P-PRI` shows | `/forecast/recipe?tab=missing` | service test + QA black box |
| AC2 | BR1 | Given a `DISCONTINUE` FG with a recipe, when PPIC opens tab "recipes", then its row shows with its recipe items | `/forecast/recipe` | service test |
| AC3 | BR1 | Given a `NEW_LAUNCHING` FG without recipe, when PPIC opens tab "missing", then the FG does not show | `/forecast/recipe?tab=missing` | service test |
| AC4 | BR1 | Given a deleted `DISCONTINUE` FG, when PPIC opens either tab, then the FG does not show | `/forecast/recipe` | service test |
| AC5 | BR1 | Given a `DISCONTINUE` FG without recipe, when PPIC exports the "missing" CSV, then the CSV has its code | `/forecast/recipe?tab=missing` | report test (`POST /report/csv`) + export test (`GET /export/csv`) |
| AC6 | BR2 | Given a `DISCONTINUE` FG, when `GET /api/app/forecast/recipe/:fg_slug`, then 200 with its recipe | API only | route test |
| AC7 | BR2 | Given a `NEW_LAUNCHING` FG, when `GET /api/app/forecast/recipe/:fg_slug`, then 404 "FG tidak ditemukan" | API only | route test |
| AC8 | BR3, BR7 | Given `V2P-PRI` is `DISCONTINUE` without recipe, when PPIC saves a recipe with one counted RM, then 200, and `GET /api/app/forecast/discontinue/fg` lists `V2P-PRI` | `/forecast/recipe`, `/forecast/discontinue` | route test + QA black box |
| AC9 | BR4 | Given a `DISCONTINUE` FG with a recipe, when PPIC opens tab "recipes", then its BOM history, forecast, and safety stock show the existing label "FG tidak memenuhi syarat" (`available: false`) | `/forecast/recipe` | service test (`available: false`) |
| AC10 | BR4 | Given RM X is only in the recipe of a `DISCONTINUE` FG, when RM planning runs, then RM X gets no BOM need from that FG | API only | existing RM planning tests (unchanged) |
| AC11 | BR5 | Given rows of status `ACTIVE` and `DISCONTINUE`, when the list loads, then each row has its `fg_status`, and only the `DISCONTINUE` row shows the badge "Discontinue" | `/forecast/recipe` | service test + UI test |
| AC12 | BR6 | Given FG of status `ACTIVE` and `DISCONTINUE` without recipe, when PPIC filters status "Discontinue" on tab "missing", then only the `DISCONTINUE` FG show; export and report give the same rows | `/forecast/recipe?tab=missing` | service test + export test + report test (`POST /report/csv` with `query.fg_status`) |
| AC13 | BR6 | Given the query `fg_status=NEW_LAUNCHING`, when the list is called, then 422 `VALIDATION_ERROR` | API only | route test + shared schema test |

QA scope: report needed: black box AC1–AC13, white box BR1–BR7.

## Abuse cases

The change touches a scoped read and an export.

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Hidden status through the filter | A client sends `fg_status=NEW_LAUNCHING` to list or export Prodev FG | 422 `VALIDATION_ERROR`; no `NEW_LAUNCHING` row | BR6, H02, H03 | route test | implemented |
| AB2 | Read without permission | A token without `forecast:recipe:read` requests the list or a `DISCONTINUE` detail | 403 (unchanged guard) | S01 | existing route tests | implemented |
| AB3 | Export size | An export of every status grows the CSV | the existing 50,000-row cap applies (`recipe.service.ts:273`) | S18 | existing export test | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| H06 | Additive contract: `fg_status` joins the response and the query; no field is removed or renamed | Existing clients keep working; the contract lock stays additive (L212) |
| S01 | No new permission key; the existing `forecast:recipe:read` and `forecast:recipe:write` guards apply | The change widens rows of an existing screen, not an action |
| H03 | The `fg_status` query value goes through `validate("query", ...)` with the shared enum that excludes `NEW_LAUNCHING`; the report body goes through `validate("json", ...)` with the same enum (H02) | A filter value must not reopen rows that Prodev owns (BR6, AB1) |
| FA03 | The web reuses `FG_STATUS_LABEL` from the Inventory FG feature (labels import allowed) | One label per status in the web app |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-11-23; DB query |
| C2 | Actors, permissions, scope | Clear | existing keys `forecast:recipe:read`/`write`; no new key |
| C3 | Scope and non-goals | Clear | Q1, Q3 |
| C4 | Rules and examples | Clear | BR1–BR7, AC1–AC13 |
| C5 | Data, lifecycle, delete strategy | N/A | no new data; recipe delete unchanged |
| C6 | States and transitions | N/A | FG status transitions unchanged |
| C7 | UX flow and list mode | Clear | Q2, Q4, Q5, Q6; list mode stays paged (existing screen) |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB3 |
| C9 | Integrations and background work | Clear | recipe import already accepts `DISCONTINUE` (`import.service.ts:136`); no new job |
| C10 | Non-functional, privacy, compliance | Clear | export cap unchanged (S18) |
| C11 | Impact on modules and the contract | Clear | additive `fg_status` in response and query (`packages/shared/src/forecast/recipe/recipe.schema.ts`); Forecast Discontinue gains rows without code change |
| C12 | Terminology | Clear | Discontinue FG, recipe, BOM (`docs/product-context.md`) |
| C13 | Completion signal | Clear | AC1–AC13 |

## Clarifications

### Session 2026-11-23

- Q: Hide `DISCONTINUE` FG from Recipes? → A: No; Recipes must not hide them (user).
- Q1: `NEW_LAUNCHING` after the change? → A: stays hidden (user, default).
- Q2: A status label in the Recipes table? → A: yes; add `fg_status` to the response (user, default).
- Q3: BOM projection of a `DISCONTINUE` row? → A: "—"; `BOM_ELIGIBLE_FG_STATUSES` unchanged (user, default).
- Q4: A status filter on Recipes? → A: yes (user).
- Q5: Label form? → A: a badge next to the FG name, only for `DISCONTINUE` (user).
- Q6: Filter form? → A: single-select `fg_status`, default all; `NEW_LAUNCHING` rejected (user, default).
- ASSUMPTION: the badge shows in both tabs; the export and report get no new status column → the start bundle shows it.

## Ready

Ready: 2026-11-23, user — the Definition of Ready holds (`feature-discovery` step 7). Next: SA (`ui.md` requirements, `feature-design` step 6 part A).

## Open questions

- none
