# Forecast — Recommendation approval — API

After the contract lock, the source of truth is `@erp/shared` and the route files. This file lists
endpoints, permissions, and error cases. It does not copy Zod fields. Error envelope and codes:
`apps/api/docs/ERROR_HANDLING.md`. Rules and examples: [README.md](README.md). Screens: [ui.md](ui.md).

Two backend folders own the endpoints. The reason is the owner of each invariant (D12–D14):

| Folder (new) | Base path | Owns |
|---|---|---|
| `apps/api/src/modules/application/forecast/recommendation/` | `/api/app/forecast/recommendation` | unit reads, Priority, submit, revise, reject, confirm empty |
| `apps/api/src/modules/application/purchase/po/recommendation-approval/` | `/api/app/purchase/po/recommendation-approval` | the approve and its preview: one transaction that signs, approves the WOs, and creates the Draft POs |

The approve lives in `purchase/po/` because it creates Draft POs and runs the PO rules. It reaches
the sign-off gate through the declared edge E2 (ADR 0030, `purchase/po/` → `forecast/internal/sign-off/`).
It also needs the WO helpers of `forecast/rm/internal/rm-work-order.shared.ts`, which today only
`purchase/po/candidates/` may import (edge E3). The design adds one allowed edge E7: `purchase/po/recommendation-approval/`
→ `forecast/rm/internal/rm-work-order.shared.ts`. The record is [flow.md](flow.md#sop-decisions).

## Keys

`packages/shared/src/rbac/permissions.ts` gets two keys (`backend-auth` checklist A):

| Key | Leaf | Label (Indonesian) |
|---|---|---|
| `forecast:rm:submit` | `forecastRm.submit` | Ajukan dan revisi Rekomendasi RM, atur Priority WO |
| `forecast:rm:approve` | `forecastRm.approve` | Setujui, tolak, dan konfirmasi kosong Rekomendasi RM |

- Prodev and Discontinue units use the same two keys (README A2). `prodev:manage` keeps the Projection
  management only.
- `forecast:rm:finalize` keeps only the period lock. The sign routes of wo-signature keep it for old-flow units.
- The quantity edit of a WO keeps its existing key `forecast:rm:workorder-write`
  (`packages/shared/src/rbac/permissions.ts:87`). README Actors lists `forecast:rm:submit` for the quantity
  edit. The design keeps the existing key so that no existing endpoint changes its key. A PPIC role holds both keys.
  README gap G1 (see the report).
- The six keys `purchase:po:<category>:candidate-approve` and `:candidate-correction` stay in the registry
  until the last old-flow unit ends. They are removed by a later change (README Actors: "retire after the cutover").
- Cross-track item: the `fe` track adds both keys to `SCOPE_DEFINITIONS` of
  `apps/web/src/features/rbac/permission/permission-scopes.ts`, or the test "covers the static registry
  without falling back to unknown" fails (`backend-auth` checklist A, step 7).
- Seed: both keys go to the PPIC and Manager SC positions through the RBAC seed
  (`SEED_TARGET_DB=<database name> bun run --cwd apps/api db:seed:rbac`). A system position needs no change.

## Endpoints

`unit` in a query or body is the triple `kind`, `key`, and the period (`month`, `year`). `kind` is
`RM_GROUP`, `PRODEV`, or `DISCONTINUE`. `key` is the group code (`FFO`, `FP_IMPORT`, `FP_LOCAL`,
`TESTER`), the Projection id, or the literal `DISCONTINUE`: the natural key of wo-signature
[api.md](../wo-signature/api.md#workflow-change-2026-11-24-br21br30). The schemas validate the shape of `key` per `kind`.
Every body schema is strict: an unknown field answers 400 (AB1). Every new route validates with status 400,
because the ACs of the README name 400 (AC18, AC24).

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/api/app/forecast/recommendation/unit?kind&key&month&year` | Unit panel read: `flow`, `stage`, `empty`, `blockers[]`, `totals`, `fingerprint`, `maker`, `approver`, the reject note (screens: unit panel, print) | `requireAnyPerm(forecast:rm:read, prodev:read)`; the service checks the key of the scope | 200 | 400, 401, 403, 404 | planned |
| GET | `/api/app/forecast/recommendation/unit/draft-pos?kind&key&month&year&page&take` | Draft POs per WO (BR22): one row per allocation | same | 200 | 400, 401, 403, 404 | planned |
| GET | `/api/app/forecast/recommendation/unit/history?kind&key&month&year&page&take` | Activity history of the unit (BR22): sign-off rows and deleted drafts | same | 200 | 400, 401, 403, 404 | planned |
| GET | `/api/app/forecast/recommendation/units?month&year` | Units of one month for the Sheet: one row per unit with `stage`, counts, `blockers[]`, `maker`, `draft_po_count` | `forecast:rm:approve` | 200 | 400, 401, 403 | planned |
| PATCH | `/api/app/forecast/recommendation/work-orders/priority` | Set the Priority of WOs of one unit, one or many (BR3). Body: `unit`, `rows[]` (`work_order_id`, `expected_version`), `priority` | `forecast:rm:submit` | 200 | 400, 401, 403, 404, 409, 422 | planned |
| POST | `/api/app/forecast/recommendation/submit` | PPIC submit, level 1 (BR5, BR6). Body: `unit`, `fingerprint` | `forecast:rm:submit` + `forbidActAs` | 201 | 400, 401, 403, 409, 422 | planned |
| POST | `/api/app/forecast/recommendation/revise` | PPIC starts a revision of an APPROVED unit (BR15, BR16). Body: `unit` | `forecast:rm:submit` + `forbidActAs` | 200 | 400, 401, 403, 409 | planned |
| POST | `/api/app/forecast/recommendation/reject` | Manager SC rejects units (BR13). Body: `units[]` (`unit`, `fingerprint`), `reason` | `forecast:rm:approve` + `forbidActAs` | 200 | 400, 401, 403, 409 | planned |
| POST | `/api/app/forecast/recommendation/confirm-empty` | Manager SC confirms empty units (BR14). Body: `units[]` (`unit`) | `forecast:rm:approve` + `forbidActAs` | 200 | 400, 401, 403, 409, 422 | planned |
| POST | `/api/app/purchase/po/recommendation-approval/preview` | Read-only plan of an approve: units that pass, skipped units with cause, Draft PO counts for MERGE and SEPARATE, MOQ info. Writes nothing. A POST because the body holds up to 200 units | `forecast:rm:approve` | 200 | 400, 401, 403 | planned |
| POST | `/api/app/purchase/po/recommendation-approval/approve` | Manager SC approve, level 2, and the Draft POs (BR7–BR12). Body: `units[]` (`unit`, `fingerprint`), `grouping` (`MERGE` or `SEPARATE`, required when the preview counts differ), `include_empty` | `forecast:rm:approve` + `forbidActAs` | 200 | 400, 401, 403, 409, 422 | planned |

Consumers: the unit panel (`GET unit`, `draft-pos`, `history`, `submit`, `revise`, `reject`, `confirm-empty`,
`approve`, `preview`), the Sheet (`GET units`, the same actions), the row and selection menus
(`PATCH priority`), and the print (`GET unit`). No endpoint lacks a consumer.

### Single-unit rule

Each action endpoint takes one or many units (`submit` and `revise`: exactly one). When the body holds one
unit and that unit is refused, the response carries the error status of the unit (AC8 409, AC20 422).
When the body holds several units, the response is 200 and carries one result per unit (BR8): a refused
unit gets `result = SKIPPED` and its `cause`. The other units are processed.

### No `idempotency_key`

No request has an `idempotency_key` (S11). Each action ends in a state change that a unique index judges:
the active MAKER row, the active APPROVER row (D13), and the allocation unique of BR12. The approve writes
the Draft POs in the same transaction as the APPROVER row. A replay finds the unit already approved and
returns `ALREADY_APPROVED`. The reasoning is in [flow.md](flow.md#replay-and-idempotency).

### Response facts the screens need

- The unit read carries the `flow` (`LEGACY` or `RECOMMENDATION`). A `LEGACY` unit answers the old
  sign-off views of wo-signature; the new endpoints answer 409 `RECOMMENDATION_LEGACY_UNIT` for it.
- The approve result carries `approved_count`, `confirmed_empty_count`, `draft_po_count`, `skipped_count`,
  and per unit `result`, `cause`, `draft_po_slugs`. A unit that an earlier call approved shows `ALREADY_APPROVED`
  and its `draft_po_slugs`, read from the allocation links ([flow.md](flow.md#replay-and-idempotency)).
- The preview carries `merge_po_count`, `separate_po_count`, `skipped[]`, and `min_buy_notes[]`
  (item, quantity, `min_buy`; information only, BR10).
- `409 RECOMMENDATION_HAS_OPEN_PO` carries `blocking_pos[]`: `po_number` (or null for a Draft), `supplier_name`,
  `status`, `open_qty` (AC21).
- `422 RECOMMENDATION_SUPPLIER_MISSING` carries `rows[]`: `item_id`, `sku`, `name`, `cause` (AC5).

## Changed behavior of existing endpoints

Additive only (H06). No endpoint is renamed, so there is no field to keep or drop (L516).

| Endpoint | Change | Breaking |
|---|---|---|
| `GET /api/app/forecast/rm`, `GET /api/app/prodev/projections/:id/recommendation`, `GET /api/app/forecast/discontinue/materials` | Each row adds `work_order_priority`. Each list adds the query `priority` | no |
| Work Order save, reset, Prodev upsert and discard, Prodev corrections, Discontinue save | The writer gate admits DRAFT, REVISION_REQUIRED, and CONFIRMED_EMPTY units of the new flow; a WAITING_APPROVAL or APPROVED unit answers 409 `RECOMMENDATION_LOCKED`. A WO save of a revised unit below the received quantity answers 422 `WORK_ORDER_BELOW_RECEIVED` (BR16, AC23b). A WO save with quantity above 0 in a CONFIRMED_EMPTY unit ends the confirmation (BR14b) | no |
| Maker and approver sign and revoke of wo-signature (`.../sign-off`, `.../sign-off/approver`) | 409 `RECOMMENDATION_FLOW_UNIT` for a unit of the new flow | no |
| Candidates WO approve (single and bulk), correction save and delete, add-to-draft | 409 `RECOMMENDATION_FLOW_UNIT` for a WO of a new-flow unit (BR21, AC28). A bulk row fails with the same code | yes for a deployed web build: `PurchaseRmCandidateBulkApproveCode` gains the code. Deploy the API and the web together (as wo-signature H06) |
| Draft create, draft replace, supplier compare draft | An allocation of a new-flow WO that the PO does not hold yet, or a higher `allocated_qty`, answers 409 `RECOMMENDATION_FLOW_UNIT`. A replace that keeps an existing allocation unchanged passes | no |
| `GET /api/app/purchase/po/candidates/<category>` and its `approvers` read | The key set becomes any of `forecast:rm:submit`, `forecast:rm:approve`, `purchase:po:<category>:candidate-approve`, `purchase:po:<category>:candidate-correction`. A holder of only `purchase:po:<category>:read` answers 403 (AC28b). A holder of an old key sees old-flow units only; a forecast key sees every unit, read only. README gap G2 (A3, see [flow.md](flow.md#sop-decisions)) | yes for a role that holds only the read key: the tab disappears (README BR21, Q27) |
| `DELETE /api/app/purchase/po/:slug` (`deleted-draft.route.ts:17`) | `reason` becomes required when the draft holds a line with a Recommendation allocation. Answer 400 without it (BR17, AC24). The request schema is unchanged (`po.schema.ts:278-281`); the service checks it. The detail response adds `has_recommendation_lines` | no |
| `GET /api/app/purchase/po/:slug` | Each line adds `source_units[]` (unit label, WO ids) and `priority` (BR11, BR22) | no |
| PO writers that run S4-1 BR11 (`assertNoActivePoLineForItem`, `po.service.ts:1330`) | Lines that hold a Recommendation allocation are outside the check (BR26, AC33, AC34) | no |

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 400 | `VALIDATION_ERROR` | Unknown body field (strict), missing or long `reason` (1–500), `fingerprint` not 64 hex, more than 200 units, more than 500 WO rows, `key` shape wrong for `kind` | planned |
| 403 | `FORBIDDEN` | Missing key; or a unit of a scope whose read key the token lacks | planned |
| 403 | `ACT_AS_BLOCKED` | Submit, revise, approve, reject, or confirm empty under act-as (`forbidActAs`, `apps/api/src/middleware/act-as.ts:11-12`, BR19) | planned |
| 404 | `NOT_FOUND` | Projection not found | planned |
| 409 | `SIGN_OFF_STALE` | The body `fingerprint` differs from the server fingerprint (BR7, AC8). Existing code | planned |
| 409 | `RECOMMENDATION_WRONG_STAGE` | The unit is not in the stage that the action needs (approve a DRAFT unit, reject an APPROVED unit). The body carries `current_stage` | planned |
| 409 | `RECOMMENDATION_LOCKED` | A WO or Priority write on a WAITING_APPROVAL or APPROVED unit (BR3, AC4). Existing code | planned |
| 409 | `RECOMMENDATION_HAS_OPEN_PO` | Revise while a linked PO line has open quantity (BR15, AC21) | planned |
| 409 | `RECOMMENDATION_LEGACY_UNIT` | A new endpoint on an old-flow unit (BR20) | planned |
| 409 | `RECOMMENDATION_FLOW_UNIT` | An old endpoint on a new-flow unit (BR20, BR21, AC28) | planned |
| 409 | `STALE_RM_WORK_ORDER` | A Priority row version differs, or the unit of a WO moved after the unit lock (planning group change). Existing code | planned |
| 422 | `RECOMMENDATION_SUPPLIER_MISSING` | Submit while an item with quantity above 0 has no or two active preferred suppliers (BR5, AC5) | planned |
| 422 | `RECOMMENDATION_EMPTY` | Submit on an empty unit (BR14, AC20a). It replaces `SIGN_OFF_NO_WORK_ORDER` for new-flow units | planned |
| 422 | `RECOMMENDATION_NOT_EMPTY` | Confirm empty on a unit with a WO above 0 (AC20) | planned |
| 422 | `RECOMMENDATION_RATE_MISSING` | Approve a unit with a non-IDR supplier line and no valid rate snapshot ([flow.md](flow.md#draft-po-fields)) | planned |
| 409 | `RM_PERIOD_FINALIZED` | Approve in a finalized period (`candidates.service.ts:224`, a `ConflictError`). Existing code | planned |
| 422 | `WORK_ORDER_BELOW_RECEIVED` | A revised WO quantity below its received quantity (AC23b) | planned |

In a multi-unit request these causes appear as `cause` of a `SKIPPED` unit, not as the response status.

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-24 | New endpoints, schemas, enums (`RMWorkOrderPriority`, the approval stage, the unit kind reuse of the sign-off scope), two keys, new error codes | no | PENDING |
| 2026-12-24 | `PurchaseRmCandidateBulkApproveCode` gains `RECOMMENDATION_FLOW_UNIT`; the tab "Kebutuhan WO" changes its key set | yes: deploy API and web together | PENDING |
