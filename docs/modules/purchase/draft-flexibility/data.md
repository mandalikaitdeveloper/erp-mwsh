# Purchase — Draft PO flexibility — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and `apps/api/prisma/migrations/`. This file shows the model
and the decisions, not every column type. Global ERD: `apps/api/docs/DATABASE.md`. PU1 data: [draft-po-management
data.md](../draft-po-management/data.md).

Status of every item: `implemented` on `feature/purchase-draft-flexibility` ([plan](../../../plans/2026-12-29-purchase-draft-flexibility.md), records T70). The production database is never reset: every migration below is data-preserving
and runs with `prisma migrate deploy`.

## Model

```mermaid
erDiagram
    PURCHASE_ORDER ||--o{ PURCHASE_ORDER_ITEM : contains
    PURCHASE_ORDER_ITEM ||--o{ PO_WORK_ORDER_ALLOCATION : "WO part"
    RM_WORK_ORDER ||--o{ PO_WORK_ORDER_ALLOCATION : "allocated to"
    PURCHASE_ORDER ||--o{ PURCHASE_ORDER_CHANGE : history
    PURCHASE_ORDER_ACTION_REQUEST }o..o{ PURCHASE_ORDER : "result names PO slugs (no FK)"
    PURCHASE_ORDER_DELETION_AUDIT }o..o{ PURCHASE_ORDER : "snapshot of a merged draft (no FK)"
    RECOMMENDATION_UNIT_EVENT }o..|| RECOMMENDATION_SIGN_OFF : "APPROVER row"
    PO_WORK_ORDER_ALLOCATION {
        decimal allocated_qty
        decimal cancelled_qty
        string recommendation_sign_off_id "kept when the allocation moves"
        enum work_order_priority "kept when the allocation moves"
    }
    PURCHASE_ORDER_CHANGE {
        enum type "gains SUPPLIER_CHANGED, DRAFT_MERGED, DRAFT_SPLIT"
        string po_item_id "null on the new types (widened CHECK)"
        string reason "required on SUPPLIER_CHANGED (new CHECK)"
        json before
        json after
    }
    PURCHASE_ORDER_ACTION_REQUEST {
        string idempotency_scope
        uuid idempotency_key
        string request_hash
        json response
    }
    RECOMMENDATION_UNIT_EVENT {
        enum event_type "gains DRAFT_PO_SUPPLIER_CHANGED, DRAFT_PO_MERGED, DRAFT_PO_SPLIT"
        string po_slug
        string note
    }
```

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `POWorkOrderAllocation` (`po_work_order_allocations`) | WO part of a line. A PU2 action moves a row to another line or divides it into rows on several lines; it keeps `recommendation_sign_off_id` and `work_order_priority` (BR12) | drop the partial unique `po_work_order_allocations_work_order_sign_off_key` (`schema.prisma:2560`); add the partial unique `po_work_order_allocations_line_recommendation_key` on (`po_item_id`) where `recommendation_sign_off_id IS NOT NULL`; keep `@@unique([work_order_id, po_item_id])`, `_quantity_check`, `_cancelled_line_check`, `_recommendation_pair_check` | the new partial unique; existing `@@index([po_item_id])`, `@@index([recommendation_sign_off_id])` | implemented |
| `PurchaseOrderChange` (`purchase_order_changes`) | Domain history (S17: append-only). New types `SUPPLIER_CHANGED`, `DRAFT_MERGED`, `DRAFT_SPLIT`, one row per affected draft and action at the PO level | `purchase_order_changes_draft_row_check` widened to the new types (`po_item_id IS NULL`); new CHECK `purchase_order_changes_supplier_note_check` | existing `@@index([po_id, created_at])` serves the history read and the `supplier_changes` read | implemented |
| `PurchaseOrderActionRequest` (`purchase_order_action_requests`, new) | Idempotency of the three PU2 writes: the key, the hash, and the first result, written first in the action transaction (BR18, S11) | `@@unique([idempotency_scope, idempotency_key])`; CHECK `purchase_order_action_requests_hash_check`: `"request_hash" ~ '^[0-9a-f]{64}$'` (64 lowercase hex characters, migration `20261231060100_po_flexibility_core`) | the unique index | implemented |
| `RecommendationUnitEvent` (`recommendation_unit_events`) | Unit lifecycle events (recommendation BR22). New types `DRAFT_PO_SUPPLIER_CHANGED`, `DRAFT_PO_MERGED`, `DRAFT_PO_SPLIT`; `DRAFT_PO_CREATED` is reused for each new draft | `recommendation_unit_events_po_event_check` widened to the new types | existing | implemented |
| `PurchaseOrderDeletionAudit` (`purchase_order_deletion_audits`) | A draft that a merge removes gets the existing audit row: `reason` = "Digabung ke <main label>", `snapshot.merged_into` = `{ po_id, slug }` | existing (no schema change; `snapshot` is JSON, `reason` is `VarChar(500)`) | existing | implemented (no migration) |
| `PurchaseOrder`, `PurchaseOrderItem` | Unchanged columns. A supplier change writes `supplier_id`, `currency`, the line prices, and the totals of the draft; the version bumps (D12) | existing | existing | implemented (no migration) |

