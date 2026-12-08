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

## Ledger

| Task | Commit | Evidence |
|---|---|---|
| 1 | | |
| 2 | | |
| 3 | | |
