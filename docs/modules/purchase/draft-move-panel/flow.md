# Purchase — Draft PO move panel — Flows

Status of every item: `implemented` on `feature/po-change-supplier-sheet` ([plan](../../../plans/2026-12-31-draft-move-panel.md)). Rules: [README](README.md). Endpoints: [api.md](api.md).
Screens: [ui.md](ui.md). The lock order, the idempotency, and the failure paths are PU2
([draft-flexibility flow.md](../draft-flexibility/flow.md)). No status and no transition is new: each action starts and ends on `DRAFT`.

## Move with "Ubah Supplier"

```mermaid
sequenceDiagram
    actor U as Purchase staff
    participant W as apps/web (panel)
    participant A as apps/api (supplier change)
    participant D as Postgres
    U->>W: choose items, quantities, supplier, destination
    W->>A: POST /:slug/supplier-change/preview (each input change)
    A-->>W: 200 lines, totals, targets, blockers, warnings
    U->>W: Simpan
    W->>A: POST /:slug/supplier-change (lines, target, note, idempotency_key)
    A->>D: key row, locks 1 to 7 (PU2)
    A->>A: plan: quantities, supplier, prices, destination, BR7, BR13
    alt a refusing cause
        A-->>W: 422 PO_ACTION_BLOCKED, nothing is written
    else the plan holds
        A->>D: move whole lines, divide the other lines, join twins
        A->>D: recompute both drafts, history rows, unit events
        A->>D: check the WO sums, store the response
        A-->>W: 200 origin, target
    end
    W->>W: close the panel, toast, reload the reads
```

## Plan of one move

The preview and the write use one plan. The write runs it again under the locks.

1. Quantity: each row names a line of the draft. Its quantity passes the unit precision and is at most the line quantity.
2. Kind: every line in full with another supplier is the whole-draft change (BR8). With the current supplier it refuses (BR7).
3. Division: `planDivide` divides a line. Part 0 stays in the origin. The allocated quantity fills part 0 first, and the
   manual quantity goes to the moved part last (PU2 BR14).
4. Price: with the current supplier the moved part keeps its price, and no supplier link is needed. With another supplier PU2 BR3
   sets it.
5. Currency: with the current supplier the move uses the currency and the rate of the origin draft. With another supplier PU2
   BR3 decides.
6. Destination: `planTarget` of PU2 checks the moved parts against the destination (PU2 BR7, BR22).
7. Divided item: an item without a Recommendation allocation cannot stay in two drafts that are not `MANUAL` (BR13). The plan
   refuses before any write (L695).
8. MOQ: the total of each moved item on the destination, in the item unit, against `item_suppliers.min_buy` of the chosen
   supplier (BR9). An empty or zero MOQ gives no row.

## Writes of one line

| Line | Destination has the same item and unit | Write |
|---|---|---|
| whole | no | the line moves with its slug and allocations (existing) |
| whole | yes | the line joins the destination line and is deleted (existing) |
| part | no | the origin line keeps the rest; a new line with a new slug takes the moved part |
| part | yes | the origin line keeps the rest; the destination line takes the moved quantity and allocation parts; no line is created |

The last row is new. `purchase_order_items` has a unique key on PO, item, and unit. A new line beside its twin breaks that key, so
the part goes straight into the twin. `planJoin` decides the result (PU2 BR24).

## Data effects

No migration. No model, column, enum, or constraint changes. These existing constraints hold the result:

| Invariant | Enforced by |
|---|---|
| One line per item and unit in a PO | unique key (`po_id`, `item_id`, `unit_id`) |
| One allocation per WO and line; one Recommendation allocation per line | the unique keys of PU2 data.md → Allocation invariants |
| The WO total stays equal (BR12) | the PU2 sum guard under the WO row locks |
| A supplier change row has a note | CHECK `purchase_order_changes_supplier_note_check` |

## New destination draft

| Header part | Another supplier (existing) | Current supplier |
|---|---|---|
| Warehouse, PO date, ETA, notes, VAT choice, term percents and due dates | copied | copied |
| Currency and rate | from the new supplier | from the origin draft |
| Charges and discounts | none | copied, FIXED amounts included (PU2 split rule) |

## History rows and unit events

| Move | `PurchaseOrderChange` | Unit events |
|---|---|---|
| Another supplier | `SUPPLIER_CHANGED` on both drafts (existing). `moved_lines` holds the moved quantity | `DRAFT_PO_SUPPLIER_CHANGED`; `DRAFT_PO_CREATED` for a new draft |
| Current supplier, new draft | `DRAFT_SPLIT` on both drafts, in the PU2 shape (`split_to`, `split_from`) | `DRAFT_PO_SPLIT` on the origin; `DRAFT_PO_CREATED` on the new draft |
| Current supplier, existing draft | `DRAFT_SPLIT` on both drafts, in the shape below | `DRAFT_PO_SPLIT` on the origin |

Row shape of `DRAFT_SPLIT` with an existing destination. The PU2 writer (`writeDraftSplitHistory`) knows only new drafts and writes
version 0, so this change extends it:

| Row | `before` | `after` |
|---|---|---|
| origin | `version`; `lines.<slug>.ordered_qty` of each moved line | `version`; `lines.<slug>.ordered_qty` (0 for a line that left); `moved_to` = the destination slug |
| destination | `version` = its real version before the move; `lines.<slug>.ordered_qty` of a line that takes a part, `null` for a line that comes in | `version`; `moved_from` = the origin slug; `lines.<slug>` with `ordered_qty`, `unit_price`, and `origin_slug` |

Values of a destination line. `<slug>` is always the slug of the line on the destination. `origin_slug` is always the slug of the
line on the origin draft.

| Destination line | `before` `ordered_qty` | `after` `ordered_qty` | `after` `unit_price` |
|---|---|---|---|
| joined twin | its quantity before the move | its total after the join, not the moved part | its own price, unchanged |
| line that comes in | none (`null` entry) | the moved quantity | the price that the move keeps |

Example (AC8): the twin of DPO-B shows 1,000 → 1,500 with `origin_slug` = the line of DPO-A. The origin row shows 2,000 → 1,500.
The moved part is the difference, 500. A whole line that comes in keeps its slug, so `<slug>` equals `origin_slug`.

The history read already knows `moved_to` and `moved_from` (`ACTION_TOP_KEYS`, `purchase/internal/purchase-order-history.shared.ts:105`).
The screen shows "Dipindah ke <slug>" and "Dipindah dari <slug>". `split_to` is absent, because its text "Draft baru" would be wrong.

The approver sees "Supplier diubah" for a divided line too, because the flag reads the `SUPPLIER_CHANGED` rows (AB7).
A move with the current supplier sets no flag.

## Jobs and cross-module calls

| Name | Status |
|---|---|
| none; the read of `item_suppliers.min_buy` is a direct Prisma read of the purchase service, as the price read | implemented |
