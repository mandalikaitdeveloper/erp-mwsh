# Security review: qc count decision UX, track be

Date: 2026-11-23 · Branch: `feature/qc-count-decision-ux-be` · Range: `git diff 5fe11f502..HEAD` (last code commit `ba993b517`)
Plan: `docs/plans/2026-11-23-qc-count-decision-ux.md` (task T9) · Module docs: `docs/modules/qc/count-decision-ux/`

Scope: apps/api (modules/application/qc/incoming/incoming.service.ts, qc/internal/qc.shared.ts, qc/attachment/{route,controller,service}.ts, migration 20261123100000_qc_counts_reason_check_relax, test/qc, test/migration/qc-counts-reason-check.migration.test.ts)
Skill: backend-security-review
Findings: 0 high, 0 medium, 3 low (F1 T11/AB1 no route-level test of the 409, F2 S22/D13 constraint swap locks `qc_counts` while it validates, F3 S26 `encodeURIComponent` leaves `'()*` in the file name) and 1 info (F4 strict query refuses unknown fields)
Remediation: F1 applied: route test `AB1` in `incoming.routes.test.ts` (commit `821ec0c44`; RED proven by breaking the recount guard, 1 fail, then restored, 11 pass). F3 applied test-first: file name test RED 1 fail, then `encodeURIComponent` plus percent-encoding of `' ( ) *` in `attachment.service.ts` (commit `4afcb554e`; attachment suite 40 pass). F2 accepted as a rollout note only (the orchestrator writes it in the plan; no code change). F4 info: no change.
Re-review: after the fixes and the CODE review r1 fixes (`ba993b517`), all pass: `bun run --cwd apps/api test src/test/qc/` 231 pass 0 fail (exit 0); `bun run --cwd apps/api test:migration` 342 pass 0 fail (exit 0); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0 (arch 33 pass, tsc clean); `bun run check:parity` exit 0 (0 error, 0 warn). The orchestrator ran the integrated scan on `feature/qc-count-decision-ux` at `1c9833664` (after the branch review fixes and the QA fix Q1): `bun run check:security -- --base 5aa776b0cb7814d6fce187f8b221e71d398e6f4d --head HEAD` → `security-quality: PASS (74 changed files, 2 security scope(s))`. Not run: `bun audit` (no dependency changed).
Status: PASS

Routes reviewed: 3 attachment registrations (`attachment.route.ts`: POST upload, GET download changed, DELETE) and
`POST /:slug/counts` plus the other `incoming.route.ts` registrations (the count handler changed in the service only).
Method: read the diff, the route lists, the migration, and the tests.

## Business rules without a test (L007)

None. BR5: `incoming.count.test.ts` (AC10, AC11, AC4, the above-SJ case) and the migration test (constraint). BR7:
`incoming.count.test.ts` (AC14, stale-before-recount, mixed request, AC15) and `incoming.coverage.test.ts`. BR11:
`attachment.routes.test.ts` and `attachment.service.test.ts` (AC20, AC21, AC22, AB5). AB6 and AC23: the new ISSUE and
HANDOVER 403 cases in `attachment.service.test.ts` and `attachment.routes.test.ts`. Held-lock race: the existing
`incoming.coverage.test.ts` race keeps one success and one 409 `STALE_VERSION`.

## 🔴 Must fix

None.

## 🟡 Should fix

1. **`incoming.count.test.ts` — AB1 is proven at service level only (T11)**
   Risk: a change in the route or the error handler could turn 409 `QC_LOT_ALREADY_COUNTED` into another status without a failing test.
   Fix: add one route test in `incoming.routes.test.ts`: a second `POST …/counts` on a counted lot with fresh versions returns 409 and `code: "QC_LOT_ALREADY_COUNTED"`.
2. **`migrations/20261123100000_qc_counts_reason_check_relax/migration.sql` — `DROP` then `ADD CONSTRAINT` validates every row under an exclusive lock (S22, D13)**
   Risk: low. `qc_counts` is a small append-only table and the new rule is a superset of the old one, so every row passes. A very large table would block writes during validation.
   Fix: none needed now. If the table grows large before deploy, add the constraint `NOT VALID` and run `VALIDATE CONSTRAINT` in a second statement. Record the deploy order note in the rollout (old and new code both run on either constraint).
