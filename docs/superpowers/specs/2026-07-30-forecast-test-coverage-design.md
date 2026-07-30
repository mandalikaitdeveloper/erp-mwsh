# Forecast Test Coverage Design

**Status:** Implemented and verified 2026-07-30.

## Goal

Close the actionable Forecast test gaps `#22`, `#24`, `#25`, `#26`, `#27`,
`#28`, `#29`, and `#30` without changing production behavior. Tests must
exercise the real HTTP, service transport, hook, route-guard, engine, and
schema boundaries used by the application.

Production code is out of scope by default. If a small production refactor is
required to make a test deterministic or to expose a pure business boundary,
implementation stops before that edit and the refactor is proposed separately.

During implementation, the corrected `#29` regression test exposed that a
directly mounted finalized `AddRatioPopover` still exposed native form
submission. The approved production exception keeps the preview and input
visible, hides `Simpan`, and guards the submit callback so a finalized month
cannot call the mutation. The normal `ForecastMonthCell` flow remains
unchanged and does not mount this popover for finalized rows.

## Scope

### Backend route integration coverage (`#22`)

Extend `apps/api/src/test/forecast/forecast.routes.test.ts` with real
`app.request()` cases covering:

- pagination (`page`, `take`);
- search by FG name/code;
- anchor-period status filtering;
- code and `need_produce` sorting in both directions;
- deterministic `fg_id` tie-breaking;
- `start_month`, `start_year`, and horizon period generation;
- combined search, status, sorting, pagination, and horizon filters.

Assertions must verify the response envelope, selected FG order, `total`,
returned query, monthly periods, and status behavior. Status filtering must
select FGs using the anchor period while retaining all requested horizon rows
for those selected FGs.

### Frontend service transport coverage (`#24`)

Extend `apps/web/src/test/forecast/forecast.service.test.ts` with direct
`apiFetch` boundary assertions for:

- `upsertSafetyRatio`;
- `finalize`;
- `resetByFg`;
- `bulkReset`;
- `getSetting`;
- `updateSetting`.

Each test verifies URL construction, encoded path parameters where applicable,
HTTP method, JSON body or validated search parameters, and returned value
forwarding. Tests run through the repository Vitest configuration.

### Frontend mutation-hook coverage (`#25`)

Extend `apps/web/src/test/forecast/use.forecast.test.tsx` with one behavior
test for each missing mutation:

- finalize;
- delete period;
- reset FG;
- bulk reset;
- safety ratio;
- settings update.

Tests mock only the Forecast service boundary, assert exact mutation variables,
preserve `ApiClientError` on failure where relevant, and verify successful
forecast/settings cache invalidation using a real `QueryClient`.

Final coverage applies the complete behavior contract to all six hooks: exact
returned payload, exact `notificationAtom` content, exact delegation, cache
invalidation, typed `ApiClientError` identity, and exact `errorAtom` content.

### Engine matrix and independent oracle (`#26`)

Extend `apps/api/src/test/forecast/forecast.engine.test.ts` with a Cartesian
matrix for `ETS` and `THETA` over:

- empty history;
- a single point;
- all-zero history;
- a rising trend.

Assertions use independent invariants rather than another model's output as
the oracle: exact forecast length, finite values, non-negative values,
canonical `modelActuallyUsed`, zero output for empty/all-zero input, and
monotonic behavior for the rising trend where the model contract guarantees
it. Existing numerical assertions remain where they represent an explicit
algorithmic contract.

The final suite also uses independent literal numerical oracles derived outside
the implementation:

- ETS nonseasonal `[2,4,6,8,10]` forecasts `[12,14,16]`, MAE `0`;
- ETS one-cycle seasonal input forecasts `[10,12,9,13]`, MAE `0`;
- THETA `[2,4,6,8,10]` forecasts
  `[8.6384,9.6384,10.6384]`, MAE `3.2768`.

No other Forecast model or duplicated recurrence helper computes those
expected values in the tests.

### Sales-history semantics (`#27`)

