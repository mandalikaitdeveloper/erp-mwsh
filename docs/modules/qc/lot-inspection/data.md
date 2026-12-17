# QC lot inspection (S2) — Data

After the contract lock, the source of truth is `apps/api/prisma/schema.prisma` and the migrations of this
change. The CHECK constraints and triggers live only in the migration SQL (L261).

Status: implemented ([quantity](../../../plans/2026-12-16-qc-lot-quantity.md), [quality](../../../plans/2026-12-16-qc-lot-quality-release.md)).

## Model

```mermaid
erDiagram
  qc_lots ||--o{ qc_counts : "counted by"
  qc_counts ||--o{ qc_count_box_lines : "baris isi"
  qc_count_box_lines ||--o{ qc_count_box_findings : "baris temuan or weight"
  qc_lots ||--o{ qc_decisions : "decided or held by"
  qc_decisions ||--o{ qc_decision_defects : "baris cacat"
  qc_decision_defects ||--|{ qc_decision_defect_photos : "photos"
  qc_decisions |o--o{ qc_decisions : "later decision reads the cacat sampel of"
  qc_decisions |o--o{ qc_attachments : "signed BA of a HOLD"
  qc_decisions |o--o{ qc_issues : "Permintaan Sampel"
  qc_counts |o--o{ notifications : "count difference"
  purchase_order_payments |o--o{ notifications : "payment"
```

## Models

