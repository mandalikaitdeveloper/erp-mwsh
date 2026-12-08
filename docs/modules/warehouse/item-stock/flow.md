# Item stock — Flows

Changed on 2026-12-08 for the stock module refactor (ARC; plan [2026-12-08-stock-module-refactor](../../../plans/2026-12-08-stock-module-refactor.md); status `planned`): the code paths and URLs in this file move from `item-stock` to `stock` (`apps/api/src/modules/application/warehouse/stock/`, `packages/shared/src/warehouse/stock/`, `apps/web/src/features/warehouse/stock/`, `/api/app/warehouse/stock/...`). No flow, lock order, or ledger rule changes. The helpers under `item/shared/` that this file cites move to `item/item-<topic>.service.ts` and `inventory/shared/` to `inventory/{fg,rm}/` ([item README](../../item/README.md) → "Code paths after the SOP architecture refactor"). Read the old path text of this file as history. The two document helpers of the module move to the module root: `stock-document-attachment.service.ts` and `stock-document-date.utils.ts`. The file `lib/item-stock-ledger.ts` and the table names do not change.

Status: designed (ARC, 2026-11-30) for S7a, S7b, and S7d. S7a is implemented (the ledger, adjust, the reads, the reports, the tab, and the guards). The S7d flow (import) is implemented on branch `feature/item-stock-opening-import` (records written 2026-12-02, status `qa`). The S7b flows (reject, reverse, attachments) are implemented on branch `feature/item-stock-fg-reject` (records written 2026-12-02, status `qa`; QA pending; plan [S7b](../../../plans/2026-12-02-item-stock-fg-reject.md)). S7c is out (Notes for S7c).

