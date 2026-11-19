# Security Review — erp-finished-goods-list-parity, ERP backend track (T4, T6)

Scope: apps/api (`modules/integration/catalog/fg/` service, controller, and route, `lib/integration-openapi.ts`, and the tests `src/test/integration/catalog-fg-page.routes.test.ts` and `src/test/integration/openapi.test.ts`). Docs read with it: `docs/integration/README.md` and `docs/integration/openapi.v1.json`. Neighbour code read: `middleware/integration-scope.ts`, `lib/integration-catalog.ts`, `lib/validator.ts`, `packages/shared/src/integration/catalog/fg/fg.schema.ts` (locked contract, not edited).
Skill: backend-security-review
Reviewed range: `20cd00f46..03bf46caf` (T4 `03bf46caf`)
Reviewer: Claude Code (claude-sonnet-5-5), building session (self-review; the CODE review gate is another model family and belongs to the coordinator)
Findings: F1 (low, accepted), F2 (low, accepted), F3 (information, accepted). No high or medium finding.
Remediation: none needed in code. F1 and F2 are documented in `docs/integration/README.md` and the OpenAPI text.
Re-review: on commit `03bf46caf`. `bun run --cwd apps/api test src/test/integration/catalog.routes.test.ts src/test/inventory/fg/fg.filters.test.ts src/test/integration/catalog-fg-page.routes.test.ts src/test/integration/openapi.test.ts` gave 92 pass, 0 fail across 4 files (isolated slot `flamboyan_fg_contract_test`, Redis db 1, serial). The same files before the production change: 46 fail, 5 pass in the new route file (RED). `bun run --cwd apps/api integration:openapi` exit 0, and the committed `openapi.v1.json` matches the generator (test in `openapi.test.ts`). `bun run --cwd apps/api typecheck` was started once and had not finished when this evidence was written, so no typecheck result is claimed. `check:conventions` and the full gate belong to the coordinator and are not claimed. No new finding.
Status: PASS

## Findings

### F1 — low, accepted — `%` and `_` in `search` act as LIKE wildcards (S22)

Evidence: the page read reuses `catalogFilterWhere`, which uses Prisma `contains` with `mode: "insensitive"`. Prisma does not escape `%` and `_`. Test "% and _ act as LIKE wildcards" shows `search=%` matches every live row. The ERP application list (`ILIKE '%<text>%'`) and the cursor feed behave the same way, and `docs/integration/README.md` already states it for the cursor feed.
Impact: a caller can widen its own match. It reads nothing outside the scope and the live-row condition. The search text is a bound parameter, so it is data, not SQL (tests with `'; DROP TABLE finish_goods; --` and a trailing backslash return 200 and an empty result, and the table row count stays 5).
Disposition: accepted. Parity with the ERP list is the plan requirement. The OpenAPI `search` text and the README say it.

### F2 — low, accepted — `filter-options` has no query schema, so unknown query params are ignored

Evidence: the locked shared contract has a response schema for the options read and no query schema. The route has no `validate("query", …)` for it. The global sanitizer still answers 400 for a value over 2000 characters or a null byte. The OpenAPI document says "Endpoint ini tidak punya query param".
Impact: none. The handler reads no input, so an extra param cannot change the result or the query.
Disposition: accepted. A strict empty schema would need a shared contract change, which this track must not make.

### F3 — information, accepted — one extra integration request per list view

The DRP list now makes one page read and, separately, one options read. Both pass through the existing integration rate limiter, so a client that exceeds its limit gets 429 as before.

## Remediation

None. No code change is open.

## Review of the requested areas

