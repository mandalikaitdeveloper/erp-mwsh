# Purchase — Shipment arrival in one form — API

Status: implemented (`docs/plans/2026-12-11-qc-arrival-single-form.md`, branch `feature/qc-arrival-single-form`)
Contract: `packages/shared/src/purchase/tracking/tracking.schema.ts`, `packages/shared/src/qc/incoming/incoming.schema.ts`.
Every response uses `sendSuccess`; every write logs its activity (`logActivity`).

## Summary

| Method and path | Change | Keys (route + service) | Rules |
|---|---|---|---|
| `POST /api/app/purchase/tracking/:poSlug/shipments` | JSON → multipart; documents, SJ data, destination, note | route: `purchase:tracking:read` + `purchase:tracking:write`; service with files or a destination: + `qc:incoming:create` + PO category `receive` | BR1–BR4, BR12, BR13 |
| `PATCH /api/app/purchase/tracking/:poSlug/shipments/:shipmentSlug` | JSON → multipart; same parts; syncs the incoming | same | BR5, BR6, BR12 |
| `POST /api/app/purchase/tracking/:poSlug/shipments/:shipmentSlug/arrival` | removed (404) | – | BR9 |
| `PATCH /api/app/purchase/tracking/:poSlug/remark` | new | `purchase:tracking:read` + `purchase:tracking:write`; service: PO category read | BR21, BR22 |
| `GET /api/app/purchase/tracking` | row adds `eta_date`, `ata_date`, `remark` | unchanged | BR17, BR18, BR23 |
| `GET /api/app/purchase/tracking/:poSlug` | adds `remark` | unchanged | BR21, BR23 |
| `GET /api/app/purchase/tracking/:poSlug/shipments[/:shipmentSlug]` | shipment adds `note`, `sj_number`, `sj_date`, `destination`, `documents`; `arrived_on` = ATA | unchanged | BR14, BR16 |
| `PATCH /api/app/qc/incoming/:slug` | 409 for an incoming with a shipment | unchanged | BR8 |
| `POST /api/app/qc/incoming/:slug/cancel` | 409 for an incoming with a shipment | unchanged | BR10 |
| `POST /api/app/qc/incoming/:slug/receive` | sets the shipment ATA; refuses a receive date before the ship date | unchanged | BR15, BR16 |
| `GET /api/app/qc/incoming` | row adds `shipment.eta_date`, `shipment.overdue_days` | unchanged | BR17, BR19 |

No new permission key (S01). The keys come from `packages/shared/src/rbac/permissions.ts`.

## Shipment create and edit (multipart)

- Part `payload`: one JSON text, at most 64 KiB, parsed by the shared schema. Fields:
  - unchanged: `idempotency_key`, `transport_method`, `reference?`, `shipped_on?`, `eta_date?`,
    `items[{ po_item_slug, quantity }]` (1–100, no duplicate), `expected_revision` (edit only);
  - new: `items[].destination_warehouse_slug?` (Kertas Tester item with an active pair only),
    `destination_warehouse_slug?`, `sj_number?` (trimmed, 1–100), `sj_date?` (business date),
    `note?` (trimmed, 1–500).
  - `reason` is removed; `note` replaces it (the correction note on a completed PO, BR22 of
    tracking BR20). The web is the only client (`tracking-form.schema.ts`); no integration client
    uses this route.
- Parts `sj_files`, `packing_list_files`: 0–5 files in total, the checks of
  `checkArrivalFiles` (50 MB each, 100 MB total, PDF, JPEG, PNG, WebP by content). Another part
  name answers 422.
- Route `bodyLimit`: 101 MiB before the body is parsed (S06, S22), as the arrival route today.
- Validation (422 `VALIDATION_ERROR` with `details` paths):
  - after the save the shipment has ≥1 active document (stored + new) → `shipped_on` and
    `destination_warehouse_slug` are required (BR3);
  - an existing non-null `shipped_on` or `eta_date` changes → `note` is required (BR12, A1);
  - a completed PO → `note` is required (tracking BR20).
- Access (403): new files, a destination, SJ data, or an edit of a shipment with an incoming
  need `qc:incoming:create` and the PO category `receive` grant, checked before any file is read
  (BR4, X1). Without files on a shipment without an incoming, only the tracking keys apply.
