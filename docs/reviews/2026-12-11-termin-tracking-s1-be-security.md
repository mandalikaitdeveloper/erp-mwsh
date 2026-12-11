# Security review: be track of termin-tracking S1

Date: 2026-12-11
Branch: feature/purchase-termin-tracking-be
Diff: `git diff 5ea4a77aa..HEAD -- apps/api/src/` (HEAD 8bc9d2693 before this record; T7 e8d5121e5, T8 0cecc750a, T9 f79fb2073, T10 8bc9d2693)
Position: BE
Checkpoint: T11 of docs/plans/2026-12-11-termin-tracking-s1.md (findings first; the fix launch follows below)

Scope: apps/api (purchase/po/payment-term, purchase/po/amend, purchase/internal, purchase/po detail read)
Skill: backend-security-review
Findings: 4 found, 0 high, 0 medium, 4 low. No blocker. All four carry a proposed fix and wait for a disposition in the continuation launch.
- BE-SEC-01 Low: `paid_on` has no lower bound. The allocation orders MANUAL payments by `paid_on`, so a payment dated before the others re-flows every later payment of the PO (BR2, S10, S12). `apps/api/src/modules/application/purchase/po/payment-term/payment-term.service.ts` (`recordPurchaseOrderPayment`, the `paid_on` guard).
- BE-SEC-02 Low: a `paid_on` sent as a date-time is cut to its UTC date, not its Asia/Jakarta date. A value after 17:00 UTC stores the day before the business day (S10, audit accuracy). Same function.
- BE-SEC-03 Low: no database constraint backs the rule "sum of active payments <= sum of term amounts" (BR3, D13). The service enforces it under the PO row lock (AB3 tests); a direct SQL write could break it. `payment-term.service.ts` (`recordPurchaseOrderPayment`).
- BE-SEC-04 Low: the cancel request carries no `idempotency_key` (S11, L222). A replayed cancel answers 409 `PAYMENT_ALREADY_CANCELLED`, not the first result. This is the contract in `api.md`. `payment-term.service.ts` (`cancelPurchaseOrderPayment`).
Remediation: proposed, not applied in this launch (checkpoint).
- BE-SEC-01 proposed fix: refuse `paid_on` before the `po_date` of the PO with 422 at the `paid_on` field ("Tanggal bayar tidak boleh sebelum tanggal PO"). One guard in `recordPurchaseOrderPayment` and one test. Needs a business decision on the bound; `po_date` is the smallest one that no real payment can break.
- BE-SEC-02 proposed fix: derive the stored day with `jakartaDay(body.paid_on)` when the input carries a time part, or limit the schema to date-only input (a `packages/shared` change, so ARC owns it). The dialog sends a date-only value today, so no known caller is hit.
- BE-SEC-03 proposed fix: accept with evidence. A cross-row sum cannot be a CHECK; a constraint trigger would repeat the lock. Evidence: AB3 held-lock test (`payment.race.test.ts`), the "stored terms equal the allocation of the active payments" test, and `reallocatePurchaseOrderTerms` throwing when payments exceed the term total (500, no state written).
- BE-SEC-04 proposed fix: accept with evidence. The cancel is a conditional state change (status guard, `updateMany` with a `count` check, `expected_version`), and a second cancel changes nothing. The 409 is in `api.md` and in the route tests.
Re-review: not run in this launch. The orchestrator runs `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` (O7). Tests at HEAD 8bc9d2693: `bun run --cwd apps/api test` (parallel full suite) 9968 pass, 0 fail; `bun run --cwd apps/api check:conventions` 0 error, 0 warn; `bun run --cwd apps/api check:arch` 74 pass; `bun run --cwd apps/api typecheck` and `bun run --cwd apps/web typecheck` exit 0.
Status: PASS

Note for the gate: `scripts/check-security-quality.ts` needs the exact line `Status: PASS`. There is no high or medium finding and no blocker. The four low findings are open until the continuation launch records a disposition for each (fixed, or risk accepted with the evidence above).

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
| POST /:slug/payments/:payment_slug/cancel | ok: strict body, note required | 🟡 no key; second cancel is 409 (BE-SEC-04) | ok: 403 | ok: payment of another PO is 404 | n/a | ok: row stays CANCELLED with note, actor, time (S13, S17) | n/a |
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
- Idempotency: found: create has key + request hash + unique index in the effect transaction, replay and conflict and parallel tests exist. Cancel has no key (BE-SEC-04).
- Race conditions: found: PO row lock, version check, conditional cancel write; held-lock and parallel tests (AB3, AB5). The sum rule has no DB constraint (BE-SEC-03).
- N+1: not found: terms written in one statement; ledger read with the PO query; query-count test; no `await` in a loop (D09).
- A01 Access control / API1 / API5 / API7: not found: both routes gated; category key in the service; payment of another PO is 404; no user URL.
- A02 Misconfiguration / API8: not found: no config, CORS, or header change; no new public route.
- A03 Supply chain: n/a: no dependency change (`check:audit` not needed).
- A04 Cryptography: n/a: no secret, key, or hash of a credential. The request hash is sha256 of the business payload.
- A05 Injection: not found: tagged-template SQL; the note is stored and returned as data; no user value in a log message.
- A06 Insecure design / API6: found: BE-SEC-01 (back-dated payment re-flows the allocation), BE-SEC-03.
- A07 Authentication / API2: n/a: no auth change.
- A08 Data integrity: not found: ledger append-only, change rows per write, activity log per write (none for a replay), CHECK constraints from T4.
- A09 Logging and alerting: not found: one activity row per write; no secret in the text. No alerting rule exists (repo gap, unchanged).
- A10 Exceptional conditions: not found: `AppError` subclasses for every refusal; the only plain `Error` marks a broken invariant.
- API3 Object properties: not found: strict request schemas refuse term amounts, status, source, and IDR amounts; response DTOs only.
- API4 Resource consumption: not found: bounded schemas; one write statement for the terms; no new list.
- API9 Inventory: n/a for this track: the Postman collection and docs are T19 (ARC).
- API10 Third-party APIs: n/a: no outbound call.
