# Forecast FG — Outlet Safety Stock integration

User instruction: execute directly and match legacy ERP Forecast display.
Execution: inline, current checkout retained per session authorization. Legacy
sources inspected: `erp-v0.1.1/api/src/module/application/forecast/forecast.service.ts`
(M−1 at lines 2215–2219), `safety-stock/services.ts` (`totalsForForecast`, fixed
80% sum of per-outlet rounded quantities), and frontend `forecast/table/column.tsx`.

## Contract and scope

- Add `safety_stock_outlet` to canonical shared Forecast response and table report
  projection; default 0 preserves older response parsing.
- Use current Outlet week calendar and calculator through `src/lib`; preserve
  compatibility re-exports for existing Outlet consumers. JSON parsing, storage
  bounds and path safeguards are unchanged.
- Load M−1 JSON once per Forecast read/report; validate outlet codes in batches.
  Returned Forecast FG master codes determine the visible product scope.
- Show a separate unit column with formula tooltip, CSV/PDF support, fixed 80%.
  No persistence, migrations, production/demand/BOM changes or lead-time changes.
- Missing Sales/configuration displays 0 as legacy did. Corrupt/invalid configured
  storage fails; no fallback hides that error. This is live data, not a finalized
  historical snapshot.
- Successful Sales upload invalidates cached Forecast queries; Bardat does not.

## Verification

- Shared RED: new field/report contract test failed because field was stripped.
  GREEN: 96 tests across Forecast schema/report/table-report suites, 0 failures.
- API RED: reserve mapper assertion failed and new aggregation helper was absent.
  GREEN: 32 pure calculator/calendar/mapper/aggregation tests, 0 failures.
- FE RED: Sales upload did not invalidate Forecast cache. GREEN: 131 tests across
  seven affected Forecast/Outlet component, print and upload hook suites.
- Real DB/Redis integration: 264 tests across Outlet SS service/routes and Forecast
  service/routes, 0 failures; new cases cover M−1 list, selected report, CSV and
  January rollover. Target `flamboyan_test`, Redis 2; backup and restore completed,
  exclusive test slot released. Backup `/private/tmp/outlet-forecast-check-Tto6iz`.
- API typecheck and conventions/architecture check passed (21 architecture tests).
- FE check passed: 0 convention errors/warnings, 9 architecture tests and typecheck.
- Shared check passed: 0 convention errors/warnings and typecheck.
- Browser/visual verification unavailable/not run per user's earlier instruction;
  jsdom confirms table/report behavior, not browser appearance.

## Security and quality review

backend-security-review: reviewed existing Forecast read/report route authorization
(`forecast:read`), strict shared column whitelist, bounded safe JSON paths/size,
corrupt-file error propagation, and batched master lookup. Only per-FG aggregate
is exposed under Forecast permission; no raw outlet rows or paths are returned.
No new routes, token handling, SQL interpolation, writes or workers were added.

frontend-security-review: numeric DTO rendering and existing escaped print renderer;
no new HTML injection, redirects, credentials, browser storage secrets or env keys.

backend-code-review / frontend-code-review: canonical DTO/report column reuse,
no `any`/coercion/cross-feature service imports, calculator/week parity, one read
per request, batched outlet lookup and unchanged production calculations inspected.
No blocking findings in this integration scope. Existing concurrent Outlet UI
changes and the new outlet picker are preserved, outside this integration review.
