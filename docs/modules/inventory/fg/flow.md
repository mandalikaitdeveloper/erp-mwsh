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
