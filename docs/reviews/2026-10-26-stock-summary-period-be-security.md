# Security evidence — stock summary period, backend track (bugfix/stock-summary-period-be)

Skill: backend-security-review
Scope: apps/api (inventory RM and FG stock summary range and current month, purchase receipt reversal period, integration outlet stock as-of month); diff bcb2fbe6..HEAD, tasks T2–T4 of `docs/plans/2026-10-26-stock-summary-period.md`.
Findings: none high or medium. One low finding, F1 below.
- F1 (low, S22, D10): `summary()` now runs one `DISTINCT ON` query per month in the range, at most 12, each with up to 500 ids (`take` max 500). Worst case is 12 queries per request, run in parallel. Before this change it was a fixed 7.
  Proposed fix: none required. The 12-month cap bounds the fan-out, the range is checked before any query, and the route keeps the 60 s Hono `timeout`. If production load shows pressure, lower the cap or merge the months into one query with `generate_series`.
Remediation: none needed. F1 is accepted with the reason above.
Re-review: not needed. Checks run on HEAD c3224e3a, with output seen in this session:
- `bun run --cwd apps/api check:conventions` → 0 error, 0 warn
- `bun run --cwd apps/api check:arch` → 22 pass
- `bun run --cwd apps/api typecheck:heap` → exit 0
- `bun run --cwd apps/api test src/test/inventory/rm/stock src/test/inventory/fg/stock src/test/purchase/receipt src/test/integration` → 330 pass, 0 fail
- `bun run check:parity` → 0 error, 0 warn
- Mutation checks (L009): the UTC month in the RM window check fails the import window test; removing the from-after-to guard fails the route 400 test. Both were reverted.
Status: PASS

## Security Review — stock summary period (backend)

Routes reviewed: 2 changed in behavior, 0 changed in code: GET `/api/app/inventory/rm/stock/summary` and GET `/api/app/inventory/fg/stock/summary`. Both keep `requirePerm("inventory:rm-stock:read")` and `requirePerm("inventory:fg-stock:read")` first, then `validate("query", …)`. Indirect callers of the changed month helpers: POST `/adjust` (RM, FG), POST `/import/execute` (RM, FG), POST receipt create and reverse, GET `/api/integration/v1/outlets/{code}/stock`. No route, permission key, schema, or handler file changed. Only four service files changed in production source.

### 🔴 Must fix
None.

### 🟡 Should fix
1. **`apps/api/src/modules/application/inventory/rm/stock/stock.service.ts` and the FG twin — `summary()` fan-out up to 12 queries (S22, D10)**
   Risk: a caller with `inventory:*-stock:read` can request a 12-month range with `take=500`, so one request runs 12 queries with 500 ids each. It is bounded and read-only, not a DoS by itself. Fix: none now; see F1.

### Coverage (owasp.md)
- Idempotency: not found. No new stock, money, or document POST. The adjust request and its `idempotency_key` are unchanged; only the default month and the window base change.
- Race conditions: not found. No new write path. The receipt reversal reads the business month once at the start of the transaction (`reversalPeriod`), as before.
- N+1: not found. The months run through `Promise.all` over a bounded list, not an `await` in a loop (D09). Range check happens before any query.
- A01 Access control / API1 / API5 / API7: not found. Routes keep `requirePerm`; existing 401 and 403 tests for the summary routes were added in T4.
- A02 Misconfiguration / API8: n/a. No config, CORS, or header change.
- A03 Supply chain: n/a. No dependency change. The helper imports `@erp/shared/lib/period-month`, an in-repo module.
- A04 Cryptography: n/a. No crypto code touched.
- A05 Injection: not found. The month values go into tagged templates as bound `Date` parameters, built from regex-validated `YYYY-MM` strings (`PeriodMonthSchema`, `parsePeriodMonth`). No `$queryRawUnsafe`, no interpolation.
- A06 Insecure design / API6: not found. The correction window (6 months back, none ahead) holds and counts from the Jakarta month (S13). The window is the same on every path that posts stock.
- A07 Authentication / API2: n/a. No token or session code changed.
- A08 Data integrity: not found. The stored `period_month` stays the first day of the month at 00:00 UTC; only the choice of the month changes. Tests prove the boundary at 00:30 WIB.
- A09 Logging and alerting: n/a. No log or activity-log change.
- A10 Exceptional conditions: not found. Range errors are `BadRequestError` (400) with Indonesian text and no internal detail; a malformed month is 422 at `validate("query")`.
- API3 Object properties: n/a. The response schema is unchanged (L034).
- API4 Resource consumption: found, low (F1). Bounded by the 12-month cap and the 500 `take` maximum.
- API9 Inventory: n/a. No route added or removed.
- API10 Third-party APIs: n/a. No outbound call.

### ✅ Checked, no issue
- Authorization: 2 summary routes gated, with 401 and 403 route tests (`stock.routes.test.ts`, RM and FG). The 403 token has no `inventory:*-stock:read` and `is_system: false`.
- SQL: every raw query stays a tagged template with bound parameters. The integration outlet stock query only receives a different `Date` value.
- Input: `period_month` and `period_month_to` use `PeriodMonthSchema`; an invalid month fails with 422. The service rejects from after to, and a span above 12 months, with 400.
- Fraud and integrity: no client-supplied price, status, actor, or timestamp is added (S10). The business month comes from the server clock only.
- Data exposure: the integration response stays the strict contract; no `period_month` leaks (existing test kept green).

### Abuse-case walk
| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| GET `/inventory/rm/stock/summary` | ok, range only selects months (S10) | ok, read-only | ok, 403 test | n/a, no owner scope | ok, 13-month range → 400 | n/a | n/a |
| GET `/inventory/fg/stock/summary` | ok, range only selects months (S10) | ok, read-only | ok, 403 test | n/a, no owner scope | ok, 13-month range → 400 | n/a | n/a |
| POST `/inventory/{rm,fg}/stock/adjust` | ok, unchanged | ok, `idempotency_key` unchanged (S11) | ok, unchanged | n/a | ok, unchanged | ok, window 6 months back, none ahead (S13) | n/a |
| POST `/inventory/{rm,fg}/stock/import/execute` | ok, unchanged | ok, lock unchanged | ok, unchanged | ok, import cache owner check unchanged | n/a | ok, same window (S13) | n/a |
| POST receipt create and reverse | ok, unchanged | ok, unchanged | ok, unchanged | ok, unchanged | n/a | ok, reversal posts in the current Jakarta month, never a past one (S13) | n/a |
| GET `/api/integration/v1/outlets/{code}/stock` | ok, unchanged | ok, read-only | ok, scope test unchanged | n/a | n/a | n/a | n/a |
