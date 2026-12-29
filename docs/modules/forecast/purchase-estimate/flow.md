# Estimasi Pembelian — Flows

Rules: [README](README.md). Endpoint: [api.md](api.md). Columns, enums, migrations: [data.md](data.md). Screen:
[ui.md](ui.md). The base flows of units, sign-offs, revise, and approve are in
[recommendation-approval flow.md](../recommendation-approval/flow.md).

Status of every item: `implemented (docs/plans/2026-12-29-ppic-purchase-estimate.md)`.

## Unit flow after this job

A unit has no stored stage. The flow comes from the legacy row (`moved_at IS NULL`), the stage from the sign-off rows
(`recommendation-stage.shared.ts:14-17,94-105`).

```mermaid
stateDiagram-v2
    [*] --> LegacyOpen: cutover, legacy row, not finished
    [*] --> LegacyFinished: cutover, legacy row, every WO fully allocated
    LegacyOpen --> LegacyFinished: old flow finished it before this release
    LegacyOpen --> Draft: release step recommendation legacy-move
    Draft --> WaitingApproval: PPIC submit (forecast rm submit)
    WaitingApproval --> Approved: Manager SC approve (forecast rm approve)
    WaitingApproval --> RevisionRequired: reject
    Approved --> RevisionRequired: revise
    LegacyFinished --> [*]: read-only history, label Alur lama
```

