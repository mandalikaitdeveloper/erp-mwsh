# Item issuance — API

FG item issuance and RM item issuance have the same endpoint set under `/api/app/item/issuance/{type}`, where `{type}` is `fg` or `rm`. Each route takes the key of its type: `item:fg-issuance:*` or `item:rm-issuance:*` (BR14). A route never reads or writes an item of the other type: an `item_id` of the other type answers 404 (BR2, AB1). Requirements: [README.md](README.md). Screens: [ui.md](ui.md).

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/api/app/item/issuance/{type}` | Tab "Per Periode": FG: items with issuance in the range; RM: every live RM item, also without issuance rows (zero cells), as `main`, except with a channel filter (only items with rows in that channel); the RM rekap and the CSV and print of both tabs follow the same rule (release BR26, implemented ([plan](../../../plans/2026-12-19-item-s12e-parity-fixes.md))); paged (BR10, BR12, BR20) | `item:{type}-issuance:read` | 200 | 401, 403, 422 | implemented ([plan](../../../plans/2026-11-27-item-issuance.md)); S12e RM list implemented ([plan](../../../plans/2026-12-19-item-s12e-parity-fixes.md)) |
| GET | `/api/app/item/issuance/{type}/rekap` | Tab "Rekap Bulanan": items with issuance in one month, quantity per channel, paged | `item:{type}-issuance:read` | 200 | 401, 403, 422 | implemented ([plan](../../../plans/2026-11-27-item-issuance.md)) |
| GET | `/api/app/item/issuance/{type}/entry` | Catat page load: one item, one period, every channel with its stored `qty` and lock (`item_id`, `year`, `month`) | `item:{type}-issuance:write` | 200 | 400, 401, 403, 404, 422 | implemented ([plan](../../../plans/2026-11-27-item-issuance.md)) |
| GET | `/api/app/item/issuance/{type}/items` | Eligible item lookup for the Catat page and the lock panel (`search`, `take` ≤ 50): FG live items; RM live items (Others no longer gates, issuance-mode BR1) | `item:{type}-issuance:write` | 200 | 401, 403, 422 | implemented ([plan](../../../plans/2026-11-27-item-issuance.md)) |
| PUT | `/api/app/item/issuance/{type}` | Save one item, one period, 1–100 channels; absolute values, so a repeat gives the same result (BR1, BR4–BR7) | `item:{type}-issuance:write` | 200 | 400, 401, 403, 404, 409, 422 | implemented ([plan](../../../plans/2026-11-27-item-issuance.md)) |
| POST | `/api/app/item/issuance/{type}/lock` | Lock or unlock one item, one period, all channels or one (`action` `lock` or `unlock`); response `{ affected }` (BR7) | `item:{type}-issuance:lock` | 200 | 400, 401, 403, 404, 422 | implemented ([plan](../../../plans/2026-11-27-item-issuance.md)) |
| POST | `/api/app/item/issuance/{type}/report/print` | Print data of the tab "Per Periode", `scope` ALL (list filters) or SELECTED (`item_id` list), chosen columns | `item:{type}-issuance:read` | 200 | 400, 401, 403, 409, 413, 422 | implemented ([plan](../../../plans/2026-11-27-item-issuance.md)) |
| POST | `/api/app/item/issuance/{type}/report/csv` | CSV of the tab "Per Periode"; default columns: `SKU` and each active channel code, summed over the range (multi import format) | `item:{type}-issuance:export` | 200 | 400, 401, 403, 409, 413, 422 | implemented ([plan](../../../plans/2026-11-27-item-issuance.md)) |
| POST | `/api/app/item/issuance/{type}/rekap/report/print` | Print data of the tab "Rekap Bulanan" | `item:{type}-issuance:read` | 200 | 400, 401, 403, 409, 413, 422 | implemented ([plan](../../../plans/2026-11-27-item-issuance.md)) |
| POST | `/api/app/item/issuance/{type}/rekap/report/csv` | CSV of the tab "Rekap Bulanan"; default columns: `SKU` and each active channel code (BR11) | `item:{type}-issuance:export` | 200 | 400, 401, 403, 409, 413, 422 | implemented ([plan](../../../plans/2026-11-27-item-issuance.md)) |
| POST | `/api/app/item/issuance/{type}/import/preview` | Upload a CSV with `year`, `month`, and (single mode) `channel_code`; parse, classify, store the preview. `bodyLimit` 10 MiB before parsing (S06); at most 5,000 data rows and 50,000 entries | `item:{type}-issuance:import` | 200 | 400, 401, 403, 413, 422 | implemented ([plan](../../../plans/2026-11-27-item-issuance.md)) |
| GET | `/api/app/item/issuance/{type}/import/preview/:import_id` | The stored preview of the caller | `item:{type}-issuance:import` | 200 | 401, 403, 404 | implemented ([plan](../../../plans/2026-11-27-item-issuance.md)) |
| POST | `/api/app/item/issuance/{type}/import/execute` | Queue the import job (`import_id`). Period and channel come from the stored preview. Idempotent: a repeat answers 202 with the same job (AB5, J03) | `item:{type}-issuance:import` | 202 | 400, 401, 403, 404, 409 | implemented ([plan](../../../plans/2026-11-27-item-issuance.md)) |
| GET | `/api/app/item/issuance/{type}/import/status/:import_id` | Job progress and counts | `item:{type}-issuance:import` | 200 | 401, 403, 404 | implemented ([plan](../../../plans/2026-11-27-item-issuance.md)) |

Changed existing endpoints:

| Method | Path | Change | Status |
|---|---|---|---|
| GET | `/api/app/inventory/issuance/channels`, `/:id` | `requireAnyPerm` also takes the item issuance `read`, `write`, and `import` keys of both types (the Catat and import pages load the channels; CODE review branch r1 w1 F1) | implemented ([plan](../../../plans/2026-11-27-item-issuance.md)) |
| DELETE | `/api/app/item/{type}/:id/permanent` | An item with issuance answers 409 `ITEM_HAS_ISSUANCE` (BR13) | implemented ([plan](../../../plans/2026-11-27-item-issuance.md)) |
| DELETE | `/api/app/item/{type}/trash` | Deletes only the items in Trash without issuance; response `{ count, skipped }` (additive: `skipped` is new) (BR13) | implemented ([plan](../../../plans/2026-11-27-item-issuance.md)) |

Rate limit (S15): the eight report routes take two limiters, 30 requests per 60 s per account and 30 per 60 s per client IP (`item/issuance/issuance.route.ts`; review be r1 s2 F1). Import execute always answers 202 with `{ import_id, jobId, state: "queued" }`, also for a repeat; the status endpoint holds the real state.

Wire names: the item is `item_id` (UUID) in requests and `item_id`, `sku`, `name` in responses. No slug and no `code` or `barcode` (parent README, round 3). The schemas live in `packages/shared/src/item/issuance/`.

## Queries

| Endpoint | Param | Values | Default |
|---|---|---|---|
| List | `page`, `take` | page ≥ 1; take 1–100; offset inside the ADR 0013 list window | 1, 25 |
| List | `start_year`, `start_month`, `end_year`, `end_month` | 2020–2099; 1–12; start ≤ end | 7 months that end at the latest closed period (`issuance-period.shared.ts:16`) |
| List | `channel_code` | one channel code | – |
| List | `search` | part of `sku` or `name`, case-insensitive (BR12) | – |
| List | `sortBy`, `sortOrder` | `sku`, `name`, `total_qty`, `updated_at`; `asc`, `desc` | `total_qty`, `desc` |
| Rekap | `year`, `month` | required | – (the screen sends the latest closed period) |
| Rekap | `page`, `take`, `search` | as the list | 1, 25 |
| Rekap | `sortBy`, `sortOrder` | `sku`, `name`, `total_qty` | `total_qty`, `desc` |

Query values use `zQueryNumber` from `@erp/shared`, not `z.coerce`.

## Response bodies

| Endpoint | `data` |
|---|---|
| List | `items[]`: `item_id`, `sku`, `name`, `unit`, `size` (FG; `null` for RM), `period_qtys[]` (`year`, `month`, `qty`), `channels[]` (`code`, `name`), `total_qty`, `locked_at`, `locked_by`, `updated_at`; plus `total`, `page`, `take` |
| Rekap | `items[]`: `item_id`, `sku`, `name`, `unit`, `channels[]` (`channel_code`, `channel_name`, `qty`), `total_qty`, `locked_at`, `locked_by`; plus `total`, `page`, `take`, `year`, `month` |
| Entry | `item_id`, `sku`, `name`, `year`, `month`, `channels[]`: `channel_code`, `channel_name`, `is_active`, `qty` (`null` when no record), `locked_at`. Every active channel, plus each inactive channel with a record for the period |
| Items | array of `item_id`, `sku`, `name`, `unit` |
| Save | the entry body after the save, plus `updated` (records written) |
| Lock | `{ affected }` |

`qty` is a JSON number: a whole number for FG, at most 2 decimals for RM (BR5).

## Save body

`item_id`, `year`, `month`, `channels[]` (1–100): `channel_code`, `qty`. A duplicate `channel_code` answers 400 `DUPLICATE_CHANNEL_IN_BULK`. Only the sent channels change.

## CSV and import format

| Mode | Header | Period and channel |
|---|---|---|
| Single | exactly `SKU`, `QTY` | `year`, `month`, `channel_code` of the preview request (`channel_code` required) |
| Multi | `SKU` plus one or more channel codes, no `QTY` | `year`, `month` of the preview request; a `channel_code` in the request answers 400 |

Headers are trimmed and compared in upper case. A header of `CODE` or `BARCODE`, an empty or duplicate header, an unknown channel code, or an inactive channel answers 400 for the whole file (BR8), also when the inactive column holds only zeros (BR19, AC16b). `ALL` is a valid channel column (BR8, round 4). An empty cell is no entry. A cell that starts with `'` loses that one character (as the current import, `fg/import/import.service.ts:88`).

