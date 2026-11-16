# Prodev — API

> Item master (2026-11): `FAVOURITE` is removed from the status values; a Prodev member is an FG-only item ([item master](../inventory/item-master/README.md): IM3, IM12).

After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/prodev/`) and
the route files in `apps/api/src/modules/application/prodev/`. This file lists endpoints,
permissions, and error cases. It does not copy Zod fields. Error envelope and codes:
`apps/api/docs/ERROR_HANDLING.md`.

Base path: `/api/app/prodev`. Every endpoint returns 401 without a valid session.

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/projections` | List, paged (D10) | `prodev:read` | 200 | 400, 401, 403 | implemented |
| GET | `/projections/:id` | Detail: group, members (with `fg_created`), reference mapping, launch, horizon, status, version, `group_adopted`, and the server-computed `default_abbreviation` and `gender` for FG added in an edit (change 2026-11-06, N10) | `prodev:read` | 200 | 401, 403, 404 | implemented |
| POST | `/projections` | Create Projection; a new group (name, abbreviation, gender) or an adopted group id (BR25); members: an adopted FG by slug, or a new FG by code only (BR23, BR24); member BOMs; copy sales (one transaction; `bodyLimit` 512 KiB) | `prodev:manage` | 201 | 400, 401, 403, 409, 413, 422 | implemented (change [2026-11-06-prodev-fg-from-reference](../../plans/2026-11-06-prodev-fg-from-reference.md)) |
| PUT | `/projections/:id` | Edit with `version`: group name (new group only), members (add a new FG by code, remove a created FG, BR26), references, member BOMs, period (`bodyLimit` 512 KiB). The group mode does not change | `prodev:manage` | 200 | 400, 401, 403, 404, 409, 413, 422 | implemented (change [2026-11-06-prodev-fg-from-reference](../../plans/2026-11-06-prodev-fg-from-reference.md)) |
| DELETE | `/projections/:id` | Delete (BR17); keeps an adopted group; soft deletes each created FG (BR26) | `prodev:manage` | 200 | 401, 403, 404, 409 | implemented (change [2026-11-06-prodev-fg-from-reference](../../plans/2026-11-06-prodev-fg-from-reference.md)) |
| GET | `/fg-options` | Step-2 rows (BR1); `reference_group_id` and `abbreviation` are required in both modes (N8): without `adopt_group_id`, one row per reference member with its code, name, role, and suggested new code (BR24); with `adopt_group_id`, the group FG fill the rows of their role, extra rows hold other FG of a role, an FG whose role the reference lacks gets a row with no reference FG (the client must pick one, BR2), and the other rows suggest a new code. Each row has a kind: `NEW_FG` (reference fields set, `fg` null, a suggested code) or `ADOPTED` (`fg` set; the reference slug, code, name, and role are null only on a row without a role match). Replaces the `group_name` match and the free FG list | `prodev:manage` | 200 | 400, 401, 403, 404, 422 | implemented ([2026-11-06-prodev-fg-from-reference](../../plans/2026-11-06-prodev-fg-from-reference.md)) |
| GET | `/adoptable-groups` | Groups that can be adopted (BR25: 1 to 20 members, all `NEW_LAUNCHING`, non-Others, non-deleted, no Projection), paged, search by name, with member count and the default code abbreviation: the text after the first `-` in the code of the member with the lowest FG code; none when that code has no `-`, and step 1 then needs the user to type it | `prodev:manage` | 200 | 401, 403, 422 | implemented ([2026-11-06-prodev-fg-from-reference](../../plans/2026-11-06-prodev-fg-from-reference.md)) |
| GET | `/reference-groups` | Groups with `ACTIVE` or `FAVOURITE` members, paged, search by name | `prodev:manage` | 200 | 401, 403, 422 | implemented |
| GET | `/reference-groups/:id/members` | Members with role, gender (BR24 default, change 2026-11-06), status, and sales of the last `sales_history_months` closed months, paged (take ≤ 100), for the step-1 preview (BR1) | `prodev:manage` | 200 | 401, 403, 404, 422 | implemented |
| GET | `/reference-fg/:fg_slug/bom` | BOM lines of one reference FG, to fill step 3 (BR15); 400 when it has more than 200 lines, with the line count | `prodev:manage` | 200 | 400, 401, 403, 404 | implemented |
| GET | `/rm-options` | RM for the BOM combobox: not deleted, not Others; search by name or barcode; paged (take ≤ 100) | `prodev:manage` | 200 | 401, 403, 422 | implemented |
| GET | `/projections/:id/sales` | Copied sales per member and month | `prodev:read` | 200 | 401, 403, 404 | implemented |
| GET | `/projections/:id/bom` | BOM lines of each member (BR15) | `prodev:read` | 200 | 401, 403, 404 | implemented |
| POST | `/projections/:id/run` | Run the Prodev forecast (BR4) | `prodev:manage` | 200 | 400, 401, 403, 404, 409, 422 | implemented |
| GET | `/projections/:id/forecast` | Prodev FG forecast per member and month | `prodev:read` | 200 | 401, 403, 404 | implemented |
| PATCH | `/projections/:id/forecast` | Manual final forecast for one member and month, with the row `version` (BR22) | `prodev:manage` | 200 | 400, 401, 403, 404, 409, 422 | implemented |
| GET | `/projections/:id/recommendation` | Prodev Forecast RM and Recommendation per RM, paged (BR5, BR7); no stock or Open PO field (BR6) | `prodev:read` | 200 | 400, 401, 403, 404 | implemented |
| PUT | `/projections/:id/recommendation/corrections` | Bulk set or clear the target per RM, at most 100 rows, each with its `version` (BR7, BR22) | `prodev:manage` | 200 | 400, 401, 403, 404, 409, 413, 422 | implemented |
| POST | `/projections/:id/work-orders` | Upsert DRAFT Prodev Work Orders for selected RM; with `idempotency_key`; at most 100 rows, each with `expected_work_order_id` and `expected_version` (BR18) | `prodev:manage` | 200 | 400, 401, 403, 404, 409, 413, 422 | implemented |
| DELETE | `/projections/:id/work-orders` | Discard `DRAFT` Prodev Work Orders, at most 100 rows, each with `work_order_id` and `expected_version` (BR20) | `prodev:manage` | 200 | 401, 403, 404, 409, 413, 422 | implemented |
| POST | `/projections/:id/finish` | Selesai Proyeksi (BR13) | `prodev:finish` | 200 | 401, 403, 404, 409 | implemented |

