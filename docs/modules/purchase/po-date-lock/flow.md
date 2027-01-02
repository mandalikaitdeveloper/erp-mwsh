# PO date lock — Flows

Status: implemented ([plan](../../../plans/2027-01-01-po-date-lock.md))

## Status lifecycle

No status changes. The PO date is writable only in one transition-free action:

| Status | Who writes `po_date` | How |
|---|---|---|
| (insert) `DRAFT` | the server | the Asia/Jakarta day of the insert time (BR1); a split, move, or supplier-change draft copies the origin (BR8) |
| `DRAFT`, `PENDING_APPROVAL` | nobody | locked (BR2) |
| `ORDERED` without receipt and QC incoming | buyer with `amend` | `Ubah PO`, with a reason and a history row (BR3, po-number-edit BR6, BR12) |
| other statuses | nobody | unchanged |

## Main flow

1. A buyer saves a new draft, or an approver approves a Recommendation unit.
2. The service reads one clock value `now` for the write. It sets `created_at = now` and `po_date` = the Asia/Jakarta calendar
   day of `now`, stored as UTC midnight of that day (the `DATE` column convention of `po-date-rule.ts`). One clock value keeps the
   two fields on the same day at midnight (AC3).
3. A later draft save writes every draft field except `po_date` (BR2).
4. Submit and approve check the existing rules without the WO month rule (BR4). The PO number takes its date part from
   `po_date` (po-number-format BR3, BR4).
5. After `ORDERED`, `Ubah PO` may change `po_date` up to the last day of the current business month (BR3, BR5).

## Jobs and cross-module calls

- `forecast` Recommendation approval → `purchase/po` draft core (`recommendation-approval.write.shared.ts` → `po.service.ts`
  prepare and write steps). The caller stops computing a WO month PO date; the draft core sets it (BR1). The one-active-PO
  check stays skipped for Recommendation lines (BR26).
- No queue, no sheet sync, no integration API change.

## Replaced rules

| Old rule | Now |
|---|---|
| po-number-edit BR2 (PO date in the WO month) | removed (BR4) |
| po-number-edit BR4 (Add To PO date from the WO month) | replaced by BR1 |
| po-number-edit BR3 (not after the current month) | kept for `Ubah PO` only (BR5); a draft date is always today |
| recommendation-approval flow.md → Draft PO fields `po_date` (ASSUMPTION A6) | replaced by BR1 |