`purchase_order_action_requests` columns: `id` (uuid), `idempotency_scope` (varchar 100: `po-supplier-change:<actor id>`,
`po-merge:<actor id>`, `po-split:<actor id>`; the longest is 55 characters), `idempotency_key` (uuid), `request_hash` (varchar
64), `response` (JSON, nullable in the column, never null after a commit: the write response without `replayed`), `created_at`.
No foreign key: a merge removes drafts that the stored result names, and a later draft delete must not touch the row (the PU1
bulk row rule).

Row lifecycle ([flow.md](flow.md#idempotency-in-the-action-transaction)): the action inserts the row with `response` null as
its first write inside its transaction, writes the effects, then sets `response` in the same transaction. No other session sees
the null state: the row becomes visible only at the commit. A parallel request with the same key waits on the unique index
until the first transaction ends; after a commit it gets P2002, rolls back, and re-reads the row (L393); after a rollback it
continues as the first request. `response` never changes after the commit. CHECK
`purchase_order_action_requests_hash_check` only; the null state needs no CHECK because no committed row holds it, and the plan
tests that every write path sets `response`.

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `PurchaseOrderChangeType` | `PurchaseOrderChangeType` in `packages/shared/src/enums.ts` | existing values plus `SUPPLIER_CHANGED`, `DRAFT_MERGED`, `DRAFT_SPLIT` | implemented |
| `RecommendationUnitEventType` | its list in `packages/shared/src/enums.ts` | existing values plus `DRAFT_PO_SUPPLIER_CHANGED`, `DRAFT_PO_MERGED`, `DRAFT_PO_SPLIT` | implemented |
| – (wire only, no column) | `packages/shared/src/purchase/po/`: the blocker cause, owner, and action enums gain the PU2 values (api.md → Blockers); split `kind` (`PRIORITY`, `LINES`); supplier change target kind (`NEW`, `EXISTING`) | see [api.md](api.md) | implemented |

`bun scripts/check-parity.ts --strict` fails when a Prisma enum and its `@erp/shared` list differ (D06).

## Allocation invariants (BR12)

| Invariant | Enforced by | Why there |
|---|---|---|
| One allocation per WO per line | existing `@@unique([work_order_id, po_item_id])` | unchanged |
| A line holds at most one Recommendation allocation (recommendation BR28 sentence 2) | new partial unique `po_work_order_allocations_line_recommendation_key` (`po_item_id`) where `recommendation_sign_off_id IS NOT NULL` | today it holds by construction only; a merge and a split now write allocation rows, so the DB states it (D13) |
| One WO may hold Recommendation allocations on several lines of several drafts | the old partial unique (`work_order_id`, `recommendation_sign_off_id`) is dropped | a split by quantity and a supplier move of part of a line give one WO two rows with the same sign-off (AC19) |
| For each WO, Σ(allocated − cancelled) over all lines is the same before and after a PU2 action | service check in the action transaction, after the WO rows are locked (`lockWorkOrders`, `purchase-order.shared.ts`): the action reads the sum per touched WO before its writes and again after them, and rolls back with 422 `PO_ACTION_BLOCKED` `QUANTITY_MISMATCH` when one differs | a sum over many rows is not a CHECK; a trigger would also block the legal cancel and approve paths. Documented exception to D13, as PU1 Line Priority |
| Σ(allocated − cancelled) per WO ≤ the WO quantity | existing WO cap (`po.service.ts:1727-1747`) | unchanged; BR12 keeps the sum equal, so the cap holds |
| No legacy allocation (sign-off null) on a line of a draft that holds a Recommendation allocation | service check (existing `RECOMMENDATION_ALLOCATION_LOCKED` rule, recommendation BR28) | crosses lines and allocations |
| Two allocations of one WO that meet on one line (a merge of two parts of the same WO) | the merge joins them into one row: `allocated_qty` and `cancelled_qty` add up; it joins only when `recommendation_sign_off_id` and `work_order_priority` are equal, else it refuses with `SAME_ITEM_OTHER_WO` | the unique (`work_order_id`, `po_item_id`) allows one row; README design choice D5 |

Callers of the dropped key (L082, L137): only `apps/api/src/test/migration/recommendation-approval.migration.test.ts` names it.
The Recommendation approve keeps its own guards (unit locks, the APPROVER row per MAKER row, the BR16 remainder under the lock);
its double-approve tests stay. The plan updates the migration test and recommendation data.md:188. The new line key also
refused four old test fixtures that built two Recommendation allocations on one line (`po.detail-recommendation.test.ts`,
`amend.recommendation.test.ts`); T13 changed them to one allocation per line (plan ledger, decision T13).

## History row shape

The new types follow the PU1 PO-level shape (`po_item_id` null, `created_by` = actor email, `before` and `after` with only the
changed values, decimals as strings with the column scale):

| Type | Written on | `reason` | `before` / `after` |
|---|---|---|---|
| `SUPPLIER_CHANGED` | the changed draft (BR1); the origin and the target of a line move (BR2) | the change note, required (CHECK) | `header.supplier` (`{ id, slug, name, category }`), `header.currency`, `lines.<slug>.unit_price`, totals; a move adds `after.moved_lines` (`[{ line_slug, item_name, ordered_qty }]`) and `after.moved_to` on the origin, `after.moved_from` on the target |
| `DRAFT_MERGED` | the main draft | the optional reason | `after.merged_from` (`[{ po_id, slug, po_label }]`), `lines.<slug>` with `ordered_qty` and `origin_slug` per received or joined line, header values that changed (charges, terms amounts) |
| `DRAFT_SPLIT` | the origin and each new draft | the optional reason | origin: `lines.<slug>.ordered_qty` before and after, `after.split_to` (`[{ slug }]`); new draft: `before` = `{ "version": 0 }`, `after.split_from` (`{ slug, po_label }`) and every line |

A removed draft of a merge gets no new change row: the existing draft delete copies its rows into the deletion audit snapshot
(`deleted-draft.service.ts:101-118`), and the main draft holds `DRAFT_MERGED`.

Bounds (L458): `reason` fits `VarChar(500)` (request bound 500); one row holds at most 100 lines; `merged_from` holds at most 9
drafts; `split_to` at most 10.

`supplier_changes` and `supplier_changed` are reads of the `SUPPLIER_CHANGED` rows; no flag column exists (BR21). The
`supplier_changes` read leaves out a line that has no price in `before` (a line that came in with a move). It skips a whole
row that does not parse, for example a stored price that is not a nonnegative decimal string (`po.service.ts` →
`readSupplierChanges`); the detail read never fails on such a row.

## Unit event rows

One row per affected unit (the APPROVER row of the moved allocations), in the action transaction, with the unit identity of the
sign-off (scope, group or projection, month, year), the actor email, and the PO copy:

| `event_type` | `po_slug`, `po_number`, `supplier_name` | `note` |
|---|---|---|
| `DRAFT_PO_SUPPLIER_CHANGED` | the draft that holds the unit lines after the change; the new supplier name | "Dari <old supplier name>" (≤ 100 + 5 characters) |
| `DRAFT_PO_MERGED` | one row per removed draft that held lines of the unit: that draft | "Digabung ke <main slug>" (≤ 255 + 12 characters) |
| `DRAFT_PO_SPLIT` | the origin draft | "Dipisah ke <n> draft" |
| `DRAFT_PO_CREATED` (existing) | each new draft of a split or a line move that holds lines of the unit | `null` |

The widened `recommendation_unit_events_po_event_check` requires `po_slug`, `supplier_name`, and `sign_off_id`, and no
`work_order_id`, for the three new types too.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `PurchaseOrderActionRequest` (`purchase_order_action_requests`) | `id`, (`idempotency_scope`, `idempotency_key`) | `response` is a stored derived value on purpose: a replay returns the first result after the drafts changed or were removed (S11) | BCNF |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `PurchaseOrder` (a draft removed by a merge) | hard delete with an audit row (existing draft delete path) | `purchase_order_deletion_audits.snapshot` keeps the PO, the lines, and the change rows; `reason` "Digabung ke <main label>" | README BR8 (user 2026-12-28 Q3) |
| `PurchaseOrderChange` | never deleted, except the existing draft delete copy | the deletion audit | S17 |
| `PurchaseOrderActionRequest` | never | none (one small row per action) | as `purchase_order_bulk_requests` |
| `RecommendationUnitEvent` | never | – | recommendation BR22 |
| `POWorkOrderAllocation` | a moved row is updated in place or deleted when it joins another row of the same WO on the main draft (merge, README D5) | the `DRAFT_MERGED` row records the origin line | the WO total stays equal (BR12) |

## Bounds (S22, ASSUMPTION-3)

| Bound | Value | Reason |
|---|---|---|
| Drafts per merge | 2–10 | A buyer merges the drafts of one supplier; 10 keeps the preview readable, the PO row locks few, and the request far below the 60 s Hono timeout; the 100-line result bound still applies |
| New drafts per split | 1–10 parts | The same reason; 10 parts × 100 lines bounds the writes of one transaction |
| Lines per request | 1–100 | the PU1 draft bound (`po-draft.schema.ts:50`) |

## Migrations

Two migrations, both data-preserving. The enum values commit before a CHECK names them (PostgreSQL refuses a new enum value in
the transaction that added it). Folder names sort after the newest migration of `staging` (`20261231050200_purchase_payment_read_key`,
L138); the branch renames them at finish when `staging` has a newer one (L657).

| Order | Migration | Change | Data effect |
|---|---|---|---|
| 1 | `20261231060000_po_flexibility_enum_values` | `ALTER TYPE "PurchaseOrderChangeType" ADD VALUE 'SUPPLIER_CHANGED'`, `'DRAFT_MERGED'`, `'DRAFT_SPLIT'`; `ALTER TYPE "RecommendationUnitEventType" ADD VALUE 'DRAFT_PO_SUPPLIER_CHANGED'`, `'DRAFT_PO_MERGED'`, `'DRAFT_PO_SPLIT'` | none |
| 2 | `20261231060100_po_flexibility_core` | drop and add `purchase_order_changes_draft_row_check` with the new types; add `purchase_order_changes_supplier_note_check`: `type <> 'SUPPLIER_CHANGED' OR (reason IS NOT NULL AND btrim(reason) <> '')`; drop and add `recommendation_unit_events_po_event_check` with the new types; `DROP INDEX "po_work_order_allocations_work_order_sign_off_key"`; `CREATE UNIQUE INDEX "po_work_order_allocations_line_recommendation_key" ON "po_work_order_allocations"("po_item_id") WHERE "recommendation_sign_off_id" IS NOT NULL`; create `purchase_order_action_requests` with its unique index and hash CHECK | none: no row changes. Every stored change row and unit event has an old type, so it passes the widened CHECKs. The new unique index fails if a line already holds two Recommendation allocations; recommendation BR28 forbids that, and the rehearsal counts it first (check 1 below) |

`schema.prisma` declares the new partial unique with `where: raw(...)` and a `map`, as the dropped one (L014, L476:
`partialIndexes` is already in use there).

CHECKs on the changed columns (L261, L546): `purchase_order_changes` has `_draft_row_check` (PU1, `20261230000300_po_draft_core`);
`recommendation_unit_events` has `_scope_shape_check`, `_month_check`, `_year_check`, `_po_event_check`, `_move_event_check`
(`20261230000100_recommendation_approval/migration.sql:223-241`). Only `_draft_row_check` and `_po_event_check` name the event
or change types; the move check names only its own two types and stays.

Rehearsal (read-only on a clone of a fresh production dump, before release; the plan records the counts):

1. Lines with two or more Recommendation allocations: `SELECT po_item_id FROM po_work_order_allocations WHERE
   recommendation_sign_off_id IS NOT NULL GROUP BY po_item_id HAVING COUNT(*) > 1` → must be 0.
2. Row counts of `po_work_order_allocations`, `purchase_order_changes`, and `recommendation_unit_events` before and after the
   migrations → equal.
3. To measure at plan (T-rehearsal): drafts per supplier, drafts with the same item in several drafts, drafts with a `PAID` term.

T69 (2026-12-29) ran checks 1–3 on the clones of the three organization databases: check 1 gave 0 and check 2 gave equal
counts on each clone. The counts are in [README → Release note](README.md#release-note).

## Data rules

- `po_work_order_allocations_line_recommendation_key` (new): one Recommendation allocation per line (BR12, BR28).
- `purchase_order_changes_supplier_note_check` (new): a supplier change row always has a non-empty note (BR21); the request
  bound (1–500 after the strip) comes first and answers 400.
- `purchase_order_changes_draft_row_check` (widened): the new types have no `po_item_id`, so a split or merge that deletes a
  line never meets a Restrict FK from its own history row.
- `recommendation_unit_events_po_event_check` (widened): the new event types carry the PO copy and the APPROVER row, no WO.
- `purchase_order_action_requests` unique (`idempotency_scope`, `idempotency_key`): one effect per actor, action, and key (S11).
- The WO total of BR12: service check under the WO row locks (see [Allocation invariants](#allocation-invariants-br12)).
