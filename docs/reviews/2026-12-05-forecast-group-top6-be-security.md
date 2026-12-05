# Backend security review: forecast group top 6

Scope: apps/api/src/modules/application/forecast, packages/shared/src/forecast, packages/shared/src/report
Skill: backend-security-review
Diff: `3fa778451..HEAD` (commits `8c444f925` T7 and `fdf6fb04e` T8), branch `feature/forecast-group-top6-gold-be`
Findings: none at 🔴 or 🟡. Three 🟢 notes, none blocking.
Remediation: none required before merge. Optional fixes are listed under Notes.
Status: PASS
Re-review: `bun run --cwd apps/api test src/test/forecast/forecast.service.test.ts` exited 0 with 158 tests passed. `bun run --cwd apps/api test src/test/reports/forecast-reports.routes.test.ts` exited 0 with 8 tests passed.

Review basis: production source of the diff (`forecast.service.ts`, `forecast.read.shared.ts`, `forecast.mapper.utils.ts`) and the report schema the print route validates against (`forecast.schema.ts`, `report.schema.ts`). Test files were read for context only. The web print renderer was read for the escaping check only; its gate is the FE review.

Routes reviewed: 6 (all of the forecast read and report routes in `forecast.route.ts`):

- `GET /` (list, carries the rank)
- `GET /export`
- `POST /report/print` (carries the group columns)
- `POST /report/csv`
- `POST /others/report/print`
- `POST /others/report/csv`

No route file changed in this diff. Every route has `requirePerm("forecast:read")` as its first middleware (BSEC001) [Pasti].

## Checked

- Authorization: all 6 routes gated by `forecast:read` (`forecast.route.ts:38-42`, `166-172`) [Pasti]. The group columns are added to the same print route. They need no new key, and the CSV and Others routes reject them with 422 (test `forecast-reports.routes.test.ts`) [Pasti].
- Server-computed fields (S10): `forecast_group_rank` comes only from the database. The request schema has no rank field. The print columns are a closed set (`forecast.schema.ts:276-277`) [Pasti].
- SQL (BSEC003, D04): the new rank read is one tagged template, `db.$queryRaw` with `Prisma.sql` (`forecast.read.shared.ts:61-78`). The only interpolated value is `salesJoin`, which binds `year` and `month` as parameters (`forecast.read.shared.ts:42-56`) [Pasti]. No `$queryRawUnsafe` and no `Prisma.raw` [Pasti].
- N+1 (D09, S22): one rank query per list call, outside the row loop. The row mapping reads a `Map` (`forecast.read.shared.ts:429-433`) [Pasti]. The new test pins the query count at 11 (one more than before) and checks it does not grow with rows [Pasti].
- Resource bound (S22): the rank query has no `LIMIT`. Its row count equals the number of forecast groups with sales in one month, a small admin-managed table [Kemungkinan Besar]. The `fg_issuances` join uses the existing `@@index([year, month])` (`apps/api/prisma/schema.prisma:2459`) [Pasti]. The main list already runs the same join for its sales columns [Pasti].
- Others tab: the rank query is skipped when `isOthers` is true, and those rows get `null` (`forecast.read.shared.ts:429`) [Pasti].
- Print output (S18, H04): the group name and ID go through the existing print cell escape in the web renderer (`apps/web/src/features/forecast/components/forecast-print.ts:31`, `:129-133`). That escape covers `&`, `<`, `>`, `"`, and `'` [Pasti]. The CSV path has no group column, so no formula cell can carry a group name [Pasti].
- Data exposure (H04, API3): the response keeps its field names. `forecast_group_rank` is a new field of one existing DTO. It is returned only to callers who already hold `forecast:read` [Pasti].
- Error leakage: no new error path, no new `catch`, and no raw Prisma text reaches a response [Pasti].
- Logging (S03): no new log line and no new activity-log write [Pasti].
- Input (H02, H03): the print columns use the closed enum `forecastGroupPrintColumn` and the existing `.refine` that requires `fg_name` [Pasti]. The route body limit `REPORT_MAX_BODY_BYTES` (16 MiB) applies to all print and CSV routes [Pasti].
- Identity (S10, S20): the actor comes from the PASETO context. No identity field is read from the body [Pasti].
- Integrity and fraud (S10–S19): the diff adds no write path, no money field, and no status change. The idempotency, race, and posted-record checks do not apply [Pasti].
- Outbound calls (S21, C04): none added [Pasti].
- Dependencies (S04, S07): none changed [Pasti].
- Rank scope: the rank ignores search, status, and paging, as BR3 requires. A caller can therefore learn the rank of a group that is not on the current page. The value is the ordering of one month's group sales. The same key already returns those sales per row. No permission boundary is crossed [Kemungkinan Besar].

