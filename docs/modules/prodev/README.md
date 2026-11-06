# Prodev (New Launching FG planning)

Status: implemented ([2026-11-05-prodev-new-launching](../../plans/2026-11-05-prodev-new-launching.md))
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

- Exists: `FGStatus.NEW_LAUNCHING` (`apps/api/prisma/schema.prisma:340-346`). Decision 2026-11-05:
  `NEW_LAUNCHING` FG stay outside Forecast and RM planning until Prodev; one PO flow
  (`docs/modules/forecast/README.md` → Decisions).
- Exists: `ForecastGroup` with members in `FinishGoodForecastParam` (`forecast_group_id`,
  `forecast_role` MAIN_BOTTLE / VIAL / ATOMIZER / SINGLE). One FG has one group: `fg_id` is the
  primary key (`schema.prisma:419-438,545-557`).
- Affected: group members accept only `ACTIVE` and `FAVOURITE` FG
  (`apps/api/src/modules/application/forecast/settings/settings.service.ts:65`; checks at `:522,825,878,948`).
- Affected: the FG edit also moves an FG between groups or out of one
  (`inventory/fg/fg.service.ts:392` → `inventory/shared/fg-group.shared.ts:113-135`).
- Exists: sales = `FGIssuance` monthly `qty` per channel. The FG run sums it per FG and month over
  `sales_history_months` (`forecast/internal/forecast.run.shared.ts:699-788`).
- Exists: `runForecastEngine` returns the forecast series and its metrics, not need or safety
  (`forecast/forecast.engine.ts:343-370`). The MODEL safety factor is
  `forecast/internal/forecast.formula.utils.ts:30`. General stores `need_produce` on M1 only
  (`forecast.run.shared.ts:479-487`).
- Exists: FG → RM conversion: `forecast/recipe/recipe-bom.utils.ts` (imports `allocateStock` from
  `forecast/internal/forecast.stock-allocation.utils.ts`), used by
  `forecast/rm/internal/rm-planning.source.shared.ts:63`.
- Rule: a service must not import a file of another top-level feature (A02,
  `.agents/skills/backend-dev-flow/references/rules/architecture.md:34-37`). `src/lib` never
  imports `src/modules` (A08). Prodev is its own top-level module (user decision 2026-11-05), so
  the pure helpers above must move to `src/lib`.
- Affected: `RMWorkOrder` is unique per `(rm_id, month, year)` (`schema.prisma:888`). Readers and
  writers by RM and period, all under `forecast/rm/`, each need a source filter (BR10):
  - Prisma key `rm_id_month_year` for `RMWorkOrder`: `internal/rm-forecast.read.shared.ts:679`. The
    other `rm_id_month_year` calls belong to `RMForecast`, `RMSafetyStock`,
    `RMRecommendationCorrection`, and `RMNeedOverride`.
  - Raw SQL `FOR UPDATE`: `rm-forecast.service.ts:242` (save), `:308` (reset),
    `internal/rm-work-order.shared.ts:84` (approve, also from the PO Candidate; locks by RM and
    period, takes `rows[0]`, no creator check, `:75-109`) and `:128` (correction lock).
  - Joins and reads: `internal/rm-planning.scope.shared.ts:242`, `internal/rm-forecast.read.shared.ts:460,484,513`,
    `internal/rm-forecast.reset.shared.ts:21`, `rm-forecast.service.ts:254,269,343,380`.
  - Purchase reads Work Orders by id or through allocations (`purchase/po/candidates/candidates.service.ts:173-318,502,534-543`,
    `purchase/internal/purchase-order.shared.ts:569,593`, `po/approval/approval.service.ts:70`,
    `po/po.service.ts:131,1202`, `po/amend/amend.service.ts:108`). These keep both sources.
