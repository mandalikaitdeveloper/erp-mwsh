# QC special test (Uji Khusus) — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and `apps/api/prisma/migrations/`. This file shows the model and the
decisions, not every column type.

## Approach

| Approach | Cost | Risk | Reversible | Choice |
|---|---|---|---|---|
| A. Additive: keep the visual test in `qc_decisions` and `qc_decision_sampling_plans`; add one table for special tests and nullable links from defects and Goods Issues | one new table, four new columns, changed triggers and CHECKs | low: old rows and the visual paths do not change | yes: drop the new objects and restore the old trigger bodies | chosen |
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
| `QCDecisionSpecialTest` (`qc_decision_special_tests`) — new | One special test of one decision: `position` (1–3), `name`, `destructive`, `defect_qty` (its Jumlah cacat), `recommendation`, and the plan snapshot with the columns of `qc_decision_sampling_plans` (`standard_id`, `level`, `lot_min`, `lot_max`, `lot_qty`, `cell_sample_size`, `cell_ac`, `sample_size`, `ac`, `full_inspection_reason`, `chosen_reason`, `was_default`) | `@@unique([decision_id, position])`; `@@unique([id, decision_id])` (target of the composite FKs); FK `decision_id` and `standard_id` Restrict. SQL: unique index on `(decision_id, lower(btrim(name)))`; CHECKs below; frozen trigger and published-standard trigger as `qc_decision_sampling_plans`; the deferred match trigger below | `@@index([standard_id])` | implemented |
| `QCDecisionDefect` (`qc_decision_defects`) — changed | Adds nullable `special_test_id`. Null is a visual line, as every row today. `position` stays unique per decision: the service numbers the lines of one decision once, visual lines first, then the lines of test 1, 2, 3, and writes them in one batch | composite FK `(special_test_id, decision_id)` → `qc_decision_special_tests (id, decision_id)` Restrict; `@@unique([decision_id, position])` stays | `@@index([special_test_id])` | implemented |
| `QCIssue` (`qc_issues`) — changed | Adds nullable `special_test_id`: the Goods Issue of the destroyed units of one destructive test | `@unique` on `special_test_id` (one Goods Issue per test); composite FK `(special_test_id, decision_id)` → `qc_decision_special_tests (id, decision_id)` Restrict; SQL CHECK: `special_test_id IS NULL OR (decision_id IS NOT NULL AND purpose = 'SAMPLING' AND type = 'CONSUMPTION')` | the unique index | implemented |
| `QCSamplingStandard` (`qc_sampling_standards`) — changed | Adds `is_special_default Boolean @default(false)` | partial unique index `WHERE is_special_default = true`; SQL CHECK `NOT is_special_default OR status = 'PUBLISHED'`; the published-frozen trigger allows the new column | the partial unique index | implemented |
| `QCSamplingStandardEvent` (`qc_sampling_standard_events`) — changed | New event type `SPECIAL_DEFAULT_SET` | the states CHECK gains its branch (below) | – | implemented |
| `QCLot` (`qc_lots`) — changed | Adds `special_sample_qty` (default 0): the posted special-test Goods Issues of the lot. The REJECT status allows them (BR22) | `special_sample_qty >= 0`; the status CHECK of migration `20261216094251_qc_lot_quality:199-204` changes (below) | – | implemented |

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
| `qc_issues.decision_id` (`schema.prisma:3754`) | kept; the destructive Goods Issue sets it to the check | the correction guard reads it; BR19 exempts rows with `special_test_id` |
| `qc_lots` REJECT status CHECK (migration `20261216094251_qc_lot_quality:199-204`) | changed | BR22 |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `QCDecisionSpecialTest` | never deleted, never updated (frozen trigger) | kept with its decision | S13; a correction writes a `QCIncomingCorrection` row, as today |
| `QCIssue` with `special_test_id` | never deleted; reversal by the existing Goods Issue reversal (status `REVERSED`), only while the lot is undecided (BR23, service) | as every Goods Issue | BR19, BR23 |

## Data rules

- CHECKs of `qc_decision_special_tests`: `position BETWEEN 1 AND 3`; `char_length(btrim(name)) BETWEEN 1 AND 100`;
  `defect_qty >= 0 AND defect_qty <= sample_size`; `defect_qty = trunc(defect_qty)`; `NOT destructive OR full_inspection_reason IS NULL`
  (BR12); the plan CHECKs of `qc_decision_sampling_plans` (sample size, Ac, cell, lot bounds, full-inspection reason).
