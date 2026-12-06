# Item stock — Data

Status: designed (ARC, 2026-11-30) for S7a, S7b, and S7d. S7c is out. S7a is implemented: the migration `20261130215634_item_stock_s7a` creates `item_stock_balances` and `item_stock_movements`. The document and attachment tables, `condition_document_id`, and the enum values `IRJ` and `IRR` belong to S7b. They are implemented on branch `feature/item-stock-fg-reject` by the migration `20261202092725_item_stock_fg_reject` (QA pending; plan [S7b](../../../plans/2026-12-02-item-stock-fg-reject.md)).

Changed on 2026-12-02 for S7d on the live model (ARC, branch `feature/item-stock-opening-import`): the section "Import state (S7d)" and the import notes in "Columns that are not obvious". S7d adds no table, no column, no index, no constraint, and no migration (the section "Import state" gives the check). The month columns and the month unique keys in this file are the S7a text; [item stock live data.md](../item-stock-live/data.md) is the current design for them.

Changed on 2026-12-02 for S7b on the live model (ARC, `feature-design` step 6 part B; branch `feature/item-stock-fg-reject`): the S7b models (`ItemStockConditionDocument`, `ItemStockDocumentAttachment`, the column `condition_document_id`), the enum values `IRJ` and `IRR`, the constraints of the S7b tables, the link from a movement to its document, and the delete strategy of the S7b tables. Each changed row says "changed for S7b on the live model (2026-12-02)". The reject document has no `posting_group_id` column any more: its posting group is its own `id` (section "Link from a movement to its document"). The month text of the balance and movement rows outside S7b stays as the S7a text; [item stock live data.md](../item-stock-live/data.md) is the current design for it.

Source of truth after migration: `apps/api/prisma/schema.prisma` and
`apps/api/prisma/migrations/`. This file shows the model and the decisions, not every column
type. Global ERD: `apps/api/docs/DATABASE.md`.

Item stock has its own tables (BR21). It has no foreign key, no join, and no column that names
`fg_stocks`, `rm_stocks`, `stock_movements`, `stock_condition_documents`, `finish_goods`, or
`raw_materials`. The tables repeat the structure of the old ones, because the ledger repeats their
behavior (README → Codebase findings; L327). They add the item type and the foreign keys that the
old tables lack.

## Model

```mermaid
erDiagram
    ITEM ||--o{ ITEM_STOCK_BALANCE : "holds (Restrict)"
    ITEM ||--o{ ITEM_STOCK_MOVEMENT : "moves (Restrict)"
    WAREHOUSE ||--o{ ITEM_STOCK_BALANCE : "stores (Restrict)"
    WAREHOUSE ||--o{ ITEM_STOCK_MOVEMENT : "stores (Restrict)"
    ITEM ||--o{ ITEM_STOCK_CONDITION_DOCUMENT : "rejected (Restrict)"
    WAREHOUSE ||--o{ ITEM_STOCK_CONDITION_DOCUMENT : "at (Restrict)"
    ITEM_STOCK_CONDITION_DOCUMENT ||--o{ ITEM_STOCK_MOVEMENT : "posts"
    ITEM_STOCK_CONDITION_DOCUMENT ||--o| ITEM_STOCK_CONDITION_DOCUMENT : "reversal_of"
    ITEM_STOCK_CONDITION_DOCUMENT ||--o{ ITEM_STOCK_DOCUMENT_ATTACHMENT : "has"
    ITEM_STOCK_BALANCE {
        int id PK
        string item_id FK
        string item_type
        string warehouse_id FK
        string stock_condition
        decimal qty
    }
    ITEM_STOCK_MOVEMENT {
        int id PK
        string item_id FK
        string item_type
        string warehouse_id FK
        string stock_condition
        string movement_type
        decimal qty
        decimal qty_before
        decimal qty_after
        uuid posting_group_id
        uuid condition_document_id FK
        string idempotency_scope
        uuid idempotency_key
        string request_hash
    }
    ITEM_STOCK_CONDITION_DOCUMENT {
        uuid id PK
        string slug
        string document_number
        int version
        string status
        string operation
        string item_id FK
        string warehouse_id FK
        decimal qty
        date occurred_on
        uuid reversal_of_id FK
    }
    ITEM_STOCK_DOCUMENT_ATTACHMENT {
        uuid id PK
        uuid document_id FK
        string file_key
        uuid idempotency_key
        string request_hash
    }
```

Changed for S7b on the live model (2026-12-02): the balance and movement boxes lose `period_month` (the live migration dropped it). The document box loses `posting_group_id` and gains `occurred_on`, the document date (README BR15). The movement keeps `condition_document_id`, and its `posting_group_id` equals that id when the column is set.

The import "Saldo Awal" (S7d) has no table. Its preview and status live in Redis for one hour,
like the item import (Import state below). Its effect is the movement rows with
`posting_group_id = import_id`.

## Models

Id types follow `items` and `warehouses`: `String` (text, no `@db.Uuid`). The condition document
and attachment ids are `@db.Uuid` like the old ones. All tables carry `created_at`; the mutable
ones carry `updated_at`.

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `ItemStockBalance` (`item_stock_balances`) | One balance per item, Warehouse, condition, and month (BR1, BR7). `qty Decimal(18,2)` | `@@unique([item_id, warehouse_id, stock_condition, period_month])`. FK `(item_id, item_type)` → `items(id, type)` Restrict, FK `warehouse_id` → `warehouses(id)` Restrict (BR19) | `@@index([period_month, item_id])` (list and Ringkasan by month); `@@index([warehouse_id, period_month])` (the Detail Gudang tab, the import check) | implemented (S7a) |
| `ItemStockMovement` (`item_stock_movements`) | One row per posting entry: type, qty, qty before and after, reason, actor, posting time (BR4) | FK as the balance, plus the new nullable `condition_document_id` → `item_stock_condition_documents(id)` Restrict. `@@unique([posting_group_id, item_id, warehouse_id, stock_condition])`. `@@unique([idempotency_scope, idempotency_key])` (a null key repeats). The new CHECK `item_stock_movements_document_group_check` (Data rules 11) | the live indexes (`schema.prisma:4041-4044`), plus the new `@@index([condition_document_id])` (D02: every FK is indexed) | implemented (S7a, live); `condition_document_id`, its foreign key, its CHECK, and its index are implemented (S7b branch, migration `20261202092725_item_stock_fg_reject`). Changed for S7b on the live model (2026-12-02) |
| `ItemStockConditionDocument` (`item_stock_condition_documents`) | The FG reject document and its reversal (BR15, BR37). It holds the document date and the request idempotency key; the movements hold the stock change | `slug` unique, `document_number` unique, `reversal_of_id` unique (self FK Restrict), `@@unique([idempotency_scope, idempotency_key])`. FK `(item_id, item_type)` → `items(id, type)` Restrict, FK `warehouse_id` Restrict. No `posting_group_id` column: the posting group of its movements is its `id` (Data rules 11). The named CHECKs are in Data rules 8 | `@@index([item_id])`; `@@index([warehouse_id, created_at])`; `@@index([status, created_at])`; `@@index([created_at])`; `@@index([occurred_on])` (the sort `occurred_on` of the list, D02); a trigram index on `document_number` for the search (S22, A28; see Columns that are not obvious) | implemented (S7b branch; changed for S7b on the live model (2026-12-02)) |
| `ItemStockDocumentAttachment` (`item_stock_document_attachments`) | A file on a reject document (BR37). Never deleted | `slug` unique, `file_key` unique, `@@unique([document_id, idempotency_key])` (`idempotency_key` and `request_hash` are `NOT NULL`). FK `document_id` Restrict. Named CHECKs in Data rules 12 | `@@index([document_id, created_at])` | implemented (S7b branch) |

Columns that are not obvious:
- `item_type ItemType` is a copy of `items.type`. It exists only for the composite foreign key. The key
  makes the database refuse an item type that differs from the item (D13). `items.type` never changes
  (item README BR1). The foreign key uses `ON UPDATE RESTRICT`, so a future type change fails loudly.
- `ItemStockMovement.movement_type` reuses `MovementType`. S7a, S7b, and S7d write `IN` and `OUT` only.
  A reversal posts the opposite movement; item stock has no `CORRECTION`.
