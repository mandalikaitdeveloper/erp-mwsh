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
| any → any status (edit) | `item:{type}:write` | item is live, of the path type, and `version` = the sent `version` | `version` + 1; activity log | implemented |
| any → any status (bulk status) | `item:{type}:write` | every item is live and of the path type, under the row lock | `version` + 1 per item; activity log | implemented |
| live → Trash | `item:{type}:delete` | item is live | `deleted_at` = now; `version` + 1; activity log | implemented |
| Trash → live (restore) | `item:{type}:delete` | item is in Trash | `deleted_at` = null; `version` + 1; activity log | implemented |
| Trash → deleted (Clean Trash) | `item:{type}:delete` | items of the type in Trash | rows deleted; SKUs free (BR2); activity log with the count and SKUs | implemented |
| Trash → archive (retention) | retention job | in Trash for 90 days | row copied to `items_archive`, then deleted | implemented |

A state change is one conditional write (D12): `updateMany` with the id, the type, the expected `deleted_at` state, and (edit only) the expected `version`, then check `count`. On a count of 0, the service reads the row once: no row of the path type → 404; a stale `version` → 409 `STALE_VERSION`; a wrong Trash state → 409 `CONFLICT`.

Bulk status sets one value on many items, so it has no expected version. In one transaction (D14), it locks the item rows in id order (`SELECT … FOR UPDATE`), checks that each is live and of the path type, and updates them in one statement. A missing or trashed item refuses the whole batch with 409 and the list of SKUs, as the FG bulk status.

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
2. Execute queues one job with `jobId` = `import_id` (J03). BullMQ keeps one job per id, so a repeat execute, while the job runs or after it finished, answers 202 with the same job and adds no effect (AB5). The preview and the job result stay in Redis for 1 hour; after that, execute and status answer 404. The worker takes a Redis `SET NX` lock `item-import:<import_id>` and releases it in `finally`, so a retried job never runs twice at once.
3. The worker processes the rows in batches of 500. Each batch is one transaction (D14) with a fixed number of queries and none per row (D09):
   1. One `SELECT … WHERE sku = ANY(<batch SKUs>) ORDER BY id FOR UPDATE` locks the existing items of the batch.
   2. It classifies each row again against the locked rows (the state can differ from the preview).
   3. One find-or-create for the distinct category names of the batch.
   4. One insert for the new SKUs (`INSERT … SELECT FROM unnest(…) ON CONFLICT (sku) DO NOTHING RETURNING sku`). A SKU that a parallel writer took between the lock and the insert is not returned: that row becomes a row error, not a lost write.
   5. One update for the update and restore rows (`UPDATE … FROM unnest(…)`), with `version` + 1.
   One bad row does not stop the others. A failed batch rolls back as a whole; its rows become row errors and the next batch continues. The counts go to the job status (api.md → Import status).

## Jobs and cross-module calls

| Name | Queue (`src/config/queue.ts`) | Trigger | Lock / idempotency key | Retry | Status |
|---|---|---|---|---|---|
| `item-import` | `ITEM_IMPORT` (new) | import execute | `jobId` = `import_id`; Redis `SET NX` `item-import:<import_id>` | 3 times, exponential backoff | implemented |
| `item-retention` | `ITEM_RETENTION` (new), repeatable daily | cron | fixed `jobId`; Redis `SET NX` `item-retention` | 3 times, exponential backoff | implemented |

The retention job moves rows in batches: in one transaction per batch, it locks the candidate rows (`SELECT … WHERE deleted_at < now() - 90 days ORDER BY id FOR UPDATE`), copies them to `items_archive`, and deletes them with the same age condition. A parallel restore either waits for the batch (then finds no row: 404) or commits first (then PostgreSQL re-checks the locked row, `deleted_at` is null, and retention skips it). A held-lock race test covers both orders. It is the first `_archive` table in the codebase (no precedent to copy).

Cross-module calls: none. No other module reads or writes items in this slice (BR18). The permission grant (BR15) is a data migration on `roles.permissions`, as `prisma/migrations/20260804000000_backfill_stock_permission_keys`.

## S3a-1 delta (production recipe)

Designed by [production/recipe/flow.md](../production/recipe/flow.md) (BR26, BR30, BR36). Status: implemented on the branch, QA pending.

| Transition | Change | Guard |
|---|---|---|
| live → Trash with the recipe (FG, `delete_recipe=true`) | One transaction: lock the FG item row `FOR UPDATE`, check it is live and that the sent `version` matches (else 409 `STALE_VERSION`), hard delete the recipe header (lines by `Cascade`), then the existing conditional write of `deleted_at` with one `version` + 1. One activity log row names both. The 403 check for `production:recipe:write` runs before the transaction. Without `delete_recipe`, the Trash is unchanged and the recipe stays. See [Trash with the recipe](../production/recipe/flow.md#trash-with-the-recipe-br36) |
| Trash → deleted (permanent delete) | Under the Trash row lock, the reasons are read in this order: issuance, FG recipe (409 `ITEM_HAS_RECIPE`), use as a component (409 `ITEM_IN_RECIPE`). The Restrict foreign keys stay the last guard and answer a generic 409 `CONFLICT` |
| Trash → deleted (Clean Trash) | Skips the rows with a recipe or a use as a component, as it skips issuance. The activity log names the count of each reason |
| Trash → archive (retention) | The candidate query skips an item that has a recipe or is a component |
| item edit, bulk set, item import (`plan_purchase` off) | A component of a live recipe is refused with 409 `COMPONENT_USED_IN_RECIPE` (BR30), under the item row lock |

The item feature reads the recipe tables only through `src/lib/recipe-usage.ts` and SQL `EXISTS`. It never imports the recipe service. F2 (planned, [plan](../../plans/2026-12-07-item-fg-builder-recipe.md)): the FG create and edit with `recipe` write the recipe through `src/lib/recipe-write.ts`, in their own transaction, with the advisory lock first ([production/recipe/flow.md → F2 delta](../production/recipe/flow.md)).

## S1b delta (item issuance)

Trash → deleted (Clean Trash) and Trash → archive (retention) skip items that have issuance; a permanent delete of such an item answers 409 `ITEM_HAS_ISSUANCE`. Implemented by the S1b plan; design in [issuance/flow.md](issuance/flow.md#item-delete-paths-br13).
