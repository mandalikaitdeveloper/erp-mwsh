# Forecast Method Scope Flow

Status: implemented on the feature branch ([plan](../../../plans/2026-11-17-forecast-method-scope.md)).

## Safety addition decision

One shared decision gives the Toko and Gudang addition of an FG for one opened period.
Every read that adds them calls it: the FG list and detail, the `need_produce` sort, and the BOM projection.
The anchor group exception (fg-safety-stock BR9) stays in the BOM projection only, before this decision.

```mermaid
flowchart TD
  Start["FG and its M1 row"] --> Others{"FG Others?"}
  Others -->|Yes| None["No Toko, no Gudang, no FC Safety"]
  Others -->|No| Pct{"M1 row model_used is PERCENTAGE?"}
  Pct -->|Yes| Add["Toko + Gudang into gross M1"]
  Pct -->|No| NoAdd["No Toko, no Gudang"]
```

- The `need_produce` sort computes the shown value in its own query (`forecast.read.shared.ts:225-244`). It applies the same decision, or the sort and the list disagree.
- An FG without an M1 row gets no addition. Today it gets one. The read cannot tell its method.

## BOM safety line

```mermaid
flowchart TD
  FG["FG in the BOM projection"] --> O{"FG Others?"}
  O -->|Yes| Zero["Safety line 0"]
  O -->|No| Mode{"FG Forecast active?"}
  Mode -->|Yes| A["BR8a: FC Safety of the M1 row; MODEL M1 gives 0"]
  Mode -->|No| B["BR8b: ROUND(mean issuance of Window months × FG safety %)"]
```

The 25 % fallback of BR8b for an Others FG at 0 % ends.

## Model label

`canShowForecastModel(settings)` returns true when `settings.forecast_method` is MODEL. The FG and RM lists and
both print services call it. The callers keep their Others exclusion and the Recommendation `RM_ENGINE` check.

## Settings form

The form derives the shown inputs from `forecast_method` and `fg_forecast_active` (BR7).
Hidden inputs stay registered with their stored values, so the PUT body carries them unchanged (BR9).
