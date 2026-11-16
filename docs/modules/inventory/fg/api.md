# FG bulk status API

> Item master (2026-11): an FG is an item with an active FG role. `finish_goods` and `fg_stocks` are frozen; the menu reads `items`, `finish_good_details`, and `item_stocks`. The pair, `paired_fg_id`, the paired RM endpoints, the paired stock setting, and the FG statuses `PENDING` and `FAVOURITE` are removed ([item master](../item-master/README.md): IM1, IM2, IM3, IM8). Text below that names them describes the state before the release.

| Method and path | Permission | Request and response schemas | Success | Status |
|---|---|---|---|---|
| `PATCH /api/app/inventory/fg/bulk/status` | `inventory:fg:write` | `RequestFGBulkStatusSchema` and `ResponseFGBulkStatusSchema` | 200 with the changed count | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |

Keep both schemas in `packages/shared/src/inventory/fg/fg.schema.ts`. Limit the JSON body to 512 KiB.

Use the existing authentication and validation error envelope. Return 409 `FG_BULK_STATUS_BLOCKED` if the batch contains an unavailable FG or a protected status change.

Define `FGBulkStatusBlockedDetailsSchema` beside the request and response schemas in the shared contract. Parse error details with that schema in the web app.

The details contain a `blocked` list with at most one entry per requested slug. Each entry contains the slug, a nullable product code, and one reason from this table.

| Reason | Meaning |
|---|---|
| `UNAVAILABLE` | The selected FG is missing or in Trash. Use a null product code. |
| `PRODEV_OPEN_MEMBER` | Prodev protects the requested status change. Include the product code. |

Log the target status and changed count after success. Include the first changed slug when the batch changes an FG. Derive the actor from the authenticated request.

## Trash and restore

| Method and path | Permission | Response schema | Success | Status |
|---|---|---|---|---|
| `DELETE /api/app/inventory/fg/:slug?trash_paired_rm=true\|false` | `inventory:fg:delete` | `QueryFGDeleteSchema` (default true, TD1); `ResponseFGDeleteSchema`: `{ slug, paired_rm: { slug, barcode, name } \| null, released_rm?: { slug, barcode, name } \| null }` (TD4) | 200; `paired_rm` is the RM that this delete moved to Trash; `released_rm` is the RM that `trash_paired_rm=false` released | implemented ([plan](../../../plans/2026-11-11-fg-trash-paired-rm.md); `trash_paired_rm`: [plan](../../../plans/2026-11-12-fg-pair-create-delete-option.md)) |
| `PATCH /api/app/inventory/fg/restore/:slug` | `inventory:fg:write` | `ResponseFGSchema` | 200 with the restored FG | implemented ([plan](../../../plans/2026-11-11-fg-trash-paired-rm.md)) |

`ResponseFGSchema` carries `paired_rm: { slug, barcode, name, is_deleted } | null` on every FG response (list, detail, create, update, restore, builder).

| Error | When |
|---|---|
| 404 | The FG is missing, or not live (delete) or not in Trash (restore). |
| 409 `FG_PAIRED_RM_IN_USE` | Another live FG uses the paired RM in its recipe. Details: `FGPairedRmInUseDetailsSchema` = `{ rm_slug, fg_codes (1–20, sorted), total }`. The message lists the same codes. |
| 409 `CONFLICT` | A deadlock or serialization failure. Message `Data sedang diproses. Coba lagi.` |

The activity log: `Soft deleted FG <code>; trashed paired RM <rm id> (<barcode or ->)`, then the removed anchor group item. The restore log: `Restored FG <code>`, plus `; restored paired RM <rm id> (<barcode or ->)` when it restored an RM.

## Paired RM link

| Method and path | Permission | Request and response schemas | Success | Status |
|---|---|---|---|---|
| `POST /api/app/inventory/fg/:slug/paired-rm` (JSON body at most 4 KiB, 413 above) | `inventory:fg:write`, then `inventory:rm:write` and `forecast:recipe:write`; mode `EXISTING` also `inventory:rm:read` (README P1–P15) | `RequestFGPairedRmSchema`: mode `EXISTING` with an RM slug, or mode `NEW`. Response `ResponseFGSchema` | 200 with the FG and its `paired_rm` | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| `GET /api/app/inventory/rm` (changed) | `inventory:rm:read` | `QueryRMSchema` adds an optional `paired` boolean and an optional exact `barcode`. `paired=false` returns only RM without a paired FG. `barcode` matches the whole barcode, not a part, and also returns an RM in Trash (a barcode is unique, so at most one row). `ResponseRMSchema` adds optional `is_paired`, true also when the paired FG is in Trash; `paired_fg` stays null for a trashed FG | 200 | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |

