# QC sampling standard — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and
`apps/api/prisma/migrations/`. This file shows the model and the decisions, not every column
type. Global ERD: `apps/api/docs/DATABASE.md`.

Status of every item in this file: planned (plan path comes from `feature-plan`).

## Model

```mermaid
erDiagram
    QC_SAMPLING_STANDARD ||--|{ QC_SAMPLING_RANGE : has
    QC_SAMPLING_RANGE ||--|{ QC_SAMPLING_CELL : has
    QC_SAMPLING_STANDARD ||--o{ QC_DECISION_SAMPLING_PLAN : applied
    QC_DECISION ||--o| QC_DECISION_SAMPLING_PLAN : keeps
    QC_LOT ||--o{ QC_DECISION : decided
    QC_SAMPLING_STANDARD {
        uuid id PK
        string slug
        enum status
        int version_number
        date effective_from
        enum default_level
        int full_inspection_limit
        int version
    }
    QC_SAMPLING_RANGE {
        uuid id PK
        uuid standard_id FK
        int lot_min
        int lot_max
    }
    QC_SAMPLING_CELL {
        uuid range_id FK
        enum level
        int sample_size
        int ac
    }
    QC_DECISION_SAMPLING_PLAN {
        uuid decision_id PK
        uuid standard_id FK
        enum level
        int lot_min
        int lot_max
        decimal lot_qty
        int cell_sample_size
        int cell_ac
        int sample_size
        int ac
        enum full_inspection_reason
    }
    QC_SAMPLING_STANDARD_EVENT {
        uuid id PK
        enum event_type
        uuid standard_id
        string standard_slug
        string idempotency_scope
        uuid idempotency_key
        string request_hash
        json result
    }
```

`QC_SAMPLING_STANDARD_EVENT` has no relation line: it keeps `standard_id` and `standard_slug` as
plain values, because the events of a deleted draft stay.

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `QCSamplingStandard` (`qc_sampling_standards`) | One version of the standard: the fields of BR1 without the matrix, `status`, `version_number` (empty on a draft), the row `version` for the stale check, `created_by`, `created_at`, `published_by`, `published_at` | `slug` unique. `version_number` unique. Partial unique index on `status` where `status = 'DRAFT'` (BR3). CHECK: a draft has no `version_number`, `published_by`, or `published_at`; a published row has all three, and a `document_code` and a `revision` that are not empty (BR5). CHECK: 0 < `aql` ≤ 1,000; 0 ≤ `full_inspection_limit` ≤ 1,000,000 | `(status, effective_from, version_number)` for the active version read | planned |
| `QCSamplingRange` (`qc_sampling_ranges`) | One lot range of a version | `@@unique([standard_id, lot_min])`. CHECK: `lot_min` ≥ 1, `lot_max` empty or ≥ `lot_min`, both ≤ 1,000,000,000. FK to the standard, cascade (a draft delete removes its ranges) | the unique key | planned |
| `QCSamplingCell` (`qc_sampling_cells`) | n unit and Ac of one range and one level | `@@id([range_id, level])`. CHECK: 1 ≤ `sample_size` ≤ 1,000,000 and 0 ≤ `ac` < `sample_size` (BR5). FK to the range, cascade | the primary key | planned |
| `QCDecisionSamplingPlan` (`qc_decision_sampling_plans`) | The plan that applied to one quality decision (BR12): standard, level, range, lot quantity, the cell values, the result, and the cause of a full inspection | `decision_id` is the primary key and the FK to `qc_decisions`, restrict. FK to the standard, restrict. CHECK: `lot_qty` is whole and 1 to 999,999,999,999; 1 ≤ `sample_size` ≤ 1,000,000; `sample_size` ≤ `lot_qty`; 0 ≤ `ac` < `sample_size`; the cell values follow the cell CHECK; the range values follow the range CHECK; `full_inspection_reason` is set exactly when `sample_size` = `lot_qty` | `standard_id` | planned |
| `QCSamplingStandardEvent` (`qc_sampling_standard_events`) | One row per accepted write of the standard: the event type, the standard, the actor, the idempotency scope and key, the request hash, and the first result (S11, S14) | `@@unique([idempotency_scope, idempotency_key])`. No FK to the standard | `(standard_id, created_at)` | planned |

`QCDecision` (`schema.prisma:3294`) gets no new column. A decision without a plan has no plan row
(BR13, and every decision recorded before this change).

`lot_qty` has the column type of `QCLot.accepted_qty` (`schema.prisma:3227`), so the value is
copied without a conversion. A plan exists only for a whole quantity (BR13).

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `QCSamplingStandardStatus` | `QCSamplingStandardStatus` in `packages/shared/src/enums.ts` | `DRAFT`, `PUBLISHED` | planned |
| `QCInspectionLevel` | `QCInspectionLevel` in `packages/shared/src/enums.ts` | `S1`, `S2`, `S3`, `S4`, `I`, `II`, `III` | planned |
| `QCFullInspectionReason` | `QCFullInspectionReason` in `packages/shared/src/enums.ts` | `LIMIT` (lot at or below the full-inspection limit), `LOT_NOT_ABOVE_SAMPLE` (lot not larger than n unit of its cell) | planned |
| `QCSamplingStandardEventType` | `QCSamplingStandardEventType` in `packages/shared/src/enums.ts` | `CREATED`, `UPDATED`, `PUBLISHED`, `DELETED` | planned |

