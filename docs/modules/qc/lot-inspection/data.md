# QC lot inspection (S2) — Data

After the contract lock, the source of truth is `apps/api/prisma/schema.prisma` and the migrations of this
change. The CHECK constraints and triggers live only in the migration SQL (L261).

Status of every item in this file: planned (no plan yet).

> Pending (2026-12-16): HOLD, the BA, and the samples (BR39, BR49–BR57) have no table here yet. `REJECT_LOT` becomes `HOLD`.
> Their design follows after the new `Ready` ([README](README.md#ready)).

## Model

```mermaid
erDiagram
  qc_lots ||--o{ qc_counts : "counted by"
  qc_counts ||--o{ qc_count_box_lines : "baris isi"
  qc_count_box_lines ||--o{ qc_count_box_findings : "baris temuan or weight"
  qc_lots ||--o{ qc_decisions : "decided by"
  qc_decisions ||--o{ qc_decision_defects : "baris cacat"
  qc_decision_defects ||--|{ qc_decision_defect_photos : "photos"
  qc_decisions |o--o{ qc_decisions : "later decision reads the cacat sampel of"
  qc_counts |o--o{ notifications : "count difference"
  purchase_order_payments |o--o{ notifications : "payment"
```

## Models

| Model | Change | Holds | Rule |
|---|---|---|---|
| `QCCount` | new columns | Opened boxes, the minimum at that moment, the reason for fewer boxes. All three are empty on a count from before the release | BR2, BR9, BR10, BR43 |
| `QCCountBoxLine` | new | One baris isi: position, Isi per box, Jumlah box fisik, contents of its box sisa (empty without one) | BR1, BR5, BR13 |
| `QCCountBoxFinding` | new | One baris temuan: number of boxes and contents. In a `KG` lot it is one weighed box, with its T and the mark "box sisa" | BR3, BR16–BR19 |
| `QCDecision` | new columns | Jumlah cacat, the recommendation, the typed reason against it, and the link from a later decision to the decision with the cacat sampel | BR36, BR37, BR40, BR41, BR44 |
| `QCDecisionDefect` | new | One baris cacat: position, source, number, reason | BR45, BR47 |
| `QCDecisionDefectPhoto` | new | One photo: position, object key, original name, type, size, SHA-256 | BR45 |
| `Notification` | changed | `payment_id` becomes optional. A new optional link names the count | BR34 |

No column changes on the lot, the shipment, the PO item, or the quantity correction. The typed reason of BR24 stays
in `purchase_receipt_quantity_corrections.over_receipt_reason`, and the count reads it through its relation.

## Enums

| Enum | Values | Change |
|---|---|---|
| `QCDefectSource` | `SAMPLE`, `SORTING` | new |
| `QCDecisionRecommendation` | `ACCEPT`, `REJECT_LOT` | new |
| `NotificationType` | adds `QC_COUNT_DIFFERENCE` | new value |

## Normalization

| Value | Stored or derived | Reason |
|---|---|---|
| Counted quantity, reference, difference | stored on the count, as today | The stock posting and the coverage use them |
| Normal boxes, N, the automatic note, the average weight, the warnings | derived from the stored lines by the shared calculation | The lines never change, so the result never changes |
| T of a weighed box, minimum of opened boxes | stored | A later change of the table or the procedure must not change an old count |
| Jumlah cacat | stored, also derivable from the cacat sampel | The value 0 says that QC ticked "Tidak ada cacat". Empty says that the decision has no own sample |
| Recommendation | stored | BR41: a later change of the standard must not change it |
| Remaining GOOD and REJECT limits, flags, shippable quantity | derived at the read | They change with each later document |

## Invariants

| ID | Invariant | Database constraint | Old rows |
|---|---|---|---|
| I1 | A new count has the opened boxes and the minimum. Fewer than the minimum needs a reason (BR10) | New CHECK on `qc_counts`: the three columns are all empty, or both numbers are set and 0 or more, and the reason is set when the first number is below the second | All three empty |
| I2 | A difference of a new count needs no typed reason (BR12) | The present CHECK on `matches_sj` and `reason` (migration `20261123100000_qc_counts_reason_check_relax`) also accepts a count with opened boxes | Keep the present rule |
| I3 | Isi per box is above 0. Jumlah box fisik is 0 or more. The box sisa holds more than 0 and less than Isi per box, and needs at least one box | CHECK on `qc_count_box_lines`, unique (count, position) | none |
| I4 | A baris temuan has 1 or more boxes and 0 or more contents. A weighed row has one box and a T above 0. Only a weighed row can be the box sisa, at most once per baris isi | CHECK on `qc_count_box_findings`, unique (baris isi, position), partial unique index for the box sisa | none |
| I5 | A decision has its own Jumlah cacat or a link to another decision, not both. A recommendation needs an own Jumlah cacat | CHECK on `qc_decisions` | Both empty |
| I6 | The linked decision belongs to the same lot (BR44) | Composite foreign key on the present unique key (`id`, `lot_id`) | Empty |
| I7 | A REJECT of a new decision needs no text in `reason` (BR38) | The present CHECK `reject_qty = 0 OR reason IS NOT NULL` also accepts a decision with a Jumlah cacat or a link | Keep the present rule |
| I8 | A baris cacat has a number above 0 and a reason that is not blank (BR45) | CHECK on `qc_decision_defects`, unique (decision, position) | none |
| I9 | A photo is JPEG, PNG, or WebP, from 1 byte to 10 MiB | CHECK on `qc_decision_defect_photos`, unique (baris cacat, position) | none |
| I10 | Count lines, findings, baris cacat, and photos never change (BR13, BR41, S13) | One trigger function refuses UPDATE and DELETE on the four new tables, as `qc_decision_sampling_plans_frozen_guard` does | none |
| I11 | A notification has exactly the source of its type: a payment or a count | CHECK on `notifications`. Unique (account, count) stops a second row for one count | `PO_PAYMENT_RECORDED` with its payment |

Invariants without a database constraint. Each one is checked by the only writer, under the lot row lock:

- The sum of the lines equals the counted quantity (BR6). The finding boxes fit the physical boxes (BR8).
- A new count has one or more baris isi. A new baris cacat has one or more photos. The rows are written in the same
  transaction as their parent and never change after it.
- A lot has at most one active decision with its own Jumlah cacat (BR44). A correction lives in another table, so
  no unique index can see it.

## Calculation rules

The count and the recommendation are pure functions in `packages/shared/src/qc/incoming/`. The form, the API, and the
reads call the same functions. They calculate with exact decimals, never with floats (D07).

| Result | Rule |
|---|---|
| Contents of the box sisa | Remainder of Jumlah diterima ÷ Isi per box. The client sends only yes or no |
| Normal boxes of a baris isi | Boxes − finding boxes − one box sisa when it exists. The weighed row with the mark "box sisa" is that box sisa, so it does not count as a finding box. Below 0 is refused (BR4, BR8, AC57) |
| Counted quantity | Σ normal boxes × contents + box sisa + Σ finding boxes × contents (BR6). A weighed box sisa counts with the result of "Weighed box", not with its computed contents |
| Reference of a weighed box | Isi per box, or the contents of the box sisa when QC marks the box as box sisa (A11) |
| Weighed box | Difference within T: the reference counts. Otherwise the measured weight counts (BR18, BR19) |
| Average warning | Average of the weights of the normal boxes of a baris isi below Isi per box. A marked box sisa is left out (BR21) |
| Note, one baris isi | "n box kurang" or "n box lebih" against the full boxes that Jumlah diterima needs. Then "box sisa tidak ada", then each finding, each with its effect |
| Note, two or more baris isi | One effect for all boxes together: the sum of the lines without findings − Jumlah diterima. Then each finding |
| PO remainder for a surplus (BR24) | `max(net ordered − received − settled missing of the old flow − waiting Incoming − received but not counted + own Selisih, 0)`. "Own Selisih" removes the result of the lot's present count |
| Sum of the baris cacat of a lot | All lines of its active decisions. The REJECT of an active decision from before the release counts as covered |
| REJECT limit (BR47) | Total REJECT of the lot ≤ sum of the baris cacat. Exception: after the save, the active decisions together reject the whole lot (AC56) |
| Start values of a decision (BR38) | REJECT = sum of the baris cacat − REJECT of the active decisions, from 0 up to the undecided quantity. GOOD = undecided quantity − REJECT (AC49) |
| Against "Terima" (BR40) | Total GOOD > lot quantity − sum of the baris cacat, or the whole lot is rejected |
| Against "Tolak seluruh lot" (BR40) | Total GOOD > 0 |

## Purchasing quantities

`loadCoverage` (`purchase/internal/purchase.coverage.shared.ts`) gets one new value per PO item: `count_surplus_qty`.
It is the sum of max(counted − Jumlah diterima, 0) over the counted lots without a receive correction.

| Value | Rule | Readers |
|---|---|---|
| Arrival room (unchanged) | `max(Open − waiting Incoming − received but not counted, 0)` | remainder cancel (`po.service.ts:1716`) |
| Shipment room (new) | Open = 0: 0. Otherwise `max(Open + count surplus − waiting Incoming − received but not counted, 0)` (BR27) | shipment save, its Incoming (`assertArrivalRoom`), tracking detail, shipment list |
| Shippable quantity | Shipment room − shipments without an Incoming, then the limit of the finished batches, as today | tracking detail, shipment save |
| Shipment Selisih (BR32) | Hasil hitung − Dikirim. Hasil hitung is empty until every active lot of the item is counted (BR33) | PO Delivery detail |
| Surplus flag (BR28, BR29) | Received > net ordered. Above 110%: the strong flag | tracking reads |
| Shortage flag (BR30) | A counted shipment item with a negative Selisih, no surplus flag, and a shippable quantity above 0 before the batch limit | tracking reads |

- Two values have the name Selisih. The count compares with Jumlah diterima (BR6), and it decides the bell. PO Delivery
  compares with Dikirim (BR32), and it decides the shortage flag.
- The batch limit and the batch list "sudah dikirim" read the shipment room, so they need no rule of their own.
- A cancelled PO has no flag (BR31).

## Delete strategy (D11)

| Data | Strategy |
|---|---|
| Count lines, findings, baris cacat, photos | Never deleted or changed. Foreign keys use RESTRICT |
| Photo objects in the storage | Never deleted after the save. A refused save deletes its new objects ([flow.md](flow.md#save-a-decision)) |
| Notifications | As today: a row goes away only with its account |

A reused photo (after a decision correction) is a new row with the same object key. The object is shared, because no
path deletes it.

## Migrations

Both are data-preserving. No row is updated, and production runs only `migrate deploy`.

1. `<timestamp>_notification_count_difference_type`: adds the enum value alone. PostgreSQL cannot use a new enum value in
   the transaction that adds it.
2. `<timestamp>_qc_lot_inspection`: the two new enums, the new columns, the four tables, the changed CHECKs (I1, I2,
   I5, I7, I11), the foreign keys, the indexes, and the trigger of I10.

Between the migration and the restart, the old code still writes counts and decisions. The changed CHECKs accept
its rows.

Indexes: each foreign key of the four tables is the first column of its unique key. `qc_decisions` and `notifications`
get an index on their new link.

Test data (L144, L290): `apps/api/src/test/setup.ts`, `apps/api/src/test/qc/qc.fixture.ts`, and
`apps/api/src/test/purchase/tracking/tracking.fixture.ts` delete counts and decisions. Only the global reset in `setup.ts` truncates the four tables. A
fixture that owns single POs (`tracking.fixture.ts:42-47`) removes only the rows and notifications of its own counts.
