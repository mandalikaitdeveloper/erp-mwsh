# Production — Resep (BOM) — Flows

Slice S3a-1. Requirements: [README.md](README.md). API: [api.md](api.md). Data: [data.md](data.md). Screens: [ui.md](ui.md). Status of every row: implemented on the branch `feature/item-recipe` (QA pending).

## Recipe lifecycle

```mermaid
stateDiagram-v2
  [*] --> NoRecipe: FG item exists
  NoRecipe --> HasRecipe: save, or import (1 or more lines)
  HasRecipe --> HasRecipe: save, or import (replace or append)
  HasRecipe --> NoRecipe: delete
```

| Transition | Who | Guard | Side effects | Status |
|---|---|---|---|---|
| NoRecipe → HasRecipe | `production:recipe:write` (save, import job) | FG item live, status ACTIVE or DISCONTINUE (BR5); `version` matches (save, BR33); components eligible (BR6); no loop (BR34) | header and lines inserted; item `version` + 1; activity log CREATE | implemented |
| HasRecipe → HasRecipe | same | same | lines replaced (save, Replace) or appended (Append); item `version` + 1; activity log UPDATE | implemented |
| HasRecipe → NoRecipe | `production:recipe:write` | FG item live, status ACTIVE or DISCONTINUE | header deleted, lines by `Cascade`; item `version` + 1; activity log DELETE | implemented |
| HasRecipe → NoRecipe (Trash choice) | `item:fg:delete` and `production:recipe:write` | the FG item is live; the sent `version` matches (BR36) | header deleted, lines by `Cascade`, and the FG item moves to Trash in the same transaction; item `version` + 1 once; one activity log row DELETE that names both | implemented |

An FG item in Trash takes no recipe change (BR5), except the recipe delete that the Trash transaction runs itself (BR36). When the user answers "tidak" at the Trash time, the recipe of the trashed FG item stays, and it blocks the permanent delete (BR26). The way out for such an item: restore the FG item, delete its recipe, then move it to Trash again, or answer "ya" at that Trash (the 409 text of ui.md says so).

## Save

```mermaid
sequenceDiagram
  participant U as PPIC
  participant W as Web (edit sheet)
  participant A as API
  participant D as Postgres
  U->>W: Simpan
  W->>A: PUT /api/app/production/recipe/:item_id (version, description, items)
  A->>A: requirePerm write, bodyLimit, validate shared schema
  A->>D: transaction
  D-->>A: advisory lock PRODUCTION_RECIPE_GRAPH
  D-->>A: SELECT the FG item and every component FROM items ORDER BY id FOR UPDATE
  A->>A: checks: FG, version, components, loop
  A->>D: upsert header, delete old lines, insert new lines
  A->>D: UPDATE items SET version = version + 1 WHERE id AND version = sent
  A-->>W: 200 detail
  A->>A: logActivity CREATE or UPDATE
```

Lock order (D14), the same for the save and for an import chunk:

1. The transaction advisory lock `PRODUCTION_RECIPE_GRAPH` (a new key in `src/lib/locks.ts`, `takeDomainLock`, first statement of the transaction). It serializes every writer that can add an edge to the recipe graph (README ARC answer 6).
2. One statement `SELECT … FROM items WHERE id IN (<FG item, every component>) ORDER BY id FOR UPDATE`. The same id order and the same strength as the bulk writers of the item feature (`item-plan-purchase.shared.ts:46`, `item-others.shared.ts:29`, `item-status.shared.ts:30`), so no pair of writers takes the rows in opposite order. A mix of `FOR SHARE` for components and `FOR UPDATE` for the FG item would deadlock with a bulk writer that holds a component and waits for the FG item (L061, L346).
3. The inserts of lines take `FOR KEY SHARE` on the referenced items, which the held `FOR UPDATE` already covers.

Checks, each under the locks above (L233):

| Check | Lock | Error |
|---|---|---|
| The FG item exists, is live, of type FG, status ACTIVE or DISCONTINUE | item row `FOR UPDATE` | 404 `ITEM_NOT_FOUND` (BR5) |
| The sent `version` equals `items.version` | item row `FOR UPDATE` | 409 `STALE_VERSION` (BR33, D12) |
| Every component exists, is live, has Others off, is an RM item or an FG item with `plan_purchase`, and is not the FG item | component rows `FOR UPDATE` | 400 `INVALID_RECIPE_COMPONENT` with `details.lines[]` (BR6, BR11, L354: the read of `deleted_at`, `is_others`, `type`, `plan_purchase` happens after the lock) |
| No loop | the advisory lock | 400 `RECIPE_LOOP` (BR34) |

