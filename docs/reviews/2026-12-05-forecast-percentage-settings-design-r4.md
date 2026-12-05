# DESIGN review r4 — forecast-percentage-settings

- Reviewed commit: d79c11575 (delta 74f393cdf..d79c11575)
- Reviewer: Codex CLI 0.172.0 on Orca 1.4.290, model gpt-6.2-sol, effort high, three parallel slices
- Slice A: README.md + r3 record (dispatch ctx_85ad419b21b2)
- Slice B: api.md + data.md (ctx_999ff637f64d stopped at the Codex usage limit; retry ctx_a19da5395224 after the user switched the Codex account)
- Slice C: flow.md + ui.md (ctx_632d54dcc870 stopped at the Codex usage limit; retry ctx_a5dcdcd92d1d)
- `git status --short` empty in every review worktree before and after.
- Author: Claude Code (claude-opus-5-5), positions SA and ARC

Verdict: REVISE (A: REVISE, B: APPROVED, C: REVISE)

### Slice A — README.md, r3 record (dispatch ctx_85ad419b21b2, worktree ../Forecast-Big-6-review-a)

Verdict: REVISE
Summary: AC17 meets A2. AC24, AC28, and AC29 need corrections to run against the contract. The detail description in the code findings is still wrong. (translated from the Indonesian reply)

- A1 medium BR8 README.md:138 — AC24 asks for monthly FC columns with a column list of only `total_forecast`, `safety_stock`, and `total_demand`; monthly FC comes only with `forecast-values` (`forecast.service.ts:236-250`, `forecast-report.ts:60-75`). Aggregates are right (PURE 4,840/150/4,990; DISPLAY 4,340/150/4,490). Fix: add `forecast-values` to `columns` and `export_columns`; also in the A1 disposition.
- A7 low discovery §5 README.md:46 — The detail does not pass `fg.is_others`: its fallback filters `is_others: false` (`forecast.read.shared.ts:528-538`) and `:597` passes the literal `isOthers: false`, frozen path included. Fix: name the fallback filter and the literal; tie the master flag to the sort and BOM only.
- A9 medium BR10, D14, T07 README.md:126 — AC28 writes defaults → x → y as the API order, but AC20 sets newest first. Fix: chronological chain defaults → x → y; API rows x → y first, then defaults → x; two 200, one row, two history rows, stored y.
- A10 medium BR1, BR9 README.md:127 — One group does not make Need Produce decide the order: category and size order first (`forecast.read.shared.ts:97-116`). Top 6 Y = 950 + 240 − 500 = 690, not 740. The no-param variant has no no-group comparison FG. Fix: same category and size for X and Y; Y 690; compare the no-param FG with a no-group FG of Need Produce 500.

### Slice B — api.md, data.md (dispatch ctx_a19da5395224)

Verdict: APPROVED
Summary: The fixes of B3, B6, B7, B8, and B9 close round 3. One table name in the history order rule needs a correction. (translated from the Indonesian reply)

- B10 low data.md:73 — The invariant names `forecast_config_history.id`; the model maps to the table `forecast_config_histories` (`schema.prisma:694`; migration `20260803000000_forecast_settings_grouping`:53). Fix: use `forecast_config_histories.id`.

### Slice C — flow.md, ui.md (dispatch ctx_a5dcdcd92d1d, retry of ctx_632d54dcc870 after the Codex usage limit; worktree ../Forecast-Big-6-review-c)

Verdict: REVISE
Summary: C2, C4, and C5 are closed. C3 still undercounts the settings reads of the RM list. C1 and C6 need detail on the changed read paths. (translated from the Indonesian reply)

- C3 medium D09 flow.md:91 — The budget says one settings read per RM request; `rm/internal/rm-forecast.read.shared.ts:332` already reads the active mode, and `:413` and `:430-433` reread `safety_window_months` per page batch; a report without `sales_history_view` rereads `sales_history_months` in the same batch. Fix: one settings result for the RM mode, the safety window, the sales history, and the BOM context; rank and Toko lazy; state the total settings reads per request.
- C1 low BR6, BR13 flow.md:48 — The list selects only `FG_SELECT` (`forecast.read.shared.ts:437-440`), which lacks `is_others` (`forecast.types.shared.ts:5-24`); the list branch without a status filter can load an FG without an M1 row (`:322-324`); BR6 still allows M2 inside n. Fix: the list query selects `fg.is_others`; the helper takes an optional M1; the live flag when M1 is absent, not FINALIZED, or the snapshot is null.
- C6 low BR8 ui.md:137 — "the same RM values" does not split the CSV modes: `export_mode=table` sends report columns; the default CSV sends `BASE_FORECAST` and `FINAL_FORECAST` from `monthly_data` (`rm/rm-forecast.service.ts:88-114`); with an override, base is the source need and final the effective need (`rm/internal/rm-planning.read.shared.ts:229-240`). Fix: name `forecast-values` and `recommendation` for the table CSV; map the default CSV to source need, effective need, and `RECOMMENDATION_QUANTITY`.

## Dispositions

All 8 findings are accepted. Slice A fixes are in 64a78d12d; the other fixes are in the next commit.

| ID | Disposition |
| --- | --- |
| A1 | Accepted. AC24 adds `forecast-values` to `columns` and `export_columns`; the r3 A1 disposition notes it. |
| A7 | Accepted. The finding names the detail fallback filter `is_others: false` and the literal `isOthers: false`; the master flag is tied to the sort and BOM only. |
| A9 | Accepted. AC28 separates the chronological chain (defaults → x → y) from the API order (x → y first). |
| A10 | Accepted. AC29 fixes the same category and size, corrects Top 6 Y to 690, and compares the no-param FG with a no-group FG of Need Produce 500. |
| B10 | Accepted (low). Table name `forecast_config_histories` in data.md and api.md. |
| C1 | Accepted. The list query selects `fg.is_others`; `effectiveIsOthers(fg, m1Row?)` uses the live flag when M1 is absent, not FINALIZED, or the snapshot is null. |
| C3 | Accepted. The context settings read also holds `sales_history_months`; the Forecast RM read uses it instead of `fetchFgForecastActive` and the per-batch reads; one settings read per request in total. |
| C6 | Accepted. ui.md splits the RM CSV modes: table columns `forecast-values` and `recommendation`; default CSV `BASE_FORECAST`, `FINAL_FORECAST`, and `RECOMMENDATION_QUANTITY`. |

## Candidate lessons

- A reviewer usage limit stops a parallel slice; retry it as a new session on the same task and SHA, not a new task (L-candidate: Orca `--task` retries take no `--spec`).
