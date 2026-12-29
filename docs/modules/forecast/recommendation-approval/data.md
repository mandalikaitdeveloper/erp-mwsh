# Forecast — Recommendation approval — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and `apps/api/prisma/migrations/`.
This file shows the model and the decisions, not every column type. Global ERD: `apps/api/docs/DATABASE.md`.
The base model is in [wo-signature data.md](../wo-signature/data.md). This file lists only the delta.

## Model

```mermaid
erDiagram
    RECOMMENDATION_SIGN_OFF ||--o{ PO_WORK_ORDER_ALLOCATION : "approver row links"
    RECOMMENDATION_SIGN_OFF ||--o| RECOMMENDATION_SIGN_OFF : "approver row names its maker row"
    RECOMMENDATION_SIGN_OFF ||--o{ RECOMMENDATION_UNIT_EVENT : "approver row is the source"
    RM_WORK_ORDER ||--o{ PO_WORK_ORDER_ALLOCATION : "is allocated"
    PO_WORK_ORDER_ALLOCATION }o--|| PURCHASE_ORDER_ITEM : "fills"
    PRODEV_PROJECTION ||--o{ RECOMMENDATION_SIGN_OFF : "unit"
    PRODEV_PROJECTION ||--o{ RECOMMENDATION_LEGACY_UNIT : "unit"
    PO_ALLOCATION_CANCEL_REPAIR {
        string id PK
        string allocation_id "snapshot, no FK"
        int work_order_id "snapshot, no FK"
        string po_item_id "snapshot, no FK"
        decimal old_cancelled_qty
        decimal new_cancelled_qty
    }
    RECOMMENDATION_SIGN_OFF {
        string id PK
        int seq
        string scope
        int month
        int year
        string role
        string fingerprint
        string maker_sign_off_id FK
        string end_reason
        string end_note
        boolean is_empty_confirmation
    }
    RECOMMENDATION_LEGACY_UNIT {
        string id PK
        string scope
        int month
        int year
    }
    RECOMMENDATION_ACTION_REQUEST {
        string id PK
        string idempotency_scope
        string idempotency_key
        string request_hash
        json result
    }
    RECOMMENDATION_UNIT_EVENT {
        string id PK
        string scope
        int month
        int year
        string event_type
        string po_slug
    }
    RM_WORK_ORDER {
        int id PK
        string priority
        decimal quantity
        int version
    }
    PO_WORK_ORDER_ALLOCATION {
        string id PK
        int work_order_id FK
        string po_item_id FK
        string recommendation_sign_off_id FK
        string work_order_priority
        decimal allocated_qty "item unit"
        decimal cancelled_qty "item unit"
    }
```

## Models