A parallel Trash of a component (`changeTrashState`, one `UPDATE` that takes the row lock) waits for the save, then trashes the row: the line becomes "tidak valid" (BR11 allows it). A Trash that commits first makes the save answer 400 (AB5). A parallel bulk "Rencanakan Pembelian" off on a component takes the same rows in the same order: either it commits first and the save answers 400 `NOT_BOUGHT`, or the save commits first and the bulk answers 409 `COMPONENT_USED_IN_RECIPE` (AB15). Two saves of one recipe serialize on the advisory lock; the second one with an old `version` answers 409 (AB4).

The conditional bump `UPDATE items SET version = version + 1, updated_by = <actor> WHERE id = <FG> AND version = <sent>` runs last; a count other than 1 cannot happen under the lock, and it throws 409 `STALE_VERSION` as the last guard (D12). The save writes `updated_by` of the recipe and the lines from the token (S10). The controller writes the activity log after the commit: CREATE when the recipe had no lines, otherwise UPDATE (BR9, S02).

## Loop check (BR34)

One recursive query per save, run after the locks. It starts from the components of the new lines and follows the stored lines downward, ignoring the stored lines of the FG item being saved (they are replaced):

```text
WITH RECURSIVE reach(item_id, chain) AS (
  SELECT component, ARRAY[fg, component] FROM <the new components>
  UNION ALL
  SELECT l.component_item_id, reach.chain || l.component_item_id
  FROM production_recipe_lines l JOIN reach ON l.recipe_item_id = reach.item_id
  WHERE l.recipe_item_id <> fg AND cardinality(reach.chain) < 100
) SELECT chain FROM reach WHERE item_id = fg LIMIT 1
```

A row means a loop: the answer is 400 `RECIPE_LOOP` with `details.chain[]` mapped to SKUs by one more query. The stored graph is acyclic (every write passes this check), so the recursion ends; the depth bound is a guard against corrupt data. The own-item line is the loop of length 1 and has its own CHECK (data.md).

Why a global lock: two saves that each close half of a loop can hold disjoint rows. For a loop `n1 → n2 → n3 → n4 → n1` with the edges `n2 → n3` and `n4 → n1` stored, one save adds `n1 → n2` and another adds `n3 → n4`. They lock `{n1, n2}` and `{n3, n4}`, each sees no loop, and both commit a loop. Row locks on the endpoints are not enough. The advisory lock serializes all graph writers. The recipe writes are rare (255 recipes today), so the wait is short. An import chunk holds the lock for one chunk (about 500 rows), and a sheet save during an import waits at most that long.

## Delete

One transaction: lock the FG item row `FOR UPDATE` (no advisory lock: removing edges cannot close a loop), check it as in the save (404), then `DELETE FROM production_recipes WHERE item_id = <id>` (the lines go by `Cascade`). A count of 0 answers 404 ("Resep belum ada"). The same transaction increments `items.version` without a check (BR33). The controller writes DELETE to the activity log.

## Trash with the recipe (BR36)

`DELETE /api/app/item/fg/:id?delete_recipe=true&version=<n>`. The item feature owns the transaction; the recipe rows are deleted by one write helper of `src/lib/recipe-usage.ts` (`deleteRecipeOfItem(tx, itemId)`, raw tagged SQL on `production_recipes`). The recipe delete of BR10 calls the same helper, so the delete has one writer. The helper imports no module (A02, A08).

```mermaid
sequenceDiagram
  participant W as Web (Hapus dialog)
  participant A as API (item feature)
  participant D as Postgres
  W->>A: DELETE /api/app/item/fg/:id?delete_recipe=true&version=3
  A->>A: requirePerm item:fg:delete, validate query, hasPerm production:recipe:write else 403
  A->>D: transaction
  D-->>A: SELECT the FG item FROM items WHERE id AND type FOR UPDATE
  A->>A: item live (else 409), version equals 3 (else 409 STALE_VERSION)
  A->>D: DELETE FROM production_recipes WHERE item_id (lines by Cascade)
  A->>D: UPDATE items SET deleted_at, version = version + 1 WHERE id AND deleted_at IS NULL
  A-->>W: 200 item (recipe_line_count 0)
  A->>A: logActivity DELETE: item Trash and recipe deleted (n lines)
```

