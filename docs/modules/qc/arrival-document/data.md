# QC Incoming — arrival document and forecast Open PO — Data

Source of truth after the contract lock: `apps/api/prisma/schema.prisma` and the migration of this
change. No new table and no new column. The forecast part changes reads only.

## Changed columns

| Table | Column | Today | After | Rule |
|---|---|---|---|---|
| `qc_incomings` | `sj_number` | `VARCHAR(100) NOT NULL` | `VARCHAR(100)` NULL | BR2 |
| `qc_incomings` | `sj_date` | `DATE NOT NULL` | `DATE` NULL | BR2 |

The trigram index on `sj_number` and the index on `sj_date` stay; both accept NULL. The existing
CHECK `received_on IS NULL OR received_on >= sj_date` (migration `20261019090000_qc_incoming`) stays.

## Invariants

| ID | Invariant | Database constraint | Old rows |
|---|---|---|---|
| I1 | An incoming past the receive has an SJ number and an SJ date (BR3). | New CHECK `qc_incomings_sj_after_receipt_check`: `status IN ('AWAITING_RECEIPT', 'CANCELLED') OR (sj_number IS NOT NULL AND sj_date IS NOT NULL)` | Every existing row has both values (NOT NULL today), so the CHECK validates at once. Replaced by final-decision I8 |
| I2 | An arrival with `sj_document_required = true` in `AWAITING_RECEIPT` or `CANCELLED` keeps at least one active `SURAT_JALAN` or `PACKING_LIST` file (BR1, BR5). | Changed deferred constraint trigger `qc_arrival_sj_document_check` | Rows with the flag `false` (before arrival-sj-document) stay outside the trigger until their receive sets the flag (A1, L223) |
| I3 | An arrival with `sj_document_required = true` in any other status keeps at least one active `SURAT_JALAN` file (BR3). | Same trigger, status branch | as I2. Replaced by final-decision I8 |
| I4 | `sj_document_required` never goes from true to false. | Same trigger (unchanged) | – |

### Trigger change (I2, I3)

- The function reads the current `status` and `sj_document_required` of the incoming from the
  table, not from `NEW`. A deferred event runs at commit, after later updates of the same row.
- Required document set: `SURAT_JALAN` or `PACKING_LIST` when the status is `AWAITING_RECEIPT` or
  `CANCELLED`; `SURAT_JALAN` in every other status.
- The incoming update trigger fires on `UPDATE OF sj_document_required, status` with
  `WHEN ((OLD.sj_document_required OR NEW.sj_document_required) AND (OLD.sj_document_required IS DISTINCT FROM NEW.sj_document_required OR (OLD.status = 'AWAITING_RECEIPT' AND NEW.status NOT IN ('AWAITING_RECEIPT', 'CANCELLED'))))`.
  Only the receive and the flag change queue an event; a count or a decision does not.
- The attachment trigger fires when `OLD.document_type IN ('SURAT_JALAN', 'PACKING_LIST')`.
- The insert trigger stays (`WHEN NEW.sj_document_required`).
- The receive sets `sj_document_required = true` on every incoming it receives. A legacy row with
  the flag `false` then needs an SJ file (A1).

## Migration

One migration, `<timestamp>_qc_arrival_document_optional_sj`, data-preserving:

1. `ALTER TABLE qc_incomings ALTER COLUMN sj_number DROP NOT NULL, ALTER COLUMN sj_date DROP NOT NULL`.
2. `ADD CONSTRAINT qc_incomings_sj_after_receipt_check CHECK (...)` of I1.
3. `CREATE OR REPLACE FUNCTION qc_arrival_sj_document_check()` with the status branch.
4. Drop and create `qc_arrival_sj_document_incoming_update` and `qc_arrival_sj_document_attachment`
   with the new `UPDATE OF` lists and `WHEN` clauses.

No row is updated. Prisma marks `sj_number String?` and `sj_date DateTime? @db.Date`. The CHECK
and the trigger live only in the SQL (L261); `test:migration` covers them. Production runs only
`migrate deploy`.

## Forecast reads (no schema change)