- Affected: General supply. Recommendation = max(0, horizon need + Total SS − stock − (Open PO +
  "Di QC")) (`forecast/rm/internal/rm-planning.read.shared.ts:147-162`). Open PO counts only
  `ORDERED` and `PARTIALLY_RECEIVED` lines (`rm-open-po.shared.ts:10-41`; other readers
  `rm-forecast.read.shared.ts:68,93,492,687,812,875`). Anchor groups use stock, "Di QC", and
  Open PO for member coverage (`rm-planning.source.shared.ts:212-258`). Add-to-draft makes
  allocations on a `DRAFT` PO (`candidates.service.ts:534-543`).
- Affected: Recipe detail and browse exclude `NEW_LAUNCHING` FG (`forecast/recipe/recipe.service.ts:160`,
  `recipe-read.shared.ts:37`). The Recipe editor is a dialog opened from a list row
  (`apps/web/src/features/forecast/recipe/components/index.tsx:22,48-55`).
- Exists: role and group suggestion: `resolveRole` (FG code PP/PW/PU → MAIN_BOTTLE, V → VIAL,
  category atomizer → ATOMIZER, else SINGLE) and `normalizeForecastGroupName`
  (`forecast/settings/settings.bootstrap.engine.ts:77,123`), pure, called by `settings.service.ts:902`.
- Exists: the Recipe write locks the parent FG and its materials, then replaces the items
  (`forecast/recipe/recipe.service.ts:167-238`); item rules come from `RequestFGRecipeSchema` in
  `@erp/shared` (no item count cap today).
- Exists: each import page builds its own step indicator (for example
  `apps/web/src/features/inventory/fg/import/components/index.tsx`); `components/ui/` has no stepper.
- Affected (PLAN r1): bulk approval updates Work Orders in its own SQL, not through the approve
  helper (`purchase/po/candidates/candidates.service.ts:160-248`). `PurchaseOrderItemResponseSchema`
  is `.strict()` (`packages/shared/src/purchase/po/po.schema.ts:349`) and old clients parse it (L034).
  The candidate list has one row per Work Order. The FG sheet sync only mirrors FG out to Google
  Sheets (`inventory/fg/sheet/sheet.service.ts:34-77`). The seed imports the bootstrap helpers
  (`apps/api/prisma/seed-data/forecast-groups.ts:3-6`). The FG run locks groups, then FG
  (`forecast/internal/forecast.run.shared.ts:730-748`); a grouping edit locks the group by version
  (`inventory/shared/fg-group.shared.ts:94-101`).
- Reuse: `apps/api/src/lib/idempotency.ts`, scope pattern `inventory/fg/stock/reject/reject.service.ts:241`.
- Not found: a model for a projection, copied sales, or a Work Order source; a status lock on an
  FG that a plan uses.
- Recommendation: a top-level module `prodev` that owns Projections, copied sales, Prodev forecast,
  and Prodev corrections. Reuse `ForecastGroup` for the group and `RMWorkOrder` with a nullable
  Projection link. Move the pure engine, safety factor, BOM conversion, `allocateStock`, `resolveRole`, and
  `normalizeForecastGroupName` to `apps/api/src/lib/planning/` first, so Forecast and Prodev import them without crossing a
  feature (A02, A08). Other modules read Prodev tables through Prisma; no module imports a file
  of another.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Prodev | Read Projections, forecast, RM need, Recommendation | `prodev:read` | all | implemented |
| Prodev | Create, edit, delete a Projection, its group, and the BOM of its members; run and adjust the forecast; corrections; save and discard draft Work Orders | `prodev:manage` | all | implemented |
| Prodev lead | Finish a Projection (FG → `ACTIVE`) | `prodev:finish` | all | implemented |
| Planner / approver | Approve a Prodev Work Order in the PO Candidate; never one they created or last changed (BR21) | `purchase:po:{fragrance,local,import}:candidate-approve` (existing) | RM bucket of the category | implemented |
| BOM editor | Edit the BOM of an FG after its Projection is finished | `forecast:recipe:write` (existing) | all | implemented |

A system position passes every permission check. Do not use it to show a 403 or a hidden
control.

## Scope

