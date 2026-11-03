# Forecast — RM forecast buffer — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and
`apps/api/prisma/migrations/`. This file shows the model and the decisions.

## Model

```mermaid
erDiagram
    RAW_MATERIAL ||--o| RM_FORECAST_BUFFER : "has at most one"
    RAW_MATERIAL ||--o{ RM_FORECAST : forecasts
    RM_FORECAST_BUFFER {
        int id PK
        string rm_id UK
        decimal percentage
        boolean is_active
        string created_by
        string updated_by
        datetime created_at
        datetime updated_at
    }
    RM_FORECAST {
        int id PK
        string rm_id
        int month
        int year
        string status
        decimal buffer_percentage_snapshot "new, nullable"
    }
```

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `RmForecastBuffer` (`rm_forecast_buffers`) | One buffer per RM: percentage and active flag | `rm_id` unique, FK to `raw_materials` `onDelete: Cascade`; CHECK `percentage > 0 AND percentage <= 999.99` | `@@index([is_active])`, `@@index([updated_at])` | planned |
| `RMForecast` (`rm_forecasts`) | New nullable column `buffer_percentage_snapshot` (Decimal 5,2), set on finalize | CHECK `buffer_percentage_snapshot IS NULL OR buffer_percentage_snapshot > 0` | none | planned |

No new enum.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `RmForecastBuffer` (`rm_forecast_buffers`) | `id`, `rm_id` | Every column depends on the RM only | BCNF |
| `RMForecast.buffer_percentage_snapshot` | `rm_id, month, year` | Stored derived value: it freezes the live buffer at finalize so a later change cannot alter a finalized period (BR8) | BCNF |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `RmForecastBuffer` | hard delete | Activity log keeps the trace | Configuration only. Finalized periods keep their snapshot |

## Data rules

- `rm_id` is unique: one buffer per RM (BR1). A parallel double create fails with P2002 → 409.
- The CHECK constraints hold the percentage bounds (BR2). The migration adds them by SQL (`--create-only`).
- The permission migration inserts `forecast:rm:buffer` and grants it to every position that holds `forecast:rm:adjust`.
