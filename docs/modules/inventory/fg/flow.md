# Bulk FG status flow

Status is planned. See the [business rules](README.md#business-rules).

```mermaid
flowchart TD
  Select[Select FG in Daftar Produk] --> Confirm[Choose a status and confirm]
  Confirm --> Lock[Lock selected live FG by ID]
  Lock --> Validate{All selected FG available?}
  Validate -->|No| Reject[Reject batch]
  Validate -->|Yes| Guard{Prodev allows all status changes?}
  Guard -->|No| Reject
  Guard -->|Yes| Save[Save changed statuses in one transaction]
  Save --> Report[Log the action and refresh the list]
```

The service checks Prodev membership after locking the FG rows. Follow the [Prodev lock order](../../prodev/README.md#business-rules).

Use the same cache invalidation as the existing FG status action.
