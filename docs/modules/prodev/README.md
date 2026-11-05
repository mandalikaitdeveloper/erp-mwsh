# Prodev (New Launching FG planning)

Status: planned ([2026-11-05-prodev-new-launching](../../plans/2026-11-05-prodev-new-launching.md))
Owner modules: backend `apps/api/src/modules/application/prodev/`, contract `packages/shared/src/prodev/`, frontend `apps/web/src/features/prodev/`
Base path: `/api/app/prodev`
Plans: [2026-11-05-prodev-new-launching](../../plans/2026-11-05-prodev-new-launching.md)

## Purpose

Prodev (product development, R&D) plans FG with status `NEW_LAUNCHING` before they have their own
sales. A Projection takes a `ForecastGroup` of new FG, copies the sales of a reference group of
existing FG, and runs its own forecast. The forecast goes through the BOM to a separate RM
Recommendation and Prodev Work Orders. Purchasing merges General and Prodev Work Orders only in
the PO Candidate, and each line shows its source.

## Codebase findings

- Exists: `FGStatus.NEW_LAUNCHING` (`apps/api/prisma/schema.prisma:340-346`).
- Exists: decision 2026-11-05: `NEW_LAUNCHING` FG stay outside Forecast and RM planning until
  Prodev; one PO flow (`docs/modules/forecast/README.md` → Decisions).
- Exists: `ForecastGroup` with members in `FinishGoodForecastParam` (`forecast_group_id`,
  `forecast_role` MAIN_BOTTLE / VIAL / ATOMIZER / SINGLE). One FG has one group: `fg_id` is the
  primary key (`schema.prisma:419-438,545-557`).
- Affected: group members accept only `ACTIVE` and `FAVOURITE` FG
  (`apps/api/src/modules/application/forecast/settings/settings.service.ts:65`; checks at
  `:522,825,878,948`).
- Exists: sales = `FGIssuance` monthly `qty` per channel (`schema.prisma`, model `FGIssuance`). The
  FG run sums it per FG and month over `sales_history_months`
  (`forecast/internal/forecast.run.shared.ts:699-788`).
- Reuse: `runForecastEngine` is a pure function over a history series (`forecast/forecast.engine.ts:343`).
- Reuse: FG → RM conversion through the BOM: `convertFgAllocation`, `accumulateBomAllocation`
  (`forecast/recipe/recipe-bom.utils.ts`), as `loadRmPlanningSource` uses them
  (`forecast/rm/internal/rm-planning.source.shared.ts:63`).
- Affected: `RMWorkOrder` is unique per `(rm_id, month, year)` (`schema.prisma:888`). Readers and
  writers that find a Work Order by RM and period (all under `forecast/rm/`), each needs a
  source filter (BR10):
  - Prisma key `rm_id_month_year`: `internal/rm-forecast.read.shared.ts:679`. The other
    `rm_id_month_year` calls belong to `RMForecast`, `RMSafetyStock`, `RMRecommendationCorrection`,
    and `RMNeedOverride`, not to `RMWorkOrder`.
  - Raw SQL `FOR UPDATE` on `rm_work_orders`: `rm-forecast.service.ts:242` (save), `:308` (reset),
    `internal/rm-work-order.shared.ts:84` (approve, also called by the PO Candidate) and `:128`
    (correction lock).
  - Joins and list reads: `internal/rm-planning.scope.shared.ts:242`,
    `internal/rm-forecast.read.shared.ts:460,484,513`, `internal/rm-forecast.reset.shared.ts:21`,
    `rm-forecast.service.ts:254,269,343,380`.
  - Purchase reads Work Orders by id or through allocations (`purchase/po/candidates/candidates.service.ts:173-318,502`,
    `purchase/internal/purchase-order.shared.ts:569,593`, `po/approval/approval.service.ts:70`,
    `po/po.service.ts:131,1202`, `po/amend/amend.service.ts:108`). These keep both sources.
- Affected: Open PO per RM sums every open PO line of the RM (`forecast/rm/internal/rm-open-po.shared.ts:16-41`;
  other readers `rm-forecast.read.shared.ts:68,93,492,687,812,875`, `rm-planning.source.shared.ts:214`).
  A PO cannot tell PPIC from Prodev quantity (user, 2026-11-05). Without a change, a Prodev PO
  lowers the General Recommendation. The design keeps every Open PO reader unchanged and adds a
  Prodev reservation to the General formula instead (BR8).
