# Forecast — FG safety stock — Flows

No status lifecycle and no job. All flows run in the request. Rules: [README](README.md) →
Business rules.

## Forecast M1 on read

Before a rule sums two demand sources, each source has one home (L026):

| Value | Source | Where it is added | Counted in |
|---|---|---|---|
| Stored gross M1 | `forecasts` (MODEL `final_forecast`, PERCENTAGE `base_forecast`) or the preview | Forecast M1 gross | M1 |
| Safety Stock Toko | Outlet Sales file of M−1 | Forecast M1 gross (BR4) | M1 only. The RM SS Outlet line is removed (BR8) |
| Safety Stock Gudang | `fg_issuances` of M−1 × p | Forecast M1 gross (BR4) | M1 only |
| FC Safety | `fg_safety_stocks.safety_stock_quantity` | Total Demand (BR7) | Total Demand only |
| BOM safety line | `calculateBomSafety` | RM safety (BR8) | RM safety only |
| Opening FG stock | `loadOpeningFgStock` | Stock allocation | Allocation only |

```mermaid
flowchart TD
    A[Read request: Forecast FG list, detail, report, or BOM projection] --> B[Load settings row once: p, sales_history_months]
    A --> C[Load Toko map: Outlet Sales file of M-1]
    A --> D[Load issuance M-13 to M-1, one grouped query]
    D --> E[Sales M-1 per FG]
    B --> F[Gudang = ROUND Sales M-1 x p / 100]
    E --> F
    C --> G[M1 gross = stored gross M1 + Toko + Gudang]
    F --> G
    G --> H[allocateStock with opening FG stock]
    H --> I[final per month, Need Produce, surplus, covered until]
    I --> J[Response: M1 gross, Toko, Gudang, FC Safety, 13 Sales History months]
```

The BOM projection loads its own 4 history months; M−1 is one of them, so Gudang uses the same
issuance value. Status: planned (plan path: PENDING).

## RM planning (cross-module call inside forecast)

```mermaid
sequenceDiagram
    participant R as RM read (list, detail, report, Recommendation)
    participant S as loadRmPlanningSource
    participant B as loadBomProjection
    participant M as buildForecastResponse
    R->>S: RM ids, period
    S->>B: FG ids, period, anchor member FG ids
    B->>M: stored rows, Toko and Gudang (0 for anchor members, BR9)
    M-->>B: gross per month (M1 with Toko and Gudang)
    B->>B: net = allocate opening FG stock (members keep gross)
    B-->>S: projection: forecast months, BOM safety line, no outlet line
    S->>S: x recipe lines, sum per RM
    S-->>R: month need, safety (BOM safety line only)
```

`RM_ENGINE` RM and the RM Others list do not call this path (BR11). Status: planned (plan path:
PENDING).

## Settings change

```mermaid
sequenceDiagram
    actor U as Forecast admin
    participant W as apps/web settings page
    participant A as apps/api settings
    U->>W: pick Safety Stock Gudang 30%
    W->>A: PUT /api/app/forecast/settings (forecast:settings)
    A->>A: validate, update row and write history snapshot in one transaction
    A->>A: logActivity (old p, new p)
    A-->>W: 200
    W->>W: invalidate settings and Forecast FG queries
    Note over W,A: The next read uses 30%. No run. Finalized periods change too (BR6)
```

Status: planned (plan path: PENDING).

## Sales History display filter

```mermaid
flowchart LR
    A[Page load] --> B{localStorage value valid: 3, 6, or 12?}
    B -- yes --> C[Use it]
    B -- no or missing --> D[Use 3]
    C --> E[Show last N of the 13 returned months, with MoM]
    D --> E
    F[User picks N] --> G[Write localStorage] --> E
```

The filter never sends a request (BR13). Status: planned (plan path: PENDING).

## Jobs and cross-module calls

| Name | Queue | Trigger | Lock / idempotency key | Retry | Status |
|---|---|---|---|---|---|
| None | — | — | — | — | — |
