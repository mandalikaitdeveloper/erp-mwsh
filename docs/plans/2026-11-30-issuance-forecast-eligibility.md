# Diagnosis: issuance eligibility and forecast source when FG Forecast is inactive

Date: 2026-11-30 · Branch: `bugfix/issuance-forecast-eligibility` · Job: bugfix · Tier: Full (escalated, see "Tier")
Status: DRAFT diagnosis. No plan is approved. No application code is changed.

## Capture

- Symptom: the RM master has 81 items; RM Issuance shows 42. 32 imported packaging RM with
  `is_others = false` are hidden. They hold 559 issuance entries on channel "any" (2025-01 .. 2026-10).
- Requested rule (user, 2026-11-30): when `fg_forecast_active !== true`, every otherwise eligible FG
  and RM appears and accepts issuance input. `is_others` does not restrict issuance eligibility in
  this mode. Permissions, deleted-item rules, FG status rules, closed periods, and row locks stay.
- Local data does not reproduce the counts: database `flamboyan` has 451 live RM, 0 Others RM,
  0 RM issuance rows, and no channel with code `any`. The 81/42/32/559 numbers come from another
  deployment.

## Root causes

1. Visibility and input (RM). `inventory/issuance/rm/issuance.service.ts:109`
   `ELIGIBLE_WHERE = rm.deleted_at IS NULL AND rm.is_others = TRUE` gates list (`:181`) and rekap
   (`:221`). The save rejects `is_others = false` at `:264` and `:306` (`RM_NOT_FORECASTABLE`).
   The CSV preview (`rm/import/import.service.ts:61`) and the worker
   (`rm/import/queue/issuance-import.worker.ts:41`) apply the same filter. The web picker sends
   `is_others: true` (`apps/web/src/features/inventory/issuance/rm/components/form/bulk-save-dialog.tsx:142`,
   `lock-dialog.tsx:88` → `rm-picker.tsx:72-77`). No path reads `fg_forecast_active`.
   Origin: commit `d707eb511` (2026-08-07) re-pointed the old `is_can_forecast` gate to `is_others`.
   Exports and reports reuse `readList`/`readRekap`, so they inherit the gate.
2. Calculation (RM). The RM run picks the history source by `is_others`, not by the setting:
   `rm/internal/rm-forecast.run.shared.ts:576-583`. Regular RM read FG issuance exploded through the
   BOM (`rm-forecast.bom.shared.ts`). Others RM read direct RM issuance
   (`rm-forecast.issuance.shared.ts`). The list and detail reads use the same split
   (`rm-forecast.read.shared.ts:257-268`, `:528`, `:747`), and so do the safety average
   (`fetchRmAvgSales`, `:281`) and the default order (`rm-planning.scope.shared.ts:145-171`).
   Result: even when the 32 RM become visible, their 559 direct entries never reach the forecast.
3. Aggregate channel. No forecast, BOM, or safety query filters on channel. All channels are summed
   per item and month. The seeded `ALL` ("Semua Channel") channel overlaps the per-channel rows; only
   seed comments guard against it (`prisma/seed.ts:497-499`, `seed-data/extract-production.ts:342`).
   FG single-channel import defaults to `ALL` (`inventory/issuance/fg/import/import.service.ts:159`).

## Behavior matrix: current

| Path | FG Forecast active | FG Forecast inactive |
|---|---|---|
| FG Issuance list/rekap/export/report | FG with issuance in range, not deleted, not PENDING; `is_others` ignored | same |
| FG Issuance save/import/lock | not deleted, not PENDING, open period, row lock; `is_others` ignored | same |
| FG picker (web) | every non-deleted FG, PENDING included (save then rejects PENDING) | same |
| RM Issuance list/rekap/export/report/save/import | Others RM only | Others RM only (defect) |
| RM Issuance lock | any non-deleted RM | same |
| FG run | regular ACTIVE/FAVOURITE FG, FG issuance all channels, 14 months, MAE | runs too (backend not blocked; web hides the button), MODEL forced, MAPE |
| Others FG | manual, no engine | same |
| RM run, regular RM | history = BOM(FG issuance); screen uses `FG_BOM` from FG forecast | history = BOM(FG issuance); screen uses `RM_ENGINE`; SS 0 |
| RM run, Others RM | history = direct RM issuance | same |
| Settings save | writes row + history; no cache delete, no recalculation | same |

