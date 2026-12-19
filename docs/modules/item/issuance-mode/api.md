# Item issuance mode — API

Status: implemented ([2026-11-30-item-issuance-mode](../../../plans/2026-11-30-item-issuance-mode.md))

No new endpoint. The routes of item issuance ([../issuance/api.md](../issuance/api.md)) keep their
paths, permissions, and bodies. Only the RM path (`{type} = rm`) changes. FG routes do not change.

## Changed behavior per route (RM only)

| Method | Path | Change | Rule |
|---|---|---|---|
| GET | `/api/app/item/issuance/rm` | lists every live RM item in the range, also without rows; no `is_others` filter | BR1 (eligibility); release BR26 (zero-row rows, S12e, implemented) |
| GET | `/api/app/item/issuance/rm/rekap` | same | BR1 |
| POST | `/api/app/item/issuance/rm/report/{csv,print}`, `/rm/rekap/report/{csv,print}` | same | BR1 |
| GET | `/api/app/item/issuance/rm/items` (picker) | every live RM item | BR1 |
| GET | `/api/app/item/issuance/rm/entry` | every live RM item; no `ITEM_NOT_ELIGIBLE` | BR1 |
| GET | `/api/app/item/issuance/rm/import/template` | one row per live RM item | BR1 |
| GET | `/api/app/item/issuance/rm/import/preview/:import_id` | unchanged (read) | – |
| PUT | `/api/app/item/issuance/rm` | every live RM item while inactive; 409 `RM_ISSUANCE_DISABLED` while active | BR2, BR3 |
| POST | `/api/app/item/issuance/rm/lock` | 409 `RM_ISSUANCE_DISABLED` while active | BR3 |
| POST | `/api/app/item/issuance/rm/import/preview` | every live RM item is valid while inactive; 409 while active | BR2, BR3 |
| POST | `/api/app/item/issuance/rm/import/execute` | 409 while active; a queued job that meets active mode fails with `failed_code` | BR3 |
| GET | `/api/app/item/issuance/{type}/import/status/:import_id` | new field `failed_code` | BR3 |
| PUT | `/api/app/rbac/roles/:id/permissions` | while active, also keeps the stored `item:rm-issuance:*` keys and drops the submitted ones | BR6 |

Reads (list, rekap, report, picker, entry, template, status) answer 200 in both modes.

## Import status

| Field | Meaning |
|---|---|
| `failed_code` (new, optional, nullable) | `RM_ISSUANCE_DISABLED` when the worker rejected an RM job by mode; `null` for every other state and failure |
| `failed_reason` | unchanged; the user text. A mode rejection stores "Import dibatalkan: RM Issuance nonaktif karena FG Forecast aktif." |

The worker always writes `failed_code` (`null` or the code). A status stored before the release
has no field; the schema reads it as `null`.

## Error cases

| Status | `code` | When |
|---|---|---|
| 409 | `RM_ISSUANCE_DISABLED` | RM save, lock, unlock, import preview, or import execute while FG Forecast is active, or while the settings row is missing (BR3) |
| 400 | `ITEM_NOT_ELIGIBLE` | removed: no RM item is ineligible by Others (BR1, BR2) |

The other error cases of [../issuance/api.md](../issuance/api.md) stay. The mode check comes
before the period, channel, and item checks, so a request in active mode always answers 409
(as forecast/issuance-mode flow.md → RM Issuance write gate).

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-30 | `ResponseItemIssuanceImportStatusSchema` and the stored status gain optional nullable `failed_code` (`RM_ISSUANCE_DISABLED`) | no (additive) | implemented |
