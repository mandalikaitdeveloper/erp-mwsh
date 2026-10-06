# Forecast CSV modes review

Scope: packages/shared/src/enums.ts; packages/shared/src/forecast; apps/api/src/modules/application/forecast/forecast.service.ts; apps/web/src/features/forecast
Skills: backend-export-csv; backend-security-review; frontend-security-review; backend-code-review; frontend-code-review
Findings: No blocking issue found in the reviewed changes. Pure uses existing gross response values, with mode-specific provenance verified in integration tests. Display remains the default.
Remediation: Strict shared PURE/DISPLAY query enum; omit production fields from Pure; reject a Pure selection containing only Need Produce before reading data; retain CSV escaping, BOM/CRLF and pre-fetch cap; share typed pending/error/retry export action across FG and Others.
Re-review: Root reviewed actual diff and related mapper, runner, Percentage engine, route middleware, transport and download helper. No new database query, write, raw SQL, queue, upload, auth storage or redirect introduced. Regression tests cover historical Percentage net values, adjusted MODEL final values, query validation and denied/missing permissions for Pure.
Status: PASS

## Business and safety boundaries

- `gross_forecast` is an API projection, not a new persisted column. MODEL uses
  persisted final after ratios/manual corrections; PERCENTAGE uses persisted base
  after distribution/Growth. API final is stock-allocated for both.
- Both exports use GET `/api/app/forecast/export`, explicit `forecast:read`, and
  shared query validation. Unsupported modes return 422. No additional permission
  or security boundary is entrusted to the menu.
- Mode selection changes rendering only. No record mutation, new transaction,
  additional query inside item loops, or additional idempotency mechanism needed.
  Duplicate client actions remain guarded while an export is pending.
- No new credentials or environment variables. Bearer/SSR handling remains in
  `apiFetchBlob`; download uses the existing object URL helper and fixed filename
  prefixes. React renders static menu content without HTML injection.
- Pure forecast cells and totals use gross. Safety/current-stock context remains
  explicitly contextual; existing safety calculation is not recalculated.
- Every numeric CSV cell is rounded only at serialization. Stored precision is
  unchanged; negative numeric cells remain numeric rather than formula text.
- Default monthly Display header order and selected-column behavior remain
  compatible. Forecast exports are reports; no Forecast import contract exists.
- Browser verification and manual Excel macOS opening were not run. Local suite,
  check/typecheck and build results are recorded below after completion; no remote
  CI, live Postman workspace, deployment or merge is claimed.

## Code Review Summary

No issues found.

## Verification evidence

- Shared check/typecheck: 0 errors, 0 warnings. Shared suite: 471 passed, 0 failed.
- API full suite on final CSV code: 2,616 passed, 0 failed, 196 files.
- Shared mode/projection, API export and transport regressions have RED/GREEN
  evidence; rounding regression fails before numeric serialization is rounded,
  then passes while checking stored decimal precision remains unchanged.
- An earlier API run had one architecture timeout during competing check/build
  work. That run is superseded by the fresh full passing run above. Interrupted
  check/build output is not counted as successful evidence.

- API conventions/architecture check: 0 errors, 0 warnings; 21 architecture tests
  passed. API typecheck and build: exit 0.
- Frontend conventions/architecture/typecheck: exit 0; 9 architecture tests
  passed. Frontend logic suite: 855 passed, 0 failed, 122 files.

- Frontend UI suite: 804 passed, 0 failed, 109 files. Frontend production build:
  exit 0. All eight serialized API/frontend gates completed with exit 0.
- Parity: 0 errors, 0 warnings. Workflow: 0 errors. Security-quality scan: PASS.
- Isolated PostgreSQL test database restored from this task's backup, pg_restore
  exit 0; Redis DB 1 restored to zero keys. Development data was not modified.
