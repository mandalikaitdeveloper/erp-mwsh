# Forecast PERCENTAGE settings per Top 6 scope — API

Status: implemented ([plan](../../../plans/2026-12-05-forecast-percentage-settings.md)). Paths use the `/api/app` prefix. No new endpoint and no new permission key.
The settings request and response change shape in two contract phases (see Contract phases).
The forecast rows, reports, and the BOM projection keep their shape; only their values change. The Recipe BOM detail (`GET /forecast/recipe/:fg_slug`) and the recipe reports do not change: the detail maps the recipe without a calculation (`recipe.service.ts:150-156`), and the reports read only the BOM safety line (`recipe.service.ts:277-291`), which BR8 keeps.

| Method | Path | Consumer | Permission | Success | Change |
| --- | --- | --- | --- | --- | --- |
| GET | /forecast/settings | Settings page; Forecast FG and RM pages (settings cache) | `forecast:read` or `forecast:rm:read` | 200 | response shape |
| PUT | /forecast/settings | Settings page → Simpan | `forecast:settings` | 200 | request and response shape |
| PUT | /forecast/settings/horizon | Forecast FG → Horizon select | `forecast:horizon-settings` | 200 | response shape only; request unchanged |
| GET | /forecast/settings/history | Settings → Riwayat panel | `forecast:read` | 200 | snapshot fields (additive) |
| GET | /forecast | Forecast FG list | `forecast:read` | 200 | values only |
| GET | /forecast/export | Forecast FG legacy CSV | `forecast:read` | 200 | values only |
| GET | /forecast/:fg_slug | Forecast FG detail | `forecast:read` | 200 | values only |
| POST | /forecast/report/csv, /forecast/report/print | Forecast FG CSV and print | `forecast:read` | 200 | values only |
| GET | /forecast/recipe | Recipe BOM list (`calculation.forecast`, `calculation.ingredients[].monthly` when calculation is on) | `forecast:recipe:read` | 200 | values only |
| GET | /forecast/recipe/materials/:rm_slug | Recipe materials detail (`totals.monthly`) | `forecast:recipe:read` | 200 | values only |
| GET | /forecast/rm | Forecast RM list and the Recommendation (same list, own columns; `planning.monthly[].effective_need`, `planning.recommendation_quantity`) | `forecast:rm:read` | 200 | values only |
| GET | /forecast/rm/:rm_slug | Forecast RM detail (`FG_BOM` source) | `forecast:rm:read` | 200 | values only |
| GET | /forecast/rm/export | Forecast RM CSV | `forecast:rm:read` | 200 | values only |
| GET | /forecast/rm/planning/report | RM planning report | `forecast:rm:read` | 200 | values only |
| POST | /forecast/rm/report/csv, /forecast/rm/report/print | Forecast RM and Recommendation CSV and print | `forecast:rm:read` | 200 | values only |

## Scope settings object

One shared Zod schema `WarehouseSafetyScopeSchema` (`packages/shared/src/forecast/settings/settings.schema.ts`):

| Field | Rule |
| --- | --- |
| `percentage` | one of `WAREHOUSE_SAFETY_STOCK_PERCENTAGES` (0, 10, …, 70); 0 = Nonaktif |
| `sales_window_months` | integer 1–12 |
| `application_months` | integer 1–12 |

`WarehouseSafetySchema` = `{ top6: WarehouseSafetyScopeSchema, others: WarehouseSafetyScopeSchema }`,
both `.strict()`. The key `others` is the scope that the UI calls "Lainnya".

## Final shape (after the release)

- `ResponseForecastSettingSchema`: `warehouse_safety` required; `warehouse_safety_stock_percentage`
  removed. GET, PUT, and the horizon PUT return it.
- `RequestForecastSettingSchema`: `warehouse_safety` **required, with no default**; the old field
  removed. A body without `warehouse_safety` gets 422 `VALIDATION_ERROR` (README AB3). The reason:
  the schema is not strict, so a default would let an old client body reset the stored values
  silently. A body that still sends the old field gets it stripped and still needs `warehouse_safety`.
- `RequestForecastHorizonSchema`: unchanged (`.strict()`, `fg_horizon_months` only). The horizon PUT
  never writes a scope column (README AC22).
- Validation errors: 422 through `validate("json", …)` (`apps/api/src/lib/validator.ts:10`).
- The settings PUT writes the activity log on every call (`settings.controller.ts:45`) and one
  `forecast_config_histories` row when the snapshot changes (README BR10, AC21).

