# Purchase — Draft PO management — Flows

Status of every new item: `planned (`docs/plans/2026-12-28-purchase-draft-po-core.md`)`. Rules: [README](README.md). Endpoints: [api.md](api.md). Fields:
[data.md](data.md).

## Status lifecycle

The PO statuses do not change (`schema.prisma:58-65`). The list tabs are derived views of them (BR2): "Draft" and
"Revision" split `DRAFT` by the latest approval decision.

```mermaid
stateDiagram-v2
    [*] --> Draft: create (manual, :write) or Recommendation approve (system actor)
    Draft --> Draft: Simpan Draf (:write), history DRAFT_UPDATED
    Draft --> WaitingApproval: submit or bulk submit (:order), gate passes, approval setting on
    Draft --> Ordered: submit or bulk submit, gate passes, approval setting off (number assigned)
    WaitingApproval --> Ordered: approve (:approve), gate passes (number assigned)
    WaitingApproval --> Revision: request correction (:approve)
    Revision --> Revision: Simpan Draf (:write)
    Revision --> WaitingApproval: submit or bulk submit (:order)
    Draft --> [*]: delete (:delete), audit row
    Revision --> [*]: delete (:delete), audit row
    Ordered --> Cancelled: existing cancel and receipt flows (unchanged)
```

`Draft` and `Revision` are both `DRAFT`. `WaitingApproval` is `PENDING_APPROVAL`. `Ordered` is the tab of `ORDERED`,
`PARTIALLY_RECEIVED`, and `RECEIVED`. `Cancelled` is `CANCELLED` (BR21).

