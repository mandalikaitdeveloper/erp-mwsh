# Security Review — drp-outlet-integration, ERP backend track (T8, T11 ERP part)

Scope: apps/api (`modules/integration/outlet/` schema, service, controller, and route, `modules/integration/integration.routes.ts`, `lib/integration-openapi.ts`, and the tests `src/test/integration/outlet.routes.test.ts` and `src/test/integration/openapi.test.ts`). Also read: the contract commit `98cbbb099` (`packages/shared/src/integration/outlet/outlet.schema.ts`, the scope `integration:outlet:read`, the key `drp:outlet:read`), `docs/integration/README.md`, `docs/integration/openapi.v1.json`, and the docs panel tag scope (reviewed in the frontend evidence file for this branch). Neighbour code read: `middleware/integration-scope.ts`, `modules/integration/outlet-stock/` (route and service), `modules/integration/warehouse/` (service and route), `lib/validator.ts`.
Skill: backend-security-review
Reviewed range: `98cbbb099..1d0490729` (contract `98cbbb099`, T8 `47d3b3ead`, fix `1d0490729`)
Reviewer: Claude Code (claude-sonnet-5-5), building session (self-review; the CODE review gate is another model family and belongs to the coordinator)
Findings: F1 (low), F2 (low), F3 (low), F4 (low), F5 (information), F6 (information), F7 (information). No high or medium finding. F1 and F3 are fixed in `1d0490729`. F2 and F4 are accepted risks. F5 to F7 are accepted.
Remediation: `1d0490729` (`fix(integration): outlet detail code rejects whitespace and control characters`). F1 and F3 (low): `ParamIntegrationOutletSchema` has its own `code` field: 1–50 characters, no whitespace, no control character, no trim. `integrationOutletCode` in `catalog.schema.ts` is unchanged, so the outlet stock route keeps the old rule (out of scope, H06; the orchestrator reports a follow-up). F2 (low): accepted risk, wildcards are documented, same as the other reads. F4 (low): accepted risk, `ILIKE '%x%'` cannot use a btree index and the outlet volume is small. F5 to F7 (information): accepted, no change. Dispositions are by the orchestrator, 2026-11-19.
Re-review: done on head commit `1d0490729` (slot `flamboyan_ol_be_test`, Redis db 9, serial). RED before the fix: `outlet.schema.test.ts` 36 pass, 1 fail (a code with a NUL byte parsed as valid); `outlet.routes.test.ts` 52 pass, 5 fail (`A%00B` gave 500 with `Unhandled Exception`; `%20ITOL-001%20` gave 200; `ITOL%20001`, `A%09B`, `A%0AB` gave 404 instead of 422). GREEN after the fix: `outlet.schema.test.ts` 37 pass, `outlet.routes.test.ts` 57 pass. `bun run --cwd packages/shared gate` exit 0 (0 conventions errors, `tsc` clean, 1531 pass, 0 fail). `bun run --cwd apps/api test src/test/integration/outlet.routes.test.ts src/test/integration/outlet-stock.routes.test.ts src/test/integration/openapi.test.ts` exit 0, 92 pass, 0 fail across 3 files. `bun run --cwd apps/api integration:openapi` exit 0, `docs/integration/openapi.v1.json` unchanged. `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0 (0 conventions errors, 1 existing warning R007 in `forecast/settings/settings.service.ts:171`, 31 arch tests pass, `tsc --noEmit` clean). `bun run --cwd apps/web typecheck:heap` exit 0. `bun run check:security -- --base 98cbbb099 --head HEAD` exit 0: `PASS (14 changed files, 1 security scope(s))`. `bun audit` not run: the change adds no dependency. The full API suite is not run here.
Status: PASS

## Findings

### F1 — low — a NUL byte in the detail `code` gives a 500 (S22, E04, API4)

Status: fixed at `1d0490729`. The text below is the finding as first reported. The route now gives 422 (`outlet.routes.test.ts:326–330`).

Evidence: a probe request (scratch test under `/tmp/erp-outlet/probe/`, not committed) sent `GET /api/integration/v1/outlets/A%00B` with a valid `integration:outlet:read` key. The answer was 500 `INTERNAL_SERVER_ERROR` and the log line `Unhandled Exception`. `integrationOutletCode` is `z.string().trim().min(1).max(50)` and does not reject control characters, so the value reaches Prisma, and PostgreSQL refuses a NUL byte in a text value. The same request on the list with `search=a%00b` gives 400 `INVALID_INPUT` from the global query sanitizer, so the list is safe. The outlet stock route uses the same field and the same path style, so it likely has the same condition [Kemungkinan Besar, not probed].
Impact: a caller with the scope can make the server log an unhandled exception at will. The body is generic and leaks no internal text. No data is read or changed. The per-client rate limit still applies. The DRP side blocks control characters before the ERP call (AB4), so only a direct ERP client can send it.
Proposed fix: ARC adds a control-character check to `integrationOutletCode` in `packages/shared/src/integration/catalog/catalog.schema.ts` (for example `.regex(/^[^\u0000-\u001f\u007f]+$/, "... tidak boleh berisi karakter kontrol")`), with a schema test. Add one route test for `/outlets/A%00B` that expects 422 `VALIDATION_ERROR`, and one for the stock route. The schema change also changes the stock route, so check its tests. This launch must not change `packages/shared`.

### F2 — low — `%` and `_` in `search` act as LIKE wildcards (S22)

Evidence: the service uses Prisma `contains` with `mode: "insensitive"` on `name` and `code`. Prisma does not escape `%` and `_`. The ERP application outlet list and the warehouse integration page behave the same way. A test with `'; DROP TABLE outlets; --` returns 200 with an empty result, and the table keeps its 5 test rows.
Impact: a caller can widen its own match. It reads nothing outside the scope and the live-row condition. The text is a bound parameter.
Proposed fix: none. The sentence "Karakter `%` dan `_` berfungsi sebagai wildcard" is already in the Outlet section of `docs/integration/README.md`, and the `search` description in `integration-openapi.ts` has it.