- Conflicts (409): `STALE_REVISION`; `SHIPMENT_ALREADY_RECEIVED` when the edit changes a field
  that BR6 locks (items, quantities, `shipped_on`, `eta_date`, destination, SJ data, files);
  `ARRIVAL_IN_PROGRESS` when the arrival lock times out.
- Room (422 `ARRIVAL_ROOM_EXCEEDED` at `items.<n>.quantity`): the shippable quantity of BR13.
- Idempotency: the request hash covers the payload and the SHA-256 of each file (S11). An
  identical replay returns the first response with `replayed: true` and stores nothing.
- Order of work: file counts and sizes → keys and PO category grant → read and hash files →
  replay lookup → store files in object storage → transaction → on refusal, delete the stored
  objects (best effort). The transaction takes the locks of flow.md → Lock order.
- Response: the shipment DTO (below) plus `qc_incoming: { slug, incoming_number, status } | null`
  and `incoming_created: boolean` (true only on the save that created it; the toast reads it).

## Shipment DTO (response, additive)

| Field | Meaning |
|---|---|
| `note` | the current shipment note, or null |
| `sj_number`, `sj_date` | from the linked incoming, or null |
| `destination` | `{ slug, name }` of the shipment destination, or null |
| `items[].destination` | `{ slug, name, kind }` per item, or null |
| `documents` | active incoming attachments: `{ slug, file_name, document_type, size, url }` |
| `arrived_on` | ATA: the receive date of `Terima Fisik`, or null (BR16) |
| `is_received` | `arrived_on != null`; the web locks the sheet on it (BR6) |

## PO remark

`PATCH /api/app/purchase/tracking/:poSlug/remark`, JSON:

| Field | Rule |
|---|---|
| `idempotency_key` | UUID; replay as the shipment routes |
| `expected_version` | the `remark.version` the user read; 0 when no remark exists |
| `remark` | trimmed, 0–1,000 characters; empty clears it |
| `note?` | required on a completed PO (tracking BR20), 1–500 |

- 403 without the keys or the PO category read grant; 409 `PO_NOT_EDITABLE` (existing tracking code) on a
  cancelled PO (tracking BR23); 409 `STALE_VERSION` when `expected_version` differs.
- Response: `remark: { text, version, updated_by, updated_at }`.
- The detail and the list return `remark` with the same shape (null when no row exists).

## QC incoming changes

- `PATCH /qc/incoming/:slug` and `POST /qc/incoming/:slug/cancel` answer 409
  `INCOMING_FROM_SHIPMENT` with "Dokumen QC ini dibuat dari pengiriman PO Tracking. Ubah dari PO
  Tracking." when `tracking_shipment_id` is not null (BR8, BR10, BR20).
- `POST /qc/incoming/:slug/receive`: 422 `VALIDATION_ERROR` at `received_on` when it is before the
  shipment `shipped_on` (BR15). In its transaction it sets the shipment `arrived_on` to the
  receive date (BR16).
- `GET /qc/incoming` row: `shipment` adds `eta_date` and `overdue_days` (null without a shipment,
  or after the receive). The web shows "Dalam Perjalanan" for `AWAITING_RECEIPT` with a shipment.

## Compatibility (H06)

- The shipment routes change encoding (JSON → multipart). Web and API ship in one release; an
  open tab with the old bundle gets 400 and must reload, as for the receive route.
- All response changes are additive. `POST .../arrival` is removed; the web removes its caller in
  the same release.

## SOP decisions

| Decision | Rule |
|---|---|
| No new permission key; the arrival keys move to the shipment save | S01, S05 |
| One transaction for shipment + incoming + attachments; lock order PO → shipment → incoming | D12, D13 |
| Idempotency key with file hashes; unique `tracking_shipment_id` | S11, D14 |
| Body limit before parse; content sniffing of files | S06, S22 |
| Posted (received) shipment fields locked | S13 |
| Every change in `purchase_tracking_changes` with the actor | S02 |
| `src/lib/` stays free of module imports; QC arrival helpers stay in `qc/incoming/internal/` | A08 |
