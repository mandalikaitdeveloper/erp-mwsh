# Issuance mode: RM Issuance and RM usage follow FG Forecast

Status: implemented ([2026-11-30-issuance-forecast-eligibility](../../../plans/2026-11-30-issuance-forecast-eligibility.md))
Owner modules: backend `apps/api/src/modules/application/inventory/issuance/`, `apps/api/src/modules/application/forecast/rm/`, `apps/api/src/modules/auth/` (`GET /api/auth/me`); contract `packages/shared/src/forecast/rm/`, `packages/shared/src/auth/`; frontend `apps/web/src/features/inventory/issuance/`, `apps/web/src/features/forecast/rm/`, `apps/web/src/features/rbac/role/`, `apps/web/src/components/layout/`
Base path: `/api/app/inventory/issuance/rm`, `/api/app/forecast/rm`, `/api/auth/me`
Plans: [2026-11-30-issuance-forecast-eligibility](../../../plans/2026-11-30-issuance-forecast-eligibility.md)

## Purpose

The Forecast setting `fg_forecast_active` selects how ERP plans RM. When FG Forecast is
inactive, planners record RM Issuance for every RM, and the RM forecast reads that issuance plus
the FG issuance through the BOM. When FG Forecast is active, every RM plans through FG and the
BOM, and RM Issuance is off.

## Problem and impact

- Problem: RM Issuance accepts only RM with `is_others = true`. In one deployment (user report 2026-11-30; the local database has none of these rows) the RM master
  has 81 RM and RM Issuance shows 42. 32 imported packaging RM with `is_others = false` are hidden,
  with 559 issuance entries (2025-01 to 2026-10). Even when visible, the RM forecast never reads
  direct RM issuance of a regular RM: it reads only FG issuance through the BOM.
- Who: PPIC planners and warehouse staff who record RM Issuance; planners who read Forecast RM
  and the Recommendation.
- Outcome: with FG Forecast inactive, every non-deleted RM accepts issuance, and the RM forecast
  uses that issuance. With FG Forecast active, RM Issuance is off and RM plans only through FG.
- Success signal: with FG Forecast inactive, the 32 packaging RM show in RM Issuance, accept
  input, and their usage history in Forecast RM equals RM Issuance plus BOM per month.
- Non-goals: no change to `is_others` values; no reimport of the 559 entries; no automatic
  forecast recalculation; no change to FG forecast rules; no organization boundary (S09).
- Affected data: `forecast_settings.fg_forecast_active` (read only), `rm_issuances`,
  `fg_issuances`, `fg_recipe_items` (read), `rm_forecasts`, `rm_safety_stocks` (written only by a
  user-run RM run).

## Codebase findings

- Exists: `fg_forecast_active` defaults to `true` in the schema (`apps/api/prisma/schema.prisma:596`)
  and in every backend fallback; `rm-forecast.mapper.utils.ts:63` has a parameter default `false`
  that no caller uses. Settings save writes only the row and a history row
  (`forecast/settings/settings.service.ts:187-258`).
- Affected (eligibility): `ELIGIBLE_WHERE` with `rm.is_others = TRUE`
  (`inventory/issuance/rm/issuance.service.ts:109`, used at `:181`, `:221`); save gate `:264`, `:306`;
  import preview `rm/import/import.service.ts:61`; worker `rm/import/queue/issuance-import.worker.ts:41`;
  web picker `isOthers` (`apps/web/src/features/inventory/issuance/rm/components/form/bulk-save-dialog.tsx:142`,
  `lock-dialog.tsx:88`, `apps/web/src/features/inventory/rm/components/rm-picker.tsx:72-77`), which
  also needs `inventory:rm:read`. Origin: commit `d707eb511` re-pointed the old `is_can_forecast` gate.
- Affected (usage source): run `forecast/rm/internal/rm-forecast.run.shared.ts:576-583`; list and
  detail `rm-forecast.read.shared.ts:257-268`, `:528`, `:747`; safety average `fetchRmAvgSales`
  (`:281`); default order `rm-planning.scope.shared.ts:145-171`. All split by `is_others`.
