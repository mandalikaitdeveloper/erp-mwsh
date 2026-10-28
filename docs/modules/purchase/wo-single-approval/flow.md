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
  ORD -->|amend key: ORDERED or PARTIALLY_RECEIVED| ORD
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
  PARTIALLY_RECEIVED --> PARTIALLY_RECEIVED: amend (amend key)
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
| `expected_delivery_date` | Not set on the PO header. A line date is optional and overrides the header for that line. |
| `payment_terms` | No term, or Σ terms ≠ supplier payable |
| `charges` | No charge row and the "tanpa biaya tambahan" flag is not set |
| `vat` | No `INPUT_VAT` charge and the "non-PPN" flag is not set |

The two flags are non-null booleans with default `false` on `PurchaseOrder` (see
[data.md](data.md)). `false` means "no explicit choice". The gate passes `charges` when a charge
row exists or `no_additional_charges = true`, and `vat` when an `INPUT_VAT` charge exists or
`vat_exempt = true`. A third state is not needed.

## Bulk WO approval

Set-based, no query per row (D09). One transaction:

```mermaid
sequenceDiagram
  participant U as Planner
  participant S as candidates.service
  participant DB as Postgres
  U->>S: POST /po/candidates/<category>/work-order/approve-bulk (rows[])
  S->>DB: RM rows of the category bucket, FOR UPDATE, id order (one query)
  S->>DB: WO rows by id, FOR UPDATE, id order (one query)
  S->>DB: period status for the (rm, month, year) set (one query)
  S->>DB: latest valid exchange-rate snapshot (one query)
  S->>S: classify each row in memory: ok, or error code
  S->>DB: UPDATE rm_work_orders FROM unnest(ok ids, versions) WHERE status = DRAFT AND version = expected
  S->>DB: createMany change rows APPROVED for the updated ids
  S-->>U: results[] (approved | error code + message)
```

- Classification codes per row: `NOT_IN_SCOPE` (403), `NOT_FOUND`, `STALE_RM_WORK_ORDER`,
  `NOT_DRAFT`, `RM_PERIOD_FINALIZED`. They match the single-row errors
  (`forecast/rm/internal/rm-work-order.shared.ts:47-88`). The single-row path does not refuse a
  WO with an open correction, so the bulk path does not either; the UI only offers rows without one.
- The `UPDATE … WHERE version = expected` returns the ids it changed; a row missing from that set
  is reported `STALE_RM_WORK_ORDER`. The pattern is the PO approval batch update of #177
  (`po/approval/approval.service.ts`).
- Rows lock in id order, the same order as the single-row path, so two calls cannot deadlock.
- The single-row endpoint keeps `approveWorkOrderWithClient`. Both paths share the period
  predicate and the snapshot query, so the rules cannot drift.
- Partial success (README BR2): failed rows are not written; valid rows are written in the same batch.
