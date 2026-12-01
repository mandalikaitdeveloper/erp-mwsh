# Forecast Model Switch Margin

Status: implemented on the feature branch `feature/forecast-model-switch-margin` ([plan](../../../plans/2026-11-30-forecast-model-switch-margin.md)). Docs: [UI](ui.md), [API](api.md), [data](data.md), [flow](flow.md)
Owner modules: backend `apps/api/src/modules/application/forecast/rm/` and `apps/api/src/lib/planning/forecast.engine.ts`, contract `packages/shared/src/forecast/`, frontend `apps/web/src/features/forecast/`
Base path: `/api/app/forecast`
Plans: [2026-11-30-forecast-model-switch-margin](../../../plans/2026-11-30-forecast-model-switch-margin.md)

## Purpose

The Forecast RM run with model Auto picks a new model every month, also when the gain is
small. Planners then plan bibit purchases from forecasts that came from different models month
after month. This change keeps the model of the previous period unless another model is
clearly more accurate, or the previous model has become inaccurate. It stores the model
decision per RM and period, so a planner can see when and why the model changed.

## Problem and impact

- Problem: Auto takes the model with the lowest backtest MAPE on every run. A small MAPE
  difference is enough to change the model. Source: user, sheet RINGKASAN MAPE of the workbook
  "FORECAST ENGINE FLAM BIBIT", data June–October 2026. Of 4 change chances, tier B bibit
  changed 2.1 times on average and tier C bibit 2.75 times. Be Marvelous, Rose Gold, Sweet
  Heart, and Sweet Passion changed every month.
- Who has it: PPIC planners who read Forecast RM and the Recommendation, and the Forecast
  admin who sets Forecast Settings (`forecast:settings`).
- Outcome: With FG Forecast inactive, Auto in the Forecast RM run keeps the previous model
  unless the best model is more than the margin (default 2 percentage points of MAPE) more
  accurate, or the previous model's MAPE is above the threshold.
- Success signal: Over the same data, the number of model changes per RM falls. Each change
  has a recorded reason (threshold, margin, new RM, or no previous MAPE).
- Non-goals: tiers A/B/C and a threshold per tier (Fitur 3), WMAPE (Fitur 3), the event log
  (Fitur 2), the Lebaran calendar (Fitur 4), data cleanup of zero months and negative
  forecasts (Fitur 5), the candidate model set of the sheet (Naive, Seasonal Naive). The
  Forecast FG run, the Prodev run, and the Forecast RM run with FG Forecast active keep their
  current behavior.
- Affected: Forecast RM run (`rm-forecast.run.shared.ts`), the forecast engine
  (`forecast.engine.ts`), Forecast Settings (backend, contract, screen), Forecast RM list
  (stored `model_used` and `mape`), the Recommendation in `RM_ENGINE` mode, and a new model
  history per RM and period.

