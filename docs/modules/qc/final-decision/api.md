# QC final decision (S4) — API

Status: implemented; change 2026-12-19 (supplier batch): implemented (docs/plans/2026-12-19-qc-supplier-batch.md); change 2026-12-19
(BA number and defect photos): implemented (docs/plans/2026-12-19-qc-ba-number-photos.md); change 2026-12-21 (batch per box line, goods
without a batch): implemented (docs/plans/2026-12-21-qc-receipt-batch-per-row.md); change 2026-12-22 (automatic SJ number): implemented (docs/plans/2026-12-22-qc-auto-sj.md). Errors and envelopes: as [lot-inspection api](../lot-inspection/api.md).

On `staging` (back-merge 2026-12-21, [plan](../../../plans/2026-12-21-back-merge-qc-final-decision.md)): the rows below hold with these differences. Lots, items, and Penyerahan lines carry the item fields (`item`, item unit, PO line unit, frozen factor) where `main` has `rm` and `fg`; no `fg` or `paired_fg` exists (BR13). The delivery note fields are `delivery_note_number`, `delivery_note_date`, `delivery_note_document_required`, `delivery_note_qty`, `matches_delivery_note`, and the document type `DELIVERY_NOTE` (BR15; the multipart part `sj_files` and the error code `QC_SJ_REQUIRED` keep their names). The S4-2c routes `POST /qc/issue/:slug/releases` and its reversal answer 404, and the permission key `qc:issue:release` is gone (BR5). The Postman collection holds the requests.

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
| `POST /qc/incoming/:slug/receive` | `qc:incoming:receive` + PO category `read` and `receive` | `items[].packing_lines`; the part `packing_list_files`; `delivery_note_number`, `delivery_note_date`, and `sj_files` are optional only when the incoming has them (BR24); the `payload` part is at most 128 KiB | Terima Fisik |
| `GET /qc/incoming/:slug` | `qc:incoming:read` + PO category `read` | `counts[].outcome`, `ba_number`, `ba_files`, and `lots[].packing_lines`. The client gets the step of a lot from `lotSteps` and `rechecksLeft` of `@erp/shared` | Incoming detail |
| `PATCH /qc/incoming/:slug/supplier-batches` | `qc:incoming:receive` + PO category `read` and `receive` (BR46) | new, implemented: the supplier batch of open lots (BR41–BR47) | Ubah Terima Fisik |
| `POST /qc/incoming/:slug/final-decisions`, `POST /qc/incoming/:slug/decisions` with `REJECT_LOT` | as above | implemented: a lot without a supplier batch answers 422 `QC_SUPPLIER_BATCH_REQUIRED` before any write (BR43) | Keputusan Akhir, Tindak Lanjut Hold |
| `GET /qc/incoming/:slug` | as above | implemented, additive and optional: `lots[].batch_changes[]` with `slug`, `from`, `to`, `changed_by`, `changed_at`: the 20 newest changes of the lot by `changed_at` and then `id`, shown oldest first, from one history query for all lots (`LATERAL` with `LIMIT 20` per lot, BR45, D09, BE-SEC-01). Older rows stay in `qc_lot_batch_changes`. The `timeline` leaves out the audit events of batch changes | Incoming detail, Riwayat of the lot |
| `GET /qc/incoming/:slug/decisions/:decisionSlug/defect-photos` | `qc:incoming:read` + PO category `read` (service) | implemented, new: the short-lived links of every photo of one decision of this Incoming, ordered by line and photo position. The BA print asks the decision whose lines it prints (BR52). A decision of another Incoming answers 404 (AB24) | BA print of a quality Hold |
| `POST /qc/incoming/:slug/decisions` | as above | implemented: under the locks, after the replay reads, a `HOLD` with a baris cacat without a photo answers 422 `QC_HOLD_PHOTO_REQUIRED` at `decision_items.0.defects.<i>.photos`, and a decision with more than 5 photos answers 422 `QC_DEFECT_PHOTO_LIMIT` at `decision_items.0.defects` (BR50, BR53). More than 5 photos in one line stay a parse error (422 `VALIDATION_ERROR` at that line). A resend of a request saved before the change replays (AB26). The `ba_number` of a new `HOLD` has the form of BR48 | Cek Kualitas |
| `POST /qc/incoming/:slug/counts` | as above | implemented: the `ba_number` of a new quantity `HOLD` has the form of BR48 | Cek Kuantitas |
| `POST /qc/incoming/:slug/receive` | as above | implemented 2026-12-21, additive: `internal_batch_number` and `items[].supplier_batch_absent` (BR54–BR59). The web app sends one row per item and batch from the box lines | Terima Fisik |
| `GET /qc/incoming/:slug/internal-batch-suggestion` | `qc:incoming:receive` + PO category `read` and `receive` (service) | implemented 2026-12-21, new: the stored internal number of the Incoming, or the next suggestion (BR58, AB30) | Terima Fisik, Ubah Terima Fisik |
| `PATCH /qc/incoming/:slug/supplier-batches` | as above | implemented 2026-12-21, additive: `internal_batch_number` and `lots[].supplier_batch_absent` (BR61, BR62) | Ubah Terima Fisik |
| `GET /qc/incoming/:slug` | `qc:incoming:read` + PO category `read` | implemented 2026-12-21, additive and optional: `internal_batch_number`; `items[].lots[].supplier_batch_internal`; `items[].lots[].batch_changes[].from_internal` and `to_internal` (BR60, H06). The list `GET /qc/incoming` returns `internal_batch_number` on each row too, because it shares `ResponseQCIncomingSchema` | Incoming detail, Riwayat, Ubah Terima Fisik, the arrival and lot prints |
| `GET /qc/penyerahan/:slug` | `qc:penyerahan:read` + PO category `read`, or the keys of a receiver (as before) | implemented 2026-12-21, additive and optional: `items[].lot.supplier_batch_internal` (BR60). `GET /qc/penyerahan/lots` does not change: "Siap Diserahkan" shows no batch | Penyerahan detail, Penyerahan print |
| `POST /qc/incoming/:slug/receive` | `qc:incoming:receive` + PO category `read` and `receive` | implemented (docs/plans/2026-12-22-qc-auto-sj.md), additive: `delivery_note_number_absent` (BR63–BR66) | Terima Fisik |
| `PATCH /qc/incoming/:slug/supplier-batches` | `qc:incoming:receive` + PO category `read` and `receive` (BR46) | implemented (docs/plans/2026-12-22-qc-auto-sj.md), additive: `sj`; `lots` becomes optional (BR68–BR71) | Ubah Terima Fisik |
| `GET /qc/incoming`, `GET /qc/incoming/:slug` | `qc:incoming:read` + PO category `read` | implemented (docs/plans/2026-12-22-qc-auto-sj.md), additive and optional: `delivery_note_number_internal`; the detail also has `timeline[].sj_change` (BR67, BR71) | Incoming list and detail, PO coverage, Goods Issue dialog, prints |
| `GET /qc/issue/:slug` | `qc:issue:read` + PO category `read` | implemented (docs/plans/2026-12-22-qc-auto-sj.md), additive and optional: `items[].lot.delivery_note_number_internal` (BR67) | Goods Issue detail |
| The reads and writes of PO Tracking that return a shipment ([shipment-arrival api](../../purchase/shipment-arrival/api.md)) | the keys of each endpoint, no change | implemented (docs/plans/2026-12-22-qc-auto-sj.md), additive and optional: `delivery_note_number_internal` (BR67) | Shipment form of PO Tracking |

