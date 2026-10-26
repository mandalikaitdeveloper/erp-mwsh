# Security evidence — POS stock documents, plan 1 (feature/pos-stock-documents)

Skill: backend-security-review
Scope: apps/api (`src/modules/integration/stock-document/`, `src/lib/stock-ledger.ts`, `src/lib/errors.ts`, `src/lib/integration-openapi.ts`, `src/middleware/request.logger.ts`, `src/modules/integration/integration.routes.ts`, the three readers of T7, migration `20261026022551_integration_stock_documents`), packages/shared (`src/integration/stock-document/`, `src/integration/scope.ts`, `src/enums.ts`); diff `297ba6b6..8e056108`, tasks T1–T7 and T9 of `docs/plans/2026-10-24-pos-stock-documents.md`.
Findings: no high finding. F1 (low) a balance above the 32-bit range answered 500, not 4xx (S12, S22): fixed. F2 (medium) plan 1 lets a client with the scope post at any outlet (S05, BR4): accepted by the user on 2026-10-26 as the plan-1 risk; plan 2 closes it.
Remediation: F1 — `postStockEntries` refuses an FG balance outside ±2,147,483,647 with 400 `STOCK_QTY_OUT_OF_RANGE` before any write (`assertBalance`, `apps/api/src/lib/stock-ledger.ts`); three ledger tests and one service test; `api.md`, OpenAPI, and the consumer guide list the code. F2 — none (accepted).
Re-review: after the F1 fix, 2026-10-26: the four new range tests failed first with PostgreSQL 22003 (`integer out of range`), then passed; `bun test --serial src/test/inventory src/test/qc src/test/integration src/test/outlet` → 1428 pass, 0 fail; `bun run --cwd apps/api gate` → 0 error; `openapi.test.ts` → 11 pass.
Before the fix, on commit 8e056108:
- `SEED_TARGET_DB=erp_pos_demo_test bun run test` in `apps/api` → 4038 pass, 0 fail, 317 files
- `bun run --cwd apps/api test:migration` (T1) → 158 pass, 1 fail: the pre-existing `qc-incoming.migration.test.ts:455` (23001 expected, 23503 on PostgreSQL 16.15; plan ledger baseline row)
- `bun run --cwd apps/api gate` → 0 error, arch 22 pass; `bun run --cwd packages/shared gate` → 924 pass; `bun run check:parity` → 0 error
- Guard proof: the held-lock replay test fails with the second replay check removed
Status: PASS

## Security Review — POST /api/integration/v1/stock-documents and plan-1 changes

Routes reviewed: 4 integration routes in `apps/api/src/modules/integration/` (POST `/stock-documents`, GET `/outlets/{code}/stock`, GET `/catalog/finished-goods`, GET `/catalog/outlets`) and 8 routes in `apps/api/src/modules/application/integration-client/integration-client.route.ts` (only the accepted scope list changed). Readers changed by T7: GET `/api/app/outlet/stock/:slug`, GET `/api/app/inventory/fg/stock` (filters only; routes and permissions unchanged).

### 🔴 Must fix
None.

### 🟡 Should fix
1. **Fixed — apps/api/src/lib/stock-ledger.ts:232 — an FG balance outside the 32-bit range fails with 500 (S12, S22).**
   Risk: a client with `integration:stock:write` can send three documents of +1,000,000,000 for one FG at one outlet. The fourth positive posting then fails with PostgreSQL 22003 and an HTTP 500, and every later positive posting of that FG at that outlet fails until a negative document comes. No data is corrupted: the transaction rolls back. FG adjust has the same limit today. Fix: in `postStockEntries`, refuse an FG `after` outside ±2,147,483,647 with `BadRequestError("Saldo stok melebihi batas", "STOCK_QTY_OUT_OF_RANGE")`, with a ledger test. Severity low.
2. **Accepted by the user (2026-10-26) — apps/api/src/modules/integration/stock-document/stock-document.service.ts:66 — plan 1 accepts any outlet that exists and is not in trash (S05, BR4).**
   Risk: one client can change the stock of an outlet that ERP admins or another client manage. Accepted for plan 1 by the approved design (README → Open questions, Ecommerce line); plan 2 adds `integration_stock_locations` and the 422 for an outlet not set on the client. Until then it is an operating rule: give the scope only to the POS client and set the cutover runbook per outlet. Severity medium, accepted.

