> History note (S12b, 2026-12-18): this file names the old FG and RM masters ("Daftar Produk", "Daftar RM", RM barcode, FG code, paired RM) because it designs their removal. Read each hit of these terms as history.

# Item S12 — data

Status: S12a implemented, QA PASS 2026-12-18 ([report](../../../qa/2026-12-17-item-s12a.md); branch `feature/item-s12-release`, tier Full): `item:migrate` and `item:gate` (BR1–BR13, BR20, BR21). S12b implemented, QA PASS 2026-12-18 ([report](../../../qa/2026-12-18-item-s12b.md); [plan](../../../plans/2026-12-18-item-s12b-removal.md), branch `feature/item-s12b-removal`; BR14–BR16, BR18, BR19). S12c-1 implemented, QA PASS 2026-12-18 ([plan](../../../plans/2026-12-18-item-s12c1-gap-analysis.md)): §2 gained the anchor conversion stage (Q27, Q30) and §8 the rules of the gate. S12c-2 (PR #1016), S12e (PR #1025), and S12f (PR #1048) are implemented, QA PASS, and merged into `staging`; §9 and §10 hold the S12f data. Release 1 is not on `main` (the user's step). S12d is designed, its [plan](../../../plans/2026-12-22-item-s12d-contract-migration.md) is written, and its build waits for the written sign-off of release 1 (BR17). The drop job of Q70 comes later. S12a (PR #1004), S12b (PR #1013), and S12c-1 (PR #1012) are merged into `staging` too. Rules: [README](README.md) BR1–BR39. Decision record: [ADR 0031](../../../architecture/0031-item-release-migration.md).

S12 adds no endpoint. It moves rows from the legacy tables to the item tables (S12a), freezes the legacy
tables (S12b), and moves the history to item keys (S12f). S12d later drops the old keys. S12f adds the history tables of §9.

## 1. Identity map (S12a, BR1–BR4)

The script builds one in-memory map before any write. Each source row gets exactly one target item.

| Source | Target item | SKU | Type |
|---|---|---|---|
| `finish_goods` row | new item | `code`, or the mapping file `SKU` row | FG |
| `raw_materials` row, `paired_fg_id` NULL | new item | `barcode`, or the mapping file `SKU` row | RM |
| `raw_materials` row, `paired_fg_id` set | the item of its FG (D4, BR2) | the FG SKU | FG |

The item id is a new UUID. No item id equals an old FG or RM id (item master fresh start: no shared ids).

### Item fields (BR4–BR6)

| Item column | FG source | RM source |
|---|---|---|
| `sku` | `code` | `barcode` |
| `type` | `FG` | `RM` |
| `name` | `name` | `name` |
| `category_id` | item category of `finish_good_categories.name` (BR5) | item category of `raw_mat_categories.name` (BR5) |
| `unit_id` | `unit_id` | `unit_id` |
| `status` | BR4 map | `ACTIVE` (RM has no status) |
| `description` | `description` | NULL |
| `size_id`, `gender` | `size_id`, `gender` | NULL |
| `min_stock` | NULL | `min_stock` |
| `is_others` | `is_others` | `is_others` |
| `plan_purchase` | true when a live RM has `paired_fg_id` = this FG (BR6) | false (CHECK `items_plan_purchase_fg_check`) |
| `unit_conversion_id` | NULL | NULL |
| `deleted_at` | `deleted_at` (ASSUMPTION A1) | `deleted_at` |
| `updated_by` | the script actor `system:item-migration` | same |
| `created_at`, `updated_at` | `created_at`, `updated_at` (S12e BR25, implemented ([plan](../../../plans/2026-12-19-item-s12e-parity-fixes.md)); a paired RM merge keeps the FG values) | `created_at`, `updated_at` (`created_at` when `updated_at` is NULL; `mandalika` has none) |

An FG or RM column without a row above has no item twin: `slug`, `count_fg_stock_in_rm_planning`, `paired_fg_id`. Their
values stay in the frozen tables. The release gate lists the effect of `count_fg_stock_in_rm_planning` as an intended
difference (ID1 below).

### Item categories (BR5)

`item_categories` gets one row per distinct `lower(trim(name))` over both legacy category tables. `name` keeps the
first spelling in this order: FG category by id, then RM category by id. `slug` follows the item category slug rule of
the item module. Category rows that no FG or RM uses are copied too, so a later item can pick them.

## 2. Data sets (S12a, BR7–BR11)

| Legacy table | Target | Key of the target row | Notes |
|---|---|---|---|
| `supplier_materials` | `item_suppliers` | `(item_id, supplier_id)` | Same price, currency, MOQ, lead time, preferred, `created_at`, `updated_at` (S12e BR25). A paired RM row goes to the FG item (BR2). A collision of `(item_id, supplier_id)` is a blocker (BR3) |
| `fg_recipes` | `production_recipes` | `item_id` | `description`, `created_at`, `updated_at` copied (S12e BR25); `created_by` = script actor; `updated_by` stays NULL (a script write is no user edit; items take the script actor, §1). Not created when no line is left after the self-line drop (dev: 9 recipes) |
| `fg_recipe_items` | `production_recipe_lines` | new id | `component_item_id` from the map; `quantity`, `use_size_calc`, `created_at`, `updated_at` copied (S12e BR25); `unit_id` NULL (= component item unit, F1). A line whose component maps to the recipe's own item is dropped (BR8, Q19; CHECK `production_recipe_lines_not_self_check`). Two lines with the same component stay two lines (dev: 8 pairs, one fixed and one size-based quantity; the table has no unique key on the component) |
| `fg_stocks`, `rm_stocks` (carried balance: latest month up to the cutover month, BR9, Q38; an item in Trash is skipped and listed, Q40) | `item_stock_balances` + `item_stock_movements` | `(item_id, location, condition)` | One IN entry per nonzero row through `postItemStockEntries` (`lib/item-stock-ledger.ts:304`), reason "Migrasi saldo", one posting group per run. A paired RM row and its FG row on the same key add up; the control total (BR13) checks the sum |
| `fg_issuances`, `rm_issuances` | `item_issuances` | `(item_id, channel_id, year, month)` | `qty`, `locked_at`, `locked_by`, `created_by`, `updated_by` copied. A collision on the target key (an FG and its paired RM in one channel and month) is a blocker that the user fixes in the old system (BR3, Q20); the mapping file has no row kind for it |
| 24 ADR 0029 tables | same table | `item_id`, `item_type` | One `UPDATE … SET item_id, item_type, <old key> = NULL` per table from the temporary map (BR11, Q22; CHECK `*_owner_check` allows one owner per row). The report JSON keeps the map of each old FG or RM id to its item id. A collision on a mirror unique key is a blocker (BR3) |
| `purchase_order_items` (extra columns) | same table | `unit_id`, `item_unit_ratio_n`, `item_unit_ratio_d` | CHECK `purchase_order_items_item_unit_check` needs them on an item line. Old lines hold quantities in the RM unit, so `unit_id` = the item unit and the ratio is 1/1 (S12a T8; a paired RM has the unit of its FG) |
| `rm_anchor_groups`, `rm_anchor_group_items` (frozen anchor groups of Kertas Absorb, "KA") | `unit_conversions` of the KA item, and the unit of each KT recipe line | one conversion per anchor group | Stage `anchor-conversion` (S12c-1 T8b, T8d; Q27, Q30). Base unit = the KA item unit. Level 1 = the sheet (`stock_per_anchor_unit`). One piece unit per distinct member unit and `yield_per_anchor_unit` (1 sheet = yield pieces). The KT recipe line of each member (`production_recipe_lines`) gets the piece unit and quantity 1, so the KA need of a KT item equals the need of `main` (KA-0.4MM 2027-01: 161.23 on both sides in dev). A KA without an anchor group gets no conversion. A member without a unit is a dry-run blocker. The dry run lists the planned conversions |
| `stock_opname_items`, `stock_transfer_items` (LEGACY domain) | – | – | Converted in S12f (BR32, Q68): every LEGACY document and its lines become ITEM documents with `item_id`, same number and status, and nothing is posted. The old LEGACY rows stay in the database (BR38). The Q21 rule "not touched" is history. See §9 |

The 24 tables of ADR 0029 are listed in [README → Codebase findings](README.md#schema-apps-apiprismaschemaprisma-migrations).

### Cutover month and location (ASSUMPTION A2)

- Cutover time: the database time of the `--apply` transaction. The ledger sets `created_at` from the database clock
  (`lib/item-stock-ledger.ts:741`), so the script takes no time argument (design review r1).
- Cutover month: the month of the cutover time in Asia/Jakarta, as the `period_month` of the legacy stock rows. The
  script reads only that month.
- Location: `location_id` of a legacy stock row is a Warehouse id or an outlet id. The item stock key uses the same id
  with its location kind. A location id that is neither is a blocker.

## 3. Mapping file (BR3, AB3)

One CSV file, UTF-8, comma or semicolon delimiter (ADR 0024 primitives). Header:

```
KIND,SOURCE_TYPE,SOURCE_CODE,VALUE
```

| KIND | SOURCE_TYPE | SOURCE_CODE | VALUE | Resolves |
|---|---|---|---|---|
| `SKU` | `FG` or `RM` | FG code, or RM barcode, or `id:<uuid>` for an RM without a barcode | the new SKU | SKU collision, RM without a barcode |
| `STATUS` | `FG` | FG code | `ACTIVE`, `NEW_LAUNCHING`, or `DISCONTINUE` | FG with status PENDING |
| `PREFERRED_SUPPLIER` | `FG` or `RM` | code or barcode | supplier code | supplier rows without a preferred row |
| `DROP_SUPPLIER` | `FG` or `RM` | code or barcode | supplier code | more than 5 supplier rows |
| `LEAD_TIME` | `FG` or `RM` | code or barcode | `<supplier code>:<days>` with days a whole number of at least 1, or `<supplier code>:-` for no lead time | a supplier row whose lead time breaks CHECK `item_suppliers_lead_time_check` (NULL or at least 1; dev: 4 rows with 0; S12a T10) |
| `PAIR` | `RM` | RM barcode, or `id:<uuid>` | FG code, equal to the RM barcode | SKU collision of an RM and an FG (S12c-2 Q34, Q42) |
| `UNIT` | `FG` or `RM` | FG code, or RM barcode or `id:<uuid>` | name of an existing unit | different units of an FG and its paired RM (Q36) |
| `OTHERS` | `FG` | FG code | `false` | Others FG that is paired with an RM that is not Others (Q37) |

Validation, all before any write:
- Each row resolves exactly one open blocker. A row for a source that has no blocker is refused (AB3).
- `VALUE` of `SKU` passes the item SKU schema of `@erp/shared` and is not used by another item or another mapping row.
- A cell that starts with `=`, `+`, `-`, `@`, tab, or CR is refused (ADR 0024 formula guard).
- A refusal names the file line number. One refused row stops the run.

The kinds `PAIR`, `UNIT`, and `OTHERS` replace data steps that the rehearsal did in the old system (S12c-2 Q42). The production data stays as it is
until the cutover. The script reads the legacy tables and never writes them. It applies the three kinds inside its one transaction, before the
preconditions: the RM joins the FG item like a legacy pair (`raw_materials.paired_fg_id`, D4, BR2) in every stage, control total, and blocker, and
`plan_purchase` is true (BR6). The dry run lists the rows it applied.
- `PAIR` is refused when: the RM is already paired; the FG already has a paired RM (legacy or another `PAIR` row); the RM is Others; the RM barcode is not
  equal to the FG code; or the units differ and no `UNIT` row makes them equal.
- `UNIT` sets the unit of that source for the pair check and for the item. It is valid only for an FG or RM in a pair (legacy or `PAIR`) whose two units
  differ, with a `VALUE` that is another unit than the current one. Unit names are matched without case; a name used by two units is refused.
- `OTHERS` is valid only for an Others FG that is paired (legacy or `PAIR`) with an RM that is not Others. The item is not Others; the FG row stays as it is.

## 4. Preconditions (BR12)

| Check | Refusal text (script output) |
|---|---|
| Any row in `items`, `item_stock_movements`, `item_issuances`, `production_recipes`, `item_suppliers`, or any ADR 0029 row with `item_id` set | `Tabel item sudah berisi` |
| A legacy transfer not in a final status | `Transfer lama masih terbuka: <number>` |
| A LEGACY opname not POSTED or CANCELLED | `Opname lama masih terbuka: <number>` |

Legacy condition documents need no check: enum `ConditionDocumentStatus` holds only POSTED and REVERSED, both final (S12a CODE review r1).
| A negative carried balance (latest month up to the cutover month, Q38) of a live item | `Saldo negatif: <SKU> <location> <condition>` |

Blockers found by the development rehearsal (S12a T10; README BR3 via Q18). The dry run lists each; the mapping file
resolves the supplier lead time (`LEAD_TIME`) and an invalid SKU (`SKU`); the user fixes the others in the old system:

| Blocker | Rule it protects |
|---|---|
| `SKU_INVALID` | A SKU must pass `ItemSkuSchema`. A `SKU` mapping row resolves it |
| `SUPPLIER_DUPLICATE` | An item holds one row per supplier. The user fixes it in the old system |
| `STOCK_LOCATION_UNKNOWN` | A stock row must name a known location. The user fixes it in the old system |
| `SUPPLIER_LEAD_TIME_INVALID` | CHECK `item_suppliers_lead_time_check` (NULL or at least 1; dev: 4 rows with 0) |
| `ISSUANCE_QTY_FRACTIONAL` | FG issuance quantities are whole numbers |
| `RECIPE_QTY_INVALID` | CHECK `production_recipe_lines_quantity_check` |
| `STOCK_QTY_FRACTIONAL` | FG item stock is a whole number (a paired RM decimal balance) |
| `STOCK_CONDITION_REFUSED` | Conditions the item ledger allows at the location (outlets) |
| `ITEM_INCOMPLETE` | Items NOT NULL columns and CHECK `items_type_fields_check` (S12a T8) |
| `CATEGORY_NAME_TOO_LONG` | `item_categories.name` holds at most 100 characters; legacy names hold up to 255 (S12a CODE review r1) |
| `KEY_COLLISION` | Mirror unique keys on `item_id` of the ADR 0029 tables (S12a T8) |

## 5. Frozen legacy tables (S12b, BR14, ASSUMPTION A3)

These tables keep their rows and their Prisma models after S12b. No source file names them outside the allowlist of README BR14: `apps/api/prisma/`, the S12a script and gate
tool, the test setup and migration tests, the three history readers of Q23, the integration stock document id
check, the warehouse role-change guard (`warehouse.service.ts`), and the legacy-rows test helper (`src/test/fixtures/legacy-rows.ts`: seed, cleanup, and read-back assertions of tests that guard a rule still in force; every use marked OLD-ROW or FK-GUARD). The frozen-table arch test holds the list.

`finish_goods`, `raw_materials`, `finish_good_categories`, `raw_mat_categories`, `fg_stocks`, `rm_stocks`,
`stock_movements`, `stock_condition_documents`, `stock_document_attachments` (legacy attachments; items use
`item_stock_document_attachments`), `fg_issuances`,
`rm_issuances`, `fg_recipes`, `fg_recipe_items`, `supplier_materials`, `fg_sheet_sync_failures`,
`raw_material_sheet_sync_failures`, `rm_anchor_group_items`, `qc_handover_items`.

Correction 2026-12-18 (S12b plan; ASSUMPTION A3 was wrong for two tables): `forecast_config_histories` and
`purchase_approval_corrections` stay live tables, because item code writes them (`forecast/settings/settings.service.ts`,
`item/item-forecast.service.ts`, `purchase/po/approval/approval.service.ts`). Only the column
`purchase_approval_corrections.anchor_rm_id` is legacy; new rows leave it empty, and the arch test refuses its relation.

Correction 2026-12-21 (QC back-merge, [plan](../../../plans/2026-12-21-back-merge-qc-final-decision.md), BR1, BR9): `qc_handover_items` is live again and is no longer frozen. The #995 Penyerahan (`qc_handovers`, `qc_handover_items`, status `SENT` → `RECEIVED`) replaced the staging `qc_penyerahan`, so item code reads and writes it. The table left `FROZEN_TABLES` in `frozen-legacy-tables.arch.test.ts`. The list above is the S12b list as written; read it without `qc_handover_items`.

The models stay in `schema.prisma`, so `prisma migrate dev` never generates a DROP for them. A later job drops them
(user Q3).

Kept and shared, not frozen: `finish_good_sizes` (`items.size_id`), `issuance_channels` (item issuance), `units`.

S12f (implemented, BR34, PR #1048): the allowlist shrank to `apps/api/prisma/`, the item-migration and item-gate scripts and their
tests, the test setup, the migration tests, and the old-rows fixture. The three Q23 history readers, the integration
stock document check, and the Warehouse role-change guard read the item-keyed history of §9 instead.

`purchase_receipt_items.stock_movement_id` keeps its FK to `stock_movements` for old receipts. New receipts use
`item_stock_movement_id` (CHECK `purchase_receipt_items_movement_one_check`).

## 6. Permission keys (S12b, BR15)

Earlier `staging` migrations already add the item key to each role that holds the matching legacy key; release 1
applies them on production through `migrate deploy` ([ADR 0031](../../../architecture/0031-item-release-migration.md) →
Key map). S12b adds one data migration that removes the legacy keys of the Key map from `roles.permissions` (an
`array_remove` per key, one `UPDATE`). It adds no key. `inventory:issuance-channel:manage` stays: it moves with the
issuance channel code. Legacy keys leave `packages/shared/src/rbac/permissions.ts` in the same sub-slice.

## 7. Contract migration (S12d, BR17)

Rewritten 2026-12-22 (S12d update, README Q69, Q70) for the schema after S12f. S12f BR32 converted every LEGACY stock
opname and transfer in place and set their old keys to NULL (§9 → Legacy documents), so the Q21 exception is gone.

One migration, in this order:
1. A `DO` block refuses the run and changes nothing when any of these counts is above zero: rows with `item_id` NULL in
   each ADR 0029 table; rows of `stock_opnames`, `stock_opname_items`, `stock_transfers`, and `stock_transfer_items` with
   `stock_domain` LEGACY; rows of a dual-key table where an old key column is not NULL (Q22: the script left them empty,
   BR32 cleared the converted lines). The exception names the table and the count (AC28, AC70).
2. Drop the CHECKs that name an old key: `*_owner_check`, `*_identity_check`, `*_item_pair_check`, and the pair and
   anchor CHECKs of README → Codebase findings. On `stock_opname_items` and `stock_transfer_items` this includes the
   identity CHECKs that allowed LEGACY lines.
3. Drop the old FK constraints, and the unique keys and indexes on the old keys.
4. Drop the old key columns of every dual-key table: `fg_id`, `rm_id`, `raw_material_id`, `anchor_rm_id`,
   `reference_fg_id`; on `stock_opname_items` also `entity_type` and `entity_id` (AC68).
5. Set `item_id` and `item_type` NOT NULL on every ADR 0029 table, `stock_opname_items` and `stock_transfer_items` included.
6. Drop the triggers `fg_rm_pair_invariant_rm` and `fg_rm_pair_invariant_fg`, the function
   `fg_rm_pair_invariant_check()`, the column `raw_materials.paired_fg_id` with its unique index, and the column
   `finish_goods.count_fg_stock_in_rm_planning`.

Stays (Q70, BR38; AC69): the legacy tables of §5, the two backup tables outside Prisma
(`fg_recipe_items_bak_20261123_shr`, `finish_good_forecast_params_bak_20261208`), the `stock_domain` columns with the
enum value LEGACY, and `purchase_receipt_items.stock_movement_id` with its FK to the frozen `stock_movements`. A separate
job with its own written sign-off drops them.

In the same sub-slice, the readers and `@erp/shared` drop the old-row filter (`item_id: { not: null }`, `item_id IS NOT NULL`;
35 API files on `staging` `92821e287`), and the Prisma models lose the dropped fields. The exact column, constraint, and
index inventory is the first task of the S12d plan: it reads `information_schema` and `pg_constraint` of a database at the
S12d base, because S12b–S12f changed constraints after this design.

## 8. Intended differences of S12

| ID | Area | Side A (`main`) | Side B (`staging` after the script) | Source |
|---|---|---|---|---|
| ID1 | RM planning of a paired FG | A live paired RM adds the FG stock when `count_fg_stock_in_rm_planning` is on (5 FG in dev) | The FG item is one item; its stock counts once | D4; pair removal |
| ID2 | Stock history before the cutover | Monthly snapshots per month | One opening movement per key at the cutover; older months only in the frozen tables | User Q5 |
| ID3 | Category of a merged name | Two categories with the same name | One item category | User Q8 |
| ID4 | FG status FAVOURITE | FAVOURITE | ACTIVE | User Q11 |
| ID5 | SKUs from the mapping file | Old code or barcode | The mapping file SKU | User Q4 |
| ID7 | FG Forecast of a paired FG | Allocates the gross forecast against the FG stock only | Allocates against the FG item stock, which holds the paired RM stock too (D4); for example GS15-P final 156 on `main`, 0 on items with 3,320 in stock | User 2026-12-18 (S12c-1 T7, X2) |
| ID6 | Recipe of a paired FG | Holds its paired RM × 1 | The self line is dropped; the BOM of a paired FG no longer asks for the paired RM; the FG item is planned through "Rencanakan Pembelian". In the FG mode, the RM Sales History of a paired item shows only its usage as a component of other FG items; `main` added its own FG issuance through the self line (S12e audit: 19 paired SKUs, for example `PB15-HS` 30,189 on `main`, 15,190 on items in 2026-11); the own issuance shows in FG Sales Analytics | User Q19, Q17 |
| ID8 | `min_stock` of a paired RM | The RM row holds `min_stock` (85 paired RM on `mandalika`, 82 with 1,000) | The FG item has no `min_stock` (§1); the value stays in the frozen RM row | User Q49 (S12e, 2026-12-19) |
| ID9 | Name and category of a paired RM | The RM keeps its own name and category (24 names, 20 categories differ on `mandalika`) | The FG item name and category show (BR2, one item) | User Q52 (S12e) |

The gate tool also reads the intended differences of every earlier slice from its module docs (BR20). Since S12c-1 it loads
`apps/api/scripts/item-gate/intended-slices.json` for them: one entry per ID row of every slice doc, a value relation (plan note
N2) or `no_gap` with a reason. A test reads the ID tables of the slice docs and of this section, so an ID row added here
needs an entry in that file. The classes, the decisions, and the run history are in [gap-analysis.md](gap-analysis.md).

Rules of this section that the gate applies (the report names them `item/release#ID7-*`):

| Rule | Effect removed | Decision |
|---|---|---|
| `ID7-X2` | FG Forecast of a paired FG allocates against the stock that holds the paired RM stock | Q26 |
| `ID7-X4` | A component of paired FGs follows that allocation | Q26 |
| `ID7-X2-ANCHOR-NEED`, `ID7-X2-ANCHOR-RECOMMENDATION` | KA need and recommendation from the stock and open PO of the KT members | Q26, Q31 |
| `ID3` (S12 file) | A category name that differs only in case or spaces (BR5: one item category per name) | Q8; S12c-2 Q37 |

S12e changes of the gate tool (BR27, implemented ([plan](../../../plans/2026-12-19-item-s12e-parity-fixes.md))):
- Relation `need_from_issuance` (rm-items ID1-Y3, ID2-Y3) matches only a component that is a Kertas Absorb anchor: the anchor of
  an `anchor_members` row of the side A export, or a SKU with the prefix `KA-` (`KERTAS_TESTER_SKU_PREFIXES.RM`).
- The report lists, for each removed GAP, every intended rule that it obeys; the count of a rule counts every GAP that obeys it,
  and a GAP still leaves the report once (the first rule removes it). A new table "GAPs with several rules" names each such GAP.

The corrected KT lines of Q30 are intended under `forecast/rm-items` ID6 (rule `ID6-Z1`). The report lists each one with both values ("Corrected lines (Q30)").

## 9. Pre-cutover history on item keys (S12f, BR30–BR35, ADR 0032)

Implemented, merged into `staging` (S12f, PR #1048; [plan](../../../plans/2026-12-21-item-s12f-full-history.md)). The S12f stages run inside the `item:migrate` transaction, after stage 5 (stock openings). The identity map
of §1 (paired RM → FG item, BR2) and the location rule of §2 apply to every stage.

### `item_stock_history_movements` (new, BR30)

One row per `stock_movements` row. No live reader of balances, availability, reservations, or postings reads it (AB8).

| Column | Source | Constraint |
|---|---|---|
| `id` Int | `stock_movements.id` | PK |
| `item_id`, `item_type` | item of `entity_type`/`entity_id` by the identity map | FK `items(id, type)` Restrict |
| `source_type` | `entity_type` (FG or RM, as `ItemType`) | NOT NULL |
| `warehouse_id`, `outlet_id` | `location_id` by its location kind | FKs Restrict; CHECK `num_nonnulls(warehouse_id, outlet_id) = 1` |
| `stock_condition`, `movement_type` | same | existing enums |
| `qty`, `qty_before`, `qty_after` | same | same precision as the source; no integer CHECK (the values are history) |
| `reason`, `ref_type`, `ref_id` | same | |
| `correction_of_id` | same | self FK, Restrict |
| `condition_document_id` | same id, now in `item_stock_condition_documents` | FK Restrict |
| `posting_group_id`, `idempotency_scope`, `idempotency_key`, `request_hash` | same | nullable as in the source (`StockMovement`); UNIQUE (`idempotency_scope`, `idempotency_key`) as in the source |
| `period_month` | same | Date |
| `actor`, `created_at` | `created_by`, `created_at` | |

Indexes: (`item_id`, `created_at`), (`warehouse_id`, `created_at`), (`outlet_id`, `created_at`).

### `item_stock_history_snapshots` (new, BR31)

One row per `fg_stocks` and `rm_stocks` row, every month (also the cutover month). No row is merged.

| Column | Source | Constraint |
|---|---|---|
| `id` | new uuid | PK |
| `source_type`, `source_id` Int | `FG` + `fg_stocks.id`, or `RM` + `rm_stocks.id` (both Int and both start at 1, so the id alone can repeat) | UNIQUE (`source_type`, `source_id`) |
| `item_id`, `item_type` | identity map | FK `items(id, type)` Restrict |
| `warehouse_id`, `outlet_id` | `location_id` by its location kind | FKs Restrict; CHECK `num_nonnulls(...) = 1` |
| `stock_condition`, `period_month`, `qty`, `qty_before` | same; `qty` and `qty_before` are Decimal, because `fg_stocks` holds Int and `rm_stocks` holds Decimal | |
| `actor`, `recorded_at` | `updated_by` (nullable in the source), `updated_at` | `actor` nullable |

Index: (`item_id`, `period_month`).

### Legacy documents (BR32)

- **Stock opname.** In place: `stock_opnames.stock_domain` LEGACY → ITEM and `stock_period` → NULL (CHECK
  `stock_opnames_period_domain_check`); every other header column stays, also `count_month` and `posting_group_id`.
  Lines: `stock_domain` → ITEM, `item_id`/`item_type` from `entity_type`/`entity_id`, `entity_type`/`entity_id` → NULL
  (CHECK `stock_opname_items_identity_check`). Decisions and count corrections stay as they are (no entity column).
- **Stock transfer.** In place: header and lines `stock_domain` → ITEM; lines `item_id`/`item_type` from `fg_id`/`rm_id`,
  which become NULL (CHECK `stock_transfer_items_identity_check`). `reserved_qty` stays 0.
- **Condition document.** Copy each `stock_condition_documents` row to `item_stock_condition_documents` with the same
  `id`, `slug`, and `document_number`; `item_id`/`item_type` by the identity map; `warehouse_id` or `outlet_id` from
  `location_type`/`location_id`. `posting_group_id`, `source_type`, and `source_id` have no item column and stay in the
  frozen row. Each live `stock_document_attachments` row copies to `item_stock_document_attachments` with the same
  `file_key`. A deleted attachment (`deleted_at` set) is not copied; the dry run lists it (ASSUMPTION A7).
- The schema default `stock_opnames.stock_domain @default(LEGACY)` becomes ITEM.

### Receipt link (BR33)

New column `purchase_receipt_items.item_stock_history_movement_id` Int NULL, FK to `item_stock_history_movements(id)`
Restrict. CHECK `purchase_receipt_items_movement_one_check` becomes
`num_nonnulls(stock_movement_id, item_stock_movement_id, item_stock_history_movement_id) <= 1`. The script sets the
new column to the old `stock_movement_id` and sets `stock_movement_id` to NULL.

### New blockers (dry run)

| Code | When |
|---|---|
| `HISTORY_LINE_COLLISION` | Two lines of one converted opname or transfer map to the same item (and condition, for a transfer): an FG and its paired RM. The script never sums (BR32) |
| `HISTORY_QTY_FRACTIONAL` | A converted document line of a paired RM has a fractional quantity and becomes an FG line, which needs whole numbers (CHECK `stock_opname_items_*_qty_check`) |
| `HISTORY_TRANSFER_CONDITION` | A LEGACY transfer line of an RM item with a condition other than GOOD: CHECK `stock_transfer_items_item_condition_check` allows REJECT and RETURN only on FG lines of the ITEM domain. LEGACY lines never hold RETURN (CHECK `stock_transfer_items_legacy_no_return_check`) |
| `HISTORY_LOCATION_UNKNOWN` | A legacy movement, snapshot, or condition document names a location that is neither a Warehouse nor an outlet |
| `HISTORY_CONDITION_DOCUMENT_CHECK` | A legacy condition document that the item condition document CHECKs refuse: an RM item that maps to no FG item (`item_stock_cd_item_type_check` allows FG only), or an outlet document other than the directions of `item_stock_cd_outlet_direction_check`. Without this code the apply stops on the CHECK (exit 3, rollback) after a clean dry run (T8 report, 2026-12-21) |

On the `mandalika` clone (2026-12-20) each count is 0 (README Codebase findings S12f); the clone has 0 legacy condition documents.

### Control totals (BR35)

| Name | Source | Target |
|---|---|---|
| `history_movement_rows` | `stock_movements` rows | `item_stock_history_movements` rows |
| `history_movement_qty:<period>:<type>` | sum of `qty` | sum of `qty` |
| `history_snapshot_rows` | `fg_stocks` + `rm_stocks` rows | `item_stock_history_snapshots` rows |
| `history_snapshot_qty:<period>:<condition>` | sum of `qty` | sum of `qty` |
| `history_documents:<kind>`, `history_document_lines:<kind>` | LEGACY opnames, transfers, condition documents and their lines | ITEM documents converted, item condition documents copied |
| `history_receipt_links` | receipt lines with `stock_movement_id` | receipt lines with `item_stock_history_movement_id` |
| `legacy_documents_left` | 0 | LEGACY opnames and transfers after the stage |
| `live_balance_hash` | hash of every item balance before the S12f stages | the same hash after them (AB8) |
| `history_movement_hash` | md5 of the sorted tuples (id, mapped item, location, condition, type, qty, qty_before, qty_after, created_at) of `stock_movements` | the same tuples read from `item_stock_history_movements` |
| `history_snapshot_hash` | md5 of the sorted tuples (source type, source id, mapped item, location, condition, period, qty) of `fg_stocks` and `rm_stocks` | the same tuples read from `item_stock_history_snapshots` |
| `history_document_line_hash:<kind>` | md5 of the sorted tuples (line id, mapped item, quantities) of the LEGACY lines before the stage | the same tuples of the converted lines after it |
| `history_condition_document_hash` | md5 of the sorted tuples (id, mapped item, location, from, to, qty, status) of `stock_condition_documents`, and of (id, document id, `file_key`) of their live attachments | the same tuples read from the item tables |

A row count alone can hide one lost row and one duplicated row. The hashes compare each row by its identity and
content, as the S12a `stock_key_hash` does (DESIGN review r2 B22).

## 10. English names (S12f, BR36, BR37)

Implemented, merged into `staging` (S12f, PR #1048; [plan](../../../plans/2026-12-21-item-s12f-full-history.md)). One migration renames with `ALTER TABLE … RENAME COLUMN`, `ALTER TYPE … RENAME VALUE`, `ALTER FUNCTION …
RENAME`, and `ALTER TRIGGER … RENAME`. The generated Prisma SQL (DROP and ADD) is replaced by these statements (AB9).
`ALTER TABLE … RENAME CONSTRAINT` and `ALTER INDEX … RENAME` rename the constraint and index names, which a column
rename keeps. `ALTER TABLE <index> RENAME COLUMN` renames an index attribute, which a column rename also keeps (N0). The function body that names the old columns is recreated with the new names. Source of the list: the
catalog of the `mandalika` clone and `rg` of `apps/api/prisma/migrations/` (DESIGN review r1 B1).

S12f renames (BR36):

| Object | Old | New |
|---|---|---|
| `stock_opnames` column | `pj_account_id` | `pic_account_id` |
| `stock_opnames` index and FK | `stock_opnames_pj_account_id_idx`, `stock_opnames_pj_account_id_fkey` | `stock_opnames_pic_account_id_idx`, `stock_opnames_pic_account_id_fkey` |
| named NOT NULL constraint (PostgreSQL 18) | `stock_opnames_pj_account_id_not_null` | `stock_opnames_pic_account_id_not_null` |
| index attribute (a column rename keeps it) | `stock_opnames_pic_account_id_idx.pj_account_id` | `pic_account_id` |
| QC index attributes left by the #995 port (N0, AC58) | `qc_incomings_delivery_note_date_idx.sj_date`, `qc_incomings_delivery_note_number_trgm_idx.sj_number` | `delivery_note_date`, `delivery_note_number` |
| Prisma relation | `StockOpname.pj`, `Account.stock_opnames_as_pj`, relation name `StockOpnamePj` | `StockOpname.pic`, `Account.stock_opnames_as_pic`, `StockOpnamePic` |
| route | `GET /warehouse/stock-opname/pj-options` | `GET /warehouse/stock-opname/pic-options` |

Done in the #995 port (PR #1030, merge `3460ef1bc`, migration `20261221100200_qc_delivery_note_names`, README Q66).
S12f checks the result at N0 (AC58):

| Object | Old | New | Status |
|---|---|---|---|
| `qc_incomings` column | `sj_number` | `delivery_note_number` | done in the port |
| `qc_incomings` column | `sj_date` | `delivery_note_date` | done in the port |
| `qc_incomings` column | `sj_document_required` | `delivery_note_document_required` | done in the port |
| `qc_incoming_items` column | `sj_qty` | `delivery_note_qty` | done in the port |
| `qc_counts` column | `matches_sj` | `matches_delivery_note` | done in the port |
| `QCAttachmentDocumentType` value | `SURAT_JALAN` | `DELIVERY_NOTE` | done in the port |
| function | `qc_arrival_sj_document_check` | `qc_arrival_delivery_note_document_check` | done in the port |
| constraint triggers | `qc_arrival_sj_document_attachment`, `qc_arrival_sj_document_incoming_insert`, `qc_arrival_sj_document_incoming_update` | the same names with `delivery_note` | done in the port (dropped and created again: `ALTER TRIGGER ... RENAME` keeps the old `pg_constraint` name) |
| `qc_incomings` indexes | `qc_incomings_sj_date_idx`, `qc_incomings_sj_number_trgm_idx` | `qc_incomings_delivery_note_date_idx`, `qc_incomings_delivery_note_number_trgm_idx` | done in the port |
| `qc_incomings` CHECK | `qc_incomings_sj_after_receipt_check` | `qc_incomings_delivery_note_after_receipt_check` | renamed in the port when it exists (migration `20261221090800` drops it on a database that ran it) |
| named NOT NULL constraints (PostgreSQL 18) of the QC columns | `qc_incomings_sj_document_required_not_null`, `qc_incoming_items_sj_qty_not_null`, `qc_counts_matches_sj_not_null` | the same names with `delivery_note` | renamed in the port when they exist |

Wire: every `@erp/shared` field with an old name takes the new name (`pj_account_id` → `pic_account_id`, `pj` → `pic`,
`pj_name` → `pic_name`). The warehouse next step (`packages/shared/src/warehouse/next-step.schema.ts`) renames `peran` → `role`
and its values "Staf Gudang", "Kepala Gudang", "PJ" → `staff`, `head`, `pic`; the web maps them to the same labels, with
`WAREHOUSE_ROLE_LABELS` for `staff` and `head` (README Q67). No old name stays as an alias: the web app is the only client of
these fields (no integration path or field uses them, README Codebase findings S12f). The UI text stays Indonesian.
The company terms of BR37 keep their names. N0 (2026-12-21) checked the port's new columns for `pj` and the port's `sj` result (README Q65, Q66).

Exception (stored results, S11): an answer stored with an idempotency key before the rename keeps `sj_*` keys in its JSON. `incoming-stored-result.shared.ts` reads them under the new names. The names `sj_number` and `SURAT_JALAN` therefore stay in that file and in its test, and in `src/test/migration/`. The scan of AC13 allows these places.
