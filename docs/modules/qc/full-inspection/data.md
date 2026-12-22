# QC full inspection — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and `apps/api/prisma/migrations/`.

## Approach

| Option | Cost | Risk | Choice |
|---|---|---|---|
| A new outcome `SORT` in both enums | every reader of HOLD changes | the BA CHECKs, the count, and the prints miss the new value | no |
| A flag on the HOLD row | one column | a later move must update a stored check, which S13 refuses | no |
| HOLD plus one order row | one small table | one more table in the test resets | **yes** |

"Waits for a result" is derived: the newest check of that kind that is not corrected is a HOLD, and it has an order. No status is stored, so the reversal of
a result opens the order again without a second write. A replacement in the same transaction closes it again before the commit.

## Model

```mermaid
erDiagram
    QC_COUNTS ||--o| QC_FULL_INSPECTIONS : "HOLD ordered"
    QC_DECISIONS ||--o| QC_FULL_INSPECTIONS : "HOLD ordered"
    QC_FULL_INSPECTIONS {
        uuid id PK
        string slug
        uuid count_id FK
        uuid decision_id FK
        boolean at_check
        string reason
        string created_by
        datetime created_at
    }
    QC_COUNTS {
        boolean full_count
    }
    QC_DECISIONS {
        decimal checked_qty
        string recheck_reason
    }
```

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `QCFullInspection` (`qc_full_inspections`) | the order of a sort or a full count | unique `slug`, `count_id`, `decision_id`; Restrict foreign keys | the unique keys | planned |
| `QCCount` (`qc_counts`) | `full_count`, default false | I3 | – | planned |
| `QCDecision` (`qc_decisions`) | `checked_qty`, `recheck_reason`, both nullable | I4, I5, I6 | – | planned |

`at_check` is true when QC chose the action in the check, and false for a move by Kepala QC. The BA prints the action only when it is true.

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| none (request value) | `QCFullInspectionCheck` | `COUNT`, `QUALITY` | planned |
| none (response value) | `QCIssueReversalBlocked` | adds `LOT_SORTED`, for any Goods Issue that took undecided units | planned |

No Prisma enum changes. A move writes the audit event `INCOMING_UPDATED` with `kind: "FULL_INSPECTION"` in its payload, as a change of the supplier
batch does. The order row holds the account, time, and reason that the history shows.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `QCFullInspection` (`qc_full_inspections`) | `id`, `slug`, `count_id`, `decision_id` | the lot and the Incoming come from the owner, so they are not copied | BCNF |

`checked_qty` is not a copy of the rest: it is what QC typed, and it is the evidence of the work (BR6).

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `QCFullInspection` | never | kept with its check | it explains a BA (S13) |

## Data rules

| ID | Invariant | Rule | Database guard |
|---|---|---|---|
| I1 | An order has exactly one owner, and a reason is not blank. An order of a check has no own reason: `deviation_reason` of the check holds it | BR13, BR14 | CHECK |
| I2 | The owner of an order is a HOLD, and for quality a HOLD with its own sample. An order never changes | BR2, BR4, BR13 | insert trigger; frozen trigger |
| I3 | A full count is `RELEASED`. It has box lines, and its opened box count is not null and is their sum | BR8 | CHECK; one shared deferred check, with a trigger on the insert into `qc_counts` and one on the insert into `qc_count_box_lines`, because lines come after the header. No path adds a line later. The check then refuses a line with boxes, and a line of 0 boxes changes no quantity |
| I4 | `checked_qty` is above 0 and only on a `RELEASED` check with a `sample_decision_id` | BR6 | CHECK, without NaN |
| I5 | Before the insert of a sort result or a full count, the newest check of the same kind and lot that is not corrected is a HOLD with an order. For a sort, `sample_decision_id` is that HOLD | BR9, BR10 | insert trigger; it locks the lot first, so two results at once give one |
| I6 | `recheck_reason` is not blank when present | BR16 | CHECK |
| I7 | A check that has an order or is a result never changes in any column. No update sets `full_count`, `checked_qty`, or `recheck_reason` on another check | BR12, BR17 | update trigger on the old and the new row |

The service and I5 use one definition of "newest": the highest `created_at`, then the highest `id`. The lot lock alone does not order two rows
of the same millisecond. So the service sets the `created_at` of a new check to the later of the present time and 1 ms after the newest check
of that kind and lot. I5 refuses a result that does not have a later `created_at` than the HOLD it closes. No product code updates a check
row today.

I5 gives one active result per order: after a result, the newest check is not a HOLD. After its correction, the HOLD is the newest again.

The service alone guarantees the rest, under the lot lock: `checked_qty` equals the rest at the save, `recheck_reason` is present when a new
sample replaces a HOLD, a "Cek ulang" has a `deviation_reason` (BR15), BR4, A5, and A6. The reason of a "Cek ulang" is like the reason of a Release
at or above Re, which has no database guard today. Older rows have none, and the application drops it until this change, so a guard in the first
migration would refuse every "Cek ulang" before the new code runs.

Reasons: `deviation_reason` holds the reason against the plan, of a "Cek ulang", and of a destructive test at Re, also when the plan recommends
HOLD. `recheck_reason` holds only the reason of "Cek lagi". The order row holds the reason of a move.

The checked quantity equals the rest only at the save, under the lot lock. The database cannot compare it later, because the rest changes
with the final decision. The rest is `startDecisionQuantities(lot).good_qty`: destroyed units already left the undecided quantity, and each
issue that makes REJECT counts once.

### Issues of a "Cek ulang" (BR19)

The carried issue is derived and never stored. It is the sum of the REJECT lines (`rejectDefects`) of each `RECHECK` that:

1. is not corrected;
2. has a `deviation_reason` (A8);
3. is not older than a HOLD that "Cek lagi" replaced.

| Value | Change |
|---|---|
| `startDecisionQuantities` | the open issue adds the carried issue, so REJECT and the rest to sort both read it |
| Lot quantity of a live plan | minus the carried issue (A9). The detail, the plans of a chosen version, and the save call the same function, so their keys match |
| Bound of Total Issue and of the samples | the undecided quantity minus the carried issue |
| Undecided quantity | no change. A "Cek ulang" still moves no stock |

A `RECHECK` stays out of `activeDecisions`: it gives no sample, no recommendation, and no state. The stored plan has its own `lot_qty`, so the
database takes the smaller quantity without a change.

A "Cek ulang" that leaves nothing to check is refused (AC43). A count at or below the carried issue is refused (AC44).

No data migration. A HOLD from before this change has no order, so it stays a plain HOLD (BR17).
