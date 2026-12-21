# QC final decision (S4) — API

Status: implemented; change 2026-12-19 (supplier batch): implemented (docs/plans/2026-12-19-qc-supplier-batch.md); change 2026-12-19
(BA number and defect photos): implemented (docs/plans/2026-12-19-qc-ba-number-photos.md). Errors and envelopes: as [lot-inspection api](../lot-inspection/api.md).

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
| `POST /qc/incoming/:slug/receive` | `qc:incoming:receive` + PO category `receive` | `items[].packing_lines`; the part `packing_list_files`; `sj_number`, `sj_date`, and `sj_files` are optional only when the incoming has them (BR24); the `payload` part is at most 128 KiB | Terima Fisik |
| `GET /qc/incoming/:slug` | `qc:incoming:read` + PO category `read` | `counts[].outcome`, `ba_number`, `ba_files`, and `lots[].packing_lines`. The client gets the step of a lot from `lotSteps` and `rechecksLeft` of `@erp/shared` | Incoming detail |
| `PATCH /qc/incoming/:slug/supplier-batches` | `qc:incoming:receive` + PO category `read` and `receive` (BR46) | new, implemented: the supplier batch of open lots (BR41–BR47) | Ubah Terima Fisik |
| `POST /qc/incoming/:slug/final-decisions`, `POST /qc/incoming/:slug/decisions` with `REJECT_LOT` | as above | implemented: a lot without a supplier batch answers 422 `QC_SUPPLIER_BATCH_REQUIRED` before any write (BR43) | Keputusan Akhir, Tindak Lanjut Hold |
| `GET /qc/incoming/:slug` | as above | implemented, additive and optional: `lots[].batch_changes[]` with `slug`, `from`, `to`, `changed_by`, `changed_at`: the 20 newest changes of the lot by `changed_at` and then `id`, shown oldest first, from one history query for all lots (`LATERAL` with `LIMIT 20` per lot, BR45, D09, BE-SEC-01). Older rows stay in `qc_lot_batch_changes`. The `timeline` leaves out the audit events of batch changes | Incoming detail, Riwayat of the lot |
| `GET /qc/incoming/:slug/decisions/:decisionSlug/defect-photos` | `qc:incoming:read` + PO category `read` (service) | implemented, new: the short-lived links of every photo of one decision of this Incoming, ordered by line and photo position. The BA print asks the decision whose lines it prints (BR52). A decision of another Incoming answers 404 (AB24) | BA print of a quality Hold |
| `POST /qc/incoming/:slug/decisions` | as above | implemented: under the locks, after the replay reads, a `HOLD` with a baris cacat without a photo answers 422 `QC_HOLD_PHOTO_REQUIRED` at `decision_items.0.defects.<i>.photos`, and a decision with more than 5 photos answers 422 `QC_DEFECT_PHOTO_LIMIT` at `decision_items.0.defects` (BR50, BR53). More than 5 photos in one line stay a parse error (422 `VALIDATION_ERROR` at that line). A resend of a request saved before the change replays (AB26). The `ba_number` of a new `HOLD` has the form of BR48 | Cek Kualitas |
| `POST /qc/incoming/:slug/counts` | as above | implemented: the `ba_number` of a new quantity `HOLD` has the form of BR48 | Cek Kuantitas |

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
| `QC_SUPPLIER_BATCH_DUPLICATE` | 400 | implemented (rules: a duplicate is 400; both the service check and the index give it): two lots of one item with the same batch after a batch change; field `lots[i].supplier_batch` (AC57) |
| `QC_SUPPLIER_BATCH_UNCHANGED` | 400 | implemented (a rule on stored data, as `QC_STATE_INVALID`): a batch change where no line changes; field `lots` |
| `QC_STATE_INVALID` | 400 | a receipt or a reversal of a document that no longer waits; a final decision or a `REJECT_LOT` before the count, a final decision without a quality Release (AB3), or a Goods Issue of undecided goods of a lot that waits for the final decision (AB8) |

`QC_HOLD_REQUIRED` goes away with S2 BR39, and `QC_HOLD_BA_REQUIRED` with S2 BR53.