- `ItemStockMovement.actor` is `VarChar(100)`, the actor email, as `StockMovement.created_by`.
- `ItemStockMovement.idempotency_scope`, `idempotency_key`, `request_hash` are set together or not at all
  (CHECK). A posting with a document header (reject, reversal) leaves them null: its document holds the key.
  The ledger accepts this shape: with no `context.idempotency`, no entry may carry a key (`item-stock-ledger.ts:181-188`).
- `ItemStockConditionDocument` has no `entity_type`, `entity_id`, `location_type`, or `location_id`: the item
  and the Warehouse are foreign keys. It has no `source_type` or `source_id`: S4 adds them when QC writes
  condition documents. Changed for S7b on the live model (2026-12-02): it also has no `posting_group_id`.
- `ItemStockConditionDocument.occurred_on` is a `@db.Date`: the document date of the request ("Tanggal Kejadian"), or the
  Jakarta date of the posting for a reversal. It is a document date only. No movement or balance column derives from it,
  and the ledger has no date input (README BR15, ADR 0023 decision 3). [Item stock live data.md](../item-stock-live/data.md)
  rule 6 says "no column takes a business date from a request"; ARC reads that rule as a rule for the movement and balance
  tables, which hold the stock time, and the document date is the one named exception (README Q1, user, Ready stop). The
  window of the date (not after today, not older than 6 calendar months, Asia/Jakarta) depends on the clock, so no CHECK can
  hold it; the service checks it (`flow.md` → Reject and reverse (S7b)).
- `ItemStockConditionDocument.version` starts at 1 and rises by 1 when a reversal flips the status of the original (D12). An
  upload does not change it (a change from the old attachment, `api.md` → Attachments).
- `ItemStockConditionDocument.document_number` is `IRJ-YYYYMM-NNNNN` or `IRR-YYYYMM-NNNNN` (16 characters, `VarChar(30)` as the
  old column). `YYYYMM` is the Jakarta month of the posting (README S7b-4; `flow.md` → Document number).
- The search of Riwayat Reject (A28) matches a part of `document_number`, or the SKU or the name of the item. The items have trigram
  indexes (`items_sku_trgm_idx`, `items_name_trgm_idx`, `schema.prisma:3873-3874`). The document table gets
  `item_stock_cd_number_trgm_idx`, a GIN index with `gin_trgm_ops` on `document_number` (S22: an index for every free-text
  search; the extension `pg_trgm` exists since `20260627072814_add_suppliers/migration.sql:55`).
- `ItemStockMovement.idempotency_key` of an import row is `UUIDv5(ITEM_STOCK_IMPORT_KEY_NAMESPACE, import_id + ":" + item_id)`, a canonical lower-case UUID string in the `uuid` column, with `idempotency_scope = ITEM_STOCK_IMPORT`. Changed for S7d on the live model (2026-12-02): every row of one import stores the same `request_hash`, the SHA-256 hex (64 characters, the `VarChar(64)` column) of `["item-stock-import", import_id, item_type, warehouse_id, fingerprint]`. The `fingerprint` binds the content of the preview (the section "Import state" gives the reason, design review r1 F1). The execute of an import as a whole has no stored key (`flow.md` → Import).
- `ItemStockDocumentAttachment.idempotency_key` (`uuid`) and `request_hash` (`VarChar(64)`) come from the upload request; `request_hash` covers the title, the original file name, the MIME type, the size in bytes, and the SHA-256 of the content (`api.md` → Behavior rules).
- `ItemStockDocumentAttachment` has no tombstone, delete, or purge columns: item stock has no attachment
  delete route (BR37). Changed for S7b on the live model (2026-12-02): its S3 key is `generateKey("item-stock/reject", <document id>, <ext>)`
  (`lib/s3.ts:13-16`): `item-stock/reject/<document id>/<random uuid>.<ext>`. The random part keeps the key unguessable and unique
  (S19), and it is stored in `file_key`. Its columns beyond the key are `title` (`VarChar(120)`), `original_name` (`VarChar(255)`),
  `mime_type`, `size_bytes`, `uploaded_by` (`VarChar(100)`, the actor email), and `created_at`.

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `StockCondition` | `StockCondition` in `packages/shared/src/enums.ts` | GOOD, HOLD, REJECT | exists, reused |
| `MovementType` | `MOVEMENT_TYPE` in `enums.ts` | IN, OUT, CORRECTION (item stock writes IN and OUT) | exists, reused |
| `ConditionDocumentStatus` | in `enums.ts` | POSTED, REVERSED | exists, reused |
| `ConditionDocumentOperation` | in `enums.ts` | RECLASSIFY, REVERSAL | exists, reused |
| `ItemType` | `ITEM_TYPE` in `enums.ts` | FG, RM | exists, reused |
| `StockDocumentSequenceType` | not exported to `@erp/shared` (no hit in `enums.ts`) | add `IRJ` (item reject) and `IRR` (item reject reversal) to RJF, RJR, TRF, SO | exists, two values implemented (S7b branch) |

No new enum is exported to the wire. `IRJ` and `IRR` give item reject documents their own monthly
sequence (`IRJ-YYYYMM-NNNNN`), so the numbers never interleave with the old `RJF` and `RJR` (BR21, BR30).
`nextStockDocumentNumber` takes the enum value unchanged, and the caller passes the Jakarta `YYYYMM` key (S7b-4; `flow.md` → Document number).
Changed for S7b on the live model (2026-12-02): the migration adds the two values with `ALTER TYPE … ADD VALUE` as its first
statements, in the one migration file of S7b (README SOP 24). Precedent: `20261122160000_stock_opname/migration.sql:8` adds `SO` in a
file that also creates tables. No statement of the file uses the new values: only the runtime does, after the commit, so the
PostgreSQL rule "a new enum value cannot be used in the transaction that adds it" does not apply. (An earlier text of this file asked
for a separate migration file; one file is enough and keeps SOP 24.)
`bun run check:parity` stays green because the enum is not in the shared list; the plan checks this
(Reference check, last row).

## Normalization

One row per new model (`backend-database/references/schema-design.md` §1).

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `ItemStockBalance` (`item_stock_balances`) | `id`; and the key `(item_id, warehouse_id, stock_condition, period_month)` | `qty` depends on the whole key. `item_type` depends on `item_id` alone; it is a stored copy that the composite foreign key pins to `items.type` (reason: the CHECK for FG whole numbers needs the type in the row, and a subquery CHECK is not allowed) | 3NF with one pinned copy |
| `ItemStockMovement` (`item_stock_movements`) | `id`; and the key `(posting_group_id, item_id, warehouse_id, stock_condition)` | `qty_before` and `qty_after` are stored derived values: they are the audit trail of one posting and cannot be rebuilt after a later change. A CHECK ties them to `qty` and `movement_type`. `item_type` as above. Changed for S7b on the live model (2026-12-02): `condition_document_id` repeats the value of `posting_group_id` for a document posting. The repeat is a named, stored equality, and the CHECK `item_stock_movements_document_group_check` pins it (Data rules 11) | 3NF with named derived values and one pinned equality |
| `ItemStockConditionDocument` (`item_stock_condition_documents`) | `id`, `slug`, `document_number`, `reversal_of_id` | each column depends on the document. `status` and `version` change on reversal; they are state, not derived. `item_type` as above. Changed for S7b on the live model (2026-12-02): no `posting_group_id`, so the document stores no value that a movement also stores | BCNF apart from the pinned copy |
| `ItemStockDocumentAttachment` (`item_stock_document_attachments`) | `id`, `slug`, `file_key`, `(document_id, idempotency_key)` | each column depends on the attachment; `request_hash` is a stored derived value (title, file name, MIME type, size, content SHA-256): it detects a retry with another payload and cannot be rebuilt after the upload | BCNF with one named derived value |

No month row for the same key exists twice. The month rows are the exact-month rule (BR7); a
month row is an input of the read, not a duplicate of another row (BR6 describes how a month opens).

## Reference check

