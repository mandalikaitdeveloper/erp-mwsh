# Forecast Model Switch Margin — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and
`apps/api/prisma/migrations/`. This file shows the model and the decisions, not every column
type.

## Model

```mermaid
erDiagram
    RAW_MATERIAL ||--o{ RM_FORECAST : "forecast per month"
    RAW_MATERIAL ||--o{ RM_FORECAST_MODEL_DECISION : "decision per run period"
    FORECAST_SETTING {
        int id PK
        decimal auto_mape_threshold "existing, nullable"
        decimal auto_switch_margin "new, default 2"
    }
    RM_FORECAST {
        string rm_id FK
        int year
        int month
        enum model_used "read as the previous model at month M-1"
        decimal mape
    }
    RM_FORECAST_MODEL_DECISION {
        int id PK
        string rm_id FK
        int year
        int month
        enum previous_model
        decimal previous_mape
        enum best_model
        decimal best_mape
        enum chosen_model
        decimal chosen_mape
        enum reason
        decimal margin_used
        decimal threshold_used
    }
```

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `ForecastSetting` (`forecast_settings`) | Adds `auto_switch_margin`, Decimal(5,2), default 2 | CHECK `forecast_settings_auto_switch_margin_check`: 0 ≤ value ≤ 100 (migration SQL) | – | planned |
| `RmForecastModelDecision` (`rm_forecast_model_decisions`) | One Auto decision per RM and run start period (BR9) | `@@unique([rm_id, year, month])`; FK `rm_id` → `raw_materials` `onDelete: Cascade`; CHECK `month BETWEEN 1 AND 12`, `year BETWEEN 2000 AND 2100`, `margin_used` 0–100 (migration SQL) | the unique index serves the read by RM, newest first | planned |

`RMForecast` (`rm_forecasts`) does not change. The run reads `model_used` of month M−1 as the
previous model (BR3) and keeps writing `model_used` and `mape` as today.

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `ForecastModelDecisionReason` | `FORECAST_MODEL_DECISION_REASONS` in `packages/shared/src/enums.ts` | `NEW`, `THRESHOLD`, `MARGIN`, `KEPT`, `NO_MAPE` | planned |

`bun run check:parity` fails when the two lists differ.

Reason per rule: `NEW` BR4 (no previous model, or a previous model without a MAPE); `THRESHOLD`
BR5; `MARGIN` BR6; `KEPT` BR7 (also when the previous model is the best); `NO_MAPE` BR12.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `RmForecastModelDecision` (`rm_forecast_model_decisions`) | `id`; (`rm_id`, `year`, `month`) | Every column depends on the RM and the run period. `margin_used` and `threshold_used` are snapshots of `forecast_settings` at run time; they are stored because the settings change later and the row must still explain the decision. `previous_mape`, `best_model`, and `best_mape` are run results that a later run cannot recompute (the history window moves) | BCNF |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `RmForecastModelDecision` | hard delete only by cascade from `raw_materials` | kept without a time limit (ASSUMPTION, README) | An audit row of a run; RM soft delete keeps the rows, and the read returns 404 for a soft-deleted RM |
| `ForecastSetting.auto_switch_margin` | never deleted; changed by PUT settings | audited in `forecast_config_histories` (entity `SETTINGS`) | Singleton settings row |

A period reset of Forecast RM does not delete decisions. A later run of that period replaces
its row (BR9).

## Data rules

- One decision per RM and run start period: unique index `@@unique([rm_id, year, month])`; the
  run writes it with an upsert inside the chunk transaction that holds the RM row lock.
- `auto_switch_margin` 0–100: CHECK `forecast_settings_auto_switch_margin_check`; the contract
  also limits it to 2 decimals.
- Decision period range: CHECK on `month` 1–12 and `year` 2000–2100, as `rm_forecasts`
  (`20261114102523_rm_forecast_period_check`).
- `chosen_model`, `previous_model`, and `best_model` never hold `AUTO` or `PERCENTAGE`: CHECK
  `rm_forecast_model_decisions_concrete_model_check` (migration SQL).
