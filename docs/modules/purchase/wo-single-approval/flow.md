# One approval at the WO — flows

## WO to published PO

```mermaid
flowchart LR
  REC[Recommendation / Purchase Draft] -->|select rows| BULK[Approve terpilih]
  BULK --> WOA[WO APPROVED]
  WOA -->|Tambah ke PO| DRAFT[PO DRAFT]
  DRAFT -->|edit qty: extra manual qty needs reason| DRAFT
  DRAFT -->|Terbitkan / Ajukan| GATE{Completeness gate}
  GATE -->|missing| E422[422 PO_INCOMPLETE]
  GATE -->|ok, flag ON| PEND[PENDING_APPROVAL]
  GATE -->|ok, flag OFF| ORD[ORDERED + nomor PO]
  PEND -->|approve: gate again| ORD
  PEND -->|minta koreksi| DRAFT
  ORD -->|amend key| ORD
```

## PO states

```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> PENDING_APPROVAL: submit, flag ON, gate ok
  DRAFT --> ORDERED: submit, flag OFF, gate ok (planned)
  PENDING_APPROVAL --> ORDERED: approve, gate ok
  PENDING_APPROVAL --> DRAFT: request correction
  ORDERED --> ORDERED: amend (amend key)
  ORDERED --> PARTIALLY_RECEIVED
  PARTIALLY_RECEIVED --> RECEIVED
  ORDERED --> CANCELLED
```

The receipt and cancel states do not change. Source: legacy `docs/App/purchase/business-flow.md` §2.

## Submit with the flag off

```mermaid
sequenceDiagram
  participant U as Purchasing staff
  participant S as approval.service
  participant DB as Postgres
  U->>S: POST /:slug/submit (expected_version)
  S->>DB: PO row FOR UPDATE, status DRAFT, version
  S->>S: completeness gate
  S->>DB: approval row (submitted_by = decided_by = actor, note "approval nonaktif")
  S->>S: same steps as approve: commitment checks, line snapshots, rate lock
  S->>DB: po_number, ORDERED, change row SUBMITTED + APPROVED
  S-->>U: PO detail
```

The hierarchy check (BR1 of [../README.md](../README.md)) and the SoD check do not run on this path.
The approve path and the flag-off submit path call one shared function, so the steps cannot drift.

## Completeness gate

One pure function in the approval feature returns the list of missing fields. Submit and
approve both call it inside the transaction, after the PO row lock.

| Field key | Missing when |
|---|---|
| `supplier` | Supplier inactive or missing |
| `items` | No item, or a line with `ordered_qty ≤ 0` or `unit_price ≤ 0` |
| `items[i].manual_reason` | BR6 (WO line with extra manual quantity and no reason) |
| `items[i].override_reason` | Price differs from the master price and no reason (existing rule) |
| `currency` / `exchange_rate` | Non-IDR PO without a valid rate |
| `destination_warehouse` | Not set |
| `expected_delivery_date` | Not set on the PO and not on every line |
| `payment_terms` | No term, or Σ terms ≠ supplier payable |
| `charges` | No charge row and the "tanpa biaya tambahan" flag is not set |
| `vat` | No `INPUT_VAT` charge and the "non-PPN" flag is not set |

ASSUMPTION: the two flags are new nullable booleans on `PurchaseOrder`, written by the draft
editor (see [data.md](data.md)).

## Bulk WO approval

```mermaid
sequenceDiagram
  participant U as Planner
  participant S as candidates.service
  participant DB as Postgres
  U->>S: POST /po/candidates/<category>/work-order/approve-bulk (rows[])
  loop each row (sorted by work_order_id)
    S->>DB: savepoint
    S->>S: bucket scope + approveWorkOrderWithClient
    alt ok
      S->>DB: release savepoint
    else error
      S->>DB: rollback to savepoint, keep error code
    end
  end
  S-->>U: results[] (approved | error code + message)
```

One transaction with a savepoint per row. Rows are sorted by id so two bulk calls lock in the same
order. ASSUMPTION: continue per row (README BR2).
