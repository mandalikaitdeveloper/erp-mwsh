# QC sampling standard — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and
`apps/api/prisma/migrations/`. This file shows the model and the decisions, not every column
type. Global ERD: `apps/api/docs/DATABASE.md`.

Status of every item in this file: implemented ([plan](../../../plans/2026-12-04-qc-sampling-standard.md)).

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
        json before_state
        json after_state
        json result
    }
```

`QC_SAMPLING_STANDARD_EVENT` has no relation line: it keeps `standard_id` and `standard_slug` as
plain values, because the events of a deleted draft stay.

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `QCSamplingStandard` (`qc_sampling_standards`) | One version of the standard: the fields of BR1 without the matrix, `status`, `version_number` (empty on a draft), the row `version` for the stale check, `created_by`, `created_at`, `published_by`, `published_at` | `slug` unique. `version_number` unique. Partial unique index on `status` where `status = 'DRAFT'` (BR3). CHECK: a draft has no `version_number`, `published_by`, or `published_at`; a published row has all three. Its `document_code` and its `revision` are not blank: each holds a character that is not white space (BR5). CHECK: 0 < `aql` ≤ 1,000; 0 ≤ `full_inspection_limit` ≤ 1,000,000 | `(status, effective_from, version_number)` for the active version read | implemented |
| `QCSamplingRange` (`qc_sampling_ranges`) | One lot range of a version | `@@unique([standard_id, lot_min])`. CHECK: `lot_min` ≥ 1, `lot_max` empty or ≥ `lot_min`, both ≤ 1,000,000,000. FK to the standard, cascade (a draft delete removes its ranges) | the unique key | implemented |
| `QCSamplingCell` (`qc_sampling_cells`) | n unit and Ac of one range and one level | `@@id([range_id, level])`. CHECK: 1 ≤ `sample_size` ≤ 1,000,000 and 0 ≤ `ac` < `sample_size` (BR5). FK to the range, cascade | the primary key | implemented |
| `QCDecisionSamplingPlan` (`qc_decision_sampling_plans`) | The plan that applied to one quality decision (BR12): standard, level, range, lot quantity, the cell values, the result, and the cause of a full inspection | `decision_id` is the primary key and the FK to `qc_decisions`, restrict. FK to the standard, restrict. CHECK: `lot_qty` is whole and 1 to 999,999,999,999; 1 ≤ `sample_size` ≤ 1,000,000; `sample_size` ≤ `lot_qty`; 0 ≤ `ac` < `sample_size`; the cell values follow the cell CHECK; the range values follow the range CHECK; `full_inspection_reason` is set exactly when `sample_size` = `lot_qty` | `standard_id` | implemented |
| `QCSamplingStandardEvent` (`qc_sampling_standard_events`) | One row per accepted write of the standard. The audit record (S14): the event type, the standard, the actor, `before_state`, and `after_state`. The replay record (S11): the idempotency scope and key, the request hash, and `result`, the first answer | `@@unique([idempotency_scope, idempotency_key])`. No FK to the standard. CHECK: `before_state` is empty exactly on `CREATED`; `after_state` is empty exactly on `DELETED`. Append-only guard (Data rules) | `(standard_id, created_at)` | implemented |

`QCDecision` (`schema.prisma:3349`) gets no new column. A decision without a plan has no plan row
(BR13, and every decision recorded before this change).

`lot_qty` has the column type of `QCLot.accepted_qty` (`schema.prisma:3282`), so the value is
copied without a conversion. A plan exists only for a whole quantity (BR13).

### Column decisions (contract lock)

`ARC` decided these on 2026-12-05. Phase A of the contract lock found them open. `schema.prisma`
is the source of each column type.

| Item | Decision | Reason |
|---|---|---|
| Event actor | The id and the email of the actor, both required | The form of `QCAuditEvent` (`schema.prisma:3774-3775`) |
| `aql` | At most three decimals | The ISO 2859-1 steps need at most three (0.010, 0.065). The request schema refuses a fourth decimal, so Postgres never rounds a value |
| `document_code`, `revision`, `basis`, `notes` | Required text with the default empty text. An empty value is `""` in the row, the request, and the response; never `null` | One form of an empty value. The publish CHECK refuses a blank `document_code` or `revision` with `~ '[^[:space:]]'` (L131) |
| `aql`, `default_level`, `full_inspection_limit`, `effective_from` | Required on a draft too | The template fills them, and a save replaces the whole draft |
| `updated_at` | On `qc_sampling_standards` only | D07. A save replaces the matrix of a draft, so a range and a cell need no change time. A plan row and an event row never change |
| `created_at` | On the standard and the event only | `qc_decisions.created_at` dates a plan row. A range and a cell live and die with their draft |
| Event `result` | Required | Each accepted write has an answer to replay |

Names of the Prisma-declared keys and indexes (D13), each with `map:`:

| Table | Name | Columns |
|---|---|---|
| `qc_sampling_standards` | `qc_sampling_standards_slug_key` | `slug`, unique |
| `qc_sampling_standards` | `qc_sampling_standards_version_number_key` | `version_number`, unique |
| `qc_sampling_standards` | `qc_sampling_standards_one_draft_key` | `status` where `status = 'DRAFT'`, unique |
| `qc_sampling_standards` | `qc_sampling_standards_active_idx` | `status`, `effective_from`, `version_number` |
| `qc_sampling_ranges` | `qc_sampling_ranges_standard_id_lot_min_key` | `standard_id`, `lot_min`, unique |
| `qc_decision_sampling_plans` | `qc_decision_sampling_plans_standard_id_idx` | `standard_id` |
| `qc_sampling_standard_events` | `qc_sampling_standard_events_idempotency_key` | `idempotency_scope`, `idempotency_key`, unique |
| `qc_sampling_standard_events` | `qc_sampling_standard_events_standard_id_created_at_idx` | `standard_id`, `created_at` |

Primary keys and foreign keys keep the Prisma default names (`<table>_pkey`,
`<table>_<column>_fkey`). The default name of the event unique key is longer than 63
characters, so it has a short name.

Names of the CHECK rules (D13). They live in the migration SQL only; `schema.prisma` shows no
CHECK (L261). Each refusal has SQLSTATE 23514, and a row with one wrong field fails on one name:

| Table | Name | Rule |
|---|---|---|
| `qc_sampling_standards` | `qc_sampling_standards_draft_fields_check` | A draft has no `version_number`, `published_by`, or `published_at` |
| `qc_sampling_standards` | `qc_sampling_standards_published_fields_check` | A published row has all three, and a `document_code` and a `revision` that are not blank |
| `qc_sampling_standards` | `qc_sampling_standards_aql_check` | 0 < `aql` ≤ 1,000 |
| `qc_sampling_standards` | `qc_sampling_standards_full_inspection_limit_check` | 0 ≤ `full_inspection_limit` ≤ 1,000,000 |
| `qc_sampling_ranges` | `qc_sampling_ranges_lot_bounds_check` | The bounds of `lot_min` and `lot_max` |
| `qc_sampling_cells` | `qc_sampling_cells_sample_size_check` | 1 ≤ `sample_size` ≤ 1,000,000 |
| `qc_sampling_cells` | `qc_sampling_cells_ac_check` | 0 ≤ `ac` < `sample_size` |
| `qc_decision_sampling_plans` | `qc_decision_sampling_plans_lot_qty_check` | `lot_qty` is whole and 1 to 999,999,999,999 |
| `qc_decision_sampling_plans` | `qc_decision_sampling_plans_sample_size_check` | 1 ≤ `sample_size` ≤ 1,000,000, and `sample_size` ≤ `lot_qty` |
| `qc_decision_sampling_plans` | `qc_decision_sampling_plans_ac_check` | 0 ≤ `ac` < `sample_size` |
| `qc_decision_sampling_plans` | `qc_decision_sampling_plans_cell_check` | The cell rules, on `cell_sample_size` and `cell_ac` |
| `qc_decision_sampling_plans` | `qc_decision_sampling_plans_lot_bounds_check` | The range rule, on `lot_min` and `lot_max` |
| `qc_decision_sampling_plans` | `qc_decision_sampling_plans_full_inspection_reason_check` | `full_inspection_reason` is set exactly when `sample_size` = `lot_qty` |
| `qc_sampling_standard_events` | `qc_sampling_standard_events_states_check` | The states of each event type (Data rules). A state that is present is a JSON object |

Guard functions (Data rules). They live in the migration SQL only. Each trigger has the name of
its function and fires `BEFORE` each row. Each refusal has SQLSTATE 23514 and one rule name. The
message starts with the rule name: the driver adapter drops the constraint field
(`apps/api/src/lib/prisma-errors.ts:99-107`).

| Function and trigger | Table | Events | Rule names, in the order of the checks |
|---|---|---|---|
| `qc_sampling_standards_insert_guard` | `qc_sampling_standards` | insert | `qc_sampling_read_committed`, `qc_sampling_standards_insert_as_draft` |
| `qc_sampling_standards_state_guard` | `qc_sampling_standards` | update, delete | `qc_sampling_read_committed`, `qc_sampling_standards_published_frozen`, `qc_sampling_standards_publish_ranges` |
| `qc_sampling_ranges_guard` | `qc_sampling_ranges` | insert, update, delete | `qc_sampling_read_committed`, `qc_sampling_matrix_parent_move`, `qc_sampling_matrix_draft_parent` |
| `qc_sampling_cells_guard` | `qc_sampling_cells` | insert, update, delete | `qc_sampling_read_committed`, `qc_sampling_matrix_parent_move`, `qc_sampling_matrix_draft_parent` |
| `qc_decision_sampling_plans_frozen_guard` | `qc_decision_sampling_plans` | update, delete | `qc_decision_sampling_plans_frozen` |
| `qc_sampling_standard_events_append_only_guard` | `qc_sampling_standard_events` | update, delete | `qc_sampling_standard_events_append_only` |

The lock failure of a matrix guard keeps its own SQLSTATE 55P03 and has no rule name. The
isolation rule refuses every level that is not `read committed`.

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `QCSamplingStandardStatus` | `QCSamplingStandardStatus` in `packages/shared/src/enums.ts` | `DRAFT`, `PUBLISHED` | implemented |
| `QCInspectionLevel` | `QCInspectionLevel` in `packages/shared/src/enums.ts` | `S1`, `S2`, `S3`, `S4`, `I`, `II`, `III` | implemented |
| `QCFullInspectionReason` | `QCFullInspectionReason` in `packages/shared/src/enums.ts` | `LIMIT` (lot at or below the full-inspection limit), `LOT_NOT_ABOVE_SAMPLE` (lot not larger than n unit of its cell) | implemented |
| `QCSamplingStandardEventType` | `QCSamplingStandardEventType` in `packages/shared/src/enums.ts` | `CREATED`, `UPDATED`, `PUBLISHED`, `DELETED` | implemented |

`bun run check:parity` fails when the two lists differ.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `QCSamplingStandard` (`qc_sampling_standards`) | `id`, `slug`, `version_number` (when present) | Every column describes the version. No column depends on another non-key column | BCNF |
| `QCSamplingRange` (`qc_sampling_ranges`) | `id`, (`standard_id`, `lot_min`) | `lot_max` depends on the range only. One table of 105 cells would repeat it per level | BCNF |
| `QCSamplingCell` (`qc_sampling_cells`) | (`range_id`, `level`) | `sample_size` and `ac` depend on the whole key. Re is not stored: Re = Ac + 1 (BR1) | BCNF |
| `QCDecisionSamplingPlan` (`qc_decision_sampling_plans`) | `decision_id` | Stored derived values, on purpose: the plan must not change when the calculation code or the active version changes (BR12). `lot_qty` is stored because a later count correction changes the lot. The cell values are stored because the steps show them (BR11) | BCNF, with the named snapshot |
| `QCSamplingStandardEvent` (`qc_sampling_standard_events`) | `id`, (`idempotency_scope`, `idempotency_key`) | Three stored snapshots, on purpose. `before_state` and `after_state` are the version with its matrix before and after the write: the history must stay when the draft changes or is deleted (S14). `result` is the first answer: a replay must return it after the standard changed (S11). `result` repeats `after_state` in the answer form; the two have different readers and never change | BCNF, with the named snapshots |

## Reference check

The IQC schema was a reference (`iqc-mandalika/docs/modules/sampling/data.md`).

| Reference element | Decision | Reason |
|---|---|---|
| `sampling_standard` with `DRAFT → PUBLISHED` and `effective_from` | kept | BR2, BR6 |
| "one published version per effective date" | changed | Equal dates are allowed, the highest version number is active (BR6, user 2026-12-04) |
| `aql_matrix`, one row per range and level | changed | Two tables: the range bounds are not repeated per level |
| Insert guard, published guard, and the range policy at publication (`data.md:151-170` of IQC) | kept | BR2, BR5, D13 |
| Lock protocol: a matrix write locks its parent `FOR SHARE` before it reads the status | changed | The lock is `FOR SHARE NOWAIT`, and the guards need `read committed` (D14, review r2) |
| Frozen guard on the stored plan (`sampling_plan_frozen_guard`) | kept | BR12, D11 |
| "Ac is at most the units checked" on the stored plan | changed | Ac is below the units checked (BR5, BR10, user 2026-12-04) |
| `bigint` for n unit and Ac of the stored plan | not taken | The full-inspection limit is at most 1,000,000, so n unit never passes it |
| Box columns and the adjustment table (`sampling.adjust.ts`) | not taken | Box sampling and the adjustment per lot are non-goals |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `QCSamplingStandard`, its ranges and cells | Draft: hard delete. Published: never | none | A draft never gives a plan (BR6). A published version is the proof behind stored plans (BR2) |
| `QCDecisionSamplingPlan` | never; no update | none | It belongs to an immutable decision (S13). A trigger refuses every update and delete |
| `QCSamplingStandardEvent` | never; no update | none | It is the history of the standard and the replay record (S11, S14, S17). A trigger refuses every update and delete |

## Data rules

- At most one draft: the partial unique index. A second insert answers P2002, mapped to 409 (BR3, E03).
- Insert guard: a trigger refuses an insert into `qc_sampling_standards` whose status is not
  `DRAFT`. So the publish transition is the only way to a published version.
- Published guard: a trigger on `qc_sampling_standards` refuses an update or a delete of a row
  whose stored `status` is `PUBLISHED` (BR2, D13).
- Publish guard: when a row moves from `DRAFT` to `PUBLISHED`, the same trigger runs the range
  policy of BR5 on the stored rows. It refuses the update unless: 1 to 50 ranges exist; the
  ranges are contiguous from the first `lot_min`; exactly the last range has no `lot_max`; every
  range has seven cells. The row CHECK rules cover the document fields, n unit, and Ac.
- The limit of 50 ranges is the request bound of `api.md`. The publish guard repeats it, so every
  published version can be read in bounded cost and copied into a draft that saves (C01).
- Matrix guard: triggers on `qc_sampling_ranges` and `qc_sampling_cells` refuse every insert,
  update, and delete under a published standard. They also refuse a change of `standard_id` or
  `range_id`, so a row never moves to another parent.
- An insert or an update needs a parent standard that the trigger can see, can lock, and reads
  as `DRAFT`. Without such a row the trigger refuses the statement. So a row cannot enter under
  a standard that another transaction creates and publishes at that moment.
- A delete without a visible parent passes. That case is the cascade of a draft delete in the
  same transaction.
- Lock protocol (D14): a matrix trigger locks its parent standard row with `FOR SHARE NOWAIT`,
  then reads the status. For an update or a delete, PostgreSQL locks the child row before the
  row trigger runs; an insert has no child row yet. So the trigger does not wait for a row lock
  on the parent: that conflict fails the statement at once (SQLSTATE
  55P03), and no row-lock deadlock with a holder of the parent row forms.
- `NOWAIT` covers row locks only. The statement can still wait for a table lock, for example a
  `TRUNCATE` or a schema change.
- The order "standard row, then ranges, then cells" is the order of the service. The service
  holds the parent row lock before its first matrix statement, so it never meets the 55P03
  failure. A direct update or delete locks its child row first; when it meets the failure, the
  writer sends again.
- Isolation (D14): the insert, published, publish, and matrix guards refuse a transaction whose
  isolation level is not `read committed`. The guard functions are `VOLATILE`. At that level each
  of their queries takes a new snapshot, also after a lock wait. A `REPEATABLE READ` snapshot
  would hide a committed matrix change from the publish guard.
- Publication holds the row lock of the standard, then the publish guard reads the committed
  matrix. A matrix write that starts during a publication fails on the lock or on `PUBLISHED`. A
  publication that starts during a matrix write waits for it, then checks the committed rows.
- The service checks the same rules first, to give the cause in the answer (`flow.md`). The
  triggers are the guard for every other writer.
- Frozen plan: a trigger on `qc_decision_sampling_plans` refuses every update and delete (BR12).
- Append-only events: a trigger on `qc_sampling_standard_events` refuses every update and delete
  (S17). So the history and the answer of a replay cannot change after the write.
- Event states: `CREATED` stores `after_state`. `UPDATED` and `PUBLISHED` store both states.
  `DELETED` stores `before_state`.
- Order of a save, a publish, and a delete: lock the draft row `FOR UPDATE`; check the status
  and `expected_version`; read `before_state` with the whole matrix; change the rows; insert the
  event. So `before_state` never holds a changed header or an empty matrix.
- The plan rows of decisions keep the standard and the decision alive: both FKs are `Restrict`.
- The migration inserts no standard. The built-in template (BR15) is a constant in
  `apps/api/src/modules/application/qc/internal/`.
- Seed (BR15): `apps/api/prisma/seed.ts` is the development seed; it also writes a developer
  account, so it is not a production step. The step runs only when `SEED_QC_SAMPLING_STANDARD=1`:
  IK.QC.01.01 Rev 00 is the work instruction of one organization (`docs/product-context.md`).
  Without the flag the seed prints the skip and writes no row. A staging database gets version 1
  when its operator runs the seed with the flag. Production publishes version 1 by hand.
- The seed writes the events `CREATED` and `PUBLISHED` of version 1 in its transaction, as the
  service does (S14). Actor id `seed`, the email of the seed actor, scope
  `QC_SAMPLING_STANDARD_SEED:seed`, a new key for each event, and the hash of the header.
- The seed works in one `READ COMMITTED` transaction. It first locks `qc_sampling_standards` in
  `SHARE ROW EXCLUSIVE` mode. That lock holds back every insert, update, and delete on the
  table, and a second holder of the same lock. A read, a row lock (`FOR UPDATE`, `FOR SHARE`),
  and a plan insert do not wait. Then the seed follows the table below.
- "Buat Versi Baru" takes the same table lock before it reads the source of its copy
  (`flow.md`). So the choice of that source runs apart from the seed and from every change of a
  standard row. A publication can lock and read its draft while a create holds the table lock;
  its `UPDATE` then waits.
- The seed uses the database transition, not the API: insert the draft, insert the matrix, then
  set `PUBLISHED`. The insert, matrix, and publish guards apply. The service rule "effective date
  today or later" (`flow.md`) does not: the date 2026-07-13 is historical on purpose, because
  IK.QC.01.01 Rev 00 was in force before the ERP held it.

| Database before the seed | Result of the seed |
|---|---|
| No row in `qc_sampling_standards` | Version 1 is published: IK.QC.01.01 Rev 00, Level III, full-inspection limit 3, effective 2026-07-13 |
| One draft, no published version | No change. The draft stays; Kepala QC publishes it |
| A published version, with or without a draft | No change |
| Two seeds in parallel | The second waits for the table lock, then finds version 1. One version 1 exists |
| "Buat Versi Baru" first, then the seed | The seed finds the draft: no change |
| The seed first, then "Buat Versi Baru" | The create waits, then copies version 1 |

- Row triggers do not fire on `TRUNCATE`. Two resets truncate the five tables in one statement,
  before they delete `qc_decisions`: the global test reset (`apps/api/src/test/setup.ts:22`) and
  `cleanupQcRows` (`apps/api/src/test/qc/qc.fixture.ts:9`), which already removes every QC row.
- A scoped cleanup never truncates. `cleanupTracking` removes only the rows of its own POs
  (`apps/api/src/test/purchase/tracking/tracking.fixture.ts:42-109`). Precondition: no decision
  of a Tracking scenario holds a plan row.
- The preload reset runs once per test run, not once per test file (L494). Its `beforeAll` hook
  calls `resetDatabase` and `flushRedis` (`apps/api/src/test/preload.ts:39-44`). Its `afterAll`
  hook calls them again at the end of the run (`:46-51`). Neither hook runs for an architecture
  test or a migration test (`:40`, `:47`).
- So each test file removes the standards that it commits: its `afterAll` calls `cleanupQcRows`
  (for example `apps/api/src/test/qc/sampling-standard/sampling-standard.locks.test.ts:259-262`).
  No Tracking test creates a standard. So no version is active when a Tracking scenario decides
  a lot. The `Restrict` FK of the plan fails the cleanup when a test breaks the precondition.
- A test builds the version it needs from the template constant, through the publish transition.
