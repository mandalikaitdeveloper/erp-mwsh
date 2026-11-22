# Purchase — Receipt Flow — API

Status: implemented ([plan](../../../plans/2026-11-21-purchase-receipt-flow.md), design 2026-11-21). Contract source: `@erp/shared` (`packages/shared/src/purchase/tracking/`, `packages/shared/src/purchase/po/`, `packages/shared/src/qc/incoming/`, `packages/shared/src/qc/handover/`). Responses use `sendSuccess`; writes carry `idempotency_key` (S11) and an optimistic version.

Compatibility (H06):
- New routes: the arrival command and the reject follow-up command.
- Changed wire contracts (no URL change): `POST /api/app/qc/incoming` (refuses creates); `POST`/`PATCH /api/app/qc/handover` (destination picked by QC); PO draft create and replace (`destination_warehouse_slug` deprecated: accepted and ignored in this release, removed by a later chore); PO submit and approve gate (drops the destination checks).
- Changed semantics by `coverage_rule`: QC receive, counts, decisions, corrections.
- Additive responses: PO detail, Tracking detail and shipments, QC incoming detail.
- The web app is the only client of the changed routes; the integration API keeps its shape (`destination_warehouse` becomes null for new POs).

## New endpoints

### `GET /api/app/purchase/tracking/qc-warehouses` — QC warehouse options of Tandai Tiba

