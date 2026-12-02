Scope: apps/api (warehouse/stock-opname count template and preview)
Skill: backend-security-review
Findings: none
Remediation: none needed
Re-review: API tests passed (187 tests, 598 expectations) and API+web typecheck passed. `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` passed at `d4e0c057c`: `security-quality: PASS (13 changed files, 2 security scope(s))`; rerun after this evidence update.
Status: PASS

## Security Review — Stock Opname SKU CSV

Routes reviewed: `POST /:slug/start`, `PUT /:slug/counts`, `GET /:slug/count-template`, `POST /:slug/counts/preview`, `POST /:slug/finish`, and all sibling routes in `plan`, `decision`, and `my-tasks` route files.

### Coverage (owasp.md)
- Idempotency: not found; the change adds no mutation or effect endpoint.
- Race conditions: not found; preview writes no rows, and template generation reads one snapshot with batched identity queries.
- N+1: not found; item identities load in two batched queries, outside row loops.
- A01 Access control / API1 / API5 / API7: not found; count routes require `warehouse:opname:write`; service checks PJ and warehouse scope; out-of-scope returns 404; no outbound URL.
- A02 Misconfiguration / API8: not found; preview keeps `bodyLimit`; request timeout, CORS, and security headers are unchanged; no debug route added.
- A03 Supply chain: n/a; no dependency changed.
- A04 Cryptography: n/a; no credential or cryptographic behavior changed.
- A05 Injection: not found; no SQL added; formula-leading SKUs keep apostrophe escaping and parsing removes that escape; no user text enters logs or headers.
- A06 Insecure design / API6: not found; SKU resolves only inside the current snapshot, collisions after trim are rejected, and preview does not save counts.
- A07 Authentication / API2: not found; existing PASETO auth and 401/403 route tests remain.
- A08 Data integrity: not found; no mutation, history, or posting path changed.
- A09 Logging and alerting: not found; preview creates no activity log because it has no effect; existing writes retain logs.
- A10 Exceptional conditions: not found; malformed headers, unknown SKU, invalid quantities, oversized files, and wrong status use existing error handling.
- API3 Object properties: not found; preview DTO and save request are unchanged; type is read from the matched snapshot item.
- API4 Resource consumption: not found; 1 MiB file limit, 2,000 CSV rows, 64 KiB multipart allowance, and costly-route rate limit remain.
- API9 Inventory: not found; no route added.
- API10 Third-party APIs: n/a; no third-party call.

### Abuse-case walk
| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| GET /:slug/count-template | n/a | read-only | 403 without key | 404 outside scope | n/a | 409 outside COUNTING | output CSV formula escaped |
| POST /:slug/counts/preview | ignores client type; uses snapshot | read-only, repeat has no effect | 403 without key or PJ | 404 outside scope | invalid quantity rejected | 409 outside COUNTING | header/rows/size capped; unknown and ambiguous SKU rejected |

### Checked, no issue
- Route authorization: all Stock Opname routes retain permission guards; protected routes have 401/403 tests.
- Scope and ownership: template and preview service tests cover Warehouse scope; preview also enforces PJ.
- SQL and N+1: no new SQL; item identity lookup uses one query per entity type.
- Fraud and integrity: test verifies preview leaves counted quantity null; existing legacy item ID/type checks remain.
- CSV: tests cover formula and apostrophe escaping, UTF-8/UTF-16 BOMs, literal first-cell header prefix, new and legacy layouts.

Status: PASS
