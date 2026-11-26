# Item — Flows

## Status lifecycle

```mermaid
stateDiagram-v2
  [*] --> ACTIVE: create (default)
  ACTIVE --> NEW_LAUNCHING
  ACTIVE --> DISCONTINUE
  NEW_LAUNCHING --> ACTIVE
  NEW_LAUNCHING --> DISCONTINUE
  DISCONTINUE --> ACTIVE
  DISCONTINUE --> NEW_LAUNCHING
```

Any status can change to any other, as FG today (README A2). The Trash state is separate: `deleted_at`.

| Transition | Who | Guard | Side effects | Status |
|---|---|---|---|---|
| any → any status (edit or bulk status) | `item:{type}:write` | item is live and of the path type | activity log | planned |
| live → Trash | `item:{type}:delete` | item is live | `deleted_at` = now; activity log | planned |
| Trash → live (restore) | `item:{type}:delete` | item is in Trash | `deleted_at` = null; activity log | planned |
| Trash → deleted (Clean Trash) | `item:{type}:delete` | items of the type in Trash | rows deleted; SKUs free (BR2); activity log with the count and SKUs | planned |
| Trash → archive (retention) | retention job | in Trash for 90 days | row copied to `items_archive`, then deleted | planned |

A state change is one conditional write (D12): `updateMany` with the expected `deleted_at` state and the type, then check `count`; a count of 0 answers 404.

## Main flow

```mermaid
sequenceDiagram
  participant U as Editor
  participant W as Web
  participant A as API
  participant D as Postgres
  U->>W: Simpan (FG Builder or RM dialog)
  W->>A: POST /api/app/item/{type}
  A->>A: requirePerm item:{type}:write, validate shared schema
  A->>D: transaction: find or create category, insert item
  D-->>A: P2002 on sku → 409 SKU_TAKEN
  A-->>W: 201 item
  A->>A: logActivity
```

Create with a new category: the category insert and the item insert run in one transaction. A parallel create of the same category name catches P2002 on `slug` and reads the existing row (as `lib/get-or-create.ts`).

SKU uniqueness: the unique key decides (AB1). The service maps P2002 on `sku` through `src/lib/prisma-errors.ts` to 409 `SKU_TAKEN`; there is no check-then-act.

## Import

1. Preview parses the CSV, validates each row with the shared row schema, and finds each SKU in `items` (one query for all SKUs, no N+1). Row result: `baru` (new SKU), `update` (live, same type), `pulihkan` (in Trash, same type, README A4), or a row error (other type, invalid field).
2. Execute queues one job with `jobId` = `import_id` (J03). A Redis `SET NX` lock on `import_id` refuses a second execute with 409 `IMPORT_RUNNING` (AB5); the lock is released in `finally`.
3. The worker re-reads each SKU under a row lock at execute time, applies the row, and records the counts. One bad row does not stop the others.

## Jobs and cross-module calls

| Name | Queue (`src/config/queue.ts`) | Trigger | Lock / idempotency key | Retry | Status |
|---|---|---|---|---|---|
| `item-import` | `ITEM_IMPORT` (new) | import execute | `jobId` = `import_id`; Redis `SET NX` `item-import:<import_id>` | 3 times, exponential backoff | planned |
| `item-retention` | `ITEM_RETENTION` (new), repeatable daily | cron | fixed `jobId`; Redis `SET NX` `item-retention` | 3 times, exponential backoff | planned |

The retention job moves rows in batches: copy to `items_archive` and delete from `items` in one transaction per batch. It is the first `_archive` table in the codebase (no precedent to copy).

Cross-module calls: none. No other module reads or writes items in this slice (BR18). The permission grant (BR15) is a data migration on `roles.permissions`, as `prisma/migrations/20260804000000_backfill_stock_permission_keys`.
