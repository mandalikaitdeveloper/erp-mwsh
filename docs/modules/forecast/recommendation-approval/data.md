# Forecast — Recommendation approval — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and `apps/api/prisma/migrations/`.
This file shows the model and the decisions, not every column type. Global ERD: `apps/api/docs/DATABASE.md`.
The base model is in [wo-signature data.md](../wo-signature/data.md). This file lists only the delta.

## Model

```mermaid
erDiagram
    RECOMMENDATION_SIGN_OFF ||--o{ PO_WORK_ORDER_ALLOCATION : "approver row links"
    RM_WORK_ORDER ||--o{ PO_WORK_ORDER_ALLOCATION : "is allocated"
    PO_WORK_ORDER_ALLOCATION }o--|| PURCHASE_ORDER_ITEM : "fills"
    PRODEV_PROJECTION ||--o{ RECOMMENDATION_SIGN_OFF : "unit"
    PRODEV_PROJECTION ||--o{ RECOMMENDATION_LEGACY_UNIT : "unit"
    RECOMMENDATION_SIGN_OFF {
        string id PK
        string scope
        int month
        int year
        string role
        string fingerprint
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
    }
```

## Models

| Prisma model (table) | Change | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `RecommendationSignOff` (`recommendation_sign_offs`) | New columns `end_note varchar(500)` null and `is_empty_confirmation boolean` NOT NULL default `false`. New `end_reason` values (see Enums) | The existing three partial unique active-row indexes stay (one active MAKER and one active APPROVER row per unit). New CHECKs in Data rules | none new | planned |
| `RecommendationLegacyUnit` (`recommendation_legacy_units`) | New. The frozen set of units that finish in the old flow (BR20) | Three partial unique indexes by scope shape (not by `ended_at`, no row ends). FK `prodev_projection_id` Restrict. CHECKs `scope_shape`, `month`, `year` | none beyond the unique indexes | planned |
| `RecommendationReleaseSetting` (`recommendation_release_settings`) | New column `approval_released_at timestamp(3)` (UTC, as `released_at`), NOT NULL after the migration fills it. `released_at` is unchanged: it serves wo-signature BR30 | The existing one-row CHECK `id = 1` | none | planned |
| `RMWorkOrder` (`rm_work_orders`) | New column `priority "RMWorkOrderPriority"` NOT NULL default `NON_PRIORITY` (BR2) | none new | `@@index([year, month, priority])` for the `priority` list filter | planned |
| `RMWorkOrderChange` (`rm_work_order_changes`) | New change type `PRIORITY_UPDATED`. `before` and `after` hold `{ "priority": ... }`. No new column | none | none | planned |
| `POWorkOrderAllocation` (`po_work_order_allocations`) | New column `recommendation_sign_off_id` FK to `recommendation_sign_offs`, Restrict, nullable. A null value means the allocation came from the old flow or from a manual draft | Partial unique `(work_order_id, recommendation_sign_off_id) WHERE recommendation_sign_off_id IS NOT NULL` (BR12). The existing `@@unique([work_order_id, po_item_id])` stays | `@@index([recommendation_sign_off_id])` | planned |
| `PurchaseOrderDeletionAudit` (`purchase_order_deletion_audits`) | New column `recommendation_sign_off_ids text[]` NOT NULL default `'{}'` (BR17, BR22) | none | GIN index on `recommendation_sign_off_ids` | planned |

Facts that are **derived, not stored**:

- The stage (BR4): computed from the active rows and the latest ended MAKER row ([flow.md](flow.md#stage-computation)).
- `source_units` and `priority` of a PO line (BR11, BR22): read from the allocations, their WOs, and their sign-off rows.
- The Draft POs of a unit (BR22): read from the allocations that carry the APPROVER row id. No column on the PO.

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `RMWorkOrderPriority` | `RM_WORK_ORDER_PRIORITY` in `packages/shared/src/enums.ts` | `PRIORITY`, `NON_PRIORITY` | planned |
| `RecommendationSignOffEndReason` | existing export | add `REJECTED`, `REVISED`, `EMPTY_ENDED` to `REVOKED`, `REPLACED_STALE` | planned |
| `RMWorkOrderChangeType` | existing export | add `PRIORITY_UPDATED` | planned |
| (not a Prisma enum) | `RECOMMENDATION_APPROVAL_STAGE` in `packages/shared/src/forecast/` | `DRAFT`, `WAITING_APPROVAL`, `REVISION_REQUIRED`, `APPROVED`, `CONFIRMED_EMPTY` (computed) | planned |

The old computed stages `DRAFT`, `DIAJUKAN`, `DIRILIS` stay for units of the old flow (`recommendation-stage.shared.ts`).
`bun run check:parity` fails when a Prisma enum and its `@erp/shared` list differ.

Meaning of the new `end_reason` values:

| Value | Role | Written by | Effect on the stage |
|---|---|---|---|
| `REJECTED` | MAKER | Manager SC reject (BR13) | The unit becomes REVISION_REQUIRED. The row keeps the note in `end_note` |
| `REVISED` | MAKER and APPROVER | PPIC revise (BR15): both active rows end in one transaction | The unit becomes REVISION_REQUIRED |
| `EMPTY_ENDED` | APPROVER with `is_empty_confirmation` | A WO writer, when a WO above 0 appears (BR14b) | The unit becomes DRAFT |

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `RecommendationLegacyUnit` (`recommendation_legacy_units`) | `id`. The natural key (scope shape, `month`, `year`) is unique | `scope`, the group or Projection id, `month`, `year`, and `created_at` depend on the row only. No derived value is stored | BCNF |

The new columns of existing tables depend on the row key. `end_note` depends on the ended row.
`is_empty_confirmation` depends on the row. `priority` depends on the WO.
`recommendation_sign_off_ids` of the deletion audit is the one stored derived value. The snapshot JSON holds
the same facts, but it has no index by unit. The history read (BR22) needs the GIN lookup. The writer sets it
once at deletion, in the transaction of the audit row, and nothing updates it.

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `RecommendationSignOff` | never delete; end the row | History stays forever (BR13, BR22) | Audit trail of who signed what. Reject and revise add facts and never remove a row |
| `RecommendationLegacyUnit` | never delete | Forever | It records which units used the old flow. A delete would move a unit into the new flow mid-way |
| `RecommendationReleaseSetting` | never delete | Forever | One-row setting. The migration fills `approval_released_at` once |
| `POWorkOrderAllocation` | unchanged (hard delete with its Draft PO or replace) | The deletion audit keeps `recommendation_sign_off_ids` | Existing behavior. The audit row is the trace after the allocation row is gone |
| `PurchaseOrderDeletionAudit` | never delete | Forever | Existing |

## Data rules

Each rule has a database constraint (D13). A rule that no CHECK or unique index can hold names its lock.

- **CHECK `recommendation_sign_offs_end_reason_role_check` (replaced).** The migration reads the current
  definition from `pg_constraint` first (L211, L548): today it is
  `end_reason IS DISTINCT FROM 'REPLACED_STALE' OR role = 'MAKER'`. It drops the CHECK and creates it again as:
  `REPLACED_STALE` only on MAKER, `REJECTED` only on MAKER, and `EMPTY_ENDED` only on APPROVER with
  `is_empty_confirmation`. `REVOKED` and `REVISED` stay open for both roles. Every row that exists passes,
  because it holds only `REVOKED` or `REPLACED_STALE`.
- **CHECK `recommendation_sign_offs_end_note_check`.** A row with `end_reason = 'REJECTED'` has an `end_note`
  with `char_length(btrim(end_note))` between 1 and 500. A row with another or no `end_reason` has a null `end_note`.
  The bounds match the Zod schema of the reject reason (1–500, trimmed), so the read never shows a value that the
  CHECK refuses (L458).
- **CHECK `recommendation_sign_offs_empty_confirmation_check`.** `is_empty_confirmation` is `false` unless
  `role = 'APPROVER'`.
- **Existing CHECKs stay:** `scope_shape`, `end` (the three end columns are all null or all set, so a reject
  always carries `ended_by`), `month`, `year` (`20261123170808_recommendation_sign_off`).
- **Partial unique on active rows (existing)** is the final judge of D13 for submit and approve: a second active
  MAKER or APPROVER row of a unit fails with P2002. The service maps it to 409.
- **Partial unique on the allocation link (BR12).** One allocation per WO per APPROVER row. A repeated approve of
  the same row cannot create a second allocation. The service catches P2002.
- **Allocation links an APPROVER row.** No CHECK can say that across two tables. The approve service writes the
  link in the same transaction as the APPROVER row, under the unit lock, and a service test asserts `role =
  'APPROVER'` and `is_empty_confirmation = false`. There is no other writer of the column.
- **CHECK `recommendation_legacy_units_scope_shape_check`, `_month_check`, `_year_check`** copy the sign-off CHECKs of the
  same names.
- **Allocation carry-over on a Draft PO replace.** The replace path (`po.service.ts:1928`) deletes every
  allocation of the PO and writes new ones. It must copy `recommendation_sign_off_id` of each kept
  `(work_order_id, item)` pair, or the link is lost and BR26 and the unit trace break. A service test covers it.
- **BR26.** `assertNoActivePoLineForItem` (`po.service.ts:1330`) skips a line that holds an allocation with a
  non-null `recommendation_sign_off_id`. The skip reads the link column, so no flag is stored on the PO line.

## Fingerprint

The unit fingerprint of the new flow is the SHA-256 of JSON tuples (L267), built the same way as in
`sign-off-content.shared.ts`. The WO tuple adds `priority` as a fifth field (BR9: a Priority change after submit
makes the sign-off stale). A unit of the old flow keeps the four-field tuple, so no old sign-off turns stale.
The helper chooses the tuple by `flow`. Free text is never joined with a delimiter.

## Migration notes

Production data stays. No reset (see the memory rule "production DB never reset").

1. **Migration A, enums only:** `ALTER TYPE "RecommendationSignOffEndReason" ADD VALUE` for the three new values,
   and `ALTER TYPE "RMWorkOrderChangeType" ADD VALUE 'PRIORITY_UPDATED'`. Own file: PostgreSQL cannot use a new
   enum value in the transaction that adds it.
2. **Migration B, the rest:**
   1. `CREATE TYPE "RMWorkOrderPriority"`, then `ADD COLUMN priority ... NOT NULL DEFAULT 'NON_PRIORITY'` and the index.
   2. `ADD COLUMN end_note`, `ADD COLUMN is_empty_confirmation`, drop and create the three CHECKs above.
   3. `CREATE TABLE recommendation_legacy_units`, its indexes and CHECKs. Fill it:
      `INSERT ... SELECT DISTINCT scope, planning_group, prodev_projection_id, month, year FROM recommendation_sign_offs WHERE ended_at IS NULL`.
      Units without an active row are new-flow units (BR20).
   4. `ALTER TABLE recommendation_release_settings ADD COLUMN approval_released_at timestamp(3)`, then `UPDATE ... SET approval_released_at = NOW() AT TIME ZONE 'UTC'`, then `SET NOT NULL`.
   5. `ADD COLUMN recommendation_sign_off_id` with its FK (Restrict), index, and partial unique index.
   6. `ADD COLUMN recommendation_sign_off_ids text[] NOT NULL DEFAULT '{}'` and the GIN index.
3. **Rehearse** both migrations on a clone of the production dump, and check that the legacy table row count equals
   the number of distinct units with an active sign-off row. Run `bun run --cwd apps/api test:migration`.
4. **Fixtures (L137, L290, L144).** Before the plan: grep every delete of `recommendation_sign_offs` in tests and
   scripts. Known hits: `apps/api/src/test/forecast/sign-off/sign-off.fixtures.ts:29` and `:212`, and
   `apps/api/src/test/forecast/discontinue/material-work-order.gate.test.ts:15`. The new Restrict FK from
   allocations means each of them deletes allocations before the sign-off rows.
5. **Deploy order.** The old web build still posts the old sign and approve calls. Those calls keep working for
   old-flow units. Deploy API and web together (api.md → Contract changes).
