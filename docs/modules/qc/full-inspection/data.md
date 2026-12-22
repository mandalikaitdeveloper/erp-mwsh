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
| I7 | The `result` and the `deviation_reason` of a `RECHECK` never change, because they decide if its issues count (A8). The guard reads the old and the new row. An insert without a reason stays valid. A check that has an order or is a result never changes in any column. No update sets `full_count`, `checked_qty`, or `recheck_reason` on another check | BR12, BR17, BR19 | update trigger on the old and the new row |

The service and I5 use one definition of "newest": the highest `created_at`, then the highest `id`. The lot lock alone does not order two rows
of the same millisecond. So the service sets the `created_at` of a new check to the later of the present time and 1 ms after the newest check
of that kind and lot. I5 refuses a result that does not have a later `created_at` than the HOLD it closes. No product code updates a check
row today.

I5 gives one active result per order: after a result, the newest check is not a HOLD. After its correction, the HOLD is the newest again.

The service alone guarantees the rest, under the lot lock: `checked_qty` equals the rest at the save, `recheck_reason` is present when a new
sample replaces a HOLD, a "Cek ulang" has a `deviation_reason` (BR15), BR4, A5, A6, A10, and the refusal of AC43. The reason of a "Cek ulang" is like the reason of a Release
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
| `startDecisionQuantities` | the covered issue adds the carried issue, and the posted REJECT leaves it, as for every other line. So REJECT and the rest to sort both read it, also after a `DECIDED` |
| Lot quantity of a live plan | with a carried issue above 0: the undecided quantity after the count, or the received quantity before it, minus the carried issue (A9). The units of a destructive test already left the undecided quantity, so they count once. Without a carried issue: as today |
| Bound of Total Issue and of the samples | the undecided quantity minus the carried issue |
| BR4 for quality, a choice or a move | the visual sample of the check against the undecided quantity minus the carried issue |
| Undecided quantity | no change. A "Cek ulang" still moves no stock |

The **waiting issue** is the part of the carried issue from the checks that are newer than the newest `DECIDED` that is not corrected. A final
decision posts its REJECT, so nothing waits after it. When that decision is corrected, its stock comes back, and the issue waits again. The plan, the
bounds, BR4, and A10 use the waiting issue. Only `startDecisionQuantities` uses the whole carried issue. In the table above, read "carried" as
"waiting" in each row after the first.

The value depends on the action:

| Action | Issues that count |
|---|---|
| Next check after a "Cek ulang"; a new HOLD; the sort, the move, and the Release of an open HOLD; Keputusan Akhir | every "Cek ulang" that the three conditions keep |
| "Cek lagi" of an open HOLD: its live plan, bounds, and rules | 0, because this check replaces the HOLD and every "Cek ulang" before it |

A held lot shows only the live plan of "Cek lagi", so one lot never needs two plans at once. The visual and the special plan read the same quantity.
The detail, the plans of a chosen version, and the save call the same function, so their keys match. When "Cek lagi" is corrected, the HOLD and the
earlier "Cek ulang" count again, because the value is derived.

### Units that stay in the lot (A10)

While the waiting issue is above 0, every write that lowers the undecided quantity must leave more than it. The check runs under the lot lock.

| Write | Quantity to compare |
|---|---|
| Goods Issue from HOLD | the balance after all lines of the request for that lot |
| Reversal of a loan return into HOLD | the balance after the reversal |
| Count, full count, or replacement | the balance after the count |
| Count reversal without a replacement | the balance after the reversal |
| Count reversal with a replacement | only the final balance, so a valid replacement passes |
| Correction of a quality check | the present balance against the waiting issue of the checks that are left. The older "Cek ulang" cannot be corrected before the newer checks, so the refusal names the number that must be left and the documents to check. More units come back only when the facts allow it: a loan returns, a wrong Goods Issue is reversed, or a wrong count is corrected. After a real consumption the correction stays refused |

The destructive test of the next check is not in this table: the bound of the samples already keeps the waiting issue. The final decision and "Tolak
seluruh lot" end the lot, so they are free too. All these writes lock the lot row, and each reads the checks after that lock. So a "Cek ulang" and a
Goods Issue at once give one valid order, and the second one reads the first.

### Lines for Purchasing

A follow-up shows the lines as they were at its decision, also when it is VOIDED. For a decision D of a lot, the added lines are the REJECT lines of
each `RECHECK` of that lot that:

1. is older than D, and newer than the last `DECIDED` before D that was not corrected at the time of D;
2. was not corrected at the time of D;
3. has a reason, and is not older than a HOLD that "Cek lagi" replaced before D.

One query reads the checks of all lots of the PO. The PO detail and the photo link use the same function, so a photo opens only when its line shows.

A `RECHECK` stays out of `activeDecisions`: it gives no sample, no recommendation, and no state. The stored plan has its own `lot_qty`, so the
database takes the smaller quantity without a change.

A "Cek ulang" that leaves nothing to check is refused (AC43). A count at or below the carried issue is refused (AC44).

No data migration. A HOLD from before this change has no order, so it stays a plain HOLD (BR17).