## List query

| Param | Values | Default |
|---|---|---|
| `page`, `take` | page ≥ 1; take 1–100 | 1, 20 |
| `search` | group name | empty |
| `status` | `OPEN`, `FINISHED` | all |
| `sortBy` | `created_at`, `launch` | `created_at` |
| `sortOrder` | `asc`, `desc` | `desc` |

The Recommendation list takes `page`, `take`, and `search` (RM name or code). It covers the whole Projection; the Work Order upsert carries its own `month` and `year` (BR7).

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 409 | `STALE_VERSION` | Stale `version`; stale `expected_work_order_id` or `expected_version` on a Work Order row (D12, as `reject.service.ts:50`) | implemented |
| 409 | `CONFLICT` | group name taken; FG already in a Projection; finish or edit on a `FINISHED` Projection; finish with a `DRAFT` Prodev Work Order; delete with a Prodev Work Order; Work Order upsert on an `APPROVED` row | implemented |
| 400 | `VALIDATION_ERROR` (status 400, `details` path of the member row, as the FG builder) | New FG code taken by an FG, deleted FG included, from the pre-check or a P2002 race (BR24; duplicate = 400, `rules/architecture.md:186`) | implemented ([2026-11-06-prodev-fg-from-reference](../../plans/2026-11-06-prodev-fg-from-reference.md)) |
| 409 | `CONFLICT` | Adopted group already used by a Projection (BR25; a state conflict) | implemented ([2026-11-06-prodev-fg-from-reference](../../plans/2026-11-06-prodev-fg-from-reference.md)) |
| 400 | `BAD_REQUEST` | Business rule (`BadRequestError`): member not `NEW_LAUNCHING`; reference not `ACTIVE`/`FAVOURITE`; member without reference | implemented |
| 400 | `BAD_REQUEST` | Two new FG with one code (BR24); adopted group not eligible, or an adopted FG left out (BR25); a removed member that Prodev did not create (BR26); a new FG for an Others reference FG or one without a role (BR23) | implemented ([2026-11-06-prodev-fg-from-reference](../../plans/2026-11-06-prodev-fg-from-reference.md)) |
| 409 | `IDEMPOTENCY_CONFLICT` | Work Order upsert: same `idempotency_key`, other payload | implemented |
| 413 | `PAYLOAD_TOO_LARGE` | Body over `bodyLimit`: 256 KiB on bulk corrections and Work Order routes, 512 KiB on Projection create and edit | implemented |
| 422 | `VALIDATION_ERROR` | Route validator (Zod, `validate` default): unknown fields (strict), horizon or launch out of range, malformed ids or quantities, more than 100 rows, a string over its `.max()` | implemented |
| 404 | `NOT_FOUND` | Unknown Projection; unknown RM in a correction | implemented |

