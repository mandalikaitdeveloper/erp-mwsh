> History note (S12b, 2026-12-18): this file names the old FG and RM masters ("Daftar Produk", "Daftar RM", RM barcode, FG code, paired RM) because it designs their removal. Read each hit of these terms as history.

# Item S12 — migration, FG and RM removal, release

Status: S12a implemented, QA PASS 2026-12-18 ([report](../../../qa/2026-12-17-item-s12a.md); branch `feature/item-s12-release`, tier Full): `item:migrate` and `item:gate` (BR1–BR13, BR20, BR21). S12b implemented, QA PASS 2026-12-18 ([report](../../../qa/2026-12-18-item-s12b.md); [plan](../../../plans/2026-12-18-item-s12b-removal.md), branch `feature/item-s12b-removal`; BR14–BR16, BR18, BR19). S12c-1 implemented, QA PASS 2026-12-18 ([report](../../../qa/2026-12-18-item-s12c1.md); [plan](../../../plans/2026-12-18-item-s12c1-gap-analysis.md), PR #1012): the gate reads the intended differences of every earlier slice, 0 GAP on development clones in both modes ([gap analysis](gap-analysis.md)), and the [runbook](runbook.md) is written. S12c-2 implemented, QA PASS, merged into `staging` (PR #1016; [report](../../../qa/2026-12-19-item-s12c2.md); [rehearsal](rehearsal.md); [plan](../../../plans/2026-12-19-item-s12c2-rehearsal.md)): read-only dumps of the three production deployments, 0 GAP in both forecast modes on each after the decisions Q33–Q37 and the gate rules of T24. S12e implemented, QA PASS, merged into `staging` (PR #1025; [report](../../../qa/2026-12-19-item-s12e.md); [plan](../../../plans/2026-12-19-item-s12e-parity-fixes.md); BR22–BR29). S12f implemented, QA PASS 2026-12-22, merged into `staging` (PR #1048; [report](../../../qa/2026-12-22-item-s12f.md); [plan](../../../plans/2026-12-21-item-s12f-full-history.md), tier Full): full history on item keys, the last legacy readers removed, English names of `pj` (BR30–BR39; the `sj` names came with the #995 port, Q66). S12a, S12b, S12c-1, S12c-2, S12e, and S12f are each merged into `staging` (PR #1004, #1013, #1012, #1016, #1025, #1048). Release 1 is not on `main`: that step belongs to the user. S12d is designed and its [plan](../../../plans/2026-12-22-item-s12d-contract-migration.md) is written. Its build waits for the written sign-off of release 1 (BR17). The drop job of Q70 comes later.
Owner modules: script `apps/api/scripts/` (implemented), every module that still reads FG or RM
Base path: none (no new endpoint expected)
Plans: [S12a](../../../plans/2026-12-17-item-s12a-migration-script.md), [S12b](../../../plans/2026-12-18-item-s12b-removal.md), [S12c-1](../../../plans/2026-12-18-item-s12c1-gap-analysis.md), [S12c-2](../../../plans/2026-12-19-item-s12c2-rehearsal.md), [S12e](../../../plans/2026-12-19-item-s12e-parity-fixes.md), [S12f](../../../plans/2026-12-21-item-s12f-full-history.md), [S12d](../../../plans/2026-12-22-item-s12d-contract-migration.md) (written, build waits for release 1). Slice list: [slices-todo.md → S12](../slices-todo.md#s12--contract-and-release)

## Purpose

S12 is the last item slice. It moves the production data of the old FG and RM masters to items, removes the FG and
RM code, and ends with the `staging` → `main` release. After S12, every module uses items only.

## Problem and impact

- **Problem.** Production (`main`) has no item slice (D5). Every module on `staging` reads only rows with an `item_id`
  (ADR 0029). If `staging` goes to production without a data move, every moved screen is empty: no item, no stock,
  no issuance history, no recipe, no supplier, no open PO line.
- **Who has it.** Every production user of Inventory, Warehouse, Forecast, Purchase, QC, Prodev, Outlet, and the
  integration clients (POS, e-commerce).
- **Outcome.** One release moves production from FG and RM to items with no loss of data and no unexplained change
  of a result.
- **Success signal.** The release gate (slices-todo §6 Decision 2026-12-07 item 8): on one production clone, side A
  (`main` build) and side B (`staging` build after the script) agree per SKU on the data and per SKU and month on the
  results. Each difference is on the "intended differences" list of a slice.
- **Non-goals.** Item stock Follow-ups 4–7, 9, 10 (after S12, user 2026-12-17). QC lot inspection (PR #978). A new
  screen or endpoint. Organization or tenant isolation (`AGENTS.md` → Open decisions).
- **Affected.** Database (24 dual-key tables, about 20 legacy tables), API (about 111 pure legacy files, about 58
  item-world files that still read legacy tables), web (about 190 legacy files), `@erp/shared` (about 40 files),
  scripts, seeds, about 380 test files.

### Parity audit (S12e, 2026-12-19)

- **Problem.** The release gate (BR20) compares aggregates and removes intended differences with rules. On a fresh
  `mandalika` production clone (dumped read-only 2026-12-19) it gives 0 GAP in both modes, but a field-level audit of
  master data, forecast, Purchase Order, behavior, and the other item readers found differences that no record
  explains. One of them breaks a screen: the PO detail answers 500 for 74 of 152 POs on the `staging` build.
- **Who has it.** Purchase users (PO detail), planners (RM Recommendation Open PO and history), item list users, the
  integration catalog clients, and the release owner (the gate report).
- **Outcome.** Every difference between side A (`main`) and side B (`staging` after the script) on the `mandalika`
  clone is fixed or has a written decision. The audit report is [parity-audit-mandalika.md](parity-audit-mandalika.md).
- **Success signal.** The parity audit rerun on the clone finds no difference without a record, and the release gate
  stays at 0 GAP in both modes.
- **Non-goals.** A new screen, endpoint, migration, or `@erp/shared` contract change. The other deployments
  (`flamboyan`, `performance`) are not audited in this job. Production data is never changed.

### Full history and English names (S12f, 2026-12-21)

- **Problem.** After S12e the `staging` build reads items, but the stock history before the cutover stays only in
  the frozen legacy tables. On the `mandalika` clone (dump 2026-12-20) that is 4,875 stock movements (2026-10 to
  2026-12), 10,553 monthly stock snapshots before the cutover month (2026-04 to 2026-11), 7 LEGACY stock opnames with
  2,796 lines, and 9 purchase receipt lines that point at a legacy movement. Five product readers still read frozen
  tables (BR14 allowlist). The user drops the legacy tables later (Q56). Then that history and those readers break.
  The schema also holds Indonesian identifiers: `sj_*`, `SURAT_JALAN`, and `pj_account_id` (the `sj` part moved to
  the #995 port, Q66).
- **Who has it.** Warehouse users (opname and transfer history), purchasing (receipt history), integration clients
  (POS stock documents with a pre-cutover idempotency key), administrators (Warehouse role change), and developers
  (one English vocabulary in the schema and the code).
- **Outcome.** After `item:migrate`, every legacy history row has an item-keyed copy, no product code reads a frozen
  table, and the schema uses English names except the company terms of Q58 and Q59.
- **Success signal.** The control totals of each history stage are equal. The release gate stays at 0 GAP in both
  modes on the `mandalika` clone. A `staging` build under a database role without read grants on the frozen tables
  answers no permission error on any route (the method of the items-only sweep of 2026-12-21).
- **Non-goals.** The drop of the legacy tables, the old key columns, the pair objects, and the backup tables: a later
  job after the user signs off that the release is stable (Q56; BR17 stays). A new screen or endpoint for the old
  history (Q60). A rename of the company terms `opname`, `penyerahan`, `bardat`, `rekap`, `acuan`, `edar` (Q58,
  Q59). A rehearsal on `flamboyan` and `performance` in this job (Q63).
- **Affected.** The S12a script (new stages), the database (item-keyed history tables, rename migration), warehouse
  opname and transfer, the integration stock document check, the Warehouse role guard, purchase receipts, QC incoming
  (delivery note fields), stock opname (person in charge), `@erp/shared` schemas of QC and stock opname, the web
  features of QC and stock opname.
- **Dependency.** The #995 port (`feature/qc-back-merge-items`, another session) merges into `staging` first. It drops
  `qc_penyerahan`, makes `qc_handovers` and `qc_handover_items` live, keeps `pj_account_id`, and renames the QC `sj`
  identifiers to `delivery_note` (Q66). S12f writes
  only planning docs until that merge (user 2026-12-21, Q65).

### S12d update and docs sync (2026-12-22)

- **Problem.** S12a, S12b, S12c-1, S12c-2, S12e, and S12f are merged into `staging` (PR #1004, #1013, #1012, #1016,
  #1025, #1048). The status lines, the plan links, and the Scope table of this folder, `docs/prd/README.md`, and
  `slices-todo.md` still showed S12c-2 and S12f as waiting for QA and S12d as design-only. The S12d design (BR17,
  data.md §7) still keeps the old keys on the LEGACY lines of `stock_transfer_items` and `stock_opname_items` (Q21).
  S12f BR32 converted every LEGACY document to ITEM (Q68), so that exception is stale.
- **Who has it.** The release owner (release 1 and release 2 decisions), the next agent that builds S12d, and the QA
  holder (reads the status rows).
- **Outcome.** The docs show the merged state of every S12 sub-slice. BR17 and data.md §7 describe a migration that
  fits the schema after S12f. A plan for S12d exists and waits for the release 1 sign-off.
- **Success signal.** No S12 doc names a merged sub-slice as not built, design-only, or waiting for QA. The S12d plan passes the
  PLAN review. No S12d migration or code change is on this branch.
- **Non-goals.** The S12d build (release 2): it waits for the written sign-off of release 1 (BR17, Q15). The drop of the
  legacy tables, the two backup tables, and the `stock_domain` column with its enum (BR38): a separate later job (Q70).
  Approved historical records (QA reports, review records, ledgers) stay as written.
- **Affected.** Docs only: this folder, `docs/prd/README.md`, `docs/modules/item/slices-todo.md`, and a new S12d plan.

## Codebase findings

### Production data shape (development database `flamboyan`, schema of `main`, 178 migrations, 2026-12-17)

- No `items` table exists. Production has no item, item stock, item issuance, item recipe, or item supplier. [Certain]
- Legacy rows: 374 FG, 465 RM (464 live; 77 paired with an FG), 11,060 `fg_issuances`, 6,346 `fg_stocks`, 6,255
  `rm_stocks`, 3,982 `stock_movements`, 3,472 `forecasts`, 2,437 `fg_safety_stocks`, 255 `fg_recipes` with 1,282
  lines, 677 `supplier_materials`, 123 `purchase_orders` with 607 lines, 242 `rm_work_orders`, 2,048
  `stock_opname_items`. [Certain]
- Old stock is a monthly snapshot per item, location, condition, and month (`fg_stocks`, `rm_stocks`, periods
  2026-04 to 2026-12, GOOD only in the development data). Item stock is a live balance plus a ledger (ADR 0023). [Certain]
- SKU map (FG code or RM barcode = SKU, item README BR3): 77 paired RM have RM barcode = FG code (D4: they map to
  the FG item). 8 FG codes equal the barcode of an RM that is not their pair. 2 RM have no barcode. `items.sku` is
  unique across types (`schema.prisma` model `Item`). [Certain]
- 6 category names exist in both `finish_good_categories` (30) and `raw_mat_categories` (36). Items use one
  `item_categories` list. [Certain]
- No open legacy transfer; 5 legacy opnames, all POSTED. [Certain, development data only]

### Schema (`apps/api/prisma/schema.prisma`, migrations)

- 24 tables hold an old key and `item_id` with CHECK `num_nonnulls(<old>, item_id) = 1` (ADR 0029): forecast (3),
  RM planning (12), PO and QC (3), prodev and discontinue (5), `stock_transfer_items`, `stock_opname_items`.
  Migrations `20261208120000`, `20261209120000`, `20261214140000`, `20261216150000`, `20261204050731`,
  `20261204192014`. [Certain]
- Legacy tables with an item-world twin: `fg_recipes`/`fg_recipe_items` → production recipe; `fg_stocks`/`rm_stocks`
  → `item_stock_balances`; `stock_movements` → `item_stock_movements`; `stock_condition_documents` → item condition
  documents; `supplier_materials` → `item_suppliers`; `fg_issuances`/`rm_issuances` → `item_issuances`. [Certain]
- Legacy tables with no item twin: `purchase_approval_corrections.anchor_rm_id`, `rm_anchor_group_items` (anchor
  groups were removed in S3b), `qc_handover_items.fg_id` (handover removed, #925), `forecast_config_histories`
  (audit, polymorphic). [Certain]
- `items.size_id` → `finish_good_sizes`: the size table stays (F3). [Certain]
- `purchase_receipt_items.stock_movement_id` → `stock_movements` (Restrict), with a CHECK that also covers
  `item_stock_movement_id` (`20261215100000_qc_item_flow_penyerahan`). [Certain]
- Pair objects still live: `raw_materials.paired_fg_id`, function `fg_rm_pair_invariant_check()`, triggers
  `fg_rm_pair_invariant_rm` and `fg_rm_pair_invariant_fg` (`20261112090000`), column
  `finish_goods.count_fg_stock_in_rm_planning` (`20261112150000`). [Certain]
- No item table has an FK to `finish_goods` or `raw_materials`. [Certain]

### Code

- Pure legacy API: `inventory/fg` (39 files), `inventory/rm` (26), `inventory/issuance/{fg,rm}` (22),
  `inventory/stock-condition`, `master/fg-category`, `master/rm-category`, `queues/fg-sheet.queue.ts`, the FG and RM
  part of `sheet-failure-cleanup`. Queues `FG_SHEET_SYNC`, `FG_IMPORT`, `RM_IMPORT`, `RM_SHEET_SYNC`,
  `FG_ISSUANCE_IMPORT`, `RM_ISSUANCE_IMPORT`. Keys `packages/shared/src/rbac/permissions.ts:49-76`. [Certain]
- Must move before a delete: the issuance channel code (item issuance uses it), the generic stock-condition schemas
  (about 8 web files), `lib/stock-ledger.ts` (legacy ledger used by transfer, opname, receipt, QC),
  `MOVEMENT_ENTITY_TYPE`, `DEFAULT_RM_Z_VALUE`, `PAIR_UNIT_LOCKED`, the supplier part of sheet-failure cleanup. [Certain]
- About 58 item-world API files still read legacy tables, and 42 files carry the old-row filter
  (`item_id IS NOT NULL`). After S12 the filter is redundant. [Certain]
- No arch test freezes the legacy tables today. [Certain]
- Seeds: `prisma/seed.ts` and `prisma/seed-data/{fg,rm,fg-stocks,rm-stocks,fg-issuances,fg-recipes}.json` load the
  legacy tables. [Certain]

### Practice

- Practice: load masters first, then opening balances per item and warehouse at the cutover, then reconcile with
  record counts and control totals against the source after each stage. Keep the old system data read-only.
  [ERPNext: validate the migration](https://docs.frappe.io/erpnext/validate-the-migration),
  [ERPNext: accounting migration overview](https://docs.frappe.io/erpnext/accounting-migration-overview)
- Practice: expand, migrate data, then contract in a separate step. Drop an old column only when no running code
  reads it. [Prisma: data migration](https://www.prisma.io/docs/guides/data-migration),
  [GitLab: dropping columns](https://archives.docs.gitlab.com/14.10/ee/development/database/avoiding_downtime_in_migrations.html)

### Parity audit findings (`mandalika` clone, 2026-12-19)

Full report and counts: [parity-audit-mandalika.md](parity-audit-mandalika.md). Harness and diffs stay in
`/tmp/item-parity-mandalika/`.

- PO timeline: `main` writes an AMENDED audit item as `{item_slug, rm_name, unit_price, ordered_qty?}`
  (`main` `packages/shared/src/purchase/po/po.schema.ts:463`). `staging` parses it with `PurchaseOrderAmendAuditSchema`,
  whose item entry is `.strict()` and needs `sku`, `item_name`, `unit_name` (`packages/shared/src/purchase/po/po.schema.ts:467-474`;
  `apps/api/src/modules/application/purchase/internal/purchase-order.mapper.shared.ts:544,594`). On the clone, 158
  AMENDED rows on 93 POs; 753 item entries of the old shape on 74 POs, each with an `item_slug` that a PO line still has.
- RM Recommendation Open PO: `main` fills the Open PO dialog, `open_po_monthly`, and `work_order_po_gaps`
  (`main` `forecast/rm/internal/rm-forecast.read.shared.ts:454-456`: `fetchOpenPoQuantityMap`, `fetchOpenPoMonthlyMap`,
  `fetchWorkOrderPoGapMap`). `staging` fills only the quantity; the other two are `[]` and the dialog is a stub
  "until S4" (`apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:173,176,342-355`).
  On the clone: dialog rows on 7 SKUs (244 rows), monthly rows on 177 of 310 items, gaps on 5 items; the quantity is equal on 620 of 620 rows.
- RM history in FG mode: `main` reads the usage source `BOM_ONLY` (FG issuance × recipe) when FG Forecast is active
  (`main` `forecast/rm/internal/rm-usage.shared.ts:21`) for the Sales History and the recipe safety average.
  `staging` sets every history period to 0 in FG mode (`forecast/rm/internal/rm-forecast.read.shared.ts:146-155`).
  282 SKUs show 0 on the clone.
- Item timestamps: the script inserts items, supplier rows, and recipes without their source `created_at`/`updated_at`
  (`apps/api/scripts/item-migration/stage-items.ts`). The 756 items hold 2 distinct timestamps. The item list sorts by
  `updated_at` desc, then `id` (`item/item.service.ts:293-299`); `main` FG and RM lists sort by `updated_at` too.
- RM issuance list: `main` lists every live RM with zero cells (`main` `inventory/issuance/rm/issuance.service.ts:164-199`,
  LEFT JOIN). `staging` lists only items with rows (`item/issuance/issuance.service.ts:133-141`, INNER JOIN). The FG
  list is an INNER JOIN on both builds and equal (254 rows).
- Gate rules: relation `need_from_issuance` (rm-items ID1-Y3, ID2-Y3) has no Kertas Absorb restriction
  (`apps/api/scripts/item-gate/intended-relations.ts:565-582`) and removed 5 gaps of `PB10M-GP` and `PB10M-R` (each also
  obeys ID9). `applyIntended` credits only the first matching rule (`apps/api/scripts/item-gate/intended.ts:238-255`):
  65 gaps match two or more rules.
- Kandidat WO: `main` shows the active PO of the current month while add-to-draft uses the Work Order month;
  `staging` uses the Work Order month for both (review `docs/reviews/2026-12-11-item-s4-1-po-be-code-r1.md` BE1-b3-F1).
- Practice: the parity source is the `main` build behavior on the same data (brief 2026-12-19; slices-todo §6 item 8).

### S12f findings (`mandalika` clone dumped 2026-12-20; `staging` `2997cb497`, 36 migrations, then `item:migrate --apply`)

Data:
- Legacy rows: `stock_movements` 4,875 (RM IN 1,324, RM OUT 1,282, FG OUT 1,163, FG IN 1,105, RM CORRECTION 1;
  2026-10-08 to 2026-12-18); `fg_stocks` 6,720 and `rm_stocks` 6,272 (GOOD only, `period_month` 2026-04 to 2026-12;
  5,224 and 5,329 rows before 2026-12); `stock_opnames` 7 (all LEGACY, POSTED) with 2,796 `stock_opname_items`;
  `stock_transfers` 0; `stock_condition_documents` 0; `stock_document_attachments` 0; `rm_issuances` 0. [Certain]
- `stock_movements` columns: `entity_type`, `entity_id`, `location_id`, `type`, `qty`, `qty_before`, `qty_after`,
  `reason`, `correction_of_id`, `ref_type`, `ref_id`, `created_by`, `created_at`, `period_month`,
  `condition_document_id`, `idempotency_scope`, `idempotency_key`, `posting_group_id`, `request_hash`,
  `stock_condition`. The balance restarts each month from the snapshot, so `qty_before` and `qty_after` chain per
  period month, not across months. [Certain]
- `item_stock_movements` after the script: 1,333 rows, all IN openings of the cutover (BR9). [Certain]
- Already on items: all 11,060 `fg_issuances` (every month), suppliers, recipes, categories (S12a). [Certain]
- Old keys left on live tables: 0 rows on 22 of 24 key columns; 9 `purchase_receipt_items.stock_movement_id` and the
  2,796 LEGACY opname lines remain. [Certain]
- `logging_activities` has no entity key (`id`, `email`, `activity`, `description`, `created_at`): nothing to move. [Certain]

Code:
- Frozen-table readers on the BR14 allowlist: `warehouse/stock-opname/stock-opname.shared.ts`,
  `warehouse/stock-opname/plan/plan.service.ts`, `warehouse/transfer/internal/transfer.shared.ts` (Q23),
  `warehouse/warehouse.service.ts:107-111` (role-change guard: first legacy movement of the Warehouse), and
  `integration/stock-document/stock-document.service.ts:160` (refuses an idempotency key that a legacy movement
  used). [Certain]
- Items-only sweep (2026-12-21): the `staging` API and worker ran under a role without grants on the 18 frozen tables.
  The release gate stayed at 0 GAP in both modes. Of 8,519 GET calls over every item and document, the only
  permission errors were 14 on `GET /warehouse/stock-opname/:slug/items` of the 7 LEGACY opnames. [Certain]
- CHECK `stock_opname_items_identity_check` and its transfer twin allow `item_id` only on `stock_domain` ITEM (Q21). [Certain]
- LEGACY domain branches exist in API (`warehouse`, `warehouse/transfer`, `warehouse/stock-opname`), web
  (`features/warehouse/stock-opname`, `features/warehouse/transfer/components`), and `@erp/shared`. [Likely: by grep]

Schema names (166 tables, 2,040 columns, 90 enums with 343 values, 61 functions, 31 triggers on the clone):
- Indonesian identifiers: `qc_incomings.sj_number`, `sj_date`, `sj_document_required`; `qc_incoming_items.sj_qty`;
  `qc_counts.matches_sj`; value `SURAT_JALAN` of `QCAttachmentDocumentType`; function
  `qc_arrival_sj_document_check` and triggers `qc_arrival_sj_document_attachment`,
  `qc_arrival_sj_document_incoming_insert`, `qc_arrival_sj_document_incoming_update`; `stock_opnames.pj_account_id`
  (route `/warehouse/stock-opname/pj-options`). About 105 files use `sj_`, 38 use `SURAT_JALAN`, 22 use `pj_account` (on `2997cb497`; the `sj` rename belongs to the #995 port since Q66, S12f keeps `pj`). [Certain]
- Company terms (Q58, Q59): `opname` (`stock_opnames`, `warehouse:opname:*`), `penyerahan` (`qc:penyerahan:*`;
  the #995 port drops the tables), `bardat` (`outlet:bardat:*`), `rekap` (routes), `acuan` and `edar`
  (`forecast:acuan-manage`, `forecast:edar-manage`; the columns are already `reference_distribution_percentage` and
  `distribution_percentage`). [Certain]
- The document codes `RJF`, `RJR`, `TRF`, `SO`, `IRJ`, `IRR`, `IRT`, `IRO`, `IPM` are English abbreviations. [Certain]
- No integration API path or field uses a name of this list. [Certain]
- Backup tables outside Prisma: `fg_recipe_items_bak_20261123_shr` (59 rows), `finish_good_forecast_params_bak_20261208` (374). [Certain]

Practice:
- Practice: move opening balances into the new system and keep the old transactions as reference data; validate each
  record type with counts and totals against the source. [ERPNext: validate the migration](https://docs.frappe.io/erpnext/validate-the-migration)
- Practice: `ALTER TABLE ... RENAME` changes only the catalog; rows, indexes, and constraints stay.
  [PostgreSQL: ALTER TABLE](https://www.postgresql.org/docs/current/sql-altertable.html)
- Practice: Prisma writes DROP and ADD for a renamed field; edit the migration SQL to a RENAME to keep the data.
  [Prisma: customizing migrations](https://www.prisma.io/docs/orm/prisma-migrate/workflows/customizing-migrations)
- Practice: drop a column only after no running code reads it (expand, migrate, contract).
  [GitLab: dropping columns](https://archives.docs.gitlab.com/14.10/ee/development/database/avoiding_downtime_in_migrations.html)
- N0 (2026-12-21, `staging` `3460ef1bc` after the #995 port, PR #1030; 227 migrations on a scratch `_test` database):
  - The `rg` of AC58 finds no file (positive control on `2997cb497`: 84 files).
  - The catalog has `qc_incomings.delivery_note_number` and no `sj_` or `SURAT_JALAN` name on a table, enum, function,
    trigger, relation, or constraint. Two index attributes keep the old names: `qc_incomings_delivery_note_date_idx.sj_date`
    and `qc_incomings_delivery_note_number_trgm_idx.sj_number`. A column rename keeps the attribute name of an index.
    The index definitions use the new columns, so reads and writes are correct. The S12f rename migration renames the
    two attributes and the `pj_account_id` attribute of `stock_opnames_pj_account_id_idx` (data.md §10).
  - `pj` callers: `apps/api/src/test` has 27 files (3 new from the port: `qc/internal/release-step.test.ts`,
    `scripts/qc-hold-backfill.test.ts`, `scripts/release-qc-lots.test.ts`). The other counts of plan N3 hold.
  - The `stock_domain` and frozen-table readers are the same as on `2997cb497`; flow.md §6 holds.
- Practice: `ALTER TABLE <index> RENAME COLUMN` renames an index attribute (tested on the scratch database, rolled back).
  [PostgreSQL: ALTER TABLE](https://www.postgresql.org/docs/current/sql-altertable.html)

## Scope

Sub-slices, one PR each into `staging` (user 2026-12-17, Q7). Release 1 ships S12a–S12c, S12e, and S12f; release 2 ships S12d (Q6). Every sub-slice except S12d is implemented and merged into `staging` with QA PASS. Release 1 is not on `main` yet (the user's step).

| Sub-slice | Content | Rules | Release |
|---|---|---|---|
| S12a | Migration script with dry run and mapping file, pair removal step 1, release gate tool. Implemented, merged into `staging` (PR #1004) | BR1–BR13 | 1 |
| S12b | Removal of the FG and RM code (API, web, `@erp/shared`, queues, category endpoints and pickers, sheet sync), frozen-table arch test, permission key copy, item seeds, pair code (step 2 code part), docs and terms. Implemented, merged into `staging` (PR #1013) | BR14–BR16, BR18, BR19 | 1 |
| S12c | Runbook, rehearsal on a fresh production clone, release gate run and GAP report. S12c-1 (implemented, PR #1012): gate rules of the earlier slices, GAP analysis on development clones, [runbook](runbook.md). S12c-2 (implemented, PR #1016, [rehearsal](rehearsal.md)): production clone rehearsal on three deployments and final gate run. Both merged into `staging` | BR13, BR20, BR21 | 1 |
| S12d | Contract migration: drop old keys, the CHECKs that name them, the pair column, triggers, function, and `count_fg_stock_in_rm_planning`. Designed, [plan](../../../plans/2026-12-22-item-s12d-contract-migration.md) written. The build waits for the written sign-off of release 1 (BR17) | BR17 | 2 |
| S12e | Parity audit on the `mandalika` clone and the fixes of its GAPs. Implemented, merged into `staging` (PR #1025) | BR22–BR29 | 1 |
| S12f | Pre-cutover history on item keys (movements, monthly snapshots, LEGACY documents converted to ITEM, receipt links), removal of the last frozen-table readers and of the LEGACY domain code, English names of `sj` and `pj`. Implemented, merged into `staging` (PR #1048) | BR30–BR39 | 1 |

Out of scope:
- A drop of the frozen legacy tables: a later job (Q3).
- Item stock Follow-ups 4–7, 9, 10: after S12 (user 2026-12-17).
- A UI for the stock history before the cutover: the frozen legacy tables hold it (Q5). S12f moves it to item keys as
  data only, still without a screen (Q60).
- QC lot inspection (PR #978); organization or tenant isolation.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | The script creates one item per FG and per RM, with SKU = FG code (type FG) or RM barcode (type RM). A soft-deleted FG or RM becomes an item in Trash with the same `deleted_at`. | User Q1; item README BR3 | script | draft |
| BR2 | A paired RM gets no item of its own. Every row of the paired RM maps to the FG item with the same SKU (D4). | D4 (user 2026-12-16) | script | draft |
| BR3 | The script writes nothing while any blocker is open. Blockers: a SKU used by two items, an RM without a barcode, an FG with status PENDING, an item with suppliers but no preferred row, an item with more than 5 suppliers, a unique-key collision after the map, and any other old value that breaks an item rule (Q18), for example a SKU that fails `ItemSkuSchema` (`packages/shared/src/item/item.schema.ts:36`). The dry run lists every blocker. A mapping file resolves each one, except an issuance collision of an FG and its paired RM, which the user fixes in the old system before the cutover; the script never guesses. | User Q4, Q11, Q18, Q20 | script | draft |
| BR4 | FG status maps ACTIVE → ACTIVE, NEW_LAUNCHING → NEW_LAUNCHING, DISCONTINUE → DISCONTINUE, FAVOURITE → ACTIVE. PENDING is a blocker (BR3). | User Q11 | script | draft |
| BR5 | One item category exists per category name, compared case-insensitive after trim. FG and RM categories with the same name become one item category. | User Q8 | script | draft |
| BR6 | Item fields come from the old master: name, unit, description, `is_others`; FG also size and gender; RM also `min_stock`. `plan_purchase` is true for an FG that has a paired RM, false for every other FG. | `schema.prisma` models `FinishGood`, `RawMaterial`, `Item`; user Q17 | script | draft |
| BR7 | Each `supplier_materials` row becomes an `item_suppliers` row of the mapped item with the same supplier, price, currency, MOQ, lead time, and preferred flag. | User Q2 | script | draft |
| BR8 | Each FG recipe becomes the production recipe of its FG item. Each line keeps its quantity and size flag; its component is the mapped item (a paired RM maps to the FG item, BR2); its unit is the component item unit (F1 default). A line whose component maps to the recipe's own item is dropped; a recipe with no line left is not created. | User Q2, Q19; F1; CHECK `production_recipe_lines_not_self_check` | script | draft |
| BR9 | For each item, Warehouse or outlet, and condition, the script takes the balance of the latest month up to the cutover month in `fg_stocks` or `rm_stocks` (a key without a cutover-month row carries its last balance forward, Q38). A nonzero balance becomes one IN movement at the cutover time with the reason "Migrasi saldo". A negative balance is a blocker (BR3). Older months are not copied as history. | User Q5, Q38; ADR 0023 | script | draft |
| BR10 | Each `fg_issuances` and `rm_issuances` row becomes an `item_issuances` row with the same channel, year, month, quantity, and lock state. | User Q2 | script | draft |
| BR11 | On every table of ADR 0029, the script sets `item_id` and `item_type` from the old key by the map of BR1 and BR2 and clears the old key in the same row (CHECK `*_owner_check`: one owner per row, ADR 0029 item 3). The report file keeps the map of every old id to its item. Exception: lines of legacy transfer and opname documents (`stock_domain` = LEGACY) stay as they are, frozen history with their old keys. | User Q2, Q21, Q22; ADR 0029 items 3, 7 | script | draft |
| BR12 | The script refuses to start when any item-world table holds a row, or when a legacy transfer, opname, or condition document is not closed. | User Q9, Q10 | script | draft |
| BR13 | The script runs in one database transaction: a failure writes nothing. It prints record counts and control totals (quantity sums) per stage for the source and the target. | User Q10; ERPNext validate the migration | script | draft |
| BR14 | S12b removes every reader and writer of the legacy tables from the API, web, `@erp/shared`, queues, scripts, and tests. An arch test refuses any new reference to a legacy table or delegate. The legacy tables stay in the database, frozen. Allowed readers: the S12a scripts, test setup and migration tests, the three history readers of Q23, the integration stock document id check (no reuse of a pre-cutover movement id), the warehouse role-change guard (a warehouse with legacy stock movements keeps its role, as before S12b; S12d decides), and the single legacy-rows test helper (seed, cleanup, and read-back assertions of tests that guard a rule still in force; every use marked OLD-ROW or FK-GUARD, plan note N8). | User Q3; brief S12 items 3, 7, 8, 9 | arch test | implemented (S12b, [plan](../../../plans/2026-12-18-item-s12b-removal.md)); allowlist narrowed by BR34, implemented (S12f, PR #1048): the history readers and guards of this row read item-keyed history now |
| BR15 | Each role that holds a legacy key holds the matching item key of the ADR 0031 Key map after release 1; then the legacy keys are removed. No key outside the map is added. | User Q12; ADR 0031 | migrations | implemented (S12b) |
| BR16 | The development seed loads the same seed data into items, item stock, item issuance, production recipes, and item suppliers, not into the legacy tables. | User Q14 | seed | implemented (S12b) |
| BR17 | S12d drops the old key columns of every ADR 0029 table, `stock_transfer_items` and `stock_opname_items` included (S12f BR32 left no LEGACY line, Q69), the CHECKs that name them, `raw_materials.paired_fg_id`, the pair triggers and function, and `finish_goods.count_fg_stock_in_rm_planning`. The readers drop the old-row filter (`item_id` not null) in the same sub-slice. The legacy tables, the two backup tables, and the `stock_domain` column with its enum stay (Q70). It runs only after release 1 is stable and the user signs off in writing. The migration aborts when any ADR 0029 row still has `item_id` NULL. | User Q6, Q15, Q69, Q70; brief S12 items 3, 5 | migration | draft |
| BR18 | The pair docs (`docs/modules/forecast/paired-fg-stock/`, `docs/modules/qc/handover-to-fg/`, `docs/testing/fg-paired-rm-fe-uit.md`) are marked history. | Brief S12 item 4 | docs | implemented (S12b) |
| BR19 | "FG item" and "RM item" stay as item types. The terms of the old masters ("Daftar Produk", "Daftar RM", RM barcode, FG code, paired RM) are removed or marked history in `docs/product-context.md` and the module docs. | User Q16 | docs | implemented (S12b) |
| BR20 | The release gate tool reads data in a read-only transaction and writes nothing except the forecast runs it starts on the clone builds. It exports, per SKU, the master, stock per Warehouse and condition, issuance per month, recipe lines, suppliers, open PO lines, and Work Orders, and per SKU and month the FG Forecast, BOM need, and RM Recommendation, from side A (`main` build) and side B (`staging` build after the script) on one clone. Each difference not on the intended differences list is a GAP. | User Q13; slices-todo §6 item 8 | tool | draft |
| BR21 | A GAP blocks release 1 until it is fixed or the user adds it to the intended differences list. | slices-todo §6 item 8 | runbook | draft |
| BR22 | The PO detail reads an AMENDED audit item entry of the `main` shape `{item_slug, rm_name, unit_price, ordered_qty?}`: `item_name` = `rm_name`; `sku` and `unit_name` = the snapshots of the PO line with that `item_slug` (empty text when no line has it). The stored audit row is never changed. An entry that has neither shape still refuses. | User Q43 (2026-12-19) | purchase mapper | implemented ([plan](../../../plans/2026-12-19-item-s12e-parity-fixes.md)) |
| BR23 | The RM Recommendation Open PO dialog, `open_po_monthly`, and `work_order_po_gaps` of an item come from its item PO lines with the Open PO rules of po-qc-items BR17, in the item unit, and give the values of `main` for the same PO data. | User Q44 | forecast rm read | implemented ([plan](../../../plans/2026-12-19-item-s12e-parity-fixes.md)) |
| BR24 | With FG Forecast active, the Sales History and the recipe safety average of an RM item use the BOM usage only (FG item issuance × item recipe line, rm-items BR23 without the RM issuance), as `main` (`BOM_ONLY`). Display only: need, safety, and recommendation do not change. | User Q45 | forecast rm read | implemented ([plan](../../../plans/2026-12-19-item-s12e-parity-fixes.md)) |
| BR25 | The script copies `created_at` and `updated_at` of each FG and RM to its item (a paired RM merge keeps the FG values), of each supplier row to `item_suppliers`, and of each recipe to `production_recipes`. The actor columns stay as data.md §1–§2 say. | User Q46 | script | implemented ([plan](../../../plans/2026-12-19-item-s12e-parity-fixes.md)) |
| BR26 | The RM issuance list "Per Periode" shows every live RM item (not in Trash) in the period range, also without issuance rows (zero cells), with the search, sort, and paging of BR12 and BR20, as `main`; with a channel filter it shows only the RM items with rows in that channel, as `main`. The RM "Rekap Bulanan" of a month and the CSV and print of both tabs hold the same rows as their screens. The FG lists do not change. | User Q47; item/issuance BR10 | item issuance service | implemented ([plan](../../../plans/2026-12-19-item-s12e-parity-fixes.md)) |
| BR27 | Gate rule relation `need_from_issuance` matches only a component that is a Kertas Absorb anchor (the anchor of an `anchor_members` row, or SKU prefix `KA-`). The GAP report lists, for each removed GAP, every intended rule that it obeys, so the count of each rule shows all its rows. | User Q48 | gate tool | implemented ([plan](../../../plans/2026-12-19-item-s12e-parity-fixes.md)) |
| BR28 | Each difference class of the parity audit has a record: a fix of BR22–BR27 and BR29, or a decision row of Q49–Q52 and Q54 in the module docs of its area. | User Q49–Q52, Q54 | docs | implemented ([plan](../../../plans/2026-12-19-item-s12e-parity-fixes.md)) |
| BR29 | The QC incoming timeline orders events with the same `created_at` by the order of the arrival flow (the creation event first), then by `id`, so the order does not depend on random ids. The same code on `main` has the same tie; this is an improvement, not a parity break. | User Q53 (2026-12-19) | qc incoming read | implemented ([plan](../../../plans/2026-12-19-item-s12e-parity-fixes.md)) |
| BR30 | `item:migrate` copies every legacy stock movement to one item-keyed history row. The row keeps the item of its FG or RM (a paired RM maps to the FG item, BR2), the Warehouse or outlet of its location, the condition, type, quantity, quantity before and after, reason, correction link, reference, actor, time, period month, posting group, and idempotency scope and key. Live item balances and the cutover openings of BR9 do not change. | User Q55, Q57 (2026-12-21) | script | implemented ([plan](../../../plans/2026-12-21-item-s12f-full-history.md)) |
| BR31 | `item:migrate` copies every monthly stock snapshot row of `fg_stocks` and `rm_stocks`, of every month, to one item-keyed snapshot row: item, Warehouse or outlet, condition, period month, quantity, quantity before, actor, and time. No source row is merged or lost, also for an FG and its paired RM at one location. Live item balances do not change. | User Q55, Q57 | script | implemented ([plan](../../../plans/2026-12-21-item-s12f-full-history.md)) |
| BR32 | `item:migrate` converts every LEGACY stock opname, stock transfer, and stock condition document (with its attachments) to an item document. Number, status, dates, actors, Warehouses, notes, and quantities stay. Each line gets the item of its FG or RM. The converted documents are read-only history: the conversion posts nothing and changes no balance. After the script no LEGACY document remains. An open legacy document still blocks the script (BR12). | User Q62 (2026-12-21); changes Q21 | script | implemented ([plan](../../../plans/2026-12-21-item-s12f-full-history.md)) |
| BR33 | A purchase receipt line that points at a legacy movement points at the history row of that movement after the script. | User Q55 | script | implemented ([plan](../../../plans/2026-12-21-item-s12f-full-history.md)) |
| BR34 | No API, web, `@erp/shared`, queue, or seed code reads or writes a frozen legacy table. The BR14 allowlist keeps only `apps/api/prisma/`, the S12a script, the gate tool, the test setup, and the migration tests. The integration stock document check refuses a `movement_id` that a history row holds, as before. The Warehouse role-change guard counts the history rows of the Warehouse, as before. The stock opname and transfer screens read the converted documents. The code of the LEGACY domain is removed. | User Q55, Q62; changes Q23 and the BR14 allowlist | API, web, arch test | implemented ([plan](../../../plans/2026-12-21-item-s12f-full-history.md)) |
| BR35 | For each history stage the script compares source and target: row count; quantity sum per period month and type (movements); quantity sum per period month and condition (snapshots); document and line count per document kind. One difference refuses the run and writes nothing (BR13). | User Q55; ERPNext practice | script | implemented ([plan](../../../plans/2026-12-21-item-s12f-full-history.md)) |
| BR36 | `stock_opnames.pj_account_id` → `pic_account_id`, with its index, FK, and named NOT NULL constraint, keeps its data (RENAME, never DROP and ADD). The Prisma relation `StockOpnamePj` → `StockOpnamePic`, the `@erp/shared` fields, API, web, and the route `/warehouse/stock-opname/pj-options` → `/pic-options` follow. UI text stays Indonesian ("PJ"). The warehouse next-step wire field `peran` → `role` with the values `staff`, `head`, and `pic` (the codes of `WAREHOUSE_ROLES` in `packages/shared/src/rbac/warehouse-roles.ts`, plus `pic`), and `pj_name` → `pic_name`; the web shows the same Indonesian labels "Staf Gudang", "Kepala Gudang", "PJ" (Q67). The `sj` → `delivery_note` part (QC incoming, QC count, attachment type `SURAT_JALAN`, purchase tracking) moved to the #995 port (Q66); S12f checks at N0 that it landed. | User Q59, Q64, Q66, Q67 (2026-12-21) | migration, API, web, `@erp/shared` | implemented ([plan](../../../plans/2026-12-21-item-s12f-full-history.md)) |
| BR37 | The company terms stay as identifiers: `opname`, `penyerahan`, `bardat`, `rekap`, `acuan`, `edar`. Permission keys do not change. | User Q58, Q59 | – | implemented ([plan](../../../plans/2026-12-21-item-s12f-full-history.md)) |
| BR38 | The legacy tables, the old key columns, the pair objects, and the two backup tables stay in the database until a later job, after the user signs off in writing that the release is stable. S12f adds no DROP of them. | User Q56 (2026-12-21); BR17, Q3 | migration | implemented ([plan](../../../plans/2026-12-21-item-s12f-full-history.md)) |
| BR39 | After S12f, on the `mandalika` clone, the release gate gives 0 GAP in both modes, and a `staging` build under a database role without read grants on the frozen tables answers no permission error on any GET route. | User Q55; S12e method | gate, QA | implemented ([plan](../../../plans/2026-12-21-item-s12f-full-history.md)) |

## Acceptance criteria

SKUs below are examples in the shape of the development data.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given FG `GOR-30` (code `GOR-30`, ACTIVE) and RM barcode `BTL-30`, when the script runs, then item FG `GOR-30` and item RM `BTL-30` exist | `/item/fg`, `/item/rm` | script test |
| AC2 | BR1 | Given RM `LBL-OLD` soft-deleted on 2026-10-01, when the script runs, then item RM `LBL-OLD` is in Trash with `deleted_at` 2026-10-01 | item Trash | script test |
| AC3 | BR2 | Given FG `A30-GOR` and its paired RM with barcode `A30-GOR` holding 40 GOOD at `grm-prd`, when the script runs, then one item `A30-GOR` (FG) exists and it holds 40 GOOD at `grm-prd` | `/warehouse/stock` | script test |
| AC4 | BR3 | Given FG `A10M-GOR` and an unpaired RM with barcode `A10M-GOR`, and no mapping row, when the script runs, then it writes nothing and lists the blocker "SKU A10M-GOR dipakai FG dan RM" | - | script test |
| AC5 | BR3 | Given the AC4 data and a mapping row that gives the RM the SKU `A10M-GOR-AT`, when the script runs, then items `A10M-GOR` (FG) and `A10M-GOR-AT` (RM) exist | - | script test |
| AC6 | BR3 | Given an RM without a barcode and no mapping row, when the dry run runs, then the RM is listed as a blocker and no row is written | - | script test |
| AC7 | BR3, BR7 | Given RM `ALK-96` with 2 supplier rows and none preferred, and no mapping row, when the script runs, then it refuses and lists `ALK-96` | - | script test |
| AC8 | BR4 | Given FG `FAV-50` with status FAVOURITE, when the script runs, then item `FAV-50` has status ACTIVE | `/item/fg` | script test |
| AC9 | BR4 | Given FG `NEW-50` with status PENDING and no mapping row, when the script runs, then it refuses and lists `NEW-50` | - | script test |
| AC10 | BR5 | Given FG category "Botol" and RM category " botol ", when the script runs, then one item category "Botol" exists and both items use it | - | script test |
| AC11 | BR6 | Given FG `A30-GOR` with a paired RM and FG `B30-SUN` without one, when the script runs, then `A30-GOR` has "Rencanakan Pembelian" = Ya and `B30-SUN` has Tidak | FG item detail | script test |
| AC12 | BR7 | Given RM `BTL-30` with supplier `SUP-1` at 1,500.0000 IDR, MOQ 1,000, lead time 14, preferred, when the script runs, then item `BTL-30` has one supplier row with the same values | RM item detail | script test |
| AC13 | BR8 | Given the FG recipe of `GOR-30` with lines `BTL-30` × 1 and `A30-GOR`-paired RM × 1, when the script runs, then the recipe of item `GOR-30` has lines `BTL-30` × 1 PCS and `A30-GOR` × 1 in the unit of item `A30-GOR` | `/production/recipe` | script test |
| AC34 | BR8 | Given the FG recipe of `GS15-B5` with lines `GS15-B5` (its paired RM) × 1 and `KEM-GIF` × 1, and the recipe of `KEM-GIF` with only its paired RM line, when the script runs, then item `GS15-B5` has one line `KEM-GIF` × 1 and item `KEM-GIF` has no recipe | `/production/recipe` | script test |
| AC14 | BR9 | Given `fg_stocks` of `GOR-30` at `gfg-bdg` GOOD: 2026-11 = 30, 2026-12 = 12, and the cutover in 2026-12, when the script runs, then item `GOR-30` has GOOD 12 at `gfg-bdg` from one movement "Migrasi saldo", and no movement for 2026-11 | Kartu Stok | script test |
| AC15 | BR9 | Given a zero balance of `BTL-30` at `grm-kdn` in the cutover month, when the script runs, then no movement exists for that pair | - | script test |
| AC16 | BR9, BR3 | Given an FG GOOD balance of −5 for `GOR-30` at `gfg-bdg` in the cutover month, when the script runs, then it refuses and lists the row (RM stock cannot be negative: CHECK `rm_stocks_qty_nonnegative_check`) | - | script test |
| AC17 | BR10 | Given `fg_issuances` of `GOR-30`, channel Online, 2026-11, qty 120, locked, when the script runs, then `item_issuances` holds `GOR-30`, Online, 2026-11, 120, locked | item issuance | script test |
| AC18 | BR11 | Given a `forecasts` row of FG `GOR-30` for 2027-01 with `item_id` NULL, when the script runs, then the row has the `item_id` of item `GOR-30`, its `fg_id` is NULL, and the report maps the old FG id to item `GOR-30` | `/forecast` | script test |
| AC35 | BR11 | Given a POSTED legacy opname line of FG `GOR-30` (`stock_domain` LEGACY), when the script runs, then the line keeps `entity_id` and `item_id` stays NULL | - | script test (superseded in S12f: BR32 converts LEGACY opname lines to ITEM; AC51 replaces this check, Q68) |
| AC19 | BR11, BR3 | Given legacy rows whose old unique keys hold (for example `paired_fg_id` unique, `purchase_order_items` unique `(po_id, rm_id)`), when the dry run runs the collision guard on every ADR 0029 mirror key, then it lists no false collision; a constructed collision on a mirror key is listed with its table and key (S12a T8: a real collision cannot arise from legacy data, because the map is injective and item rows cannot exist before the run, BR12) | - | script test |
| AC20 | BR12 | Given one item exists, when the script runs, then it refuses with "Tabel item sudah berisi" and writes nothing | - | script test |
| AC21 | BR12 | Given a legacy transfer in status SENT, when the script runs, then it refuses and lists the transfer number | - | script test |
| AC22 | BR13 | Given a database failure in the stock stage, when the script runs, then no item, item stock, or `item_id` value exists afterwards | - | script test |
| AC23 | BR13 | Given 374 FG and 465 RM with 77 paired, when the script runs, then the report shows 762 items (374 FG, 388 RM) and equal quantity sums for source and target stock | - | script test |
| AC24 | BR14 | Given a source file that queries `prisma.finishGood`, when the arch tests run, then the frozen-table arch test fails and names the file | - | arch test |
| AC25 | BR15 | Given a role with `inventory:fg-stock:read` and no item stock key, when every release 1 migration runs, then the role holds `warehouse:item-stock:fg:read` and not `inventory:fg-stock:read` | role editor | migration test |
| AC26 | BR15 | Given a role with `inventory:rm-forecast:write` only, when the migrations run, then the role holds no `inventory:` key and did not get `forecast:settings` | - | migration test |
| AC27 | BR16 | Given an empty development database, when the seed runs, then items, item stock, and item issuance hold the seed rows and `finish_goods` is empty | - | seed check |
| AC28 | BR17 | Given one `forecasts` row with `item_id` NULL, when the S12d migration runs, then it aborts and drops nothing | - | migration test |
| AC29 | BR17 | Given every ADR 0029 row has an `item_id`, when the S12d migration runs, then `fg_id` is gone from `forecasts` and the pair triggers are gone | - | migration test |
| AC68 | BR17 | Given every ADR 0029 row has an `item_id` and no LEGACY stock opname or transfer line exists, when the S12d migration runs, then `stock_opname_items` and `stock_transfer_items` have no `fg_id`, `rm_id`, `entity_type`, or `entity_id`, and their `item_id` is NOT NULL | - | migration test |
| AC69 | BR17 | Given the state of AC68, when the S12d migration runs, then `finish_goods`, `raw_materials`, `stock_movements`, and the `stock_domain` columns still exist with their rows; on a production clone the two backup tables outside Prisma (`fg_recipe_items_bak_20261123_shr`, `finish_good_forecast_params_bak_20261208`) also keep their rows | - | migration test |
| AC70 | BR17 | Given one `stock_opname_items` row, or one `stock_transfer_items` row, with `stock_domain` LEGACY, when the S12d migration runs, then it aborts and drops nothing (one case per table) | - | migration test |
| AC30 | BR20 | Given side A shows GOOD 12 and side B shows GOOD 12 for `GOR-30` at `gfg-bdg`, when the gate tool runs, then no GAP is reported for that row | - | tool test |
| AC31 | BR20, BR21 | Given side B shows an FG Forecast of 95 and side A 100 for `GOR-30` in 2027-01, and no intended difference covers it, when the gate tool runs, then one GAP is reported and the release is blocked | - | tool test, QA black box |
| AC32 | BR18 | Given S12b is merged, when a reader opens `docs/modules/forecast/paired-fg-stock/README.md`, then its first line says the pair is history (removed in S12) | - | QA black box (docs) |
| AC33 | BR19 | Given S12b is merged, when `rg -i "daftar produk\|barcode rm\|paired rm"` runs on `docs/product-context.md`, then each hit is inside a history note | - | QA black box (docs) |
| AC36 | BR22 | Given PO P with an AMENDED audit row whose `after.items` holds `{item_slug: L, rm_name: "STICKER X", unit_price: 2.3}` and PO line L with SKU snapshot `STK-X` and unit snapshot `Pcs`, when `GET /purchase/po/:slug` runs, then it answers 200 and the AMENDED entry shows item `STK-X`, name "STICKER X", unit `Pcs`, price 2.3; the audit row is unchanged | `/purchase/po/:slug` | service test |
| AC37 | BR22 | Given an AMENDED audit item entry `{item_slug: L2, rm_name: "Y", unit_price: 1}` and no PO line L2, when the detail loads, then the entry shows name "Y" with empty SKU and unit | `/purchase/po/:slug` | service test |
| AC38 | BR22 | Given an AMENDED audit item entry with neither `rm_name` nor `item_name`, when the detail loads, then the read refuses as today (no partial entry) | `/purchase/po/:slug` | service test |
| AC39 | BR23 | Given RM item `FO-X` (unit KG) with one item PO line of PO P (status PARTIALLY_RECEIVED, `po_date` 2026-11-10): 100 KG ordered, 40 received and counted (open 60), and an APPROVED GENERAL Work Order of `FO-X` for 2026-12 of 80 KG with an active allocation of 100 KG from that line, and the same data on `main`, when the RM Recommendation detail of anchor 2026-12 and `GET /forecast/rm/:item_id/open-po?year=2026&month=11` load, then the dialog lists the line of P with ordered 100, received 40, open 60; `open_po_monthly` is `[{year: 2026, month: 11, quantity: 60}]`; `work_order_po_gaps` is `[{year: 2026, month: 12, work_order_quantity: 80, po_quantity: 100}]`; each value equals the `main` value for that data | `/forecast/rm` | service test |
| AC40 | BR23 | Given RM item `FO-Z` without an open item PO line, when the Open PO dialog loads, then it is empty and `open_po_monthly` is `[]` | `/forecast/rm` | service test |
| AC41 | BR24 | Given FG Forecast active, a Sales History of 1 month and a safety window of 4 months (anchor 2026-12), FG item `GOR-30` issued 60 on ONLINE and 40 on OFFLINE in 2026-11 (100 in all) and nothing in 2026-08 to 2026-10, and its only recipe line `FO-GOR` × 0.3 in the `FO-GOR` item unit (no conversion), when the RM Recommendation of `FO-GOR` loads, then the 2026-11 history value is 30 (100 × 0.3) and `recipe_safety_stock_avg` is 7.5 (30 / 4) | `/forecast/rm` | service test |
| AC47 | BR24 | Given the data of AC41, plus an Others RM item `FO-OTH` with `safety_percentage` 50 used by `GOR-30` × 0.1, when the RM Recommendation loads, then the 2026-11 issuance rows of `GOR-30` are deleted and it loads again: the second read shows history 0 and average 0 for both items, and `need`, `safety_stock`, `effective_safety_stock`, `net_stock`, `available_stock`, and `recommendation_quantity` of `FO-GOR` and `FO-OTH` are equal in both reads (in FG mode the plan comes from the BOM need and the stored FG safety, not from the issuance) | `/forecast/rm` | service test |
| AC42 | BR25 | Given FG `GOR-30` created 2026-10-07 and updated 2026-11-20, when the script runs, then item `GOR-30` has `created_at` 2026-10-07 and `updated_at` 2026-11-20, and its supplier rows and recipe keep their source timestamps | - | script test |
| AC43 | BR26 | Given live RM items `FO-A` with issuance in 2026-11 and `FO-B` without issuance, and RM item `FO-T` in Trash, when the RM list of 2026-06 to 2026-11 loads, then it shows `FO-A` and `FO-B` (zero cells) and not `FO-T` | `/item/issuance/rm` | service test |
| AC44 | BR27 | Given a bom_need GAP of component `PB10M-GP` (not an anchor, no `KA-` prefix) with side B 0 and no issuance of its recipe items, when the gate compares, then rule `ID1-Y3` does not remove it | - | tool test |
| AC45 | BR27 | Given a GAP that obeys `ID6-X1-RECOMMENDATION` and `ID11`, when the report is written, then the row of each rule counts it and the report names both rules for that GAP | - | tool test |
| AC46 | BR29 | Given QC incoming I with events INCOMING_CREATED and ATTACHMENT_ADDED written in one transaction (same `created_at`) and an ATTACHMENT_ADDED id that sorts first, when the QC detail loads, then the timeline shows INCOMING_CREATED before ATTACHMENT_ADDED | `/qc/incoming/:slug` | service test |

| AC48 | BR30 | Given a legacy OUT movement of RM `FO-GOR` at Warehouse `grm-prd`, qty 50, before 200, after 150, period 2026-11, created 2026-11-05 10:00, and the cutover opening of `FO-GOR` at `grm-prd` of 900, when the script runs, then one history row of item `FO-GOR` at `grm-prd` holds OUT, 50, 200, 150, period 2026-11, and 2026-11-05 10:00, and the live balance of `FO-GOR` at `grm-prd` is still 900 | - | script test |
| AC49 | BR30 | Given paired RM `A10M-CHA` (its FG is `A10M-CHA`) with one legacy IN movement of 40, when the script runs, then its history row names the FG item `A10M-CHA` and holds IN 40 | - | script test |
| AC50 | BR31 | Given `fg_stocks` rows of FG `GOR-30` at `gfg-sby` for 2026-09 (120) and 2026-10 (80), and an `rm_stocks` row of its paired RM `GOR-30` at `gfg-sby` for 2026-10 (30), when the script runs, then item `GOR-30` at `gfg-sby` has three snapshot rows: 2026-09 = 120, 2026-10 = 80, 2026-10 = 30 (none merged) | - | script test |
| AC51 | BR32 | Given LEGACY opname `SO-202612-00001`, POSTED, with 400 lines, when the script runs, then it is an item opname with number `SO-202612-00001`, status POSTED, and 400 lines that each have an item, and the count of `item_stock_movements` does not change | `/warehouse/stock-opname/:slug` | script test |
| AC52 | BR32 | Given a LEGACY opname in a status other than POSTED or CANCELLED, when the dry run runs, then it lists the blocker and writes nothing | - | script test |
| AC53 | BR33 | Given receipt line R that points at legacy movement M, when the script runs, then R points at the history row of M and no longer at M | - | script test |
| AC54 | BR34 | Given the converted opname of AC51 and an API that has no grant on the frozen tables, when `GET /warehouse/stock-opname/so-202612-00001/items` runs, then it answers 200 with 400 lines that show the item SKU and name | `/warehouse/stock-opname/:slug` | route test |
| AC55 | BR34 | Given a history row with idempotency scope `integration:<client id>` and key `k1`, when that client posts a stock document with a nonzero line whose `movement_id` is `K1`, then the answer is 422 `VALIDATION_ERROR` with the issue "movement_id sudah dipakai dokumen lain" at `lines.0.movement_id` | - | route test |
| AC56 | BR34 | Given Warehouse W whose only stock history is one history row, when an administrator changes its stock role, then the answer is 400 `WAREHOUSE_STOCK_ROLE_LOCKED` | `/warehouse/:slug` | route test |
| AC57 | BR35 | Given a source of 4,875 movements and a history stage that writes 4,874, when the script compares, then it refuses the run, names the stage, and writes nothing | - | script test |
| AC58 | BR36 | Given `staging` after the #995 port merged and `migrate deploy` on the S12f contract test database, when the N0 check runs, then (1) after the S12f rename migration, the catalog query of the S12f plan N0 (`pg_attribute` with index attributes included, `pg_enum`, `pg_proc`, `pg_trigger`, `pg_class`, `pg_constraint` names in schema `public`) finds `qc_incomings.delivery_note_number` and no name with `sj_` or `SURAT_JALAN` (N0 found the two QC index attributes of data.md §10, which that migration renames), and (2) `rg -e "sj_number" -e "SURAT_JALAN" --glob '!apps/api/src/test/migration/**' --glob '!apps/api/src/modules/application/qc/incoming/internal/incoming-stored-result.shared.ts' --glob '!apps/api/src/test/qc/incoming/incoming-stored-result.shared.test.ts' apps/api/src apps/web/src packages/shared/src apps/api/prisma/schema.prisma` finds nothing (positive control: the same `rg` on `2997cb497` finds files). Docs, review records, migration SQL under `apps/api/prisma/migrations/`, the migration tests under `apps/api/src/test/migration/`, and the stored-result reader `qc/incoming/internal/incoming-stored-result.shared.ts` with its test (it maps the `sj` keys of stored first results of old requests for the idempotency replay, S11) keep the old names and are out of this check (agreed with the #995 port). The port's own tests prove the values (Q66) | - | N0 check (2), migration test (1) |
| AC59 | BR36 | Given a stock opname with a person in charge, when `GET /warehouse/stock-opname/pic-options?warehouse=<slug>` runs, then it answers 200; `GET /warehouse/stock-opname/pj-options` answers 404 | `/warehouse/stock-opname` | route test |
| AC60 | BR37 | Given a role that holds `qc:penyerahan:read` and `warehouse:opname:read`, when the release runs, then the role keeps both keys and reads the same screens | - | migration test |
| AC61 | BR39 | Given the `mandalika` clone after the script, when the gate runs in both modes and the items-only role sweep calls every GET route, then the gate reports 0 GAP and no response is a permission error | - | QA |
| AC62 | BR38 | Given the `mandalika` clone with `finish_goods` 374 rows and `fg_recipe_items_bak_20261123_shr` 59 rows, when every S12f migration and the script run, then both tables still exist with 374 and 59 rows | - | migration test |
| AC63 | BR32 | Given LEGACY transfer `TRF-202610-00001`, COMPLETED, with line RM `FO-GOR` GOOD sent 100 and received 100 and line FG `GOR-30` GOOD sent 20 and received 20, when the script runs, then it is an item transfer with the same number and status, its lines name items `FO-GOR` and `GOR-30` with the same quantities and `reserved_qty` 0, and the count of `item_stock_movements` does not change | `/warehouse/transfer/:slug` | script test |
| AC64 | BR32 | Given legacy condition document `RJF-202611-00001`, POSTED, RECLASSIFY 5 of FG `GOR-30` GOOD → REJECT at `gfg-sby`, with one live attachment and one attachment with `deleted_at` set, when the script runs, then `item_stock_condition_documents` holds a row with the same id and number for item `GOR-30` at `gfg-sby`, from RECLASSIFY GOOD → REJECT, qty 5, status POSTED; it has exactly one attachment, the live one, with the same `file_key`; the deleted attachment is not copied, and the dry run lists it by its id (ASSUMPTION A7) | - | script test |
| AC65 | BR34 | Given the converted transfer of AC63 and an API that has no grant on the frozen tables, when `GET /warehouse/transfer/trf-202610-00001` runs, then it answers 200 with two lines that show the item SKU and name | `/warehouse/transfer/:slug` | route test |
| AC66 | BR36 | Given the database after the S12f rename migration, when the catalog is read (`pg_attribute`, `pg_index`, `pg_constraint`), then `stock_opnames` has `pic_account_id`, `stock_opnames_pic_account_id_idx`, `stock_opnames_pic_account_id_fkey`, and `stock_opnames_pic_account_id_not_null`, the index attribute `pic_account_id` of `stock_opnames_pic_account_id_idx`, none of the old `pj` names, and every `stock_opnames` row keeps its account id | - | migration test |
| AC67 | BR36 | Given an opname whose PIC is "Ani" before its first count, and a transfer that waits for the Kepala Gudang approval, when the next steps are read (my tasks, the opname detail, the transfer detail), then the opname step has `role` `pic` and `pic_name` "Ani", the transfer step has `role` `head`, no step has a `peran` or `pj_name` key, and the next-step card shows "oleh PJ: Ani" and "oleh Kepala Gudang" as before. A step with `peran` "PJ" or `role` "Staf Gudang" fails the `@erp/shared` schema | Next-step card | `@erp/shared` schema test, API test, UI test |

QA scope: report needed: black box AC1–AC35 on a production clone (S12c), white box BR1–BR21. S12e: black box AC36–AC47 and the parity audit rerun on the `mandalika` clone, white box BR22–BR29. S12f: black box AC48–AC66 on the `mandalika` clone, white box BR30–BR39.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Double run | The script runs a second time after a success | Refused by BR12; nothing changes | BR12 | script test | planned |
| AB2 | Partial write | The process stops in the middle | One transaction: nothing is written | BR13 | script test | planned |
| AB3 | Tampered mapping file | A mapping row gives a SKU with a formula prefix, a SKU already used, or a code that is not a blocker | The row is refused with its line number; nothing is written | BR3 | script test | planned |
| AB4 | Key escalation | The key map adds a key that the role did not have an equivalent for | Only mapped keys are added; a role without a legacy key does not change | BR15 | migration test | implemented (S12b) |
| AB5 | Stock inflation | A mapped pair sums the stock of the FG and its paired RM twice at one location | Source and target control totals must be equal, else the script refuses | BR9, BR13 | script test | planned |
| AB6 | Gate writes | The gate data export changes data on a clone or on production | The export SQL runs in a `READ ONLY` transaction; the only writes are the forecast runs that the tool starts through the API of each clone build (user D1); the tool refuses a database or API URL that is not on its clone allow list | BR20 | tool test | planned |
| AB7 | Old audit reader leaks another PO | An old AMENDED audit entry names an `item_slug` of a line of another PO | The reader takes the SKU and unit snapshots only from the lines of the same PO; an unknown slug gives empty SKU and unit (BR22, AC37) | BR22 | service test | planned |
| AB8 | History changes stock | A history row is read as a movement of the live ledger, so a balance moves | History rows live outside the live ledger; the balance of every item and Warehouse is equal before and after the script (BR30, BR31) | BR30, BR31 | script test | planned |
| AB9 | Rename loses data | The rename migration drops and adds a column, so the delivery note values become NULL | The migration renames; the values are equal before and after (BR36) | BR36 | migration test | planned |
| AB10 | Pre-cutover key reuse | An integration client sends a `movement_id` of a pre-cutover movement to post stock twice | Refused with 422, as AC55 | BR34 | route test | planned |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | Legacy tables frozen, not deleted; items from soft-deleted FG/RM go to Trash | User Q3; ASSUMPTION A1 |
| D12 | The script changes no document status; open legacy documents block it (no automatic cancel) | User Q9 |
| D13 | Target unique keys and CHECKs stay the final guard; S12d adds NOT NULL on `item_id` and a `DO` block guard | data.md §7 |
| D14 | One transaction for every write; the precondition reads and the writes run in it, so no check-then-act gap | User Q10; ADR 0031 item 2 |
| D09 | No `await` in a loop over rows: set-based SQL per stage, stock in chunks of 500 | ADR 0031 item 3 |
| S02 | One activity log row per script run with the counts | flow.md §2 |
| S09 | No organization boundary: the script moves every row | `AGENTS.md` → Open decisions |
| H06 | Breaking for API clients that still call `/inventory/*`: removed in S12b; Rollout note | flow.md §3 |
| H06 (S12e) | No wire change: BR22 maps the old audit entry into the existing item entry schema; BR23 and BR24 fill fields that are already in `ResponseForecastRmSchema`; BR26 returns the same row shape with zero cells | README BR22–BR26 |
| D09 (S12e) | BR23 ports the `main` queries as one batched statement per page (no query per item); BR22 takes the line snapshots from the PO detail rows already loaded (no extra query per audit entry); BR26 pages the item ids before the cells | backend rules D09 |
| S05 (S12e) | BR22 looks up the line snapshot only among the lines of the same PO (AB7) | AB7 |
| D14 (S12e) | BR25 copies the timestamps inside the script transaction of BR13; no new write path | BR13 |
| D11 (S12f) | History tables keep every legacy row (no delete path); the legacy tables stay until the drop job | BR38, ADR 0032 |
| D12 (S12f) | Converted documents keep their status; the conversion posts nothing | BR32 |
| D13 (S12f) | CHECKs on the history tables (one location) and the receipt link (at most one movement); the identity CHECKs of the converted lines stay the final guard | data.md §9 |
| D14 (S12f) | Every S12f stage runs inside the S12a transaction after its locks; balance hash before and after | BR35, AB8 |
| D09 (S12f) | One set-based statement per stage with the identity map table | flow.md §6 |
| S11 (S12f) | History movements keep the idempotency scope, key, and request hash, so the integration key check holds | BR34, AC55 |
| H06 (S12f) | Breaking wire rename of the `sj` and `pj` fields and `/pj-options`; the web app is the only client; reload the web app at the release | BR36 |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | Brief 2026-12-17; slices-todo §6 item 8; S12f: user 2026-12-21 (Q55) |
| C2 | Actors, permissions, scope | Clear | BR15 (Q12); the script and gate are run by the deployer (user owns deploy) |
| C3 | Scope and non-goals | Clear | Q3, Q5, Q6, Q7; S12f: Q56, Q58–Q60, Q63 |
| C4 | Rules and examples | Clear | BR1–BR39, AC1–AC67 (S12e: Q43–Q54; S12f: Q55–Q65) |
| C5 | Data, lifecycle, delete strategy | Clear | Q3 (freeze), Q5 (opening balance), BR1 (Trash); S12f: Q56 (drop later), Q57 (item-keyed history), Q62 (LEGACY documents converted) |
| C6 | States and transitions | Clear | Q9 (open documents), Q11 (status map) |
| C7 | UX flow and list mode | N/A | No new screen; S12b removes legacy screens and menus |
| C8 | Edge, failure, and abuse cases | Clear | Q10, AB1–AB10 |
| C9 | Integrations and background work | Clear | Sheet sync removal (2026-12-07); queue drain and integration breaking changes go to the Rollout notes; S12f: no integration path or field renamed (Codebase findings), AC55 keeps the key check |
| C10 | Non-functional, privacy, compliance | Clear | BR13 control totals; stock invariant AB5; no personal data moves |
| C11 | Impact on modules and the contract | Clear | Codebase findings |
| C12 | Terminology | Clear | Q16; S12f: Q58, Q59 (company terms), Q64 |
| C13 | Completion signal | Clear | AC1–AC67; release gate BR20, BR21; S12e parity audit rerun (BR28); S12f: BR39 (gate and items-only sweep) |

## Clarifications

### Session 2026-12-17

- Q1: Source of the items on production at the S12 release? → A: The script creates items from FG and RM
  (SKU = FG code or RM barcode) and moves the data (user). Applied: BR1. This replaces the 2026-11-30 "fresh start"
  note for production; the 2026-12-07 standby script decision holds.
- Q2: Which data sets does the script move? → A: All: masters with suppliers and recipes, stock balance per
  Warehouse, issuance history, `item_id` on the ADR 0029 tables ("Semua pokoknya") (user). Applied: BR7–BR11.
- Q3: End shape of `finish_goods`, `raw_materials`, and the other legacy tables? → A: Freeze them; drop later in its
  own job (user). Applied: BR14.
- Q4: SKU collisions (8 FG code = unpaired RM barcode, 2 RM without a barcode)? → A: A mapping file is required; the
  script refuses without it (user). Applied: BR3.
- Q5: Stock history depth? → A: Opening balance at the cutover only (user). Applied: BR9.
- Q6: Release shape? → A: Two releases: release 1 with the code and the script in a maintenance window; release 2
  with the contract migration (user). Applied: Scope, BR17.
- Q7: Sub-slice split? → A: Four sub-slices S12a–S12d (user). Applied: Scope.
- Q8: Category names in both lists? → A: Merge by name (user). Applied: BR5.
- Q9: Open legacy documents at the cutover? → A: The script refuses (user). Applied: BR12.
- Q10: Script failure? → A: One transaction; refuse when items exist (user). Applied: BR12, BR13.
- Q11: FG status PENDING and FAVOURITE? → A: FAVOURITE → ACTIVE; PENDING is a blocker (user). Applied: BR4.
- Q12: Role permissions on production? → A: A migration copies the mapped item keys and removes the legacy keys
  (user). Applied: BR15.
- Q13: Release gate method? → A: An automated read-only comparison tool (user). Applied: BR20.
- Q14: Development seed? → A: Convert it to an item seed (user). Applied: BR16.
- Q15: When can release 2 run? → A: After release 1 is stable and the user signs off (user). Applied: BR17.
- Q16: Terms? → A: "FG item" and "RM item" stay; old master terms go (user). Applied: BR19.
- Q17: `plan_purchase` on FG items? → A: True for an FG with a paired RM (user). Applied: BR6.
- Q18: Old data that breaks an item rule? → A: Blocker, resolved in the mapping file (user). Applied: BR3.
- D1 (design): Where does the gate tool read the results? → A: Through the API of each running build (user).
  Applied: flow.md §4, ADR 0031 item 6.
- Q19 (design review r1): Paired FG recipes hold their own paired RM (77 recipes in dev; 9 hold only that line). After D4
  that line points to the recipe's own item. → A: Drop the self line; a recipe with no line left is not created (user).
  Applied: BR8, AC34, data.md ID6.
- Q20 (design review r1): An FG and its paired RM with issuance in the same channel and month? → A: Blocker; the user
  fixes it in the old system before the cutover; no sum (user). Applied: BR3.
- Q21 (S12a build, T6 report): Lines of legacy opname and transfer documents cannot take an `item_id`
  (CHECK `*_identity_check` allows it only on `stock_domain` ITEM; dev: 2,048 LEGACY opname lines). → A: Freeze them as
  history; the script does not touch them; S12d keeps their old key columns (user). Applied: BR11, BR17, AC35.
- Q22 (S12a build, T12 report): 22 CHECKs `*_owner_check` hold `num_nonnulls(<old key>, item_id) = 1`, so a row
  cannot keep its old key next to `item_id`. → A: Swap the keys in the same row; the report JSON keeps the map of old
  ids to items; the frozen legacy tables keep the SKU link (user). Applied: BR11, AC18.
- Q23 (S12b plan, 2026-12-18): History screens of legacy transfer and opname documents show item names from the frozen
  tables. → A: Keep the names; the three history readers (`warehouse/stock-opname/stock-opname.shared.ts`,
  `warehouse/stock-opname/plan/plan.service.ts`, `warehouse/transfer/internal/transfer.shared.ts`) stay on the arch test
  allowlist (user). Applied: BR14.
- Q24 (S12b plan): Reverse of a PO receipt posted before the cutover (its stock was in `rm_stocks`)? → A: Refused with a
  clear message; corrections use an item stock adjustment (user).
- Q25 (S12b plan): `apps/api/scripts/benchmark/` and `scripts/repair-forecast-percentage-data.ts`? → A: Delete both; a
  benchmark on items is a deferred follow-up (user).
- Q26 (S12c-1 T7, X2): A paired RM's stock counts in its FG item stock, so the FG Forecast of a gift set drops
  (GS15-P 156 → 0 with 3,320 in stock)? → A: Accept; one good, one stock (user). Applied: data.md §8 ID7.
- Q27 (S12c-1 T7, X5): The anchor conversion of Kertas Absorb is not migrated, so the KA need is 4.09 times too high? → A:
  The script creates the KA unit conversion and sets the KT recipe line unit from the frozen anchor group rows (user).
  Applied: plan S12c-1 T8b.
- Q28 (S12c-1 T7, Y2): 72 of 77 paired items are Others (FG flag) and the RM run skips them? → A: Fix the RM run: it plans
  an FG item with "Rencanakan Pembelian" even when Others; its FG Forecast stays by hand (user). Applied: rm-items BR26,
  plan S12c-1 T8c.
- Q29 (S12c-1 T7, X1, Y3): Whole-unit floor of recipe lines on `main`, and KA need 0 in RM Issuance mode without anchor
  groups? → A: Intended (user). Applied: rm-items ID6, ID1.
- Q30 (S12c-1 T9b): The legacy KT recipe line of an anchor member stores a rounded KG quantity (KTP-PEL 0.001724 while
  its anchor yield is 240 pieces per sheet, 1/240 = 0.004167)? → A: The script sets the KT line to the piece unit of the
  KA conversion with quantity 1, derived from the anchor yield, for every anchor member (user). Applied: plan T8d. The release gate treats each such corrected line as intended and lists it with the old and the new value in a "Corrected lines (Q30)" table of the GAP report (dev: KTP-PEL 0.001724 → 1 piece = 1/240 sheet), so a wrong legacy value stays visible to the reviewer (S12c-1 T8h).
- Q31 (S12c-1 T9b): `main` subtracts the open PO of KT anchor members before it derives the KA need; items do not
  (KA-0.6MM +1,382 KG)? → A: Defect; the item BOM need nets the open PO of a KT item before it derives the KA need
  (user). Applied: plan T8e.
- Q32 (S12c-1 T9): In RM Issuance mode a KT anchor member has need 0 on items (own issuance 0), while `main` forced the
  BOM path? → A: Intended (production runs the FG Forecast mode); the runbook notes that a switch to RM Issuance mode
  gives KT need 0 until KT issuance exists (user). Applied: rm-items ID1, plan T8f, runbook.
- Q33 (S12c-2 T6): The production server holds three deployments (`mandalika`, `flamboyan`, `performance`) on the same
  `main` build. Which ones does the rehearsal cover? → A: All three, one at a time, in that order; each gets its own dump,
  dry run, mapping file, apply, and gate run; release 1 may be decided per deployment (user 2026-12-19). Applied: plan
  S12c-2 N13.
- Q34 (S12c-2 T13, `mandalika` dry run, 17 blockers): (a) 8 `SKU_COLLISION` rows (`A10M-CHA`, `A10M-GOR`, `A10M-HOL`,
  `A10M-HOL-EX`, `A10M-NO1`, `A10M-ONL`, `A10M-UNS`, `PB15-HS`): the RM is the same product as the FG? → A: Yes, an FG
  that is also used as RM (user). The mapping file cannot create a pair. The rehearsal pairs them on both clones with
  the `main` endpoint `POST /inventory/fg/:slug/paired-rm` (mode `EXISTING`) before the migrations (plan N8 choice 2);
  the runbook adds the step "pair these 8 SKUs in the old system before the window". (b) 2 `SKU_MISSING`: the RM
  "FRAGRANCE OIL LADY BOSS" in Trash → `FO-LAD-OLD`; "KERTAS 2ML FEELING GOOD EXTRAIT DE PARFUM" → `PB2E-FEE-JJX`.
  (c) 3 `SUPPLIER_NO_PREFERRED`: each item has one supplier; it becomes the preferred supplier. (d) 4
  `SUPPLIER_LEAD_TIME_INVALID` (lead time 0): empty (`-`); the planner sets it later in the item master (user 2026-12-19).
- Q35 (S12c-2 T14, `mandalika` gate): (P) production mode, 74 GAP on the components of FG items with "Rencanakan
  Pembelian" (the 8 new pairs of Q34, GS15-B5, GS15-W): items allocate the gross forecast against the stock and then the
  open PO before the need goes to the components (rm-items BR26a, `recipe-bom.item.shared.ts:240`); `main` passes the final
  forecast. (R) RM Issuance mode, 3 GAP (`A10M-HOL-EX`, `A10M-UNS`, `GS15-B`): a paired FG without
  `count_fg_stock_in_rm_planning` counts its own item stock (rm-items ID5); `main` planned the paired RM with stock 0.
  Intended? → A: Both intended; the gate gets one value rule per class (user 2026-12-19). Applied: plan S12c-2 T15.
- Q36 (S12c-2 T13, `performance` dry run, 8 `SKU_COLLISION`: `GB-3ML`, `KT-PP`, `MB100XJ-HM`, `MB100XJ-PM`, `MBC-XJ100M`,
  `PP-01`, `SP100XJ`, `SPRG-FP100`; each FG recipe is its own RM × 1): → A: Pair them as in Q34 (one item per SKU). Three
  differ in unit (`GB-3ML` FG ML / RM CC, `KT-PP` and `PP-01` FG PCS / RM CC): set PCS on both sides first, because `main`
  refuses a pair with two units (`pair-invariant.shared.ts:32`) (user 2026-12-19). The rehearsal runs the same unit SQL on
  both clones, then the `main` pair endpoint; the runbook adds "set the unit, then pair" before the window.
- Q37 (S12c-2 T14, `performance` gate): (O) `GB-3ML`: the FG is Others and its paired RM is not; the item takes Others
  from the FG, so its safety is the usage average × `safety_percentage` 0 = 0 (recommendation 1670.67 on `main`, 1245 on
  items). → A: Data fix: bottles and bought materials are not Others; remove the Others flag of every paired FG whose RM
  is not Others in `performance` (17 FG) before the window (user 2026-12-19). No gate rule. The `mandalika` pairs of this
  shape (73, mostly KT testers) stay as they are (Q28) and give no GAP. (S) `PP60ABS-URB`: a paired FG in NEW_LAUNCHING;
  items count the item's own issuance whatever its status (rm-items BR24), `main` skips the issuance of an FG outside
  ACTIVE and FAVOURITE (safety 0 → 0.33). → A: Intended; the gate gets a value rule (user 2026-12-19). Also decided
  without a new question: `master.category` case merge is data.md ID3 (Q8), and the BOM need rows with MODEL M1 are
  rm-items ID6 (X1); both get a gate rule. Applied: plan S12c-2 T15.
- Q38 (S12c-2 T20, QA black box): a stock key with a balance in an earlier month and no row in the cutover month starts
  at 0 on items, because BR9 reads the cutover month only (`mandalika`: 211 RM keys, 2,838,742 units in November without
  a December row; `performance`: 2 FG keys, 25,000). The gate does not see it: both sides export the cutover month only.
  → A: Carry forward: per key (item, location, condition), the script posts the balance of the latest month up to the
  cutover month (user 2026-12-19). Changes BR9. Applied: plan S12c-2 T25–T27.
- Q39 (S12c-2 T20): the `performance` role slug `purchase-kontol-kepala-purchasing` (a typo of "kontrol")? → A: The runbook
  adds a step before the window: rename the role in the old system; the release does not change it (user 2026-12-19).
- Q40 (S12c-2 T27): the carried balance holds stock of items in Trash (`performance` FG `PCB-EXT001` 15,000 and `PCB-ABS001`
  10,000, deleted 2026-11-25, November rows at `gfg-sby`); the item ledger refuses stock on a deleted item, so the apply
  rolled back. → A: Skip: the script posts no balance of an item in Trash; the dry run and the report list each skipped
  key with its quantity, and the control totals count both (user 2026-12-19). Applied: plan S12c-2 T28.
- Q41 (S12c-2 T27, `mandalika` RM Issuance mode, 38 GAP): `main` plans an RM with the stock of the current month only (a key
  without a December row shows only "Belum SO bulan ini"); items plan with the carried balance (Q38), so the recommendation
  drops by exactly the carried stock. → A: Intended; the gate gets a value rule (user 2026-12-19). Applied: plan S12c-2 T29.
- Q42 (S12c-2 end stop): the data steps of Q34, Q36, Q37 change production data in the old system before the window, but
  the production database must not be changed outside `migrate deploy` and the script. → A: Move them into the mapping
  file: new kinds `PAIR` (an RM joins the FG item with the same SKU), `UNIT` (the unit of an FG or RM before the pair), and
  `OTHERS` (the Others flag of a paired FG); the script applies them inside the migration transaction at the cutover, and
  the legacy rows stay untouched (user 2026-12-19). The role rename of Q39 is a manual step after the release (not item
  data). Applied: plan S12c-2 T30–T32.
### Session 2026-12-19 (S12e parity audit)

- Q43 (G-P1): the PO detail answers 500 on 74 POs because of old AMENDED audit rows. → A: Fix on this branch: the
  reader accepts the old entry; no migration and no change of the stored rows (user 2026-12-19). Applied: BR22.
- Q44 (G-P2): Open PO dialog, monthly Open PO, and Work Order PO gaps are empty on items. → A: Fix on this branch (user). Applied: BR23.
- Q45 (G-F1): RM Sales History is 0 in FG mode. → A: Fix on this branch (user). Applied: BR24.
- Q46 (G-M1): items start with the cutover time. → A: Fix in `item:migrate` (user). Applied: BR25.
- Q47 (G-R1): the RM issuance list is empty on items. → A: Fix on this branch (user). Applied: BR26.
- Q48 (gate tool): rule scope and attribution. → A: Fix on this branch (user). Applied: BR27.
- Q49 (G-M2): the `min_stock` of a paired RM is not carried to its FG item (85 rows; FG items have no `min_stock`, data.md
  §1). → A: Intended (user). Recorded in data.md §8 (ID8).
- Q50 (G-M3): the RM z value no longer shows on the item detail; it stays stored and used. → A: Intended (user).
  Recorded in forecast/rm-items README.
- Q51 (G-P4): Kandidat WO shows the active PO of the Work Order month (the add-to-draft target), not of the current
  month as `main`. → A: Keep `staging`, record the decision (user). Recorded in purchase/po-qc-items README ID8.
- Q52 (small classes): G-P3 unit label of 2 old PO lines (POI20260926003, RECEIVED), PO line list snapshots, 404
  wording, RM detail `note`, `hold_qty` 0 instead of null, outlet stock list rows per item, paired RM name and category
  from the FG, FG `distribution_percentage` not on the item detail, supplier order, rm-items ID6 effect on the Safety
  column, and the carried-stock counts of rehearsal.md. → A: Intended; record each in the module docs of its area
  (user). Recorded: see parity-audit-mandalika.md §4.

- Q53 (behavior R08): two QC timeline events with the same `created_at` show in a random order (same code on both
  builds). → A: Fix on this branch (user). Applied to BR29 (implemented).
- Q54 (behavior B13, B09): `STOCK_INSUFFICIENT` on items adds `details` (on hand, reserved, available); the activity log
  texts of item create, stock, and issuance use the item pattern (SKU, old → new) instead of the `main` texts. → A:
  Intended: keep the `staging` behavior; the item edit log already follows item BR17 and AC20 (user, after the agent
  advised against a change that drops information). Recorded in warehouse/item-stock and item README.
- ASSUMPTION A1: A soft-deleted FG or RM becomes an item in Trash (BR1), so its history rows keep an owner. The
  start bundle shows it.
- ASSUMPTION A2: The cutover month is the month of the cutover time; the location id of `fg_stocks`/`rm_stocks` maps to
  the same Warehouse or outlet id in item stock. The start bundle shows it.
- ASSUMPTION A3: The legacy tables without an item twin (`purchase_approval_corrections.anchor_rm_id`,
  `rm_anchor_group_items`, `qc_handover_items`, `forecast_config_histories`, sheet failure tables) stay frozen like
  the other legacy tables. The start bundle shows it.
- ASSUMPTION A4: Deploy mechanics (maintenance window, queue drain, who runs the script) are Rollout notes for the
  user; the design does not choose them.

### Session 2026-12-21 (S12f full history and English names)

- Q55: Move all pre-cutover history to items, so that no FG or RM legacy row is needed, because the legacy tables are
  dropped later. → A: Yes (user 2026-12-21). Applied: BR30–BR35. Changes Q21, Q23, data.md ID2, and the BR14 allowlist.
- Q56: Drop the legacy tables in this job? A DROP in the release of the script removes the source before the script
  reads it. → A: Later, after everything is stable (user). Applied: BR38; non-goal.
- Q57: Form of the history (the legacy ledger restarts each month, so it cannot join the item ledger chain). → A:
  Item-keyed history rows; live balances untouched (user). Applied: BR30, BR31, AB8.
- Q58: English name for `opname`. → A: Keep `opname`; it is the company term (user). Applied: BR37.
- Q59: Rename scope beyond the tables. → A: `sj` → `delivery_note`, `pj` → `pic`, permission keys, routes, and folders;
  then BARDAT, Penyerahan, Rekap, ACUAN, and EDAR stay as company terms (user). Net: only `sj`, `SURAT_JALAN`, `pj`,
  and `/pj-options` change. Applied: BR36, BR37. Later Q66 moved the `sj` part to the #995 port; S12f keeps `pj`.
- Q60: Who reads the moved history? → A: Data only, no new screen (user). Applied: non-goal.
- Q61: Where does the history move run? → A: Inside `item:migrate`: same dry run, mapping file, transaction, control
  totals, and second-run refusal (user). Applied: BR30–BR35.
- Q62: The LEGACY opname and transfer documents after the move. → A: The LEGACY domain is removed, so the documents
  become item documents (user). Applied: BR32, BR34.
- Q63: Rehearse on all three deployments? → A: `mandalika` only now; `flamboyan` and `performance` get a dry run
  before the window (user). Applied: ASSUMPTION A6.
- Q64: Rename depth. → A: Database, code, and wire; UI text stays Indonesian (user). Applied: BR36.
- Q65: Base of the job. PR #995 (QC final decision) merged into `main` only. → A: The #995 port goes into `staging`
  first, in another session (`feature/qc-back-merge-items`); S12f writes only planning docs until that merge (user).
  The port drops `qc_penyerahan` and `qc_penyerahan_lines` and makes `qc_handovers` and `qc_handover_items` live (peer
  session note, 2026-12-21). Applied: Dependency in Problem and impact.
- Q66: Move the QC part of the rename (`sj` → `delivery_note`) to the #995 port, which changes the same QC files now. →
  A: Yes (user 2026-12-21, confirmed in both sessions). The port (`feature/qc-back-merge-items`) renames the QC and
  purchase tracking objects of data.md §10 "Moved to the #995 port"; S12f keeps `pj` → `pic` and checks the port's
  result at N0 (AC58). Applied: BR36, AC58, AC66, data.md §10, plan.
- Q67: The T4 contract worker found the wire field `pj_name` and the field `peran` with the values "Staf Gudang",
  "Kepala Gudang", "PJ" in `packages/shared/src/warehouse/next-step.schema.ts`. The N3 `rg` (`\bpj\b`) missed `pj_name`,
  and discovery did not list `peran`. Rename them in S12f, keep them, or rename the field only? →
  A: Rename in S12f (user 2026-12-21): `peran` → `role` with English codes, `pj_name` → `pic_name`, Indonesian labels
  in the web. Other `peran` hits are UI text or FE-local names (`PERAN STOK` column label, `PERAN_GUDANG_SCOPE_IDS`)
  and stay. The integration API does not expose next steps, so no alias is needed. Applied: BR36, AC67, data.md §10, plan.
- Q68 (S12f build, T8 report): AC35 and Q21 (S12a) keep LEGACY opname lines frozen with `item_id` NULL; BR32 converts
  them. → A: BR32 wins (ARC; the user chose the conversion in Q62, which already changes Q21). AC35 is superseded by AC51; the control total
  `legacy_document_lines_frozen` gives way to `legacy_documents_left` (data.md §9). A legacy condition document that the
  item CHECKs refuse becomes the dry-run blocker `HISTORY_CONDITION_DOCUMENT_CHECK` (data.md §9). Applied: AC35, data.md §9.
- ASSUMPTION A5: The two backup tables (`*_bak_*`) go with the later drop job (BR38). The start bundle shows it.
- ASSUMPTION A7 (design): a legacy attachment with `deleted_at` set is not copied (the item attachment table has no
  delete columns); the dry run lists it. `mandalika` has 0 legacy attachments. The start bundle shows it.
- ASSUMPTION A8 (design): every database that gets the S12f release has not run `item:migrate` yet (production
  `mandalika`, `flamboyan`, `performance`), so the S12f stages run in the same first run, and no API runs between the
  deploy and the script (flow.md §6 Timing). A database where `item:migrate` already ran (a development or staging
  server copy) needs a fresh restore before the release. The start bundle shows it.
- ASSUMPTION A6: `flamboyan` and `performance` can hold history kinds with 0 rows on `mandalika` (legacy transfers,
  condition documents, attachments, RM issuance). The script handles every legacy history table, and the dry run on a
  fresh dump of each deployment runs before the window. The start bundle shows it.

### Session 2026-12-22 (S12d update and docs sync)

- Q: Scope of S12d on branch `feature/item-s12d-followups`, while release 1 is not on `main`? → A: Fix the stale S12
  docs and write the S12d plan now, with no migration and no code. S12d is built after the written sign-off of
  release 1 (user). Applied: S12d update, Scope.
- Q69: The Q21 exception of BR17 (LEGACY lines keep their old keys) after S12f BR32? → A: BR32 left no LEGACY line, so
  S12d drops the old keys of `stock_transfer_items` and `stock_opname_items` too (agent from Q68; user confirmed the S12d
  scope 2026-12-22). Applied: BR17, AC68, AC70, data.md §7.
- Q70: Does S12d also drop the legacy tables, the two backup tables, and the `stock_domain` column with its LEGACY value
  (BR38)? → A: No. S12d drops the old keys only. The legacy tables and the backups stay as a fallback source. A separate
  job with its own written sign-off drops them (user). Applied: BR17, AC69, Non-goals.

## Ready

Ready: 2026-12-17, user (Mikael) — the Definition of Ready holds (`feature-discovery` step 7).

### SA hand-off note (2026-12-17)

- SA executor: claude:claude-opus-5-5 (this session, orchestrator).
- Self-review SA: every BR has at least one AC (BR1–BR21 → AC1–AC33); each rejecting rule has a negative example
  (AC4, AC6, AC7, AC9, AC16, AC19–AC21, AC28, AC31); no screen element (no `ui.md`: S12 adds no screen). Result: pass.
- Open for ARC: (1) the legacy tables must stay in `schema.prisma` (or an equivalent) so that `migrate dev` never
  generates a DROP for them (BR14); (2) whether `rm_*` tables accept FG items for paired RM rows (AC19, ADR 0029 item 4
  type CHECKs); (3) the mapping file format and its validation (BR3, AB3); (4) the legacy → item key map (BR15);
  (5) where the moved shared pieces go (issuance channel, stock-condition schemas, `lib/stock-ledger.ts`,
  `MOVEMENT_ENTITY_TYPE`, `DEFAULT_RM_Z_VALUE`, `PAIR_UNIT_LOCKED`).
- Next: ARC (Mikael).

Ready (S12e parity audit): 2026-12-19, user (Mikael).

### SA hand-off note (S12e, 2026-12-19)

- SA executor: claude:claude-opus-5-5 (this session); audit slices by subagents (claude sonnet for master data and readers,
  claude opus for forecast, Purchase Order, and behavior), all read-only except behavior writes on the local clones.
- Self-review SA: every BR22–BR29 has at least one AC (AC36–AC47); BR22 has negative examples (AC37, AC38) and an abuse
  case (AB7); AC40 is the empty case of BR23; no screen element (S12e changes no screen: the Open PO dialog, the Sales
  History column, and the issuance list already exist). Every number in AC36–AC47 was computed against its rule. Result: pass.
- Open for ARC: (1) the old-entry parse of BR22 keeps the response contract (`PurchaseOrderAmendAuditSchema` stays) — the
  mapper needs the PO line snapshots; (2) BR23 ports the `main` Open PO dialog, monthly, and gap queries to item lines with
  the frozen line factor (`itemUnitQuantitySql`); (3) BR24 must not change `effective_safety_stock` of Others items in FG
  mode (`rm-forecast.mapper.utils.ts:68-72`) — prove "display only" with a before/after test; (4) BR25 copies timestamps
  in the script stages; (5) BR27 changes the gate report format; (6) the decision rows of Q49–Q52, Q54 go to the module docs
  of their area.
- Next: ARC (Mikael).

Ready (S12f full history and English names): 2026-12-21, user (Mikael).

### SA hand-off note (S12f, 2026-12-21)

- SA executor: claude:claude-opus-5-5 (this session, orchestrator).
- Self-review SA: every BR30–BR39 has at least one AC (AC48–AC66, AC63–AC66 added after DESIGN review r1); the rejecting rules have negative examples (AC52, AC57,
  AC59); abuse cases AB8–AB10 cover stock, data loss, and key reuse. Every number in AC48–AC66 was checked against its
  rule and the `mandalika` clone counts. No screen changes (the route `/pic-options` replaces `/pj-options`), so no
  `ui.md` requirement. Result: pass.
- Open for ARC: (1) the shape of the item-keyed history tables for movements and snapshots (BR30, BR31): one row per
  source row, outside the live ledger (AB8), with the idempotency key that AC55 reads; (2) the link of a receipt line to
  a history row (BR33) and its CHECK with `stock_movement_id` and `item_stock_movement_id`; (3) the conversion of LEGACY
  documents to item documents (BR32) under the identity CHECKs of Q21, and what happens to the `stock_domain` column
  and enum while the drop waits (BR38); (4) the order of migrations against the #995 port and the S12a stages; (5) the
  rename SQL (RENAME only, AB9) of BR36 across Prisma, `@erp/shared`, API, and web; (6) the Rollout note item 4 of
  S12b becomes history after S12f.
- Next: ARC (Mikael).

Ready (S12d update and docs sync): 2026-12-22, user (Mikael).

### SA hand-off note (S12d update, 2026-12-22)

- SA executor: claude:claude-opus-5-5 (this session, orchestrator).
- Self-review SA: BR17 has AC28, AC29, AC68–AC70; AC28 and AC70 are the negative examples; no screen changes, so no
  `ui.md` requirement. Result: pass.
- Open for ARC: (1) rewrite data.md §7 for BR17 after S12f (no Q21 exception; NOT NULL on `item_id` of
  `stock_opname_items` and `stock_transfer_items`; the `stock_domain` columns stay); (2) the docs sync list of plan a
  (status lines, Scope table, BR14, Rollout note 4, data.md §5 and the row of line 64, flow.md, runbook, PRD row,
  `slices-todo.md`); (3) the S12d plan with the build gate "written sign-off of release 1".
- Next: ARC (Mikael).

## Rollout notes (S12b)

Constraints for the user, who owns the deploy. They add to the cutover steps in [flow.md §3](flow.md#3-cutover-release-1). `runbook.md` comes with S12c.

1. **API paths (H06).** Every `/inventory/*` legacy API, and the `/master/fg-category` and `/master/rm-category` endpoints, are removed and answer 404. The issuance channel API moved to `/item/issuance/channels`, with the same permission `inventory:issuance-channel:manage`. Move every client of the old paths before the deploy.
2. **Attachments (S3).** A job no longer purges the attachments of deleted legacy documents. Their objects stay in the bucket. No data is lost; the cost is storage only.
3. **Redis.** The worker removes the repeatable jobs of the removed legacy queues at start (`apps/api/src/queues/legacy-repeatable-jobs.cleanup.ts`). It does not remove other jobs left in a removed queue. Drain or delete them before the deploy. Removed queues (`config/queue.ts`, base `24b23a7ad`): `fg-sheet-sync`, `fg-import`, `rm-import`, `fg-issuance-import`, `rm-sheet-sync`, `rm-issuance-import`, `stock-attachment-purge`, `warehouse-transfer-carry`. The test environment adds the prefix `test-`.
4. **Frozen-table readers: history (S12f).** S12f (implemented, merged into `staging`, PR #1048) moved the three readers of legacy history (Q23), the integration stock document id check, and the warehouse role-change guard (`warehouse.service.ts`) to the item-keyed history (BR34). No product code reads a frozen legacy table. The legacy tables stay in the database until the later drop job (Q70).
5. **Benchmark scripts removed (Q25).** `bench:large` and the benchmark scripts are gone. `docs/testing/large-data-benchmark.md` is history.

## Open questions

- None. ASSUMPTION A1–A4 go to the start bundle.
