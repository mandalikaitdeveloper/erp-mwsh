# QC special test (Uji Khusus) — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and `apps/api/prisma/migrations/`. This file shows the model and the
decisions, not every column type.

## Approach

| Approach | Cost | Risk | Reversible | Choice |
|---|---|---|---|---|
| A. Additive: keep the visual test in `qc_decisions` and `qc_decision_sampling_plans`; add one table for special tests and nullable links from defects and Goods Issues | one new table, three new columns | low: old rows and the visual paths do not change | yes: drop the new objects | chosen |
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
    QC_DECISION_SPECIAL_TESTS ||--o| QC_ISSUES : "destroyed units"
    QC_SAMPLING_STANDARDS ||--o{ QC_DECISION_SPECIAL_TESTS : "plan version"
    QC_DECISION_SPECIAL_TESTS {
        uuid id PK
        uuid decision_id FK
        int position
        string name
        bool destructive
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
    QC_ISSUES {
        uuid special_test_id FK "null = not a special test"
    }
    QC_SAMPLING_STANDARDS {
        bool is_special_default
    }
```

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `QCDecisionSpecialTest` (`qc_decision_special_tests`) — new | One special test of one decision: `position` (1–3), `name`, `destructive`, `defect_qty` (its Jumlah cacat), `recommendation`, and the plan snapshot with the columns of `qc_decision_sampling_plans` (`standard_id`, `level`, `lot_min`, `lot_max`, `lot_qty`, `cell_sample_size`, `cell_ac`, `sample_size`, `ac`, `full_inspection_reason`, `chosen_reason`, `was_default`) | `@@unique([decision_id, position])`; `@@unique([id, decision_id])` (target of the composite FKs); FK `decision_id` and `standard_id` Restrict. SQL: unique index on `(decision_id, lower(btrim(name)))`; CHECKs below; frozen trigger and published-standard trigger as `qc_decision_sampling_plans` | `@@index([standard_id])` | planned |
| `QCDecisionDefect` (`qc_decision_defects`) — changed | Adds nullable `special_test_id`. Null is a visual line, as every row today | composite FK `(special_test_id, decision_id)` → `qc_decision_special_tests (id, decision_id)` Restrict, so a line and its test share one decision | `@@index([special_test_id])` | planned |
| `QCIssue` (`qc_issues`) — changed | Adds nullable `special_test_id`: the Goods Issue of the destroyed units of one destructive test | `@unique` on `special_test_id` (one Goods Issue per test); composite FK `(special_test_id, decision_id)` → `qc_decision_special_tests (id, decision_id)` Restrict; SQL CHECK: `special_test_id IS NULL OR (decision_id IS NOT NULL AND purpose = 'SAMPLING' AND type = 'CONSUMPTION')` | the unique index | planned |
| `QCSamplingStandard` (`qc_sampling_standards`) — changed | Adds `is_special_default Boolean @default(false)` | partial unique index `WHERE is_special_default = true`; SQL CHECK `NOT is_special_default OR status = 'PUBLISHED'` | the partial unique index | planned |

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `QCSamplingStandardEventType` | the event type list in `packages/shared/src/enums.ts` | adds `SPECIAL_DEFAULT_SET` | planned |

`QCDecisionRecommendation` (`ACCEPT`, `HOLD`) is reused for the special test. `bun run check:parity` fails when the two lists differ.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `QCDecisionSpecialTest` (`qc_decision_special_tests`) | `id`; `(decision_id, position)` | Every column depends on the test. The plan snapshot is stored on purpose: a later change of the version or the default must not change a saved test (S13, BR20). `defect_qty` and `recommendation` are stored derived values: the replay and the BA read them without the lines, as `qc_decisions` does | BCNF, with the named snapshot |

## Reference check

| Reference element | Decision | Reason |
|---|---|---|
| `qc_decision_sampling_plans` (`schema.prisma:4125-4148`) | copied columns into the special test row | the PK `decision_id` allows one plan per decision; a change of that PK is approach B |
| `qc_sampling_standards.is_default` and its deferred trigger (`migration 20261210090100…:256-322`) | the unique index and the published CHECK are copied; the "one default exists" trigger is not | the Default Uji Khusus is optional (A1) |
| `qc_issues.decision_id` (`schema.prisma:3754`) | kept; the destructive Goods Issue sets it to the check | the correction guard reads it; BR19 exempts rows with `special_test_id` |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `QCDecisionSpecialTest` | never deleted, never updated (frozen trigger) | kept with its decision | S13; a correction writes a `QCIncomingCorrection` row, as today |
| `QCIssue` with `special_test_id` | never deleted; reversal by the existing Goods Issue reversal (status `REVERSED`) | as every Goods Issue | BR19 |

## Data rules

- CHECKs of `qc_decision_special_tests`: `position BETWEEN 1 AND 3`; `char_length(btrim(name)) BETWEEN 1 AND 100`;
  `defect_qty >= 0 AND defect_qty <= sample_size`; `NOT destructive OR full_inspection_reason IS NULL` (BR12); the plan CHECKs of
  `qc_decision_sampling_plans` (sample size, Ac, cell, lot bounds, full-inspection reason).
- The unique index on `(decision_id, lower(btrim(name)))` enforces BR3 in the database.
- The Goods Issue of a destructive test has the quantity `sample_size` of its test. The service writes it; a test proves it (AB1).
  The database does not compare the issue item quantity with the test.
- The rule "the destroyed units leave at least one undecided unit" (BR12) is a service check under the lot lock. `hold_qty >= 0` stays
  the database guard of today.
- Before the migration: grep `qc_decision_defects`, `qc_issues`, and `qc_sampling_standards` in `scripts/`, seeds, and test fixtures
  (L137), and the test deletes of `qc_decision_special_tests` targets (L290). The new FKs are nullable; existing rows keep null.
