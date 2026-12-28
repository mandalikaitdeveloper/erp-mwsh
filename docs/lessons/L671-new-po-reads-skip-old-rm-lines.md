# L671 — Apply the item-only PO filter of po-qc-items BR3 in every new PO read

Date: 2026-12-28 · Area: backend · Source: browser · Status: active
Keywords: po-qc-items, BR3, item_id, rm_id, legacy, payment, reminder, list, count, 404

## Symptom

In the PU5 live browser QA, the payment page listed a PO with an old `rm_id` line. Its `No. PO` link, `Unggah Invoice`, and `Catat Pembayaran` answered 404, and the cards counted its money (QA finding Q2, medium).

## Cause

po-qc-items BR3 hides a PO with an old `rm_id` line on `staging` until S12. The PO detail and the payment record apply that rule. The new payment reads and the reminder job did not. The design named BR1 statuses only.

## Rule

A new list, count, or job over purchase orders skips a PO with an old rm_id line (po-qc-items BR3).

## Guard

`ITEM_PO_ONLY_WHERE` in `purchase/internal/purchase-order.shared.ts` is the shared filter. The old `rm_id` line tests in `payment.service.test.ts` and `payment-reminder.service.test.ts` fail when a read drops it. Payment README BR1 names the rule.

## Evidence

Fix `618c30eb39`, merge `fb44c8d54c`; `docs/qa/2026-12-28-purchase-payment.md` finding Q2.