## Boxes of the Packing List

`items[].packing_lines` has 1 to 20 lines of `{ "box_content_qty": 200, "box_count": 10 }`. Their total must equal `received_qty`; a
difference answers 422 at `items.<i>.packing_lines` (AB9). The field is optional for an old client. The web app always sends it.

## Packing List at Terima Fisik

- Parts `packing_list_files` and `sj_files`: together at most 5 new files, at most 50 MB per file and 100 MB per request.
- After the request, the incoming has at least one active `PACKING_LIST` file. Otherwise the answer is 400 `QC_PACKING_LIST_REQUIRED`
  at `["packing_list_files"]` (BR24, AC33). The check runs under the incoming row lock, and no file stays in storage.
- An omitted `delivery_note_number` or `delivery_note_date` keeps the stored value. Without a number, a date, or an active
  `DELIVERY_NOTE` file after the request, the answer is 400 `QC_SJ_REQUIRED` at `["delivery_note_number"]`, `["delivery_note_date"]`, or `["sj_files"]` (AC32).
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

## Supplier batch request (change 2026-12-19, implemented)

```json
{
  "idempotency_key": "uuid",
  "lots": [{ "lot_slug": "qcl-…", "expected_supplier_batch": null, "supplier_batch": "B-2412" }]
}
```

