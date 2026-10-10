# Forecast FG safety stock breakdown and monthly Outlet Safety Stock

Scope: apps/api (forecast/internal/forecast.outlet-safety-stock.shared.ts, lib/outlet-safety-stock.ts, forecast report column keys unchanged, tests, docs), apps/web (features/forecast/components/columns.tsx cell and hint text, forecast-print.ts, tests), packages/shared (forecast/forecast-report.ts `formatSafetyStockBreakdown`).
Skills: backend-security-review, frontend-security-review.
Review basis: working tree of feature/fg-safety-stock-breakdown against main (cc9d2462).

## Checklist results

Authorization: no route, permission or middleware changes. The Outlet SS loader is only called from already-gated Forecast FG/RM/BOM read paths; it now also reads `forecast_settings.sales_history_months` through the same read DB client.
Input handling: no new request fields. The loader derives the month window from the validated `start_month`/`start_year` already used for Sales History; month arithmetic uses the existing `shiftMonth`. Sales snapshots are still read through `readPeriodSnapshot`, which bounds file size and validates row dates against the file's period; a corrupt file still fails closed (StorageError), covered by the existing test which now cleans up its fixture.
Raw SQL: none added.
Transactions/concurrency: read-only aggregation; no writes.
Data exposure: the report column `TOTAL SAFETY STOCK` now carries `total (FC a + Toko b)` built from values the caller already receives (`safety_stock`, `safety_stock_outlet`); no new fields leave the API.
Frontend: static text changes only (cell breakdown and FormulaHint description); no HTML injection, no storage, no network changes.

Findings: 0 findings. Accepted: a missing Sales month in the window counts as zero, which lowers the average and can raise the SD; this is the documented behaviour (CHANGELOG, forecast README).
Remediation: none required.
Re-review: re-read the loader after the window change; it returns an empty map when every month in the window lacks a file and when `OUTLET_JSON_STORAGE_DIR` is unset, preserving pre-Outlet deployments.
Status: PASS

Verification: apps/api `tsc` 0 error; outlet safety stock suites 37/37, forecast routes + recipe + reports + RM routes 370/370; packages/shared forecast 247/247; apps/web forecast suites 136/136 (logic) and 152/152 (UI), `bun run check` 0 error.
