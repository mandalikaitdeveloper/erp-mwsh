# Forecast — Recommendation approval — API

> **Since the Estimasi Pembelian job** (`docs/plans/2026-12-29-ppic-purchase-estimate.md`): the Kandidat WO page, its endpoints, the six candidate keys, and the old sign routes are removed. The unfinished legacy units move to the new flow at the release ([purchase-estimate README BR11–BR15](../purchase-estimate/README.md)). Text in this file about them is history.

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
move gate adds E8 (`item/` → `forecast/internal/sign-off/`) and E9 (`suppliers/` → `forecast/internal/sign-off/`, PD1). The record is [README.md](README.md#sop-decisions).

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
- The Estimasi Pembelian job removed the old sign routes of Prodev, RM, and Discontinue ([purchase-estimate README BR14](../purchase-estimate/README.md)).
  Only their `GET` sign-off views stay, with the read key of the scope, for a finished legacy unit (BR12).
- `forecast:rm:finalize` keeps only the period lock.
- **Removed by the Estimasi Pembelian job** ([purchase-estimate README BR15](../purchase-estimate/README.md)): the six keys
  below leave the registry and every role in one data migration, so the "stay in the registry" text is history. A seventh
  key, `forecast:rm:purchase-estimate:read`, is new ([purchase-estimate api.md → Keys](../purchase-estimate/api.md#keys)).
- Cross-track item: the `fe` track adds both new keys to `SCOPE_DEFINITIONS` of
  `apps/web/src/features/rbac/permission/permission-scopes.ts`, or the test "covers the static registry without
  falling back to unknown" fails (`backend-auth` checklist A, step 7).
- **Provisioning.** A permission lives on a Role, not on a Position. The RBAC seed
  (`apps/api/prisma/seed-data/rbac.ts:79-87`) creates a role with empty permissions and never edits an existing role.
  The release runbook therefore grants the keys in the RBAC editor, and the line gains the new key
  `forecast:rm:purchase-estimate:read` for the PPIC role and the Manager SC role: `forecast:rm:submit` (with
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
| GET | `/api/app/forecast/recommendation/unit?kind&key&month&year` | Unit panel read: `flow`, `stage`, `empty`, `blockers[]`, `totals`, `fingerprint`, `maker`, `approver` (each with its sign-off id), the reject note, and `legacy_finished` for a legacy unit (screens: unit panel, print) | `requireAnyPerm(forecast:rm:read, prodev:read, forecast:rm:submit, forecast:rm:approve)`; the service checks the scope | 200 | 400, 401, 403, 404 | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| GET | `/api/app/forecast/recommendation/unit/draft-pos?kind&key&month&year&page&take` | Draft POs per WO (BR22): one row per allocation, with `po_slug`, `po_number` (null for a draft), `po_category` (the key category of the PO, so the screen checks `purchase:po:<category>:read` before it draws a link), `supplier_name`, `po_status`. The row also holds `work_order_id`, the item (`item_id`, `sku`, `name`), the WO `quantity`, the Priority snapshot of the allocation (`work_order_priority`), and `allocated_qty` (the item unit), so the tab of [ui.md](ui.md#unit-panel-shared-region-of-the-three-recommendation-screens) needs no second read (S3-R3-F11). `page` and `take` (default 20, max 100) with the paged envelope of `CONVENTIONS.md` (`items`, `total`, `page`, `take`) | same | 200 | 400, 401, 403, 404 | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| GET | `/api/app/forecast/recommendation/unit/history?kind&key&month&year&page&take` | Activity history of the unit (BR22), newest first. See [History events](#history-events) | same | 200 | 400, 401, 403, 404 | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| GET | `/api/app/forecast/recommendation/unit/purchase-totals?kind&key&month&year&page&take` | PU1: purchase totals per WO of the unit for the tab "Total Pembelian" (BR21 content, BR22). Rows, summary, and paging: [draft-po-management api.md → Purchase totals](../../purchase/draft-po-management/api.md#purchase-totals) | `requireAnyPerm(forecast:rm:submit, forecast:rm:approve)`; the service checks the scope as `GET unit` | 200 | 400, 401, 403, 404 | implemented (`docs/plans/2026-12-28-purchase-draft-po-core.md`, `recommendation.route.ts:47`) |
| GET | `/api/app/forecast/recommendation/units?months&filter&cursor&limit` | Units of the months of the Sheet. `months` is a list of `month-year` pairs, at most 12. `filter` is the tab: `ALL` (default), `READY`, `EMPTY`, `NOT_READY`, `DONE`. The server applies the filter **before** the limit and pages by `cursor` (opaque, keyset on year, month, kind, key). `limit` is at most 200 (default 50). One row per unit: the unit, `flow` (`RECOMMENDATION` or `LEGACY`, so the bulk buttons can tell a legacy unit from a new-flow unit), `stage`, `empty`, `fingerprint`, `lifecycle_id`, the active sign-off ids, `work_order_count`, `priority_count`, `non_priority_count`, all `blockers[]`, `maker`, `draft_po_count`, `ready`. The response also holds `next_cursor` (null at the end) and `counts` for every tab over all pages. `READY` = WAITING_APPROVAL, in the new flow, and none of the causes that the approve would skip: `SIGN_OFF_STALE` (the fingerprint of the content now differs from the fingerprint on the active MAKER row), `RM_PERIOD_FINALIZED`, `SUPPLIER_MISSING`, `RATE_MISSING`. The filter evaluates these before the `limit`, so a stale unit never takes a place in a page of ready units (S2-R3-F8). `EMPTY` = a new-flow unit with no WO above 0 that is not CONFIRMED_EMPTY. A legacy unit is never `EMPTY` (S3-R3-F4). `DONE` = APPROVED or CONFIRMED_EMPTY | `forecast:rm:approve` | 200 | 400, 401, 403 | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| PATCH | `/api/app/forecast/recommendation/work-orders/priority` | Set the Priority of WOs of one unit, one or many (BR3). Body: `unit`, `rows[]` (`work_order_id`, `expected_version`), at most 500, `priority`. Every WO id must belong to `unit`, checked after the lock (AB7) | `forecast:rm:submit` | 200 | 400, 401, 403, 404, 409, 413 | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| POST | `/api/app/forecast/recommendation/submit` | PPIC submit, level 1 (BR5, BR6). Body: `idempotency_key`, `unit`, `fingerprint`, `lifecycle_id` (null when the unit has no sign-off row) | `forecast:rm:submit` + `forbidActAs` | 201 (200 on replay) | 400, 401, 403, 409, 413, 422 | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| POST | `/api/app/forecast/recommendation/revise` | PPIC starts a revision of an APPROVED unit (BR15, BR16). Body: `idempotency_key`, `unit`, `approver_sign_off_id` | `forecast:rm:submit` (act-as allowed, Q39) | 200 | 400, 401, 403, 409, 413 | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| POST | `/api/app/forecast/recommendation/reject` | Manager SC rejects units (BR13). Body: `idempotency_key`, `units[]` (`unit`, `fingerprint`, `maker_sign_off_id`), `reason` | `forecast:rm:approve` + `forbidActAs` | 200 | 400, 401, 403, 409, 413 | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| POST | `/api/app/forecast/recommendation/confirm-empty` | Manager SC confirms empty units (BR14). Body: `idempotency_key`, `units[]` (`unit`, `fingerprint`, `lifecycle_id`), all in one month (400 otherwise, AC20e) | `forecast:rm:approve` + `forbidActAs` | 200 | 400, 401, 403, 409, 413, 422 | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| POST | `/api/app/purchase/po/recommendation-approval/preview` | Read-only plan of an approve. Body as the approve without `idempotency_key` and `grouping`. Writes nothing. A POST because the body holds up to 200 units | `forecast:rm:approve` | 200 | 400, 401, 403, 413, 422, 429 | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| POST | `/api/app/purchase/po/recommendation-approval/approve` | Manager SC approve, level 2, and the Draft POs (BR7–BR12). Body: see [Approve body](#approve-body) | `forecast:rm:approve` + `forbidActAs` | 200 | 400, 401, 403, 409, 413, 422, 429 | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |

### Approve body

`idempotency_key` (UUID), `grouping` (`MERGE` or `SEPARATE`, required when the two counts differ), and `units[]`. Each entry is one of two kinds, chosen by `mode` (a discriminated union, S1-R2-F6, S2-R2-F6, S3-R2-F3):

| `mode` | Fields | For |
|---|---|---|
| `SIGNED` | `unit`, `fingerprint`, `maker_sign_off_id` (required, the active level-1 sign-off the screen read) | A unit with a WO above 0 in WAITING_APPROVAL |
| `EMPTY` | `unit`, `fingerprint` (the empty fingerprint), `lifecycle_id` (null when the unit has no row). No `maker_sign_off_id`: an empty unit has no level 1 (BR14) | A new-flow unit without a WO above 0 that is not CONFIRMED_EMPTY. All `EMPTY` entries of one request are in one month (400 otherwise, AC44) |

The server decides the real class of each unit. An entry whose `mode` does not match the unit is not trusted. A
`SIGNED` entry whose id the active APPROVER row already approved gets `ALREADY_APPROVED`. Otherwise a unit that is not
WAITING_APPROVAL gets `WRONG_STAGE`, and a WAITING_APPROVAL unit whose sign-off id is not the active MAKER row gets
the cause `SIGN_OFF_STALE`: the stage check comes first ([flow.md](flow.md#the-id-check), R34, AC9, AC16j). An `EMPTY`
entry for a unit that passes the stage and id checks and has a WO above 0 gets the cause `NOT_EMPTY` ([flow.md](flow.md#approve-algorithm), G3). An `EMPTY` entry in another stage gets `WRONG_STAGE`, and one with an old `lifecycle_id` gets `SIGN_OFF_STALE`, first (AC20f). There is no
`include_empty` field. The screen builds the `EMPTY` entries from the units it holds: in "Setujui (n)" from the selected
rows that are new-flow empty units, and in "Setujui Semua yang Siap" from `GET units?filter=EMPTY` when the user ticks
"Konfirmasi juga n unit kosong" ([ui.md](ui.md#setujui-dialog)). A DRAFT unit with WOs has no active level-1 sign-off,
so the screen does not send it (BR8): the dialog lists it as "Belum diajukan PPIC".

Consumers: the unit panel (`GET unit`, `draft-pos`, `history`, `submit`, `revise`, `reject`, `confirm-empty`,
`approve`, `preview`), the Sheet (`GET units`, the same actions), the row and selection menus
(`PATCH priority`), and the print (`GET unit`). No endpoint lacks a consumer.

**Limits (S15, S22, R18, R31).** A request holds at most 200 units (`SIGNED` and `EMPTY` entries together), else 400. A
request of several units holds at most 2000 WOs in total, else 422 `RECOMMENDATION_BATCH_TOO_LARGE`. Both bounds apply to
`EMPTY` and `SIGNED` entries alike. The WO count of a unit is all its WO rows, also WOs of quantity 0 that an empty unit
can hold (G1, AC43f). The server counts the WOs on the data that it reads after it takes the unit locks and checks the key again, so a WO writer between the
first read and the locks cannot move a request over the bound unseen (AC54b). A request of one
unit has no WO bound: one unit is always accepted, whatever its WO count (A15, AC54). There is no 413 for a large
unit. Every batch statement runs in chunks of 1000 rows, so the query count is ceil(rows / 1000) per statement
([flow.md](flow.md#approve-algorithm)). Nothing changes on any of these (AB11). The server returns the stored first
result of a key before it checks the 2000-WO bound, and again after the locks, so a replay never answers 422 (AC16i, AC54b). The preview reads without locks and reports the bound on its own read as advice. The body size limit of the
route is 64 KiB (`bodyLimit` with `PayloadTooLargeError`, the pattern of
`stock-document.route.ts:19`): a larger body answers 413 `PAYLOAD_TOO_LARGE` before the validation runs. Preview and
approve have a per-actor rate limit of 10 requests per minute (`rateLimiter`, namespace `recommendation-approval`), on
top of the global limiter of 100 per 15 seconds in production (`app.ts:99-110`); the 429 envelope is the existing one.
"Setujui Semua yang Siap" reads the ready units from `GET units?filter=READY` in pages, and the screen builds the
first batch from them (R32, [ui.md](ui.md#setujui-dialog)): the `SIGNED` entries plus the `EMPTY` entries that the user
adds are at most 200 entries. The empty entries come first, then the ready units in order, while the batch stays at 200
entries and at 2000 WOs by `work_order_count`, for both kinds. A unit of either kind above 2000 WOs goes alone in its own
request, as the rule above allows. "Setujui (n)" builds its batch from the selected ready rows by the same rule. The
dialog says how many units wait for a next action (AC43b, AC43d, AC43e, AC43f). The next action reads the list again, and the units that the first run approved are no longer `READY`
(AC43).

### Request errors and unit causes

Two kinds of failure exist (S3-R2-F9). A **request error** applies to the whole request. The status is the HTTP
status, and nothing changes: 400 (a bad body, a duplicate unit, more than 200 units, two months in `EMPTY` entries),
401, 403 (no key, act-as, scope), 413, 422 `RECOMMENDATION_BATCH_TOO_LARGE`, 429, 503 `RECOMMENDATION_NOT_RELEASED`, 409
`IDEMPOTENCY_CONFLICT`, and 409 `RECOMMENDATION_GROUPING_REQUIRED`. The screen shows a request error in the dialog, never as a result row
([ui.md](ui.md#forms), S3-R3-F13). A **unit cause** applies to one unit.
It appears only in a multi-unit request, as `cause` of a `SKIPPED` unit, and the other units go on. The causes are in
the table of [Request and response shape](#request-and-response-shape).

### Single-unit rule

Each action endpoint takes one or many units (`submit` and `revise`: exactly one). When the body holds one
unit and that unit is refused, the response carries the error status of the unit (AC8 409, AC20 422). The cause
`SUPPLIER_CHANGED` of a single-unit approve answers 409 `RECOMMENDATION_SUPPLIER_CHANGED`, as the submit does (AC55b).
The cause `QUANTITY_OVER_LIMIT` of a single-unit approve answers 422 `VALIDATION_ERROR` with the detail on the field `work_order_quantity` (the answer of the Discontinue save; R3-F1).
The cause `ALREADY_APPROVED` is not an error: a single-unit approve answers 200 with `result = ALREADY_APPROVED`.
When the body holds several units, the response is 200 and carries one result per unit (BR8): a refused
unit gets `result = SKIPPED` and its `cause`. The other units are processed.

### Request and response shape

The schemas live in `@erp/shared`. This table names what each screen needs.

| Endpoint | Response carries |
|---|---|
| `GET unit` | `flow`, `stage`, `empty`, `fingerprint`, `lifecycle_id`, `totals` (`work_order_count`, `priority_count`, `non_priority_count`), `maker`, `approver` (`sign_off_id`, signer, signature, `signed_at`, `is_empty_confirmation`), `reject_note`, `blockers[]`, `legacy_finished` (a boolean for `flow = LEGACY`, else null) |
| `GET units` | `units[]` (the row of the endpoint table), `next_cursor`, `counts` (`all`, `ready`, `empty`, `not_ready`, `done`, over all pages). The row has the `fingerprint`, the `lifecycle_id`, and the active sign-off ids that a bulk action needs |
| `blockers[]` | `cause` (code), `owners` (a list of codes, at least one), `action` (code), `rows[]` for a list cause (`item_id`, `sku`, `name`, `cause`), `pos[]` for a PO cause (the shape of `blocking_pos[]`). `rows[]` and `pos[]` are optional. All causes of the unit, not only the first. `owners` is a list because `LEGACY` and `LEGACY_FINISHED` have two owners ([ui.md](ui.md#blocking-indicators-br24)) |
| `PATCH priority` | `updated_count`, `rows[]` (`work_order_id`, new `version`) |
| `submit` | `unit`, `stage` (`WAITING_APPROVAL`), `maker_sign_off_id` (the new level-1 row), `replayed`. The first answer has status 201, and the server stores it. A replay answers 200 with the stored body |
| `revise` | `unit`, `stage` (`REVISION_REQUIRED`), `ended_sign_off_ids[]` (the two rows that the revise ended), `reset_work_order_count` (the APPROVED WOs that the revise set to DRAFT, each with one `RESET` change row), `replayed`. It creates no sign-off row |
| `reject`, `confirm-empty` | `results[]` (`unit`, `result`, `cause`), `rejected_count` or `confirmed_empty_count`, `skipped_count`, `replayed` |
| `preview` | `unit_count`, `work_order_count`, `merge_po_count`, `separate_po_count`, `grouping_required`, `empty_unit_count`, `skipped[]` (`unit`, `cause`), `min_buy_notes[]` (item, quantity, `min_buy`) |
| `approve` | `results[]` (`unit`, `result`, `cause`, `draft_pos[]`), `approved_count`, `already_approved_count`, `confirmed_empty_count`, `draft_po_count`, `skipped_count`, `replayed`. A `draft_pos` entry holds `po_slug`, `po_category`, and `supplier_name`, so the screen checks the read key of the category before it draws a link |

- `result`: `APPROVED`, `CONFIRMED_EMPTY`, `REJECTED`, `ALREADY_APPROVED`, `SKIPPED`. Exported by `@erp/shared`.
- `cause` (stable codes): `LEGACY`, `WRONG_STAGE` (with `current_stage`), `SIGN_OFF_STALE`, `RM_PERIOD_FINALIZED`,
  `SUPPLIER_MISSING`, `SUPPLIER_CHANGED`, `RATE_MISSING`, `OPEN_PO`, `NOT_EMPTY`, `EMPTY`, `ALREADY_APPROVED`,
  `QUANTITY_OVER_LIMIT` (a line of the unit is above 1,000,000,000: BR28, BE-R2-F3)
  (`RECOMMENDATION_UNIT_CAUSE`).
- Blocker codes. `@erp/shared` exports each list in this order (`forecast/recommendation/recommendation.schema.ts`).
  [ui.md](ui.md#blocking-indicators-br24) maps each code to its screen text.
  - Blocker `cause` (`RECOMMENDATION_BLOCKER_CAUSE`): `SUPPLIER_MISSING`, `NOT_SUBMITTED`, `WAITING_APPROVAL`,
    `EMPTY_CONFIRMATION_REQUIRED`, `REVISION_REQUIRED`, `DRAFT_PO_CREATED`, `DRAFT_PO_OPEN`, `PO_PENDING_APPROVAL`,
    `PO_OPEN_QTY`, `SIGN_OFF_STALE`, `RM_PERIOD_FINALIZED`, `RATE_MISSING`, `LEGACY`, `LEGACY_FINISHED`. "Pengelompokan
    belum dipilih" (a dialog state) and "Anda tidak punya akses" (a client permission check) have no code.
  - Blocker `owners` entry (`RECOMMENDATION_BLOCKER_OWNER`): `PPIC`, `MANAGER_SC`, `PURCHASE`, `ADMIN_FORECAST`,
    `ADMIN_KURS`.
  - Blocker `action` (`RECOMMENDATION_BLOCKER_ACTION`): `SET_PREFERRED_SUPPLIER`, `SUBMIT`, `APPROVE_OR_REJECT`,
    `CONFIRM_EMPTY`, `EDIT_AND_RESUBMIT`, `VIEW_DRAFT_PO`, `DELETE_DRAFT_WITH_REASON`, `REQUEST_CORRECTION_THEN_DELETE`,
    `CANCEL_PO_QTY`, `REJECT_THEN_RESUBMIT`, `UNFINALIZE_PERIOD`, `REFRESH_RATE`, `FINISH_ON_CANDIDATES`, `NO_ACTION`.
  - Item row `cause` of `rows[]` (`RECOMMENDATION_ITEM_ROW_CAUSE`): `NO_PREFERRED_SUPPLIER`,
    `MULTIPLE_PREFERRED_SUPPLIERS`, `RATE_MISSING`.
- `replayed` is one field of the whole response, not of a unit. It is true when the server returned the stored first
  result of the same key ([flow.md](flow.md#replay-and-idempotency)). The stored result keeps the `draft_pos` of the first
  run, also after Purchase deleted a draft (AC16c).
- Counts: `approved_count` counts the units approved by this call. A unit that a new key finds already approved counts
  in `already_approved_count` and adds 0 to `draft_po_count`. A replay with the same key returns the counts of the
  first run. `draft_po_count` counts the Draft POs that this call created. A skipped unit counts in `skipped_count` only.
- `409 RECOMMENDATION_HAS_OPEN_PO` carries `blocking_pos[]`, one entry per PO line: `po_slug`, `po_number` (or null for a Draft),
  `supplier_name`, `status`, `open_qty` (AC21), `item_sku` (the SKU of the PO line), and `unit_name` (the unit of the PO line and of
  `open_qty`). `item_sku` and `unit_name` are nullable: each is null only when the PO line snapshot is empty and the master value is missing. They are additive, so
  a deployed client that does not know them keeps parsing (L034). The `pos[]` of a PO cause in `blockers[]` has the same shape.
- `422 RECOMMENDATION_SUPPLIER_MISSING` (submit, and a single-unit approve) and the cause `SUPPLIER_MISSING`
  (a unit in a multi-unit approve or in the preview) carry `rows[]`: `item_id`, `sku`, `name`, `cause` (an item row
  cause code, AC5).

### History events

The history read merges three append-only sources and sorts by `occurred_at desc, id desc`. No source depends on a
Draft PO or an allocation that still exists (S1-R2-F7, R9):

| `event` | Source | Reference |
|---|---|---|
| `SUBMITTED`, `APPROVED`, `REJECTED` (with the note), `REVISED`, `EMPTY_CONFIRMED`, `EMPTY_ENDED` | the sign-off rows of the unit (never deleted) | sign-off id |
| `MAKER_REVOKED`, `APPROVER_REVOKED` (RM only) | [RM signature revocations](../rm-signature-history/api.md) by role, at the recorded end time | sign-off id |
| `WO_CREATED`, `WO_QUANTITY_UPDATED`, `WO_PRIORITY_UPDATED`, `WO_APPROVED`, `WO_RESET` | `rm_work_order_changes` rows that carry the unit identity of this unit (`unit_scope`, `unit_planning_group`, `unit_prodev_projection_id`, `month`, `year`), plus the rows with no unit identity (written before the deploy) of the WOs that are in the unit now. A WO that moved keeps its earlier rows in the origin unit (R21, A29, AC48b). The `PO_ALLOCATED` rows of this table are not read here | work order id |
| `DRAFT_PO_CREATED`, `PO_ALLOCATED`, `DRAFT_PO_DELETED` (with the reason), `WO_MOVED_OUT`, `WO_MOVED_IN` | `recommendation_unit_events` found by the unit shape stored in each row | `po_slug`, `po_number`, `supplier_name`, or the work order id |

The approve writes the `DRAFT_PO_CREATED` rows. The commercial approval of the PO writes the `PO_ALLOCATED` rows (one
per PO and unit, with the PO number). The draft delete writes the `DRAFT_PO_DELETED` rows with the reason. A planning
group move writes `WO_MOVED_OUT` for the origin unit and `WO_MOVED_IN` for the destination unit. A Draft PO replace
changes none of these rows. The WO change rows stay in the unit that held the WO at the time of the change, and the
move rows show the transfer in both units (AC47, AC48, AC48b). A row from before the deploy has no unit identity and
shows under the unit that holds the WO now. The history row of a WO change carries `unit_known` (false for such a row),
and the screen shows the text "Dicatat sebelum pembaruan, ditampilkan di unit saat ini".

## Changed behavior of existing endpoints

Additive only (H06), except the rows marked yes. No endpoint is renamed, so there is no field to keep or drop (L516).

| Endpoint | Change | Breaking |
|---|---|---|
| `GET /api/app/forecast/rm`, `GET /api/app/prodev/projections/:id/recommendation`, `GET /api/app/forecast/discontinue/materials` | Each row adds `work_order_priority` and `has_allocation` (true when any allocation row of the WO exists, also one that is fully cancelled: `cancelled_qty` equal to `allocated_qty`, because BR16 still refuses a reset and a discard, R22, AC52). Each list adds the query `priority`. The Prodev list covers the whole Projection, and one item row holds the WOs of several months (`packages/shared/src/prodev/recommendation.schema.ts:10-15`, `:58-66`). So in the Prodev list both fields sit on each `work_orders[]` entry, and the query `priority` comes with `month` and `year` (both required when `priority` is sent). This route answers 422 `VALIDATION_ERROR` for every query error (ADR 0026), so `priority` without a whole period answers 422, not 400, and nothing is read. The two other lists keep their own status for a bad query. A row matches when its WO of that month and year has that Priority; a row with no WO in that period does not match. The server applies the filter before the page (plan review r4, P2-R4-F2) | no |
| `GET /api/app/forecast/rm/workorder/:item_id/history` (the WO history of Forecast RM, `forecast/rm/history/history.service.ts:31-35`) | The read parses each row with `ResponseRmWorkOrderHistorySchema` (`packages/shared/src/forecast/rm/work-order.schema.ts:51-65`). A `PRIORITY_UPDATED` row holds `{ "priority": ... }` in `before` and `after` ([data.md](data.md), the `RMWorkOrderChange` row), so `before` and `after` gain the optional `priority` (`PRIORITY` or `NON_PRIORITY`) and the read returns it (plan review r5, P1-R5-F3) | no (additive) |
| Work Order save and reset (General), Prodev upsert and discard, Prodev corrections, Discontinue save | The writer gate admits DRAFT, REVISION_REQUIRED, and CONFIRMED_EMPTY units of the new flow and refuses the other two with 409 `RECOMMENDATION_LOCKED`. The allocation guard becomes the below-allocated rule: 422 `WORK_ORDER_BELOW_ALLOCATED` ([flow.md](flow.md#wo-writer-guards)). A save with quantity above 0 in a CONFIRMED_EMPTY unit ends the confirmation (BR14b) | no |
| Item save that moves the planning group (`item.service.ts:688-757`) | Refused with 409 `RECOMMENDATION_LOCKED` when the origin or the destination unit is WAITING_APPROVAL or APPROVED (A14), or when a moved WO is in a legacy unit that is not finished, is APPROVED, or holds an allocation (A28). Answers 409 `RECOMMENDATION_LOCK_SET_CHANGED` when the group or the month set of the item changed after its locks ([flow.md](flow.md#wo-writer-guards)). The General WO writer answers the same code when the group changed after its item lock | no |
| Supplier `source` change, delete, and restore: `PUT /api/app/suppliers/:slug`, `DELETE /api/app/suppliers/:slug`, `POST /api/app/suppliers/:slug/restore`, and the same three under `/api/app/suppliers/fragrance` (`supplier.service.ts` and `fragrance.service.ts`: `update`, `softDelete`, `restore`) | The planning group of an item reads its preferred supplier (`source`, `is_fragrance`, not deleted), so these writes move WOs. They follow the group move rule of the row above, for every item that prefers the supplier: 409 `RECOMMENDATION_LOCKED` and 409 `RECOMMENDATION_LOCK_SET_CHANGED` with the same meaning (A14, A28, AC40e, AC40f, plan review r1 PD1). The lock order is domain, unit, supplier, item. A write that moves no WO is never refused. The purge of a trashed supplier changes nothing. The two bulk import writers follow the same rule: the supplier import (`suppliers/import/bulk/bulk.upsert.ts`, an upsert that sets `source`, `is_fragrance`, and `deleted_at = NULL`) and the item import (`item/import/bulk/bulk.upsert.ts`, which sets the preferred supplier). Each takes the unit locks of every affected unit before it locks suppliers and items. The permission keys do not change. The main routes keep `supplier:update`, `supplier:delete`, and `supplier:restore`. The fragrance routes under `/api/app/suppliers/fragrance` keep `supplier:fragrance:update`, `supplier:fragrance:delete`, and `supplier:fragrance:restore` (`fragrance.route.ts:87-104`). A holder of only the main key gets 403 on the fragrance routes (PLAN review r2, PE3) | no |
| Item Trash and restore: `DELETE /api/app/item/rm/:id`, `PATCH /api/app/item/rm/:id/restore`, `DELETE /api/app/item/fg/:id` (also with `delete_recipe` and `version`, the Trash with the recipe delete), `PATCH /api/app/item/fg/:id/restore` (`item-trash.service.ts:120-186`) | The unit content reads only items that are not in Trash, so these writes change which WOs a unit holds (BR3, A14). Refused with 409 `RECOMMENDATION_LOCKED` when a unit that holds a WO of the item is WAITING_APPROVAL or APPROVED; the item stays as it was. Answers 409 `RECOMMENDATION_LOCK_SET_CHANGED` when the unit identity of a WO of the item or the month set of the item changed after its locks ([flow.md](flow.md#wo-writer-guards), P2-R5-F1). A restore that brings back a WO above 0 into a CONFIRMED_EMPTY unit ends its confirmation (BR14b, AC40g). The item import (`POST /api/app/item/rm/import/execute`, `POST /api/app/item/fg/import/execute`, the worker `item/import/bulk/bulk.upsert.ts:286-298`) restores a trashed item too, so its restore rows follow the same rule, in the same way as its group move rows (the row above, P2-R5-F2). The permission keys and the request and response shapes do not change (plan review r4, P2-R4-F1) | no |
| Removed by the Estimasi Pembelian job (purchase-estimate BR14; history): Maker and approver sign and revoke of wo-signature (`.../sign-off`, `.../sign-off/approver`, and the Prodev copies), and the `approvers` read of Kandidat WO | The sign and revoke answer 409 `RECOMMENDATION_FLOW_UNIT` for a unit of the new flow and 409 `RECOMMENDATION_LEGACY_CLOSED` for a finished legacy unit ([Legacy endpoints](#legacy-endpoints)). The `approvers` read is a collection: it answers 200, omits these units, and returns an empty list when none is left (AC27e) | no |
| Removed by the Estimasi Pembelian job (purchase-estimate BR14; history): Candidates WO approve (single and bulk), correction save and delete, add-to-draft, and the Forecast RM routes `POST /workorder/:item_id/approve`, `PUT` and `DELETE /workorder/:item_id/correction` (`rm-forecast.route.ts:113-134`) | 409 `RECOMMENDATION_FLOW_UNIT` for a WO of a new-flow unit (BR21, AC28). A bulk row fails with the same code. For an unfinished legacy unit they work. For a finished legacy unit, 409 `RECOMMENDATION_LEGACY_CLOSED` (BR27) | yes for a deployed web build: `PurchaseRmCandidateBulkApproveCode` gains the codes. Deploy API and web together |
| PO cancel (`po.service.ts:1634-1700`) | No change on this branch. The allocation cancel unit fix, the check order, the cancel dialog, and the data repair belong to `bugfix/po-cancel-allocation-unit`, which merges first (README BR29, [flow.md](flow.md#po-cancel-and-the-allocation-unit-a24)) | no (on this branch) |
| Draft create, draft replace, supplier compare draft | An allocation of a new-flow WO that the PO does not hold yet, or a higher `allocated_qty`, answers 409 `RECOMMENDATION_FLOW_UNIT`. A replace that drops or lowers a Recommendation allocation, adds any other allocation to a Recommendation line, or adds an allocation of a legacy WO to any new line of a draft that holds a Recommendation allocation, answers 409 `RECOMMENDATION_ALLOCATION_LOCKED` (BR28, AC41, AC41b, AC41c). A replace that keeps them unchanged passes and keeps the link. A new line with a manual quantity passes | no |
| Draft delete and PO commercial approval | The delete writes `DRAFT_PO_DELETED` rows. The approval writes `PO_ALLOCATED` rows ([History events](#history-events)) | no |
| Add-to-draft target search (`findMergeDrafts`) | Skips a Draft PO that holds a Recommendation allocation | no |
| `DELETE /api/app/purchase/po/:slug` (`deleted-draft.route.ts:17`) | `reason` becomes required when the draft holds a line with a Recommendation allocation. Answer 400 without it (BR17, AC24). The request schema is unchanged (`po.schema.ts:278-281`); the service checks it. The detail response adds `has_recommendation_lines` | no |
| `GET /api/app/purchase/po/:slug` | Adds one optional PO-level map `recommendation_lines`, keyed by the line slug: `priority` and `source_units[]` (unit label, WO ids). The line schema is strict (`po.schema.ts:390-424`), so the fields do not go on the line. The map follows `item_quantities` and `item_extras` | no (additive) |
| PO writers that run S4-1 BR11 (`assertNoActivePoLineForItem`, `po.service.ts:1330`; the replace call `:1878-1883`; the amend call `amend.service.ts:176`) | Lines that hold a Recommendation allocation are outside the check on both sides (BR26, AC33, AC34, AC34b) | no |

### Legacy endpoints

**Removed by the Estimasi Pembelian job** (`docs/plans/2026-12-29-ppic-purchase-estimate.md`, purchase-estimate README
BR14): every endpoint of the table below is gone and answers 404, and the unfinished legacy units move to this flow at the
release (BR11). The list of removed paths is in [purchase-estimate api.md → Removed endpoints](../purchase-estimate/api.md#removed-endpoints).
Only the `GET` sign-off views stay, with the read key of the scope, for a finished legacy unit (BR12). The purchase totals
read is the page Estimasi Pembelian. The text and the table below are history.

> History (before 2026-12-29): The old endpoints keep their keys. This table lists each one with its key, its category scope, and its closing
> condition (S3-R2-F4, S2-R2-F10, R3, R11, R25). Every per-unit endpoint checks the unit of its own WO (BR27): it works
> only for a legacy unit that is not finished. A new-flow unit answers 409 `RECOMMENDATION_FLOW_UNIT`. A finished legacy
> unit answers 409 `RECOMMENDATION_LEGACY_CLOSED`. The `approvers` read is a collection and never answers 409: it omits
> the units that no longer qualify and answers 200 with an empty list when none is left. A test per endpoint covers 401,
> 403, a new-flow unit, a finished legacy unit, and an unfinished legacy unit (the `approvers` test checks the filtered
> list). The retirement chore of Q38 removes the keys, the routes that serve legacy units only, the role grants, and the guards
> ([README.md](README.md#actors-and-permissions)). It keeps `GET /api/app/purchase/po/candidates/<category>`: that read is
> the purchase totals of PPIC and Manager SC, and the chore removes only its old-key branch and its legacy rows (R36).

| Endpoint | Key (unchanged unless marked) | Category scope | Closing condition |
|---|---|---|---|
| Removed: `GET /api/app/purchase/po/candidates/<category>` | **changed**: any of `forecast:rm:submit`, `forecast:rm:approve`, `purchase:po:<category>:candidate-approve`, `purchase:po:<category>:candidate-correction`. `purchase:po:<category>:read` alone answers 403 (AC28b). A forecast key reads the totals of the new flow ([flow.md](flow.md#kandidat-wo-totals-a19)) and the legacy rows read-only. Each bucket row (`ResponsePurchaseRmCandidateBucketSchema`) adds two optional fields next to `approved_qty` and `remaining_qty`: `allocated_qty`, the sum of (allocated − cancelled) of the WO in the item unit, and `work_order_flow` (`RECOMMENDATION` or `LEGACY`), so the screen keeps the old row actions only for `LEGACY` (A19, plan review r3 PF7). An old key sees only unfinished legacy units | the category of the path | the rows of a finished legacy unit are not returned to an old key. When the category holds no unfinished legacy unit, a token with only old candidate keys gets 403 `FORBIDDEN`, and a forecast key still gets 200 (AC28d). The retirement chore keeps this endpoint |
| Removed: `GET .../candidates/<category>/:item_id/suppliers` | `purchase:po:<category>:read` (`candidates.route.ts:57,64,71`). It lists supplier choices of an item and holds no unit data | the category | none. The legacy "Tambah ke PO" needs it, so a user of that action needs the read key of the category (R11) |
| Removed: `GET .../<category>/approvers` (`candidates.route.ts:52-54`) | `purchase:po:<category>:read` | the category | a collection: answers 200 with the boxes of unfinished legacy units only. A new-flow unit and a finished legacy unit are omitted, and an empty list means that none is left. Never 409 (AC27e) |
| Removed: `POST .../<category>/:item_id/add-to-draft` | `purchase:po:<category>:write` (`candidates.route.ts:58,65,72`) | the category | per unit as above |
| Removed: `POST .../<category>/:item_id/work-order/approve` and `approve-bulk` | `purchase:po:<category>:candidate-approve` + `forbidActAs` | the category | per unit as above. A bulk row fails with the code |
| Removed: `PUT` and `DELETE .../<category>/:item_id/correction` | `purchase:po:<category>:candidate-correction` | the category | per unit as above |
| Removed: `POST` maker sign and revoke of `forecast/rm` (`forecast/rm/sign-off/sign-off.route.ts:14-15`) | `forecast:rm:finalize` + `forbidActAs` | the group | per unit as above |
| Removed: `POST` approver sign and revoke (`forecast/rm/sign-off/sign-off.route.ts:19-20`, `prodev/sign-off/sign-off.route.ts:20-21`) | any of the three candidate-approve keys + `forbidActAs`; the service checks the key of the group | the group | per unit as above |
| Removed: Prodev maker sign and revoke (`prodev/sign-off/sign-off.route.ts:15-16`) | `prodev:manage` + `forbidActAs` | the Projection | per unit as above |
| Removed: `POST /workorder/:item_id/approve`, `PUT` and `DELETE /workorder/:item_id/correction` of Forecast RM | the candidate-approve or candidate-correction keys, the service checks the bucket key | the bucket of the item | per unit as above |

> History (before 2026-12-29): The screen of a legacy user lists only the categories where the user holds the read key, so the supplier lookup and the
> add-to-draft call both pass (see [ui.md](ui.md#screen-design-decisions)). A holder of a forecast key sees all three
> categories for the totals.

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 400 | `VALIDATION_ERROR` | Unknown body field (strict), a duplicate unit, missing or long `reason` (1–500), `fingerprint` not 64 hex, a missing or malformed `idempotency_key`, more than 200 units, more than 500 WO rows, `key` shape wrong for `kind`, `EMPTY` entries or confirm empty with units of several months | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| 413 | `PAYLOAD_TOO_LARGE` | A body above 64 KiB (`bodyLimit`, `PayloadTooLargeError`) on preview, approve, and every write route of the forecast folder (Priority, submit, revise, reject, confirm empty; `recommendation.limits.shared.ts`). It answers before the validation | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| 403 | `FORBIDDEN` | Missing key | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| 403 | `ACT_AS_BLOCKED` | Submit, approve, reject, or confirm empty under act-as (`forbidActAs`, `apps/api/src/middleware/act-as.ts:10-12`, BR19). Revise is allowed (Q39) | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| 404 | `NOT_FOUND` | Projection not found | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| 409 | `SIGN_OFF_STALE` | Approve: the request fingerprint, the fingerprint of the content now, and the MAKER fingerprint are not all equal (BR7, AC8, AC8b). Reject: the request fingerprint differs from the fingerprint now (BR13). Any action: the id of the entry is not the expected row, checked after the stage ([flow.md](flow.md#the-id-check), BR12, AC16b, AC16f). An approve whose MAKER id is already approved by the active APPROVER row is not this error: it is the cause `ALREADY_APPROVED` (AC16j). Existing code | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| 409 | `IDEMPOTENCY_CONFLICT` | The same `idempotency_key` with another request hash (BR12, AC16d, AB13). The code of rule S11. Nothing changes | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| 409 | `RECOMMENDATION_SUPPLIER_CHANGED` | Submit or a single-unit approve: the preferred supplier of an item differs from the first read after the item lock (A23, AC55b). In a multi-unit approve it is the cause `SUPPLIER_CHANGED` | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| 409 | `RECOMMENDATION_LOCK_SET_CHANGED` | A planning group move (an item save, or a supplier `source` change, delete, or restore, AC40e, AC40f): the group, the item set, or the month set changed after its locks. A General WO write: the group changed after its item lock (flow.md → WO writer guards, AC40b, AC40c). Nothing changes. The user repeats the action | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| 503 | `RECOMMENDATION_NOT_RELEASED` | Any endpoint of this module while `approval_released_at` is not stored (BR20, A20). `ServiceUnavailableError` | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| 409 | `RECOMMENDATION_WRONG_STAGE` | The unit is not in the stage that the action needs. The body carries `current_stage`. The stage check runs before the id check (R34, AC9, AC16j) | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| 409 | `RECOMMENDATION_LOCKED` | A WO, Priority, or group move write on a WAITING_APPROVAL or APPROVED unit (BR3, AC4, AC40). A group move (item save or supplier write, AC40e) that carries a WO of an unfinished legacy unit, an APPROVED WO, or a WO with an allocation (A28, AC40d). Existing code | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| 409 | `RECOMMENDATION_HAS_OPEN_PO` | Revise while a linked PO line has open quantity (BR15, AC21) | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| 409 | `RECOMMENDATION_LEGACY_UNIT` | A signed endpoint (submit, reject, confirm empty, revise, approve) or the Priority write on a legacy unit (BR20, AC45, [flow.md](flow.md)). The reads answer 200 with `flow = LEGACY`, and the preview lists the unit in `skipped[]` with cause `LEGACY` | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| 409 | `RECOMMENDATION_FLOW_UNIT` | An old endpoint on a new-flow unit (BR20, BR21, AC28) | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| 409 | `RECOMMENDATION_LEGACY_CLOSED` | An old endpoint ([Legacy endpoints](#legacy-endpoints)) for a legacy unit that is finished (BR27, AC27c) | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| 409 | `RECOMMENDATION_ALLOCATION_LOCKED` | A draft replace that drops or lowers a Recommendation allocation (BR28, AC41) | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| 409 | `RECOMMENDATION_GROUPING_REQUIRED` | The approve has no `grouping` while the two counts differ. The body carries both counts | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| 409 | `STALE_RM_WORK_ORDER` | A Priority row version differs, or a WO id of the request belongs to another unit than `unit` (AB7: checked after the locks; the whole request rolls back and no WO changes). Existing code | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| 409 | `RM_PERIOD_FINALIZED` | Approve in a finalized period (`rm-work-order.shared.ts:77`, a `ConflictError`; the bulk path returns the code string at `candidates.service.ts:224`). Existing code | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| 422 | `RECOMMENDATION_SUPPLIER_MISSING` | Submit or single-unit approve while an item with quantity above 0 has no or two active preferred suppliers (BR5, AC5) | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| 422 | `RECOMMENDATION_EMPTY` | Submit on an empty unit (BR14, AC20a). It replaces `SIGN_OFF_NO_WORK_ORDER` for new-flow units | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| 422 | `RECOMMENDATION_NOT_EMPTY` | Confirm empty on a unit with a WO above 0 (AC20) | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| 422 | `RECOMMENDATION_RATE_MISSING` | Approve a unit with a non-IDR supplier line and no valid rate snapshot ([flow.md](flow.md#draft-po-fields)) | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| 422 | `RECOMMENDATION_BATCH_TOO_LARGE` | More than 2000 WOs in a request of several units (AB11, AC54). A request of one unit has no WO bound. The count runs on the data read under the unit locks (AC54b). A replay of a stored key answers its first result before this check, and again after the locks (AC16i). A request error: the screen shows it in the dialog | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| 422 | `WORK_ORDER_BELOW_ALLOCATED` | A WO quantity below the sum of (allocated − cancelled), on save (BR16, AC23b). The error detail names the field `work_order_quantity`, so the Work Order dialog shows the message at the quantity field (ui.md → AC23b; `work-order-dialog.tsx:87-95` maps only that field, plan review r19, PV5) | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| 429 | `RATE_LIMIT_EXCEEDED` | The per-actor limit of preview and approve. The existing shared limiter sends this code (`middleware/rate.limit.ts:163`) with the header `Retry-After`; no new code (plan review r11, PN3) | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |

In a multi-unit request the unit causes (`LEGACY`, `WRONG_STAGE`, `SIGN_OFF_STALE`, `RM_PERIOD_FINALIZED`,
`SUPPLIER_MISSING`, `SUPPLIER_CHANGED`, `RATE_MISSING`, `QUANTITY_OVER_LIMIT`, `NOT_EMPTY`, `EMPTY`) appear as `cause` of a `SKIPPED` unit, not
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

Every signed endpoint also has: a missing `idempotency_key` (400), a replay with the same key (stored result, status
200, also after a 201 submit, AC16h), the same key with another payload (409 `IDEMPOTENCY_CONFLICT`), a key of another
actor (the scope is per actor, so no replay), and the order of checks of [flow.md](flow.md#replay-and-idempotency)
(AC46, AC16i: the replay before the 2000-WO bound). The approve also has a case for `ALREADY_APPROVED` with a new key
(AC16j), the stage-before-id order (AC9), the bound race against a WO writer (AC54b), and the chunk count of a unit with
2500 WOs by the row count of each table (AC54). The revise has the case of a DRAFT WO that gets no `RESET` row (AC23k). The
WO save has the floor after a PO cancel in the item unit (AC23f; the cancel cases belong to `bugfix/po-cancel-allocation-unit`). The approve also has the empty-entry order (AC20f) and the WO bound of empty entries (AC43f). The candidates read has the case
of a category with no unfinished legacy unit (AC28d). The group move
has the two race tests (AC40b, AC40c) and the refusal of A28 (AC40d). The supplier writes have the refusal and the
no-move cases for update, delete, and restore, in the main and the fragrance service (AC40e), and the race tests
against a WO writer and against the approve (AC40f). The `approvers` read has the filtered list (AC27e).
The draft replace has AC41, AC41b, and AC41c. Changed
legacy endpoints: 401 and 403 stay, and each gets a case for 409 `RECOMMENDATION_FLOW_UNIT`, one for a finished legacy
unit, and one for an unfinished legacy unit (AC27c, AC45).

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-24 | New endpoints, schemas, enums (`RMWorkOrderPriority`, the approval stage, the result and cause enums), two keys, new error codes | no | [2026-12-24-recommendation-approval](../../../plans/2026-12-24-recommendation-approval.md) |
| 2026-12-24 | `PurchaseRmCandidateBulkApproveCode` gains `RECOMMENDATION_FLOW_UNIT` and `RECOMMENDATION_LEGACY_CLOSED`. The candidates read key set changes. The tab "Kebutuhan WO" has its own route guard ([ui.md](ui.md)) | yes: deploy API and web together | [2026-12-24-recommendation-approval](../../../plans/2026-12-24-recommendation-approval.md) |
| 2026-12-24 | The PO cancel converts the allocation cancel to the item unit with the line ratio (A24). Every signed request gains a required `idempotency_key`. `GET units` gains `filter`, `cursor`, `next_cursor`, and `counts`, and loses `truncated`. The approve body uses the `mode` union and has no `include_empty` | yes in effect for the PO cancel (stored values for lines with another unit). The rest is new in this change | [2026-12-24-recommendation-approval](../../../plans/2026-12-24-recommendation-approval.md) |
| 2026-12-24 | DESIGN review r3: the error code of a key conflict is `IDEMPOTENCY_CONFLICT` (S11). New code `RECOMMENDATION_LOCK_SET_CHANGED`. The `draft-pos` row gains the WO, item, quantity, Priority, and `allocated_qty` fields. The unit read gains `legacy_finished`. The history row of a WO change gains `unit_known`. The list rows gain `has_allocation` for every allocation row. The cancel dialog of the web converts `active_qty` to the line unit, and migration C repairs stored allocation cancel values (Q40) | yes in effect: the stored allocation cancel values change once. Deploy API and web together | [2026-12-24-recommendation-approval](../../../plans/2026-12-24-recommendation-approval.md) |
| 2026-12-24 | DESIGN review r4: the 2000-WO bound runs on the data under the unit locks. The per-unit checks run in one order: stage, id, content. The unit rows of `GET units` gain `flow`. The allocation gains the running cancel total `cancelled_line_qty` (no wire change). The candidates read stays after the retirement chore and answers 403 to an old-key token when no unfinished legacy unit is left | no for the wire. The new column is internal. Deploy API and web together | [2026-12-24-recommendation-approval](../../../plans/2026-12-24-recommendation-approval.md) |
| 2026-12-24 | DESIGN review r5: the PO response gains `allocations[].active_line_qty` (additive, derived). The PO cancel checks `expected_version` before the status of the PO (409 before 400). Both bounds of the approve (200 entries, 2000 WOs) apply to `EMPTY` entries too, and an `EMPTY` entry runs the checks stage, id, `NOT_EMPTY`, fingerprint | no for the wire. A client that read a 400 for a stale cancel now reads 409. Deploy API and web together | [2026-12-24-recommendation-approval](../../../plans/2026-12-24-recommendation-approval.md) |
| 2026-12-24 | PLAN review r25 (user decision): the PO cancel changes of the rows above (the unit conversion, `cancelled_line_qty`, `allocations[].active_line_qty`, the version before the status, migration C) move to `bugfix/po-cancel-allocation-unit` (README BR29). This branch keeps no PO cancel change | no on this branch | [2026-12-24-recommendation-approval](../../../plans/2026-12-24-recommendation-approval.md) |
| 2026-12-24 | PLAN review r1 (PD1): the supplier `source` change, delete, and restore (main and fragrance routes) follow the planning group move gate (409 `RECOMMENDATION_LOCKED`, 409 `RECOMMENDATION_LOCK_SET_CHANGED`). Edge E9. No new code and no schema change | no: a supplier write that moves a WO of a WAITING_APPROVAL or APPROVED unit now answers 409 | [2026-12-24-recommendation-approval](../../../plans/2026-12-24-recommendation-approval.md) |
| 2026-12-24 | PLAN review r4 (P2-R4-F2): the Prodev list query `priority` comes with `month` and `year`; the two new fields of the Prodev list sit on each `work_orders[]` entry | no (additive: optional query fields and optional response fields) | [2026-12-24-recommendation-approval](../../../plans/2026-12-24-recommendation-approval.md) |
| 2026-12-24 | PLAN review r5 (P1-R5-F3, P4-R5-F3): the WO history `before` and `after` gain the optional `priority`; the shared Prodev list query exports its object part and its period check, so a caller that adds fields keeps the check | no (additive: optional response fields; the query rules do not change) | [2026-12-24-recommendation-approval](../../../plans/2026-12-24-recommendation-approval.md) |
| 2026-12-26 | Records of the build (T82): the Prodev list with `priority` and no whole period answers 422 `VALIDATION_ERROR`, not 400 (this route answers 422 for every query error, ADR 0026). A Priority request that names a WO of another unit answers 409 `STALE_RM_WORK_ORDER`. `blocking_pos[]` entries and the `pos[]` of a PO blocker hold `item_sku` and `unit_name` (nullable, additive). The 413 body limit applies to every write route of the forecast folder, not only preview and approve. No code change: the text now matches the code | no | [2026-12-24-recommendation-approval](../../../plans/2026-12-24-recommendation-approval.md) |
| 2026-12-26 | CODE branch review r1 (B2-R1-F2): the WO quantity of the writers (General save and correction, Prodev upsert, Kandidat WO correction) gets the upper bound 1,000,000,000 of a PO line quantity (`WorkOrderQuantitySchema`). A quantity above it answers the schema error of that route. The approve floors each line quantity to the precision of the item unit (B2-R1-F1) | yes in effect: a WO write above 1,000,000,000 is refused | [2026-12-24-recommendation-approval](../../../plans/2026-12-24-recommendation-approval.md) |
