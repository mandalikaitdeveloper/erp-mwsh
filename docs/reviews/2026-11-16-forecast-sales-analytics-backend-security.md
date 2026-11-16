# Security review: forecast sales analytics (track be)

Date: 2026-11-17 · Branch: `feature/forecast-sales-analytics-be` · Reviewed: `git diff 203b64b76..002643347`
Plan: [2026-11-16-forecast-sales-analytics](../plans/2026-11-16-forecast-sales-analytics.md), task T10
Module docs: [sales-analytics README](../modules/forecast/sales-analytics/README.md) (BR1–BR13, AC1–AC18, AB1–AB5)

Scope: apps/api (modules/application/forecast/sales-analytics, forecast.route.ts mount, tests under src/test/forecast/sales-analytics)
Skill: backend-security-review
Findings: no 🔴 finding. Four 🟡 findings: F1 (huge `page` overflows the paging cast), F2 (report path: row volume and transaction timeout above the request timeout), F3 (nothing asserts the rate limiter on both report routes), F4 (AC18 and the 429 path stay with QA). Details below.
Remediation: F1 fixed in `c12889afc` (RED: `22003 value "9999999999800" is out of range for type integer`; the page bounds in `pageSql` now cast `::bigint`; `total` stays an int; no other `::int` cast of skip or take exists in the module). F2b fixed in `c12889afc` (report transaction `timeout` 55_000, below the 60 s request timeout). F3 fixed in `b482b3ebd` (structure test `sales-analytics.route-guard.test.ts`; RED recorded after removing `limitReports` from `/report/print`, then restored, L009). F2a (row fan-out) is an accepted risk, no change. F4 stays with QA (black box AC18, T20).
Re-review: track checks on `b482b3ebd` before this file. `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`: exit 0, 0 error, 1 warn (R007 in `forecast/settings/settings.service.ts:171`, outside this diff), arch 23 pass, 0 fail, `tsc` no output. `bun run --cwd apps/api test src/test/forecast/sales-analytics/`: exit 0, 60 pass, 0 fail (service 23, routes 12, report 22, route-guard 3). `bun run check:parity`: exit 0, 0 error, 0 warn. `bun run check:security` stays with the orchestrator (O7).
Status: PASS

`Status: PASS` follows the skill rule "PASS only when no 🔴 finding remains". Every 🟡 finding carries a proposed disposition for the orchestrator.

## Routes reviewed

Five routes in `sales-analytics.route.ts`, mounted at `/sales-analytics` in `forecast.route.ts:49`, in the static block before `/:fg_slug`:

| Route | First middleware | Then |
|---|---|---|
| `POST /report/csv` | `requirePerm("forecast:read")` | `rateLimiter` 30 per minute, `bodyLimit` 16 MiB, `validate("json", RequestSalesAnalyticsReportSchema)` |
| `POST /report/print` | `requirePerm("forecast:read")` | same chain |
| `GET /summary` | `requirePerm("forecast:read")` | `validate("query", QuerySalesAnalyticsSummarySchema)` |
| `GET /channels` | `requirePerm("forecast:read")` | none (no input) |
| `GET /` | `requirePerm("forecast:read")` | `validate("query", QuerySalesAnalyticsSchema)` |

The diff adds no permission key and no `@erp/shared` change. The sibling routes of `forecast.route.ts` are untouched except for the one mount line.

## Business rule coverage (checklist 0)

| Rule | Test |
|---|---|
| BR1 | AC1 (`sales-analytics.service.test.ts`) |
| BR2 | AC2 (service) |
| BR3 | AC3 (service); summary follows the tab (service) |
| BR4 | AC4 (service) |
| BR5 | AC5, AC6 (service and `sales-analytics.routes.test.ts`); report 422 (`sales-analytics.report.test.ts`) |
| BR6 | AC7, AC8, inactive channel, channels list (service); AC8 (routes) |
| BR7 | AC9, AC10, one-decimal rounding (service) |
| BR8 | AC11, tab totals (service); summary routes |
| BR9 | AC12 (service) |
| BR10 | AC13, tie-break, AC14 (service and routes) |
| BR11 | AC15 (service) |
| BR12 | AC16, TOTAL ALL line, `total_row`, SELECTED, cap 400, period column 400, activity log row (report test). The 30-per-minute limit has no test (F3, F4) |
| BR13 | AC17: 401 and 403 on all five routes (routes test, report test) |
| AB1 | 401 and 403 tests, no log row on 403 |
| AB2 | 25 months 422, `take` 101 422, 50,001 rows 400 |
| AB3 | `sort_by=price`, `columns: ["price"]` 422 |
| AB4 | deleted, PENDING, out-of-tab, unknown slug, search mismatch: 409 |
| AB5 | no automated test (AC18, QA black box, plan N6) |