| Model | Change | Holds | Rule |
|---|---|---|---|
| `QCCount` | new columns | Opened boxes, the minimum at that moment, the reason for fewer boxes. All three are empty on a count from before the release | BR2, BR9, BR10, BR43 |
| `QCCountBoxLine` | new | One baris isi: position, Isi per box, Jumlah box fisik, contents of its box sisa (empty without one) | BR1, BR5, BR13 |
| `QCCountBoxFinding` | new | One baris temuan: number of boxes and contents. In a `KG` lot it is one weighed box, with its T and the mark "box sisa" | BR3, BR16–BR19 |
| `QCDecision` | new columns | Jumlah cacat, the recommendation, the typed reason against it, and the link from a later decision to the decision with the cacat sampel. Also its result (decided or HOLD). A HOLD also stores its held quantity and the number of its BA HOLD | BR36, BR37, BR39–BR41, BR44, BR49, BR51 |
| `QCLot` | new column | `quality_status`: HOLD, RELEASE, REJECT, or empty ([lot-release BR6](../lot-release/README.md#stock-in-gudang-qc)). It is empty again when the whole GOOD of a RELEASE lot comes back as undecided | BR50 |
| `QCAttachment` | changed | A third owner: the decision of a HOLD. The new document type names the signed BA | BR52, BR53 |
| `QCIssue` | new column | An optional link to the decision that made it | BR54, BR55 |
| `QCDecisionDefect` | new | One baris cacat: position, source, number, reason | BR45, BR47 |
| `QCDecisionDefectPhoto` | new | One photo: position, object key, original name, type, size, SHA-256 | BR45 |
| `Notification` | changed | `payment_id` becomes optional. A new optional link names the count | BR34 |

No column changes on the shipment, the PO item, or the quantity correction. The typed reason of BR24 stays
in `purchase_receipt_quantity_corrections.over_receipt_reason`, and the count reads it through its relation.

## Enums

| Enum | Values | Change |
|---|---|---|
| `QCDefectSource` | `SAMPLE`, `SORTING` | new |
| `QCDecisionRecommendation` | `ACCEPT`, `HOLD` | new |
| `QCDecisionResult` | `DECIDED`, `HOLD` | new. Every present decision is `DECIDED` |
| `QCLotQualityStatus` | `HOLD`, `RELEASE`, `REJECT` | new |
| `QCAttachmentOwnerType`, `QCAttachmentDocumentType` | add `DECISION`, `BERITA_ACARA` | new values |
| `QCIssuePurpose` | adds `PRODEV` | new value. A sample for QC uses `SAMPLING` |
| `NotificationType` | adds `QC_COUNT_DIFFERENCE` | new value |

## Normalization

| Value | Stored or derived | Reason |
|---|---|---|
| Counted quantity, reference, difference | stored on the count, as today | The stock posting and the coverage use them |
| Normal boxes, N, the automatic note, the average weight, the warnings | derived from the stored lines by the shared calculation | The lines never change, so the result never changes |
| T of a weighed box, minimum of opened boxes | stored | A later change of the table or the procedure must not change an old count |
| Jumlah cacat | stored, also derivable from the cacat sampel | The value 0 says that QC ticked "Tidak ada cacat". Empty says that the decision has no own sample |
| Recommendation | stored | BR41: a later change of the standard must not change it |
| HOLD of a lot | stored as `quality_status` by each decision and each correction, under the lot lock | The `Penyerahan` list filters and pages by it. The CHECK of I13 ties it to the quantities |
| Held quantity | stored on the HOLD | The BA is a signed document. A later count must not change its quantity, also after a correction of the HOLD. A lot without a sampling plan has no other stored quantity |
| Remaining GOOD and REJECT limits, flags, shippable quantity | derived at the read | They change with each later document |

## Invariants

| ID | Invariant | Database constraint | Old rows |
|---|---|---|---|
| I1 | A new count has the opened boxes and the minimum. Fewer than the minimum needs a reason (BR10). Since 2026-12-17 the API accepts only the number of the formula (final-decision BR1) | New CHECK on `qc_counts`: the three columns are all empty, or both numbers are set and 0 or more, and the reason is set when the first number is below the second | All three empty |
| I2 | A difference of a new count needs no typed reason (BR12) | The present CHECK on `matches_sj` and `reason` (migration `20261123100000_qc_counts_reason_check_relax`) also accepts a count with opened boxes | Keep the present rule |
| I3 | Isi per box is above 0. Jumlah box fisik is 0 or more. The box sisa holds more than 0 and less than Isi per box, and needs at least one box | CHECK on `qc_count_box_lines`, unique (count, position) | none |
| I4 | A baris temuan has 1 or more boxes and 0 or more contents. A weighed row has one box and a T above 0. Only a weighed row can be the box sisa, at most once per baris isi | CHECK on `qc_count_box_findings`, unique (baris isi, position), partial unique index for the box sisa | none |
| I5 | A decision has its own Jumlah cacat or a link to another decision, not both. A recommendation needs an own Jumlah cacat | CHECK on `qc_decisions` | Both empty |
| I6 | The linked decision belongs to the same lot (BR44) | Composite foreign key on the present unique key (`id`, `lot_id`) | Empty |
| I7 | A REJECT of a new decision needs no text in `reason` (BR38) | The present CHECK `reject_qty = 0 OR reason IS NOT NULL` also accepts a decision with a Jumlah cacat or a link | Keep the present rule |
| I8 | A baris cacat has a number above 0 and a reason that is not blank (BR45) | CHECK on `qc_decision_defects`, unique (decision, position) | none |
| I9 | A photo is JPEG, PNG, or WebP, from 1 byte to 10 MiB | CHECK on `qc_decision_defect_photos`, unique (baris cacat, position) | none |
| I10 | Count lines, findings, baris cacat, and photos never change (BR13, BR41, S13) | One trigger function refuses UPDATE and DELETE on the four new tables, as `qc_decision_sampling_plans_frozen_guard` does | none |
| I12 | A HOLD has no GOOD or REJECT, a held quantity above 0, and a BA number. A decided result has GOOD or REJECT above 0, no held quantity, and no BA number. A HOLD without the recommendation HOLD has a typed reason (BR39, BR49, BR51) | Changed CHECK `qc_decisions_quantity_check`, new CHECK for the reason, unique BA number | `DECIDED`, no BA number, no held quantity |
| I13 | HOLD needs an undecided quantity. REJECT needs that the whole counted quantity is REJECT. RELEASE needs a quantity that is neither undecided nor REJECT | CHECK on `qc_lots` | Filled by the migration from the active decisions |
| I14 | A BA file belongs to a decision, and a decision has no other file type | Changed CHECKs `qc_attachments_owner_check` and `qc_attachments_document_type_owner_check` | unchanged |
| I11 | A notification has exactly the source of its type: a payment or a count | CHECK on `notifications`. Unique (account, count) stops a second row for one count | `PO_PAYMENT_RECORDED` with its payment |

Invariants without a database constraint. Each one is checked by the only writer, under the lot row lock:

- The sum of the lines equals the counted quantity (BR6). The finding boxes fit the physical boxes (BR8).
- A new count has one or more baris isi. A new baris cacat has one or more photos. The rows are written in the same
  transaction as their parent and never change after it.
- A BA file belongs to a HOLD, with at most 5 active files. After a later decision of the lot, it cannot be deleted (BR52, BR53). An
  upload, a delete, and a decision all lock the lot. The version of the lot is also the version of these files.
- The samples of a decision are at most its GOOD (BR55). They are written in the transaction of the decision.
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
| Against "HOLD" (BR40) | Total GOOD > 0 |
| Open HOLD | The newest active decision of the lot is a HOLD. Any later active decision ends it (BR53, AC67) |
| Quality status | Open HOLD: `HOLD`. Else the whole counted quantity is REJECT: `REJECT`. Else GOOD was decided: `RELEASE`. Else empty |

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
| BA files | As QC attachments today: a delete keeps the row with its reason. Refused after a later decision of the lot (BR53) |
| Goods Issues of the samples | Never deleted. The existing reversal gives the quantity back |
| Photo objects in the storage | Never deleted after the save. A refused save deletes its new objects ([flow.md](flow.md#save-a-decision)) |
| Notifications | As today: a row goes away only with its account |

A reused photo (after a decision correction) is a new row with the same object key. The object is shared, because no
path deletes it.

## Migrations

All are data-preserving. The only update fills `quality_status` of the lots that have an active decision. Production runs only `migrate deploy`.
Each slice has one migration for the new enum values, alone, and one for the rest. PostgreSQL cannot use a new enum value in the transaction that
adds it.

| Slice | Migration | Content |
|---|---|---|
| Quantity | `<timestamp>_qc_count_notification_type` | `QC_COUNT_DIFFERENCE` |
| Quantity | `<timestamp>_qc_lot_count` | The count columns, the two count tables, I1–I4, I11, the count link of a notification, and the trigger function of I10 |
| Quality | `<timestamp>_qc_lot_quality_enum_values` | The other new values of existing enums, also the one of lot-release |
| Quality | `<timestamp>_qc_lot_quality` | The new enums, the decision columns, the two defect tables, I5–I9, I12–I14, and I10 for these tables. It also holds the columns of [lot-release](../lot-release/data.md#migrations) |

The old API can run during the quantity migrations: they only add or relax. The API is stopped during the quality migrations
([flow.md](flow.md#deploy)), because the old code does not write `quality_status`.

Indexes: each foreign key of the four tables is the first column of its unique key. `qc_decisions` and `notifications`
get an index on their new link.

Test data (L144, L290): the trigger of I10 refuses a row delete, and the four tables restrict their count or decision. So the two QC-wide resets
(`apps/api/src/test/setup.ts`, `cleanupQcRows` in `apps/api/src/test/qc/qc.fixture.ts`) truncate them before they delete counts and decisions, as they do for
the sampling tables today. A fixture that owns single POs (`apps/api/src/test/purchase/tracking/tracking.fixture.ts`) never truncates: it removes only the
notifications of its own counts. A test that stores lines or defects there runs `cleanupQcRows` first.