| Reference element | Decision | Reason |
|---|---|---|
| `fg_stocks`, `rm_stocks` (`schema.prisma:1393-1435`): one row per item, location, condition, and month | kept (the structure) | the exact-month rule and the ledger need the same rows (BR1, BR6, BR7) |
| `fg_stocks.location_id VarChar(255)`, no foreign key | changed | item stock uses a foreign key to `warehouses` with Restrict. The old column allows a row of a deleted Warehouse |
| `fg_stocks` and `rm_stocks` as two tables | changed | one table with `item_type`; the composite key pins the type (no polymorphic `entity_id`, D3 of slices-todo) |
| the 22 CHECKs and 2 triggers of the old tables (development database, README → Effect of "any item in any warehouse") | partly kept | kept: `qty >= 0`, FG whole numbers, condition values by enum. Not carried: any trigger, and any CHECK that ties a row to a Warehouse type (BR27) |
| `stock_movements` (`schema.prisma`, `MovementEntityType`, `MovementLocationType`) | changed | no `entity_type`, no `location_type`: item and Warehouse are keys. The enums `MovementEntityType` and `MovementLocationType` stay for the old tables |
| `stock_condition_documents` (`schema.prisma:1492-1535`) | kept (structure), changed (keys) | same status, operation, number, reversal, and idempotency columns; item and Warehouse are foreign keys; no source columns before S4. Changed for S7b on the live model (2026-12-02): no `posting_group_id` (the document `id` is the posting group, Data rules 11); the movement points to the document by a foreign key (the old `StockMovement.condition_document_id`, `schema.prisma:1477`) |
| `stock_document_attachments` (`schema.prisma:1524-1548`) | changed | no delete, no tombstone, no purge columns (BR37) |
| `stock_document_sequences` (`lib/stock-document-number.ts`) | kept, two values added | `IRJ` and `IRR` use the same table and helper |
| `item_issuances` (`item_id` Restrict, `item_issuances_fg_whole_qty_check`, `migration 20261128100000`) | kept (the pattern) | the composite-key and the FG whole-number CHECK pattern of an item child table |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `ItemStockBalance` | never deleted | none; kept for the life of the item and the Warehouse | stock history; the exact-month read needs every row |
| `ItemStockMovement` | never deleted | none | audit trail of every posting (BR4) |
| `ItemStockConditionDocument` | never deleted; a reversal is a new document (BR15) | none | posted document |
| `ItemStockDocumentAttachment` | never deleted | none | no delete route (BR37) |
| `items` (existing) | the existing Trash strategy, plus a stock guard | an item with any stock row or movement is skipped by Clean Trash and by the retention job (BR19) | Restrict FK is the last guard |
| `warehouses` (existing) | the existing Trash strategy (a Warehouse may go to Trash and be restored), plus a stock guard | a trashed Warehouse with any item stock row or movement is kept in Trash by Clean Trash, which reports `skipped` (BR48, Data rules 9) | Restrict FK is the last guard (409 `WAREHOUSE_HAS_ITEM_STOCK`); the old stock has no such guard |

## Data rules

Each invariant has its database constraint. A constraint is `CHECK` in the migration SQL unless the
row says foreign key or unique. The old tables have no flag column, and the new tables hold only new
rows, so no flag column scopes a rule (L223).

1. **No negative balance** (BR5): `item_stock_balances_qty_check CHECK (qty >= 0)`. The service
   checks the current and every later month first and answers `STOCK_INSUFFICIENT`; the CHECK is the backstop.
2. **FG whole numbers, RM two decimals** (BR3): `item_stock_balances_fg_whole_qty_check CHECK (item_type = 'RM' OR qty = trunc(qty))`.
   The same CHECK on `item_stock_movements` for `qty`, `qty_before`, and `qty_after`, and on
   `item_stock_condition_documents.qty` (that table holds FG only). Two decimals are the column scale.
3. **One row per key** (BR1): the unique key of the balance table. A race on a new month row hits the
   unique key; the service locks the item row first, so it is a backstop (D14).
4. **The item type matches the item** (BR3, BR27): the composite foreign key `(item_id, item_type)` → `items(id, type)`,
   `ON DELETE RESTRICT ON UPDATE RESTRICT`. No other table or column ties a row to a Warehouse type (BR27).
5. **Movement arithmetic** (BR4): `item_stock_movements_qty_check CHECK (qty > 0)`;
   `item_stock_movements_arithmetic_check CHECK ((movement_type = 'IN' AND qty_after = qty_before + qty) OR (movement_type = 'OUT' AND qty_after = qty_before - qty))`;
   `item_stock_movements_after_check CHECK (qty_before >= 0 AND qty_after >= 0)`. `CORRECTION` fails the arithmetic CHECK, so
   no S7a, S7b, or S7d code writes it. S7c may widen the CHECK in its own migration.
6. **Idempotency, all or none** (BR9, BR44, S11): `item_stock_movements_idempotency_check CHECK ((idempotency_scope IS NULL) = (idempotency_key IS NULL) AND (idempotency_key IS NULL) = (request_hash IS NULL))`
   and the unique key `(idempotency_scope, idempotency_key)`. The condition document has the same unique key with
   all three columns `NOT NULL`. The attachment has `@@unique([document_id, idempotency_key])` with `idempotency_key` and
   `request_hash` `NOT NULL`, so it needs no all-or-none CHECK.
7. **One entry per posting group and key** (BR44): `@@unique([posting_group_id, item_id, warehouse_id, stock_condition])`.
   A retry of an import chunk cannot write a second entry for one item, even if the movement key were lost.
8. **Reject document shape** (BR15, BR37). Changed for S7b on the live model (2026-12-02): the checks below are the named list;
   the earlier `item_stock_cd_conditions_check` is replaced by the stronger direction check.
   `item_stock_cd_item_type_check CHECK (item_type = 'FG')` (reject is FG only);
   `item_stock_cd_qty_check CHECK (qty > 0)`;
   `item_stock_cd_whole_qty_check CHECK (qty = trunc(qty))` (the table holds FG only; rule 2);
   `item_stock_cd_direction_check CHECK ((operation = 'RECLASSIFY' AND from_condition = 'GOOD' AND to_condition = 'REJECT') OR (operation = 'REVERSAL' AND from_condition = 'REJECT' AND to_condition = 'GOOD'))`
   (a reject moves GOOD to REJECT, a reversal moves back, and an FG item has no HOLD);
   `item_stock_cd_reversal_check CHECK ((operation = 'REVERSAL') = (reversal_of_id IS NOT NULL))`;
   `item_stock_cd_reversal_status_check CHECK (operation = 'RECLASSIFY' OR status = 'POSTED')` (a reversal document is never
   reversed, `reject.service.ts:140-142`);
   `item_stock_cd_version_check CHECK (version >= 1)`;
   `item_stock_cd_reason_check CHECK (length(btrim(reason)) > 0)` (the reason of a reject and of a reversal is required, BR37, AC58);
   `reversal_of_id` unique (`item_stock_condition_documents_reversal_of_id_key`): a document is reversed once (AC17). The status
   change uses the expected `version` (D12).
9. **A Warehouse and an item with stock history cannot be deleted permanently** (BR19, BR48): the Restrict foreign keys of rows 1, 2, 4.
   The service maps the violation to 409 `ITEM_HAS_STOCK` (item) and `WAREHOUSE_HAS_ITEM_STOCK` (Warehouse, message
   "Gudang punya riwayat stok item"). Clean Trash of Warehouses removes a Warehouse with history from its batch first
   (`flow.md` → Clean Trash of Warehouses), so the foreign key is the backstop. Soft delete (Trash) and restore are not
   limited (BR48; SOP decisions row 17).
10. **Warehouse role lock** (BR18): no constraint; the service checks `item_stock_movements` and `item_stock_balances` under the
    Warehouse `FOR UPDATE` lock of the role change (Lock order in `flow.md`).

