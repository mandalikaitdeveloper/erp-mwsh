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
| `RmForecastBuffer` (`rm_forecast_buffers`) | Named buffer percentage; one row may be active | `name` VarChar(100), `name_key` VarChar(100) unique; `percentage` `@db.Decimal(5, 2)` with CHECK `percentage > 0 AND percentage <= 999.99`; `@@unique([is_active], where: raw("is_active = true"), map: "rm_forecast_buffers_one_active")` | None beyond the two unique indexes; the table holds at most 100 rows (BR6) | implemented |

| `RMForecast` (`rm_forecasts`) | New nullable column `buffer_percentage_snapshot` (`@db.Decimal(5, 2)`): the active buffer percentage copied at finalize ([apply.md](apply.md) BA5) | CHECK `buffer_percentage_snapshot IS NULL OR buffer_percentage_snapshot > 0` (SQL in the migration) | none | implemented |

No new enum.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `RmForecastBuffer` (`rm_forecast_buffers`) | `id`, `name_key` | `name_key` is a stored derived value of `name` (trim, collapse spaces, lower case). It exists for the unique index, as in `forecast_groups.name_key` | BCNF |
| `RMForecast.buffer_percentage_snapshot` | `rm_id, month, year` | Stored value of the buffer at finalize: a later buffer change must not alter a finalized month (apply.md BA4) | BCNF |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `RmForecastBuffer` | hard delete | Activity log keeps the trace | Configuration only; no record refers to it |

## Data rules

- `name_key` unique (BR1). A duplicate create or rename fails with P2002 → 409.
- Partial unique index `rm_forecast_buffers_one_active` (BR3), declared in `schema.prisma` with `where: raw(...)` (preview feature `partialIndexes`, `schema.prisma:4`; same form as `schema.prisma:259,1834`). A second active row fails with P2002.
- CHECK `rm_forecast_buffers_percentage_check` (BR2). Prisma cannot declare a CHECK: the migration adds it by SQL (`--create-only`).
- A data-only migration appends `forecast:rm:buffer` to `roles.permissions` of every role that holds `forecast:rm:adjust` (pattern: `20261021090000_rm_anchor_group_permission`).