`bun run check:parity` fails when the two lists differ.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `QCSamplingStandard` (`qc_sampling_standards`) | `id`, `slug`, `version_number` (when present) | Every column describes the version. No column depends on another non-key column | BCNF |
| `QCSamplingRange` (`qc_sampling_ranges`) | `id`, (`standard_id`, `lot_min`) | `lot_max` depends on the range only. One table of 105 cells would repeat it per level | BCNF |
| `QCSamplingCell` (`qc_sampling_cells`) | (`range_id`, `level`) | `sample_size` and `ac` depend on the whole key. Re is not stored: Re = Ac + 1 (BR1) | BCNF |
| `QCDecisionSamplingPlan` (`qc_decision_sampling_plans`) | `decision_id` | Stored derived values, on purpose: the plan must not change when the calculation code or the active version changes (BR12). `lot_qty` is stored because a later count correction changes the lot. The cell values are stored because the steps show them (BR11) | BCNF, with the named snapshot |
| `QCSamplingStandardEvent` (`qc_sampling_standard_events`) | `id`, (`idempotency_scope`, `idempotency_key`) | `result` is the stored first answer of the write, on purpose: a replay must return it after the standard changed (S11) | BCNF, with the named snapshot |

## Reference check

The IQC schema was a reference (`iqc-mandalika/docs/modules/sampling/data.md`).

| Reference element | Decision | Reason |
|---|---|---|
| `sampling_standard` with `DRAFT → PUBLISHED` and `effective_from` | kept | BR2, BR6 |
| "one published version per effective date" | changed | Equal dates are allowed, the highest version number is active (BR6, user 2026-12-04) |
| `aql_matrix`, one row per range and level | changed | Two tables: the range bounds are not repeated per level |
| Insert guard, published guard, and the range policy at publication (`data.md:151-170` of IQC) | kept | BR2, BR5, D13 |
| Lock protocol: a matrix write locks its parent `FOR SHARE` before it reads the status | kept | D14 |
| Frozen guard on the stored plan (`sampling_plan_frozen_guard`) | kept | BR12, D11 |
| "Ac is at most the units checked" on the stored plan | changed | Ac is below the units checked (BR5, BR10, user 2026-12-04) |
| `bigint` for n unit and Ac of the stored plan | not taken | The full-inspection limit is at most 1,000,000, so n unit never passes it |
| Box columns and the adjustment table (`sampling.adjust.ts`) | not taken | Box sampling and the adjustment per lot are non-goals |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `QCSamplingStandard`, its ranges and cells | Draft: hard delete. Published: never | none | A draft never gives a plan (BR6). A published version is the proof behind stored plans (BR2) |
| `QCDecisionSamplingPlan` | never; no update | none | It belongs to an immutable decision (S13). A trigger refuses every update and delete |
| `QCSamplingStandardEvent` | never | none | It is the history of the standard and the replay record (S11, S14) |

## Data rules

- At most one draft: the partial unique index. A second insert answers P2002, mapped to 409 (BR3, E03).
- Insert guard: a trigger refuses an insert into `qc_sampling_standards` whose status is not
  `DRAFT`. So the publish transition is the only way to a published version.
- Published guard: a trigger on `qc_sampling_standards` refuses an update or a delete of a row
  whose stored `status` is `PUBLISHED` (BR2, D13).
- Publish guard: when a row moves from `DRAFT` to `PUBLISHED`, the same trigger runs the range
  policy of BR5 on the stored rows. It refuses the update unless: at least one range exists; the
  ranges are contiguous from the first `lot_min`; exactly the last range has no `lot_max`; every
  range has seven cells. The row CHECK rules cover the document fields, n unit, and Ac.
- Matrix guard: triggers on `qc_sampling_ranges` and `qc_sampling_cells` refuse every insert,
  update, and delete under a published standard. They also refuse a change of `standard_id` or
  `range_id`, so a row never moves to another parent.
- Lock protocol (D14): a matrix trigger first locks its parent standard row `FOR SHARE`, then
  reads the status. Publication holds the row lock of its `UPDATE`, then the publish guard reads
  the committed matrix. A matrix write that starts during a publication waits, then fails on
  `PUBLISHED`. A publication that starts during a matrix write waits, then checks the committed
  rows. The order is always the standard row, then its ranges, then its cells.
- The service checks the same rules first, to give the cause in the answer (`flow.md`). The
  triggers are the guard for every other writer.
- Frozen plan: a trigger on `qc_decision_sampling_plans` refuses every update and delete (BR12).
- The plan rows of decisions keep the standard and the decision alive: both FKs are `Restrict`.
- The migration inserts no standard. The built-in template (BR15) is a constant in
  `apps/api/src/modules/application/qc/internal/`.
- Seed (BR15): `apps/api/prisma/seed.ts` is the development seed; it also writes a developer
  account, so it is not a production step. It creates IK.QC.01.01 Rev 00 as version 1 only when
  no published version exists. It works in one transaction through the publish transition: insert
  the draft, insert the matrix, then publish. It never changes or replaces an existing version; a
  second run does nothing. A staging database gets version 1 when its operator runs the seed.
  Production publishes version 1 by hand.
- Row triggers do not fire on `TRUNCATE`. The test reset (`apps/api/src/test/setup.ts`) truncates
  the five tables before it deletes `qc_decisions`. The QC test fixtures that delete
  `qc_decisions` do the same. A test builds the version it needs from the template constant,
  through the publish transition.