3. **`attachment.service.ts` download — `encodeURIComponent` does not escape `'`, `(`, `)`, `*` in the file name (S26)**
   Risk: low and pre-existing. These characters cannot end the header value or add a header. Some strict RFC 5987 parsers treat `'` as a field separator, so a name with `'` could show a wrong name in a client.
   Fix: optional hardening: after `encodeURIComponent`, replace `'`, `(`, `)`, `*` with their percent forms. Add one case to `attachment.service.test.ts`.

## ℹ️ Info

4. The download query schema is strict. A client that sends any field other than `disposition` (for example a cache-busting parameter) gets 422. The web service (T14) must send only `disposition`.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /qc/incoming/:slug/counts | ok: reference qty is read from the database, never from the body (S10) | ok: replay returns the stored result; a second count with fresh versions gets 409 `QC_LOT_ALREADY_COUNTED`; parallel counts: the second gets `STALE_VERSION` (T07 race kept) | ok: `qc:incoming:count` + PO category receive, tests unchanged | ok: lot must belong to the Incoming (404) | ok: shared schema range; difference without reason is 422 and nothing changes (AB3) | ok: downstream guard stays; recount guard runs first | n/a |
| GET /qc/attachment/…/download | ok: only the enum value reaches the header (AB5) | n/a (read) | ok: 401, 403 for a wrong owner key and for a missing PO category key, INCOMING, ISSUE, HANDOVER (AB6); the key check runs before the query validation | ok: owner and attachment must match (404) | n/a | n/a | ok: file name encoded, CR/LF and quote never raw |

## Coverage (owasp.md)

- Idempotency: not found: checked that the count keeps `idempotency_key` with scope, hash, and replay before the transaction; replay tests unchanged and green. The download is a read.
- Race conditions: not found: checked the recount guard. It reads `counted_at` after `SELECT … FOR UPDATE` on the lot rows, after the PO and Incoming locks and the version checks, so two counts cannot both pass. The existing held-lock race test still ends with one success and one 409.
- N+1: not found: checked the new guard (a loop over the request rows reading values already loaded by `lockLots`, no query) and the reason check (no query).
- A01 Access control / API1 / API5 / API7: not found: route order is `requireAnyPerm` → `validate("param")` → `requireOwnerPerm` → `validate("query")`; the service checks the owner key and the PO category read key. 401 and 403 tests for all three owner types.
- A02 Misconfiguration / API8: not found: no config, CORS, or header middleware changed.
- A03 Supply chain: n/a: no dependency changed.
- A04 Cryptography: n/a: no token, hash, or key code changed. The presigned URL TTL is unchanged.
- A05 Injection: not found: no raw SQL added; the migration is two static statements; the header uses an enum value and an encoded name (F3 remediated in `4afcb554e`: `' ( ) *` are percent-encoded).
- A06 Insecure design / API6: not found: the recount refusal removes a way to rewrite a count without the Koreksi audit trail (BR7).
- A07 Authentication / API2: n/a: no authentication code changed.
- A08 Data integrity: not found: the constraint `qc_counts_reason_check` still refuses `matches_sj = true` with `actual_qty <> expected_qty` and `matches_sj = false` with a difference and no reason; the migration test proves all three cases (D13). Every old row stays valid.
- A09 Logging and alerting: not found: no log line changed. The count handler already logs the activity; the new errors are `AppError` subclasses that carry no secret.
- A10 Exceptional conditions: not found: before this change a count without a reason on an equal quantity ended in a Postgres 23514 and a 500; the migration and the service check remove it. The new errors are 409 and 422, not 500.
- API3 Object properties: not found: the response shape of count and download did not change; no `file_key` exposed.
- API4 Resource consumption: not found: the new query has one enum field; no list, array, or body changed.
- API9 Inventory: n/a: no route added or removed. The download route gained an optional query only.
- API10 Third-party APIs: n/a: S3 presign is local signing; no outbound call changed.
