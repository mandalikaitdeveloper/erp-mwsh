# Security Review — drp-warehouse-integration, ERP backend track (T7, T11 ERP part)

Scope: apps/api (`modules/integration/warehouse/` schema, service, controller, and route, `modules/integration/integration.routes.ts`, `lib/integration-openapi.ts`, and the tests `src/test/integration/warehouse.routes.test.ts` and `src/test/integration/openapi.test.ts`). Also read: the contract commit `435e66ca6` (`packages/shared/src/integration/scope.ts`, `integration/warehouse/warehouse.schema.ts`, the `drp:warehouse:read` key in `rbac/`), `docs/integration/README.md`, `docs/integration/openapi.v1.json`, and the docs panel tag scope (reviewed in the frontend evidence file `2026-11-19-drp-warehouse-integration-fe-security.md`). Neighbour code read: `middleware/integration-scope.ts`, `modules/integration/catalog/fg/fg.service.ts`, `modules/application/warehouse/warehouse.service.ts`.
Skill: backend-security-review
Reviewed range: `79c87c4f7..04ab6dc71` (contract `435e66ca6`, T7 `04ab6dc71`)
Reviewer: Claude Code (claude-sonnet-5-5), building session (self-review; the CODE review gate is another model family and belongs to the coordinator)
Findings: F1 (low), F2 (low), F3 (low), F4 (information), F5 (information), F6 (information). No high or medium finding. Dispositions are in Remediation.
Remediation: dispositions of the orchestrator, applied in the continuation launch. F1 (low) accepted and fixed: the sentence "Karakter `%` dan `_` berfungsi sebagai wildcard, sama seperti pada daftar finished goods" is in the Gudang section of `docs/integration/README.md` and in the `search` description of `integration-openapi.ts`; `openapi.v1.json` is regenerated (commit `051245873`). F2 (low) accepted risk, no code change: ERP admins set `address`; DRP caps the body and returns 502 without a crash. F3 (low) deferred: the table is small; no index change in this branch. F4 to F6 (information): no change. F4 matches BR10, so the detail lists supplied outlets by design.
Re-review: after the fixes. `bun run --cwd apps/api integration:openapi` exit 0 and `bun run --cwd apps/api test src/test/integration/openapi.test.ts` gave 16 pass, 0 fail (the committed `openapi.v1.json` matches the generator). Final track checks on the continuation commits, all exit 0: `bun run --cwd apps/api test src/test/integration/warehouse.routes.test.ts src/test/integration/openapi.test.ts` 58 pass, 0 fail; `bun run --cwd apps/api gate` 0 conventions errors, 1 existing warning R007, 31 arch tests pass, `tsc --noEmit` clean; `bun run check:security -- --base 79c87c4f7 --head HEAD` printed `security-quality: PASS (33 changed files, 2 security scope(s))`. Details are under "Continuation checks" below. State of the checks on commit `04ab6dc71` before the fixes: `bun run --cwd apps/api test src/test/integration/warehouse.routes.test.ts src/test/integration/openapi.test.ts` gave 58 pass, 0 fail across 2 files (slot `flamboyan_wh_be_test`, Redis db 9, serial). The new route file alone failed before the production code existed (module not found, 0 pass, 1 fail, 1 error: RED) and gave 42 pass after it. `bun run --cwd apps/api integration:openapi` exit 0, and the committed `openapi.v1.json` matches the generator (test in `openapi.test.ts`). `bun run --cwd apps/api typecheck:heap`, `bun run --cwd apps/web typecheck:heap`, and `bun run --cwd apps/api gate` exit 0 (0 conventions errors, 1 existing warning R007 in `forecast/settings/settings.service.ts:171`, 31 arch tests pass). `bun run check:security -- --base 79c87c4f7 --head HEAD` run before this file was committed: 0 BSEC findings and one evidence error (this file did not exist yet). The coordinator reruns the scan after this commit. `bun audit` not run: the change adds no dependency. The full API suite is not run here.
Status: PASS

## Findings

### F1 — low — `%` and `_` in `search` act as LIKE wildcards (S22)

Evidence: the service uses Prisma `contains` with `mode: "insensitive"`. Prisma does not escape `%` and `_`. The ERP application warehouse list and the finished goods page read behave the same way.
Impact: a caller can widen its own match. It reads nothing outside the scope and the live-row condition. The text is a bound parameter. A test with `'; DROP TABLE warehouses; --` returns 200 with an empty result, and the table keeps its 4 test rows.
Proposed fix: add one sentence to the `search` text in `docs/integration/README.md` and in `integration-openapi.ts`: "Karakter % dan _ berlaku sebagai wildcard, sama seperti daftar gudang di ERP." The finished goods text already says it. No code change.

### F2 — low — `address` has no length cap, so a page body has no size bound (S22, API4)