Every rule except the rate limit of BR12 and AB5 has at least one test. Both gaps are known in plan N6.

## 🔴 Must fix

None.

## 🟡 Should fix

1. **F1: `sales-analytics.service.ts:183` and `:288`: a very large `page` overflows `::int` and answers 500 (D10, E04, S06).**
   Risk: `skip = (page - 1) * take` has no upper bound, because the locked contract gives `page` a minimum of 1 and no maximum. The SQL casts both bounds with `::int`. For `page=99999999999&take=100` the bound is about 1e13, above the int4 limit of 2,147,483,647. Postgres raises "integer out of range", the raw query fails, and the client gets a 500 for plain user input [Likely]. This worker did not run the request: a probe file outside the repo was not allowed, and scratch under `apps/` is forbidden. No data leaks and no data changes. It is a cheap way for any `forecast:read` holder to fill the error log.
   Proposed fix: cast with `::bigint` in `pageSql` (service test: `page=99999999999` returns `items: []` and the real `total`). The contract may also add a maximum for `page`; that is an ARC decision and an additive contract change, so the service fix alone is enough.
   Proposed disposition: fix in the continuation launch, test first.

2. **F2: `sales-analytics.report.service.ts:113` and `sales-analytics.service.ts:196-209`: the report path has an unbounded row fan-out and a transaction timeout above the request timeout (S22, D10, C05).**
   Risk: (a) the SQL returns one raw row per FG and month with data. At the cap of 50,000 FG and 24 months this is up to 1.2 million raw rows, all held in memory and then mapped, and `ResponseSalesAnalyticsReportSchema.parse` walks every row again [Likely]. (b) `timeout: 120_000` on the transaction is above `app.use("*", timeout(60000))` in `app.ts:77`. After 60 s the client gets its error, and the query keeps running for up to 60 s more. The reports are rate limited to 30 per minute per account, so a few accounts can pile up long queries [Guessing: no run at 50,000 FG was measured; the cap test refuses before it reads rows].
   Proposed fix: set the transaction `timeout` to 55,000 so it ends before the request. If a run at 50,000 FG is slow, aggregate the months per FG in SQL (`jsonb_object_agg` of `year-month` to `qty`), so the statement returns one row per FG. Measure a 50,000-FG report once in the test slot before choosing.
   Proposed disposition: accept (a) until a measurement shows a problem; fix (b) in the continuation launch. The export-csv skill shows the same 120,000 value, so the pattern fix belongs to a lesson for the skill.

3. **F3: `sales-analytics.route.ts:15`, `:19-20`: no test or check proves that both report routes carry `limitReports` (S15, API6).**
   Risk: the limiter is off under `NODE_ENV=test` (`rate.limit.ts:110`), so a later edit can drop `limitReports` from one route and no test fails. The export flood of AB5 then has no protection and no alarm.
   Proposed fix: add a small test that reads `sales-analytics.route.ts` with ts-morph (or a text check) and asserts that both `.post("/report/...")` calls name `limitReports`. QA proves the 429 on a dev server (AC18).
   Proposed disposition: accept with the QA black-box case AC18; add the structure test only if the orchestrator wants a machine guard.

4. **F4: test gap list, no code risk.**
   The 429 path (AC18, AB5) and the first-minute rate-limit window are not tested; plan N6 assigns them to the QA position (T20). The 50,000-row success path is not run either (F2). Neither blocks the build.
   Proposed disposition: accept; QA covers AC18.

Checked and accepted by design, not findings:
- `GET /channels` returns code, name, and active flag of every channel to a `forecast:read` holder (design D1, user decision). The table is small master data; the response holds no secret. The inventory channel route keeps its own keys.
- CSV and print use `forecast:read`, not a separate export key (user Q4). The export is capped at 50,000 rows, rate limited, and logged.

