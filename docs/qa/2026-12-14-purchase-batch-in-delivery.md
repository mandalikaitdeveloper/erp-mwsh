# QA report: Purchase module, batch in delivery and QA fixes

Date: 2026-12-14
Branch: bugfix/purchase-batch-in-delivery-qa-fixes (base: main after PR #927)
Plan: docs/plans/2026-12-14-purchase-tracking-batch-packing-list-pr.md (T3)
Environment: clone database, own Redis and MinIO, Sonnet browser runners, DB cross-checks with psql.

Status: PASS

## Black box (round 2, after the fixes)

| Segment | Scope | Result |
|---|---|---|
| S2 | Manual PO, charges and terms, approval, correction, approve | PASS |
| S3 | Import PO in CNY (rate lock 2.778,15, total IDR Rp56.396.445), Fragrance PO (prefix PFO, rate lock) | PASS (fragrance prefix was missing in the QA environment; set, then PASS) |
| S4 | Amend, payments, cancel payment, LUNAS, renumber | PASS |
| S5 | PO Tracking batches: split, finish, undo, delete, history, remark | PASS |
| S6 | PO Delivery, shipments, Packing List, over-shipment refused, **batch in delivery is read only** (UI and API 422 `QUANTITY_ALREADY_SHIPPED`) | PASS |
| S7 | QC Incoming: receipt, count, decision, REJECT follow-up (replace, close short), correction | PASS |

## White box

PB-BR7 (revised): a finished batch that holds shipped quantity refuses days, quantity, note, Batalkan Selesai and delete with 422; a no-op save is answered; the response carries `in_delivery`. Tests: `tracking.batch.test.ts` (33), `tracking.batch-shared.test.ts` (20). The guard runs inside the PO lock, so a shipment and a batch write cannot race.

## Findings left on purpose

- Negative OUTSTANDING and `HAMPIR SELESAI`: workbook formulas (termin-tracking BR23).
- A PO shipped in full leaves the Produksi tab (BR23); it stays in PO Delivery and Riwayat.
- `Tutup kurang` raises Diterima by the closed quantity (receipt-flow).
- Fragrance number `PFO<DDMMYYYY>-<seq>`: its own documented format (po-number-format).
- Partial payment settles the term at the paid amount (ledger model).
- Not fixed, low: no `Semua status` option in the QC incoming filter; a document of a cancelled payment stays on the term; PO version rises on each save; `Dalam QC` stays 0 until physical receipt.

## Sign-off

QA: PASS on the final commit. Merge decision and deploy stay with the user.
