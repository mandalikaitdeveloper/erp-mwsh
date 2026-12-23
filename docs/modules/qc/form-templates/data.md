# QC form templates — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and `apps/api/prisma/migrations/`. This file shows the model and the
decisions, not every column type.

## Approach

| Approach | Cost | Risk | Reversible | Choice |
|---|---|---|---|---|
| A. One append-only table with one row per change of a Hold. The newest row is the current state | one table | low: `qc_counts` and `qc_decisions` stay write-once, and the history needs no second table | until the first row exists | chosen |
| B. Four columns on both check tables, and a change table | eight columns, one table | a saved check gets an update path, which it does not have today (S13) | yes | not chosen |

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
        string conclusion
        string changed_by
        string changed_by_id
        datetime changed_at
    }
```

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `QCHoldAction` (`qc_hold_actions`) — new | One revision of the four texts of one Hold. Each text is nullable, `VARCHAR(2000)` | `slug` unique; `@@unique([decision_id, revision])`; `@@unique([count_id, revision])`; both FKs Restrict | the two unique indexes also serve the newest revision per Hold | implemented |

No enum changes. The audit event uses `INCOMING_UPDATED` with its own `source_type`, as the supplier batch does.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `QCHoldAction` (`qc_hold_actions`) | `id`; `slug`; (`decision_id`, `revision`); (`count_id`, `revision`) | each text depends on the whole revision. The lot and the BA number stay on the check | BCNF |

## Reference check

| Reference element | Decision | Reason |
|---|---|---|
| `qc_lot_batch_changes` (migration of 2026-12-19) | the frozen guard and the account columns are copied; the old and new value pair is not | the revision before a row holds its old texts |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `QCHoldAction` | never deleted, never updated | none | it is the history of a posted QC document (S13) |

## Data rules

| # | Invariant | Enforced by |
|---|---|---|
| I1 | A row has exactly one owner, a decision or a count | CHECK `num_nonnulls(decision_id, count_id) = 1` |
| I2 | The owner is a Hold | insert trigger. The result of a saved check never changes, so it needs no lock |
| I3 | A text is null, or has a character that is not white space, and has at most 2.000 characters | CHECK per text and `VARCHAR(2000)` (BR11) |
| I4 | The revisions of a Hold are 1, 2, 3 without a gap | the insert trigger refuses a number that is not the newest plus 1; the unique indexes refuse a parallel duplicate |
| I5 | Revision 1 has at least one text | CHECK. A never-edited Hold has no row. A later revision can clear all four texts, and the history shows it |
| I6 | A row never changes and is never deleted | frozen trigger, as `qc_lot_batch_changes_frozen_guard` |

The locks of BR6 and BR8 are service rules under the lot lock (`flow.md`). The signed file rules use the same lock today.

Reads: only the detail reads the revisions. One statement gives the newest revision of every Hold of the Incoming, with one index read
per Hold. One more statement gives the history (D09, D10, S22). It reads at most 20 rows per Hold through the unique index, newest revision first, then keeps
the 20 newest per lot. The order is `changed_at`, then `revision`, then `id`. The row before each shown row comes from
(owner, `revision - 1`), also when that row is outside the 20. The candidates carry only their keys. The texts
are read for the 20 shown rows and the rows before them.

`changed_at` is the time after the lock, not the start of the transaction. It is never earlier than the one of the revision before it, so
a wrong clock of a host cannot change the order in one Hold. For equal times of two Holds the order is fixed, but it is not
the order of the locks.

Effect on tests: the Restrict FKs and the frozen trigger stop a row delete of `qc_decisions` and `qc_counts`. Every test reset that
deletes these rows truncates `qc_hold_actions` first (L290).

No backfill: a Hold from before this change has no row, and its BA prints ruled lines.
