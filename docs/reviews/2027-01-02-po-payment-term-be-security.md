# Backend security review: Payment per term (T10)

Plan: `docs/plans/2027-01-02-po-payment-term.md`. Self-review by the builder (BE). It never closes the CODE gate.

Scope: apps/api/src/modules/application/purchase, apps/api/prisma, packages/shared/src/purchase/po, range d284b821c..bb8d3af11 (T4, T5, T8, T9, F1, F2)
Skill: backend-security-review
Findings: F1 (medium, S22, D10), F2 (low, S14); both fixed
Remediation: F1 fixed in adc26af2c; F2 fixed in bb8d3af11
Re-review: F1 and F2 checked again at bb8d3af11; `check:security --base d284b821c` gives `security-quality: PASS (54 changed files, 2 security scope(s))`

## Disposition

- F1 accepted and fixed in `adc26af2c`. `planPayment` refuses a new term at `PURCHASE_ORDER_PAYMENT_TERM_LIMIT` with 422 on
  `remainder_choice` (`api.md` row 10). It stores nothing. `KEEP` stays open. Tests cover both cases.
- F2 accepted and fixed in `bb8d3af11`. `PAYMENT_RECORDED.after` adds `term_slug`, `remainder_choice`, and `created_term`.
  `PAYMENT_CANCELLED.after` adds `removed_terms` (`flow.md`). The history reader and the timeline skip both types, so the new
  keys break no reader. Tests assert the keys.
- Coverage after the fixes: A06 and API4 (F1) and A09 (F2) have no open finding.

## Findings (as found at 3ee205b10)

### F1. A created term can take the PO past the 20-term limit of `Ubah PO` (medium, S22, D10)

`po/payment-term/payment-term.service.ts` inserts a term when `MOVE` passes the last open term. Nothing caps the term count.

- Risk: `AmendPaymentTermSchema` accepts at most 20 terms (`packages/shared/src/purchase/po/amend/amend.schema.ts:97`).
  A PO with 20 planned terms and one created term cannot send its full term list in `Ubah PO`.
- Risk: a payer can repeat small `MOVE` payments. Each one adds a term. Term reads and the allocation grow with no bound.
- Recovery: cancel the payments that created the terms.
- Proposed fix: in `planPayment`, refuse a `MOVE` that needs a new term when the PO already has 20 terms (422 on
  `remainder_choice`). Export the limit from `@erp/shared` and use it in both places. Add one test.
- This fix adds an error case. SA and ARC must approve the row in `api.md` first.

### F2. The change rows do not name the choice or the created and removed terms (low, S14)

`PAYMENT_RECORDED.after` has no `remainder_choice`, `term_slug`, or new term. `PAYMENT_CANCELLED.after` has no removed term.

- Risk: the cancel hard-deletes a created term (BR8). Its due date then has no audit record.
- Proposed fix: add `term_slug`, `remainder_choice`, and `created_term` (`slug`, `due_date`) to the record row. Return the
  removed terms from `reallocatePurchaseOrderTerms` and add them to the cancel row.
- Before the fix, check that the history reader accepts the new keys of `after`.

## Routes reviewed: 2 write routes and 1 read (no route file changed)

`POST /:slug/payments` and `POST /:slug/payments/:payment_slug/cancel` keep `requireAnyPerm` of the three pay keys, the param
validation, and the body validation. The service keeps `assertPurchaseOrderPermission(..., "pay")` under the PO row lock.
`GET /:slug` keeps its read keys. `Ubah PO` and split A/B change one SQL column each.

### Coverage (owasp.md)
- Idempotency: not found: the record path keeps its key and unique scope; the hash now includes `term_slug`, the choice, and the due date; tests cover replay and conflict; a replay creates no second term
- Race conditions: not found: the target check, the term insert, and the allocation run under the PO row lock; `(po_id, sort_order)` and `created_by_payment_id` are unique; a held-lock test covers a record against a cancel; the term document upload checks the term again under the same lock
- N+1: not found: hand review; the record path reads terms and payments once for the plan; the dormant-term delete is one read and one delete
- A01 Access control / API1 / API5 / API7: not found: a `term_slug` of another PO answers the same 422 as an unknown slug; no outbound URL
- A02 Misconfiguration / API8: n/a: no configuration change
- A03 Supply chain: n/a: no dependency change
- A04 Cryptography: n/a: no secret or token change
- A05 Injection: not found: the changed SQL stays in tagged templates; no new user value reaches SQL text or a log
- A06 Insecure design / API6: found: F1
- A07 Authentication / API2: n/a: unchanged
- A08 Data integrity: not found: the server computes the target, the choice, and the amounts; FK `ON DELETE RESTRICT` and a CHECK guard the new columns; only a created term with no money is deleted
- A09 Logging and alerting: found: F2
- A10 Exceptional conditions: not found: the new refusals are `ValidationError`; a document on a removed term answers 400 and rolls back
- API3 Object properties: not found: the strict request schema refuses unknown fields; the response adds a payment slug and an enum only
- API4 Resource consumption: found: F1
- API9 Inventory: n/a: no new route
- API10 Third-party APIs: n/a: none

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST `/:slug/payments` | ok (S10) | ok (S11) | ok (403) | ok (422) | ok (S12); F1 for many small `MOVE` | n/a | n/a |
| POST `.../cancel` | ok | ok (S11) | ok (403) | ok (404) | n/a | ok: the row stays with its note | n/a |

## Checks run

- `bun run --cwd apps/api test src/test/purchase/po/payment/ src/test/purchase/po/po.routes.test.ts`: 260 pass, 0 fail.
- `bun run --cwd apps/api test src/test/purchase/payment/ src/test/purchase/po/amend/ src/test/purchase/po/revision/ src/test/purchase/po/term-document/`: 529 pass, 0 fail.
- `bun run --cwd apps/api typecheck` and `bun run --cwd apps/api gate`: exit 0.
- `bun run check:parity`: exit 0.
- `bun run check:security -- --base d284b821c --head HEAD`: run after the commit of this file.

Status: PASS
