# Security review: be track of termin-tracking S4

Date: 2026-12-12
Branch: feature/purchase-termin-tracking-s4-be
Diff: `git diff b3404062c..HEAD -- apps/api/src/` (HEAD f5bf3a3d8 before this record; T7 1af4e6ab2, T8 f5bf3a3d8)
Position: BE
Checkpoint: T9 of docs/plans/2026-12-11-termin-tracking-s4.md (findings first; the orchestrator records dispositions and any fix launch)

Scope: apps/api (lib/notification, purchase/po/payment-term fan-out, me/notification)
Skill: backend-security-review
Findings: 3 found, 0 must-fix. Severity count: High 0, Medium 0, Low 3 (all informational, proposed disposition: risk accepted with evidence; no code change needed).
- BE-SEC-01 Low: the bell read filter takes the readable categories from the token permissions, not from the database. A role that loses the import read keeps the import rows in the bell until the access token expires (BR32, AC39, S25). `apps/api/src/modules/application/me/notification/notification.service.ts` (`readableCategories`). Proposed disposition: risk accepted. Every `requirePerm` route has the same token-lifetime lag, and `docs/modules/notification/api.md` → Scope filter sets "from the token". Proposed fix if the user wants it later: read the role permissions in the service (one query per call).
- BE-SEC-02 Low: the recipient query has no row cap. A role with many accounts and the three keys gets one `createMany` of that size inside `PAYMENT_TX` (S22, D09). `apps/api/src/lib/notification.ts` (`notifyAccounts`). Proposed disposition: risk accepted. `flow.md#fan-out` sizes it at tens of rows; the query and the insert are single statements (no N+1). Proposed fix if accounts grow past hundreds: chunk `createMany` by 500 rows (D03 bulk rule).
- BE-SEC-03 Low: the category read keys exist twice: `PURCHASE_ORDER_PERMISSIONS` (purchase) and `CATEGORY_READ_KEY` (me). A new PO category would need both lists (A02, A08, drift risk, not an exploit). `me/notification/notification.service.ts`. Proposed disposition: risk accepted. Plan N3 requires that `me` does not import `purchase/internal`. Proposed fix: move the category-to-read-key map to `@erp/shared` (ARC task, contract change) and import it on both sides.
Remediation: dispositions (orchestrator, 2026-12-12).
- BE-SEC-01 risk accepted: `docs/modules/notification/api.md` → Scope filter sets "from the token", and every `requirePerm` route has the same token-lifetime lag.
- BE-SEC-02 fixed: commit c7d5c7758. `notifyAccounts` writes the rows with `createMany` in chunks of 500 (D03 bulk rule), still inside the caller's transaction. Test first (RED 1 fail of 10, then GREEN): `payment.notification.test.ts` "BE-SEC-02: 501 recipients are written in two createMany calls of 500 and 1 rows".
- BE-SEC-03 risk accepted: both maps are `Record<PurchaseOrderCategoryDTO, …>`, so a new category fails `tsc` in both; plan N3 keeps `me/` free of `purchase/internal`.
- Accepted file outside the ownership list: `apps/api/src/test/middleware/forbid-act-as.routes.test.ts` (one `BR8_ROUTES` line).
Re-review: HEAD c7d5c7758 (plus this record; only the BE-SEC-02 change since f5bf3a3d8): `bun run check:security -- --base 550d67f09 --head HEAD` -> exit 0, `security-quality: PASS (52 changed files, 1 security scope(s))`. After the fix: `bun run --cwd apps/api test src/test/purchase/po/payment/ src/test/me/` exit 0 (296 pass, 0 fail); `bun run --cwd apps/api typecheck` exit 0; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0 (conventions 0 error, arch 74 pass, typecheck). Earlier track checks at f5bf3a3d8: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0 (conventions 0 error, arch 74 pass, typecheck); `bun run --cwd apps/api test src/test/me/ src/test/middleware/forbid-act-as.routes.test.ts` exit 0 (367 pass, 0 fail); `bun run --cwd apps/api test src/test/purchase/po/payment/ src/test/purchase/po/term-document/ src/test/purchase/po/amend/ src/test/purchase/po/po.routes.test.ts src/test/purchase/po/po.service.test.ts src/test/purchase/po/po.supplier-payable.test.ts` exit 0 (496 pass, 0 fail). Status: PASS

Note for the gate: `scripts/check-security-quality.ts` needs the exact line `Status: PASS`. Files outside the BE ownership list that this track changed: `apps/api/src/test/middleware/forbid-act-as.routes.test.ts` (one line in `BR8_ROUTES`: the new `POST /api/app/me/notifications/:slug/read` carries `forbidActAs`, and the L181 list test compares the exact route list; without the line it fails). The orchestrator accepts or rejects this file.

## Scope of the walk

Routes reviewed: 3 new routes in `me/notification/notification.route.ts`, and the touched route `POST /:slug/payments` (fan-out added in its service).
- GET `/api/app/me/notifications`: authenticated only (S01 exception, `me/` self-service). `validate("query", QueryNotificationSchema)` (strict, `withListWindow`, `take` ≤ 500 by `zListTake`, default 50). The service filters by `account_id = token id` and `category IN readable`. Order `created_at DESC, id DESC`; `skip` and `take` bound.
- GET `/api/app/me/notifications/unread-count`: same scope, one `count`.
- POST `/api/app/me/notifications/:slug/read`: `forbidActAs`, then `validate("param")` (strict slug, 1–255). No body. `updateMany` with `where { slug, account_id, category in readable, read_at: null }`, then a scoped `findFirst`. No scope match gives 404.
- POST `/api/app/purchase/po/:slug/payments`: gate unchanged. The service calls `notifyAccounts` once, inside `PAYMENT_TX`, after the replay return.

