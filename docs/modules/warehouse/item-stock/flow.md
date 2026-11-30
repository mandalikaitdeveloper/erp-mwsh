# Item stock — Flows

Status: designed (ARC, 2026-11-30) for S7a, S7b, and S7d. S7a is implemented (the ledger, adjust, the reads, the reports, the tab, and the guards). The S7b and S7d flows (reject, reverse, attachments, import) stay planned. S7c is out (Notes for S7c).

Item stock has its own ledger code and tables (BR21). This file holds the status lifecycle, the item ledger
and its lock order, the main flows, the import job, the changes to old code, the rollout order, and the
L-rule results of the design.

## Status lifecycle

Only the condition document of the FG reject has a status (BR15, BR37). A balance and a movement have none.

```mermaid
stateDiagram-v2
    [*] --> POSTED: reject (warehouse:item-stock:fg:reject)
    POSTED --> REVERSED: reverse (warehouse:item-stock:fg:reverse-reject)
    REVERSED --> [*]
    note right of POSTED
        A reversal is a new document with operation REVERSAL.
        It is created as POSTED and cannot be reversed.
    end note
```

| Transition | Who | Guard | Side effects | Status |
|---|---|---|---|---|
| (new) → POSTED, operation RECLASSIFY | holder of `warehouse:item-stock:fg:reject` | live FG item; live Warehouse, not QC, not in transit; `occurred_on` not after today; GOOD at the Warehouse covers `qty` in the month and every later month | document number `IRJ`; one document row; two movements (GOOD out, REJECT in) with one `posting_group_id`; activity log | planned (S7b) |
| POSTED → REVERSED | holder of `warehouse:item-stock:fg:reverse-reject` | `expected_version` equals the document; the document is RECLASSIFY and not yet reversed; REJECT covers `qty` | document number `IRR`; reversal document (`reversal_of_id` = original); original `status = REVERSED`, `version + 1`, in the same transaction; two movements back; activity log | planned (S7b) |

The import state has its own small lifecycle in Redis: `QUEUED → RUNNING → DONE`, or `FAILED` after the last retry.
A repeated execute of one `import_id` never changes `DONE`.

## Item ledger

`apps/api/src/lib/item-stock-ledger.ts` is a new file. `lib/` never imports `src/modules/` (A08), and S7c transfer and
opname call the ledger, so it cannot sit in one feature. The old `lib/stock-ledger.ts` does not change (BR30). The
new file repeats its algorithm, because the old file has no item parameter and a shared layer would touch every old
writer (README → Recommendation).  The old code selects its table from a constant map; the new code has one table pair.

| Function | What it does |
|---|---|
| `lockItemStockWarehouse(tx, warehouseId)` | `SELECT stock_role, deleted_at FROM warehouses WHERE id = $1 FOR SHARE`. Returns the committed row, or null. The caller refuses a null, a trashed, a non-STANDARD, or a system Warehouse (L354: `deleted_at` is read after the lock) |
| `lockItemStockItems(tx, ids)` | one statement `SELECT id, type, deleted_at FROM items WHERE id = ANY($1) ORDER BY id FOR UPDATE`. Returns the committed rows. The caller answers 404 `STOCK_ITEM_NOT_FOUND` for a missing, trashed, or other-type item (L354) |
| `postItemStockEntries(tx, entries, options)` | the single write path (BR4). An entry is `{ item_id, item_type, warehouse_id, stock_condition, period_month, delta }`. Options: `posting_group_id`, `actor`, `reason`, `condition_document_id?`, and a key per entry or a scope with a key per entry |
| `readItemStockBalances(client, keys, period_month)` | the exact-month read for a batch of item and Warehouse keys (BR7, BR20). One query per call (D09) |
| `assertItemStockCovers(client, entries)` | the read-only pre-check of the service before it burns a document number. It is not a guard: the ledger re-checks under the locks |

`postItemStockEntries` runs inside the caller's transaction, after the caller took the locks of the Lock order below. It
never takes the Warehouse or item lock itself (the old ledger has the same contract). Steps, per batch of entries (set-based, no query in a loop, D09):

