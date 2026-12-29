# Purchase — Transaction control — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and `apps/api/prisma/migrations/`. This file shows the model
and the decisions, not every column type. Global ERD: `apps/api/docs/DATABASE.md`. Base models: PU1
([draft-po-management data.md](../draft-po-management/data.md)) and PU2 (`draft-flexibility/data.md`, merges first).

Status of every item: `implemented` (records closed at T81, 2026-12-29). The production database is never reset: every migration below is
data-preserving and runs with `prisma migrate deploy`.

## Model

```mermaid
erDiagram
    PURCHASE_ORDER ||--o{ PURCHASE_ORDER_SIGNED_DOCUMENT : "signed documents"
    PURCHASE_ORDER ||--o{ PURCHASE_ORDER_REVISION : revisions
    PURCHASE_ORDER_REVISION |o--o{ PURCHASE_ORDER_SIGNED_DOCUMENT : "document of the approval"
    PURCHASE_ORDER_REVISION |o--o| PURCHASE_ORDER : "child PO B of a split"
    PURCHASE_ORDER |o--o{ PURCHASE_ORDER : "split_from"
    PURCHASE_ORDER ||--o{ PURCHASE_ORDER_CHANGE : history
    RECOMMENDATION_UNIT_EVENT |o--o{ NOTIFICATION : "source of the new types"
    PURCHASE_ORDER |o--o{ NOTIFICATION : "po_id (null on the new types)"
    PURCHASE_ORDER {
        int revision_no "new, default 0"
        string split_base_number "new, null unless split"
        string split_suffix "new, A to Z"
        string split_from_po_id "new, PO B only"
    }
    PURCHASE_ORDER_SIGNED_DOCUMENT {
        enum source "APPROVE, PUBLISH, REVISION, SPLIT_ORIGIN, SPLIT_CHILD"
        int revision_no
        string file_key "server key, unique"
        string sha256
        boolean is_active "one active per PO"
    }
    PURCHASE_ORDER_REVISION {
        enum type "AMEND, SPLIT, CANCEL_REMAINDER"
        enum status "PENDING, APPLIED, RETURNED, WITHDRAWN"
        int revision_no "set when APPLIED"
        json request
        json before_snapshot
        json after_snapshot
    }
    NOTIFICATION {
        string po_id "nullable for the new types"
        string unit_event_id "new source column"
    }
```

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `PurchaseOrderSignedDocument` (`purchase_order_signed_documents`, new) | Each signed PO document of an approve, a setting-off submit, a revision approve, or a split approve (BR2, BR4, BR6, BR25) | `slug` unique; `file_key` unique; FK `po_id` → `purchase_orders` Restrict; FK `revision_id` → `purchase_order_revisions` Restrict (nullable); partial unique `purchase_order_signed_documents_active_key` (`po_id`) WHERE `is_active`; CHECK `_size_check` (`size_bytes BETWEEN 1 AND 52428800`); CHECK `_mime_check` (`mime_type IN ('application/pdf','image/jpeg','image/png')`); CHECK `_sha_check` (`sha256 ~ '^[0-9a-f]{64}$'`); CHECK `_active_check` (`is_active = (deactivated_at IS NULL)`); CHECK `_revision_check` (`source IN ('APPROVE','PUBLISH') = (revision_id IS NULL)`) | (`po_id`, `uploaded_at` desc, `id` desc) for the history read; the partial unique | implemented |
| `PurchaseOrderRevision` (`purchase_order_revisions`, new) | One PO Revision: an immediate change, a pending amend, a split, or a cancel of the open quantity (BR19–BR25, BR28, BR29) | `slug` unique; FK `po_id` Restrict; FK `child_po_id` → `purchase_orders` Restrict, unique (nullable); partial unique `purchase_order_revisions_pending_key` (`po_id`) WHERE `status = 'PENDING'` (BR21); unique (`po_id`, `revision_no`); CHECK `_number_check` (`(status = 'APPLIED') = (revision_no IS NOT NULL)`, `revision_no >= 1`); CHECK `_decision_check` (`status = 'PENDING'` ⇔ `decided_at IS NULL`); CHECK `_close_check` (`status IN ('RETURNED','WITHDRAWN')` ⇔ `close_reason` not blank); CHECK `_child_check` (`child_po_id IS NULL OR (type = 'SPLIT' AND status = 'APPLIED')`); CHECK `_approval_check` (`type = 'AMEND' OR needs_approval`) | (`po_id`, `requested_at` desc, `id` desc); (`status`, `requested_at`) for the worklist; the partial unique | implemented |
| `PurchaseOrder` (`purchase_orders`) | New columns `revision_no`, `split_base_number`, `split_suffix`, `split_from_po_id` | CHECK `_revision_no_check` (`revision_no >= 0`); CHECK `_split_pair_check` (both split columns null, or `split_suffix ~ '^[A-Z]$'` and `split_base_number` not blank); unique (`split_base_number`, `split_suffix`); FK `split_from_po_id` Restrict | the unique pair serves the family read | implemented |
| `PurchaseOrderDecisionRequest` (`purchase_order_decision_requests`) | Idempotency of approve, submit, amend, cancel, revision approve, and revision return. New scopes only ([api.md](api.md#idempotency-and-resend)) | existing unique (`idempotency_scope`, `idempotency_key`); no schema change | existing | implemented (no migration) |
| `PurchaseOrderActionRequest` (`purchase_order_action_requests`, PU2) | Idempotency of the WO return, scope `po-wo-return:<actor id>` (≤ 49 characters) | existing (PU2) | existing | implemented (no migration) |
| `PurchaseOrderChange` (`purchase_order_changes`) | New PO-level types `REVISION_REQUESTED`, `REVISION_RETURNED`, `REVISION_WITHDRAWN`, `SPLIT_APPLIED`, `SPLIT_CREATED`, `WORK_ORDERS_RETURNED`, `DRAFT_ADJUSTED` | `purchase_order_changes_draft_row_check` widened to the new types (`po_item_id IS NULL`) | existing | implemented |
| `RecommendationUnitEvent` (`recommendation_unit_events`) | New types `DRAFT_PO_WO_RETURNED`, `DRAFT_PO_ADJUSTED` | `recommendation_unit_events_po_event_check` widened to the new types | existing | implemented |
| `RMWorkOrderChange` (`rm_work_order_changes`) | New type `PO_RETURNED`: one row per returned WO with the reason (BR11) | existing; `reason` holds the return reason | existing | implemented |
| `Notification` (`notifications`) | New types `RECOMMENDATION_WO_RETURNED`, `DRAFT_PO_ADJUSTED`; new source column `unit_event_id`; `po_id` becomes nullable | FK `unit_event_id` → `recommendation_unit_events` Restrict; unique (`account_id`, `unit_event_id`); `notifications_source_check` widened: the new types need `unit_event_id` and `po_id IS NULL`, every old type keeps `po_id IS NOT NULL` and its own source | (`unit_event_id`) | implemented |
| `PurchaseOrderDeletionAudit` (`purchase_order_deletion_audits`) | A draft emptied by a WO return or a draft adjustment gets the existing audit row: `reason` "Dikembalikan ke PPIC: <reason>" or "Disesuaikan oleh revisi Rekomendasi" | existing (no schema change) | existing | implemented (no migration) |
| `POWorkOrderAllocation` (`po_work_order_allocations`) | A return deletes the allocation rows of the returned WOs; a split moves allocation rows to PO B lines; a draft adjustment changes `allocated_qty`, `work_order_priority`, and `recommendation_sign_off_id` | existing (PU2 keys) | existing | implemented (no migration) |

### `purchase_order_signed_documents` columns

| Column | Meaning |
|---|---|
| `id`, `slug` | identity; `slug` is the public id in the URLs |
| `po_id` | the PO the document signs |
| `revision_id` | the revision whose approve stored it; null for `APPROVE` and `PUBLISH` |
| `revision_no` | the revision number of the PO after the approval (0 for `APPROVE` and `PUBLISH`; PO B starts at 0) |
| `source` | `APPROVE` (PO approve), `PUBLISH` (setting-off submit), `REVISION` (amend approve), `SPLIT_ORIGIN` (PO A of a split), `SPLIT_CHILD` (PO B of a split) |
| `file_key` | S3 key `purchase-signed-documents/<po id>/<uuid>.<ext>`, generated by the server (AB8) |
| `original_name` | the client file name, at most 255 characters, control characters removed; display only |
| `mime_type`, `size_bytes`, `sha256` | from the content sniff and the bytes, not from the client |
| `uploaded_by`, `uploaded_at` | the approver email and the time of the approval |
| `is_active`, `deactivated_at` | the active document of the PO; a later approval sets the old one inactive in the same transaction |

### `purchase_order_revisions` columns

| Column | Meaning |
|---|---|
| `id`, `slug` | identity |
| `po_id` | PO A (the revised PO) |
| `type` | `AMEND`, `SPLIT`, `CANCEL_REMAINDER` |
| `status` | `PENDING`, `APPLIED`, `RETURNED`, `WITHDRAWN` (BR29) |
| `needs_approval` | false only for an `AMEND` that applied at once (BR20) |
| `revision_no` | the PO revision number this revision created; null until `APPLIED` |
| `reason` | the request reason (1–500 characters) |
| `request` | the canonical request: the changed amend fields with their values at request time, or the split lines, charge choices, and PO B terms, or `cancellations` ([Request shape](#request-shape)) |
| `before_snapshot`, `after_snapshot` | the full PO at apply time: header, lines, charges, payment terms (BR19). Null unless `APPLIED` |
| `po_version_at_request` | the PO version when the request was stored; display and audit only |
| `requested_by`, `requested_at` | the requester email and time |
| `decided_by`, `decided_at` | the actor and time that closed the row: the approver (approve, return) or the withdrawing user (withdraw); on an immediate change the requester and the same time |
| `close_reason` | the reason of a return or a withdraw (1–500 characters); null for `PENDING` and `APPLIED` |
| `child_po_id` | PO B of an applied split |

## Request shape

`request` is JSON, written by the server from the validated body (S10, no client field is stored as-is):

| `type` | Keys | Bound |
|---|---|---|
| `AMEND` | `after`: the changed amend fields only (`expected_delivery_date`, `po_date`, `po_number_change`, `currency`, `exchange_rate`, `items[]` with `line_slug`, `unit_price`, `ordered_qty`, `unit_id`, `sync_master_price`, `charges[]`, `no_additional_charges`, `vat_exempt`, `payment_terms[]`, notes); `before`: the stored value of each of those fields at request time (the newer-wins check at the approve, BR21, AC40) | ≤ 100 lines, ≤ 20 charges, ≤ 20 terms (the amend schema bounds) |
| `SPLIT` | `lines[]` of `{ line_slug, quantity }` (the server resolves each request `split_lines[].item_slug` to the PO line slug, and each `split_charges[].charge_slug` to the charge id, under the PO lock; unknown slugs answer 422; the stored row holds only the resolved ids) (decimal strings with the line scale); `charges[]` of `{ charge_id, mode }` (`KEEP_ON_A`, `MOVE_TO_B`, `DIVIDE`; every FIXED charge of PO A, `KEEP_ON_A` when the request left it out); `terms_b` = `{ mode: COPY_PATTERN }` or `{ mode: MANUAL, payment_terms: [{ amount, due_date }] }` (BR24, BR28) | 1–100 lines, ≤ 20 charges, ≤ 20 terms |
| `CANCEL_REMAINDER` | `cancellations[]` of `{ line_slug, quantity }` (existing cancel body) | ≤ 100 lines |

The line and charge references are `purchase_order_items.id` and charge row ids, read back by id at the approve. A line or charge
that no longer exists at the approve fails the guard (409 `PO_REVISION_GUARD_FAILED`).

## Snapshot shape

`before_snapshot` and `after_snapshot` hold one object: `header` (`po_number`, `po_date`, `expected_delivery_date`,
`currency`, `exchange_rate`, `vat_exempt`, `no_additional_charges`, totals, notes, `supplier` `{ id, name }`), `lines[]`
(`id`, `item_name`, `unit`, `ordered_qty`, `unit_price`, `cancelled_qty`, `received_qty`), `charges[]`, `payment_terms[]`
(percent, due date, amount, status). Decimals are strings with the column scale. Size: at most 100 lines, so one snapshot is
far below 1 MB.

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `PurchaseOrderSignedDocumentSource` (new) | `packages/shared/src/enums.ts` | `APPROVE`, `PUBLISH`, `REVISION`, `SPLIT_ORIGIN`, `SPLIT_CHILD` | implemented |
| `PurchaseOrderRevisionType` (new) | same | `AMEND`, `SPLIT`, `CANCEL_REMAINDER` | implemented |
| `PurchaseOrderRevisionStatus` (new) | same | `PENDING`, `APPLIED`, `RETURNED`, `WITHDRAWN` | implemented |
| `PurchaseOrderChangeType` | existing list | plus `REVISION_REQUESTED`, `REVISION_RETURNED`, `REVISION_WITHDRAWN`, `SPLIT_APPLIED`, `SPLIT_CREATED`, `WORK_ORDERS_RETURNED`, `DRAFT_ADJUSTED` | implemented |
| `RecommendationUnitEventType` | existing list | plus `DRAFT_PO_WO_RETURNED`, `DRAFT_PO_ADJUSTED` | implemented |
| `RMWorkOrderChangeType` | existing list | plus `PO_RETURNED` | implemented |
| `NotificationType` | existing list | plus `RECOMMENDATION_WO_RETURNED`, `DRAFT_PO_ADJUSTED` | implemented |
| – (wire only) | `packages/shared/src/purchase/po/` | blocker cause `RECOMMENDATION_IN_REVISION`, action `WAIT_PPIC_REVISION`; `approval_kind` (`NEW_PO`, `REVISION`, `SPLIT`, `CANCEL_REMAINDER`); split charge `mode` (`KEEP_ON_A`, `MOVE_TO_B`, `DIVIDE`); `terms_b.mode` (`COPY_PATTERN`, `MANUAL`); progress `group` (`RECOMMENDATION_APPROVAL`); progress step keys and statuses; recommendation `po_state` (`LINKED`, `DRAFT_ADJUST`, `RETURNED`); recommendation unit cause `DRAFT_ADJUSTMENT_NOT_EXACT` (`packages/shared/src/forecast/recommendation/`) | implemented |

`bun scripts/check-parity.ts --strict` fails when a Prisma enum and its `@erp/shared` list differ (D06).

## Allocation invariants (BR17)

| Invariant | Enforced by | Why there |
|---|---|---|
| For each WO, Σ(allocated − cancelled) over non-cancelled POs ≤ the approved WO quantity | existing WO cap; the draft adjustment checks the sum per adjusted WO under the WO row locks and rolls back with 409 `RECOMMENDATION_WO_ALLOCATION_EXCEEDED` (a defect guard; no valid input reaches it) | a sum over many rows is not a CHECK (PU2 exception to D13) |
| One draft line per WO need: the approve creates a new draft line only for a WO with no draft allocation | service rule in the Recommendation approve, under the unit EXCLUSIVE lock and the WO row locks | crosses POs and units |
| A WO total may change only through the WO return (BR9), the draft adjustment (BR16), and the approved cancel of the open quantity (BR23) | each path writes its own history row; every other PU3 write keeps the PU2 sum check (`draft-flexibility/data.md` → Allocation invariants) | the PU2 invariant names these paths as its allowed exceptions (README → Rule changes) |
| A WO return removes only the allocations of the named WOs; other allocations of the draft stay equal | service check after the writes (sum per untouched WO before and after), 422 `PO_ACTION_BLOCKED` `QUANTITY_MISMATCH` as PU2 | the PU2 sum check |
| A split moves allocations with the quantity; Σ(allocated − cancelled) per WO over A and B is the same before and after | the same sum check, under the WO row locks | as above |
| A line holds at most one Recommendation allocation | PU2 partial unique `po_work_order_allocations_line_recommendation_key` | unchanged; the split writes one row per moved allocation on its own PO B line |

## History row shape

PO-level shape of PU1 (`po_item_id` null, `created_by` = actor email, `before` and `after` with only the changed values,
decimals as strings with the column scale):

| Type | Written on | `reason` | `before` / `after` |
|---|---|---|---|
| `AMENDED` (existing) | the PO, when a revision applies (immediate or approved) | the revision reason | existing keys; `after` adds `revision_no`, `revision_slug`, `signed_document_slug` (null for an immediate change) |
| `REMAINDER_CANCELLED` (existing) | the PO, when a cancel revision is approved | the revision reason | existing keys; `after` adds `revision_no`, `revision_slug` |
| `APPROVED` (existing) | the PO, at the approve or the setting-off submit | – | `after` adds `signed_document_slug` |
| `REVISION_REQUESTED` | the PO, when a pending revision is stored | the request reason | `after`: `{ revision_slug, type, fields[] }` (the changed field keys) |
| `REVISION_RETURNED` | the PO, at a return | the return reason | `after`: `{ revision_slug, type }` |
| `REVISION_WITHDRAWN` | the PO, at a withdraw | the withdraw reason | `after`: `{ revision_slug, type }` |
| `SPLIT_APPLIED` | PO A | the revision reason | `before.po_number`, `after.po_number` (on the first split), `lines.<id>.ordered_qty` before and after, `after.split_to` `{ po_id, slug, po_number }`, `after.revision_no`, `signed_document_slug`, `charges.<id>` amount before and after (moved or divided FIXED charges), terms before and after |
| `SPLIT_CREATED` | PO B | the revision reason | `before` = `{ "version": 0 }`; `after.split_from` `{ po_id, slug, po_number }`, every line, every charge with its `split_mode`, the terms with `terms_b_mode`, `signed_document_slug` |
| `WORK_ORDERS_RETURNED` | the draft (not written when the draft is deleted: the deletion audit holds the reason) | the return reason | `after.work_orders[]` `{ work_order_id, quantity }`, `lines.<id>.ordered_qty` before and after, removed line ids |
| `DRAFT_ADJUSTED` | each adjusted draft that stays | "Revisi Recommendation <unit label>" | `lines.<id>.ordered_qty` and `work_order_priority` before and after, removed line ids, `after.source` = "RECOMMENDATION_REVISION" (AC26 text "Revisi Recommendation") |

Bounds (L458): `reason` fits `VarChar(500)`; one row holds at most 100 lines.

## Unit event rows

One row per action and unit, in the action transaction, with the unit identity of the sign-off, the actor email, and the PO
copy (`po_slug`, `po_number`, `supplier_name`):

| `event_type` | `sign_off_id` | `note` |
|---|---|---|
| `DRAFT_PO_WO_RETURNED` | the APPROVER row of the returned allocations | the return reason (≤ 500) |
| `DRAFT_PO_ADJUSTED` | the new APPROVER row of the approve | "Disesuaikan: <n> baris" |
| `DRAFT_PO_DELETED` (existing) | as today | "Dikembalikan ke PPIC: <reason>" or "Disesuaikan oleh revisi Rekomendasi", cut to 500 |

The widened `recommendation_unit_events_po_event_check` requires `po_slug`, `supplier_name`, and `sign_off_id`, and no
`work_order_id`, for the new types too. `rm_work_order_changes` holds the WO side: one `PO_RETURNED` row per returned WO
(`before` `{ po_slug, po_label, quantity }`, `after` `{ quantity: "0" }` of the returned part, `reason`, the unit columns).

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `PurchaseOrderSignedDocument` | `id`, `slug`, `file_key` | `revision_no` repeats the PO revision number at the time of the approval on purpose: it is a historical fact, not a copy of a current value | BCNF |
| `PurchaseOrderRevision` | `id`, `slug`, (`po_id`, `revision_no`) | `before_snapshot` and `after_snapshot` are stored derived values on purpose: the PO changes later, and the compare view of an old revision must not change (BR19) | BCNF |
| `PurchaseOrder` split columns | `split_base_number` is derived from the first split, not from `po_number` | a later number change is refused on a split family ([flow.md](flow.md#split-numbering)), so no drift | BCNF |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `PurchaseOrderSignedDocument` | never; a new approval sets the old row inactive | the S3 object stays | BR4 (old documents stay readable) |
| `PurchaseOrderRevision` | never | – | BR19, S17 |
| S3 object of a refused or replayed upload | deleted in the same request (`deleteObject`) | a crash between the S3 put and the commit leaves an orphan object; the log names its key | L233; no sweep job (README risk) |
| `PurchaseOrder` (a draft emptied by a return or an adjustment) | hard delete with an audit row (existing draft delete path) | `purchase_order_deletion_audits` | BR9, BR16 |
| `Notification` of the new types | as other notifications (no delete path) | – | notification module |

A PO that holds a signed document is never a draft, so the draft delete never meets the Restrict FK. A split PO B is never
deleted (it is born `ORDERED`).

## Bounds

| Bound | Value | Reason |
|---|---|---|
| File size | 1 byte to 50 MB | README BR2 |
| Files per approve | 1; 2 on a split approve | BR2, BR25 |
| Revisions per PO | at most 100 rows (the request refuses the 101st with 422 "Batas revisi PO tercapai") | bounds the list read without paging; a PO with more revisions is a process defect |
| Split letters per family | `A` to `Z` (25 children) | one uppercase letter (the number grammar) |
| WOs per return | 1–100 | the PU1 line bound |
| Reason | 1–500 characters | `VarChar(500)` |

## Migrations

Three migrations, all data-preserving. The enum values commit before a CHECK names them (PostgreSQL refuses a new enum value in
the transaction that added it). Folder names sort after the newest PU2 migration (`20261231060100_po_flexibility_core`,
L138); the branch renames them at finish when `staging` has a newer one (L657).

| Order | Migration | Change | Data effect |
|---|---|---|---|
| 1 | `20261231070000_po_transaction_control_enum_values` | `CREATE TYPE` for the three new enums; `ALTER TYPE … ADD VALUE` for `PurchaseOrderChangeType` (seven values), `RecommendationUnitEventType`, `RMWorkOrderChangeType`, `NotificationType` | none |
| 2 | `20261231070100_po_transaction_control_core` | add `purchase_orders.revision_no` (`INTEGER NOT NULL DEFAULT 0`), `split_base_number`, `split_suffix`, `split_from_po_id` with their CHECKs, unique, and FK; create `purchase_order_signed_documents` and `purchase_order_revisions` with their CHECKs, partial uniques, and indexes; drop and add `purchase_order_changes_draft_row_check`, `recommendation_unit_events_po_event_check` with the new types (each CHECK keeps the PU2 values `SUPPLIER_CHANGED`, `DRAFT_MERGED`, `DRAFT_SPLIT`, `DRAFT_PO_SUPPLIER_CHANGED`, `DRAFT_PO_MERGED`, `DRAFT_PO_SPLIT`); replace `purchase_order_numbers_series_guard()` ([Series guard](#series-guard)) | none: the new columns get defaults or null; no row changes. Every stored row has an old type, so it passes the widened CHECKs |
| 3 | `20261231070200_po_transaction_control_notification_source` | `ALTER TABLE notifications ALTER COLUMN po_id DROP NOT NULL`; add `notifications.unit_event_id` with FK Restrict, unique (`account_id`, `unit_event_id`), and index; drop and add `notifications_source_check` with the new types. A `be` task owns it with its readers, because a nullable change is not additive for `apps/api` (L212) | none: every stored notification has an old type and a non-null `po_id`, so it passes the widened CHECK |

BR8 needs no backfill: a PO `ORDERED` before the release has no document row and shows "Belum ada"; a `PENDING_APPROVAL` PO
follows the new approve. `revision_no` 0 is correct for every old PO: old `AMENDED` rows are history without a revision number
(the compare view starts at the release). Deploy API and web together ([api.md](api.md#contract-compatibility)).

`schema.prisma` declares the partial uniques with `where: raw(...)` and a `map` (L014, L476). CHECKs on the changed tables (L261,
L546): `purchase_orders` has the status and money CHECKs of earlier migrations (none names the new columns);
`purchase_order_changes` has `_draft_row_check` (PU1) and `_supplier_note_check` (PU2); `recommendation_unit_events` has
`_scope_shape_check`, `_month_check`, `_year_check`, `_po_event_check`, `_move_event_check`; `notifications` has the category
CHECK and `_source_check`. Only `_draft_row_check`, `_po_event_check`, and `_source_check` name types; the plan reads each one
from the newest migration that defines it before it rewrites it.

### Series guard

`purchase_order_numbers_series_guard()` (`20261202041237_po_number_format/migration.sql:131-162`) refuses a registry insert
when another PO holds the same series value. `<base>-A` and `<base>-B` parse to the base series value, so PO B would fail. The
new function keeps every line and adds one exemption: the other row belongs to a PO with the same non-null
`split_base_number` as the new row's PO. It still takes the `7302003` advisory lock. Old-format numbers (`PO-YYYYMM-NNNNNN`)
and fragrance numbers have no series (`series_key` null) for a suffixed value, so the guard does not run; the unique
(`split_base_number`, `split_suffix`) and the registry primary key stay the guards there.

Rehearsal (read-only on a clone of a fresh production dump, before release; the plan records the counts):

1. `PENDING_APPROVAL` POs: count per category (they need a document after the release, BR8; the release note names them).
2. Numbers that already end in `-[A-Z]` (legacy suffix): count. A legacy suffix number has no `split_base_number`, so
   its first split appends `-A` and `-B` to the full number (for example `POL20260930005-B-A`). The registry series guard
   does not parse such numbers.
3. `notifications` rows with `po_id` null → must be 0 before the migration.
4. Row counts of `purchase_orders`, `purchase_order_changes`, `recommendation_unit_events`, `notifications`, and
   `purchase_order_numbers` before and after the migrations → equal.

## Data rules

- `purchase_order_signed_documents_active_key`: one active document per PO (BR4).
- `purchase_order_revisions_pending_key`: one waiting revision per PO (BR21); a parallel second request fails on it (P2002 →
  409 `PO_REVISION_PENDING`) after the service check under the PO lock.
- Unique (`po_id`, `revision_no`): no two revisions share a number; the number is read and set under the PO row lock.
- Unique (`split_base_number`, `split_suffix`): no two POs share a split letter; the letter is chosen under the family locks.
- `notifications_source_check` (widened): the new types carry `unit_event_id` and no `po_id`, so a deleted draft never blocks on
  a Restrict FK from a notification.
- The WO total of BR17: service checks under the WO row locks ([Allocation invariants](#allocation-invariants-br17)).