11. **A document and its movements share one posting group** (BR31). Changed for S7b on the live model (2026-12-02). The movement
    has the nullable `condition_document_id`, a foreign key to `item_stock_condition_documents(id)` `ON DELETE RESTRICT ON UPDATE RESTRICT`,
    and `item_stock_movements_document_group_check CHECK (condition_document_id IS NULL OR condition_document_id = posting_group_id)`.
    The posting group of a reject or a reversal is the id of its document, so the one-row CHECK states the link in the database
    (D13). The unique key of rule 7 allows one movement per condition of one item and Warehouse in a group, so a document has at most
    two movements (GOOD and REJECT). "Exactly two" holds through one transaction (D03) and the test of AC17; no count constraint exists.
    An adjust and an import leave the column null. Foreign key and index: the Restrict key makes a document with movements
    undeletable (S13), and `@@index([condition_document_id])` serves the join of the document page.
12. **The attachment table** (BR37, S19). Changed for S7b on the live model (2026-12-02):
    `item_stock_da_size_check CHECK (size_bytes > 0 AND size_bytes <= 52428800)` (50 MiB, `DOCUMENT_ATTACHMENT_MAX_BYTES`);
    `item_stock_da_mime_check CHECK (mime_type IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp'))`;
    `item_stock_da_title_check CHECK (length(btrim(title)) > 0)` (the column holds 120 characters);
    `file_key` unique; `@@unique([document_id, idempotency_key])`. The cap of 30 files per document has no constraint: it bounds
    the cost of one document (S22), not a business invariant, and the service checks it under the document row lock
    (`flow.md` → Attachment). This is a named deviation from D13.
13. **The document date has no constraint** (BR15, Q1): the window (not after today, not older than 6 calendar months,
    Asia/Jakarta) depends on the clock, and a CHECK needs an immutable expression. The service checks it; AC98 tests it.

CHECK names in rows 1–8 and 11–12 follow the repo pattern `<table>_<column>_check` (the document and attachment tables use the short prefixes `item_stock_cd_` and `item_stock_da_`, as the two names fit the 63-character limit of PostgreSQL). The migration names the
constraints explicitly, because Prisma does not model CHECKs (L261: the grep result is in `flow.md` → L-rule results).

### Link from a movement to its document (S7b, decision)

Added for S7b on the live model (2026-12-02). The live ledger context has no document field: `ItemStockContext` holds `posting_group_id`,
`actor`, `reason`, and an optional idempotency pair (`item-stock-ledger.ts:25-31`), and the movement table has no `condition_document_id`
(`schema.prisma:4015`). The document page needs the balance change of its two movements and their posting time (README A27, AC57, AC58).

| Option | What changes | Database guard | Risk | Decision |
|---|---|---|---|---|
| A. A nullable `condition_document_id` on the movement, the optional field `condition_document_id` in `ItemStockContext`, and the posting group of the document equal to its id | One column, one foreign key, one index, and one CHECK on the live movement table. The ledger copies the field into its one `createManyAndReturn` (`insertMovements`, `item-stock-ledger.ts:329`, the call at `:348`) and refuses (`RangeError`) a context whose `condition_document_id` differs from its `posting_group_id`. The callers adjust and import send no field, so they do not change | foreign key (Restrict) + `item_stock_movements_document_group_check` (rule 11) | A migration touches a live table: the column is nullable, so PostgreSQL adds it without a rewrite, and the foreign key checks an all-null column. The rehearsal on a clone covers it (README SOP 24) | **chosen** |
| B. No column: the document keeps its own `posting_group_id`, and a reader joins the movements by that group | No ledger change, no change to a live table | none for the link (the join key is a plain UUID with no foreign key); the unique key of rule 7 only limits duplicates | The link is not a database invariant (D13), and a bug that writes another posting group goes unseen. The document `created_at` would also stay the only time near the posting | rejected |

Reasons for A: (1) D13 asks for a database constraint behind each invariant, and "this movement belongs to that document" is one; (2) the old
tables had this foreign key (`StockMovement.condition_document_id`, `schema.prisma:1477`) and the 2026-11-30 design planned it, so the
reader of the old behavior finds the same shape; (3) the change to the primitive is one optional field that adjust and import never set, so
the live callers and their tests stay as they are (the writer arch test `apps/api/src/test/arch/item-stock-writer.arch.test.ts` still holds: only the ledger writes
the movement table); (4) with the id as posting group the document stores no second copy of the group, and one CHECK pins the equality;
(5) the page reads `MIN(created_at)` of the movements of the document as its posting time (`api.md` → Response shapes, `posted_at`). The
alternative B stays valid for a later flow that does not need a document.

L394 does not apply: A adds a plain Prisma relation (`ItemStockMovement.condition_document` → `ItemStockConditionDocument`), not a hand-written
foreign key, so `schema.prisma` shows it and no migration drift is possible for it. The CHECK is hand-written SQL, like the other CHECKs of the table
(L261).

Grep results of the design (L137, L261, L290), run on 2026-12-02 in this worktree: (1) the column `condition_document_id` appears only in the old
stock code and its tests (`lib/stock-ledger.ts`, `inventory/fg/stock/reject/reject.service.ts`, `test/inventory/**`, `test/migration/stock-condition.migration.test.ts`)
and in `src/test/setup.ts`, never in item stock code, scripts, seeds, or fixtures; (2) no migration CHECK mentions the new columns; the
existing CHECKs of `item_stock_movements` are the five of rules 2, 5, and 6 and none reads `condition_document_id` or `posting_group_id`
(`20261130215634_item_stock_s7a/migration.sql:86-102`); (3) the deletes of `item_stock_movements`, `items`, and `warehouses` in
`apps/api/src/test/setup.ts:137-138` and `:110-114`: the reset deletes movements (`:137`), then balances (`:138`), before items and Warehouses. The new tables
need three more deletes: the attachments first, and after the movements the reversal documents (a self foreign key, Restrict) and then all documents.
The old documents use the same order (`setup.ts:110-114`). No script or seed deletes an item stock table or writes the new columns. The plan adds the
lines to `setup.ts` (`flow.md` → Changes to old code).

### Import state (S7d)

Changed for S7d on the live model (2026-12-02): no month in any key or value, the status holds `failed_reason` and the rows that carry a reason, and the request hash is decided. The preview and the status stay in Redis. The effect stays in Postgres.

| Key | Value (names only) | TTL | Reason |
|---|---|---|---|
| `item-stock-import:preview:<import_id>` | the `ImportCacheService` envelope `{ owner, data }`. `owner` is the account email. `data` holds the item type, `import_id`, the Warehouse (`id`, `slug`, `name`), `entries[]` (`row_number`, `sku`, `qty`, `item_id`, `result`, `message`), and `fingerprint` (a 64-character hex text, below). It has no month and no date | 1 h from the preview; set again to 1 h at the execute and at the start of each worker attempt | J04: bulk data stays in Redis; BR46 |
| `item-stock-import:status:<import_id>` | the same envelope. `data` holds the type, `state`, the counts, `failed_reason`, and `rows[]` (filled in `DONE` and `FAILED` only). `SET NX` creates it at the first execute | 1 h, set again by each write (after each chunk commit) | the item import precedent; J10 |
| `item-stock-import:latest:<FG\|RM>:<owner>` | the plain text `import_id` of the latest preview of this owner (the account email) and item type. One `SET ... EX 3600 GET` swaps it and returns the old value | 3,600 s from the preview | S22 (security review F2, implemented): one live preview per owner and item type, below |
| `item-stock-import:lock:<type>:<warehouse_id>` | the plain text `import_id` that holds it | 15 min, renewed by compare-and-expire after each chunk | BR45; freed by compare-and-delete, never by a plain `DEL` (L364) |

**One live preview per owner and item type (S22, security review F2).** Each preview takes 1 to 2 MB in Redis, and one account may send 10 previews per minute. A new preview therefore replaces the older one of the same owner and item type. `saveItemStockImportPreview` stores the preview, then swaps the pointer `item-stock-import:latest:<FG|RM>:<owner>` and gets the previous `import_id`. The service removes that older preview, unless its `item-stock-import:status:<import_id>` key exists (`QUEUED`, `RUNNING`, `DONE`, or `FAILED`): the status of an executed import stays until its TTL. The removal is cleanup only. A Redis error there is logged as a warning and never fails the new preview. The preview of another owner or of the other item type stays. Known limits **[Likely]** (read from the code, no test of the two cases together): (1) two browser tabs of one owner and type share one slot, so the older tab answers 404 on its execute and shows "Pratinjau tidak ditemukan. Unggah file lagi."; (2) the status check and the removal are two commands, so an execute that lands between them can lose its preview, and the worker then ends in `FAILED` with nothing posted (a missing preview is unrecoverable, `flow.md` → Failure). The window is one Redis round trip. The cost of a fix (a Lua script) is not worth the risk for a user who sends two previews within milliseconds.

