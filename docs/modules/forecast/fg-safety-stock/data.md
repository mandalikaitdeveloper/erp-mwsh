# Forecast — FG safety stock — Data

Source of truth: `apps/api/prisma/schema.prisma` and `apps/api/prisma/migrations/`. This file shows
the model and the decisions, not every column type. Global ERD: `apps/api/docs/DATABASE.md`.

## Model

```mermaid
erDiagram
    FORECAST_SETTING {
        int id PK "always 1"
        int sales_history_months "calculation months, unchanged"
        int safety_window_months "FC Safety window; BOM safety window when FG Forecast is inactive"
        bool fg_forecast_active "picks the BOM safety source"
        int warehouse_safety_stock_percentage "new: 0 or 10..70"
        int fg_horizon_months "new: 1..12, shared Forecast FG horizon"
    }
    FORECAST ||--o| FG_SAFETY_STOCK : "same fg and period"
    FORECAST {
        string fg_id
        decimal base_forecast "no Toko and no Gudang"
        decimal final_forecast "no Toko and no Gudang"
        decimal need_produce "stored value; the sort does not read it"
    }
    FG_SAFETY_STOCK {
        string fg_id
        decimal safety_stock_quantity "FC Safety; the BOM path reads the M1 row when FG Forecast is active"
    }
    ROLE {
        string id
        text_array permissions "gets forecast:horizon-settings by the migration"
    }
```

## Models

| Prisma model (table) | Change | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `ForecastSetting` (`forecast_settings`) | `warehouse_safety_stock_percentage`, default 0 | CHECK `forecast_settings_warehouse_safety_stock_percentage_check`: 0, 10, 20, 30, 40, 50, 60, 70 | none | replaced 2026-12-05 by six scope columns ([percentage-settings data](../percentage-settings/data.md)) |
| `ForecastSetting` (`forecast_settings`) | `fg_horizon_months`, default 4 | CHECK `forecast_settings_fg_horizon_months_check`: 1 to 12 | none | implemented |
| `Forecast` (`forecasts`) | None. Toko and Gudang are never written here ([README](README.md) BR5) | — | — | implemented |
| `FGSafetyStock` (`fg_safety_stocks`) | None. The BOM path reads the M1 row ([README](README.md) BR8a) | existing unique key FG, month, year | — | implemented |
| `Role` (`roles`) | Data only: the grant of `forecast:horizon-settings` | — | — | implemented |

Migrations: `20261110090000_forecast_warehouse_safety_stock_percentage` and
`20261110130000_forecast_fg_horizon_setting`.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `ForecastSetting` (`forecast_settings`) | `id` (single row) | Both new columns depend only on the row key. Gudang quantities are derived on read and not stored | BCNF |

## Delete strategy (D11)

No new table and no delete change. The settings row is never deleted.

## Data rules

- Both migrations add one column with a default. Existing rows get the default. No backfill of
  forecast data. Apply them with `prisma migrate deploy`.
- Each named CHECK holds the allowed values. The shared settings schema holds the same values.
- The horizon migration appends `forecast:horizon-settings` to every role that holds
  `forecast:adjust`, once. Its test builds `roles` from the real table
  (`apps/api/src/test/migration/forecast-fg-horizon-setting.test.ts`, lesson L096).
- The settings history snapshot holds the percentage. A snapshot from before the field reads as 0.
  The horizon is not in the snapshot; the activity log records its changes.
- Nothing stores Safety Stock Toko or Safety Stock Gudang ([flow.md](flow.md)).
