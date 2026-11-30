# Forecast Model Switch Margin

Status: designed (plan pending). Docs: [UI](ui.md), [API](api.md), [data](data.md), [flow](flow.md)
Owner modules: backend `apps/api/src/modules/application/forecast/rm/` and `apps/api/src/lib/planning/forecast.engine.ts`, contract `packages/shared/src/forecast/`, frontend `apps/web/src/features/forecast/`
Base path: `/api/app/forecast`
Plans: none yet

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

## Codebase findings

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
- Exists. The RM run reads the RM history from FG sales × BOM for non-Others RM and from direct
  issuance for Others RM (`rm-forecast.run.shared.ts:580-581`).
- Affected. `auto_mape_threshold` has no effect on the pick. The engine drops candidates above
  the threshold and then takes the lowest MAPE (`forecast.engine.ts:358-366`); the lowest MAPE
  always passes that filter when any candidate passes. The Settings screen describes it as
  "Memprioritaskan model di bawah ambang"
  (`apps/web/src/features/forecast/settings/components/engine-settings-section.tsx:298-330`).
  The contract accepts it only while FG Forecast is inactive (`settings.schema.ts:28`).
- Not found. No stored decision record. A run upserts `rm_forecasts` per RM and month; a rerun
  overwrites months M to M+h. The row of month M−1 keeps the model of the latest earlier run.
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
| Forecast admin | Change the margin and the threshold | `forecast:settings` (existing) | all | planned |
| Planner | Run Forecast RM | `forecast:rm:run` (existing) | all | planned |
| Planner | Read the model history of an RM | `forecast:rm:read` (existing) | all | planned |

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
| BR1 | The rules BR2–BR7 apply only to the Forecast RM run with model Auto while FG Forecast is inactive. | User, 2026-11-30 (Q mode RM) | service | planned |
| BR2 | Auto scores each candidate model by its backtest MAPE over the last 6 months with data before the run period. Each month uses a one-step forecast from all earlier months; a month with actual 0 has no APE. | Sheet `3. FORECAST ENGINE!E3:I3`; user Q window | engine | planned |
| BR3 | The previous model of an RM is the model of its latest run with an earlier start period, chosen by Auto or by hand. A rerun of the same period compares against that same previous model. | User Q source, Q manual model | service | planned |
| BR4 | An RM without a previous model gets the model with the lowest MAPE. A previous model without a MAPE now counts as no previous model. | User flowchart ("produk baru"); sheet `AH3` (999) | engine | planned |
| BR12 | When no candidate has a MAPE, Auto keeps the current fallback pick by the count of months with sales, and records the reason "no MAPE". | Current behavior, `forecast.engine.ts:320-327` and `:353` | engine | planned |
| BR5 | When the previous model's MAPE is above the threshold, Auto changes to the lowest-MAPE model without the margin check. An empty threshold turns the guard off. | User flowchart; user Q threshold | engine | planned |
| BR6 | Otherwise, when the previous model's MAPE minus the lowest MAPE is more than the margin, Auto changes to the lowest-MAPE model. | Sheet `3. FORECAST ENGINE!L3`; user Q boundary | engine | planned |
| BR7 | Otherwise, Auto keeps the previous model and saves its forecast and MAPE. | User; sheet `L3` | engine | planned |
| BR8 | Forecast Settings holds the margin in percentage points, default 2. The value 0 turns the margin off. | User; sheet `F14` | contract, DB | planned |
| BR9 | Each RM run in the BR1 mode stores one decision per RM and run period: the previous model and its MAPE, the lowest-MAPE model and its MAPE, the chosen model, the reason, and the margin and threshold used. A rerun of the period replaces that decision. | User ("riwayat model per produk per bulan") | service | planned |
| BR10 | A planner with `forecast:rm:read` opens the model history of one RM in a dialog from its Forecast RM row, newest period first. | User Q history | screen, route | planned |
| BR11 | The Forecast FG run, the Prodev run, and the RM run while FG Forecast is active keep their current model pick and window. | User Q mode RM; scope | engine | planned |

