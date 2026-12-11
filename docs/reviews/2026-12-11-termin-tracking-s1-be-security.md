# Security review: be track of termin-tracking S1

Date: 2026-12-11
Branch: feature/purchase-termin-tracking-be
Diff: `git diff 5ea4a77aa..HEAD -- apps/api/src/` (HEAD 8bc9d2693 before this record; T7 e8d5121e5, T8 0cecc750a, T9 f79fb2073, T10 8bc9d2693)
Position: BE
Checkpoint: T11 of docs/plans/2026-12-11-termin-tracking-s1.md (findings first; dispositions and the fix launch recorded below)

Scope: apps/api (purchase/po/payment-term, purchase/po/amend, purchase/internal, purchase/po detail read)
Skill: backend-security-review
Findings: 4 found, 0 open. Severity count: High 0, Medium 0, Low 4. Fixed: BE-SEC-01, BE-SEC-02, BE-SEC-03, BE-SEC-04 (BE-SEC-01, -03, -04 in T26, commit 405ddcc43; the risk acceptances below are superseded).
- BE-SEC-01 Low: `paid_on` has no lower bound. The allocation orders MANUAL payments by `paid_on`, so a payment dated before the others re-flows every later payment of the PO (BR2, S10, S12). `apps/api/src/modules/application/purchase/po/payment-term/payment-term.service.ts` (`recordPurchaseOrderPayment`, the `paid_on` guard).
- BE-SEC-02 Low: a `paid_on` sent as a date-time was cut to its UTC date, not its Asia/Jakarta date (S10, audit accuracy). Same function.
- BE-SEC-03 Low: no database constraint backs the rule "sum of active payments <= sum of term amounts" (BR3, D13). The service enforces it under the PO row lock. Same function.
- BE-SEC-04 Low: the cancel request carries no `idempotency_key` (S11, L222). A replayed cancel answers 409 `PAYMENT_ALREADY_CANCELLED`, not the first result. `payment-term.service.ts` (`cancelPurchaseOrderPayment`).
Remediation: dispositions (orchestrator, 2026-12-11).
- BE-SEC-01 risk accepted, not fixed: the allocation order by `paid_on`, then `created_at`, is the approved rule (README BR10, `flow.md#allocation` step 3). A lower bound on `paid_on` is not a requirement, and a `po_date` bound could refuse a real down payment. Evidence: `flow.md` Allocation step 3.
- BE-SEC-02 fixed: commit a3f316877. `recordPurchaseOrderPayment` stores `jakartaDay(body.paid_on)` (the existing helper of `purchase-order.shared.ts`); a date-only input keeps its day. Test first (RED), then GREEN: `payment.service.test.ts` "BE-SEC-02: a paid_on with a time part is stored as its Asia/Jakarta business day" (2026-12-01T18:30:00Z stores 2026-12-02; a 2027 date would hit the future-date guard, so the test uses a past date).
- BE-SEC-03 risk accepted with evidence: a cross-row sum cannot be a CHECK, and a constraint trigger would repeat the lock. Evidence: AB3 held-lock test and the parallel test (`payment.race.test.ts`), the test "stored terms always equal the allocation of the active payments" (`payment.service.test.ts`), and `reallocatePurchaseOrderTerms` throwing a plain `Error` (generic 500, no state written) when payments exceed the term total.
- BE-SEC-04 risk accepted with evidence: the cancel is a conditional state change (status guard, `updateMany` with a `count` check, `expected_version`), and a second cancel changes nothing. The 409 `PAYMENT_ALREADY_CANCELLED` is in `api.md` and in `payment.routes.test.ts` and `payment.service.test.ts`.
Amendment 1 (T26, commit 405ddcc43; test first, RED 21 fail, then GREEN):
- BE-SEC-01 fixed (bound revised in the FIX of T26, commit f9fda7c4f; CODE review A1 fe r1 F1): `recordPurchaseOrderPayment` refuses `paid_on` before the Asia/Jakarta day of `purchase_orders.created_at` with 422 at `paid_on`, "Tanggal bayar tidak boleh sebelum PO dibuat" (A12). The bound is no longer the PO date, because the PO date can be in a later month. The creation day itself is accepted. Tests: `payment.service.test.ts` and `payment.routes.test.ts` (AC1b: PO created 2026-11-04 with PO date 2026-12-01 accepts 2026-11-04 and refuses 2026-11-03).
- BE-SEC-03 fixed: the database guard exists (T25 migration, `purchase_order_payments_total_guard`). Both payment writes map its commit error (check_violation 23514) to 409 `PAYMENT_TOTAL_EXCEEDED`, never a 500 (`isPaymentTotalGuardError`). Test: "payment total guard error (BE-SEC-03)" forces the guard with two direct inserts in one Prisma transaction and checks the real error is recognised. A service call cannot reach the guard on its own, because the PO row lock and the remaining-payable check come first; the T25 migration test covers the guard itself.
- BE-SEC-04 fixed: the cancel takes `idempotency_key`; it stores `cancel_idempotency_key` and `cancel_request_hash` (hash of `{note, expected_version}`) on the cancelled row in the same write. Same key and payload: 200, current detail, no write, no second activity row. Same key and other payload: 409 `IDEMPOTENCY_CONFLICT`. Other key on a cancelled row: 409 `PAYMENT_ALREADY_CANCELLED`. Tests: AC8b in `payment.service.test.ts`, `payment.routes.test.ts`, and the parallel same-key test in `payment.race.test.ts` (one cancel, one change row).
- FE F3: the record answer and its replay carry `recorded_payment { slug, first_term_slug }` (first term the new payment paid into; null when none).
Re-review (Amendment 1): HEAD 405ddcc43: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0; `bun run --cwd apps/api test src/test/purchase/` exit 0 (1473 pass, 0 fail, before the guard test; payment folder 99 pass).
Re-review: HEAD 9ec88cc3c (plus this record; CODE r1 fixes are test-only: Decimal money sums, non-IDR detail values, cancel status and change-row tests; no production code changed): `bun run check:security -- --base cedb25ccb --head HEAD` -> exit 0, `security-quality: PASS (54 changed files, 1 security scope(s))`. Final track checks: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0 (conventions 0 error, arch 74 pass, typecheck); `bun run --cwd apps/api test src/test/purchase/` exit 0 (1455 pass, 0 fail); `bun run --cwd packages/shared test` exit 0 (2410 pass); `bun run check:parity` exit 0. Earlier full parallel suite at 8bc9d2693: 9968 pass.
Status: PASS