Lock order and checks (D14, L233):

1. The 403 check reads the token only, before the transaction. It writes nothing and needs no lock.
2. The item row `FOR UPDATE` is the first and only lock. The liveness check (a trashed item answers 409 "Item sudah ada di Trash"), the type check (FG), and the `version` check run under it.
3. The helper then deletes the header. The `Cascade` takes the row locks of the lines. A recipe save of the same FG item needs the same item row `FOR UPDATE` first, so it cannot write lines between steps 2 and 3.
4. One conditional `UPDATE` sets `deleted_at` and increments `version` once. This is the existing `changeTrashState` write; the recipe delete adds no second increment, and the `version` check of step 2 is the only check (the conditional `UPDATE` keeps `deleted_at IS NULL` as its last guard, D12).

No advisory lock: this path only removes edges of the recipe graph, so it cannot close a loop, and the recipe delete of BR10 takes none either. It does not wait for `PRODUCTION_RECIPE_GRAPH` and holds no item row while it would wait for it, so the order "advisory lock first" of the other writers stays true. A recipe save that holds the advisory lock and waits for this item row finishes after this transaction commits, then answers 404 (the item is in Trash) or `STALE_VERSION`, whichever applies first (AB19).

Without `delete_recipe`, the Trash is the existing `changeTrashState` write with no lock and no check of the recipe (BR26). The recipe stays, and the activity log row is the existing one. The log names the recipe only when the Trash deleted it (S02).

The same path rejects, with a 409, an item that is not live, and answers 404 for an RM item or an unknown id (the route is the FG route). A `NEW_LAUNCHING` FG item can have a hidden recipe (its status changed after the recipe was saved). The Trash with `delete_recipe` deletes it too: the recipe delete is a cleanup and does not read the status.

## Item write paths: turning "Rencanakan Pembelian" off (BR30)

Every path that can set `plan_purchase` from true to false on an existing FG item calls one helper, `findRecipeUsage(db, itemIds, { liveRecipesOnly: true })` in `src/lib/recipe-usage.ts` (raw SQL on `production_recipe_lines` joined to the FG item with `deleted_at IS NULL`). The helper imports no module (A08), and the item feature calls it, so no service imports another feature's service (A02).

| Path | Where | Lock | Result |
|---|---|---|---|
| Item edit, and the FG Builder edit (`PUT /api/app/item/fg/:id`) | `updateItem` (`item.shared.ts:301-357`): after the item row `FOR UPDATE` and next to the BR6 check of the supplier rows (step 4) | item row `FOR UPDATE` | 409 `COMPONENT_USED_IN_RECIPE` |
| Bulk set (`PATCH /api/app/item/fg/plan-purchase`) | `bulkChangeItemPlanPurchase` (`item-plan-purchase.shared.ts:37-60`): after the rows lock, with the stored `plan_purchase` added to the locked columns, before the update; one helper call for all items that turn off | rows `FOR UPDATE ORDER BY id` | the whole batch refused, 409 `COMPONENT_USED_IN_RECIPE` with every blocking item |
| Item import (`PLAN PURCHASE` = `FALSE`) | Preview: the row check of `import-purchase.shared.ts:54-59` gets a per-batch `usedAsComponent` set (one query for the SKUs of the file). Worker: `bulk/bulk.upsert.ts:109`, after its `FOR UPDATE` lock, one helper call for the rows that turn off | items `FOR UPDATE ORDER BY id` (existing) | a row error in the preview; a `failed` row in the worker (the batch continues) |

A bought FG item turned on later, or an FG item that is not a component, is never blocked. The check reads recipes of FG items not in Trash (README A6 accepted). A recipe of a trashed FG item does not block; after the restore, its line shows "tidak valid" (BR11).

## Item delete paths (BR26)

