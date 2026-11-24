# Forecast — Signatures — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and
`apps/api/prisma/migrations/`. This file shows the model and the decisions, not every column
type.

## Model

```mermaid
erDiagram
    USER_SIGNATURE ||--o{ RECOMMENDATION_SIGN_OFF : "image of"
    USER_SIGNATURE ||--o{ RM_WORK_ORDER : "approval image of"
    PRODEV_PROJECTION ||--o{ RECOMMENDATION_SIGN_OFF : "unit of"
    RECOMMENDATION_SIGN_OFF {
        uuid id PK
        enum scope
        smallint month
        smallint year
        enum planning_group
        string prodev_projection_id FK
        string fingerprint
        string signer_account_id
        string signer_email
        string signer_name
        string user_signature_id FK
        datetime signed_at
        datetime ended_at
        string ended_by
        enum end_reason
    }
    RM_WORK_ORDER {
        int id PK
        string approved_by
        string approved_by_name
        string approved_signature_id FK
    }
```

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `RecommendationSignOff` (`recommendation_sign_offs`) | One sign-off of one unit; ended rows stay as history (BR2, BR4, BR6, BR7) | One active row per unit: three partial unique indexes on rows with `ended_at IS NULL`, one per scope, like `rm_work_orders_*_period_key` (`schema.prisma:1023-1025`). CHECK on the scope shape (below). FK `user_signature_id` → `user_signatures`, `onDelete: Restrict`. FK `prodev_projection_id` → `prodev_projections`, `onDelete: Restrict` | `(scope, year, month)` for the reads | implemented |
| `RMWorkOrder` (`rm_work_orders`), new columns | `approved_signature_id` (FK → `user_signatures`, `onDelete: Restrict`, nullable) and `approved_by_name` (nullable): the approval snapshot (BR11, BR13) | CHECK: `approved_signature_id` and `approved_by_name` are null when `status = 'DRAFT'` | `(approved_signature_id)` for the FK | implemented |

The `UserSignature` row is the image snapshot. It is never changed after insert, only
deactivated (`me/signature/signature.service.ts:72-104`), and its S3 object is never deleted
(no cleanup path found, 2026-11-23). So an FK to the row is a full snapshot of the image.

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `RecommendationSignOffScope` | in `packages/shared/src/enums.ts` | `RM_GROUP`, `PRODEV`, `DISCONTINUE` | implemented |
| `RecommendationSignOffEndReason` | in `packages/shared/src/enums.ts` | `REVOKED`, `REPLACED_STALE` | implemented |

`bun run check:parity` fails when the two lists differ. The view status (`VALID`, `STALE`,
`UNSIGNED`) is computed on read and is a `@erp/shared` enum only, not a Prisma enum.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `RecommendationSignOff` (`recommendation_sign_offs`) | `id`; for an active row also the unit key | `signer_email` and `signer_name` repeat the account and the user. They are a snapshot at sign time (BR4), not derived data: a later name change must not change a signed document. `fingerprint` is a stored derived value on purpose: it is the content at sign time, which no later read can rebuild | BCNF, with named snapshots |
| `RMWorkOrder` new columns | `id` | `approved_by_name` is a snapshot of the approver's name at approval time, like `approved_by` today | unchanged |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `RecommendationSignOff` | never delete; end with `ended_at`, `ended_by`, `end_reason` | none | The rows are the audit of who signed what (S17, Practice in README) |
| `UserSignature` referenced rows | never hard-delete while referenced (`Restrict`) | none | A signed document must keep its image (BR5) |

## Data rules

- CHECK `recommendation_sign_offs_scope_shape_check`: `RM_GROUP` has `planning_group` and no
  `prodev_projection_id`; `PRODEV` has `prodev_projection_id` and no `planning_group`;
  `DISCONTINUE` has neither.
- CHECK `recommendation_sign_offs_end_check`: `ended_at`, `ended_by`, and `end_reason` are all
  null or all set.
- CHECK `recommendation_sign_offs_month_check` (1–12) and `_year_check` (2000–2100), as
  `rm_planning_notes` (`schema.prisma:1052-1056`).
- Partial unique (one active row per unit): `(planning_group, year, month) WHERE scope = 'RM_GROUP' AND ended_at IS NULL`;
  `(prodev_projection_id, year, month) WHERE scope = 'PRODEV' AND ended_at IS NULL`;
  `(year, month) WHERE scope = 'DISCONTINUE' AND ended_at IS NULL`.
- CHECK `rm_work_orders_approval_snapshot_check`: `status = 'DRAFT'` implies
  `approved_signature_id IS NULL AND approved_by_name IS NULL`.
- The migration is additive: new table, two nullable columns, new CHECKs that every existing
  row passes (old rows have null snapshots, BR14). No backfill.
- Before the CHECK on `rm_work_orders`, grep the columns in `scripts/`, seeds, and test
  fixtures (L137); a fixture that inserts an APPROVED WO stays valid because the new columns
  are nullable.

## Workflow change (2026-11-24, BR21–BR30)

| Change | Decision | Status |
|---|---|---|
| `recommendation_sign_offs.role` | New enum column `RecommendationSignOffRole` = `MAKER`, `APPROVER`, default `MAKER` for the existing rows. The approver sign-off is a second row of the same unit with `role = APPROVER`. An approver row stores the maker fingerprint it was signed against; the stage check reads the maker row | implemented |
| Partial unique indexes | Each of the three active-row indexes adds `role`: one active MAKER row and one active APPROVER row per unit | implemented |
| CHECK `recommendation_sign_offs_end_reason_role_check` | `REPLACED_STALE` only on a MAKER row | implemented |
| `RecommendationReleaseSetting` (`recommendation_release_settings`) | One row, `released_at` (`timestamp(3)` in UTC, as every other time column of the schema), written by the migration with `NOW() AT TIME ZONE 'UTC'`. Legacy rule BR30 per Work Order: a WO approved before `released_at`, or a WO with a PO allocation created before it, counts as released. No signature is fabricated for legacy data | implemented |
Stage (BR21) is computed, never stored: from the active MAKER row (valid against the current fingerprint) and the active APPROVER row of the unit. Reason: a stored stage would need every WO writer and every group change to update it; the fingerprint already detects changes.

Enums: `RecommendationSignOffRole` in `packages/shared/src/enums.ts` (parity). `@erp/shared` stage enum `RECOMMENDATION_STAGE` = `DRAFT`, `DIAJUKAN`, `DIRILIS` (computed, not a Prisma enum).

Delete strategy: unchanged (never delete; end rows). The setting row is never deleted.

Migration: additive. `ALTER TABLE ... ADD COLUMN role ... DEFAULT 'MAKER' NOT NULL`, drop and recreate the three partial unique indexes with `role`, create the setting table and insert its one row. Rehearse on the QA clone before deploy (data-preserving).
