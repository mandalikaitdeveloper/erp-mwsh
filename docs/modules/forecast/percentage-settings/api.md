# Forecast PERCENTAGE settings per Top 6 scope — API

Status: planned. Paths use the `/api/app` prefix. No new endpoint and no new permission key.
The settings request and response change shape (see Compatibility). The forecast row and the
BOM projection keep their shape; only their values change.

| Method | Path | Consumer | Permission | Success |
| --- | --- | --- | --- | --- |
| GET | /forecast/settings | Settings page, Forecast FG, RM screens | `forecast:read` or `forecast:rm:read` | 200 |
| PUT | /forecast/settings | Settings page → Simpan | `forecast:settings` | 200 |
| GET | /forecast/settings/history | Settings history panel | `forecast:read` | 200 |
| GET | /forecast, /forecast/:fg_id, report and print routes | Forecast FG | `forecast:read` | 200 (values only) |
| GET | Recipe BOM, materials, Forecast RM, Recommendation routes | RM screens | existing keys | 200 (values only) |

## Scope settings object

One shared Zod schema `WarehouseSafetyScopeSchema` (`packages/shared/src/forecast/settings/settings.schema.ts`):

| Field | Rule |
| --- | --- |
| `percentage` | one of `WAREHOUSE_SAFETY_STOCK_PERCENTAGES` (0, 10, …, 70); 0 = Nonaktif |
| `sales_window_months` | integer 1–12 |
| `application_months` | integer 1–12 |

`WarehouseSafetySchema` = `{ top6: WarehouseSafetyScopeSchema, others: WarehouseSafetyScopeSchema }`,
both `.strict()`. The key `others` is the scope that the UI calls "Lainnya".

## GET /forecast/settings

`ResponseForecastSettingSchema` loses `warehouse_safety_stock_percentage` and gets
`warehouse_safety` (the object above). Every other field stays.

## PUT /forecast/settings

`RequestForecastSettingSchema`:

- Gets `warehouse_safety`, **required, with no default**. A body without it gets 422
  `VALIDATION_ERROR` (README AB3). The reason: the schema is not strict, so a default would let an
  old client body reset the stored scope values silently.
- Loses `warehouse_safety_stock_percentage`. A body that still sends it gets the field stripped
  (the schema is not strict) and still needs `warehouse_safety`.
- Validation errors: 422 through `validate("json", …)` (`apps/api/src/lib/validator.ts:10`).
- Writes the activity log (unchanged handler) and one `forecast_config_history` row when the
  snapshot changes (README BR10).

## GET /forecast/settings/history

`ForecastConfigSnapshotSchema` (`history.schema.ts`) for `kind: "SETTINGS"`:

- Keeps `warehouse_safety_stock_percentage` as optional, so old history rows still parse.
- Gets `warehouse_safety` as optional; new rows always carry it.
- The snapshot diff shows six labelled values: "% Safety Gudang Top 6", "Rata-rata Sales Top 6",
  "Bulan penerapan Top 6", and the same three for "Lainnya".

## Forecast FG reads and the BOM projection

No field is added or removed. Values follow README BR1–BR12:

- `safety_stock_warehouse` = the Gudang of the FG's scope (BR4).
- `safety_stock_warehouse_percentage` = the `percentage` of the FG's scope.
- `safety_stock_outlet` does not change (BR5).
- `monthly_data[k].safety_addition` = Toko + Gudang when k < `application_months` of the scope and
  the month row is PERCENTAGE; else 0 (BR6).
- Recipe BOM, materials, Forecast RM, and Recommendation read the same projection (BR8).

## Compatibility

| Change | Kind | Consumer impact |
| --- | --- | --- |
| Request `warehouse_safety` required | breaking for the request | The web app ships in the same release; Postman updates in the records task |
| Response `warehouse_safety_stock_percentage` removed, `warehouse_safety` added | breaking for the response | Same release; no integration client reads settings (`modules/integration/` has no settings route) |
| History snapshot fields | additive (both optional) | Old rows keep parsing |
| Forecast row, BOM projection | values only | – |

During the contract lock (flow §6.2), the response field `warehouse_safety` is added as optional and
the old field stays optional until the `be` track removes it (L212). After the merge, the response
field is required and the old field is gone.