| Transition | Who | Guard | Side effects | Status |
|---|---|---|---|---|
| none → DRAFT (manual) | Staff Purchase | `:write` of the supplier category; supplier required; lines may be incomplete (BR8) | `DRAFT_CREATED` row; activity log | implemented; incomplete lines and row planned |
| none → DRAFT (Recommendation approve) | system actor, started by Manager SC | recommendation BR10 | `DRAFT_GENERATED` row per created PO (BR20); recommendation history rows (existing) | implemented; row planned |
| DRAFT → DRAFT (replace, financials) | Staff Purchase | `:write`; `expected_version` (D12); status `DRAFT`; allocation lock (BR5); line Priority lock (BR19) | `DRAFT_UPDATED` row when a value changed; activity log | implemented; row and Priority lock planned |
| DRAFT → PENDING_APPROVAL or ORDERED (submit) | Staff Purchase, not under act-as | `:order`; `expected_version`; gate ([Submit gate](#submit-gate)); policy revision | `SUBMITTED` row (existing); approval row; number when published | implemented; gate change planned |
| DRAFT → PENDING_APPROVAL or ORDERED (bulk) | Staff Purchase, not under act-as | per draft: the single submit guards ([Bulk submit](#bulk-submit)) | per draft: as single submit; one bulk request row | planned |
| PENDING_APPROVAL → ORDERED (approve) | Approver PO, not the creator or submitter | `:approve`; the same gate (README D5) | `APPROVED` row; PO number (existing) | implemented; gate change planned |
| PENDING_APPROVAL → DRAFT (correction) | Approver PO | `:approve` (existing) | `CORRECTION_REQUESTED` row; the draft shows in "Revision" until it is resubmitted or deleted | implemented |
| DRAFT → deleted | Staff Purchase | `:delete`; reason for a Recommendation draft (recommendation BR17) | deletion audit with the change rows (existing) | implemented |

## Draft save

```mermaid
sequenceDiagram
    actor U as Staff Purchase
    participant W as apps/web (form page)
    participant A as apps/api (po.service)
    participant D as Postgres
    U->>W: Buat Draf (create mode) or Simpan Draf (edit mode)
    W->>A: POST /api/app/purchase/po (idempotency_key) or PUT /:slug (expected_version, change_reason)
    A->>D: $transaction: lock supplier or PO row (existing lock order)
    A->>A: validate lines: item and unit per row; empty qty and price → 0; Priority rule per line
    A->>A: totals and terms on the server (S10)
    A->>D: write PO, lines, charges, terms (existing draft core), version guard
    A->>D: write one purchase_order_changes row (DRAFT_CREATED, or DRAFT_UPDATED when a value changed)
    A-->>W: 201 or 200 with the detail (blockers, line_details, priority_summary)
    A->>A: logActivity after the commit (S02)
```

The history row is written in the same transaction as the PO change, after the version-guarded update, from the locked
previous state and the prepared new state (D03, D12, S02). The diff keys the lines by slug; the replace keeps a slug for the
same item and unit (`po.service.ts:2414-2418`). `syncMasterPrices` runs only for a line with a price above 0 (api.md).

The single page "Ajukan Persetujuan" is two requests: the save, then the submit with the version of the save answer. A
refused submit leaves a saved draft and shows its blockers.

## Submit gate

`findMissingFields` (`completeness.utils.ts:43`) stays the one gate of submit, bulk submit, approve, and the detail blockers.

| Key | Before PU1 | After PU1 | Rule |
|---|---|---|---|
| `supplier`, `items`, `items[<slug>].item`, `exchange_rate` | required | required (unchanged) | BR9 |
| `expected_delivery_date` | optional (hotfix 2026-11-04) | required | BR9 (Q4) |
| `payment_terms` | optional when empty; a given set must sum to the supplier payable | required, and must sum to the supplier payable | BR9 (Q4) |
| `items[<slug>].manual_reason` | optional; compared `ordered_qty` with the open WO quantity | required only on a line that holds an allocation and has `manual_qty > 0` (quantity above the allocation). A line below the open WO quantity needs no note | BR6, BR9 (Q4, Q7) |
| `charges`, `vat`, `override_reason` | optional | optional (unchanged) | BR9 |

The new `manual_reason` rule reads stored line values only (`manual_qty` and the existence of an allocation), because a
line quantity is `manual_qty` + allocated (`po.service.ts:1118`). The list `blocker_count` uses the same gate on the
`DRAFT` rows of a page, with batched reads (`in` lists over the page rows, D09).

## Bulk submit

```mermaid
sequenceDiagram
    actor U as Staff Purchase
    participant W as apps/web (Ajukan dialog)
    participant A as apps/api
    participant D as Postgres
    U->>W: Ajukan (n drafts)
    W->>A: POST /bulk-submit (items, expected_policy_revision, idempotency_key)
    A->>D: read purchase_order_bulk_requests by (po-bulk-submit:<actor id>, key)
    alt row found
        A-->>W: same hash → stored result, replayed true; other hash → 409 IDEMPOTENCY_CONFLICT
    else no row
        loop each draft, in request order, one at a time
            A->>D: $transaction: the single submit path (lock, :order, gate, policy, decision row with the bulk key)
            A->>A: collect SUBMITTED, PUBLISHED, or FAILED with code
        end
        A->>D: insert purchase_order_bulk_requests (result)
        A-->>W: 200 result, replayed false
    end
    A->>A: logActivity once for the bulk, with each slug and outcome (S02)
```

- One draft = one transaction (BR12: a failed draft does not stop the others). The drafts run one at a time, never in
  `Promise.all`, so the lock order and the pool use stay bounded (C05, D14). A request holds at most 100 drafts (S22).
- A per-draft replay: the draft's decision row (scope `po:<po id>:submit:<actor id>`, the bulk key) returns the stored
  detail, so a draft is never submitted twice for one key (AB2).
- Two identical bulk requests in parallel: both may run the loop; the per-draft decision rows allow one effect per draft.
  The second insert of the bulk row gets P2002, reads the first row, and returns it with `replayed: true` (E03).
- A crash after some drafts and before the bulk row: a resend with the same key runs the loop again. Submitted drafts
  replay through their decision rows; failed drafts run the gate again. The stored result exists only after the first
  complete run (README D4 records this limit).
- Request time: one submit costs one transaction. README D4 sets a synchronous request with the 100-draft bound and a plan
  task that measures a 100-draft bulk on a production clone against the 60 s Hono timeout (L380).

## History rows

| Writer | Type | Actor (`created_by`) | Reason | Status |
|---|---|---|---|---|
| Manual create (`POST /`) | `DRAFT_CREATED` | actor email | null | planned |
| Recommendation approve (draft core write step, `writeDraftPos`) | `DRAFT_GENERATED` | system actor (recommendation BR10); `after.approver` = Manager SC; `after.unit_label` | null | planned |
| Replace (`PUT /:slug`) and financials (`PATCH /:slug/financials`) | `DRAFT_UPDATED`, only when a value changed | actor email | `change_reason` or null (financials: null) | planned |
| Legacy "Tambah ke PO" (`.../add-to-draft`) | `DRAFT_CREATED` for a new draft, `DRAFT_UPDATED` for an existing draft | actor email | null | planned |
| Submit, bulk submit | `SUBMITTED` (existing shape) | actor email | null | implemented |

The draft core gains an origin option (`MANUAL`, `RECOMMENDATION`, `LEGACY_CANDIDATE`) that picks the type and the extra
`after` fields. The recommendation approve already calls the draft core through its declared provider edge (ADR 0030); no
new edge is needed.

## Jobs and cross-module calls

| Name | Queue (`src/config/queue.ts`) | Trigger | Lock / idempotency key | Retry | Status |
|---|---|---|---|---|---|
| none | – | PU1 adds no job (README C9) | – | – | – |

| Caller → callee | Call | Rule | Status |
|---|---|---|---|
| `forecast/recommendation` approve → `purchase/po` draft core | `prepareDraftPos`, `writeDraftPos` with origin `RECOMMENDATION` → `DRAFT_GENERATED` row | BR20 | implemented; origin option planned |
| `forecast/recommendation` unit panel → its own read of `po_work_order_allocations` and `rm_work_orders` | `GET unit/purchase-totals` (recommendation module, same read style as `unit/draft-pos`) | BR18 | planned |
| `purchase/po/candidates` add-to-draft → draft core | origin `LEGACY_CANDIDATE` → `DRAFT_CREATED` or `DRAFT_UPDATED` row | BR13, BR17 | planned |
| `purchase/po` detail and list → `forecast` legacy guard | none: the PO list no longer reads Kandidat WO | BR1 | planned (removal of the tab) |

## Deploy checks

Run each query read-only on a fresh production dump before release; the plan records the counts.

1. `PENDING_APPROVAL` PO without `expected_delivery_date` or without payment terms. After deploy, their approve answers 422
   `PO_INCOMPLETE` until the approver requests a correction (README D5).
2. `PENDING_APPROVAL` PO with a line that holds an allocation, `manual_qty > 0`, and no `manual_reason`. Same effect as 1.
3. Unfinished legacy units (BR17, the rule of `recommendation-legacy-guard.shared.ts:25-42`) and the accounts with the six
   candidate keys (L552). They decide when the Q38 chore can start (BR16).
4. Row counts of `purchase_order_items` and `purchase_order_changes` before and after the migrations (equal; [data.md](data.md#migrations)).
