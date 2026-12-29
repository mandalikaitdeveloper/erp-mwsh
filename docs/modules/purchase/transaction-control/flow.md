# Purchase — Transaction control — Flows

Status of every item: `planned` (plan after design). Rules: [README](README.md). Endpoints: [api.md](api.md). Tables:
[data.md](data.md). Screens: [ui.md](ui.md). Base flows: PU1 ([draft-po-management flow.md](../draft-po-management/flow.md)),
PU2 (`draft-flexibility/flow.md`), and the Recommendation change
([recommendation-approval flow.md](../../forecast/recommendation-approval/flow.md)).

## Status lifecycle

The PO statuses do not change (README C6). PU3 adds the revision lifecycle and the signed document state.

```mermaid
stateDiagram-v2
    [*] --> PENDING: amend (approval group), split, cancel request
    [*] --> APPLIED: amend (ETA, notes, same-payable terms only)
    PENDING --> APPLIED: Setujui Revisi (guards pass)
    PENDING --> PENDING: Setujui Revisi refused (409 guard, 403, 422)
    PENDING --> RETURNED: Kembalikan Revisi (reason)
    PENDING --> WITHDRAWN: Tarik Revisi (requester or request-key holder, reason)
    APPLIED --> [*]
    RETURNED --> [*]
    WITHDRAWN --> [*]
```

| From | Event | To | Who | Side effects |
|---|---|---|---|---|
| PO `PENDING_APPROVAL` | approve with a document | PO `ORDERED` | Approver PO (`:approve`, not the submitter or creator) | existing publish effects; document row active (`APPROVE`, Rev 0) |
| PO `DRAFT` | setting-off submit with a document | PO `ORDERED` | Staff Purchase (`:order` + `:publish`) | existing publish effects; document row active (`PUBLISH`, Rev 0) |
| – | amend that only changes ETA, notes, or same-payable terms (also while another revision waits, BR21) | revision `APPLIED` | Staff Purchase (`:amend`) | `revision_no` + 1; snapshots; `AMENDED` row; PO ETA (tracking BR20) |
| – | amend in the approval group, split request, cancel request | revision `PENDING` | Staff Purchase (`:amend`, or `:order` for the cancel) | `REVISION_REQUESTED` row; the PO data stays |
| revision `PENDING` | approve | `APPLIED` | Approver PO (not the requester or PO creator) | the core write on current data; `revision_no` + 1; document rows; history rows |
| revision `PENDING` | return | `RETURNED` | Approver PO (same rule) | `REVISION_RETURNED` row; the PO data stays |
| revision `PENDING` | withdraw | `WITHDRAWN` | the requester or another holder of the request key (`:amend` for `AMEND` and `SPLIT`, `:order` for `CANCEL_REMAINDER`) in the PO category | `REVISION_WITHDRAWN` row; the PO data stays; the row leaves the worklist (BR29) |

Signed document state per PO: none → active (approve or publish) → inactive + a new active (each approved `AMEND`, each
`SPLIT` on PO A; PO B gets its first active row). A cancel approval stores no document (BR23).

## Lock order