Note for the gate: `scripts/check-security-quality.ts` needs the exact line `Status: PASS`. Every finding has a disposition (fixed, or risk accepted with evidence). Files outside the BE ownership list that this track changed: `apps/api/src/test/setup.ts` only (one `purchaseOrderPayment.deleteMany()` line, L144; accepted by the orchestrator).

## Scope of the walk

Routes reviewed: 2 new routes in `payment-term.route.ts`, and the touched routes of `po` and `amend` (the PO detail read, `PATCH /:slug/amend`).
- POST `/:slug/payments`: `requireAnyPerm(fragrance, import, local pay)` first, then `validate("param")` and `validate("json", RequestPurchaseOrderPaymentCreateSchema)` (strict). The service checks the category pay key (`assertPurchaseOrderPermission`, action `pay`).
- POST `/:slug/payments/:payment_slug/cancel`: same gate, `RequestPurchaseOrderPaymentCancelSchema` (strict, note 1–500).
- Removed: PATCH `/:slug/payment-terms/:term_slug/pay` and `/unpay` (route tests prove 404 for a system token).
- GET `/:slug` (detail): `payments`, `payment_summary`, and the four term fields added; the list response is unchanged.
- PATCH `/:slug/amend`: lock of every term with a payment, plan re-base, allocation.

## Business rules and tests (checklist 0)

| Rule | Test |
|---|---|
| BR1, BR3, AC5, AC6 | `payment.service.test.ts` (refusals), `payment.routes.test.ts` (AC5, AC6) |
| BR2, BR5–BR7, AC1–AC4 | `payment.service.test.ts` (allocation) |
| BR4, AC7 | `payment.service.test.ts` (whole remaining) |
| BR8, AC14 | `payment.service.test.ts` (USD at 15.555,55; IDR total unchanged) |
| BR9 | status asserts in the allocation, cancel, and amend tests |
| BR10, AC8, AC9, AC10 | `payment.service.test.ts` (cancel), `payment.routes.test.ts` (AC9, AC10) |
| BR11, AC11, AC12 | service and route tests (status, category) |
| BR13, AC15 | `payment.service.test.ts` (amend interaction), `amend.terms.test.ts` |
| AB1 | `payment.routes.test.ts` (strict body) |
| AB2 | service (replay, parallel same key) and route (replay 201, one activity row) tests |
| AB3, AB5 | `payment.race.test.ts` (held lock) |
| AB4 | route and service tests (other category 403, nothing stored) |
| BR12, AC13 | migration track (T4), not this track |

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /:slug/payments | ok: strict body, server computes allocation, IDR, status, actor (S10) | ok: key + hash under the PO lock, one effect (S11, AB2) | ok: 403 without the category pay key (AB4) | ok: 404 unknown PO | ok: <= 0, > 2 decimals, > remaining are 422, no row (S12, D13) | ok: ledger append-only | n/a |
| POST /:slug/payments/:payment_slug/cancel | ok: strict body, note required | ok: no key; second cancel is 409, risk accepted (BE-SEC-04) | ok: 403 | ok: payment of another PO is 404 | n/a | ok: row stays CANCELLED with note, actor, time (S13, S17) | n/a |
| PATCH /:slug/amend | ok: locked term amount, date, position refused | ok: existing amend key | ok: amend key | ok | ok | ok: a term with a payment is never deleted (FK Restrict) | n/a |

