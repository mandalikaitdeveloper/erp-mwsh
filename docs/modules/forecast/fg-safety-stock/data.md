# Forecast — FG safety stock — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and
`apps/api/prisma/migrations/`. This file shows the model and the decisions, not every column
type. Global ERD: `apps/api/docs/DATABASE.md`.

## Model

```mermaid
erDiagram
    FORECAST_SETTING {
        int id PK "always 1"
        int sales_history_months "calculation window, unchanged"
        decimal outlet_service_level "Safety Stock Toko Z, unchanged"
        int warehouse_safety_stock_percentage "new, 0 or 10..70"
    }
    FORECAST ||--o| FG_SAFETY_STOCK : "same fg and period"
    FORECAST {
        string fg_id
        int month
        int year
        decimal base_forecast "unchanged, no Toko or Gudang"
        decimal final_forecast "unchanged, no Toko or Gudang"
        decimal need_produce "unchanged, no Toko or Gudang"
    }
    FG_SAFETY_STOCK {
        string fg_id
        decimal safety_stock_quantity "FC Safety, unchanged, read by the BOM path when FG Forecast is active"
        decimal need_produce "mirror, unchanged"
    }
```

## Models

| Prisma model (table) | Change | Key constraints | Status |
|---|---|---|---|
| `ForecastSetting` (`forecast_settings`) | One new column for the Safety Stock Gudang percentage. The column name is a proposal; the contract lock fixes it | Default 0; named CHECK: the value is 0, 10, 20, 30, 40, 50, 60, or 70 | planned (plan path: PENDING) |
| `Forecast` (`forecasts`) | None. Toko and Gudang are never written here ([README](README.md) BR5) | — | implemented |
| `FGSafetyStock` (`fg_safety_stocks`) | None. With FG Forecast active, the BOM path starts to read `safety_stock_quantity` of the M1 row as the RM safety source ([README](README.md) BR8a, D7). With FG Forecast inactive it does not read this table (BR8b, D11) | Existing unique key FG, month, year | implemented |

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `ForecastSetting` (`forecast_settings`) | `id` (single row) | The new percentage depends only on the row key, like `outlet_service_level`. Gudang quantities are derived on read and not stored | BCNF |

## Delete strategy (D11)

No new table and no delete change. The settings row is never deleted.

## Data rules

- The migration adds one column with default 0. Existing rows get 0 (Nonaktif). No backfill and no
  other table change. The migration is data-preserving (user decision D4).
- The named CHECK holds the allowed list. The shared settings schema holds the same list (BR1).
- The settings history snapshot gains the field. A snapshot saved before this change has no field;
  the read treats it as 0.
- Nothing stores Safety Stock Toko or Safety Stock Gudang. The read derives them from
  `fg_issuances`, the Outlet Sales file, and the settings row ([flow.md](flow.md)).
