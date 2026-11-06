# Prodev — Flows

Business rules (BR) are in [README.md](README.md#business-rules). Tables are in [data.md](data.md).

## Projection lifecycle

```mermaid
stateDiagram-v2
    [*] --> OPEN: create (prodev:manage)
    OPEN --> OPEN: edit, run, adjust, save or discard draft Work Orders (prodev:manage)
    OPEN --> [*]: delete, no Prodev Work Order (prodev:manage)
    OPEN --> FINISHED: Selesai Proyeksi (prodev:finish)
    FINISHED --> [*]
```

| Transition | Who | Guard | Side effects | Status |
|---|---|---|---|---|
| → OPEN | Prodev | BR1, BR2, BR19, BR25 | creates a `ForecastGroup` or adopts one (BR25); creates the new FG (BR23, BR24); members and member BOMs (BR15); copies sales (BR3); after commit, queues the FG sheet sync (BR27); activity log with the created FG codes | implemented; change planned ([2026-11-06-prodev-fg-from-reference](../../plans/2026-11-06-prodev-fg-from-reference.md)) |
| OPEN → OPEN (edit) | Prodev | `version` matches; BR1, BR2, BR19, BR25 | creates the FG of added new-FG rows; soft deletes each removed FG that Prodev created (BR26); saves member BOMs; copies sales again when a reference or the launch month changes (BR3); activity log | implemented; change planned ([2026-11-06-prodev-fg-from-reference](../../plans/2026-11-06-prodev-fg-from-reference.md)) |
| OPEN → deleted | Prodev | BR17 | deletes the Projection tree; deletes a new group, keeps an adopted one; soft deletes each FG that Prodev created (BR26); activity log | implemented; change planned ([2026-11-06-prodev-fg-from-reference](../../plans/2026-11-06-prodev-fg-from-reference.md)) |
| OPEN → FINISHED | Prodev lead | BR13 | members → `ACTIVE`; group shows in Forecast settings; Work Orders keep the Prodev source, labeled "Prodev (selesai)"; their reservation is released and their unallocated approved quantity counts as General supply (BR16); activity log | implemented |

## Main flow

```mermaid
sequenceDiagram
    actor P as Prodev
    actor A as Approver
    participant W as apps/web
    participant API as apps/api prodev
    participant F as forecast (General)
    participant PU as purchase candidates
    P->>W: 4-step modal: group and reference, new FG, BOM, period
    W->>API: GET /prodev/reference-groups, GET /prodev/reference-groups/:id/members (step 1)
    W->>API: GET /prodev/adoptable-groups (step 1, adoption mode)
    W->>API: GET /prodev/fg-options?reference_group_id&(abbreviation | adopt_group_id) (step 2 rows)
    W->>API: GET /prodev/reference-fg/:fg_slug/bom, GET /prodev/rm-options (step 3)
    W->>API: POST /prodev/projections
    API->>API: one transaction: group lock (adoption), FG locks, new group or adopted group, new FG + params, members + member BOMs + Projection + sales copy
    API->>API: after commit: FG sheet sync per created FG (BR27)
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

## Recommendation formulas (BR5–BR8, BR16)

Stock and PO are one pool that PPIC owns (BR6). Prodev reads neither.

Prodev Recommendation, one Projection, one RM (BR5, BR7):

1. Need per month = Σ over new FG of (Prodev `final_forecast` × BOM line), gross, with the
   Recipes conversion and floor rules.
2. Projection need = Σ need from the launch month to launch + horizon − 1. Safety = Σ new FG
   safety (BR4) × BOM line.
3. Target = the correction if set, else Projection need + safety.
4. Ordered = approved quantity of every Prodev Work Order of this Projection, any month.
5. Recommendation = max(0, target − ordered).

General Recommendation, one RM (BR8, BR16). The anchor-group member coverage uses the same supply:

1. Reservation = the part of active allocations of Prodev Work Orders of `OPEN` Projections that
   sits on PO lines counted in Open PO (same window) or already received.
2. Finished supply = approved quantity of Prodev Work Orders of `FINISHED` Projections, with a
   period up to the last month of the horizon, minus the part of their allocations on lines counted
   in Open PO or received.
3. Supply = stock + "Di QC" + Open PO − reservation + finished supply.
4. Recommendation = max(0, horizon need + Total SS − supply).

| Event (RM: PPIC need 500, stock 300; Prodev Work Order 100) | Stock | Open PO | Reservation | Finished supply | PPIC supply | Prodev ordered |
|---|---|---|---|---|---|---|
| Work Order approved, no PO | 300 | 0 | 0 | 0 | 300 | 100 |
| Added to a `DRAFT` PO | 300 | 0 | 0 | 0 | 300 | 100 |
| PO `ORDERED` | 300 | 100 | 100 | 0 | 300 | 100 |
| PO received | 400 | 0 | 100 | 0 | 300 | 100 |
| Selesai Proyeksi | 400 | 0 | 0 | 0 | 400; the new FG need is now in the PPIC forecast | — |
| Finish before the PO: Work Order approved, unallocated | 300 | 0 | 0 | 100 | 400 | — |
| … then `DRAFT` PO, then `ORDERED` | 300 | 0 → 100 | 0 | 100 → 0 | 400 | — |

## Cross-module calls

No module imports a file of another top-level feature (A02). Shared pure helpers live in
`apps/api/src/lib/planning/` (A08). A module reads another module's tables through Prisma in its
own service.

| Caller → callee | What | Rule | Status |
|---|---|---|---|
| forecast and prodev → `src/lib/planning` | `runForecastEngine`, lead-time factor, BOM conversion, `allocateStock`, `resolveRole`, `normalizeForecastGroupName` (moved, no behavior change) | A02, A08, BR1, BR4, BR5 | implemented |
| prodev → tables `fg_issuances`, `fg_recipes`, `fg_recipe_items`, `finish_good_forecast_params`, `forecast_groups` | sales copy; reference BOM read; member BOM write; member params; group writes | BR1–BR5, BR15 | implemented |
| prodev → table `finish_goods` | create the new FG with the `size_id`, `category_id`, and `unit_id` of its reference FG (no size, category, or unit lookup); soft delete an FG that Prodev created | BR23, BR26 | planned ([2026-11-06-prodev-fg-from-reference](../../plans/2026-11-06-prodev-fg-from-reference.md)) |
| inventory FG and prodev → shared FG slug helper and FG sheet record producer (moved, no behavior change) | `generateUniqueFGSlug`; queue `FG_SHEET_SYNC` upsert and delete jobs | A02, A08, BR27 | planned ([2026-11-06-prodev-fg-from-reference](../../plans/2026-11-06-prodev-fg-from-reference.md)) |
| forecast recipe writes and import → table `prodev_projection_members` | FG row lock, then refuse an `OPEN` member (409 or row error) | BR12, BR15, BR19 | implemented |
| forecast RM planning → tables `rm_work_orders`, `po_work_order_allocations`, `prodev_projections` | reservation and finished supply, in the General Recommendation and the anchor coverage | BR8, BR16 | implemented |
| forecast RM Work Order paths | General-only lookup (`prodev_projection_id IS NULL`); approve by id and RM; no self-approval of a Prodev source | BR10, BR18, BR21 | implemented |
| purchase candidates and PO `prodev-sources` → tables `rm_work_orders`, `po_work_order_allocations`, `prodev_projections` | bucket source; no correction on a Prodev bucket; self-approval guard in single and bulk approval; "Termasuk Prodev" line label | BR11, BR21 | implemented |
| inventory FG writers and import → table `prodev_projection_members` | FG row lock, then refuse a member change (409, or an import row skipped with a warning) | BR12, BR19 | implemented |
| forecast settings groups → table `prodev_projections` | hide and refuse a group of an `OPEN` Projection | BR12 | implemented |
| forecast FG run → table `prodev_sales_copies` | seed history after finish | BR14 | implemented |

## Jobs

None. The Prodev run is a direct call (README → SOP decisions, C01 and S22).
