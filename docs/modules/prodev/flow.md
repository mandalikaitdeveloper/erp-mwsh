# Prodev — Flows

Business rules (BR) are in [README.md](README.md#business-rules). Tables are in [data.md](data.md).

## Projection lifecycle

```mermaid
stateDiagram-v2
    [*] --> OPEN: create (prodev:manage)
    OPEN --> OPEN: edit, run, adjust, draft Work Orders (prodev:manage)
    OPEN --> [*]: delete, no Prodev Work Order (prodev:manage)
    OPEN --> FINISHED: Selesai Proyeksi (prodev:finish)
    FINISHED --> [*]
```

| Transition | Who | Guard | Side effects | Status |
|---|---|---|---|---|
| → OPEN | Prodev | BR1, BR2 | creates `ForecastGroup` and members; copies sales (BR3); activity log | planned |
| OPEN → OPEN (edit) | Prodev | `version` matches; BR1, BR2 | copies sales again when the reference or launch month changes; activity log | planned |
| OPEN → deleted | Prodev | BR17 | deletes the Projection tree and its group; activity log | planned |
| OPEN → FINISHED | Prodev lead | BR13 | members → `ACTIVE`; group shows in Forecast settings; Work Orders keep the Prodev source, labeled "Prodev (selesai)"; their PO open quantity and unallocated approved quantity count in the General Recommendation (BR16); activity log | planned |

## Main flow

```mermaid
sequenceDiagram
    actor P as Prodev
    actor A as Approver
    participant W as apps/web
    participant API as apps/api prodev
    participant F as forecast (General)
    participant PU as purchase candidates
    P->>W: create Projection (group, members, reference, launch, horizon)
    W->>API: POST /prodev/projections
    API->>API: one transaction: group + members + Projection + sales copy
    P->>W: run forecast
    W->>API: POST /prodev/projections/:id/run
    API->>API: runForecastEngine on copied sales → prodev_forecasts
    P->>W: open Recommendation, bulk adjust, save draft Work Orders
    W->>API: GET /prodev/projections/:id/recommendation
    API->>F: BOM helpers, physical stock, Open PO split (BR5–BR8)
    W->>API: POST /prodev/projections/:id/work-orders
    API->>API: upsert DRAFT RMWorkOrder with prodev_projection_id
    A->>W: PO Candidate of the RM
    W->>PU: GET candidates (General + Prodev buckets, BR11)
    A->>PU: approve, add to draft → one PO line, two allocations
    P->>W: Selesai Proyeksi
    W->>API: POST /prodev/projections/:id/finish
    API->>API: guarded update OPEN → FINISHED; members → ACTIVE
    F->>F: next General FG run reads sales copy for months without FGIssuance (BR14)
```

## Recommendation formula (BR7)

For one Projection, one RM, the selected month M, and the Projection horizon H:

1. Need per month = Σ over new FG of (Prodev `need_produce` × BOM line), with the Recipes
   conversion and floor rules.
2. Horizon need = Σ need of M … M+H−1. Safety = Σ new FG safety × BOM line.
3. Prodev Open PO = Σ over PO lines of the RM of min(open quantity, active allocations to Work
   Orders of this Projection) (BR8).
4. Exclusive stock share = physical stock of an exclusive RM, given to open Projections in created
   order until each need is covered (BR6). A shared RM gives 0.
5. Recommendation = max(0, horizon need + safety − Prodev Open PO − exclusive stock share).
   A correction replaces it.

## Cross-module calls

| Caller → callee | What | Rule | Status |
|---|---|---|---|
| prodev → forecast engine | `runForecastEngine` on the copied series | BR4 | planned |
| prodev → recipe BOM helpers | FG need → RM need | BR5 | planned |
| prodev → forecast stock helpers | physical RM stock, opening FG stock | BR6, BR7 | planned |
| forecast RM → Open PO | General Open PO = line open quantity − Prodev share of open Projections | BR8 | planned |
| forecast RM Work Order paths | General-only lookup (`prodev_projection_id IS NULL`); approve by id | BR10, BR18 | planned |
| forecast RM Recommendation → Work Orders of finished Projections | subtract the unallocated approved quantity | BR16 | planned |
| purchase candidates → Work Orders | General and Prodev buckets with a source field | BR11 | planned |
| inventory FG update → prodev | refuse a status change of an `OPEN` member | BR12 | planned |
| forecast settings groups → prodev | hide and refuse a group of an `OPEN` Projection | BR12 | planned |
| forecast FG run → prodev sales copy | seed history after finish | BR14 | planned |

A module calls another module's shared helper, not its `*.service.ts` (A-rules). The plan names
the shared files.

## Jobs

None. The Prodev run is a direct call (README → SOP decisions, J02).
