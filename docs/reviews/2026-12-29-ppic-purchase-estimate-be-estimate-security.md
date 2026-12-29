# Backend security review of the be-estimate track (purchase estimate read)

Scope: apps/api/src/lib/money.ts, apps/api/src/modules/application/forecast/recommendation
Skill: backend-security-review
Findings: 1 finding, not a security defect: F1 (T02/T11, test) the guard route test failed for the new route. F1 is closed (see Findings below). No Must-fix security finding.
Remediation: F1 closed in commit b0f58f49ec: `KEY.purchaseEstimateRead` (`forecast:rm:purchase-estimate:read`, from the `PERMISSIONS.forecastRm.purchaseEstimateRead` registry key) is in the `KEY` map of `recommendation.fixtures.ts` and in the token of the test `every GET registration of the folder answers 503`.
Re-review: after the CODE review fixes c1be-fix1 (row bound S22, commit `fix(forecast): bound the purchase estimate read at 2,000 rows`). `bun run --cwd apps/api test ./src/test/forecast/recommendation ./src/test/lib` exit 0 (952 pass, 0 fail); typecheck:heap exit 0; check:arch exit 0 (131 pass); check:conventions exit 0 (0 error, 1 existing warn in another module). Before that, after b0f58f49ec: test exit 0 (948 pass, 0 fail). `bun run check:security` (base abb5cda1d3) reports 0 findings; its only evidence errors are the frontend scope (changed `apps/web` files come from the contract commit, the evidence of the fe track covers them) and, before this edit, the missing `Status: PASS`.
Status: PASS

Diff reviewed: `git diff 4fd23bfb7f..HEAD -- apps/api` at HEAD 8cb631ccec (contract commit e176bd7268 and its merge excluded), plus the F1 fix commit b0f58f49ec (test files only).
Verification of T11: typecheck:heap exit 0; check:arch exit 0 (131 pass); scoped test run 948 pass, 0 fail after F1.

## Findings

### F1 — guard test misses the new key (🟡 should fix, T02) — CLOSED in b0f58f49ec
`recommendation-guard.routes.test.ts:117` builds its token with four keys. The new route `GET /unit/purchase-estimate` needs
`forecast:rm:purchase-estimate:read`, so the token gets 403 instead of 503 and the test fails on `/unit/purchase-estimate`.
The route order is correct (`requirePerm`, then `requireReleased`, then `validate`), so the product code needs no change.
Risk: a red test. A red test hides a real regression in the 503 guard. Fix: add the key to the token list.

### Row bound (S22, D10) — CODE review finding c1be-s1-F1, CLOSED
The read had no hard bound on the rows. `PURCHASE_ESTIMATE_MAX_ROWS = 2_000` is exported from `recommendation.purchase-estimate.shared.ts`.
`loadUnitPurchaseEstimate` counts the WO ids of the unit (the snapshot state) before `loadSourceRows`. Above the bound it throws
`ValidationError(…, 422, "PURCHASE_ESTIMATE_TOO_LARGE")` and loads nothing. The bound is a defaulted parameter, so production behaviour is unchanged.
Tests (`recommendation.purchase-estimate.test.ts`, `recommendation.purchase-estimate.routes.test.ts`):
- `the row bound (S22, D10) > the bound is 2,000 rows`
- `the row bound (S22, D10) > Given one WO above the bound, then the read throws PURCHASE_ESTIMATE_TOO_LARGE (422) and loads nothing`
- `the row bound (S22, D10) > Given exactly the bound, then the read passes`
- `GET unit/purchase-estimate: the row bound (S22, D10) > Given 2,001 APPROVED WOs in the unit, then 422 PURCHASE_ESTIMATE_TOO_LARGE; with 2,000 the read passes` (real route, 2,001 seeded WOs, no seam)
Also closed: c1be-s2-F1 (T02). The validation route tests now assert that each invalid input names its field (`month`, `year`, `kind`, `key`, the unknown field) in the zod `details`.

## Routes reviewed: 1 new, plus the sibling registrations of `recommendation.route.ts`

New: `GET /api/app/forecast/recommendation/unit/purchase-estimate`. Sibling registrations in `recommendation.route.ts` were not
changed and each keeps its `requirePerm` or `requireAnyPerm`.

