# Forecast — RM forecast buffer — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and
`apps/api/prisma/migrations/`. This file shows the model and the decisions.

## Model

```mermaid
erDiagram
    RM_FORECAST_BUFFER {
        int id PK
        string name
        string name_key UK
        decimal percentage
        boolean is_active "at most one true"
        string created_by
        string updated_by
        datetime created_at
        datetime updated_at
    }
```

The table has no foreign key. The buffer applies to all RM (README → Purpose).

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `RmForecastBuffer` (`rm_forecast_buffers`) | Named buffer percentage; one row may be active | `name_key` unique; CHECK `percentage > 0 AND percentage <= 999.99`; partial unique index on `(is_active) WHERE is_active` | `@@index([updated_at])` | planned |

No new enum.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `RmForecastBuffer` (`rm_forecast_buffers`) | `id`, `name_key` | `name_key` is a stored derived value of `name` (trim, collapse spaces, lower case). It exists for the unique index, as in `forecast_groups.name_key` | BCNF |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `RmForecastBuffer` | hard delete | Activity log keeps the trace | Configuration only; no record refers to it |

## Data rules

- `name_key` unique (BR1). A duplicate create or rename fails with P2002 → 409.
- Partial unique index `rm_forecast_buffers_one_active` on `(is_active) WHERE is_active` (BR3). Prisma cannot declare it: the migration adds it by SQL (`--create-only`). A second active row fails with P2002.
- CHECK `rm_forecast_buffers_percentage_check` (BR2), added by SQL in the same migration.
- The permission migration inserts `forecast:rm:buffer` and grants it to every position that holds `forecast:rm:adjust`.