| Path | Change | Guard |
|---|---|---|
| Permanent delete (`DELETE /api/app/item/{type}/:id/permanent`, `item-trash.shared.ts:67-90`) | The raw `DELETE … RETURNING` stays the last step. Before it, the same transaction locks the Trash row `FOR UPDATE` and classifies the reason with `EXISTS`: issuance (existing, 409 `ITEM_HAS_ISSUANCE`), then the FG recipe (409 `ITEM_HAS_RECIPE`), then a use as component (409 `ITEM_IN_RECIPE`, with the recipes through the helper). The row lock makes the classification stable: a recipe save locks the same item rows `FOR UPDATE`, and it cannot add a line to a trashed item. The Restrict FK stays the last guard. The old mapping of every Restrict violation to `ITEM_HAS_ISSUANCE` (`item-trash.shared.ts:81-86`) changes to a generic 409 `CONFLICT`, because three FKs can now refuse | row lock + DB FK |
| Clean Trash (`DELETE /api/app/item/{type}/trash`, `cleanItemTrashIn`, `item-trash.shared.ts:96-114`) | The locked `SELECT` gains `EXISTS` columns for the recipe header and the component use. `skipped` counts a row with any of the three reasons; the delete takes the other ids, as today. One count for all reasons (ui.md) | row locks + DB FK |
| Retention (`archiveItemBatch`, `item-retention.service.ts:23-31`) | The candidate query gains `AND NOT EXISTS (SELECT 1 FROM production_recipes WHERE item_id = items.id) AND NOT EXISTS (SELECT 1 FROM production_recipe_lines WHERE component_item_id = items.id)` ("unreferenced rows", D11) | `NOT EXISTS` + DB FK |

Trash, restore, Others, and status changes of an item are not blocked by a recipe (BR26, BR11).

## Import

1. **Preview.** `bodyLimit` 11 MiB before parsing (S06); the file is at most 10 MiB and 50,000 rows. The service parses the CSV (the legacy parser). The parse stops at the first data row over the 50,000 cap, so a larger file is not read to its end (S06). It checks the headers (BR21) and groups the rows by `FG SKU`. A file group over 100 lines is a row error (S22, security F2). The preview has no mode, so it does not check the Append total of stored plus file lines (accepted deviation); the worker checks it (below). It resolves all FG SKUs in one query and all component SKUs in one query (D09), then classifies each group: unknown or excluded FG item, not an FG item, status NEW_LAUNCHING or Trash, unknown or ineligible component, bad quantity or flag, the own-item line (warning or error by the setting, BR29), and a loop (BR34). The loop check in the preview reads the file graph plus the stored lines through one recursive query from the file's components. It uses the weakest reading: for the FG items of the file, the stored lines count as replaced (the Replace reading). A group is an error only when it loops under that reading, and every group of a loop is an error. The chosen mode comes at execute, and execute checks the loop again. The preview takes no row lock; it is advice. The snapshot is stored in Redis for the caller, compressed (`ImportCacheService`, prefix `production-recipe:import`, 300 s). The response carries `payload_hash` (L267).
2. **Execute.** The job payload carries only `import_id`, the actor email, `mode`, `payload_hash`, and the counts `total_fg`, `total_rows`, `orphan_rows` (J04). The groups and the orphan errors stay in the Redis snapshot (the legacy payload also held the orphan errors; they move out). The service takes the Redis request marker (`SET NX`, 1 h) and lock (60 s) of the legacy flow, extends the snapshot TTL to 1 h, and enqueues one job with `jobId` = `import_id` after the marker (J02, J03). When the enqueue fails, the service frees the marker by compare-and-delete: it deletes the key only while the key still holds the value of this request (L364). A retry can then queue the job. A repeat answers 202 with the same job. Another mode answers 409. A foreign session answers 404 (BR20).
3. **Worker** (`production-recipe-import`, concurrency 1, `lockDuration` 60 s). It parses the payload (J06) and works through the groups in chunks of about 500 rows, in order. Each chunk is one transaction (D03, D14) with a fixed number of queries, none per row (D09):
   1. The advisory lock `PRODUCTION_RECIPE_GRAPH`, then one `SELECT … FROM items WHERE id IN (<FG items and components of the chunk>) ORDER BY id FOR UPDATE`.
   2. Skip each group that has a marker in `production_recipe_import_groups`: an earlier run of the same import committed it (security F1). Then re-check each remaining group against the locked rows: the FG item (live, status, FG), every component (live, Others off, RM or bought FG, not the FG itself), the own-item line, the line total (in Append mode, the stored lines plus the file lines must not exceed 100, S22), and the loop against the committed graph plus the accepted groups of the chunk (one recursive query for the chunk, then an in-memory walk). A group that fails becomes `skipped` with its reasons (the result lists them). An own-item line of a bought FG stays a warning (BR29).
   3. Replace: delete the lines of the valid groups. Append: keep them. Upsert the headers with the legacy `ON CONFLICT (item_id)` statement; the import never writes `description` (BR19). Insert the lines with the sequence ids allocated in file order, as `bulk.upsert.ts:151-167` does today, so the order of the file stays the order of the recipe.
   4. One `UPDATE items SET version = version + 1, updated_by = <actor> WHERE id = ANY(<FG ids of valid groups>)` (BR33, no check). In the same transaction, insert one marker row per written group.
   5. Save the group results to the Redis result store of the job (the legacy `import-result.service.ts` pattern), idempotent per group so a retry skips the groups already done.
   A failed chunk rolls back as a whole. BullMQ retries the job 3 times with exponential backoff (5 s); a retry skips the groups in the stored result (J03, J05).