In scope:
- Move the pure planning helpers to `apps/api/src/lib/planning/` (no behavior change).
- Projection CRUD in a 4-step modal (group and reference, new FG, BOM, period) with its `ForecastGroup`.
- Reference mapping per role, with an override per member; a sales copy; a Prodev forecast run and adjustment.
- Prodev Forecast RM (read through the BOM) and Prodev Recommendation with corrections.
- Draft Prodev Work Orders (save, discard); approval and PO through the existing PO Candidate.
- The Prodev reservation and finished supply in the General supply (BR8, BR16).
- "Selesai Proyeksi": FG → `ACTIVE`; the copied sales seed the General forecast.

Out of scope:
- A new PO flow; a PO line split by source. Purchasing keeps one flow.
- A shared stepper for the existing import pages. Prodev adds `components/ui/stepper.tsx`; the import pages keep theirs.
- A candidate correction on a Prodev Work Order. Prodev edits or discards the draft before approval.
- The PERCENTAGE engine for Prodev. The run uses the MODEL engine.

## Business rules

| ID | Rule | Enforced in | Status |
|---|---|---|---|
| BR1 | A Projection owns one `ForecastGroup`. Every member is a non-deleted, non-Others FG with status `NEW_LAUNCHING`. An FG is in one Projection only. Step 1 takes the group name and the reference group (user decision 2026-11-05, mockup). Step 2 shows one row per reference member and fills it with the `NEW_LAUNCHING` FG whose normalized name matches the group name and whose role (`resolveRole`) equals that member's role. A row takes at most one FG, and an FG fills at most one row (400 on a duplicate). When several FG match one row, the lowest FG code fills it; each other match is added as an extra row with the same reference FG. A reference member without a role matches no FG; a user-picked FG there takes its role from `resolveRole`. The user changes the FG of a row, skips a row, or adds any other `NEW_LAUNCHING` FG with a manual reference FG. | service + unique index; suggestion endpoint | implemented |
| BR2 | The reference is one `ForecastGroup` whose members are `ACTIVE` or `FAVOURITE`. Each new member maps to the reference member of its step-2 row; an added FG maps to the reference FG the user picks. Two new FG may share one reference FG; each gets its own sales copy. A member without a reference blocks save (400). | service | implemented |
| BR3 | Save copies the monthly sales (sum of `FGIssuance.qty` over channels) of each reference FG for the `sales_history_months` window before the launch month. An edit that removes a member deletes its copy and forecast rows. An edit that changes a member's reference FG, or the launch month, copies again and deletes the forecast rows of the member; a changed horizon deletes the forecast rows too (a new run is needed). Work Orders stay; Prodev discards them (BR20). | service, one transaction | implemented |
| BR4 | The Prodev run, per member: series = the copied sales; `runForecastEngine` with the chosen model (default `AUTO`); forecast from the launch month for `horizon` months (1–12), rounded as the General MODEL run. Safety = Z × MAE × the General lead-time factor (`forecast.formula.utils.ts:30`), with the member's `z_value` and `lead_time` and the global `use_lead_time`. A manual adjustment replaces `final_forecast` of one month; safety stays. Rows go to `ProdevForecast` only, never `forecasts`. | service | implemented |
| BR5 | Prodev need per month = `final_forecast`, gross. It never subtracts FG stock, because the approved Prodev Work Orders already cover what was bought (BR7). Prodev RM need = need × the BOM of the new FG, with the moved conversion helpers. Prodev need never enters the General Forecast RM or the General Recommendation. | service | implemented |
| BR6 | Stock and PO are one pool that PPIC (the General Recommendation) owns. Prodev never reads RM stock, "Di QC", or Open PO, and a PO line is never split by source (user decision 2026-11-05). | design rule | implemented |
| BR7 | Prodev target per RM = the correction if set, else Projection need (launch month to launch + horizon − 1) + safety. Prodev Recommendation = max(0, target − approved quantity of all Prodev Work Orders of this Projection). The correction sets the target, not the result, so an approved Work Order always lowers the result. The selected month only sets the period of a new Work Order. | service | implemented |
| BR8 | General supply of an RM = stock + "Di QC" + Open PO − reservation + finished supply (BR16). Reservation = the part of the active allocations of Prodev Work Orders of `OPEN` Projections that sits on PO lines counted in Open PO (in the window that read uses) or already received. The General Recommendation and the anchor-group member coverage both use this supply. "Cadangan Prodev" shows only when the reservation is above 0. Open PO readers do not change. | forecast RM planning read, anchor source | implemented |
| BR9 | A Work Order has a source: General (no Projection) or one Projection. One General and one Prodev Work Order per Projection can exist for the same RM and month. | partial unique indexes | implemented |
| BR10 | Every Forecast RM path that finds a Work Order by RM and period reads and writes only General Work Orders (`prodev_projection_id IS NULL`). The approve helper changes to lock by id and RM, so the PO Candidate approves either source. | forecast RM service and helpers | implemented |
| BR11 | The PO Candidate lists General and Prodev buckets of the RM together. A Prodev bucket shows the Projection name and its FG. No Prodev bucket → no Prodev label. Add-to-draft puts both into one PO line per RM and month; the line shows "Termasuk Prodev: <Projection>" from a separate PO endpoint, because the PO item schema is strict (L034). | candidates service, PO read + UI | implemented |
| BR12 | While a Projection is `OPEN`, an FG write outside Prodev that changes a member's status, Others flag, deletion, group, or role fails with 409; so does a Recipe write or delete of a member's BOM (user decision 2026-11-05: Prodev owns that BOM). The FG import skips that row and names it with its reason in the result `warnings` (SEC-04, 2026-11-06). The Recipe import marks that row as an error in preview and execute. The FG sheet sync only mirrors FG out and needs no guard. Settings group endpoints hide and refuse its group. | inventory FG service and import worker, settings service, recipe service and import | implemented |
| BR13 | "Selesai Proyeksi" needs status `OPEN` and no `DRAFT` Prodev Work Order. In one transaction it sets every member to `ACTIVE` and the Projection to `FINISHED`. A second call returns 409. | service, Projection row lock | implemented |
| BR14 | After finish, the General FG run uses the copied sales of a month when that FG has no `FGIssuance` row for the month. Real sales replace the copy month by month. | `forecast.run.shared.ts` | implemented |
| BR15 | Prodev owns the BOM of an `OPEN` member. Step 3 copies the reference FG's BOM lines into a member's BOM only when that BOM is empty in the form: a new member, or a member with no saved BOM. Edit and "Kembali" keep the saved or edited lines. "Salin ulang dari referensi" and a changed reference in step 2 replace a non-empty BOM only after a `ConfirmDialog`. A reference BOM over 200 lines returns 400 with its line count; nothing is cut. The user reviews and edits the lines (add, remove, quantity); RM come from the Prodev RM lookup. Create and edit save the BOM in the same transaction: lock the FG and its materials as the Recipe write does, then replace the items. Items follow `RequestFGRecipeSchema` from `@erp/shared`, at most 200 per FG. After the finish, Recipes owns the BOM. Recipe browse, reports, and BOM calculations still exclude `NEW_LAUNCHING`. | service | implemented |
| BR16 | A finished Projection is read-only. Its Work Orders keep the Prodev source, show "Prodev (selesai)" in the PO Candidate, and can still be ordered (user decision 2026-11-05). The finish releases their reservation. Finished supply = their approved quantity minus the part of their allocations that sits on lines counted in Open PO or received, for Work Orders with a period up to the last month of the General horizon. A `DRAFT` PO allocation still counts as finished supply, so each unit counts once at every stage. | forecast RM read, anchor source | implemented |
| BR17 | Delete is allowed only for an `OPEN` Projection with no Prodev Work Order. It removes the Projection, its copies, its forecast, its corrections, and its group. | service | implemented |
| BR18 | Every Prodev write first locks the Projection row `FOR UPDATE` and refuses a non-`OPEN` Projection with 409. The Work Order upsert carries an `idempotency_key` with scope `PRODEV_WORK_ORDER_UPSERT:<actor id>`; the replay check runs before the Projection guard, so a replay returns the first result even after the finish; another payload returns 409 `IDEMPOTENCY_CONFLICT`. Each row sends `expected_work_order_id` and `expected_version` and locks its Work Order row; a stale row or an `APPROVED` row returns 409. Approve locks the same row. | service, row locks | implemented |
| BR19 | Lock protocol for members: Prodev create and edit lock the member FG rows `FOR UPDATE` in id order, then check status, Others, deletion, and membership again. Every BR12 writer (Recipe writes included) locks the FG row `FOR UPDATE`, then reads the Projection membership; a writer that also changes grouping locks the group first, as today. Global order: Projection → ForecastGroup → FG → RM → Work Order. Both sides lock the same FG row, so they run one after the other. | Prodev, inventory FG and import, recipe and import | implemented |
| BR20 | Prodev discards a `DRAFT` Prodev Work Order with its `expected_version`; an `APPROVED` one returns 409. Discard writes the Work Order change history and the activity log. | service | implemented |
| BR21 | The approver of a Prodev Work Order is not its `created_by` or `updated_by` (S14). Single approval returns 403; bulk approval returns that row as `FAILED` with code `SELF_APPROVAL`. A Prodev bucket has no candidate correction. | approve helper, bulk approval, Prodev source only | implemented |
| BR22 | Corrections and forecast adjustments carry the `version` the client read; a stale version returns 409; each change raises the version. A forecast row version never repeats in one Projection: an edit that deletes forecast rows raises the Projection version above the highest deleted row version, and a run starts its rows from that value. | service | implemented |