| Value | Today | After | Rule |
|---|---|---|---|
| Forecast Open PO per PO item | coverage `open_qty` | `GREATEST(open_qty − uncounted_received_qty, 0)` | BR6 |
| `uncounted_received_qty` per PO item | computed in `loadCoverage` only | one shared SQL fragment in `purchase/internal/purchase.coverage.shared.ts`: `SUM(lot.received_qty)` of lots of `COUNT` incomings with `counted_at IS NULL` and no `RECEIVE` correction; the same expression as `qc_lot_totals` and `arrivalRoomQty` | BR6, receipt flow BR5 |
| Forecast Open PO readers | `fetchOpenPoQuantityMap`, monthly Open PO (`rm-forecast.read.shared.ts:90-125, 800-880`) | all use the forecast Open PO expression | BR6 |
| Discontinue supply | `loadOperationalRmStock` + `fetchOpenPoQuantityMap` | + `loadQcRmStock` for the view month (HOLD + GOOD on `QC_INCOMING` warehouses), loaded in `material.service.ts` and `discontinue.service.ts` (`getLoss`) | BR8 |
| Discontinue material Recommendation | `recommendationOf(total, stock, openPo)` (`discontinue.calc.utils.ts:106`) | takes `inQc`: max(0, need − stock − Di QC − Open PO) | BR8, AC20 |
| Discontinue loss row | `computeLossRow({ stock, openPo, need, unitPrice })` (`discontinue.calc.utils.ts:78-82`) | takes `inQc`: need to buy = max(0, need − stock − Di QC − Open PO); remaining = max(0, stock + Di QC − need); row field `in_qc` | BR8, A3, AC27 |
| Prodev counted quantity (`prodevSupplySql`) | coverage `open_qty` + received | unchanged | A2 |
| Purchase, Tracking, QC coverage (`loadCoverage`, `toItemQuantities`) | coverage `open_qty` | unchanged | BR7 |

Indexes: `qc_lots.po_item_id` and `qc_incoming_corrections.lot_id` serve the fragment as they
serve `loadCoverage` today. The plan measures the RM list read before and after (`EXPLAIN ANALYZE`).

## Delete strategy (D11)

Unchanged. Arrival files are soft deleted with a reason before the receive; after the receive a
delete is refused (arrival-sj-document BR7). The SJ data is not editable after the receive (S13).

## Part B — direct receipt

| Table | Change | Rule |
|---|---|---|
| enum `QCIncomingCoverageRule` | add `DIRECT`: the receipt item counts as PO coverage at the receipt (like `LEGACY`), count deltas adjust it, REJECT follow-ups exist (like `COUNT`). New arrivals default to `DIRECT`; `COUNT` rows keep the old flow (BR20) | BR16, BR17, BR20 |
| `qc_incoming_items` | add `destination_warehouse_id` (FK warehouses, nullable for old rows) and `destination_kind` (`QCDestinationKind`, nullable); CHECK both null or both set | BR12, BR13 |
| `qc_lots.destination_warehouse_id` | set at `Terima Fisik` for a `DIRECT` lot (the item destination after a QC change, BR14) | BR14, BR15 |
| destination kind of a `DIRECT` lot | read from its incoming item (`qc_incoming_items.destination_kind`, a snapshot taken at `Terima Fisik` after a QC change). The old flow keeps reading `qc_incomings.destination_kind`. Every reader branches on the coverage rule: lot quantity validation (`qc.shared.ts:288-300`, FG whole numbers), the receive (`incoming.service.ts:916`), the issue (`issue.service.ts:399`), and the response mapping | BR13, BR15 |
| `qc_lots.hold_qty` | meaning kept for both flows: the quantity that waits for the QC decision. For `DIRECT` it is not a HOLD stock balance; the stock is GOOD at the destination | BR15, BR17 |

Postings per rule (`postStockEntries`, `apps/api/src/lib/stock-ledger.ts:270`; the ledger refuses a negative balance with `STOCK_INSUFFICIENT`, BR19):

| Moment | `COUNT` (old) | `DIRECT` (new) |
|---|---|---|
| Entity of every `DIRECT` posting | RM `lot.rm_id` | RM `lot.rm_id` for an RM destination; FG = the paired FG of `lot.rm_id` (`raw_materials.paired_fg_id`) for an FG destination, at every moment below, 1:1 |
| `Terima Fisik` | +HOLD on the QC warehouse | +GOOD on the destination (entity as above) |
| QC count delta | ±HOLD on the QC warehouse | ±GOOD on the destination |
| Decision | HOLD → GOOD + REJECT on the QC warehouse | GOOD → REJECT on the destination for the rejected part; the good part has no posting |
| Receive correction | −HOLD on the QC warehouse | −GOOD on the destination |
| QC goods issue | GOOD or HOLD of the QC warehouse | GOOD of the destination (A4) |
| `Penyerahan RM` | QC GOOD → destination | not available (`HANDOVER_SOURCE_DIRECT`) |

Coverage: `coverage_receipts` counts `DIRECT` receipt items (only `COUNT` lots are excluded, `purchase.coverage.shared.ts:34-40`); count corrections write `coverageDelta = delta` for `DIRECT` as for `LEGACY`; `uncountedReceiptsCte` keeps `COUNT` only, so the forecast does not subtract a `DIRECT` receipt twice (BR21).

Migration (data-preserving): enum value, two nullable columns with their CHECK and FK, the column default of `coverage_rule` stays `COUNT` (the service sets `DIRECT` for new arrivals, so a rollback of the code keeps old rows valid). No row update.
