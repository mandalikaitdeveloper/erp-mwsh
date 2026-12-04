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
        int sample_size
        int ac
    }
```

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `QCSamplingStandard` (`qc_sampling_standards`) | One version of the standard: the fields of BR1 without the matrix, `status`, `version_number` (empty on a draft), the row `version` for the stale check, the creator, the publisher, `published_at` | `slug` unique. `version_number` unique. Partial unique index on `status` where `status = 'DRAFT'` (BR3). CHECK: a draft has no `version_number` and no `published_at`, a published row has both. CHECK: `aql` > 0, `full_inspection_limit` ≥ 0 | `(status, effective_from, version_number)` for the active version read | planned |
| `QCSamplingRange` (`qc_sampling_ranges`) | One lot range of a version | `@@unique([standard_id, lot_min])`. CHECK: `lot_min` ≥ 1, `lot_max` empty or ≥ `lot_min`, both ≤ 1,000,000,000. FK to the standard, cascade (a draft delete removes its ranges) | the unique key | planned |
| `QCSamplingCell` (`qc_sampling_cells`) | n unit and Ac of one range and one level | `@@id([range_id, level])`. CHECK: `sample_size` ≥ 1, `ac` ≥ 0, both ≤ 1,000,000. FK to the range, cascade | the primary key | planned |
| `QCDecisionSamplingPlan` (`qc_decision_sampling_plans`) | The plan that applied to one quality decision (BR12): standard, level, range, n unit, Ac, lot quantity | `decision_id` is the primary key and the FK to `qc_decisions`, cascade. FK to the standard, restrict. The same CHECK rules as a range and a cell | `standard_id` | planned |

`QCDecision` (`schema.prisma:3294`) gets no new column. A decision without a plan has no plan row
(BR13, and every decision recorded before this change).

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `QCSamplingStandardStatus` | `QCSamplingStandardStatus` in `packages/shared/src/enums.ts` | `DRAFT`, `PUBLISHED` | planned |
| `QCInspectionLevel` | `QCInspectionLevel` in `packages/shared/src/enums.ts` | `S1`, `S2`, `S3`, `S4`, `I`, `II`, `III` | planned |

`bun run check:parity` fails when the two lists differ.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `QCSamplingStandard` (`qc_sampling_standards`) | `id`, `slug`, `version_number` (when present) | Every column describes the version. No column depends on another non-key column | BCNF |
| `QCSamplingRange` (`qc_sampling_ranges`) | `id`, (`standard_id`, `lot_min`) | `lot_max` depends on the range only. One table of 105 cells would repeat it per level | BCNF |
| `QCSamplingCell` (`qc_sampling_cells`) | (`range_id`, `level`) | `sample_size` and `ac` depend on the whole key. Re is not stored: Re = Ac + 1 (BR1) | BCNF |
| `QCDecisionSamplingPlan` (`qc_decision_sampling_plans`) | `decision_id` | Stored derived values, on purpose: the plan must not change when the calculation code or the active version changes (BR12). `lot_qty` is stored because a later count correction changes the lot | BCNF, with the named snapshot |

## Reference check

The IQC schema was a reference (`iqc-mandalika/docs/modules/sampling/data.md`).

| Reference element | Decision | Reason |
|---|---|---|
| `sampling_standard` with `DRAFT → PUBLISHED` and `effective_from` | kept | BR2, BR6 |
| "one published version per effective date" | changed | Equal dates are allowed, the highest version number is active (BR6, user 2026-12-04) |
| `aql_matrix`, one row per range and level | changed | Two tables: the range bounds are not repeated per level |
| Triggers that refuse a change of a published version | kept | BR2, D13. Pattern: `apps/api/prisma/migrations/20261128090000_item_type_immutable/migration.sql` |
| Box columns and the adjustment table (`sampling.adjust.ts`) | not taken | Box sampling and the adjustment per lot are non-goals |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `QCSamplingStandard`, its ranges and cells | Draft: hard delete. Published: never | none | A draft has no reader besides its editor (BR4). A published version is the proof behind stored plans (BR2) |
| `QCDecisionSamplingPlan` | never | none | It belongs to an immutable decision (S13). The cascade exists only for the test cleanup of `qc_decisions` (`apps/api/src/test/setup.ts`) |

## Data rules

- At most one draft: the partial unique index. A second insert answers P2002, mapped to 409 (BR3, E03).
- A published version never changes: a trigger on `qc_sampling_standards` refuses an update or a
  delete of a row whose stored `status` is `PUBLISHED`. Triggers on the ranges and the cells refuse
  every insert, update, and delete under a published standard (BR2, D13).
- The status and number shape is a CHECK, so "published without a number" cannot exist.
- The range rules that need several rows (contiguous, no overlap, open last range, every level
  filled) are checked in the service at publish, inside the transaction that locks the draft row
  (BR5, D14). The database holds the row rules only.
- The migration inserts no standard. The built-in template (BR15) is a constant in
  `apps/api/src/modules/application/qc/internal/`. `prisma/seed.ts` publishes IK.QC.01.01 Rev 00 as
  version 1 for development and staging.
- `document_code` and `revision` can be empty on a draft. A CHECK refuses a published row with an
  empty one (BR5).
- The plan rows of decisions keep the standard alive: the FK is `Restrict`.
- Row triggers do not fire on `TRUNCATE`. The test reset (`apps/api/src/test/setup.ts`) clears the
  four tables with it. A test builds the version it needs from the template constant.