1. Normalize each delta: not zero, FG whole numbers, RM two decimals, within the column range (BR3,
   `STOCK_QTY_INVALID`, `STOCK_QTY_OUT_OF_RANGE`).
2. Replay by key: select the movements whose `(idempotency_scope, idempotency_key)` match an entry. A match with the same
   `request_hash` is a replay and the entry returns the stored movement. A match with another hash is
   `IDEMPOTENCY_CONFLICT` (BR9, S11). The replay runs before the live-target check, so a retry still gets its stored
   result after an item or a Warehouse went to Trash (`lib/item-stock-ledger.ts` `postItemStockEntries`, `assertLiveTargets` runs only for entries without a replay).
3. Read every balance row of the keys at or after the posting month, `FOR UPDATE`, ordered by
   `item_id, warehouse_id, stock_condition, period_month`.
4. Per key: if the posting month has a row, apply the delta to it and to every later row. If it has none, open it at the
   balance of the latest earlier row (0 when none), add the delta, and apply the delta to every later row (BR6, AC7).
5. Refuse when any affected month would fall below 0: `STOCK_INSUFFICIENT` (BR5, AC5). The CHECK is the backstop.
6. Insert the missing rows, update the others, and insert one movement per entry with `qty_before` and `qty_after` of the
   posting month (BR4), the reason, the actor, the posting group, and the key (BR9). A unique violation here means a
   parallel identical request won: the service maps it as in `reject.service.ts` `resolveConcurrent`.

A read never writes. Every read uses the rows of its exact month; a month without a row reads 0 with the last balance
(BR7). No job writes month rows in S7a, S7b, or S7d (L238 below).

## Lock order

Every item stock writer takes the locks in this order (L346). A step that does not apply is skipped.

| Level | Lock | Held by |
|---|---|---|
| 0 | Redis lock `item-stock-import:lock:<type>:<warehouse_id>` | the import execute and its worker only. It is outside the database |
| 1 | the condition document row `FOR UPDATE` | reverse only (document first, as the old reversal) |
| 2 | the Warehouse row `FOR SHARE` | adjust, reject, reverse, import chunk. `FOR UPDATE` and `FOR NO KEY UPDATE` writers of a Warehouse wait for it |
| 3 | the `items` rows `FOR UPDATE`, one sorted statement | adjust, reject, reverse (one item), import chunk (up to 500 items) |
| 4 | the balance rows `FOR UPDATE` in key order | `postItemStockEntries` |

Foreign keys: an insert into `item_stock_*` takes `FOR KEY SHARE` on the item and Warehouse rows. The posting already
holds a stronger lock on both, so this adds no wait. The order of the balance rows is the same for every writer, so
two postings on the same item never cross.

**Writers of the shared tables (L346).** The table lists every existing writer of `items` and `warehouses` that the
new lock order meets. Paths are in this worktree.

