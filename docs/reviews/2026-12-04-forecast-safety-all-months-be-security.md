# Backend security review: forecast safety all months

Scope: apps/api/src/modules/application/forecast, packages/shared/src/forecast
Skill: backend-security-review
Findings: none. No 🔴 or 🟡 finding in the diff `6834794bb..HEAD` (apps/api, packages/shared).
Remediation: none needed.
Re-review: `security-quality: PASS (37 changed files, 2 security scope(s))` on `039a989ed`.
Status: PASS

Review basis: production source only (`apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts`, `forecast.read.shared.ts`, `recipe/recipe-bom.shared.ts`, `packages/shared/src/forecast/forecast-report.ts`). Test files were read for context only.

Routes reviewed: 0 changed. The diff touches no `*.route.ts` or `*.controller.ts` file. The existing route gates stay as they were.

## Checked

- Endpoint: none added. The read paths `getForecast`, `getForecastDetail`, and the BOM projection keep their routes and keys.
- Permission: no key or `requirePerm` change.
- Query: no new Prisma query. The forecast rows and FG safety rows come from the existing `findMany` calls, which are scoped to the window (`forecast.read.shared.ts` `getForecast` and `getForecastDetail`, `recipe-bom.shared.ts` `loadBomProjection`).
- N+1: no `await` added inside a loop. The new `hasPercentageMonth` flag reads rows already in memory.
- Sort bound: `loadShownNeedProduce` keeps its batch loop and its `take`. Only the M1 `model_used` read changed.
- Values: the change only changes which months get the safety addition (BR24). Column ids, response shape, and write paths are unchanged.
- Integrity: no write path changed. Base and final forecast stay stored without the addition (BR25).
- Input: no new request field. No schema change in `packages/shared` except two report labels.
- Logging: no new log line.

## Coverage (owasp.md)

- Idempotency: n/a. The change writes nothing. No stock, money, or document write.
- Race conditions: n/a. No state transition and no write.
- N+1: not found. Checked every changed loop and call site (listed above). Hand review, because ERP has no statement-count helper (T09).
- A01 Access control / API1 / API5 / API7: not found. No route, scope, or key change. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found. No config, CORS, or header change.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No secret, key, or hash.
- A05 Injection: not found. No SQL added. CSV labels are static constants. Values are numbers.
- A06 Insecure design / API6: not found. The server computes the addition. No client input decides it.
- A07 Authentication / API2: n/a. No auth change.
- A08 Data integrity: n/a. No write path.
- A09 Logging and alerting: n/a. No logging change.
- A10 Exceptional conditions: not found. No new error path or catch.
- API3 Object properties: not found. Response fields keep their names and types. Only values change.
- API4 Resource consumption: not found. No new query, no new `take`, and the sort bound is unchanged.
- API9 Inventory: not found. No route added. No change to `docs/integration/openapi.v1.json`.
- API10 Third-party APIs: n/a. No outbound call.

## Abuse-case walk

No mutating endpoint is in scope. The change adds no write and no request field. The seven questions do not apply.

## Notes outside security scope

- The web print view still shows the old labels `SS TOKO (DI M1)` and `SS GUDANG (DI M1)`. The source is `apps/web/src/features/forecast/components/forecast-print.ts:247`, and its test is `apps/web/src/test/forecast/components/forecast-print.test.ts:338`. The fe track must update both.