Keep `RequestFGPairedRmSchema` in `packages/shared/src/inventory/fg/fg.schema.ts`. It is strict.

| Error | When |
|---|---|
| 403 | A required key is missing. |
| 404 | The FG is missing or in Trash, or the RM is missing or in Trash. |
| 409 `FG_ALREADY_PAIRED` | The FG has a paired RM, live or in Trash (P1). |
| 409 `RM_ALREADY_PAIRED` | The RM has a paired FG (P2), also after a concurrent pair. |
| 409 `RM_BARCODE_TAKEN` | Create mode and an RM has the FG code as barcode (P5). For a caller with `inventory:rm:read`, the details name that RM: slug, name, `is_deleted`. Else no details. |
| 409 | The FG is an open Prodev member and P6 adds a recipe item (P7). The recipe save message. |
| 422 | Validation, or an `is_others` RM (P2), or create mode with an FG without a unit or with a code over 50 characters (P4). |
| 422 `PAIR_UNIT_MISMATCH` | Link mode and the RM unit differs from the FG unit, or one is empty (P2). |
| 409 `CONFLICT` | A deadlock or serialization failure (P10). Message `Data sedang diproses. Coba lagi.` |

The activity log, with control characters removed from the code and the barcode (S26): `Paired FG <code> with RM <rm id> (<barcode or ->)`, plus `; created RM` and `; added to recipe` when they apply.

## Pair invariant on edit and import

| Endpoint | Change | Status |
|---|---|---|
| `PATCH /api/app/inventory/fg/:slug` (FG edit) | 422 `PAIR_UNIT_LOCKED` when the new unit differs from the unit of the paired RM (README P11, P12) | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| `PUT /api/app/inventory/rm/:slug` (RM edit) | 422 `PAIR_UNIT_LOCKED` when the new unit differs from the unit of the paired FG, or `is_others` becomes true on a paired RM | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| FG import and RM import, preview and execute | A row error on the row; the other rows continue | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| `PATCH /api/app/inventory/rm/forecast-eligibility` (RM Others bulk action) | 422 `PAIR_UNIT_LOCKED` for the whole batch when it sets Others on a paired RM | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |

Messages: unit change `Unit tidak bisa diubah: produk ini punya pasangan FG/RM`; Others change `RM pasangan FG tidak bisa dijadikan Others`. A `check_violation` from the pair trigger (README P14) maps to the same 422.

## Pair at create

| Method and path | Permission | Request | Success | Status |
|---|---|---|---|---|
| `POST /api/app/inventory/fg` (changed) | `inventory:fg:write`; with `paired_rm` also `inventory:rm:write` and `forecast:recipe:write`, and `inventory:rm:read` in mode `EXISTING` | `RequestFGSchema` adds optional `paired_rm` = `RequestFGPairedRmSchema` (README PC1–PC3) | 201 with the FG and `paired_rm` | implemented ([plan](../../../plans/2026-11-12-fg-pair-create-delete-option.md)) |

The errors of `POST /:slug/paired-rm` apply, except 404 for the FG and 409 `FG_ALREADY_PAIRED`. The FG update route and the builder `fg` body refuse `paired_rm` with 422. The activity log: `Created FG <code>`, plus the pair text of the pair route when a pair was made.

## Paired FG stock setting

| Endpoint | Change | Status |
|---|---|---|
| `POST /api/app/inventory/fg` (Create FG), `POST /api/app/inventory/fg/builder` (the `fg` part), `PATCH /api/app/inventory/fg/:slug` (Edit FG) | `inventory:fg:write`. `RequestFGSchema` adds the optional boolean setting (README F1); omitted on create means false, omitted on edit keeps the value. No pair check (F2) | implemented ([plan](../../../plans/2026-11-12-rm-paired-fg-stock.md)) |
| `GET /api/app/inventory/fg/:slug` and the FG list | `ResponseFGSchema` adds the setting (additive, H06) | implemented ([plan](../../../plans/2026-11-12-rm-paired-fg-stock.md)) |

`RequestFGSchema` and `ResponseFGSchema` stay in `packages/shared/src/inventory/fg/fg.schema.ts`; `RequestFGBuilderSchema` reuses `RequestFGSchema` (`packages/shared/src/inventory/fg/builder/builder.schema.ts:42`). FG import does not map the field (F1).
