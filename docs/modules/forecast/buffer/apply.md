# Forecast — RM forecast buffer — Apply to the RM forecast

Status: implemented ([plan](../../../plans/2026-11-04-forecast-buffer-apply.md))
Parent: [README](README.md) (CRUD, implemented). This file designs the second step: the active
buffer raises the monthly RM forecast M1–Mn. Data: [data.md](data.md) → `RMForecast` snapshot.
API: [api.md](api.md) → Changed read endpoints. UI: [ui.md](ui.md) → Forecast RM.

## Purpose

While FG Forecast is inactive, the planner wants every monthly final forecast of the Forecast RM
page to already include the active buffer. Total Need, the Recommendation, the reports, and the
CSV follow from those monthly numbers.

## Codebase findings

- Exists: one list read `getForecastRm` (`apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:249`) and one detail read `getForecastRmDetail` (`:577`). Planning report and CSV call `getForecastRm` (`rm-planning.report.shared.ts:45`, `rm-forecast.service.ts:84-114,513`). A change in these two functions reaches every RM read.
- Exists: `buildForecastRmResponse` builds `monthly_data` from stored `rm_forecasts.final_forecast` (`rm-forecast.mapper.utils.ts:74-107`), then `total_forecast` and the base Total Need (`:109-118`). `applyRmPlanning` then overlays the planning need from `sourceMonthly` (`rm-forecast.read.shared.ts:536-546`, `rm-planning.read.shared.ts:136`).
- Exists: the mode per RM: `FG_BOM` when FG Forecast is active or the RM is in a valid anchor group, else `RM_ENGINE` (`rm-forecast.read.shared.ts:536`). Others RM always use `RM_ENGINE`.
- Exists: the stored engine values `final_forecast` and `need_produce` (`rm-forecast.run.shared.ts:429-432`). The engine and MAPE do not change in this design.
- Exists: finalize and unfinalize of an RM period (`rm-forecast.mutation.shared.ts:416,442`) lock rows by status in one transaction.
- Exists: the response schemas `ResponseForecastRmSchema` and the monthly schema are not `.strict()` (`packages/shared/src/forecast/rm/rm-forecast.schema.ts:64-79,104-150`), so new fields are additive (H06, L034).
- Exists: the buffer CRUD and `GET /buffers/active` ([api.md](api.md)); the Forecast RM page reads `fg_forecast_active` from the global settings (`apps/web/src/features/forecast/rm/components/index.tsx:107`).
- Affected: `applyRmPlanning` overwrites `total_need`, `recommendation_quantity`, and `need_buy` from `sourceMonthly` (`rm-planning.read.shared.ts:189-201`), and `sourceMonthly` in `RM_ENGINE` reads the raw stored `final_forecast` over `readMonths` (`rm-forecast.read.shared.ts:538-546`, detail `:696-704`). `readMonths` has at least two months, so with horizon 1 it holds M2 that `monthly_data` does not. The Others list (`is_others=true`) skips `applyRmPlanning` (`rm-forecast.read.shared.ts:517-519`), so its totals come only from the mapper (`rm-forecast.mapper.utils.ts:109-134`).
- Recommendation: apply the buffer at the source, not as a patch on the response. One pure function computes the buffered final of one month from (final, base, percentage). The read loads the active buffer once per request (only when FG Forecast is inactive) and resolves a percentage per RM month (BA4). The mapper `buildForecastRmResponse` receives that resolver, so `monthly_data`, `total_forecast`, the base Total Need, `need_buy`, and `need_produce` come out buffered for every caller, the Others list included. In `RM_ENGINE`, `sourceMonthly` uses the same function over every month of `readMonths`, so `applyRmPlanning` computes Total Need and the Recommendation from buffered values. Reason: one function per value removes the double-apply and skip paths, and the user wants M1–Mn buffered with no engine rerun.

## Business rules

| ID | Rule | Enforced in | Status |
|---|---|---|---|
| BA1 | The buffer applies only when FG Forecast is inactive (`fg_forecast_active = false`). With FG Forecast active, no RM gets a buffer, Others RM included. | read helper | implemented |
| BA2 | It applies only to RM in `RM_ENGINE` mode. The RM of a valid anchor group (`FG_BOM` in both modes) never get it. | read helper | implemented |
| BA3 | Buffered final M = `roundForecastQuantity`(final M + base M × percentage ÷ 100). This equals the stored ratio sum plus the buffer as one more term (`forecast.formula.utils.ts:57-79`). `buffer_quantity` M = buffered final M − final M, so the popover sums exactly. Base M = 0 gives `buffer_quantity` 0 and an unchanged final. Percentage is > 0 and base ≥ 0, so the result is never below final. Without a buffer for the month: `buffer_percentage` null, `buffer_quantity` 0. | pure function | implemented |
| BA4 | Percentage per month: a FINALIZED month uses `rm_forecasts.buffer_percentage_snapshot` (null → no buffer). Any other month uses the active buffer, or none. | read helper | implemented |
| BA5 | Finalize copies the active buffer percentage into `buffer_percentage_snapshot` of every row it finalizes, in the same transaction (null when no buffer is active). Unfinalize sets it to null. | finalize, unfinalize mutations | implemented |
| BA6 | The buffered final feeds `total_forecast`, Total Need, `need_buy`, the Recommendation, the reports, and the CSV. In `RM_ENGINE`, `sourceMonthly` holds the buffered final of every month of `readMonths` (M2 included when the horizon is 1). The Others list gets the same buffered mapper totals without the planning overlay. A planning override still replaces the month need. The buffer is applied once: the mapper and `sourceMonthly` call the same function on the stored row, never on an already buffered value. | mapper + read path | implemented |
| BA7 | `need_produce` of the response = max(0, buffered final M1 − current stock) when M1 is actionable and has a buffer; otherwise the existing value. The stored column does not change. Where `applyRmPlanning` sets `need_produce` today (`FG_BOM` only, `rm-planning.read.shared.ts:206`), nothing changes, because `FG_BOM` gets no buffer. | mapper | implemented |
| BA10 | `sortBy=need_produce` while FG Forecast is inactive orders by the buffered `need_produce` of the anchor month, computed in SQL with the same formula: `GREATEST(0, ROUND(final + base × pct ÷ 100) − operational stock)` for an actionable row (`pct` = snapshot for FINALIZED, else the active buffer). Operational stock is the `loadOperationalRmStock` sum (GOOD, anchor month, outside `QC_INCOMING`). Anchor group RM keep their existing FG-path sort. The Others list `sortBy=need_produce` uses the same expression. User decision 2026-11-04. | scope SQL | implemented |
| BA8 | Safety stock, outlet safety, stock, open PO, base forecast, MAPE, and the stored `final_forecast` do not change. The engine run does not read the buffer. | scope | implemented |
| BA9 | A month without an RM forecast row (preview value) gets the buffer on its preview final, with the same formula. | read helper | implemented |