An envelope read that fails its schema is a missing key (the issuance precedent `readIssuanceImportPreview`). The preview and the status of 10,000 rows hold at most about 3 MB each (S22); the status rows stay empty while the job runs, so the poll reads a small value. The preview reload and the status poll read through `ImportCacheService.get`, which returns null for another owner (S05).

**Request hash (S7d-2, design review r1 F1).** The ledger takes one `request_hash` per call (`apps/api/src/lib/item-stock-ledger.ts:30`), compares only that hash for a stored key (`:226-229`), and stores the quantity of a movement apart from it (`:358`). A hash with no row content therefore cannot detect a replay with another QTY for the same key. A chunk of 500 rows still cannot carry 500 hashes. Three options:

| Option | Cost | Risk | Reversibility |
|---|---|---|---|
| A. One hash per import from `["item-stock-import", import_id, item_type, warehouse_id]` | none | the hash holds no row content: the same key with another QTY replays as idempotent (F1) | rejected |
| B. One hash per chunk, built from the preview rows of that chunk | the worker keeps a stable chunk list and hashes the preview rows, not the rows that remain after a skip | a retry that hashes only the remaining rows differs from the first attempt, and a valid retry raises `IDEMPOTENCY_CONFLICT`; a per-chunk value says nothing about the other chunks | rejected |
| C. One hash per import that includes a content fingerprint of the whole preview | the preview computes the fingerprint once; the worker recomputes it once per attempt | none new: it is one value per import, so the one-hash-per-call limit of the ledger holds | chosen |

Decision: option C.

1. **Fingerprint.** The preview builds one tuple `[item_id, qty text]` for every row with the result `VALID`. The `qty text` is the parsed quantity as `qty.toFixed(2)` for both types (one rule). The tuples sort by `item_id` with a plain code-point comparison (not a database collation). The fingerprint is `hashRequest(tuples)`: the SHA-256 hex of the JSON of that array. The tuples are JSON arrays, never a text delimiter, so no value can imitate another (L267). The preview stores the fingerprint with the entries in Redis.
2. **Request hash.** `request_hash` of every row = `hashRequest(["item-stock-import", import_id, item_type, warehouse_id, fingerprint])`. It is still one value per import, the same for every chunk and every retry.
3. **Worker check.** At the start of each attempt the worker rebuilds the fingerprint from the stored entries and compares it with the stored one. A difference is `UnrecoverableError`, final state `FAILED`, and no row posts (`flow.md` → Import → Steps).
4. **Stored rows.** The worker counts a stored row of this import as posted only when its `request_hash` equals the hash of this import. Another hash is `IDEMPOTENCY_CONFLICT`, unrecoverable, and the row does not post (`flow.md` → Import → Retry order). The ledger repeats the same comparison for any key it replays.

The quantity of a row is now inside the hash, so a changed QTY for the same `import_id` and item cannot replay as idempotent. A per-row hash would still need a ledger change (one hash per entry) and is outside this slice: the ledger is live code of item stock live. The unique key `(posting_group_id, item_id, warehouse_id, stock_condition)` is the second guard (Data rules 7).

**No new table, no migration, no index.** The import reuses constraints that exist in `20261130215634_item_stock_s7a` and `20261201110538_item_stock_live`, checked in `schema.prisma` on 2026-12-02:

| Need | Existing constraint or column |
|---|---|
| One movement per import row and per retry | `@@unique([idempotency_scope, idempotency_key])`; the CHECK `item_stock_movements_idempotency_check` (scope, key, and hash set together) |
| One entry per item in one import | `@@unique([posting_group_id, item_id, warehouse_id, stock_condition])`; `posting_group_id = import_id` |
| The key text, the hash, the reason, the actor | `idempotency_key @db.Uuid` (a UUIDv5 fits), `request_hash VarChar(64)` (a SHA-256 hex fits), `idempotency_scope VarChar(64)` ("ITEM_STOCK_IMPORT" fits), `reason VarChar(500)` ("Impor saldo awal" fits), `actor VarChar(100)` (the email) |
| The BR43 query by item and Warehouse, in the preview and in each chunk | balances: the unique key `(item_id, warehouse_id, stock_condition)` and `@@index([warehouse_id])`. Movements: `@@index([item_id, warehouse_id, stock_condition, created_at, id])`. Both lead with `item_id` for `item_id = ANY(...)` |
| The key lookup of a retry | the same unique key `(idempotency_scope, idempotency_key)` |

Every invariant of the import has its database constraint in the table above (L223 and the Part B check: no new invariant, so no new CHECK). L137: the grep of `item_stock_movements` in `scripts/`, seeds, and fixtures finds no writer outside `lib/item-stock-ledger.ts` (parent `flow.md` → L-rule results); the import adds none.

J10 note: the user needs the result right after the execute. The effect (every posted row) stays in Postgres as movement rows with `posting_group_id = import_id` and the reason "Impor saldo awal" (A22). The counts of skipped and failed rows, and the row reasons, live in the status for one hour, as in the item import (`docs/modules/item/README.md` BR10). After that hour the Kartu Stok still shows every posted row.

## S7c1: reservations on item stock (implemented)

Status: implemented (docs/plans/2026-12-04-item-stock-s7c1.md). This section gives the item-stock parts of the migration `item_stock_s7c1_transfer`. The transfer parts are in the transfer `data.md`. The migration keeps every existing row. It adds columns with defaults and one nullable column. Each new item has its status in its row.

### Enum

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `StockDomain` | name set by the contract lock | `LEGACY`, `ITEM` | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |

`StockDomain` marks a stock transfer document. The column `stock_transfers.stock_domain` uses it (transfer `data.md`). Old rows are `LEGACY`. New item transfers are `ITEM` (BR49).

### Balance reservation column

| Model and field | Type and default | Constraints | Status |
|---|---|---|---|
| `ItemStockBalance.reserved_qty` | `Decimal(18,2)`, default `0` | named CHECKs below | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |

The CHECKs of `reserved_qty`:
- `item_stock_balances_reserved_qty_check CHECK (reserved_qty >= 0)`.
- `item_stock_balances_reserved_good_check CHECK (stock_condition = 'GOOD' OR reserved_qty = 0)`.
- `item_stock_balances_reserved_fg_whole_check CHECK (item_type = 'RM' OR reserved_qty = trunc(reserved_qty))`.

The CHECK names follow the pattern of Data rules 1 and 2. The plan confirms the names.

The table has no CHECK `reserved_qty <= qty`. ADR 0025 D1 lets S7c2 leave a shortage. In S7c1 the ledger keeps `qty_after >= reserved_after` for every write (`flow.md` → S7c1: item ledger reservations).

`reserved_qty` depends on the whole balance key, as `qty` does (Normalization). A reservation entry uses the ledger entry point of `flow.md` → S7c1.

### Movement link to a stock transfer

| Model and field | Type and default | Constraints | Status |
|---|---|---|---|
| `ItemStockMovement.stock_transfer_id` | `String? @db.Uuid`, default null | foreign key to `stock_transfers(id)`, `ON DELETE RESTRICT`; index `@@index([stock_transfer_id])` (D02); CHECK `item_stock_movements_transfer_document_check CHECK (condition_document_id IS NULL OR stock_transfer_id IS NULL)` | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |

Send, receipt, return, and loss movements of an ITEM transfer set this column. A reservation entry writes no movement, so it sets no value (`flow.md` → S7c1: item ledger reservations). The movement CHECK `qty > 0` does not change.

### Quantity terms (GOOD only)

Status: implemented (docs/plans/2026-12-04-item-stock-s7c1.md).