- Status: implemented ([plan](../../../plans/2026-11-22-stock-opname-gudang.md)), BR17, AC22–AC24.
- Consumer: the QC warehouse select of the Tandai Tiba dialog ([ui.md](ui.md#tandai-tiba-dialog)).
- Permission: `purchase:tracking:write` and `qc:incoming:create` (two `requirePerm` guards). No Warehouse key.
- Success: 200 with active `QC_INCOMING` Warehouses (`deleted_at` null), `slug` and `name` only, ordered by name, at most 100 rows. No paging: it feeds one select, like the stock opname PJ options.
- Errors: 401 `UNAUTHORIZED`, 403 `FORBIDDEN`.

### `POST /api/app/purchase/tracking/:poSlug/shipments/:shipmentSlug/arrival` — Tandai Tiba

- Consumer: Tandai Tiba dialog ([ui.md](ui.md#tandai-tiba-dialog)).
- Since 2026-11-22 the request is multipart: the fields below travel in the part `payload`, with the Surat Jalan files (required) and the Packing List files ([qc/arrival-sj-document](../../qc/arrival-sj-document/api.md#arrival-request-multipart)).
- Permission: `purchase:tracking:read` + `purchase:tracking:write` (route), then in the service the PO category `receive` key and `qc:incoming:create`, plus the PO category read scope (BR6 of tracking).
- Request: `idempotency_key` (uuid), `expected_revision` (shipment revision), `arrived_on` (date, required), `qc_warehouse_slug` (QC_INCOMING warehouse), `sj_number` (≤100), `sj_date` (date), `notes` (≤2000, optional).
- Effect (one transaction, PO row lock first): sets `arrived_on`, and `shipped_on` when empty (BR13); creates one QC incoming from the shipment items with `sj_qty` = shipment quantity, linked to the shipment (BR2, BR9); allocates arrival room under the new cap (BR5); writes the tracking change row and the QC audit event.
- Response 201: the shipment (`slug`, `arrived_on`, `shipped_on`, `revision`, `qc_incoming`: `{ slug, code, status }`). A replay of the same key returns the first response with 200.
- Refusals: 409 when the shipment already arrived or its revision changed (AB1); 422 when a quantity exceeds the arrival room (AC6) or the QC warehouse is not QC_INCOMING; 403 without a key; 404 outside the category scope.

### `POST /api/app/purchase/po/:slug/reject-followups/:followupSlug` — Tindak lanjut REJECT

- Consumer: Tindak Lanjut REJECT dialog ([ui.md](ui.md#tindak-lanjut-reject-dialog)).
- Permission: `purchase:po:<category>:order` (route `requireAnyPerm` of the order keys, then the PO category check in the service, as `PATCH /:slug/cancel`).
- Request: `idempotency_key`, `expected_version` (PO version), `outcome` (`REPLACE` | `CLOSE_SHORT`), `reason` (1–500). The key is unique per PO (`po_id`, `idempotency_key`): the same key from another actor answers 409 `IDEMPOTENCY_CONFLICT` with no effect, because a follow-up is decided once. A replay returns the stored outcome with the current PO version. An act-as session is refused (403 `ACT_AS_BLOCKED`).
- Effect: `REPLACE` lowers the item received quantity by the rejected quantity, so the PO Open rises (BR6, AC8); `CLOSE_SHORT` keeps it (AC9); both store the outcome once, bump the PO version, recompute the PO status, and write the activity log. The immutable follow-up row is the audit record; no PO change row is written, because the PO change-type union is frozen for deployed clients (L034).
- Response 200: the follow-up (`slug`, `status: DONE`, `outcome`, `reason`, `decided_by`, `decided_at`) and the PO `version`.
- Refusals: 409 when the follow-up is already done or voided, or the PO version changed (AB3); 400 on a missing or invalid field (the route validates the body with status 400, like `PATCH /:slug/cancel`); 403 for a user without the order key (AC10); 403 for the user who made the QC decision (BR16, AC21).

## Changed endpoints

### `GET /api/app/purchase/po/:slug` — PO detail (additive)

- Adds `item_quantities`: a map from the PO item slug to `shipped_qty`, `in_qc_qty`, `received_qty`, `open_qty` from the one coverage source (BR15). It sits at PO level because the PO item schema is strict and a deployed web build parses it (H06, L034).
- Adds `reject_followups[]`: `slug`, `po_item_slug`, `lot_code`, `qc_incoming_code`, `reject_qty`, `qc_reason`, `status` (`PENDING` | `DONE` | `VOIDED`), `outcome`, `reason`, `decided_by`, `decided_at`, `voided_by`, `voided_at`, `voided_reason` (the reason of the QC decision correction). The UI shows a `VOIDED` row as history, without actions. Each row carries the server-computed `viewer_can_follow_up`: true only for a `PENDING` row, a viewer with the order key of the category, and a viewer who did not make the QC decision (BR16, AC21).
- Keeps the existing `qc` summary fields for the cutover period.

### `GET /api/app/purchase/tracking/:poSlug` and shipments list (additive)

- Item quantities use the same four values (BR15). Each shipment adds `qc_incoming` (`slug`, `code`, `status`) when it arrived, and `arrival_room_qty` per item for the dialog.

### `GET /api/app/qc/incoming/:slug` (additive)

- Adds `shipment` (`slug`, `reference`, `po_slug`), `coverage_rule` (`LEGACY` | `COUNT`), and per incoming item `po_coverage` with the four PO item quantities. `destination_warehouse` of the incoming and of each lot becomes nullable: null for an incoming created by an arrival (plan N6).

### `POST /api/app/qc/incoming` — **changed**

- Discontinued as a create path. Consumer: none after the release (the web dialog is removed); the route stays only to refuse stale browser tabs and old bundles with 409 `ARRIVAL_VIA_TRACKING` (BR12, AB5). The update, cancel, receive, count, decision, and correction routes stay.
- `cancel` of an incoming created by an arrival (status `AWAITING_RECEIPT` only) clears the shipment `arrived_on`, so the shipment can arrive again (D1).

### `POST /api/app/qc/incoming/:slug/receive`, `/counts`, `/decisions`, `/corrections` — semantics by `coverage_rule`

- `COUNT` (every incoming created after the release): receive posts HOLD and no supplier coverage (BR3); a count posts the counted quantity as received coverage (BR4); a decision with REJECT creates one `PENDING` reject follow-up per lot (BR6); corrections reverse the matching posting.
- `LEGACY` (incoming created before the release): today's behavior (BR12, AC17).

### `POST /api/app/qc/handover`, `PATCH /api/app/qc/handover/:slug` — **changed**

- `destination_warehouse_slug` is chosen by QC and no longer has to equal the lot destination (BR7). A lot without a destination accepts any allowed destination. A pre-release lot that holds a destination offers it as the default, and QC may change it (Q9); its stored lot destination stays as history. A handover created before the release keeps its own destination until it is received or cancelled (BR12).
- Allowed destination: STANDARD RM warehouse; FG warehouse only when every lot is a "Kertas Tester" RM with an active paired FG (BR8); otherwise 422 (AC13, AB4).
- Options for the picker come from the existing `GET /api/app/warehouse?type=&stock_role=STANDARD` (`packages/shared/src/warehouse/warehouse.schema.ts:77-80`).

### PO draft create, replace, submit, approve — **changed** (destination)

- `destination_warehouse_slug` is deprecated in the PO request schemas: accepted and ignored in this release, removed by a later chore; an existing value stays readable on old POs. The publish gate drops `destination_warehouse` and the FG destination check (`po.service.ts:1471-1495`) moves to the handover (BR7, BR8).

## Removed from the web app

- PO detail "Catat Kedatangan" button and dialog (`apps/web/src/features/qc/incoming/components/incoming-create-dialog.tsx`, `po-detail-actions.tsx:146-151`).

## F1 (implemented: [plan 2026-11-22-po-approval-general](../../../plans/2026-11-22-po-approval-general.md))

- `POST /api/app/purchase/po/:slug/approve` and request correction: the decision check becomes "holds the approve key of the category and is neither the creator nor the submitter" (README BR11); `canDecide` rank and division checks are removed from these callers. Request correction now requires `idempotency_key` (uuid): a replay of the same key and payload answers 200 with the stored first PO response and no second effect (the strict PO response carries no replay flag, L034), another payload with the same key answers 409 `IDEMPOTENCY_CONFLICT` (S11, plan amendment T17).