Evidence: `Warehouse.address` is an unbounded text column. The ERP write schema (`packages/shared/src/warehouse/warehouse.schema.ts:28`) and `ResponseIntegrationWarehousePageRowSchema` (`address: z.string().nullable()`) set no maximum. `name` is at most 100 characters. A page of 500 rows with long addresses has no size bound. I did not write a worst-case size test, because the column has no limit to test against.
Impact: the data comes from ERP admins, not from the caller, so this is a resource risk and not an attack path. The DRP client caps the list body at 2 MiB and maps an oversized body to 502, so the DRP list can fail while the data is valid.
Proposed fix: ARC decides. Option 1: read `max(length(address))` in production data, then add `.max(N)` to the ERP write schema and the integration response schema, with a worst-case size test (500 rows under 2 MiB). Option 2: accept and rely on the DRP cap. This launch must not change `packages/shared`, so it makes no change.

### F3 — low — no index serves the `name` search (S22)

Evidence: migration `20260715044510_remove_account_deleted_at` drops `warehouses_name_trgm`, and no later migration restores it. `contains` with `insensitive` mode runs `ILIKE '%text%'` and cannot use the btree `warehouses_name_idx`.
Impact: a search scans the live warehouse rows. The table is small (one row per physical warehouse), so the cost is low today. The ERP application list has the same condition.
Proposed fix: none now. Add a GIN trigram index in a separate migration if the warehouse count grows. The plan has no Prisma change, so this launch does not touch it.

### F4 — information — the detail exposes outlet identity under the warehouse scope

The detail lists `slug`, `code`, `name`, `type`, and `priority` of supplied outlets. A client with `integration:warehouse:read` and without `integration:catalog:read` can read these outlet fields. This is rule BR10 of the module docs, so the exposure is a decision, not a defect. The response holds no phone, address, coordinates, `id`, or `updated_by` of an outlet. An admin should know that the scope shows outlet names and codes. The label "Gudang (baca)" already says "beserta outlet yang disuplai".

### F5 — information — outlet order has a tie-break that the plan does not name

The service orders outlets by `name`, then by outlet `slug`. Plan note N4 says "sorted by name". The tie-break makes equal names stable between calls. It does not change any rule. No action.

### F6 — information — "no per-outlet query" is a hand review, not a measured count

ERP has no statement-count helper (T09, owasp.md N+1 row). The detail uses one `findFirst` with a nested `select` and `take: 500` on the relation. Prisma loads a nested relation in a fixed number of statements, never one per outlet. A test asserts the result shape (2 outlets, sorted, deleted outlet absent). It does not count statements.

## Remediation

| Finding | Disposition | Action |
|---|---|---|
| F1 low | Accepted, fixed | Wildcard sentence in `docs/integration/README.md` and `integration-openapi.ts`; `openapi.v1.json` regenerated (`051245873`) |
| F2 low | Accepted risk | No code change. ERP admins set `address`. DRP caps the body and returns 502 without a crash |
| F3 low | Deferred | No index change in this branch. The table is small |
| F4 information | No change | Matches BR10: the detail lists supplied outlets by design |
| F5 information | No change | Tie-break by slug keeps equal names stable |
| F6 information | No change | Hand review of the statement count stands |

No finding is open. Status is PASS.

## Continuation checks

| Command | Result |
|---|---|
| `bun run --cwd apps/web test:logic src/test/integration-client` | 9 files, 61 tests pass |
| `bun run --cwd apps/web test:ui src/test/integration-client` | 7 files, 32 tests pass |
| `bun run --cwd apps/web typecheck:heap` | exit 0 |
| `bun run --cwd apps/api test src/test/integration/warehouse.routes.test.ts src/test/integration/openapi.test.ts` | 58 pass, 0 fail |
| `bun run --cwd apps/api gate` | exit 0 (0 errors, 1 existing warning R007) |
| `bun run check:security -- --base 79c87c4f7 --head HEAD` | `security-quality: PASS (33 changed files, 2 security scope(s))` |

The first scan of this launch failed with `Evidence is missing frontend-security-review`. The `Scope:` line of this file named a `apps/web` path, so the scan expected the frontend skill in this file. The line now points to the frontend evidence file instead. The rerun passed.

## Review of the requested areas