| Term in the UI | Source | Formula | API name (`api.md` → S7c1 delta) |
|---|---|---|---|
| On hand | `item_stock_balances.qty`, `stock_condition = 'GOOD'` | the balance | `good_qty` (item options) |
| Dipesan (reserved) | `item_stock_balances.reserved_qty`, `stock_condition = 'GOOD'` | the reserved quantity | `good_reserved_qty` |
| Tersedia (available) | on hand and Dipesan | max(on hand − Dipesan, 0) | `good_available_qty` |
| Kurang (shortage) | on hand and Dipesan | max(Dipesan − on hand, 0) | `good_shortage_qty` |

Rules for these terms:
- Only GOOD has Dipesan, Tersedia, and Kurang. HOLD and REJECT have none in S7c1 (BR50, BR51).
- Only GOOD at a STANDARD Warehouse can be Tersedia (BR51).
- Each Warehouse gives its own max values. A row adds the Warehouse values. It does not take the max of the sums (BR51, `api.md` → S7c1 delta).
- Every S7c1 write keeps `qty >= reserved_qty` per balance key. So Kurang is 0 for all S7c1 data (`flow.md` → S7c1, rule 2).

### Normalization and reference notes (S7c1)

Status: implemented (docs/plans/2026-12-04-item-stock-s7c1.md).

- The new columns add no model and no table. `reserved_qty` is a stored value of the balance row. It is not a second key.
- Before the CHECKs apply, the plan greps `scripts/`, the seeds, and the test fixtures. The grep looks for inserts into `stock_transfer_items`, and for deletes of `stock_transfers` and `items` (L137, L261, L290). The plan records the result.
- The test reset deletes the movements that name a transfer, and the transfers, before it deletes items and Warehouses (`src/test/setup.ts`; Restrict keys).

### Delete strategy (S7c1)

Status: implemented (docs/plans/2026-12-04-item-stock-s7c1.md).

- Item soft Trash refuses an item in two cases (SOP decisions row 47). In the first case, an ITEM transfer names the item and its status is not COMPLETED or CANCELLED. In the second case, `reserved_qty > 0`. The answer is 409 `ITEM_HAS_ACTIVE_TRANSFER` (`api.md` → S7c1 delta). The check reads `item/shared/item-trash.shared.ts:91-123`.
- `has_stock` also reads `stock_transfer_items.item_id`. So a permanent delete and the retention batch skip an item with transfer history. They do not fail on the Restrict foreign key.
- Transfer history counts as stock history (BR19, BR31).

## S7c2: opname link on movements and freeze data (implemented)

Plan: [2026-12-04-item-stock-s7c2](../../../plans/2026-12-04-item-stock-s7c2.md) (approved 2026-12-04, start bundle, mode 1; implemented on `feature/item-stock-s7c2`, tracks merged at `b11b5be3f`).

Status: implemented. The plan is not written yet. This section gives the item-stock data parts of S7c2. It covers the link from a movement to an opname, the quantity rule after an opname post, and the delete strategy. The opname tables (`stock_opnames` domain columns and `stock_opname_items`) are in the stock-opname `data.md`. The migration keeps every existing row.

### Movement link to a stock opname

| Model and field | Type and default | Constraints | Status |
|---|---|---|---|
| `ItemStockMovement.stock_opname_id` | `String? @db.Uuid`, default null | foreign key to `stock_opnames(id)`, `ON DELETE RESTRICT`, `ON UPDATE RESTRICT`; index `@@index([stock_opname_id])` (the pattern of `stock_transfer_id`) | implemented (S7c2) |

Only the opname post sets this column. It sets the column on every movement of the post (`flow.md` → S7c2 Entries). Adjust, reject, import, and transfer movements leave it null.

The foreign key targets only `stock_opnames(id)`. The movement row has no `stock_domain` column. The ledger entry point checks that the opname is an `ITEM` opname before it writes the link. The database does not check the domain.

### CHECK of one document link

- The S7c1 CHECK `item_stock_movements_transfer_document_check` allows two links. A movement names at most one of `condition_document_id` and `stock_transfer_id`.
- The migration drops that CHECK. It adds one CHECK that allows at most one of three links: `condition_document_id`, `stock_transfer_id`, and `stock_opname_id`.
- A movement with no link stays valid. Adjust and import movements have none.
- Existing rows have null in the new column. So the new CHECK holds for them.

### Quantity rule after an opname post

| Term | Rule | Source | Status |
|---|---|---|---|
| `qty` | `>= 0` per balance key (existing CHECK) | `data.md` → S7a | implemented |
| `reserved_qty` | `>= 0`, and `= 0` for every condition but GOOD (existing CHECKs) | `data.md` → S7c1 | implemented |
| Shortage, `reserved_qty > qty` | allowed for GOOD only, and only after an opname post | ADR 0025 D7 | implemented (S7c2) |

- The table has no CHECK between `qty` and `reserved_qty`. ADR 0025 D1 and the S7c1 CHECK note say so. The rule is a ledger rule, not a database rule.
- A shortage can grow only in two ways: `qty` falls, or `reserved_qty` rises. The ledger refuses both for every entry except the opname post (`flow.md` → S7c1 Entries, rule 2). So the opname post is the only source of a shortage.
- A later IN, an adjust IN, or a later opname post can shrink a shortage. A transfer cannot raise a reservation on a key that has a shortage.
- The shortage is the value `good_shortage_qty` of `data.md` → S7c1. It is zero for all data before the opname post.

### Delete strategy (S7c2)

- The movement link uses `RESTRICT`. A movement that names an opname blocks the delete of that opname. Product flows never delete an opname header. A Cancel keeps the document.
- An item with any line in an opname (of any status) keeps stock history. Its `stock_opname_items.item_id` uses `RESTRICT`, as the stock-opname `data.md` sets.
- The reads that decide the item delete add the opname lines. The permanent delete reads them in the `has_stock` reason (`apps/api/src/modules/application/item/shared/item-trash.shared.ts:134`). The item Clean Trash batch reads them in its candidate query (`apps/api/src/modules/application/item/shared/item-trash.shared.ts:208`). The retention candidate query adds a `NOT EXISTS` on the opname lines (`apps/api/src/modules/application/item/retention/item-retention.service.ts:20-26`).
- The foreign key of the opname line stays as the backstop. A missed case answers the generic 409 `CONFLICT`, not a server error.
- A Warehouse with an opname header keeps its reference. Clean Trash prechecks that reference (`api.md` → S7c2 Error cases). The foreign key stays as the backstop.
- The test reset deletes the movements that name an opname before the opname rows. It runs before it deletes items and Warehouses (`apps/api/src/test/setup.ts`). This follows the order that S7c1 uses for transfers.

### Migration (S7c2 part)

- The migration is data-preserving. It adds one nullable column, one foreign key, one index, and one replaced CHECK. It makes no backfill.
- Rehearse the migration on a clone of the staging database first.
- Production runs `migrate deploy` only. Production data is never reset.

## S7e: RETURN, condition moves, outlet return receipts, disposals (implemented, [plan](../../../plans/2026-12-05-item-stock-s7e.md))

Decisions: [ADR 0027](../../../architecture/0027-item-stock-return-condition-and-documents.md) (Proposed) and the ADR 0025 D3 amendment. Requirements: README BR65–BR75. Names below are the design names; `schema.prisma` and `@erp/shared` stay the source after the contract lock.

### Enum

| Enum | Change | Reason |
|---|---|---|
| `StockCondition` | add `RETURN` (migration 1, the value only) | BR65; ADR 0027 D1–D2 |
| `StockDocumentSequenceType` | add `IRT` (GOOD→RETURN), `IRO` (outlet return receipt), `IPM` (disposal) | numbering per document kind; `IRJ` covers GOOD→REJECT and RETURN→REJECT, `IRR` every condition reversal |
| `ItemStockOutletReturnStatus` (new) | `POSTED`, `REVERSED` | BR68, BR69 |
| `ItemStockDisposalStatus` (new) | `WAITING_APPROVAL`, `APPROVED`, `CANCELLED` | BR70 |

### Keep RETURN off the old tables (migration 2)

| Table | New CHECK |
|---|---|
| `fg_stocks`, `rm_stocks`, `stock_movements` | `stock_condition <> 'RETURN'` |
| `stock_condition_documents` | `from_condition <> 'RETURN' AND to_condition <> 'RETURN'` |
| `stock_transfer_items` | `stock_domain <> 'LEGACY' OR stock_condition <> 'RETURN'` |
| `qc_issue_items` | `source_condition <> 'RETURN'` |