### Coverage (owasp.md)
- Idempotency: not found. Key = (client, `document_id`) with unique `integration_stock_documents (client_id, document_id)`; `request_hash` = SHA-256 of the validated body with sorted keys; same hash → 200 `replayed` with stored ids, other hash → 409; line ids unique per client by `stock_movements (idempotency_scope, idempotency_key)`. Tests: `stock-document.service.test.ts` (replay, 409, key order, two clients), `stock-document.routes.test.ts` (one activity log row, none on replay).
- Race conditions: not found. Advisory lock on (client, `document_id`) then a second replay check; FG parent rows `FOR UPDATE` in id order; movements inserted in key order. Tests: 10 parallel identical requests post once; overlapping FG apply without a lost update; ids [a, b] versus [b, a] end with one 422 and a full rollback; the held-lock test fails when the second replay check is removed (checked 2026-10-26).
- N+1: not found. Per document: one outlet query, one FG query for all codes, one movement-id query, one header insert, one balance lock query, one balance update, one balance insert, one movement insert (`createManyAndReturn`; test counts one call for 200 entries).
- A01 Access control / API1 / API5 / API7: one finding (F2, accepted plan-1 risk). Scope `integration:stock:write` before the body limit and validation; 403 tests for no scope and a suspended client. No outbound URL.
- A02 Misconfiguration / API8: not found. No new env value, CORS and secure headers unchanged; body limit 512 KB with 413.
- A03 Supply chain: not found. No new dependency (`bun.lock` unchanged by this branch).
- A04 Cryptography: not found. SHA-256 only for the request hash, as in the FG adjust; API keys unchanged (hash stored).
- A05 Injection: not found. Raw SQL is tagged (`pg_advisory_xact_lock(hashtextextended(${key}::text, 0))`); `Prisma.raw` only for ledger table constants; no `*Unsafe`.
- A06 Insecure design / API6: not found beyond F2. Abuse cases AB1–AB8 of the module README each have a test (walk below).
- A07 Authentication / API2: not found. API key only; no key, a revoked key, and a user PASETO token answer 401 (route test, S20).
- A08 Data integrity: not found. Server sets actor `integration:<client code>`, period, and posting group (S10); tampered `created_by` and `period_month` are stripped (test). CHECK `fg_stocks_qty_nonnegative_check` allows a negative balance for GOOD only; the ledger allows it only with `negativeBalance: "allow"`, and ERP writers still refuse −1 (ledger and migration tests). CHECK `part_index <= part_count`. Documents and movements have no update or delete path (S13, S17).
- A09 Logging and alerting: not found. One activity log row per applied document (BR18). The request logger still logs the validated body; it no longer re-reads a raw body on a 413 or above 64 KB (N6, logger tests). No body field matches a secret name.
- A10 Exceptional conditions: one finding (F1). P2028 at transaction start → 503 `INTEGRATION_BUSY` with `Retry-After`; a header unique hit → replay; a line-id unique hit → 422 with rollback; malformed JSON → 400 `HTTP_EXCEPTION` (global handler).
- API3 Object properties: not found. Response is the strict shared DTO (`document_id`, `status`, `movement_ids`); no internal ids or hashes returned.
- API4 Resource consumption: one finding (F1). 1–200 lines, string and array maxima in the shared schema, 512 KB body, transaction `maxWait` 5 s and `timeout` 30 s (below the 60 s request timeout), rate limit 600 per minute per client.
- API9 Inventory: not found. The new route is in `docs/integration/openapi.v1.json` (`openapi.test.ts`); the smoke script skips non-GET paths.
- API10 Third-party APIs: n/a. The endpoint calls no external service.

### ✅ Checked, no issue
- Authorization: 1 new integration route with `requireScope`, 401 and 403 route tests; integration-client routes keep `requirePerm(system:integration:manage)` for writes that grant the new scope.
- SQL and N+1: tagged templates only; batched reads and writes per document.
- Fraud and integrity: server-computed fields, idempotency per client, race tests, database constraints, no posted-record edits.

### Abuse-case walk
| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /stock-documents | ok: actor, period, posting group server-set; unknown keys stripped (S10, AB1) | ok: replay, 409, 10 parallel → one effect (S11, AB2, AB3) | ok: no scope 403, suspended 403, user token 401 (S01, S20, AB4, AB6) | ok for idempotency (scope per client, T08); outlet scope 🟡 F2 (plan 2) | ok per line (integer, ±1,000,000,000, AB7); cumulative balance refused with 400 (F1 fixed) | ok: no update or delete path; corrections are new documents (S13) | n/a: JSON only, no file or CSV |
