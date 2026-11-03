# Forecast — RM forecast buffer — Flows

## Buffer lifecycle

```mermaid
stateDiagram-v2
    [*] --> active: create (forecast:rm:buffer)
    [*] --> inactive: create with is_active false
    active --> inactive: switch off
    inactive --> active: switch on
    active --> active: edit percentage
    inactive --> inactive: edit percentage
    active --> [*]: delete
    inactive --> [*]: delete
```

| Transition | Who | Guard | Side effects | Status |
|---|---|---|---|---|
| create | Planning admin | RM exists, not deleted, no buffer yet (BR1) | activity log | planned |
| edit, switch | Planning admin | Buffer exists | activity log; next read uses the new value (BR7) | planned |
| delete | Planning admin | Buffer exists | activity log; finalized snapshots stay | planned |

## Read flow (live application)

```mermaid
sequenceDiagram
    actor U as User
    participant W as apps/web
    participant A as apps/api (forecast/rm read)
    participant DB as Postgres
    U->>W: open Forecast RM list or detail
    W->>A: GET /api/app/forecast/rm
    A->>DB: load RM forecasts, planning source, overrides, finalized keys
    A->>DB: load buffers for the page RM ids (one query)
    A->>A: per RM: skip when anchor group RM (BR9)
    A->>A: per month: finalized → snapshot %, else active live % (BR8)
    A->>A: RM_ENGINE: final + base × % ÷ 100 (BR4)
    A->>A: FG_BOM: source × (1 + % ÷ 100), then override (BR5)
    A->>A: applyRmPlanning (Total Need, Recommendation)
    A-->>W: 200 with forecast_buffer and buffer_quantity per month
```

The same buffer step runs in every RM read path: list, detail, planning report, report rows,
and CSV export. One shared function owns it, so no path can skip it.

## Finalize and unfinalize

```mermaid
sequenceDiagram
    participant A as apps/api (finalize)
    participant DB as Postgres
    A->>DB: lock rm_forecasts rows of the period (FOR UPDATE, existing)
    A->>DB: UPDATE status FINALIZED, buffer_percentage_snapshot = active buffer % or NULL
    Note over A,DB: one statement joined to rm_forecast_buffers, same transaction
    A->>DB: unfinalize: UPDATE status back, buffer_percentage_snapshot = NULL
```

## Jobs and cross-module calls

None. No BullMQ job. The buffer module is inside `forecast/rm/`; the read services of
`forecast/rm/internal/` call its shared read function.