## Changes in other modules

| Endpoint | Change | Breaking (H06) | Status |
|---|---|---|---|
| `GET /api/app/purchase/po/candidates/{fragrance,general/local,general/import}/:rm_slug/suppliers` (buckets) | Bucket adds optional `work_order_source`: `GENERAL`, or `PRODEV` with Projection id, name, and FG names | no (additive) | implemented |
| `GET /api/app/purchase/po/candidates/{fragrance,general/local,general/import}` | Candidate rows count General and Prodev approved Work Orders | no (values only) | implemented |
| FG sheet sync row (`inventory/fg/sheet/sheet.utils.ts`) | A text cell that starts with `=`, `+`, `-`, `@`, tab, or CR gets a leading `'` (SEC-01, S18); it covers every FG writer | no (sheet text only) | implemented ([2026-11-06-prodev-fg-from-reference](../../plans/2026-11-06-prodev-fg-from-reference.md)) |
| Inventory FG create, builder, bulk import, delete, and sheet service (internal) | `generateUniqueFGSlug` (callers `fg.service.ts:239`, `builder.service.ts:82`, `bulk.upsert.ts:124`) and the FG sheet record producer move to a shared place that Prodev also imports (A02); behavior unchanged; a batch slug form is added for Prodev (D09) | no | implemented ([2026-11-06-prodev-fg-from-reference](../../plans/2026-11-06-prodev-fg-from-reference.md)) |
| `PATCH /api/app/inventory/fg/:slug`, `PATCH /api/app/inventory/fg/status/:slug`, `PATCH /api/app/inventory/fg/forecast-eligibility`, `DELETE /api/app/inventory/fg/:slug` | FG row lock first; 409 when the write changes the status, Others flag, deletion, group, or role (`forecast_group_change`) of an `OPEN` member (BR12, BR19) | no (new error case) | implemented |
| FG import | FG row lock first; an `OPEN` member row whose status changes is skipped and named in `warnings` (BR12, BR19, SEC-04). The FG sheet sync only mirrors out: no change | no | implemented |
| `GET`/`PUT`/`DELETE /api/app/forecast/settings/groups[/:id]` | Hide and refuse a group of an `OPEN` Projection (BR12) | no | implemented |
| `PUT`/`DELETE /api/app/forecast/recipe/:fg_slug`, Recipe import | FG row lock first; 409 or row error for an `OPEN` member (BR12, BR15, BR19) | no (new error case) | implemented |
| Forecast RM list, detail, reports, Work Order save and reset | Open PO unchanged; supply = stock + "Di QC" + Open PO − reservation + finished supply, also for the anchor-group coverage (BR8, BR16); additive row field `prodev_reservation` ("Cadangan Prodev"); Work Orders are General only (BR10) | no (additive field, values change) | implemented |
| `GET /api/app/purchase/po/prodev-sources?po_item_slugs=` (new) | For up to 100 PO line slugs (`items[].slug`, `line.slug`), possibly of several POs: the Projection names of each line's Prodev allocations, for the "Termasuk Prodev" label (BR11); the PO read permissions; lines the actor cannot read are left out; the strict PO item schema does not change (L034) | no (new endpoint) | implemented |
| PO Candidate approve (`.../work-order/approve`, `.../approve-bulk`) | Locks the Work Order by id and RM for both sources (BR10); self-approval of a Prodev Work Order → 403, or a `FAILED` bulk row with code `SELF_APPROVAL` (BR21); a Prodev bucket has `correction: null` | no (new error case, new enum value) | implemented |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-05 | New `prodev` contract; additive fields on the candidate bucket and Forecast RM row; bulk code `SELF_APPROVAL`; new PO endpoint `prodev-sources` (batch) | no | [plan](../../plans/2026-11-05-prodev-new-launching.md) |
| 2026-11-06 | Projection create and edit body: group mode (new with name, abbreviation, gender; adopted with group id and gender) and members as adopted FG slug or new FG code; `fg-options` query and rows change; new `adoptable-groups`; detail adds `group_adopted`, `default_abbreviation`, `gender`, and per member `fg_created`; reference members add `gender` | yes inside `prodev` only; the API and the web app deploy together; no other module reads these schemas (README → SOP decisions, H06) | implemented ([2026-11-06-prodev-fg-from-reference](../../plans/2026-11-06-prodev-fg-from-reference.md)) |
