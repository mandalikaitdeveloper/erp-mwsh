# Forecast Model Switch Margin — Flows

No status lifecycle: a decision is a run result, written once per RM and run period and
replaced by a rerun of that period.

## Auto pick in the BR1 mode

The mode: Forecast RM run, model Auto, FG Forecast inactive (method Model). Every other run
uses the current pick (BR11).

```mermaid
flowchart TD
  start["Run Forecast RM, Auto, period M"] --> score["Score every candidate: MAPE over the last 6 months before M (BR2)"]
  score --> any{"Any candidate with a MAPE?"}
  any -->|"no"| fallback["Current fallback model (BR12) · reason NO_MAPE"]
  any -->|"yes"| prev{"Previous model: rm_forecasts.model_used of month M-1 (BR3), with a MAPE now?"}
  prev -->|"no"| best1["Lowest MAPE (BR4) · reason NEW"]
  prev -->|"yes"| guard{"Threshold set and previous MAPE > threshold? (BR5)"}
  guard -->|"yes"| best2["Lowest MAPE · reason THRESHOLD"]
  guard -->|"no"| margin{"Previous MAPE − lowest MAPE > margin? (BR6)"}
  margin -->|"yes"| best3["Lowest MAPE · reason MARGIN"]
  margin -->|"no"| keep["Previous model (BR7) · reason KEPT"]
```

| Step | Rule | Detail | Status |
|---|---|---|---|
| Score | BR2 | For each candidate, take the last 6 months of the engine history (the months before M, from the first month with usage). Each month gets a one-step forecast from all earlier months. MAPE is the mean APE of those months whose actual is not 0. MAE uses the same months | planned |
| Previous model | BR3 | `rm_forecasts.model_used` of the RM at month M−1, read before the chunks. `AUTO` and `PERCENTAGE` count as none. A rerun of M never changes the row of M−1, so it compares against the same model | planned |
| Lowest MAPE | BR4–BR6 | Ties keep the candidate order of the engine (`CONCRETE_MODELS`, `forecast.engine.ts:238`) | planned |
| Comparison precision | BR5, BR6 | Compare MAPE values rounded to 4 decimals, the stored precision of `mape`, so a stored value explains the decision | planned |
| Settings | BR5, BR8 | `auto_mape_threshold` and `auto_switch_margin` are read once per run with the other run settings (`rm-forecast.run.shared.ts:557`) | planned |
| Manual model | BR3, D-1 | A run with a manual model writes no decision. In the BR1 mode its MAPE also uses the 6-month window, so the MAPE column means one thing in that mode | planned |

## Main flow

```mermaid
sequenceDiagram
    actor U as Planner
    participant W as apps/web
    participant A as apps/api
    participant Q as worker (BullMQ)
    participant DB as Postgres
    U->>W: Run Forecast RM (Auto)
    W->>A: POST /api/app/forecast/rm/run
    A->>Q: enqueue the global run (existing Redis lock)
    Q->>DB: read settings, RM history, rm_forecasts of month M-1
    Q->>Q: engine: score, pick, decision per RM (pure, no IO)
    loop chunk of RM
        Q->>DB: transaction: lock RM rows FOR UPDATE, upsert rm_forecasts, upsert rm_forecast_model_decisions
    end
    U->>W: Riwayat Model (row)
    W->>A: GET /api/app/forecast/rm/:rm_slug/model-history
    A->>DB: read decisions of the RM, newest first, take 36
    A-->>W: 200
```

The targeted run of one RM follows the same steps in the request, as today.

## Jobs and cross-module calls

| Name | Queue (`src/config/queue.ts`) | Trigger | Lock / idempotency key | Retry | Status |
|---|---|---|---|---|---|
| Forecast RM global run (existing) | existing RM run queue (`forecast/rm/run/queue/run.queue.ts`) | POST run | existing `GLOBAL_FORECAST_RM_RUN_LOCK_KEY`; decisions use the RM row lock of the chunk and the unique key | unchanged | planned |

The change adds no queue, no cross-module call, and no activity log entry beyond the existing
run and settings logs.

## Settings save

`PUT /api/app/forecast/settings` keeps its one transaction and its `forecast_config_histories`
row. The snapshot gains `auto_switch_margin`. A margin change affects the next run only; stored
forecasts and decisions do not change (ASSUMPTION, README).