### F3 — low — the detail `code` is trimmed, so " ITOL-001 " finds ITOL-001 (BR9 wording)

Evidence: `bun -e` with `ParamIntegrationOutletSchema.safeParse({ code: " ITOL-001 " })` returns `{ code: "ITOL-001" }`. `validate` in `lib/validator.ts` returns `result.data`, so the controller gets the trimmed value [Pasti from code; no route test sends a padded code that exists]. BR9 and the README say the code match is exact. The README sentence says the case is exact. It does not mention the trim. The DRP schema rejects whitespace, so only a direct client sees this.
Impact: none on access. The answer is for the same live outlet, behind the same scope. The behavior differs from the word "exact" in BR9 for padded input.
Proposed fix: ARC decides. Option 1: add one sentence to the README: "ERP membuang spasi di awal dan akhir `code`." Option 2: replace `.trim()` with a whitespace check in `integrationOutletCode`, together with F1. The shared field is also used by the outlet stock path and by stock documents, so option 2 needs a check of those tests.

### F4 — low — no index serves the `name` or `code` search (S22)

Evidence: `contains` with `insensitive` mode runs `ILIKE '%text%'`. The model has btree indexes on `name` and a unique index on `code`. Neither serves a leading-wildcard search.
Impact: a search scans the live outlet rows. The table is small (one row per outlet), so the cost is low today. The ERP application list has the same condition.
Proposed fix: none now. Add a GIN trigram index in a separate migration if the outlet count grows. The plan has no Prisma change, so this launch does not touch it.

### F5 — information — outlet reads expose warehouse slug and name under the outlet scope

Each supplier holds `slug`, `name`, and `priority`. A client with `integration:outlet:read` and without `integration:warehouse:read` can read these warehouse fields. It cannot read warehouse address, type, or coordinates. This is rule BR10 and the contract, so it is a decision, not a defect. The label "Outlet (baca)" already says "beserta gudang yang menyuplai". The detail also shows the outlet `phone`, `address`, and coordinates to this scope. The catalog scope already shows them through `GET /catalog/outlets`.

### F6 — information — "no per-outlet query" is a hand review, not a measured count

ERP has no statement-count helper (T09, owasp.md N+1 row). The page uses one `findMany` with a nested `select` on `supplies`, with `where`, `orderBy`, and `take: 100`. The detail uses one `findFirst` with the same nested `select`. Prisma loads a nested relation in a fixed number of statements, never one per outlet. The tests assert the result shape (order, live-only, cap at 100). They do not count statements.

### F7 — information — the supplier cap is per outlet, so a page body is bounded by `take` times 100

A page of 500 outlets with 100 suppliers each holds 50 000 supplier objects. Each object has a slug, a name, and a priority, so the body can reach several MB (not measured). The DRP client caps the list body at 4 MiB and maps a larger body to 502 (AB6 and plan N5). This matches the design. The ERP response has no byte bound. The per-client rate limit still applies.

## Remediation

