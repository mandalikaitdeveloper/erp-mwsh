# One approval at the WO — flows

> Item master (2026-11): the lock step takes the item rows (sorted by id) instead of the RM row and the paired FG rows; the FG destination needs an active FG role on the line item ([item master flow](../../inventory/item-master/flow.md#locks)). Lines that name a paired FG describe the state before the release.

## WO to published PO

```mermaid
flowchart LR
  REC[Recommendation / Purchase Draft] -->|select rows| BULK[Approve terpilih]
  BULK --> WOA[WO APPROVED]
  WOA -->|Tambah ke PO| DRAFT[PO DRAFT]
  DRAFT -->|edit quantity| DRAFT
  DRAFT -->|Terbitkan / Ajukan| GATE{Completeness gate}
  GATE -->|missing, incl. qty reason BR6| E422[422 PO_INCOMPLETE]
  GATE -->|ok, flag ON| PEND[PENDING_APPROVAL]
  GATE -->|ok, flag OFF| ORD[ORDERED + nomor PO]
  PEND -->|approve: gate again| ORD
  PEND -->|minta koreksi| DRAFT
  ORD -->|amend key: ORDERED or PARTIALLY_RECEIVED| ORD
```

## PO states

Summary of this change only. The full receipt and reversal transitions are in legacy
`docs/App/purchase/business-flow.md` §2 and do not change.

```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> PENDING_APPROVAL: submit, flag ON, gate ok
  DRAFT --> ORDERED: submit, flag OFF, gate ok
  PENDING_APPROVAL --> ORDERED: approve, gate ok
  PENDING_APPROVAL --> DRAFT: request correction
  ORDERED --> ORDERED: amend (amend key)
  ORDERED --> PARTIALLY_RECEIVED
  PARTIALLY_RECEIVED --> PARTIALLY_RECEIVED: amend (amend key)
  PARTIALLY_RECEIVED --> RECEIVED
  ORDERED --> CANCELLED
```

Receipt and reversal can also move `ORDERED → RECEIVED` and back to `PARTIALLY_RECEIVED`; they
are not drawn here.

## Submit with the flag off

```mermaid
sequenceDiagram
  participant U as Purchasing staff
  participant S as approval.service
  participant DB as Postgres
  U->>S: POST /:slug/submit (expected_version, idempotency_key)
  S->>DB: PO row FOR UPDATE
  S->>DB: decision request by (scope, key): replay → first result, other hash → 409
  S->>S: status DRAFT, version
  S->>DB: lock step: RM, warehouse, paired FG, WO rows (fixed order), reserved quantity of other POs
  S->>S: completeness gate, with the same locked rows and reserved map
  S->>S: FG destination check, then commitment check (unapproved WO, overflow)
  S->>DB: approval row (auto_published = true, read by detail as published_without_approval, decision = APPROVED, submitted_by = decided_by = actor, submitted_at = decided_at = now)
  S->>S: same steps as approve: line snapshots, rate lock
  S->>DB: po_number, ORDERED, change row SUBMITTED + APPROVED, decision request row
  S-->>U: PO detail
```

The hierarchy check (BR1 of [../README.md](../README.md)) and the SoD check do not run on this path.
The approve path and the flag-off submit path call one shared function, so the steps cannot drift.

## Completeness gate

One pure function in the approval feature returns the list of missing fields. Submit (flag on
and off) and approve call it inside the transaction. `assertCommitmentPreconditions`
(`po/po.service.ts:1122-1176`) splits in two:

1. A lock step: it locks the RM rows of the PO items `FOR UPDATE` in id order (`:1135-1144`),
   then the destination warehouse row `FOR SHARE`, then, for an FG destination, the paired FG rows
   `FOR SHARE` in id order,
   then the WO rows `FOR UPDATE` in id order, and reads the reserved quantity of other POs
   (`:1152`, `:1158`). RM → warehouse is the order of draft create and replace
   (`po/po.service.ts:1043-1048` then `:1335-1340`; replace `:1740-1748`), and RM before WO is the
   bulk order. The warehouse trash writer locks only its warehouse row, and the FG soft delete (`inventory/fg/fg.service.ts:446-454`) writes only its FG
   row, so these locks form no cycle. `assertFgDestinationItems` then reads the locked FG rows, so
   an FG cannot move to trash between the check and the commit. It throws nothing about completeness.
2. A commitment check after the gate: unapproved WO and `WORK_ORDER_ALLOCATION_OVERFLOW`.

The supplier check (`:1127-1132`) and the warehouse check (`approval.service.ts:37-38`) move into
the gate, so all missing fields come back in one 422.

Error order: permission (403) → PO row lock (404) → idempotency replay or 409 → status (409
`PURCHASE_ORDER_INVALID_STATUS`) → version (409 `STALE_PURCHASE_ORDER_VERSION`) → closed month, submit only (422 `VALIDATION_ERROR`) → flag-off
`publish` key (403) → SoD and hierarchy on approve (403) → lock step → gate (422 `PO_INCOMPLETE`)
→ FG destination (422 `PO_FG_DESTINATION_ITEM`) → commitment check (422 or 409). Approve keeps the
hierarchy check of `main` before the lock step: an approver who may not decide gets 403 before any RM
or WO row lock (CODE be-s2 r1 F2, 2026-10-29).

The detail endpoint runs the same function read-only, without locks, for a DRAFT or a
`PENDING_APPROVAL` PO and returns `completeness_missing` for the UI checklist. The server result at
submit decides.

Today three writers release a reservation without a WO lock: remainder cancel
(`po/po.service.ts:1507-1642`), draft replace (`:1834-1840`), and draft delete
(`deleted-draft/deleted-draft.service.ts:150`). This change makes each of them lock the WO rows
of the allocations it changes, `FOR UPDATE` in id order, after the PO row lock and before the
allocation write (`lockWorkOrders`). Every reservation writer then takes PO → WO in the same
order, so the gate's reserved map cannot change before the commit (D14, README BR12).

Submit with the flag on, submit with the flag off, and approve all run the same order: lock step
→ gate → commitment check. No path calls the old `assertCommitmentPreconditions` before the gate.
BR6 is checked at submit and again at approve.

| Field key | Missing when |
|---|---|
| `supplier` | Supplier inactive or missing (moved from `assertCommitmentPreconditions`) |
| `items[<slug>].rm` | RM of the line deleted or inactive (moved from `assertCommitmentPreconditions`, `po/po.service.ts:1135-1144`; an RM can be deactivated after the draft, `inventory/rm/rm.service.ts:279-287`) |
| `items` | No item, or a line with `ordered_qty ≤ 0` or `unit_price ≤ 0` |
| `items[<slug>].manual_reason` | BR6: WO line whose quantity differs from the open WO quantity, and no reason. The open quantity uses the reserved-quantity query of the allocation guard (`po/po.service.ts:1158`), read once for all lines. |
| `items[<slug>].override_reason` | Price differs from the master price and no reason (existing rule) |
| `exchange_rate` | Rate outside the bounds of `assertPurchaseExchangeRate` (`internal/purchase-order.shared.ts:431-435`). A missing master snapshot is not a gap: the master rate is stored for comparison only (`po/approval/approval.service.ts:194-199`) |
| `destination_warehouse` | Not set (moved from `approval.service.ts:37-38`), or set to a warehouse that is in trash or has no destination kind (`warehouseDestinationKind` returns null, `po/po.service.ts:1363`; trash: `warehouse/warehouse.service.ts:246-254`). QC incoming refuses such a warehouse later (`qc/incoming/incoming.service.ts:421-423`) |
| `expected_delivery_date` | Not set on the PO header. A line date is optional and overrides the header for that line. |
| `payment_terms` | No term, or Σ terms ≠ supplier payable |
| `charges` | No charge row and the "tanpa biaya tambahan" flag is not set |
| `vat` | No `INPUT_VAT` charge and the "non-PPN" flag is not set |

The two flags are non-null booleans with default `false` on `PurchaseOrder` (see
[data.md](data.md)). `false` means "no explicit choice". The gate passes `charges` when a charge
row exists or `no_additional_charges = true`, and `vat` when an `INPUT_VAT` charge exists or
`vat_exempt = true`. A third state is not needed.

A flag and a charge cannot both be set (README BR11). Draft create, replace, and the charges-terms
edit refuse with 422 when the resolved result (sent values, else stored values) has
`no_additional_charges = true` and a charge row, or `vat_exempt = true` and an `INPUT_VAT` charge.
Example: a stored `INPUT_VAT` charge and a request that sends only `vat_exempt = true` → 422. The UI turns the switch off when
the user adds such a charge.

## Bulk WO approval

Set-based, no query per row (D09). One transaction. The lock order is the single-row order
(`candidates.service.ts:351-375`, then `rm-work-order.shared.ts:35-58`): RM rows `FOR UPDATE`,
period rows `FOR SHARE`, WO rows `FOR UPDATE`. Bulk adds no lock to that order.

```mermaid
sequenceDiagram
  participant U as Planner
  participant S as candidates.service
  participant DB as Postgres
  U->>S: POST /po/candidates/<category>/work-order/approve-bulk (rows[])
  S->>DB: 0. advisory lock SUPPLIER_CATEGORY, shared
  S->>DB: 1. WO ids → rm_id, month, year (plain read, all sent ids)
  S->>DB: 2. RM rows of those rm_ids, FOR UPDATE, id order
  S->>DB: 3. preferred supplier link and supplier category of those RMs (plain read, one query)
  S->>DB: 4. rm_forecasts for the (rm, month, year) set, FOR SHARE, ORDER BY rm_id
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
| RM deleted, or its preferred supplier is not exactly one supplier of the route category | `NOT_FOUND` (S05: same as a missing id) | `assertCandidateScope` |
| Period `FINALIZED` | `RM_PERIOD_FINALIZED` | `assertWorkOrderPeriodOpen` |
| `version ≠ expected_version` | `STALE_RM_WORK_ORDER` | single-row 409 |
| `status ≠ DRAFT` | `NOT_DRAFT` | single-row 400 |
| Not returned by the step 7 update | `STALE_RM_WORK_ORDER` | concurrent change |

- Step 1 loads every sent id. A WO of another category gets the same `NOT_FOUND` code and message
  as a missing id, so the response does not show that it exists.
- Step 0, before step 1: bulk takes the advisory lock `SUPPLIER_CATEGORY` shared (BR18). Every
  writer of supplier category, supplier deactivation, or the preferred link takes it exclusive as
  its first statement, including the supplier import workers
  (`suppliers/import/queue/supplier-import.worker.ts:114`). So the category read in step 3 cannot
  change before bulk commits. Bulk takes no supplier row lock, so it stays out of the supplier row
  order of the PO writers (`po/po.service.ts:1727,1026-1037`).
- Steps 2 and 5 lock in id order. Step 4 locks in `rm_id` order, the order of the period
  finalize and reopen writers (`forecast/rm/internal/rm-forecast.mutation.shared.ts:424-429,450-455`),
  so a bulk call and a finalize cannot hold two periods in opposite order. A single-row call locks one RM, then its period, then its
  WO, so it cannot form a cycle with a bulk call. Two bulk calls lock in the same order.
- The single-row path does not refuse a WO with an open correction, so the bulk path does not
  either; the UI only offers rows without one.
- The single-row endpoint keeps `approveWorkOrderWithClient`. Both paths share the period
  predicate and the snapshot query in `rm-work-order.shared.ts`, so the rules cannot drift.
- Partial success (README BR2): failed rows are not written; valid rows are written in the same batch.
