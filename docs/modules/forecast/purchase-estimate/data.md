# Estimasi Pembelian — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and `apps/api/prisma/migrations/`. This file shows the
delta and the decisions. The base model of the units, sign-offs, legacy units, and events is
[recommendation-approval data.md](../recommendation-approval/data.md). Rules: [README](README.md). Release step:
[flow.md](flow.md).

Status of every item: `implemented (docs/plans/2026-12-29-ppic-purchase-estimate.md)`. No new table: the estimate is a read of existing rows, and the move
needs one column and two enum values.

## Model delta

```mermaid
erDiagram
    RECOMMENDATION_LEGACY_UNIT {
        string id PK
        string scope
        string planning_group
        string prodev_projection_id
        int month
        int year
        datetime created_at
        datetime moved_at "NEW, null until the move"
    }
    RECOMMENDATION_SIGN_OFF {
        string id PK
        string end_reason "NEW value LEGACY_MOVED"
        datetime ended_at
        string ended_by
    }
    RECOMMENDATION_UNIT_EVENT {
        string id PK
        string event_type "NEW value LEGACY_MOVED"
        datetime occurred_at
        string actor_email
    }
```

The three tables share the unit shape (`scope`, `planning_group`, `prodev_projection_id`, `month`, `year`) and have no
foreign key to each other. `rm_work_orders`, `rm_work_order_changes`, and `po_work_order_allocations` get rows written by
the move but no schema change.

## Models

| Prisma model (table) | Change | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `RecommendationLegacyUnit` (`recommendation_legacy_units`, `schema.prisma:1257-1273`) | New nullable column `moved_at timestamp(3)` (UTC, as `approval_released_at`). Null: the unit is legacy. Set: the release step moved the unit to the new flow (README BR11) | unchanged: three partial unique indexes by scope shape | none new: the table holds a few hundred rows | implemented |
| `RecommendationSignOff` (`recommendation_sign_offs`, `schema.prisma:1206-1252`) | No column. New `end_reason` value `LEGACY_MOVED` | existing `recommendation_sign_offs_end_reason_role_check` allows it for both roles; existing `recommendation_sign_offs_end_note_check` requires `end_note` null for it (`20261230000100_recommendation_approval/migration.sql:51-62`) | unchanged | implemented |
| `RecommendationUnitEvent` (`recommendation_unit_events`, `schema.prisma:1293-1320`) | No column. New `event_type` value `LEGACY_MOVED` | new CHECK `recommendation_unit_events_legacy_move_event_check`; new partial unique indexes (Data rules R3, R4) | the three new partial unique indexes | implemented |

## Enums

| Prisma enum | `@erp/shared` export | Values added | Status |
|---|---|---|---|
| `RecommendationSignOffEndReason` (`schema.prisma:3496-3502`) | `RECOMMENDATION_SIGN_OFF_END_REASON` (`packages/shared/src/enums.ts:427`) | `LEGACY_MOVED` | implemented |
| `RecommendationUnitEventType` (`schema.prisma:3505-3517`) | `RECOMMENDATION_UNIT_EVENT_TYPE` (`enums.ts:433`) | `LEGACY_MOVED` | implemented |
| – (wire only) | `RECOMMENDATION_HISTORY_EVENT` (`packages/shared/src/forecast/recommendation/recommendation.schema.ts:73-81`) | `LEGACY_MOVED` | implemented |

`bun scripts/check-parity.ts --strict` fails when a Prisma enum and its `@erp/shared` list differ.

Why a new end reason: the stage of a new-flow unit is computed, never stored (`recommendation-stage.shared.ts:14-17`).
With no active sign-off, the latest row decides: `REJECTED` or `REVISED` gives `REVISION_REQUIRED`, every other value
gives `DRAFT` (`recommendation-stage.shared.ts:94-105`). The move must give `DRAFT` (README BR11), so it cannot reuse
`REVISED`. `REVOKED` gives `DRAFT`, but the history shows it for RM units as "Tanda tangan dibatalkan (Dibuat oleh)"
(`recommendation.history.shared.ts:123-131`, `recommendation-history-text.ts:9-10`), which is false for a move. `LEGACY_MOVED` gives `DRAFT`, and the
history filter of ended rows leaves it out, so the unit event is the one history row of the move (README BR17).

## Migrations

In this order, after every migration that is on `staging` now (the last one today is
`20261231070200_po_transaction_control_notification_source`). The plan sets the timestamps.

| # | Name (proposed) | Content | Data-preserving |
|---|---|---|---|
| M1 | `<ts>_purchase_estimate_enum_values` | `ALTER TYPE "RecommendationSignOffEndReason" ADD VALUE 'LEGACY_MOVED'` and `ALTER TYPE "RecommendationUnitEventType" ADD VALUE 'LEGACY_MOVED'`. Its own migration, because PostgreSQL cannot use a new enum value in the transaction that adds it (precedent `20261231070000_po_transaction_control_enum_values`) | yes |
| M2 | `<ts>_purchase_estimate_legacy_move` | `ADD COLUMN "moved_at" TIMESTAMP(3)` on `recommendation_legacy_units` (nullable, no default, no fill). The CHECK of R4 and the three partial unique indexes of R3 on `recommendation_unit_events` (hand-written SQL, `--create-only`) | yes: one nullable column; the CHECK and the indexes match no existing row |
| M3 | `<ts>_purchase_estimate_read_key` | `UPDATE "roles" SET "permissions" = array_append(...)` for every role that holds `forecast:rm:submit` or `forecast:rm:approve` and not yet the new key. Copy of `20261231050200_purchase_payment_read_key/migration.sql:4-11` | yes; idempotent (AC13) |
| M4 | `<ts>_remove_candidate_role_permissions` | Remove the six keys `purchase:po:{fragrance,import,local}:{candidate-approve,candidate-correction}` from every role. Keep the order of the other keys with `unnest … WITH ORDINALITY`; touch only roles that hold one of them. Copy of `20261214120000_remove_handover_role_permissions/migration.sql:5-11` with an exact `IN` list instead of `LIKE` | yes; idempotent (AC21) |