- The route has `incomingBodyLimit` (2 MiB, 413 before the parse, `internal/incoming-multipart.shared.ts:89`). The object and
  its lines are strict. A quantity, a box line, an item, or a Surat Jalan field answers 422 (AB16).
- `lots` has 1 to 200 lines with different `lot_slug`. A `lot_slug` with a NUL character answers 422 at the line. Each lot belongs to the Incoming of the path; another lot answers 404.
- `supplier_batch` is trimmed, 1 to 100 characters, without NUL (`refuseNulCharacter`, `incoming.schema.ts:43`). It is never
  `null`: the dialog cannot remove a batch (BR42). The messages are those of the receive schema, which uses the same field schema.
- `expected_supplier_batch` is the batch that the dialog showed: `null` or a string of at most 100 characters without NUL.
  Another stored value answers 409 `STALE_VERSION` (AB18, D12).
- The change raises neither the lot `version` nor the Incoming `version`. An open count or decision of the lot stays valid; the
  batch gate under the lot lock reads the stored batch (I16).
- A lot that is not open answers 400 `QC_STATE_INVALID` (AB17, I15).
- A line with the stored value changes nothing and adds no history row. A request where no line changes answers 400
  `QC_SUPPLIER_BATCH_UNCHANGED` at `lots`: "Tidak ada batch yang berubah".
- Two lots of one item with the same batch after the change answer 400 `QC_SUPPLIER_BATCH_DUPLICATE` at
  `lots[i].supplier_batch`: "Item PO dan batch supplier tidak boleh duplikat" (AC57). Closed lots count too. Lots without a batch do not count (I12). Two lots that swap their batches
  are valid.
- The answer is the Incoming detail with `replayed`, status 200, as the other writes. One audit event per accepted request holds
  the key and the first answer. The key scope is the operation and the account; the hash covers the path slug and the lines with
  their expected values. The same key replays, also when it arrives while the first request holds the lock; the same key
  with another body answers 409 `IDEMPOTENCY_CONFLICT` (S11).

## Internal batch number (change 2026-12-21)

Receive request, additive (the other fields stay):

```json
{
  "internal_batch_number": "SJ-2612-IMP-001",
  "items": [
    { "po_item_slug": "poi-…", "received_qty": 750, "supplier_batch": "B-2411",
      "packing_lines": [{ "box_count": 10, "box_content_qty": 25 }, { "box_count": 20, "box_content_qty": 25 }] },
    { "po_item_slug": "poi-…", "received_qty": 250, "supplier_batch_absent": true,
      "packing_lines": [{ "box_count": 10, "box_content_qty": 25 }] }
  ]
}
```

- `internal_batch_number` uses the field schema of a supplier batch (trimmed, 1 to 100 characters, no NUL). `supplier_batch_absent` is
  the literal `true` when present. A row is strict: a row-level `internal_batch_number` answers 422 at that row (AC87).
- The request has at most 100 rows, as before, so a receipt has at most 100 lots (AC88).
- The shared schema refuses with 422: a row with `supplier_batch` and `supplier_batch_absent`; a row with `supplier_batch_absent` and
  no `internal_batch_number`; an `internal_batch_number` without such a row; two `supplier_batch_absent` rows of one item; a
  `supplier_batch` equal to `internal_batch_number` (AC87, AB29). The duplicate key of the rows becomes item + batch or item + the mark.
