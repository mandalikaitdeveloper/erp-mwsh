# PO discount backend security review

Scope: apps/api (purchase PO charge calculation, PO detail mapper, master charge category service, charge category seed), diff 5e6b5b6c..7749efad
Skill: backend-security-review
Findings: F1 low (S12): `chargeBreakdownFromRows` subtracts the discount from the subtotal through JS numbers. F2 low (docs, H05): README AB2 says 422 for an unknown top-level financials key; the route returns 400 `VALIDATION_ERROR`. No high or medium finding.
Remediation: none applied in this launch (orchestrator instruction). Proposed fixes are listed under each finding.
Re-review: pending. Re-check F1 after the fix with `src/test/purchase/po/po.discount.calc.test.ts`; re-check F2 when the docs task (T13) edits the README.
Status: PASS

## Routes reviewed

No route file changed. The touched modules hold 18 direct route registrations: `po.route.ts` (8), `approval/approval.route.ts` (4), `amend/amend.route.ts` (1), `charge-category.route.ts` (5).
Each registration keeps `requirePerm` or `requireAnyPerm` before `validate`. The PO writers keep the per-category check `assertPurchaseOrderPermission` after the PO row lock.

## Findings

### 🟡 F1 — float arithmetic in the breakdown landed cost (S12)

- File: `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts` (`chargeBreakdownFromRows`).
- The base of `landed_cost` is `subtotal.sub(discount?.amount ?? 0)`. `discount.amount` is a JS number from `toMoneyNumber`.
- Risk: low. The value is display-only and is not stored. `MAX_DOCUMENT_TOTAL` (9 × 10^13) keeps the cents below 2^53, so no rounding error occurs today. The code still breaks the "Decimal arithmetic, no float" rule.
- Proposed fix: sum the discount rows as `Prisma.Decimal` inside `chargeBreakdownFromRows` (or let `chargeDiscountFromRows` share a Decimal helper), and convert to a number only in the returned pair.

### 🟡 F2 — AB2 status code in the module docs (H05, docs)

- File: `docs/modules/purchase/po-discount/README.md` AB2 row.
- `PATCH /:slug/financials` validates with `validate("json", RequestPurchaseOrderFinancialsSchema, 400)`. An unknown top-level key such as `total_amount` returns 400 `VALIDATION_ERROR`, not 422.
- Risk: none for security; the key is refused. The docs and the Postman example could tell the FE the wrong status.
- Evidence: `src/test/purchase/po/po.discount.routes.test.ts` → "financials drops the unknown charge keys, and refuses an unknown top-level key" asserts a 4xx with `VALIDATION_ERROR`.
- Proposed fix: in T13, change the AB2 row to "400 `VALIDATION_ERROR`". Do not change the route status: other financials tests depend on 400.

## Coverage

- Idempotency: n/a. No new endpoint. The PO writers use `expected_version` (409 `STALE_PURCHASE_ORDER_VERSION`); submit and approve keep their `idempotency_key`.
- Race conditions: found, covered. Every PO writer takes `lockPurchaseOrder` first; BR3 runs after the lock on the recomputed subtotal (N3). The AB6 held-lock test proves the order. The deferred trigger is the database backstop (D13).
- N+1: not found. No `await` in a loop was added. The seed adds one query with an `OR` list; its existing per-row upsert loop is seed-only.
- A01 Access control / API1 / API5: no route or key changed. AB4 tests: an actor with another PO category key gets 403 `FORBIDDEN` on replace and financials, and nothing changes. Charge category PUT has 401 and 403 tests.
- A02 Misconfiguration / API8: n/a. No config, CORS, or header change.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a.
- A05 Injection: not found. The only raw SQL in the diff is in tests. Service queries stay Prisma ORM or tagged templates.
- A06 Insecure design / API6: found, covered. BR3 refuses a discount above the subtotal on every writer (draft create, replace, financials, submit, approve, amend, remainder cancel) with 422 `PO_DISCOUNT_EXCEEDS_SUBTOTAL` before commit.
- A07 Authentication / API2: n/a. The auth stack is unchanged.
- A08 Data integrity: found, covered. Totals, amounts, and the snapshot pair are server-computed (S10, AB2 tests). Discount amounts stay positive (S12). The BR6 IDR cap keeps every IDR total at 0 or more. The database `CHECK`s and the trigger back BR1–BR3.
- A09 Logging and alerting: no change. The controllers keep `logActivity`; amend's `AMENDED` row holds the treatment before and after (AC12).
- A10 Exceptional conditions: found, fixed in T8. A partial master update with `DISCOUNT` and `THIRD_PARTY` returned 500 from the DB `CHECK`; it now returns 422 `VALIDATION_ERROR`.
- API3 Object properties: `charge_discount` holds only an amount pair and is absent without a discount row (AC25).
- API4 Resource consumption: no new unbounded query. `charges` stays capped at 20 by the shared schema.
- API7 SSRF: n/a. No outbound call.
- API9 Inventory: no new route.
- API10 Third-party APIs: n/a.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /purchase/po | ok: charge `treatment`, `billed_by`, `amount` dropped (AB2) | ok: no stock or money posting | ok: 401 test | n/a: new draft | ok: 422 above subtotal (AB3); negative refused by the shared schema (AB1) | n/a | n/a |
| PUT /purchase/po/:slug | ok (AB2) | ok: `expected_version` | ok: 403 (AB4) | ok: 403 (AB4) | ok: 422, PO unchanged | n/a: draft only | n/a |
| PATCH /purchase/po/:slug/financials | ok: unknown top-level key refused (F2) | ok: `expected_version`; AB6 lock test | ok: 403 (AB4) | ok: 403 (AB4) | ok: 422, PO unchanged | n/a: draft only | n/a |
| PATCH /purchase/po/:slug/amend | ok: server snapshot (BR8) | ok: `expected_version` | ok: existing amend key tests | ok: existing tests | ok: 422 (AC5); 400 below paid (AC30) | ok: paid terms kept (AC29) | n/a |
| submit, approve, preview | ok: stored snapshots (BR9) | ok: existing `idempotency_key` | ok: existing tests | ok: existing tests | ok: 422 on approve (AC28) | ok: PO stays pending | n/a |
| PATCH /purchase/po/:slug/cancel | ok: stored snapshots (BR9) | ok: `expected_version` | ok: existing tests | ok: existing tests | ok: 422, no row changes (AC20) | ok: FIXED discount never changed (BR3a) | n/a |
| POST, PUT /master/charge-category | ok: merged-row check (AC9) | n/a: master data | ok: 401, 403 tests | n/a: global master | n/a | ok: no PO total changes (AB5) | n/a |
