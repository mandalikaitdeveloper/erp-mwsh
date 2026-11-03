# Forecast — RM forecast buffer — Flows

## Buffer lifecycle

```mermaid
stateDiagram-v2
    [*] --> inactive: create
    [*] --> active: create with is_active true (old active → inactive)
    inactive --> active: activate (old active → inactive)
    active --> inactive: deactivate, or another buffer activated
    active --> active: edit name or percentage
    inactive --> inactive: edit name or percentage
    active --> [*]: delete (no buffer active afterwards)
    inactive --> [*]: delete
```

| Transition | Who | Guard | Side effects | Status |
|---|---|---|---|---|
| create | Planning admin | Unique name (BR1), fewer than 100 rows (BR6) | activity log | implemented |
| activate | Planning admin | Buffer exists | In one transaction: old active row off, this row on (BR3); activity log | implemented |
| deactivate, edit | Planning admin | Buffer exists | activity log | implemented |
| delete | Planning admin | Buffer exists | activity log | implemented |

## Activate (one transaction)

```mermaid
sequenceDiagram
    actor U as Planning admin
    participant W as apps/web
    participant A as apps/api
    participant DB as Postgres
    U->>W: switch "Lebaran" on (settings list or Forecast RM chip)
    W->>A: PATCH /api/app/forecast/rm/buffers/:id { is_active: true }
    A->>DB: BEGIN
    A->>DB: UPDATE rm_forecast_buffers SET is_active = false WHERE is_active AND id <> :id
    A->>DB: UPDATE rm_forecast_buffers SET is_active = true WHERE id = :id
    A->>DB: COMMIT (partial unique index guards a parallel activation)
    A-->>W: 200 buffer
    W->>W: invalidate buffer list and active buffer queries
```

A parallel activation that loses the race gets P2002 from the partial unique index. The
service maps it to 409 "Buffer aktif berubah, muat ulang" (`src/lib/prisma-errors.ts`).

## Jobs and cross-module calls

None. No BullMQ job. No forecast read calls the buffer in this change (BR7).