- Affected: General Recommendation = max(0, horizon need + Total SS − stock − Open PO)
  (`apps/api/docs/application/forecast/rm/README.md:268-270`).
- Affected: the approve helper locks the Work Order by RM and period, then takes `rows[0]`
  (`forecast/rm/internal/rm-work-order.shared.ts:83-89`).
- Affected: PO Candidate buckets are one per Work Order (`packages/shared/src/purchase/po/candidates/candidates.schema.ts:32-50`);
  one active PO per RM per month (BR-1 in the same file).
- Affected: Recipe detail and browse exclude `NEW_LAUNCHING` FG (`forecast/recipe/recipe.service.ts:160`,
  `recipe-read.shared.ts:37`).
- Not found: a model for a projection, copied sales, or a Work Order source.
- Not found: a status lock on the FG while a plan uses it.
- Recommendation: a new module `prodev` that owns Projections, copied sales, Prodev forecast, and
  Prodev Recommendation corrections. Reuse `ForecastGroup` for the group, `runForecastEngine` for
  the run, the BOM helpers for RM need, and `RMWorkOrder` with a nullable Projection link for
  Work Orders. Reason: the user wants General and Prodev data separate until the PO Candidate, and
  the new FG must sit in its final group after launch.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Prodev | Read Projections, forecast, RM need, Recommendation | `prodev:read` | all | planned |
| Prodev | Create, edit, delete a Projection and its group; run and adjust the forecast; adjust the Recommendation; save draft Work Orders | `prodev:manage` | all | planned |
| Prodev lead | Finish a Projection (FG → `ACTIVE`) | `prodev:finish` | all | planned |
| Planner / approver | Approve a Prodev Work Order in the PO Candidate | `purchase:po:{fragrance,local,import}:candidate-approve` (existing) | RM bucket of the category | planned |
| BOM editor | Edit the BOM of a new FG | `forecast:recipe:write` (existing) | all | planned |

A system position passes every permission check. Do not use it to show a 403 or a hidden
control.

## Scope

In scope:
- Projection CRUD with its `ForecastGroup` (name, `NEW_LAUNCHING` members and roles).
- Reference mapping per role, with an override per member.
- A sales copy from the reference FG, a Prodev forecast run, and manual adjustment.
- Prodev Forecast RM (read through the BOM) and Prodev Recommendation with bulk adjustment.
- Draft Prodev Work Orders; approval and PO through the existing PO Candidate.
- "Selesai Proyeksi": FG → `ACTIVE`; the copied sales seed the General forecast.

Out of scope:
- A new PO flow. Purchasing keeps one flow.
- A candidate correction on a Prodev Work Order. Prodev edits the draft before approval.
- The PERCENTAGE engine for Prodev. The run uses the MODEL engine.
- BOM editing screens in Prodev. The Recipe module keeps the BOM (BR15).

## Business rules