## Approved rule that conflicts

`docs/modules/forecast/method-scope/README.md:141` (user, 2026-11-17): "FG inactive → FG gives only
sales. The sales go to RM through the BOM, and the RM run makes the forecast." The 2026-11-30
request asks for direct issuance as the source. The user must choose (Open decisions D1).

## Calculation example (probe, synthetic data)

Run start 2026-11, anchor 2026-10, history 2025-09 .. 2026-10, FG Forecast inactive (MAPE, SS 0).
Direct RM issuance of `BOX-50ML`: 0,0,0,0,900,950,1000,980,1020,1100,1050,1080,1120,1150.
BOM-derived usage (one FG, 1 box per unit): 500 .. 720.

| Source | M1 2026-11 | M2 | M3 | M4 | Model |
|---|---|---|---|---|---|
| Current: BOM only | 745 | 762 | 779 | 796 | EXPONENTIAL_SMOOTHING |
| Direct RM issuance only | 1,173 | 1,198 | 1,223 | 1,248 | LINEAR_REGRESSION |
| Both summed (double count) | 1,901 | 1,959 | 2,017 | 2,075 | THETA |
| No history | skipped `NO_ANCHOR_ISSUANCE` | | | | |

Probe: `prepareRmRunCandidates` with the series above. Replace with one real item before the plan.

## Decisions (user, 2026-11-30, question rounds 1–3)

- D1 (inactive): RM usage per month = direct RM issuance + FG issuance exploded through the BOM,
  always summed, for every RM. Example: BOM 700 + RM 300 = 1,000. Reason: RM can also leave the
  warehouse outside a recipe. The usage history shows one column per month; a hover shows the
  RM part and the BOM part. This replaces method-scope Q "FG inactive" (2026-11-17).
- D2: No hard-coded channel. `ALL` is a normal channel. Forecast history sums every channel of the
  month. Issuance stays M-1 only: save, lock, and import for the current month and later stay
  rejected (already enforced: `issuance-period.shared.ts:8`, web `max={latestClosedPeriod()}`).
- D3: `is_others` has no effect on issuance. FG Forecast inactive: RM Issuance lists and accepts
  every non-deleted RM. FG Forecast active: hide the RM Issuance menu and features.
- D3b (backend, active): reject RM Issuance writes (save, lock, import) with 409
  `RM_ISSUANCE_DISABLED`; reads (list, rekap, export, report) stay allowed.
- D3c (active): every RM plans through FG and the BOM. RM issuance is not read. RM Others have no
  function in active mode (no RM Others forecast from RM issuance). This changes the current
  active behavior (`rm-forecast.read.shared.ts:660` reads RM issuance for Others).
- D4: The user runs the production RM recalculation. The branch adds a Rollout note: back up
  `rm_forecasts` and `rm_safety_stocks` for the run months, then run RM for the open period only.
  No code triggers a run.
- D5: Fix the FG picker on this branch: exclude PENDING, as the save does.
- Roster: run shape Pipeline (orchestrator); code reviewer codex gpt-6-luna medium; finish push +
  draft PR to `main` (not `staging`).

## Tier

Escalates from Bug to Full: backend issuance and forecast modules, a frontend track (picker),
cross-module behavior, and a business-rule decision (flow §2). No migration is expected.

## Production recalculation (proposal, not authorized)

Settings save never recalculates. After deploy, the stored RM forecasts of the affected RM keep the
old BOM-based values until an RM run. The run never overwrites FINALIZED rows
(`rm-forecast.run.shared.ts:492`). Before any run: back up `rm_forecasts` and `rm_safety_stocks`
for the run months, then run a targeted or global RM run for the open period only.