## Business rules and tests (checklist 0)

| Rule | Test |
|---|---|
| BR31, AC37 | `payment.notification.test.ts` "AC37" |
| BR31, A15 | same file, "recipients are the accounts with every key" (no tracking read, suspended, pending, soft-deleted user get none) |
| BR31 system position | same file, "a system-position account without the keys gets none" |
| BR31, AC40 | same file, "AC40: a replay with the same key writes no new notification" |
| BR31, A16, AC41 | same file, "AC41" (neither actor nor target) |
| A14 | same file, "A14: cancelling a payment leaves its notifications" |
| BR31 atomicity | same file, "a payment that fails writes no notification" |
| D09 | same file, "D09: one recipient query and one createMany", repeat writes nothing (unique key + `skipDuplicates`) |
| BR32, AC39 | `notification.routes.test.ts` (list and count with a token that lost the import read) |
| BR32, AB4 | same file (import row not listed, not counted, mark read 404, row stays unread) |
| BR32, AB6 | same file (other account's slug 404, its `read_at` unchanged, no activity row) |
| AC45 | same file (act-as: GET list and count 200 with the target's rows; POST 403 `ACT_AS_BLOCKED`; row unread) |
| S01 exception, T02 | same file: 401 per route; no permission gives 200 empty, 0, or 404 on mark read, never 403 |
| Idempotent mark read | same file (first `read_at` kept, one activity row) |
| Order and take | same file (created_at DESC, id DESC with a tied created_at; take 50; page 2 take 2) |

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST `/me/notifications/:slug/read` | ok: no body; account from the token (S10) | ok: conditional `updateMany` (`read_at: null`), first `read_at` kept, one activity row | ok: no permission gives 404 for own rows (S01 exception) | ok: other account's slug 404, state unchanged (S05, AB6) | n/a | ok: `read_at` moves only null to time; no other column changes | n/a |
| GET `/me/notifications`, `/unread-count` | ok: query is strict; no account id param (422 test) | n/a (read) | ok: empty list or 0 | ok: own rows only; unreadable category hidden (AB4) | n/a | n/a | n/a |
| POST `/purchase/po/:slug/payments` (fan-out) | ok: recipients computed on the server from role keys; the body carries none | ok: replay returns before the insert and the fan-out; unique `(account_id, payment_id, type)` plus `skipDuplicates` (AC40) | ok: gate unchanged | ok: category read key decides the recipients (AB4) | n/a (no new field) | ok: a payment cancel keeps the rows (A14), no delete path | n/a |

## Coverage (owasp.md)

- Idempotency: not found. The record payment keeps its S11 key; a replay writes no notification (AC40, test). Mark read is a conditional write and needs no key (`api.md`).
- Race conditions: not found. Mark read uses `updateMany` with a `read_at: null` guard (no check-then-act). Fan-out runs under the PO row lock and the unique key.
- N+1: not found. Hand review: `notifyAccounts` runs one `findMany` and one `createMany` (counted by a test, D09). The list runs one `findMany` and one `count`.
- A01 Access control / API1 / API5 / API7: not found. Own-row scope on every query; out of scope gives 404. No `requirePerm` on `me/` routes by the S01 exception, with T02 tests. No outbound URL. Tenant: n/a (S09). See BE-SEC-01 (token lag, low).
- A02 Misconfiguration / API8: not found. No new env variable, no CORS or header change, no debug route.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No secret, token, or credential handled. Slugs use `randomUUID`.
- A05 Injection: not found. ORM queries only; no raw SQL; no user text in logs or headers; the activity text is a constant.
- A06 Insecure design / API6: not found. Recipients come from role keys on the server (A15, A16). Abuse-case walk done.
- A07 Authentication / API2: n/a. No auth or session change. Act-as keeps GET and refuses POST (`forbidActAs`).
- A08 Data integrity: not found. Mark read logs one activity row on a real change; the payment transaction writes payment and notifications together. A cancel leaves the rows (A14).
- A09 Logging and alerting: not found. `logActivity` on the one POST; no secret in logs. Alerting: no rule (as `owasp.md`).
- A10 Exceptional conditions: not found. `NotFoundError` for an unknown slug; no internal text in the response. A failed fan-out rolls back the payment (one transaction).
- API3 Object properties: not found. The response is a mapped DTO (`slug`, `type`, `message`, `po`, `payment`, `created_at`, `read_at`); no `id`, `account_id`, or `category`. The shared schema parses every response in the route tests.
- API4 Resource consumption: found, low (BE-SEC-02). The list has `take` ≤ 500 and a list window (`withListWindow`). The recipient set has no cap.
- API9 Inventory: n/a for the integration spec (no integration route). The Postman folder `Me / Notifications` is task T14 (ARC).
- API10 Third-party APIs: n/a. No outbound call.

### ✅ Checked, no issue

- Authorization: 3 `me/` routes (S01 exception) with T02 tests (401, own-row scope instead of 403, act-as 403 on the POST); the touched payment route keeps its gate.
- SQL and N+1: no raw SQL; counts of queries asserted for the helper; list bound by `take` and a fixed order.
- Fraud and integrity: no client-set field; no new money path; no update or delete path on notifications (the app never deletes; the account FK cascades).
