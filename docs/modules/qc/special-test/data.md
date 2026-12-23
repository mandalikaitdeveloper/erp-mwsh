# QC special test (Uji Khusus) — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and `apps/api/prisma/migrations/`. This file shows the model and the
decisions, not every column type.

## Approach

| Approach | Cost | Risk | Reversible | Choice |
|---|---|---|---|---|
| A. Additive: keep the visual test in `qc_decisions` and `qc_decision_sampling_plans`; add one table for special tests and a nullable link from defects | one new table, new columns, changed triggers and CHECKs | low: old rows and the visual paths do not change | yes: drop the new objects and restore the old trigger bodies | chosen |
| B. Generalize: one `qc_decision_tests` table for the visual and the special tests; move the plan and the defects under it | a backfill of every decision, every reader changed | high: the replay of stored results, the BA, and the correction read the old shape | hard | not chosen |

Reason: A changes no stored row and keeps every visual path as it is (H06, S13). Its cost is a plan snapshot with the same columns as
`qc_decision_sampling_plans` in a second table.

## Model

```mermaid
erDiagram
    QC_DECISIONS ||--o| QC_DECISION_SAMPLING_PLANS : "visual plan"
    QC_DECISIONS ||--o{ QC_DECISION_SPECIAL_TESTS : "0 to 3"
    QC_DECISIONS ||--o{ QC_DECISION_DEFECTS : lines
    QC_DECISION_SPECIAL_TESTS ||--o{ QC_DECISION_DEFECTS : "lines of the test"
    QC_SAMPLING_STANDARDS ||--o{ QC_DECISION_SPECIAL_TESTS : "plan version"
    QC_DECISION_SPECIAL_TESTS {
        uuid id PK
        uuid decision_id FK
        int position
        string name
        decimal defect_qty
        enum recommendation
        uuid standard_id FK
        enum level
        int sample_size
        int ac
    }
    QC_DECISION_DEFECTS {
        uuid special_test_id FK "null = visual"
    }
    QC_SAMPLING_STANDARDS {
        bool is_special_default
    }
```

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `QCDecisionSpecialTest` (`qc_decision_special_tests`) — new | One special test of one decision: `position` (1–3), `name`, `defect_qty` (its Jumlah cacat), `recommendation`, and the plan snapshot with the columns of `qc_decision_sampling_plans` (`standard_id`, `level`, `lot_min`, `lot_max`, `lot_qty`, `cell_sample_size`, `cell_ac`, `sample_size`, `ac`, `full_inspection_reason`, `chosen_reason`, `was_default`) | `@@unique([decision_id, position])`; `@@unique([id, decision_id])` (target of the composite FK of `qc_decision_defects`); FK `decision_id` and `standard_id` Restrict. SQL: unique index on `(decision_id, lower(btrim(name)))`; CHECKs below; frozen trigger and published-standard trigger as `qc_decision_sampling_plans` | `@@index([standard_id])` | implemented |
| `QCDecisionDefect` (`qc_decision_defects`) — changed | Adds nullable `special_test_id`. Null is a visual line, as every row today. `position` stays unique per decision: the service numbers the lines of one decision once, visual lines first, then the lines of test 1, 2, 3, and writes them in one batch | composite FK `(special_test_id, decision_id)` → `qc_decision_special_tests (id, decision_id)` Restrict; `@@unique([decision_id, position])` stays | `@@index([special_test_id])` | implemented |
| `QCSamplingStandard` (`qc_sampling_standards`) — changed | Adds `is_special_default Boolean @default(false)` | partial unique index `WHERE is_special_default = true`; SQL CHECK `NOT is_special_default OR status = 'PUBLISHED'`; the published-frozen trigger allows the new column | the partial unique index | implemented |
| `QCSamplingStandardEvent` (`qc_sampling_standard_events`) — changed | New event type `SPECIAL_DEFAULT_SET` | the states CHECK gains its branch (below) | – | implemented |

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `QCSamplingStandardEventType` | the event type list in `packages/shared/src/enums.ts` | adds `SPECIAL_DEFAULT_SET` | implemented |

`QCDecisionRecommendation` (`ACCEPT`, `HOLD`) is reused for the special test. `bun run check:parity` fails when the two lists differ.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `QCDecisionSpecialTest` (`qc_decision_special_tests`) | `id`; `(decision_id, position)` | Every column depends on the test. The plan snapshot is stored on purpose: a later change of the version or the default must not change a saved test (S13, BR20). `defect_qty` and `recommendation` are stored derived values: the replay and the BA read them without the lines, as `qc_decisions` does | BCNF, with the named snapshot |