| Finding | Disposition | Action |
|---|---|---|
| F1 low | Fixed in `1d0490729` | `ParamIntegrationOutletSchema` rejects control characters: `/outlets/A%00B` gives 422. The outlet stock route keeps `integrationOutletCode` (out of scope, H06): follow-up for the orchestrator |
| F2 low | Accepted risk | The wildcard sentence is already documented. Same as the other reads |
| F3 low | Fixed in `1d0490729` | The detail code is not trimmed and rejects whitespace: `/outlets/%20ITOL-001%20` gives 422 |
| F4 low | Accepted risk | `ILIKE '%x%'` cannot use a btree index. The outlet volume is small. No index change in this branch |
| F5 information | Accepted | Matches BR10: suppliers are listed by design |
| F6 information | Accepted | Hand review of the statement count stands |
| F7 information | Accepted | DRP caps the body; ERP bounds rows, not bytes |

No finding is blocking. Status is PASS.

## Review of the requested areas

1. Scope and authorization (S01, S05): both routes use `requireScope("integration:outlet:read")` before `validate`, behind the same `authenticateIntegration` and per-client rate limit mount as the other integration routes. Tests: no key and an unknown key give 401 `INTEGRATION_UNAUTHORIZED` on both paths. A key with only `integration:catalog:read` gives 403 `INTEGRATION_FORBIDDEN_SCOPE` on both paths (AC6, AB5). A key with only `integration:outlet-stock:read` gives 403 on both paths. A wrong-scope key with `take=9999` gives 403, so scope is checked before validation. A key with only `integration:outlet:read` gets 403 on `GET /outlets/:code/stock`, so the new scope does not open the stock read. The stock tests keep their assertions and pass. Access is by scope, not by tenant (S09 n/a).
2. Untrusted input (S22): `QueryIntegrationOutletPageSchema` is a strict object. 16 invalid queries give 422 `VALIDATION_ERROR`: `take` 501, 0, text; `page` 0, -1, 1.5; `trash`, `cursor`, `updated_since`, an unknown key; a bad `type`, `sortBy` (`created_at`, `slug`), `sortOrder`; a `search` over 100 characters; and an offset above int32. The detail param is 1–50 characters with no whitespace and no control character, and no trim (fixed at `1d0490729`): 51 characters, a blank code, a padded code, and a NUL byte give 422 before any query. F1 and F3 record the control-character and trim edges as they were before the fix. The sort key goes through a code-side map. No raw SQL, no `$queryRawUnsafe`, no string interpolation.
3. Data projection (S04, API3): the page select has `slug`, `code`, `name`, `type`, `phone`, `updated_at`, and the nested supplier `priority` with warehouse `slug` and `name`. The detail select adds `address`, `latitude`, `longitude`, and `created_at`. No `id`, `updated_by`, `deleted_at`, `outlet_id`, or `warehouse_id` is selected. Tests: the exact key list of a list row, a regex check of the list and detail bodies at any depth, a check that the seeded `updated_by` value is not in either body, and a strict parse with the shared response schemas. The mapper writes explicit objects and turns `Decimal` into numbers.
4. Soft delete (D10): the page `where` starts with `deleted_at: null`, and the detail uses `where: { code, deleted_at: null }`. Suppliers use `where: { warehouse: { deleted_at: null } }`. Tests: a deleted outlet is absent from items and total (AC8); a deleted code and a wrong-case code both give 404 `NOT_FOUND` with "Outlet tidak ditemukan" (AC17); a deleted warehouse is absent from the suppliers (AC18).
5. Latency and rate bounds (S22, API4, D10): `take` is at most 500 and the offset is at most 2147483647 (schema). The count runs first and the row read is skipped when `skip >= total` (test: page 50 returns empty items with total 4). Suppliers are capped by `take: 100` in the query (AB6 test with 101 suppliers). The response is capped by row count, not by bytes (F7). The per-client integration rate limit still applies.
6. Repeatable-read consistency (D10, N3): `page` runs `count` and `findMany` in one `prisma.$transaction` with `RepeatableRead` and one `where` value. A test replaces `$transaction` for one call and asserts the isolation level and a single transaction. No write happens in the transaction.
7. Order (BR6, BR10): the page order is the sort key, then `slug` ascending. Tests: sort by `code` asc and desc; equal `updated_at` rows come out by `slug` in both directions and the same on four loads; pages walk the list with no gap and no duplicate. Suppliers come out by `priority`, warehouse `name`, then warehouse `slug` (Zeta, Alfa, Beta).
8. Errors (E01–E05): the detail throws `NotFoundError`, and only `errorHandler` renders it. The 404 text does not say whether the code is unknown or deleted. F1 recorded the one 500 path; it is fixed at `1d0490729` and now gives 422.
9. Inventory (S24, API9): both paths are in the generated `openapi.v1.json` with the scope in the description and the tag `outlet`. The OpenAPI test checks parameters, response statuses, the strict component schemas, the supplier cap, and the absence of `id`, `updated_by`, and `deleted_at`. The README has an "Outlet" section.
10. Web docs tag (FS01 n/a for authority): `outlet` maps to `integration:outlet:read` in the docs panel (UX hint only; the backend scope check decides). The panel test file lists the two new endpoints and has two new cases for the tag.
11. Writes: the routes write nothing in the ERP tables. The only side effect is the existing integration usage update of the auth middleware.

