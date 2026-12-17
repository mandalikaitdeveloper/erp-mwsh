# Integration API on items (S11) — Flow

The authentication, the rate limit, the scope check, the request hash, the advisory lock on the document key, and the
replay of a stock document stay as [stock-document flow](../stock-document/flow.md). This file names the new reads,
the new post, the managed-outlet guard, and the lock order. Rules: [README](README.md#business-rules).

## Catalog FG keyset (BR1–BR4)

`lib/integration-catalog.ts` serves the outlet catalog (key `slug`) and the FG catalog (key `sku`). The helper takes the
key column as a parameter; the cursor payload carries the key kind, so a token of one kind never decodes as the other.

```mermaid
flowchart LR
  q["query: cursor?, updated_since?, codes?, search?, take"] --> m{"updated_since?"}
  m -->|no| full["full: live FG items, sku > cursor.k, order sku asc"]
  m -->|yes| inc["incremental: FG items (Trash included), (updated_at, sku) > cursor, order updated_at, sku"]
  full --> f["AND type = FG, codes / search filter"]
  inc --> f
  f --> p["take + 1 rows → next_cursor {m: fg-full | fg-inc, k: sku}"]
```

`server_time` is still taken before the query (watermark, unchanged).

## Outlet stock read (BR7–BR9)

One RepeatableRead transaction, as today: outlet lookup (404), the `fg_codes` lookup (422), the rows, and
`last_updated_at`. Rows are `items` of type FG joined to the sum of the GOOD and RETURN balances at the outlet.
`updated_at` per row = the greater `updated_at` of its GOOD and RETURN balance rows. Without `fg_codes`: rows with
`qty <> 0` of live items, `sku > cursor.k`, `LIMIT take + 1`. With `fg_codes`: a left join, so a code without a
balance gives qty 0 and `updated_at` null. A pool timeout still answers 503 `INTEGRATION_BUSY`.

## Stock document post (BR10–BR16)

```mermaid
sequenceDiagram
  participant C as Client
  participant S as stock-document.service
  participant L as item-stock-ledger
  C->>S: POST /stock-documents
  S->>S: replay check (header) → 200 replayed / 409 conflict
  S->>S: tx: advisory lock (client, document_id), replay check again
  S->>L: lockItemStockOutlets([outlet]) → integration client of the outlet
  S->>S: outlet live and set on this client, else 422 (old BR4)
  S->>S: sign per kind, occurred_at window (old BR9, BR12)
  S->>S: SKU → FG item ids (live) else 422 lines.n.fg_code (BR10)
  S->>L: lockItemStockItems(ids) → type FG, not in Trash after the wait
  S->>S: movement_id unused in stock_movements and item_stock_movements (BR14) else 422
  S->>S: insert header
  S->>L: postItemStockEntries(entries, idempotency scope + hash) — one call
  L-->>S: 400 STOCK_INSUFFICIENT (whole tx rolls back, BR12) / results
  S-->>C: 200 applied, movement_ids
```

- One `postItemStockEntries` call per document, no loop of posts (no N+1). Each entry carries its own
  `posting_group_id` (Ledger change below).
- A parallel document that reuses a `movement_id` waits on the ledger key lock, then the ledger answers
  409 `IDEMPOTENCY_CONFLICT` (other hash, `item-stock-ledger.ts:300-305`). `postStockDocument` catches that error in its
  existing `catch` (`stock-document.service.ts:221-231`), next to the P2002 mapping: an `AppError` with code
  `IDEMPOTENCY_CONFLICT` thrown by the ledger (not the header replay, which runs before the post) becomes 422
  `movement_id sudah dipakai dokumen lain` on `["lines"]`. The throw ends the transaction, so the header and every
  movement roll back (BR14). The header replay conflict keeps its own 409 path: it is raised by `findReplay`, before the
  post, and the service tells the two apart by the call that threw (a flag set just before `postItemStockEntries`).
- The 400 `STOCK_INSUFFICIENT` rolls back the header too, so a later post of the same `document_id` is a new attempt (BR12).
- The activity log row per applied document stays (old BR18).

### Lock order

Advisory lock on the document key → outlet FOR SHARE (`lockItemStockOutlets`) → items FOR UPDATE
(`lockItemStockItems`) → balance rows in key order (inside `postItemStockEntries`). This is the item ledger order
(`item-stock-ledger.ts:6-9`) with the advisory lock first, as the old path had it. The client save that changes the
outlets of a client locks the outlet rows FOR UPDATE (old BR5), so it and a post wait for each other.

## Ledger change (`lib/item-stock-ledger.ts`)

1. `lockItemStockOutlets` also returns `integration_client_id` (null when free). Two statements, as
   `lockOutletsForStockWrite` does (`lib/stock-ledger.ts:84-103`): the share lock first, then the read of
   `integration_stock_locations` with `removed_at IS NULL`. Existing callers ignore the new field, except the guards below.
2. `ItemStockEntry` gets an optional `posting_group_id`. The movement insert (`item-stock-ledger.ts:763`) writes
   `entry.posting_group_id ?? context.posting_group_id`. `assertDocumentShape` refuses an entry group when the context
   links a document (`condition_document_id` equals the group, `:466-467`), so only a posting without a document link may
   use it. Only the stock document sets it. Existing callers set none, so their insert stays the same.
3. Two entries of one key (item, outlet, condition) in one call: the stock document can send them (user Q11). The
   ledger already applies them in order on the same live row: `evaluateChanges` groups the changes by key and keeps
   one step per change, so the second `qty_before` is the first `qty_after`, and a shortage stops at the entry that
   goes negative (`item-stock-ledger.ts:648-685`). No step change is needed. The only ledger change for Q11 is item 2
   (the insert group). The be task proves both with a ledger test (AC26) before the service uses them.
4. `integrationManagedLocationError` moves next to the item ledger (or is imported from `lib/stock-ledger.ts`, which S12
   removes; the plan picks the move so S12 does not break it).

## Managed-outlet guard on ERP writers (BR16)

| Writer | Where the check runs | Answer |
|---|---|---|
| Outlet adjust | after `lockItemStockOutlets` in `outlet.service.ts` `adjust` | 409 `STOCK_LOCATION_INTEGRATION_MANAGED` |
| Outlet condition move and its reversal | after `lockItemStockOutlets` in `createCondition`, `reverseCondition` | same 409 |
| Sales import preview | the outlet lookup reads the active `integration_stock_locations` rows (no lock: a preview writes nothing) and marks each row of a managed outlet as an error row | 200 with error rows; execute refuses the file (existing rule) |
| Sales import post (worker) | after `lockItemStockOutlets` in `outlet-sales-post.shared.ts` | job FAILED with the 409 message; nothing posts |
| Sales import cancel | after `lockItemStockOutlets` in `cancel` | 409 |
| Item transfer to or from an outlet | none | posts as today |

The check runs after the share lock, so an assignment that a client save commits first is seen; a save that comes
later waits for the writer (same reasoning as `lock order` above).

## Baselines (BR19)

Before the first change to a path, the be track saves one shape JSON per endpoint from the `staging` code, with the S8
pattern (`src/test/integration/forecast-group.baseline.test.ts`): status, sorted keys, type and null per field, edited by
hand only. Endpoints: catalog FG feed, page, filter options; outlet stock; stock document (applied, replayed,
422). The task that changes a path then edits its baseline by exactly the ID rows it implements.