| ID | Rule | Enforced in | Status |
|---|---|---|---|
| BR1 | A Projection owns one `ForecastGroup`. Every member is a non-deleted, non-Others FG with status `NEW_LAUNCHING`. An FG is in one Projection only. | service + unique index | planned |
| BR2 | The reference is one `ForecastGroup` whose members are `ACTIVE` or `FAVOURITE`. Each new member maps to the reference member with the same role; Prodev can override the reference FG per member. A member without a reference blocks save (400). | service | planned |
| BR3 | Save copies the monthly sales (sum of `FGIssuance.qty` over channels) of each reference FG into the Projection for the `sales_history_months` window before the launch month. An edit that removes a member deletes its copy and its forecast rows. An edit that changes a member's reference FG, or the launch month, copies that member again and deletes its forecast rows (a new run is needed). All in the edit transaction. | service, one transaction | planned |
| BR4 | The Prodev run uses the MODEL engine (`runForecastEngine`) on the copied sales, from the launch month for `horizon` months (1–12). It writes Prodev forecast rows only, never `forecasts`. | service | planned |
| BR5 | Prodev RM need = Prodev FG need × the BOM of the new FG, with the Recipes conversion helpers. Prodev need never enters the General Forecast RM or the General Recommendation. | service | planned |
| BR6 | Stock and PO are one pool that PPIC (the General Recommendation) owns. Prodev never reads RM stock or Open PO, and a PO line is never split by source (user decision 2026-11-05). | design rule | planned |
| BR7 | Prodev Recommendation per RM = max(0, need over the whole Projection, launch month to launch + horizon − 1, + safety − approved quantity of all Prodev Work Orders of this Projection). It is the quantity not yet ordered, so it never orders twice. A Prodev correction replaces it for one Projection and RM (no month). The selected month only sets the period of the new Work Order. | service | planned |
| BR8 | Prodev reservation of an RM = active PO allocations (`allocated_qty − cancelled_qty` in `POWorkOrderAllocation`) of the Prodev Work Orders of `OPEN` Projections: the Prodev quantity that is in the pool as Open PO or as received stock. An approved Work Order without a PO reserves nothing. General Recommendation = max(0, horizon need + Total SS − (stock + Open PO − Prodev reservation)). The reservation counts an allocation only when its PO line is in the Open PO window that the General Recommendation reads, or has received quantity. It shows as "Cadangan Prodev" only when it is above 0. Open PO readers do not change. | forecast RM planning read and mapper | planned |
| BR9 | A Work Order has a source: General (no Projection) or one Projection. One General and one Prodev Work Order per Projection can exist for the same RM and month. | partial unique indexes | planned |
| BR10 | Every Forecast RM path that finds a Work Order by RM and period reads and writes only General Work Orders (`prodev_projection_id IS NULL`): save, reset, list, detail, planning scope, and the candidate correction lock (Codebase findings). The approve helper changes to lock the Work Order by id and RM (today by RM and period, `rm-work-order.shared.ts:83-89`), so the PO Candidate approves either source. | forecast RM service and shared helpers | planned |
| BR11 | The PO Candidate lists General and Prodev buckets of the RM together. A Prodev bucket shows the Projection name and its FG. No Prodev bucket → no Prodev label. Add-to-draft puts both into one PO line per RM and month. The PO line shows "Termasuk Prodev: <Projection>" when an allocation of the line belongs to a Prodev Work Order. | candidates service, PO read + UI | planned |
| BR12 | While a Projection is `OPEN`, an FG write outside Prodev that changes a member's status, sets it to Others, or deletes it fails with 409. The FG import and sheet sync skip that row with a row error. Settings group endpoints hide and refuse its group. | inventory FG service, import and sheet workers, settings service | planned |
| BR13 | "Selesai Proyeksi" needs status `OPEN` and no `DRAFT` Prodev Work Order. In one transaction it sets every member to `ACTIVE` and the Projection to `FINISHED`. A second call returns 409. | service, Projection row lock | planned |
| BR14 | After finish, the General FG run uses the copied sales of a month when that FG has no `FGIssuance` row for the month. Real sales replace the copy month by month. | `forecast.run.shared.ts` | planned |
| BR15 | Prodev reads the BOM of a `NEW_LAUNCHING` member through its own endpoint. The BOM editor stays in Recipes: Recipe detail opens a `NEW_LAUNCHING` FG; Recipe browse, reports, and BOM calculations still exclude it. | recipe service | planned |
| BR16 | A finished Projection is read-only. Its Work Orders keep their Prodev source and show "Prodev (selesai)" in the PO Candidate, where they can still be ordered (user decision 2026-11-05). The finish releases their reservation (BR8): their PO quantity already counts in Open PO. The General Recommendation adds their approved quantity not yet allocated to a PO as supply, only for Work Orders with a period up to the last month of its horizon, so that quantity counts once. | forecast RM read, candidates service | planned |
| BR17 | Delete is allowed only for an `OPEN` Projection with no Prodev Work Order. It removes the Projection, its copies, its forecast, its corrections, and its group. | service | planned |
| BR18 | Every Prodev write (edit, delete, run, forecast adjust, corrections, Work Order upsert, finish) first locks the Projection row `FOR UPDATE` and refuses a non-`OPEN` Projection with 409. So finish and a new draft Work Order never interleave. A Work Order upsert carries an `idempotency_key` (S11, `apps/api/src/lib/idempotency.ts`) with scope `PRODEV_WORK_ORDER_UPSERT:<actor id>`, as `inventory/fg/stock/reject/reject.service.ts:241` does. The service checks the replay first, before the Projection guard: a replay returns the first result even after the finish; the same key with another payload returns 409 `IDEMPOTENCY_CONFLICT`; another actor's key is another scope. It also sends `expected_work_order_id` and `expected_version` per row, as the General save does (`rm-forecast.service.ts:245`), and locks the Work Order row. A stale version or an `APPROVED` row returns 409. The approve helper locks the same Work Order row, so approve and upsert run one after the other. | service, row locks | planned |

