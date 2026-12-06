# 0027 Item stock RETURN condition and S7e documents

Status: Accepted (user start bundle, 2026-12-05; implemented on `feature/item-stock-reject-return`). As built: `FGStockCondition` stays unchanged and a new `ItemFGStockCondition` serves item transfer lines (`api.md` → S7e Contract).
Module docs: [item-stock](../modules/warehouse/item-stock/README.md) (BR65–BR75), [data](../modules/warehouse/item-stock/data.md), [api](../modules/warehouse/item-stock/api.md), [flow](../modules/warehouse/item-stock/flow.md), [ui](../modules/warehouse/item-stock/ui.md). Amends [ADR 0025](0025-item-stock-transfer-reservations-and-opname-shortage.md) D3.

## Context

S7e adds the condition RETURN ("Gudang Return") next to REJECT ("Gudang Reject") in every STANDARD Warehouse, for FG items only (README BR65). The Postgres enum `StockCondition` types the old FG and RM stock columns and the item stock columns (`schema.prisma:1401-1405`). The old CHECKs refuse HOLD only, so a new enum value is valid on the old tables unless a new CHECK refuses it.

S7e also adds three writes: condition moves beyond GOOD to REJECT (BR67), the outlet return receipt (BR69), and the disposal with approval (BR70). REJECT and RETURN become reservable for transfers and disposals (BR71, BR72). ADR 0025 D3 first named GOOD and REJECT reservations; S7c v2 narrowed it to GOOD.

## Decision

1. **One shared enum.** Add `RETURN` to `StockCondition` with `ALTER TYPE … ADD VALUE`. Do not create a separate item enum. A new CHECK refuses `RETURN` on every old column: `fg_stocks`, `rm_stocks`, `stock_movements`, `stock_condition_documents` (from and to), `stock_transfer_items` rows of the `LEGACY` domain, and `qc_issue_items.source_condition`.
2. **Two migrations.** Postgres cannot use a value in the transaction that adds it. Migration 1 adds the value only. Migration 2 adds the CHECKs, the tables, and the columns.
3. **Condition moves reuse `item_stock_condition_documents`.** `RECLASSIFY` allows GOOD→REJECT, GOOD→RETURN, and RETURN→REJECT. `REVERSAL` allows the inverse of each. No RECLASSIFY RETURN→GOOD exists (BR67). The S7b reject routes become one condition route family.
4. **Two new document tables.** `item_stock_outlet_returns` with lines, and `item_stock_disposals` with lines. Each keeps its own status, version, idempotency, and posting links. A receipt reversal is a status change with its own posting group, not a second document. A disposal is never reversed.
5. **Reservations per condition (amends ADR 0025 D3).** GOOD, REJECT, and RETURN are reservable. HOLD is not. `Sisa` = `max(qty − reserved_qty, 0)` for REJECT and RETURN; `Tersedia` keeps its GOOD meaning (ADR 0023 D4). The shortage rule of the ledger runs per key, so it covers every condition.
6. **Transfer route by condition.** A document with a GOOD line needs the supply route destination ← source. A document with only REJECT and RETURN lines accepts the supply route in either direction (README BR71).
7. **Keys.** Four new keys and one renamed description: `warehouse:item-stock:fg:return`, `…:fg:outlet-return`, `…:fg:dispose`, `…:fg:approve-dispose`; `…:fg:reverse-reject` keeps its key string and reverses every condition document and receipt (README A32). No grant migration: no old key maps to them.

## Consequences

- Old FG and RM flows cannot store RETURN, by database rule. The old code paths do not change.
- The item stock reads add RETURN and the REJECT and RETURN reservations. The response grows; it does not change a field (additive).
- The reject contract (`/fg/reject`) is replaced by `/fg/condition`. The web app is its only consumer and moves in the same branch (breaking for the web only; both apps ship together on `staging`).
- An approved disposal reduces REJECT for good. It has no stock value, because item stock has no cost (README non-goals).
- Self-approval of a disposal is allowed by the user (README AB31).

## Alternatives

| Option | Why not |
|---|---|
| A separate enum `ItemStockCondition` for item columns | Every item column, CHECK, and shared schema changes type. The shared `StockCondition` splits in two. More migration risk for the same result as decision 1 |
| One Warehouse row per condition ("Gudang Reject X") | Triples the Warehouses, turns each move into a transfer, and breaks the role and freeze rules. The user chose conditions (README round 1, Q1) |
| A generic document table for receipts and disposals | One table with optional outlet, approval, and reservation columns. Weak CHECKs and mixed lifecycles; two small tables are clearer |

## Sources

- Practice lines in README → Codebase findings → S7e (SAP stock types, Dynamics 365 inventory status, Oracle Retail approval).
- PostgreSQL `ALTER TYPE`: "a new value added this way cannot be used until the transaction that added it has been committed" — <https://www.postgresql.org/docs/current/sql-altertype.html> (read from memory of the docs; [Likely]).