## Checked, no issue
- Authorization (S01, S05): the route has `requirePerm(PERMISSIONS.forecastRm.purchaseEstimateRead)` first (BSEC001). The key is its own
  key; no other read returns a price (AB1). Scope is every unit by design (AB4), so no per-unit scope check applies (S05).
  Route tests cover 401, 403, 503, 200 (`recommendation.purchase-estimate.routes.test.ts`).
- Actor (S10): the handler reads no body and no actor. The service takes no actor. Prices, rates, and totals come from the database.
- SQL (D04, D05, D09): the one raw query is a `Prisma.sql` tagged template. The id list is one array parameter cast `::int[]`. No
  `Unsafe`, no interpolated identifier, no dynamic `orderBy`. Statements do not grow with rows: one source statement, at most one
  snapshot read, at most one live-rate read. No `await` in a loop.
- Input (H02, H03): the query goes through `validate("query", QueryRecommendationPurchaseEstimateSchema, 400)`; the schema is a
  `z.strictObject` of the unit key fields (unknown field gives 400). No body, no `z.coerce`.
- Data exposure (H04, E04): the response is a mapped DTO built by `buildPurchaseEstimate`; no raw rows leave the service. Supplier name and
  price are visible only behind the new key. The out-of-range error is an `AppError` with a fixed Indonesian message and no Prisma text.
- Money (S12, D07, D13): Decimal arithmetic on a precision-40 clone, half-up rounding through `lib/money.ts`. `wire()` checks the
  safe-integer bound before `toNumber()` (L373). No float arithmetic.
- Integrity (S13, S17): the read writes nothing. No activity log row is needed for a GET (the controller comment states it).
- Resource use (S22, D10): the read takes no `take`; the row set is the WOs of one unit, now hard-bounded at 2,000 (see "Row bound"). The unit options
  come from the existing `enumerateUnits` for one month. All reads share one read-only snapshot (`readOnly`). No new list is unbounded by month.
- Logs (S03): no new secret field.
- Configuration (S04, S07): no new env variable, no new dependency (check:audit not needed).
- Jobs and integrations (J04, J06, C04): none added. No outbound call.
- Organization scope (S09): no tenant boundary added or claimed.
- Layering: `forecast/` imports `lib/money.ts` and `lib/exchange-rate.ts` only; it does not import `purchase/` (A02). `check:arch` is green.

## Coverage (owasp.md)
- Idempotency: n/a: GET read, no effect row (S11 applies to stock, money, and document writes).
- Race conditions: not found: checked that all reads run in one read-only snapshot, so a concurrent write cannot give a mixed view (S22). No write.
- N+1: not found: checked the one source statement with LATERAL joins and the fixed count of rate reads (D09).
- A01 Access control / API1 / API5 / API7: not found: checked own key first on the route, key used by no other route, 401/403 tests. API1 (object-level) is a deliberate every-unit scope (AB4).
- A02 Misconfiguration / API8: not found: no config, CORS, or header change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a: no crypto or token code touched.
- A05 Injection: not found: checked the single tagged-template query and the array parameter.
- A06 Insecure design / API6: not found: the price is gated by a dedicated key; the estimate has no business flow to abuse (read only).
- A07 Authentication / API2: n/a: no auth code touched; `authenticate` stays on the `/api/app/*` group (S20).
- A08 Data integrity: not found: read only; Decimal and rounding rules checked.
- A09 Logging and alerting: not found: no new log field; no activity log row for a read. Alerting has no rule (owasp.md).
- A10 Exceptional conditions: not found: an out-of-range amount gives a fixed 500 `ESTIMATE_AMOUNT_OUT_OF_RANGE` with no internal text; a missing rate gives null totals, not an error.
- API3 Object properties: not found: the response is a mapped DTO checked by the shared Zod schema; no internal id beyond item and WO ids.
- API4 Resource consumption: not found: one unit per request, fixed statement count, 60 s timeout stays. Gap (S22): the database has no `statement_timeout` (known).
- API9 Inventory: not found: the route is in the module docs (api.md) and the shared contract.
- API10 Third-party APIs: n/a: the read uses the stored `exchange_rate_history` table only; it calls no provider.

## Abuse-case walk
| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| GET /unit/purchase-estimate | ok (no body; server computes, S10) | ok (read, no effect) | ok (403 without the key) | ok (key scope is every unit by AB4) | n/a | n/a | n/a |