| Table | Writer | Lock it takes | Meets item stock |
|---|---|---|---|
| `items` | edit (`item/shared/item.shared.ts:318`), plan-purchase (`item-plan-purchase.shared.ts:46`), status (`item-status.shared.ts:30`), Others (`item-others.shared.ts:29`), Trash and Restore (`item-trash.shared.ts:104`), item import (`item/import/bulk/bulk.upsert.ts:109`), retention (`item-retention.service.ts:30`) | `items` rows `FOR UPDATE`, never a Warehouse lock afterwards | They serialize with a posting on the `items` row. A posting that waits re-reads `deleted_at` after the lock (L354). No cycle: no item writer waits for a Warehouse lock |
| `items` | issuance save and import (`issuance.service.ts:362-366`, `bulk.upsert.ts:56-91`) | `items` `FOR SHARE`, then issuance rows | waits for a posting, and a posting waits for it. Neither takes a Warehouse lock after the item lock |
| `items` | permanent delete (`item-trash.shared.ts` `deleteTrashedItem`) and retention delete | the Trash row `FOR UPDATE`, then a read of the reasons, then the `DELETE` | the reasons (issuance, stock, recipe, component) are read under the Trash row lock and refuse the delete: 409 `ITEM_HAS_STOCK` comes from that read (BR19, AB6). The Restrict FK stays as the backstop and answers the generic 409 `CONFLICT`. The retention query skips such an item first |
| `warehouses` | update and role change (`warehouse.service.ts:521`), soft delete (`:581`), Clean Trash (`:635`), tolerance (`stock-opname/tolerance/tolerance.service.ts:18`) | `FOR UPDATE` | waits for a posting (`FOR SHARE`). The role change reads item stock history after its lock (BR18). Clean Trash reads it after its lock (BR48). Soft delete and restore do not read stock (unchanged, BR48) |
| `warehouses` | restore (`warehouse.service.ts:613`) | a plain `UPDATE` of the row, no explicit lock | waits for a `FOR UPDATE` of Clean Trash. After Clean Trash commits the row may be gone (404); if the restore commits first, Clean Trash no longer finds the row in Trash (AB20) |
| `warehouses` | outlet supply (`outlet-supply.service.ts:60`), transfer (`transfer.service.ts:399`), old stock ledger (`lib/stock-ledger.ts:65`) | `FOR SHARE` | compatible with a posting. They never lock `items` |
| `warehouses` | opname count (`count.service.ts:19`), carry (`carry.service.ts:54`) | `FOR NO KEY UPDATE` on the Warehouse; `FOR UPDATE` on the old item parents | S7c decides the order when it moves them to `items` (Notes for S7c) |
| `item_stock_*` | none outside item stock | - | the test reset (`src/test/setup.ts`) deletes them before `items` and `warehouses` |

No cycle exists: item stock waits for the Warehouse lock first and the `items` lock second. Every other writer holds
at most one of the two tables, or the item lock without a Warehouse lock.

**Checks before a side effect (L233).** Each check below runs under the lock named in its row, so no row changes between
the check and the write.

| Check | Lock |
|---|---|
| the Warehouse is live, STANDARD, not QC, not in transit | Warehouse `FOR SHARE`, then read the committed row |
| the item is live and has the type of the route | `items` row `FOR UPDATE`, then read `deleted_at` and `type` |
| the balance covers an OUT or a reject | balance rows `FOR UPDATE` |
| the month is the current month or one of the 6 before (BR14) | none needed: it depends on the request and the clock only |
| the document is reversible and the version matches | the document row `FOR UPDATE` (level 1), then `UPDATE … WHERE version = $expected AND status = 'POSTED'` (D12) |
| the item has no balance or movement at the Warehouse (BR43) | Warehouse `FOR SHARE` and the items `FOR UPDATE`; the query reads `item_stock_balances` and `item_stock_movements` after both locks |
| the role of a Warehouse can change (BR18) | Warehouse `FOR UPDATE` of the role change, then the stock history query |
| a trashed Warehouse has item stock history (BR48) | the trashed Warehouse rows `FOR UPDATE` in one sorted statement (existing), then one query on `item_stock_balances` and `item_stock_movements`; a posting needs `FOR SHARE` on the row and refuses a trashed Warehouse, so no history appears after the check; the Restrict FK is the backstop |
| the attachment: no lock, because the upload writes S3 first | cleanup: the service deletes the S3 object when the row insert fails. The plan adds a test that fails the insert |
| import preview checks (SKU, quantity, BR43) | none. The preview is advice. The worker repeats every check under the locks (AB17) |

## Main flows

### Adjust (S7a)

