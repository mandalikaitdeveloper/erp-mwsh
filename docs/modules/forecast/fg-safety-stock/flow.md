# Forecast — FG safety stock — Flows

No status lifecycle and no job. All flows run in the request. Rules: [README](README.md) →
Business rules.

## Forecast M1 on read

Each demand source has one home, so nothing counts twice (L026):

| Value | Source | Where it is added | Counted in |
|---|---|---|---|
| Stored gross M1 | `forecasts` (MODEL `final_forecast`, PERCENTAGE `base_forecast`) or the preview | Forecast M1 gross | M1 |
| Safety Stock Toko | Outlet Sales file of M−1 | Forecast M1 gross (BR4); proposed 2026-12-04: the gross of every PERCENTAGE month (BR24) | M1 only; proposed: every PERCENTAGE month, the same M1 value |
| Safety Stock Gudang | `fg_issuances` of M−1 × p | Forecast M1 gross (BR4); proposed 2026-12-04: the gross of every PERCENTAGE month (BR24) | M1 only; proposed: every PERCENTAGE month, the same M1 value |
| FC Safety | M1 forecast and `fg_safety_stocks` | Forecast FG uses BR7. With FG Forecast active, the BOM uses BR8a. | The Model FG total includes first-month safety in M1. The BOM separates that safety for a regular Model FG. |
| Mean issuance of N months | `fg_issuances`, the N months to M−1 | BOM safety line when FG Forecast is inactive (BR8b) | Recipe BOM, materials, anchor RM |
| Opening FG stock | `loadOpeningFgStock` | Stock allocation | Allocation only |

```mermaid
flowchart TD
    A[Read: Forecast FG list, detail, report, or BOM projection] --> B[Settings row once: p, sales_history_months]
    A --> C[Toko map: Outlet Sales file of M-1]
    A --> D[Issuance to M-1, one grouped query per batch]
    D --> E[Sales M-1 per FG]
    B --> F[Gudang = ROUND Sales M-1 x p / 100]
    E --> F
    C --> G[M1 gross = stored gross M1 + Toko + Gudang]
    F --> G
    G --> H[allocateStock with opening FG stock]
    H --> I[final per month, Need Produce, surplus, covered until]
```

Sales History months per read: the screen 13; a report or an export `sales_history_view`, else
`sales_history_months` (BR14, BR16). Gudang always reads the last month, M−1.

## BOM safety source per mode

`forecast_settings.fg_forecast_active` picks the source (`loadBomSafetyMode`).

```mermaid
flowchart TD
    A[loadBomProjection: FG ids, period] --> B[Settings: fg_forecast_active, N = safety_window_months, p]
    B --> C{fg_forecast_active?}
    C -- yes --> D{Others FG?}
    D -- yes --> Z[Safety line 0]
    D -- no --> M{Model M1 row?}
    M -- no --> E[BR8a: rounded FC Safety for M1, 0 without a safety row]
    M -- yes --> A1{Anchor member on this read?}
    A1 -- yes --> Z
    A1 -- no --> F{First month of the run?}
    F -- yes --> S[Subtract S from Final M1 down to 0, safety line = rounded S]
    F -- no --> E
    C -- no --> G[BR8b: issuance average times FG safety percentage, Others 0]
    Z --> H[Multiply by recipe line, floor and sum per RM]
    E --> H
    S --> H
    G --> H
```