Grep before the migration: seeds, `scripts/`, and fixtures write none of these columns with an unknown value (L137). Existing rows hold no RETURN, so every CHECK holds.

### Changed item CHECKs (migration 2)

| CHECK | Old | New |
|---|---|---|
| `item_stock_cd_direction_check` | RECLASSIFY GOOD→REJECT, or REVERSAL REJECT→GOOD | RECLASSIFY in (GOOD→REJECT, GOOD→RETURN, RETURN→REJECT), or REVERSAL in (REJECT→GOOD, RETURN→GOOD, REJECT→RETURN) |
| `item_stock_balances_reserved_good_check` | `stock_condition = 'GOOD' OR reserved_qty = 0` | renamed `item_stock_balances_reserved_condition_check`: `stock_condition <> 'HOLD' OR reserved_qty = 0` |
| `stock_transfer_items_item_good_check` | ITEM lines GOOD only | dropped; new `stock_transfer_items_item_condition_check`: `stock_domain <> 'ITEM' OR stock_condition = 'GOOD' OR (item_type = 'FG' AND stock_condition IN ('REJECT','RETURN'))` |
| `item_stock_movements_one_document_check` | `num_nonnulls(condition_document_id, stock_transfer_id, stock_opname_id) <= 1` | adds `outlet_return_id`, `disposal_id` to the same `num_nonnulls` |

`item_stock_cd_item_type_check` (FG only) stays: BR65 keeps REJECT and RETURN on FG items.

### New tables

`item_stock_outlet_returns` (header):

| Field | Rule |
|---|---|
| `id` uuid, `slug` unique, `document_number` unique (`IRO-YYYYMM-NNNNN`, Jakarta month) | as condition documents |
| `version` int ≥ 1, `status` (`POSTED`, `REVERSED`) | BR68 |
| `warehouse_id` → `warehouses` (Restrict), `outlet_id` → `outlets` (Restrict) | BR69; Restrict keeps history |
| `occurred_on` date, `reason` varchar(500) not blank, `notes` varchar(2000) null | BR69 (rules of BR15) |
| `posting_group_id` uuid unique | the receipt movements |
| `reversal_posting_group_id` uuid unique null, `reversed_by` varchar(100) null, `reversed_at` null, `reversal_reason` varchar(500) null | CHECK: all null when `POSTED`, all set when `REVERSED` |
| `idempotency_scope` varchar(64), `idempotency_key` uuid, `request_hash` varchar(64); unique (scope, key) | AB32 |
| `reversal_idempotency_key` uuid null, `reversal_request_hash` varchar(64) null | replay of the reversal |
| `created_by` varchar(100), timestamps | audit |
| Indexes: `(warehouse_id, created_at)`, `(outlet_id, created_at)`, `(status, created_at)`, `occurred_on`, trigram on `document_number` | list and search |

`item_stock_outlet_return_lines`: `id` uuid, `outlet_return_id` (Cascade from the header only through the test reset; product flows never delete), `item_id` + `item_type` → `items` (Restrict), `qty` decimal(18,2) `> 0` and whole, unique `(outlet_return_id, item_id)`, CHECK `item_type = 'FG'`. At most 100 lines per document.

`item_stock_disposals` (header):

| Field | Rule |
|---|---|
| `id`, `slug`, `document_number` (`IPM-YYYYMM-NNNNN`), `version` | as above |
| `status` (`WAITING_APPROVAL`, `APPROVED`, `CANCELLED`) | BR70 |
| `warehouse_id` (Restrict), `occurred_on`, `reason`, `notes` | BR70 |
| `approved_by` varchar(100) null, `approved_at` null, `approval_posting_group_id` uuid unique null | CHECK: set only and always when `APPROVED` |
| `cancelled_by`, `cancelled_at`, `cancel_reason` null | CHECK: set only and always when `CANCELLED` |
| idempotency of the create (scope, key, hash), unique | AB32 |
| `created_by`, `updated_by`, timestamps | audit |

`item_stock_disposal_lines`: `id`, `disposal_id`, `item_id` + `item_type` (Restrict, FG only), `qty` > 0 whole, `reserved_qty` ≥ 0 whole and ≤ `qty`, unique `(disposal_id, item_id)`. `reserved_qty` equals `qty` while the document waits; 0 after approval or cancel.

### Changed columns

| Table | Change |
|---|---|
| `item_stock_movements` | add `outlet_return_id` uuid null → `item_stock_outlet_returns` (Restrict) and `disposal_id` uuid null → `item_stock_disposals` (Restrict), each indexed |
| `item_stock_document_attachments` | `document_id` becomes null; add `outlet_return_id` and `disposal_id` (Restrict); CHECK `num_nonnulls(document_id, outlet_return_id, disposal_id) = 1`; unique `(outlet_return_id, idempotency_key)` and `(disposal_id, idempotency_key)` |
| `item_stock_balances` | none; `reserved_qty` now holds REJECT and RETURN reservations |

### Quantity terms (S7e)

| Term | Rule | Source |
|---|---|---|
| GOOD `Tersedia`, `Kurang` | unchanged (S7c1) | BR51, BR66 |
| REJECT and RETURN `Dipesan` | `reserved_qty` of that key | BR72 |
| REJECT and RETURN `Sisa` | `max(qty − reserved_qty, 0)` | BR72 |
| `total_qty` | GOOD + HOLD + REJECT + RETURN | BR75 |

### Delete strategy (S7e)

- Documents are never deleted by a product flow (S13). A receipt is reversed; a disposal is cancelled.
- The new foreign keys to `warehouses`, `outlets`, and `items` use Restrict. The Warehouse Clean Trash and the item delete guards add the new tables to their reference reads (`api.md` → S7e). An outlet in Trash keeps its receipts. The outlet Clean Trash (`outlet.service.ts:266`, `deleteMany` with `integration_stock_locations: { none: {} }`) adds `item_stock_outlet_returns: { none: {} }` to its filter, so an outlet with a receipt stays in Trash and the FK never fires (L290). The test fixture delete of `stock-document.fixture.ts:40` deletes receipts first when a test makes one.
- The test reset deletes, in order: movements that name a receipt or a disposal, attachments, lines, headers, before items, outlets, and Warehouses.

### Migration (S7e)

- Migration 1: `ALTER TYPE "StockCondition" ADD VALUE 'RETURN'` and the three sequence values. Nothing else.
- Migration 2: the CHECKs, tables, columns, and indexes above. Data-preserving: no backfill, no row change.
- Rehearse on a clone of the staging database. Production runs `migrate deploy` only.

## S7f: outlets as item stock locations (implemented, [plan](../../../plans/2026-12-05-item-stock-s7f-outlet.md))

Decisions: [ADR 0028](../../../architecture/0028-item-stock-outlet-locations.md). Requirements: README BR76–BR87. Names below are the design names; `schema.prisma` and `@erp/shared` stay the source after the contract lock.

### Changed columns

| Table | Change |
|---|---|
| `item_stock_balances` | `warehouse_id` nullable; new `outlet_id` nullable, FK `outlets` Restrict |
| `item_stock_movements` | `warehouse_id` nullable; new `outlet_id` nullable, FK `outlets` Restrict |
| `item_stock_condition_documents` | `warehouse_id` nullable; new `outlet_id` nullable, FK `outlets` Restrict |
| `stock_transfers` | `source_warehouse_id` and `destination_warehouse_id` nullable; new `source_outlet_id` and `destination_outlet_id` nullable, FK `outlets` Restrict |

### New CHECKs (hand-written SQL, D13)

