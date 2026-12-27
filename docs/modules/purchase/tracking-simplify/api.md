# Purchase — PO Tracking simplify (PU4) — API

Status: designed (DESIGN review pending). Rules: [README](README.md). Screens: [ui.md](ui.md).
Base path `/api/app/purchase/tracking` (existing router). Shared contract
`packages/shared/src/purchase/tracking/tracking.schema.ts`. No new permission key.

## Endpoints

The union of the endpoints of the `ui.md` Elements tables. Reads serve the screens. The one new
write stays on the tracking resource of the PO.

| Method | Path | Purpose | Permission | Success | Errors | Consumer | Change |
|---|---|---|---|---|---|---|---|
| GET | `/` | Per-PO list. Tab `active` = tracking status `ORDERED` to `FULLY_RECEIVED`; tab `history` = `COMPLETED` and `CANCELLED` (BR1). New filters `tracking_status`, `indicator`; search also matches shipment references (BR13). Rows add tracking status, indicators, latest ETA, next action, in-transit quantity; the response adds `summary.cards` (BR4). | `purchase:tracking:read` + category read | 200 | 400, 401, 403 | tab `PO Terbuka`, tab `Riwayat` | changed, additive fields; tab membership changes (tracking BR18, BR19) |
| GET | `/:poSlug` | Detail adds the `eta` block, per-item and per-unit QC quantities, in-transit quantity, and the pending REJECT follow-up count. | same | 200 | 400, 401, 403, 404 | tracking detail | changed, additive |
| GET | `/:poSlug/eta-history` | ETA history of the PO: the first ETA, PO ETA revisions from tracking and from the PO amend, and shipment ETA sets and revisions, oldest first, paged (BR7, BR8, BR21). | same | 200 | 400, 401, 403, 404 | section `ETA` → `Riwayat ETA` | new |
| PUT | `/:poSlug/eta` | Revise the PO ETA in PO Tracking (BR8, BR22). Never writes `expected_delivery_date` (BR20). | `purchase:tracking:write` + `purchase:tracking:read` + category read | 200, 200 on replay | 400, 401, 403, 404, 409, 413, 422 | `Ubah ETA` side panel | new |
| POST | `/:poSlug/shipments` | Existing. A save needs at least one active Packing List file (BR10). | `purchase:tracking:write` (+ `qc:incoming:create` + category `receive` for files) | 201, 200 on replay | existing + 422 at `documents` | shipment sheet | changed rule |
| PATCH | `/:poSlug/shipments/:shipmentSlug` | Existing. Before `Terima Fisik`, a save that leaves no active Packing List is refused (BR10, BR11). After it, the documents are locked (shipment-arrival BR6). | same | 200 | existing + 422 at `documents` | shipment sheet | changed rule |
| GET | `/:poSlug/shipments` | Existing. Each shipment adds `missing_packing_list`. | tracking read + category read | 200 | existing | PO Delivery detail | changed, additive |
| GET | `/deliveries` | Existing. No change: it returns and searches `reference` already (`tracking.service.ts:519-522`). | same | 200 | existing | PO Delivery list | unchanged |
| GET | `/:poSlug/changes` | Existing journal list. A PO ETA revision shows as target `PO_ETA`. | same | 200 | existing | `Riwayat Perubahan` | changed: response enum value added |
| DELETE | `/api/app/qc/attachment/INCOMING/:incomingSlug/:attachmentSlug` | Existing QC endpoint. Before `Terima Fisik`, a delete that leaves a shipment incoming without an active Packing List is refused (BR11). | `qc:incoming:create` | 200 | existing + 422 | shipment sheet, stored file | changed rule (QC code, read-only for data) |

## Query (GET `/`)

| Parameter | Values | Default | Rule |
|---|---|---|---|
| `tab` | `active`, `history` | `active` | Membership by tracking status (BR1) |
| `category` | `IMPORT`, `LOCAL`, `FRAGRANCE` | all readable categories | Scope before rows, counts, and search (S05) |
| `tracking_status` | `ORDERED`, `WAITING_SHIPMENT`, `IN_TRANSIT`, `PARTIALLY_RECEIVED`, `FULLY_RECEIVED` on `active`; `COMPLETED`, `CANCELLED` on `history` | none | A value outside the tab is 400 at `tracking_status` |
| `indicator` | `OVERDUE`, `UPCOMING_ETA` | none | `active` only; else 400. Combines with `tracking_status` by AND |
| `status` | as today; `active` also accepts `RECEIVED` | none | Kept for old clients (H06). The web stops sending it |
| `search` | trimmed, ≤ 100 | empty | Matches `po_number` or the `reference` of any shipment of the PO (case-insensitive contains) |
| `page`, `take` | page ≥ 1, take 1–100 | 1, 50 | Infinite list window (`withListWindow`) |