4. **Status.** `GET …/import/status/:import_id` reads the job state, the progress, and the stored result or the job's return value. The result stays one hour (J10, SOP decisions). The execute and the preview write the activity log (S02); the worker writes no extra row.

The import never creates an item (BR22). `not_created_pair_only` counts the recipes of a file whose only valid line was a skipped pair line (BR29): those groups produce no write.

## Reads

| Read | Shape |
|---|---|
| List | One query for the page ids (filters, search through `EXISTS` on lines joined to items, the sort `COALESCE(recipe.updated_at, item.updated_at)`, `LIMIT/OFFSET` inside the ADR 0013 window), one count, one `findMany` with the lines and components, and one grouped query on `item_issuances` (`item_id`, `year`, `month`, `SUM(qty)`) for the four history months of the page's ACTIVE FG items. Every query uses the page ids (no N+1, D09). The reads run in one `REPEATABLE READ` transaction, as the legacy list does |
| Detail | The same item reads for one id, with the item `version` |
| Component detail | One `REPEATABLE READ` transaction: the component, the lines that use it with their FG items (live, ACTIVE), the grouped issuance for those FG items, the preferred supplier row and the category for the commercial block. The line conversion and the totals use the pure helpers of `src/lib/planning/recipe-bom.utils.ts` (`convertFgAllocation`, `createBomTotals`), as the legacy detail does |
| Lookup | `items` with `deleted_at IS NULL`, `is_others = false`, and `type = 'RM' OR plan_purchase`, search on `sku` and `name` (the existing trigram indexes), paged by `take` ≤ 50 |
| Report | The rows of the list query for the scope, counted first against `REPORT_MAX_ROWS` (S18), in a read-only transaction; a selected scope with a changed membership answers 409 (`assertSelectedMembership`) |

## Lock order and the writers of the shared tables (L061, L346)

The recipe save and the import chunk write `items` (the `version` bump) and take row locks on it. Every other writer of `items` takes its locks in an order that the recipe writers respect:

| Writer | Locks, in order |
|---|---|
| Recipe save, import chunk | advisory `PRODUCTION_RECIPE_GRAPH` → `items` rows `FOR UPDATE ORDER BY id` (the FG item and its components) → inserts of lines (`FOR KEY SHARE` on items, already covered) |
| Recipe delete, and Trash with `delete_recipe` | `items` FG row `FOR UPDATE` → delete of the header (`deleteRecipeOfItem`) → for the Trash: the conditional `UPDATE` of the item |
| Item edit (`updateItem`) | supplier rows `FOR KEY SHARE ORDER BY id` → item row `FOR UPDATE` |
| Bulk plan-purchase, others, status | `items` rows `FOR UPDATE ORDER BY id` |
| Item import batch | supplier rows `FOR SHARE ORDER BY id` → `items` rows `FOR UPDATE ORDER BY id` |
| Trash, restore (`changeTrashState`) | the row lock of one `UPDATE` |
| Clean Trash, retention | Trash rows `FOR UPDATE ORDER BY id` |
| Item issuance save | item row `FOR SHARE` → the issuance upsert |

No writer takes the advisory lock while it holds an item row lock, so the advisory lock is always first. A recipe writer never takes supplier locks, and a supplier-first writer never takes the advisory lock, so the pair of the edit and the save cannot wait on each other in a circle. The item feature never imports the recipe service; it reads through `src/lib/recipe-usage.ts` only.

## Jobs and cross-module calls