- The unique index on `(decision_id, lower(btrim(name)))` enforces BR3 in the database.
- Deferred constraint triggers for the test ↔ Goods Issue match (D13 exception: checks across tables, at commit):
  - on insert of `qc_decision_special_tests`: a destructive test has exactly one Goods Issue with its `special_test_id`, whose one item
    has the quantity `sample_size`, source condition HOLD, and the lot of the decision; a non-destructive test has none;
  - on insert of `qc_issues` with `special_test_id`, and on an update of that column: the test exists, is destructive, and has no other
    Goods Issue; `special_test_id` never changes after insert;
  - on insert, update, and delete of `qc_issue_items` of such a Goods Issue: the Goods Issue has exactly one item, with source
    condition HOLD, the quantity `sample_size`, and the lot of the decision; an item never moves to another Goods Issue. A second item
    (also GOOD) or a changed condition fails the commit.
  A status change to `REVERSED` keeps every match valid, so a reversal and later decisions stay valid.
- Balance match of `special_sample_qty`, as a deferred constraint trigger: at commit, `special_sample_qty` equals the sum of the item
  quantities of the posted (not `REVERSED`) special-test Goods Issues of the lot. It fires on insert of `qc_lots`, on update of
  `special_sample_qty`, on insert of a special-test Goods Issue, on its status change, and on insert, update, or delete of its items.
  A plain Goods Issue never counts (AB12).
- The BR21 check (the samples of all tests fit the undecided quantity) runs at creation only, in the service.
- The `qc_issues` CHECK above ties a special-test Goods Issue to a decision, purpose `SAMPLING`, and type `CONSUMPTION`.
- Published-frozen trigger: the column list that may change on a `PUBLISHED` version adds `is_special_default`. An update that sets
  `status = 'ARCHIVED'` on a row whose old `is_special_default` is true is refused, also when the same update clears the mark. The rule
  of the visual default stays.
- Event states CHECK: `SPECIAL_DEFAULT_SET` needs `before_state` and `after_state` as JSON objects, with the slug of the old marked
  version (or null) and the new one, as `DEFAULT_SET` does.
- `qc_lots` status CHECK: REJECT needs `reject_qty + special_sample_qty = accepted_qty`, where `special_sample_qty` is the quantity of
  the posted special-test Goods Issues of the lot. The migration keeps this as a stored column on `qc_lots` (`special_sample_qty`,
  default 0), written in the same transaction as each posting and reversal, because a CHECK cannot read another table. Named reason
  for the stored derived value: the status CHECK.
- The rules "destroyed units only after the count, not when the stock is in the destination warehouse" (BR12) and "the samples of all tests fit the undecided quantity"
  (BR21) are service checks under the lot lock. `hold_qty >= 0` stays the database guard of today.
- Before the migration: grep `qc_decision_defects`, `qc_issues`, `qc_lots`, and `qc_sampling_standards` in `scripts/`, seeds, and test
  fixtures (L137), and the test deletes of the new FK targets (L290). The new FKs are nullable; existing rows keep null, and
  `special_sample_qty` starts at 0 for every lot.


## Change 2026-12-22: no destructive test

Status: planned ([plan](../../../plans/2026-12-22-qc-no-destructive-test.md)). This section replaces every part above that names a destructive test, `qc_issues.special_test_id`,
or `special_sample_qty`.

| Approach | Cost | Risk | Reversible | Choice |
|---|---|---|---|---|
| A. A new migration that removes the objects | one migration | low: a guard stops it when data exists | by a new migration | chosen |
| B. Edit the migration `20261221152205_qc_special_test` | none | high: it is on `main` and applied locally, so its checksum breaks | no | not chosen |

| Object | Change |
|---|---|
| `qc_decision_special_tests` | Loses `destructive` and `qc_decision_special_tests_destructive_check` |
| `qc_issues` | Loses `special_test_id`, its unique index, its composite foreign key, and `qc_issues_special_test_check` |
| `qc_lots` | Loses `special_sample_qty` and `qc_lots_special_sample_qty_check`. `qc_lots_quality_status_check` gets its earlier text back: REJECT needs `reject_qty = accepted_qty` (`20261216094251_qc_lot_quality:199-204`) |
| Triggers | The two "fixed" guards, the issue match, and the sample balance go away, with their functions |
| Kept | The frozen guard, the published-standard guard, the name and plan checks, `qc_decision_defects.special_test_id`, and every object of the Default Uji Khusus |

Migration rules (BR29, AB15):

- It runs in one transaction. Its first statement locks `qc_lots`, `qc_decision_special_tests`, `qc_issues`, and `qc_issue_items`, in this order, in
  `ACCESS EXCLUSIVE` mode. The order follows the services, which lock the lot first. No write comes between the guard and the removal.
- The guard then counts destructive tests, Goods Issues with `special_test_id`, and lots with `special_sample_qty <> 0`. Any count above 0
  raises an error that names the three counts. Nothing changes.
- Only after the guard passes, it drops the triggers and functions, and restores `qc_lots_quality_status_check`. Then it drops the unique
  index, the foreign key, the other checks, and the three columns. It uses no `CASCADE`.
- A reversed Goods Issue of a test also stops it. No migration step deletes or converts data.
- It moves no stock and changes no other row.

The unique key `(id, decision_id)` of `qc_decision_special_tests` stays, because the foreign key of `qc_decision_defects` uses it.
