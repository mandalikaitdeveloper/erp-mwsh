# Gudang QC, Penyerahan, and QC documents (S3) — Data

After the contract lock, the source of truth is `apps/api/prisma/schema.prisma` and the migrations of this change.
Status of every item in this file: implemented ([plan](../../../plans/2026-12-16-qc-lot-quality-release.md)).

## Model

```mermaid
erDiagram
  qc_incomings ||--o{ qc_lots : "holds"
  qc_lots ||--o{ qc_handover_items : "handed over by"
  qc_handovers ||--|{ qc_handover_items : "lines"
  warehouses ||--o{ qc_handovers : "source and destination"
  finish_goods |o--o{ qc_handover_items : "paired FG that was posted"
  qc_handovers ||--o{ qc_audit_events : "history"
```

| Model | Change | Holds | Rule |
|---|---|---|---|
| `QCLot` | new column `stock_place` | Where the undecided, GOOD, and REJECT stock of the lot is: Gudang QC, or its destination | BR1–BR3, BR5 |
| `QCLot` | `handed_over_qty` in use again | The quantity of its `Penyerahan` without the reversed ones | BR12 |
| `QCHandover`, `QCHandoverItem` | in use again; the receipt adds two columns ([final-decision](../final-decision/data.md)) | One `Penyerahan` and its lines | BR15–BR19 |

The approvals and the revision of the old handover stay unused. `allocated_good_qty` reserves a `Penyerahan` that waits for its warehouse.

## Enums

| Enum | Values | Change |
|---|---|---|
| `QCLotStockPlace` | `QC_WAREHOUSE`, `DESTINATION` | new |
| `QCAuditEventType` | adds `LOT_PLACE_DECIDED` | new value: the release step moved the lot, or the lot stays in the direct flow, with the reason |
| `QCHandoverStatus` | in use: `SENT`, `RECEIVED`, `REJECTED`, `CANCELLED`, `REVERSED` | new value `SENT`. The labels are in final-decision ui.md |

`QCIncomingCoverageRule` does not change. New incomings stay `DIRECT`, so the PO Open quantity falls at `Terima Fisik` (BR2). From this change on,
each stock posting reads its warehouse from `stock_place` of the lot. The rule names the PO coverage, and the condition of a Goods Issue: GOOD for a `DIRECT` lot
(BR12), and HOLD or GOOD for an older lot, as today.

## Normalization

| Value | Stored or derived | Reason |
|---|---|---|
| Dapat diserahkan | `good_qty` of the lot. Issues, loans, and `Penyerahan` already lower it | One balance per lot, with the present CHECK `qc_lots_balance_check` |
| Sudah diserahkan | stored on the lot, also derivable from the lines | The balance CHECK needs it |
| Warehouse of a lot | stored at `Terima Fisik`, as today | BR16 |
| Paired FG of a line | stored at the posting | A reversal must give back the same FG after the pair changed |
| Number of labels, contents of the prints | derived at the print | Not a record |

## Invariants

| ID | Invariant | Database constraint | Old rows |
|---|---|---|---|
| I1 | A line has a quantity above 0, and a lot is once in a document | Present CHECK and unique key | keep |
| I2 | Source and destination differ, and the source is the QC warehouse of the lot | Present CHECK and composite foreign keys | keep |
| I3 | A posted document has who handed over, when, and its posting. Nobody confirms the receipt in the system | Changed CHECK `qc_handovers_receive_check`: it no longer requires `received_by_id` | valid |
| I4 | A document is reversed at most once, with a reason | Present CHECK on the reversal fields, unique posting group | keep |
| I5 | The handed over quantity never makes the GOOD of a lot negative | Present CHECK `qc_lots_balance_check` and the CHECKs on the lot quantities | keep |
| I6 | A lot of the direct flow has no `Penyerahan` (BR5) | New CHECK on `qc_lots`: `DESTINATION` needs a handed over quantity of 0 | valid after the fill of the migration |

Checked by the writer, under the lot row lock: the status RELEASE (BR14), one warehouse per document (BR15), and no correction with an active document (BR20).

## Stock per step

