# PO arrival estimate by lead time segments — flow

Status: implemented ([plan](../../../plans/2027-01-01-po-eta-lead-time.md))
Read-only computation on the PO detail read. No state, no job, no write.

## Sources per item line

```mermaid
flowchart LR
  po[purchase_orders: created_at, ordered_at, supplier_id] --> chain
  terms[purchase_order_payment_terms: first due_date] --> chain
  prod[purchase_tracking_productions: actual start and finish, production_days] --> chain
  ship[purchase_tracking_shipments + items: shipped_on, eta_date, arrived_on] --> chain
  hp[history: production per supplier x item] --> chain
  hs[history: shipping per supplier] --> chain
  chain[segment chain D0..D4] --> resp[item line: arrival_segments]
  master[item_suppliers.lead_time] --> resp2[item line: lead_time_days, estimated_arrival_date]
```

## Chain

| Step | Date | First source that exists | Rule |
|---|---|---|---|
| 0 | D0 | Asia/Jakarta day of `created_at` | BR3 |
| 1 | D1 | Asia/Jakarta day of `ordered_at`, at least D0 (`ACTUAL`); else D0 + 7 (`ORDER_DEADLINE`) | BR3 |
| 2 | D2 | production `actual_start_date` (`ACTUAL`); else the later of the first term `due_date` and D1 (`TERM_DUE`); else D1 (`NO_TERM`) | BR4 |
| 3 | D3 | production `actual_finish_date` (`ACTUAL`); else D2 + `production_days` (`PURCHASE_INPUT`); else D2 + production history (`HISTORY`); else empty | BR5 |
| 4 | D4 | latest ATA or ETA over the shipments of the item (ATA → `ACTUAL`, ETA → `PURCHASE_INPUT`); else D3 + shipping history (`HISTORY`); else empty | BR6, BR8 |

Days of a segment = later date − earlier date, at least 0 (BR10). An empty D3 makes the shipping segment empty unless D4 is an
ATA; then `estimated_arrival_date` = ATA and `total_days` = ATA − D0 (BR7).

The item level production row is the summary that the production batch commands recompute (PB-BR5, `schema.prisma`
`PurchaseTrackingProductionBatch`), so the chain reads that row only.

## Queries (D09, no N+1)

The detail read already loads the PO, its items, and its payment terms in one query. The chain adds, for all items of the PO:

1. The production rows of the PO items: one `findMany` by `po_id`.
2. The shipment items with their shipments: one `findMany` by `po_id`.
3. Production history: one grouped query per supplier over the item ids (the query of termin-tracking BR16,
   `tracking-auto-start.shared.ts:46-59`, moved to a shared reader so both callers use it).
4. Shipping history: one grouped query `ROUND(AVG(arrived_on − shipped_on))` over arrived shipments of POs of the supplier,
   each span kept in the transit bound 0..365 of termin-tracking BR26.

The chain itself is a pure function of these rows (unit-tested without a database).

## Cross-module reads

| Module | Read | Owner |
|---|---|---|
| `purchase/tracking` | production rows, shipments, shipment items | purchase (same module family) |
| `items` | `item_suppliers.lead_time` (existing read) | items |

No call into another module service; the PO detail service reads the tables through its own queries, as it does today.
