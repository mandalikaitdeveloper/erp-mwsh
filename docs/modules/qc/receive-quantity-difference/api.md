# QC receive with a quantity difference — API

Status: implemented. Delta on `POST /api/app/qc/incoming/:slug/receive` ([lot-inspection api](../lot-inspection/api.md)) and the
notification endpoints ([notification api](../../notification/api.md)). No new endpoint and no new permission key.

## Endpoints

| Method | Path | Change | Permission | Consumer |
|---|---|---|---|---|
| POST | `/api/app/qc/incoming/:slug/receive` | item field `confirm_over_tolerance`; the 110% refusal becomes a confirmation; the receive stores the reference and writes the notification | unchanged: `qc:incoming:receive` (route) and the PO category `read` and `receive` keys (service, `qc.shared.ts:74-79`) | `Terima Fisik` dialog |
| GET | `/api/app/me/notifications` | new type `QC_RECEIVE_DIFFERENCE` with `receive_difference` | unchanged: self-service, own rows, readable categories (notification BR32) | Popover `Notifikasi` |
| POST | `/api/app/me/notifications/:slug/read` | the same `ResponseNotificationDTO`, so the same `receive_difference` | unchanged | bell row click (`apps/web/src/features/me/notification/notification.service.ts`) |

## Receive request — delta

`QCIncomingItemInputSchema` (`packages/shared/src/qc/incoming/incoming.schema.ts`) gets one optional field. The receive
payload (`ReceiveItemSchema`, `apps/api/src/modules/application/qc/incoming/internal/incoming-receive.shared.ts:6-8`)
picks it.

| Field | Rule | Source |
|---|---|---|
| `items[].confirm_over_tolerance` | optional boolean. The user accepted a total above 110% of the reference of this row's PO item (BR3). Ignored at or below 110% | same name as the count field (lot-inspection BR25) |

The check per PO item runs on the total of its batch rows (BR26 basis, unchanged), in this order:

1. Reference ≤ 0 → 400 `QC_QUANTITY_MISMATCH` (unchanged, `NO_REMAINING`).
2. Total above the reference and a batch row without a reason → 400 `QC_QUANTITY_MISMATCH` "Alasan kelebihan terima wajib
   diisi untuk item PO …" (BR2, AB2: the confirmation never replaces the reason).
3. Total above 110% of the reference and a batch row without `confirm_over_tolerance: true` → collected. After the loop,
   one 422 `QC_RECEIVE_CONFIRMATION_REQUIRED` lists every collected item (BR3, AC17).

The checks run after the replay check and before the receipt number, so a refusal writes nothing.

Idempotency (S11): `confirm_over_tolerance` joins the item hash (`incoming.receive.service.ts:89-99`) only when it is
`true`. An old key keeps its hash. The same key with another confirmation answers 409 `IDEMPOTENCY_CONFLICT` (AC18).

## Errors — delta

| Status | Code | When |
|---|---|---|
| 400 | `QC_QUANTITY_MISMATCH` | No longer for "above 110%". Stays for no reference and for a missing reason |
| 422 | `QC_RECEIVE_CONFIRMATION_REQUIRED` (new) | An item above 110% without the confirmation on every batch row. Message "Jumlah diterima lebih dari 110% jumlah dikirim. Konfirmasi dulu, lalu simpan lagi." `details.items[]`: `po_item_slug`, `reference_qty`, `received_qty` |
| 409 | `IDEMPOTENCY_CONFLICT` | unchanged; now also when only the confirmation differs from the stored request |

The 422 is a `ValidationError` like `QC_COUNT_CONFIRMATION_REQUIRED`
(`apps/api/src/modules/application/qc/incoming/internal/incoming-count-posting.shared.ts:65-70`). The web client lists it
in `RECEIVE_POST_REPLAY_CODES` (`apps/web/src/features/qc/incoming/use.incoming.ts:93-104`): it comes after the replay
check, so a resend answered with it did not commit (FS12, AC19).

## Notification response — delta

| Field | Source |
|---|---|
| `type` | adds `QC_RECEIVE_DIFFERENCE` |
| `message` | `NOTIFICATION_MESSAGE.QC_RECEIVE_DIFFERENCE` = "Selisih terima fisik QC" (`@erp/shared`, not stored) |
| `receive_difference` | null for the other types. Object: `shipment_slug`, `transport_method`, `shipment_reference` (all null without a shipment), `items[]`. `shipment_slug` is the stable identity; transport and reference are the current values of the shipment (they can change after the receive, `tracking.service.ts:1612-1615`) |
| `receive_difference.items[]` | every differing item, in the order of the Incoming items: `item_name`, `unit`, `reference_qty`, `received_qty` (0 when absent), `difference_qty` (`received_qty − reference_qty`), `is_absent` |

The read derives the items from the stored reference and the receipt (data.md → Read). `ResponseNotificationSchema`
checks one source per type: `payment` for `PO_PAYMENT_RECORDED`, `count_difference` for `QC_COUNT_DIFFERENCE`,
`receive_difference` for `QC_RECEIVE_DIFFERENCE`.

## Activity log

Unchanged. The receive handler logs "Received QC Incoming …" (`incoming.controller.ts:75`); the notification is part of
the same write. Mark read keeps its log rule.

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-21 | `QCIncomingItemInputSchema.confirm_over_tolerance` (optional); error `QC_RECEIVE_CONFIRMATION_REQUIRED`; `NotificationType` + `QC_RECEIVE_DIFFERENCE`; `NotificationReceiveDifferenceSchema`; `ResponseNotificationSchema.receive_difference` | yes: a receive above 110% answers 422 instead of 400, and saves with the confirmation. The web client is the only consumer and ships in the same change; no integration client calls the receive. The other changes are additive | [2026-12-21-qc-receive-quantity-difference](../../../plans/2026-12-21-qc-receive-quantity-difference.md) |
| 2026-12-21 | `QCReceiveConfirmationDetailsSchema` (`packages/shared/src/qc/incoming/incoming.schema.ts`): the shape of the 422 `details` (`items[]` of `po_item_slug`, `reference_qty`, `received_qty`; 1–100 items). The web client parses `details` with it (FT02, ARC contract revision `644fd45f5`) | no (new export) | [2026-12-21-qc-receive-quantity-difference](../../../plans/2026-12-21-qc-receive-quantity-difference.md) |