- Affected (active mode): `rm-forecast.read.shared.ts:660` picks `RM_ENGINE` (the stored RM run, fed by RM issuance) for Others RM;
  the history of Others RM reads RM issuance (`:257-268`); the planning scope keeps Others RM (`rm-planning.scope.shared.ts:264`).
- Exists, unchanged: the M-1 period rule (`inventory/issuance/internal/issuance-period.shared.ts:8`,
  web `max={latestClosedPeriod()}`); the RM run never overwrites FINALIZED rows
  (`rm-forecast.run.shared.ts:492`); the RM run skips an RM with anchor usage 0 (`:126-131`).
- Exists: no forecast, BOM, or safety query filters on channel. All channels sum, `ALL` included
  (`rm-forecast.issuance.shared.ts:17-26`, `rm-forecast.bom.shared.ts:36-45`).
- Exists: RM Issuance lock already accepts every non-deleted RM (`issuance.service.ts:268-272`, `:376-396`).
- Exists: the import worker commits per chunk of 500 (`rm/import/bulk/bulk.upsert.ts:38`, `:71`) and the queue retries 3 times (`rm/import/queue/issuance-import.queue.ts:13`).
- Exists: anchor groups reject Others RM (`forecast/rm/anchor-group/anchor-group.read.shared.ts:29`).
- Exists: FG Issuance has no `is_others` rule. The FG picker sends no status filter
  (`apps/web/src/features/inventory/issuance/fg/components/form/fg-picker.tsx:31-33`), so it offers
  PENDING FG that the save rejects (`inventory/issuance/fg/issuance.service.ts:295-296`).
- Exists: the sidebar reads settings only with `forecast:rm:read`, fallback active
  (`apps/web/src/components/layout/use.navigation.ts:16-17`). `GET /forecast/settings` needs
  `forecast:read` or `forecast:rm:read` (`forecast/settings/settings.route.ts:39`).
- Exists: RM Issuance permission keys `inventory:rm-issuance:{read,write,lock,export,import}`
  (`packages/shared/src/rbac/permissions.ts:72-76`); role editor `apps/web/src/features/rbac/role/use.permission-editor.ts`.
- Exists: the shell bootstrap calls `GET /api/auth/me` (`auth/auth.route.ts:23`, `auth/auth.service.ts:343-368`; web `features/auth/auth.shell.ts`). The web types it locally (`features/auth/auth.schema.ts:43`).
- Rows path (L260): RM Issuance rows come only from RM Issuance save and import. The 559 rows
  exist on RM that the gate now hides; no screen can show them today.
- Practice: a planning mode switch changes which records drive demand; data recorded under the
  other mode stays stored and auditable (S02 audit, `docs/product-context.md`).
- Recommendation: one eligibility function and one usage-source function, each used by every
  read and write path; the mode flag reaches the web through `/me`.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Warehouse staff, PPIC | Read RM Issuance (both modes, API) | `inventory:rm-issuance:read` | all | implemented |
| Warehouse staff, PPIC | Save, lock, import RM Issuance (inactive mode only) | `inventory:rm-issuance:write`, `:lock`, `:import` | all | implemented |
| Forecast admin | Change FG Forecast active | `forecast:settings` | all | implemented |
| Any logged-in user | Read the RM Issuance mode flag through `GET /api/auth/me` | none (self-service) | own session | implemented |

## Scope

In scope:
- RM Issuance eligibility by mode (lists, rekap, exports, reports, save, lock, import, worker).
- RM Issuance off in active mode: backend write rejection, hidden menu, info page, hidden keys in the role editor.
- RM usage source in both modes (run, history column, hover, safety average, default order).
- FG picker excludes PENDING.
- RM master (legacy Inventory → RM, on `main`): Others checkbox and bulk Others action hidden while FG Forecast is active (BR14).
- Item master RM form (`features/item/rm`, on `staging` only): the same rule in a second branch from `staging`, right after this PR merges and `main` is back-merged into `staging` (user, 2026-11-30).

Data: no schema change, so this folder has no `data.md`. The usage formula and the mode table live in `flow.md`.