## Acceptance criteria

| ID | Given / when / then | Covered by |
|---|---|---|
| AC1 | Given 3 `NEW_LAUNCHING` FG and a reference group with the same roles, when Prodev saves a Projection, then the group exists with those members and the copied sales equal the reference monthly sums. | service + route test |
| AC2 | Given a member with status `ACTIVE`, when Prodev saves, then 400 and nothing is written. | route test |
| AC3 | Given copied sales, when Prodev runs the forecast, then Prodev forecast rows exist for `horizon` months and `forecasts` has no row for the new FG. | service test |
| AC4 | Given a Prodev forecast, a BOM, and an approved Prodev Work Order of 30 for an RM with need 100 and safety 10, when Prodev opens the Recommendation, then the RM shows 80, and no stock or Open PO column. | service test + visual |
| AC5 | Given General need 500, stock 300, and a Prodev Work Order of 100 allocated to an open PO, when the General Recommendation is read, then Open PO is 100, "Cadangan Prodev" is 100, and the result equals the result without the Prodev PO. After the receipt (stock 400, Open PO 0) the result is the same. | service test |
| AC6 | Given an approved General and an approved Prodev Work Order for one RM and month, when the PO Candidate opens, then both buckets show, the Prodev bucket names the Projection, and add-to-draft makes one PO line with two allocations. | service test + UI test |
| AC7 | Given an `OPEN` Projection, when an FG edit sets a member to `ACTIVE`, then 409. | route test |
| AC8 | Given an `OPEN` Projection without draft Work Orders, when Prodev finishes it, then members are `ACTIVE`, the Projection is `FINISHED`, and the group shows in Forecast settings. | service + route test |
| AC9 | Given a finished Projection and no `FGIssuance` for a month in the history window, when the General FG run runs, then that month uses the copied sales. | service test |
| AC10 | Given no `prodev:*` key, when the actor opens any Prodev endpoint, then 403. | route test |
| AC11 | Given a General and a Prodev Work Order for one RM and month, when the General Work Order is saved, reset, or listed in Forecast RM, then only the General row is read or changed. | service + route test per path |
| AC12 | Given a finished Projection with an approved Prodev Work Order of 100, 40 allocated to an open PO, when the General Recommendation of that RM is read, then the 40 counts once as Open PO, the reservation is 0, the 60 counts as supply, and the PO Candidate labels the bucket "Prodev (selesai)". | service test + UI test |
| AC13 | Given a General and a Prodev Work Order for one RM and month, both `DRAFT`, when the PO Candidate approves each by id, then each approval changes only its own row. | service + route test |
| AC15 | Given a finished Projection with an approved, unallocated Prodev Work Order for a month after the General horizon, when the General Recommendation is read, then that quantity is not supply. | service test |
| AC16 | Given a Work Order upsert, when the same request is sent again with the same `idempotency_key`, then one effect and the first result, also after the Projection is finished; with the same key and another payload, then 409; another actor with the same key gets its own effect. | service + route test (T08) |
| AC14 | Given a Projection with run forecast, when an edit removes member A and changes the reference FG of member B, then A's copy and forecast are gone, B's copy holds the new reference sales, and B has no forecast rows. | service test |

## Abuse cases