| Transition | Who | Guard | Side effects | Status |
|---|---|---|---|---|
| LegacyOpen → Draft | release owner, `recommendation:legacy-move --apply` | `approval_released_at` set; the unit is legacy and not finished after the unit lock (README BR11, R7) | active sign-offs end with `LEGACY_MOVED`; APPROVED WOs → DRAFT with one `RESET` row each; allocations kept; one `LEGACY_MOVED` event; `moved_at` set | implemented |
| Draft → … → Approved | PPIC, Manager SC | the existing rules of recommendation BR5–BR16 as changed by PU3 | the approve creates Draft PO lines for the remainder or adjusts draft allocations ([Known effects](#known-effects-of-the-move) E1) | implemented (existing) |
| LegacyFinished | – | no transition | the estimate shows it with "Alur lama" (README BR7, BR12) | implemented |

## Estimate read

```mermaid
sequenceDiagram
    actor U as PPIC
    participant W as apps/web
    participant A as apps/api
    U->>W: open /forecast/purchase-estimate, pick Bulan and Unit
    W->>A: GET /forecast/recommendation/unit/purchase-estimate?kind&key&month&year
    A->>A: requirePerm, requireReleased, validate (400)
    A->>A: readOnly snapshot (RepeatableRead, read only)
    A->>A: Projection exists (404), unit state, unit read, unit options
    A->>A: rows only when rows_state is AVAILABLE
    A->>A: price, rate, Decimal amounts, totals
    A-->>W: 200 estimate
    U->>W: CSV or Print PDF
    W->>W: build the file or the print HTML from the same data
```

`rows_state` (README BR3, BR7, BR9):

| Unit | `rows_state` | Rows |
|---|---|---|
| New flow, stage `APPROVED` | `AVAILABLE` | APPROVED WOs with quantity above 0 |
| New flow, any other stage | `NOT_APPROVED` | none |
| Legacy, finished | `AVAILABLE` | APPROVED WOs with quantity above 0; no signers (BR7) |
| Legacy, not finished | `LEGACY_OPEN` | none. After the move this state cannot occur; it is the safe answer if the read runs before it |

## Release step `recommendation:legacy-move`

File: `apps/api/scripts/recommendation-legacy-move.ts`. Script entry in `apps/api/package.json`:
`"recommendation:legacy-move": "bun scripts/recommendation-legacy-move.ts"`, beside `recommendation:legacy-backfill`
(`apps/api/package.json:25`). Pattern: `scripts/recommendation-legacy-backfill.ts:122-160` (one exported run function,
a report function, an `import.meta.main` entry, `closeDatabase` in `finally`).

| Argument | Meaning |
|---|---|
| `--actor <email>` | Required. The release owner. The email must belong to an account. It becomes `ended_by`, `updated_by`, `created_by` of the change rows, and `actor_email` of the event (README BR17). The history shows the account name |
| `--apply` | Writes. Without it, the run is a dry run: it reads under the same locks, prints the report, and rolls back |

| Outcome | Exit code | Meaning |
|---|---|---|
| `MOVED` | 0 | One or more units moved |
| `NOTHING_TO_MOVE` | 0 | No unfinished legacy unit left; no row changed (AC18) |
| `DRY_RUN` | 0 | The report of what `--apply` would do; nothing stored |
| `NOT_RELEASED` | 1 | `approval_released_at` is null: run `recommendation:legacy-backfill` first. Nothing stored |
| error | 1 | Any other failure. The transaction rolls back; nothing stored |

The report prints: units moved per scope, finished legacy units kept, sign-offs ended, WOs reset, units with a
finalized RM period (E3), and moved Prodev units whose Projection is not `OPEN` (E6).

### Release sequence

Production runs the PU1 cutover and this step in one window. The staging server already ran the cutover.

| Step | Production (cutover in this release) | Staging (cutover already ran) |
|---|---|---|
| 1 | Stop the API and the worker (recommendation runbook step 1) | Stop the API and the worker |
| 2 | `bunx prisma migrate deploy`: PU1–PU3 migrations, then M1–M4 of this job | `bunx prisma migrate deploy`: M1–M4 |
| 3 | `item:migrate --apply` when release 1 needs it (recommendation runbook step 4) | – |
| 4 | `recommendation:legacy-backfill` → `RELEASED` | skip, or run it: it answers `ALREADY_RELEASED` and changes nothing |
| 5 | `recommendation:legacy-move --actor <email>` (dry run). Compare its counts with the rehearsal | same |
| 6 | `recommendation:legacy-move --actor <email> --apply` → `MOVED` | same |
| 7 | `recommendation:legacy-move --actor <email>` again → `NOTHING_TO_MOVE` (AC18) | same |
| 8 | The post-deploy checks of the recommendation runbook, plus the checks below | the checks below |
| 9 | Grant the keys in the RBAC editor: `forecast:rm:submit`, `forecast:rm:approve`, and `forecast:rm:purchase-estimate:read` (README BR10, [api.md](api.md#keys)) | check the grant of M3; add missing roles in the RBAC editor |
| 10 | Start the API and the worker | same |
| 11 | For each finalized RM period that the step 6 report names (E3, README Clarifications Q2): Admin Forecast unfinalizes the period in the Forecast RM screen, and the release note lists each period with its moved units. PPIC submits those units only after this step | same |

Step 11 needs the running API, so it comes after step 10. Until it is done, the moved units of a finalized period show the existing finalized-period blocker on the Recommendation screen (`recommendation.blockers.shared.ts:71`).

The ordered runbook with the T45 reference counts is in [README → Release runbook](README.md#release-runbook); its step numbers differ from this table. Before the window, run steps 2–8 on a clone of the production database (README BR13; the production database is never
reset). Record the dry-run counts, the `--apply` counts, and the check results in the release note. A difference
between the rehearsal and the window stops the release.

Checks after step 6 (each answers the value in the right column):

| Check | Expected |
|---|---|
| Unfinished legacy units: the dry run of step 7 | 0 to move |
| Active sign-off rows of a moved unit | 0 |
| A `LEGACY_MOVED` event per moved unit | one per row with `moved_at` set |
| Row counts of `rm_work_orders`, `po_work_order_allocations`, `purchase_orders`, `purchase_order_items`, `recommendation_sign_offs` | equal before step 6 and after (AC18, AC22) |
| Σ (`allocated_qty` − `cancelled_qty`) per WO | equal before and after (AC14, AC22) |
| Roles that hold a candidate key | 0 (AC21) |

### Move algorithm

One transaction, `maxWait` 10 s and `timeout` 120 s (as the backfill, `recommendation-legacy-backfill.ts:37`). Every
batch statement runs on chunks of at most 1000 ids (the `chunked` helper of `recommendation.read.shared.ts`). No
statement runs once per unit or per WO (D09).

1. `SELECT approval_released_at FROM recommendation_release_settings WHERE id = 1 FOR UPDATE`. Null: outcome
   `NOT_RELEASED`. The row lock serializes this run with another move run and with the backfill (AB5).
2. Read the legacy units with `moved_at IS NULL`, without a lock.
3. Take the unit locks `EXCLUSIVE` of these units in one statement, in ascending key order (`lockUnits`,
   `recommendation-stage.shared.ts:212-241`).
4. Under the locks, read the flows again (`resolveUnitFlows`, `recommendation-legacy-guard.shared.ts:25-43`). Keep the
   units that are legacy and not finished. A finished unit stays (README BR12, R7). None left: outcome
   `NOTHING_TO_MOVE`.
5. Read the state of the kept units (`computeRecommendationStates`): the active MAKER and APPROVER rows and the WO
   ids of the content. The content is read while the units are still legacy, so it keeps the WOs of items in Trash
   (E5).
6. Lock the PO side as the revise does (`reviseUnit`, `recommendation.service.ts:599-639`): the linked lines
   (`findLinkedLines`), the supplier rows and then the PO rows `FOR SHARE` (`lockLinkedPurchaseOrders`,
   `recommendation.revise.shared.ts:35-44`), then the WO rows `FOR UPDATE` (`lockWorkOrderRows`,
   `recommendation.bulk.shared.ts:76-81`).
7. End the active sign-off rows of step 5: `ended_at = NOW()`, `ended_by = <actor>`, `end_reason = 'LEGACY_MOVED'`,
   `WHERE id = ANY(…) AND ended_at IS NULL`. The updated count must equal the id count, else stop.
8. Reset the APPROVED WOs of the units: status `DRAFT`, approval columns and the rate snapshot to null, `version + 1`,
   one `RESET` change row per changed WO with the unit identity of its unit (`resetApprovedWorkOrders`,
   `recommendation.revise.shared.ts:71-102`). A DRAFT WO gets no row. Allocations are not touched (README BR11).
   The helper takes one unit today; the plan gives it a form for many units, and the revise calls it with one.
9. Insert one `LEGACY_MOVED` event per unit (`createMany`): the unit shape, `actor_email = <actor>`. The partial
   unique indexes of data.md R3 refuse a second event.
10. `UPDATE recommendation_legacy_units SET moved_at = NOW() WHERE id = ANY(…) AND moved_at IS NULL`. The count must
    equal the unit count, else stop.
11. Read the states again. Each moved unit must be flow `RECOMMENDATION`, stage `DRAFT`, and hold no active sign-off.
    Else stop.
12. Without `--apply`: roll back and print the report (`DRY_RUN`). With it: commit and print the report (`MOVED`).

### Lock order

The order extends the global order of [recommendation flow.md](../recommendation-approval/flow.md) → Lock order.

| # | Lock | Mode | Taken by |
|---|---|---|---|
| 0 | `recommendation_release_settings` row `id = 1` | `FOR UPDATE` | this step and the backfill only. No API path locks it: the 503 guard reads it without a lock (`recommendation-gate.shared.ts:65-68`) |
| 2 | unit advisory locks | `EXCLUSIVE`, ascending key | as every signed action |
| 3 | supplier rows of the linked POs | `FOR SHARE`, ascending id | as the revise |
| 4 | PO rows of the linked POs | `FOR SHARE`, ascending id | as the revise |
| 7 | WO rows of the units | `FOR UPDATE`, ascending id | as the revise |

Lock 1 (`SUPPLIER_CATEGORY`) is not taken: the move creates no PO line, as the revise (`recommendation.service.ts:610`).
No API path waits on lock 0 while it holds a later lock, so the order has no cycle. The runbook stops the API anyway.

### Idempotency

- The row lock of step 1 lets one run act at a time (AB5).
- Step 2 reads only `moved_at IS NULL`, and step 4 drops finished units, so a second run finds nothing and changes no
  row (AC18).
- Every write carries its own guard: `ended_at IS NULL`, `status = 'APPROVED'`, `moved_at IS NULL`, and the event
  unique indexes. A guard that matches fewer rows than expected stops the run before the commit.
- The step works whether the cutover ran in an earlier release or in this window (AC19): it reads only the legacy
  rows and the release time, and the runbook orders it after the backfill.

## Known effects of the move

These follow from the existing rules. None changes a rule of this README.

| ID | Effect | Evidence | Handling |
|---|---|---|---|
| E1 | The first approve of a moved unit adjusts every Draft PO allocation of its WOs, also an allocation from the old "Tambah ke PO": a higher target raises the oldest draft line, a lower target cuts it. A WO with a draft allocation gets no new line. So README BR16 ("Draft POs … stay unchanged") holds at the release (AC22), but not after the approve | `readDraftAllocations` has no sign-off filter (`recommendation-approval.draft-adjust.shared.ts:55-60`); `planWorkOrderAdjustment` (`:166-189`); the classify step (`recommendation-approval.classify.shared.ts:312-345`) | README Clarifications Q1 (decided: accepted) |
| E2 | A legacy Draft PO is not blocked by "Menunggu revisi PPIC" while its WOs sit in a moved DRAFT unit | the blocker reads only allocations with `recommendation_sign_off_id` (`po.service.ts:1906-1914`); the old "Tambah ke PO" never sets it (`purchase-order-lines.shared.ts:114-115`) | none |
| E3 | A moved unit in a finalized RM period cannot be approved, and its WO quantity cannot change, until Admin Forecast unfinalizes the period. The move itself writes, as the revise does | approve skip `RM_PERIOD_FINALIZED` (`recommendation-approval.classify.shared.ts:292`), blocker (`recommendation.blockers.shared.ts:71`), WO write guard (`assertWorkOrderPeriodOpen`, `rm-work-order.shared.ts:173-177`) | the report counts these units; release step 11 (README Clarifications Q2) |
| E4 | The fingerprint of a moved unit gains the Priority field; every WO starts as `NON_PRIORITY` | `sign-off-content.shared.ts:18-30`; `schema.prisma:1174` | PPIC sets the Priority before the submit (recommendation BR3) |
| E5 | A Prodev or Discontinue WO of an item in Trash leaves the unit content after the move (new-flow Trash filter). The move still resets it, because step 5 reads the legacy content | `sign-off-content.shared.ts:124-128` | the WO stays DRAFT with its allocations, in no unit |
| E6 | A moved Prodev unit of a Projection that is not `OPEN` does not show on the Sheet | `recommendation.read.shared.ts:228-237` | the report counts these units; the release owner reviews them in the rehearsal |
| E7 | A moved WO with an allocation from before the release still counts as a legacy WO of wo-signature BR30 | `findLegacyWorkOrderIds` (`recommendation-stage.shared.ts:345-355`) is time-based | no write effect: the allocation gate refuses a new or raised allocation of a new-flow unit first (`po.service.ts:2287-2299`) |

## Take-down impact map

"Remove" means the plan deletes the code and its tests. "Keep" means another live feature uses it. Each remove row
assumes the importer list below; the plan confirms it with `codegraph explore` before the delete (Coding guideline 6).

### API (`apps/api/src/modules/application/`)

| Item | Decision | Reason |
|---|---|---|
| `purchase/po/candidates/` (route, controller, service, `*.shared.ts`, schema re-export) and its mount in `po.route.ts` | remove | every route is in [api.md → Removed endpoints](api.md#removed-endpoints) |
| `purchase/po/suppliers/` (`suppliers.service.ts`, `suppliers.schema.ts`) | remove | its only importer is `candidates.service.ts:42-43` |
| `workOrderSourceOf` (`purchase/internal/prodev-projection.shared.ts:34-…`) | remove | only `candidates.service.ts:511` calls it. `loadProdevProjectionLabels` stays (`po.service.ts:173,1931`, `approval-progress.shared.ts:59`, `deleted-draft.service.ts:174`) |
| The "Tambah ke PO" path in `po.service.ts` (`CandidateDraftHooks`, `:2306-2309`, and its callers) | remove | only the candidates add-to-draft used it |
| `candidate-approve`, `candidate-correction` in `PurchaseOrderAction` and the category key map (`purchase/internal/purchase-order.shared.ts:25,110-132`) | remove | the keys leave the registry |
| Forecast RM approve and correction (`rm-forecast.route.ts:109-134`, their handlers, `rm-forecast.service.ts:436-529`) | remove | legacy only (`assertLegacyUnitsOpenAfterLock` at `:492,510,525`) |
| Maker and approver sign and revoke (`signOff` and `revokeSignOff`, `forecast/internal/sign-off/sign-off.shared.ts:130-211`; `sign-off.approver.shared.ts`) and the POST routes of the three sign-off route files | remove | legacy only (`assertLegacyUnitsOpen` at `sign-off.shared.ts:141,201`, `sign-off.approver.shared.ts:69,125`) |
| `assertLegacyUnitsOpenAfterLock` (`recommendation-gate.shared.ts:144-155`) | remove | its callers are the removed rm-forecast and candidates services |
| The other exports of `sign-off.shared.ts` (`findActiveSignature`, `resolveAccountName`, `findApproverSnapshot`, `viewSignOff`) | keep | `recommendation.service.ts:15`, `rm-work-order.shared.ts:8`, `recommendation-approval.service.ts:17`, the GET views |
| The GET sign-off view routes and services | keep | the finished legacy display reads them ([api.md](api.md#removed-endpoints) → Kept) |
| `resolveUnitFlows` | keep | `recommendation.read.shared.ts:309` (`legacy_finished`), `recommendation-group-move.shared.ts:204`, `po.service.ts:2294` |
| `assertLegacyUnitsOpen` in the allocation gate (`po.service.ts:2287-2299`) | keep | it is how a draft refuses an allocation of a new-flow WO (recommendation BR28) |
| `findLegacyWorkOrderIds` | keep | `recommendation-gate.shared.ts:125`, `po.service.ts:2301` (E7) |
| `findLegacyUnitKeys` | change | reads `moved_at IS NULL` ([data.md](data.md#readers-of-moved_at)) |
| `resetApprovedWorkOrders` | change | a form for many units (step 8) |
| `round2` | move to `src/lib/` | the estimate needs it and `forecast/` may not import `purchase/` ([api.md](api.md#money-rules)) |

### Contract (`packages/shared/src/`)

| Item | Decision | Reason |
|---|---|---|
| Six keys in `rbac/permissions.ts:164-165,176-177,191-192`, `permission-levels.ts:162-163,174-175,189-190`, `permission-dependencies.ts:136-137,148-149,163-164`, `permissions.test.ts:73-74` | remove | README BR15 |
| `forecastRm.purchaseEstimateRead` in the same three files | add | [api.md → Keys](api.md#keys) |
| Estimate query and response schemas in `forecast/recommendation/recommendation.schema.ts` | add | [api.md](api.md#response) |
| `LEGACY_MOVED` in three enum lists | add | [data.md → Enums](data.md#enums) |
| `purchase/po/candidates/candidates.schema.ts` | remove each export whose last importer goes. Today's importers: `rm-forecast.*` (removed), `suppliers.schema.ts` (removed), `prodev-projection.shared.ts:2` (removed with `workOrderSourceOf`), web `rm.service.ts:45-59`, `use.recommendation-work-order.ts:12-19`, `recommendation-correction-form.schema.ts:2-6`, `recommendation-work-order-panel.tsx:18` (removed with the legacy WO actions). Survivors: none. The live reads carry their own correction shapes (`packages/shared/src/forecast/rm/rm-forecast.schema.ts:180`, `forecast/rm/work-order.schema.ts:82`) and import nothing from this file. The file and the arch test `purchase-po-contract-boundary.test.ts:4-7` go when no export survives | README BR14 |

### Web (`apps/web/src/`)

| Item | Decision | Reason |
|---|---|---|
| Routes `app/(application)/purchase/candidates/` (index and three redirects) | remove | README BR14, AC20 |
| `features/purchase/po/candidates/` (27 files) | remove | the page and its actions go |
| `candidatesKeys` invalidations in 13 files (`use.recommendation.ts:236`, `recommendation.queries.ts:105`, `use.recommendation-work-order.ts:31,90`, `use.planning.ts:22`, `use.sign-off.ts:42,49`, `use.rm.ts:510`, `use.discontinue-material.ts:67`, `auth.cross-tab.ts:45`, `use.po.ts:55,633,680`, `use.po-bulk-submit.ts:38`, `use.po-command.ts:74`, `revision/use.revision.ts:70`, `use.incoming.ts:36`) | remove | no query lives under these keys after the page goes; each call only invalidated the old page |
| `use.recommendation-bulk.ts`, `BulkApproveDialog` in `forecast/rm/components/index.tsx:52,247` and `forecast-rm-tmp-list.tsx:46,259`, the type import in `recommendation-state.ts:3,54` | remove | they call `approve-bulk` and open only for an unfinished legacy unit (`unit-stage.ts:38-39`) |
| Single WO approve and correction in `forecast/rm` (`rm.service.ts:196,205,214`, `use.recommendation-work-order.ts:95-123`, `recommendation-work-order-panel.tsx:133,149`, `recommendation-columns.tsx:116-118`) | remove | legacy only (`index.tsx:117,187,380`) |
| `approverSignKeys` and `isLegacyApprovalOpen` (`components/signature/unit-stage.ts:38-39,72-83`); the sign, revoke, and approver controls of `rm-sign-off.tsx`, `material-sign-off.tsx`, `prodev/components/recommendation/recommendation-sign-off.tsx` | remove the actions; keep the read-only view | the panel renders them only for `flow = LEGACY` (`recommendation-unit-panel.tsx:265-278`) |
| `po-permissions.ts:5,21-22,36-37,51-52` candidate keys | remove | registry removal |
| Sidebar "Kandidat WO Lama" and `LEGACY_CANDIDATE_KEYS` (`sidebar.config.ts:49,375-381`) | remove | README BR14 |
| `recommendation.errors.ts:108` ("Selesaikan di halaman Kandidat WO") | change the text to "Unit ini memakai alur lama dan sudah selesai. Unit hanya dapat dibaca." | the page goes; the text names the finished legacy state instead (BR12) |
| `features/forecast/recommendation/purchase-estimate/`, route `forecast/purchase-estimate.tsx`, sidebar item, scope entry, history label `LEGACY_MOVED` | add | [ui.md](ui.md) |
| Tab "Total Pembelian" (`recommendation-purchase-totals-tab.tsx`) | keep unchanged | README non-goal |

### Other records

| Item | Decision |
|---|---|
| Postman: 12 candidate items | remove; add the estimate item in folder Forecast → Recommendation |
| Tests: `apps/api/src/test/purchase/po/candidates/` (15 files), `apps/web/src/test/purchase/po/candidates/` (13 files) | remove; update the other test files that import the removed code |
| Old migration test `candidate-approval-permissions.test.ts` | keep: it tests the old migration `20261010130000_candidate_approval_permissions` on its own. The plan confirms that the test does not read the registry |
| Neighbor docs: recommendation-approval README BR20, BR21, BR27 and api.md → Keys (the "six keys stay" note), data.md release runbook (new step); draft-po-management BR16, BR17, AC19, api.md consumers row; `docs/product-context.md` terms "Estimasi Pembelian", "Alur lama" | update in the docs task of the plan |

## Cross-module reads

The estimate reads tables of other modules with Prisma inside the forecast service. It imports no code of another
module (A02).

| Table | Owner | Read | Precedent in `forecast/` |
|---|---|---|---|
| `item_suppliers`, `suppliers` | item and supplier master | preferred row, price, currency, minimum order, supplier name | `discontinue.read.shared.ts:167-170` |
| `exchange_rate_history` | master exchange rate | snapshot by id, latest master row | `rm-work-order.shared.ts:234-239`, `discontinue.read.shared.ts:172-176` |
| `po_work_order_allocations` | purchase | Σ (allocated − cancelled) per WO | `recommendation.purchase-totals.shared.ts:44-51` |
| `items`, `units` | item | SKU, name, unit name | `recommendation.purchase-totals.shared.ts:49-50` |

No job, queue, or notification is part of this job.