Out of scope:
- Recalculation of stored forecasts (the user runs it; Rollout note in the plan).
- FG forecast rules, FG Others, channel model changes.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | With FG Forecast inactive, RM Issuance list, rekap, export, and report include every non-deleted RM; `is_others` has no effect. | User D3, 2026-11-30 | service | implemented |
| BR2 | With FG Forecast inactive, RM Issuance save, lock, unlock, and import accept every non-deleted RM. Permissions, the M-1 period rule, row locks, and active channels still apply. | User D3, task brief | service, worker | implemented |
| BR3 | With FG Forecast active, RM Issuance save, lock, unlock, import preview, and import execute answer 409 `RM_ISSUANCE_DISABLED`, and the import worker fails the job without retry; none of them writes a row. A write and a settings save never interleave: each write decides on the mode under a shared lock on the settings row. Reads stay allowed. | User D3b, Q4; review r1 F1, F2 | service, worker | implemented |
| BR4 | With FG Forecast active, the web hides the RM Issuance menu, shows an info page without actions on its URLs, and hides the RM Issuance keys in the role editor. Stored grants stay. | User D3, Q5b, Q6 | web | implemented |
| BR5 | The bootstrap `GET /api/auth/me` returns `rm_issuance_enabled`, which is true only when FG Forecast is inactive. A missing settings row counts as active. | User Q5a; schema default | service | implemented |
| BR6 | FG Issuance never filters by `is_others`. The FG picker offers only non-deleted FG that are not PENDING, as the save does. | User D5; `fg/issuance.service.ts:295` | web, service | implemented |
| BR7 | FG and RM Issuance accept only closed periods (up to M-1), also for the RM that BR1 adds. | User D2; `issuance-period.shared.ts:8` | service, web | implemented |
| BR8 | With FG Forecast inactive, the usage of an RM in a month is its RM Issuance of every channel plus the FG Issuance of every channel exploded through the BOM. No channel is special. | User D1, D2 | service | implemented |
| BR9 | With FG Forecast inactive, the RM run, the Riwayat Pemakaian column, the safety window average, and the default demand order all use the BR8 usage. The safety formulas stay: regular RM = the average; Others RM = the average × % Safety; anchor-group RM = the FG path. The default order uses the month before the read period. | User D1, Q3; review r1 F3, F5 | service | implemented |
| BR10 | Forecast RM shows one total per month in Riwayat Pemakaian; a hover shows the RM Issuance part and the BOM part. Print and CSV show the total only. | User D1, Q2 | web, contract | implemented |
| BR11 | With FG Forecast active, every RM plans through FG and the BOM, and no path reads RM Issuance. An Others RM outside every recipe of an ACTIVE or FAVOURITE FG is not in Forecast RM (list, `is_others=true` list, reports; detail → 404), and an RM run skips it. A run reads the mode once and uses it for every decision. | User D3c, Q1; review r1 F4 | service | implemented |
| BR12 | A settings save itself changes no issuance row and no stored forecast. Stored forecasts change only on the next RM run, which never overwrites FINALIZED rows. | `settings.service.ts:187-258`; `rm-forecast.run.shared.ts:492`; user D4 | service | implemented |
| BR13 | An RM with BR8 usage 0 in the anchor month is skipped with `NO_ANCHOR_ISSUANCE`. No other source fills missing history. | Task brief; `rm-forecast.run.shared.ts:126-131` | service | implemented |
| BR14 | With FG Forecast active, the RM master (Inventory → RM) hides the Others checkbox in the create and edit forms and the bulk "Others" action in the RM list. A save keeps the stored `is_others` value. The Others column stays visible. | User, 2026-11-30 (during execution) | web | implemented |
| BR15 | An Others RM is forecast by hand only, like an Others FG: no RM run (global or targeted) computes it. A global run leaves it out; a targeted run of it answers like a missing RM. Its usage history and safety still show, and the planner edits its forecast by hand (inactive mode). | User, 2026-11-30 (after QA): "RM ataupun FG others itu fungsinya untuk manualy forecast" | service, web | implemented |

## Acceptance criteria

