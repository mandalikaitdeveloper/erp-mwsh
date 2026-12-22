# QC form templates — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and `apps/api/prisma/migrations/`. This file shows the model and the
decisions, not every column type.

## Approach

| Approach | Cost | Risk | Reversible | Choice |
|---|---|---|---|---|
| A. One append-only table of revisions per Hold; the newest revision is the current text | one new table | low: `qc_counts` and `qc_decisions` do not change, and the history needs no second table | only before the first revision; after it, the migration is forward-only (S17) | chosen |
| B. Three columns on `qc_counts` and on `qc_decisions`, plus a change table | six columns and one table | a saved check gets an update path, which it does not have today (S13) | yes | not chosen |

## Model

```mermaid
erDiagram
    QC_DECISIONS |o--o{ QC_HOLD_ACTIONS : "quality Hold"
    QC_COUNTS |o--o{ QC_HOLD_ACTIONS : "quantity Hold"
    QC_HOLD_ACTIONS {
        uuid id PK
        string slug
        uuid decision_id FK "one owner"
        uuid count_id FK "one owner"
        int revision
        string root_cause
        string corrective_action
        string preventive_action
        string changed_by
        string changed_by_id
        datetime changed_at
    }
```

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `QCHoldAction` (`qc_hold_actions`) — new | One revision of the three texts of one Hold. Each text is nullable, `VARCHAR(2000)` | `slug` unique; `@@unique([decision_id, revision])`; `@@unique([count_id, revision])`; both FKs Restrict | the two unique indexes serve the read of the newest revision | planned |

No enum changes. The audit event uses `INCOMING_UPDATED`, as the supplier batch change does.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `QCHoldAction` (`qc_hold_actions`) | `id`; `slug`; (`decision_id`, `revision`); (`count_id`, `revision`) | each text depends on the whole revision; the BA number stays on the Hold | BCNF |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `QCHoldAction` | never | none | it is the history of a posted QC document (S13) |

## Data rules

| # | Invariant | Enforced by |
|---|---|---|
| I1 | A revision has exactly one owner: a decision or a count | CHECK on `num_nonnulls(decision_id, count_id) = 1` |
| I2 | The owner is a Hold: `result = 'HOLD'` or `outcome = 'HOLD'` | insert trigger. The result of a saved check never changes, so the trigger needs no lock |
| I3 | A text is null or has a character that is not white space | CHECK per text, with the white space set of `qc_lots_supplier_batch_check`; line breaks inside a text are allowed |
| I4 | The revisions of a Hold are 1, 2, 3, without a gap | the insert trigger refuses a number that is not the newest plus 1; the two unique indexes refuse a parallel duplicate |
| I5 | A revision never changes and is never deleted | frozen trigger, as `qc_lot_batch_changes_frozen_guard` |
| I6 | Revision 1 has at least one text | CHECK on revision 1; I4 makes it the first. A Hold without texts has no row |

BR8 and BR9 (no change with a signed BA file, or after the Hold ended) are service rules under the lot lock (`flow.md`). A trigger
would have to lock the lot again. The signed file rules of the BA use the same service lock today.

One query reads the 20 newest revisions per lot, for all lots of the Incoming (S22, D09). It joins each one with the revision before
it of the same Hold (`revision - 1`), so two Holds of one lot never mix. The unique indexes serve both reads.

Impact on tests: the Restrict FKs and the frozen trigger block the row deletes of `qc_decisions` and `qc_counts` in
`apps/api/src/test/setup.ts`, `test/qc/qc.fixture.ts`, and `test/qc/issue/issue.item.fixture.ts`. Each truncates the new table first,
as it does for the box tables.

No backfill: a Hold from before this change has no row, and its BA prints empty ruled lines.