## Acceptance criteria

| ID | Given / when / then | Covered by |
|---|---|---|
| AA1 | FG Forecast inactive, active buffer 10%, an `RM_ENGINE` RM with base 1,000 and stored final 1,200 in M1. Then M1 final is 1,300, `buffer_quantity` 100, `buffer_percentage` 10, and Total Need uses 1,300. | service test |
| AA2 | Same data with FG Forecast active. Then M1 final is 1,200, `buffer_quantity` 0, and the row shows no buffer. | service test |
| AA3 | No active buffer. Then every read equals the read before this change. | service test |
| AA4 | M1 FINALIZED with snapshot 10%, M2 DRAFT, active buffer changed to 20%. Then M1 uses 10% and M2 uses 20%. After unfinalize, M1 uses 20%. | service test |
| AA5 | Finalize with buffer 15% active. Then every finalized row has snapshot 15; with no active buffer, null. Unfinalize sets null. | service test |
| AA6 | An RM in a valid anchor group with FG Forecast inactive. Then its need equals the need without a buffer. | service test |
| AA7 | Others RM with FG Forecast inactive and buffer 10%. Then it gets the buffer like a regular `RM_ENGINE` RM. | service test |
| AA8 | Planning override 400 on M1. Then the effective need is 400; the monthly `final_forecast` still shows the buffered value. | service test |
| AA9 | M1 final 1,300 after the buffer, stock 1,000, M1 actionable. Then `need_produce` is 300. | service test |
| AA10 | Planning report and CSV with buffer 10%. Then their forecast cells equal the list values. | route test |
| AA11 | FG Forecast inactive and buffer active. The month cell shows the buffered value and a "B +10%" buffer marker; its popover shows "Forecast 1.200 + Buffer 10% (100) = 1.300". | UI test |
| AA13 | FG Forecast inactive, buffer 10%: RM A final 1,000 base 1,000 stock 1,050 (stored need 0, buffered need 50) and RM B final 1,000 base 1,000 stock 1,020 (stored 0, buffered 80). Then `sortBy=need_produce&sortOrder=desc` lists B before A, in the regular list and in the Others list. | route test |
| AA12 | FG Forecast active. Then the "Buffer aktif" chip is hidden on the Forecast RM page, and the settings sidebar hides "Buffer RM"; `?section=buffer` opens Global & Engine. | UI test |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB6 | Rewrite a finalized period | Change or activate a buffer to raise a finalized month | Finalized months keep the snapshot | BA4, BA5 | service test | implemented |
| AB7 | Race with finalize | Activate a buffer while finalize runs | The snapshot equals the buffer that was active when finalize read it in its transaction; finalize reads the active buffer after it locks the rows | BA5, D14 | service test | implemented |
| AB8 | Extreme numbers | 999.99% on a large base | Result stays within the existing numeric bounds; read does not fail | BA3 | service test | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| H06 | Additive fields on the RM read responses: row `forecast_buffer` and month `buffer_percentage`, `buffer_quantity`. `final_forecast`, `total_forecast`, and `need_produce` in a read response include the buffer when BA1–BA2 hold. No field removed | User decision 2026-11-03: M1–Mn show the final forecast with the buffer |
| D01, D11 | One migration adds nullable `rm_forecasts.buffer_percentage_snapshot` (Decimal 5,2) with a CHECK (null or > 0). No delete change | Snapshot for finalized months (user decision 2026-11-03) |
| D09 | One query for the active buffer per read request, outside the per-RM loop | No N+1 |
| J02 | n/a: no job | Read-time computation |

## Decisions

- Decided 2026-11-03 (user): build on `feature/forecast-buffer` (PR #195); CODE review of #195 runs again.
- Decided 2026-11-03 (user): the buffer applies only when FG Forecast is inactive; the Forecast RM chip is hidden when FG Forecast is active; Others RM follow the same rule.
- Decided 2026-11-05 (user): with FG Forecast active, the settings section "Buffer RM" is hidden. This replaces the info text that AA12 named before.
- Decided 2026-11-03 (user): `need_produce` is recomputed live; finalized months use a snapshot taken at finalize.
- Decided 2026-11-04 (user): the `need_produce` sort follows the buffered value (BA10).
- Decided earlier (README): anchor group RM ignore the buffer; safety stock does not grow with it.