## Checked, no issue

- Authorization: 2 routes gated with `requireAnyPerm` first (BSEC001) and the category key in the service; T02 sets: 401, 403 (read-only, no key, other category), success, 422, 404, 409 in `payment.routes.test.ts` and the generic matrix in `po.routes.test.ts`.
- Scope (S05): the payment is read with `slug` and `po_id` together, so a payment of another PO is 404.
- SQL and N+1: raw SQL is tagged templates only (`reallocatePurchaseOrderTerms`, amend re-base). The allocation writes all terms in one statement; the detail reads the ledger with the PO query. A test proves the ledger query count does not grow with the payments (D09).
- Input: amount, note, key, version have bounds in the strict shared schemas; no `z.coerce`; no float money in the service (R013 gate: 0 error).
- Data exposure: the response maps Decimal to numbers; actors are emails as every PO actor field; no secret in the change rows or the activity text (the activity text carries the PO number only).
- Errors: an inconsistent ledger throws a plain `Error` that the error handler renders as a generic 500; no Prisma text reaches the client.
- Fraud and integrity: server computes allocation, IDR amounts, status, and actor (S10); key scope is PO + actor with a unique index and a request hash (S11); positive amounts with CHECK (D13); append-only ledger, cancel by status (S13, S17); stale version is 409 (D12); lock order is PO row first, then reads (D14, N1).
- Change rows `PAYMENT_RECORDED` and `PAYMENT_CANCELLED` carry before and after versions and the payment slug; the timeline mapper skips them (the history shows the ledger).

### Coverage (owasp.md)
- Idempotency: found: create has key + request hash + unique index in the effect transaction, replay and conflict and parallel tests exist. Cancel has no key (BE-SEC-04, risk accepted).
- Race conditions: found: PO row lock, version check, conditional cancel write; held-lock and parallel tests (AB3, AB5). The sum rule has no DB constraint (BE-SEC-03, risk accepted).
- N+1: not found: terms written in one statement; ledger read with the PO query; query-count test; no `await` in a loop (D09).
- A01 Access control / API1 / API5 / API7: not found: both routes gated; category key in the service; payment of another PO is 404; no user URL.
- A02 Misconfiguration / API8: not found: no config, CORS, or header change; no new public route.
- A03 Supply chain: n/a: no dependency change (`check:audit` not needed).
- A04 Cryptography: n/a: no secret, key, or hash of a credential. The request hash is sha256 of the business payload.
- A05 Injection: not found: tagged-template SQL; the note is stored and returned as data; no user value in a log message.
- A06 Insecure design / API6: found: BE-SEC-01 and BE-SEC-03 (both risk accepted).
- A07 Authentication / API2: n/a: no auth change.
- A08 Data integrity: not found: ledger append-only, change rows per write, activity log per write (none for a replay), CHECK constraints from T4.
- A09 Logging and alerting: not found: one activity row per write; no secret in the text. No alerting rule exists (repo gap, unchanged).
- A10 Exceptional conditions: not found: `AppError` subclasses for every refusal; the only plain `Error` marks a broken invariant.
- API3 Object properties: not found: strict request schemas refuse term amounts, status, source, and IDR amounts; response DTOs only.
- API4 Resource consumption: not found: bounded schemas; one write statement for the terms; no new list.
- API9 Inventory: n/a for this track: the Postman collection and docs are T19 (ARC).
- API10 Third-party APIs: n/a: no outbound call.
Re-review (CODE A1 be r1 fixes): `first_term_slug` is stored on the payment row in the create transaction; the record replay reads the stored value (S11, also after a cancel). A service test now drives the commit-time guard through `recordPurchaseOrderPayment` and asserts 409 `PAYMENT_TOTAL_EXCEEDED` (T02). `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0; `bun run --cwd apps/api test src/test/purchase/` exit 0 (1475 pass, 0 fail).

Re-review (CODE A1 be r2 fix F1): the test DDL probe (temporary function and trigger, `$executeRawUnsafe`) is removed. The pure helper `mapPaymentGuardError` (exported from `payment-term.service.ts`, called by both service catch blocks) is unit-tested with three Prisma/adapter-pg check_violation shapes and with unrelated errors (other message, other SQLSTATE, plain Error). The T25 migration test proves the guard itself. `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0; `bun run --cwd apps/api test src/test/purchase/po/payment/` exit 0 (102 pass, 0 fail).