- The service refuses a number that another Incoming stores with 400 `QC_INTERNAL_BATCH_TAKEN` at `["internal_batch_number"]`:
  "Nomor <number> sudah dipakai". The answer carries no suggestion; the web reads the suggestion endpoint again (BR59). The service
  gives it after the locked replay check, so it is a sure refusal.
- Replay (S11): the request hash adds the trimmed `internal_batch_number` and each `supplier_batch_absent` only when present, so a
  request from before the change keeps its hash. The row order of the hash puts a marked row apart from an unmarked row without a batch.
  The same key and body replay; the same key with another number or another mark answers 409 `IDEMPOTENCY_CONFLICT` (AB31).
- Each `supplier_batch_absent` row becomes a lot with `supplier_batch` = the number and `supplier_batch_internal` = true. The Incoming
  stores the number in the same transaction.

Suggestion read: `GET /qc/incoming/:slug/internal-batch-suggestion?received_on=2026-12-21`

```json
{ "number": "SJ-2612-IMP-001", "stored": false }
```

- `stored` is true when the Incoming has a number; `number` is then that number, and `received_on` is ignored.
- Before the receipt, `received_on` (a business date, `StockBusinessDateSchema`) is required: without it 422 at `received_on`. After the
  receipt, the head uses the stored `received_on` of the Incoming.
- `number` is `SJ-<YYMM>-<IMP|LCL>-<NNN>`: IMP for the PO supplier source `IMPORT`, LCL for `LOCAL`. The candidates are the stored
  internal numbers that match the head followed by one or more digits and nothing else; NNN is one more than the highest of those
  suffixes, computed as PostgreSQL `numeric` (exact, any length), from 001, padded to 3 digits or more (BR58). `SJ-2612-IMP-GDG1` is not a
  candidate; `SJ-2612-IMP-0009` counts as 9. When the next number would pass 100 characters, `number` is `null`: the field starts
  empty and the warehouse types a number. The read reserves nothing (W17).
- The response is `{ "number": string | null, "stored": boolean }`.
- The service checks the Incoming and the PO category `read` and `receive` keys as `Terima Fisik` does; a missing key answers 403 (AB30).

Supplier batch request, additive:

```json
{
  "idempotency_key": "uuid",
  "internal_batch_number": "SJ-2612-IMP-002",
  "lots": [{ "lot_slug": "qcl-…", "expected_supplier_batch": null, "supplier_batch_absent": true }]
}
```

- A line has exactly one of `supplier_batch` and `supplier_batch_absent`; both or neither answer 422 at the line.
- An Incoming without a stored number needs `internal_batch_number` when a line has the mark (422 at `internal_batch_number`). An
  Incoming with a stored number accepts the field only with that value; another value answers 400 `QC_INTERNAL_BATCH_FIXED` at
  `["internal_batch_number"]`: "Nomor tanpa batch Incoming ini sudah <number>". The field without a marked line answers 422.
- A marked line on a lot with a supplier batch answers 400 `QC_STATE_INVALID` at the line: the mark only fills an empty batch (BR61).
- A supplier batch on a lot with the internal number replaces it, and the mark goes (BR62). The expected value is still the stored text.
- A marked line on a lot that already has the internal number changes nothing (`QC_SUPPLIER_BATCH_UNCHANGED` when no line changes).
- The number check of `QC_INTERNAL_BATCH_TAKEN` applies as in the receive.
- A first number equal to the supplier batch of any lot of the Incoming, of any item and closed lots too, answers 400
  `QC_SUPPLIER_BATCH_DUPLICATE` at `["internal_batch_number"]`: "Nomor sama dengan batch supplier <lot_code>" (ASSUMPTION 3).
- A typed `supplier_batch` equal to the stored number, or to the new number of the same request, answers 400
  `QC_SUPPLIER_BATCH_DUPLICATE` at `lots[i].supplier_batch`: "Batch sama dengan nomor tanpa batch" (ASSUMPTION 3). This check runs
  before the "stored value" shortcut, so a marked lot that the warehouse unchecks and gives the same text is refused, not skipped.
