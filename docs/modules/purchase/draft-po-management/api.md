# Purchase — Draft PO management — API

> **Since the Estimasi Pembelian job** (`docs/plans/2026-12-29-ppic-purchase-estimate.md`): the Kandidat WO page, its endpoints, the six candidate keys, and the old sign routes are removed. The unfinished legacy units move to the new flow at the release ([purchase-estimate README BR11–BR15](../../forecast/purchase-estimate/README.md)). Text in this file about them is history.

After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/purchase/po/`,
`packages/shared/src/forecast/recommendation/`) and the route files in `apps/api/src/modules/application/purchase/po/` and
`apps/api/src/modules/application/forecast/recommendation/`. This file lists endpoints, permissions, and error cases. It does
not copy Zod fields. Error envelope and codes: `apps/api/docs/ERROR_HANDLING.md`. Base path: `/api/app/purchase/po`.

Status of every row: `implemented` (plan `docs/plans/2026-12-28-purchase-draft-po-core.md`, records T63, 2026-12-28). Routes: `po.route.ts:76-96`, `approval.route.ts:20`, `history.route.ts:15`, `recommendation.route.ts:47`. Screens: [ui.md](ui.md). Rules: [README](README.md).

## Endpoints

The union of the `Elements` endpoint cells of [ui.md](ui.md). Reads may serve one screen. Writes stay on the PO resource that
owns the invariant (D12–D14, S10). `<category>` is the key category of the PO (`fragrance`, `import`, `local`), derived from
the supplier (`purchase-order.shared.ts:135-147`).

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/api/app/purchase/po?tab&status&scope&category&search&supplier_slug&item_id&po_month&po_year&payment_status&sort_by&sort_order&page&take` | PO list. New optional `tab`. Rows gain `priority_summary` and `blocker_count` | `requireAnyPerm(purchase:po:<category>:read …)`; the service scopes rows to the read categories (S05) | 200 | 400, 401, 403 | implemented |
| GET | `/api/app/purchase/po/:slug` | PO detail. Gains `priority_summary`, `blockers[]`, `line_details`. `timeline` leaves out the new change types | `requireAnyPerm(read keys)`; the service checks the PO category | 200 | 400, 401, 403, 404 | implemented |
| GET | `/api/app/purchase/po/:slug/history?page&take` | All change rows of the PO, newest first ([History read](#history-read)) | `requireAnyPerm(read keys)`; the service checks the PO category | 200 | 400, 401, 403, 404 | implemented |
| POST | `/api/app/purchase/po` | Create a manual draft: incomplete lines allowed, manual line Priority, `DRAFT_CREATED` history row | `requireAnyPerm(purchase:po:<category>:write …)`; the service checks the supplier category | 201 | 400, 401, 403, 404, 409 | implemented. The strict shared schema also accepts and ignores three old keys ([Write rules](#create-and-replace-post--put-slug)) |
| PUT | `/api/app/purchase/po/:slug` | Replace a draft: same rules, optional `change_reason`, `DRAFT_UPDATED` history row | `requireAnyPerm(write keys)`; the service checks the PO category | 200 | 400, 401, 403, 404, 409, 422 | implemented |
| PATCH | `/api/app/purchase/po/:slug/financials` | Kept for deployed web builds. Writes a `DRAFT_UPDATED` history row. The new form does not call it | `requireAnyPerm(write keys)` | 200 | 400, 401, 403, 404, 409, 422 | implemented |
| POST | `/api/app/purchase/po/:slug/submit` | Submit one draft. The gate requires Payment Terms, ETA, and the WO quantity note above the allocation (BR6, BR9) | `requireAnyPerm(purchase:po:<category>:order …)`, `forbidActAs` | 200 | 400, 401, 403, 404, 409, 422 | implemented |
| POST | `/api/app/purchase/po/:slug/approve` | Approve one PO. Runs the same gate (README D5) | `requireAnyPerm(purchase:po:<category>:approve …)`, `forbidActAs` | 200 | 400, 401, 403, 404, 409, 422 | implemented |
| POST | `/api/app/purchase/po/bulk-submit` | Submit 1–100 drafts, one result per draft ([Bulk submit](#bulk-submit)) | `requireAnyPerm(purchase:po:<category>:order …)`, `forbidActAs`; the service checks the key of each draft | 200 | 400, 401, 403, 409 | implemented |
| DELETE | `/api/app/purchase/po/:slug` | Delete a draft (existing; copies the change rows to the deletion audit) | `requireAnyPerm(purchase:po:<category>:delete …)` | 200 | 400, 401, 403, 404, 409 | implemented |
| GET | `/api/app/purchase/po/candidates/<fragrance\|general/local\|general/import>` | Kandidat WO Lama rows. **Removed** by the Estimasi Pembelian job (answers 404; [purchase-estimate api.md → Removed endpoints](../../forecast/purchase-estimate/api.md#removed-endpoints)) | removed | – | 404 | removed |
| POST, PUT, DELETE | `/api/app/purchase/po/candidates/<category>/…` (approve, approve-bulk, correction, add-to-draft) | Legacy actions. `add-to-draft` wrote a `DRAFT_CREATED` or `DRAFT_UPDATED` history row (BR13). **Removed** by the Estimasi Pembelian job (answer 404) | removed | – | 404 | removed |
| GET | `/api/app/forecast/recommendation/unit/purchase-totals?kind&key&month&year&page&take` | Purchase totals per WO of one unit ([Purchase totals](#purchase-totals)) | `requireAnyPerm(forecast:rm:submit, forecast:rm:approve)`; the service checks the unit scope as `GET unit` | 200 | 400, 401, 403, 404 | implemented (recommendation module) |

Route order: `POST /bulk-submit` and `GET /:slug/history` mount in the PO route group before the `/:slug` handlers, as the
existing sub-routers (`po.route.ts:91-100`, plan N2). `GET /purchase-totals` mounts beside `GET unit/draft-pos`.

## List query

| Param | Values | Default |
|---|---|---|
| `tab` (new, optional) | `draft` (DRAFT without a correction request), `waiting_approval` (PENDING_APPROVAL), `revision` (DRAFT whose latest approval decision is CORRECTION_REQUESTED), `ordered` (ORDERED, PARTIALLY_RECEIVED, RECEIVED), `cancelled` (CANCELLED) | none: the old `status` and `scope` rules apply unchanged |
| `status` with `tab` | allowed only with `tab=ordered`, and only `ORDERED`, `PARTIALLY_RECEIVED`, or `RECEIVED`. Any other pair answers 400 | none |
| `scope` with `tab` | not allowed: 400 | none |
| `page`, `take` | existing: page ≥ 1; take 1–500 | 1, 25 |
| `sort_by`, `sort_order` | existing enum (D05) | `created_at`, `desc` |

The tab of a row is derived from the status and the latest approval decision on each request (`po.service.ts:716`). No column stores it.

## Response fields (additive)

`ResponsePurchaseOrderSchema` is not `.strict()`, so a new optional key is additive (H06, L034). The line schema is
`.strict()`, so line data goes in a PO-level map keyed by the line slug, as `item_extras` and `recommendation_lines` do.

| Field | Where | JSON form | Source |
|---|---|---|---|
| `priority_summary` | list and detail | `"PRIORITY"`, `"NON_PRIORITY"`, `"MIXED"`, or `null` for 0 lines | each line Priority ([data.md](data.md#line-priority)); BR4 |
| `blocker_count` | list rows | an integer ≥ 0 for a `DRAFT` row; `null` for every other status | the count of submit causes of `blockers[]`; BR10 |
| `blockers` | detail | an array; `[]` when nothing blocks | [Blockers](#blockers); BR10, BR11 |
| `line_details` | detail; `null` on a list row | a map `{ [line slug]: { priority, priority_origin, allocated_qty, above_allocation } }`. `priority`: `"PRIORITY"` or `"NON_PRIORITY"`. `priority_origin`: `"WORK_ORDER"` (the line holds an allocation) or `"MANUAL"`. `allocated_qty`: Σ(allocated − cancelled) of the line in the line unit, or `null` without an allocation. `above_allocation`: true when the line holds an allocation and `manual_qty` > 0 | BR3, BR4, BR6, BR19 |

The source badge needs no new field: the screen maps the existing `source` (`MANUAL` → "Manual"; `FORECAST_WORK_ORDER` and
`MIXED` → "Work Order", BR3).

`timeline` keeps its discriminated union. The server leaves out the rows of the new types `DRAFT_CREATED`, `DRAFT_GENERATED`,
and `DRAFT_UPDATED`, and `timeline_legacy_skipped` ignores them (`purchase-order.mapper.shared.ts:606-607`). A deployed web
build that parses `timeline` therefore never meets a new type (H06). The new web reads the history endpoint instead.

## Blockers

`blockers[]` has one row per cause, in a fixed order. A row has `cause`, `owners[]` (at least one), `action`, and
`item_slugs[]` (the lines of a line cause; `[]` for a PO cause). The server derives the submit causes from
`findMissingFields` (`completeness.utils.ts:43`) of the PO now. The screen maps each code to its Indonesian text.

| `cause` | Missing key of the gate | `owners` | `action` | Screen text (cause / owner / action) |
|---|---|---|---|---|
| `SUPPLIER_INACTIVE` | `supplier` | `PURCHASE_STAFF` | `CHANGE_SUPPLIER` | "Supplier tidak aktif" / "Staff Purchase" / "Hapus draft dan buat PO dengan supplier aktif" |
| `LINES_INCOMPLETE` | `items` | `PURCHASE_STAFF` | `COMPLETE_LINES` | "Belum ada baris, atau qty atau harga baris masih kosong" / "Staff Purchase" / "Lengkapi qty dan harga baris" |
| `ITEM_INACTIVE` | `items[<slug>].item` | `PURCHASE_STAFF` | `REPLACE_ITEM` | "Item baris tidak aktif" / "Staff Purchase" / "Ganti item baris" |
| `WO_QTY_NOTE_MISSING` | `items[<slug>].manual_reason` | `PURCHASE_STAFF` | `FILL_WO_QTY_NOTE` | "Qty melebihi kebutuhan WO tanpa catatan" / "Staff Purchase" / "Isi catatan qty baris" |
| `EXCHANGE_RATE_INVALID` | `exchange_rate` | `PURCHASE_STAFF` | `UPDATE_RATE` | "Kurs tidak valid" / "Staff Purchase" / "Perbarui kurs" |
| `ETA_MISSING` | `expected_delivery_date` | `PURCHASE_STAFF` | `FILL_ETA` | "ETA belum diisi" / "Staff Purchase" / "Isi ETA" |
| `PAYMENT_TERMS_INVALID` | `payment_terms` | `PURCHASE_STAFF` | `SET_PAYMENT_TERMS` | "Termin pembayaran kosong atau tidak sama dengan total supplier" / "Staff Purchase" / "Atur termin pembayaran" |
| `IN_APPROVAL` | – (status `PENDING_APPROVAL`) | `PO_APPROVER` | `VIEW_APPROVAL` | "PO sedang dalam proses Approval" / "Approver PO" / "Lihat persetujuan" |

The optional keys of BR9 (`charges`, `vat`, `override_reason`) are never a cause. The BR6 warning is not a cause. A `DRAFT`
row has only submit causes; a `PENDING_APPROVAL` row has only `IN_APPROVAL`; every other status has `[]`. The owner text
"Approver PO" means a holder of the approve key of the category (receipt-flow BR11); PU3 may change it (P01). The cause,
owner, and action enums live in `packages/shared/src/purchase/po/` (G12), apart from the Recommendation enums.

## Write rules

### Create and replace (`POST /`, `PUT /:slug`)

| Field | JSON form of "empty" | Rule |
|---|---|---|
| `supplier_slug` | missing key, `null`, or `""` | 400 on `supplier_slug` (BR8). Unchanged: required |
| `items` | `[]` | allowed: a draft with 0 lines (BR8). At most 100 lines (existing) |
| `items[].item_id`, `items[].unit_id` | missing key or `null` | 400 on that row (BR8, `purchase_order_items_owner_check`) |
| `items[].ordered_qty` | missing key or `null` | stored as 0; the response shows `0`; the gate reports `items` (BR8, BR9). A sent number keeps the existing bounds (above 0, at most 2 decimals) |
| `items[].unit_price` | missing key or `null` | stored as 0; the response shows `0`; the gate reports `items`. A sent number keeps the existing bounds (`unit-price.ts`) |
| `items[].sync_master_price` | `true` with an empty or 0 price | 400 on that row's `unit_price`: an empty price never reaches the supplier master |
| `items[].priority` (new, optional) | missing key or `null` | a line without allocation stores `NON_PRIORITY` (BR19). A line with an allocation accepts the key only when it equals the read Priority of the line ([data.md](data.md#line-priority)); another value answers 409 `PO_LINE_PRIORITY_LOCKED` and nothing changes (BR5, AC34, AB1). The value of a line with an allocation is never stored |
| `items[].allocations` | – | existing rules (`RECOMMENDATION_ALLOCATION_LOCKED`, `po.service.ts:1585-1600`) |
| `destination_warehouse_slug`, `idempotency_key` on `PUT`, `total_amount`, `supplier_payable_amount`, `po_number` | any value | accepted and ignored: the server never reads them (T21 decision: older modules still send them). Every other unknown key answers 400 (strict schema, AB1, AB10). Unknown keys inside a line row are stripped by the shared row schema |
| `change_reason` (new, `PUT` only, optional) | missing key, `null`, or text that is empty after the control-character strip | the history row stores `reason = null` (BR13, AC31). Otherwise trimmed, at most 500 characters, control characters removed as `RequestPurchaseOrderDeleteSchema` does (S26) |

The draft line schema is a new request schema with the real shape difference (nullable quantity and price, `priority`),
so the amend and cancel schemas keep their bounds (H01, L155). A save never assigns a PO number (BR8). The server computes
totals, the source, and every Priority (S10). The create and the replace write one history row in the same transaction as
the PO change (S02, [flow.md](flow.md#history-rows)).

### Idempotency and resend

| Write | Identity of the first attempt | Resend |
|---|---|---|
| `POST /` | `purchase_candidate_draft_requests` (scope `po-draft:<actor id>`, key, `request_hash`), existing (po-draft-idempotency) | same key and body → the first draft; other body → 409 `IDEMPOTENCY_CONFLICT` |
| `PUT /:slug`, `PATCH /:slug/financials` | `purchase_orders.version` (`expected_version`, D12) | a resend after a lost answer gets 409 `STALE_PURCHASE_ORDER_VERSION`; the page reloads and shows the saved values. No duplicate effect: the history row is in the same transaction as the version bump |
| `POST /:slug/submit`, `POST /:slug/approve` | `purchase_order_decision_requests` (scope `po:<po id>:<action>:<actor id>`), existing | replay → stored detail; other body → 409 `IDEMPOTENCY_CONFLICT` |
| `POST /bulk-submit` | `purchase_order_bulk_requests` (new, [data.md](data.md#models)): the claim of the key (`request_hash`, `response` null) before any draft effect, then the whole result; plus one `purchase_order_decision_requests` row per submitted draft | other body with the same key → 409 `IDEMPOTENCY_CONFLICT` and no draft effect, also while the first request still runs; same body with a stored result → that result with `replayed: true`; same body while `response` is null (a parallel identical request, or a crash after the claim) → the loop runs again with one effect per draft, then the first stored result returns ([flow.md](flow.md#bulk-submit)) |

### Bulk submit

Request (strict): `items` (1–100 of `{ slug, expected_version }`, unique `slug`), `expected_policy_revision`,
`idempotency_key` (UUID). 0 or more than 100 items, or a repeated slug, answers 400 and changes nothing (BR12, AC29, AB7).
Under act-as: 403 (AC30).

The request first claims its key: it inserts the bulk row with `request_hash` and `response` null in its own short
transaction. On P2002 it reads the stored row and calls `assertSameRequest` (`apps/api/src/lib/idempotency.ts:11`); another
hash answers 409 `IDEMPOTENCY_CONFLICT` before any draft changes.

Each draft runs the single submit path on its own (its own transaction, row lock, category key `:order`, the gate, the global
approval setting, `po:<po id>:submit:<actor id>` decision row with the bulk `idempotency_key`). A failed draft does not stop
the others (BR12). The `request_hash` of the bulk row is the SHA-256 of the canonical JSON of the items sorted by slug and
`expected_policy_revision`.

Response `200`: `{ results[], submitted_count, published_count, failed_count, replayed }`. One result per requested slug, in
request order: `slug`, `po_number` (`null` unless published), `outcome` (`SUBMITTED`, `PUBLISHED`, or `FAILED`), `status`
after the run (`null` when not found), `code` (`null` unless `FAILED`), `missing` (the gate keys for `PO_INCOMPLETE`, else
`[]`), `message` (a string only on a `FAILED` row with the code `SUBMIT_REJECTED`; `null` on every other row; the shared `superRefine` of
`ResponsePurchaseOrderBulkSubmitSchema` enforces it, commit `e1855c6546`). The activity log of one bulk submit pairs each slug
with its outcome and code, failed rows first, and a long list ends with "+n lainnya" (`approval.controller.ts:32-51`, commit `6a694be8a2`).

| `code` of a failed draft | When |
|---|---|
| `NOT_FOUND` | no PO with the slug, or a PO outside every read category of the actor (S05) |
| `FORBIDDEN` | the actor lacks `purchase:po:<category>:order` of that draft (AB3) |
| `STALE_PURCHASE_ORDER_VERSION` | `expected_version` differs |
| `PURCHASE_ORDER_INVALID_STATUS` | the PO is not `DRAFT` |
| `PO_INCOMPLETE` | the gate found missing keys (`missing[]`) |
| `STALE_PURCHASE_APPROVAL_POLICY_REVISION` | the global approval setting changed since the screen read it (existing submit code, `purchase-approval-policy.shared.ts:35-36`) |
| `IDEMPOTENCY_CONFLICT` | a decision row of this draft holds the same key with another body |
| `SUBMIT_REJECTED` | the single submit path refused the draft with another `AppError` (for example a WO allocation overflow, a date rule, or a total limit); `message` holds its text. Any other error fails the whole request (decision 2026-12-28, BR12) |

### History read

`GET /:slug/history?page&take`: page ≥ 1, take 1–100, default 20, the paged envelope (`items`, `total`, `page`, `take`), and
the list window (D10). Order: `created_at desc, id desc`. One row: `id`, `type` (every `PurchaseOrderChangeType` value),
`actor` (`created_by`), `actor_name` (the account name when found, else `null`), `created_at`, `reason` (`null` when empty),
and `changes[]`.

`changes[]` holds one entry per changed field: `field` (a code of the closed list in [data.md](data.md#history-row-shape)),
`line_slug` (`null` for a PO field), `before`, `after` (each a string, number, boolean, or `null`). A `DRAFT_GENERATED` row
also holds `unit_label` and `approver_name`. Rows of the older types map their stored `before` and `after` to the same shape;
a row that does not parse shows `changes: []` and keeps its type, so the read never fails on old data.

## Purchase totals

`GET /api/app/forecast/recommendation/unit/purchase-totals?kind&key&month&year&page&take`: the unit keys of `GET unit`
(recommendation api.md). One row per WO of the unit that is APPROVED or holds an allocation, also a DRAFT WO of a revision
(recommendation BR21, A19): `work_order_id`, `item_id`, `sku`, `name`, `status`, `quantity`, `allocated_qty` (Σ allocated −
cancelled over its allocations, in the item unit), `remaining_qty` (quantity − allocated, at least 0), `unit_name`. Summary:
`wo_count`, `fully_allocated_count`, `open_count`. Order: `sku asc, work_order_id asc`. `page` and `take` (default 20, max 100),
paged envelope. A legacy unit answers the same rows (the totals do not depend on the flow).

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 400 | `VALIDATION_ERROR` | no supplier; a line without item or unit; `sync_master_price` with an empty price; bulk with 0 or more than 100 items or a repeated slug; `tab` with `scope`, or with a `status` outside the "ordered" set | implemented |
| 403 | `FORBIDDEN` | no key of the route; bulk under act-as; a PO of a category the actor cannot read | implemented |
| 404 | `NOT_FOUND` | unknown slug (detail, history, replace, submit) | implemented |
| 409 | `PO_LINE_PRIORITY_LOCKED` | a replace or create sends a Priority on a line with an allocation that differs from its read Priority (`po.service.ts:1198`) | implemented |
| 409 | `RECOMMENDATION_ALLOCATION_LOCKED` | a replace changes a Recommendation allocation | implemented |
| 409 | `STALE_PURCHASE_ORDER_VERSION` | `expected_version` differs (replace, financials, submit) | implemented |
| 409 | `IDEMPOTENCY_CONFLICT` | same key, other body (create, submit, approve, bulk) | implemented |
| 422 | `PO_INCOMPLETE` | submit or approve with missing keys; `details` lists every key (BR9) | implemented (new required keys included) |
| 422 | existing "Hanya draft yang dapat diganti" | replace on a PO that is not `DRAFT` (AB6) | implemented |
| 422 | existing "Hanya draft yang dapat diubah" | financials on a PO that is not `DRAFT` | implemented |

## Consumers

| Endpoint | Consumers |
|---|---|
| `GET /` | PO list (`features/purchase/po/components/index.tsx`), CSV and print reports of the list |
| `GET /:slug` | PO detail, form page (edit), Recommendation unit panel links (read only) |
| `GET /:slug/history` | detail section "Riwayat" |
| `POST /`, `PUT /:slug` | form page |
| `PATCH /:slug/financials` | deployed web builds only (the financials sheet of the old detail) |
| `POST /:slug/submit` | form page, detail submit dialog |
| `POST /bulk-submit` | Ajukan dialog of the list |
| `GET purchase-totals` | Recommendation unit panel tab "Total Pembelian" |
| `GET candidates/<category>` | Removed by the Estimasi Pembelian job (BR16). The page "Kandidat WO Lama" no longer exists; the priced estimate is read from `GET unit/purchase-estimate` ([purchase-estimate](../../forecast/purchase-estimate/api.md)) |

## Contract compatibility

| Change | Breaking (H06) | Note |
|---|---|---|
| List query `tab` | no (optional; old `status` and `scope` keep their rules) | |
| List and detail `priority_summary`, `blocker_count`, `blockers`, `line_details` | no (optional keys on a non-strict object) | |
| `timeline` leaves out the new types | no (an old build never meets them) | |
| New `GET /:slug/history`, `POST /bulk-submit`, `GET purchase-totals` | no (new routes) | |
| Create and replace accept 0 lines, an empty quantity and price, `priority`, `change_reason` | no for requests (old bodies stay valid) | |
| Line response `ordered_qty` bound changes from `positive()` to `nonnegative()` (a draft line may hold 0) | **yes**: a deployed web build that parses a 0 line fails on that draft. Deploy API and web together; only the new form makes such a line | the strict line schema (`po.schema.ts:410`) |
| Submit and approve gate requires Payment Terms, ETA, and the note above the allocation | yes in effect: a PO that passed before may now get 422 `PO_INCOMPLETE` | README D5; deploy check in [flow.md](flow.md#deploy-checks) |
| New `PurchaseOrderChangeType` values | no on the wire (the timeline leaves them out; the history read is new) | enum parity (D06) |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-28 | Records T63: the implementation matches the design. Create and replace accept and ignore three old keys (T21 decision). The bulk result `message` is set only for `FAILED` with `SUBMIT_REJECTED` | no (additive tolerance) | `docs/plans/2026-12-28-purchase-draft-po-core.md` |
| 2026-12-27 | Design of PU1: list `tab`, row and detail fields, history read, bulk submit, incomplete draft lines, manual line Priority, `change_reason`, gate keys, purchase totals read | yes in effect (line `ordered_qty` bound, gate keys): deploy API and web together | `docs/plans/2026-12-28-purchase-draft-po-core.md` |