| Name | Queue (`src/config/queue.ts`) | Trigger | Lock / idempotency key | Retry | Status |
|---|---|---|---|---|---|
| `production-recipe-import` | `PRODUCTION_RECIPE_IMPORT` (new, `${prefix}production-recipe-import`; the legacy `RECIPE_IMPORT` stays) | import execute | `jobId` = `import_id`; Redis marker and lock keys under the prefix `production-recipe:import` | 3 times, exponential backoff 5 s | implemented |
| `item-retention` (existing) | `ITEM_RETENTION` | daily | unchanged | unchanged | implemented (changed query; the job also purges the import group markers older than 7 days) |

Cross-module reads and writes:

| From | To | Kind | Why |
|---|---|---|---|
| `production/recipe` service | `items` (read; write only `version` and `updated_by` through the conditional bump), `item_issuances`, `item_suppliers`, `suppliers`, `item_categories` (read) | Prisma and tagged raw SQL, no service import (A02) | BR9, BR28, BR33 |
| `item` services (edit, bulk, import, trash, retention) | `production_recipes`, `production_recipe_lines` | the helper `src/lib/recipe-usage.ts` and `EXISTS` / `NOT EXISTS` SQL; the DB FKs | BR26, BR30 |
| `item` Trash service (`item-trash.shared.ts`) | `production_recipes` (delete) | the write helper `deleteRecipeOfItem` in `src/lib/recipe-usage.ts`; the only write of the item feature into a production table | BR36 |
| `src/lib/locks.ts` | the new key `PRODUCTION_RECIPE_GRAPH` | `takeDomainLock` | BR34 |
| `src/lib/planning/recipe-bom.utils.ts` | read by the production service | pure functions, unchanged | BR28 |
| `forecast/recipe` and its readers | – | none (BR23) | – |
| Sidebar (`apps/web/src/components/layout/sidebar.config.ts`) | group "Produksi"; old entry relabeled | UI | BR25 |

## Guarantees and cleanup (L233)

| Side effect | Guarantee | If it fails |
|---|---|---|
| Recipe save, delete, import chunk | One transaction; every check under the locks above | The transaction rolls back; no cleanup |
| Activity log | Written by the controller after the commit | A failed log write does not undo the save; the legacy controllers behave the same |
| Import preview snapshot | Redis TTL 300 s, then 1 h after execute | Expires by itself |
| Import request marker and lock | Marker TTL 1 h, lock TTL 60 s, released in `finally` | Expire by themselves; a retry reads the stored result |
| Import request marker, failed enqueue | Freed by compare-and-delete in the same call (L364) | A failed release keeps the marker until its TTL |
| Import group markers (`production_recipe_import_groups`) | Written in the chunk transaction. The worker deletes them when the job succeeds. The daily item retention job purges those older than 7 days | A retry skips the marked groups; a failed import that nobody retries leaves rows until the purge |
| Enqueue after the marker | The job id is the import id, so a repeat adds no second job | A lost enqueue answers 5xx; the marker keeps the same session from running twice, and the user uploads a new file |
| Item version bump | In the save transaction | Rolls back with it |
| Trash with the recipe delete | One transaction: the item row lock, the version check, the header delete, the Trash write. The 403 check comes first and writes nothing | A failure rolls back the recipe delete and the Trash together; no half state |

## F1 delta — unit on recipe lines (ARC, 2026-12-07)

Requirements: README BR37–BR48. Status: implemented ([plan](../../../plans/2026-12-07-item-recipe-line-unit.md)).

### Exact unit math in one place

The pure fraction helper and the tree walk move from `apps/api/src/lib/unit-ratio.ts` and `unit-conversion.service.ts` (`unitValuesInTreeOrder`) to `packages/shared/src/lib/unit-ratio.ts`. The second use (the recipe, and the web preview) moves it to the shared place (AGENTS.md → Coding guidelines 3). `apps/api/src/lib/unit-ratio.ts` keeps its exports and maps a parse error to `BadRequestError`, so the unit-conversion module keeps its behavior. One helper gives, for one item, the ratio of each unit of its conversion to the item unit (`unit_options`).

### Save (changed steps)

1. The advisory lock `PRODUCTION_RECIPE_GRAPH`, then the FG item and every component `FOR UPDATE ORDER BY id` (unchanged).
2. New: `SELECT id FROM unit_conversions WHERE id IN (<conversions of the locked components>) ORDER BY id FOR SHARE`, then one read of their levels. The `FOR SHARE` waits for a running conversion edit (its `UPDATE` holds the row), so the save sees the committed levels.
3. Checks under these locks: the component checks (unchanged), then the unit check: each non-null `unit_id` is in the component's `unit_options`, else 400 `INVALID_RECIPE_UNIT` (BR38). A `unit_id` equal to the item unit becomes null.
4. Write the lines with `unit_id` (unchanged otherwise), bump the version, read the saved detail with the levels already read.