```mermaid
sequenceDiagram
    actor U as User
    participant W as apps/web
    participant A as apps/api
    participant D as Postgres
    U->>W: Simpan (Adjust panel)
    W->>A: POST /api/app/warehouse/item-stock/{T}/adjust
    A->>A: requirePerm write, rate limit, validate body
    A->>D: replay lookup by (scope, key, request hash with item_type)
    A->>D: BEGIN; Warehouse FOR SHARE; items FOR UPDATE
    A->>D: replay lookup again (a held lock may have let an identical request commit), then the Warehouse and item state checks
    A->>D: postItemStockEntries (balances FOR UPDATE, rows, one movement)
    D-->>A: COMMIT
    A->>A: logActivity
    A-->>W: 201 movement, replayed false
```

### Reject and reverse (S7b)

```mermaid
sequenceDiagram
    actor U as User
    participant W as apps/web
    participant A as apps/api
    participant D as Postgres
    participant S as S3
    U->>W: Simpan (Reject panel)
    W->>A: POST /fg/reject
    A->>D: replay lookup on the document key; read-only pre-check (item, Warehouse, balance)
    A->>D: allocate IRJ number (own statement)
    A->>D: BEGIN; Warehouse FOR SHARE; items FOR UPDATE; document row; two movements; COMMIT
    A-->>W: 201 document
    U->>W: add a file (optional)
    W->>A: POST /fg/reject/:slug/attachments
    A->>S: put object
    A->>D: insert the attachment row (on failure: delete the object)
    U->>W: Balik Dokumen (reason, confirm)
    W->>A: POST /fg/reject/:slug/reverse
    A->>D: BEGIN; document FOR UPDATE; Warehouse FOR SHARE; items FOR UPDATE; version check; reversal document and movements; original REVERSED; COMMIT
```

### Import "Saldo Awal" (S7d)

```mermaid
sequenceDiagram
    actor U as User
    participant W as apps/web
    participant A as apps/api
    participant R as Redis
    participant Q as worker (BullMQ)
    participant D as Postgres
    U->>W: pick Gudang, upload the CSV
    W->>A: POST /{T}/import/preview (multipart)
    A->>A: write key, rate limit, body limit 5 MiB, parse, header SKU,QTY, at most 10,000 rows
    A->>D: one query for the SKUs; one query for BR43 (balances and movements by item id)
    A->>R: save preview (owner, 1 h), period_month fixed
    A-->>W: preview with row results
    U->>W: Jalankan Import
    W->>A: POST /{T}/import/execute { import_id }
    A->>R: SET NX status (first execute) ; SET NX lock <type>:<warehouse_id>
    A->>Q: add job (jobId = import_id, 3 attempts, exponential backoff)
    A-->>W: 202
    loop chunks of 500 valid rows
        Q->>D: BEGIN; Warehouse FOR SHARE; items FOR UPDATE; BR43 query; replay by key
        Q->>D: postItemStockEntries (IN, GOOD, "Saldo awal", key per row); COMMIT
        Q->>R: update status counts; renew the lock
    end
    Q->>R: state DONE; release the lock in finally
    W->>A: GET /{T}/import/status/:import_id (polling)
```

## Import (S7d)

Contract: `packages/shared/src/warehouse/item-stock/import/import.schema.ts`. Its constants: `ITEM_STOCK_IMPORT_MAX_BYTES`
(5 MiB), `ITEM_STOCK_IMPORT_MAX_ROWS` (10,000), `ITEM_STOCK_IMPORT_HEADERS` (`SKU`, `QTY`), and the chunk size 500 in the
service. The quantity schema has no `z.coerce` (H02): the row parser reads text and converts with the type rule (BR3).
Backend: `apps/api/src/modules/application/warehouse/item-stock/import/import.{schema,service,controller,route}.ts`
and `queue/item-stock-import.{queue,worker}.ts`.

