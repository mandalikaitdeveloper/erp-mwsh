# Forecast — PERCENTAGE settings per Top 6 scope

Status: implemented ([plan](../../../plans/2026-12-05-forecast-percentage-settings.md))
Owner modules: backend `apps/api/src/modules/application/forecast/` (settings, Forecast FG read, recipe BOM, RM planning), contract `packages/shared/src/forecast/settings/`, frontend `apps/web/src/features/forecast/settings/`
Base path: `/api/app/forecast`
Files: [ui](ui.md) · [api](api.md) · [data](data.md) · [flow](flow.md)
Related: [fg-safety-stock](../fg-safety-stock/README.md) (BR1–BR3, BR24–BR27), [group-top6](../group-top6/README.md) (group rank)

## Purpose

Safety Stock Gudang and the months that receive Safety Stock Toko and Gudang become settings per
scope. The scope **Top 6** holds the FG of the 6 forecast groups with the highest Sales M−1. The
scope **Lainnya** holds every other regular FG. The settings card of the PERCENTAGE method is
regrouped by function and gets clear Indonesian copy.

## Problem and impact

- **Problem:** one global `% Safety Gudang` applies to every regular FG, and its base is always
  Sales M−1. Toko and Gudang go into every PERCENTAGE month of the window (fg-safety-stock BR24).
  The best-selling groups and the rest cannot get different buffers or buffer lengths. The help
  text of the "Jendela Waktu" card mixes four settings and formulas; the user finds it confusing.
- **Who:** the forecast admin who sets the buffers; the forecast user and the RM planner who read
  Forecast FG, Recipe BOM, Forecast RM, and Recommendation.
- **Outcome:** each scope has its own % Safety Gudang, sales window, and application months. Top 6
  keeps a buffer for 6 months by default, Lainnya for 3 months. The settings card explains the
  calculation in order.
- **Success signal:** AC1–AC29 pass; the user confirms the settings card against the mockup
  (layout D).
- **Non-goals:** no change to the Safety Stock Toko formula; no change to FC Safety or the per-FG
  `% Safety` label; no change to MODEL or Others rules; no change to the Top 6 rank rule; no stored
  addition.
- **Affected:** `forecast_settings` (new columns), the settings contract and history, the settings
  card, the Forecast FG read (list, detail, Need Produce sort, reports), and the BOM projection
  (Recipe BOM, materials, Forecast RM, Recommendation).

## Codebase findings

