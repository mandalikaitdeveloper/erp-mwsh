# Backend security evidence — open issues batch 2, Part A (#114, #135, #136)

Skill: backend-security-review (gate for track be and contract, plan `docs/plans/2026-10-26-open-issues-batch-2.md`)
Scope: apps/api (rbac/division list visibility; inventory/fg/stock/reject numbering, attachment cap, purge job; config env and queue; worker registration), packages/shared (division query schema, document-attachment limits)
Findings:
1. (medium, S22/A10, accepted and fixed in 81f8290d) Source: automated commit security review (plugin) on 16403abe. `create` and `reverse` called `nextDocumentNumber` before the FG, location, balance, version, and state checks, so refused requests consumed monthly numbers. A user with `inventory:fg-stock:reject` could exhaust the 99,999 numbers of a month and block every reject document until the next month.
Remediation: 81f8290d runs read-only pre-checks (FG, location without lock, balance in effect for the period, reversible state, expected version) before the allocation. The posting transaction keeps every check and stays the authority. Test `a refused create or reverse consumes no number (security review: sequence burn)` proves that seven refused requests leave the RJF sequence at 2 and the RJR sequence at 2. Residual: a race or a replay inside the posting transaction can still leave a gap; `document_number @unique` keeps numbers unique. A per-actor rate limit on reject create and reverse is not added (low volume module, two permissions needed for reverse); noted for the CODE review.
Re-review: after 81f8290d and later tasks, `NODE_ENV=test bun test --serial src/test/inventory/fg/stock/reject src/test/inventory/stock-condition` 57 pass then 42 reject pass after T12; `src/test/rbac/division.*` 27 pass; API typecheck exit 0; `check:conventions` 0 error 0 warn; `check:arch` 22 pass; `check:parity --strict` 0 error.
Status: PASS

## Security Review — open issues batch 2, Part A

Routes reviewed: 14 (division: GET /, GET /tree, GET /:id, POST /, PATCH /:id, PATCH /:id/visibility, DELETE /:id/hard; reject: GET /, POST /, GET /:slug, POST /:slug/reverse, POST /:slug/attachments, GET /:slug/attachments/:attachment_slug/download, DELETE /:slug/attachments/:attachment_slug). No route was added or removed; every registration keeps `requirePerm` or `requireAnyPerm` first.

### Must fix
None open (finding 1 fixed).

### Should fix
None.

### Checked, no issue
- Authorization (S01, S05): GET /rbac/divisions stays on `requireAnyPerm(...RBAC_READ_KEYS)`; `visibility=hidden|all` is refused in the service with 403 `DIVISION_HIDDEN_FORBIDDEN` unless the token holds `system:division:manage` or `is_system`. The actor comes from `c.get("user")`. Tests: service 403 for `hidden` and `all`, `is_system` bypass, route 403 with an `account:assign` token for both values and 200 with the manage token.
- SQL (D04, D05, D09): the allocator and the backfill are tagged templates; the enum cast uses a code constant prefix. No new dynamic sort. The purge reads one batch (`take` 200) and then runs one S3 delete and one guarded `updateMany` per row: external IO per row, not an N+1 read, bounded by the batch size.
- Input (H02, H03): `visibility` is a `z.enum` with a default; the purge payload is `z.strictObject({})` parsed before work (J06).
- Data exposure (H04, E04): the hidden list returns the existing `ResponseDivisionSchema` (adds no field). New errors carry Indonesian messages only. Purge logs carry the attachment id and the error message, no file key contents beyond the id.
- Configuration (S04): `STOCK_ATTACHMENT_RETENTION_DAYS` is in `env.ts` (envalid `num`, default 30) and `.env.example`. No secret. No dependency change.
- Jobs (J01, J03, J05, J07, J09): queue name in `QUEUES`; lazy queue getter; worker registered in `src/worker.ts`; repeatable job with a fixed id, `tz: Asia/Jakarta`, `attempts: 3`, exponential backoff; Redis `SET NX` lock released in `finally`; partial S3 failure fails the job so the retry applies. The service is idempotent (`updateMany` where `object_purged_at` is null).
- Fraud and integrity (S10–S14, D12–D14): the document number stays server-computed; idempotency replay before and inside the posting transaction is unchanged (test: 5 parallel same-key creates post once); 10 parallel creates get 10 distinct numbers; the sequence CHECK `1..100000` backs the 99,999 cap (D13); the total cap is checked again under the document `FOR UPDATE` lock (D14). Purge deletes only objects of tombstoned rows; the tombstone row stays (S17: no history row is deleted).
- Uploads (S19): unchanged checks; the total cap of 90 bounds S3 growth from upload and delete churn; a tombstoned attachment returns 404 on download (test), so a purged object is never presigned.
- Deploy: migration `20261026090000` requires stop API and worker, migrate, start (old and new allocators must not overlap); documented in the reject README and DATABASE.md.

### Coverage (owasp.md)
- Idempotency: found and verified — reject create and reverse keep scope + key + request_hash replay; parallel same-key test posts once; the purge is idempotent per row.
- Race conditions: found and verified — number allocation is one atomic `INSERT … ON CONFLICT DO UPDATE … WHERE`; 10 parallel creates distinct; the attachment total cap repeats under the document row lock; old/new allocator overlap handled by the deploy order.
- N+1: not found — division list uses `findMany` + `count`; the purge batch read is one query; per-row work is S3 IO plus one update, capped at 200.
- A01 Access control / API1 / API5 / API7: found and verified — hidden Division list gated in the service (S05); no outbound URL from input. Tenant n/a (S09).
- A02 Misconfiguration / API8: not found — no CORS, header, or route surface change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no token, password, or key handling change.
- A05 Injection: not found — tagged SQL only; enum values from code.
- A06 Insecure design / API6: found and fixed — finding 1 (sequence burn); total attachment cap added.
- A07 Authentication / API2: n/a — no login, refresh, or credential change.
- A08 Data integrity: verified — unique `document_number`, sequence CHECK, backfill from posted numbers, tombstones kept.
- A09 Logging and alerting: not found — purge logs scanned, purged, failed counts; a failed run fails the job (visible in BullMQ). No alerting rule exists in the catalog.
- A10 Exceptional conditions: verified — exhausted sequence returns 409 `STOCK_DOCUMENT_SEQUENCE_EXHAUSTED`; failed S3 delete keeps the row and retries.
- API3 Object properties: not found — no new response field except existing `deleted_at` already in the Division DTO.
- API4 Resource consumption: verified — purge 200 rows per run; attachment total 90 per document; division `take` max 500 unchanged.
- API9 Inventory: n/a — no new route.
- API10 Third-party APIs: verified — S3 delete failures are caught per row and retried by BullMQ.

### Abuse-case walk
| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| GET /rbac/divisions?visibility=hidden | n/a (read) | n/a | ok, 403 (S05) | n/a (no owner scope) | n/a | n/a | n/a |
| POST /inventory/fg/stock/rejects | ok, number server-side (S10) | ok, one effect (S11, T08) | unchanged (S01) | n/a | unchanged schema (S12) | n/a | n/a |
| POST /rejects/:slug/reverse | ok (S10) | ok, replay (S11) | unchanged (S14 key) | n/a | n/a | ok, reversal only (S13) | n/a |
| POST /rejects/:slug/attachments | n/a | ok, replay (S11) | unchanged | n/a | n/a | n/a | ok, magic bytes + total cap (S19) |
| purge job (worker) | n/a, empty payload parsed (J06) | ok, lock + idempotent update (J03) | n/a | n/a | n/a | tombstone row kept (S17) | n/a |
