# Bulk FG status flow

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

Status is implemented ([plan](../../../plans/2026-11-11-fg-trash-paired-rm.md)). See the [business rules](README.md#business-rules) T1–T6.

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
A deadlock or serialization failure answers 409 (README AB9).
The web app refreshes the FG caches and the RM list caches after a delete or restore. It keeps the RM forecast run status, as `invalidateRecipeBom` already refreshes the other RM forecast queries.
