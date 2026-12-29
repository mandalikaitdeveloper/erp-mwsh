# Purchase — Transaction control — API

After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/purchase/po/`,
`packages/shared/src/purchase/approval/`, `packages/shared/src/forecast/recommendation/`, `packages/shared/src/me/notification/`)
and the route files in `apps/api/src/modules/application/purchase/po/` and
`apps/api/src/modules/application/forecast/`. This file lists endpoints, permissions, and error cases. It does not copy Zod
fields. Error envelope and codes: `apps/api/docs/ERROR_HANDLING.md`. Base path: `/api/app/purchase/po`.

Status of every row: `implemented` (records closed at T81, 2026-12-29). Screens: [ui.md](ui.md). Rules: [README](README.md). Fields:
[data.md](data.md). Flows: [flow.md](flow.md). Base contracts: PU1 ([draft-po-management api.md](../draft-po-management/api.md))
and PU2 (`draft-flexibility/api.md`, merges first).

## Endpoints

The union of the `Elements` endpoint cells of [ui.md](ui.md). Writes stay on the PO resource that owns the invariant (D12–D14,
S10). `<category>` is the key category of a PO (`fragrance`, `import`, `local`), derived from its supplier
(`purchase-order.shared.ts:138-152`). No new permission key (README Actors).

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| POST | `/:slug/approve` (changed) | Approve a `PENDING_APPROVAL` PO. The body becomes `multipart/form-data` with the signed document ([Approve with document](#approve-with-document)) | `requireAnyPerm(approve keys)`, `forbidActAs`; the service checks `:approve` of the category | 200 | 400, 401, 403, 404, 409, 413, 422 | implemented |
| POST | `/:slug/submit` (changed) | Submit a draft. With the approval setting off, the body is multipart with the document and the submit publishes (BR6) | `requireAnyPerm(order keys)`, `forbidActAs`; `:publish` when it publishes (existing) | 200 | 400, 401, 403, 404, 409, 413, 422 | implemented |
| POST | `/bulk-submit` (changed) | With the setting off, each draft fails with `SIGNED_DOCUMENT_REQUIRED` (a bulk request carries no document) | existing | 200 | existing | implemented |
| GET | `/:slug/signed-documents` | Every signed document of the PO, newest first (BR4) | `requireAnyPerm(read keys)`; the service checks `:read` of the category before the lookup (AB4) | 200 | 401, 403, 404 | implemented |
| GET | `/:slug/signed-documents/:document_slug/download` | Presigned URL of one document (`inline`) | as above | 200 | 401, 403, 404 | implemented |
| GET | `/:slug/approval-progress` | Steps of BR7 ([Approval progress](#approval-progress)) | as above | 200 | 401, 403, 404 | implemented |
| PATCH | `/:slug/amend` (changed) | Submit a PO Revision: the server classifies it as applied at once or pending (BR19, BR20); `split_lines` makes it a split with `split_charges` and `terms_b` (BR24, BR28) | existing (`:amend`) | 200 | 400, 401, 403, 404, 409, 422 | implemented |
| PATCH | `/:slug/cancel` (changed) | Request a cancel of the open quantity: a pending revision of type `CANCEL_REMAINDER` (BR23) | existing (`:order`) | 200 | 400, 401, 403, 404, 409, 422 | implemented |
| GET | `/:slug/revisions` | Revisions of the PO, newest first (BR19) | read keys, as above | 200 | 401, 403, 404 | implemented |
| GET | `/:slug/revisions/:revision_slug` | One revision: compare rows, the proposed snapshot of a pending row, split lines ([Revision read](#revision-read)) | read keys, as above | 200 | 401, 403, 404 | implemented |
| POST | `/:slug/revisions/:revision_slug/approve` | Approve a pending revision; multipart with the document (AMEND), two documents (SPLIT), or none (CANCEL_REMAINDER) | `requireAnyPerm(approve keys)`, `forbidActAs`; service `:approve` | 200 | 400, 401, 403, 404, 409, 413, 422 | implemented |
| POST | `/:slug/revisions/:revision_slug/return` | Return a pending revision with a reason (BR21) | as above | 200 | 400, 401, 403, 404, 409 | implemented |
| POST | `/:slug/revisions/:revision_slug/withdraw` | Withdraw a pending revision, split, or cancel with a reason (BR29) ([Revision withdraw](#revision-withdraw)) | `requireAnyPerm(amend keys, order keys)`; the service checks `:amend` (`AMEND`, `SPLIT`) or `:order` (`CANCEL_REMAINDER`) of the PO category | 200 | 400, 401, 403, 404, 409 | implemented |
| POST | `/:slug/work-order-returns/preview` | Impact of returning the named WOs (BR10); writes nothing | `requireAnyPerm(delete keys)`; service `:delete` of the category and the Recommendation write key of the allocation (fail-closed) | 200 | 400, 401, 403, 404, 409 | implemented |
| POST | `/:slug/work-order-returns` | Return WOs of a draft to PPIC (BR9, BR11) | as above | 200 | 400, 401, 403, 404, 409, 422 | implemented |
| GET | `/:slug` (existing) | Detail gains `revision_no`, `signed_document`, `pending_revision`, `split`, `items[].splittable_qty`, the blocker cause `RECOMMENDATION_IN_REVISION` ([Response fields](#response-fields-additive)) | existing | 200 | existing | implemented |
| GET | `/approvals` (existing) | Rows of PENDING_APPROVAL POs and of POs with a pending revision; query `kind`; rows gain `approval_kind`, `pending_revision` | existing | 200 | existing | implemented |
| GET | `/:slug/history` (existing) | Rows of the new types ([History rows](#history-rows)) | existing | 200 | existing | implemented |
| POST | `/api/app/forecast/recommendation/revise` (existing) | The open-PO refusal ends (BR12); the response gains `linked_work_order_count`, `draft_adjust_work_order_count` | existing (`forecast:rm:submit`) | 200 | 400, 401, 403, 409, 413 (409 `RECOMMENDATION_HAS_OPEN_PO` removed) | implemented |
| PUT | `/api/app/forecast/rm/workorder` and the Priority, Prodev, and Discontinue WO writers (existing) | Refuse a WO locked by BR13; the floor reads non-draft allocations only ([WO writers](#wo-writers)) | existing | existing | existing + 409 `WORK_ORDER_LINKED_TO_PO` | implemented |
| GET | `/api/app/forecast/recommendation/unit` (existing) | Gains `revise_impact` (counts of BR13 and BR16 WOs; APPROVED and revision stages) | existing | 200 | existing | implemented |
| GET | `/api/app/forecast/recommendation/unit/purchase-totals` (existing) | Rows gain `po_state`, `linked_po_numbers[]`, `returned` (BR11, BR14); a returned DRAFT WO is a row too | existing | 200 | existing | implemented |
| GET | `/api/app/forecast/recommendation/unit/history` (existing) | Rows of the new event types `DRAFT_PO_WO_RETURNED` and `DRAFT_PO_ADJUSTED` | existing | 200 | existing | implemented |
| POST | `/api/app/purchase/po/recommendation-approval/preview` (existing) | `skipped[]` gains the cause `DRAFT_ADJUSTMENT_NOT_EXACT` | existing (`forecast:rm:approve`) | 200 | existing | implemented |
| POST | `/api/app/purchase/po/recommendation-approval/approve` (existing) | Adjusts the Draft POs of revised units (BR16); each unit result gains `adjusted_draft_pos[]` and `deleted_draft_po_slugs[]`; a unit whose adjustment does not convert exactly is `SKIPPED` with the new cause `DRAFT_ADJUSTMENT_NOT_EXACT` (also in the preview `skipped[]`) | existing (`forecast:rm:approve`) | 200 | existing | implemented |
| GET | `/api/app/me/notifications` (existing) | Rows of the new types; `recommendation_unit` (optional) | self-service (S01); the read filter of the new types ([Notifications](#notifications)) | 200 | existing | implemented |

Route order: `/:slug/signed-documents`, `/:slug/revisions`, `/:slug/work-order-returns`, and `/:slug/approval-progress` mount
in sub-routers before the `/:slug` handlers, as the PU1 sub-routers (`po.route.ts:79-92`).

## Approve with document

`POST /:slug/approve`, `multipart/form-data`. The route parses the form in the controller (`validate()` supports json, query,
and param only; precedent `term-document.controller.ts:15-31`) with a shared text schema.

| Part | JSON form of "empty" | Rule |
|---|---|---|
| `document` | missing part or an empty file → 422 `SIGNED_DOCUMENT_REQUIRED` | exactly one file. Type by content sniff (`lib/document-file.ts`, `detectDocumentFile`) limited to PDF, JPEG, PNG (WebP refused); else 422 `SIGNED_DOCUMENT_INVALID` (AB8). Size 1 byte to 50 MB; above → 413 `FILE_TOO_LARGE` (AC4). Two `document` parts → 422 `SIGNED_DOCUMENT_INVALID` |
| `expected_version` | missing → 400 | integer ≥ 1 (existing) |
| `idempotency_key` | missing → 400 | UUID, lowercased before the lookup and the hash (L469) |
| any other part | – | 400 (strict) |

Body limit (AC4, term-document precedent): `bodyLimit` of 50 MB + 1 MB on `POST /:slug/approve` and `POST /:slug/submit`; a
larger body answers 413 `FILE_TOO_LARGE` before the parse. The revision approve carries two files on a split, so its limit is
2 × 50 MB + 1 MB, and the service answers the same 413 `FILE_TOO_LARGE` for any single file above 50 MB. A file of 50 MB or less
with a wrong type answers 422 `SIGNED_DOCUMENT_INVALID`.

Response: the PO detail (`ResponsePurchaseOrderSchema`, existing), now with `signed_document`. The file name is stored as
`original_name` (at most 255 characters, control characters removed); the S3 key is server-generated (AB8).

`POST /:slug/submit` takes the same `document` part when the request is multipart; the other parts are the existing fields as text (`expected_version`, `expected_policy_revision`, `idempotency_key`). A JSON submit stays valid for the setting
on. With the setting off, a JSON submit or a multipart submit without `document` answers 422 `SIGNED_DOCUMENT_REQUIRED`.
With the setting on, a multipart submit with `document` answers 400 `SIGNED_DOCUMENT_NOT_EXPECTED` (no file is stored).

## Revision classification

`PATCH /:slug/amend` keeps its body (`amend.schema.ts`) and adds three optional split fields:

| Field | JSON form of "empty" | Rule |
|---|---|---|
| `split_lines` | absent = no split; `[]` → 400 | 1–100 rows of `{ item_slug, quantity }`, unique `item_slug`, quantity > 0 in the line precision |
| `split_charges` | absent or `[]` = every FIXED charge stays on PO A (BR28 default) | rows of `{ charge_slug, mode }`, unique `charge_slug`, `mode` = `KEEP_ON_A`, `MOVE_TO_B`, or `DIVIDE`; a slug that is not a FIXED charge of the PO → 400; only with `split_lines` |
| `terms_b` | absent = `{ "mode": "COPY_PATTERN" }` (BR24 default) | `{ mode: "COPY_PATTERN" }` or `{ mode: "MANUAL", payment_terms: [{ amount, due_date }] }` (1–20 rows, the amend payment-term row without `slug`); the server checks that the sum equals the PO B payable (422, the amend term rule); only with `split_lines` |

`split_lines` excludes every change field except `split_charges`, `terms_b`, `reason`, `expected_version`, and
`idempotency_key`; a mix answers 400 on `split_lines` (ui.md U8). `DIVIDE` gives PO B `round(amount × goods_B / (goods_A +
goods_B))` to the currency decimals and leaves the rest on PO A (AC38); the goods values are the values after the split. The server compares the request
with the stored PO under the PO lock and classifies it (S10; the client never sends a type or a flag):

| The request changes … | Outcome |
|---|---|
| any of: a line `unit_price`, `ordered_qty`, `unit_id`; `currency`; `exchange_rate`; `charges`; `no_additional_charges`; `vat_exempt`; `po_date`; `po_number_change`; `payment_terms` that change the supplier payable (BR20, ASSUMPTION-A2) | `PENDING` revision of type `AMEND` |
| only `expected_delivery_date`, notes, or `payment_terms` with the same supplier payable (BR20) | `APPLIED` at once with the next `revision_no` |
| `split_lines` | `PENDING` revision of type `SPLIT` |
| a field equal to the stored value | not a change; a request with no changed field answers 422 "Tidak ada perubahan pada PO" (existing) |

`sync_master_price` on a pending line is stored with the request and runs at the approve. A field that the amend today refuses
(paid term, currency lock, quantity floor) is refused at submit time with the existing code; the approve checks again (BR22).

The response is the PO detail plus `revision_outcome`: `{ revision_slug, type, status (APPLIED or PENDING), revision_no or null }`.
The detail of a pending outcome still shows the current values and `pending_revision` (AC28).

`PATCH /:slug/cancel` keeps its body (`expected_version`, `reason`, `cancellations[]`) and adds the required `idempotency_key`
(UUID). It stores a `PENDING` revision of type `CANCEL_REMAINDER` with the cancellations and changes no quantity (BR23, AC32).
Response: the PO detail with `revision_outcome`.

A PO with a `PENDING` revision refuses a request that would be a second waiting revision (an amend in the approval group, a
split, or a cancel) with 409 `PO_REVISION_PENDING` (BR21, AC29). An amend that applies at once (ETA, notes, same-payable terms)
stays allowed and gets the next `revision_no` (AC40). At the approve, the waiting revision runs on the current data: a field of
its stored request whose current value differs from the value at request time keeps the current value (the newer immediate
revision wins; [flow.md → Approve](flow.md#approve)).

## Revision read

`GET /:slug/revisions`: `items[]` of `{ slug, type, status, revision_no, reason, requested_by, requested_by_name,
requested_at, decided_by, decided_by_name, decided_at, close_reason, child_po: { slug, po_number } or null }`. `status` is
`PENDING`, `APPLIED`, `RETURNED`, or `WITHDRAWN`; `decided_*` names the actor who closed the row (approve, return, or withdraw);
`close_reason` is the return or withdraw reason, else `null`; at most 100 rows
per PO ([data.md](data.md#bounds)); no paging.

`GET /:slug/revisions/:revision_slug`: the row above plus:

| Field | JSON form | Source |
|---|---|---|
| `changes[]` | `{ group (HEADER, LINE, CHARGE, TERM), key, label, line_slug or null, before, after }`; `before` and `after` are a string, a number, a boolean, or `null` | `APPLIED`: `before_snapshot` vs `after_snapshot`. `PENDING`: the current PO vs the stored request, computed on read ([flow.md](flow.md#compare-view)) |
| `proposed` | the PO print model of the proposed state (header, lines, charges, terms) or `null` for `APPLIED`, `RETURNED`, `WITHDRAWN`, and `CANCEL_REMAINDER` | computed on read from the current PO and the request |
| `split` | `null` unless `type` = `SPLIT`: `lines[]` of `{ item_slug, item_name, unit, quantity_a, quantity_b }`, `charges[]` of `{ charge_slug, label, charge_type, mode, amount_a, amount_b }` (percent charges with `mode` `null`), `terms_b_mode` (`COPY_PATTERN` or `MANUAL`), `terms_b[]` of `{ percent_of_total, due_date, amount }`, `proposed_b` (print model) | the request; the term pattern of PO A or the manual terms |
| `proposed.charges[]`, `split.proposed_b.charges[]` | each row carries `category_slug`, `category_name`, `treatment`, `billed_by`; `category_name` is `null` when the charge category was deleted later | the charge category at read time |
| `viewer_can_decide` | boolean | `:approve` of the category, not act-as, not the requester or the PO creator |
| `viewer_can_withdraw` | boolean | `PENDING`, and the request key of the type (`:amend` or `:order`) of the category |

## Revision approve and return

`POST /:slug/revisions/:revision_slug/approve`, multipart:

| Part | Rule |
|---|---|
| `document` | required for `AMEND` and `SPLIT` (PO A); the rules of [Approve with document](#approve-with-document). Sent for `CANCEL_REMAINDER` → 400 `SIGNED_DOCUMENT_NOT_EXPECTED` |
| `document_b` | required for `SPLIT` (PO B, AC36); sent for another type → 400 `SIGNED_DOCUMENT_NOT_EXPECTED` |
| `idempotency_key` | UUID, lowercased |

The revision approve needs no `expected_version`: the PO runs on during the wait (BR21), so its version moves; the revision row
and the guards at apply time are the check (BR22). Response: the PO detail of PO A (with `split.family` after a split).

`POST /:slug/revisions/:revision_slug/return`, JSON: `reason` (1–500 characters after trim and control-character strip),
`idempotency_key`. Response: the PO detail.

## Revision withdraw

`POST /:slug/revisions/:revision_slug/withdraw`, JSON, strict: `reason` (1–500 characters after trim and control-character
strip; missing, `null`, or empty → 400), `idempotency_key` (UUID, lowercased). The requester or any other holder of the request
key of the type in the PO category may withdraw (BR29): `:amend` for `AMEND` and `SPLIT`, `:order` for `CANCEL_REMAINDER`;
otherwise 403 (AC42). The row must be `PENDING`, else 409 `PO_REVISION_NOT_PENDING` (AC42). The effect: `status` `WITHDRAWN`,
`decided_by`, `decided_at`, `close_reason`; a `REVISION_WITHDRAWN` history row; the PO data and version stay; the row leaves the
worklist (AC41). Act-as follows the request routes (allowed; the actor is the token account). Response: the PO detail.

## Work order return

`POST /:slug/work-order-returns/preview` and `POST /:slug/work-order-returns`, JSON, strict:

| Field | JSON form of "empty" | Rule |
|---|---|---|
| `expected_version` | – (required) | the draft version; another value → 409 `STALE_PURCHASE_ORDER_VERSION` |
| `work_order_ids` | `[]` → 400 | 1–100 unique WO ids; each must hold a Recommendation allocation on this draft, else 400 on `work_order_ids` |
| `reason` | missing, `null`, or empty after the strip → 400 (write only) | 1–500 characters (BR9) |
| `idempotency_key` | – (write only, required) | UUID, lowercased |

Permission (ARC record, T40): the return needs the `purchase:po:<category>:delete` key of the PO AND the write key of the
Recommendation category of each returned allocation (fail-closed; `draft-action.locks.shared.ts:136`). A holder of only one of
the two gets 403 and nothing changes.

Preview response: `work_orders[]` of `{ work_order_id, item_name, unit, allocated_qty, outcome (RETURNED or KEPT) }`,
`lines[]` of `{ line_slug, item_name, ordered_qty_before, ordered_qty_after, removed }`, `draft_deleted` (boolean). Write
response: `{ po: { slug, version or null, deleted }, returned_work_order_ids[], replayed }` (slugs and ids only, L648).

## Response fields (additive)

`ResponsePurchaseOrderSchema` and the approval row schema are not `.strict()`, so a new optional key is additive (H06, L034).
L675: run the golden fixture tests of the detail read before the hand-off.

| Field | Where | JSON form | Source |
|---|---|---|---|
| `revision_no` | detail, approval row | integer ≥ 0 | `purchase_orders.revision_no` |
| `signed_document` | detail | `null` (shown "Belum ada") or `{ slug, revision_no, original_name, mime_type, size_bytes, uploaded_by, uploaded_by_name, uploaded_at }` | the active row of `purchase_order_signed_documents` |
| `pending_revision` | detail, approval row | `null` or `{ slug, type, reason, requested_by, requested_by_name, requested_at, viewer_can_decide, viewer_can_withdraw }` | the `PENDING` row of `purchase_order_revisions` |
| `split` | detail | `null` or `{ base_number, suffix, family[] of { slug, po_number, status } }`, family ordered by suffix | `split_base_number`, `split_suffix` of the family |
| `items[].splittable_qty` | detail, `ORDERED` and `PARTIALLY_RECEIVED` only, else `null` | decimal string in the line unit | movable quantity ([flow.md → Split](flow.md#split)) |
| `recommendation_lines.<line slug>.source_units[].allocations[]` | detail, `DRAFT` only, else absent | `{ work_order_id, allocated_qty }`; `allocated_qty` is a decimal string in the line unit (allocated − cancelled through the frozen ratio) | the Recommendation allocations of the line (Kembalikan WO dialog, BR10) |
| `approval_kind` | approval row | `NEW_PO`, `REVISION`, `SPLIT`, `CANCEL_REMAINDER` | status `PENDING_APPROVAL` → `NEW_PO`; else the type of the pending revision |
| `revision_outcome` | amend and cancel responses only | see [Revision classification](#revision-classification) | the revision row written by the request |
| `revise_impact` | `GET unit` | `null` unless the unit is APPROVED or in revision: `{ linked_work_order_count, draft_adjust_work_order_count }` | [flow.md](flow.md#revise-and-the-wo-lock) |
| `po_state`, `linked_po_numbers`, `returned` | `unit/purchase-totals` rows | `po_state`: `LINKED`, `DRAFT_ADJUST`, `RETURNED`, or `null`; `linked_po_numbers`: array of strings; `returned`: `null` or `{ reason, actor_name, at, po_label }` | allocations and the WO change rows `PO_RETURNED` ([flow.md](flow.md#revise-and-the-wo-lock)) |

The detail keeps `version` unchanged (the lock counter; README BR18 of the challenge list, finding 4).

## Approval progress

`GET /:slug/approval-progress`: `steps[]` in this order, each `{ key, group, label, status (DONE, WAITING, PENDING, SKIPPED),
actor_name or null, at or null, detail or null }`. `group` is `RECOMMENDATION_APPROVAL` for the two signature steps of one
source unit (BR7: together the Recommendation Approval) and `null` for the other steps.

| `key` | Shown | `DONE` when | Actor and time |
|---|---|---|---|
| `PPIC_SIGNATURE` | a PO with a Recommendation allocation, one entry per source unit; `detail` = unit label | the MAKER row of the APPROVER row of the allocation exists | `signer_name`, `signed_at` of the MAKER row |
| `MANAGER_SC_SIGNATURE` | same, per source unit | the APPROVER row of the allocation exists | `signer_name`, `signed_at` of the APPROVER row |
| `SUBMIT` | always | the latest `purchase_approvals` row exists (a split PO B: its `SPLIT_CREATED` row) | `submitted_by`, `submitted_at` |
| `PO_APPROVAL_DOCUMENT` | always | the latest approval row is `APPROVED` and the PO has a signed document of `revision_no` 0; `WAITING` while `PENDING_APPROVAL`; `SKIPPED` for a PO Ordered before the release without a document (BR8) | `decided_by`, `decided_at`; `detail` = document name |
| `ORDERED` | always | `ordered_at` is set | `ordered_by`, `ordered_at` |

`SUBMIT` is `SKIPPED` for an `ORDERED` PO that has no approval row (T27 behavior): such a PO never went through a submit.

A step entry for a unit whose sign-off rows ended by a revise still shows the rows of the allocation (history, not the current
stage). The read is set-based: one query per source (D09); a PO has at most 100 lines, so at most 100 units.

## Blocker

New `cause` of the PU1 enum: `RECOMMENDATION_IN_REVISION`. Owner `PPIC` (added by PU2). New `action`: `WAIT_PPIC_REVISION`.
Submit refuses with the existing 422 `PO_INCOMPLETE`, missing key `items[<slug>].recommendation_revision` (BR15, AC21).
`details` keys (L676), one row per unit in revision:

| `cause` | Row per | `details` keys (JSON form) | Screen text (cause / owner / action) |
|---|---|---|---|
| `RECOMMENDATION_IN_REVISION` | unit | `unit_label` (string), `work_order_ids` (array of numbers, ascending) | "Menunggu revisi PPIC (<unit_label>)" / "PPIC" / "Tunggu persetujuan revisi Rekomendasi" |

`item_slugs[]` lists the draft lines that hold an allocation of a WO of that unit (ASSUMPTION-A1: every WO of the unit).

## History rows

New `PurchaseOrderChangeType` values, PO level (`po_item_id` null): `REVISION_REQUESTED`, `REVISION_RETURNED`, `REVISION_WITHDRAWN`, `SPLIT_APPLIED`,
`SPLIT_CREATED`, `WORK_ORDERS_RETURNED`, `DRAFT_ADJUSTED`. Existing `AMENDED`, `REMAINDER_CANCELLED`, and `APPROVED` rows gain
optional keys in `after`: `revision_no`, `revision_slug`, `signed_document_slug` (`signed_document_slug_b` on a split). Row
shapes: [data.md → History row shape](data.md#history-row-shape). The `timeline` of the detail maps the new types that an
Ordered PO can hold (`REVISION_REQUESTED`, `REVISION_RETURNED`, `REVISION_WITHDRAWN`, `SPLIT_APPLIED`, `SPLIT_CREATED`) and leaves out the draft types
(`WORK_ORDERS_RETURNED`, `DRAFT_ADJUSTED`), as PU1 does for `DRAFT_*` (H06).

## WO writers

| Writer | Change |
|---|---|
| General WO save (`rm-forecast.service.ts:277-353`), Prodev WO upsert, Discontinue save, Priority write (`recommendation.service.ts:307-360`) | After the WO row lock and the stage gate: a WO with an allocation (allocated − cancelled > 0) on a PO in `PENDING_APPROVAL`, `ORDERED`, or `PARTIALLY_RECEIVED` whose line has open quantity > 0 refuses a quantity or Priority change with 409 `WORK_ORDER_LINKED_TO_PO`, `details.po_numbers` (BR13, AC20) |
| Floor of the quantity (`assertNotBelowAllocated`, `rm-work-order.shared.ts:63-86`; recommendation BR16) | Σ(allocated − cancelled) over allocations on POs not `DRAFT` and not `CANCELLED`. Draft allocations leave the floor, because the approve of the revised unit cuts them (BR16, AC20, AC22). 422 `WORK_ORDER_BELOW_ALLOCATED` stays for the non-draft part |

## Notifications

`ResponseNotificationSchema` (`packages/shared/src/me/notification/notification.schema.ts`): new `type` values
`RECOMMENDATION_WO_RETURNED` ("WO dikembalikan Purchase") and `DRAFT_PO_ADJUSTED` ("Draft PO disesuaikan oleh revisi
Rekomendasi"). `po` stays an object: for the new types it holds the copy of the unit event (`po_slug`, `po_number`), so a row of
a deleted draft still parses. New optional `recommendation_unit`: `null` or `{ scope, planning_group, prodev_projection_slug,
month, year, label }` (set for the new types). Read filter (changes notification BR32 for one type): a
`RECOMMENDATION_WO_RETURNED` row shows while the token holds `forecast:rm:submit`; every other type keeps the PO category
read rule.

## Idempotency and resend

| Write | Identity of the first attempt | Resend |
|---|---|---|
| `POST /:slug/approve` | `purchase_order_decision_requests` (existing), scope `po:<po id>:approve:<actor id>`, `request_hash` = hash of `{ expected_version, document_sha256 }`, `response` = PO detail | same key and same file → the stored detail; another file or version → 409 `IDEMPOTENCY_CONFLICT`. The lookup runs before every state check, outside and again inside the lock (L232) |
| `POST /:slug/submit` (multipart) | same table, scope `po:<po id>:submit:<actor id>`; the hash adds `document_sha256` when a file is sent | as above |
| `PATCH /:slug/amend` (revision, split) | same table, scope `po:<po id>:amend:<actor id>` (existing); the hash covers the canonical body with `split_lines`, `split_charges` (sorted by slug), and `terms_b` | as above; a replay after the revision was decided still returns the first detail |
| `PATCH /:slug/cancel` | same table, scope `po:<po id>:cancel:<actor id>` (new action name), hash of the canonical body without the key (L452) | as above |
| `POST …/revisions/:revision_slug/approve` | same table, scope `po:<po id>:revision_approve:<actor id>` (93 characters with UUIDs, fits `VarChar(100)`), hash of `{ revision_slug, document_sha256, document_b_sha256 }` | as above |
| `POST …/revisions/:revision_slug/return` | same table, scope `po:<po id>:revision_return:<actor id>`, hash of `{ revision_slug, reason }` | as above |
| `POST …/revisions/:revision_slug/withdraw` | same table, scope `po:<po id>:revision_withdraw:<actor id>` (94 characters with UUIDs), hash of `{ revision_slug, reason }` (L452) | as above; a replay after a later approve of another revision still returns the first detail |
| `POST /:slug/work-order-returns` | `purchase_order_action_requests` (PU2), scope `po-wo-return:<actor id>`, hash of `{ slug, expected_version, work_order_ids sorted, reason }` | as above. A replay after the draft was deleted returns the stored result with `deleted: true` |
| previews and reads | none | – |

A refusal (400–422) rolls back with no key row, so a resend with the same key runs the checks again. The dialog renews the key
only after the user changes an input or a file (ui.md U16).

## Activity log

Each write writes one activity log row after the commit and only when `replayed` is false (S02, R002; the pattern of
`approval.controller.ts:58-65`). The full values stay in the history rows and unit events (S17).

| Write | `activity` | Description (Indonesian) |
|---|---|---|
| approve | `UPDATE` | "Purchase Order disetujui <slug> dengan dokumen TTD CSCO" |
| submit (publish) | `UPDATE` | existing text plus " dengan dokumen TTD CSCO" when a file was stored |
| amend | `UPDATE` | "Revisi PO <slug> berlaku Rev <n>: <fields>" or "Revisi PO <slug> diajukan (<type>)" |
| cancel | `UPDATE` | "Pembatalan sisa PO <slug> diajukan" |
| revision approve | `UPDATE` | "Revisi PO <slug> disetujui Rev <n>" or "PO <slug> dipisah ke <B number>" |
| revision return | `UPDATE` | "Revisi PO <slug> dikembalikan" |
| revision withdraw | `UPDATE` | "Revisi PO <slug> ditarik (<type>)" |
| work order return | `UPDATE` (or `DELETE` when the draft is deleted) | "WO dikembalikan ke PPIC dari <slug>: <ids>" |

One action writes one activity log row. The description of the Recommendation approve (draft adjustment, BR16) names the
adjusted and the deleted draft slugs in that one row.

A cancel request (`PATCH /:slug/cancel`, revision type `CANCEL_REMAINDER`) does not lower `open_qty` until the Approver PO
approves it. After a resend, the cancel dialog shows the line as still open.

The previews write no activity log; each preview handler is named `previewHandler` (R002 exemption,
`apps/api/scripts/conventions/r002-log-activity.ts:23-25`).

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 400 | `VALIDATION_ERROR` | strict schemas; reason bounds; `split_lines` mixed with other fields | implemented |
| 400 | `SIGNED_DOCUMENT_NOT_EXPECTED` | a document part sent where none is expected: the submit with the approval setting on, `document` on a `CANCEL_REMAINDER` approve, `document_b` on a type other than `SPLIT`; no file is stored | implemented |
| 403 | `FORBIDDEN` | missing category key; the submitter or creator approves a PO, or the requester or PO creator decides a revision (AB1); act-as on a decision (AB5); a withdraw without the request key of the type (AC42) | implemented |
| 404 | `NOT_FOUND` | unknown PO, revision, or document slug; a PO outside every read category of the actor (S05) | implemented |
| 409 | `IDEMPOTENCY_CONFLICT` | same key, other body or file | implemented (existing code) |
| 409 | `STALE_PURCHASE_ORDER_VERSION` | `expected_version` differs (approve, submit, amend, cancel, and the WO return `POST /:slug/work-order-returns`; the revision return, approve, and withdraw carry no version) | implemented (existing code) |
| 409 | `PURCHASE_ORDER_INVALID_STATUS` | approve of a PO that is not `PENDING_APPROVAL` (existing) | implemented (existing code) |
| 409 | `PO_REVISION_PENDING` | a second waiting revision: an amend in the approval group, a split, or a cancel while a revision waits (AC29); an immediate amend is not refused (AC40) | implemented |
| 409 | `PO_REVISION_NOT_PENDING` | approve, return, or withdraw of a revision that is `APPLIED`, `RETURNED`, or `WITHDRAWN` (AC42) | implemented |
| 409 | `PO_REVISION_GUARD_FAILED` | a guard of the amend, cancel, or split fails at the approve on the current data; `details.code` and `details.message` carry the guard (AC31) | implemented |
| 409 | `WORK_ORDER_RETURN_INVALID_STATUS` | a return on a PO that is not `DRAFT` (AC15) | implemented |
| 409 | `RECOMMENDATION_WO_ALLOCATION_EXCEEDED` | Recommendation approve: an adjusted WO sum above its approved quantity after the writes (defect guard, BR17; no valid input reaches it) | implemented |
| 409 | `WORK_ORDER_LINKED_TO_PO` | a WO writer on a WO locked by BR13 (AC20) | implemented |
| 413 | `FILE_TOO_LARGE` | a multipart body above the route limit, or one file above 50 MB (AC4) | implemented (existing code) |
| 422 | `SIGNED_DOCUMENT_REQUIRED` | approve without `document`; split approve without `document_b`; setting-off submit without `document`; bulk submit draft with the setting off | implemented |
| 422 | `SIGNED_DOCUMENT_INVALID` | a type other than PDF, JPEG, PNG by content; two files in one part (AB8) | implemented |
| 422 | `PO_INCOMPLETE` | completeness gate (existing, AC6), now with `items[<slug>].recommendation_revision` (AC21) | implemented (existing code) |
| 422 | `PO_SPLIT_QTY_EXCEEDED` | a "Qty ke PO B" above the movable quantity; `details.lines[]` `{ item_slug, max_quantity }` (AC33) | implemented |
| 422 | `PO_REVISION_LIMIT` | the PO already holds 100 revisions ([data.md → Bounds](data.md#bounds)) | implemented |
| 422 | `PO_SPLIT_LETTER_LIMIT` | the family already uses the letter `Z` | implemented |
| 422 | `PO_SPLIT_NUMBER_LOCKED` | a `po_number_change`, or a `po_date` change that renumbers, on a PO of a split family ([flow.md](flow.md#split-numbering)) | implemented |

## Consumers

| Endpoint | Consumers |
|---|---|
| `POST /:slug/approve`, `GET /:slug/approval-preview` (existing, unchanged) | Setujui PO dialog |
| `POST /:slug/submit`, `POST /bulk-submit` | Terbitkan PO dialog; PO list bulk action |
| `GET /:slug/signed-documents`, `…/download` | Document card "Lihat", Riwayat Dokumen panel |
| `GET /:slug/approval-progress` | Section "Progres Persetujuan" |
| `PATCH /:slug/amend` | Ubah PO sheet |
| `PATCH /:slug/cancel` | Batalkan Sisa dialog |
| `GET /:slug/revisions`, `GET /:slug/revisions/:revision_slug` | Section "Revisi PO", Perbandingan Revisi panel, Setujui Revisi dialog, proposed print |
| `POST …/approve`, `POST …/return` (revision) | Setujui Revisi and Kembalikan Revisi dialogs |
| `POST …/withdraw` (revision) | Tarik Revisi dialog |
| `POST /:slug/work-order-returns/preview`, `POST /:slug/work-order-returns` | Kembalikan WO ke PPIC dialog |
| `GET /:slug`, `GET /approvals`, `GET /:slug/history` | PO detail, approval inbox, Riwayat |
| `revise`, `unit`, `unit/purchase-totals`, `unit/history`, WO writers | Recommendation unit panel, Mulai Revisi dialog, WO edit |
| `recommendation-approval/preview`, `recommendation-approval/approve` | Setujui dialog of the Recommendation (existing) |
| `GET /api/app/me/notifications` | Bell popover |

## Contract compatibility

| Change | Breaking (H06) | Note |
|---|---|---|
| `POST /:slug/approve` from JSON to multipart with a required file | yes: a deployed web build sends JSON and gets 422. Deploy API and web together | README BR2 |
| `PATCH /:slug/cancel` requires `idempotency_key`; the effect becomes a pending revision | yes (deploy together) | README BR23 |
| `PATCH /:slug/amend` can answer a pending outcome | no on the wire (the response stays a PO detail; `revision_outcome` is additive); the behavior changes, so deploy together | README BR20 |
| New response keys | no (non-strict objects) | L675 |
| New enum values (change types, unit event types, notification types, WO change type, blocker cause and action, revision enums) | yes for a deployed web build that parses a closed enum (unit history, notifications, blockers): deploy API and web together | D06 parity |
| Removal of 409 `RECOMMENDATION_HAS_OPEN_PO` from revise | no (one error case less); the web keeps the mapping until the plan removes it | README BR12 |

## Permission key descriptions

No new key. The plan updates two descriptions in `permissions.ts` (UI text of the role screen): `:approve` "Approve atau minta
koreksi Purchase Order <kategori>, setujui revisi, split, dan pembatalan sisa"; `:amend` "Ajukan, tarik revisi, dan split PO terbit
<kategori>"; `:order` adds "ajukan dan tarik pembatalan sisa".

## Postman

Done at T81: the collection holds the folder `Purchase / PO / Transaction control`, the changed items, and the new error codes
(L593). T79 removed `RECOMMENDATION_HAS_OPEN_PO`, its details schema, and the old JSON approve body, so the collection has no
"409 RECOMMENDATION_HAS_OPEN_PO" example and no JSON approve body. Folder `Purchase / PO /
Transaction control`: `POST /:slug/approve` (multipart example with `document`), `GET /:slug/signed-documents`,
`GET /:slug/signed-documents/:document_slug/download`, `GET /:slug/approval-progress`, `GET /:slug/revisions`,
`GET /:slug/revisions/:revision_slug`, `POST /:slug/revisions/:revision_slug/approve` (multipart, `document`, `document_b`),
`POST /:slug/revisions/:revision_slug/return`, `POST /:slug/revisions/:revision_slug/withdraw`, `POST /:slug/work-order-returns/preview`, `POST /:slug/work-order-returns`.
Update the existing items `PATCH /:slug/amend` (split example with `split_lines`, `split_charges`, `terms_b`), `PATCH /:slug/cancel` (`idempotency_key`),
`POST /:slug/submit` (multipart example for the setting off), and add the new error codes (L593). Check:
`bun run --cwd apps/api postman:validate`.

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-29 | Design of PU3: approve and setting-off submit with the signed document, document reads, approval progress, revisions (classification, approve, return, withdraw, compare), split with charge and term choices, cancel as a revision, WO return, revise without the open-PO block, WO lock, draft adjustment, new notifications | yes (approve, cancel, enums): deploy API and web together | [Plan](../../../plans/2026-12-29-purchase-transaction-control.md); implemented, records closed at T81 |
| 2026-12-29 | T79: `RECOMMENDATION_HAS_OPEN_PO`, its details schema, and the old JSON approve schema removed | yes (deploy together) | T79 |