M4 ships with the registry removal in the same release: the role save refuses a key outside the registry, so a role
that keeps an old key fails its next save (README Codebase findings). Each of M3 and M4 has a migration test under
`apps/api/src/test/migration/`. `bun run --cwd apps/api test:migration` runs on a disposable `_test` database.

The seed changes with M4: remove the candidate keys from `purchaseStaffPermissions` and `kepalaPurchasingPermissions`
(`apps/api/prisma/seed.ts:151,161`). The seed creates a role only when it is missing
(recommendation api.md → Provisioning), so the seed does not grant the new key to production roles.

## Readers of `moved_at`

Every read that decides "this unit is legacy" reads `moved_at IS NULL`. Grep result of `recommendationLegacyUnit` and
`recommendation_legacy_units` in `apps/api/src` and `apps/api/scripts`:

| Reader | Change | Reason |
|---|---|---|
| `findLegacyUnitKeys` (`sign-off-content.shared.ts:108-115`) | add `moved_at: null` to the `where` | The one source of the flow: `loadUnitContents`, `computeRecommendationStates`, `resolveUnitFlows`, the unit reads, the Sheet, the approve, and the allocation gate all take the flow from it |
| `enumerateUnits` (`recommendation.read.shared.ts:231-237`) | none | It only lists the Prodev Projections that have rows in the month. A moved unit still has its WOs, so the result is the same |
| `assertLegacySetComplete` of `recommendation-legacy-backfill.ts:98-120` | none | It runs only before `approval_released_at` exists, so every `moved_at` is null then |
| `candidates.open-work-orders.shared.ts:34-39,117` | removed with the candidates folder | README BR14 |
| Test fixtures `apps/api/src/test/fixtures/recommendation-units.ts:43,52,117` | a helper to create a moved legacy unit | the script tests of AC14–AC19 |

## Normalization

No new model. `moved_at` depends only on the legacy unit row `id` (one move per unit). It is not derived from another
column: the move time is a fact of the release step. The table stays in BCNF
([recommendation data.md](../recommendation-approval/data.md) → Normalization).

## Delete strategy (D11)

| Model | Strategy | Reason |
|---|---|---|
| `RecommendationLegacyUnit` | never delete (unchanged) | The finished legacy units stay as history (README BR12). A moved unit keeps its row with `moved_at` set, so the cutover record stays complete |
| `RecommendationSignOff` | never delete (unchanged) | The move ends rows with `ended_at`; it deletes none (README BR13) |
| `RecommendationUnitEvent` | never delete, append-only (unchanged) | S17 |
| `roles.permissions` entries | the six candidate keys are removed by M4 | The keys leave the registry (README BR15) |

## Data rules

| ID | Invariant | Enforced by |
|---|---|---|
| R1 | A unit is legacy only while its legacy row has `moved_at IS NULL`. | `findLegacyUnitKeys` (service); the only writer of `moved_at` is the release script ([flow.md](flow.md#move-algorithm)) |
| R2 | `moved_at` is written once and never goes back to null. | the script writes `SET moved_at = NOW() WHERE id = ANY(…) AND moved_at IS NULL` and checks the row count (D12). No API path writes the column. A trigger is not added: one release script is the only writer |
| R3 | A unit has at most one `LEGACY_MOVED` event. | three partial unique indexes on `recommendation_unit_events`, one per scope shape, `WHERE event_type = 'LEGACY_MOVED' AND scope = '<scope>'` (`RM_GROUP`, `PRODEV`, or `DISCONTINUE`; the column `scope` exists, `20261230000100_recommendation_approval/migration.sql:192`): `(planning_group, year, month)` for `RM_GROUP`, `(prodev_projection_id, year, month)` for `PRODEV`, `(year, month)` for `DISCONTINUE` (the shape of `recommendation_legacy_units_*_key`, `schema.prisma:1269-1271`) (D13). A second insert fails with P2002, so a second move of one unit cannot commit (AB5) |
| R4 | A `LEGACY_MOVED` event names only the unit: `work_order_id`, `po_slug`, `po_number`, `supplier_name`, `sign_off_id`, and `note` are null. | CHECK `recommendation_unit_events_legacy_move_event_check` (`event_type <> 'LEGACY_MOVED' OR (…all null)`). The existing `po_event_check` and `move_event_check` do not name the new value, so they pass it (L632, L546) |
| R5 | A sign-off row ended by the move has `end_reason = 'LEGACY_MOVED'`, `ended_at` and `ended_by` set, and `end_note` null. | the existing `recommendation_sign_offs_end_note_check`; `ended_at`, `ended_by` by the script |
| R6 | The move never deletes a WO, an allocation, a PO, a PO line, or a sign-off, and never changes an allocation. | the script writes only the statements of [flow.md](flow.md#move-algorithm); the script test compares the row counts before and after (AC18, AC22) |
| R7 | A finished legacy unit (recommendation BR27) is never moved. | the script selects the units by `resolveUnitFlows` (`recommendation-legacy-guard.shared.ts:25-43`) after the unit locks |

No trigger exists on the three tables or on `rm_work_orders` (grep of `CREATE TRIGGER` in the migrations, 2026-12-29),
so the new values need no trigger change (L632).