- **Exists:** `forecast_settings.warehouse_safety_stock_percentage` is one global SmallInt with a CHECK of 0..70 step 10 (`apps/api/prisma/schema.prisma:599`; migration `20261110090000_forecast_warehouse_safety_stock_percentage`). The shared schema mirrors it (`packages/shared/src/forecast/settings/settings.schema.ts:13-16`).
- **Exists:** Gudang = ROUND(Sales M−1 × p ÷ 100) (`apps/api/src/lib/planning/forecast.formula.utils.ts:39-45`).
- **Exists:** `resolveFgSafetyAddition` is the one decision of the addition per FG (`apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts:68-82`). `buildForecastResponse` adds it to each PERCENTAGE month of the window, with no month limit (`forecast.mapper.utils.ts:123`).
- **Affected:** four callers pass Sales M−1 and the global percentage: the list (`internal/forecast.read.shared.ts:500-502`), the Need Produce sort (`:265`), the detail (`:597`), and the BOM projection (`recipe/recipe-bom.shared.ts:172`). Each needs the scope and the sales window.
- **Affected:** the Top 6 rank exists only in the list read (`loadForecastGroupRanks`, `internal/forecast.read.shared.ts:62-79`), and the Others tab skips it. The detail, the sort, and the BOM projection have no rank.
- **Exists:** the rank uses Sales M−1 of the opened period, ranks only groups with sales above 0, and breaks ties by `name_key` and `id` (`forecast.read.shared.ts:42-79`; group-top6 BR1–BR3). The rank reads the live group membership, FG status, deletion, and Others flag (`forecast.read.shared.ts:42-55`), so a group edit can move an FG into or out of Top 6 also for a FINALIZED period.
- **Exists:** an FG without a forecast group has no rank (`rankOf`, `forecast.read.shared.ts:430`), so it falls in Lainnya.
- **Affected:** the screen list and the detail load 13 Sales History months (`DISPLAY_SALES_HISTORY_MONTHS`, `forecast.read.shared.ts:31`, `:424-426`); reports and exports load `sales_history_view` or `sales_history_months` (`:424-425`); the sort loads 1 month (`:261`); the detail loads 13 months (`:556-557`, `:580`); the BOM projection loads its own issuance months (`recipe-bom.shared.ts:104-106`). A sales window longer than the loaded months needs more issuance months; the shown history window must not change.
- **Affected:** for a FINALIZED period, the list takes the FG set and the classification from the frozen rows (`loadFrozenFgIds`, `forecast.read.shared.ts:180-207`), by comparing `is_others_snapshot` directly (`:192-207`), and the list mapper takes the tab flag (`:500-502`); the `COALESCE(is_others_snapshot, is_others)` at `:317` serves only the period-state count. The Need Produce sort (`:249-265`) and the BOM projection (`recipe-bom.shared.ts:170-172`) pass the current `fg.is_others`; the detail fallback filters `is_others: false` (`:528-538`) and the detail passes the literal `isOthers: false` to the resolver (`:597`), also on the frozen path. The sort candidate SQL selects no forecast group id (`:249-253`). The two can disagree for an FG reclassified after finalize.
- **Affected:** the RM Need Produce sort calls `loadRmPlanningSource` per 1,000 RMs (`rm/internal/rm-planning.scope.shared.ts:363-365`), and each call can build the BOM projection. `loadBomProjection` already takes an optional preloaded `outletSafetyStock` (`recipe-bom.shared.ts:93`).
- **Affected:** `PUT /forecast/settings/horizon` returns the same settings response (`settings.route.ts:47-52`, `settings.controller.ts:53`); the controller logs the activity at `:52`.
- **Exists:** the settings write loads the row with an upsert, then updates it in a transaction without a row lock (`settings.service.ts:151-160`, `:203-205`); an unchanged snapshot writes no history row (`:250-251`). The history list orders by `created_at`, then `id` (`:1354-1358`).
- **Exists:** the settings form shows the window fields only for PERCENTAGE, and the safety window also when FG Forecast is inactive (`apps/web/src/features/forecast/settings/components/operational-settings-section.tsx:30-33`). The card title is "Jendela Waktu" (`:38-41`).
- **Exists:** settings history rows and the snapshot diff read the percentage (`settings.service.ts:214-245`; `components/history-snapshot-diff.tsx:58-59`; a snapshot without the field reads as "0% (Nonaktif)").
- **Exists:** the `highlight` token (`#B8935A`) marks Top 6 (`apps/web/src/styles.css:84-85`); DS-C09 allows it only for the top six forecast groups (`docs/DESIGN.md:255`).
- **Exists:** the month-cell tooltip says "% × Sales M−1" and "nilai M1" (`apps/web/src/features/forecast/components/forecast-month-cell.tsx:137`, `:151`).
- **Exists:** `fg_issuances.qty` is an integer (`schema.prisma:2447`), so the Gudang average can round in integers.
- **Practice:** a buffer as a percentage of average demand is a known rule; the theory of constraints replenishment sets it at 50 % of average demand (Marmara University, https://openaccess.marmara.edu.tr/bitstreams/4c04887b-6694-4be8-8038-dc7751213e25/download). A simple days-of-demand buffer ignores variability (IBM, https://www.ibm.com/think/topics/safety-stock).
- **Practice:** retail inventory policies set the safety stock level per ABC class (SCMR, https://www.scmr.com/article/right_place_right_time_right_quantity/ABC_Classification). Top 6 versus Lainnya is a two-class form of that rule.
- **Recommendation:** six new settings columns replace the global percentage; one helper resolves scope, window, and months for all four callers. The mockup is `.design-board/forecast-percentage-settings-mockup.html` (local, not committed).

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Forecast admin | Change the scope settings | `forecast:settings` | all | implemented (existing key) |
| Forecast user | Read Forecast FG with the scope additions | `forecast:read` | all | implemented (existing key) |
| RM planner | Read Recipe BOM, Forecast RM, Recommendation; read the settings API (not the settings screen) | `forecast:rm:read`, `forecast:recipe:read` | all | implemented (existing keys) |
| Horizon manager | Save the Forecast FG horizon; the response carries the scope settings | `forecast:horizon-settings` | all | implemented (existing key) |

No new permission key. A system position passes every permission check. Do not use it to show a
403 or a hidden control.

## Scope

In scope:
- Scope Top 6 and Lainnya for Safety Stock Gudang and the application months of Toko and Gudang.
- A sales window (average of the last N months) for the Gudang base.
- The settings card of the PERCENTAGE method: layout D of the mockup and the new copy.
- Every reader of the addition: Forecast FG list, detail, Need Produce sort, CSV and print, BOM projection.

Out of scope:
- The Safety Stock Toko formula (user, 2026-12-05).
- A rename of the per-FG `% Safety` label (user, 2026-12-05).
- The Others tab and MODEL months (fg-safety-stock BR24 holds).
- The staging back-merge; it runs later together with #752 (user, 2026-12-05).

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | A regular FG is in scope **Top 6** when its forecast group rank is 1–6 (group-top6 BR1–BR3: Sales M−1 of the opened period, live group membership and FG eligibility). Every other regular FG is in scope **Lainnya**: rank above 6, no rank, or no forecast group. Fewer than 6 ranked groups give fewer Top 6 groups. A group edit can change the scope also for a FINALIZED period. An FG Others gets no Toko and no Gudang (BR24 holds). | user 2026-12-05; `forecast.read.shared.ts:62-79` | read service; BOM projection | implemented |
| BR2 | Each scope has three settings: % Safety Gudang (0 = Nonaktif, 10, 20, 30, 40, 50, 60, 70), sales window (1–12 months), and application months (1–12). | user 2026-12-05 | shared schema; DB CHECK; form | implemented |
| BR3 | At deploy, both scopes take the old global percentage, sales window 1, and application months Top 6 = 6, Lainnya = 3. The old global column is removed in the same release (data.md → Migrations). | user 2026-12-05 | migration | implemented |
| BR4 | Gudang = sum × p ÷ (count × 100), rounded half up to whole FG units. sum = the FG issuance of months M−N to M−1; count = the number of those months with issuance above 0; N = the sales window of the scope. No month with issuance above 0 gives 0. The computation stays in integers until the one final rounding: ⌊(2 × sum × p + count × 100) ÷ (2 × count × 100)⌋. | user 2026-12-05 | formula helper | implemented |
| BR5 | Safety Stock Toko does not change (fg-safety-stock BR3). The sales window does not apply to it. | user 2026-12-05 | — | implemented |
| BR6 | Month k of the opened window (k = 1 for M1) gets Toko + Gudang only when k ≤ n and the month row is PERCENTAGE. k counts every window month, MODEL months and months without a row included. n is the application months of the scope. Months after n get 0. A window shorter than n gives the addition to each of its PERCENTAGE months. This replaces the "every PERCENTAGE month" part of fg-safety-stock BR24. | user 2026-12-05 | mapper | implemented |
| BR7 | The addition stays live on read and is never stored (fg-safety-stock BR25). A settings change shows at once in every period, FINALIZED included; no forecast row changes. | fg-safety-stock BR25; user 2026-12-05 | read service | implemented |
| BR8 | Every reader uses the same scope, sales window, and application months: Forecast FG list, detail, Need Produce sort, CSV and print, and the BOM projection (Recipe BOM, materials, Forecast RM, Recommendation of an `FG_BOM` RM). An anchor member and an `RM_ENGINE` RM still get none (fg-safety-stock BR9, BR11). | fg-safety-stock BR26 | read service; BOM projection | implemented |
| BR9 | Need Produce stays the M1 final (fg-safety-stock BR24). n ≥ 1, so n can never remove the addition from a PERCENTAGE M1 row of a regular FG; of the three scope settings only p and N change its Need Produce. A MODEL M1 row gets none (fg-safety-stock AC29). | `forecast.stock-allocation.utils.ts:39` | mapper; sort | implemented |
| BR10 | Only `forecast:settings` changes the scope settings. Each PUT writes the activity log. A PUT that changes the snapshot writes one history row with the six values; concurrent PUTs give a chained history (each before equals the previous after). `PUT /forecast/settings/horizon` never changes them. | fg-safety-stock BR17 | route; service | implemented |
| BR11 | The PERCENTAGE settings card follows layout D: calculation steps 1–4 (Forecast, + Safety Stock Toko, + Safety Stock Gudang, − Stok), then a table with the columns Top 6 and Lainnya and the rows % Safety Gudang, Rata-rata Sales, and Bulan penerapan. Each Bulan penerapan cell shows a bar M1–M12 with months 1..n marked. The copy follows the "Usulan" column of the mockup. | user 2026-12-05 (layout D, copy as proposed) | web | implemented |
| BR12 | A month cell shows "+Toko" and "+Gudang" only in months that received an addition (fg-safety-stock BR27 within n). Total Fc counts only those months. The tooltip names the scope average, not "Sales M−1" or "nilai M1". | fg-safety-stock BR27 | web; mapper | implemented |
| BR13 | The effective classification of an FG for a period is `COALESCE(is_others_snapshot, is_others)` when its M1 row is FINALIZED, else its current `is_others` (planned for every reader; today only the period-state count uses this COALESCE, `forecast.read.shared.ts:317`). The list, the detail (both directions of a reclassification), the Need Produce sort, and the BOM projection gate Toko and Gudang with it, so every reader shows the same addition. The anchor member and `RM_ENGINE` exceptions stay. | review r1 F4, r2 A2 and C1 | read service; BOM projection | implemented |
| BR14 | The settings history shows the six scope values for a snapshot with `warehouse_safety`, and "Safety Stock Gudang (lama)" with the old value for a snapshot that has only the old key. | review r1 F12 | web | implemented |

## Acceptance criteria

Common data for AC4–AC9: a regular FG, PERCENTAGE rows in every window month, stored gross 1,000
per month, opening stock 0, Toko 120, average sales 800, p 20 → Gudang 160, addition 280.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR4 | Given a Top 6 FG with Sales M−3..M−1 of 900, 1,100, 1,000, N 3, p 30, when the forecast is read, then Gudang = ROUND(1,000 × 30 ÷ 100) = 300. | `/forecast` | implemented |
| AC2 | BR4 | Given Sales M−3..M−1 of 900, 0, 600, N 3, p 20, then average = 1,500 ÷ 2 = 750 and Gudang 150. Given 0, 0, 0, then Gudang 0. | `/forecast` | implemented |
| AC3 | BR4 | Given Sales M−1 805, N 1, p 30, then Gudang 242 (241.5 half up). Given 131, 132, 132, N 3, p 30, then sum × p ÷ (count × 100) = 39.5 exactly and Gudang 40 (a float average gives 39.4999… and 39). Given 104, 105, 0, N 3, p 10, then 2,090 ÷ 200 = 10.45 and Gudang 10 (an average rounded first to 105 would give 11). A January period with N 3 reads October–December of the previous year. | `/forecast` | implemented |
| AC4 | BR6 | Given a Lainnya FG with n 3 and a window of 6 months, then gross M1–M3 = 1,280 and M4–M6 = 1,000; Total Fc = 6,840. Before: every month 1,280, Total Fc 7,680. | `/forecast` | implemented |
| AC5 | BR1, BR6 | Given the same FG in a group of rank 4 with Top 6 n 6, then gross M1–M6 = 1,280 and Total Fc 7,680. Given the group at rank 7, the FG takes the Lainnya values (AC4). | `/forecast` | test |
| AC6 | BR6 | Given a Top 6 FG with n 6 and a window of 4 months, then M1–M4 each get 280. | `/forecast` | implemented |
| AC7 | BR1 | Given an FG without a forecast group, then it takes the Lainnya % Safety Gudang, sales window, and n. | `/forecast` | implemented |
| AC8 | BR8 | Given the AC4 FG with a window of 4 months, opening stock 500, and recipe 2 RM per FG, then gross is 1,280, 1,280, 1,280, 1,000 and the FG projection (final) is 780, 1,280, 1,280, 1,000. Recipe BOM materials, Forecast RM, and Recommendation of an `FG_BOM` RM fed only by this FG show RM need 1,560, 2,560, 2,560, 2,000. Before: M4 RM need 2,560. A paired-gross FG (paired-fg-stock PS4a) returns `grossForecast` 1,280, 1,280, 1,280, 1,000. | `/forecast/recipe`, `/forecast/rm` | implemented |
| AC9 | BR7 | Given a FINALIZED period with the AC4 FG, when Lainnya n changes 3 → 2, then the next read shows M3 gross 1,000; no forecast row changes. | `/forecast` | implemented |
| AC10 | BR9 | Given the AC4 FG with opening stock 500, then M1 final = 780 and Need Produce 780, for n 3 and for n 1. The Need Produce sort uses 780. | `/forecast` | implemented |
| AC11 | BR1, BR6 | Negative: an FG Others with PERCENTAGE rows gets 0 in every month. A MODEL month inside n gets 0. An anchor member and an `RM_ENGINE` RM show no change. | `/forecast` | test |
| AC12 | BR2, BR10 | Negative: a PUT with Top 6 % Safety Gudang 35, a sales window 0 or 13, or application months 13 gets 422. A PUT without a token gets 401; without `forecast:settings`, 403. A PUT that changes Lainnya p 20 → 30 writes the activity log and one history row with the six values. | `/forecast/settings` | test |
| AC13 | BR3 | Given the old global p 20 before deploy, when the migrations run, then Top 6 and Lainnya both have p 20, sales window 1, and n 6 and 3, and the old column is gone. | - | implemented |
| AC26 | BR3, BR6 | After AC13, a Lainnya FG with Sales M−1 800, a window of 4 months, and PERCENTAGE rows M1–M4 has Gudang 160, 160, 160, 0. | `/forecast` | test |
| AC27 | BR6 | Negative: Lainnya n 2, M1 MODEL, M2–M3 PERCENTAGE, addition 280. Then only M2 gets 280; M1 and M3 get 0. | `/forecast` | implemented |
| AC28 | BR10 | Given a database without the settings row, when two PUTs run in parallel with different payloads that both differ from the defaults (Lainnya p 30 and Lainnya p 40), then both return 200, one settings row exists, and exactly two SETTINGS history rows exist. The chronological chain is defaults → x → y; the API returns x → y first, then defaults → x; y is stored. | - | implemented |
| AC29 | BR1, BR9, BR13 | Given two regular FG in the same Lainnya group, with the same category and size, p 20, N 1, opening stock 500, Toko 0, PERCENTAGE M1: FG X stored gross 1,000 and Sales M−1 0 (Gudang 0, Need Produce 500); FG Y stored gross 950 and Sales M−1 800 (Gudang 160, Need Produce 610). Then `sortBy=need_produce&sortOrder=desc` lists Y before X (a raw sort would list X first: 500 > 450). Variant: the same pair in a Top 6 group with p 30 gives Y = 950 + 240 − 500 = 690 and the same order. Variant: two FG without a group and with the same category and size, one without a forecast param row (stored gross 950, Sales M−1 800, Lainnya Need Produce 610) and one with Need Produce 500: the one without a param row comes first (a fallback of 0 would put it last). | `/forecast` | test |
| AC14 | BR11 | Given method PERCENTAGE, when the settings page opens, then steps 1–4, the Top 6 and Lainnya table, and the month bars show; Lainnya n 3 marks M1–M3. Given method MODEL, the scope table is hidden and its values stay in the PUT body. | `/forecast/settings` | implemented |
| AC15 | BR12 | Given the AC4 FG, then "+Toko 120" and "+Gudang 160" show under M1–M3 only. | `/forecast` | implemented |
| AC16 | BR5 | Given Lainnya N 3, then Safety Stock Toko still comes from the weekly Outlet Sales of M−1 only. | `/forecast` | implemented |
| AC17 | BR13 | Given the AC8 FG in a FINALIZED period (M1 PERCENTAGE, `is_others_snapshot` false) with M1 addition 280 and Need Produce 780, when the FG master moves to Others, then the regular list, the detail, the Need Produce sort, and a non-anchor BOM projection still use addition 280 and Need Produce 780. Reverse: a FINALIZED Others FG (`is_others_snapshot` true) with a PERCENTAGE M1 row and a candidate addition of 280 if it were regular, moved to regular, gets addition 0 in the detail and in a non-anchor BOM projection. | `/forecast`, `/forecast/recipe` | implemented |
| AC18 | BR9, BR6 | Given M1 MODEL with stored final 1,000, M2 PERCENTAGE with stored gross 900, Toko 120, Gudang 160, opening stock 500, Lainnya n 3, then M1 gross 1,000, M2 gross 1,180, Need Produce 500, and the sort uses 500. | `/forecast` | test |
| AC19 | BR1, BR7 | Given a FINALIZED period and an FG in a group at rank 7, when an admin moves a high-selling FG into that group and the group becomes rank 3, then the next read gives the FG the Top 6 values. | `/forecast` | test |
| AC20 | BR10 | Given Lainnya p 20, when two PUTs with p 30 and p 40 run in parallel, then `GET /forecast/settings/history` returns two rows that form a chain in API order (newest first: x → y, then 20 → x), and the stored value equals y. | - | implemented |
| AC21 | BR10 | Given a PUT with the stored values unchanged, then the activity log has one new row and no history row is written. | - | implemented |
| AC22 | BR10 | Given scope values Top 6 p 30 and Lainnya p 20, when a horizon holder saves horizon 6, then the response carries the same `warehouse_safety` and the stored scope values do not change. | `/forecast` | implemented |
| AC23 | BR8 | Given FG Forecast inactive (AVG_SALES), issuance 650, 700, 750, 800, FG safety 20 %, safety window 4, then the BOM safety line stays 145 for any scope setting (fg-safety-stock AC6). | `/forecast/recipe` | implemented |
| AC24 | BR8 | Given the AC8 FG with FC Safety 150. `POST /forecast/report/csv` and `POST /forecast/report/print` with the columns `forecast-values`, `total_forecast`, `safety_stock`, and `total_demand` (and `GET /forecast/export` with the same `export_columns`) show, in `export_mode` PURE: FC 1,280, 1,280, 1,280, 1,000, TOTAL FORECAST 4,840, SAFETY STOCK FC 150, JML FC 4,990; in DISPLAY: FC 780, 1,280, 1,280, 1,000, TOTAL FORECAST 4,340, SAFETY STOCK FC 150, JML FC 4,490. `GET /forecast/export` without `export_columns` gives one row per month with the same monthly FC. The FG detail (`GET /forecast/:fg_slug`) shows the same `gross_forecast` and `final_forecast` per month. | `/forecast` | implemented |
| AC25 | BR14 | Given a history row with only the old key, before 20 and after 30, then it shows "Safety Stock Gudang (lama): 20% → 30%". Given a new row where Lainnya p changed 20 → 30, then it shows "% Safety Gudang Lainnya: 20% → 30%" with the other five values. | `/forecast/settings` | implemented |

QA scope: report needed: black box AC1–AC29, white box BR1–BR14.

## Abuse cases

The change touches permissions (settings write) and stock planning numbers.

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Out-of-range value | PUT with % 75, window 99, or months −1 | 422 `VALIDATION_ERROR`; the DB CHECK also rejects a direct write | S10 | route and service tests | implemented |
| AB2 | Missing permission | A `forecast:read` holder sends the settings PUT | 403; no change, no log row | S01 | route and service tests | implemented |
| AB3 | Old client body | A PUT with only the old `warehouse_safety_stock_percentage` field, after the release | 422 `VALIDATION_ERROR`: `warehouse_safety` is required with no default; the stored scope values never reset silently (api.md) | H02 | route and service tests | implemented |
| AB4 | History before image under parallel writes | Two admins save different scope values at the same time | Both writes serialize on the row lock; each history row's before equals the previous after, in API order (AC20, AC28). A PUT from a stale form overwrites every field with its payload (whole-row PUT, existing behavior); the history shows that overwrite | D14 | route and service tests | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | N/A: the settings row is never deleted | One row, `id = 1` |
| D13 | Six columns on `forecast_settings`, each with a named CHECK (short names under 63 bytes) | User decision 2026-12-05; one row, one UPDATE (data.md) |
| D01 | Migration 1 (contract lock) adds and fills the six columns; migration 2 (ARC, after the track merges) drops the old column and CHECK; both ship in this PR | User decision 2026-12-05 (no dead column) and review r1 F1 (additive lock) |
| D14 | The settings write locks the row (`SELECT … FOR UPDATE`) before it reads the before image | Chained history under concurrent PUTs (AB4, review r1 F7) |
| H06 | The lock adds optional fields; the final contract removes the old fields in the same release; history snapshot stays additive | Web ships in the same release; no integration client reads settings (api.md) |
| H02 | `warehouse_safety` is required with no default in the final request | A default would let an old client body reset stored values (AB3) |
| A08, A09 | Pure average and rounding helpers stay in `src/lib/planning/`; the rank, scope, and context loaders live in `forecast/internal/` | `src/lib/` never imports a module (flow.md) |
| DS-C09 | Exception: the Top 6 column header of the settings card uses the `highlight` token | User decision 2026-12-05 after review r2 A3: the header names the same top six groups that the Forecast FG table marks; no other settings element uses it |
| D09 | One safety context per request and period; issuance in batches of 1,000 FG with the longest sales window | No N+1 in the FG sort, the RM sort, and the BOM paths (flow.md → Budget) |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-12-05 (brief, answers) |
| C2 | Actors, permissions, scope | Clear | existing keys (fg-safety-stock Actors) |
| C3 | Scope and non-goals | Clear | user 2026-12-05 (Toko out, no rename, staging later) |
| C4 | Rules and examples | Clear | BR1–BR14, AC1–AC29 |
| C5 | Data, lifecycle, delete strategy | Clear | single settings row, new columns, no delete (D11 N/A) |
| C6 | States and transitions | N/A | no status change |
| C7 | UX flow and list mode | Clear | layout D, copy as proposed (user 2026-12-05); no list screen |
| C8 | Edge, failure, and abuse cases | Clear | empty months (AC2), short window (AC6), no group (AC7), AB1–AB3 |
| C9 | Integrations and background work | N/A | no queue or integration |
| C10 | Non-functional, privacy, compliance | Clear | no new user requirement; the design sizes the rank and N-month queries of the sort and BOM paths (Open questions, ARC) |
| C11 | Impact on modules and the contract | Clear | settings contract, history, four readers (Codebase findings) |
| C12 | Terminology | Clear | "Top 6" (group-top6), "Lainnya" (user), "Bulan penerapan", "Rata-rata Sales" (mockup) |
| C13 | Completion signal | Clear | AC1–AC29 |

## Clarifications

### Session 2026-12-05

- Q: Sales window shape? → A: Average of the last N months, N 1–12, default 1 (= today's Sales M−1). (user)
- Q: Does the sales window change Safety Stock Toko? → A: No, Gudang only. (user)
- Q: From which month do application months count? → A: M1 of the opened period; a shorter window gives every shown month. (user)
- Q: Defaults at deploy change old periods, FINALIZED included. Accept? → A: Yes, Top 6 = 6 and Lainnya = 3 at once; the old percentage goes to both scopes. (user)
- Q: Card layout? → A: Layout D of the mockup (steps, scope table, month bars). (user)
- Q: Average with empty months? → A: Divide by the months with sales (900, 0, 600 → 750). This differs from fg-safety-stock BR8b, which divides by N. (user)
- Q: UI name of the second scope? → A: "Lainnya". (user)
- Q: Rename the per-FG `% Safety`? → A: No, out of scope. (user)
- Q: Copy? → A: The "Usulan" column of the mockup as written. (user)
- Q: Target branch? → A: PR to `main`; the staging back-merge runs later together with #752. (user)
- ASSUMPTION: the scope count stays 6 and follows the group-top6 rank; there is no setting for the count. → default applies; the start bundle shows it.

### Session 2026-12-05 (design)

- Q: Storage of the six scope settings? → A: Six columns on `forecast_settings`. (user)
- Q: Contract shape? → A: Nested object `warehouse_safety: { top6, others }` with one shared scope schema. (user)
- Q: The old column after the copy? → A: Drop it in the same migration. (user)
- Decision: `warehouse_safety` is required with no default in the final request, so an old client body gets 422 (AB3). (design, ARC; the ASSUMPTION of discovery is closed)
- Decision (DESIGN review r1): the old column is dropped by a second migration of the same PR, after the tracks merge; the contract lock stays additive (F1). BR13 (effective classification), BR14 (history fallback), the integer rounding of BR4, the row lock, and the shared safety context come from the same review. (design, ARC)

- Q: The Top 6 settings header uses `highlight`; DS-C09 allows it only for rank emphasis. Keep it? → A: Keep the gold header and record a DS-C09 exception. (user, after review r2)

## Ready

Ready: 2026-12-05, user (Mikael Aditya N) — the Definition of Ready holds (`feature-discovery` step 7). Next: SA writes the `ui.md` requirements (`feature-design` step 6 part A).

## Open questions

- None. C10 query sizing is in flow.md (one rank query per request, one issuance query per batch).
