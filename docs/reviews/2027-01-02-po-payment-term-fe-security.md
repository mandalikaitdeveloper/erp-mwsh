# Frontend security review: payment per term (T15)

Plan: `docs/plans/2027-01-02-po-payment-term.md`. Self-review by the builder (FE). It never closes the CODE gate.

Scope: apps/web/src/features/purchase/po, range d284b821c..9a3adc6e4
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: first pass; no security fix was necessary
Status: PASS

## Entry points reviewed: 2 writes, 1 read (no route, service, or hook file changed)

- `/purchase/po/$slug` → `RecordPaymentDialog` → `useFormPurchaseOrderPayment` → `recordPurchaseOrderPayment` → `POST /api/app/purchase/po/:slug/payments` (`requireAnyPerm` of the category pay keys, `payment-term.route.ts:14`)
- `/purchase/po/$slug` → `CancelPaymentDialog` → `useFormPurchaseOrderPaymentCancel` → `POST .../payments/:payment_slug/cancel` (same keys, `payment-term.route.ts:15`)
- `/purchase/po/$slug` → `POPaymentTermRow` caption → the existing detail read

Verify after merge: the `be` track refuses a `term_slug` that is not the earliest open term (BR2), checks the PO category, adds the
new fields to the request hash, and requires `new_term_due_date` when it creates a term.

### Coverage (owasp.md)
- Idempotency: not found: the key lifecycle of the outcome layer is unchanged; `record-payment-dialog.key.test.tsx` passes. The new fields are part of the body of the same attempt
- Race conditions: not found in the browser: the body keeps `expected_version`; the dialog sends one request per submit. The server decides
- N+1: not found: the preview and the helper lines run on the loaded PO; no request per term
- A01 Access control / API1 / API5 / API7: not found: no new control, route, or redirect; the pay buttons keep `<Can perm={paymentPermission}>`
- A02 Misconfiguration / API8: n/a: no environment or header change
- A03 Supply chain: n/a: no dependency change
- A04 Cryptography: n/a: no token or secret
- A05 Injection: not found: React renders every text; no `dangerouslySetInnerHTML`
- A06 Insecure design / API6: not found: `term_slug` and `remainder_choice` are intents; the request holds no allocation, total, owner, or status
- A07 Authentication / API2: n/a: session code is unchanged
- A08 Data integrity: not found: the preview is display only; the response is the saved value
- A09 Logging and alerting: n/a: no log call
- A10 Exceptional conditions: not found: without a target term the submit button is disabled; the 422 text shows in the alert line
- API3 Object properties: not found: the strict `@erp/shared` schema holds the three new fields
- API4 Resource consumption: not found: the allocation runs on the terms of one PO
- API9 Inventory: n/a: no new route
- API10 Third-party APIs: n/a: none

## Elements, States, and permission matrix check (L230)

| `ui.md` row | Component | Result |
|---|---|---|
| Target line | `record-payment-dialog.tsx` | match; money reads `Rp10.000.000` (app format, L136), `ui.md` writes `Rp 10.000.000` |
| `Nominal`, `Bayar Lunas`, `Tanggal Bayar` | same | unchanged |
| `Sisa termin` radio group | `payment-remainder-choice.tsx` | match; the request sends `KEEP` when the group is hidden |
| Helper lines KEEP and MOVE | same | match |
| `Jatuh Tempo Termin Baru` | same | match (required; days before `Tanggal Bayar` disabled) |
| `Pratinjau alokasi` with the new term row | `payment-preview.ts` | match; the due date reads `1/4/2027`, as on the terms card |
| Submit body | `payment-form.schema.ts` | match |
| Alert line | `record-payment-dialog.tsx` | match (AC2 test) |
| Caption | `po-payment-term-row.tsx` | match; see note N1 |
| Cancel description line | `cancel-payment-dialog.tsx` | match |
| States: empty or 0; below, equal, above target | dialog | match (tests AC8, AC12) |
| State: amount above PO remaining | dialog | unchanged field error at submit |
| State: `Pindah` without a later open term | dialog | match (AC7 test) |
| State: no open term | dialog and terms card | match: the card hides the button; the dialog disables submit |
| Permission: `pay` and `read` | terms card, history | match: both buttons behind `<Can>` |
| Permission: `read` only | same | match: no button; the caption shows |
| Permission: no category key | route guard | unchanged |

## Notes (not security findings)

- N1: a created term has `planned_amount` 0. The terms card therefore also shows `Rencana Rp0` and the chip `Disesuaikan` on it
  (`po-payment-term-row.tsx`, `adjusted`). `ui.md` names only the caption. Proposed fix, if SA agrees: set `adjusted` to false
  when `created_by_payment_slug` is not null, and add one test.
- N2: a server 422 on `new_term_due_date` maps to a field that shows only when the browser also needs a new term. The two use the
  same allocation and `expected_version`, so a difference is not expected. Proposed fix, if wanted: show the message in the alert
  line when the field is hidden.
- Visual check of the terms card and both dialogs: pending, it runs in the QA live run (T19).

## Checked, no issue

- Tokens and Web Storage (FS02): not touched.
- URL data (FS11): no new search parameter.
- Redirects, uploads, exports, env values: not touched.