## Coverage (owasp.md)

- Idempotency: n/a. The change writes nothing.
- Race conditions: n/a. No state transition and no write.
- N+1: not found. One rank query per list call, outside the row loop (see Checked).
- A01 Access control / API1 / API5 / API7: not found. All routes keep `forecast:read`. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found. No config, CORS, or header change.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No secret, key, or hash.
- A05 Injection: not found. The one new SQL is a tagged template with bound parameters. The print cells are escaped in the web renderer.
- A06 Insecure design / API6: not found. The server computes the rank. No client input decides it.
- A07 Authentication / API2: n/a. No auth change.
- A08 Data integrity: n/a. No write path.
- A09 Logging and alerting: n/a. No logging change.
- A10 Exceptional conditions: not found. No new error path.
- API3 Object properties: not found. One new response field, guarded by `forecast:read`.
- API4 Resource consumption: not found. One extra bounded aggregate per list call (see Notes N3).
- API9 Inventory: not found. No route added, so `docs/integration/openapi.v1.json` is unchanged.
- API10 Third-party APIs: n/a. No outbound call.

## Abuse-case walk

No new mutating endpoint is in scope. The seven questions do not apply to the read and print paths.

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| `GET /` (rank) | ok (rank server-computed, S10) | n/a (read) | ok (`forecast:read`, S01) | ok (no scope field, S05) | n/a | n/a | n/a |
| `POST /report/print` (group columns) | ok (closed enum, H03) | n/a (read) | ok (`forecast:read`) | ok | n/a | n/a | ok (cell escape, S18) |
| `POST /report/csv`, `POST /others/report/*` (group columns) | ok (422) | n/a | ok | ok | n/a | n/a | ok (columns rejected, S18) |

## Notes (🟢, not blocking)

1. **N1 — `columns` array has no `.max()` (H03, S06).** `packages/shared/src/report/report.schema.ts:13-15` bounds the array by `min(1)` and uniqueness only. The keys are a closed enum plus a period template, and the service checks each period against the window. A 16 MiB body could still send many distinct valid-looking keys. Work stays bounded, so the risk is low [Kemungkinan Besar]. Fix (optional): add `.max(<largest valid column count>)` in `createReportRequestSchema`. The shared gate must pass after the change.
2. **N2 — Group ID printed as "Grup ID" (H04).** The column is opt-in. The same UUID is already in the list response as `forecast_group.id` [Pasti]. Printed paper can leave the company, so the column needs care. Fix (optional): none now. Remove the column from print presets if printouts leave the company.
3. **N3 — extra aggregate per list call (S22).** The rank query repeats the `fg_issuances` join that the list already runs three times for its sales columns [Pasti]. It adds no new index need. Fix: none now. Watch the list latency in production. If it grows, cache the rank map per period for a short time.

## Hand-off to FE review

- The web renderer escapes every print cell (`forecast-print.ts:31`, `:129-133`) [Pasti]. The FE security review must confirm the new group columns use that path and that no column bypasses it.
- The FE gate owns the print labels and any new UI that shows the rank.
