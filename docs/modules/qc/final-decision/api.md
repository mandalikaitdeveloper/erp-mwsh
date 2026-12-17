# QC final decision (S4) — API

Status: implemented. Errors and envelopes: as [lot-inspection api](../lot-inspection/api.md).

| Method and path | Permission | Change | Consumer |
|---|---|---|---|
| `POST /qc/incoming/:slug/counts` | `qc:incoming:count` + PO category `read`, `receive` | `count_items[].outcome`; `opened_box_reason` goes away. A Release with the quantity of the open HOLD also needs `qc:incoming:release` (BR36) | Cek Kuantitas |
| `POST /qc/incoming/:slug/decisions` | `qc:incoming:decide` + PO category `read` | `result` is `RECHECK`, `HOLD`, `RELEASED`, or `REJECT_LOT`; `total_reject_qty`; no GOOD, REJECT, defect source, or samples. `REJECT_LOT`, and `RELEASED` on a held lot without a new sample, also need `qc:incoming:release` (BR36) | Cek Kualitas |
| `POST /qc/incoming/:slug/final-decisions` | `qc:incoming:release` (BR36) + PO category `read`; with samples also `qc:issue:write` | new | Keputusan Akhir |
| `POST /qc/penyerahan/:slug/receive` | `qc:penyerahan:receive` + access to the destination warehouse (BR39) | new: `expected_version`, `idempotency_key`, `items[].item_slug`, `items[].received_qty`, `reason` | Terima |
| `POST /qc/penyerahan`, `POST /qc/penyerahan/:slug/reverse` | as before | the document starts as `SENT`; a reversal of `SENT` gives `CANCELLED` (BR37, BR40) | Serahkan, Batalkan Penyerahan |
| `GET /qc/penyerahan`, `/:slug` | `qc:penyerahan:read` + PO category `read`, or the keys of a receiver | status `SENT`, `REJECTED`, `CANCELLED`; `received_by`, `received_at`, `difference_reason`, `items[].received_qty`; the detail has `can_receive` | Penyerahan |
| `GET /qc/penyerahan/lots` | as before | `sent_qty` | Penyerahan |
| `POST /qc/attachment/COUNT/:countSlug` and its list, download, and delete | `qc:incoming:count` + PO category `read`, `receive` to write; `qc:incoming:read` + PO category `read` to read | new owner type | Unggah BA |
| `POST /qc/incoming/:slug/receive` | `qc:incoming:receive` + PO category `receive` | `items[].packing_lines`; the part `packing_list_files`; `sj_number`, `sj_date`, and `sj_files` are optional only when the incoming has them (BR24); the `payload` part is at most 128 KiB | Terima Fisik |
| `GET /qc/incoming/:slug` | `qc:incoming:read` + PO category `read` | `counts[].outcome`, `ba_number`, `ba_files`, and `lots[].packing_lines`. The client gets the step of a lot from `lotSteps` and `rechecksLeft` of `@erp/shared` | Incoming detail |

## Boxes of the Packing List

`items[].packing_lines` has 1 to 20 lines of `{ "box_content_qty": 200, "box_count": 10 }`. Their total must equal `received_qty`; a
difference answers 422 at `items.<i>.packing_lines` (AB9). The field is optional for an old client. The web app always sends it.

## Packing List at Terima Fisik

- Parts `packing_list_files` and `sj_files`: together at most 5 new files, at most 50 MB per file and 100 MB per request.
- After the request, the incoming has at least one active `PACKING_LIST` file. Otherwise the answer is 400 `QC_PACKING_LIST_REQUIRED`
  at `["packing_list_files"]` (BR24, AC33). The check runs under the incoming row lock, and no file stays in storage.
- An omitted `sj_number` or `sj_date` keeps the stored value. Without a number, a date, or an active
  `SURAT_JALAN` file after the request, the answer is 400 `QC_SJ_REQUIRED` at `["sj_number"]`, `["sj_date"]`, or `["sj_files"]` (AC32).
  A receive date before the SJ date is refused.
- The title of a new file holds the SJ number.

## Opened boxes

- `opened_box_count` is required. It must equal ⌈√N⌉ + 1 (at most N), or the boxes of `findings` when they are more. Another number
  answers 422 at `count_items.<i>.opened_box_count` (AB10).
- `opened_box_reason` in a request answers 422, because the item is strict. The response keeps the field for older counts.
- The web app computes the number with `openedBoxes` of `@erp/shared`.

## Count after a Hold

`release_reason` is required when a `RELEASED` count has the counted quantity of the open Hold (BR35). Without it the answer is 422 at
`count_items.<i>.release_reason`. The response gives it as `reason` of the count.

## Quality check item

The server knows which check this is. Lines of a first check are the cacat sampel, and lines after a Hold are the cacat sortir.
A held lot has a live plan with its `plan_key`. An item with that `sampling_plan_key` is a new check, which replaces the Hold (BR34).
An item without it follows the Hold: `RELEASED` with `deviation_reason` (BR35), or `REJECT_LOT`. `RECHECK` and `HOLD` without it answer 400.
`REJECT_LOT` sends no lines. It stores a `DECIDED` decision with the whole undecided quantity as REJECT (BR13).
A lot that has GOOD already, or that lost goods to a Goods Issue, answers 422 at `result`.

## Final decision request

```json
{
  "expected_version": 5,
  "idempotency_key": "uuid",
  "lot_slug": "qcl-…",
  "expected_lot_version": 4,
  "samples": [{ "purpose": "SAMPLING", "recipient_name": "Rina", "purpose_detail": "Retain sample", "qty": 5 }],
  "destination_warehouse_slug": "gudang-rm",
  "notes": "optional"
}
```

`purpose` is `SAMPLING` (QC), `PRODEV`, or `OTHER`. The object is strict: a total answers 422 (AB1).

`destination_warehouse_slug` is optional. Without it the goods go to the stored destination of the lot (BR26). A refused warehouse
answers 422 at `destination_warehouse_slug`: `WAREHOUSE_STOCK_ROLE_INVALID`, or `QC_DESTINATION_NOT_ALLOWED` for an FG warehouse
without an active paired FG (AB6). The choices come from `GET /qc/incoming/destination-warehouses`, which takes
`qc:incoming:receive` or `qc:incoming:decide`.

## New error codes

| Code | Status | When |
|---|---|---|
| `QC_RECHECK_LIMIT` | 409 | a fourth Cek ulang (BR5, BR12) |
| `QC_RECEIVER_INVALID` | 409 | the sender, or the person who released a lot, receives the goods (AB13) |
| `QC_STATE_INVALID` | 400 | a receipt or a reversal of a document that no longer waits; a final decision or a `REJECT_LOT` before the count, a final decision without a quality Release (AB3), or a Goods Issue of undecided goods of a lot that waits for the final decision (AB8) |

`QC_HOLD_REQUIRED` goes away with S2 BR39, and `QC_HOLD_BA_REQUIRED` with S2 BR53.