Changed on 2026-12-02 for S7d by [ADR 0024](../../../architecture/0024-csv-import-excel-sheets.md) (Accepted; merged into main in #672, into staging by the back-merge of #672) (ARC, user decision of the same day): the sequence "Import "Saldo Awal" (S7d)" (the upload gate and the decode), "Import (S7d)" → Delimiter and QTY text, and the new section "CSV rules of ADR 0024". Only the S7d import uses the rules in this branch.

Changed on 2026-12-02 for S7d on the live model (ARC, branch `feature/item-stock-opening-import`): the sequence "Import "Saldo Awal" (S7d)", the section "Import (S7d)" (posting time, no month, the retry order, the lock, the queue, the delimiter, the QTY text, the request hash), the import rows of "Lock order" and "Checks before a side effect", the job row, and the L-rule results of the import. The ledger, the month text of the other flows, and the old-code changes keep the S7a text; [item stock live flow.md](../item-stock-live/flow.md) is the current design for the ledger and its lock order, and the import runs on it.

Changed on 2026-12-02 for S7b on the live model (ARC, `feature-design` step 6 part B; branch `feature/item-stock-fg-reject`): the status lifecycle rows, the ledger row for `postItemStockEntries`, the lock order and the checks of the reject routes, the section "Reject and reverse (S7b)" (checks in order, the document number, the attachment flow, the reversal on a Trash Warehouse or item), the changes to old code, the rollout, and the L-rule results of S7b. Each changed row says "changed for S7b on the live model (2026-12-02)". The ledger steps (month rows) and the month text of the other flows keep the S7a text; [item stock live flow.md](../item-stock-live/flow.md) is the current design for the ledger and its lock order, and S7b runs on it. No S7b step takes a month or a time from the request (README BR15, ADR 0023 decision 3).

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
| (new) → POSTED, operation RECLASSIFY | holder of `warehouse:item-stock:fg:reject` | live FG item; live STANDARD Warehouse (not QC, not "Dalam Perjalanan", not in Trash, A26); `occurred_on` not after today and not older than the first day of the month six months before the current month, in Asia/Jakarta (AC98); the live GOOD balance at the Warehouse covers `qty` | document number `IRJ`; one document row; two movements (GOOD out, REJECT in) with one posting group, the document id, at the posting time; activity log. Changed for S7b on the live model (2026-12-02) | planned (S7b) |
| POSTED → REVERSED | holder of `warehouse:item-stock:fg:reverse-reject` | `expected_version` equals the document; the document is RECLASSIFY and not yet reversed; the live REJECT balance covers `qty`; the Warehouse and the item are not in Trash (AC96) | document number `IRR`; reversal document (`reversal_of_id` = original, document date = the Jakarta date of the posting); original `status = REVERSED`, `version + 1`, in the same transaction; two movements back at the posting time of the reversal; activity log. Changed for S7b on the live model (2026-12-02) | planned (S7b) |

The import state has its own small lifecycle in Redis: `QUEUED → RUNNING → DONE`, or `FAILED` after the last retry.
A repeated execute of one `import_id` never changes `DONE`. Changed for S7d on the live model (2026-12-02): between two
attempts of one job the state stays `RUNNING`, and the next attempt resets the counts (Import (S7d) → Retry order). `FAILED`
is final for the `import_id`: a repeat of the execute answers 202 with `FAILED`, and the user uploads the file again.

## Item ledger

`apps/api/src/lib/item-stock-ledger.ts` is a new file. `lib/` never imports `src/modules/` (A08), and S7c transfer and
opname call the ledger, so it cannot sit in one feature. The old `lib/stock-ledger.ts` does not change (BR30). The
new file repeats its algorithm, because the old file has no item parameter and a shared layer would touch every old
writer (README → Recommendation).  The old code selects its table from a constant map; the new code has one table pair.

| Function | What it does |
|---|---|
| `lockItemStockWarehouse(tx, warehouseId)` | `SELECT stock_role, deleted_at FROM warehouses WHERE id = $1 FOR SHARE`. Returns the committed row, or null. The caller refuses a null, a trashed, a non-STANDARD, or a system Warehouse (L354: `deleted_at` is read after the lock) |
| `lockItemStockItems(tx, ids)` | one statement `SELECT id, type, deleted_at FROM items WHERE id = ANY($1) ORDER BY id FOR UPDATE`. Returns the committed rows. The caller answers 404 `STOCK_ITEM_NOT_FOUND` for a missing, trashed, or other-type item (L354) |
| `postItemStockEntries(tx, entries, context)` | the single write path (BR4). Changed for S7b on the live model (2026-12-02): an entry is `{ item_id, item_type, warehouse_id, stock_condition, delta, idempotency_key? }` with no month (`item-stock-ledger.ts:17-23`). The context is `{ posting_group_id, actor, reason, idempotency? }` (`:25-31`) and gains one optional field, `condition_document_id`. When it is set, the ledger refuses (`RangeError`) a context whose `posting_group_id` differs from it, and it writes the id into every movement of the posting, in the one `createManyAndReturn` of `insertMovements` (`:329-348`). Adjust and import do not send it, so they do not change. A reject or a reversal sends no idempotency pair: the document holds the key (`data.md` → Link from a movement to its document) |
| `readItemStockBalances(client, keys, period_month)` | the exact-month read for a batch of item and Warehouse keys (BR7, BR20). One query per call (D09) |
| `assertItemStockCovers(client, entries)` | the read-only pre-check of the service before it burns a document number. It is not a guard: the ledger re-checks under the locks |

`postItemStockEntries` runs inside the caller's transaction, after the caller took the locks of the Lock order below. It
never takes the Warehouse or item lock itself (the old ledger has the same contract). Steps, per batch of entries (set-based, no query in a loop, D09):

1. Normalize each delta: not zero, FG whole numbers, RM two decimals, within `QTY_LIMIT` 9,999,999,999,999.99 (S7c2 decision u; BR3,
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
| 0 | Redis lock `item-stock-import:lock:<type>:<warehouse_id>` | the import execute (takes it) and its worker (confirms and renews it at each attempt and each chunk). It is outside the database, and no worker transaction waits for it. Unchanged by the live model (`item-stock-live/flow.md` → Lock order). It limits two imports of one Warehouse and type to one at a time, and it is not the guard of correctness: the DB locks and the keys of the chunk are (Import (S7d) → Lock) |
| 1 | the condition document row `FOR UPDATE` | reverse (document first, as the old reversal), and the cap check of an attachment upload (changed for S7b on the live model (2026-12-02): the upload takes only this lock, then ends; it takes no Warehouse or item lock) |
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
| the month is the current month or one of the 6 before (BR14) | none needed: it depends on the request and the clock only. Changed for the live model (2026-12-02): the adjust has no month any more (item stock live BR4); this row is the S7a text |
| the document is reversible and the version matches | the document row `FOR UPDATE` (level 1), then `UPDATE … WHERE version = $expected AND status = 'POSTED'` (D12) |
| the row has a stored movement of this import (the retry order) | none for the first lookup: a stored movement is never changed or deleted (Retry order). The lookup repeats under the Warehouse and item locks (Chunk d) before BR43 |
| the item has no balance or movement at the Warehouse (BR43) | Warehouse `FOR SHARE` and the items `FOR UPDATE`; the BR43 query reads `item_stock_movements` and `item_stock_balances` after both locks. A parallel adjust of the same item waits for the item lock, so no stock appears between the check and the post (changed for S7d on the live model (2026-12-02)) |
| the Warehouse is usable and the items are live and of the type, in the import chunk | Warehouse `FOR SHARE` then the items `FOR UPDATE`, read after the locks (S7d-10, S7d-11, L354) |
| the role of a Warehouse can change (BR18) | Warehouse `FOR UPDATE` of the role change, then the stock history query |
| a trashed Warehouse has item stock history (BR48) | the trashed Warehouse rows `FOR UPDATE` in one sorted statement (existing), then one query on `item_stock_balances` and `item_stock_movements`; a posting needs `FOR SHARE` on the row and refuses a trashed Warehouse, so no history appears after the check; the Restrict FK is the backstop |
| the attachment object: no lock, because the upload writes S3 first (changed for S7b on the live model (2026-12-02)) | cleanup: the service deletes the S3 object when the row insert, the cap check, or the key check fails. The plan adds a test that fails the insert and asserts the delete (L233) |
| the cap of 30 files of a document (S7b) | the document row `FOR UPDATE` (level 1). The check is a count, so it needs the lock (D14); a pre-check before S3 is advice only. Changed for S7b on the live model (2026-12-02) |
| the document date window of a reject (S7b) | none needed: it depends on the request and the clock only (as the month window of BR14 did) |
| the replay lookup of a reject, a reversal, or an upload (S7b) | none for the first lookup (a stored document or attachment key is never changed or deleted). The lookup repeats after the Warehouse and item locks (reject, reverse) or the document lock (upload), because a held lock may have let an identical request commit |
| the reversal on a Warehouse or an item in Trash (AC96, S7b) | the ledger reads `deleted_at` after the Warehouse `FOR SHARE` and the items `FOR UPDATE` (`assertLiveTargets`, `item-stock-ledger.ts:191-207`, L354); the service reads the same rows in its pre-check, before a number is used |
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

Changed for S7b on the live model (2026-12-02). The movements post at the posting time, with no month and no date from the request. The document date `occurred_on` is a document date only.

```mermaid
sequenceDiagram
    actor U as User
    participant W as apps/web
    participant A as apps/api
    participant D as Postgres
    participant S as S3
    U->>W: Simpan (Reject panel)
    W->>A: POST /fg/reject
    A->>A: requirePerm, write limiter, body limit 16 KB, validate (strict body)
    A->>D: replay lookup on (scope, key); the date window; read-only pre-check (item, STANDARD Warehouse, live GOOD balance)
    A->>D: allocate the IRJ number with the Jakarta month key (own statement)
    A->>D: BEGIN; Warehouse FOR SHARE; items FOR UPDATE; replay again; state checks; document row; the ledger posts GOOD out and REJECT in; COMMIT
    A->>D: read the document in one read-only snapshot
    A-->>W: 201 document (200 and replayed for a replay)
    U->>W: add a file (optional, chosen in the panel)
    W->>A: POST /fg/reject/:slug/attachments
    A->>A: requirePerm, upload limiter, body limit 51 MiB, then read the body
    A->>S: put object (after replay lookup and file checks)
    A->>D: BEGIN; document FOR UPDATE; replay again; cap check; insert the attachment row; COMMIT (on any failure: delete the object)
    U->>W: Balik Dokumen (reason, confirm)
    W->>A: POST /fg/reject/:slug/reverse
    A->>D: replay lookup; read-only pre-check (reversible, version, Warehouse and item not in Trash, live REJECT balance); allocate the IRR number
    A->>D: BEGIN; document FOR UPDATE; Warehouse FOR SHARE; items FOR UPDATE; replay again; reversible and version again; reversal document; the ledger posts REJECT out and GOOD in; original REVERSED; COMMIT
```

**Reject, checks in order** (the first failure answers; the table "Checks before a side effect" gives the lock of each):

1. The route: `requirePerm(fg:reject)`, the write limiter, the 16 KB body limit, and the strict body (`api.md` → Request rules). A body with `period_month` or another unknown field answers 422 here (AC98).
2. The replay lookup by `(scope, key)` with `scope = ITEM_STOCK_REJECT:<actor id>`: a stored document with the same request hash answers 200 with `replayed: true`; another hash answers 409 `IDEMPOTENCY_CONFLICT`. It runs before every check below, so a retry gets its first answer also after the date left the window or the Warehouse went to Trash (S11, L232).
3. The date window: `occurred_on` is not after the Jakarta today (`STOCK_DATE_INVALID`), and its calendar month is at most 6 months before the current Jakarta month (`STOCK_DATE_INVALID`, second message). The month arithmetic copies `reject.service.ts:64-78` without its "next month" branch (a date after today already failed). On 2026-12-02 the oldest date is 2026-06-01 and 2026-05-31 fails (AC98). The rule is the pure function `rejectDateBounds` of `@erp/shared`, so the date picker uses the same bounds.
4. The read-only pre-check, no lock, advice only: the item is live and FG (404 `STOCK_ITEM_NOT_FOUND`); the Warehouse exists (404 `STOCK_LOCATION_NOT_FOUND`) and is live and STANDARD (400 `STOCK_LOCATION_INVALID`, A26, S7b-1); `assertItemStockCovers` says that the live GOOD balance covers `qty` (400 `STOCK_INSUFFICIENT`, `item-stock-ledger.ts:113-125`). A request refused here uses no number.
5. The number: `nextStockDocumentNumber("IRJ", prisma, <Jakarta YYYYMM>)` (Document number below).
6. One transaction (`{ maxWait: 10_000, timeout: 30_000 }`, as the adjust, `stock.service.ts:395`): the Warehouse `FOR SHARE` (`lockItemStockWarehouse`), the item `FOR UPDATE` (`lockItemStockItems`), the replay lookup again, then the state checks on the committed rows (the Warehouse is not in Trash and is STANDARD, `stock.service.ts:424-430`; the item is live and FG), the insert of the document row (status POSTED, version 1, operation RECLASSIFY, GOOD to REJECT, the idempotency trio, the actor email), and `postItemStockEntries` with the entries GOOD `−qty` and REJECT `+qty` and the context `{ posting_group_id: <document id>, condition_document_id: <document id>, actor, reason: "Reject FG <number>" }`. The ledger locks the two balance rows `FOR UPDATE` in key order and refuses `STOCK_INSUFFICIENT` on the live balance. A unique violation on the document key means that an identical request won: the service re-reads by scope and key and returns the winner, or 409 `IDEMPOTENCY_CONFLICT` when the hash differs.
7. After the commit: the controller writes the activity log (`CREATE`, only when not replayed) and answers 201. The response document is read in one read-only snapshot (L389).

**Reverse, checks in order:**

1. The route: `requirePerm(fg:reverse-reject)`, the write limiter, the 16 KB body limit, the param `:slug`, and the strict body.
2. The replay lookup with `scope = ITEM_STOCK_REVERSE:<actor id>`, before the version check: a retry after a success returns the first reversal with 200, never 409 (L363).
3. The read-only pre-check, no lock: the document exists (404 `STOCK_DOCUMENT_NOT_FOUND`); it is a RECLASSIFY document (400 `STOCK_DOCUMENT_STATE_INVALID`); `version` equals `expected_version` (409 `STALE_VERSION`); it is not reversed (409 `STOCK_DOCUMENT_REVERSED`); its Warehouse is not in Trash (400 `STOCK_LOCATION_INVALID`) and its item is not in Trash (404 `STOCK_ITEM_NOT_FOUND`) (AC96); the live REJECT balance covers `qty` (400 `STOCK_INSUFFICIENT`).
4. The number `IRR` (Document number below).
5. One transaction: the document row `FOR UPDATE` (level 1); the Warehouse `FOR SHARE`; the item `FOR UPDATE`; the replay lookup again; the reversible and version checks again on the locked row (D12); the reversal document (operation REVERSAL, REJECT to GOOD, the same `qty`, `occurred_on` = the Jakarta date of the posting, `reversal_of_id`, its own idempotency trio); `postItemStockEntries` with REJECT `−qty` and GOOD `+qty` and the context `{ posting_group_id: <reversal id>, condition_document_id: <reversal id>, actor, reason: "Pembalik reject FG <number>" }`; then `updateMany where id and version = expected and status = POSTED` sets `REVERSED` and `version + 1`, and a count other than 1 raises 409 `STALE_VERSION`. The ledger repeats the Trash checks after the locks, so a Warehouse or an item that went to Trash after the pre-check fails the whole transaction with the same two codes. A restore of the Warehouse or the item makes the reversal possible again (AC96).
6. After the commit: the activity log (`CREATE`, only when not replayed), 201, and the response document read in one snapshot.

**Document number.** `nextStockDocumentNumber` allocates in its own statement, outside the posting transaction, as the old reject did (`reject.service.ts:241`, `:296`; `stock-document-number.ts:5-12`). Reason: a slow posting never holds the sequence row for other documents (#135). The caller passes the Jakarta month key, `jakartaToday(now).slice(0, 7)` without the dash (`lib/outlet-safety-stock.ts:76`; the transfer does the same, `transfer.shared.ts:68-72`), because the default is the UTC month and a reject at 2026-12-01 03:00 Jakarta would get `IRJ-202611-…` (README S7b-4). Cost of a refused request: a request refused by the replay lookup, the date window, or the read-only pre-check uses no number. A request that passes the pre-check and then loses a race inside the transaction (a concurrent oversell, `STALE_VERSION`, an identical request that wins the key, an item or a Warehouse that went to Trash after the pre-check) leaves one gap in the sequence. The number is unique (`document_number` is `@unique`) but not gapless, like every stock document number of this repo (`stock-document-number.ts:8-9`); QA and the user must not read a gap as a lost document.

**Attachment flow.** Steps in order: (1) the route runs `requirePerm(fg:reject)`, the upload limiter, the param validation, and the body limit (51 MiB), before any body read (L404); (2) the handler reads one `file`, `title`, and `idempotency_key` with `parseBody`; (3) the service finds the document by slug (404 `STOCK_DOCUMENT_NOT_FOUND`), reads the bytes, builds the request hash, and looks up `(document_id, idempotency_key)`: the same hash answers 200 with the stored attachment and no second object, another hash answers 409 `IDEMPOTENCY_CONFLICT`; (4) `assertDocumentFile(buffer, file.type, file.size)` checks the size (413 `DOCUMENT_FILE_TOO_LARGE`) and that the magic bytes match the type that Bun took from the extension (400 `DOCUMENT_FILE_INVALID`, L402); (5) the cap pre-check (advice); (6) S3 first: `putObject(generateKey("item-stock/reject", <document id>, <ext>), buffer, <mime>)`; (7) one transaction: the document row `FOR UPDATE`, the replay lookup again, the cap check (400 `DOCUMENT_LIMIT_REACHED`), the insert of the row; (8) on any failure after the put, delete the object; when that delete fails, log a warning with the key (`logger.warn`, no user text) and leave the object: it is private, unreferenced, and has an unguessable key, and S7b adds no purge job (README → old behaviors, row 14). A parallel identical upload that loses the unique key re-reads and returns the winner, and deletes its own object. The row has no version bump and no tombstone. The controller writes the activity log (`UPDATE`) after success only.

**Reversal on a Warehouse or an item in Trash (AC96).** The pre-check reads both rows and refuses before a number is used; the ledger repeats the check after the locks (L354). The document page and the list still show the document: the reads join the Warehouse and the item without a `deleted_at` filter (README S7b-8, the stock lists hide a trashed item by BR40, and the history does not). Restore the Warehouse (`warehouse:restore`) or the item, then reverse.

**Reads.** The list and the detail run in one read-only `RepeatableRead` snapshot opened with `beginItemStockRead` (`stock-read.shared.ts:233-237`), so a document never shows `REVERSED` without its `reversed_by` (L389; `api.md` → Behavior rules). The search joins `items` and uses `ILIKE` with the trigram indexes of `items` and of `document_number` (S22). `posted_at` is `MIN(created_at)` of the movements with `condition_document_id` = the document id.

### Import "Saldo Awal" (S7d)

Changed for S7d on the live model (2026-12-02): the preview has no month, the worker posts at the posting time, the retry looks up the row keys first, and the worker checks the Warehouse role and the items under its locks.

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
    A->>A: write key, rate limit, body limit, upload gate (MIME, size, ZIP signature), Warehouse check, decode, delimiter, parse, header, row cap
    A->>D: one query for the SKUs, one query for BR43 (balances and movements by item id)
    A->>R: save the preview (owner, 1 h), no month
    A-->>W: 200 preview with the row results
    U->>W: Jalankan Import
    W->>A: POST /{T}/import/execute { import_id }
    A->>R: read the preview, take the lock of the type and Warehouse, SET NX the status
    A->>Q: add the job (jobId = import_id, 3 attempts, exponential backoff)
    A-->>W: 202 { import_id, state }
    loop chunks of 500 valid rows, one transaction each
        Q->>D: BEGIN, Warehouse FOR SHARE, items FOR UPDATE in id order
        Q->>D: key lookup, then the BR43 query for the other rows
        Q->>D: postItemStockEntries (IN, GOOD, "Impor saldo awal", one key per row), COMMIT
        Q->>R: write the counts to the status, renew the lock
    end
    Q->>R: state DONE with the row reasons, free the lock
    W->>A: GET /{T}/import/status/:import_id (a poll once per second)
```

## Import (S7d)

Changed for S7d on the live model (2026-12-02). The import runs on the live ledger of [item stock live](../item-stock-live/flow.md): it posts at the posting time, it sends no month, and it keeps the lock order of the live ledger.

Contract: `packages/shared/src/warehouse/item-stock/import/` (the folder does not exist yet). Backend:
`apps/api/src/modules/application/warehouse/item-stock/import/import.{schema,service,controller,route}.ts` and
`queue/item-stock-import.{queue,worker}.ts`, mounted by `item-stock.route.ts`. Lib changes (changed for S7d: ADR 0024 rules (2026-12-02)):
`apps/api/src/lib/csv.ts` (Delimiter below) and `apps/api/src/lib/get.file.ts` (the opt-in `excelCompat`; CSV rules of ADR 0024 below).
Shared change: `packages/shared/src/lib/csv-number.ts` (new; a verbatim copy of the file of the ADR branch final commit `9b0a0a97a`).

### Contract in `@erp/shared`

| File | Holds |
|---|---|
| `import/import.schema.ts` | `ITEM_STOCK_IMPORT_MAX_BYTES` (5 MiB), `ITEM_STOCK_IMPORT_MAX_ROWS` (10,000), `ITEM_STOCK_IMPORT_MAX_LINE_NUMBER` (equal to the byte limit: the `row_number` of a preview row or a status row is its physical line of the file, so empty lines count and the number may be above 10,001; contract fix `02b720dc8`, I8), `ITEM_STOCK_IMPORT_HEADERS` (`SKU`, `QTY`), the state list (`QUEUED`, `RUNNING`, `DONE`, `FAILED`), the row result lists, the header check `checkItemStockImportHeaders`, and the request, response, and param schemas with their DTOs. No `z.coerce` (H02, R009) |
| `import/import-qty.ts` | `parseItemStockImportQty(itemType, text)`, the one QTY function (QTY text below), with its cause list and its tests. Changed for S7d: ADR 0024 rules (2026-12-02): it delegates the separator rule to `parseCsvNumber` (CSV rules of ADR 0024 below); its causes, its texts, and its wire shape stay |
| `lib/csv-number.ts` | `parseCsvNumber(text)`, the pure separator rule of ADR 0024 §6, with its tests (`lib/csv-number.test.ts`). New for S7d: ADR 0024 rules (2026-12-02). T30 copies the file and its test verbatim from the final commit `9b0a0a97a` of the ADR branch (exports `parseCsvNumber`, `csvNumberMessage`, `CsvNumberResult`, `CsvNumberRefusal`; a value that is not finite gives `invalid`). S7d does not write the function |

Backend only: `QUEUES.ITEM_STOCK_IMPORT`, the job payload schema (`import_id`, `type`, `actor_email`; J04), the Redis key prefixes, `ITEM_STOCK_IMPORT_KEY_NAMESPACE` (a fixed UUID literal, pinned by a test), and the chunk size `ITEM_STOCK_IMPORT_CHUNK_SIZE` (500).

### Posting time

The worker calls `postItemStockEntries` of the live ledger. An entry is `{ item_id, item_type, warehouse_id, stock_condition: "GOOD", delta, idempotency_key }`. It has no `period_month`. The database sets `created_at` with `clock_timestamp()` at the insert (`item-stock-live/data.md` → Columns). No request, file, or preview field sets a time (BR44, A21, ADR 0023 decision 3). The movements show as "Masuk" in the month of the posting, and a past month stays 0 (AC84).

### Steps

| Step | Rule |
|---|---|
| Preview | `api.md` → Request rules → Import preview gives the checks and their order. Then each row gets one message, in this order. (1) The SKU cell, trimmed. A cell that fails `ItemSkuSchema` (a formula start included) or has no item is "SKU tidak dikenal.". An item of the other type, an item in Trash, and a SKU that repeats in the file (every row of it) each have their own text. The SKU checks run for every row, so a row with an empty QTY and a bad SKU is an error, not a skip. (2) An empty QTY is `SKIPPED` with no message (A16). (3) Any other QTY goes through `parseItemStockImportQty`. A cause makes the row an `ERROR` with its text. (4) One query checks the rows that are still valid: `SELECT item_id FROM item_stock_balances WHERE warehouse_id = $1 AND item_id = ANY($2) UNION SELECT item_id FROM item_stock_movements WHERE warehouse_id = $1 AND item_id = ANY($2)`, any condition. A hit is an `ERROR` "Item sudah punya stok di gudang ini. Pakai Adjust." (BR43). The SKU lookup is one query too (`sku = ANY(...)`, any type, Trash included, so each row gets its own reason; D09). The preview then builds the content fingerprint of the valid rows (Request hash below) and saves the entries and the fingerprint in Redis with no month, then answers. It takes no lock. It is advice, and the worker repeats every check under the locks (AB17) |
| Execute | `api.md` → Request rules → Import execute gives the answers. Order: (1) read the preview by owner, else 404. (2) `counts.valid` 0 gives 400. (3) Read the status: a stored status answers 202 with its state, and a `QUEUED` one adds the job again (BullMQ keeps one job per `jobId`; this covers an add that failed after the status was created). (4) Take the lock: `SET lock <import_id> EX 900 NX`. If it is not set, read it: the value `<import_id>` continues (a lock of this import from an earlier execute), any other value gives 409 `IMPORT_IN_PROGRESS`. (5) Create the status with `SET NX` in state `QUEUED`. A lost `NX` means a parallel identical execute won: answer 202 with the stored state and touch nothing else. (6) Set the preview TTL to 1 h again. (7) Add the job. If the add fails, free the status and the lock by compare-and-delete (the Lua script deletes the key only when its value is still the value this request wrote), then answer 5xx (L364). The service enqueues, never the controller (A04), and never inside a transaction (J02, D03). The controller writes the activity log and answers 202 |
| Worker attempt | (1) Parse the payload with its schema, else `UnrecoverableError` (J06). (2) Read the preview with the owner email. Missing or another type is `UnrecoverableError`, final state `FAILED`. Then rebuild the fingerprint from the stored entries and compare it with the stored one: a difference is `UnrecoverableError`, final state `FAILED`, and nothing posts (Request hash). (3) Take or confirm the lock: `SET NX`, else the value must be this `import_id`. Another value is a retryable error, so the backoff gives the other import time. (4) Set the preview TTL to 1 h. Write the status `RUNNING` with the baseline counts: `total` = every preview row, `skipped` = the preview skips, `failed` = the preview errors, `posted` = 0, `processed` = `skipped` + `failed`. (5) Run the chunks. The loop never ends early: every chunk starts with the key lookup, also after the Warehouse turned unusable (Chunk). (6) Write `DONE` with the counts and `rows[]`, then free the lock by compare-and-delete |
| Chunk | The valid preview rows in preview order, 500 per chunk. The list is the same in every attempt. One transaction per chunk with `{ maxWait: 10_000, timeout: 60_000 }` (D03). Inside it, in this order (design review r2, F2: the key lookup comes before the Warehouse check): (a) The key lookup for every row of the chunk. It reads the stored `request_hash` with each key of this import and takes no lock (Retry order gives the reason). A stored row with a hash equal to the hash of this import is `posted` and leaves the chunk, whatever the Warehouse, the item, or the stock is now. Another hash is `IDEMPOTENCY_CONFLICT`: `UnrecoverableError`, and the row does not post. When no row remains, the transaction ends with no write. (b) `lockItemStockWarehouse` (`FOR SHARE`), only for the rows that remain. A missing row, a row with `deleted_at`, or a `stock_role` other than `STANDARD` fails every remaining row of this chunk with "Gudang tidak dapat dipakai." (S7d-11, AC86, AC89). This is the polarity of adjust (`stock.service.ts:425`). The chunk then ends, and the loop goes on: each later chunk still starts with step (a), so a row that an earlier attempt posted is never failed. (c) `lockItemStockItems` (`ORDER BY id FOR UPDATE`, one statement for the chunk). A missing or other-type item fails its row with "SKU tidak dikenal.". An item with `deleted_at` fails its row with "Item ada di Sampah." (S7d-10, AC86). (d) The key lookup again for the rows that remain, now under the Warehouse and item locks. It is the same query as (a). It catches a row that a second worker of the same import posted between (a) and the locks (a stalled job can overlap its redelivery). A row found is `posted`. (e) The BR43 query for the rows that remain: a hit skips the row with "Item sudah punya stok di gudang ini." (AC69). (f) `postItemStockEntries` for the rows that remain, with the posting group `import_id`, the actor `actor_email`, the reason "Impor saldo awal", and the scope and hash of Request hash below. (g) Commit. After the commit and outside the transaction: add the chunk to the counts, write the status, and renew the lock (L383). The chunks are independent: a failed row never rolls back its chunk neighbors (BR46, "valid rows run, error rows stay") |
| Failure | BullMQ retries 3 times with exponential backoff (5 s, then 10 s). No retry (`UnrecoverableError`): an invalid payload, a missing preview, a fingerprint that differs from the stored one, `IDEMPOTENCY_CONFLICT` (a stored row with another `request_hash`), `STOCK_QTY_INVALID`, and `STOCK_QTY_OUT_OF_RANGE` (each is a defect, not a transient state). Retry: a database timeout, `STOCK_POSTING_CONFLICT`, and a lock held by another import. A failed attempt that will retry keeps the lock; its 15-minute TTL frees it if no worker comes back. After the final attempt, the `failed` handler (final when the error is unrecoverable or the attempts are used, as the issuance handler) writes `FAILED` with the fixed `failed_reason`, keeps the `skipped` and `failed` counts and the rows of the last attempt, sets `posted` to the count of movements with `posting_group_id = import_id` (one indexed query, so a chunk that an earlier attempt committed is counted even when the last attempt failed before it counted that chunk; CODE review be r1, S5-F1), and frees the lock. Chunks that committed stay posted: each is a valid stock posting. A retry derives the state of each row again from the stored movements first: a row with a stored movement of this import and an equal hash is `posted` in every attempt, even when the Warehouse went to Trash between two attempts, so the counts never turn posted rows into failed rows (AC89). In a `FAILED` status the `skipped` and `failed` counts and the `rows[]` describe the last attempt, `posted` is the total of committed movements, and the Kartu Stok shows every posted row |
| Result | `DONE` holds `posted`, `skipped`, `failed`, and `rows[]` (the rows that did not post and carry a reason; `api.md` → Response shapes gives the counting rule). The Redis status lives 1 hour. The posted rows are the movements with the `import_id` as `posting_group_id` (J10 note in `data.md`) |

### Retry order (S7d-1, AC70)

The first design ran the BR43 query before the key lookup. After a committed chunk, the retry found the movements and the balance rows of the first attempt as "item has stock" and counted them as skipped. The design now looks up the keys first (step a, before the Warehouse check, design review r2 F2), so a row that an earlier attempt posted counts as posted, and the BR43 query meets only rows that have no movement of this import. The lookup reads the `request_hash` with each key. A row counts as posted only when the stored hash equals the hash of this import (the fingerprint of F1 is part of it). A stored row with another hash is `IDEMPOTENCY_CONFLICT`, which is unrecoverable: the attempt stops, the row does not post, and the status becomes `FAILED`. The key alone is not proof that the same content was posted.

| Option | Effect | Decision |
|---|---|---|
| Key lookup first, then the BR43 query for the other rows | The posted rows leave the chunk before BR43. Both the movements and the balance rows of the first attempt are out of the BR43 input | chosen |
| Exclude `posting_group_id = import_id` from the BR43 query | It removes the movements of the first attempt, but the BR43 query also reads `item_stock_balances`, and the first attempt wrote those rows (a balance row exists for the key). The retry still hits | rejected |

**The key lookup also comes before the Warehouse check (design review r2, F2, AC89).** In the order "Warehouse check, then key lookup", a retry after a Warehouse went to Trash fails the rows that an earlier attempt already posted with "Gudang tidak dapat dipakai.". The movements stay, so the counts would say 0 posted and 500 failed for 500 movements that exist (the same lie as S7d-1). Example (AC89): attempt 1 commits chunk 1 (500 rows) and fails in chunk 2 with a database timeout, then `gfg-sby` goes to Trash, then attempt 2 runs. The key lookup finds the 500 movements and counts them as posted. Only the rows without a stored movement go to the Warehouse check, the item locks, BR43, and the ledger. Result: 500 posted, 1 skipped, 4 failed, 505 in all, and no new movement.

**Why the first lookup needs no lock.** A stored movement of this import never changes and is never deleted. The ledger only inserts movements (`lib/item-stock-ledger.ts`, `createManyAndReturn`), and `item-stock-writer.arch.test.ts` fails the build for any other writer of `item_stock_movements`. No production code updates or deletes a movement: a grep of `src/` outside `src/test/` finds none, and `data.md` → Delete strategy says movements are never deleted (D11). The foreign keys to the item and the Warehouse are `Restrict`, so no cascade removes a movement. The key and the hash columns are immutable. A plain read at `READ COMMITTED` therefore sees a committed row for good, and a row it does not see yet is judged again at step (d) under the locks. The lookup takes no lock, so it adds no level to the lock order (Redis lock, Warehouse `FOR SHARE`, items `FOR UPDATE`, balance rows) and cannot take part in a deadlock.

A row that the first attempt skipped or failed is judged again by the current state: an item that came back from Trash posts in the retry. Every attempt resets the counts to the baseline, so the counts describe one run of the whole file and a retry never adds a row twice.

### Lock

The Redis lock `item-stock-import:lock:<type>:<warehouse_id>` has the value `import_id`, a TTL of 15 minutes, a compare-and-expire after each chunk, and a compare-and-delete to free it (a plain `DEL` could free the lock of another import). The longest span without a renewal is one chunk (at most 60 s by the transaction timeout) or the wait of the job in the queue. The value of 15 minutes fits the input bound of this module: at most 20 chunks per import, each renewing the lock (L380: the issuance import takes 30 minutes for a bound of 100 batches).

The lock gives one import at a time per Warehouse and type (BR45, AC73). It is not the guard of correctness. Two imports that overlap, because a lock expired, still post correctly: every chunk takes the Warehouse and item locks, then looks up the keys and runs BR43 under them, so the loser's rows become BR43 skips. An FG import and an RM import of one Warehouse run side by side: their items differ.

Order with the database locks (L061, L346): Redis lock (level 0), Warehouse `FOR SHARE` (2), the chunk items `FOR UPDATE` (3), the balance rows (4). A chunk locks its items with `ORDER BY id FOR UPDATE`, the same order as the item import batch (`item/import/bulk/bulk.upsert.ts:109`), so two batches never cross. No worker transaction waits for the Redis lock, so there is no wait cycle between the two systems. The writers table of "Lock order" above lists every other writer of `items` and `warehouses`.

### Queue

`QUEUES.ITEM_STOCK_IMPORT` = `${prefix}item-stock-import` in `apps/api/src/config/queue.ts` (J07). The queue file uses `bullConnection` and a lazy getter (J01). `enqueueItemStockImport(payload)` adds the job `item-stock-import` with `jobId = import_id` (J03), `attempts: 3`, `backoff: { type: "exponential", delay: 5_000 }`, `removeOnComplete: { age: 3_600 }`, and `removeOnFail: { age: 3_600 }`. J05 names `removeOnFail: false` for imports. This design keeps the failed job for the same one hour as the status, because the status and the `jobId` guard must end together: a longer-lived failed job would block the same `import_id` after its status expired, and the preview is gone by then (404). The worker has `concurrency: 1` and `lockDuration: 60_000`, and it is registered in `src/worker.ts` with `attachWorkerLogging(QUEUES.ITEM_STOCK_IMPORT, createItemStockImportWorker())`. The `error` and `failed` events log through `attachWorkerLogging` and the `failed` handler of Failure above.

### Request hash (S7d-2)

`request_hash` of every row = `hashRequest(["item-stock-import", import_id, item_type, warehouse_id, fingerprint])` (`lib/idempotency.ts`), the same value for every chunk and every retry. Changed by design review r1 (F1): the hash now holds the content of the preview. The ledger takes one hash per call and compares only that hash for a stored key (`lib/item-stock-ledger.ts:30`, `:226-229`), so a hash without row content would let the same key with another QTY replay as idempotent. `data.md` → Import state compares the options and gives the reason.

The `fingerprint` is the SHA-256 hex of the JSON array of the tuples `[item_id, qty text]` of every `VALID` preview row, sorted by `item_id` (a plain code-point comparison). The `qty text` is `qty.toFixed(2)`. The tuples are JSON arrays, never a text delimiter (L267). The preview computes it once and stores it with the entries. The worker recomputes it from the stored entries at the start of each attempt, and a difference is `UnrecoverableError` with no post. The worker's own key lookup (Chunk steps a and d) and the ledger replay both compare the stored `request_hash` with this hash. Tests the plan needs (T08, T04): (1) a stored row of this import with another `request_hash`, then the worker attempt: `IDEMPOTENCY_CONFLICT`, the attempt stops, no movement and no balance change for that row. (2) A preview whose stored entries changed after the fingerprint (another QTY): the attempt fails with `UnrecoverableError`, state `FAILED`, and posts nothing. (3) A retry after a committed chunk with the same hash: the rows count as posted. (4) The fingerprint is the same for any row order of the same content, and differs for another QTY or another item.

The key of a row (`UUIDv5(ITEM_STOCK_IMPORT_KEY_NAMESPACE, import_id + ":" + item_id)`, the lower-case canonical text, built with `Bun.randomUUIDv5(name, namespace)`, checked in Bun 1.4.5) holds the `import_id` and the item. The fingerprint and the hash bind the Warehouse, the type, and every quantity, so the preview cannot change after the key is stored without the worker noticing.

### Delimiter (A24, BR46, S7d-18)

| Option | Cost | Risk | Reversible |
|---|---|---|---|
| A. An optional `options.delimiter` argument on `ParseCSV`, and one new function `DetectCsvDelimiter(buffer, allowed)` beside it in `apps/api/src/lib/csv.ts` | one optional argument with the default comma, and one function | a change in a shared lib file. The nine callers pass at most two arguments, so their behavior stays. The plan adds tests in `src/test/lib/csv.test.ts` for both | yes |
| B. The import service reads the first line and passes the delimiter | `ParseCSV` needs the same `delimiter` argument anyway, because a parser cannot change its delimiter another way. The service then repeats the BOM and UTF-16 rule that `csv.ts:10` owns | two places know the encoding rule | yes |

Decision: A. `ParseCSV` already owns the BOM handling, so the reading of the header record belongs beside it. `src/lib/` imports no module (A08). The template stays comma-delimited (BR46). Quoted cells work in both delimiters.

Changed for S7d: ADR 0024 rules (2026-12-02): the rule of `DetectCsvDelimiter` is the rule of ADR 0024 §2, and its input is the decoded text of §1. The first design (exactly one allowed delimiter, `null` for none or two, an `allowed` argument) is replaced. Reason: the user chose the ADR rules for S7d, and the ADR rule needs no `null` and no `allowed` list (the S7d service is the only caller).

- Signature: `DetectCsvDelimiter(text: string): "," | ";"`. The text is the result of `DecodeCsv`.
- The header is the first CSV record, not the first physical line. Skip blank lines (only spaces, CR, or LF) first. Scan from there: a `"` toggles the quoted state, and `""` inside quotes is one literal quote. The record ends at the first CR or LF outside quotes, so a quoted header cell with a line break stays in the header record.
- Count `,` and `;` outside quotes in that record. `;` wins only when its count is greater. Otherwise the answer is `,`. Tab-separated files stay out of scope.
- A header with no delimiter (`SKU|QTY`) and a tie (`SKU,QTY;NOTE`) give `,`. The record then has the cells `SKU|QTY`, or `SKU` and `QTY;NOTE`. The exact header check (`checkItemStockImportHeaders`) refuses both with 400 `IMPORT_HEADER_INVALID`, the same answer as before (AC71). The import service no longer maps a `null` to that code, and the `DELIMITERS` constant of the service goes away.
- The service parses with the answer: `ParseCSV(Buffer.from(text, "utf8"), onRecord, { delimiter, maxRecords })`.
- Tests (`src/test/lib/csv.test.ts`): a comma header, a semicolon header, a BOM, a UTF-16 LE file, a Windows-1252 header, blank first lines, delimiters inside quotes, a quoted header cell with a line break, a tie, no delimiter, and `;` with more hits than `,`. The old cases that expected `null` now expect `,` (AC93).

### QTY text (A23, BR42, S7d-14)

`parseItemStockImportQty(itemType, text)` is the one function of the raw-text rule. It returns `{ ok: true, qty }` or `{ ok: false, cause }`. The preview calls it for each row. The worker meets it through the schema of the stored entry, so the quantity that reaches the ledger passes the same rule again and no second copy exists. The function does not use `sanitizeNumber` (`packages/shared/src/lib/sanitize-number.ts`): it deletes commas and spaces ("2,5" would become 25) and reads "1.000" as 1. It does not use `isAmbiguousNumberText` (`packages/shared/src/lib/ambiguous-number.ts`) alone either: that function has no cause and reads other texts as the dot decimal.

The function trims the cell. An empty cell never reaches it (A16). The first match wins:

| Order | Check on the raw text | Cause | Text (`ui.md` → Messages) |
|---|---|---|---|
| 1 | the first character is `+` or `-` | `SIGN` | "Jumlah tidak boleh pakai tanda plus atau minus." |
| 2 | a character other than a digit `0-9`, a dot, or a comma (a letter, an exponent, a space inside, a formula start); or a separator with no digit after it (`5.`). Changed for S7d: ADR 0024 rules (2026-12-02): `.5` is no longer here, it is 0.5 (review r1, F1) | `NOT_NUMBER` | "Jumlah bukan angka. Pakai angka saja, contoh 12 atau 2,5." |
| 3 | two or more separators (`1.000,5`, `1,000.5`, `1.000.000`) | `MULTI_SEPARATOR` | "Jumlah punya lebih dari satu pemisah. Jangan pakai pemisah ribuan." |
| 4 | FG with any separator (`2,5`, `1.000`, `5.0`) | `FG_WHOLE` | "Jumlah FG harus bilangan bulat, tanpa titik atau koma." |
| 5 | RM with more than 2 digits after the separator (`2,505`, `1.000`, `1,000`) | `RM_SCALE` | "Jumlah RM paling banyak 2 angka di belakang pemisah." |
| 6 | the value is 0 (`0`, `0,00`) | `ZERO` | "Jumlah harus lebih dari 0." |
| 7 | the value is above `ITEM_STOCK_QTY_MAX` (1,000,000,000, `stock.schema.ts:24`, the limit of adjust) | `TOO_LARGE` | "Jumlah terlalu besar." |

The grammar of a valid text is `^[0-9]*([.,][0-9]+)?$` with at least one digit (changed for S7d: ADR 0024 rules (2026-12-02): the integer digits may be absent, as in ADR 0024 §6). The result `qty` is a number: `Number(text.replace(",", "."))`. It is exact, because the value is at most 1,000,000,000 with at most 2 decimals (D07 holds for the wire and the ledger input: the adjust passes a number the same way). The check runs on the raw text before the number conversion, so "1.000" and "1,000" never read as 1 or 1000 (AC88). The cause list is part of the wire contract: the server maps each cause to its text in one constant, and a test pins the table above.

Changed for S7d: ADR 0024 rules (2026-12-02): the table above is still the output of the function. The separator checks of rows 2 and 3 and the "ambiguous" readings of rows 4 and 5 now come from `parseCsvNumber`, and the range check on the raw digits (row 7) also runs before it for an oversize cell. "CSV rules of ADR 0024" below gives the mapping and its order.

### CSV rules of ADR 0024

Added by ARC on 2026-12-02 (user decision, README A25). [ADR 0024](../../../architecture/0024-csv-import-excel-sheets.md) (Accepted; merged into main in #672, into staging by the back-merge of #672) is `Proposed` on the branch `bugfix/csv-excel-sheets-compat`. This branch builds the shared primitives at the places the ADR names and wires them into the S7d import only. `api.md` → Behavior rules → CSV rules of ADR 0024 (S7d only) holds the upload gate, the decode, and the codes. This section holds the number rule and the mapping.

**`parseCsvNumber(text)`** (`packages/shared/src/lib/csv-number.ts`, pure, ADR 0024 §6). S7d does not write this file (design review r1, F3, settled with the CSV branch session): T30 copies it verbatim, with its test file `csv-number.test.ts`, from the final commit `9b0a0a97a` of the branch `bugfix/csv-excel-sheets-compat` (`git show 9b0a0a97a:packages/shared/src/lib/csv-number.ts`). The exports are `parseCsvNumber`, `csvNumberMessage`, `CsvNumberResult`, and `CsvNumberRefusal`. Both branches then hold the same file, and the second merge has no conflict in it. The steps below describe that file. Signature: `parseCsvNumber(text: string) → { ok: true, value: number | undefined } | { ok: false, reason: "invalid" | "ambiguous" }`. The steps:

1. Trim the cell. An empty cell returns `{ ok: true, value: undefined }`.
2. Accept only `^[+-]?(\d+|\d*[.,]\d+)$`: one optional sign, digits, at most one separator, no space inside. Anything else returns `{ ok: false, reason: "invalid" }`. The signs `+` and `-` are allowed by this function.
3. The cell is ambiguous when the integer part has 1 to 3 digits, does not start with `0`, and exactly 3 digits follow the one separator (`1,500`, `10.000`, `-999,999`). It returns `{ ok: false, reason: "ambiguous" }`. `0,125` and `1000,500` are not ambiguous.
4. Otherwise replace `,` with `.` and return `Number(...)` as `value`. A value that is not finite (a digit string of more than about 300 digits) returns `{ ok: false, reason: "invalid" }`. The function checks no other range: the importer owns its range check. S7d maps an oversize cell to `TOO_LARGE` before it calls the function (table below, order 2).

The generic row messages of the ADR (for imports that have no text of their own) are `Angka '<cell>' tidak valid. Pakai koma atau titik untuk desimal, tanpa pemisah ribuan (contoh: 10000 atau 1,5).` and `Angka '<cell>' ambigu. Tulis <integer reading> atau <decimal reading>.` (for `10.000`: `Tulis 10000 atau 10.`). S7d does not use them: it keeps its own texts (below).

**How `parseItemStockImportQty(itemType, text)` uses it.** The function keeps the cause list and the texts of QTY text above. The first match wins:

| Order | Check | Result |
|---|---|---|
| 1 | The trimmed cell starts with `+` or `-` (before `parseCsvNumber`, because the function allows a sign) | `SIGN` |
| 2 | The range on the raw digits, before `parseCsvNumber` (design review r1, F3): the cell matches `^([0-9]+)([.,][0-9]+)?$` and its integer digits, with the leading zeros removed, are above the digits of `ITEM_STOCK_QTY_MAX` (compare the digit count, then the digit text; no number conversion, so a 400-digit cell is judged on its digits) | `TOO_LARGE` |
| 3 | `parseCsvNumber` returns `invalid` (a letter, an exponent, a space inside, a formula start, two or more separators, a separator at the end such as `5.`) | `MULTI_SEPARATOR` when the cell matches `^[0-9]+([.,][0-9]+){2,}$` (this picks the text only; it is no second rule), otherwise `NOT_NUMBER` |
| 4 | `parseCsvNumber` returns `ok` with no value (an empty text; an empty cell never reaches this function, A16) | `NOT_NUMBER` |
| 5 | `parseCsvNumber` returns `ambiguous` | FG: `FG_WHOLE`. RM: `RM_SCALE` |
| 6 | `ok`, FG, and the cell has a separator (a cell that starts with the separator, `.5` or `,5`, included: the grammar of ADR 0024 §6 reads it as 0.5) | `FG_WHOLE` |
| 7 | `ok`, RM, and more than 2 digits follow the separator (the check reads the raw text). RM `.5` and `,5` pass: 0.5 | `RM_SCALE` |
| 8 | The value is 0 | `ZERO` |
| 9 | The value is above `ITEM_STOCK_QTY_MAX` (the integer part equals the limit and a fraction follows, such as `1000000000,01`) | `TOO_LARGE` |

**Decision: which cause wins for an ambiguous cell.** The S7d scale or whole-number cause wins; the ADR text "ambigu" is not used on this screen. For RM `1,500` and `1,000`, the result is `RM_SCALE`, "Jumlah RM paling banyak 2 angka di belakang pemisah." For FG `1.000` and `1,500`, the result is `FG_WHOLE`, "Jumlah FG harus bilangan bulat, tanpa titik atau koma." Reason: an ambiguous cell always has exactly 3 digits after the separator, so RM would refuse it by scale and FG by the whole-number rule in any reading. The S7d text then says the real limit of the screen, and the user does not get two reasons. Cost: none. The cause list is part of the wire contract and stays unchanged, the texts of `ui.md` → Messages stay, and AC67 and AC88 keep their results. The ADR text "ambigu" and the rules Alert still tell the user about `1,500` and `10.000` before the upload.

**Differences between `parseCsvNumber` and S7d, and who wins.** (1) A sign: the function allows it, S7d refuses it first (`SIGN`; the opening balance is above 0, so this is a rule of the caller and not a change of the shared grammar). (2) A leading separator (`.5`, `,5`): S7d follows the function (design review r1, F1). The cell is 0.5, valid on RM, and `FG_WHOLE` on FG. This changes the first S7d design, which refused it as `NOT_NUMBER`; the test cases `.5` and `,5` of `import-qty.test.ts` move from the `NOT_NUMBER` list to the new RM and FG cases. `5.` and `5,` stay `NOT_NUMBER`. (3) A cell such as `0,125`: not ambiguous, so it passes the function and fails the RM scale rule (`RM_SCALE`). (4) A FG cell with `5.0` or `5,00`: the function reads 5, S7d refuses the separator (`FG_WHOLE`). (5) An oversize cell: the S7d range check on the raw digits runs first (order 2), so a cell whose integer part is above the range is `TOO_LARGE` even when it also has a separator on FG or 3 decimals on RM (it was `FG_WHOLE` or `RM_SCALE`; the cell is an error in both designs). Every case of AC67 and AC88 keeps its result.

**Tests (T30).** `packages/shared/src/lib/csv-number.test.ts` is the test file of the ADR branch, copied verbatim with the function; S7d adds no case to it. `import-qty.test.ts` keeps every existing case green except the two moves of (2) above, and adds the delegation cases of AC95 (the sign, `.5` and `,5` on RM and on FG, `5.`, the 400-digit cell as `TOO_LARGE`, the ambiguous cells, and `1000,500`).

**Merge with the ADR branch (§8).** `csv-number.ts` and `csv-number.test.ts` are copies of the files of the final commit `9b0a0a97a`, and both branches create `csv-rules-alert.tsx` and its test with the same content, so the second merge sees the same files. S7d does not touch `sanitize-number.ts`. The ADR branch then rewires the other eight imports, folds the decode into `ParseCSV`, and may drop the S7d call to `DecodeCsv`. ADR 0024 §8 rule 2 (decode for every call) is applied to the S7d call only in this branch.

### S7c

The S7c freeze (BR8, S7d-12) adds a check to the Warehouse state read of step (a), so a frozen Warehouse fails the rows with the Warehouse text. No S7d code raises `STOCK_WAREHOUSE_FROZEN`.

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
| `item-stock-import` | `QUEUES.ITEM_STOCK_IMPORT` = `${prefix}item-stock-import` | execute of a preview (S7d) | `jobId = import_id` (J03); Redis `SET NX` lock per type and Warehouse; movement key per row; one `request_hash` per import (with the preview fingerprint) | 3 attempts, exponential backoff of 5 s, job kept 1 h (changed for S7d on the live model (2026-12-02): Import (S7d) → Queue) | planned |

The worker registers in `src/worker.ts` with `attachWorkerLogging(QUEUES.ITEM_STOCK_IMPORT, createItemStockImportWorker())`,
concurrency 1. The payload holds `import_id`, `type`, and the owner email as `actor_email` (J04). No other job exists: S7a, S7b, and S7d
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
| `apps/api/src/test/setup.ts` (`:137-138`, `:151`) | delete item stock rows before `items` and `warehouses`. Changed for S7b on the live model (2026-12-02): the order is the attachments, all movements, the reversal documents, all documents, then the balances (a movement points to its document with a Restrict key, and a reversal points to its original). The live reset already deletes movements then balances (`:137-138`) | L290 |
| a new migration | tables, CHECKs, foreign keys, the two enum values, the six keys granted to roles (S7a). Changed for S7b on the live model (2026-12-02): the S7b migration adds the two tables, the nullable column `condition_document_id` with its foreign key, index, and CHECK on `item_stock_movements`, and the enum values `IRJ` and `IRR`. The keys exist already | `data.md` |
| `apps/api/src/lib/item-stock-ledger.ts` (S7b, changed for S7b on the live model (2026-12-02)) | `ItemStockContext` gains the optional `condition_document_id`; `insertMovements` writes it; a context whose `condition_document_id` differs from its `posting_group_id` throws `RangeError`. Adjust and import send nothing new | `data.md` → Link from a movement to its document |
| `apps/api/src/modules/application/warehouse/item-stock/item-stock.route.ts` (S7b, new routes) | mount the reject routes before any parameter route (`/fg/reject` is a static path, `api.md` → Route order) | new routes |
| `apps/api/prisma/schema.prisma` | add `ItemStockConditionDocument`, `ItemStockDocumentAttachment`, the relation fields on `Item` and `Warehouse`, the enum values, and the column and relation on `ItemStockMovement` (`schema.prisma:4015` says the column belongs to S7b) | `data.md` |
| `apps/api/src/lib/csv.ts` (T31, ADR 0024; changed for S7d: ADR 0024 rules (2026-12-02)) | add `DecodeCsv`; change `DetectCsvDelimiter` to `(text)` returning a comma or a semicolon. `ParseCSV` does not change, so its other callers do not change | BR46, A25 |
| `apps/api/src/lib/get.file.ts` (T31, ADR 0024; changed for S7d: ADR 0024 rules (2026-12-02)) | superseded by the back-merge of #672: the option was removed and the gate is always on (ADR 0024 §8). As built in S7d: a third argument `options: { excelCompat?: boolean }` with the default `false`: the MIME type `application/vnd.ms-excel` and the ZIP signature check (`XLSX_NOT_SUPPORTED`) apply only when it is `true`. The S7d import controller passes `true`; every other caller passes nothing and does not change | BR46, A25 |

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
   it needs no production rehearsal beyond the clone check (memory rule: production data is never reset). Changed for S7b on the live model (2026-12-02): the S7b file
   is additive and starts with the two `ALTER TYPE … ADD VALUE` statements (precedent `20261122160000_stock_opname/migration.sql:8`), then the two tables, then one nullable column, one foreign key,
   one index, and one CHECK on the live `item_stock_movements` (all existing rows keep `condition_document_id` null, so the CHECK holds for them). The rehearsal on a clone of the
   staging database records the row counts of the movement table before and after and that no row changed; the `test:migration` suite gets a case for the CHECK and the foreign key
   (AC17, AC96). The S7b migration runs after `20261201110538_item_stock_live`, which dropped `period_month` from the movements.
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
| L267 (S7d import, design review r1 F1) | a content fingerprint built from JSON tuples, never a text delimiter | The import fingerprint is the SHA-256 of the JSON array of `[item_id, qty text]` tuples of the valid rows, sorted by `item_id`. A delimiter on free text cannot tell `null` from the text "null", and a tuple array has no such case. The sign-off screen row above stays: this fingerprint guards a stored key, not a screen |

### L-rule results of S7b (ARC, 2026-12-02)

| Rule | Check | Result |
|---|---|---|
| L137 | grep the new columns in `scripts/`, seeds, and fixtures | `condition_document_id` on item stock and the new table names appear in no script, seed, or fixture (`data.md` → Link from a movement to its document, grep results). The benchmark fixtures list four old tables only (`scripts/benchmark/fixtures.ts`) |
| L223, D13 | name the constraint of each new invariant | `data.md` → Data rules 8, 11, 12, 13. One named deviation: the cap of 30 files has no constraint (a resource bound, S22) and is checked under the document lock |
| L233 | the lock of each check before a side effect | the table "Checks before a side effect" above: the document row for the cap and for the reversal, the Warehouse and item locks for the state checks, and the cleanup of the S3 object with a planned test that fails the row insert |
| L261 | grep the migrations for CHECKs on the touched columns | the touched existing table is `item_stock_movements`: its five CHECKs read `qty`, `qty_before`, `qty_after`, `movement_type`, and the idempotency columns, and none reads `condition_document_id` or `posting_group_id` (`20261130215634_item_stock_s7a/migration.sql:86-102`). The other columns are new |
| L290 | grep test and script deletes before a Restrict FK on an existing table | `setup.ts:137-138` and `:110-114`; the new deletes are in "Changes to old code". No script deletes an item stock table |
| L346 | list every writer's locks | the writers table above stays valid. The reject routes add no other writer of `items` or `warehouses`; the document and attachment tables are written by the reject service only |
| L360 | restate an existing rule with its path:line and check its polarity | The Warehouse gate of a reject is `warehouse.deleted_at || warehouse.stock_role !== "STANDARD"` → refuse (`stock.service.ts:424-425`). The ledger refuses a trashed Warehouse with `row.deleted_at` and a missing or trashed or other-type item with `!row || row.deleted_at || row.type !== entry.item_type` (`item-stock-ledger.ts:200`, `:205`). The window of the date is `monthsBack > 6` → refuse, with `monthsBack = (currentYear − dateYear) × 12 + (currentMonth − dateMonth)` (`reject.service.ts:71-76`); a date after today fails first (`reject.service.ts:66-68`). The old guard `monthsBack < 0` can never fire after that check, so S7b drops it |
| L380 | compare the input bound of a copied limit | the upload: 50 MiB plus 1 MiB buffered per request, so its limit is 10 per minute, not the 30 of the write budget; the reject and reverse bodies are under 16 KB, so they take the adjust bound and its budget (`api.md` → Rate limits) |
| L394 | validate a hand-written FK in a scratch Prisma schema | not needed: the new foreign keys are Prisma relations (`ItemStockMovement.condition_document`), so `schema.prisma` shows them; the CHECKs are hand-written SQL |
| L402, L404 | probe `File.type`; body limit before the body is read | the upload checks magic bytes against the type that Bun takes from the extension, and the route sets its `bodyLimit` before `parseBody` (`api.md` → Request rules) |
| L389 | one snapshot for a read of several statements | the detail and the list run in one read-only `RepeatableRead` transaction (`flow.md` → Reads) |
| L363 | a write that bumps a version documents its replay as a stale 409 | the reversal replays through its stored key before the version check; a retry after the version changed returns the first reversal. The upload does not bump the version |
| L226 | read each cited rule row and cover each clause | S11 (reject, reverse, upload: scope with actor, hash, unique key, same transaction as the effect, replay 200, other hash 409), D12 (`updateMany` with `version` and `status`), D14 (lock order of the table above), S06 (body limits), S15 (limits), S19 (magic bytes, random key, presigned download), S13 (a posted condition document is not edited; a correction is a reversal that references the original), S02 (activity log after success). The flip of `status` and `version` on the original, in the reversal transaction, is the one update of a posted document. It is carried from the old behavior and named in SOP 6 |

### L-rule results of the S7d import (ARC, 2026-12-02)

| Rule | Check | Result |
|---|---|---|
| L142 | a rule that tightens on the enqueue path is checked again in the worker before the first write | The execute checks the preview, the valid count, and the lock only. The worker reads the Warehouse state and each item under the locks of every chunk (Import (S7d) → Steps, Chunk b and c) |
| L226, S11 | read the rule row and cover each clause: body key, scope with actor, `request_hash`, replay first, replay again under the locks, final unique key, concurrent winner | (1) The body has no key: the key is derived from the server-made `import_id` (`api.md` → Behavior rules). (2) The scope has no actor id, for the reason in `api.md`: no client can pick a key. (3) One hash per import that binds a content fingerprint of the preview (`data.md` → Import state, F1). (4) The key lookup runs first in the chunk, before BR43, and a stored row counts as posted only with the same hash. (5) It runs after the Warehouse and item locks, and the ledger repeats it. (6) The unique keys `(idempotency_scope, idempotency_key)` and `(posting_group_id, item_id, warehouse_id, stock_condition)` decide. A parallel identical chunk fails the unique key, rolls back, and the attempt retries (Failure) |
| L226, D03 | commit per chunk of 500 with an explicit `{ maxWait, timeout }`, no network IO in the callback | 500 rows, `{ maxWait: 10_000, timeout: 60_000 }`. The Redis writes and the enqueue sit outside the transaction |
| L226, D09 | one batched statement per chunk, no per-row helper | Per chunk: two lock statements, one key lookup, one BR43 query, and the ledger statements (set-based). The preview: one SKU query and one BR43 query (L145) |
| L226, D14 | locks in a fixed order, a check and its act under the same locks | Lock order table above, level 0 to 4. The key lookup and BR43 run after the Warehouse and item locks (L233 table) |
| L226, J03–J07, J10 | idempotent processor, deterministic `jobId`, small payload, retry options, queue name, user-visible state | `jobId = import_id`; payload `import_id`, `type`, `actor_email`; 3 attempts with backoff; `QUEUES.ITEM_STOCK_IMPORT`; the status in Redis and the effect in Postgres. One deviation from J05: a failed job is kept 1 hour, not forever (`removeOnFail: { age: 3_600 }`), with its reason in Import (S7d) → Queue |
| L226, S02, S03, S05, S06, S15, S18, S22, E04 | activity log, no secrets in the log, owner check, body limit, rate limit, export, bounded cost, no raw error | the log rows carry counts and ids only; a foreign `import_id` is 404; 5 MiB and 10,000 rows; three rate-limit budgets (`api.md` → Behavior rules); the template is capped at 10,000 before it reads a row and escapes its cells through `lib/table-report.ts` `escapeCell`; the status has a fixed `failed_reason` |
| L233 | each check before a side effect states its lock | the two import rows of "Checks before a side effect" above |
| L248 | match an imported row by a unique, non-null column | `items.sku` is `@unique` and `NOT NULL` (`schema.prisma`, model `Item`). The row key adds the item id |
| L346, L061 | each existing writer's locks, and every writer of the table in one order | the writers table above is unchanged. The chunk takes the same locks as adjust, and its 500-item statement uses `ORDER BY id` as the item import batch does (`bulk.upsert.ts:109`) |
| L356 | a mode flag is read with `FOR SHARE` inside the write transaction | The Warehouse role is the gate. It is read with `FOR SHARE` inside each chunk transaction (Chunk b). The chunks are not all-or-nothing, because BR46 says the valid rows run and the error rows stay |
| L358 | a queued action names 202 and the job status | The execute answers 202 with `{ import_id, state }` (`api.md`), and AC65, AC70 read the status for the result |
| L360 | restate an existing rule with its path:line and check its polarity | Adjust refuses a Warehouse when `warehouse.deleted_at || warehouse.stock_role !== "STANDARD"` (`stock.service.ts:425`). Chunk b uses the same condition. The ledger refuses a missing or trashed item with `row.deleted_at || row.type !== entry.item_type` (`item-stock-ledger.ts:205`). Chunk c fails the same rows as failed rows |
| L364 | free a `SET NX` marker by compare-and-delete when the next step fails | the execute step 7 and the worker end (Import (S7d) → Steps, Lock) |
| L380 | compare the input bound of a copied timeout or limit | The chunk timeout of 60 s and the size of 500 equal the issuance FG batch (`issuance-import.worker.ts`, `FG_BATCH_TRANSACTION`) for the same chunk size. The lock TTL of 15 minutes is renewed per chunk, so it covers one chunk and not the whole import (the issuance import holds 30 minutes for 100 batches). The template cap is 10,000, the import cap, and not the 50,000 of the report cap, so a template can always be imported whole (A20) |
| L383 | Redis progress is not written inside a long transaction that holds a shared lock | The status write and the lock renewal come after each chunk commit, outside the transaction |
| L040 | lower-case a UUID before it is compared with a value that PostgreSQL returned | `Bun.randomUUIDv5` returns the lower-case text, and the ledger lowercases the key (`keyOf`) |
| L137, L261, L290 | a new invariant, a new CHECK, or a new Restrict foreign key | S7d adds none. The greps of the S7a design stand |

## S7c1: item ledger reservations (implemented)

Status: implemented (docs/plans/2026-12-04-item-stock-s7c1.md). This section extends "Item ledger" and "Lock order" for the reservations of ITEM transfers. Steps 1 to 6 of "Item ledger" stay as written. The rules below add to them. Each rule has its status.

### Entries (S7c1)

1. An entry has an optional signed `reserve_delta`. It has a flag `consumes_reservation`. The flag is true only for the source entry of a Send. Status: implemented (docs/plans/2026-12-04-item-stock-s7c1.md).
2. After all entries of one call, the ledger checks each balance key. Each entry keeps `qty_after >= 0` and `reserved_after >= 0`. A change is refused only when it makes the shortage grow. The shortage is `reserved_after - qty_after`. It must not exceed `max(0, reserved_before - qty_before)`, the shortage before the call. A release (Cancel, reduction, the remainder of a Send) is never refused for a shortage. Code: `apps/api/src/lib/item-stock-ledger.ts:424-425` (`shortageGrew`) and `:469`. Status: implemented (docs/plans/2026-12-04-item-stock-s7c1.md).
3. A failed check answers 400 `STOCK_INSUFFICIENT` (the existing status, H06). The `details` hold one object per entry, with `on_hand_qty`, `reserved_qty`, and `available_qty`. The object also holds the `path` of the request line (`["items", i, "qty"]`), when the caller gives one. Status: implemented (docs/plans/2026-12-04-item-stock-s7c1.md).
4. An OUT and a reject of GOOD are checked by rule 2. They cannot take booked stock (BR53). REJECT has no reservation in S7c1. So "Balik Dokumen" (REJECT to GOOD) does not change. Status: implemented (docs/plans/2026-12-04-item-stock-s7c1.md).
5. A reservation entry has `reserve_delta` not 0 and a qty delta of 0. It writes the balance row and no movement. A movement needs `qty > 0`. Status: implemented (docs/plans/2026-12-04-item-stock-s7c1.md).
6. A reservation entry needs a GOOD balance at a STANDARD Warehouse. The ledger reads `stock_role` in `lockItemStockWarehouse`. A missing balance row means Tersedia 0. So an increase on a missing row answers 400 `STOCK_INSUFFICIENT`. Status: implemented (docs/plans/2026-12-04-item-stock-s7c1.md).
7. Two entry points share the lock order below. `postItemStockEntries` writes qty and takes an optional `reserve_delta`. The new `changeItemStockReservations` writes the reservation only. Status: implemented (docs/plans/2026-12-04-item-stock-s7c1.md).
8. The ledger has no `stock_role` check for qty postings. The transfer service checks STANDARD for the source and the destination. The posting to "Dalam Perjalanan" needs no ledger change. Status: implemented (docs/plans/2026-12-04-item-stock-s7c1.md).
9. The ledger has no freeze check in S7c1. S7c2 adds one after `findReplays` (`item-stock-ledger.ts:224`, defined at `:370`). Status: implemented (docs/plans/2026-12-04-item-stock-s7c1.md).

### Lock order (S7c1 row)

| Level | Lock | Held by |
|---|---|---|
| 1 (S7c1) | the transfer row `FOR UPDATE` | ITEM transfer steps. The approval-policy lock of the transfer comes before it (transfer `flow.md`). Level 1 now names two row locks, the condition document and the transfer row. Each step takes only one of them. Status: implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |

The ITEM transfer steps then take the locks of levels 2 to 4 in this order: Warehouses `FOR SHARE` (sorted), `items` `FOR UPDATE` (one sorted statement), and balance rows `FOR UPDATE` in key order (`postItemStockEntries`, `changeItemStockReservations`). The transfer `flow.md` gives the idempotency lock and the create path. Status: implemented (docs/plans/2026-12-04-item-stock-s7c1.md).

### Rollout (S7c1)

1. The migration `item_stock_s7c1_transfer` adds `reserved_qty` with default 0. Existing balance rows read 0. No item-stock backfill is needed. Status: implemented (docs/plans/2026-12-04-item-stock-s7c1.md).
2. The migration adds one nullable column and its foreign key to `item_stock_movements`. Existing rows keep a null value, so the CHECK holds for them. Status: implemented (docs/plans/2026-12-04-item-stock-s7c1.md).
3. Rehearse the migration on a clone of the staging database. Production data is never reset. Only `migrate deploy` runs on production. Status: implemented (docs/plans/2026-12-04-item-stock-s7c1.md).
4. S7c1 closes legacy transfer creation (weak point 6). Release to `main` only when production uses item documents. The user decides the deploy. This note sets the constraint only. Status: implemented (docs/plans/2026-12-04-item-stock-s7c1.md).

### Replay of a reservation-only write (S7c1)

A reservation-only write has no movement and no ledger idempotency key. It runs in the same transaction as its transfer event. The event holds the idempotency record and the stored response (`transfer/flow.md` → Idempotency). A replay returns that response before any ledger call, so it never reserves or releases twice (S11, AB28). Status: implemented (docs/plans/2026-12-04-item-stock-s7c1.md).

## S7c2: freeze, opname posting, and guards (implemented)

Plan: [2026-12-04-item-stock-s7c2](../../../plans/2026-12-04-item-stock-s7c2.md) (approved 2026-12-04, start bundle, mode 1; implemented on `feature/item-stock-s7c2`, tracks merged at `b11b5be3f`).

Status: implemented. The plan is not written yet. This section extends "Item ledger" and "Lock order" for the freeze and the opname post. It also gives the import worker change and the guards. The rules of "S7c1: item ledger reservations" stay as written, except where this section names a change.

### Entries (S7c2)

1. The freeze check runs in `postItemStockEntries` after `findReplays` and before `assertLiveTargets` (`lib/item-stock-ledger.ts:224` and `:226`). The check is new in S7c2. It must run after the replay, so a stored result still returns.
2. The check reads the active opnames of each Warehouse of the call. The active set is `COUNTING`, `COUNTED`, and `WAITING_APPROVAL`, of any `stock_domain`. The read runs under the Warehouse lock that the caller holds (Lock order). The legacy query already has no domain filter (`lib/stock-ledger.ts:187-207`). The item check repeats the same status set.
3. The check refuses an entry that changes `qty`. It also refuses an entry that raises `reserved_qty`. A reduction of a reservation and a Cancel pass, because they only release. A Send refuses at its source entry, because that entry changes qty.
4. A refusal answers 409 `STOCK_WAREHOUSE_FROZEN`. The refusal happens before any row changes. The message follows `api.md` → S7c2.
5. A replay returns its stored movement before the check. A replay writes nothing. So a retry after the freeze began still gets its first result.
6. No caller can skip the check with a flag. Only the opname post passes its opname id. The id lets the check accept that one opname as the active one. Generic entries never pass an id.
7. The generic entry point keeps the shortage rule of S7c1 (`shortageGrew`, `lib/item-stock-ledger.ts:424-425` and `:469`). A call that grows a shortage is refused. The opname post does not use that rule.
8. The opname post uses a separate entry point of `apps/api/src/lib/item-stock-ledger.ts`. The plan names it. It checks `qty >= 0`, `reserved_qty >= 0`, the column range, and the rules of step 9. It does not check the shortage rule.
9. The opname post writes one GOOD movement for each changed key. The qty delta is the counted qty minus the system qty of that line. Each movement sets `stock_opname_id` (`data.md` → S7c2).
10. The opname post does not change `reserved_qty`. A shortage that the post creates stays. Transfers show it through the hold of `api.md` in the transfer module.
11. The opname post uses the opname id as the posting group id. The unique key `(posting_group_id, item_id, warehouse_id, stock_condition)` then blocks a second post of the same opname. A unique violation answers the stored result, as `reject.service.ts` `resolveConcurrent` does.
12. A missing balance row opens at 0, as the ledger already does for a new key (`evaluateChanges`).

### Opname post and its verification

The opname service runs these checks in one transaction. It takes the locks of "Lock order (S7c2 row)" first.

1. Re-read the opname row after its `FOR UPDATE` lock. The row must be an `ITEM` opname in `COUNTED` or `WAITING_APPROVAL`.
2. Re-read the actor permission in the transaction. An approve needs `warehouse:opname:approve` (`ui.md` → S7c2 delta, Header actions). The PJ may approve when the actor holds it.
3. Read the active opnames of the Warehouse under its `FOR SHARE` lock. The only active opname must be this opname.
4. Check each live item and its type, as `assertLiveTargets` does. The item Trash guard of step 1 in "Guards (S7c2)" keeps an active line from being trashed. This check is a second line.
5. Write the movements and balance rows of Entries 8 to 12.
6. Set the opname status to `POSTED`, in the same transaction. The freeze ends at the commit, because the status leaves the active set.

### Lock order (S7c2 row)

| Level | Lock | Held by |
|---|---|---|
| 1 (S7c2) | the opname row `FOR UPDATE` | every opname action that writes: start, counts, corrections, add item, finish, post, approve, return, and cancel. The opname row lock comes before the Warehouse lock |

Opname start takes the Warehouse `FOR NO KEY UPDATE` at level 2. This conflicts with the `FOR SHARE` of the ledger writers, so start waits for them. A writer either commits before the start, or it sees the freeze after the start commits. Start then takes the active item rows and the balance rows in ledger order (levels 3 and 4). It sets the cutoff `started_at` and the status in the same transaction.

No cycle exists between the transfer row (level 1 of S7c1) and the opname row. Each action takes one row of level 1, then the Warehouse. No action takes a level-1 row after a Warehouse lock. [Kemungkinan Besar] The plan must check this list again.

### Import worker (S7c2)

1. The preview and the execute check the freeze with a plain read. Both answer 409 on a match (`api.md` → S7c2). These checks are advice.
2. Each chunk takes the Warehouse `FOR SHARE` (Import Chunk b). It then runs the key lookup. The lookup keeps rows that already have a stored movement. A row that needs a new movement goes to the ledger.
3. The ledger refuses a new movement under a freeze with 409 `STOCK_WAREHOUSE_FROZEN`. The chunk then writes nothing more.
4. The code joins the codes that end the job without retry. It is added to `UNRECOVERABLE_CODES` (`apps/api/src/modules/application/warehouse/item-stock/import/queue/item-stock-import.worker.ts:50`). `toItemStockImportFailure` (`:53-59`) then wraps it as an `UnrecoverableError`. The job does not retry.
5. The failed reason for this code is the fixed text of `api.md` → S7c2. The function `failedReasonOf` (`:179-180`) returns it for this code.
6. The chunks that committed stay posted. The `posted` count keeps them, as the existing failure handler does. The Redis lock is freed by compare-and-delete (L364).
7. A chunk with only replays writes nothing. A job of replays can reach `DONE` during a freeze. That state is correct, because no new row was posted. [Kemungkinan Besar]

### Guards (S7c2)

Each guard checks before its write, under the lock named in its item.

1. Item soft Trash. Add a second guard next to the transfer guard (`apps/api/src/modules/application/item/shared/item-trash.shared.ts:46-58`). An item on a line of an active `ITEM` opname answers 409 `ITEM_HAS_ACTIVE_OPNAME`. It runs in the same transaction as the transfer guard, after the item row lock (`apps/api/src/modules/application/item/shared/item-trash.shared.ts:66-68`). The opname start takes the same item row lock (level 3), so the two serialize.
2. Permanent delete. The `has_stock` reason reads the opname lines of any status (`apps/api/src/modules/application/item/shared/item-trash.shared.ts:134`). An item with a line answers the existing 409 `ITEM_HAS_STOCK`.
3. Item Clean Trash and the retention job. Both skip an item with any opname line (`apps/api/src/modules/application/item/shared/item-trash.shared.ts:208`, `apps/api/src/modules/application/item/retention/item-retention.service.ts:20-26`). They add no error.
4. Warehouse type change. The check goes into the type branch of `assertRoleAndTypeRules` (`apps/api/src/modules/application/warehouse/warehouse.service.ts:400-414`). It refuses with 409 `WAREHOUSE_STOCK_OPNAME_ACTIVE` when an opname of either domain is active at the Warehouse, like the role branch (`assertNoActiveStockOpname`, `:107-115`). Reuse that helper (ARC decision, 2026-12-04).
5. Warehouse Clean Trash. A Warehouse with an opname header answers 409 `WAREHOUSE_REFERENCED`. The check runs before the delete, next to the transfer check (`apps/api/src/modules/application/warehouse/warehouse.service.ts:654-708`). The foreign key stays as the backstop.
6. Import preview, execute, and chunk. These check the freeze as "Import worker (S7c2)" states.
7. Item writers. The ledger refuses every qty change at a frozen Warehouse. This covers the adjust, the reject, the reject reversal, and the transfer movements. The transfer guards per side are in the transfer `flow.md`.

### Rollout (S7c2)

1. Ship the ledger freeze, the opname post entry point, and the opname routes in one release. An `ITEM` opname without the ledger freeze lets item writers change stock during a count.
2. The freeze reads every active opname of any domain (Entries 2). After the deploy, an active `LEGACY` opname also freezes the item ledger. Check for active legacy opnames before the deploy window.
3. The legacy writers do not change (BR30, D19). They already refuse at an active opname (`lib/stock-ledger.ts:277`).
4. The migration (`data.md` → S7c2) is data-preserving. Rehearse it on a clone of the staging database. Production runs `migrate deploy` only.
5. The user decides the deploy. This note sets the constraints only.

As built (plan decision u, `8c21a7197`): `postItemStockEntries` takes a transaction advisory lock per idempotency (scope, key) before the replay read. A parallel request with the same key and another payload answers 409 `IDEMPOTENCY_CONFLICT`; with the same payload it replays the winner.

## S7e delta: condition moves, outlet return receipts, disposals, REJECT and RETURN transfers (implemented, [plan](../../../plans/2026-12-05-item-stock-s7e.md))

Decisions: ADR 0027, ADR 0025 D3 (amended). Requirements: README BR65–BR75.

### Ledger changes (`lib/item-stock-ledger.ts`)

1. Planned change. Today `toChange` and `toReservationChange` throw `RangeError("Only a GOOD entry can change a reservation")` for every non-GOOD condition (`item-stock-ledger.ts:349`, `:361`). S7e makes them throw for HOLD only, so REJECT and RETURN can be reserved (ADR 0027 D5).
2. `ItemStockContext` adds `outlet_return_id?` and `disposal_id?`. The movement insert writes them; the one-document CHECK allows one link.
3. `evaluateChanges` is unchanged: it checks `qty_after >= 0`, `reserved_after >= 0`, and the shortage rule per key. The key holds the condition, so REJECT and RETURN get the same rules as GOOD. `availableOf` serves both Tersedia (GOOD) and Sisa (REJECT, RETURN).
4. `StockInsufficientError` details carry the condition; the web shows "Sisa" for REJECT and RETURN and "Tersedia" for GOOD.

### Entries per write

| Write | Entries (one posting group) | Link |
|---|---|---|
| Condition move GOOD→REJECT, GOOD→RETURN, RETURN→REJECT | from −qty, to +qty | `condition_document_id` = posting group (existing CHECK) |
| Reversal of a move | to −qty, from +qty | the reversal document |
| Outlet return receipt | per line RETURN +qty | `outlet_return_id`; posting group = `posting_group_id` |
| Receipt reversal | per line RETURN −qty | `outlet_return_id`; posting group = `reversal_posting_group_id` |
| Disposal create | reservation only: per line REJECT `reserve_delta` +qty (`changeItemStockReservations`) | none (no movement) |
| Disposal edit | reservation only: the diff of old and new lines per key | none |
| Disposal cancel | reservation only: per line −`reserved_qty` | none |
| Disposal approve | per line REJECT −qty with `reserve_delta` −qty and `consumes_reservation` | `disposal_id`; posting group = `approval_posting_group_id` |
| Transfer draft, edit, cancel, send, receive, return, loss | as S7c1, with the line condition instead of GOOD; `reservationEntries` keys by item, Warehouse, and condition | `stock_transfer_id` |

### Lock order (unchanged levels)

1. The document row `FOR UPDATE` (reverse, edit, cancel, approve).
2. The Warehouse `FOR SHARE`; for a receipt also the outlet row `FOR SHARE`.
3. The items `FOR UPDATE`, sorted by id.
4. The ledger: advisory locks per idempotency key, then the balance rows `FOR UPDATE` in key order.

The outlet supply read (`outlet_warehouses`) runs after step 2. The outlet supply save locks the Warehouse `FOR UPDATE`, so a save and a receipt never both commit on a stale relation (D14).

### Condition move (create)

1. Validate the body. Check the key of the move (403).
2. Replay check on `(scope, key)`: same hash → 200 with the stored document; other hash → 409.
3. Pre-check (`assertItemStockCovers`, advice only), then take the number (`IRJ` or `IRT`, Jakarta month) outside the transaction, as S7b.
4. Transaction: lock (steps 2–3), re-check the replay, check the Warehouse is STANDARD and the item is FG, insert the document, post the two entries. The ledger refuses a frozen Warehouse (409) and low Sisa or Tersedia (400).
5. Activity log `CREATE` "Pindah kondisi FG {no} {from} → {to}".

### Reversal (condition document and receipt)

1. Lock the document `FOR UPDATE`. Check `expected_version`, `POSTED`, and not a reversal itself.
2. Lock as above. Post the inverse entries. The ledger refuses when Sisa of the condition taken out is low (AC131).
3. Condition document: insert the `IRR` reversal document and set the original `REVERSED`, `version + 1`. Receipt: set `REVERSED`, the reversal fields, `version + 1`.
4. Activity log `CREATE` (condition) or `UPDATE` (receipt).

### Outlet return receipt (create)

1. Validate; replay check; number `IRO` outside the transaction.
2. Transaction: lock the Warehouse and the outlet, read `outlet_warehouses` for the pair (refuse 400 when missing or the outlet is trashed), lock the items, check every line is a live FG item, insert the header and the lines, post RETURN +qty per line.
3. Activity log `CREATE` "Terima retur outlet {no} dari {outlet}".

### Disposal lifecycle

```mermaid
stateDiagram-v2
  [*] --> WAITING_APPROVAL: create (reserve REJECT)
  WAITING_APPROVAL --> WAITING_APPROVAL: edit (reservation diff), upload
  WAITING_APPROVAL --> CANCELLED: cancel (release)
  WAITING_APPROVAL --> APPROVED: approve (attachment ≥ 1, post REJECT OUT)
  CANCELLED --> [*]
  APPROVED --> [*]
```

- Create and edit raise a reservation, so the freeze refuses them at a frozen Warehouse. Cancel only lowers it, so it runs during a freeze (as "Kurangi reservasi", ADR 0025 D7). Approve moves stock, so the freeze refuses it (BR73).
- Upload: lock the document `FOR UPDATE`, check `WAITING_APPROVAL`, insert the attachment; no version bump (`api.md` → S7e Request rules).
- Approve: lock the document `FOR UPDATE` (the same lock as an upload), check `expected_version` and `WAITING_APPROVAL`, count attachments (≥ 1), lock, post, set `APPROVED`, `approved_by`, `approved_at`, `version + 1`, every line `reserved_qty = 0`. The creator may approve (BR70, AB31).
- Edit: lock the document, check the version and the status, compute the reservation diff per key, change the reservations, replace the lines, `version + 1`.

### Transfer with REJECT and RETURN

1. `resolveItemLines` accepts the line condition: GOOD for any item type; REJECT and RETURN for FG items only (400 otherwise). HOLD stays refused by the schema.
2. `itemLineRows`, `postItemSend`, and `postItemMoves` use the line condition. "Dalam Perjalanan" holds REJECT and RETURN like GOOD.
3. Route: when every line is REJECT or RETURN, `assertSupplyRoute` accepts either `(destination ← source)` or `(source ← destination)`; otherwise only `(destination ← source)` (BR71). The check runs at create, edit, and submit, after the Warehouse locks (existing).
4. Destination options add the reverse rows with `route: REVERSE`; the web hides GOOD lines for such a destination and shows the BR71 hint.
5. The opname shortage hold (S7c2) stays GOOD only, because the opname counts GOOD only (BR73).

### Rollout and dependencies (S7e)

- Two migrations (ADR 0027 D2). The contract lock carries both, the enums, the shared schemas, and the keys.
- `staging` only (BR22). No job, no queue, no integration change.
- The web replaces the reject pages with the condition pages in the same branch; the old routes redirect.

## S7f delta: outlet item stock and outlet transfers (implemented, [plan](../../../plans/2026-12-05-item-stock-s7f-outlet.md))

Decisions: ADR 0028. Requirements: README BR76–BR87.

### Ledger changes (`lib/item-stock-ledger.ts`)

1. Present code: `ItemStockKey = { item_id, warehouse_id: string, stock_condition }` (`item-stock-ledger.ts:14-18`); `ItemStockEntry` and `ItemStockReservationEntry` extend it (`:20-40`). Change: `warehouse_id?: string` and new `outlet_id?: string`; a guard `assertOneLocation` refuses a key with none or both (RangeError, a programming error). Existing callers keep passing `warehouse_id` only, so their code does not change.
   - `balanceKey` becomes `${item_id}|W:${warehouse_id}|${condition}` or `${item_id}|O:${outlet_id}|${condition}`.
   - `keySql` (balance read and `lockBalances` `FOR UPDATE`) matches `warehouse_id IS NOT DISTINCT FROM $w AND outlet_id IS NOT DISTINCT FROM $o`, so one predicate serves both kinds.
   - The balance insert and the movement insert write both columns (one is NULL); the read row type gets `outlet_id: string | null`.
   - `assertLiveTargets` (`:397-419`) splits the keys by kind: Warehouse keys keep today's checks; outlet keys need the outlet rows from `lockItemStockOutlets`, item type FG, and condition GOOD or RETURN (`STOCK_CONDITION_INVALID` otherwise); a GOOD reservation at an outlet is refused.
   - `assertNotFrozen` (`:426-429`) runs on Warehouse keys only.
2. New `lockItemStockOutlets(tx, ids)`: outlets `FOR SHARE` in id order, returns `deleted_at`. `assertLiveTargets` refuses a missing or trashed outlet (`STOCK_LOCATION_INVALID`) and a condition other than GOOD or RETURN at an outlet.
3. The freeze check skips outlet keys (BR86). The movement insert writes `outlet_id`.

### Lock order (levels unchanged)

1. The document row `FOR UPDATE` (reverse, transfer steps).
2. Warehouses `FOR SHARE`, then outlets `FOR SHARE`, each in id order (the outlet lock is level 2, as `lib/stock-ledger.ts:77-103`).
3. Items `FOR UPDATE`, sorted by id.
4. The ledger: advisory locks per idempotency key, then the balance rows `FOR UPDATE` in key order.

The route read (`outlet_warehouses`) runs after step 2. An outlet supply save locks the Warehouse `FOR UPDATE` (S7e), so a save and a transfer step never both commit on a stale route (D14).

### Entries per write

| Write | Entries (one posting group) | Link |
|---|---|---|
| Outlet adjust | outlet GOOD ±qty | none |
| Outlet GOOD→RETURN | outlet GOOD −qty, outlet RETURN +qty | `condition_document_id` |
| Its reversal | outlet RETURN −qty, outlet GOOD +qty | the reversal document |
| Kiriman draft, edit, cancel, send | as S7c1 at the source Warehouse (GOOD) | `stock_transfer_id` |
| Kiriman outlet receipt | in transit GOOD −received, outlet GOOD +received | `stock_transfer_id` |
| Kiriman difference | as S7c1 at the source: return to source or loss from in transit | `stock_transfer_id` |
| Retur draft, edit, "Kurangi reservasi", cancel | outlet RETURN reservation ±qty | none |
| Retur send | outlet RETURN −qty (consumes the reservation), in transit RETURN +qty | `stock_transfer_id` |
| Retur receipt and its approval | as S7c1 at the destination Warehouse (RETURN) | `stock_transfer_id` |
| Retur difference back to the outlet | in transit RETURN −qty, outlet RETURN +qty at the outlet confirmation | `stock_transfer_id` |

### Transfer state machine with an outlet end

```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> PACKING_LIST: Kiriman submit (S7c1)
  PACKING_LIST --> READY_TO_SEND: Kiriman prepare and send approval (S7c1)
  READY_TO_SEND --> IN_TRANSIT: Kiriman send
  DRAFT --> IN_TRANSIT: Retur send (outlet key)
  DRAFT --> CANCELLED: cancel
  IN_TRANSIT --> COMPLETED: receipt (outlet one step, or Warehouse S7c1) and differences resolved
```

- A Kiriman keeps every S7c1 state on the Warehouse side. Its outlet receipt has no approval step: the receipt row is approved at insert.
- A Retur skips `PACKING_LIST`, `PREPARED`, `PENDING_SEND_APPROVAL`, and `READY_TO_SEND`. Send sets `sent_qty` = the reserved quantity per line (the outlet sends the draft quantity; "Kurangi reservasi" lowers it before).
- Kiriman difference: the source Warehouse records it (`/:slug/resolutions` with `warehouse:transfer:receive` and the scope of the source Warehouse, because the outlet has no Warehouse scope); return confirmation and loss approval keep their S7c1 keys.
- My tasks ("Tugas Saya"): S7f adds no next step for the outlet side. The shared next-step roles have no outlet role and the task link opens the Gudang transfer page, which an outlet-only user cannot open; outlet staff find incoming Kiriman and open Retur in the tab Transfer of "Stok Item Outlet" (ARC, 2026-12-06, after T14).
- Side check: the outlet key acts only on the outlet steps of the table above; every other step needs the S7c1 key and the scope of its Warehouse end (`assertTransferSide`).
- Route checks at create, edit, submit or send, after the locks: Kiriman needs `outlet_warehouses(destination outlet, source Warehouse)`; Retur needs `outlet_warehouses(source outlet, destination Warehouse)` (BR77–BR79).

### S7e receipt retirement and the outlet delete guard

- `outlet-return.service.ts` create throws `STOCK_OUTLET_RETURN_RETIRED` (409) before any lock. Reads and reverse stay.
- Outlet soft delete: lock the outlet `FOR UPDATE` (existing), then count non-zero balances and open transfers with an outlet end; refuse with 409 when any exists (A34). The ledger's outlet `FOR SHARE` lock serializes with it.

### Rollout (S7f)

- One migration (`data.md` → S7f). The contract lock carries the migration, the enums, the shared schemas, and the keys.
- `staging` only (BR22). No job, no queue, no integration change (BR87).

## S7g delta: daily sales import per outlet (implemented, [plan](../../../plans/2026-12-06-item-stock-s7g-outlet-sales.md))

Requirements: README BR88–BR96. Neighbor: the S7d import (`flow.md` → Import "Saldo Awal" (S7d), `warehouse/item-stock/import/`). S7g reuses its CSV parsing (ADR 0024), the Redis preview and status, the owner check, and the queue pattern, in its own feature folder and its own queue `ITEM_STOCK_SALES_IMPORT` (one job at a time).

### Ledger changes (`lib/item-stock-ledger.ts`)

`ItemStockContext` gains `sales_import_id?: string`; the movement insert writes it, and `assertDocumentShape` keeps one document link per posting (data.md → S7g CHECKs). No other ledger change: outlet keys, the shortage check, and `qty_after >= reserved_after` exist since S7f.

### Preview (no lock, advice only)

1. Check `sales_date` ≤ today in Asia/Jakarta. Parse the file with the S7d CSV rules; header `OUTLET`, `SKU`, `QTY` (trim, upper case).
2. Read the outlets by code (live and in Trash, to name the cause), the items by SKU, the GOOD balances of the (outlet, item) pairs of SALE rows (`readItemStockBalances`), and the active import outlets of `sales_date` (`item_stock_sales_import_outlets WHERE is_active`). One query each; no query per row (D09).
3. Classify each row (BR89, BR91, BR92): error causes in this order: outlet, SKU, duplicate pair, QTY, already imported, shortage. QTY 0 is `SKIPPED`.
4. Store the preview in Redis (1 h) under the owner, replacing the owner's older preview (S7d rule).

### Execute (worker, all or nothing; A42)

The route answers 202 and adds the job with `jobId = import_id` (S7d). The worker runs one interactive transaction with an explicit timeout (the plan sets it from a 10,000-row measurement, L380):

1. Read the preview. Missing → `FAILED`, nothing posted. The route already refused a preview with an error row or with 0 valid rows (A43), so the ledger call never gets an empty list.
2. If a header with `id = import_id` exists → `DONE` with its slug (a retry after commit).
3. Insert the header (`POSTED`, totals, next `IPO` number) and the outlet rows (`is_active = true`). A unique violation of `(outlet_id, sales_date) WHERE is_active` (P2002) → roll back, `FAILED` `SALES_IMPORT_DUPLICATE` with the outlet. A parallel execute of the same outlet and date waits on the index and then fails (AC171).
4. Lock outlets `FOR SHARE` (`lockItemStockOutlets`) and items `FOR UPDATE` (`lockItemStockItems`), each in id order. A missing or trashed outlet or item → `FAILED` (`STOCK_LOCATION_INVALID`, `ITEM_INVALID`).
5. Post every line (as built: two `postItemStockEntries` calls in the same transaction and posting group, one per reason, because a ledger context holds one reason), context `posting_group_id = import_id`, `sales_import_id = import_id`. A SALE line is outlet GOOD −qty with the reason "Penjualan outlet"; a CUSTOMER_RETURN line is outlet RETURN +|qty| with the reason "Retur pelanggan outlet". The ledger refuses the whole call on any shortage (`STOCK_INSUFFICIENT` with the entry paths) → roll back, `FAILED` with the rows (AC169).
6. Insert the lines (one `createMany`), set `posted_at` from the movement time, commit, then write `DONE` with the slug and the activity log. As built: a status write never replaces `DONE` (a Redis compare script), so a second processor of one `import_id` after a stalled-job restart answers `DONE` with the same slug (T11 finding, FIX1). The execute route writes the activity log only for the call that created the status; a repeat writes none.

A failure before commit leaves no row, so a retry starts clean. The S7d chunk progress does not apply: the status shows `RUNNING` until the commit.

### Cancel

1. Lock the header `FOR UPDATE`; refuse `CANCELLED` (409) and a version mismatch (409 `STALE_VERSION`). A replay of the same `idempotency_key` with the same `cancel_request_hash` returns the stored result; another hash answers 409 `IDEMPOTENCY_CONFLICT` (as built after CODE review r1).
2. Lock the outlets and items as in Execute step 4.
3. Post the reverse of every line in one call, context `posting_group_id = cancel_posting_group_id` (new UUID), `sales_import_id = id`, reason "Batal impor penjualan": SALE → outlet GOOD +qty; CUSTOMER_RETURN → outlet RETURN −|qty|. The ledger keeps `qty_after >= reserved_after`, so a RETURN reserved by a Retur draft refuses the whole cancel (BR72, AC173).
4. Set the header `CANCELLED` with the reason, the user, the time, and the request hash; set `is_active = false` on its outlet rows; `version + 1`. Read the response DTO inside the transaction (as built, CODE review r1 s-F2), commit, then the activity log.

### Lock order (levels unchanged)

The header row `FOR UPDATE` (cancel only), then outlets `FOR SHARE`, then items `FOR UPDATE`, then the ledger balance rows (flow.md → S7f Lock order). Execute takes no header lock: its header is new, and the partial unique index serializes the outlet and date.

### Rollout (S7g)

- One migration (`data.md` → S7g). The contract lock carries the migration, the enums, the shared schemas, and the key.
- A new queue name in `config/queue.ts` and its worker registered in `src/worker.ts`.
- `staging` only (BR22). No change to the old outlet sales upload or its readers (BR95).