Strengthen existing service tests in
`apps/api/src/test/forecast/forecast.service.test.ts` so they verify exact
period/value tuples rather than only length or numeric type:

- the three periods immediately before the anchor;
- January anchor rollover into December of the previous year;
- zero-fill only for missing months;
- summation across multiple issuance channels per FG and month;
- equivalent semantics for detail and list responses;
- identical exact tuples for the same anchor at horizons 1 and 4 while the
  monthly forecast windows differ in length.

The tests use concrete quantities that distinguish period ordering,
year rollover, missing-month fill, and channel aggregation.

### Actual route RBAC coverage (`#28`)

Replace the route-guard-only assertions in
`apps/web/src/test/forecast/rbac.test.ts` with tests that execute the actual
`Route.options.beforeLoad` from:

- `apps/web/src/app/(application)/forecast/index.tsx`;
- `apps/web/src/app/(application)/forecast/settings.tsx`.

Cases cover permitted users, denied users, and system users. Existing direct
`requirePermission()` tests remain useful as helper unit tests but cannot be
counted as route coverage.

### Invalid-model fixture isolation (`#30`)

Fix the invalid-model schema fixture in
`packages/shared/src/forecast/forecast.schema.test.ts` so every unrelated
field is valid, especially `sales_history` with exactly three entries. The
test must assert failure at `monthly_data[0].model_used`, preventing a false
positive caused by an invalid sales-history length.

### Tautological component test (`#29`)

Update the old read-only popover test in
`apps/web/src/test/forecast/components/forecast-components.test.tsx` to
perform the trigger interaction before asserting the absence of save controls.
Keep the newer `ForecastMonthCell` interaction tests as separate coverage for
keyboard access, tooltip rendering, and opening manual adjustment.

## Non-Goals

- No endpoint, DTO, database schema, queue, or Forecast calculation behavior
  changes.
- No broad production refactor. The only approved production exception is the
  finalized submit guard in `AddRatioPopover` described above.
- No replacement of real backend integration tests with mocks.
- No claim that coverage is complete based only on test count; assertions must
  prove the behavior under test.

## Verification

Frontend verification uses the package Vitest configuration, for example:

```bash
bun run vitest run --config vitest.config.ts src/test/forecast/forecast.service.test.ts src/test/forecast/use.forecast.test.tsx src/test/forecast/rbac.test.ts src/test/forecast/components/forecast-components.test.tsx
```

Backend and shared verification uses the repository's Bun test commands with
the required test database and Redis services:

```bash
NODE_ENV=test bun test --serial src/test/forecast/forecast.routes.test.ts src/test/forecast/forecast.service.test.ts src/test/forecast/forecast.engine.test.ts
bun test packages/shared/src/forecast/forecast.schema.test.ts
```

Before completion, run relevant package typechecks and checks, then perform
backend and frontend code reviews and a final verification pass. Any
production refactor discovered during implementation requires explicit
confirmation before editing production files.

Final evidence before the last three coverage additions: full backend `1522
pass, 0 fail`; full frontend `609 pass, 0 fail`; targeted Forecast backend `175
pass, 0 fail`; shared Forecast schema `37 pass, 0 fail`. Fresh focused evidence
after the additions: hook suite `28 pass`, engine suite `29 pass`, and Forecast
service suite `85 pass`; API/web typechecks passed.

## SOP Compliance

- Backend tests follow `backend-testing`: real Postgres/Redis integration,
  `app.request()` route tests, and existing test reset infrastructure.
- Frontend tests follow `frontend-testing`: Vitest, jsdom, React Testing
  Library, real QueryClient wrappers, and service-boundary mocks only.
- Type safety follows `backend-type-safety` and `frontend-type-safety`:
  fixtures use typed DTO contracts and avoid unchecked casts except where
  existing test harness constraints require them.
- Route authorization coverage follows `rbac-permissions` by executing the
  actual route guards, not only the permission helper.
- Engine and schema changes remain test-only and preserve existing production
  architecture.
