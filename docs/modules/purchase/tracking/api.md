# Purchase Order Tracking API

Status: implemented. [Approved plan](../../../plans/2026-11-18-purchase-order-tracking.md).

Base path `/api/app/purchase/tracking`. Shared contract `packages/shared/src/purchase/tracking/`. Purchase mounts the tracking router. The existing RPC entry exposes the typed routes.

| Method | Path | Purpose | Permission | Success | Errors | Consumer |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/` | Find accessible active or historical PO rows. Return paged results and the filtered count. | Tracking read | 200 | 400, 401, 403 | [List report](ui.md#po-tracking) |
| GET | `/:poSlug` | Read the PO, payment state, items, tracking availability, quantity summaries and capabilities. | Tracking read | 200 | 400, 401, 403, 404 | [Detail](ui.md#po-tracking-detail), [shipment form](ui.md#shipment-page) |
| GET | `/:poSlug/shipments` | Read the paged shipment summaries and item allocations. | Tracking read | 200 | 400, 401, 403, 404 | [Shipments](ui.md#po-tracking-detail) |
| GET | `/:poSlug/shipments/:shipmentSlug` | Read a shipment and its revision. | Tracking read | 200 | 400, 401, 403, 404 | [Shipment form](ui.md#shipment-page) |
| GET | `/:poSlug/changes` | Read the paged audit journal, including actor, before and after values, and reason. | Tracking read | 200 | 400, 401, 403, 404 | [Change history](ui.md#po-tracking-detail) |
| PUT | `/:poSlug/items/:poItemSlug/production` | Set the production progress for one PO Item. | Tracking write | 200 | 400, 401, 403, 404, 409, 413, 415, 422 | [Production dialog](ui.md#po-tracking-detail) |
| POST | `/:poSlug/shipments` | Add a shipment, with confirmation date if already shipped. Refuses a PO Item quantity above its shippable quantity (BR31): 422 `VALIDATION_ERROR`, details path `items.<n>.quantity`, message "Kuantitas melebihi sisa yang dapat dikirim (<qty>)". | Tracking write | 201, 200 on replay | 400, 401, 403, 404, 409, 413, 415, 422 | [New shipment](ui.md#shipment-page) |
| PATCH | `/:poSlug/shipments/:shipmentSlug` | Update shipment facts or correct a completed PO's shipment. A raised PO Item quantity above its shippable quantity (this shipment excluded) is refused like POST (BR31); a kept or lowered quantity is allowed. | Tracking write | 200 | 400, 401, 403, 404, 409, 413, 415, 422 | [Existing shipment](ui.md#shipment-page) |

## Access and response boundaries

- Register `purchase:tracking:read` and `purchase:tracking:write`. Writes also require tracking read. Require at least one PO category read grant before looking up records. Follow the system position policy.
- Use `supplierCategoryWhere` for list scope and `derivePurchaseOrderCategory` for the specific PO. Apply category scope before counting or paging.
- Return 403 for missing route grants. Return 404 for a missing PO, a PO outside category scope or a child outside the PO. Reads of draft and pending approval POs also return 404.
- Expose tracking via these endpoints. Preserve existing PO, QC and integration response shapes and access rules. Keep existing Purchase exports free of tracking data.
- Reuse standard envelopes, resource slug formats, pagination and date validators. Bound query strings, notes, references and shipment item arrays in the shared contract.

## List queries

| Endpoint | Parameter | Values | Default |
| --- | --- | --- | --- |
| `GET /` | `tab` | `active`, `history` | `active` |
| `GET /` | `category` | `IMPORT`, `LOCAL`, `FRAGRANCE` | All authorized categories |
| `GET /` | `status` | Active accepts `ORDERED` and `PARTIALLY_RECEIVED`. History accepts `RECEIVED` and `CANCELLED`. An incompatible status returns 400. | All statuses in the tab |
| `GET /` | `search` | Trimmed PO-number search, at most 100 characters | Empty |
| All three lists | `page`, `take` | Page ≥ 1, take 1–100 | 1, 25 |

Use fixed descending orders with a descending ID tie-break: PO date for the PO list, creation time for shipments, and event time for changes. A valid category filter outside the actor's scope produces an empty list.

## Mutation contract

Send a JSON body up to 256 KiB. A larger body returns 413. Send a command key with every write. Send the expected revision for existing production progress or shipment edits. Use the initial revision marker when setting production progress for the first time. Return the saved resource and its revision. On replay, return the first committed result for that command. Reusing the key with different input returns 409 `IDEMPOTENCY_CONFLICT`.

PUT replaces production progress. Use revision zero to create progress on an active PO. A completed PO allows corrections to existing progress with a reason. PATCH updates the supplied shipment fields. A supplied allocation set replaces the previous set.

A PUT or PATCH that changes no stored value returns the current resource. It keeps the revision and writes no change history row (BR21). It reserves no command key: a retry of that key runs every check again, and the same key with other input is a new command, not 409 `IDEMPOTENCY_CONFLICT`. The PO lock and all checks run before this result, so no write is doubled or skips a check.

A write against a stale revision returns 409 `STALE_VERSION`. A write excluded by the PO lifecycle returns 409. Invalid values, a missing required reason or inconsistent calendar dates return 422. Query and parameter validation use the repository's 400 boundary. Authentication failure returns 401.

See the Purchase → Tracking folder in the repository Postman collection for requests and examples. Use response schemas from the shared contract.

## Change 2026-11-23 (QC branch change 3)

- The tracking detail item adds `shippable_qty` (number, ≥ 0): the BR31 shippable quantity per PO Item. Additive (H06).
- The over-shipment reason is no longer accepted as a way to ship above the ordered quantity; `reason` stays optional in the contract for the other reason rules (completed PO corrections).
- The check runs under the PO row lock with the shipment write, so two parallel shipments cannot both use the same room (D14).

## Change 2026-12-11 (termin-tracking S2, S3; planned)

[termin-tracking](../termin-tracking/README.md) changes this module: the list `/purchase/tracking` gets the tabs `Produksi`
(one row per outstanding PO item, BR23–BR24) and `Riwayat` (the per-PO history); a new list `/purchase/delivery` (BR25);
production days and transit days replace the finish date and ETA inputs (BR17, BR26); the first payment starts production
(BR15). The termin-tracking `ui.md`, `api.md`, `data.md`, and `flow.md` (sections S2 and S3) are the design. This module's
rules BR22 (manual ETA) and BR29 (production dates) apply with days as the input.

## Change 2026-12-14 (implemented: production batches)

Plan: [2026-12-14-purchase-production-batch](../../../plans/2026-12-14-purchase-production-batch.md). Additive contract (H06). Permission keys do not change.

| Method | Path | Purpose | Permission | Success | Errors | Consumer |
| --- | --- | --- | --- | --- | --- | --- |
| POST | `/:poSlug/items/:poItemSlug/batches` | Add a batch (`quantity`, optional `production_days`, optional `blocker_note`, `idempotency_key`). Refuses a total above the net quantity: 422. | Tracking write | 201 | 400, 401, 403, 404, 409, 422 | [Item card](ui.md#change-2026-12-14-implemented-production-batches) |
| PUT | `/:poSlug/items/:poItemSlug/batches/:batchSlug` | Set the progress of one batch: `expected_revision`, `quantity`, `production_days`, `blocker_note`, `finished`, `reason` (completed PO), `idempotency_key`. The request has no stage and no date: the server derives the stage (PB-BR9) and owns the dates. Any change of a batch in delivery (`in_delivery` true: days, quantity, note, `finished: false`) is refused with 422 `QUANTITY_ALREADY_SHIPPED` (PB-BR7, revised 2026-12-14); a save that changes nothing is still answered. | Tracking write | 200 | 400, 401, 403, 404, 409, 413, 422 | Item card, dialog |
| DELETE | `/:poSlug/items/:poItemSlug/batches/:batchSlug` | Remove a batch that is not finished (ASSUMPTION A5). JSON body: `expected_revision`, `idempotency_key`, optional `reason`. The journal entry has the operation `DELETE`. | Tracking write | 200 | 401, 403, 404, 409, 422 | Item card |

- `GET /:poSlug` items add `batches[]` (slug, `batch_no`, `quantity`, stage, days, dates, `check_required`, `blocker_note`, `in_delivery`, `revision`), `finished_qty`, and `unallocated_qty`. The existing `production` object stays as the summary of the item.
- The present `PUT /:poSlug/items/:poItemSlug/production` keeps working for an item with exactly one batch and acts on it. With two or more batches it returns 409 `BATCH_REQUIRED`. The web app moves to the batch endpoints in this change.
- `POST` and `PATCH` of shipments: the quantity check of BR31 is followed by the batch check: the BR31 room minus the quantity not finished yet (`net - finished_qty`). Above it: 422 `QUANTITY_NOT_FINISHED` (PB-BR3). An item with no finished batch is refused before any file is stored (`Produksi item ini belum selesai.`). The check runs under the PO row lock with the write (D14).
- Every batch command writes one `PurchaseTrackingChange` row (target `PRODUCTION_BATCH`, operation `CREATE`, `SET`, or `DELETE`) that names the batch number, with the same replay rules as production (PB-BR10). The same key with another payload returns 409 `IDEMPOTENCY_CONFLICT`. A completed PO (RECEIVED) accepts only a correction (`PUT`) of an existing batch with a `reason`. `POST` (add) and `DELETE` (remove) on a completed PO return 409 `PO_NOT_EDITABLE`.

## Change 2026-12-27 (PU4 tracking-simplify; planned (docs/plans/2026-12-28-purchase-tracking-delivery.md))

Design: [tracking-simplify api.md](../tracking-simplify/api.md). Changed items of this file:

| Item | Change | Status |
|---|---|---|
| `GET /` | Tab `active` = tracking status `ORDERED` to `FULLY_RECEIVED`; tab `history` = `COMPLETED`, `CANCELLED`. New query `tracking_status`, `indicator`; `search` also matches shipment references; `status` on `active` also accepts `RECEIVED`. Additive row fields and `summary.cards`. | planned (docs/plans/2026-12-28-purchase-tracking-delivery.md) |
| `GET /:poSlug` | Additive `eta` block, QC quantities, in-transit quantity, pending REJECT follow-up count. | planned (docs/plans/2026-12-28-purchase-tracking-delivery.md) |
| `GET /:poSlug/eta-history` | New. | planned (docs/plans/2026-12-28-purchase-tracking-delivery.md) |
| `PUT /:poSlug/eta` | New tracking write (target `PO_ETA`). | planned (docs/plans/2026-12-28-purchase-tracking-delivery.md) |
| `POST`, `PATCH` shipments | At least one active Packing List before `Terima Fisik` (422 at `documents`). | planned (docs/plans/2026-12-28-purchase-tracking-delivery.md) |
| `GET /:poSlug/changes` | Response `target` adds `PO_ETA` (enum widening, H06 exception). | planned (docs/plans/2026-12-28-purchase-tracking-delivery.md) |
