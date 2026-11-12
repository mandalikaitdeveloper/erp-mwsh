# Manual PO draft idempotency — data

No new model and no migration. Source of columns: `apps/api/prisma/schema.prisma`.

## Changes

| Model | Change | Reason | Status |
|---|---|---|---|
| `PurchaseCandidateDraftRequest` (`purchase_candidate_draft_requests`) | New scope value `po-draft:<actor id>` next to `candidate-draft:<category>:<actor id>`. A model comment says the table holds the keys of every draft create | README BR2, BR3, SOP D-names | implemented |

```mermaid
erDiagram
    PurchaseOrder ||--o{ PurchaseCandidateDraftRequest : "created by"
    PurchaseCandidateDraftRequest {
        string idempotency_scope "candidate-draft:... or po-draft:<actor>"
        uuid idempotency_key "unique with scope"
        string request_hash "sha256 of the body without the key"
        string po_id "FK, ON DELETE CASCADE"
    }
```

## Delete strategy

A key row has no own delete. It goes with its PO (cascade, README BR9). A DRAFT delete is a hard
delete with `PurchaseOrderDeletionAudit`; the key row has no audit value.