S follows [RM safety BR2](../rm-model-safety/README.md#business-rules). A missing safety row gives S = 0. RM planning computes anchor member safety from the group percentage.

| Screen or read | FG Forecast active | FG Forecast inactive |
|---|---|---|
| Recipe BOM, materials | BR8a | BR8b |
| Regular RM, Forecast RM and Recommendation | `FG_BOM`: BR8a | `RM_ENGINE`: own RM safety, no BOM line (BR11) |
| RM of a valid anchor group | `FG_BOM`: members use the group percentage; other FG lines use BR8a | `FG_BOM`: members use the group percentage; other FG lines use BR8b |
| Others RM | `RM_ENGINE` | `RM_ENGINE` |

## RM planning

```mermaid
sequenceDiagram
    participant R as RM read (list, detail, report, Recommendation)
    participant S as loadRmPlanningSource
    participant B as loadBomProjection
    participant M as buildForecastResponse
    R->>S: RM ids, period
    S->>B: FG ids, period, anchor member FG ids
    B->>B: settings, forecasts, opening stock, issuance; active: M1 fg_safety_stocks rows
    B->>M: stored rows; Toko and Gudang (none for anchor members, BR9)
    M-->>B: gross per month (each PERCENTAGE month with Toko and Gudang, BR24)
    B-->>S: forecast months and the BOM safety line of the mode
    S->>S: members: safety = group percentage (anchor-group BR14)
    S->>S: x recipe lines, sum per RM
    S-->>R: month need and one Safety Stock
```

## Toko and Gudang per month (proposed 2026-12-04, BR24–BR27)

One FG-level decision gives the values. One month-level check decides where they go. Need Produce
stays the M1 final, so the Need Produce sort keeps its M1-only path.

```mermaid
flowchart TD
    A[FG row and its window rows] --> B{FG Others?}
    B -- yes --> Z[No addition in any month]
    B -- no --> C{Any window month PERCENTAGE?}
    C -- no --> Z
    C -- yes --> D[Toko from M-1 file, Gudang = ROUND Sales M-1 x p / 100]
    D --> E{This month row PERCENTAGE?}
    E -- no --> F[Gross = stored gross]
    E -- yes --> G[Gross = max 0, stored gross + Toko + Gudang]
    F --> H[allocateStock over all months]
    G --> H
    H --> I[Final per month; Need Produce = final M1]
```

| Caller | Today (`path:line`) | Change |
|---|---|---|
| `buildForecastResponse` | `internal/forecast.mapper.utils.ts:120` adds at index 0 only | Add at every month whose row is PERCENTAGE |
| `resolveFgSafetyAddition` | `internal/forecast.mapper.utils.ts:73-82` reads the M1 `model_used` | Reads whether any window month is PERCENTAGE |
| Forecast FG list and detail | `internal/forecast.read.shared.ts:466-474`, `:570` pass the M1 row | Pass the window rows |
| BOM projection | `recipe/recipe-bom.shared.ts:163-171` passes the M1 row | Pass the window rows; anchor members keep none (BR9) |
| Need Produce sort | `internal/forecast.read.shared.ts:244` reads the M1 row | No change: Need Produce is M1 only |

## Need Produce sort

Toko comes from a file, so SQL alone cannot order by the shown value (BR12).

```mermaid
flowchart TD
    A[GET /api/app/forecast sortBy=need_produce] --> B[Count the scoped FG of the period]
    B --> C{More than 50,000?}
    C -- yes --> X[400, no load]
    C -- no --> D[Candidates: id, code, stored gross M1]
    D --> E[Batches of 1,000: opening stock and Sales M-1]
    E --> F[Shown Need Produce = max 0, gross M1 + Toko + Gudang - stock]
    F --> G[Page query: join the values, keep the group order, LIMIT and OFFSET]
```

## Settings change

```mermaid
sequenceDiagram
    actor U as Forecast admin
    actor H as Horizon manager
    participant W as apps/web
    participant A as apps/api settings
    U->>W: Settings form: Safety Stock Gudang 30%
    W->>A: PUT /api/app/forecast/settings (forecast:settings)
    A->>A: update row + settings history in one transaction; activity log
    A-->>W: 200; the web refetches forecast data
    H->>W: Forecast FG: Horizon 6 Bulan
    W->>A: PUT /api/app/forecast/settings/horizon (forecast:horizon-settings)
    A->>A: upsert fg_horizon_months only; activity log
    A-->>W: 200; the web patches the settings cache and refetches Forecast FG
    Note over W,A: The settings query is always stale, so every page load reads the saved values
```

## Sales History display filter

```mermaid
flowchart LR
    A[Page load: Forecast FG, Others, Forecast RM, Recommendation] --> B{Stored value is 3, 6, or 12?}
    B -- yes --> C[Use it]
    B -- no or missing --> D[Use 3]
    C --> E[Show the last N of the 13 returned months]
    D --> E
    F[User picks N on Forecast FG or Others] --> G[Write localStorage] --> E
    E --> H[CSV and print send N as sales_history_view]
```

## Jobs and cross-module calls

| Name | Queue | Trigger | Lock / idempotency key | Retry | Status |
|---|---|---|---|---|---|
| None | — | — | — | — | — |

## Run horizon on the table (implemented)

Implemented: `docs/plans/2026-11-17-forecast-run-horizon-display.md` (BR18, BR21–BR23). Frontend only; the run job is unchanged.

```mermaid
sequenceDiagram
    actor U as Forecast user (forecast:run)
    participant W as Forecast FG page
    participant A as API
    U->>W: Run Forecast (toolbar), start March 2027, horizon 3
    W->>A: POST /api/app/forecast/run
    A-->>W: jobId
    loop until completed or failed
        W->>A: GET run status (jobId)
    end
    alt completed, global run
        W->>W: URL horizon=3, start_month=3, start_year=2027, page=1
        W->>A: GET /api/app/forecast?horizon=3&start_month=3&start_year=2027
    else failed, or a per-FG run
        W->>W: URL unchanged; read views refresh as before
    end
```

Other viewers keep the shared horizon: nothing is written to `forecast_settings`.