Lot of 1.000 for an RM warehouse, with REJECT 3, samples 15, and a `Penyerahan` of 982:

| Step | Gudang QC HOLD | Gudang QC GOOD | Gudang QC REJECT | RM warehouse GOOD | PO Open |
|---|---|---|---|---|---|
| Before | 0 | 0 | 0 | 0 | 1.000 |
| `Terima Fisik` 1.000 | 1.000 | 0 | 0 | 0 | 0 |
| Count 1.000 | 1.000 | 0 | 0 | 0 | 0 |
| Decision GOOD 997, REJECT 3 | 0 | 997 | 3 | 0 | 0 |
| Samples 15 | 0 | 982 | 3 | 0 | 0 |
| `Penyerahan` 982 | 0 | 0 | 3 | 982 | 0 |

For an FG warehouse, the last step posts the paired FG there. Gudang QC always holds the RM.

## Reads

| Read | Change | Rule |
|---|---|---|
| "Di QC" per RM (`loadQcRmStock`) | The newest row up to the read month per RM, QC warehouse, and condition. Today: the exact month only | BR21 |
| Kertas Tester in QC (`loadQcFgLotStock`) | The same newest row. It subtracts only the lots for an RM warehouse whose stock is in Gudang QC (`stock_place`). An old direct lot is not in that balance, so it must not lower it (AC27). The kind comes from the Incoming item, because a new incoming has none (`incoming.service.ts:444`) | BR4, handover-to-fg BR11 |
| Forecast Open PO | none: it subtracts the not counted quantity for `COUNT` incomings only (`purchase.coverage.shared.ts:39`) | BR2 |
| Operational RM stock | none: it leaves QC warehouses out | BR4 |
| Lot list | one query for the page, with the newest decision of each lot for the order, and one for its count. A waiting lot also reads its newest count or check, so the partial index on `quality_status` no longer covers the whole list | BR13, D09 |

The document list leaves out drafts and cancelled documents of the old handover. It also leaves out a document whose only lot has a PO category that the
user cannot read.

Known limit, unchanged from handover-to-fg BR11: a Kertas Tester lot for an RM warehouse is a setup mistake. The read subtracts its present quantity, also for a
past month. After its `Penyerahan`, a past month counts it as FG. Without such a lot, a past month does not change.

Known limit: the RM stock list shows the rows of one month for every warehouse (`apps/api/src/modules/application/inventory/rm/stock/stock.service.ts:263`). Gudang QC
has no stock opname, so a waiting lot leaves that list in a month without a posting. Its lot, "Di QC", and the `Penyerahan` list stay correct.

## Delete strategy (D11)

A `Penyerahan` is never deleted or changed. A reversal is the only change. Foreign keys use RESTRICT.

## Migrations

All are data-preserving. Two of them also hold the quality slice of lot-inspection ([data.md](../lot-inspection/data.md#migrations)):

1. `<timestamp>_qc_lot_quality_enum_values`: the audit event value.
2. `<timestamp>_qc_lot_quality`: the enum, and `stock_place` as an optional column. It fills `DESTINATION` for the received lots of `DIRECT` incomings, and `QC_WAREHOUSE`
   for all others. It also changes the CHECK of I3, and adds the CHECK of I6 and the index of the lot list.
3. `<timestamp>_qc_lot_stock_place_required`: fills the lots that a developer database got between the two, then makes the column required, without a
   default. Each writer must name the place.

The second step is optional only while the quantity slice is built at the same time: its code creates lots without a place. Until the third one, an empty
place means what `coverage_rule` says today. Production runs all three in one release, with the API stopped ([flow.md](flow.md#deploy)).

The move of unchecked lots (BR5) is not in the migration. It posts stock through the ledger, so it is a separate step
([flow.md](flow.md#release-step)).

Test data: both QC-wide resets already delete `qc_handover_items` and `qc_handovers` before the lots (`apps/api/src/test/setup.ts:33-34`).

## Reference check

`origin/staging` has `qc_penyerahan` and `qc_penyerahan_lines` for items. This change uses the older tables, so both schemas can exist in one database. The back-merge
keeps one module and moves or drops the rows of the other (README W3).
