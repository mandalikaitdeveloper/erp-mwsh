# PO arrival estimate by lead time segments — API

Status: implemented ([plan](../../../plans/2027-01-01-po-eta-lead-time.md))
Delta on one existing endpoint. No new endpoint, no new permission key, no migration.

| Method | Path | Permission | Change | Rule |
|---|---|---|---|---|
| GET | `/api/app/purchase/po/:slug` | `purchase:po:<category>:read` | Each item line adds `lead_time_days` and `arrival_segments` | BR1–BR10 |

Every other reader of the PO item line shape (list rows, the lines feed, replay snapshots, action responses) leaves both fields
absent. The consumer is the PO detail item table and the PO print (`ui.md`).

## Contract changes

Additive only (H06). Both fields are optional in `@erp/shared` (`packages/shared/src/purchase/po/po.schema.ts`, the item line of
`ResponsePurchaseOrderSchema` near `estimated_arrival_date`, `:535`), so no old response and no old client breaks.

| Field | Type | Meaning | Rule |
|---|---|---|---|
| `lead_time_days` | integer ≥ 0, nullable, optional | The master lead time (`item_suppliers.lead_time`) of the PO supplier on the item | BR1 |
| `arrival_segments` | object, nullable, optional | The segment chain of the item line | BR2–BR10 |
| `arrival_segments.approval` | `{ days: int ≥ 0, source: "ACTUAL" \| "ORDER_DEADLINE" }` | D1 − D0 | BR3, BR10 |
| `arrival_segments.payment_wait` | `{ days: int ≥ 0, source: "ACTUAL" \| "TERM_DUE" \| "NO_TERM" }` | D2 − D1 | BR4, BR10 |
| `arrival_segments.production` | `{ days: int ≥ 0 \| null, source: "ACTUAL" \| "PURCHASE_INPUT" \| "HISTORY" \| null }` | D3 − D2; both `null` when no source | BR5, BR10 |
| `arrival_segments.shipping` | `{ days: int ≥ 0 \| null, source: "ACTUAL" \| "PURCHASE_INPUT" \| "HISTORY" \| null }` | D4 − D3; both `null` when no source or D3 is empty | BR6, BR7, BR10 |
| `arrival_segments.total_days` | int ≥ 0, nullable | D4 − D0, at least 0; `null` when D4 is empty | BR7, BR10 |
| `arrival_segments.estimated_arrival_date` | `zDate`, nullable | D4 (`Estimasi Tiba Rinci`) | BR7, BR8 |

The sources are one exported enum schema (`PurchaseOrderArrivalSegmentSourceSchema`), not a Prisma enum, so `check:parity`
is not affected. The wire names stay English; the screen maps them to the Indonesian labels of `ui.md`.

## Error cases

None new. The endpoint keeps its 401, 403, and 404 cases. A PO without production, shipment, or history rows returns
`arrival_segments` with `null` segments; it never fails.