The default CSV export of both tabs is the multi format: `SKU` and each **active** channel code, in code order. A channel that is inactive is not in the default file, because the import refuses its column; the column picker can add it to a report file. The export escapes a cell that starts with `=`, `+`, `-`, `@`, tab, or CR (AB6), as `serializeReportCsv` today.

Row result in the preview (BR9):

| Result | When |
|---|---|
| `write` ("Ditulis") | valid row; a write changes or creates a record |
| `unchanged` ("Tanpa perubahan") | valid row whose `qty` equals the stored value, or a 0 where no record exists |
| `locked` ("Dilewati: terkunci") | the record of the key is locked |
| `error` ("Eror") | SKU unknown, of the other type, not eligible (BR3), on two or more rows, or `qty` invalid (BR5) |

Execute classifies each row again against the locked rows (flow.md → Import); the counts can differ from the preview.

## Import status

| Field | Meaning |
|---|---|
| `import_id`, `state` | `queued`, `running`, `completed`, `failed` |
| `total`, `processed` | entries in the file; entries handled |
| `written`, `unchanged`, `skipped_locked`, `failed` | entries per result |
| `warnings` | at most 100: `row`, `sku`, `channel_code`, `message` |
| `failed_reason` | set when `state` is `failed` |
| `failed_code` | `RM_ISSUANCE_DISABLED` when the worker rejected an RM job by mode, else `null` ([issuance-mode](../issuance-mode/api.md)) |

