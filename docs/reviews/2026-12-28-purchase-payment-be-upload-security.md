# Security Review — Purchase Payment, track be-upload (term document upload, T14 and T15)

Scope: apps/api/src/modules/application/purchase/po/term-document/term-document.service.ts, apps/api/src/modules/application/purchase/po/term-document/term-document.utils.ts, apps/api/src/modules/application/purchase/po/term-document/term-document.controller.ts, apps/api/src/test/purchase/po/term-document/term-document.service.test.ts, apps/api/src/test/purchase/po/term-document/term-document.routes.test.ts (diff 207bbd2262..HEAD)
Skill: backend-security-review
Findings: 2 🟡 (no 🔴), both accepted and closed. F1 term-document.service.ts:43 — the invoice date format was checked only by the shared schema, not by the service (S10, D13). F2 term-document.service.ts:77 — a replay can answer the row of a soft-deleted document (S11, S13).
Remediation: F1 fixed in commit 190fce4aa0: `resolveInvoiceFields` refuses a value that is not a real calendar day (format regex and a round-trip through `toISOString().slice(0, 10)`) with `fieldError("invoice_date", …)`; service test with "2026-02-30", "garbage", "2026-13-01", "20261201" (RED before the fix: the promise resolved; GREEN after). F2 resolved by the documented rule (commit 29c303ae59, api.md Replay paragraph: a replay after the first row was deleted answers that first row and stores nothing: the key names one result). No code change; the same commit 190fce4aa0 adds the service test that proves it (one row, `deleted_at` set, one S3 put, one ADDED change row). The response DTO is strict (L034) and carries no `deleted_at`; the test reads `deleted_at` from the row.
Re-review: the term-document service test file (26 pass) and routes test file (11 pass) were run after the fix; `bun run check:security -- --base "$(git merge-base "$(bun scripts/base-branch.ts)" HEAD)" --head HEAD` was run on the committed refs (output in the worker report).
Status: PASS

Section result: no 🔴 finding; F1 fixed, F2 resolved by the documented rule and a test.

## Backend Security Review — POST /api/app/purchase/po/:slug/payment-terms/:term_slug/documents

Routes reviewed: 3 (POST upload, DELETE `/:document_slug`, GET `/:document_slug/download`). Only the upload changed. The other two keep `requireAnyPerm` (document keys for DELETE, read keys for GET) and their tests.

### 🔴 Must fix
None.

### 🟡 Should fix (both closed, see Remediation above)
1. **term-document.service.ts:43 — the service trusts the format of `invoice_date` (S10, D13).**
   `resolveInvoiceFields` compares `new Date(`${invoice_date}T00:00:00.000Z`)` with the Jakarta today. The controller always parses the body with the shared schema, which refuses a bad format. A direct service caller (a job, a script, a future controller) with "garbage" gets an Invalid Date: the comparison is false, the value passes, Prisma or the database CHECK then fails and the client sees a 500.
   Risk: low today (one caller). Defense in depth only. Fix: check the calendar day in the service, as in Remediation F1.
2. **term-document.service.ts:77 — `replayOf` does not look at `deleted_at` (S11, S13).**
   The same key after `removeTermDocument` answers 201 with the DTO of a deleted document, and the client believes the document is active. No data leaks (the caller owns the key scope) and no second row is made.
   Risk: low; a retry after a delete is rare. Fix: decide the rule and document it, as in Remediation F2.
3. **Note, pre-existing, not part of this diff — `term-document.controller.ts` activity text carries `title` and the document title is user text (L139).** The change adds no new user value to a log (the invoice fields are not logged). Strip control characters for the whole controller when this module is next touched.

### Coverage (owasp.md)
- Idempotency: not found — `idempotency_key` is required in the shared schema; scope `(po_id, uploaded_by, idempotency_key)` has a unique constraint; `request_hash` is the SHA-256 of `[term_slug, document_type, title, invoice_number, invoice_date, file_sha256]`; the key is lowercased for lookup, row, and hash (L469). Tests: replay, replay at the 30-document limit, 409 for each changed tuple element, 409 under the lock, two parallel uploads, P2002 replay path, route replay with one activity row.
- Race conditions: not found — `lockPurchaseOrder` serializes uploads of one PO (D14); the replay is read again under the lock; a lost unique race re-reads by scope and key (L393); the limit and status checks repeat under the lock. The P2002 path is tested by a forced violation, the parallel path by `Promise.all`; there is no held-lock deterministic test (T07 is met by the parallel test).
- N+1: not found — fixed number of queries per upload: no loop over rows (D09).
- A01 Access control / API1 / API5: not found — route `requireAnyPerm` of the three document keys; the service checks the key of the PO category before the replay and again under the lock; the term is read with `po_id`, so another PO's term gives 404. Route tests: 401, 403 pay-only, 403 read-only, 403 `local:document` on an IMPORT PO. A refused call stores no row and puts no S3 object.
- A02 / API8 Misconfiguration: not found — `bodyLimit` (50 MB + 1 MiB) and the 60 s timeout are unchanged.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — SHA-256 is an integrity hash for replay, not a secret.
- A05 Injection: not found — Prisma calls only, no raw SQL; storage key is `purchase-term-documents/<po id>/<random uuid>.<ext>`, no user text. `invoice_number` is free text (max 100) and is stored as is; the reads and exports of this feature must escape it for CSV (S18) in their own tasks.
- A06 Insecure design / API6: not found — abuse-case walk below; invoice fields have a database CHECK (migration of another track).
- A07 / API2 Authentication: n/a — no auth flow changed.
- A08 Integrity: not found — the upload keeps its `PAYMENT_TERM_DOCUMENT_ADDED` change row in the same transaction; the controller writes the activity log only when `replayed` is false.
- A09 Logging: found — the pre-existing note 3 above; no secret is logged.
- A10 Exceptional conditions: not found — every failure after the S3 write deletes the object (`removeNewObject` swallows its own error and logs a warning); a replay found under the lock also deletes it; a 409 or 422 carries a fixed message.
- API3 Object properties: not found — the response schema is strict and unchanged (test checks the exact key list); the request is `.strict()`; actor, status, and storage key come from the server.
- API4 Resource consumption: not found — the 50 MB cap and `PURCHASE_TERM_DOCUMENT_MAX_ACTIVE` stay; the file is hashed from the buffer already in memory.
- API7 SSRF, API9 Inventory, API10 Third-party APIs: n/a — no outbound URL, no new route, no third-party response.

### ✅ Checked, no issue
- Authorization: 3 routes gated with route tests (401, 403, category check).
- SQL and N+1: no raw SQL; no await in a loop.
- Fraud and integrity: S10 (server-set actor, status, key, hash), S11 (above), S19 (size, magic bytes, random key, private storage; the download is presigned and unchanged), D13 (CHECKs live in the migration of the contract track).
- Business rules: BR11 is covered by service tests (missing number or date, future date, no invoice fields for `PAYMENT_PROOF` and `OTHER`) and route tests (AC27, AC28, AB5).

### Abuse-case walk
| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST …/documents | ok (S10: actor, key, hash from the server; invoice fields refused for other types) | ok (S11: one row, first result; 409 for another payload) 🟡 F2 for a deleted row | ok (403 per category) | ok (term and PO scoped; 404) | n/a | n/a (a cancelled PO refuses a new document; a replay is allowed by L232) | ok (magic bytes, 50 MB cap, random key); `invoice_number` free text → escape on export |

## Track checks run in this launch
See the worker report: service and routes tests, API type check, `check:parity`, and the arch tests (host load can time out one arch test; the rerun is reported).
