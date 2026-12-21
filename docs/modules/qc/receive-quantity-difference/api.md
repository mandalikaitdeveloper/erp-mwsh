# QC receive with a quantity difference — API

Status: planned. Delta on `POST /api/app/qc/incoming/:slug/receive` ([lot-inspection api](../lot-inspection/api.md)) and
`GET /api/app/me/notifications` ([notification api](../../notification/api.md)). No new endpoint and no new permission key.

## Endpoints

| Method | Path | Change | Permission | Consumer |
|---|---|---|---|---|
| POST | `/api/app/qc/incoming/:slug/receive` | item field `confirm_over_tolerance`; the 110% refusal becomes a confirmation; the receive writes the notification | unchanged: `qc:incoming:receive` + PO category `receive` | `Terima Fisik` dialog |
| GET | `/api/app/me/notifications` | new type `QC_RECEIVE_DIFFERENCE` with `receive_difference` | unchanged: self-service, own rows, readable categories (BR32) | Popover `Notifikasi` |

## Receive request — delta

`QCIncomingItemInputSchema` (`packages/shared/src/qc/incoming/incoming.schema.ts`) gets one optional field. The receive route
picks it next to `received_qty` and `over_receipt_reason`.

| Field | Rule | Source |
|---|---|---|
| `items[].confirm_over_tolerance` | optional boolean. The user accepted a received total above 110% of the reference of this item (BR3). Ignored at or below 110% | same name as the count field (lot-inspection BR25) |

The check per item runs in this order, on the total of the item's batches (BR26 basis, unchanged):

1. Reference ≤ 0 → 400 `QC_QUANTITY_MISMATCH` (unchanged, `NO_REMAINING`).
2. Total above the reference and a batch without a reason → 400 `QC_QUANTITY_MISMATCH` "Alasan kelebihan terima wajib diisi
   untuk item PO …" (BR2, AB2: the confirmation never replaces the reason).
3. Total above 110% of the reference and no `confirm_over_tolerance` → 422 `QC_RECEIVE_CONFIRMATION_REQUIRED` (BR3).
   The service collects every such item first, then throws once.

## Errors — delta

| Status | Code | When |
|---|---|---|
| 400 | `QC_QUANTITY_MISMATCH` | No longer for "above 110%". Stays for no reference and for a missing reason |
| 422 | `QC_RECEIVE_CONFIRMATION_REQUIRED` (new) | An item above 110% without the confirmation. Message "Jumlah diterima lebih dari 110% jumlah dikirim. Konfirmasi dulu, lalu simpan lagi." `details.items[]`: `po_item_slug`, `reference_qty`, `received_qty` |

The 422 is a `ValidationError` like `QC_COUNT_CONFIRMATION_REQUIRED`
(`apps/api/src/modules/application/qc/incoming/internal/incoming-count-posting.shared.ts:65-70`). It writes nothing: the
check runs before the receipt number and the stock posting.

## Notification list — delta

| Field | Source |
|---|---|
| `type` | adds `QC_RECEIVE_DIFFERENCE` |
| `message` | `NOTIFICATION_MESSAGE.QC_RECEIVE_DIFFERENCE` = "Selisih terima fisik QC" (`@erp/shared`, not stored) |
| `receive_difference` | null for the other types. Object: `transport_method`, `shipment_reference` (both null without a shipment), `items[]` |
| `receive_difference.items[]` | one row per differing item, in the order of the Incoming items: `item_name`, `unit`, `reference_qty`, `received_qty` (0 when absent), `difference_qty` (`received_qty − reference_qty`), `is_absent` |

The read derives the items from the receipt (data.md → Read). `ResponseNotificationSchema.superRefine` checks one source
per type: `payment` for `PO_PAYMENT_RECORDED`, `count_difference` for `QC_COUNT_DIFFERENCE`, `receive_difference` for
`QC_RECEIVE_DIFFERENCE`.

## Activity log

Unchanged. The receive handler already logs; the notification is part of the same write.

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-21 | `QCIncomingItemInputSchema.confirm_over_tolerance` (optional); error code `QC_RECEIVE_CONFIRMATION_REQUIRED`; `NotificationType` + `QC_RECEIVE_DIFFERENCE`; `NotificationReceiveDifferenceSchema`; `ResponseNotificationSchema.receive_difference` | no: additive fields and values. A refused request above 110% now gets 422 instead of 400 | planned |
