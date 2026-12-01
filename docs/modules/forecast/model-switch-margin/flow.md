# Forecast Model Switch Margin — Flows

No status lifecycle: a decision is a run record, written once per RM and run period. A rerun
of that period replaces its values and keeps its frozen previous model (BR3, BR9).

## The RM mode

The RM mode is the Forecast RM run while FG Forecast is inactive (BR1). Every other run uses
the current pick and window and stores no decision (BR11).

| Run model | Scoring (BR2) | Pick | Decision (BR9) |
|---|---|---|---|
| Auto | every candidate, last 6 one-step points | the flow below | reason from the flow |
| Manual (for example THETA) | the chosen model, last 6 one-step points | the chosen model | reason `MANUAL`; frozen previous model without its MAPE; no best model |

## Auto pick in the RM mode

```mermaid
flowchart TD
  start["Run Forecast RM, Auto, period M"] --> score["Score every candidate: MAPE of the last 6 one-step points before M, rounded to 2 decimals (BR2, BR13)"]
  score --> any{"Any candidate with a MAPE?"}
  any -->|"no"| fallback["Current fallback model (BR12) · NO_MAPE"]
  any -->|"yes"| off{"Margin = 0?"}
  off -->|"yes"| lowest0["Lowest MAPE, ties in candidate order (BR8) · MARGIN_OFF, the previous model is still found and frozen (BR3)"]
  off -->|"no"| prev{"Previous model (BR3) with a MAPE now?"}
  prev -->|"no"| best1["Lowest MAPE (BR4) · NEW"]
  prev -->|"yes"| guard{"Threshold set and previous MAPE > threshold? (BR5)"}
  guard -->|"yes"| best2["Lowest MAPE · THRESHOLD"]
  guard -->|"no"| margin{"Previous MAPE − lowest MAPE > margin? (BR6)"}
  margin -->|"yes"| best3["Lowest MAPE · MARGIN"]
  margin -->|"no"| keep["Previous model (BR7) · KEPT"]
```

| Step | Rule | Detail | Status |
|---|---|---|---|
| History | BR2 | The run reads 14 months before M (`rm-forecast.run.shared.ts:48`). The engine history starts at the RM's first month with usage | implemented |
| Score | BR2 | For each scored model, take the one-step points of the engine history: point k forecasts month k from months 1 to k−1. Keep the last 6 points. MAPE is the mean APE of the kept points whose actual is not 0. MAE uses the same points. The first month never has a point; there is no penalty for a short history (user, design review r1) | implemented |
| Precision | BR13 | Round each MAPE to 2 decimals before every comparison. The margin and the threshold have at most 2 decimals | implemented |
| Lowest MAPE | BR4–BR8 | Ties keep the candidate order of the engine (`CONCRETE_MODELS`, `forecast.engine.ts:238-247`) | implemented |
| Settings | BR5, BR8 | `auto_mape_threshold` and `auto_switch_margin` are read once per run with the other run settings (`rm-forecast.run.shared.ts:557`) | implemented |

## Previous model (BR3)

```mermaid
flowchart TD
  m["RM X, run period M"] --> own{"Decision of RM X for period M exists?"}
  own -->|"yes"| frozen["Use its previous_model (frozen at the first run of M, may be none)"]
  own -->|"no"| earlier{"Latest decision of RM X with period < M?"}
  earlier -->|"yes"| dec["Its chosen_model"]
  earlier -->|"no"| row{"rm_forecasts of RM X at M−1, updated_at before model_decisions_since, concrete model?"}
  row -->|"yes"| fallback["That model_used (data before this change)"]
  row -->|"no"| none["No previous model"]
```

- Decisions exist only for runs in the RM mode, so runs with FG Forecast active never count
  (AC21). The fallback reads only rows last written before the release time
  (`rm_forecasts.updated_at` < `forecast_settings.model_decisions_since`): after it, a row
  without a decision comes from a run with FG Forecast active (AC28).
- A reset of period M deletes forecasts, not decisions, so a later run of M still finds its
  frozen previous model (AC19).
- The run reads the previous model of every RM in one query before scoring (no query per RM,
  D09).

## Write and concurrency

```mermaid
sequenceDiagram
    actor U as Planner
    participant W as apps/web
    participant A as apps/api
    participant Q as worker (BullMQ)
    participant DB as Postgres
    U->>W: Run Forecast RM (Auto or a model)
    W->>A: POST /api/app/forecast/rm/run
    A->>Q: enqueue (global: Redis lock, targeted: own job id)
    A-->>W: 202, status polling as today
    Q->>DB: read settings, RM history, previous models (one query)
    Q->>Q: engine: score, pick, decision per RM (pure, no IO)
    loop chunk of RM
        Q->>DB: transaction: lock RM rows FOR UPDATE
        Q->>DB: read previous models of the chunk again, then skip an RM whose previous model changed
        Q->>DB: upsert rm_forecasts (FINALIZED rows skipped) RETURNING rows
        Q->>DB: upsert decisions of RM whose month-M row was returned
    end
    U->>W: Riwayat Model (row)
    W->>A: GET /api/app/forecast/rm/:rm_slug/model-history
    A->>DB: decisions of the RM, newest first, take 36
    A-->>W: 200
```

| Case | Result | Rule |
|---|---|---|
| Month M of RM X is `FINALIZED` | The upsert does not return month M; no decision write; the forecast and decision of M stay | BR9, D-4, AC22 |
| A run of M−1 or another run of M commits between the read and the chunk lock | The chunk reads a different previous model and skips RM X through the existing concurrent-skip path; RM X keeps its rows | D14, AB5 |
| Two runs of M write RM X | The RM row lock orders them; the unique key keeps one decision; `previous_model` of an existing row never changes | D14, AB5 |

## Jobs and cross-module calls

| Name | Queue (`src/config/queue.ts`) | Trigger | Lock / idempotency key | Retry | Status |
|---|---|---|---|---|---|
| Forecast RM run, global and targeted (existing) | existing RM run queue (`forecast/rm/run/queue/run.queue.ts`) | POST run | existing: global Redis lock `GLOBAL_FORECAST_RM_RUN_LOCK_KEY`, targeted UUID job id; decisions use the RM row lock of the chunk and the unique key | unchanged | implemented |

The change adds no queue, no cross-module call, and no activity log entry beyond the existing
run and settings logs.

## Settings save

`PUT /api/app/forecast/settings` keeps its one transaction and its `forecast_config_histories`
row. A request without `auto_switch_margin` keeps the stored value (BR8). The snapshot gains
`auto_switch_margin`; the Riwayat Pengaturan diff shows it (AC26). A margin change affects the
next run only; stored forecasts and decisions do not change (ASSUMPTION, README).