| Step | Rule |
|---|---|
| Preview | Resolve the Warehouse by `location_slug`: live, STANDARD, not QC, not in transit (BR45). Parse with `ParseCSV`. Reject a header other than `SKU,QTY`. One query resolves every SKU of the file (`sku = ANY(...)`, any type, trashed included, so each row gets its own reason). A row is an error when the SKU is unknown, has the other type, is in Trash, repeats in the file, has a bad QTY (BR3, BR42), or the item has any balance row or movement at the Warehouse (BR43; one query for all rows: `SELECT item_id FROM item_stock_balances WHERE warehouse_id = $1 AND item_id = ANY($2) UNION SELECT item_id FROM item_stock_movements WHERE …`, D09). An empty QTY is skipped. A formula-looking SKU never matches an item (item BR4). The preview stores `period_month` = the current Asia/Jakarta month (BR44) |
| Execute | Read the preview (owner only, 404 otherwise). Create the status with `SET NX` (S11): a repeat finds it and returns it. Take the Redis lock of the Warehouse and type with the `import_id` as value and a 15 minute TTL: another `import_id` holding it answers 409 `IMPORT_IN_PROGRESS`. Add the job. If the add fails, release the lock and delete the status, then answer 5xx. Write the activity log |
| Worker | Take the job. If the lock value is not this `import_id`, fail the job without posting. Process the valid rows in chunks of 500 (D09: one lock statement, one BR43 query, and one ledger call per chunk). Inside the chunk transaction: lock the Warehouse `FOR SHARE` and re-read it (a trashed or changed Warehouse fails the remaining rows with the reason "Gudang tidak dapat dipakai"); lock the items `FOR UPDATE` in one sorted statement and re-read `deleted_at` (a trashed item becomes a failed row); run the BR43 query again (a hit becomes a skipped row, AC69); look up the keys of the chunk (a hit is a row already posted by an earlier attempt and counts as posted); post the rest as IN of GOOD with the reason "Saldo awal" and the key of each row. After the commit, write the counts to the status and renew the lock. At the end write `DONE`. `finally` releases the lock if the value is still this `import_id` (compare and delete in one Lua call) |
| Idempotency (BR44, S11, AB17) | Two levels. (1) The execute of one import is idempotent by `import_id`: the Redis status `SET NX` and the BullMQ `jobId`; nothing is stored in the movement table for it. (2) Each row movement stores `idempotency_scope = ITEM_STOCK_IMPORT`, `idempotency_key = UUIDv5(ITEM_STOCK_IMPORT_KEY_NAMESPACE, import_id + ":" + item_id)` (RFC 4122, SHA-1, a canonical lower-case UUID in the `uuid` column), and the `request_hash` of `(item_id, qty)`. `ITEM_STOCK_IMPORT_KEY_NAMESPACE` is a fixed UUID literal in the import service file (not on the wire); the plan sets it once and a test pins its value. `posting_group_id` is the `import_id`; the unique key `(posting_group_id, item_id, warehouse_id, stock_condition)` is the second guard. A chunk is one transaction, so a retry finds a whole chunk or none of it |
| Failure | BullMQ retries 3 times with exponential backoff. A retry starts at the first chunk and skips posted rows by their keys. After the last attempt the `failed` handler writes `FAILED` and releases the lock. Chunks that committed stay posted (each is a valid stock posting) |
| Result | `posted`, `skipped`, `failed` counts and the rows that did not post, with reasons (BR46). The Redis status lives 1 hour. The posted rows are the movements with the `import_id` as `posting_group_id` (J10 note in `data.md`) |

## Clean Trash of Warehouses (BR48)

`DELETE /api/app/warehouse/clean` keeps its keys (`warehouse:read`, `warehouse:delete`, all-Warehouse access). The Warehouse
module has no per-row permanent delete: `DELETE /:slug` is the soft delete. The steps run in one transaction:

1. Lock every trashed Warehouse, except the system "Dalam Perjalanan" row, `FOR UPDATE` in one sorted statement (existing).
   None found: 400 "Tidak ada gudang di trash" (existing, AC79).
