# Item UI revisions — API

Delta on the item API ([../api.md](../api.md)) and the item issuance API ([../issuance/api.md](../issuance/api.md)). Status of every row: implemented ([plan](../../../plans/2026-11-30-item-ui-revisions.md)). Every endpoint this file does not name keeps its contract.

## Contract changes (`packages/shared/src/item/`)

| Item | Change | Compatibility | README |
|---|---|---|---|
| `ITEM_CSV_COLUMNS` (`import/import.schema.ts`) | Remove `DESCRIPTION` from both types | The item template and the export lose one column. An old file still imports: see the next row | BR7 |
| Ignored import headers | New constant `ITEM_CSV_IGNORED_COLUMNS = ["DESCRIPTION"]`. The import accepts these headers and never reads their cells | Additive | BR7, AC19 |
| Required import headers | Move `REQUIRED_COLUMNS` from `apps/api/src/modules/application/item/import/import.service.ts:37-40` to `@erp/shared` as `ITEM_CSV_REQUIRED_COLUMNS`, unchanged values. The web app uses it for the CSV column set | Move only | BR5 |
| Report keys (`item.schema.ts`) | Remove `description` from `ITEM_FG_REPORT_COLUMN_KEYS` and `ITEM_RM_REPORT_COLUMN_KEYS`. Add `ITEM_REQUIRED_REPORT_COLUMN_KEYS` per type (`sku`, `name`, `category`, `unit`; FG also `size`, `gender`), the keys of `ITEM_CSV_REQUIRED_COLUMNS` | A report body with `description` is refused with 422 (the existing body validator). Only the item web screens send this body | BR5, BR7 |
| Issuance template query | New `QueryItemIssuanceImportTemplateSchema`: `mode` = `single` or `multi`, required | New | BR13 |

The item create, update, and detail schemas keep `description` (README BR7: form and detail).

## Endpoints

### `GET /api/app/item/issuance/{fg,rm}/import/template`

| Part | Value |
|---|---|
| Permission | `item:fg-issuance:import` / `item:rm-issuance:import` (`requirePerm`, S01) |
| Query | `mode`: `single` or `multi` (`validate("query", ...)`) |
| Rows | One row per eligible item of the type (issuance BR3): live (`deleted_at` null), FG in any status, RM only with Others on. Sorted by SKU, ascending |
| Columns | `single`: `SKU,QTY`. `multi`: `SKU`, then the code of every active channel, in the order of the channel list of the import page |
| Cells | SKU as stored; every quantity cell empty. Cells pass through the same escape as the issuance CSV export (AB4) |
| Limit | The service counts the eligible items and calls `assertReportSize` (`apps/api/src/lib/table-report.ts`): above `REPORT_MAX_ROWS` (50,000) it answers 400 "Data terlalu besar. Persempit filter; maksimal 50.000 baris." and no file; otherwise it reads the rows sorted by SKU (AB3, S18) |
| Rate limit | The two issuance report limiters, per account and per trusted client IP, with their namespaces `item-issuance-report` and `item-issuance-report-ip` (`issuance.route.ts:34-35`, 30 per minute each, S15) |
| Response | `text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="template-import-issuance-<fg|rm>-<satu-channel|semua-channel>.csv"`. Sent with `csvResponse` (`apps/api/src/lib/api.response.ts`), as the issuance report CSV |
| Activity log | None: a read (A04 covers writes) |
| Errors | 401 without a token, 403 without the key, 400 for an invalid `mode` |

Place: `apps/api/src/modules/application/item/issuance/import/import.route.ts`, beside `/{fg,rm}/import/preview`. The route has no path parameter, so no route order risk.

### `POST /api/app/item/{fg,rm}/report/csv` and `/report/print` (existing)

Body unchanged in shape. The `columns` list no longer accepts `description` (BR7): 422. The web app sends:

- CSV: `ITEM_REQUIRED_REPORT_COLUMN_KEYS` of the type, then the visible optional keys in table order (BR5).
- Print: the visible keys in table order (BR5).

The server keeps the column order it receives, as today. The supplier read check of purchase BR8 stays (AB5).

### Item import preview and execute (existing)

The header check accepts `ITEM_CSV_COLUMNS` plus `ITEM_CSV_IGNORED_COLUMNS` (BR7). A `DESCRIPTION` cell is never parsed, so its content cannot fail a row (AB6). A new item from the import has no description; an update keeps the stored one (AC19).

### Item issuance report (existing)

No change. The web app stops sending a picked column set for print and sends the visible columns instead (BR6). The CSV stays in the import format.

## Consumers

| Endpoint or item | Consumer |
|---|---|
| Template endpoint | Issuance import page, "Unduh Template" (ui.md) |
| `ITEM_CSV_REQUIRED_COLUMNS`, `ITEM_REQUIRED_REPORT_COLUMN_KEYS` | Item import service; item list report columns (web) |
| `ITEM_CSV_IGNORED_COLUMNS` | Item import service |
| Report keys without `description` | Item report service; item list report columns (web) |