## Acceptance criteria

FG Forecast inactive, model Auto, margin 2, and threshold empty, unless a row says otherwise.
MAPE values are percentages of the BR2 window.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR6 | Given RM X used THETA last period, THETA MAPE now 18.50, best ETS 16.00, when Auto runs, then ETS is chosen with reason margin (2.50 > 2) | `/forecast/rm` | planned |
| AC2 | BR7 | Given THETA MAPE now 17.20 and best ETS 16.00, when Auto runs, then THETA stays (1.20 ≤ 2) and the stored MAPE is 17.20 | `/forecast/rm` | planned |
| AC3 | BR6, BR7 | Given THETA MAPE now 18.00 and best ETS 16.00, when Auto runs, then THETA stays (2.00 is not more than 2) | `/forecast/rm` | planned |
| AC4 | BR5 | Given threshold 15, THETA MAPE now 15.80, best ETS 15.00, when Auto runs, then ETS is chosen with reason threshold (15.80 > 15; the margin is not checked) | `/forecast/rm` | planned |
| AC5 | BR5, BR7 | Given threshold 15, THETA MAPE now 15.00, best ETS 14.00, when Auto runs, then THETA stays (15.00 is not above 15; 1.00 ≤ 2) | `/forecast/rm` | planned |
| AC6 | BR4 | Given RM Y has no earlier run, when Auto runs, then the lowest-MAPE model is chosen with reason new RM | `/forecast/rm` | planned |
| AC7 | BR12 | Given RM W has sales only in the month before the run period, when Auto runs, then no candidate has a MAPE, LINEAR_REGRESSION is chosen (current fallback for 0–2 months with sales), and the reason is no MAPE | `/forecast/rm` | planned |
| AC8 | BR8 | Given margin 0, THETA MAPE now 16.10, best ETS 16.00, when Auto runs, then ETS is chosen (0.10 > 0) | `/forecast/rm` | planned |
| AC9 | BR3 | Given October chose THETA, and the first November run chose ETS, when November runs again with THETA 17.00 and best ETS 16.00, then THETA is chosen (compared with October, 1.00 ≤ 2) | `/forecast/rm` | planned |
| AC10 | BR3 | Given October ran RM X with THETA chosen by hand, when November runs Auto with THETA 17.00 and best ETS 16.00, then THETA stays | `/forecast/rm` | planned |
| AC11 | BR2 | Given RM Z has 10 months of data, a candidate has APE 50% in months 1–4 and 10% in months 5–10, when Auto runs, then that candidate's MAPE is 10.00, not 26.00 | `/forecast/rm` | planned |
| AC12 | BR2 | Given one of the 5 months before the last month of the window has actual 0, when Auto runs, then each candidate's MAPE is the mean of the other 5 months | `/forecast/rm` | planned |
| AC13 | BR1, BR11 | Given FG Forecast active, when the RM run uses Auto, then it picks the lowest MAE over the current window as today, and stores no decision | `/forecast/rm` | planned |
| AC14 | BR1, BR11 | Given FG Forecast inactive, when the FG run uses Auto with THETA last period at 17.20 and best ETS 16.00, then ETS is chosen (no margin) | `/forecast` | planned |
| AC15 | BR8 | Given an admin with `forecast:settings`, when the margin is saved as −1, then the API returns 422 and the setting stays | `/forecast/settings` | planned |
| AC16 | BR9, BR10 | Given AC1 ran for November, when the planner opens the model history of RM X, then the first row shows November, THETA 18.50, ETS 16.00, chosen ETS, reason margin, margin 2, threshold empty | `/forecast/rm` (dialog) | planned |
| AC17 | BR9 | Given AC1 ran for November, when November runs again and THETA stays (AC9), then the history of RM X has one November row, with chosen THETA | `/forecast/rm` (dialog) | planned |

