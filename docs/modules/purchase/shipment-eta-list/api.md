# API — PO Tracking lists: ETA per shipment

Status: implemented ([plan](../../../plans/2027-01-02-po-tracking-shipment-eta.md))
Base path: `/api/app/purchase/tracking`. Permissions and scope stay as in [tracking api](../tracking/api.md) and
[tracking-simplify api](../tracking-simplify/api.md). No new endpoint, no new permission key, no migration.

## Changed responses (additive, H06)

Every new response field is optional in `@erp/shared`, so a deployed client still parses the response.

### `GET /` — list row (`ResponsePurchaseTrackingRowSchema`), tabs `active` and `history`

| Field | Type | Rule |
| --- | --- | --- |
| `shipment_etas` | array (max 3) of `{ no: int ≥ 1, eta_date: date \| null, arrived_on: date \| null }` | The first three shipments of the PO in entry order (`created_at` ASC, `id` ASC); `no` is the entry number (BR1, BR2). Empty when the PO has no shipment |
| `shipment_count` | int ≥ 0 | All shipments of the PO (BR4) |
| `unshipped_eta` | `{ eta_date: date \| null } \| null` | Not null only when the PO is open (tracking status not `COMPLETED` or `CANCELLED`) and "Belum dikirim" is above 0; `eta_date` is the latest PO ETA of BR23 (`COALESCE(purchase_tracking_po_etas.eta_date, expected_delivery_date)`) (BR3) |

`latest_eta_date`, the cards, the indicators, and the order stay (BR6).

### `GET /deliveries` — delivery row (`ResponsePurchaseTrackingDeliverySchema`)

| Field | Type | Rule |
| --- | --- | --- |
| `shipment_no` | int ≥ 1 | Entry number of the shipment among all shipments of its PO, independent of the tab and the search (BR2, BR5) |
| `shipment_count` | int ≥ 1 | All shipments of its PO (BR5) |

### `GET /:poSlug` and `PUT /:poSlug/eta` — ETA block (`ResponsePurchaseTrackingEtaSchema`)

| Field | Type | Rule |
| --- | --- | --- |
| `po_eta_lead_days` | int ≥ 0 \| null | Latest PO ETA − PO date in calendar days; null without a PO ETA (BR9), and null when an old stored PO ETA is before the PO date. Optional in the schema |

## Changed request

### `PUT /:poSlug/eta` (`RequestPurchaseTrackingPoEtaDaysSchema`, strict; it replaces the date schema `RequestPurchaseTrackingPoEtaSchema`, which plan T19 removes)

| Field | Before | After |
| --- | --- | --- |
| `eta_date` | date, required | removed; a body with it gets 422 (strict object, AC18; a body answers 422 in this module) |
| `lead_time_days` | — | int 0–365, required (BR7, BR8). Messages: `Lead time harus berupa angka`, `Lead time harus bilangan bulat`, `Lead time minimal 0 hari`, `Lead time maksimal 365 hari` |
| `idempotency_key`, `expected_version`, `reason` | — | unchanged |

Service: ETA PO = `po_date` + `lead_time_days` (calendar days, UTC date arithmetic on the `@db.Date` value). The request hash
uses `lead_time_days`. The checks keep their order and codes: state guards (409 `ETA_NOT_REVISABLE`), version (409
`STALE_VERSION`), same ETA (422 at `lead_time_days`), reason (422 at `reason`). The check "ETA before the PO date" goes: a
value ≥ 0 cannot break it. The journal row keeps the old and new dates (tracking-simplify BR8). A command key stored before the release holds a hash over `eta_date`; the same key with the new
body has another hash, so the route returns 409 `IDEMPOTENCY_CONFLICT` before it parses the stored result
(`tracking.service.ts:765`). No stored result of the old shape is ever returned.

This is a request change. The web app and the API deploy together from one release; no other client calls this route
(`apps/api/src/modules/integration/` has no tracking route).

## Reads and performance

- List and history: one extra statement per page, over the page PO ids, with `ROW_NUMBER() OVER (PARTITION BY po_id ORDER BY
  created_at, id)` and `COUNT(*) OVER (PARTITION BY po_id)`, keeping rows with number ≤ 3. It uses the index
  `purchase_tracking_shipments (po_id, created_at DESC, id DESC)`. `unshipped_eta` comes from the monitor statement, which
  already has `po_eta_date` and `unshipped_qty` (`tracking-monitor.shared.ts:85`, `:119`, `:189`). Same snapshot (D09, BR16 of
  tracking-simplify).
- Deliveries: one extra statement over the PO ids of the page, the same window, returning the number per shipment id.
- Scope: both statements run only on PO ids that the scoped page already returned (AB1).