1. Scope and authorization (S01, S05): both routes use `requireScope("integration:catalog:read")` before `validate`, behind the same integration auth mount as the cursor feed. Tests: no key gives 401 `INTEGRATION_UNAUTHORIZED`; a key with only `integration:purchase-order:local:read` gives 403 `INTEGRATION_FORBIDDEN_SCOPE` on both paths; a wrong-scope key with an invalid query (`take=9999`) gives 403, so scope is checked before validation and a caller learns nothing about the query rules. No new permission key, no new scope.
2. Untrusted input (S22): the locked `QueryIntegrationFGPageSchema` is a strict object. 26 invalid queries return 422 `VALIDATION_ERROR`: page and take bounds and types, size bounds (0, negative, fraction, text, over int32), bad status and gender (including lower case), an empty or over-long `category_slug`, an over-long `search`, `cursor`, `trash`, `updated_since`, `codes`, an unknown key, and two offsets that pass the int32 bound per field but not together. A null byte gives 400 `INVALID_INPUT` from the global sanitizer. The filters are Prisma where inputs (bound parameters). No raw SQL, no string interpolation, no `$queryRawUnsafe`.
3. Data projection (S04, API3): the page select is a separate `FG_PAGE_SELECT` with `slug`, `code`, `name`, `gender`, `status`, `is_others`, and the names of size, category, and unit. It does not read `description`, `id`, `updated_by`, timestamps, forecast data, or paired RM data. The mapper writes an explicit object and sets `deleted_at: null`. A test compares one row to an exact object, and the response passes the strict `ResponseIntegrationFGPageSchema`. The options read selects only `slug`, `name`, and `size`.
4. Credentials and secrets: the change adds no env variable, no key, no token, and no log line. The tests build keys through the existing fixture and print none. This evidence holds no credential.
5. Latency and rate bounds (S22, API4): `take` is at most 500 and the offset is at most 2147483647 (schema). The count runs first, and the row read is skipped when `skip >= total`, so an out-of-range page never runs a large OFFSET (tests: page 50 and page 2147483647 with take 1 return empty items and the matching total). The options read is two selects with `take: 500` each. Response size tests with worst-case escaped text (control characters, 6 bytes each, and quotes): 500 page rows stay under 2 MiB, and 500 categories with 500 sizes stay under 1 MiB (the tests insert 505 of each and assert exactly 500 returned). The per-client integration rate limit still applies.
6. Repeatable-read consistency (D10): `page` runs `count` and `findMany` inside one `prisma.$transaction` with `isolationLevel: RepeatableRead`, and both use the same `where` value. A test replaces `$transaction` for one call and asserts the isolation level and a single transaction. No write happens in the transaction.
7. Soft-delete condition (D10): the where value always starts with `deleted_at: null`, so a deleted match is absent from `items` and from `total`. Tests: a deleted row that matches category and search gives total 0, and the category list has 3 rows, not 4, with the deleted slug absent.
8. Integration key and legacy compatibility (H06): `GET /catalog/finished-goods` keeps its handler, schema, `FG_SELECT` shape, order, full and incremental modes, and tombstones. `catalog.routes.test.ts` passes unchanged (full walk, mid-run delete and update, ties, replay window, watermark, purge, 422 cases). New tests also check the cursor envelope keys (`items`, `next_cursor`, `server_time`, no `total`), the `description` field, the tombstone, the incremental order, and that `?page=2` and `?size=1` stay 422 on the cursor path. The OpenAPI test keeps the cursor operation's parameters and responses, and the path list now holds the two new paths next to the old ones.
9. Writes: the routes write nothing in the ERP tables. The only side effect is the existing integration usage update of the auth middleware.

## Abuse-case walk (both routes are read-only)

1. Different owner, actor, or status from the client: n/a. No state changes. Filters narrow the result and never widen it past live rows.
2. The same request twice or in parallel: idempotent reads. The snapshot makes count and rows agree inside one request.
3. Low-privilege caller: 401 without a key, 403 without the scope (tests).
4. Another account's scope: the catalog is global master data for any client with the scope, as for the cursor feed (S01 global lookup, not tenant data).
5. Negative or huge input: covered by the 422 table and the int32 offset test.
6. A posted record: n/a.
7. CSV formula or file: n/a.

## Coverage (owasp.md)

- Idempotency: n/a, read-only.
- Race conditions: not found. One RepeatableRead snapshot for count and rows. A row deleted between two page requests moves the next page, which is normal offset paging and is documented as a list view, not a sync.
- N+1: not found. Two statements per page request (count and rows with relation selects through Prisma joins), and two statements for options. No loop over rows.
- A01 Access control / API1 / API5: scope check on both routes. Found none.
- A02 Misconfiguration / API8: no new config.
- A03 Supply chain: no dependency change.
- A05 Injection: not found. No raw SQL. Search is a bound `contains` parameter.
- A07 Authentication / API2: the existing integration key auth is unchanged.
- A09 Logging: no new log line, no query text logged by the change.
- API3 Object properties: explicit projection, strict contract, no `description`.
- API4 Resource consumption: bounded `take`, bounded offset, skipped row read past the total, capped options.
- API9 Inventory: both paths are in the generated `openapi.v1.json` with the scope in the description. The old paths stay.
- Not run here: `check:conventions`, `check:arch`, the full API suite, `check:security`, `bun audit`. The coordinator owns the final gates.
