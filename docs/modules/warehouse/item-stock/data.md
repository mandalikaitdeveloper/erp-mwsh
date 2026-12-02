# Item stock — Data

Status: designed (ARC, 2026-11-30) for S7a, S7b, and S7d. S7c is out. S7a is implemented: the migration `20261130215634_item_stock_s7a` creates `item_stock_balances` and `item_stock_movements`. The document and attachment tables, `condition_document_id`, and the enum values `IRJ` and `IRR` belong to S7b and stay planned.

Changed on 2026-12-02 for S7d on the live model (ARC, branch `feature/item-stock-opening-import`): the section "Import state (S7d)" and the import notes in "Columns that are not obvious". S7d adds no table, no column, no index, no constraint, and no migration (the section "Import state" gives the check). The month columns and the month unique keys in this file are the S7a text; [item stock live data.md](../item-stock-live/data.md) is the current design for them.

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
        date period_month
        decimal qty
    }
    ITEM_STOCK_MOVEMENT {
        int id PK
        string item_id FK
        string item_type
        string warehouse_id FK
        string stock_condition
        date period_month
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
        uuid posting_group_id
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
| `ItemStockMovement` (`item_stock_movements`) | One row per posting entry: type, qty, qty before and after, reason, actor (BR4) | FK as the balance, plus `condition_document_id` → `item_stock_condition_documents(id)` Restrict. `@@unique([posting_group_id, item_id, warehouse_id, stock_condition])`. `@@unique([idempotency_scope, idempotency_key])` (a null key repeats) | `@@index([item_id, created_at])`; `@@index([warehouse_id, created_at])`; `@@index([condition_document_id])`; `@@index([created_at])` | implemented (S7a), without `condition_document_id`, its foreign key, and its index: they come with the S7b migration (plan S7a, table split; `schema.prisma` model `ItemStockMovement`) |
| `ItemStockConditionDocument` (`item_stock_condition_documents`) | The FG reject document and its reversal (BR15, BR37) | `slug` unique, `document_number` unique, `posting_group_id` unique, `reversal_of_id` unique (self FK Restrict), `@@unique([idempotency_scope, idempotency_key])`. FK `(item_id, item_type)` → `items(id, type)` Restrict, FK `warehouse_id` Restrict | `@@index([item_id])`; `@@index([warehouse_id, created_at])`; `@@index([status, created_at])`; `@@index([created_at])` | planned (S7b) |
| `ItemStockDocumentAttachment` (`item_stock_document_attachments`) | A file on a reject document (BR37). Never deleted | `slug` unique, `file_key` unique, `@@unique([document_id, idempotency_key])` (`idempotency_key` and `request_hash` are `NOT NULL`). FK `document_id` Restrict | `@@index([document_id, created_at])` | planned (S7b) |

Columns that are not obvious:
- `item_type ItemType` is a copy of `items.type`. It exists only for the composite foreign key. The key
  makes the database refuse an item type that differs from the item (D13). `items.type` never changes
  (item README BR1). The foreign key uses `ON UPDATE RESTRICT`, so a future type change fails loudly.
- `ItemStockMovement.movement_type` reuses `MovementType`. S7a, S7b, and S7d write `IN` and `OUT` only.
  A reversal posts the opposite movement; item stock has no `CORRECTION`.
- `ItemStockMovement.actor` is `VarChar(100)`, the actor email, as `StockMovement.created_by`.
- `ItemStockMovement.idempotency_scope`, `idempotency_key`, `request_hash` are set together or not at all
  (CHECK). A posting with a document header (reject, reversal) leaves them null: its document holds the key.
- `ItemStockConditionDocument` has no `entity_type`, `entity_id`, `location_type`, or `location_id`: the item
  and the Warehouse are foreign keys. It has no `source_type` or `source_id`: S4 adds them when QC writes
  condition documents.
- `ItemStockMovement.idempotency_key` of an import row is `UUIDv5(ITEM_STOCK_IMPORT_KEY_NAMESPACE, import_id + ":" + item_id)`, a canonical lower-case UUID string in the `uuid` column, with `idempotency_scope = ITEM_STOCK_IMPORT`. Changed for S7d on the live model (2026-12-02): every row of one import stores the same `request_hash`, the SHA-256 hex (64 characters, the `VarChar(64)` column) of `["item-stock-import", import_id, item_type, warehouse_id, fingerprint]`. The `fingerprint` binds the content of the preview (the section "Import state" gives the reason, design review r1 F1). The execute of an import as a whole has no stored key (`flow.md` → Import).
- `ItemStockDocumentAttachment.idempotency_key` (`uuid`) and `request_hash` (`VarChar(64)`) come from the upload request; `request_hash` covers the title, the original file name, the MIME type, the size in bytes, and the SHA-256 of the content (`api.md` → Behavior rules).
- `ItemStockDocumentAttachment` has no tombstone, delete, or purge columns: item stock has no attachment
  delete route (BR37). Its S3 key is `item-stock/reject/<document slug>/<attachment slug>.<ext>`.

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `StockCondition` | `StockCondition` in `packages/shared/src/enums.ts` | GOOD, HOLD, REJECT | exists, reused |
| `MovementType` | `MOVEMENT_TYPE` in `enums.ts` | IN, OUT, CORRECTION (item stock writes IN and OUT) | exists, reused |
| `ConditionDocumentStatus` | in `enums.ts` | POSTED, REVERSED | exists, reused |
| `ConditionDocumentOperation` | in `enums.ts` | RECLASSIFY, REVERSAL | exists, reused |
| `ItemType` | `ITEM_TYPE` in `enums.ts` | FG, RM | exists, reused |
| `StockDocumentSequenceType` | not exported to `@erp/shared` (no hit in `enums.ts`) | add `IRJ` (item reject) and `IRR` (item reject reversal) to RJF, RJR, TRF, SO | exists, two values planned (S7b) |

No new enum is exported to the wire. `IRJ` and `IRR` give item reject documents their own monthly
sequence (`IRJ-YYYYMM-NNNNN`), so the numbers never interleave with the old `RJF` and `RJR` (BR21, BR30).
`nextStockDocumentNumber` takes the enum value unchanged. The migration adds the two values with
`ALTER TYPE … ADD VALUE` in its own migration file and uses them only at runtime.
`bun run check:parity` stays green because the enum is not in the shared list; the plan checks this
(Reference check, last row).

## Normalization

One row per new model (`backend-database/references/schema-design.md` §1).

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `ItemStockBalance` (`item_stock_balances`) | `id`; and the key `(item_id, warehouse_id, stock_condition, period_month)` | `qty` depends on the whole key. `item_type` depends on `item_id` alone; it is a stored copy that the composite foreign key pins to `items.type` (reason: the CHECK for FG whole numbers needs the type in the row, and a subquery CHECK is not allowed) | 3NF with one pinned copy |
| `ItemStockMovement` (`item_stock_movements`) | `id`; and the key `(posting_group_id, item_id, warehouse_id, stock_condition)` | `qty_before` and `qty_after` are stored derived values: they are the audit trail of one posting and cannot be rebuilt after a later change. A CHECK ties them to `qty` and `movement_type`. `item_type` as above | 3NF with named derived values |
| `ItemStockConditionDocument` (`item_stock_condition_documents`) | `id`, `slug`, `document_number`, `posting_group_id`, `reversal_of_id` | each column depends on the document. `status` and `version` change on reversal; they are state, not derived. `item_type` as above | BCNF apart from the pinned copy |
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
| `stock_condition_documents` (`schema.prisma:1479-1522`) | kept (structure), changed (keys) | same status, operation, number, reversal, and idempotency columns; item and Warehouse are foreign keys; no source columns before S4 |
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
8. **Reject document shape** (BR15, BR37):
   `item_stock_cd_item_type_check CHECK (item_type = 'FG')` (reject is FG only);
   `item_stock_cd_qty_check CHECK (qty > 0)`;
   `item_stock_cd_conditions_check CHECK (from_condition <> to_condition AND from_condition IN ('GOOD','REJECT') AND to_condition IN ('GOOD','REJECT'))` (an FG item has no HOLD);
   `item_stock_cd_reversal_check CHECK ((operation = 'REVERSAL') = (reversal_of_id IS NOT NULL))`;
   `reversal_of_id` unique: a document is reversed once (AC17). The status change uses the expected `version` (D12).
9. **A Warehouse and an item with stock history cannot be deleted permanently** (BR19, BR48): the Restrict foreign keys of rows 1, 2, 4.
   The service maps the violation to 409 `ITEM_HAS_STOCK` (item) and `WAREHOUSE_HAS_ITEM_STOCK` (Warehouse, message
   "Gudang punya riwayat stok item"). Clean Trash of Warehouses removes a Warehouse with history from its batch first
   (`flow.md` → Clean Trash of Warehouses), so the foreign key is the backstop. Soft delete (Trash) and restore are not
   limited (BR48; SOP decisions row 17).
10. **Warehouse role lock** (BR18): no constraint; the service checks `item_stock_movements` and `item_stock_balances` under the
    Warehouse `FOR UPDATE` lock of the role change (Lock order in `flow.md`).

CHECK names in rows 1–8 follow the repo pattern `<table>_<column>_check`. The migration names the
constraints explicitly, because Prisma does not model CHECKs (L261: the grep result is in `flow.md` → L-rule results).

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