QA scope: report needed: black box AC1–AC17, white box BR1–BR12.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Settings without permission | A user without `forecast:settings` sends PUT `/forecast/settings` with a new margin | 403; the setting stays | S01 | planned | planned |
| AB2 | Out-of-range margin | The client sends margin −1, above the maximum, or with more than 2 decimals | 422; the setting stays | S10 | planned | planned |
| AB3 | History read without permission | A user without `forecast:rm:read` requests the model history of an RM | 403 | S01 | planned | planned |
| AB4 | History of an unknown RM | A user requests the history of an RM slug that does not exist or is deleted | 404 `NOT_FOUND` | D11 | planned | planned |
| AB5 | Parallel reruns | Two RM runs of the same period run at the same time | One decision row per RM and period; no duplicate | D14 | planned | planned |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | `rm_forecast_model_decisions` rows are deleted only by cascade with their RM; a soft-deleted RM keeps them and its history read returns 404 | Audit rows of a run; `data.md` → Delete strategy |
| D14 | One decision per RM and period by `@@unique([rm_id, year, month])`, written with an upsert inside the chunk transaction that holds the RM row lock | Parallel reruns give one row (AB5); `flow.md` |
| H06 | Settings contract is additive (`auto_switch_margin` with default 2); the history snapshot field is optional for old rows. `ResponseForecastSettingSchema` is not `.strict()` (`packages/shared/src/forecast/settings/settings.schema.ts:54`) | Old clients and old snapshots still parse; `api.md` |
| S01 | No new permission key: settings use `forecast:settings`, the history read uses `forecast:rm:read`, the run uses `forecast:rm:run` | Same owners as the neighbor endpoints (`rm-forecast.route.ts`, `/workorder/:rm_slug/history`) |
| S10 | The server computes every decision value; the run request does not change | No client input can pick or explain a model |
| D-1 | In the BR1 mode, a run with a manual model also scores MAPE over the 6-month window, and writes no decision | The MAPE column of Forecast RM then means one window in that mode; BR9 records Auto decisions only |
| D-2 | The previous model is read from `rm_forecasts.model_used` of month M−1, not from the decisions table | It also covers manual runs and runs before this change (BR3); a rerun of M never changes the M−1 row |
| D-3 | The model history read returns at most 36 periods, newest first, without paging | One decision per RM and month: 3 years fit one dialog (`ui.md` → List loading mode) |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | User, workbook sheet RINGKASAN MAPE |
| C2 | Actors, permissions, scope | Clear | Existing keys, `packages/shared/src/rbac/permissions.ts:78-99` |
| C3 | Scope and non-goals | Clear | User Q mode RM, Q threshold |
| C4 | Rules and examples | Clear | BR1–BR12, AC1–AC17 |
| C5 | Data, lifecycle, delete strategy | Clear | BR9; ASSUMPTION retention below |
| C6 | States and transitions | N/A | No status; one decision per RM and run period |
| C7 | UX flow and list mode | Clear | User Q history: dialog per RM; no list mode (a few rows per RM) |
| C8 | Edge, failure, and abuse cases | Clear | BR4, AB1–AB5 |
| C9 | Integrations and background work | Clear | No new job; the RM run keeps its current execution |
| C10 | Non-functional, privacy, compliance | Clear | No personal data; settings audit exists |
| C11 | Impact on modules and the contract | Clear | Findings above |
| C12 | Terminology | Clear | User terms: "Margin ganti model (poin persen)", "Batas ambang MAPE", "Riwayat model" |
| C13 | Completion signal | Clear | AC1–AC17 |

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
- Design default: D-1 (manual runs use the 6-month MAPE window in the BR1 mode) → the start bundle shows it.

## Ready

Ready: 2026-11-30, user — the Definition of Ready holds (`feature-discovery` step 7). Next: SA (`ui.md`).

## Open questions

None.
