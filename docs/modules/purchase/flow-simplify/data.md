# Purchase — Data

Status: implemented. See the locked policy models in [Prisma schema](../../../../apps/api/prisma/schema.prisma).

## Records and ownership

| Record | Owner | Purpose | Delete strategy |
|---|---|---|---|
| PO approval policy | Purchase settings | One deployment-wide override with a revision. Use the deployment setting until the first change. | No delete action |
| PO approval policy change | Purchase settings | Record the actor, reason, timestamp, revision, and before and after modes in the settings transaction. | Append only |
| Activity log | Activity log | Record the settings action after the transaction succeeds. | Existing retention |
| RM Work Order and PO allocation | Forecast and Purchase | Keep WO source, approval, and credited draft quantity. Derive remaining quantity from current allocations. | Existing lifecycle |
| Purchase Order and Approval | Purchase | Keep existing PO state, snapshots, approval history and pending decisions. | Existing draft audit; keep posted records |
| QC Incoming and lot | QC | Provide receipt progress to Purchase. Use current links and permissions. | Existing lifecycle |

```mermaid
erDiagram
  RM_WORK_ORDER ||--o{ PO_WORK_ORDER_ALLOCATION : supplies
  PURCHASE_ORDER ||--|{ PURCHASE_ORDER_ITEM : contains
  PURCHASE_ORDER_ITEM ||--o{ PO_WORK_ORDER_ALLOCATION : tracks
  PURCHASE_ORDER ||--o{ PURCHASE_APPROVAL : records
  PURCHASE_ORDER ||--o{ QC_INCOMING : references
```

## Normalization

| Value | Authoritative source | Rule |
|---|---|---|
| Effective approval mode | Persisted approval override; deployment configuration before first change | One mode and revision per deployment |
| Policy history | PO approval policy change | Commit the policy value and history together |
| Ordered quantity, price, and totals | PO and existing snapshots | Keep server computation authoritative |
| Supplier remainder and QC progress | Current coverage queries | Do not store a copy in the Purchase UI |
| Work Order remainder | Existing eligibility and allocation rules | Keep server quantity checks at write time |

The migration creates the override storage without replacing each deployment's current mode. Bind the default singleton identity at the database boundary. Use the current deployment flag as the inherited value. Persist an override only for a successful mode change. No existing pending PO is rewritten.

For substring supplier-name search, restore a trigram index. The initial `suppliers_name_trgm` was dropped in `apps/api/prisma/migrations/20260629044532_inventory_rm_init/migration.sql:5`.