### Conversion edit (BR46)

After the conditional `UPDATE unit_conversions … WHERE id AND version` (it holds the row lock) and before the levels are replaced, one query finds the lines that would lose their unit:

`production_recipe_lines l JOIN items c ON c.id = l.component_item_id WHERE c.unit_conversion_id = <id> AND l.unit_id IS NOT NULL AND l.unit_id <> ALL(<unit ids of the new body>)`, grouped by unit, with the FG SKUs (at most 20) and the count. Any row → 409 `UNIT_IN_RECIPE_LINE`; the transaction rolls back. The helper lives in `src/lib/recipe-usage.ts` (A08: the unit-conversion module imports no production service).

### Item edit (BR47)

In `updateItem`, after the item row `FOR UPDATE` and only when `unit_conversion_id` changes: one query finds the lines of this component with `unit_id IS NOT NULL AND unit_id <> ALL(<units of the new conversion>)` (all non-null units when the conversion is cleared). Any row → 409 `UNIT_IN_RECIPE_LINE`. Same helper as above.

### Races (AB21, AB22)

| Pair | Who waits | Result |
|---|---|---|
| Recipe save vs conversion edit | The save's `FOR SHARE` and the edit's `UPDATE` conflict on the conversion row | Edit first: the save reads the new levels and refuses a removed unit (400). Save first: the edit's line query runs after the save commits and finds the line (409) |
| Recipe save vs item edit of a component | Both take the component row `FOR UPDATE` | Item edit first: the save reads the new `unit_conversion_id` and its levels (400 for a lost unit). Save first: the item edit's line query finds the line (409) |
| Conversion edit vs item edit | An item edit that moves a component to conversion B takes the item row `FOR UPDATE`, then B `FOR SHARE` (`lockConversionUnits`), then reads the levels of B. The edit of B holds its row through its `UPDATE` | Edit of B first: the item edit waits for the share lock, reads the new levels, and refuses a lost unit (409). Item edit first: the edit of B waits, then its line query finds the line (409). Found by the be security review (F1), test AB22c. The base unit change stays guarded as before (unit-conversion D14) |

Every writer takes items before conversions; the conversion edit takes only its own row. No writer holds a conversion row lock and then waits for an item row, so the new locks add no cycle to the table in "Lock order and the writers of the shared tables": the recipe writers take items, then conversions; the conversion edit takes the conversion only.

### Reads

The list, the detail, and the component lookup read the levels of the components' conversions in the same `REPEATABLE READ` read transaction as the lines (one grouped query per page, D09), and compute `quantity_in_item_unit` and `unit_options` with the shared helper. With BR46 and BR47 a stored unit is always in its conversion; a miss is an internal error (500, logged), not a user state. The report reads the levels once per id batch in its read-only transaction.

### Import (changed steps)

- Preview: the parser reads the optional `UNIT` header. The classifier matches each cell against the component's `unit_options` (one query for the conversions and levels of the file's components). A miss is a row error that skips the group (BR45). The snapshot group line stores the resolved `unit_id`, and the fingerprint tuple includes it (api.md → F1 delta → Import `UNIT` cell). The worker writes the stored `unit_id` after its re-check.
- Worker chunk: after the item locks, the same `FOR SHARE` on the conversions and one levels read; each row's unit is checked again (AC102). A refused row skips its group, as the other re-checks.


## F2 delta — Builder save with a recipe (ARC, 2026-12-07)

Requirements: README BR27, BR49–BR55. Status: implemented ([plan](../../../plans/2026-12-07-item-fg-builder-recipe.md)). This answers ARC question 1 (atomic save across features).

### Mechanism (A02, A08)

The recipe write steps move from `production/recipe/recipe-write.shared.ts` and `recipe-loop.shared.ts` into `src/lib/recipe-write.ts` (with the loop check). They are the lock helpers, the component refusals, the unit normalization, the loop check, and the replace of the header and lines. The production recipe service and the item service both call them inside their own transaction. A02 names `src/lib/` (or `@erp/shared`) as the one sharing path between features. A08 holds as its rule text defines it: the file never imports `src/modules/**` (arch B1). The same pattern already holds shared domain primitives in `src/lib/`: `recipe-usage.ts` (F1, BR36), `item-stock-ledger.ts`, `stock-ledger.ts`, `planning/recipe-bom.utils.ts` (README → SOP decisions, F2: A02, A08). It reads no request or token and owns no route. The item service creates the new RM items with its own `createItem` columns logic. No service imports another feature (A02); `src/lib/` imports no module (A08).