### Coverage (owasp.md)
- Idempotency: n/a: the diff posts no stock, money, or document. The two POST routes are reads that write one activity log row each.
- Race conditions: not found: checked that no handler writes business data. The report reads count, rows, and summary in one read-only `RepeatableRead` transaction (`report.service.ts:67-113`), so the three agree. A SELECTED report whose FG changed between the user's click and the request ends as 409 (AB4).
- N+1: not found: hand review (T09 has no statement counter). `list` runs one SQL plus one `issuanceChannel.findMany` for the channel codes. `summary` runs the same two. A report runs the channel lookup, one count, one row SQL, and one summary SQL. No `await` sits inside a loop over rows in the production files. MoM is computed in TypeScript from the grouped rows.
- A01 Access control / API1 / API5 / API7: not found: all five routes start with `requirePerm("forecast:read")` (BSEC001). 401 and 403 tests exist per route, with an `is_system: false` token. No row scope exists (README: all FG, no warehouse or outlet scope), so there is no object to scope. No user URL is fetched (S21 n/a). Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found: the report routes have `bodyLimit` 16 MiB and a 413 test. No CORS, header, env, or debug route changed.
- A03 Supply chain: n/a: no dependency changed, so `bun audit` was not needed.
- A04 Cryptography: n/a: no secret, token, or password handling in the diff.
- A05 Injection: not found: every query is a `Prisma.sql` tagged template (D04). Values go in as bound parameters: `ANY(${slugs}::text[])`, `IN (${Prisma.join(ids)})`, the ILIKE pattern, and the period bounds. The only text pasted into SQL is code constants: the sort direction and the sort expressions come from a fixed map keyed by a `z.enum` (D05). The search pattern escapes `\`, `%`, and `_` (tested). CSV cells starting with `=`, `+`, `-`, `@`, tab, or CR get a quote prefix (S18, tested). The activity log text holds only the tab, the scope, and a column count, no user text (S26, L139 n/a).
- A06 Insecure design / API6: not found: abuse-case walk below. Server computes MoM, totals, and the window. The rate limit exists (F3 for its test).
- A07 Authentication / API2: not found: the routes sit under `/api/app/*`, behind the PASETO `authenticate` and `requireActive` of `app.routes.ts`. Rate limit identity is `account:<sub>` from the verified access token (`rate.limit.ts:62-69`). No credential handling is added.
- A08 Data integrity: not found: the diff has no mutation. Each report writes one activity log row after the service succeeds (S02, S18), and a 400, 403, 409, 413, or 422 writes none (tested).
- A09 Logging and alerting: not found: one activity log row per report, metadata only (test asserts the description holds no FG code). No alerting rule exists (reported, not a finding).
- A10 Exceptional conditions: found: F1 (a large `page` becomes a raw-query 500). Other errors use `ValidationError` 422, `BadRequestError` 400, `ConflictError` 409, and `PayloadTooLargeError` 413. The validation details echo only the caller's own channel codes.
- API3 Object properties: not found: responses are mapped DTOs parsed in the tests with the shared schemas. The strict schemas reject unknown request keys (422 tested). No credential or internal field is returned.
- API4 Resource consumption: found: F2. Checked and fine: `take` max 100 (D10), `search` max 100 characters, `channel_codes` max 100 codes, period max 24 months, `selected_ids` max 50,000, report cap 50,000 rows with the count before the row read (S18), rate limit 30 per minute, GIN trigram indexes on `finish_goods.name` and `.code` for the search, the `[year, month]` index for the window (row comparison). `GET /channels` is unbounded but reads a small master table.
- API9 Inventory: found: the Postman collection has no sales analytics requests yet. Plan task T18 owns `apps/api/docs/postman/` and the module docs, so this is a tracked item, not a defect of this track. No integration route is added.
- API10 Third-party APIs: n/a: no outbound call.

### ✅ Checked, no issue
- Authorization: 5 routes gated with 401 and 403 tests; 0 self-service routes; 0 global lookup read lists.
- SQL and N+1: tagged templates only; sort from a whitelist map; one grouped SQL for the list; no per-row query.
- Input: every body and query goes through `validate`; the controllers read `getValidated`, never `c.req.json()`; no `z.coerce` (the contract uses `zQueryNumber`); body limit on both report routes.
- Fraud and integrity: no write; no client-set owner, price, or status; exports check the permission, count before reading, escape formula cells, and log (S18).
- Data exposure: DTOs only; error messages carry no Prisma text (F1 is the one path where a raw error can surface as a generic 500).
- Configuration: no env var, secret, CORS, or fixture credential added. Test fixtures use `fsa.test@test.local` and the `FSA` prefix.
- Organization scope: no tenant boundary added (S09).

### Abuse-case walk

Only the two report POSTs write anything (an activity log row). The three GET routes are reads.

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /report/csv | ok: no price or actor field; strict body (S10) | ok: read-only, each call logs one row | ok: 403 tested | n/a: no scope; AB4 SELECTED slug outside the tab is 409 | ok: 50,001 rows is 400; ids max 50,000; body over 16 MiB is 413 | n/a | ok: formula cells quoted (S18) |
| POST /report/print | ok: same | ok: same | ok: 403 tested | n/a: same, 409 | ok: same | n/a | n/a: JSON; the web app escapes print HTML |
| GET / | ok: sort whitelist, strict query | n/a | ok: 403 tested | n/a | F1: a huge `page` gives 500 | n/a | n/a |
| GET /summary | ok: strict query, no search or paging keys | n/a | ok: 403 tested | n/a | ok: window max 24 months | n/a | n/a |
| GET /channels | n/a: no input | n/a | ok: 403 tested | n/a | n/a | n/a | n/a |

Abuse cases AB1–AB5 are in the README. Each has a test, except AB5 (QA).