## Acceptance criteria

| ID | Given / when / then | Covered by |
|---|---|---|
| AC1 | Given 3 `NEW_LAUNCHING` FG and a reference group with the same roles, when Prodev saves a Projection, then the group exists with those members and the copied sales equal the reference monthly sums. | service + route test |
| AC2 | Given a member with status `ACTIVE`, when Prodev saves, then 400 and nothing is written. | route test |
| AC3 | Given copied sales of 6 months and horizon 3, when Prodev runs, then 3 `ProdevForecast` rows per member hold the engine forecast and the BR4 safety, and `forecasts` has no row for the new FG. | service test |
| AC4 | Given RM need 100 and safety 10 and an approved Prodev Work Order of 30, then the Recommendation is 80; with a correction of 150, it is 120; after a second approved Work Order of 120, it is 0. No stock or Open PO column. | service test + visual |
| AC5 | Given General need 500, stock 300, "Di QC" 50, and a Prodev Work Order of 100 on an `ORDERED` line, then the reservation is 100 and the result equals the result without the Prodev PO; after the receipt it is the same. | service test |
| AC6 | Given an approved General and an approved Prodev Work Order for one RM and month, when the PO Candidate opens, then both buckets show, the Prodev bucket names the Projection, and add-to-draft makes one PO line with two allocations and the "Termasuk Prodev" label. | service test + UI test |
| AC7 | Given an `OPEN` Projection, when an FG edit sets a member to `ACTIVE`, removes it from its group, or changes its role, then 409. | route test |
| AC8 | Given an `OPEN` Projection without draft Work Orders, when Prodev finishes it, then members are `ACTIVE`, the Projection is `FINISHED`, and the group shows in Forecast settings. | service + route test |
| AC9 | Given a finished Projection and no `FGIssuance` for a month in the history window, when the General FG run runs, then that month uses the copied sales. | service test |
| AC10 | Given no `prodev:*` key, when the actor opens any Prodev endpoint, then 403. | route test |
| AC11 | Given a General and a Prodev Work Order for one RM and month, when the General one is saved, reset, or listed in Forecast RM, then only the General row is read or changed; approving each by id changes only that row. | service + route test per path |
| AC12 | Given a finished Projection with an approved Prodev Work Order of 100 in the horizon, then finished supply is 100 while unallocated, 100 while on a `DRAFT` PO, and 0 once `ORDERED` (Open PO is then 100); the reservation is 0 at every stage; the same holds for an anchor-group member. | service test |
| AC13 | Given a finished, approved, unallocated Prodev Work Order with a period after the General horizon, then it is not supply. | service test |
| AC14 | Given a run forecast, when an edit removes member A and changes the reference FG of member B, then A's copy and forecast are gone, B's copy holds the new reference sales, and B has no forecast rows. | service test |
| AC15 | Given a Work Order upsert, a replay with the same key returns the first result, also after the finish; another payload returns 409; another actor with the same key gets its own effect. | service + route test (T08) |
| AC20 | Given the RBAC role editor, when it lists permissions, then a "Prodev" scope holds the three `prodev:*` keys with levels view, manage, and full; none is under "Lainnya"; choosing `prodev:manage` also selects `prodev:read`. | logic + UI test |
| AC21 | Given an actor with `prodev:read`, then the sidebar shows the group "Prodev" after PPIC with "Proyeksi New Launching"; without it, the group is hidden. | UI test |
| AC16 | Given a `DRAFT` Prodev Work Order, when Prodev discards it with the right version, then it is gone and finish is allowed; for an `APPROVED` one, 409. | service + route test |
| AC17 | Given the group name "Aurora", the reference SERENITY with 4 members (SERENITY 100 MAIN_BOTTLE, SERENITY 2 VIAL, SERENITY ATOMIZER ATOMIZER, SERENITY 30 SINGLE), and three `NEW_LAUNCHING` FG "AURORA 100" (`PP100E-AURORA`, size 100), "AURORA 2" (`V2E-AURORA`, size 2), and "AURORA" (category atomizer), all normalizing to "AURORA", when step 2 loads, then it shows 4 rows: three filled with AURORA 100, AURORA 2, and AURORA, and the SERENITY 30 row empty and skipped. | service + UI test |
| AC18 | Given a new member whose reference FG has 4 BOM lines, when step 3 opens, then the member holds the same 4 lines; after one quantity changes and the user saves, the recipe has the changed line. Given an edit of a member with a saved BOM, when step 3 opens, then it shows the saved lines, and "Salin ulang" replaces them only after the confirmation. | service + UI test |
| AC19 | Given an `OPEN` member, when `PUT /api/app/forecast/recipe/:fg_slug` or a Recipe import row targets it, then 409 or a row error, and the BOM is unchanged. | route + import test |