Every write follows the global lock order of the Recommendation change
([recommendation-approval flow.md → Lock order](../../forecast/recommendation-approval/flow.md#lock-order)): 1 domain lock,
2 unit advisory locks, 3 suppliers, 4 POs, 5 items, 6 periods, 7 WOs. A step that a write does not need is skipped; the order
never inverts. The S3 put runs before step 1, outside the transaction.

| Write | Steps |
|---|---|
| PO approve, setting-off submit | existing `approvePurchaseOrder` / submit order: PO (supplier first, `lockPurchaseOrder`), then `lockPublishResources` (items, WOs). Submit with the setting off keeps `takeSharedPolicyLock` first |
| Amend (immediate or pending), cancel request | existing amend and cancel order: PO (supplier first), items, WOs. A pending request writes no line, so it stops after the PO lock and the checks |
| Revision approve (`AMEND`, `CANCEL_REMAINDER`) | the order of the amend or the cancel core: PO, items, WOs |
| Revision approve (`SPLIT`) | supplier of the family; every PO of the split family `FOR UPDATE` in ascending id (PO A among them); items; WOs |
| Revision return, revision withdraw | PO only |
| WO return | PU2 `lockDraftActionResources` with the draft only: 1 `SUPPLIER_CATEGORY` shared domain lock, 2 unit locks (SHARED on a new-flow unit), 3 supplier, 4 the draft, 5 items, 7 WOs |
| Recommendation revise | existing: 2 unit EXCLUSIVE, 3 suppliers and 4 linked POs `FOR SHARE`, 7 WOs `FOR UPDATE`. The open-PO refusal ends (BR12); the locks stay, because BR13 and BR15 read under them |
| WO writers (quantity, Priority) | existing: 2 unit SHARED, 5 items `FOR SHARE`, 7 WO `FOR UPDATE`; the BR13 check reads the allocations and the PO statuses after the WO lock |
| Recommendation approve | existing 1, 2 EXCLUSIVE, 2b Projection, 3 suppliers, 5 items, 6 periods, 7 WOs, plus the new step 4: the Draft POs that hold an allocation of a WO of an approved unit, `FOR UPDATE` in ascending id (supplier first) |

| Check | Protected by (L233) |
|---|---|
| Status `PENDING_APPROVAL`, version, SoD of the PO approve | PO row lock (existing) |
| Completeness and BR15 at submit | PO row lock: the revise holds every linked PO `FOR SHARE`; the submit holds it `FOR UPDATE`, so one waits for the other ([AB6](#race-revise-vs-submit)) |
| One `PENDING` revision per PO (BR21) | PO row lock; the partial unique is the last guard |
| Amend, cancel, and split guards at the revision approve (BR22) | PO row lock (receipts, shipments, and payments lock the PO row first) and the WO row locks |
| Next split letter | the row locks of every family PO; the unique (`split_base_number`, `split_suffix`) is the last guard |
| Draft status and version at the WO return | PO row lock, step 4 |
| BR13 at a WO writer | WO row lock: a submit and an approve take the WO rows `FOR UPDATE` in `lockPublishResources`, so the status that the writer reads is committed |
| BR16 sums and BR17 | WO row locks, step 7, after the draft row locks of step 4 |

## Approve with document

```mermaid
sequenceDiagram
    actor B as Approver PO
    participant W as apps/web (Setujui PO dialog)
    participant A as apps/api (approval service)
    participant S as S3
    participant D as Postgres
    B->>W: attach file, Setujui
    W->>A: POST multipart (document, expected_version, idempotency_key)
    A->>A: parse, sniff type, size, sha256 (422 on a bad file)
    A->>D: read the PO without a lock: 404, category key 403, replay lookup
    alt replay with the same hash
        A-->>W: 200 stored detail
    else same key, other hash (other file or version)
        A-->>W: 409 IDEMPOTENCY_CONFLICT
    else no replay
        A->>S: putObject(purchase-signed-documents/<po id>/<uuid>.<ext>)
        A->>D: $transaction: lock PO, replay lookup again (L232), permission, status, version, SoD
        A->>D: runPublishChecks, publish, deactivate old document, insert document row, APPROVED row, decision row
        A-->>W: 200 detail
        A->>A: logActivity after the commit
    end
    Note over A,S: replay inside the lock, refusal, or error after the put: deleteObject, logger.warn on a failed delete
```

Replay key of the approve (S11, L232; api.md → Idempotency): scope `po:<po id>:approve:<actor id>` in
`purchase_order_decision_requests`; `request_hash` = hash of `{ expected_version, document_sha256 }` (the approve passes only
`expected_version` to `decisionRequestKey` today, `approval.service.ts:424`; the document hash is the new input); the stored first result is the PO detail. The same key with another hash
answers 409 `IDEMPOTENCY_CONFLICT`, at the lookup before the lock and again inside the lock. The setting-off submit and the
revision approve use the same rule with their own scopes.


- The pre-checks outside the lock only save an S3 put. Every check runs again under the PO row lock (L233).
- The replay lookup runs before every state check, outside and inside the lock (L232). A replay that the lock finds deletes the
  new object and returns the stored detail.
- A P2002 on the decision row (a parallel first request with the same key) rolls back, deletes the object, and re-reads the
  row (L393, `term-document.service.ts` pattern).
- A crash between the put and the commit leaves an orphan object; the log names its key. No sweep job (README risk).
- The setting-off submit follows the same steps; the document row has `source` `PUBLISH`.
- Test (L233): spy on `deleteObject` for 403, 409, 422, and a replay found under the lock; a held-lock test for two approves.

## Revision lifecycle

### Request

1. Parse and validate the body (strict). `split_lines` with any change field answers 400.
2. Read the PO without a lock; check the category key; look up the replay key (scope `po:<id>:amend:<actor>` or
   `po:<id>:cancel:<actor>`).
3. In the transaction: lock the PO (and the amend locks), look up the replay again, check the status (`ORDERED` or
   `PARTIALLY_RECEIVED`) and `expected_version`.
4. 100 revisions → 422 `PO_REVISION_LIMIT`.
5. Classify ([api.md → Revision classification](api.md#revision-classification)). A result that would wait (an amend in the
   approval group, a split, or a cancel) while a `PENDING` revision exists → 409 `PO_REVISION_PENDING` (AC29). An immediate
   result continues (AC40). Run the existing amend or cancel guards on the request; a refusal answers with the existing code.
6. Immediate: run the amend core, write the snapshots, set the next `revision_no`, write `AMENDED`, and `upsertPoEta`.
7. Pending: insert the revision row (`PENDING`, the canonical `request` with the `before` value of each changed field), write
   `REVISION_REQUESTED`. The PO version does not
   change, so a receipt or a payment that holds the old version still runs (BR21).
8. Store the decision row with the response; commit; log activity.

### Approve

1. Parse the multipart body; sniff and hash the files ([Approve with document](#approve-with-document)).
2. Read the PO and the revision without a lock: 404, category key, replay lookup (`po:<id>:revision_approve:<actor>`).
3. Put the files to S3 (none for `CANCEL_REMAINDER`).
4. In the transaction: take the locks of the type ([Lock order](#lock-order)), look up the replay again, check the revision is
   `PENDING` (409 `PO_REVISION_NOT_PENDING`), check SoD (403 for the requester and the PO creator), check the documents
   (422 `SIGNED_DOCUMENT_REQUIRED`).
5. Re-run the core on the current data: the amend core with the stored `request`, the cancel core with the stored
   `cancellations`, or the split core. Newer wins (BR21, AC40): a field of the stored `AMEND` request whose current value
   differs from its stored `before` value was changed by a later immediate revision; the re-run drops that field and keeps the
   current value. Only ETA, notes, and same-payable terms can change during the wait, so a value field is never dropped. When
   the terms are dropped and the payable changes, the amend core re-plans the unpaid terms as today. A guard failure answers 409 `PO_REVISION_GUARD_FAILED` with the guard code in
   `details`; the transaction rolls back, the files are deleted, and the revision stays `PENDING` (BR22, AC31).
6. Write the snapshots, `revision_no`, `status` `APPLIED`, `decided_by`, `decided_at`; the document rows; the history rows; the
   decision row; commit; log activity.

### Return

Lock the PO, look up the replay, check `PENDING` and SoD, set `RETURNED` with `close_reason`, write `REVISION_RETURNED`. The PO
data stays.

### Withdraw

Read the PO and the revision without a lock (404, replay lookup `po:<id>:revision_withdraw:<actor>`). In the transaction: lock
the PO, look up the replay again, check the request key of the type in the PO category (403, AC42), check `PENDING` (409
`PO_REVISION_NOT_PENDING`), set `WITHDRAWN`, `decided_by`, `decided_at`, `close_reason`, write `REVISION_WITHDRAWN`, store the
decision row, commit, log activity. The PO data and version stay (BR29, AC41). No S3 object exists for a pending revision, so
nothing needs a cleanup.

### Compare view

A `PENDING` revision compares the current PO with the result of the stored request applied in memory (no write). An `APPLIED`
revision compares `before_snapshot` with `after_snapshot`. A `RETURNED` or `WITHDRAWN` revision compares the stored `before`
values with the request values. One function
builds `changes[]` for both (the field keys and labels of BR20), so the dialog and the panel show the same rows.

## Split

Movable quantity of a line (BR24, README D19): `ordered − cancelled − blocked`, where `blocked` = max(Σ shipment item
quantity of the line over every shipment row, `supplier_received + legacy_missing + active_incoming + uncounted_received`).
The coverage terms come from `loadSupplierCoverageForItems` (`lib/purchase-coverage/coverage.ts`); the shipment sum reads
`purchase_tracking_shipment_items` of the line with or without `shipped_on`. The shipment form creates the QC incoming, so
the larger value counts goods once; a planned shipment without `shipped_on` still holds its quantity.

At the approve (under the family locks):

1. Re-compute the movable quantity per line; a requested quantity above it answers 409 `PO_REVISION_GUARD_FAILED`
   (`details.code` `PO_SPLIT_QTY_EXCEEDED`).
2. Choose the next letter ([Split numbering](#split-numbering)).
3. Create PO B `ORDERED`: supplier, currency, rate, VAT setting, PO date, ETA, notes, and destination of PO A; one line per
   moved line with the price and unit of PO A; `ordered_at`, `ordered_by` = approver; `split_from_po_id` = PO A.
4. Lower each PO A line by the moved quantity. Move the WO allocations of the moved quantity to the PO B lines: the manual
   part first, then the allocations newest first (year, month, WO id desc), with the frozen ratio of the line (README
   Defaults; `planAmendLineQuantity`, `amend.utils.ts:172-215`). PU2 sum check per WO.
5. Charges (BR28): a `PERCENT` charge copies to PO B and applies to the value of each PO. Each `FIXED` charge follows its
   stored `mode`: `KEEP_ON_A` (default) stays; `MOVE_TO_B` moves the row to PO B; `DIVIDE` gives PO B
   `round(amount × goods_B / (goods_A + goods_B))` to the currency decimals and keeps the rest on PO A (AC38). Goods values are
   the values after step 4.
6. Terms (BR24): `COPY_PATTERN` (default) gives PO B the term pattern of PO A (percent and day offset) on its own payable;
   `MANUAL` gives PO B the stored rows, checked again: the sum must equal the PO B payable after step 5, else 409
   `PO_REVISION_GUARD_FAILED` (AC39). PO A re-plans its unpaid terms on its new payable (the amend term logic). A `PAID` term of
   PO A stays.
7. Shipments, receipts, and payments stay on PO A. PO B gets its first PO ETA row (`insertInitialPoEta`).
8. Write the documents: `SPLIT_ORIGIN` on PO A (active, the new `revision_no`), `SPLIT_CHILD` on PO B (active, Rev 0).
9. Write `SPLIT_APPLIED` on PO A and `SPLIT_CREATED` on PO B; set `child_po_id` on the revision.

### Split numbering

- First split of a PO with number `N` and no split columns: `split_base_number` = `N`; PO A becomes `N-A`, PO B `N-B`.
- Later split of any PO of a family with base `N`: the next letter = the highest `split_suffix` of the family + 1. `Z` used →
  422 `PO_SPLIT_LETTER_LIMIT` at request time and 409 guard at approve.
- A legacy number that already ends in `-X`: the base is the full number (`POL20270110001-B` → `POL20270110001-B-A`)
  only if it fits `VarChar(20)`; else 422 `PO_SPLIT_LETTER_LIMIT`. The rehearsal counts these (data.md check 2).
- The number trigger (`purchase_orders_number_registry`) retires `N` as an alias of PO A, so a search for `N` finds PO A, and
  the ILIKE search finds `N-B` (BR26). The series guard exempts the same family ([data.md → Series guard](data.md#series-guard)).
- A PO of a split family refuses a `po_number_change` and a `po_date` change that renumbers (422 `PO_SPLIT_NUMBER_LOCKED`):
  a new number would break the base of the family (README Defaults).

## Work order return

1. Validate the body; read the draft without a lock (404, `:delete` key); look up the replay
   (`purchase_order_action_requests`, scope `po-wo-return:<actor>`).
2. In the transaction: insert the key row (PU2 pattern), take `lockDraftActionResources` for the draft, check `DRAFT`
   (409 `WORK_ORDER_RETURN_INVALID_STATUS`) and `expected_version`.
3. For each named WO: delete its Recommendation allocation on the draft and lower the line by the allocated quantity through
   the frozen ratio; a line at 0 is removed. Other allocations stay (PU2 sum check per untouched WO).
4. Draft with lines left: recompute totals and terms, bump the version, write `WORK_ORDERS_RETURNED`.
5. Draft with no line left: `removeDraftInTransaction` with the new mode `RETURN` (audit reason "Dikembalikan ke PPIC:
   <reason>", `DRAFT_PO_DELETED` event with the same note).
6. Write one `PO_RETURNED` WO change row per WO and one `DRAFT_PO_WO_RETURNED` unit event per unit. Notify every account with
   `forecast:rm:submit` (`RECOMMENDATION_WO_RETURNED`, source `unit_event_id`).
7. Set the key row response; commit; log activity.

The returned WO keeps its quantity and stage. Its remainder (quantity − reserved) is now open, so the next approve of a
revision of the unit creates a new draft line for it (BR16, AC24). The preview runs steps 1–3 without locks and writes.

## Revise and the WO lock

- Revise (BR12): keep the unit EXCLUSIVE lock and the linked PO `FOR SHARE` locks; drop the `loadBlockingPos` refusal. The
  response counts the linked WOs: `linked_work_order_count` (allocation on `PENDING_APPROVAL`, `ORDERED`, or
  `PARTIALLY_RECEIVED` with line open quantity > 0) and `draft_adjust_work_order_count` (allocation on a `DRAFT`).
- A unit is in revision for a draft allocation when the APPROVER row of the allocation has `end_reason` `REVISED` and the
  unit has no active APPROVER row. The submit completeness gate reads this per draft line (BR15) and adds the cause
  `RECOMMENDATION_IN_REVISION`.
- WO writers (BR13): after the WO row lock, a WO with a linked allocation (as above) refuses a quantity or Priority change with
  409 `WORK_ORDER_LINKED_TO_PO`. The floor `assertNotBelowAllocated` sums only non-draft allocations.
- `unit/purchase-totals` sets `po_state`: `LINKED` (a linked allocation exists), `DRAFT_ADJUST` (only draft allocations), or
  `RETURNED` (no allocation and a `PO_RETURNED` row newer than the latest `PO_ALLOCATED` row of the WO).

### Race: revise vs submit

AB6: submit commits first → the revise waits on the PO `FOR SHARE` lock, then succeeds, and the WO of that line is locked by
BR13; revise commits first → the submit reads the ended APPROVER row under its PO lock and answers 422 (BR15). Never both. The
held-lock integrity test runs both orders.

## Draft adjustment at the approve

Inside the Recommendation approve transaction, for each unit being approved after a revise:

1. After the unit locks (2), read the draft allocations of the WOs of the unit (status `DRAFT`). Add their drafts to the PO set.
2. Lock suppliers (3), POs `FOR UPDATE` ascending (4), items (5), periods (6), WOs (7).
3. Per WO: target draft total = approved quantity − Σ non-draft allocations (≥ 0 by the floor). Lower: cut the allocations,
   newest draft line first (line `created_at`, then id). Higher: raise the allocation of the oldest draft line. Convert each
   change into the line unit through the frozen ratio; a change that does not convert exactly makes the unit `SKIPPED` with
   cause `DRAFT_ADJUSTMENT_NOT_EXACT` (nothing of that unit is written).
4. Update `work_order_priority` on a changed Priority. Set `recommendation_sign_off_id` of each adjusted or kept draft
   allocation of the unit to the new APPROVER row (the blocker of BR15 ends).
5. Remove a line at 0; recompute totals and terms; bump the version; write `DRAFT_ADJUSTED`. An empty draft goes through
   `removeDraftInTransaction` with the mode `ADJUST`.
6. Write one `DRAFT_PO_ADJUSTED` unit event per draft and notify the PO creator and the `:order` holders of the category
   (`DRAFT_PO_ADJUSTED`, BR18).
7. The existing remainder step runs after the adjustment; it creates draft lines only for WOs with no draft allocation (BR16,
   BR17). Check Σ per adjusted WO under the WO locks (defect guard 409 `RECOMMENDATION_WO_ALLOCATION_EXCEEDED`).

The approve already runs in one transaction with the Hono timeout; the adjustment adds at most the drafts of the units in the
request (each ≤ 100 lines). The plan measures the time with 200 units (README risk).

## Approval progress and worklist

- Progress: one read per source ([api.md → Approval progress](api.md#approval-progress)); no stored stage.
- Worklist: one `purchase_orders` query: status `PENDING_APPROVAL`, or status `ORDERED` / `PARTIALLY_RECEIVED` with a
  `PENDING` revision (join on the partial unique). `kind` filters on `approval_kind`. Sort by the waiting-since time (submit
  time or `requested_at`), then id. Paged (`take` 25, D10). SoD rows stay visible with `viewer_can_decide` false.

## Failure paths

| Failure | Answer | Data effect |
|---|---|---|
| Bad file, missing file | 422 `SIGNED_DOCUMENT_*` | none; no S3 put |
| Refusal after the S3 put | the refusal code | rollback; `deleteObject` |
| Replay found under the lock | the stored response | rollback; `deleteObject` |
| Crash after the put, before the commit | 500 or a lost answer | an orphan object (log names the key) |
| Guard failure at the revision approve | 409 `PO_REVISION_GUARD_FAILED` | rollback; revision stays `PENDING` |
| Second waiting revision (an immediate amend is not refused) | 409 `PO_REVISION_PENDING` | none |
| Withdraw without the request key, or of a closed revision | 403, or 409 `PO_REVISION_NOT_PENDING` | none |
| Manual terms of PO B that do not sum to its payable | 422 at request; 409 `PO_REVISION_GUARD_FAILED` at approve | none |
| Parallel first request with the same key | P2002 → re-read → stored response or 409 | one effect |
| WO return on a non-draft PO | 409 `WORK_ORDER_RETURN_INVALID_STATUS` | none |
| WO writer on a linked WO | 409 `WORK_ORDER_LINKED_TO_PO` | none |
| Non-exact draft adjustment | unit `SKIPPED` `DRAFT_ADJUSTMENT_NOT_EXACT` | the other units of the request still apply |
| Lost answer in a dialog | DS-M07; "Kirim Ulang" replays the key | one effect at most |

## Jobs and cross-module calls

| Name | Queue | Trigger | Lock / idempotency key | Retry | Status |
|---|---|---|---|---|---|
| none | – | PU3 adds no job (J02: every write is one short transaction; the upload is synchronous as the term document) | – | – | planned |

| Caller → callee | Call | Rule | Status |
|---|---|---|---|
| `purchase/po` approval, revision, split services → `lib/s3.ts` | `putObject`, `deleteObject`, presigned GET | BR2, BR4 | planned |
| `purchase/po` WO return → PU2 `removeDraftInTransaction` | internal helper, new mode `RETURN` | BR9 | planned |
| `purchase/po` WO return → `rm_work_order_changes`, `recommendation_unit_events` | direct writes in the transaction (the draft delete precedent) | BR11 | planned |
| `forecast/recommendation` approve → draft adjustment helper (`purchase/internal/`) | internal helper in the approve transaction; the same file owns the PO writes | BR16 | planned |
| `forecast/recommendation` approve → PU2 `removeDraftInTransaction` | mode `ADJUST` | BR16 | planned |
| `purchase/po` submit gate → recommendation sign-off rows | read of the APPROVER row of each allocation | BR15 | planned |
| `forecast/rm` WO writers → `po_work_order_allocations`, `purchase_orders` | read under the WO lock | BR13 | planned |
| all of the above → `lib/notification.ts` | `notifyAccounts` with the new types and an extra account list | BR11, BR18 | planned |

The cross-feature calls go through `internal/` helpers, never a feature service import (A08, arch rules).

## Deploy checks

1. Run the rehearsal of [data.md → Migrations](data.md#migrations) on a fresh production dump; record the counts.
2. Deploy the API and the web together (approve multipart, cancel key, new enums).
3. Tell the Approvers PO: a `PENDING_APPROVAL` PO needs the signed document after the release (BR8, release note).
4. Confirm the S3 bucket prefix `purchase-signed-documents/` uses the same bucket policy as `purchase-term-documents/`.

## Build tracks (proposal)

Contract first (flow §6.2): T-contract locks the shared schemas, enums, error codes, blocker `details` keys (L676), and the
Prisma models before the parallel tracks start. Each file has one owner track (L677).

| Track | Position | Scope | Owns |
|---|---|---|---|
| contract | ARC | Prisma models and both migrations, `@erp/shared` schemas and enums, error codes, parity | `apps/api/prisma/`, `packages/shared/src/purchase/po/{signed-document,revision,work-order-return}/`, enum lists |
| be-approval-doc | BE | approve and setting-off submit with the document, document reads, approval progress, worklist union, bulk submit | `purchase/po/approval/`, `purchase/po/signed-document/` |
| be-revision | BE | amend classification (newer wins), revision rows, approve, return, withdraw, compare, split with charge and term choices, cancel as a revision, series guard SQL test | `purchase/po/amend/`, `purchase/po/revision/`, cancel in `po.service.ts` |
| be-return-revise | BE | WO return, revise change, WO lock, floor, BR15 cause, draft adjustment, notifications | `purchase/po/work-order-return/`, `purchase/internal/draft-adjustment.shared.ts`, `forecast/recommendation/`, `forecast/rm/` writers, `lib/notification.ts`, `me/notification` read |
| fe-approval-doc | FE | `FileDropzone` (shared, owner of `components/ui/file-dropzone.tsx`), Setujui PO and Terbitkan PO dialogs, document card and panel, progress section, inbox column and filter, print | `features/purchase/po/components/approval/`, print |
| fe-revision | FE | Ubah PO sheet delta (split charges, PO B terms with the existing terms editor, waiting-revision mode), Batalkan Sisa delta, Revisi section, Perbandingan Revisi panel, Setujui, Kembalikan, and Tarik Revisi dialogs | `features/purchase/po/components/revision/`, amend sheet |
| fe-return-revise | FE | Kembalikan WO dialog, Recommendation unit panel delta, bell types | `features/purchase/po/components/work-order-return/`, `features/forecast/recommendation/`, bell |
| qa | QA | integrity tests (AB2, AB6, AB7), rehearsal, black box AC1–AC43 | `docs/qa/` |

`po-detail.tsx` and `po-detail-actions.tsx` are touched by all three FE tracks: fe-approval-doc owns them, the other tracks
hand it their section components and action entries. `approval.service.ts` is owned by be-approval-doc; be-revision adds the
revision approve in its own folder and imports the shared publish helpers only.