## Reference check

| Reference element | Decision | Reason |
|---|---|---|
| `qc_decision_sampling_plans` (`schema.prisma:4125-4148`) | copied columns into the special test row | the PK `decision_id` allows one plan per decision; a change of that PK is approach B |
| `qc_sampling_standards.is_default` and its deferred trigger (migration `20261210090100_qc_sampling_standard_simplify:256-322`) | the unique index and the published CHECK are copied; the "one default exists" trigger is not | the Default Uji Khusus is optional (A1) |
| published-frozen trigger (same migration `:115-127`) | changed: `is_special_default` joins the five columns that may change on a published version | the mark moves on published versions |
| event states CHECK (same migration `:268-282`) | changed: a `SPECIAL_DEFAULT_SET` branch | otherwise the audit insert fails the transaction |
| `qc_issues.decision_id` | kept, for the samples of Keputusan Akhir only | the correction guard reads it; a check posts no Goods Issue (BR27) |
| `qc_lots` REJECT status CHECK (migration `20261216094251_qc_lot_quality:199-204`) | kept as it is: REJECT needs `reject_qty = accepted_qty` | BR27 |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `QCDecisionSpecialTest` | never deleted, never updated (frozen trigger) | kept with its decision | S13; a correction writes a `QCIncomingCorrection` row, as today |

## Data rules

- CHECKs of `qc_decision_special_tests`: `position BETWEEN 1 AND 3`; `char_length(btrim(name)) BETWEEN 1 AND 100`;
  `defect_qty >= 0 AND defect_qty <= sample_size`; `defect_qty = trunc(defect_qty)`;
  the plan CHECKs of `qc_decision_sampling_plans` (sample size, Ac, cell, lot bounds, full-inspection reason).
- The unique index on `(decision_id, lower(btrim(name)))` enforces BR3 in the database.
- The BR21 check (the samples of all tests fit the undecided quantity) runs at creation only, in the service, under the lot lock.
  `hold_qty >= 0` stays the database guard.
- Published-frozen trigger: the column list that may change on a `PUBLISHED` version adds `is_special_default`. An update that sets
  `status = 'ARCHIVED'` on a row whose old `is_special_default` is true is refused, also when the same update clears the mark. The rule
  of the visual default stays.
- Event states CHECK: `SPECIAL_DEFAULT_SET` needs `before_state` and `after_state` as JSON objects, with the slug of the old marked
  version (or null) and the new one, as `DEFAULT_SET` does.

## Migrations

| Migration | Content |
|---|---|
| `20261221152205_qc_special_test` | Adds the table, the links, the special default, and the objects of the destructive test |
| `20261223090000_qc_no_destructive_test` | Removes the objects of the destructive test (BR29) |

The second migration is a new file, because the first one is on `main` and a change would break its checksum. It removes:

| Object | Removed |
|---|---|
| `qc_decision_special_tests` | `destructive` and `qc_decision_special_tests_destructive_check` |
| `qc_issues` | `special_test_id`, its unique index, its composite foreign key, and `qc_issues_special_test_check` |
| `qc_lots` | `special_sample_qty` and `qc_lots_special_sample_qty_check`. `qc_lots_quality_status_check` has its earlier text again |
| Triggers | The two "fixed" guards, the issue match, and the sample balance: nine triggers and eight functions |

It keeps the frozen guard, the published-standard guard, the name and plan checks, `qc_decision_defects.special_test_id`, and every object of the
Default Uji Khusus. The unique key `(id, decision_id)` stays, because the foreign key of `qc_decision_defects` uses it.

Migration rules (BR29, AB15):

- It runs in one transaction. Its first statement locks `qc_lots`, `qc_decision_special_tests`, `qc_issues`, and `qc_issue_items`, in this order, in
  `ACCESS EXCLUSIVE` mode. The order follows the services, which lock the lot first. No write comes between the guard and the removal.
- The guard then counts destructive tests, Goods Issues with `special_test_id`, and lots with `special_sample_qty <> 0`. Any count above 0
  raises `qc_no_destructive_test_guard` with the three counts. Nothing changes. A reversed Goods Issue of a test also stops it.
- Only after the guard passes, it removes the objects. It uses no `CASCADE`, moves no stock, and changes no row.
