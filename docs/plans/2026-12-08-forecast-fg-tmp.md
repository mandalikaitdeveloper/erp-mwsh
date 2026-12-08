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

## Ledger

| Task | Commit | Evidence |
|---|---|---|
| 1 | 422f1bdab | RED (Gudang 200) then GREEN; 47 pass; shared gate and api gate exit 0 |
| 2 | 4c9433166 | FE service test RED then GREEN; web gate exit 0 (4555 tests); build exit 0 |
| 3 | 4c9433166 | Sidebar test updated; 74 pass |
| 4 | (this commit) | New test RED then GREEN; mutation (flag off) fails; forecast API tests pass (50k cap tests pass with --timeout 120000); api gate exit 0 |