## Error cases

| Status | `code` | When |
|---|---|---|
| 400 | `PERIOD_NOT_CLOSED` | Save, lock, entry, or import for a period after the latest closed period (BR4) |
| 400 | `CHANNEL_NOT_FOUND`, `CHANNEL_INACTIVE` | Unknown or inactive channel in a save, a lock, or an import header (BR6) |
| 400 | `DUPLICATE_CHANNEL_IN_BULK` | The save body names one channel twice |
| 409 | `RM_ISSUANCE_DISABLED` | RM save, lock, unlock, import preview, or import execute while FG Forecast is active ([issuance-mode](../issuance-mode/api.md); `ITEM_NOT_ELIGIBLE` removed 2026-11-30) |
| 400 | `INVALID_CSV_FORMAT` | Import header errors (above) |
| 400 | `CHANNEL_REQUIRED`, `CHANNEL_NOT_ALLOWED` | Import preview: a single-mode file without `channel_code`, or a multi-mode file with one |
| 404 | `ITEM_NOT_FOUND` | `item_id` unknown, of the other type, or in Trash (BR2, BR3) |
| 409 | `ISSUANCE_LOCKED` | Save over a locked record (BR7) |
| 409 | `CONFLICT` | A parallel write on the same key (serialization failure, mapped as `throwIssuanceWriteError` today) |
| 409 | `ITEM_HAS_ISSUANCE` | Permanent delete of an item with issuance (BR13) |
| 413 | `PAYLOAD_TOO_LARGE` | Import over 10 MiB, 5,000 rows, or 50,000 entries; report body over 16 MiB |
| 422 | `VALIDATION_ERROR` | A field fails the shared schema (for example an FG `qty` 1.5, an RM `qty` 1.255) |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-27 | New endpoints above; new permission keys `item:fg-issuance:{read,write,lock,export,import}`, `item:rm-issuance:{read,write,lock,export,import}`; Clean Trash response gains `skipped`; permanent delete gains 409 `ITEM_HAS_ISSUANCE`; the channel lookup accepts the new read keys | no (additive) | implemented ([plan](../../../plans/2026-11-27-item-issuance.md)) |