1. Scope and authorization (S01, S05): both routes use `requireScope("integration:warehouse:read")` before `validate`, behind the same `authenticateIntegration` and per-client rate limit mount as the other integration routes. Tests: no key gives 401 `INTEGRATION_UNAUTHORIZED` on both paths. A key with only `integration:catalog:read` gives 403 `INTEGRATION_FORBIDDEN_SCOPE` on both paths (AC6, AB5). A wrong-scope key with `take=9999` gives 403, so scope is checked before validation. The new scope is in `INTEGRATION_SCOPES`, so only an admin can grant it. Access is by scope, not by tenant (S09 n/a).
2. Untrusted input (S22): `QueryIntegrationWarehousePageSchema` is a strict object. 15 invalid queries give 422 `VALIDATION_ERROR`: `take` 501, 0, text; `page` 0, -1, 1.5; `trash`, `stock_role`, `cursor`, an unknown key; a bad `type`, `sortBy`, `sortOrder`; a `search` over 100 characters; and an offset above int32. The detail param is `^[a-z0-9-]{1,255}$`: upper case, an underscore, an encoded space, and 256 characters give 422 before any query. The sort key goes through a code-side map. No raw SQL, no `$queryRawUnsafe`, no string interpolation.
3. Data projection (S04, API3): the page select has `slug`, `name`, `type`, `address`, `latitude`, `longitude`, `updated_at`. The detail select adds `stock_role`, `created_at`, and the outlet `slug`, `code`, `name`, `type`, with the join row `priority`. No `id`, `updated_by`, `deleted_at`, `outlet_id`, or `warehouse_id` is selected. Tests: the exact key list of a list row, a regex check of the detail body at any depth, a check that the seeded `updated_by` value is not in either body, and a strict parse with the shared response schemas. The mapper writes explicit objects and turns `Decimal` into numbers.
4. Soft delete (D10): the page `where` starts with `deleted_at: null`, and the detail uses `where: { slug, deleted_at: null }`. Outlets use `where: { outlet: { deleted_at: null } }`. Tests: a deleted warehouse is absent from items and total (AC8); an unknown slug and a deleted slug both give 404 `NOT_FOUND` with the same body (AC17); a deleted outlet is absent from the detail (AC18).
5. Latency and rate bounds (S22, API4, D10): `take` is at most 500 and the offset is at most 2147483647 (schema). The count runs first and the row read is skipped when `skip >= total` (test: page 50 returns empty items with total 3). Outlets are capped by `take: 500`. The response is capped by row count, not by bytes (see F2). The per-client integration rate limit still applies.
6. Repeatable-read consistency (D10, N3): `page` runs `count` and `findMany` in one `prisma.$transaction` with `RepeatableRead` and one `where` value. A test replaces `$transaction` for one call and asserts the isolation level and a single transaction. No write happens in the transaction.
7. Order (BR6): the order is the sort key, then `slug` ascending. Tests: sort by `name` asc and desc; equal `updated_at` rows come out by `slug` in both directions; pages walk the list with no gap and no duplicate.
8. Errors (E01–E05): the detail throws `NotFoundError`, and only `errorHandler` renders it. The 404 text does not say whether the slug exists or is deleted.
9. Inventory (S24, API9): both paths are in the generated `openapi.v1.json` with the scope in the description. The OpenAPI test checks parameters, response statuses, the strict component schemas, and the absence of `id`, `updated_by`, and `deleted_at`. The README has a "Gudang" section.
10. Web docs tag (FS01 n/a for authority): `warehouse` maps to `integration:warehouse:read` in `TAG_SCOPES`. It is a UX hint only; the backend scope check decides.
11. Writes: the routes write nothing in the ERP tables. The only side effect is the existing integration usage update of the auth middleware.

## Abuse-case walk (both routes are read-only)

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| GET /warehouses | n/a, no state change | ok, idempotent read, one snapshot | ok, 401 and 403 tests | ok, global master data for a key with the scope (S09 n/a) | ok, `take` 1–500 and offset bound, 422 tests | n/a | n/a |
| GET /warehouses/:slug | n/a | ok | ok, 401 and 403 tests | ok, unknown and deleted slug give the same 404 | ok, slug format 422 | n/a | n/a |

## Coverage (owasp.md)

- Idempotency: n/a, both routes are read-only.
- Race conditions: not found. One RepeatableRead snapshot for count and rows. A row deleted between two page requests moves the next page, which is normal offset paging for a list view.
- N+1: not found. Two statements for the page (count and rows). One query with a nested select for the detail. No loop over rows. Hand review (F6).
- A01 Access control / API1 / API5 / API7: not found. Scope check on both routes with 401 and 403 tests. Scope is checked before validation. No outbound request. Tenant isolation: n/a (S09). F4 records the outlet fields under the warehouse scope.
- A02 Misconfiguration / API8: not found. No new env variable, no CORS change, no new body, no debug route.
- A03 Supply chain: not found. No dependency change, so `bun audit` was not run.
- A04 Cryptography: n/a. No secret, token, or key handling changed.
- A05 Injection: not found. No raw SQL. `search` is a bound `contains` parameter. `sortBy` goes through an enum and a code-side map. F1 notes the LIKE wildcards.
- A06 Insecure design / API6: not found. Read-only. The per-client rate limit applies. The abuse-case walk is above.
- A07 Authentication / API2: not found. The existing integration key authentication is unchanged. No new credential type.
- A08 Data integrity: n/a. No write, no posted record, no history table touched.
- A09 Logging and alerting: not found. No new log line. The request logger writes the path; the slug is validated to `[a-z0-9-]` before the handler runs. Alerting has no rule (existing gap).
- A10 Exceptional conditions: not found. `NotFoundError` through `errorHandler`; no internal text to the client.
- API3 Object properties: not found. Explicit `select`, explicit mapper, strict response schemas, and tests for no `id`, `updated_by`, or `deleted_at`.
- API4 Resource consumption: found, low (F2, F3). `take`, offset, and outlet counts are bounded. `address` has no length bound, and the `name` search has no index.
- API9 Inventory: not found. Both paths are in `openapi.v1.json` and the README.
- API10 Third-party APIs: n/a. The change adds no outbound call.