Common data: FG Forecast inactive unless stated; today 2026-11-30 (latest closed period 2026-10);
RM `PKG-BOX-50` with `is_others = false`, not in an anchor group, in the recipe of FG `FG-A`
(status ACTIVE, 1 box per unit, `use_size_calc = false`); RM `OTH-TAPE` with `is_others = true`,
in no recipe; channels `ALL` and `OFFLINE` active; RM run horizon 4; no additional ratio, no
FINALIZED row, unless stated.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given `PKG-BOX-50` with 120 issued on channel `ALL` in 2026-10, when the user opens RM Issuance for 2026-04 to 2026-10, then `PKG-BOX-50` shows with total 120 | `/inventory/issuance/rm` | service test |
| AC2 | BR1 | Given a deleted RM with issuance rows, when the user opens RM Issuance, then the RM is not listed | `/inventory/issuance/rm` | service test |
| AC3 | BR2 | Given `PKG-BOX-50`, when the user saves 300 on `OFFLINE` for 2026-10, then the save succeeds and the rekap of 2026-10 shows 300 | `/inventory/issuance/rm` | route test |
| AC4 | BR2 | Given a CSV with the barcode of `PKG-BOX-50` and QTY 50, when the user imports it for 2026-09 on `ALL`, then the preview marks the row valid and the worker writes 50 | `/inventory/issuance/rm/import` | import service + worker test |
| AC5 | BR2, BR7 | Given `PKG-BOX-50`, when the user saves for 2026-11, then the API answers 400 `PERIOD_NOT_CLOSED` | `/inventory/issuance/rm` | route test |
| AC6 | BR2 | Given a locked row of `PKG-BOX-50` in 2026-10 on `OFFLINE`, when the user saves 10 on `OFFLINE`, then the API answers 409 `ISSUANCE_LOCKED` | `/inventory/issuance/rm` | route test |
| AC7 | BR2 | Given a token without `inventory:rm-issuance:write`, when it saves for `PKG-BOX-50`, then the API answers 403 | - | route test |
| AC8 | BR3 | Given FG Forecast active, when a client saves, locks, unlocks, previews an import, or executes an import for any RM, then each answers 409 `RM_ISSUANCE_DISABLED` and no row changes | - | route test |
| AC9 | BR3 | Given FG Forecast active, when a client reads the RM Issuance list, then the API answers 200 with every non-deleted RM | - | route test |
| AC10 | BR3 | Given an import job queued while inactive, when FG Forecast turns active before the worker runs, then the job fails with `RM_ISSUANCE_DISABLED` and writes no row | - | worker test |
| AC11 | BR4, BR5 | Given FG Forecast active, when a user with `inventory:rm-issuance:read` opens the app, then the sidebar has no RM Issuance item | sidebar | logic test |
| AC12 | BR4 | Given FG Forecast active, when the user opens `/inventory/issuance/rm`, then the page shows "RM Issuance nonaktif karena FG Forecast aktif" with no table and no button | `/inventory/issuance/rm` | UI test |
| AC13 | BR4 | Given FG Forecast active and a role that holds `inventory:rm-issuance:write`, when the admin opens the role editor, then no RM Issuance key shows; after FG Forecast turns inactive, the key shows as granted | role editor | UI test |
| AC14 | BR5 | Given FG Forecast inactive, when a user without any forecast permission calls `GET /api/auth/me`, then `rm_issuance_enabled` is true; with no settings row it is false | - | route test |
| AC15 | BR6 | Given FG with status PENDING, ACTIVE, FAVOURITE, and NEW_LAUNCHING, when the user searches the FG picker, then every FG except the PENDING one shows | FG Issuance dialog | logic test |
| AC16 | BR6 | Given an FG with `is_others = true` and status ACTIVE, when the user saves FG Issuance for it in either mode, then the save succeeds | `/inventory/issuance/fg` | route test |
| AC17 | BR8 | Given `PKG-BOX-50` with RM Issuance 2026-10 of 100 on `ALL` and 200 on `OFFLINE`, and `FG-A` FG Issuance 2026-10 of 700, when the planner reads Forecast RM for 2026-11, then the 2026-10 usage is 1,000 | `/forecast/rm` | service test |
| AC18 | BR10 | Given AC17, when the planner hovers the 2026-10 cell, then it shows "RM Issuance 300" and "BOM 700"; the report CSV with column `sales-history` shows 1,000 for 2026-10 | `/forecast/rm` | UI test, report test |
| AC19 | BR9 | Given RM Issuance of `PKG-BOX-50` for 2025-09..2026-10 = 0,0,0,0,900,950,1000,980,1020,1100,1050,1080,1120,1150 and BOM usage = 500,520,540,560,600,610,620,640,650,660,670,690,700,720, when the RM run starts 2026-11 with AUTO, then the run uses the sums (500 .. 1,870) and stores M1 2026-11 with `base_forecast` = `final_forecast` = 1,901 and `model_used` THETA | `/forecast/rm` | service test |
| AC20 | BR9 | Given Window Safety Stock 4 and BR8 usage 2026-07..2026-10 = 1,000, 1,000, 1,200, 800 of a regular RM, when the planner opens Forecast RM for 2026-11, then its `effective_safety_stock` (column Safety Stok (Avg 4Bln)) is 1,000 | `/forecast/rm` | service test |
| AC21 | BR8 | Given `OTH-TAPE` with RM Issuance 2026-10 of 40 and no recipe, when the planner reads Forecast RM, then its 2026-10 usage is 40 | `/forecast/rm` | service test |
| AC22 | BR11 | Given FG Forecast active and AC17 data, when the planner reads Forecast RM, then the 2026-10 usage of `PKG-BOX-50` is 700 (BOM only) | `/forecast/rm` | service test |
| AC23 | BR11 | Given FG Forecast active, when a client lists Forecast RM for 2026-11 without a filter and with `is_others=true`, then `OTH-TAPE` is in neither list, and `GET /forecast/rm/oth-tape?month=11&year=2026` answers 404 | `/forecast/rm` | service test, route test |
| AC24 | BR12 | Given AC1 data and a stored RM forecast, when the admin turns FG Forecast active and then inactive, then the issuance rows and the stored forecast keep their values | - | service test |
| AC25 | BR13 | Given an RM with BR8 usage 0 in 2026-10, when a global RM run starts 2026-11, then the run result lists its barcode in `skipped_rms` | - | service test |
| AC26 | BR2 | Given `PKG-BOX-50` rows in 2026-10, when the user locks and then unlocks them, then `affected` equals the row count each time | `/inventory/issuance/rm` | route test |
| AC27 | BR4, BR5 | Given an admin session with FG Forecast inactive, when the admin saves FG Forecast active, then the sidebar loses Issuance → Raw Material without a new login; saving inactive again brings it back | `/forecast/settings` | logic test |
| AC28 | BR3, BR4 | Given an RM Issuance dialog opened while inactive, when another session turns FG Forecast active and the user then saves, then the API answers 409 `RM_ISSUANCE_DISABLED` and the page shows the info page | `/inventory/issuance/rm` | UI test |
| AC29 | BR1 | Given RM `PKG-BOX-50` named "Kotak 50ml" and a user with only RM Issuance keys, when the user types `box-50` in the RM picker, then `PKG-BOX-50` shows | `/inventory/issuance/rm` | route test, logic test |
| AC30 | BR4 | Given, per case, a fresh target role set up while FG Forecast is inactive with `inventory:rm-issuance:read` and `inventory:rm-issuance:write` and without `inventory:fg-issuance:read`, and a source role with `inventory:fg-issuance:read`, `inventory:rm-issuance:read`, and `inventory:rm-issuance:lock`. Case 1: with FG Forecast active, the admin copies the source into the target and saves. Case 2: with FG Forecast active, the admin copies, FG Forecast turns inactive, then the admin saves. Then, in each case, the web sends exactly one role update whose keys are `inventory:fg-issuance:read`, `inventory:rm-issuance:read`, and `inventory:rm-issuance:write` (no `inventory:rm-issuance:lock`), and the stored role holds those three keys | role editor | route test, UI test |
| AC31 | BR9 | Given the read period 2026-11, RM `A` with RM Issuance 500 in 2026-10, RM `B` with BOM usage 900 in 2026-10, RM `D` with RM Issuance 400 and BOM usage 300 in 2026-10, and RM `C` with usage only in 2026-09, when the planner opens Forecast RM (group All, no sort), then the order is `B`, `D`, `A`, `C`, and `D` appears once | `/forecast/rm` | service test |
| AC40 | BR9 | Given FG Forecast inactive, the read period 2026-11, the `is_others=true` list without `sortBy` and without `status`, three Others RM `E`, `F`, `G` with no RM Issuance and no BOM usage in 2026-10 (RM Issuance exists in 2026-08), `E` and `F` with the same `updated_at`, and `G` with a later `updated_at` but a lower `rm.id` than `E` and `F`, when a client reads pages of size 1, then the pages follow the existing fallback field and direction with `rm.id ASC` only between `E` and `F`, each RM appears once, and the report lists the same full order | `/forecast/rm` | service test |
| AC41 | BR14 | Given FG Forecast active and RM `OTH-TAPE` (`is_others = true`), when the user opens the create form and the edit form of `OTH-TAPE`, then neither shows the Others checkbox; saving the edit form sends `is_others: true` unchanged; with FG Forecast inactive both forms show the checkbox | `/inventory/rm` | UI test |
| AC42 | BR14 | Given FG Forecast active and two selected RM, when the user opens the RM list selection bar, then the bulk "Others" action is absent; with FG Forecast inactive it shows; the Others column shows in both modes | `/inventory/rm` | UI test |
| AC43 | BR15 | Given FG Forecast inactive and `OTH-TAPE` with RM Issuance 40 in 2026-10, when a global RM run starts 2026-11, then no `rm_forecasts` row of `OTH-TAPE` is written and it is not in `skipped_rms`; a targeted run of `OTH-TAPE` ends `failed` (job status) like a missing RM; a manual edit of its 2026-11 forecast succeeds | - | service test, route test |
| AC44 | BR15 | Given FG Forecast inactive, when the planner opens Forecast RM, then the Run action shows on a regular RM row and not on an Others RM row | `/forecast/rm` | UI test |
| AC32 | BR3 | Given FG Forecast active, when a client calls RM Issuance rekap, report print, and report CSV, then each answers 200 | - | route test |
| AC33 | BR12 | Given a FINALIZED RM forecast for 2026-11, when an RM run for 2026-11 runs again with new usage, then the FINALIZED row keeps its values | - | service test |
| AC34 | BR11 | Given FG Forecast active, Others RM `OTH-REC` in the recipe of ACTIVE FG `FG-B` (2 per unit, FG Issuance 2026-10 of 50), and Others RM `OTH-DISC` only in the recipe of a DISCONTINUE FG, when the planner reads Forecast RM for 2026-11, then `OTH-REC` shows usage 100 for 2026-10 and `OTH-DISC` is not listed | `/forecast/rm` | service test |
| AC35 | BR11, BR13 | Given FG Forecast active, when a client runs RM for `OTH-TAPE` only, then the run answers 202 and `GET /forecast/rm/run/:jobId` answers 200 with `state` `failed` and the generic error; a global run lists `OTH-TAPE` in `result.skipped_rms`; `OTH-REC` of AC34 shows planning source `FG_BOM` | - | route test, service test |
| AC36 | BR3 | Given an import of 1,200 distinct eligible barcodes for 2026-09 queued while inactive, and no RM Issuance row for 2026-09 before it, when FG Forecast turns active before the worker starts, then the status shows `failed` with `failedReason` `RM_ISSUANCE_DISABLED`, the job made 1 attempt, the execute lock is released, and 2026-09 still has no row; the page shows "Import dibatalkan: RM Issuance nonaktif karena FG Forecast aktif." without a restart button | `/inventory/issuance/rm/import` | worker test, UI test |
| AC37 | BR3 | Given an import of 1,200 distinct eligible barcodes with qty > 0 for 2026-09, no locked row, and no row for 2026-09 before it, running while inactive and held after its first chunk, when the admin saves FG Forecast active, then the settings save waits, and after it 2026-09 has exactly 1,200 rows; and given a failure injected into the third chunk on every attempt, after the job's final failure 2026-09 has 0 rows | - | worker test with a held lock |
| AC38 | BR4 | Given FG Forecast inactive, admin 1 loads a role editor, admin 2 grants `inventory:rm-issuance:lock` to that role, and FG Forecast then turns active, when admin 1 saves a change to `inventory:fg-issuance:read`, then the role holds `inventory:rm-issuance:lock` before and after the save | role editor | route test |
| AC39 | BR9, BR12 | Given `FG-A` FG Issuance 10, 10, 10, 11 in 2026-07..2026-10 (so `PKG-BOX-50` BOM usage is the same in both modes), no RM Issuance and no earlier usage, Z 1.65, no preferred supplier lead time, and the model SIMPLE_MOVING_AVERAGE, when an RM run starts 2026-11 with FG Forecast active, then M1 `base_forecast` is 10, `absolute_error` is 0.33, `safety_stock_quantity` is 0.55, and `safety_stock_ratio` is 5.50; with FG Forecast inactive the stored quantity and ratio are 0 | - | service test |

