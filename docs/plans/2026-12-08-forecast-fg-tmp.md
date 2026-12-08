# Forecast FG temporary view without Safety Stock Toko and Gudang

- Job type: feature. Branch: `feature/forecast-fg-tmp`. Tier: Standard (an `@erp/shared` query flag).
- The user approved a plan mini on 2026-12-08 and skipped the discovery, the design, and the module docs.
  Reason: the page is temporary and copies Forecast FG.
- Execution mode: 1 = Full execution.

## Goal

A temporary page `/forecast/tmp` shows Forecast FG without Safety Stock Toko (outlet) and Gudang.
The numbers drop them too: forecast months, Total Fc, Total Demand, and Need Produce.

## Facts

- The read path adds Toko and Gudang on read (`buildForecastResponse`). The stored rows hold none.
- `NO_SAFETY_ADDITION` gives the stored values. Need Produce and the allocation follow on read.
- Run, Finalize, and edits on the copy page change the same data as Forecast FG.

## Tasks

| # | Track | Owner | Task | REQUIRED SKILL | Verification |
|---|---|---|---|---|---|
| 1 | be | ARC, BE | Add `exclude_store_safety` to `QueryForecastFieldsSchema` and the report query. `getForecast` and the Need Produce sort use `NO_SAFETY_ADDITION` when it is true | backend-endpoint, backend-testing | RED then GREEN in `forecast.safety-addition.test.ts`; shared gate; api gate |
| 2 | fe | FE | Route `/forecast/tmp`: a copy of `ForecastList` that always sends the flag, without the Toko and Gudang legend and report columns | frontend-route, frontend-api-client | Logic test: the copy sends the flag; web gate; test:ui; build |
| 3 | fe | FE | Sidebar item "Forecast (Sementara)" under Forecast FG, `forecast.read` | frontend-ui | web gate |
| 4 | be | BE | Order the Forecast FG list (and the copy) by Main Bottle sales M−1 only. The Top 6 rank and Gudang stay on the sales of every member (user 2026-12-08) | backend-database, backend-testing | New test in `forecast.service.test.ts`; mutation check; forecast tests; api gate |

## Phase 2 — Safety boost and Recommendation (Sementara)

Tier: Full (FG → BOM → RM, cross-module). The user asked on 2026-12-08:

- FG Sementara: %Safety = stored %Safety + 100 for FG in a Top 6 group (current rank, sales of every member)
  with `forecast_role` MAIN_BOTTLE, VIAL, or ATOMIZER. Read only; nothing is stored.
- FG Sementara and Recommendation Sementara have no Finalize, Unfinalize, or sign-off.
- Recommendation Sementara: every RM planning group, numbers from FG Sementara, its own sidebar group.
- Print and CSV of both pages use the Sementara numbers.
- Copy the files; do not rewrite them.

### Facts (Phase 2)

- Stored Safety Stock FC = `avg_forecast` × %Safety ÷ 100 (`forecast.percentage.engine.ts:233-244`).
  `fg_safety_stocks.avg_forecast` is stored, so +100 percentage points = stored quantity + `avg_forecast`.
- Need Produce of the FG list does not include Safety Stock FC. Total Demand does (Percentage).
- Forecast RM reads FG on read through `loadBomProjection` (`recipe-bom.shared.ts`). The safety line of a
  Percentage FG is the stored Safety Stock FC (`:239`).
- RM in RM_ENGINE mode (FG Forecast inactive) reads stored RM-run rows. The Sementara rules do not reach it.
- An anchor-group member takes the group % (`rm-planning.source.shared.ts:138-147`). The boost does not apply there.

### Tasks (Phase 2)

| # | Track | Owner | Task | REQUIRED SKILL | Verification |
|---|---|---|---|---|---|
| 5 | contract | ARC | Rename `exclude_store_safety` to `temporary_view` (FG query, FG report query; PR #841 is not merged). Add `temporary_view` to the RM list, export, detail, report, and planning report queries | backend-endpoint | shared gate |
| 6 | be | BE | FG read with `temporary_view`: no Toko and Gudang (Task 1), and for a Top 6 MB/VIAL/ATOMIZER FG with a Percentage safety row: Safety Stock FC = stored + `avg_forecast`, %Safety shown + 100, Total Demand follows | backend-database, backend-testing | RED then GREEN; list, sort, CSV, print; stored rows unchanged |
| 7 | be | BE | RM read with `temporary_view`: thread it through `getForecastRm`, `fetchRmPlanningScope`, `getForecastRmDetail`, `loadRmPlanningSource` to `loadBomProjection` (no Toko and Gudang, same safety boost). Reports pass it | backend-database, backend-testing | RED then GREEN: recommendation without Toko/Gudang and with the boost; print and CSV |
| 8 | fe | FE | FG Sementara: send `temporary_view`; remove Finalize and Unfinalize | frontend-api-client | logic test; web gate |
| 9 | fe | FE | Recommendation Sementara: route `/forecast/rm-tmp`, copy of `ForecastRmList` and its table-state hook; sends `temporary_view` on list, detail, print, CSV; no Finalize, Unfinalize, or sign-off | frontend-route, frontend-api-client | logic tests for the flag; web gate; build |
| 10 | fe | FE | Sidebar group "Sementara": Forecast FG (Sementara) and Recommendation: Master RM, FFO, FP Import, FP Local, Kertas Tester | frontend-ui | sidebar test |
| 11 | all | QA | Security evidence, api and web gates, parity, push to PR #841 | backend-verify, frontend-verify | outputs in the ledger |

## Ledger

| Task | Commit | Evidence |
|---|---|---|
| 1 | 422f1bdab | RED (Gudang 200) then GREEN; 47 pass; shared gate and api gate exit 0 |
| 2 | 4c9433166 | FE service test RED then GREEN; web gate exit 0 (4555 tests); build exit 0 |
| 3 | 4c9433166 | Sidebar test updated; 74 pass |
| 4 | 3c47cf04f | New test RED then GREEN; mutation (flag off) fails; forecast API tests pass (50k cap tests pass with --timeout 120000); api gate exit 0 |
| 5 | phase 2 | shared gate 2331 pass |
| 6 | phase 2 | Boost test RED (200/800) then GREEN; rank 8 gets none; CSV 1200; stored rows unchanged |
| 7 | phase 2 | BOM test GREEN; mutations (boost off, Toko/Gudang on, plumbing off) each fail; RM list, detail, print report 198 |
| 8 | phase 2 | Finalize and Unfinalize removed from the FG copy |
| 9 | phase 2 | RM service test RED then GREEN; navigation test RED then GREEN; build exit 0 |
| 10 | phase 2 | Sidebar tests 266 pass |
