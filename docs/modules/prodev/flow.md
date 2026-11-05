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
| OPEN → FINISHED | Prodev lead | BR13 | members → `ACTIVE`; group shows in Forecast settings; Work Orders keep the Prodev source, labeled "Prodev (selesai)"; their reservation is released and their unallocated approved quantity counts as General supply (BR16); activity log | planned |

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
    API->>F: BOM helpers; approved Prodev Work Orders (BR5, BR7)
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

## Recommendation formulas (BR6–BR8)

Stock and PO are one pool that PPIC owns (BR6). Prodev reads neither.

Prodev Recommendation, one Projection, one RM (BR7):

1. Need per month = Σ over new FG of (Prodev `need_produce` × BOM line), with the Recipes
   conversion and floor rules.
2. Projection need = Σ need from the launch month to launch + horizon − 1. Safety = Σ new FG
   safety × BOM line.
3. Ordered = approved quantity of every Prodev Work Order of this Projection, any month.
4. Recommendation = max(0, Projection need + safety − ordered). A correction replaces it.

General Recommendation, one RM (BR8, BR16):

1. Reservation = active PO allocations of Prodev Work Orders of `OPEN` Projections, on PO lines
   in the Open PO window this Recommendation reads or with received quantity.
2. Finished supply = approved quantity of Prodev Work Orders of `FINISHED` Projections not yet
   allocated to a PO, with a period up to the last month of the horizon.
3. Recommendation = max(0, horizon need + Total SS − (stock + Open PO − reservation + finished
   supply)).

| Event (RM: PPIC need 500, stock 300; Prodev need 100) | Stock | Open PO | Reservation | PPIC supply | Prodev ordered |
|---|---|---|---|---|---|
| Prodev Work Order 100 approved, no PO | 300 | 0 | 0 | 300 | 100 |
| PO line of 100 made from it | 300 | 100 | 100 | 300 | 100 |
| PO received | 400 | 0 | 100 | 300 | 100 |
| Selesai Proyeksi | 400 | 0 | 0 | 400; the new FG need is now in the PPIC forecast | — |

## Cross-module calls

| Caller → callee | What | Rule | Status |
|---|---|---|---|
| prodev → forecast engine | `runForecastEngine` on the copied series | BR4 | planned |
| prodev → recipe BOM helpers | FG need → RM need | BR5 | planned |
| prodev → forecast stock helpers | opening FG stock of the new FG, for its `need_produce` | BR4 | planned |
| forecast RM Recommendation → Prodev Work Orders and allocations | reservation of `OPEN` Projections; finished supply | BR8, BR16 | planned |
| forecast RM Work Order paths | General-only lookup (`prodev_projection_id IS NULL`); approve by id | BR10, BR18 | planned |
| purchase PO read → allocations | "Termasuk Prodev" label on a PO line | BR11 | planned |
| purchase candidates → Work Orders | General and Prodev buckets with a source field | BR11 | planned |
| inventory FG update → prodev | refuse a status change of an `OPEN` member | BR12 | planned |
| forecast settings groups → prodev | hide and refuse a group of an `OPEN` Projection | BR12 | planned |
| forecast FG run → prodev sales copy | seed history after finish | BR14 | planned |

A module calls another module's shared helper, not its `*.service.ts` (A-rules). The plan names
the shared files.

## Jobs

None. The Prodev run is a direct call (README → SOP decisions, J02).
