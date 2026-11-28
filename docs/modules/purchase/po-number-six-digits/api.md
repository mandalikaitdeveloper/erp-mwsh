# Purchase — PO and receipt number with six digits — API

Status: implemented ([plan](../../../plans/2026-11-26-po-number-six-digits.md))

No new endpoint and no new permission key. The changes are to existing endpoints and to the
`@erp/shared` number schemas.

## Changed endpoints

| Method | Path | Change | Permission (unchanged) | Rule |
|---|---|---|---|---|
| POST | `/api/app/purchase/po/:slug/approve` | The issued `po_number` has 6 sequence digits; cap 999999 | Category approve key | BR1, BR3 |
| POST | `/api/app/purchase/po/:slug/submit` | Flag-off publish issues a 6-digit number in the same way | Category order key | BR1, BR3 |
| PATCH | `/api/app/purchase/po/:slug/amend` | A manual `po_number` has 6 digits; an equivalent number of another PO is taken (409); an automatic number of another month has 6 digits | `purchase:po:<category>:amend` | BR1, BR6, BR7, BR8 |
| GET | `/api/app/purchase/po` | `sort_by=po_number` orders by month, then by sequence value | Category read key | BR9 |
| QC incoming actions that post a Purchase receipt (`qc/incoming`, `incoming.service.ts:802`, `:1167`) and the receipt reversal (`receipt.service.ts:447`) | — | The issued `receipt_number` has 6 sequence digits; cap 999999 | Existing keys | BR2, BR3 |

The response shapes do not change. A stored number keeps its width: old numbers have 4
digits, new numbers 6 (BR5). The integration API v1 does not change: its path parameter
accepts any number of 1–20 characters, and the retired-number lookup resolves an old number
after an amend (BR7). Consumer: the QC app (external, not built yet; it reads `po_number` as
text of up to 20 characters).

## Contract changes (`packages/shared/src/purchase/po/po-date-rule.ts`)

| Schema | Accepts | Used by | Rule |
|---|---|---|---|
| Stored PO number schema (the current `PurchaseOrderNumberSchema`, widened) | Any stored number: text of 1–20 characters (`PO-YYYYMM-NNNN`, `PO-YYYYMM-NNNNNN`, and legacy formats such as `POI20261003001`). It validates no format, because it reads history | `PurchaseOrderAmendAuditSchema.po_number` (response, and the persisted audit read by the timeline) | BR5, AC21 |
| Manual PO number schema (new) | `PO-YYYYMM-NNNNNN` only, month 01–12, `000001`–`999999`; message "Format nomor PO: PO-YYYYMM-NNNNNN" | `RequestPurchaseOrderAmendSchema.po_number` (request) | BR6 |

The change is additive for responses (wider) and narrower for the amend request. The web app
changes in the same branch, so no client sends a 4-digit manual number after the release.

## Error cases (changed rows only)

| Case | Status | Field | Message |
|---|---|---|---|
| Manual number not `PO-YYYYMM-NNNNNN` | 400 `VALIDATION_ERROR` | `po_number` | "Format nomor PO: PO-YYYYMM-NNNNNN" |
| Manual number equivalent to a current or retired number of another PO | 409 | `po_number` | "Nomor PO sudah dipakai" (existing) |
| PO sequence over 999999 | 409 | — | "Nomor dokumen bulan ini sudah melebihi batas (999999)" |
| RCV sequence over 999999 | 409 `PURCHASE_DOCUMENT_SEQUENCE_EXHAUSTED` | — | "Nomor receipt bulanan sudah habis" (existing) |

The service check of the month (`assertManualNumberMonth`) keeps 422 for a direct caller; its
message changes to the 6-digit form.
