# Item master v2 — impact map and slices

Status: discovery draft (2026-11-26). Input for `feature-design` and `feature-plan`.

**Update 2026-11-27 (user).** Sections §1 "one release" and §4 are replaced. The target is one type per item
(FG or RM) and no pair; a sold good that is bought becomes an FG item with "Bisa hitung rekomendasi"
([README → Target](../modules/item/README.md#target-later-slices-for-direction-only)).
Each slice is one PR merged to `main`; production takes the item master after the last slice.

**Update 2026-11-27, round 3 (user).** S1 is a new `item` module beside FG and RM, filled by hand or CSV, with no data migration and no change to FG or RM ([README](../modules/item/README.md)). The S1 row below is replaced; later slices map history through SKU = FG code or RM barcode (T6). Proposed order:

| Slice | Content | Modules |
|---|---|---|
| S1 `feature/items-fg-rm` | New `item` module: FG and RM items, SKU, item categories, import/export CSV, Trash | new module only |
| S2 (next, to design) | FG purchase data (MOQ, price, suppliers), the flag, RM Recommendation, PO and QC accept FG items, pair removal | M11–M12, M15–M17, M4 |
| S3+ | Each remaining consumer moves to the item id, one module per PR | M6–M10, M13–M14, M18–M19 |

With one type per item, one stock table (`item_stocks`) is no longer required. S3 decides it.
Requirements: [item master README](../modules/inventory/item-master/README.md).
v1 input: `origin/feature/item-master` (PR #346), `docs/plans/2026-11-14-item-master-impact-checklist.md` §3–§7.

## 1. Why slices

v1 changed 868 files on one branch in about 10 days. In that time main received 2 917 commits, and a trial
merge gave 95 conflicting files. v2 splits the same work into slices with their own review, so each part
stays small. The database moves to the new structure in one release (user answer Q1, 2026-11-26).

Practice: a backward-incompatible change runs in three phases: expand, migrate, contract. Most database
refactorings follow it. Source: Martin Fowler, "Parallel Change",
<https://www.martinfowler.com/bliki/ParallelChange.html> (read 2026-11-26).

## 2. Count on origin/main 93903b7bb

Files that reference `finish_goods`, `raw_materials`, the old stock and issuance tables, `paired_fg`,
`FGStatus`, `fg_id`, or `rm_id` (`git grep -lE`, 2026-11-26):

| Area | API files | Web files | Shared files |
|---|---|---|---|
| inventory (fg, rm, shared, issuance, stock-condition) | 35 | 65 | 21 |
| master (fg-category, size, unit) | 3 | — | — |
| warehouse (stock, transfer, stock-opname, service) | 8 | 5 | (enums) |
| forecast (internal, recipe, rm, discontinue, settings, sales-analytics, engine) | 51 | 93 | 29 |
| prodev | 8 | 22 | 10 |
| purchase (po, internal, tracking) | 11 | 32 | 21 |
| qc (incoming, handover, issue, internal) | 6 | 7 | 2 |
| outlet (safety-stock, stock, upload, view) | 4 | 6 | 3 |
| integration (catalog, forecast-group, outlet-stock, stock-document, purchase-order) | 4 | 3 | 7 |
| lib, seed, scripts | 9 | — | — |
| tests (`apps/api/src/test`) | 312 | — | — |

## 3. Modules and what changes

`New` marks a module that did not exist at the v1 base (411a3d81b), or a change that v1 did not cover.

| # | Module | What changes | New |
|---|---|---|---|
| M1 | Prisma schema and migrations | `items`, role tables, `item_categories`, `item_stocks`, `item_issuances`, `item_legacy_refs`, `ItemStatus`; backfill with preconditions; FK retarget. Migration timestamps after `20261126111219` | partly |
| M2 | `@erp/shared` contract | SKU field, role fields, status enum, pair fields removed; `MovementEntityType` stays as the role view (Q-open) | partly |
| M3 | `lib/stock-ledger.ts`, item lock | One stock table; keep `assertWarehouseNotFrozen` and `openStockPeriods` of main | partly |
| M4 | `inventory/fg`, `inventory/rm`, `inventory/shared` | Item master CRUD, roles replace the pair (`paired-rm` removed), imports, builder, sheet sync, Trash, retention | — |
| M5 | `master/*-category`, `size`, `unit` | Delete guards count `items`; categories become `item_categories` | — |
| M6 | `inventory/*/stock`, `stock-condition`, `issuance` | Read and write `item_stocks`, `item_issuances`. The stock CSV import is gone on main: nothing to migrate | partly |
| M7 | `warehouse/stock` | Stock tab reads `item_stocks`; HOLD rule per role | New |
| M8 | `warehouse/transfer`, transfer carry job | `stock_transfer_items.rm_id`/`fg_id` → `item_id`; carry job writes `item_stocks` (today it inserts into `fg_stocks`/`rm_stocks` directly) | New |
| M9 | `warehouse/stock-opname` | Snapshot and names from items; quantity CHECK on `entity_type` vs the FG-role rule (Q4) | New |
| M10 | `warehouse.service.ts` | Role change check counts `item_stocks` | New |
| M11 | `forecast` core, settings, recipe, discontinue | Item ids; status rules; recipe hides `NEW_LAUNCHING` | partly |
| M12 | `forecast/rm` (RM Recommendation), anchor group, sign-off fingerprint | Dual-role stock counts once; sign-off joins items | partly |
| M13 | `forecast/sales-analytics` | Reads items and `item_issuances`; `PENDING` filter goes (Q3) | New |
| M14 | `prodev` | Member is an item; BR12 guard on every item writer | — |
| M15 | `purchase/po`, `purchase/internal`, candidates, suppliers | PO line → item with the RM role; snapshots; supplier prices per item | partly |
| M16 | `purchase/tracking`, reject follow-up, receipt reversal | `rm_*_snapshot` fields; reversal writes `item_stocks` | New |
| M17 | `qc/incoming`, lots, `qc/handover`, `qc/issue` | `qc_incoming_items.rm_id`, `qc_lots.rm_id` composite FKs → item; FG destination rule reads the FG role, not `paired_fg_id` | partly |
| M18 | `outlet/*` | Safety stock, stock, upload, view read items | — |
| M19 | `integration/*` | Catalog, stock document, outlet stock, purchase order, and the new `/forecast-groups`: same wire shape (Q3) | partly |
| M20 | Web features | inventory, forecast, prodev, purchase, qc, warehouse, outlet, integration-client docs | partly |
| M21 | Release | Frozen-table arch test, seeds, scripts (`backfill-paired-rm.ts`, benchmark), runbook, rehearsal on a fresh production copy | — |
| — | General items ("Barang Umum") | Out of v2 (user answer Q2). Its own branch later, on the receipt flow of main | — |

## 4. Proposed slices

The user approved Phase A first and the Phase B slices on 2026-11-26. Phase B is the release.

### Phase A — preparation on main (behavior-neutral refactors, one PR each)

| Slice | Content | Why |
|---|---|---|
| A1 | Move every direct SQL on the stock tables behind one helper in `lib/` (transfer carry, opname snapshot, warehouse stock tab, warehouse role check) | The v2 switch then changes one helper, not five modules |
| A2 | Integration baseline fixtures: save the current wire shape of catalog, stock document, outlet stock, purchase order, forecast groups as tests | v1 T0; proves "same wire shape" after v2 |
| A3 | One status helper per rule (sellable, forecast-eligible, sales-visible) instead of `status <> 'PENDING'` in SQL | Q3 then changes one place |

### Phase B — the switch on `feature/item-master-v2` (one release to main)

Each slice is one track or one sub-branch with its own CODE review. The orchestrator merges `origin/main`
into `feature/item-master-v2` every day and after each slice settles (Q1).

| Slice | Modules | Depends on | Track |
|---|---|---|---|
| B0 Contract lock | M1, M2, M3 | — | contract |
| B1 Item master | M4, M5 | B0 | be |
| B2 Stock and warehouse | M6, M7, M8, M9, M10, M18 | B0 | be |
| B3 Planning | M11, M12, M13, M14 | B0 | be |
| B4 Procurement and QC | M15, M16, M17 | B0 | be |
| B5 Integration | M19 | B0, A2 | be |
| B6 Frontend | M20, per area of B1–B5 | B0 (DTOs), the BE slice of the area | fe |
| B7 Release | M21, module docs, rehearsal | B1–B6 | orchestrator |

B1–B5 touch separate folders, so they can run in parallel after B0. Each needs its own test slot.