## Abuse cases

No scoped data: Projections are not per warehouse or outlet, so AB4 cross-scope does not apply
(S09 N/A). The rows below cover stock, money, and permissions.

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Active FG in a Projection | Body names an `ACTIVE` FG as a member | 400; no write | BR1, S10 | route test | implemented |
| AB2 | Double finish | Two finish calls in parallel | One 200, one 409; members change once | BR13 | parallel service test | implemented |
| AB3 | Status or group bypass | FG edit changes a member's status, group, or role while `OPEN` | 409 | BR12 | inventory FG route test | implemented |
| AB4 | Cross-source edit | General Work Order endpoint targets a Prodev Work Order | 404; Prodev row unchanged | BR10 | route test | implemented |
| AB5 | Client-trusted numbers | Body sends `stock`, `open_po`, or `recommendation` | 422 (strict schema); server computes | S10 | route test | implemented |
| AB6 | Stale edit | Edit, correction, or adjustment with an old `version` | 409; no write | BR22 | route test | implemented |
| AB7 | Approve without key | Prodev user calls candidate approve on a Prodev Work Order | 403 | S01 | route test | implemented |
| AB8 | Approve and edit race | Candidate approve and Prodev upsert of the same Work Order in parallel | One wins; the other gets 409 | BR18, D12–D14 | parallel service test | implemented |
| AB9 | Double create | The same create request twice, or in parallel | One Projection; the second gets 409 | BR1 | parallel service test | implemented |
| AB10 | Finish and new draft race | Finish and an upsert that creates a draft, in parallel | One wins; the other gets 409 | BR13, BR18 | parallel service test | implemented |
| AB11 | Oversized batch | 101 rows, or a body over 256 KiB | 422 from `validate`; 413 from `bodyLimit`; no write | S06, S22 | route test | implemented |
| AB12 | Create and status race | Projection create and an FG status change to `ACTIVE` of a member, in parallel | Either the create fails 400 or the status change fails 409; never an `OPEN` Projection with an `ACTIVE` member | BR19, T07 | parallel service test | implemented |
| AB13 | Self-approval | The creator of a Prodev Work Order who also holds candidate-approve approves it | 403 | BR21, S14 | route test | implemented |
| AB14 | BOM bypass | Recipe page, Recipe import, or Recipe delete targets an `OPEN` member | 409 or row error; BOM unchanged | BR12, BR15 | route + import test | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| A02, A08 | Pure planning helpers move to `apps/api/src/lib/planning/`; they import only `@erp/shared` and `src/lib` | Prodev is a top-level module (user decision 2026-11-05) |
| A02, DRY | The BOM item replace (lock FG and materials, replace items) is written again in the Prodev service, following `recipe.service.ts:167-238`; the item rules stay in `@erp/shared` | A02 forbids importing the Recipe service, and `src/lib` holds no database writes |
| D11 | Hard delete of an `OPEN` Projection without Work Orders; a `FINISHED` Projection is never deleted | A finished one seeds the General forecast |
| S05 | Scope `all` | No warehouse or outlet scope in planning |
| C01, S22 | Direct call for the Prodev run, no queue: at most 20 members × 12 history months × 12 horizon months | Bounded CPU in the request |
| D10, FD04 | Paged lists, user decision 2026-11-05 | Same as the General Recommendation |
| H06 | Additive only: `work_order_source` on the candidate bucket, `prodev_reservation` on the Forecast RM row; the PO line label comes from a new endpoint, not from the strict PO item (L034) | Existing clients keep working |
| S01, S14 | Separate `prodev:finish` key; no self-approval of a Prodev Work Order | Finish changes FG status for the whole ERP; Prodev creates, Purchasing decides |
| S11 | `idempotency_key` on the Work Order upsert (`ProdevWorkOrderBatch`). No key on other Prodev writes: they rely on unique keys, `version`, or a status guard, and none makes a document that leads to a PO | A Work Order leads to a PO (money) |
| S06, S22 | Arrays `.max(100)` (members `.max(20)`, BOM items `.max(200)` per FG); every string `.max()`; `bodyLimit` 256 KiB on the bulk routes, 512 KiB on Projection create and edit | Array over the cap → 422 (`rules/security.md:370`); body over the limit → 413 |
| H05 | Zod failure → 422 (`rules/api.md:117`); business rule → 400; state conflict → 409. `apps/api/docs/ERROR_HANDLING.md:39` says the opposite and is not changed here | The rule catalog is binding |
| D12–D14 | Projection row lock first on every Prodev write; FG row locks for membership (BR19); Work Order row lock for upsert, discard, and approve | Parallel writers serialize |
| S01 (BOM read) | `prodev:manage` alone reads the reference FG BOM for step 3 (`GET /reference-fg/:fg_slug/bom`); it does not need `forecast:recipe:read` (user decision 2026-11-06, be security SEC-01) | Prodev copies and edits the BOM of the new FG from the reference |
| DS-L06 | Own sidebar group "Prodev" after PPIC with the item "Proyeksi New Launching"; `docs/DESIGN.md` DS-L06 and `docs/design.rules.json` list the new group (user decision 2026-11-05) | Prodev is its own module, not part of PPIC or Forecast |
| S01 (RBAC) | Keys `prodev:read` (view), `prodev:manage` (manage: a `PERMISSION_LEVEL_OVERRIDES` row, because the default rule gives `manage` the level full), `prodev:finish` (full). `prodev:manage` and `prodev:finish` depend on `prodev:read`. The RBAC role editor shows them in an own scope "Prodev" (`permission-scopes.ts`), not under "Lainnya" | Admins assign Prodev access as its own module |

## Open questions

- Accepted risk (user, 2026-11-05): when a new FG is produced before "Selesai Proyeksi", RM stock
  drops while the reservation stays. Until the finish, PPIC recommends a little more (over-buy,
  not a gap). Owner: user. Blocks: nothing.
