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
| `items[i].manual_reason` | BR6: WO line whose quantity differs from the open WO quantity, and no reason. The open quantity uses the reserved-quantity query of the allocation guard (`po/po.service.ts:1158`), read once for all lines. |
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

Set-based, no query per row (D09). One transaction. The lock order is the single-row order
(`candidates.service.ts:351-375`, then `rm-work-order.shared.ts:35-58`): RM row `FOR UPDATE`,
period `FOR SHARE`, WO `FOR UPDATE`.

```mermaid
sequenceDiagram
  participant U as Planner
  participant S as candidates.service
  participant DB as Postgres
  U->>S: POST /po/candidates/<category>/work-order/approve-bulk (rows[])
  S->>DB: 1. WO ids → rm_id, month, year (plain read, all sent ids)
  S->>DB: 2. RM rows of those rm_ids, FOR UPDATE, id order
  S->>DB: 3. preferred supplier of those RMs (one query)
  S->>DB: 4. rm_forecasts for the (rm, month, year) set, FOR SHARE, id order
  S->>DB: 5. WO rows by id, FOR UPDATE, id order
  S->>DB: 6. latest valid exchange-rate snapshot (one query)
  S->>S: classify each row in memory
  S->>DB: 7. UPDATE rm_work_orders FROM unnest(ok ids, versions) WHERE status = DRAFT AND version = expected RETURNING id
  S->>DB: 8. createMany change rows APPROVED for the returned ids
  S-->>U: results[] per sent row
```

Classification, in this order, per sent row:

| Check | Result code | Source of the rule |
|---|---|---|
| WO id not found in step 1 | `NOT_FOUND` | single-row 404 |
| RM deleted, or its preferred supplier is not exactly one supplier of the route category | `NOT_IN_SCOPE` (403) | `assertCandidateScope` |
| Period `FINALIZED` | `RM_PERIOD_FINALIZED` | `assertWorkOrderPeriodOpen` |
| `version ≠ expected_version` | `STALE_RM_WORK_ORDER` | single-row 409 |
| `status ≠ DRAFT` | `NOT_DRAFT` | single-row 400 |
| Not returned by the step 7 update | `STALE_RM_WORK_ORDER` | concurrent change |

- Step 1 loads every sent id, so a WO of another category is `NOT_IN_SCOPE`, not `NOT_FOUND`.
- Steps 2, 4, and 5 lock in id order. A single-row call locks one RM, then its period, then its
  WO, so it cannot form a cycle with a bulk call. Two bulk calls lock in the same order.
- The single-row path does not refuse a WO with an open correction, so the bulk path does not
  either; the UI only offers rows without one.
- The single-row endpoint keeps `approveWorkOrderWithClient`. Both paths share the period
  predicate and the snapshot query in `rm-work-order.shared.ts`, so the rules cannot drift.
- Partial success (README BR2): failed rows are not written; valid rows are written in the same batch.
