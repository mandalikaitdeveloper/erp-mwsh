# Forecast — PERCENTAGE settings per Top 6 scope

Status: designed (plan pending)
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
- **Success signal:** AC1–AC16 pass; the user confirms the settings card against the mockup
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
- **Exists:** `resolveFgSafetyAddition` is the one decision of the addition per FG (`apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts:68-82`). `buildForecastResponse` adds it to each PERCENTAGE month of the window, with no month limit (`forecast.mapper.utils.ts:120`).
- **Affected:** four callers pass Sales M−1 and the global percentage: the list (`internal/forecast.read.shared.ts:500-502`), the Need Produce sort (`:265`), the detail (`:597`), and the BOM projection (`recipe/recipe-bom.shared.ts:172`). Each needs the scope and the sales window.
- **Affected:** the Top 6 rank exists only in the list read (`loadForecastGroupRanks`, `internal/forecast.read.shared.ts:62-79`), and the Others tab skips it. The detail, the sort, and the BOM projection have no rank.
- **Exists:** the rank uses Sales M−1 of the opened period, ranks only groups with sales above 0, and breaks ties by `name_key` and `id` (`forecast.read.shared.ts:42-79`; group-top6 BR1–BR3). A FINALIZED period keeps its scope while its M−1 issuance does not change.
- **Exists:** an FG without a forecast group has no rank (`rankOf`, `forecast.read.shared.ts`), so it falls in Lainnya.
- **Affected:** the list loads `sales_history_months` of Sales History (`fetchReadSettings`, `forecast.read.shared.ts:146`); the sort loads 1 month (`:258`); the BOM projection loads its own issuance months (`recipe-bom.shared.ts:106`). A sales window longer than those needs more issuance months.
- **Exists:** the settings form shows the window fields only for PERCENTAGE, and the safety window also when FG Forecast is inactive (`apps/web/src/features/forecast/settings/components/operational-settings-section.tsx:30-33`). The card title is "Jendela Waktu" (`:38-41`).
- **Exists:** settings history rows and the snapshot diff read the percentage (`settings.service.ts:214-245`; `components/history-snapshot-diff.tsx`).
- **Exists:** the `highlight` token (`#B8935A`) marks Top 6 (`apps/web/src/styles.css:84-85`).
- **Practice:** a buffer as a percentage of average demand is a known rule; the theory of constraints replenishment sets it at 50 % of average demand (Marmara University, https://openaccess.marmara.edu.tr/bitstreams/4c04887b-6694-4be8-8038-dc7751213e25/download). A simple days-of-demand buffer ignores variability (IBM, https://www.ibm.com/think/topics/safety-stock).
- **Practice:** retail inventory policies set the safety stock level per ABC class (SCMR, https://www.scmr.com/article/right_place_right_time_right_quantity/ABC_Classification). Top 6 versus Lainnya is a two-class form of that rule.
- **Recommendation:** six new settings columns replace the global percentage; one helper resolves scope, window, and months for all four callers. The mockup is `.design-board/forecast-percentage-settings-mockup.html` (local, not committed).

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Forecast admin | Change the scope settings | `forecast:settings` | all | planned (existing key) |
| Forecast user | Read Forecast FG with the scope additions | `forecast:read` | all | planned (existing key) |
| RM planner | Read Recipe BOM, Forecast RM, Recommendation | `forecast:rm:read`, `forecast:recipe:read` | all | planned (existing keys) |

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
| BR1 | A regular FG is in scope **Top 6** when its forecast group rank is 1–6 (group-top6 BR1–BR3: Sales M−1 of the opened period). Every other regular FG is in scope **Lainnya**: rank above 6, no rank, or no forecast group. An FG Others gets no Toko and no Gudang (BR24 holds). | user 2026-12-05; `forecast.read.shared.ts:62-79` | read service; BOM projection | planned |
| BR2 | Each scope has three settings: % Safety Gudang (0 = Nonaktif, 10, 20, 30, 40, 50, 60, 70), sales window (1–12 months), and application months (1–12). | user 2026-12-05 | shared schema; DB CHECK; form | planned |
| BR3 | At deploy, both scopes take the old global percentage, sales window 1, and application months Top 6 = 6, Lainnya = 3. The old global column is no longer read. | user 2026-12-05 | migration | planned |
| BR4 | Gudang = ROUND(average sales × p ÷ 100), half up, whole FG units. Average sales = the sum of the FG issuance of months M−N to M−1 ÷ the number of those months with issuance above 0. N is the sales window of the scope. No month with issuance above 0 gives 0. The average is not rounded before the multiplication. | user 2026-12-05 | formula helper | planned |
| BR5 | Safety Stock Toko does not change (fg-safety-stock BR3). The sales window does not apply to it. | user 2026-12-05 | — | planned |
| BR6 | Month k of the opened window (k = 1 for M1) gets Toko + Gudang only when k ≤ n and the month row is PERCENTAGE. n is the application months of the scope. Months after n get 0. A window shorter than n gives the addition to each of its PERCENTAGE months. This replaces the "every PERCENTAGE month" part of fg-safety-stock BR24. | user 2026-12-05 | mapper | planned |
| BR7 | The addition stays live on read and is never stored (fg-safety-stock BR25). A settings change shows at once in every period, FINALIZED included; no forecast row changes. | fg-safety-stock BR25; user 2026-12-05 | read service | planned |
| BR8 | Every reader uses the same scope, sales window, and application months: Forecast FG list, detail, Need Produce sort, CSV and print, and the BOM projection (Recipe BOM, materials, Forecast RM, Recommendation of an `FG_BOM` RM). An anchor member and an `RM_ENGINE` RM still get none (fg-safety-stock BR9, BR11). | fg-safety-stock BR26 | read service; BOM projection | planned |
| BR9 | Need Produce stays the M1 final (fg-safety-stock BR24). n ≥ 1, so M1 always gets the addition; only p and N change Need Produce. | `forecast.stock-allocation.utils.ts:39` | mapper; sort | planned |
| BR10 | Only `forecast:settings` changes the scope settings. Each change writes the activity log and a settings history row with the six values. | fg-safety-stock BR17 | route; service | planned |
| BR11 | The PERCENTAGE settings card follows layout D: calculation steps 1–4 (Forecast, + Safety Stock Toko, + Safety Stock Gudang, − Stok), then a table with the columns Top 6 and Lainnya and the rows % Safety Gudang, Rata-rata Sales, and Bulan penerapan. Each Bulan penerapan cell shows a bar M1–M12 with months 1..n marked. The copy follows the "Usulan" column of the mockup. | user 2026-12-05 (layout D, copy as proposed) | web | planned |
| BR12 | A month cell shows "+Toko" and "+Gudang" only in months that received an addition (fg-safety-stock BR27 within n). Total Fc counts only those months. | fg-safety-stock BR27 | web; mapper | planned |

## Acceptance criteria

Common data for AC4–AC9: a regular FG, PERCENTAGE rows in every window month, stored gross 1,000
per month, opening stock 0, Toko 120, average sales 800, p 20 → Gudang 160, addition 280.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR4 | Given a Top 6 FG with Sales M−3..M−1 of 900, 1,100, 1,000, N 3, p 30, when the forecast is read, then Gudang = ROUND(1,000 × 30 ÷ 100) = 300. | `/forecast` | planned |
| AC2 | BR4 | Given Sales M−3..M−1 of 900, 0, 600, N 3, p 20, then average = 1,500 ÷ 2 = 750 and Gudang 150. Given 0, 0, 0, then Gudang 0. | `/forecast` | planned |
| AC3 | BR4 | Given Sales M−1 805, N 1, p 30, then Gudang 242 (241.5 half up). Given Sales 100, 101, 0, N 3, p 10, then average 100.5 and Gudang ROUND(10.05) = 10. A January period with N 3 reads October–December of the previous year. | `/forecast` | planned |
| AC4 | BR6 | Given a Lainnya FG with n 3 and a window of 6 months, then gross M1–M3 = 1,280 and M4–M6 = 1,000; Total Fc = 6,840. Before: every month 1,280, Total Fc 7,680. | `/forecast` | planned |
| AC5 | BR1, BR6 | Given the same FG in a group of rank 4 with Top 6 n 6, then gross M1–M6 = 1,280 and Total Fc 7,680. Given the group at rank 7, the FG takes the Lainnya values (AC4). | `/forecast` | planned |
| AC6 | BR6 | Given a Top 6 FG with n 6 and a window of 4 months, then M1–M4 each get 280. | `/forecast` | planned |
| AC7 | BR1 | Given an FG without a forecast group, then it takes the Lainnya % Safety Gudang, sales window, and n. | `/forecast` | planned |
| AC8 | BR8 | Given the AC4 FG, when Recipe BOM projects it, then the FG projection is 1,280, 1,280, 1,280, 1,000, 1,000, 1,000. The FG detail, CSV, and print show the same gross values. | `/forecast/recipe` | planned |
| AC9 | BR7 | Given a FINALIZED period with the AC4 FG, when Lainnya n changes 3 → 2, then the next read shows M3 gross 1,000; no forecast row changes. | `/forecast` | planned |
| AC10 | BR9 | Given the AC4 FG with opening stock 500, then M1 final = 780 and Need Produce 780, for n 3 and for n 1. The Need Produce sort uses 780. | `/forecast` | planned |
| AC11 | BR1, BR6 | Negative: an FG Others with PERCENTAGE rows gets 0 in every month. A MODEL month inside n gets 0. An anchor member and an `RM_ENGINE` RM show no change. | `/forecast` | planned |
| AC12 | BR2, BR10 | Negative: a PUT with Top 6 % Safety Gudang 35, a sales window 0 or 13, or application months 13 gets 422. A PUT without `forecast:settings` gets 403. A valid PUT writes the activity log and a history row with the six values. | `/forecast/settings` | planned |
| AC13 | BR3 | Given the old global p 20 before deploy, when the migration runs, then Top 6 and Lainnya both have p 20, sales window 1, and n 6 and 3. A Lainnya FG then has Gudang = ROUND(Sales M−1 × 20 ÷ 100) in M1–M3 and 0 from M4. | `/forecast/settings` | planned |
| AC14 | BR11 | Given method PERCENTAGE, when the settings page opens, then steps 1–4, the Top 6 and Lainnya table, and the month bars show; Lainnya n 3 marks M1–M3. Given method MODEL, the scope table is hidden and its values stay in the PUT body. | `/forecast/settings` | planned |
| AC15 | BR12 | Given the AC4 FG, then "+Toko 120" and "+Gudang 160" show under M1–M3 only. | `/forecast` | planned |
| AC16 | BR5 | Given Lainnya N 3, then Safety Stock Toko still comes from the weekly Outlet Sales of M−1 only. | `/forecast` | planned |

QA scope: report needed: black box AC1–AC16, white box BR1–BR12.

## Abuse cases

The change touches permissions (settings write) and stock planning numbers.

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Out-of-range value | PUT with % 75, window 99, or months −1 | 422 `VALIDATION_ERROR`; the DB CHECK also rejects a direct write | S10 | planned | planned |
| AB2 | Missing permission | A `forecast:read` holder sends the settings PUT | 403; no change, no log row | S01 | planned | planned |
| AB3 | Old client body | A PUT with only the old `warehouse_safety_stock_percentage` field | 422 `VALIDATION_ERROR`: `warehouse_safety` is required with no default; the stored scope values never reset silently (api.md) | S10 | planned | planned |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | N/A: the settings row is never deleted | One row, `id = 1` |
| D12 | Six columns on `forecast_settings`, each with a named CHECK | User decision 2026-12-05; one row, one UPDATE (data.md) |
| D12 | Migration copies the old percentage to both scopes, then drops the old column and CHECK | User decision 2026-12-05; data-preserving (data.md) |
| H06 | Settings request and response change shape in one release; history snapshot stays additive | Web ships in the same release; no integration client reads settings (api.md) |
| S10 | `warehouse_safety` is required with no default in the request | A default would let an old client body reset stored values (AB3) |
| A08 | Pure average and rounding helpers stay in `src/lib/planning/`; the rank and scope loaders live in `forecast/internal/` | `src/lib/` never imports a module (flow.md) |
| P1 | Group ranks: one query per request; issuance: one query per batch with the longest sales window | No N+1 in the sort and BOM paths (flow.md) |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-12-05 (brief, answers) |
| C2 | Actors, permissions, scope | Clear | existing keys (fg-safety-stock Actors) |
| C3 | Scope and non-goals | Clear | user 2026-12-05 (Toko out, no rename, staging later) |
| C4 | Rules and examples | Clear | BR1–BR12, AC1–AC16 |
| C5 | Data, lifecycle, delete strategy | Clear | single settings row, new columns, no delete (D11 N/A) |
| C6 | States and transitions | N/A | no status change |
| C7 | UX flow and list mode | Clear | layout D, copy as proposed (user 2026-12-05); no list screen |
| C8 | Edge, failure, and abuse cases | Clear | empty months (AC2), short window (AC6), no group (AC7), AB1–AB3 |
| C9 | Integrations and background work | N/A | no queue or integration |
| C10 | Non-functional, privacy, compliance | Clear | no new user requirement; the design sizes the rank and N-month queries of the sort and BOM paths (Open questions, ARC) |
| C11 | Impact on modules and the contract | Clear | settings contract, history, four readers (Codebase findings) |
| C12 | Terminology | Clear | "Top 6" (group-top6), "Lainnya" (user), "Bulan penerapan", "Rata-rata Sales" (mockup) |
| C13 | Completion signal | Clear | AC1–AC16 |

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
- Decision: `warehouse_safety` is required with no default in the request, so an old client body gets 422 (AB3). (design, ARC; the ASSUMPTION of discovery is closed)

## Ready

Ready: 2026-12-05, user (Mikael Aditya N) — the Definition of Ready holds (`feature-discovery` step 7). Next: SA writes the `ui.md` requirements (`feature-design` step 6 part A).

## Open questions

- None. C10 query sizing is in flow.md (one rank query per request, one issuance query per batch).
