# Outlet Safety Stock follows the spreadsheet formula (weekly, ROUND)

Scope: apps/api (lib/outlet-safety-stock.ts, forecast/internal/forecast.outlet-safety-stock.shared.ts, outlet safety stock and forecast tests, docs), apps/web (Forecast FG hint text, Forecast settings helper text).
Skills: backend-security-review, frontend-security-review.
Review basis: working tree of bugfix/outlet-safety-stock-sheet-formula against main (27ffcc6c).

## Checklist results

Authorization: no route, permission or middleware changes. The loader is only called from the already-gated Forecast FG/RM/BOM reads; the Outlet Safety Stock page keeps its existing `outlet:sales:read` gating and rate limits.
Input validation: no new inputs. The service level still comes from `forecast_settings.outlet_service_level`, validated by the shared schema on write and looked up in the fixed Z table on read (an unknown level throws instead of defaulting).
Raw SQL: none added or changed.
Transactions/concurrency: read-only aggregation; no writes.
Data exposure: unchanged payload shapes; only the rounding of a computed integer changes (CEIL → ROUND) and the Forecast loader reads one month of Sales again instead of several, so it reads fewer snapshot files.
Frontend: static text changes only; no HTML injection, storage, network or routing changes.

Findings: 0 findings. Accepted: ROUND can yield 0 for a low-variance outlet that CEIL rounded up to 1; this matches the spreadsheet by design.
Remediation: none required.
Re-review: re-read `sumOutletSafetyStock` and the loader after removing the monthly aggregator; confirmed no remaining callers of the removed function and that the page and Forecast both call `calculateSafetyStock`.
Status: PASS

Verification: apps/api `tsc` 0 error; outlet suites, RM planning, forecast reports and recipe suites 273/273; apps/web `bun run check` 0 error (see PR for the rest of the gate).
