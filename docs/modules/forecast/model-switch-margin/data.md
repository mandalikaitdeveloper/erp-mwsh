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
        datetime model_decisions_since "new, set by the migration"
    }
    RM_FORECAST {
        string rm_id FK
        int year
        int month
        enum model_used "fallback previous model at month M-1 (data before this change)"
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
| `ForecastSetting` (`forecast_settings`) | Adds `auto_switch_margin`, Decimal(5,2), default 2; adds `model_decisions_since`, timestamp, not null, default the migration time (the release date of BR3) | CHECK `forecast_settings_auto_switch_margin_check`: 0 ≤ value ≤ 100 (migration SQL) | – | implemented |
| `RmForecastModelDecision` (`rm_forecast_model_decisions`) | One decision per RM and run start period, Auto or manual, in the RM mode (BR9); the source of the previous model (BR3) | `@@unique([rm_id, year, month])`; FK `rm_id` → `raw_materials` `onDelete: Cascade`; CHECK `month BETWEEN 1 AND 12`, `year BETWEEN 2000 AND 2100`, `margin_used` 0–100 (migration SQL) | the unique index serves the read by RM, newest first | implemented |

`RMForecast` (`rm_forecasts`) does not change. The run reads `model_used` of month M−1 only when
the RM has no decision before M and the row's `updated_at` is before
`forecast_settings.model_decisions_since` (data before this change, BR3). `generated_in` is a
date and cannot separate the release day (design review r3). It keeps writing `model_used`
and `mape` as today.

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `ForecastModelDecisionReason` | `FORECAST_MODEL_DECISION_REASON` (with `ForecastModelDecisionReasonEnumSchema`) in `packages/shared/src/enums.ts`; the singular name lets `check:parity` pair it (`scripts/parity/enum-parity.ts:12`) | `NEW`, `THRESHOLD`, `MARGIN`, `KEPT`, `NO_MAPE`, `MARGIN_OFF`, `MANUAL` | implemented |

`bun run check:parity` fails when the two lists differ.

Reason per rule: `NEW` BR4 (no previous model, or a previous model without a MAPE); `THRESHOLD`
BR5; `MARGIN` BR6; `KEPT` BR7 (also when the previous model is the best); `NO_MAPE` BR12;
`MARGIN_OFF` BR8 (margin 0); `MANUAL` a run with a chosen model (BR9).

Columns by case: `previous_model` and `previous_mape` are null without a previous model;
`previous_mape` is also null for `MANUAL`.
`best_model` and `best_mape` are null for `MANUAL` and `NO_MAPE`. `chosen_mape` is null for
`NO_MAPE`. Every MAPE column holds the value rounded to 2 decimals that the run compared (BR13).

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `RmForecastModelDecision` (`rm_forecast_model_decisions`) | `id`; (`rm_id`, `year`, `month`) | Every column depends on the RM and the run period. `margin_used` and `threshold_used` are snapshots of `forecast_settings` at run time; they are stored because the settings change later and the row must still explain the decision. `previous_mape`, `best_model`, and `best_mape` are run results that a later run cannot recompute (the history window moves) | BCNF |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `RmForecastModelDecision` | hard delete only by cascade from `raw_materials` | kept without a time limit (ASSUMPTION, README) | A run record and the BR3 source; RM soft delete keeps the rows, and the read returns 404 for a soft-deleted RM |
| `ForecastSetting.auto_switch_margin` | never deleted; changed by PUT settings | audited in `forecast_config_histories` (entity `SETTINGS`) | Singleton settings row |

Reset Forecast of a period does not delete decisions. A later run of that period replaces the
values of its row and keeps the frozen previous model (BR3, BR9, AC19).

## Data rules

- One decision per RM and run start period: unique index `@@unique([rm_id, year, month])`; the
  run writes it with an upsert inside the chunk transaction that holds the RM row lock.
- `auto_switch_margin` 0–100: CHECK `forecast_settings_auto_switch_margin_check`; the contract
  also limits it to 2 decimals.
- Decision period range: CHECK on `month` 1–12 and `year` 2000–2100, as `rm_forecasts`
  (`20261114102523_rm_forecast_period_check`).
- `chosen_model`, `previous_model`, and `best_model` never hold `AUTO` or `PERCENTAGE`: CHECK
  `rm_forecast_model_decisions_concrete_model_check` (migration SQL).
- MAPE columns are Decimal(14,2) and not negative: CHECK `rm_forecast_model_decisions_mape_check`
  (migration SQL). Migration `20261130084623_forecast_model_decision_mape_width` widened them from Decimal(9,2): a
  6-point MAPE of 10,000,000% or more (tiny actuals) overflowed and failed the run chunk (finding O2 of the T8 report).