| CHECK | Rule | BR |
|---|---|---|
| `item_stock_balances_one_location_check` | `num_nonnulls(warehouse_id, outlet_id) = 1` | BR76 |
| `item_stock_balances_outlet_condition_check` | `outlet_id IS NULL OR (item_type = 'FG' AND stock_condition IN ('GOOD','RETURN'))` | BR76 |
| `item_stock_balances_outlet_reserved_check` | `outlet_id IS NULL OR stock_condition = 'RETURN' OR reserved_qty = 0` | BR78 |
| `item_stock_movements_one_location_check`, `…_outlet_condition_check` | the same two rules on movements | BR76 |
| `item_stock_cd_one_location_check` | `num_nonnulls(warehouse_id, outlet_id) = 1` | BR80 |
| `item_stock_cd_outlet_direction_check` | `outlet_id IS NULL OR (operation = 'RECLASSIFY' AND from_condition = 'GOOD' AND to_condition = 'RETURN') OR (operation = 'REVERSAL' AND from_condition = 'RETURN' AND to_condition = 'GOOD')` | BR80 |
| `stock_transfers_one_source_check`, `…_one_destination_check` | `num_nonnulls(source_warehouse_id, source_outlet_id) = 1`; the same for the destination | BR77, BR78 |
| `stock_transfers_one_outlet_end_check` | `source_outlet_id IS NULL OR destination_outlet_id IS NULL` | BR79 |
| `stock_transfers_outlet_item_check` | `(source_outlet_id IS NULL AND destination_outlet_id IS NULL) OR (stock_domain = 'ITEM' AND entity_type = 'FG')` | BR76 |

The line rule (Kiriman: GOOD only; Retur: RETURN only) needs the header, so the service enforces it (BR77, BR78). The existing `stock_transfers_warehouses_check` (source <> destination) stays; NULL ends pass it.

### Keys and indexes

- Unique `(item_id, outlet_id, stock_condition)` on balances, next to the existing `(item_id, warehouse_id, stock_condition)`. NULLs are distinct, so each key covers one location kind (ADR 0028 D3). The ledger insert keeps "no ON CONFLICT" (Data rules 1).
- Unique `(posting_group_id, item_id, outlet_id, stock_condition)` on movements; indexes `(item_id, outlet_id, stock_condition, created_at, id)` and `(outlet_id, created_at)`.
- Indexes `(outlet_id, created_at)` on condition documents; `(source_outlet_id, created_at)` and `(destination_outlet_id, created_at)` on transfers.

### Grant migration

Roles that hold `outlet:stock:read` get `outlet:item-stock:read` (the S7a pattern, `20261130215634_item_stock_s7a/migration.sql:108-125`). No write key is granted (ADR 0028 D8).

### Delete strategy (A34)

An outlet keeps Restrict FKs from balances, movements, condition documents, and transfers, so Clean Trash cannot remove an outlet with item stock history. Soft delete refuses an outlet with a non-zero balance (on hand or reserved) or a transfer that is not COMPLETED or CANCELLED (409 `OUTLET_ITEM_STOCK_EXISTS`). Outlet Clean Trash skips outlets that have item stock rows, as it skips receipts today (`outlet.service.ts:270-271`).

### Migration (S7f)

One migration: the columns, the FKs, the CHECKs, the unique keys, the indexes, and the grant. Existing rows have `warehouse_id` set and `outlet_id` null, so every new CHECK holds. Grep seeds, `scripts/`, and fixtures for inserts into these four tables before the migration (L137); none sets `outlet_id`.

## S7g: daily sales import per outlet (implemented, [plan](../../../plans/2026-12-06-item-stock-s7g-outlet-sales.md))

Requirements: README BR88–BR96. Unlike S7d, the import is a document in Postgres: the cancel (BR93), the list (BR96), and the rule "one active import per outlet and sales date" (BR92) need durable rows. The preview and the status stay in Redis as S7d (`item-stock-sales-import:{preview,status,latest}:…`, 1 h), with the S7d rule "one live preview per owner".

### New tables

| Model (table) | Purpose | Keys and FKs | Indexes |
|---|---|---|---|
| `ItemStockSalesImport` (`item_stock_sales_imports`) | One posted import of one sales date. `id` = the preview `import_id` (UUID), so a worker retry finds the committed row | `slug` unique, `document_number` unique (`IPO-YYYYMM-NNNNN`; as built: the next number is max + 1 under `pg_advisory_xact_lock` in the execute transaction, because the document sequence enum has no IPO value; the unique key backs it), `cancel_posting_group_id` unique (nullable), `@@unique([cancel_idempotency_scope, cancel_idempotency_key])` | `(sales_date, created_at)`, `(status, sales_date)`, `(created_at)` |
| `ItemStockSalesImportOutlet` (`item_stock_sales_import_outlets`) | One row per outlet of an import, the guard of BR92 | PK `(import_id, outlet_id)`; FK `import_id` Restrict, FK `outlet_id` Restrict; `sales_date` (copy of the header, pinned by the FK `(import_id, sales_date)` → `item_stock_sales_imports(id, sales_date)`) | partial unique `(outlet_id, sales_date) WHERE is_active` (hand-written SQL) |
| `ItemStockSalesImportLine` (`item_stock_sales_import_lines`) | One row per outlet and item of the file, signed `qty` | `id`; unique `(import_id, outlet_id, item_id)`; FK `(import_id, outlet_id)` → import outlets Restrict; FK `(item_id, item_type)` → `items(id, type)` Restrict | `(import_id, outlet_id)`; `(item_id)` |

Header columns: `sales_date` (`Date`), `status` (`ItemStockSalesImportStatus`), `original_filename`, `outlet_count`, `line_count`, `sales_qty`, `customer_return_qty` (`Decimal(18,2)`, ≥ 0), `created_by`, `posted_at` (the posting time, `clock_timestamp()` after the locks), `cancelled_by`, `cancelled_at`, `cancel_reason`, `cancel_request_hash` (S11; as built, CODE review r1 c-F1, L452), `version`, `created_at`, `updated_at`. The header stores totals because the list sorts and shows them; the lines stay the source, and the totals are written once in the same transaction.

### Changed columns

| Table | Change |
|---|---|
| `item_stock_movements` | new `sales_import_id` nullable, FK `item_stock_sales_imports` Restrict; index `(sales_import_id)` |

### New CHECKs (hand-written SQL, D13)

| CHECK | Rule | BR |
|---|---|---|
| `item_stock_sales_imports_status_check` | `(status = 'POSTED' AND num_nulls(cancelled_at, cancelled_by, cancel_reason, cancel_posting_group_id, cancel_idempotency_scope, cancel_idempotency_key, cancel_request_hash) = 7) OR (status = 'CANCELLED' AND num_nonnulls(<the same seven>) = 7)` (DESIGN review r1 F2; seven columns since migration `20261206061657_item_stock_s7g_cancel_request_hash`, CODE review r1 c-F1) | BR93 |
| `item_stock_sales_import_lines_qty_check` | `qty <> 0 AND qty = trunc(qty) AND item_type = 'FG'` | BR89, BR90 |
| `item_stock_movements_one_document_check` (changed) | adds `sales_import_id`: `num_nonnulls(condition_document_id, stock_transfer_id, stock_opname_id, outlet_return_id, disposal_id, sales_import_id) <= 1` (present text: `20261205100100_item_stock_s7e_documents/migration.sql:250`) | BR90 |
| `item_stock_movements_sales_import_check` | `sales_import_id IS NULL OR (outlet_id IS NOT NULL AND stock_condition IN ('GOOD','RETURN'))` | BR90 |

The cancel transaction sets `is_active = false` on every outlet row of the import (flow.md → S7g Cancel); no CHECK can read the header status, so the service owns that rule and a test covers it.

### Delete strategy

Posted imports are never deleted or edited; a cancel changes the status (D11, S13). All FKs are Restrict: an outlet or an item with import rows stays in Trash and Clean Trash skips it (data.md → S7f Delete strategy; the outlet Clean Trash check adds `item_stock_sales_import_outlets`).

### Migration (S7g)

As built: two migrations, `20261206041310_item_stock_s7g_sales_import` (the contract lock) and `20261206061657_item_stock_s7g_cancel_request_hash` (the column and the seven-column status CHECK, after CODE review r1). Each had stray `DROP INDEX` lines from `prisma migrate diff` removed (L014). Planned text: one migration: the enum, three tables, the movement column, the CHECKs, the partial unique index, and the changed one-document CHECK (drop and add, L261; present text at `20261205100100_item_stock_s7e_documents/migration.sql:250`). No backfill: no row exists. Grep seeds, `scripts/`, and fixtures for `item_stock_movements` inserts (L137).