Order: `active` by latest ETA ascending, nulls last, then PO date descending, then id descending;
`history` keeps PO date descending, id descending. [Likely] the overdue POs come first on `active`.

## Response (GET `/`) — additive fields

Every field below is optional in the schema (H06), so a deployed client that does not know it still
parses the row.

| Field | Type | Meaning |
|---|---|---|
| `tracking_status` | enum `PURCHASE_TRACKING_PO_STATUS` (7 values) | BR2 |
| `indicators` | array of `OVERDUE`, `UPCOMING_ETA`, `MISSING_PACKING_LIST`, `PENDING_QC`, `DELIVERY_ISSUE`, `ON_SCHEDULE` | BR6; `ON_SCHEDULE` never with `OVERDUE` or `UPCOMING_ETA` |
| `latest_eta_date` | date or null | BR23 |
| `overdue_days` | existing field; now from the latest ETA of BR23 | BR6 |
| `next_action` | enum `PURCHASE_TRACKING_NEXT_ACTION` | ui.md → `Tindakan`; first match in the order of that table |
| `item_count` | integer | Total Item (BR5) |
| `references` | array of strings (≤ 10, distinct, non-null shipment references) | BL numbers of the PO (BR13) |
| `source`, `priority` | PU1 fields; until the PU1 lock, `source` = existing `PurchaseOrderSource` and `priority` = null | BR5 |
| `totals[].in_transit_qty` | number ≥ 0 or null | BR14 Dalam perjalanan |
| `summary.cards` | object: `open`, `waiting_shipment`, `in_transit`, `upcoming_eta`, `overdue`, `partially_received`, `completed` (integers ≥ 0) | BR4; counts over category and search, not over `tracking_status` or `indicator` (design choice D1); `completed` counts tab `history` rows with `COMPLETED` |

Counts and rows come from one read snapshot (REPEATABLE READ read transaction or one SQL statement)
so a card and its list agree (BR4).

## Response (GET `/:poSlug`) — additive fields

| Field | Type | Meaning |
|---|---|---|
| `tracking_status`, `indicators`, `latest_eta_date`, `next_action` | as the row | BR2, BR6, BR23 |
| `eta` | object | `initial_eta_date` (date or null), `po_eta_date` (latest PO ETA, date or null), `latest_eta_date`, `initial_delay_days` (integer: latest − first; null without both), `version` (0 when no ETA row), `can_revise` (BR22 and the write key) |
| `items[].in_transit_qty` | number ≥ 0 | BR14 |
| `items[].qc` | object | `undecided_qty`, `hold_qty` (lots with quality status HOLD), `good_qty`, `reject_qty`, `good_shortfall_qty` = max(net ordered − GOOD, 0) (BR15) |
| `totals[].qc` | same object per unit | BR15 |
| `pending_reject_followup_count` | integer ≥ 0 | BR17 |

Note on names: `items[].hold_qty` does not exist today; the existing coverage `hold_qty` (undecided +
HOLD) is not exposed under that name. `qc.hold_qty` means HOLD-decided only (product-context:80).

## GET `/:poSlug/eta-history`

Query: `page` ≥ 1, `take` 1–100 (default 50). Response `zPaginated(ResponsePurchaseTrackingEtaHistoryEntrySchema)`:

| Field | Type | Meaning |
|---|---|---|
| `kind` | `INITIAL`, `PO_REVISION`, `SHIPMENT_SET`, `SHIPMENT_REVISION` | Entry type |
| `revision_no` | integer or null | Number of a revision in time order over the PO and its shipments; null for `INITIAL` and `SHIPMENT_SET` |
| `eta_date` | date | The ETA of the entry |
| `previous_eta_date` | date or null | The ETA before a revision |
| `source` | `PO`, `TRACKING`, `PO_AMEND`, `SHIPMENT` | Where the change came from |
| `shipment` | `{ slug, reference }` or null | The shipment of a shipment entry |
| `reason` | string or null | Tracking reason, amend reason, or shipment note |
| `actor_email` | string or null | null for `INITIAL` |
| `created_at` | timestamp | Event time; `INITIAL` uses the PO `ordered_at` |

Sources (read only): the ETA row of the PO (`INITIAL`), `purchase_tracking_changes` with target
`PO_ETA` (`PO_REVISION`, source `TRACKING`), `purchase_order_changes` type `AMENDED` whose
`before.expected_delivery_date` differs from `after.expected_delivery_date` (`PO_REVISION`, source
`PO_AMEND`), and `purchase_tracking_changes` with target `SHIPMENT` whose `eta_date` changed
(`SHIPMENT_SET` when `before.eta_date` is null or the operation is `CREATE`, else
`SHIPMENT_REVISION`). One SQL `UNION ALL` with `ORDER BY created_at, id` and the list window.