No scoped data: Projections are not per warehouse or outlet, so AB4 cross-scope does not apply
(S09 N/A). The rows below cover stock, money, and permissions.

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Active FG in a Projection | Body names an `ACTIVE` FG as a member | 400; no write | BR1, S10 | route test | planned |
| AB2 | Double finish | Two finish calls in parallel | One 200, one 409; members change once | BR13, S11 | parallel service test | planned |
| AB3 | Status bypass | FG edit sets a member to `ACTIVE` while `OPEN` | 409 | BR12 | inventory FG route test | planned |
| AB4 | Cross-source edit | General Work Order endpoint targets a Prodev Work Order | 404; Prodev row unchanged | BR10 | route test | planned |
| AB5 | Client-trusted numbers | Body sends `stock`, `open_po`, or `recommendation` | 422 (strict schema at the route validator); server computes | S10 | route test | planned |
| AB11 | Oversized batch | Corrections or Work Order upsert with 101 rows; or a body over 256 KiB | 422 from `validate` (`rules/security.md:370`); 413 from `bodyLimit`; no write | S06, S22, API4 | route test | planned |
| AB6 | Stale edit | Edit with an old `version` | 409; no write | S11 | route test | planned |
| AB7 | Approve without key | Prodev user calls candidate approve on a Prodev Work Order | 403 | S01 | route test | planned |
| AB8 | Approve and edit race | Candidate approve and Prodev upsert of the same Work Order in parallel | One wins; the other gets 409; the approved quantity is the quantity that was approved | BR18, D12–D14 | parallel service test | planned |
| AB9 | Double create | The same create request sent twice, or in parallel | One Projection; the second gets 409 (group `name_key` unique, member `fg_id` unique) | BR1, S11 | parallel service test | planned |
| AB10 | Finish and new draft race | Finish and a Work Order upsert that creates a new draft, in parallel | One wins: either finish succeeds and the upsert gets 409, or the draft exists and finish gets 409 | BR13, BR18 | parallel service test | planned |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | Hard delete of an `OPEN` Projection without Work Orders; a `FINISHED` Projection is never deleted | Nothing references an unused Projection; a finished one seeds the General forecast |
| S05 | Scope `all` | No warehouse or outlet scope in planning |
| J02 | Direct call for the Prodev run, no queue | One Projection has few FG × at most 12 months |
| D10, FD04 | Paged lists, user decision 2026-11-05 | Same as the General Recommendation |
| H06 | Additive only: optional `work_order_source` on the candidate bucket, `prodev_reservation` on the Forecast RM row, `prodev_projections` on the PO line | Existing clients keep working |
| S01 | Separate `prodev:finish` key | Finish changes FG status for the whole ERP |
| S11 | `idempotency_key` on the Work Order upsert, stored with scope and `request_hash` in `ProdevWorkOrderBatch`. No key on the other Prodev writes: create relies on unique keys (AB9); edit, corrections, run, and finish rely on `version` or a status guard; none of them makes a document that leads to a PO | A Work Order leads to a PO (money); the other writes do not |
| S06, S22 | Request arrays `.max(100)` rows (corrections, Work Order upsert, members); every string `.max()` (`reason` 500, names 100); `bodyLimit` 256 KiB on the two bulk routes | Bounded request cost (API4); array over the cap → 422 (`rules/security.md:370`), body over the limit → 413 |
| H05 | Zod failure → 422 (`validate` default, `rules/api.md:117`); business rule → 400 `BadRequestError` (`rules/security.md:187`); state conflict → 409. `apps/api/docs/ERROR_HANDLING.md:39` says the opposite and is not changed here | The rule catalog is binding (`AGENTS.md` → Backend rules) |
| D12–D14 | Projection row lock first on every Prodev write; Work Order row lock for upsert and approve | Approve, upsert, edit, and finish can run in parallel (AB8, AB10) |

## Open questions

- Accepted risk (user, 2026-11-05): when a new FG is produced before "Selesai Proyeksi", RM stock
  drops while the reservation stays. Until the finish, PPIC recommends a little more (over-buy,
  not a gap). Owner: user. Blocks: nothing.
- ASSUMPTION: `PUT /api/app/forecast/recipe/:fg_slug` accepts a `NEW_LAUNCHING` FG; only detail and browse exclude it. Owner: agent; verify in the plan. Blocks: BR15.
