# Forecast — Recommendation approval — API

After the contract lock, the source of truth is `@erp/shared` and the route files. This file lists
endpoints, permissions, and error cases. It does not copy Zod fields. Error envelope and codes:
`apps/api/docs/ERROR_HANDLING.md`. Rules and examples: [README.md](README.md). Screens: [ui.md](ui.md).

Two backend folders own the endpoints. The reason is the owner of each invariant (D12–D14):

| Folder (new) | Base path | Owns |
|---|---|---|
| `apps/api/src/modules/application/forecast/recommendation/` | `/api/app/forecast/recommendation` | unit reads, Priority, submit, revise, reject, confirm empty |
| `apps/api/src/modules/application/purchase/po/recommendation-approval/` | `/api/app/purchase/po/recommendation-approval` | the approve and its preview: one transaction that signs, approves the WOs, and creates the Draft POs |

The approve lives in `purchase/po/` because it creates Draft POs and runs the PO rules. It reaches the sign-off gate
through the declared edge E2 (ADR 0030, prefix `purchase/po/` → `forecast/internal/sign-off/`). It also needs the WO
helpers of `forecast/rm/internal/rm-work-order.shared.ts`, which only `purchase/po/candidates/` may import today
(edge E3). The design adds the edge E7: `purchase/po/recommendation-approval/` → that file. The planning group
move gate adds E8 (`item/` → `forecast/internal/sign-off/`). The record is [README.md](README.md#sop-decisions).

## Keys

`packages/shared/src/rbac/permissions.ts` gets two keys (`backend-auth` checklist A):

| Key | Leaf | Label (Indonesian) |
|---|---|---|
| `forecast:rm:submit` | `forecastRm.submit` | Ajukan dan revisi Rekomendasi RM, atur Priority WO |
| `forecast:rm:approve` | `forecastRm.approve` | Setujui, tolak, dan konfirmasi kosong Rekomendasi RM |

Who may do what, per source of WO (Q36, A13):

| Action | General (RM per group) | Prodev | Discontinue |
|---|---|---|---|
| Edit the WO quantity | `forecast:rm:workorder-write` | `prodev:manage` | `forecast:rm:workorder-write` |
| Discard a WO | – (reset: `forecast:rm:workorder-write`) | `prodev:manage` | `forecast:rm:workorder-write` |
| Set Priority, submit, revise | `forecast:rm:submit` | `forecast:rm:submit` | `forecast:rm:submit` |
| Approve, reject, confirm empty, month list | `forecast:rm:approve` | `forecast:rm:approve` | `forecast:rm:approve` |
| Read the unit panel | `forecast:rm:read` | `prodev:read` | `forecast:rm:read` |

- `forecast:rm:submit` and `forecast:rm:approve` cover every scope of unit for the actions, the preview, and the
  month list (A13). The unit read allows any of the read key of the scope or either new key. The service checks the
  scope key from the `kind` of the request **before** it looks up the unit id, so a Projection that does not exist and a
  Projection the user may not read both answer 403 (S3-R2-F5, S05, AC50). Only a holder of a key of the scope gets 404 for an unknown
  id. A user without any of these keys gets 403 for any unit id (AB10).
- The old Prodev sign-off routes (`prodev/sign-off/sign-off.route.ts:15-16`) keep `prodev:manage` for legacy units.
- `forecast:rm:finalize` keeps only the period lock. The sign routes of wo-signature keep it for legacy units.
- The six keys `purchase:po:<fragrance|local|import>:candidate-approve` and `:candidate-correction`
  (`permissions.ts:161-162,173-174,188-189`) stay in the registry. They open legacy units only while BR27 holds. A
  later chore removes them (Q38).
- Cross-track item: the `fe` track adds both new keys to `SCOPE_DEFINITIONS` of
  `apps/web/src/features/rbac/permission/permission-scopes.ts`, or the test "covers the static registry without
  falling back to unknown" fails (`backend-auth` checklist A, step 7).
- **Provisioning.** A permission lives on a Role, not on a Position. The RBAC seed
  (`apps/api/prisma/seed-data/rbac.ts:79-87`) creates a role with empty permissions and never edits an existing role.
  The release runbook therefore grants the keys in the RBAC editor: `forecast:rm:submit` (with
  `forecast:rm:read`, `forecast:rm:workorder-write` and, for Prodev WOs, `prodev:manage` and `prodev:read`) to the PPIC
  role, and `forecast:rm:approve` with `forecast:rm:read` (and `prodev:read` for the Prodev screen) to the Manager SC
  role. The read key is part of the grant because every screen guard needs it: the RM route requires
  `forecast:rm:read` (`apps/web/src/app/(application)/forecast/rm.tsx:29`), so a Manager SC with only
  `forecast:rm:approve` cannot open the screen or the Sheet (S4-R2-F6). A system position passes every check and needs
  nothing. A role that holds both keys signs both levels (Q11).

## Endpoints

`unit` in a query or body is the triple `kind`, `key`, and the period (`month`, `year`). `kind` is
`RM_GROUP`, `PRODEV`, or `DISCONTINUE`. `key` is the group code (`FFO`, `FP_IMPORT`, `FP_LOCAL`,
`TESTER`), the Projection id, or the literal `DISCONTINUE`: the natural key of wo-signature
[api.md](../wo-signature/api.md#workflow-change-2026-11-24-br21br30). The schemas validate the shape of `key` per `kind`.
Every body schema is strict: an unknown field answers 400 (AB1). Every new route validates with status 400,
because the ACs of the README name 400 (AC18, AC24). A list of units holds no duplicate unit (400, AC38).

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/api/app/forecast/recommendation/unit?kind&key&month&year` | Unit panel read: `flow`, `stage`, `empty`, `blockers[]`, `totals`, `fingerprint`, `maker`, `approver` (each with its sign-off id), the reject note (screens: unit panel, print) | `requireAnyPerm(forecast:rm:read, prodev:read, forecast:rm:submit, forecast:rm:approve)`; the service checks the scope | 200 | 400, 401, 403, 404 | planned |
| GET | `/api/app/forecast/recommendation/unit/draft-pos?kind&key&month&year&page&take` | Draft POs per WO (BR22): one row per allocation, with `po_slug`, `po_number` (null for a draft), `po_category` (the key category of the PO, so the screen checks `purchase:po:<category>:read` before it draws a link), `supplier_name`, `po_status`. `page` and `take` (default 20, max 100) with the paged envelope of `CONVENTIONS.md` | same | 200 | 400, 401, 403, 404 | planned |
| GET | `/api/app/forecast/recommendation/unit/history?kind&key&month&year&page&take` | Activity history of the unit (BR22), newest first. See [History events](#history-events) | same | 200 | 400, 401, 403, 404 | planned |
| GET | `/api/app/forecast/recommendation/units?months&filter&cursor&limit` | Units of the months of the Sheet. `months` is a list of `month-year` pairs, at most 12. `filter` is the tab: `ALL` (default), `READY`, `EMPTY`, `NOT_READY`, `DONE`. The server applies the filter **before** the limit and pages by `cursor` (opaque, keyset on year, month, kind, key). `limit` is at most 200 (default 50). One row per unit: the unit, `stage`, `empty`, `fingerprint`, `lifecycle_id`, the active sign-off ids, `work_order_count`, `priority_count`, `non_priority_count`, all `blockers[]`, `maker`, `draft_po_count`, `ready`. The response also holds `next_cursor` (null at the end) and `counts` for every tab over all pages. `READY` = WAITING_APPROVAL, in the new flow, with no cause that blocks the approve (`SUPPLIER_MISSING`, `RATE_MISSING`, `RM_PERIOD_FINALIZED`). `EMPTY` = `empty` and not confirmed. `DONE` = APPROVED or CONFIRMED_EMPTY | `forecast:rm:approve` | 200 | 400, 401, 403 | planned |
| PATCH | `/api/app/forecast/recommendation/work-orders/priority` | Set the Priority of WOs of one unit, one or many (BR3). Body: `unit`, `rows[]` (`work_order_id`, `expected_version`), at most 500, `priority`. Every WO id must belong to `unit`, checked after the lock (AB7) | `forecast:rm:submit` | 200 | 400, 401, 403, 404, 409, 422 | planned |
| POST | `/api/app/forecast/recommendation/submit` | PPIC submit, level 1 (BR5, BR6). Body: `idempotency_key`, `unit`, `fingerprint`, `lifecycle_id` (null when the unit has no sign-off row) | `forecast:rm:submit` + `forbidActAs` | 201 (200 on replay) | 400, 401, 403, 409, 422 | planned |
| POST | `/api/app/forecast/recommendation/revise` | PPIC starts a revision of an APPROVED unit (BR15, BR16). Body: `idempotency_key`, `unit`, `approver_sign_off_id` | `forecast:rm:submit` (act-as allowed, Q39) | 200 | 400, 401, 403, 409 | planned |
| POST | `/api/app/forecast/recommendation/reject` | Manager SC rejects units (BR13). Body: `idempotency_key`, `units[]` (`unit`, `fingerprint`, `maker_sign_off_id`), `reason` | `forecast:rm:approve` + `forbidActAs` | 200 | 400, 401, 403, 409 | planned |
| POST | `/api/app/forecast/recommendation/confirm-empty` | Manager SC confirms empty units (BR14). Body: `idempotency_key`, `units[]` (`unit`, `fingerprint`, `lifecycle_id`), all in one month (400 otherwise, AC20e) | `forecast:rm:approve` + `forbidActAs` | 200 | 400, 401, 403, 409, 422 | planned |
| POST | `/api/app/purchase/po/recommendation-approval/preview` | Read-only plan of an approve. Body as the approve without `idempotency_key` and `grouping`. Writes nothing. A POST because the body holds up to 200 units | `forecast:rm:approve` | 200 | 400, 401, 403, 413, 422, 429 | planned |
| POST | `/api/app/purchase/po/recommendation-approval/approve` | Manager SC approve, level 2, and the Draft POs (BR7–BR12). Body: see [Approve body](#approve-body) | `forecast:rm:approve` + `forbidActAs` | 200 | 400, 401, 403, 409, 413, 422, 429 | planned |

### Approve body

`idempotency_key` (UUID), `grouping` (`MERGE` or `SEPARATE`, required when the two counts differ), and `units[]`. Each entry is one of two kinds, chosen by `mode` (a discriminated union, S1-R2-F6, S2-R2-F6, S3-R2-F3):

| `mode` | Fields | For |
|---|---|---|
| `SIGNED` | `unit`, `fingerprint`, `maker_sign_off_id` (required, the active level-1 sign-off the screen read) | A unit with a WO above 0 in WAITING_APPROVAL |
| `EMPTY` | `unit`, `fingerprint` (the empty fingerprint), `lifecycle_id` (null when the unit has no row). No `maker_sign_off_id`: an empty unit has no level 1 (BR14) | A unit without a WO above 0. All `EMPTY` entries of one request are in one month (400 otherwise, AC44) |

The server decides the real class of each unit. An entry whose `mode` does not match the unit is not trusted. A
`SIGNED` entry whose sign-off id is not the active one gets the cause `SIGN_OFF_STALE`. An `EMPTY` entry for a unit with
a WO above 0 gets the cause `NOT_EMPTY` ([flow.md](flow.md#approve-algorithm)). There is no `include_empty` field. The screen adds `EMPTY` entries
when the user ticks "Konfirmasi juga n unit kosong", and the entries come from `GET units?filter=EMPTY`. A DRAFT unit
with WOs has no active level-1 sign-off, so the screen does not send it (BR8): the dialog lists it as "Belum diajukan PPIC".

Consumers: the unit panel (`GET unit`, `draft-pos`, `history`, `submit`, `revise`, `reject`, `confirm-empty`,
`approve`, `preview`), the Sheet (`GET units`, the same actions), the row and selection menus
(`PATCH priority`), and the print (`GET unit`). No endpoint lacks a consumer.

**Limits (S15, S22).** A request holds at most 200 units, else 400. A request of several units holds at most 2000 WOs,
else 422 `RECOMMENDATION_BATCH_TOO_LARGE`. A request of one unit has no WO bound (A15, AC54). Nothing changes on any of
these (AB11). The body size limit of the route is 64 KiB (`bodyLimit` with `PayloadTooLargeError`, the pattern of
`stock-document.route.ts:19`): a larger body answers 413 `PAYLOAD_TOO_LARGE` before the validation runs. Preview and
approve have a per-actor rate limit of 10 requests per minute (`rateLimiter`, namespace `recommendation-approval`), on
top of the global limiter of 100 per 15 seconds in production (`app.ts:99-110`); the 429 envelope is the existing one.
"Setujui Semua yang Siap" reads the ready units from `GET units?filter=READY` in pages, and the screen builds the
first batch from them: at most 200 units and 2000 WOs, and at least one unit. The dialog says the rest needs a
second action. The next action reads the list again, and the units that the first run approved are no longer `READY`
(AC43).

### Request errors and unit causes

Two kinds of failure exist (S3-R2-F9). A **request error** applies to the whole request. The status is the HTTP
status, and nothing changes: 400 (a bad body, a duplicate unit, more than 200 units, two months in `EMPTY` entries),
401, 403 (no key, act-as, scope), 413, 422 `RECOMMENDATION_BATCH_TOO_LARGE`, 429, 503 `RECOMMENDATION_NOT_RELEASED`, 409
`RECOMMENDATION_IDEMPOTENCY_CONFLICT`, and 409 `RECOMMENDATION_GROUPING_REQUIRED`. A **unit cause** applies to one unit.
It appears only in a multi-unit request, as `cause` of a `SKIPPED` unit, and the other units go on. The causes are in
the table of [Request and response shape](#request-and-response-shape).

### Single-unit rule

Each action endpoint takes one or many units (`submit` and `revise`: exactly one). When the body holds one
unit and that unit is refused, the response carries the error status of the unit (AC8 409, AC20 422).
When the body holds several units, the response is 200 and carries one result per unit (BR8): a refused
unit gets `result = SKIPPED` and its `cause`. The other units are processed.

### Request and response shape

The schemas live in `@erp/shared`. This table names what each screen needs.

| Endpoint | Response carries |
|---|---|
| `GET unit` | `flow`, `stage`, `empty`, `fingerprint`, `lifecycle_id`, `totals` (`work_order_count`, `priority_count`, `non_priority_count`), `maker`, `approver` (`sign_off_id`, signer, signature, `signed_at`, `is_empty_confirmation`), `reject_note`, `blockers[]` |
| `GET units` | `units[]` (the row of the endpoint table), `next_cursor`, `counts` (`all`, `ready`, `empty`, `not_ready`, `done`, over all pages). The row has the `fingerprint`, the `lifecycle_id`, and the active sign-off ids that a bulk action needs |
| `blockers[]` | `cause` (code), `owner` (code), `action` (code), `rows[]` for a list cause (item, `cause`). All causes of the unit, not only the first |
| `PATCH priority` | `updated_count`, `rows[]` (`work_order_id`, new `version`) |
| `submit` | `unit`, `stage` (`WAITING_APPROVAL`), `maker_sign_off_id` (the new level-1 row), `replayed` |
| `revise` | `unit`, `stage` (`REVISION_REQUIRED`), `ended_sign_off_ids[]` (the two rows that the revise ended), `reset_work_order_count`, `replayed`. It creates no sign-off row |
| `reject`, `confirm-empty` | `results[]` (`unit`, `result`, `cause`), `rejected_count` or `confirmed_empty_count`, `skipped_count`, `replayed` |
| `preview` | `unit_count`, `work_order_count`, `merge_po_count`, `separate_po_count`, `grouping_required`, `empty_unit_count`, `skipped[]` (`unit`, `cause`), `min_buy_notes[]` (item, quantity, `min_buy`) |
| `approve` | `results[]` (`unit`, `result`, `cause`, `draft_pos[]`), `approved_count`, `already_approved_count`, `confirmed_empty_count`, `draft_po_count`, `skipped_count`, `replayed`. A `draft_pos` entry holds `po_slug`, `po_category`, and `supplier_name`, so the screen checks the read key of the category before it draws a link |

- `result`: `APPROVED`, `CONFIRMED_EMPTY`, `REJECTED`, `ALREADY_APPROVED`, `SKIPPED`. Exported by `@erp/shared`.
- `cause` (stable codes): `LEGACY`, `WRONG_STAGE` (with `current_stage`), `SIGN_OFF_STALE`, `RM_PERIOD_FINALIZED`,
  `SUPPLIER_MISSING`, `SUPPLIER_CHANGED`, `RATE_MISSING`, `OPEN_PO`, `NOT_EMPTY`, `EMPTY`, `ALREADY_APPROVED`.
- `replayed` is one field of the whole response, not of a unit. It is true when the server returned the stored first
  result of the same key ([flow.md](flow.md#replay-and-idempotency)). The stored result keeps the `draft_pos` of the first
  run, also after Purchase deleted a draft (AC16c).
- Counts: `approved_count` counts the units approved by this call. A unit that a new key finds already approved counts
  in `already_approved_count` and adds 0 to `draft_po_count`. A replay with the same key returns the counts of the
  first run. `draft_po_count` counts the Draft POs that this call created. A skipped unit counts in `skipped_count` only.
- `409 RECOMMENDATION_HAS_OPEN_PO` carries `blocking_pos[]`: `po_number` (or null for a Draft), `supplier_name`,
  `status`, `open_qty` (AC21).
- `422 RECOMMENDATION_SUPPLIER_MISSING` (submit, and a single-unit approve) and the cause `SUPPLIER_MISSING`
  (a unit in a multi-unit approve or in the preview) carry `rows[]`: `item_id`, `sku`, `name`, `cause` (AC5).

### History events

The history read merges three append-only sources and sorts by `occurred_at desc, id desc`. No source depends on a
Draft PO or an allocation that still exists (S1-R2-F7, R9):

| `event` | Source | Reference |
|---|---|---|
| `SUBMITTED`, `APPROVED`, `REJECTED` (with the note), `REVISED`, `EMPTY_CONFIRMED`, `EMPTY_ENDED` | the sign-off rows of the unit (never deleted) | sign-off id |
| `WO_CREATED`, `WO_QUANTITY_UPDATED`, `WO_PRIORITY_UPDATED`, `WO_APPROVED`, `WO_RESET` | `rm_work_order_changes` of the WOs that are in the unit now. The `PO_ALLOCATED` rows of this table are not read here | work order id |
| `DRAFT_PO_CREATED`, `PO_ALLOCATED`, `DRAFT_PO_DELETED` (with the reason), `WO_MOVED_OUT`, `WO_MOVED_IN` | `recommendation_unit_events` found by the unit shape stored in each row | `po_slug`, `po_number`, `supplier_name`, or the work order id |

The approve writes the `DRAFT_PO_CREATED` rows. The commercial approval of the PO writes the `PO_ALLOCATED` rows (one
per PO and unit, with the PO number). The draft delete writes the `DRAFT_PO_DELETED` rows with the reason. A planning
group move writes `WO_MOVED_OUT` for the origin unit and `WO_MOVED_IN` for the destination unit. A Draft PO replace
changes none of these rows. The WO events follow the WO to its new unit, and the move rows show the transfer in both
units (AC47, AC48).

## Changed behavior of existing endpoints

Additive only (H06), except the rows marked yes. No endpoint is renamed, so there is no field to keep or drop (L516).

| Endpoint | Change | Breaking |
|---|---|---|
| `GET /api/app/forecast/rm`, `GET /api/app/prodev/projections/:id/recommendation`, `GET /api/app/forecast/discontinue/materials` | Each row adds `work_order_priority` and `has_allocation` (true when the WO holds an allocation with `allocated_qty` above `cancelled_qty`, BR16, AC52). Each list adds the query `priority` | no |
| Work Order save and reset (General), Prodev upsert and discard, Prodev corrections, Discontinue save | The writer gate admits DRAFT, REVISION_REQUIRED, and CONFIRMED_EMPTY units of the new flow and refuses the other two with 409 `RECOMMENDATION_LOCKED`. The allocation guard becomes the below-allocated rule: 422 `WORK_ORDER_BELOW_ALLOCATED` ([flow.md](flow.md#wo-writer-guards)). A save with quantity above 0 in a CONFIRMED_EMPTY unit ends the confirmation (BR14b) | no |
| Item save that moves the planning group (`item.service.ts:688-757`) | Refused with 409 `RECOMMENDATION_LOCKED` when the origin or the destination unit is WAITING_APPROVAL or APPROVED (A14) | no |
| Maker and approver sign and revoke of wo-signature (`.../sign-off`, `.../sign-off/approver`, and the Prodev copies), and the `approvers` read of Kandidat WO | 409 `RECOMMENDATION_FLOW_UNIT` for a unit of the new flow, 409 `RECOMMENDATION_LEGACY_CLOSED` for a finished legacy unit ([Legacy endpoints](#legacy-endpoints)). The `approvers` read omits these units | no |
| Candidates WO approve (single and bulk), correction save and delete, add-to-draft, and the Forecast RM routes `POST /workorder/:item_id/approve`, `PUT` and `DELETE /workorder/:item_id/correction` (`rm-forecast.route.ts:113-134`) | 409 `RECOMMENDATION_FLOW_UNIT` for a WO of a new-flow unit (BR21, AC28). A bulk row fails with the same code. For an unfinished legacy unit they work. For a finished legacy unit, 409 `RECOMMENDATION_LEGACY_CLOSED` (BR27) | yes for a deployed web build: `PurchaseRmCandidateBulkApproveCode` gains the codes. Deploy API and web together |
| PO cancel (`po.service.ts:1634-1700`, the allocation cancel in `allocation_cancellations`) | `cancel_qty` stays in the PO line unit. The service converts it to the item unit with the line ratio before it compares with `allocated_qty` and before it stores `cancelled_qty` (A24, AC23f). A line without a ratio uses factor 1 | yes in effect for a line with another unit than the item: the stored allocation cancel changes. Rows already stored do not change |
| Draft create, draft replace, supplier compare draft | An allocation of a new-flow WO that the PO does not hold yet, or a higher `allocated_qty`, answers 409 `RECOMMENDATION_FLOW_UNIT`. A replace that drops or lowers a Recommendation allocation, or adds any other allocation to a Recommendation line, answers 409 `RECOMMENDATION_ALLOCATION_LOCKED` (BR28, AC41, AC41b). A replace that keeps them unchanged passes and keeps the link | no |
| Draft delete and PO commercial approval | The delete writes `DRAFT_PO_DELETED` rows. The approval writes `PO_ALLOCATED` rows ([History events](#history-events)) | no |
| Add-to-draft target search (`findMergeDrafts`) | Skips a Draft PO that holds a Recommendation allocation | no |
| `DELETE /api/app/purchase/po/:slug` (`deleted-draft.route.ts:17`) | `reason` becomes required when the draft holds a line with a Recommendation allocation. Answer 400 without it (BR17, AC24). The request schema is unchanged (`po.schema.ts:278-281`); the service checks it. The detail response adds `has_recommendation_lines` | no |
| `GET /api/app/purchase/po/:slug` | Adds one optional PO-level map `recommendation_lines`, keyed by the line slug: `priority` and `source_units[]` (unit label, WO ids). The line schema is strict (`po.schema.ts:390-424`), so the fields do not go on the line. The map follows `item_quantities` and `item_extras` | no |
| PO writers that run S4-1 BR11 (`assertNoActivePoLineForItem`, `po.service.ts:1330`; the replace call `:1878-1883`; the amend call `amend.service.ts:176`) | Lines that hold a Recommendation allocation are outside the check on both sides (BR26, AC33, AC34, AC34b) | no |

### Legacy endpoints

The old endpoints keep their keys. This table lists each one with its key, its category scope, and its closing
condition (S3-R2-F4, S2-R2-F10, R3, R11). Every one checks the unit of its own WO (BR27): it works only for a legacy unit
that is not finished. A new-flow unit answers 409 `RECOMMENDATION_FLOW_UNIT`. A finished legacy unit answers 409
`RECOMMENDATION_LEGACY_CLOSED`. A test per endpoint covers 401, 403, a new-flow unit, a finished legacy unit, and an
unfinished legacy unit.

| Endpoint | Key (unchanged unless marked) | Category scope | Closing condition |
|---|---|---|---|
| `GET /api/app/purchase/po/candidates/<category>` | **changed**: any of `forecast:rm:submit`, `forecast:rm:approve`, `purchase:po:<category>:candidate-approve`, `purchase:po:<category>:candidate-correction`. `purchase:po:<category>:read` alone answers 403 (AC28b). A forecast key reads the totals of the new flow ([flow.md](flow.md#kandidat-wo-totals-a19)) and the legacy rows read-only. An old key sees only unfinished legacy units | the category of the path | the rows of a finished legacy unit are not returned to an old key |
| `GET .../candidates/<category>/:item_id/suppliers` | `purchase:po:<category>:read` (`candidates.route.ts:57,64,71`). It lists supplier choices of an item and holds no unit data | the category | none. The legacy "Tambah ke PO" needs it, so a user of that action needs the read key of the category (R11) |
| `GET .../<category>/approvers` (`candidates.route.ts:52-54`) | `purchase:po:<category>:read` | the category | returns the boxes of unfinished legacy units only. A new-flow unit and a finished legacy unit are omitted |
| `POST .../<category>/:item_id/add-to-draft` | `purchase:po:<category>:write` (`candidates.route.ts:58,65,72`) | the category | per unit as above |
| `POST .../<category>/:item_id/work-order/approve` and `approve-bulk` | `purchase:po:<category>:candidate-approve` + `forbidActAs` | the category | per unit as above. A bulk row fails with the code |
| `PUT` and `DELETE .../<category>/:item_id/correction` | `purchase:po:<category>:candidate-correction` | the category | per unit as above |
| `POST` maker sign and revoke of `forecast/rm` (`forecast/rm/sign-off/sign-off.route.ts:14-15`) | `forecast:rm:finalize` + `forbidActAs` | the group | per unit as above |
| `POST` approver sign and revoke (`forecast/rm/sign-off/sign-off.route.ts:19-20`, `prodev/sign-off/sign-off.route.ts:20-21`) | any of the three candidate-approve keys + `forbidActAs`; the service checks the key of the group | the group | per unit as above |
| Prodev maker sign and revoke (`prodev/sign-off/sign-off.route.ts:15-16`) | `prodev:manage` + `forbidActAs` | the Projection | per unit as above |
| `POST /workorder/:item_id/approve`, `PUT` and `DELETE /workorder/:item_id/correction` of Forecast RM | the candidate-approve or candidate-correction keys, the service checks the bucket key | the bucket of the item | per unit as above |

The screen of a legacy user lists only the categories where the user holds the read key, so the supplier lookup and the
add-to-draft call both pass (see [ui.md](ui.md#screen-design-decisions)). A holder of a forecast key sees all three
categories for the totals.

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 400 | `VALIDATION_ERROR` | Unknown body field (strict), a duplicate unit, missing or long `reason` (1–500), `fingerprint` not 64 hex, a missing or malformed `idempotency_key`, more than 200 units, more than 500 WO rows, `key` shape wrong for `kind`, `EMPTY` entries or confirm empty with units of several months | planned |
| 413 | `PAYLOAD_TOO_LARGE` | A body above 64 KiB (`bodyLimit`, `PayloadTooLargeError`). It answers before the validation | planned |
| 403 | `FORBIDDEN` | Missing key | planned |
| 403 | `ACT_AS_BLOCKED` | Submit, approve, reject, or confirm empty under act-as (`forbidActAs`, `apps/api/src/middleware/act-as.ts:10-12`, BR19). Revise is allowed (Q39) | planned |
| 404 | `NOT_FOUND` | Projection not found | planned |
| 409 | `SIGN_OFF_STALE` | Approve: the request fingerprint, the fingerprint of the content now, and the MAKER fingerprint are not all equal (BR7, AC8, AC8b). Reject: the request fingerprint differs from the fingerprint now (BR13). Any action: the lifecycle id is not the current one (BR12, AC16b, AC16f). Existing code | planned |
| 409 | `RECOMMENDATION_IDEMPOTENCY_CONFLICT` | The same `idempotency_key` with another request hash (BR12, AC16d, AB13). Nothing changes | planned |
| 409 | `RECOMMENDATION_SUPPLIER_CHANGED` | Submit: a preferred supplier outside the locked set after the item lock (A23). In a multi-unit approve it is the cause `SUPPLIER_CHANGED` | planned |
| 503 | `RECOMMENDATION_NOT_RELEASED` | Any endpoint of this module while `approval_released_at` is not stored (BR20, A20). `ServiceUnavailableError` | planned |
| 409 | `RECOMMENDATION_WRONG_STAGE` | The unit is not in the stage that the action needs. The body carries `current_stage` | planned |
| 409 | `RECOMMENDATION_LOCKED` | A WO, Priority, or group move write on a WAITING_APPROVAL or APPROVED unit (BR3, AC4, AC40). Existing code | planned |
| 409 | `RECOMMENDATION_HAS_OPEN_PO` | Revise while a linked PO line has open quantity (BR15, AC21) | planned |
| 409 | `RECOMMENDATION_LEGACY_UNIT` | A new endpoint on a legacy unit (BR20, AC45) | planned |
| 409 | `RECOMMENDATION_FLOW_UNIT` | An old endpoint on a new-flow unit (BR20, BR21, AC28) | planned |
| 409 | `RECOMMENDATION_LEGACY_CLOSED` | An old endpoint ([Legacy endpoints](#legacy-endpoints)) for a legacy unit that is finished (BR27, AC27c) | planned |
| 409 | `RECOMMENDATION_ALLOCATION_LOCKED` | A draft replace that drops or lowers a Recommendation allocation (BR28, AC41) | planned |
| 409 | `RECOMMENDATION_GROUPING_REQUIRED` | The approve has no `grouping` while the two counts differ. The body carries both counts | planned |
| 409 | `STALE_RM_WORK_ORDER` | A Priority row version differs. Existing code | planned |
| 409 | `RM_PERIOD_FINALIZED` | Approve in a finalized period (`rm-work-order.shared.ts:77`, a `ConflictError`; the bulk path returns the code string at `candidates.service.ts:224`). Existing code | planned |
| 422 | `RECOMMENDATION_SUPPLIER_MISSING` | Submit or single-unit approve while an item with quantity above 0 has no or two active preferred suppliers (BR5, AC5) | planned |
| 422 | `RECOMMENDATION_EMPTY` | Submit on an empty unit (BR14, AC20a). It replaces `SIGN_OFF_NO_WORK_ORDER` for new-flow units | planned |
| 422 | `RECOMMENDATION_NOT_EMPTY` | Confirm empty on a unit with a WO above 0 (AC20) | planned |
| 422 | `RECOMMENDATION_RATE_MISSING` | Approve a unit with a non-IDR supplier line and no valid rate snapshot ([flow.md](flow.md#draft-po-fields)) | planned |
| 422 | `RECOMMENDATION_BATCH_TOO_LARGE` | More than 2000 WOs in a request of several units (AB11, AC54). A request of one unit has no WO bound | planned |
| 422 | `WORK_ORDER_BELOW_ALLOCATED` | A WO quantity below the sum of (allocated − cancelled), on save (BR16, AC23b) | planned |
| 429 | `TOO_MANY_REQUESTS` | The per-actor limit of preview and approve. Existing envelope | planned |

In a multi-unit request the unit causes (`LEGACY`, `WRONG_STAGE`, `SIGN_OFF_STALE`, `RM_PERIOD_FINALIZED`,
`SUPPLIER_MISSING`, `SUPPLIER_CHANGED`, `RATE_MISSING`, `NOT_EMPTY`, `EMPTY`) appear as `cause` of a `SKIPPED` unit, not
as the response status. The request errors of [Request errors and unit causes](#request-errors-and-unit-causes) keep
their status and store nothing.

## Test matrix (T02, T07, T11)

Each new endpoint has these cases, per `backend-testing`:

| Endpoint | 401 | 403 key | 403 scope | act-as | 400 duplicate unit | race |
|---|---|---|---|---|---|---|
| `GET unit`, `draft-pos`, `history` | yes | token with none of the keys | read key of another scope (AB10): a unit that exists and one that does not give the same 403 (AC50) | – | – | – |
| `GET units` | yes | `submit` only | – | – | – | – |
| `PATCH priority` | yes | `approve` only | – | allowed | rows: duplicate WO id | Priority against a submit |
| `POST submit` | yes | `approve` only | – | 403 (AC35) | – | two submits; replay across cycles (AC16f) |
| `POST revise` | yes | `approve` only | – | allowed (AC35) | – | revise against a receipt or a cancel ([flow.md](flow.md#lock-order)) |
| `POST reject`, `POST confirm-empty` | yes | `submit` only | – | 403 (AC35) | yes (AC38) | reject against approve; replay across cycles (AC16g) |
| `POST preview` | yes | `submit` only | – | – | yes | – |
| `POST approve` | yes | `submit` only (AB4) | – | 403 (AC25) | yes (AC38) | parallel approve (AC16), stale approve (AC16b), same key with another payload (AC16d), supplier change (AC55) |

Every signed endpoint also has: a missing `idempotency_key` (400), a replay with the same key (stored result), the same
key with another payload (409), and the order of checks of [flow.md](flow.md#replay-and-idempotency) (AC46). Changed
legacy endpoints: 401 and 403 stay, and each gets a case for 409 `RECOMMENDATION_FLOW_UNIT`, one for a finished legacy
unit, and one for an unfinished legacy unit (AC27c, AC45).

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-24 | New endpoints, schemas, enums (`RMWorkOrderPriority`, the approval stage, the result and cause enums), two keys, new error codes | no | PENDING |
| 2026-12-24 | `PurchaseRmCandidateBulkApproveCode` gains `RECOMMENDATION_FLOW_UNIT` and `RECOMMENDATION_LEGACY_CLOSED`. The candidates read key set changes. The tab "Kebutuhan WO" has its own route guard ([ui.md](ui.md)) | yes: deploy API and web together | PENDING |
| 2026-12-24 | The PO cancel converts the allocation cancel to the item unit with the line ratio (A24). Every signed request gains a required `idempotency_key`. `GET units` gains `filter`, `cursor`, `next_cursor`, and `counts`, and loses `truncated`. The approve body uses the `mode` union and has no `include_empty` | yes in effect for the PO cancel (stored values for lines with another unit). The rest is new in this change | PENDING |