## Contract phases

History of the rollout inside this PR. The active contract is the Final shape above; no deployed release carries phase 1 or phase 2.

| Phase | Owner | DB | Request | Response |
| --- | --- | --- | --- | --- |
| 1. Contract lock (O4) | ARC (contract executor) | migration 1: six new columns filled; old column kept | old contract kept exactly (old field optional with default 0, as today); `warehouse_safety` added as optional | old contract kept exactly (old field required, as today); `warehouse_safety` added as optional |
| 2. Tracks (O5–O6) | BE, FE | unchanged | BE writes the six columns from `warehouse_safety`; a body without it keeps the stored scope values; BE ignores the old field. FE sends `warehouse_safety` | BE fills both fields (old field = Lainnya percentage). FE reads `warehouse_safety`; while it is absent (lock window only), the form takes the old `warehouse_safety_stock_percentage` for both scopes and only the sales window and the application months from `WAREHOUSE_SAFETY_DEFAULTS` (`@erp/shared`), so a save never writes 0 over the backfill |
| 3. Contract final (O7, after both tracks merge) | ARC | migration 2: drop the old CHECK and column | `warehouse_safety` required; old field removed | `warehouse_safety` required; old field removed |

Phase 2 keeps every layer compiling: no caller reads a dropped column, and the web form compiles
against optional fields (L212). Phase 3 ran in team mode as three tasks (`docs/team.md` → Path ownership): T19 (ARC: migration 2 and the shared schema), T21 (BE), and T24 (FE). Its scope: migration 2, the shared schema change, the
removal of the old field from the backend mapper (`settings.service.ts:81-104`) and the web
fallback, the fixture updates, and the AB3 422 test. Its verification runs the shared gate, the API
gate and tests, and the web gate and tests.

## GET /forecast/settings/history

`ForecastConfigSnapshotSchema` (`history.schema.ts`) for `kind: "SETTINGS"`:

- Keeps `warehouse_safety_stock_percentage` as optional, so old history rows still parse.
- Gets `warehouse_safety` as optional; new rows always carry it.
- Order: the list orders by `id DESC` instead of `created_at DESC, id DESC` (`settings.service.ts:1358`), for every entity type of the history. `id` is the insert order; `created_at` (transaction start) can disagree with it for writes that waited on the settings row lock (README AC20, AC28).
- Render (README BR14): a snapshot with `warehouse_safety` shows six labelled values: "% Safety
  Gudang Top 6", "Rata-rata Sales Top 6", "Bulan penerapan Top 6", and the same three for
  "Lainnya". A snapshot with only the old key shows "Safety Stock Gudang (lama)" with its value. A
  snapshot with neither shows "Safety Stock Gudang (lama): 0% (Nonaktif)", like today
  (`history-snapshot-diff.tsx:58-59`).

## Forecast FG reads and the BOM projection

No field is added or removed. Values follow README BR1–BR13:

- `safety_stock_warehouse` = the Gudang of the FG's scope (BR4).
- `safety_stock_warehouse_percentage` = the `percentage` of the FG's scope.
- `safety_stock_outlet` does not change (BR5).
- `monthly_data[i].safety_addition` (i from 0) = Toko + Gudang when `i < application_months` and the
  row of entry i is PERCENTAGE; else 0. i counts every entry, MODEL entries and entries without a row
  included. Example: n 2, M1 MODEL, M2–M3 PERCENTAGE → only entry 1 (M2) gets it (README AC27).
- Need Produce and the `sortBy=need_produce` order use the same addition (BR9, BR13).
- Recipe BOM, materials, Forecast RM, and Recommendation read the same projection (BR8).
- CSV and print keep their history months (`sales_history_view` or `sales_history_months`); the
  extra issuance months that the sales window needs are not shown.

## Compatibility

| Change | Kind | Consumer impact |
| --- | --- | --- |
| Request `warehouse_safety` required (phase 3) | breaking for the request | The web app ships in the same release; an open old tab gets 422 on save and must reload (data.md → Rollout note); Postman updates in the records task |
| Response old field removed, `warehouse_safety` added | breaking for the response | Same release; no integration client reads settings (`apps/api/src/modules/integration/` has no settings route) |
| History snapshot fields | additive (both optional) | Old rows keep parsing and rendering |
| Forecast rows, reports, BOM projection | values only | – |
