# Security review: be track of the QC receive quantity difference plan (T29, T9–T13)

Date: 2026-12-21
Branch: feature/qc-receiving-quantity-be
Plan: docs/plans/2026-12-21-qc-receive-quantity-difference.md
Position: BE
Checkpoint: T14

Scope: apps/api (QC incoming receive, the QC difference recipients, the notification list and mark read, the test reset)
Skill: backend-security-review
Findings: none. Severity count: High 0, Medium 0, Low 0.
Remediation: none needed.
Re-review: `bun run check:security -- --base ed062d6ffcab31fd7ddd37e3079fb702c8ebce69 --head HEAD` → `security-quality: PASS (54 changed files, 1 security scope(s))`. After the CODE be r1–r3 fixes (`1d7e8e94c`, tests and records only): `security-quality: PASS (58 changed files, 1 security scope(s))`.
Status: PASS

## Scope of the walk

No route is new and no permission key is new.

- `POST /api/app/qc/incoming/:slug/receive` keeps `requirePerm(qc:incoming:receive)` and its `validate(...)`. The service checks
  the PO category `read` and `receive` keys under the PO lock, as before.
- `GET /api/app/me/notifications`, `GET /unread-count`, and `POST /:slug/read` stay self-service routes under `me/` (S01
  exception). They read own rows in the categories that the token can still read (notification BR32).
- The request adds one optional field, `confirm_over_tolerance: boolean`. The server still computes the reference, the
  difference, the recipients, and every notification field (S10).

## Business rules and tests

| Rule | Test |
|---|---|
| BR1 reference stored | `incoming.receive.test.ts` (BR1), `incoming.direct-receive.test.ts` (AC1/AC4) |
| BR2 reason above the reference | `incoming.routes.test.ts` (AC2/AC5), `incoming.receive.test.ts` |
| BR3 confirmation above 110% | `incoming.routes.test.ts` (AC4/AC1, AB2, AC17, AC27), `incoming.direct-receive.test.ts` |
| BR4, BR8 notification content | `notification.routes.test.ts` (AC6, AC7, AC15, AC20, AC25, order, AC23) |
| BR5 recipients | `incoming.receive-notification.test.ts` (AC9, act-as), `incoming.count-notification.test.ts`, `payment.notification.test.ts` (AC11) |
| BR6 replay | `incoming.receive-notification.test.ts` (AC12, AB1), `incoming.routes.test.ts` (AC12, AB1, N10) |
| BR7 count trigger | `incoming.count-notification.test.ts` (AC13, AC22) |
| BR9 bell key | web track (T18) |

## Coverage (owasp.md)

- Idempotency: not found. The request hash takes `confirm_over_tolerance` only when it is `true`, so a request from before
  the change keeps its hash (N2). A replay answers the first receipt and writes no notification. A changed flag on one key
  answers 409 (AC18).
- Race conditions: not found. The notifications are written in the receive transaction, after the PO and Incoming locks.
  The unique key `(account_id, receipt_id)` and `skipDuplicates` keep one row per recipient. Two parallel identical requests
  give one receipt, one stock posting, and one row per recipient (route test AC12/AB1).
- N+1: not found. The recipients are one query, and the rows are one `createMany` per up to 500 recipients
  (`apps/api/src/lib/notification.ts:51`). The list reads the receipt items and the Incoming items through nested selects: one query per relation level, not per row. `take` keeps its maximum.
- A01 Access control / API1 / API5 / API7: not found. No new route. The list hides a row of an unreadable category, and mark
  read answers 404 for it (AB4). No outbound request.
- A02 Misconfiguration / API8: not found. No env, CORS, or header change.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptographic failures: n/a. No secret, token, or hash of a credential.
- A05 Injection: not found. The receive UPDATE uses a tagged template with `VALUES`; no `$queryRawUnsafe`.
- A06 Insecure design / API6: not found. Above 110% still needs the reason and the confirmation; the shared schema keeps its
  maximum (AC24 above 1e9 → 422). The confirmation does not replace an authorization.
- A07 Authentication / API2: not found. No change to PASETO or sessions.
- A08 Data integrity: not found. The receipt stays a posted record (S13). The Restrict FK keeps a receipt with a
  notification; the composite FK `(receipt_id, po_id)` refuses a receipt of another PO (AB5, migration test). The CHECK keeps
  `receive_reference_qty` at null or ≥ 0.
- A09 Logging: not found. The activity log of the receive is unchanged; no user text added to a log message.
- A10 Exceptions: not found. The new 422 `QC_RECEIVE_CONFIRMATION_REQUIRED` carries the PO item slug and two quantities only.
- API3 Object property level: not found. `receive_difference` holds item names and quantities of a PO the reader may read.
- API4 Resource consumption: not found. The receive item count keeps its schema maximum; the fan-out is one `createMany` per up to 500 recipients, in the receive transaction.
- API9 Inventory: n/a. No integration route.
- API10 Unsafe consumption: n/a. No third-party call.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /qc/incoming/:slug/receive | ok: the flag cannot skip the reason (AB2); the server computes the reference and recipients (S10) | ok (AB1, AC12) | ok: 403 without `qc:incoming:receive` (existing T02 tests) | ok: category keys under the lock | ok: above the maximum 422 (AC24); zero and negative refused by the schema | ok: receipt not editable (S13) | n/a: the files keep their checks |
| GET /me/notifications | n/a | n/a | ok: S01 exception, own rows | ok (AB4) | n/a | n/a | n/a |
| POST /me/notifications/:slug/read | n/a | ok: repeat keeps the first `read_at` (AC23) | ok: own rows | ok: 404 (AB4) | n/a | n/a | n/a |