QA scope: report needed: black box AC1–AC44, white box BR1–BR15.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Write while off | A client calls RM Issuance save, lock, or import while FG Forecast is active | 409 `RM_ISSUANCE_DISABLED`; no row changes | BR3 | route test (AC8) | implemented |
| AB2 | Mode race on save | The admin turns FG Forecast active while a save runs | The save holds `FOR SHARE` on the settings row: the settings save waits for it, or the save sees the new mode (409) or a conflict (P2034 → 409); never a write under a mode that is already replaced | BR3, D12 | service test with a held lock | implemented |
| AB3 | Mode race on import | A queued import runs after the mode turned active, or the mode turns active between chunks | One transaction holds the lock for every chunk: all rows or none; a rejection does not retry | BR3 | worker test (AC10, AC36, AC37) | implemented |
| AB4 | Settings leak | A user without forecast permission tries to learn forecast settings through the flag | `/api/auth/me` exposes only `rm_issuance_enabled`, no other setting | BR5, S01 | route test (AC14) | implemented |
| AB5 | Double submit | The same RM Issuance save is sent twice in parallel | One row per RM, channel, and month, with the last qty; the second save gets the same result or 409. No idempotency key: the save is an upsert, not a create (unchanged) | S11 | existing route test | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D12, D14 | Every RM Issuance write reads the mode with `SELECT … FOR SHARE` on `forecast_settings` id 1 inside its transaction | The settings save updates that row, so a write and a toggle serialize (review r1 F1) |
| D03, J05 | The import worker writes every chunk in one transaction; a mode rejection is `UnrecoverableError` | All or nothing; no retry after the mode flips back (F1, F2) |
| H06 | Additive contract only: `sales_history[].rm_issuance`, `bom_usage`; `account.features.rm_issuance_enabled` | The API and the web ship together; old readers ignore new fields |
| H01 | No new endpoint; the RM picker reuses the RM Issuance list, whose search matches the name or the barcode (case-insensitive contains) | One eligibility source; no `inventory:rm:read` needed (F9) |
| S01 | The flag rides on `GET /api/auth/me`, not on `GET /forecast/settings` | Users without forecast keys need it; no other setting leaks (AB4) |
| FS01, D12 | The role update reads the mode with `FOR SHARE` on the settings row (lock order `RBAC_GRANT`, role row, settings row). While off it keeps the role's current RM Issuance keys and ignores submitted ones; the web sends the loaded keys unchanged and drops copied ones | The update replaces the whole set (`role.service.ts:216`); a client merge alone loses a concurrent grant (r2 F21, r3 F29) |
| J05 | A mode rejection in the import worker is final and releases the execute lock | The lock else stays 30 minutes (`issuance-import.worker.ts:105`, r2 F18) |
| D10 | One reference month (the month before the read period) for every default order | Both sources describe the same month (F3) |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | Task brief; user D1–D5, 2026-11-30 |
| C2 | Actors, permissions, scope | Clear | `permissions.ts:72-76`; user Q5a, Q5b |
| C3 | Scope and non-goals | Clear | Task brief; user D4 |
| C4 | Rules and examples | Clear | BR1–BR13, AC1–AC25 |
| C5 | Data, lifecycle, delete strategy | Clear | No new table; issuance rows kept in both modes (user D3) |
| C6 | States and transitions | Clear | Mode = `fg_forecast_active`; FINALIZED kept (`rm-forecast.run.shared.ts:492`) |
| C7 | UX flow and list mode | Clear | User Q6, D1; list modes unchanged |
| C8 | Edge, failure, and abuse cases | Clear | User Q4; AB1–AB5 |
| C9 | Integrations and background work | Clear | RM Issuance import worker (user Q4) |
| C10 | Non-functional, privacy, compliance | Clear | Flag only via `/me` (AB4); no recalculation (user D4) |
| C11 | Impact on modules and the contract | Clear | Findings; contract: `/me` flag, Forecast RM usage parts, error code |
| C12 | Terminology | Clear | RM Issuance, FG Forecast, BOM, Riwayat Pemakaian (existing UI terms) |
| C13 | Completion signal | Clear | AC1–AC25 |