- A marked line on a lot of an item that already has another lot with the number answers 400 `QC_SUPPLIER_BATCH_DUPLICATE` at
  `lots[i].supplier_batch_absent`: "Item PO ini sudah punya lot dengan nomor tanpa batch" (ASSUMPTION 4, I12).
- Replay (S11): the hash adds `internal_batch_number` and each line mark only when present; the same rules as the receive apply.
  `QC_INTERNAL_BATCH_TAKEN` and `QC_INTERNAL_BATCH_FIXED` come after the locked replay check.

## Goods without an SJ number (change 2026-12-22)

implemented (docs/plans/2026-12-22-qc-auto-sj.md).

Receive request, additive: `"delivery_note_number_absent": true` with `"internal_batch_number": "SJ-2612-IMP-005"`.

- `delivery_note_number_absent` is the literal `true` when present. The shared schema refuses with 422: the mark with `delivery_note_number` (at `delivery_note_number`) or
  with `delivery_note_date` (at `delivery_note_date`), and the mark without `internal_batch_number` (at `internal_batch_number`). `internal_batch_number` is now
  valid with the mark, with a `supplier_batch_absent` row, or with both. With neither it answers 422, as before.
- An Incoming that stores an SJ number answers 400 `QC_STATE_INVALID` at `["delivery_note_number_absent"]`: "Nomor SJ sudah tersimpan (<number>)" (BR63).
- With the mark, `delivery_note_number` is the internal number. `delivery_note_date` is the stored date, else `received_on`. A receive date before a stored SJ date
  is still refused. Without an active `DELIVERY_NOTE` file after the request, the answer is 400 `QC_SJ_REQUIRED`
  at `["sj_files"]`, as without the mark (BR66, AC102). The Packing List rule stays.
- The mark sets `delivery_note_number_internal`. Without the mark it stays false, also when a typed SJ number equals the internal number (I22).
- The title of a file that a receive with the mark stores holds the Incoming number, not the internal number, so it stays right after a
  replacement.
- Replay (S11): the hash adds `delivery_note_number_absent` only when present, so an older request keeps its hash.
- `QC_INTERNAL_BATCH_TAKEN` acts as before.

Batch change request, additive:

```json
{
  "idempotency_key": "uuid",
  "sj": { "expected_delivery_note_number": "SJ-2612-IMP-005", "delivery_note_number": "SJ/XII/778", "delivery_note_date": "2026-12-21" }
}
```

- The request has `sj`, `lots`, or both; neither answers 422. `lots`, when present, keeps its rules. All changes save together (AC101).
- `sj` is strict, and its three fields are required. `expected_delivery_note_number` and `delivery_note_number` have the text rules of the receive (trimmed, 1 to 100
  characters), without NUL. `delivery_note_date` is a business date. A malformed `sj`, or an SJ field at the root, answers 422. The comparison and the
  hash use the parsed values.
- The order of the checks under the Incoming lock: an Incoming before its receipt or cancelled answers 400 `QC_STATE_INVALID`, as for `lots`.
  Another stored number than `expected_delivery_note_number` answers 409 `STALE_VERSION` (AB35). A stored number without the mark answers 400
  `QC_STATE_INVALID` at `["sj"]`: "Nomor SJ asli tidak dapat diubah" (AB34). A new number equal to the internal number answers 400
  `QC_SJ_NUMBER_INTERNAL` at `["sj", "delivery_note_number"]`. A date after the receipt date answers 400 `STOCK_DATE_INVALID` at `["sj", "delivery_note_date"]`.
- `sj` needs no open lot (BR68). Each line of `lots` still does (BR44).
- The change raises no `version`, as the batch change. The hash adds `sj` only when present. `lots` keeps its place in the hash.

Responses: `delivery_note_number_internal` is the stored mark (I22).
`timeline[].sj_change` is present only on the event of a replacement.

## BA number and defect photos (change 2026-12-19, implemented)

