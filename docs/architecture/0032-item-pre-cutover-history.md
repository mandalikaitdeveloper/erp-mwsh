# 0032 Pre-cutover stock history on item keys

Status: Accepted (user start bundle, 2026-12-21; [plan](../plans/2026-12-21-item-s12f-full-history.md)). Module docs: [item release](../modules/item/release/README.md) (BR30–BR39),
[data §9–§10](../modules/item/release/data.md), [flow §6](../modules/item/release/flow.md).
Amends [ADR 0031](0031-item-release-migration.md) item 4 (the frozen legacy tables are no longer the history store).
Keeps ADR 0031 item 5 and README BR17 (the drop waits for a written sign-off).

## Context

ADR 0031 kept the stock history before the cutover in the frozen legacy tables. Five product readers still read them
(README BR14 allowlist). The user drops the legacy tables later (README Q55, Q56). Then the history and those readers
break. The legacy ledger (`stock_movements`) restarts each month from the snapshot rows of `fg_stocks` and
`rm_stocks`, so `qty_before` and `qty_after` chain per period month. The item ledger (`item_stock_movements`) is one
continuous chain per item, location, and condition, and it starts at the cutover with one opening movement per key
(README BR9). A legacy row cannot join that chain without a break.

## Decision

1. **Two history tables outside the live ledger.** `item_stock_history_movements` holds one row per legacy stock
   movement. `item_stock_history_snapshots` holds one row per legacy monthly stock row. Both name the item, the
   Warehouse or outlet, and the condition, and they keep the legacy values as they were. No live reader of balances,
   availability, reservations, or postings reads them. The live ledger and its balances do not change (README AB8).
2. **Same identity as the source.** A history movement keeps the id of its legacy movement (integer), its posting
   group, and its idempotency scope and key. A history snapshot keeps the id of its legacy row with its source type.
   A receipt line, a correction link, and the integration key check therefore point at the same values as before.
3. **Legacy documents become item documents.** The script converts each LEGACY stock opname and stock transfer in
   place to `stock_domain` ITEM, and copies each legacy condition document and its live attachments to the item
   condition document tables. The conversion posts nothing.
4. **Inside `item:migrate`.** The new stages run in the S12a transaction, after the stock opening stage, with their
   own control totals (README BR35). A mismatch rolls back the whole run.
5. **No legacy reader in product code.** After S12f only `apps/api/prisma/`, the S12a script, the gate tool, the test
   setup, and the migration tests name a frozen table (README BR34). The LEGACY domain code goes away. The column
   `stock_domain`, its enum value LEGACY, the old key columns, and the legacy tables stay until the drop job (BR38).

## Alternatives

| Option | Why not |
|---|---|
| Replay the legacy movements into `item_stock_movements` | Monthly restarts break the `qty_before`/`qty_after` chain; every key needs a correction movement; every balance reader sees history rows |
| History rows in `item_stock_movements` with a flag | Every ledger reader and the ledger invariants must filter the flag; one missed filter moves a balance (AB8) |
| No history move; the production dump is the archive | Breaks the five readers at the drop; the user asked for the history on items (Q55) |

## Consequences

- Two new tables and one nullable column on `purchase_receipt_items`. The later drop job also drops
  `purchase_receipt_items.stock_movement_id`.
- The script gains blockers for a key collision of an FG and its paired RM in one converted document line, and for a
  fractional quantity of a paired RM row that becomes an FG item.
- The history is data only: no screen reads it (README Q60). A later report can read it by item.
