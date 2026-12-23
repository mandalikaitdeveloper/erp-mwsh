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
  month list (A13). The unit read allows any of the read key of the scope or either new key. The service checks it
  after it resolves the unit. A user without any of these keys gets 403 for any unit id (AB10).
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
  `forecast:rm:workorder-write` and, for Prodev WOs, `prodev:manage`) to the PPIC role, and `forecast:rm:approve` to the
  Manager SC role. A system position passes every check and needs nothing. A role that holds both keys signs both
  levels (Q11).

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
| GET | `/api/app/forecast/recommendation/unit/draft-pos?kind&key&month&year&page&take` | Draft POs per WO (BR22): one row per allocation, with `po_slug`, `po_number` (null for a draft), `supplier_name`, `po_status` | same | 200 | 400, 401, 403, 404 | planned |
| GET | `/api/app/forecast/recommendation/unit/history?kind&key&month&year&page&take` | Activity history of the unit (BR22), newest first. See [History events](#history-events) | same | 200 | 400, 401, 403, 404 | planned |
| GET | `/api/app/forecast/recommendation/units?months&limit` | Units of the months of the Sheet, at most 200 (`truncated` flag): one row per unit with the unit, `stage`, `empty`, `fingerprint`, the active sign-off ids, counts, all `blockers[]`, `maker`, `draft_po_count`. `months` is a list of `month-year` pairs, at most 12 | `forecast:rm:approve` | 200 | 400, 401, 403 | planned |
| PATCH | `/api/app/forecast/recommendation/work-orders/priority` | Set the Priority of WOs of one unit, one or many (BR3). Body: `unit`, `rows[]` (`work_order_id`, `expected_version`), at most 500, `priority`. Every WO id must belong to `unit`, checked after the lock (AB7) | `forecast:rm:submit` | 200 | 400, 401, 403, 404, 409, 422 | planned |
| POST | `/api/app/forecast/recommendation/submit` | PPIC submit, level 1 (BR5, BR6). Body: `unit`, `fingerprint` | `forecast:rm:submit` + `forbidActAs` | 201 (200 on replay) | 400, 401, 403, 409, 422 | planned |
| POST | `/api/app/forecast/recommendation/revise` | PPIC starts a revision of an APPROVED unit (BR15, BR16). Body: `unit`, `approver_sign_off_id` | `forecast:rm:submit` (act-as allowed, Q39) | 200 | 400, 401, 403, 409 | planned |
| POST | `/api/app/forecast/recommendation/reject` | Manager SC rejects units (BR13). Body: `units[]` (`unit`, `fingerprint`, `maker_sign_off_id`), `reason` | `forecast:rm:approve` + `forbidActAs` | 200 | 400, 401, 403, 409 | planned |
| POST | `/api/app/forecast/recommendation/confirm-empty` | Manager SC confirms empty units (BR14). Body: `units[]` (`unit`), all in one month (400 otherwise, AC20e) | `forecast:rm:approve` + `forbidActAs` | 200 | 400, 401, 403, 409, 422 | planned |
| POST | `/api/app/purchase/po/recommendation-approval/preview` | Read-only plan of an approve. Body as the approve without `grouping`. Writes nothing. A POST because the body holds up to 200 units | `forecast:rm:approve` | 200 | 400, 401, 403, 422 | planned |
| POST | `/api/app/purchase/po/recommendation-approval/approve` | Manager SC approve, level 2, and the Draft POs (BR7–BR12). Body: `units[]` (`unit`, `fingerprint`, `maker_sign_off_id`), `grouping` (`MERGE` or `SEPARATE`, required when the counts differ), `include_empty` (one month only) | `forecast:rm:approve` + `forbidActAs` | 200 | 400, 401, 403, 409, 422 | planned |

Consumers: the unit panel (`GET unit`, `draft-pos`, `history`, `submit`, `revise`, `reject`, `confirm-empty`,
`approve`, `preview`), the Sheet (`GET units`, the same actions), the row and selection menus
(`PATCH priority`), and the print (`GET unit`). No endpoint lacks a consumer.

**Limits (S15, S22).** A request holds at most 200 units and 2000 WOs: more answers 400 for the unit count and 422
`RECOMMENDATION_BATCH_TOO_LARGE` for the WO count, and nothing changes (AB11). The body size limit of the route is
64 KiB. Preview and approve have a per-actor rate limit of 10 requests per minute (`rateLimiter`, namespace
`recommendation-approval`), on top of the global limiter of 100 per 15 seconds in production (`app.ts:99-110`); the 429
envelope is the existing one. "Setujui Semua yang Siap" takes the first 200 ready units; the dialog says the rest needs
a second action (AC43).

### Single-unit rule

Each action endpoint takes one or many units (`submit` and `revise`: exactly one). When the body holds one
unit and that unit is refused, the response carries the error status of the unit (AC8 409, AC20 422).
When the body holds several units, the response is 200 and carries one result per unit (BR8): a refused
unit gets `result = SKIPPED` and its `cause`. The other units are processed.

### Request and response shape

The schemas live in `@erp/shared`. This table names what each screen needs.

| Endpoint | Response carries |
|---|---|
| `GET unit` | `flow`, `stage`, `empty`, `fingerprint`, `totals` (`work_order_count`, `priority_count`, `non_priority_count`), `maker`, `approver` (`sign_off_id`, signer, signature, `signed_at`, `is_empty_confirmation`), `reject_note`, `blockers[]` |
| `GET units` | `units[]` as in the table above, `truncated`. The row has the `fingerprint` and the active sign-off ids that a bulk action needs, and `empty` |
| `blockers[]` | `cause` (code), `owner` (code), `action` (code), `rows[]` for a list cause (item, `cause`). All causes of the unit, not only the first |
| `PATCH priority` | `updated_count`, `rows[]` (`work_order_id`, new `version`) |
| `submit`, `revise` | `unit`, `stage`, the new sign-off id, `replayed` |
| `reject`, `confirm-empty` | `results[]` (`unit`, `result`, `cause`, `replayed`), `rejected_count` or `confirmed_empty_count`, `skipped_count` |
| `preview` | `unit_count`, `work_order_count`, `merge_po_count`, `separate_po_count`, `grouping_required`, `empty_unit_count`, `skipped[]` (`unit`, `cause`), `min_buy_notes[]` (item, quantity, `min_buy`) |
| `approve` | `results[]` (`unit`, `result`, `cause`, `draft_po_slugs`, `replayed`), `approved_count`, `already_approved_count`, `confirmed_empty_count`, `draft_po_count`, `skipped_count` |

- `result`: `APPROVED`, `CONFIRMED_EMPTY`, `REJECTED`, `ALREADY_APPROVED`, `SKIPPED`. Exported by `@erp/shared`.
- `cause` (stable codes): `LEGACY`, `WRONG_STAGE`, `SIGN_OFF_STALE`, `RM_PERIOD_FINALIZED`, `SUPPLIER_MISSING`,
  `RATE_MISSING`, `OPEN_PO`, `NOT_EMPTY`, `EMPTY`.
- Counts: `approved_count` counts the units approved by this call. A replayed unit counts in
  `already_approved_count` and adds 0 to `draft_po_count`. `draft_po_count` counts the Draft POs that this call created.
  A skipped unit counts in `skipped_count` only.
- `409 RECOMMENDATION_HAS_OPEN_PO` carries `blocking_pos[]`: `po_number` (or null for a Draft), `supplier_name`,
  `status`, `open_qty` (AC21).
- `422 RECOMMENDATION_SUPPLIER_MISSING` (submit, and a single-unit approve) and the cause `SUPPLIER_MISSING`
  (a unit in a multi-unit approve or in the preview) carry `rows[]`: `item_id`, `sku`, `name`, `cause` (AC5).

### History events

The history read merges four sources and sorts by `occurred_at desc, id desc`:

| `event` | Source | Reference |
|---|---|---|
| `SUBMITTED`, `APPROVED`, `REJECTED` (with the note), `REVISED`, `EMPTY_CONFIRMED`, `EMPTY_ENDED` | the sign-off rows of the unit | sign-off id |
| `WO_CREATED`, `WO_QUANTITY_UPDATED`, `WO_PRIORITY_UPDATED`, `WO_APPROVED`, `WO_RESET` | `rm_work_order_changes` of the WOs of the unit | work order id |
| `DRAFT_PO_CREATED` | the allocations of the APPROVER row (`created_at`) | `po_slug`, `po_number` |
| `DRAFT_PO_DELETED` (with the reason) | `purchase_order_deletion_audits` found by `recommendation_sign_off_ids` (GIN) | `po_slug` |

The approve writes no `PO_ALLOCATED` row. The commercial approval of the PO writes it once per allocation
(`approval.service.ts:88-109`).

## Changed behavior of existing endpoints

Additive only (H06), except the rows marked yes. No endpoint is renamed, so there is no field to keep or drop (L516).

| Endpoint | Change | Breaking |
|---|---|---|
| `GET /api/app/forecast/rm`, `GET /api/app/prodev/projections/:id/recommendation`, `GET /api/app/forecast/discontinue/materials` | Each row adds `work_order_priority`. Each list adds the query `priority` | no |
| Work Order save and reset (General), Prodev upsert and discard, Prodev corrections, Discontinue save | The writer gate admits DRAFT, REVISION_REQUIRED, and CONFIRMED_EMPTY units of the new flow and refuses the other two with 409 `RECOMMENDATION_LOCKED`. The allocation guard becomes the below-allocated rule: 422 `WORK_ORDER_BELOW_ALLOCATED` ([flow.md](flow.md#wo-writer-guards)). A save with quantity above 0 in a CONFIRMED_EMPTY unit ends the confirmation (BR14b) | no |
| Item save that moves the planning group (`item.service.ts:688-757`) | Refused with 409 `RECOMMENDATION_LOCKED` when the origin or the destination unit is WAITING_APPROVAL or APPROVED (A14) | no |
| Maker and approver sign and revoke of wo-signature (`.../sign-off`, `.../sign-off/approver`) | 409 `RECOMMENDATION_FLOW_UNIT` for a unit of the new flow | no |
| Candidates WO approve (single and bulk), correction save and delete, add-to-draft, and the Forecast RM routes `POST /workorder/:item_id/approve`, `PUT` and `DELETE /workorder/:item_id/correction` (`rm-forecast.route.ts:113-134`) | 409 `RECOMMENDATION_FLOW_UNIT` for a WO of a new-flow unit (BR21, AC28). A bulk row fails with the same code. For a legacy unit they work until BR27 closes them, then 409 `RECOMMENDATION_LEGACY_CLOSED` | yes for a deployed web build: `PurchaseRmCandidateBulkApproveCode` gains the code. Deploy API and web together |
| Draft create, draft replace, supplier compare draft | An allocation of a new-flow WO that the PO does not hold yet, or a higher `allocated_qty`, answers 409 `RECOMMENDATION_FLOW_UNIT`. A replace that drops or lowers a Recommendation allocation answers 409 `RECOMMENDATION_ALLOCATION_LOCKED` (BR28). A replace that keeps them unchanged passes and keeps the link | no |
| Add-to-draft target search (`findMergeDrafts`) | Skips a Draft PO that holds a Recommendation allocation | no |
| `DELETE /api/app/purchase/po/:slug` (`deleted-draft.route.ts:17`) | `reason` becomes required when the draft holds a line with a Recommendation allocation. Answer 400 without it (BR17, AC24). The request schema is unchanged (`po.schema.ts:278-281`); the service checks it. The detail response adds `has_recommendation_lines` | no |
| `GET /api/app/purchase/po/:slug` | Adds one optional PO-level map `recommendation_lines`, keyed by the line slug: `priority` and `source_units[]` (unit label, WO ids). The line schema is strict (`po.schema.ts:390-424`), so the fields do not go on the line. The map follows `item_quantities` and `item_extras` | no |
| PO writers that run S4-1 BR11 (`assertNoActivePoLineForItem`, `po.service.ts:1330`; the replace call `:1878-1883`; the amend call `amend.service.ts:176`) | Lines that hold a Recommendation allocation are outside the check on both sides (BR26, AC33, AC34, AC34b) | no |

**Kandidat WO endpoints.** The read key set changes. The list and the supplier lookup change as follows:

| Endpoint | Key set after the change |
|---|---|
| `GET /api/app/purchase/po/candidates/<category>` | any of `forecast:rm:submit`, `forecast:rm:approve`, `purchase:po:<category>:candidate-approve`, `purchase:po:<category>:candidate-correction`. `purchase:po:<category>:read` alone answers 403 (AC28b). A forecast key reads the totals of the new flow ([flow.md](flow.md#kandidat-wo-totals-a19)) and the legacy rows read-only. An old key sees legacy units only, and only while BR27 holds |
| `GET .../candidates/<category>/:item_id/suppliers` | unchanged (`purchase:po:<category>:read`, `candidates.route.ts:57,64,71`). It lists supplier choices of an item and holds no unit data. The legacy add-to-draft needs it |
| `POST .../add-to-draft`, `.../work-order/approve`, `PUT` and `DELETE .../correction` | unchanged keys. Legacy units only (BR27) |

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 400 | `VALIDATION_ERROR` | Unknown body field (strict), a duplicate unit, missing or long `reason` (1–500), `fingerprint` not 64 hex, more than 200 units, more than 500 WO rows, `key` shape wrong for `kind`, `include_empty` or confirm empty with units of several months | planned |
| 403 | `FORBIDDEN` | Missing key | planned |
| 403 | `ACT_AS_BLOCKED` | Submit, approve, reject, or confirm empty under act-as (`forbidActAs`, `apps/api/src/middleware/act-as.ts:10-12`, BR19). Revise is allowed (Q39) | planned |
| 404 | `NOT_FOUND` | Projection not found | planned |
| 409 | `SIGN_OFF_STALE` | The body `fingerprint` differs from the server fingerprint (BR7, AC8), or the sign-off id is not the active one (BR12, AC16b). Existing code | planned |
| 409 | `RECOMMENDATION_WRONG_STAGE` | The unit is not in the stage that the action needs. The body carries `current_stage` | planned |
| 409 | `RECOMMENDATION_LOCKED` | A WO, Priority, or group move write on a WAITING_APPROVAL or APPROVED unit (BR3, AC4, AC40). Existing code | planned |
| 409 | `RECOMMENDATION_HAS_OPEN_PO` | Revise while a linked PO line has open quantity (BR15, AC21) | planned |
| 409 | `RECOMMENDATION_LEGACY_UNIT` | A new endpoint on a legacy unit (BR20, AC45) | planned |
| 409 | `RECOMMENDATION_FLOW_UNIT` | An old endpoint on a new-flow unit (BR20, BR21, AC28) | planned |
| 409 | `RECOMMENDATION_LEGACY_CLOSED` | An old candidate endpoint after BR27 closed the legacy flow (AC27c) | planned |
| 409 | `RECOMMENDATION_ALLOCATION_LOCKED` | A draft replace that drops or lowers a Recommendation allocation (BR28, AC41) | planned |
| 409 | `RECOMMENDATION_GROUPING_REQUIRED` | The approve has no `grouping` while the two counts differ. The body carries both counts | planned |
| 409 | `STALE_RM_WORK_ORDER` | A Priority row version differs. Existing code | planned |
| 409 | `RM_PERIOD_FINALIZED` | Approve in a finalized period (`rm-work-order.shared.ts:77`, a `ConflictError`; the bulk path returns the code string at `candidates.service.ts:224`). Existing code | planned |
| 422 | `RECOMMENDATION_SUPPLIER_MISSING` | Submit or single-unit approve while an item with quantity above 0 has no or two active preferred suppliers (BR5, AC5) | planned |
| 422 | `RECOMMENDATION_EMPTY` | Submit on an empty unit (BR14, AC20a). It replaces `SIGN_OFF_NO_WORK_ORDER` for new-flow units | planned |
| 422 | `RECOMMENDATION_NOT_EMPTY` | Confirm empty on a unit with a WO above 0 (AC20) | planned |
| 422 | `RECOMMENDATION_RATE_MISSING` | Approve a unit with a non-IDR supplier line and no valid rate snapshot ([flow.md](flow.md#draft-po-fields)) | planned |
| 422 | `RECOMMENDATION_BATCH_TOO_LARGE` | More than 2000 WOs in one request (AB11) | planned |
| 422 | `WORK_ORDER_BELOW_ALLOCATED` | A WO quantity below the sum of (allocated − cancelled), on save (BR16, AC23b) | planned |
| 429 | `TOO_MANY_REQUESTS` | The per-actor limit of preview and approve. Existing envelope | planned |

In a multi-unit request these causes appear as `cause` of a `SKIPPED` unit, not as the response status.

## Test matrix (T02, T07, T11)

Each new endpoint has these cases, per `backend-testing`:

| Endpoint | 401 | 403 key | 403 scope | act-as | 400 duplicate unit | race |
|---|---|---|---|---|---|---|
| `GET unit`, `draft-pos`, `history` | yes | token with none of the keys | read key of another scope (AB10) | – | – | – |
| `GET units` | yes | `submit` only | – | – | – | – |
| `PATCH priority` | yes | `approve` only | – | allowed | rows: duplicate WO id | Priority against a submit |
| `POST submit` | yes | `approve` only | – | 403 (AC35) | – | two submits |
| `POST revise` | yes | `approve` only | – | allowed (AC35) | – | revise against a receipt or a cancel ([flow.md](flow.md#lock-order)) |
| `POST reject`, `POST confirm-empty` | yes | `submit` only | – | 403 (AC35) | yes (AC38) | reject against approve |
| `POST preview` | yes | `submit` only | – | – | yes | – |
| `POST approve` | yes | `submit` only (AB4) | – | 403 (AC25) | yes (AC38) | parallel approve (AC16), stale approve (AC16b) |

Changed legacy endpoints: 401 and 403 stay, and each gets a case for 409 `RECOMMENDATION_FLOW_UNIT` (AC45).

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-24 | New endpoints, schemas, enums (`RMWorkOrderPriority`, the approval stage, the result and cause enums), two keys, new error codes | no | PENDING |
| 2026-12-24 | `PurchaseRmCandidateBulkApproveCode` gains `RECOMMENDATION_FLOW_UNIT`. The candidates read key set changes. The tab "Kebutuhan WO" has its own route guard ([ui.md](ui.md)) | yes: deploy API and web together | PENDING |