Rejected: a production endpoint that also creates the FG item (it would import the item create logic); a copy of the recipe checks in the item feature (two copies of BR6, BR34, BR38).

### Builder save (POST and PUT `/api/app/item/fg` with `recipe`)

```mermaid
sequenceDiagram
  participant U as Editor
  participant W as Web (FG Builder)
  participant A as API (item fg)
  participant D as Postgres
  U->>W: Tambah or Simpan
  W->>A: POST or PUT /api/app/item/fg (item fields, version, recipe)
  A->>A: requirePerm item:fg:write, validate shared schema
  A->>A: hasPerm production:recipe:write; item:rm:write for a new line (403 first, nothing written)
  A->>D: transaction
  D-->>A: advisory lock PRODUCTION_RECIPE_GRAPH
  D-->>A: supplier rows (when the body has suppliers)
  D-->>A: items FOR UPDATE ORDER BY id (the FG item on edit, every existing component)
  A->>A: item checks (live, version, plan purchase, BR30, BR47)
  A->>D: write the FG item (create, or update with version + 1)
  A->>D: create the new RM items
  D-->>A: component conversions FOR SHARE ORDER BY id
  A->>A: component refusals (BR6), units (BR38), loop (BR34, edit)
  A->>D: replace the recipe header and lines (no second version bump)
  A-->>W: 200 or 201 item detail
  A->>A: logActivity rows after the commit
```

### Lock order (changed rows of "Lock order and the writers of the shared tables")

| Writer | Locks, in order |
|---|---|
| Item create or edit with `recipe` (new) | advisory `PRODUCTION_RECIPE_GRAPH` → supplier rows `FOR KEY SHARE ORDER BY id` (when sent) → `items` rows `FOR UPDATE ORDER BY id` (FG on edit, every existing component) → inserts (FG on create, new RM items, lines) → component conversions `FOR SHARE ORDER BY id` |
| Item create or edit without `recipe` | unchanged (no advisory lock) |

The advisory lock stays the first lock of every writer that takes it. The rule "a supplier-first writer never takes the advisory lock" becomes "a writer that takes supplier locks and the advisory lock takes the advisory lock first". A writer with only supplier locks waits on suppliers and then the item row; a Builder save with a recipe holds the advisory lock and waits on the same order. No pair waits in a circle. The new RM items and a new FG item are invisible to other transactions until the commit, so they take no lock.

### Checks under the locks (L233)

| Check | Lock | Error |
|---|---|---|
| The FG item is live, type FG; the sent version equals the stored one (edit) | FG row `FOR UPDATE` | 404, 409 `STALE_VERSION` |
| The FG `sku` and each `new_item.sku` are free | the unique index on `items.sku` decides, no check-then-act (D13, as `rethrowSkuTaken` today) | P2002 rolls back the transaction; one read of the sent SKUs after the rollback names each taken one; 409 `SKU_TAKEN` with one issue `path` per taken SKU (AC55, AB26) |
| Components (BR6), units (BR38), loop (BR34) | the component rows and conversions, the advisory lock | 400 as the recipe save |
| BR30, BR47 on the edited FG item | FG row `FOR UPDATE` | 409 as today |

### Version and activity log

- Create: the FG item starts at version 1 with its recipe. Edit: `updateItem` increments the version once; the recipe step does not call the recipe bump (BR53, A-F2-1).
- After the commit the controller writes: the item row (CREATE or UPDATE, as today); one row per new RM item (CREATE, the item description of an RM create); one recipe row (CREATE when the item had no lines, otherwise UPDATE) with a description of the item feature, for example "Resep <SKU>: 3 bahan". A-F2-2. A failed log write does not undo the save (as today).

### Guarantees and cleanup (F2)

| Side effect | Guarantee | If it fails |
|---|---|---|
| FG item, new RM items, recipe | One transaction (BR27); the 403 checks run before it | Rolls back; nothing saved (AB13) |
| New category or unit created on the fly | Inside the same transaction; the slug race retries once (`retryOnMasterSlugRace`, D13) | Rolls back with the save |
| Activity log rows | After the commit | As today |