2. One query finds the protected ids: `SELECT warehouse_id FROM item_stock_balances WHERE warehouse_id = ANY($1) UNION SELECT warehouse_id FROM item_stock_movements WHERE warehouse_id = ANY($1)` (D09). The union covers a month row with no movement (S7c carry).
3. The batch is the locked ids without the protected ids. The existing reference checks (outlet supply, supply network, QC documents, transfers) run on the batch only, so a protected Warehouse never makes them fail (AC82).
4. Delete the batch (skip the statement when it is empty). Answer 200 `{ deleted, skipped }` with `skipped` = the number of protected ids (AC78, AC79).
5. A foreign key error whose constraint belongs to `item_stock_balances`, `item_stock_movements`, or `item_stock_condition_documents` rolls the transaction back and answers 409 `WAREHOUSE_HAS_ITEM_STOCK` "Gudang punya riwayat stok item" (AC81). Any other foreign key error keeps the existing 409 `WAREHOUSE_REFERENCED`.

Why step 2 is complete: a posting takes `FOR SHARE` on the Warehouse and refuses a trashed one after the lock (L354), so no
history is added to a trashed Warehouse. A restore waits for the `FOR UPDATE` of step 1. The activity log writes `deleted` and `skipped`
(existing log line plus the count).

## Jobs and cross-module calls

| Name | Queue (`src/config/queue.ts`) | Trigger | Lock / idempotency key | Retry | Status |
|---|---|---|---|---|---|
| `item-stock-import` | `QUEUES.ITEM_STOCK_IMPORT` = `${prefix}item-stock-import` | execute of a preview (S7d) | `jobId = import_id` (J03); Redis `SET NX` lock per type and Warehouse; movement key per row | 3 attempts, exponential backoff | planned |

The worker registers in `src/worker.ts` with `attachWorkerLogging(QUEUES.ITEM_STOCK_IMPORT, createItemStockImportWorker())`,
concurrency 1. The payload holds `import_id`, `type`, and the owner email (J04). No other job exists: S7a, S7b, and S7d
add no carry job and no repeatable job (L238).

### Changes to old code (the plan lists each as a task)

| File | Change | Why |
|---|---|---|
| `warehouse/warehouse.service.ts` `assertStockRoleChangeable` (`:84-100`) | also look for a row of `item_stock_movements` and `item_stock_balances` at the Warehouse | BR18 |
| `warehouse/warehouse.service.ts` `clean` (`:625-690`) and `warehouse.controller.ts` (the clean handler) | remove the Warehouses with item stock history from the batch after the Warehouse lock, return `{ deleted, skipped }`, and map a foreign key error on `item_stock_*` to 409 `WAREHOUSE_HAS_ITEM_STOCK` (Clean Trash of Warehouses below) | BR48; Restrict FK; the old tables had no such guard |
| `packages/shared/src/warehouse/warehouse.schema.ts` and `apps/web/src/features/warehouse/` (`use.warehouse.ts`, `warehouse.service.ts`, `components/index.tsx`) | add `ResponseCleanWarehouseSchema` (`deleted`, `skipped`); the toast and the confirmation text change (`ui.md`) | BR48, AC83; the response had no shared schema |
| `warehouse/warehouse.service.ts` `RESERVED_WAREHOUSE_SLUGS` (`:186`) | add `item-stock` | the new static segment |
| `warehouse/warehouse.route.ts` | mount `/item-stock` before the `/:slug` routes and `createItemStockTabRoute()` beside `createStockRoute()` | new routes |
| `item/shared/item-trash.shared.ts` (`deleteTrashedItem`, `cleanItemTrashIn`) | the delete reads the reasons (issuance, stock, recipe, component) under the Trash row lock before it deletes. `ITEM_HAS_STOCK` comes from that read, not from a Restrict violation; the Restrict FK stays as the backstop (generic 409 `CONFLICT`). Clean Trash reads the same four reasons for the whole batch and counts an item with stock history as skipped (AC21). Implemented in S7a (T14) | BR19 |
| `item/retention/item-retention.service.ts` (`:27`) | add `AND NOT EXISTS (item_stock_balances …) AND NOT EXISTS (item_stock_movements …)` to the candidate query | BR19 |
| `item/shared/item-report.shared.ts` `escapeCell` and the CSV serializer of `issuance-report.shared.ts:326` | move to `lib/table-report.ts`; item and item stock both import them | the pattern appears a second time (AGENTS.md → Coding guidelines 3) |
| `packages/shared/src/rbac/permissions.ts`, `permission-levels.ts`, `permission-dependencies.ts` | six keys, levels (read view, write manage, reject and reverse-reject full), dependencies (A3) | A3 |
| `apps/web/src/features/rbac/permission/permission-scopes.ts` | one scope "Gudang — Stok Item" with the prefix `warehouse:item-stock:` before the catch-all `warehouse` scope (`:73`) | L202 below |
| `apps/web/src/components/layout/sidebar.config.ts` (`:681-683`) | two entries in the group "Gudang" with the keys `…:fg:read` and `…:rm:read`; add `item-stock` to the active-menu exclusion of "Daftar Gudang" | BR33 |
| `apps/api/src/test/setup.ts` (`:137`, `:151`) | delete item stock rows before `items` and `warehouses` (attachments, movements with a document, reversals, documents, movements, balances) | L290 |
| a new migration | tables, CHECKs, foreign keys, the two enum values, the six keys granted to roles | `data.md` |