| Prisma model (table) | Change | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `RecommendationSignOff` (`recommendation_sign_offs`) | New columns: `seq bigint` NOT NULL (the monotonic order of the rows of a unit, see below), `end_note varchar(500)` null, `is_empty_confirmation boolean` NOT NULL default `false`, `maker_sign_off_id` (self FK, Restrict, null). The APPROVER row of a non-empty approve names the MAKER row it approves. New `end_reason` values (see Enums) | The three partial unique active-row indexes stay. Unique `(seq)`. New partial unique `(maker_sign_off_id) WHERE maker_sign_off_id IS NOT NULL`: a level-1 sign-off is approved once. New CHECKs in Data rules | `@@index([maker_sign_off_id])`, `@@index([scope, year, month, seq])` | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| `RecommendationLegacyUnit` (`recommendation_legacy_units`) | New. The frozen set of units that finish in the old flow (BR20) | Three partial unique indexes by scope shape. FK `prodev_projection_id` Restrict. CHECKs `scope_shape`, `month`, `year` | the unique indexes | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| `RecommendationActionRequest` (`recommendation_action_requests`) | New. One row per signed request: `idempotency_scope varchar(100)` (`recommendation:<action>:<actor id>`), `idempotency_key uuid`, `request_hash varchar(64)`, `result jsonb`, `created_at`. The row is written in the transaction of the action, with the first result of every success status, 200 and 201 (BR12, A22). A replay answers 200 | Unique `(idempotency_scope, idempotency_key)`. The same key with another hash answers 409 `IDEMPOTENCY_CONFLICT` in the service (`assertSameRequest`, S11) | the unique index | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| `RecommendationUnitEvent` (`recommendation_unit_events`) | New. One append-only row per lifecycle event that no other row holds with a unit identity (A25). Columns: the unit shape of the sign-off (`scope`, `planning_group`, `prodev_projection_id`, `month`, `year`), `event_type`, `occurred_at`, `actor_email varchar(100)`, `sign_off_id` (FK to the APPROVER row, Restrict, null for a move), `po_slug`, `po_number`, `supplier_name` (all three copied at the event, null for a move), `work_order_id` (null except for a move), `note varchar(500)` (the delete reason) | CHECK `scope_shape`, `month`, `year` as the sign-off row. Two CHECKs for the two shapes of the event (Data rules) | `@@index([scope, year, month])`, `@@index([prodev_projection_id])`, `@@index([sign_off_id])` | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| `RecommendationReleaseSetting` (`recommendation_release_settings`) | New column `approval_released_at timestamp(3)` (UTC, as `released_at`), NULL until the backfill script stores it (BR20, A20). `released_at` is unchanged: it serves wo-signature BR30 | The existing one-row CHECK `id = 1` | none | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| `RMWorkOrder` (`rm_work_orders`) | New column `priority "RMWorkOrderPriority"` NOT NULL default `NON_PRIORITY` (BR2) | none new | `@@index([year, month, priority])` | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| `RMWorkOrderChange` (`rm_work_order_changes`) | New change type `PRIORITY_UPDATED`. `before` and `after` hold `{ "priority": ... }`. New nullable columns `unit_scope` (`RecommendationSignOffScope`), `unit_planning_group` (`RmPlanningGroup`), `unit_prodev_projection_id varchar(36)`: the unit that held the WO when the change happened (BR22, A29). A row from before the migration keeps all three null | CHECK `rm_work_order_changes_unit_shape_check`: all three null, or the shape of `scope_shape` (RM_GROUP has a group and no Projection, PRODEV has a Projection and no group, DISCONTINUE has neither) | `@@index([unit_scope, year, month, created_at])` | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| `POWorkOrderAllocation` (`po_work_order_allocations`) | New columns `recommendation_sign_off_id` (FK to `recommendation_sign_offs`, Restrict, null) and `work_order_priority "RMWorkOrderPriority"` (null). Null in both means the allocation came from the old flow or from a manual draft. The Priority is a snapshot of the WO at the approve (BR11) | Partial unique `(work_order_id, recommendation_sign_off_id) WHERE recommendation_sign_off_id IS NOT NULL` (BR12). **Change by PU2** ([draft-flexibility data.md → Allocation invariants](../../purchase/draft-flexibility/data.md#allocation-invariants-br12)): PU2 drops this key and adds the partial unique `po_work_order_allocations_line_recommendation_key` on `(po_item_id) WHERE recommendation_sign_off_id IS NOT NULL`; the service keeps the WO total equal under the WO row locks. CHECK: the two new columns are both null or both set. The existing `@@unique([work_order_id, po_item_id])` stays | `@@index([recommendation_sign_off_id])` | implemented (`docs/plans/2026-12-24-recommendation-approval.md`); PU2 change implemented (`docs/plans/2026-12-29-purchase-draft-flexibility.md`) |
| `POWorkOrderAllocation` cancel values | No change on this branch. Every reader of this module reads `cancelled_qty` in the item unit, as `allocated_qty`. The cancel columns, the conversion, and the data repair belong to `bugfix/po-cancel-allocation-unit` (README BR29), which merges first | none | none | dependency |
| `PurchaseOrderDeletionAudit` (`purchase_order_deletion_audits`) | No change. The history read no longer needs a unit column here: the delete writes `DRAFT_PO_DELETED` rows in `recommendation_unit_events` (BR22) | none | none | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |

Facts that are **derived, not stored**:

- The stage (BR4): computed from the rows of the unit ([flow.md](flow.md#stage-computation)).
- `source_units` of a PO line (BR22): read from the allocation, its WO, and its sign-off rows.
- The Draft POs of a unit (BR22): read from the allocations that carry the APPROVER row id. No column on the PO. The history of their creation and deletion is not derived: the event rows hold it.
- The finished state of a legacy unit (BR27): computed from its WOs and allocations on each request. No status column.

The WO Priority on an allocation is **stored on purpose**: the PO line keeps the Priority of the approve, also after
PPIC changes the WO later (BR11). It is a fact of a moment, not a derived value.

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `RMWorkOrderPriority` | `RM_WORK_ORDER_PRIORITY` in `packages/shared/src/enums.ts` | `PRIORITY`, `NON_PRIORITY` | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| `RecommendationSignOffEndReason` | existing export | add `REJECTED`, `REVISED`, `EMPTY_ENDED` to `REVOKED`, `REPLACED_STALE` | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| `RMWorkOrderChangeType` | existing export | add `PRIORITY_UPDATED` | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| `RecommendationUnitEventType` | `RECOMMENDATION_UNIT_EVENT_TYPE` in `packages/shared/src/enums.ts` | `DRAFT_PO_CREATED`, `PO_ALLOCATED`, `DRAFT_PO_DELETED`, `WO_MOVED_OUT`, `WO_MOVED_IN` | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| (not a Prisma enum) | `RECOMMENDATION_APPROVAL_STAGE` in `packages/shared/src/forecast/` | `DRAFT`, `WAITING_APPROVAL`, `REVISION_REQUIRED`, `APPROVED`, `CONFIRMED_EMPTY` (computed) | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |

The old computed stages `DRAFT`, `DIAJUKAN`, `DIRILIS` stay for units of the old flow (`recommendation-stage.shared.ts`).
`bun run check:parity` fails when a Prisma enum and its `@erp/shared` list differ.

Meaning of the new `end_reason` values:

| Value | Role | Written by | Effect on the stage |
|---|---|---|---|
| `REJECTED` | MAKER | Manager SC reject (BR13) | The unit becomes REVISION_REQUIRED. The row keeps the note in `end_note` |
| `REVISED` | MAKER and APPROVER | PPIC revise (BR15): both active rows end in one transaction | The unit becomes REVISION_REQUIRED |
| `EMPTY_ENDED` | APPROVER with `is_empty_confirmation` | A WO writer, a planning group move, or the next locked action of the unit, when a WO above 0 exists (BR14b) | The unit becomes DRAFT |

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `RecommendationLegacyUnit` (`recommendation_legacy_units`) | `id`. The natural key (scope shape, `month`, `year`) is unique | `scope`, the group or Projection id, `month`, `year`, and `created_at` depend on the row only. No derived value is stored | BCNF |
| `RecommendationActionRequest` (`recommendation_action_requests`) | `id`. The key `(idempotency_scope, idempotency_key)` is unique | `request_hash` and `result` depend on the row only. The scope holds the action and the actor, the same way as the other idempotency tables | BCNF |
| `RecommendationUnitEvent` (`recommendation_unit_events`) | `id` | The unit shape, the Draft PO copy (`po_slug`, `po_number`, `supplier_name`), and `note` are facts of the moment of the event. They are stored on purpose: the PO row and the unit membership can change or disappear later (BR22) | BCNF |

The new columns of existing tables depend on the row key. `seq`, `end_note`, and `maker_sign_off_id` depend on the sign-off
row. The three unit columns of a WO change row depend on the change row: they are the unit at one moment, so they are
not derived from the WO now. `is_empty_confirmation` depends on the row. `priority` depends on the WO. `work_order_priority` depends on the
allocation: it is the WO Priority at one moment. The deletion audit gets no column.

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `RecommendationSignOff` | never delete; end the row | History stays forever (BR13, BR22) | Audit trail of who signed what. Reject and revise add facts and never remove a row |
| `RecommendationLegacyUnit` | never delete | Forever | It records which units used the old flow. A delete would move a unit into the new flow mid-way |
| `RecommendationReleaseSetting` | never delete | Forever | One-row setting. The backfill script fills `approval_released_at` once |
| `RecommendationActionRequest` | never delete | Forever | Audit of every signed request and its first result. The rows are small (the result holds slugs and counts) |
| `RecommendationUnitEvent` | never delete | Forever | The trace of the Draft POs after replace, delete, or a group move (BR22). It has no FK to the PO |
| `POWorkOrderAllocation` | unchanged (hard delete with its Draft PO) | The `DRAFT_PO_DELETED` event rows keep the trace. A replace never drops a Recommendation allocation (BR28) | The event row is the trace after the allocation row is gone |
| `PurchaseOrderDeletionAudit` | never delete | Forever | Existing |

## Data rules

Each rule has a database constraint (D13). A rule that no CHECK or unique index can hold names its lock.

- **CHECK `recommendation_sign_offs_end_reason_role_check` (replaced).** The migration reads the current
  definition from `pg_constraint` first (L211, L548): today it is
  `end_reason IS DISTINCT FROM 'REPLACED_STALE' OR role = 'MAKER'` (`20261124090000_recommendation_workflow`).
  It drops the CHECK and creates it again: `REPLACED_STALE` only on MAKER, `REJECTED` only on MAKER, `EMPTY_ENDED`
  only on APPROVER with `is_empty_confirmation`. `REVOKED` and `REVISED` stay open for both roles. Every row that
  exists passes, because it holds only `REVOKED` or `REPLACED_STALE`.
- **CHECK `recommendation_sign_offs_end_note_check`.** A row with `end_reason = 'REJECTED'` has an `end_note`
  with `char_length(btrim(end_note))` between 1 and 500 and `end_note ~ '[^[:space:]]'`. The second test refuses a
  note of whitespace only, also whitespace that `btrim` does not remove (L131). A row with another or no `end_reason`
  has a null `end_note`. The bounds match the Zod schema of the reject reason (1–500, trimmed), so the read never
  shows a value that the CHECK refuses (L458). The CHECK is never stricter than the Zod trim.
- **CHECK `recommendation_sign_offs_empty_confirmation_check`.** `is_empty_confirmation` is `false` unless `role = 'APPROVER'`.
- **CHECK `recommendation_sign_offs_maker_link_check`.** `maker_sign_off_id` is null unless `role = 'APPROVER'` and
  the row is not an empty confirmation. A new-flow APPROVER row of an approve always sets it: a service rule under the
  unit lock, because a CHECK cannot tell old rows from new rows (L223). A service test asserts it.
- **Existing CHECKs stay:** `scope_shape`, `end` (the three end columns are all null or all set, so a reject always
  carries `ended_by`), `month`, `year` (`20261123170808_recommendation_sign_off`).
- **`seq` of the sign-off row (R15).** `seq bigint NOT NULL` with a unique index, filled from a database sequence at
  the insert. The service inserts a row only under the EXCLUSIVE lock of its unit, so within one unit the order of
  `seq` is the order of the transitions. The latest row of a unit is the row with the greatest `seq`. The lifecycle
  id and stage row 4 read it, and never a timestamp (S1-R3-F7). The migration fills the old rows from the sequence itself,
  in the order of `signed_at, id`, so every new row gets a `seq` above the largest old value (R35). Old rows can
  belong to a new-flow unit: BR20 puts a unit whose maker revoked, whose WOs are all DRAFT, and that holds no
  allocation into the new flow with its old history. The order of such rows never decides a stage, because they end with
  `REVOKED` or `REPLACED_STALE`, and stage row 5 reads them as DRAFT. It decides only the lifecycle id of a unit with
  no active row, which is the id of the latest old row, and any fixed order is stable for that.
- **Allocation cancel in the item unit (dependency, BR29).** This branch reads the allocation `cancelled_qty` in the
  item unit and writes no cancel value. The rules of the cancel columns, the conversion, and the repair live on
  `bugfix/po-cancel-allocation-unit` ([flow.md](flow.md#po-cancel-and-the-allocation-unit-a24)).
- **CHECK `rm_work_order_changes_unit_shape_check`.** The three unit columns are all null, or they follow the shape of
  `scope_shape`. A service rule fills them on every new change row (a helper that every WO writer calls). The plan lists
  every `rMWorkOrderChange.create` site with CodeGraph, and a service test per writer asserts the columns.
- **Partial unique on active rows (existing)** is the final judge of D13 for submit and approve: a second active
  MAKER or APPROVER row of a unit fails with P2002. The service maps it to 409.
- **Partial unique on `maker_sign_off_id`.** One APPROVER row per MAKER row. A stale approve request that names an
  old MAKER row finds no active row, or an APPROVER row that already exists, and never creates a second set (BR12).
- **Partial unique on the allocation link (BR12).** One allocation per WO per APPROVER row. The service catches P2002.
  **Change by PU2** ([draft-flexibility data.md → Allocation invariants](../../purchase/draft-flexibility/data.md#allocation-invariants-br12)):
  the key `po_work_order_allocations_work_order_sign_off_key` is dropped, because a split or a line move gives one WO several
  allocation rows with the same APPROVER row. The new partial unique `po_work_order_allocations_line_recommendation_key`
  (`po_item_id` where `recommendation_sign_off_id IS NOT NULL`) holds one Recommendation allocation per line. The approve keeps
  its unit locks, the APPROVER row per MAKER row, and the BR16 remainder under the lock. Status: implemented
  (`docs/plans/2026-12-29-purchase-draft-flexibility.md`, migration `20261231060100_po_flexibility_core`).
- **Unique on the action request (BR12).** `(idempotency_scope, idempotency_key)` judges a repeat of a signed request.
  The service reads the row before every bound and state check, and again after the unit locks. The same key with
  another `request_hash` answers 409 `IDEMPOTENCY_CONFLICT`. Two parallel first requests with one key cannot both commit: the second fails
  with P2002 and the service reads the stored row. The scope is 100 characters at most (`recommendation:<action>:<uuid>` is 61).
- **CHECK `recommendation_unit_events_scope_shape_check`, `_month_check`, `_year_check`** copy the sign-off CHECKs. Two
  CHECKs fix the two shapes of an event (S1-R3-F15). `recommendation_unit_events_po_event_check`: for `DRAFT_PO_CREATED`,
  `PO_ALLOCATED`, and `DRAFT_PO_DELETED`, `po_slug`, `supplier_name`, and `sign_off_id`
  are set, and `work_order_id` is null (`po_number` may be null: a draft has no number). `recommendation_unit_events_move_event_check`: for
  `WO_MOVED_OUT` and `WO_MOVED_IN`, `work_order_id` is set, and `po_slug`, `po_number`, `supplier_name`, `sign_off_id`, and
  `note` are null. The writers are the approve
  (created), the PO commercial approval (allocated), the draft delete (deleted), and the planning group move. Each writes
  in the transaction of its own change, so an event never exists without its change.
- **CHECK `po_work_order_allocations_recommendation_pair_check`.** `recommendation_sign_off_id` and
  `work_order_priority` are both null or both set.
- **Allocation links an APPROVER row.** No CHECK can say that across two tables. The approve service writes the
  link in the same transaction as the APPROVER row, under the unit lock, and a service test asserts `role =
  'APPROVER'` and `is_empty_confirmation = false`. There is no other writer of the column.
- **CHECK `recommendation_legacy_units_scope_shape_check`, `_month_check`, `_year_check`** copy the sign-off CHECKs of the
  same names.
- **WO approval columns on revise.** The CHECK `rm_work_orders_approval_snapshot_check` says a DRAFT WO carries no
  approval snapshot. The revise sets the WOs of the unit to DRAFT and clears the snapshot columns in the same UPDATE.
- **Allocation carry-over on a Draft PO replace.** The replace path (`po.service.ts:1928`) deletes every allocation
  of the PO and writes new ones. It copies `recommendation_sign_off_id` and `work_order_priority` of each kept pair
  (same WO, same quantity). A request that drops or lowers a Recommendation allocation, or adds an allocation of any
  other WO to any line of that draft, answers 409 (BR28). A service test covers each.
- **BR26.** `assertNoActivePoLineForItem` (`po.service.ts:1330`) skips a line with a non-null
  `recommendation_sign_off_id`, in the saved PO and among the other POs. The skip reads the link column, so no flag is
  stored on the PO line.

## Fingerprint

The unit fingerprint of the new flow is the SHA-256 of JSON tuples (L267), built the same way as in
`sign-off-content.shared.ts`. The WO tuple adds `priority` as a fifth field (BR9: a Priority change after submit
makes the sign-off stale). A unit of the old flow keeps the four-field tuple, so no old sign-off turns stale.
The helper chooses the tuple by `flow`. It also chooses the content read by `flow`: the Trash filter of the Prodev and Discontinue content applies to a unit of the new flow only, and a legacy unit keeps the read of today (README BR3, plan review r22, PY1). Free text is never joined with a delimiter. The fingerprint guards the
content. The approve compares three values: the request fingerprint, the fingerprint of the content now, and the
fingerprint on the active MAKER row (BR7). The reject compares only the first two (BR13). The sign-off id and the
idempotency key guard the identity of the submission (BR12).

## Migration notes

Production data stays. No reset (see the memory rule "production DB never reset").

1. **Migration A, enums only:** `ALTER TYPE "RecommendationSignOffEndReason" ADD VALUE` for the three new values,
   and `ALTER TYPE "RMWorkOrderChangeType" ADD VALUE 'PRIORITY_UPDATED'`. Own file: PostgreSQL cannot use a new
   enum value in the transaction that adds it.
2. **Migration B, the rest, in one explicit transaction:** the file starts with `BEGIN` and ends with `COMMIT`, because
   `migrate deploy` runs the statements of a migration file one by one and adds no transaction of its own. A failed
   statement then rolls back every change of B. Migration A stays its own file (plan review r29, P1-R29-F3).
   1. `CREATE TYPE "RMWorkOrderPriority"`, then `ADD COLUMN priority ... NOT NULL DEFAULT 'NON_PRIORITY'` and the index.
   2. `CREATE SEQUENCE`, `ADD COLUMN seq`, fill the old rows in the order of `signed_at, id`, then `SET NOT NULL`, the
      default `nextval`, and the unique index. `ADD COLUMN end_note`, `is_empty_confirmation`, `maker_sign_off_id`, the
      four sign-off CHECKs of Data rules (end reason by role, end note, empty confirmation, maker link), and the indexes.
      `ADD COLUMN unit_scope`, `unit_planning_group`, `unit_prodev_projection_id` (nullable) on `rm_work_order_changes`,
      the CHECK, and the index. A nullable column with no default does not rewrite the table.
   3. `CREATE TABLE recommendation_legacy_units`, its indexes and CHECKs. Fill it with the legacy units that SQL can
      name (BR20, A27). Prodev and Discontinue units: any unit with an active sign-off row (`WHERE ended_at IS NULL`),
      and any unit that holds a WO with `status = 'APPROVED'` or with an allocation. Wo-signature BR30 is a subset of
      this (approved or allocated before `released_at`), so a unit whose maker revoked while its WOs stayed APPROVED
      (wo-signature BR23) is included. A unit that matches several rules is inserted once (`ON CONFLICT DO NOTHING`).
   4. `ADD COLUMN approval_released_at timestamp(3)` as a nullable column. The migration does not fill it.
   5. `ADD COLUMN recommendation_sign_off_id` and `work_order_priority` on the allocations, with the FK, the pair CHECK, the index, and the partial unique index.
   6. `CREATE TYPE "RecommendationUnitEventType"`, `CREATE TABLE recommendation_unit_events` and `recommendation_action_requests`, with their indexes, CHECKs, and the FK of the events to the sign-off rows.
   7. **As built** (`apps/api/prisma/migrations/20261230000100_recommendation_approval/migration.sql`, 258 lines; the Prisma
      batch notes). `migrate deploy` sends the file as one batch of statements and adds no transaction of its own, so the
      file holds `BEGIN` in its first statement and `COMMIT` in its last one. Prisma writes most of the file (`CreateEnum`,
      `AlterTable`, `CreateTable`, `CreateIndex`, `AddForeignKey`); the parts below are by hand, because Prisma cannot
      express them, and `schema.prisma` states each with `map:`, `where: raw(...)`, or `@default(autoincrement())` so a
      later `migrate dev` finds no drift:
      1. **The `seq` column.** `CREATE SEQUENCE "recommendation_sign_offs_seq_seq" AS BIGINT` keeps the name that `BIGSERIAL`
         and `autoincrement()` use. The column is added nullable. The old rows get `row_number() OVER (ORDER BY signed_at,
         id)`. `setval(..., max(seq) + 1, false)` makes the next new row take `max + 1`. `OWNED BY` ties the sequence to the
         column. Only then the default `nextval(...)`, `SET NOT NULL`, and the unique index `recommendation_sign_offs_seq_key`.
      2. **The replaced CHECK.** `recommendation_sign_offs_end_reason_role_check` is dropped and created again with the old
         clause (`REPLACED_STALE` only on MAKER) plus `REJECTED` only on MAKER and `EMPTY_ENDED` only on an APPROVER empty
         confirmation. It reads `is_empty_confirmation`, so the file adds that column first.
      3. **Three CHECKs with `IS NOT DISTINCT FROM`.** `end_note_check` and `rm_work_order_changes_unit_shape_check` compare a
         nullable column with a literal. `= 'REJECTED'` gives NULL for a NULL column and a CHECK passes on NULL, so a row such
         as `(end_reason NULL, end_note 'abc')` or a group without a scope would pass. `IS NOT DISTINCT FROM` keeps the branch
         FALSE for NULL (plan review r28, P1-R28-F4).
      4. **Partial unique indexes** (`WHERE ...`): `recommendation_sign_offs_maker_sign_off_key`,
         `recommendation_legacy_units_{rm_group,prodev,discontinue}_key`, and `po_work_order_allocations_work_order_sign_off_key`.
         The legacy-unit indexes are what let the fill below use `ON CONFLICT DO NOTHING`.
      5. **The fill.** One `INSERT ... SELECT` of the Prodev and Discontinue legacy units, from a `UNION` of the active
         sign-off rows and the WOs that are APPROVED or hold an allocation. It uses `gen_random_uuid()::text` for the id.
         The General units are not in it: the backfill script adds them.
      6. **No data rewrite beyond `seq`.** Every other new column is nullable, or has a constant default. A new column with a
         constant default does not rewrite the table (PostgreSQL 11 and later). The migration drops only the CHECK that it
         replaces. The foreign keys are `ON DELETE RESTRICT`.
      7. **Migration A** (`20261230000000_recommendation_enums`) has no `BEGIN`. It holds four `ALTER TYPE ... ADD VALUE`
         statements for `RMWorkOrderChangeType` and `RecommendationSignOffEndReason`. B runs after it as its own file, so the
         new labels are committed before B's CHECKs name them.
3. **Order with `bugfix/po-cancel-allocation-unit` (BR29).** That branch merges into staging first and holds one
   migration, `20261224120000_po_allocation_cancel_unit` (the cancel column and the data repair in one transaction).
   Migrations A and B have the fixed folder names `20261230000000_recommendation_enums` and
   `20261230000100_recommendation_approval`; they sort after the D9 migration, so `migrate deploy` runs it first. The
   folders and `_prisma_migrations` show the order D9 → A → B (plan review r28, SE3). No folder is renamed after D9
   arrives (plan review r26, SC2). This branch adds no cancel column and no repair.
   D9 ships in release 1 of the item release: the [release runbook](../../item/release/runbook.md) owns that order, and
   the D9 order list is in [po-cancel-allocation-unit data.md](../../purchase/po-cancel-allocation-unit/data.md) step 6. So
   the one `migrate deploy` of runbook §4 step 3 applies D9, A, and B together when this branch is on `staging` before
   release 1. The release prerequisites below apply to it.
4. **Backfill script after the migrations (General WOs, then the release time).** The unit of a General WO is the planning
   group of its item, which only code resolves (`unitsOfWorkOrders`). A script
   `bun run --cwd apps/api recommendation:legacy-backfill` adds the General units that the rules of step 2.3 name
   (an active sign-off, an APPROVED WO, an allocation). It uses the same helper as the runtime. It runs as one
   transaction with this order (R17):
   1. `SELECT approval_released_at FROM recommendation_release_settings WHERE id = 1 FOR UPDATE`.
   2. When the value is not null, the script ends at once with exit code 0 and changes no row. A repeat after the
      release never adds a unit (AC27f).
   3. Otherwise it inserts the General units, and then sets `approval_released_at = NOW()` (UTC). Every statement
      also carries the guard `approval_released_at IS NULL`, so no statement acts after a concurrent release.
   So the release time and the complete legacy set become visible together (S1-R2-F14). The new API answers 503
   `RECOMMENDATION_NOT_RELEASED` on every endpoint of this module while the value is null. A rehearsal on a clone of
   the production dump proves both counts.
5. **Deploy order (S1-F2).** The one runbook is [Release runbook](#release-runbook) below: the prerequisites, the role
   provisioning, the order, the two post-deploy checks, and the stop procedure (plan review r26, SC5). The old build cannot
   write a sign-off or approve a WO between the snapshot and the start. After the start, the old endpoints check the legacy
   set and answer 409 for any unit outside it. A migration test covers the maker-revoke case (AC27d).
6. **Rehearse** on a clone of the production dump, and run `bun run --cwd apps/api test:migration`.
7. **Fixtures (L137, L290, L144).** Before the plan: grep every delete of `recommendation_sign_offs` in tests and
   scripts. Known hits: `apps/api/src/test/forecast/sign-off/sign-off.fixtures.ts:29` and `:212`, and
   `apps/api/src/test/forecast/discontinue/material-work-order.gate.test.ts:15`. The new Restrict FKs (allocation to
   sign-off, event to sign-off, approver row to maker row) mean each of them deletes unit events and allocations first,
   then APPROVER rows, then MAKER rows.
8. **Deploy together.** The old web build still posts the old sign and approve calls. Those calls keep working for
   legacy units. Deploy API and web together ([api.md](api.md#contract-changes)).

## Release runbook

The user owns the server and the deploy. This runbook lists constraints, checks, and order. It holds no token, password, key,
or env value. Production is never reset (see the memory rule "production DB never reset"): only `prisma migrate deploy` runs on
production, never `migrate dev`, `migrate reset`, or `db push`.

### Release prerequisites

Do these before the window. A prerequisite that fails stops the release.

1. **The D9 order.** `bugfix/po-cancel-allocation-unit` (one migration, `20261224120000_po_allocation_cancel_unit`, which holds
   the repair, SE3) is already deployed, or it runs first in the same window. D9 ships in release 1 with the item release: the
   [item release runbook](../../item/release/runbook.md) owns the window, and D9 runs inside its §4 step 3. Check the order in
   `_prisma_migrations` after the deploy: `20261224120000_po_allocation_cancel_unit`, then `20261230000000_recommendation_enums`
   (A), then `20261230000100_recommendation_approval` (B).
2. **The 17 QC migration names (L657).** The QC back-merge renamed 17 migrations of `main`. Production ran them under the old
   names. `staging` holds them under the new names, so a `migrate deploy` applies the folders a second time and stops with
   P3018 (`QC_COUNT_DIFFERENCE` exists) before D9, A, and B. The release owner reconciles the 17 names before `migrate deploy`.
   Compare each pair first: the content of the folder under the new name must equal the content that production ran. The D9
   rehearsal marked each renamed folder `--applied` on the clones; the choice for production is the owner's. The map (old
   production name → name on `staging`):

   | Production name | Name on `staging` |
   |---|---|
   | `20261216074707_qc_count_notification_type` | `20261221090000_qc_count_notification_type` |
   | `20261216074827_qc_lot_count` | `20261221090100_qc_lot_count` |
   | `20261216094034_qc_lot_quality_enum_values` | `20261221090200_qc_lot_quality_enum_values` |
   | `20261216094251_qc_lot_quality` | `20261221090300_qc_lot_quality` |
   | `20261216133617_qc_lot_stock_place_required` | `20261221090400_qc_lot_stock_place_required` |
   | `20261217090000_qc_check_outcome_enum_values` | `20261221090500_qc_check_outcome_enum_values` |
   | `20261217090100_qc_check_outcome` | `20261221090600_qc_check_outcome` |
   | `20261217100000_qc_lot_box_lines` | `20261221090700_qc_lot_box_lines` |
   | `20261217120000_qc_receive_packing_list` | `20261221090800_qc_receive_packing_list` |
   | `20261217140000_qc_handover_sent_status` | `20261221090900_qc_handover_sent_status` |
   | `20261217140100_qc_handover_receipt` | `20261221091000_qc_handover_receipt` |
   | `20261219090000_qc_lot_batch_changes` | `20261221091100_qc_lot_batch_changes` |
   | `20261221120000_qc_receive_notification_type` | `20261222090000_qc_receive_notification_type` |
   | `20261221120100_qc_receive_notification` | `20261222090100_qc_receive_notification` |
   | `20261221120200_qc_internal_batch` | `20261222090200_qc_internal_batch` |
   | `20261221152204_qc_special_test_event` | `20261222090300_qc_special_test_event` |
   | `20261221152205_qc_special_test` | `20261222090400_qc_special_test` |

   The map comes from the D9 plan ledger row T23 (the D9 rehearsal, `rename-map.txt`). Compare it again with the
   `_prisma_migrations` names of the production dump of the window before use: the names of production can have moved since.
3. **Role provisioning of the two new keys.** A permission lives on a Role, and the RBAC seed never edits an existing role
   ([api.md](api.md#keys)). Before the web build opens, the administrator grants the keys in the RBAC editor:
   `forecast:rm:submit`, with `forecast:rm:read`, `forecast:rm:workorder-write` and, for Prodev WOs, `prodev:manage` and
   `prodev:read`, to the PPIC role; `forecast:rm:approve`, with `forecast:rm:read` and `prodev:read` (the Prodev screen), to the
   Manager SC role. Without the read key a Manager SC cannot open the RM screen. A system position needs nothing. A role that
   holds both keys signs both levels (Q11). The administrator checks the roles of both users after the start.
4. **A fresh rehearsal.** The rehearsal of T81 on a clone of a production dump gave the counts of the plan ledger. Repeat the
   dry run on the dump of the window when the data changed, with the three checks of this runbook.
5. **Deploy API and web together** ([api.md](api.md#contract-changes), H06): the contract of the old candidate routes changed.

### Order of the window

1. Stop the API and the worker. No writer of the sign-off, WO, PO, or allocation tables runs until step 6. In release 1 the
   item runbook keeps the writers stopped until its §4 step 7.
2. Run `bunx prisma migrate deploy` (in release 1: item runbook §4 step 3). It applies D9, then A, then B.
3. Check `_prisma_migrations`: the three names of prerequisite 1 are in this order, each with `finished_at` set and
   `rolled_back_at` null, and no other row is unfinished.
4. In release 1, run `item:migrate --apply` now (item runbook §4 step 5). The backfill needs it: the General units come from the
   item of each WO, and that step sets the item key of the WOs.
5. Run `bun run --cwd apps/api recommendation:legacy-backfill` ([Migration notes](#migration-notes) step 4). It stores the General
   legacy units and `approval_released_at` in one transaction. Exit code 0 with outcome `RELEASED`, or `ALREADY_RELEASED` on a repeat.
   Then run the move of the Estimasi Pembelian job: `recommendation:legacy-move --actor <email>` (dry run), then `--apply`, then
   a second run (`NOTHING_TO_MOVE`). It moves every unfinished legacy unit to DRAFT. Order and checks:
   [purchase-estimate README → Release runbook](../purchase-estimate/README.md#release-runbook).
6. Run the two post-deploy checks. Both must return 0:
   1. The active sign-off rows whose unit is not in `recommendation_legacy_units`:

      ```sql
      SELECT count(*) FROM recommendation_sign_offs so
      WHERE so.ended_at IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM recommendation_legacy_units u
          WHERE u.scope = so.scope AND u.year = so.year AND u.month = so.month
            AND u.planning_group IS NOT DISTINCT FROM so.planning_group
            AND u.prodev_projection_id IS NOT DISTINCT FROM so.prodev_projection_id)
      ```

   2. The APPROVED WOs, and the WOs with an allocation, whose unit is not in `recommendation_legacy_units`. The unit of a General
      WO is the planning group of its item, so the code resolves it: the script of step 5 runs this proof itself before it
      stores the release time (the completeness check) and stops with the WO ids when a WO is outside the set. A run that
      ends with `RELEASED` or `ALREADY_RELEASED` holds the proof for check 2. Record that result and run the SQL of
      check 1.
7. Start the API and the worker. Reload the web app. The module endpoints answer 503 `RECOMMENDATION_NOT_RELEASED` until step 5
   stored the value, and 200 after it.
8. Record both checks in the plan ledger or the release note, with the date and the SHA of the build.

### Stop procedure

Keep the API and the worker stopped in every case below. Report to the user who owns the server. Reset no production data. Never
start the old API on a database that holds B: it has no legacy guard and no `approval_released_at` check.

1. **A or B fails inside `migrate deploy`.** Read the state before any command. In `_prisma_migrations` one row of the failed
   folder has `finished_at` null and `rolled_back_at` null. B runs in one transaction (`BEGIN` and `COMMIT` in the file), so a
   failed B leaves none of its changes: the column `rm_work_orders.priority` and the table `recommendation_action_requests`
   do not exist. Check that first. A has no transaction wrapper: read the enum labels of `RecommendationSignOffEndReason`
   before a repeat. A state that differs from this description means: do not run `migrate resolve`, reconcile with the
   release owner first. When the state is as described: fix the cause on a clone, then the user runs
   `bunx prisma migrate resolve --rolled-back <folder>` and `migrate deploy` again. Without the resolve step the next deploy
   stops with P3009. A failure of D9 follows the D9 order list and the item runbook §8 (forward fix).
2. **The backfill script fails.** It runs in one transaction, so a failure stores nothing: `approval_released_at` stays null and
   the module answers 503. The error `LegacyBackfillGapError` names the WO ids (an item in Trash or without a planning group)
   and the sign-off units outside the legacy set. Settle them (restore the item, or fix its group), then run the script again.
3. **A post-deploy check returns more than 0.** Do not start the API. A unit outside the legacy set would enter the new flow
   with an old sign-off or an approved WO. Find the units, add them with the script after the cause is fixed, and run the checks
   again.
4. **Production data.** No step deletes a table or a row. A backup restore is the user's disaster recovery, never a routine step
   (item runbook §8, rule 6).