## Business rule coverage (ERP part, module docs BR and AC)

| Rule | Test in `outlet.routes.test.ts` |
|---|---|
| BR3, AC6, AB5 | "auth and scope": 401 (no key, unknown key), 403 (catalog-only, stock-only), scope before validation |
| BR4, AC8 | "a soft-deleted outlet is absent from items and total" |
| BR5, AC9, AC10 | "search matches the name and the code", "type is an exact filter and combines with search" |
| BR6, AC11 | "sort by code", "equal updated_at keeps the same order on every load", "pages walk the list" |
| BR9, AC17 | "a soft-deleted code is 404", "the code is case-sensitive" |
| BR10, AC18 | "suppliers: live warehouses only, priority then name then slug", detail supplier order |
| BR11, AC19 | list suppliers data and "an outlet without suppliers has an empty list" |
| AB6 | "suppliers are capped at 100" on the page and on the detail |
| Wire omission | "no id, updated_by, or deleted_at" on the page and on the detail; 422 for `sortBy=created_at` and `take=501` |

No ERP rule is without a test. The DRP rows (AC2, AC4, AC12, AC14, AB1 to AB4) belong to the DRP track.

## Abuse-case walk (both routes are read-only)

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| GET /outlets | n/a, no state change | ok, idempotent read, one snapshot | ok, 401 and 403 tests | ok, global master data for a key with the scope (S09 n/a) | ok, `take` 1–500 and offset bound, 422 tests | n/a | n/a |
| GET /outlets/:code | n/a | ok | ok, 401 and 403 tests | ok, unknown, deleted, and wrong-case code give the same 404 | ok after fix: F1 and F3 were low, fixed at `1d0490729`; NUL, whitespace, and control characters give 422 (`outlet.routes.test.ts:326–330`) | n/a | n/a |

## Coverage (owasp.md)

- Idempotency: n/a, both routes are read-only.
- Race conditions: not found. One RepeatableRead snapshot for count and rows. A row deleted between two page requests moves the next page, which is normal offset paging for a list view.
- N+1: not found. Two statements for the page (count and rows with a nested supplier select). One query with a nested select for the detail. No loop over rows. Hand review (F6).
- A01 Access control / API1 / API5 / API7: not found. Scope check on both routes with 401 and 403 tests. Scope is checked before validation. The new scope does not open the stock read. No outbound request. Tenant isolation: n/a (S09). F5 records the warehouse fields under the outlet scope.
- A02 Misconfiguration / API8: not found. No new env variable, no CORS change, no new body, no debug route.
- A03 Supply chain: not found. No dependency change, so `bun audit` was not run.
- A04 Cryptography: n/a. No secret, token, or key handling changed.
- A05 Injection: not found. No raw SQL. `search` is a bound `contains` parameter. `sortBy` goes through an enum and a code-side map. F2 notes the LIKE wildcards.
- A06 Insecure design / API6: not found. Read-only. The per-client rate limit applies. The abuse-case walk is above.
- A07 Authentication / API2: not found. The existing integration key authentication is unchanged. No new credential type.
- A08 Data integrity: n/a. No write, no posted record, no history table touched.
- A09 Logging and alerting: not found. No new log line. The request logger writes the path; before the fix (F1), a control character in the path reached the log of the unhandled exception. Fixed at `1d0490729`: the request now gives 422 before any query. Alerting has no rule (existing gap).
- A10 Exceptional conditions: ok after fix. F1 (low) was found: a NUL byte in the code gave an unhandled exception and a generic 500. Fixed at `1d0490729`: it gives 422 `VALIDATION_ERROR` (`outlet.routes.test.ts:326–330`). `NotFoundError` goes through `errorHandler` without internal text.
- API3 Object properties: not found. Explicit `select`, explicit mapper, strict response schemas, and tests for no `id`, `updated_by`, or `deleted_at`.
- API4 Resource consumption: found, low (F4, F7). `take`, offset, and supplier counts are bounded. The `name` and `code` search has no index, and the response has no byte bound.
- API9 Inventory: not found. Both paths are in `openapi.v1.json` and the README.
- API10 Third-party APIs: n/a. The change adds no outbound call.