The grant migration reads `roles.permissions` (a text array) and appends each new key to every role that holds the
matching old key, with `array_append … WHERE 'inventory:fg-stock:read' = ANY(permissions) AND NOT '<new>' = ANY(permissions)`,
as `20261127120000_item_module/migration.sql:117-133` did for the item keys. `fg:reject` and `fg:reverse-reject` follow
`inventory:fg-stock:reject` and `inventory:fg-stock:reverse-reject`. The old keys stay.

## Rollout and dependencies

1. **Order of slices.** S7a first. S7b and S7d need S7a and run in separate worktrees (README → Slices). S7c is later.
2. **Dependency on `feature/item-ui-revisions`.** S7a uses the filter dialog, `ListReportToolbar`, and the quantity side
   panel of that branch. They are not on `staging` today. The plan for S7a waits for the merge of that branch into
   `staging`, or it builds its own screens on the existing components and replaces them later. `feature-plan` records the
   choice at the start bundle. The backend tasks do not depend on it and may start first.
3. **Migration.** One migration file per slice: S7a (balances, movements, CHECKs, keys), S7b (documents, attachments, the two
   enum values), S7d (none). It adds tables and rows only. It changes no old table and no old row, and it deletes nothing, so
   it needs no production rehearsal beyond the clone check (memory rule: production data is never reset).
4. **Production.** Item stock is empty on release (BR38, BR22). No script fills it. Production stock enters through the
   import (S7d) or adjust, by the user.
5. **Scripts and fixtures (L137).** The plan adds `item_stock_*` to no seed. `scripts/benchmark/fixtures.ts`
   (`FIXTURE_TABLES`, `TRUNCATE … CASCADE`) does not list them, and no seed or script writes them, so the new CHECKs have no existing writer.

## Notes for S7c, S4, S3b, and the S1 docs

- S7c: transfer and opname lock Warehouses in sorted id order, then `items` (level 2 then 3 of this order). In-transit stock
  needs a writer for the month row of "Dalam Perjalanan" in each new month (the carry job, ADR 0009 decision 6); L238 asks
  for it in the S7c design. The opname freeze (BR8) adds one check in `postItemStockEntries`; no S7a, S7b, or S7d code
  raises `STOCK_WAREHOUSE_FROZEN`. `CORRECTION` movements and the transfer lines need their own migration.
- S4: QC writes HOLD to item stock through `postItemStockEntries`. `ItemStockConditionDocument` gets `source_type` and `source_id` then.
- S3b: RM Recommendation reads `readItemStockBalances` (exact month).
- The S1 docs (item README BR3, T6, A6; `slices-todo.md`; the purchase and issuance READMEs) still name the SKU as the
  mapping key. This job does not change them (README → Open items). The plan owner decides.

## L-rule results