The run scores eligible regular RM. With FG Forecast inactive, monthly usage includes direct RM issuance and FG issuance through the BOM.
Others RM use manual forecasts. Their existing model history remains readable. [Issuance mode BR8 and BR15](../issuance-mode/README.md#business-rules)

## Codebase findings

Discovery used commit `248b98294` before the issuance mode change.

- Exists. Auto scores every candidate model with a rolling one-step backtest over all months
  from the first month with sales, up to 14 months. It computes MAE and MAPE per candidate and
  leaves months with actual 0 out of MAPE (`apps/api/src/lib/planning/forecast.engine.ts:271-292`,
  `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.run.shared.ts:48`).
- Exists. The selection metric is MAPE when FG Forecast is inactive and MAE when it is active
  (`rm-forecast.run.shared.ts:667`). The FG run (`forecast.run.shared.ts:1074`) and the Prodev
  run (`apps/api/src/modules/application/prodev/forecast/forecast.service.ts:80`) use the same
  rule.
- Exists. FG Forecast inactive always means method Model: Percentage needs FG Forecast active
  (`packages/shared/src/forecast/settings/settings.schema.ts:35`).
- Exists. While FG Forecast is active, the Recommendation plans every non-Others RM from
  FG Forecast × BOM (`FG_BOM`). It uses the stored RM run forecast (`RM_ENGINE`) only for
  Others RM and while FG Forecast is inactive
  (`apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:660`).
  A margin on the RM run with FG Forecast active would change no purchase need of a bibit.
  Exception: an RM of a valid anchor group uses `FG_BOM` in both modes (`:658-660`), so its
  RM run decision changes no Recommendation need either.
- Exists. The RM run reads the RM history from FG sales × BOM for non-Others RM and from direct
  issuance for Others RM (`rm-forecast.run.shared.ts:580-581`).
- Affected. `auto_mape_threshold` has no effect on the pick. The engine drops candidates above
  the threshold and then takes the lowest MAPE (`forecast.engine.ts:358-366`); the lowest MAPE
  always passes that filter when any candidate passes. The Settings screen describes it as
  "Memprioritaskan model di bawah ambang"
  (`apps/web/src/features/forecast/settings/components/engine-settings-section.tsx:298-330`).
  The contract accepts it only while FG Forecast is inactive (`settings.schema.ts:28`).
- Not found. No stored decision record. A run upserts `rm_forecasts` per RM and month; a rerun
  overwrites months M to M+h. The row of month M−1 is not a reliable previous model: a run with
  a short horizon or a skipped RM leaves no M−1 row, and Reset Forecast deletes the rows of a
  period (`apps/api/src/modules/application/forecast/rm/internal/rm-forecast.reset.shared.ts:125-137`).
- Exists. The run upsert skips `FINALIZED` rows and returns only the rows it wrote
  (`rm-forecast.run.shared.ts:492-498`).
- Exists. Every RM run, global or targeted, is queued and runs in the worker; the API returns
  202. Only the global run takes the Redis lock (`apps/api/src/modules/application/forecast/rm/run/run.service.ts:60-95`,
  `run/queue/run.queue.ts`).
- Affected. The Settings form builds its PUT body from an explicit field list
  (`apps/web/src/features/forecast/settings/components/global-settings-panel.tsx:32-43`), so an
  old client omits a new field. The settings history diff lists its fields explicitly
  (`apps/web/src/features/forecast/settings/components/history-snapshot-diff.tsx:49-62`).
- Not found. No tier A/B/C on RM (no field in `apps/api/prisma/schema.prisma`).
- Exists. Settings changes are audited in `forecast_config_histories` (entity `SETTINGS`).
- Source (user workbook, sheet `3. FORECAST ENGINE`, read 2026-11-30):
  - Columns E–I average the backtest APE of each method over the last 6 months of data only
    (`AVERAGEIFS(..., PERIODE KE-, ">"&(MaxT-6))`). Each backtest forecast uses all earlier
    months (`2. DATA TRANSAKSI` columns G–K). An actual of 0 gives no APE (`IFERROR`).
  - Column L keeps the method of the last month (`AG`, from `LOG MAPE` of the latest slot)
    when `MAPE lama <= MAPE terbaik + F14`; otherwise it takes the lowest MAPE. A previous
    method without a MAPE scores 999 (`AH`), so it is replaced. `F14 = 0` turns the rule off.
  - `RINGKASAN MAPE!F14` = 0.02 (MAPE as a fraction, so 2 percentage points).
  - The sheet has no MAPE threshold guard. The guard comes from the user's flowchart.
  - The sheet candidates are Linear, MA3, WMA, Naive, Seasonal Naive, and Holt-Winters. ERP
    has SMA, MA3, WMA, SES, Holt-Winters, LR, ETS, and Theta. ERP decisions will not match
    the sheet one to one.
- Practice: SAP APO runs the automatic model selection only when the current model gives a bad
  result, and can block another model change for stability after a recent change.
  [SAP Help, automatic model selection](https://help.sap.com/saphelp_SCM700_ehp01/helpdata/en/a1/2dc95360267614e10000000a174cb4/content.htm) (checked 2026-11-30).
- Practice: An incumbent model is replaced only when a trigger fires, for example a MAPE rise
  of 10 percentage points. [US 11250449, self-adaptive forecasting](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/11250449) (patent, not peer reviewed).
- Practice: Model switching with hysteresis uses a minimum improvement threshold, a standard
  safeguard from control systems. [MLDAS, arXiv 2604.14957](https://arxiv.org/pdf/2604.14957).
- Practice: No source gives a standard margin value. The default 2 comes from the user's sheet.
- Recommendation. Add the 6-month window, the previous-model check, the margin, and the
  threshold guard to the Auto pick of the RM run while FG Forecast is inactive. Store one
  decision per RM and run period, and show it in a dialog per RM on Forecast RM.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Forecast admin | Change the margin and the threshold | `forecast:settings` (existing) | all | implemented |
| Planner | Run Forecast RM | `forecast:rm:run` (existing) | all | implemented |
| Planner | Read the model history of an RM | `forecast:rm:read` (existing) | all | implemented |

## Scope

In scope:
- The Auto pick of the Forecast RM run while FG Forecast is inactive.
- The margin setting, and the existing threshold as a guard, in Forecast Settings.
- The model history per RM and run period, and a dialog on Forecast RM to read it.

Out of scope:
- Tier A/B/C and a threshold per tier: Fitur 3. The user chose one global threshold first.
- Forecast FG run, Prodev run, and the RM run while FG Forecast is active: user, 2026-11-30.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | The rules BR2–BR9 and BR13 apply only to the Forecast RM run while FG Forecast is inactive (the RM mode). BR4–BR7 and BR12 apply only when the run model is Auto. | User, 2026-11-30 (Q mode RM) | service | implemented |
| BR2 | In the RM mode, the run scores each candidate model (Auto) or the chosen model (manual) by its backtest MAPE over the last 6 one-step points before the run period. Each point is a one-step forecast from all earlier months of the 14-month history, from the RM's first month with usage. That first month gets no point, a month with actual 0 has no APE, and an RM with fewer than 7 months has fewer points. | Sheet `3. FORECAST ENGINE!E3:I3`; user Q window; user Q warm-up (ERP way), 2026-11-30 | engine | implemented |
| BR3 | The previous model of an RM for run period M is the chosen model of its latest decision (BR9) with a period before M, Auto or manual. Without such a decision, it is `rm_forecasts.model_used` of month M−1 when that row was last written before the release time of this change and holds a concrete model. Runs while FG Forecast is active do not count. The first run of M freezes the previous model; every rerun of M compares against it. | User Q source, Q manual model; design review r1 Q source and Q rerun; design review r2 F1 | service | implemented |
| BR4 | An RM without a previous model gets the model with the lowest MAPE. A previous model without a MAPE now counts as no previous model. | User flowchart ("produk baru"); sheet `AH3` (999) | engine | implemented |
| BR5 | When the previous model's MAPE is above the threshold, Auto changes to the lowest-MAPE model without the margin check. An empty threshold turns the guard off. | User flowchart; user Q threshold | engine | implemented |
| BR6 | Otherwise, when the previous model's MAPE minus the lowest MAPE is more than the margin, Auto changes to the lowest-MAPE model. | Sheet `3. FORECAST ENGINE!L3`; user Q boundary | engine | implemented |
| BR7 | Otherwise, Auto keeps the previous model and saves its forecast and MAPE. | User; sheet `L3` | engine | implemented |
| BR8 | Forecast Settings holds the margin in percentage points, default 2. The value 0 turns the rule off: Auto takes the lowest MAPE as today, ties in candidate order, and BR4–BR7 do not apply. BR3 still finds and freezes the previous model for the decision. A settings save without the margin keeps the stored margin. | User; sheet `F14`; design review r1 F3, F5 | contract, service, DB | implemented |
| BR9 | Each run in the RM mode stores one decision per RM and run period: the frozen previous model, its MAPE now (Auto only), the lowest-MAPE model and its MAPE (Auto only), the chosen model and its MAPE, the reason, and the margin and threshold used. The run stores it only when it writes the RM's forecast of month M; a `FINALIZED` month M keeps its forecast and its decision. A rerun of M replaces the values and keeps the frozen previous model. | User ("riwayat model per produk per bulan"); design review r1 F1, F2 | service, DB | implemented |
| BR10 | A planner with `forecast:rm:read` opens the model history of one RM in a dialog from its Forecast RM row, newest period first. | User Q history | screen, route | implemented |
| BR11 | The Forecast FG run, the Prodev run, and the RM run while FG Forecast is active keep their current model pick and window, and store no decision. | User Q mode RM; scope | engine | implemented |
| BR12 | When no candidate has a MAPE, Auto keeps the current fallback pick by the count of months with usage, and records the reason "no MAPE". | Current behavior, `forecast.engine.ts:320-327` and `:353` | engine | implemented |
| BR13 | Auto compares MAPE values rounded to 2 decimals, the precision of the margin. The decision stores and the dialog shows those rounded values. | Design review r1 F6 | engine | implemented |

## Acceptance criteria

FG Forecast inactive, model Auto, margin 2, and threshold empty, unless a row says otherwise.
MAPE values are percentages of the BR2 window, rounded to 2 decimals (BR13). Candidate order:
SMA, MA3, WMA, SES, Holt-Winters, LR, ETS, Theta (`forecast.engine.ts:238-247`).

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR6 | Given RM X used THETA last period, THETA MAPE now 18.50, best ETS 16.00, when Auto runs, then ETS is chosen with reason margin (2.50 > 2) | `/forecast/rm` | `forecast.engine.test.ts`, golden `model-switch-margin` (G-cases), `rm-forecast.run.shared.test.ts` |
| AC2 | BR7 | Given THETA MAPE now 17.20 and best ETS 16.00, when Auto runs, then THETA stays (1.20 ≤ 2) and the stored MAPE is 17.20 | `/forecast/rm` | `forecast.engine.test.ts`, golden `model-switch-margin` (G-cases), `rm-forecast.run.shared.test.ts` |
| AC3 | BR6, BR7 | Given THETA MAPE now 18.00 and best ETS 16.00, when Auto runs, then THETA stays (2.00 is not more than 2) | `/forecast/rm` | `forecast.engine.test.ts`, golden `model-switch-margin` (G-cases) (G3) |
| AC4 | BR5 | Given threshold 15, THETA MAPE now 15.80, best ETS 15.00, when Auto runs, then ETS is chosen with reason threshold (15.80 > 15; the margin is not checked) | `/forecast/rm` | `forecast.engine.test.ts`, golden `model-switch-margin` (G-cases) (G4) |
| AC5 | BR5, BR7 | Given threshold 15, THETA MAPE now 15.00, best ETS 14.00, when Auto runs, then THETA stays (15.00 is not above 15; 1.00 ≤ 2) | `/forecast/rm` | `forecast.engine.test.ts`, golden `model-switch-margin` (G-cases) (G5) |
| AC6 | BR4 | Given RM Y has no decision and no `rm_forecasts` row of month M−1, when Auto runs, then the lowest-MAPE model is chosen with reason new RM | `/forecast/rm` | `forecast.engine.test.ts`, golden `model-switch-margin` (G-cases), `rm-forecast.run.shared.test.ts` |
| AC7 | BR12 | Given RM W has usage only in the month before the run period, when Auto runs, then no candidate has a MAPE, LINEAR_REGRESSION is chosen (current fallback for 0–2 months with usage), and the reason is no MAPE | `/forecast/rm` | `forecast.engine.test.ts`, golden `model-switch-margin` (G-cases) (G7) |
| AC8 | BR8 | Given margin 0, THETA last period with MAPE 10.00, and SMA also 10.00, when Auto runs, then SMA is chosen (first in candidate order) with reason margin off | `/forecast/rm` | `forecast.engine.test.ts`, golden `model-switch-margin` (G-cases) (G8) |
| AC9 | BR3 | Given October chose THETA, the first November run chose ETS (reason margin), and October then runs again and chooses SMA, when November runs again with THETA 17.00 and best ETS 16.00, then THETA is chosen (frozen previous THETA; 1.00 ≤ 2) | `/forecast/rm` | `rm-forecast.run.shared.test.ts` |
| AC10 | BR3, BR9 | Given October ran RM X with THETA chosen by hand, when November runs Auto with THETA 17.00 and best ETS 16.00, then THETA stays | `/forecast/rm` | `rm-forecast.run.shared.test.ts` |
| AC11 | BR2 | Given RM Z has 10 months of usage, a candidate has APE 50% at points 2–4 and 10% at points 5–10, when Auto runs, then that candidate's MAPE is 10.00 (points 5–10), not 23.33 (points 2–10: (3 × 50 + 6 × 10) ÷ 9) | `/forecast/rm` | `forecast.engine.test.ts`, golden `model-switch-margin` (G-cases) (G11) |
| AC12 | BR2 | Given one of the 5 points before the last point of the window has actual 0, when Auto runs, then each candidate's MAPE is the mean of the other 5 points | `/forecast/rm` | `forecast.engine.test.ts`, golden `model-switch-margin` (G-cases) (G12) |
| AC13 | BR1, BR11 | Given FG Forecast active, when the RM run uses Auto, then it picks the lowest MAE over the current window as today, and stores no decision | `/forecast/rm` | `rm-forecast.run.shared.test.ts` |
| AC14 | BR1, BR11 | Given FG Forecast inactive, when the FG run uses Auto with THETA last period at 17.20 and best ETS 16.00, then ETS is chosen (no margin) | `/forecast` | `forecast.engine.test.ts` (no options: current pick) |
| AC15 | BR8 | Given an admin with `forecast:settings`, when the margin is saved as −1, then the API returns 422 and the setting stays | `/forecast/settings` | `settings.routes.test.ts`, `global-settings-panel.test.tsx` |
| AC16 | BR9, BR10, BR13 | Given AC1 ran for November, when the planner opens the model history of RM X, then the first row shows November, THETA 18,50%, ETS 16,00%, chosen ETS, reason margin, margin 2, threshold "–" | `/forecast/rm` (dialog) | `rm-model-history.routes.test.ts`, `model-history-dialog.test.tsx` |
| AC17 | BR9 | Given AC1 ran for November, when November runs again and THETA stays (AC9), then the history of RM X has one November row, with chosen THETA | `/forecast/rm` (dialog) | `rm-forecast.run.shared.test.ts` |
| AC18 | BR3 | Given September recorded THETA for RM X and the October run skipped RM X, when November runs Auto with THETA 17.00 and best ETS 16.00, then THETA stays (previous from September) | `/forecast/rm` | `rm-forecast.run.shared.test.ts` |
| AC19 | BR3, BR9 | Given the first November run recorded previous THETA, when Forecast RM November is reset and run again with THETA 17.00 and best ETS 16.00, then THETA stays and the decision still shows previous THETA | `/forecast/rm` | `rm-forecast.run.shared.test.ts` |
| AC20 | BR3 | Given RM X has no decision and `rm_forecasts` of October has model THETA (a run before this change), when November runs Auto with THETA 17.00 and best ETS 16.00, then THETA stays | `/forecast/rm` | `rm-forecast.run.shared.test.ts` |
| AC21 | BR3, BR11 | Given September recorded THETA and October ran with FG Forecast active and picked SMA, when November runs with FG Forecast inactive, THETA 17.00 and best ETS 16.00, then THETA stays (the October run does not count) | `/forecast/rm` | `rm-forecast.run.shared.test.ts` |
| AC22 | BR9 | Given November of RM X is `FINALIZED` with THETA and its decision chose THETA, when November runs again and THETA is above the threshold, then the forecast and the decision of November still show THETA | `/forecast/rm` | `rm-forecast.run.shared.test.ts` |
| AC23 | BR2, BR9 | Given FG Forecast inactive, when November runs with THETA chosen by hand, then the November decision shows chosen THETA with its 6-point MAPE, reason manual, and no best model | `/forecast/rm` (dialog) | `rm-forecast.run.shared.test.ts`, `rm-model-history.routes.test.ts`, `model-history-dialog.test.tsx` |
| AC24 | BR13 | Given THETA MAPE 18.004 and best ETS 16.000, when Auto runs, then it compares 18.00 and 16.00, THETA stays (2.00 is not more than 2), and the dialog shows 18,00% and 16,00% | `/forecast/rm` (dialog) | `forecast.engine.test.ts`, golden `model-switch-margin` (G-cases) (G9), `model-history-dialog.test.tsx` |
| AC25 | BR8 | Given margin 7 is saved, when a client saves the settings without `auto_switch_margin`, then the margin stays 7 | `/forecast/settings` | `settings.routes.test.ts`, `settings.service.test.ts`, `global-settings-panel.test.tsx` |
| AC26 | BR8 | Given the margin changes from 2 to 3, when the admin opens the settings history, then the entry shows "Margin Ganti Model" 2 → 3; an entry from before this change shows "–" | `/forecast/settings` (Riwayat) | `settings.service.test.ts`, `history-snapshot-diff.test.tsx` |
| AC27 | BR2 | Given RM V has 4 months of usage, when Auto runs, then each candidate has 3 points (months 2–4); given 20 months of usage, the history is the last 14 months and 6 points are scored | `/forecast/rm` | `forecast.engine.test.ts`, golden `model-switch-margin` (G-cases) (G13) |
| AC28 | BR3 | Given the migration ran on 1 December at 10:00 UTC, RM X has no decision, and a run with FG Forecast active wrote its November row (THETA) on 1 December at 11:00 UTC, when December runs Auto in the RM mode, then RM X has no previous model and gets the lowest MAPE with reason new RM. Given instead that the November row was last written on 30 November, then THETA is the previous model | `/forecast/rm` | `rm-forecast.run.shared.test.ts` |
| AC29 | BR9 | Given September recorded THETA, when October runs with ETS chosen by hand, then the October decision shows previous THETA with MAPE "–", chosen ETS with its MAPE, and reason manual | `/forecast/rm` (dialog) | `rm-forecast.run.shared.test.ts`, `model-history-dialog.test.tsx` |

QA scope: report needed: black box AC1–AC29, white box BR1–BR13.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Settings without permission | A user without `forecast:settings` sends PUT `/forecast/settings` with a new margin | 403; the setting stays | S01 | `settings.routes.test.ts` | implemented |
| AB2 | Out-of-range margin | The client sends margin −1, above the maximum, or with more than 2 decimals | 422; the setting stays | S10 | `settings.routes.test.ts` | implemented |
| AB3 | History read without permission | A user without `forecast:rm:read` requests the model history of an RM | 403 | S01 | `rm-model-history.routes.test.ts` | implemented |
| AB4 | History of an unknown RM | A user requests the history of an RM slug that does not exist or is deleted | 404 `NOT_FOUND` | D11 | `rm-model-history.routes.test.ts` | implemented |
| AB5 | Parallel runs | A targeted run of RM X and a global run write period M at the same time, or a run of M−1 commits between the read and the write of a run of M | One decision row per RM and period; a run whose previous model changed after its read skips that RM and keeps its rows | D14 | `rm-forecast.run.shared.test.ts` | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | `rm_forecast_model_decisions` rows are deleted only by cascade with their RM. A soft-deleted RM keeps them, and its history read returns 404. Reset Forecast does not delete them | Run records and the BR3 source; `data.md` → Delete strategy |
| D14 | One decision per RM and period by `@@unique([rm_id, year, month])`. The chunk transaction locks the RM rows, reads the previous model again, and skips an RM whose previous model changed since the run read it (the existing concurrent-skip path). It then upserts the decisions | Parallel runs give one row and a consistent previous model (AB5); `flow.md` |
| H06 | `auto_switch_margin` is optional in the request without a default: absent keeps the stored value (BR8). The response field is optional in the contract lock and filled by the `be` track (L212). The history snapshot field is optional for old rows. `ResponseForecastSettingSchema` is not `.strict()` (`packages/shared/src/forecast/settings/settings.schema.ts:54`) | Old clients and old snapshots keep working (AC25, AC26); `api.md` |
| S01 | No new permission key: settings use `forecast:settings`, the history read uses `forecast:rm:read`, the run uses `forecast:rm:run` | Same owners as the neighbor endpoints (`rm-forecast.route.ts`, `/workorder/:rm_slug/history`) |
| S10 | The server computes every decision value; the run request does not change | No client input can pick or explain a model |
| D-2 | The previous model comes from the decisions table (BR3). `rm_forecasts.model_used` of month M−1 is only the fallback for a row whose `updated_at` is before `forecast_settings.model_decisions_since` (the release time that the migration sets). `generated_in` is a date and cannot separate runs before and after the migration on the release day; every forecast write sets `updated_at` (`rm-forecast.run.shared.ts:491`). A legacy row changed after the release no longer counts | A forecast row is not a run record: horizon, skip, and reset gaps (design review r1 F1). After the release, a row without a decision comes from a run with FG Forecast active, which does not count (design review r2 F1) |
| D-3 | The model history read returns at most 36 periods, newest first, without paging | One decision per RM and month: 3 years fit one dialog (`ui.md` → List loading mode) |
| D-4 | The run stores a decision only for an RM whose month-M row the upsert returned | A `FINALIZED` month keeps a decision that explains its stored forecast (BR9, AC22) |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | User, workbook sheet RINGKASAN MAPE |
| C2 | Actors, permissions, scope | Clear | Existing keys, `packages/shared/src/rbac/permissions.ts:78-99` |
| C3 | Scope and non-goals | Clear | User Q mode RM, Q threshold |
| C4 | Rules and examples | Clear | BR1–BR13, AC1–AC29 |
| C5 | Data, lifecycle, delete strategy | Clear | BR9; ASSUMPTION retention below |
| C6 | States and transitions | N/A | No status; one decision per RM and run period |
| C7 | UX flow and list mode | Clear | User Q history: dialog per RM; no list mode (a few rows per RM) |
| C8 | Edge, failure, and abuse cases | Clear | BR3, BR4, BR9, AB1–AB5; design review r1 |
| C9 | Integrations and background work | Clear | No new job; global and targeted RM runs stay queued in the worker |
| C10 | Non-functional, privacy, compliance | Clear | No personal data; settings audit exists |
| C11 | Impact on modules and the contract | Clear | Findings above |
| C12 | Terminology | Clear | User terms: "Margin ganti model (poin persen)", "Batas ambang MAPE", "Riwayat model" |
| C13 | Completion signal | Clear | AC1–AC29 |

## Clarifications

### Session 2026-11-30

- Q: In which mode does the margin apply? → A: First answer "FG Forecast active and method Model"; replaced by the RM answer below (user).
- Q: Auto metric in FG Forecast active (today MAE)? → A: MAPE (user). Not needed after the RM answer: the RM run in FG Forecast inactive already uses MAPE.
- Q: Which run uses the margin? → A: First "Forecast FG only"; replaced: the bibit of the sheet are RM in ERP (user).
- Q: Threshold per tier A/B/C needs Fitur 3. How does Fitur 1 handle it? → A: One global threshold first (user).
- Q: Source of the previous model when a period is run again? → A: The run of the earlier period (user).
- Q: Does a manually chosen model of the previous period count as the previous model? → A: Yes, any model (user).
- Q: How does the sheet compute MAPE? → A: The workbook "FORECAST ENGINE FLAM BIBIT" (user); findings above.
- Q: Which MAPE window? → A: The last 6 months, as the sheet (user).
- Q: Margin difference exactly equal to the margin? → A: Keep the previous model, as the sheet (user).
- Q: Where is the model history read? → A: A dialog per RM from the Forecast RM row (user).
- Q: Bibit are FG or RM in ERP? → A: RM (user).
- Q: In which mode does the RM run use the margin? → A: FG Forecast inactive only (user).
- ASSUMPTION: The margin range is 0–100 with at most 2 decimals → the start bundle shows it.
- ASSUMPTION: The 6-month window, the previous-model check, and the guard apply only to the BR1 mode. The FG run and the Prodev run keep the 14-month window and the current threshold filter → the start bundle shows it.
- ASSUMPTION: Decisions are kept without a time limit and are deleted only with their RM → the start bundle shows it.
- ASSUMPTION: A setting change affects the next run only; stored forecasts are not recomputed (current Settings behavior) → the start bundle shows it.
- ASSUMPTION: The Settings help text of the threshold changes from "Memprioritaskan model di bawah ambang" to a guard text for Forecast RM → the start bundle shows it.

### Session 2026-11-30 (design)

- Design default (no question asked): "Riwayat Model" is a direct row button in the AKSI column before "Reset Forecast", shown only while FG Forecast is inactive in Master RM (DS-G04: at most two row buttons) → the start bundle shows it.
- Design default: manual runs in the RM mode use the 6-month MAPE window and record a decision (BR2, BR9) → the start bundle shows it.

### Session 2026-11-30 (design review r1)

- Q: The `rm_forecasts` M−1 row can be missing (short horizon, skipped RM, reset). Where does the previous model come from? → A: The model history: every run with FG Forecast inactive records the model per RM and period, Auto and manual; data before this change falls back to `rm_forecasts` M−1; runs with FG Forecast active do not count (user).
- Q: When M−1 is run again after M, does a rerun of M use a new previous model? → A: No: the first run of M freezes it (user).
- Q: The sheet gives APE 100% while a method cannot forecast yet. Follow it for RM with fewer than 7 months? → A: No, keep the ERP way: no penalty, the first month gets no point (user).
- Design: margin 0 means the current pick with candidate order ties (F3); a settings save without the margin keeps it (F5); comparison at 2 decimals (F6); decisions only for a written month M (F2).
- Design (review r2, r3): the legacy fallback reads only rows last written (`updated_at`) before the release time (F1); a manual decision stores no previous MAPE (F11); margin 0 still freezes the previous model (F12).
- ASSUMPTION: A legacy `rm_forecasts` row last written before the release time counts as a previous model whatever FG Forecast mode produced it: the row does not store the mode. A legacy row changed after the release (for example a manual forecast edit) no longer counts → the start bundle shows it.

## Ready

Ready: 2026-11-30, user — the Definition of Ready holds (`feature-discovery` step 7).

## Open questions

None.