## Clarifications

### Session 2026-11-30

- Q: RM history source when FG Forecast is inactive? → A: RM Issuance + FG through the BOM, summed for every RM; one column with a hover breakdown (user D1).
- Q: Double count risk when an RM is in a recipe and also issued directly? → A: Sum anyway (BOM 700 + RM 300 = 1,000): RM can also leave outside a recipe (user).
- Q: Channel "any" and aggregate rows? → A: No hard-coded channel; sum every channel of the month (user D2).
- Q: Current month input? → A: Keep issuance M-1 only; the current month and later stay disabled (user D2; already enforced).
- Q: Effect of `is_others` on issuance? → A: None. Inactive: all RM. Active: hide RM Issuance menu and features (user D3).
- Q: Backend in active mode? → A: Reject writes, allow reads (user D3b).
- Q: RM Others in active mode? → A: No function; everything goes through FG and the BOM (user D3c). Q1: remove them from the Recommendation list and the RM run.
- Q: Production recalculation? → A: The user runs it; the plan carries a Rollout note (user D4).
- Q: FG picker offers PENDING? → A: Fix on this branch (user D5).
- Q2: Print and CSV? → A: Total only.
- Q3: Safety window average source? → A: The combined total.
- Q4: Import queued before the mode turns active? → A: The worker rejects it.
- Q5a: Where does the web read the mode? → A: `/me` flag. Design: the bootstrap `GET /api/auth/me` (the shell's `/me`), not the profile `GET /api/app/me`.
- Q5b: "RBAC hidden"? → A: Hide the RM Issuance keys in the role editor; grants stay.
- Q6: Direct URL in active mode? → A: Info page without actions.

### Session 2026-11-30 (during execution)

- Q: Where does BR14 apply? → A: RM master on `main` now; the Item master RM form (staging only) in a second branch from `staging` right after this PR (user).
- Q: Which Others controls hide while active? → A: The form checkbox and the bulk action; the column stays (user).

### Session 2026-11-30 (after QA)

- Q: RM Others while inactive: engine plus manual, or manual only? → A: Manual only, like FG Others (BR15).
- Q: RM Others while active? → A: Still excluded (D3c holds).
- Q: BR14? → A: Keep it.

### Design review r1 2026-11-30

- F1–F15 accepted (`docs/reviews/2026-11-30-issuance-mode-design-r1.md`). They define how the approved rules run; no rule changed. BR11 now names "recipe of an ACTIVE or FAVOURITE FG" only, because anchor groups already reject Others RM.
- r2 F16–F27 accepted (`docs/reviews/2026-11-30-issuance-mode-design-r2.md`). No rule changed; the role editor gate moved to the server (F21).
- r3 F28–F38 accepted (`docs/reviews/2026-11-30-issuance-mode-design-r3.md`). No rule changed. The Catat dialog keeps its existing lost-answer handling as a known deviation (F32).
- r4 F39–F44 accepted (`docs/reviews/2026-11-30-issuance-mode-design-r4.md`). No rule changed.
- r5 F45–F47 accepted (`docs/reviews/2026-11-30-issuance-mode-design-r5.md`). No rule changed; the Others fallback order gains an `rm.id` tie-breaker (F46).
- This session replaces `method-scope` Q "FG inactive" (2026-11-17): the RM run now reads RM Issuance plus the BOM, not the BOM alone.

## Ready

Ready: 2026-11-30, user — the Definition of Ready holds (`feature-discovery` step 7). Screens exist; `SA` writes the `ui.md` requirements next (`feature-design` step 6 part A).

## Open questions

- none
