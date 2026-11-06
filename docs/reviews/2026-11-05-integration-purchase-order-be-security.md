# Backend security evidence — integration purchase order

Scope: apps/api (`src/modules/integration/purchase-order/`, `src/middleware/integration-scope.ts`, `src/modules/integration/integration.routes.ts`, `src/lib/integration-openapi.ts`, `scripts/integration-smoke.ts`) and packages/shared (`src/integration/scope.ts`, `src/integration/purchase-order/`)
Skill: backend-security-review
Reviewed: branch `feature/integration-purchase-order`, base `30541e92`, head `e9b86bf2` (T1–T7, T9); reviewer: Claude Code `claude-opus-5-5` (the builder; the CODE review by `codex:gpt-6.1-sol` follows)
Findings: none
Remediation: none needed
Re-review: `bun run check:security` on the committed branch with this file (result in the ledger row `security`)
Status: PASS

## Security Review — integration purchase order

Routes reviewed: 6, every route of the touched `integration` module, behind `authenticateIntegration` and the per-client rate limit (`integration.routes.ts:12-29`):

| Route | Gate | Change |
|---|---|---|
| GET `/catalog/finished-goods` | `requireScope("integration:catalog:read")` | none |
| GET `/catalog/outlets` | `requireScope("integration:catalog:read")` | none |
| GET `/outlets/:code/stock` | `requireScope("integration:outlet-stock:read")` | none |
| POST `/stock-documents` | `requireScope("integration:stock:write")` | none |
| GET `/purchase-orders` | `requireAnyScope(<three PO category scopes>)` → `validate("query")` | new |
| GET `/purchase-orders/:po_number` | `requireAnyScope(<three PO category scopes>)` → `validate("param")` | new |

### 🔴 Must fix

None.

### 🟡 Should fix

None.

### Business rules → tests (L007)

| Rule | Test |
|---|---|
| BR1 no `qc_*`, no QC import | `purchase-order.service.test.ts` → "the service names no qc_ table…"; plan T3 greps |
| BR2 one scope per category, none → 403 | `integration-scope.test.ts`; `purchase-order.routes.test.ts` → AB1 |
| BR3 category from the supplier at read time | service → "holds only open numbered POs…", "moves the POs of a supplier from LOCAL to IMPORT…" (AC3) |
| BR4 open numbered POs, keyset | service → list tests, keyset test; routes → AC1 |
| BR5 detail any numbered status, one 404 | service → "returns RECEIVED and CANCELLED", "same 404…"; routes → AB2, AB3 |
| BR6 no money or actor field, strict | `purchase-order.schema.test.ts` → "rejects money and actor fields"; routes → AB4 |
| BR7 coverage equals the PO detail, set-based | service → AC4 against `poService.detail`; N3 one query per page |
| BR8 `rm.code` fallback | service → "rm.code falls back…" |
| BR9 slug and `po_number` identity | Purchase invariants this feature relies on, enforced in code: the number is written only on approval (`purchase/po/approval/approval.service.ts:79`, the only write site; issuance tested in `po.approval.test.ts:182`, `:195`, `:214`); only a draft can be deleted (`purchase/po/deleted-draft/deleted-draft.service.ts:127`); the PO slug is written only at creation (`purchase/po/po.service.ts:1486`). Test gap (pre-existing, Purchase module): `po.service.test.ts:2031` is named "rejects deleting a non-draft" but deletes a draft only, and no test asserts the number after approval; follow-up proposed (code review be r2 F4). This feature: service → "maps the header…" (detail by number returns the same slug) |
| BR10 additive only | strict shared schemas and their tests |
| BR12 any subset of PO scopes | `scope.test.ts` → "PO categories of a client follow its scopes"; routes → AC2 (local only) |

### Coverage (owasp.md)

- Idempotency: n/a: both endpoints are reads; no stock, money, or document post.
- Race conditions: not found: no write; a PO that closes between pages does not shift the next page (keyset on slug, service test).
- N+1: not found: one `findMany` plus one coverage `$queryRaw` per page (service test N3); no query in a loop; `take` ≤ 100.
- A01 Access control / API1 / API5 / API7: not found: both routes require one of the three PO scopes (403 otherwise); the service narrows rows to the categories held; another category answers the same 404 as an unknown number (S05); no outbound URL from input (API7).
- A02 Misconfiguration / API8: not found: no new env, CORS, or header change; errors go through `errorHandler`.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a: the existing key hash (SHA-256 of a 256-bit secret) and PASETO are unchanged.
- A05 Injection: not found: raw SQL is a tagged template; item ids go through `Prisma.join`; `Prisma.raw` names only a code constant; no dynamic sort.
- A06 Insecure design / API6: not found: abuse cases AB1–AB6 each have a route test; number sweeps are bounded by the per-client rate limit and see only the client's categories.
- A07 Authentication / API2: not found: integration key only; a PASETO user token gets 401 (AB5); suspended client 403.
- A08 Data integrity: n/a: read-only; no Purchase writer changed (helpers are imported, not edited).
- A09 Logging and alerting: not found: no new log line; auth rejections keep the existing single 401 message.
- A10 Exceptional conditions: not found: validation 422, unknown or out-of-scope 404, no hand-thrown 500.
- API3 Object properties: not found: strict response schemas without price, amount, currency, rate, payment, charge, approval, or actor fields; a test parses the real response.
- API4 Resource consumption: not found: `take` 1–100, `po_number` ≤ 20, query params strict, global 2000-character sanitizer, per-client rate limit.
- API9 Inventory: not found: both routes are in `docs/integration/openapi.v1.json` (S24, `openapi.test.ts`).
- API10 Third-party APIs: n/a: no outbound call.

### ✅ Checked, no issue

- Authorization: 2 new routes gated with `requireAnyScope` before validation; 401 (no key, user token), 403 (no PO scope, suspended) route tests.
- SQL and N+1: tagged template only; bounded take; one coverage query per page.
- Input: strict query (`take`, full-mode `cursor`), param `po_number` 1–20.
- Data exposure: mapped DTO; the 403 message names the public scope names only; the 404 message is the same for both causes.
- Configuration: no secret, env, or dependency change; the smoke script reads the key from the environment and prints no key.
- Organization scope (S09): no tenant boundary added or claimed.

### Abuse-case walk

No mutating endpoint in scope. Read endpoints:

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| GET /purchase-orders | n/a (read) | n/a | 403 (AB1) | rows of other categories absent (AC2) | take bounded (AB6) | n/a | n/a |
| GET /purchase-orders/{po_number} | n/a (read) | n/a | 403 (AB1) | 404, same body (AB2, AB3) | `po_number` bounded | n/a | n/a |
