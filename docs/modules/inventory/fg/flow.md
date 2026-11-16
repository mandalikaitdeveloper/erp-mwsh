# Bulk FG status flow

> Item master (2026-11): an FG is an item with an active FG role. `finish_goods` and `fg_stocks` are frozen; the menu reads `items`, `finish_good_details`, and `item_stocks`. The pair, `paired_fg_id`, the paired RM endpoints, the paired stock setting, and the FG statuses `PENDING` and `FAVOURITE` are removed ([item master](../item-master/README.md): IM1, IM2, IM3, IM8). Text below that names them describes the state before the release.

Status is implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)). See the [business rules](README.md#business-rules).

```mermaid
flowchart TD
  Select[Select FG in Daftar Produk] --> Confirm[Choose a status and confirm]
  Confirm --> Lock[Lock selected live FG by ID]
  Lock --> Guard[Find unavailable FG and protected changes]
  Guard --> Blocked{Any blockers?}
  Blocked -->|Yes| Reject[Return the blockers and reject the batch]
  Blocked -->|No| Save[Save changed statuses in one transaction]
  Save --> Report[Log the action and refresh the list]
```

The service checks Prodev membership after locking the FG rows. Follow the [Prodev lock order](../../prodev/README.md#business-rules).

Use Prisma `updateMany` to keep the integration catalog timestamp current for changed FG.

Use the same cache invalidation as the existing FG status action.

## Trash and restore with the paired RM

Status is implemented ([plan](../../../plans/2026-11-11-fg-trash-paired-rm.md)). See the [business rules](README.md#business-rules) T1–T7.

```mermaid
flowchart TD
  Del[DELETE /inventory/fg/:slug] --> LockFG[Lock the live FG row]
  LockFG --> Prodev[Prodev open-member guard]
  Prodev --> LockRM[Lock the paired RM row FOR UPDATE]
  LockRM --> Live{RM live?}
  Live -->|No| OnlyFG[Trash the FG only]
  Live -->|Yes| InUse{Another live FG recipe uses the RM?}
  InUse -->|Yes| Refuse[409 FG_PAIRED_RM_IN_USE, nothing written]
  InUse -->|No| Both[Trash the FG and the RM, remove the anchor group item]
  OnlyFG --> After[After commit: FG and RM sheet jobs, activity log]
  Both --> After
```

The restore locks the trashed FG row, writes it, then locks and restores its trashed paired RM in the same transaction.
An FG import in `update` mode does the same for each FG that it revives from Trash (T7, [plan](../../../plans/2026-11-12-fg-import-revive-paired-rm.md)). It reads `deleted_at` under the FG row lock, and the pair check already locks the paired RM rows (P13). After the chunk commits, it enqueues one RM sheet upsert per restored RM.
A deadlock or serialization failure answers 409 (README AB9).
The web app refreshes the FG caches and the RM list caches after a delete or restore. It keeps the RM forecast run status, as `invalidateRecipeBom` already refreshes the other RM forecast queries.

## Pair an FG with an RM

Status is implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)). See the [business rules](README.md#business-rules) P1–P9.

```mermaid
flowchart TD
  Req[POST /inventory/fg/:slug/paired-rm] --> LockFG[Lock the live FG row]
  LockFG --> Paired{FG has a paired RM?}
  Paired -->|Yes| R1[409 FG_ALREADY_PAIRED]
  Paired -->|No| Mode{Mode}
  Mode -->|EXISTING| LockRM[Lock the RM row]
  LockRM --> Valid{Live, not is_others, unpaired, same unit?}
  Valid -->|No| R2[404, 422, 422 PAIR_UNIT_MISMATCH, or 409 RM_ALREADY_PAIRED]
  Valid -->|Yes| Link[Set paired_fg_id]
  Mode -->|NEW| Fit{FG has a unit and code <= 50 chars?}
  Fit -->|No| R5[422]
  Fit -->|Yes| Barcode{An RM has the FG code as barcode?}
  Barcode -->|Yes| R3[409 RM_BARCODE_TAKEN]
  Barcode -->|No| Create[createRMWithParams with paired_fg_id]
  Link --> Recipe{Recipe has the RM?}
  Create --> Recipe
  Recipe -->|Yes| Done[Commit]
  Recipe -->|No| Prodev{Open Prodev member?}
  Prodev -->|Yes| R4[409, nothing written]
  Prodev -->|No| Add[Add the item, quantity 1] --> Done
  Done --> After[After commit: RM sheet job, activity log]
```

A deadlock or serialization failure answers 409 (README P10), the same as the trash flow.
The web app refreshes the FG caches, the RM list caches, and the recipe BOM caches (`invalidateRecipeBom`) after a pair.

## Delete with or without the paired RM

Status is implemented ([plan](../../../plans/2026-11-12-fg-pair-create-delete-option.md)). See the [business rules](README.md#business-rules) TD1–TD4.

```mermaid
flowchart TD
  Del[DELETE /inventory/fg/:slug?trash_paired_rm] --> LockFG[Lock the live FG row, Prodev guard]
  LockFG --> LockRM[Lock the paired RM row]
  LockRM --> Opt{trash_paired_rm}
  Opt -->|true| Old[T1-T3, T5 as today]
  Opt -->|false| Rel[Trash the FG only; clear paired_fg_id; remove the anchor group item]
  Old --> After[After commit: sheet jobs, activity log]
  Rel --> After
```

The pair at create runs inside the FG create transaction: create the FG row, then the pair steps of "Pair an FG with an RM" with the new FG.