| Rule | Check | Result |
|---|---|---|
| L137 | grep `item_stock` and `ItemStock` in `apps`, `packages`, `scripts`, `docs` | Only `docs/modules/item/slices-todo.md` and `impact-map-v2.md` (planning text). No seed, script, or fixture writes the new tables. The one fixture file that truncates (`scripts/benchmark/fixtures.ts:323`) lists four old tables |
| L261 | grep the migrations for CHECKs on the columns the design touches | `items`: `items_type_fields_check`, `items_min_stock_check`, `items_plan_purchase_fg_check`; none constrains `id` or `type` in a way that blocks `@@unique([id, type])`. `warehouses`: `warehouses_qc_incoming_type_check`, `warehouses_opname_tolerance_pct_check`, `warehouses_in_transit_type_check`; none ties a stock row to a Warehouse type, and the design adds none (BR27). `item_issuances` has `item_issuances_fg_whole_qty_check`: the new CHECK copies its form |
| L290 | grep test and script deletes of `items` and `warehouses` | `src/test/setup.ts:137` deletes `items` and `:151` deletes `warehouses`; per-file `warehouse.deleteMany` calls exist in forecast and rbac tests. The new Restrict FKs fail them when a row exists. Plan task: add the item stock deletes to `setup.ts` before `items` and `warehouses`. The per-file tests do not write item stock, so they stay. Raw `DELETE FROM warehouses` at `scripts/benchmark/fixtures.ts:336` removes `bench-loc-%` rows that have no item stock |
| L202 | the design adds keys, not data; the key parsers and helpers meet them | `isValidPermissionKey` compares with the registry, so the 4-segment keys pass. `SCOPED_KEY_BASES` is `warehouse:read` only, so `parseScopedKey` returns null for the new keys. `STATIC_WAREHOUSE_KEYS` in `warehouse-access.ts` is an explicit list, so the new keys are not "Warehouse access" keys and the Role editor never removes them. The Role editor scope list has a catch-all scope `warehouse` with `kind: "warehouse"` that builds keys from Cakupan and Level: without a new scope the six keys would fall into it. The design adds the scope "Gudang — Stok Item" with the prefix `warehouse:item-stock:` above it (table above) |
| L238 | name what writes a month row of each new location | The design adds no location type. A location is an existing STANDARD Warehouse. The only writer of a month row is the posting that opens that month (BR6), together with its movement. No job writes month rows in S7a, S7b, or S7d. A Warehouse without a posting in a month reads 0 with "Belum SO bulan ini" (BR7). The in-transit location and its carry job are S7c |
| L346 | list each existing writer's locks, FK locks included | the Lock order tables above |
| L223 | each new invariant has a named database constraint; a flag column scopes it for old rows | `data.md` → Data rules 1–8. The tables are new, so no old row and no flag column exist |
| L224 | grep each permission key and status name in the folder | run on the folder after the last edit: the keys `warehouse:item-stock:{fg,rm}:{read,write}`, `warehouse:item-stock:fg:{reject,reverse-reject}`, and the statuses POSTED, REVERSED, QUEUED, RUNNING, DONE, FAILED agree in `README.md`, `ui.md`, `api.md`, `data.md`, and `flow.md` (see the self-review in README → ARC design) |
| L226 | read each cited rule row and cover each clause | S11 (key, scope, hash, unique, same transaction, replay, 409 `IDEMPOTENCY_CONFLICT`): Adjust, Reject, Reverse, and Import rows in `api.md` → Behavior rules. D09: batched queries per chunk. D12: conditional `UPDATE` with `version` and `status`. D14: Lock order. J03: `jobId = import_id`. J04: ids and the email only. J10: `data.md` → Import state. S15 and S18: rate limits and report cap in `api.md`. A08: `lib/item-stock-ledger.ts` imports no module |
| L233 | state the lock of each check | the table "Checks before a side effect" above |
| L267 | a content fingerprint for a sign-off screen | Not used. No screen of this module signs off on a view: a report exports the rows of the current query, and the import preview is bound to an `import_id` that the owner confirms. No stale-content check exists to fingerprint |