- BA number (BR48, BR49): `BA-QC-<type>-YY-MM-DD-NNN`, type `KUA` for `qc_decisions` and `KTS` for `qc_counts`. The date is the
  business date (WIB) that the service stores as `occurred_on` of the check; the caller passes it to the generator (AC74). The sequence reads the highest number with that head in the same table under the advisory lock of the head, as the
  other QC numbers. NNN has 3 digits and grows past 999. An existing number never changes. The other QC numbers keep
  `PREFIX-YYYYMM-NNNNN`.
- Hold photo (BR50): one shared function refuses a `HOLD` line with no photo. The service runs it after the replay lookup; the form
  runs it before the send. A photo is a new file or an earlier photo of a corrected decision. `RECHECK` and `RELEASED` keep 0 to 5
  photos per line. A held rest saved without lines through the service has no line to check.
- Photo cap (BR53): a decision has at most 5 photos together; a line keeps at most 5. The service checks the decision cap after the
  replay lookup. The parse schema and `checkDecisionPhotos`, which run before the lookup, keep the structural limit of 30 files, so
  an older request still parses and replays.
  A file stays at most 10 MB; the total limit and the body limit of the route stay.
- Photo links (BR52): the response holds `photos[]` with `slug`, `url`, and `expires_at`, the same link as the one-photo endpoint. A
  decision without photos gives an empty list. The service checks the Incoming and the PO category once, reads the photos of the
  decision in one query, and signs each link locally (D09). An older decision can have up to 30 photos. The one-photo endpoint stays for the photo dialog. The change is additive (H06).

## New error codes

| Code | Status | When |
|---|---|---|
| `QC_RECHECK_LIMIT` | 409 | a fourth Cek ulang (BR5, BR12) |
| `QC_HOLD_PHOTO_REQUIRED` | 422 | implemented: a `HOLD` line without a photo, after the replay lookup (BR50) |
| `QC_DEFECT_PHOTO_LIMIT` | 422 | implemented: more than 5 photos in one decision, after the replay lookup (BR53) |
| `QC_RECEIVER_INVALID` | 409 | the sender, or the person who released a lot, receives the goods (AB13) |
| `QC_SUPPLIER_BATCH_REQUIRED` | 422 | implemented: a final decision or a `REJECT_LOT` of a lot without a supplier batch. The message names the lot and "Ubah Terima Fisik" (BR43, AB20) |
| `QC_SUPPLIER_BATCH_DUPLICATE` | 400 | implemented (rules: a duplicate is 400; both the service check and the index give it): two lots of one item with the same batch after a batch change; field `lots[i].supplier_batch` (AC57). Change 2026-12-21: also a typed batch equal to the internal number (`lots[i].supplier_batch`), a first internal number equal to the supplier batch of a lot of the Incoming (`internal_batch_number`), and a marked line on an item that already has a lot with the number (`lots[i].supplier_batch_absent`); see Supplier batch request |
| `QC_SUPPLIER_BATCH_UNCHANGED` | 400 | implemented (a rule on stored data, as `QC_STATE_INVALID`): a batch change where no line changes; field `lots` |
| `QC_INTERNAL_BATCH_TAKEN` | 400 | implemented 2026-12-21 (a duplicate is 400): another Incoming stores the internal number; field `internal_batch_number`. The service check and the unique index give it (BR59, AB27, AB28) |
| `QC_INTERNAL_BATCH_FIXED` | 400 | implemented 2026-12-21: a batch change sends another internal number than the stored one; field `internal_batch_number` (BR57) |
| `QC_SJ_NUMBER_INTERNAL` | 400 | implemented (docs/plans/2026-12-22-qc-auto-sj.md): the real number of a replacement equals the internal number of the Incoming (BR69) |
| `QC_STATE_INVALID` | 400 | a receipt or a reversal of a document that no longer waits; a final decision or a `REJECT_LOT` before the count, a final decision without a quality Release (AB3), or a Goods Issue of undecided goods of a lot that waits for the final decision (AB8) |

`QC_HOLD_REQUIRED` goes away with S2 BR39, and `QC_HOLD_BA_REQUIRED` with S2 BR53.