## PUT `/:poSlug/eta`

Body (JSON, `RequestPurchaseTrackingPoEtaSchema`, strict):

| Field | Rule |
|---|---|
| `idempotency_key` | UUID; the tracking command key (unique per PO and actor) |
| `expected_version` | integer ≥ 0; 0 = no ETA row yet |
| `eta_date` | business date (`StockBusinessDateSchema`); not before the PO date |
| `reason` | 1–500 characters after trim; required when the PO has a latest PO ETA (BR8); optional on the first set (BR19) |

Answers:

| Case | Status | Code, path |
|---|---|---|
| Saved | 200 | body `{ eta, replayed? }` |
| Same key, same body | 200, `replayed: true` | first response |
| Same key, other body | 409 | `IDEMPOTENCY_CONFLICT` |
| Version differs | 409 | `STALE_VERSION` |
| PO `CANCELLED`, `RECEIVED`, or Belum dikirim = 0 | 409 | `ETA_NOT_REVISABLE`, message `ETA PO tidak dapat diubah: semua kuantitas sudah dikirim.` or `PO dibatalkan.` (BR22) |
| Missing reason | 422 | `VALIDATION_ERROR`, path `reason` |
| Same date as the latest PO ETA | 422 | path `eta_date` |
| Date before the PO date | 422 | path `eta_date` |
| PO outside scope, draft, or pending approval | 404 | - |

The command runs under the PO row lock of `executeCommand` (D14), writes the ETA row and one
`PurchaseTrackingChange` row (target `PO_ETA`, operation `SET` on the first set, else `UPDATE`,
before and after `{ eta_date }`, reason) in one transaction. The controller writes the activity log
(`logActivity`).

Resend (`Kirim Ulang`, DS-M07) is safe: the first attempt's identity (`po_id`, `actor_id`,
`idempotency_key`, `request_hash`) and its result (`response`) are stored in the same
`purchase_tracking_changes` row, under the unique key `(po_id, actor_id, idempotency_key)` (L455, S11).
A replay reads that row before the state checks, so a revision that made Belum dikirim checks pass
once still replays after the state changed.

## Shipment save (POST, PATCH) — changed rule

- After the file parts are counted and before any file is stored: the active Packing List files
  (stored + new) must be ≥ 1 while the shipment has no `Terima Fisik` (BR10, BR11). Else 422
  `VALIDATION_ERROR` at path `documents`, message `Unggah minimal 1 file Packing List.`
- The rule applies to every PO category (AC32) and to every save before `Terima Fisik`, also a save
  that changes only the reference of a legacy SJ-only shipment (AC18).
- `sj_files`, `delivery_note_number`, and `delivery_note_date` stay accepted by the contract for old
  clients and keep their present behavior (design choice D4). The web stops sending them. An SJ file
  never counts toward the Packing List rule.
- The shipment note of a save that changes the ship date or the transit days is the reason of the
  shipment ETA revision (BR8). No new field.

## Contract compatibility

| Change | Additive? | Reason |
|---|---|---|
| New optional response fields (list, detail, shipment) | yes | Responses are `z.object` (not strict); new keys are optional (H06, L034) |
| New query keys `tracking_status`, `indicator` | yes | Optional; old clients do not send them |
| `status` on `active` accepts `RECEIVED` | yes | Widens accepted input |
| Tab membership of `active` and `history` (BR1) | no (behavior) | A `RECEIVED` PO that is not `Selesai` moves from `history` to `active`. The deployed web uses only `history`; it shows fewer rows until the new web ships with the same release. Recorded as a change of tracking BR18, BR19 |
| New target value `PO_ETA` in `ResponsePurchaseTrackingChangeSchema.target` | no (enum widening) | An open tab of the old web that parses the change list fails on a `PO_ETA` row. The web and the API ship in one release; the same exception was taken for `PRODUCTION_BATCH` (tracking 2026-12-14). The web shows a reload notice on a parse failure (existing route error) |
| New endpoints `GET /:poSlug/eta-history`, `PUT /:poSlug/eta` | yes | New paths |
| Packing List required on every shipment save | no (rule) | A request without a Packing List now gets 422. BR10 asks for it |
| SJ request fields kept | yes | Nothing removed (design choice D4) |

## Access and scope

- Scope first: every read applies `supplierCategoryWhere` or `derivePurchaseOrderCategory` before
  rows, counts, search, history, and child lookups (S01, S05, AB4).
- No client value sets a status, a count, an indicator, a QC quantity, or the first ETA (AB3). The
  strict request of `PUT /:poSlug/eta` has no such key.
- A reader without the write key gets `eta.can_revise: false`; `PUT /:poSlug/eta` answers 403.
