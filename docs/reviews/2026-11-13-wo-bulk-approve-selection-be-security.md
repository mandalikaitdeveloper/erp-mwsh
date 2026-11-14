# Security Review — wo-bulk-approve-selection, be track (RM category filter, addendum A1)

Scope: apps/api (forecast/rm read paths: `internal/rm-planning.scope.shared.ts`, `internal/rm-forecast.read.shared.ts`, route tests) and packages/shared (`forecast/rm/rm-planning.schema.ts`, `forecast/rm/rm-forecast.schema.ts`)
Skill: backend-security-review
Reviewed range: e66e8220..e71306fb (T11 contract `5ffbf79c`, T12 `cfa702bc`, T13 `e71306fb`)
Reviewer: Claude Code (claude-opus-5-5), building session
Findings: none
Remediation: none needed
Re-review: `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` before this file: 0 findings, 1 evidence error (this file missing). After this file (commit with the evidence): `security-quality: PASS (32 changed files, 1 security scope(s))`.
Status: PASS

## Routes reviewed

`apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts`: 24 registrations, each with `requirePerm` or
`requireAnyPerm` (25 guard calls). No route changed. The five row endpoints that read `category_slugs`:

| Route | Guard | Validation | 401/403 test |
|---|---|---|---|
| `GET /` | `requirePerm("forecast:rm:read")` | `validate("query", QueryForecastRmSchema, 400)` | existing |
| `GET /export` | `requirePerm("forecast:rm:read")` (`:227`) | `validate("query", ..., 400)` | added in T13 |
| `GET /planning/report` | `requirePerm("forecast:rm:read")` (`:219-224`) | `validate("query", ..., 400)` | existing |
| `POST /report/csv` | `requirePerm("forecast:rm:read")`, `bodyLimit` (`:57`) | `validate("json", RequestForecastRmReportSchema)` (422) | added in T13 |
| `POST /report/print` | `requirePerm("forecast:rm:read")`, `bodyLimit` (`:56`) | `validate("json", RequestForecastRmReportSchema)` (422) | added in T13 |

## Checklist

- 0 Business rules: BR1 (AC1 test), BR2 (`total` 2 in AC1 test), BR3 (unknown slug test), BR4 (schema tests, route 400/422
  tests), BR6 (four Others path tests), AB1 (injection test), AB2 (51-slug schema and route tests). BR5 is UI (T15, T16).
- 1 Authorization: no new route; all five row endpoints keep `forecast:rm:read`; T13 adds 401 and 403 (`is_system: false`) for
  `GET /export` and both report POSTs. No owner-scoped data. No actor field in the change.
- 2 SQL: one fragment `rmCategorySql` (`rm-planning.scope.shared.ts`) binds the slug list as one array
  (`slug = ANY(${[...slugs]}::text[])`) inside `Prisma.sql`; no `Prisma.raw`, no `$queryRawUnsafe`, no string building
  (D04). The Prisma paths use `raw_mat_category: { slug: { in } }` (bound). No new sort key. No loop with `await`.
- 3 Input: `category_slugs` is a string with `.max(12850)` and a `.refine` of 1–50 slugs, each 1–255 characters, no
  duplicate (H02). It reuses one schema in the URL and the report body. No `z.coerce`.
- 4 Data exposure: the response shape does not change. A filter cannot reveal a hidden RM: it only narrows the rows the
  same permission already reads.
- 5 Configuration: no env, CORS, header, or dependency change.
- 6 Jobs: none.
- 7 Organization scope: no boundary added or claimed.
- 8 Fraud and integrity: read-only change; no stock, money, or status write. Bulk writes still take explicit `rm_slugs`.
- 9 Identity, outbound, cost: no outbound call. The subquery reads `raw_mat_categories` by unique `slug` and joins on the
  indexed `raw_mat_categories_id` (`schema.prisma:880`); the list stays capped at 50 and inside the existing paged query (S22).

## Coverage (owasp.md)

- Idempotency: n/a — read-only query field; no POST that posts stock, money, or a document changed.
- Race conditions: n/a — no write path changed.
- N+1: not found — checked the scope SQL, the two Others raw SQL paths, and the Prisma paths: one subquery or relation
  filter inside the existing single statement; no per-row query.
- A01 Access control / API1 / API5 / API7: not found — five row endpoints keep `requirePerm("forecast:rm:read")`; 401/403
  tests now cover all five; no object-level change.
- A02 Misconfiguration / API8: not found — no config, CORS, or header change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no secret, token, or hash touched.
- A05 Injection: not found — bound array in a tagged template; injection string test returns no row (AB1).
- A06 Insecure design / API6: not found — the filter narrows reads only; bulk writes keep explicit slugs.
- A07 Authentication / API2: n/a — no auth change.
- A08 Data integrity: n/a — no write.
- A09 Logging and alerting: n/a — no mutation, so no activity log; no user value logged.
- A10 Exceptional conditions: not found — malformed input is 400 (GET) or 422 (POST) from `validate`; an unknown slug is an
  empty result, not an error.
- API3 Object properties: not found — response DTO unchanged.
- API4 Resource consumption: not found — 50-slug and 12,850-character caps; existing `take` max 500 and 50,000-row report cap.
- API9 Inventory: n/a — no new endpoint.
- API10 Third-party APIs: n/a — none.

## Abuse-case walk

No mutating endpoint changed. The row endpoints are reads:

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| GET /, /export, /planning/report; POST /report/csv, /report/print | ok: filter narrows only | n/a: read | ok: 403 tests | n/a: global data | ok: 51 slugs → 400/422 | n/a | ok: CSV cells already escaped (existing writer); slugs never reach a cell |
