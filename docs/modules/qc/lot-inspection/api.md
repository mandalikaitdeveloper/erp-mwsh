# QC lot inspection (S2) — API

After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/qc/incoming/`,
`packages/shared/src/purchase/`, `packages/shared/src/me/notification/`) and the route files. This file lists
only the endpoints that this change touches. Error envelope and codes: `apps/api/docs/ERROR_HANDLING.md`.
Base contracts: [count-decision-ux](../count-decision-ux/api.md),
[sampling-standard-simplify](../sampling-standard-simplify/api.md), [arrival-document](../arrival-document/api.md),
[tracking](../../purchase/tracking/api.md), and [notification](../../notification/api.md).

Status: implemented ([quantity](../../../plans/2026-12-16-qc-lot-quantity.md), [quality](../../../plans/2026-12-16-qc-lot-quality-release.md)). No permission key is added.

## Endpoints

QC. The consumers are the screens of [ui.md](ui.md).

| Method | Path | Purpose | Permission | Success | Errors |
|---|---|---|---|---|---|
| GET | `/api/app/qc/incoming/:slug` | Detail with count lines, baris cacat, recommendation, and the PO remainder per lot | `qc:incoming:read` + PO category `read` key | 200 | 401, 403, 404 |
| POST | `/api/app/qc/incoming/:slug/receive` | Compares each item with its own shipment (BR26) | `qc:incoming:receive` + PO category `read` and `receive` keys | 201, 200 on a replay | as today |
| POST | `/api/app/qc/incoming/:slug/counts` | Counts one lot from its boxes (BR1–BR25) | `qc:incoming:count` + PO category `read` and `receive` keys | 201, 200 on a replay | 400, 401, 403, 404, 409, 413, 422 |
| POST | `/api/app/qc/incoming/:slug/corrections` | A `COUNT` correction carries the new box entry (BR14) | `qc:incoming:count` + PO category `read` and `receive` keys; other kinds as today | 201, 200 on a replay | 400, 401, 403, 404, 409, 413, 422 |
| POST | `/api/app/qc/incoming/:slug/decisions` | Decides one lot, or puts it on HOLD, with its baris cacat, photos, and samples (BR36–BR47, BR49, BR54, BR55) | `qc:incoming:decide` + PO category `read` key; with samples also `qc:issue:write` | 201, 200 on a replay | 400, 401, 403, 404, 409, 413, 422 |
| POST | `/api/app/qc/attachment/DECISION/:decisionSlug` | Uploads one signed BA of a HOLD (BR52) | `qc:incoming:decide` + PO category `read` key | as today | as today, and 400, 409, 413 of "Error cases" |
| DELETE | `/api/app/qc/attachment/DECISION/:decisionSlug/:attachmentSlug` | Deletes a BA file with a reason (BR53) | same | as today | as today |
| GET | `/api/app/qc/attachment/DECISION/:decisionSlug/:attachmentSlug/download` | Link of a BA file | `qc:incoming:read` + PO category `read` key | as today | as today |
| POST | `/api/app/qc/issue` | Accepts the purpose `PRODEV` (BR56). Consumer: the existing Goods Issue dialog | as today | as today | as today |
| GET | `/api/app/qc/incoming/:slug/defect-photos/:photoSlug` | New. Short-lived link of one photo. Consumer: Foto cacat dialog on the Incoming | `qc:incoming:read` + PO category `read` key | 200 | 401, 403, 404 |

Purchasing and the bell:

| Method | Path | Purpose | Permission | Success | Errors |
|---|---|---|---|---|---|
| GET | `/api/app/purchase/tracking` | Rows with the quantity flags of the PO (BR28–BR31) | as today | 200 | as today |
| GET | `/api/app/purchase/tracking/:poSlug` | Items with their quantity flag, count surplus, and shippable quantity (BR27–BR31) | as today | 200 | as today |
| GET | `/api/app/purchase/tracking/deliveries` | Shipments with the flags of their items (BR31) | as today | 200 | as today |
| GET | `/api/app/purchase/tracking/:poSlug/shipments` | Shipment items with the count result (BR32, BR33) | as today | 200 | as today |
| POST, PATCH | the shipment saves of `/api/app/purchase/tracking/:poSlug/shipments` | The limit follows BR27. No shape change | as today | as today | as today |
| GET | `/api/app/purchase/po/:slug` | "Tindak Lanjut REJECT" with the baris cacat (BR48) | as today | 200 | as today |
| GET | `/api/app/purchase/po/:slug/reject-followups/photos/:photoSlug` | New. Short-lived link of one photo. Consumer: Foto cacat dialog on the PO detail | any PO category `read` key (route), then the key of this PO (service) | 200 | 401, 403, 404 |
| GET | `/api/app/me/notifications` | Rows of both events (BR34) | as today | 200 | as today |
| GET, POST | `/api/app/me/notifications/unread-count`, `/api/app/me/notifications/:slug/read` | The number on the bell, and the read mark after a click (BR34). No change | as today | as today | as today |

No list query gets a new filter or sort key.

## Count request

JSON, at most 2 MiB as today. `count_items` holds exactly one lot: the form saves one lot per view (DEC22), and one
save sends one notification (BR34).

The item keeps the lot, its version, and the reason for a surplus above the PO remainder. It adds:

| Part | Content | Limit |
|---|---|---|
| Baris isi | Isi per box, Jumlah box fisik, and whether the box sisa exists | 1–20 lines; at most 100.000 boxes per line |
| Opened boxes | The number of the formula (final-decision BR1) | the minimum, or the boxes of the findings when they are more |
| Baris temuan | Position of its baris isi, number of boxes, contents | at most 500 rows |
| Weights | Position of the baris isi, weight, and the mark "box sisa" (A11) | at most 500 rows |
| Confirmation | Set after the user accepts a quantity above 110% (BR25) | – |

- The fields for "Sesuai", the typed quantity, and the typed reason of a difference leave the body.
- The server computes the contents of the box sisa, the normal boxes, the minimum, T, the counted quantity, the
  difference, and the note. The body is strict, so a request with one of them answers 422 (BR11, AB1).
- A lot with the unit `KG` sends one weight per opened box and no baris temuan. Any other lot sends no weight. The wrong
  kind answers 422 (BR16). The unit comparison ignores upper and lower case, as the sampling plan does for `PCS`.
- Quantities and weights have at most 2 decimals. An FG destination takes whole quantities only, as today.
- The box sisa is valid only with one baris isi and a remainder (BR5). When the only partial box holds another quantity,
  QC removes the box sisa and adds a baris temuan for it.
- A `COUNT` correction uses the same item, next to the required correction reason.

## Decision request (multipart)

The request changes from JSON to multipart, as `Terima Fisik` does. `decision_items` holds exactly one lot.

| Part | Content | Limit |
|---|---|---|
| `payload` | One JSON text with the versions, the idempotency key, and the item | 256 KiB |
| `photos` | Zero or more photos, in the order that the payload names | at most 30 files; 10 MiB per file; 100 MiB in total. Since final-decision BR53 a decision keeps at most 5 photos; the service checks it after the replay lookup |

`bodyLimit` is 101 MiB and runs before the body is parsed (S06, S22).

- The item keeps the lot, its version, GOOD, REJECT, Catatan, the plan key, and the version choice. It adds the tick
  "Tidak ada cacat", the baris cacat, and the typed reason against the recommendation. The typed reject reason leaves it.
- A decision has at most 50 baris cacat. Each one has its source (`SAMPLE` or `SORTING`), number, reason, and 0–5 photos (final-decision
  BR10). A line of a `HOLD` has 1–5 photos (final-decision BR50).
- A baris cacat names each photo in one of two ways: the position of a new file in `photos`, or the slug of an
  earlier photo. Each new file and each earlier photo is named exactly once. New and earlier photos together are at most
  5 per decision since final-decision BR53 (30 before).
- An earlier photo must belong to a corrected decision of the same lot. Another photo answers 422, and nothing is
  saved (AB11).
- The server checks the file content, not the name or the sent type (S19). A PDF is refused.
- Jumlah cacat, n unit, Ac, Re, and the recommendation in a request answer 422 (AB5).

HOLD (BR39, BR49):

- The item names its result: decided or HOLD. A HOLD sends no GOOD, REJECT, or samples. The server makes the BA number. A new BA gets
  `BA-QC-KUA-YY-MM-DD-NNN` (final-decision BR48, implemented by docs/plans/2026-12-19-qc-ba-number-photos.md); an existing number
  keeps its form `BAH-<year><month>-<number>`.
- At or above Re, the first decision must be a HOLD. Otherwise the answer is 422 `QC_HOLD_REQUIRED` (AB15).
- A HOLD without the recommendation HOLD needs the typed reason.
- A decision of a lot on HOLD is a later decision. It needs no BA file since 2026-12-17 (final-decision BR13).
- A `DECISION` correction of a HOLD uses the present endpoint. It is refused while a later decision is active (BR57).

BA files (BR52, BR53):

- The owner is the HOLD, but its version is the version of the lot. `expected_version` in the request and `owner_version` in the answer
  both name the lot version. Each upload and delete raises it, so an open decision form with an older version gets 409 `STALE_VERSION`.
- The route gate of the uploads accepts `qc:incoming:decide` next to its two present keys. The check per owner type stays the authority.
- The limits of this owner type are 5 files and 10 MiB per file. The other two owner types keep 30 files and 50 MiB.
- A corrected HOLD takes no new file, and neither does a HOLD of a corrected receive. Their files stay.
- After a later decision a HOLD still takes a file, up to the limit. Only the delete is locked (BR53).

Samples (BR54, BR55):

- A decided result can have at most 10 samples. Each one has the peminta (QC or Prodev), the penerima, the number, and the keperluan.
- The server makes one Goods Issue (`CONSUMPTION`) per sample in the same transaction. It takes all their numbers before the first stock posting. The keperluan is its purpose detail.
- A decision with a sample that is not reversed cannot be corrected, as for every Goods Issue today. QC reverses the Goods Issue first.

First and later decisions of a lot (BR44):

- The first decision is the one without an active decision that has a Jumlah cacat. It needs cacat sampel or the
  tick, also when a decision from before the release exists. In that case the undecided quantity is the lot quantity of
  the plan. When n unit is not below it, QC checks all of it (A15).
- A later decision sends no cacat sampel, no tick, no plan key, and no version choice. The server uses the plan, Jumlah
  cacat, and recommendation of the first decision. It stores a copy of that plan with the new decision.

Order of work, as for `Terima Fisik`:

1. Check the route key, then the body limit, then the payload, the number of files, and the sizes.
2. Check the PO category key before a file is read.
3. Read, check, and hash the files. The request hash covers the payload and the SHA-256 of each file (S11).
4. Return the first result when the key is a replay. Store nothing.
5. Store the new files, then run the transaction ([flow.md](flow.md#save-a-decision)).
6. After a refusal, delete the new files. A failed delete writes a warning log, as today.

The browser makes a smaller copy before the upload: JPEG, longest side 2.000 px. The copy also drops the place data of
the phone. When the browser cannot read the file, the form refuses it at its line.

## Response changes

All changes are additive, except the two rows that say so.

| Response | Change |
|---|---|
| Incoming, count | The lines with T, opened boxes, minimum, both reasons, and the automatic note. A count from before the release has no lines, and its note is the stored reason (BR43) |
| Incoming, lot | `quality_status` (BR50) |
| Incoming, decision | The result, the BA number, the held quantity, the signed BA files, and the number, peminta, and quantity of each sample |
| Incoming, lot | The PO remainder for a surplus of this lot ([data.md](data.md#calculation-rules)), so that the form asks for the reason of BR24 at once |
| Incoming, decision | The baris cacat with their photo slugs and names, Jumlah cacat, recommendation, typed reason, and the slug of the decision with the cacat sampel |
| Incoming, sampling plan of a lot | With an active first decision and an undecided quantity: the stored plan of that decision without a key. Otherwise as today |
| Tracking item | `quantity_flag` (`SURPLUS`, `SURPLUS_OVER_TOLERANCE`, `SHORTAGE`, or null) and `count_surplus_qty` |
| Tracking row, delivery row | `quantity_flags`: the different flags of the items |
| Tracking `follow_up` | Not additive: the value `EXCESS_SHIPPED` goes away. No component shows it, and `quantity_flag` replaces it |
| Shipment item | The count result: Diterima, Hasil hitung, Selisih, and per lot the note and the reasons. Null before `Terima Fisik`; Hasil hitung is null until every lot is counted |
| Reject follow-up | The baris cacat with their photo slugs. The cacat sampel of the first decision stand before them after a HOLD, or when the own lines do not cover the REJECT. `qc_reason` stays a text: the server joins the lines of a new decision |
| Notification | Not additive: `payment` can be null. A new object holds the count difference: transport, shipment reference, item, unit, and difference |

The read of a photo returns the link and its end time. The end time follows `S3_PRESIGNED_TTL_SEC`, as for QC attachments.
The photo must belong to the Incoming or the PO of the path, otherwise the answer is 404. A missing PO category key
answers 403, as the detail of the same screen does (AB12).

## Error cases

New or changed cases only.

| Status | `code` | When |
|---|---|---|
| 422 | `VALIDATION_ERROR` | A typed or computed value in the body (AB1, AB5), a box rule (BR3–BR5, BR8, BR10, BR16), a missing reason (BR24, BR40), or a defect rule (BR36, BR44, BR45, BR47). `details` names the field of the line |
| 422 | `QC_COUNT_CONFIRMATION_REQUIRED` | A counted quantity above 110% without the confirmation (BR25). `details` holds both quantities |
| 422 | `QC_DEFECT_PHOTO_INVALID` | An earlier photo that is not from a corrected decision of this lot (AB11), a photo named twice, or more than 30 named photos (earlier slugs included) at `decision_items.0.defects`. A file position above 30 is a parse error: 422 `VALIDATION_ERROR` at `decision_items.0.defects.<i>.photos.<j>.file_position`. Since final-decision BR50 and BR53 a `HOLD` line without a photo and more than 5 photos have their own codes (final-decision api.md) |
| 400 | `QC_QUANTITY_MISMATCH` | As today for `Terima Fisik`, with the new reference: above the own shipment without a reason (BR26). Above 110% is no longer refused: it answers 422 `QC_RECEIVE_CONFIRMATION_REQUIRED` until the user confirms ([receive-quantity-difference api](../receive-quantity-difference/api.md#errors--delta), BR3) |
| 400 | `VALIDATION_ERROR` | A decision that is not multipart, or without a readable `payload` |
| 400 | `DOCUMENT_FILE_INVALID` | A photo that is not JPEG, PNG, or WebP (AB10). `details` names the part and the position |
| 413 | `DOCUMENT_FILE_TOO_LARGE` | A photo above 10 MiB, or more than 100 MiB in total |
| 422 | `QC_HOLD_REQUIRED` | GOOD or REJECT in the first decision at or above Re (BR39) |
| 400 | `DOCUMENT_FILE_INVALID`, `DOCUMENT_LIMIT_REACHED` | A BA file of another type; a sixth active file (BR52) |
| 413 | `DOCUMENT_FILE_TOO_LARGE` | A BA file above 10 MiB (BR52) |
| 409 | `QC_ATTACHMENT_LOCKED` | A delete of a BA file after a later decision (BR53), or an upload to a corrected HOLD |
| 409 | `SAMPLING_PLAN_CHANGED` | As today. Also a later decision with a plan key or a version choice |
| 400 | `STOCK_INSUFFICIENT` | As today: a lower count needs more GOOD stock than the destination holds (AB8) |

The count no longer answers 400 `QC_QUANTITY_MISMATCH` for a missing PO remainder or the 10% tolerance (BR22).

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-16 | Count body: box entry, one lot per request | yes. Consumers: the count and correction dialogs, changed in the same change | [quantity](../../../plans/2026-12-16-qc-lot-quantity.md) |
| 2026-12-16 | Decision: JSON → multipart, one lot per request, baris cacat instead of a typed reject reason | yes. Consumer: the decision dialog, changed in the same change | [quality](../../../plans/2026-12-16-qc-lot-quality-release.md) |
| 2026-12-16 | Notification `payment` can be null | yes. Consumer: `notification-list.tsx`, changed in the same change | [quantity](../../../plans/2026-12-16-qc-lot-quantity.md) |
| 2026-12-16 | `follow_up` loses `EXCESS_SHIPPED` | no reader of the value; `tracking.labels.ts` changes in the same change | [quantity](../../../plans/2026-12-16-qc-lot-quantity.md) |
| 2026-12-16 | `QCIssuePurpose`, `QCAttachmentOwnerType`, and `QCAttachmentDocumentType` get a value | no: the label maps of the web app change in the same change | [quality](../../../plans/2026-12-16-qc-lot-quality-release.md) |
| 2026-12-16 | All other response changes | no: additive | [quantity](../../../plans/2026-12-16-qc-lot-quantity.md), [quality](../../../plans/2026-12-16-qc-lot-quality-release.md) |

An open tab with the old bundle: its count answers 422 and its decision answers 400, and nothing is saved. Its bell can
fail on a new row. The user must reload the tab. The integration API has no QC Incoming or notification endpoint.

The Postman collection changes with the count, the correction, the decision, the BA files, and the two photo reads.
