# DESIGN review r2 — forecast-percentage-settings

- Reviewed commit: dbee46834 (delta c53be189a..dbee46834)
- Reviewer: Codex CLI 0.172.0 on Orca 1.4.290, model gpt-6.2-sol, effort high, three parallel slices (user request 2026-12-05)
- Slice A: README.md + r1 record (dispatch ctx_abca3a4ce3f1, worktree ../Forecast-Big-6-review-a)
- Slice B: api.md + data.md (dispatch ctx_181e0e844344, worktree ../Forecast-Big-6-review-b)
- Slice C: flow.md + ui.md (dispatch ctx_84256ff5affc, worktree ../Forecast-Big-6-review-c)
- A first single-reviewer r2 (ctx_063cf03eba2e) was stopped before a verdict to switch to slices.
- `git status --short` empty in every review worktree before and after.
- Author: Claude Code (claude-opus-5-5), positions SA and ARC

Verdict: REVISE (A: REVISE, B: REVISE, C: REVISE)

### Slice A — README.md, r1 record

Verdict: REVISE
Summary: The numbers are consistent for eligible PERCENTAGE fixtures, but AC24 does not test both report modes and BR13 does not cover BOM parity. The F10 rejection, some AC preconditions, and source references need revision. (translated from the Indonesian reply)

- A1 medium BR8, fg-safety-stock BR7 README.md:135 — AC24 does not cover PURE and DISPLAY; `forecast.service.ts:246-250` picks one FC per month by `export_mode`; `forecast-report.ts:48-55` splits Total Forecast and Total Demand by mode. Fix: both modes on the three endpoints; PURE 1,280, 1,280, 1,280, 1,000 (4,840); DISPLAY 780, 1,280, 1,280, 1,000 (4,340); FC Safety once; both detail fields.
- A2 medium BR8, BR13 README.md:101 — BR13 and flow.md cover list, detail, and sort only; `recipe-bom.shared.ts:170-172` uses `fg.is_others`, so the BOM can drop the addition in AC17. Fix: the effective classification gates BOM too; a BOM check in AC17; fallback to `is_others` when the snapshot is null (COALESCE at `forecast.read.shared.ts:317`); keep anchor and `RM_ENGINE` exceptions.
- A3 medium DS-C09 r1 record:71 — The F10 rejection rests on the column name and the mockup; a settings header shows no group rank; `docs/DESIGN.md:255` limits highlight to rank emphasis and `docs/design.rules.json:279-284` makes a violation a review error. Fix: an allowed token, or a recorded explicit approval of a DS-C09 exception.
- A4 low BR6, BR13 README.md:124 — AC26 gives only Sales M−1 800; AC17 does not fix a PERCENTAGE M1 and a positive addition. Fix: a window of at least 4 months with PERCENTAGE M1–M4 in AC26; the AC8 fixture in AC17 with addition 280 and Need Produce 780 before and after.
- A5 low BR9 README.md:97 — "only p and N change Need Produce" is not limited to the scope settings; opening stock changes it too. Fix: limit the claim to the three scope settings.
- A6 low D14 README.md:149 — AB4 "Lost update" promises more than AC20: a stale full-payload PUT can still overwrite a parallel change. Fix: name the case by its guarantee; state the stale-PUT overwrite.
- A7 low discovery §5 README.md:45 — References: batch ids `:258`, one-month load `:261`, detail 13 months `:557`/`:580`; controller log `:52`, horizon response `:53`; `settings.service.ts:248` fills the margin, the history check is `:250-251`; r1 F7 says the row exists, while flow.md upserts. Fix: correct the references and the F7 disposition.
- A8 low BR14 r1 record:83 — F12 disposition says "% Safety Gudang (lama)"; BR14, AC25, api.md, and ui.md say "Safety Stock Gudang (lama)". Fix: align the label.

### Slice B — api.md, data.md (dispatch ctx_181e0e844344)
Verdict: REVISE
Summary: The final contract owner, the backfill, the horizon PUT, and the history fallback are set. The cutover can still break forecast jobs, and the month index rule in api.md differs from BR6. The contract phases, the rollback boundary, and the list of derived endpoints need clarification. (translated from the Indonesian reply)

- B1 high H06 data.md:51 — Cutover stops only the old API. Old FG and RM workers can still take jobs with the old Prisma Client; `forecast.run.shared.ts:698` and `rm/internal/rm-forecast.run.shared.ts:780` read the whole ForecastSetting row, including the column migration 2 drops; both workers register in `worker.ts:93`. Fix: stop job intake of old workers and drain active jobs before the migrations; start new workers after.
- B2 medium BR6 api.md:77 — "the first application_months entries whose row is PERCENTAGE" can count after filtering by method: n = 2, M1 MODEL, M2–M3 PERCENTAGE gives M2 and M3; BR6 gives M2 only. Fix: state i < application_months AND row PERCENTAGE; add a MODEL-inside-n example.
- B3 medium H07, L212 api.md:50 — Phase 1 makes the old response field optional although `settings.schema.ts:69` requires it; the old request field already defaults to 0 when absent (`:30`, `:51`); the design does not say the old default stays at the lock. Phase 3 names only the shared gate, while the backend mapper still fills the old field in phase 2 (`settings.service.ts:81-104`) and three web callers parse the same response (web `settings.service.ts:101-117`). Fix: keep the old contract exactly at the lock and add optional fields; define how FE handles a missing scope object; make mapper removal, fixtures, and shared, API, and web verification part of the ARC final task.
- B4 medium H06 data.md:53 — An old tab also fails to parse the settings GET and the horizon PUT response (`settings.schema.ts:69`; web `settings.service.ts:101-117`); the horizon can save on the server while the old tab shows a failure (`use.settings.ts:203-211`). Fix: document reload before settings or horizon use; say the horizon can save while the old tab shows a failure.
- B5 medium D01 data.md:54 — Restoring from the Lainnya percentage restores only the global value; a Top 6 sales window change 1 → 3 with equal percentages is still lost. The old column was SMALLINT NOT NULL DEFAULT 0 with a CHECK. Fix: state the boundary for all six values; the rollback recreates the old column definition and CHECK before the old API and worker run.
- B6 medium D14 data.md:65 — The `id = 1` CHECK limits only the id; the backfill UPDATE creates no row on an empty table; the service creates the row by upsert (`settings.service.ts:151-160`) and the horizon handles a first-write race (`:175-187`); FOR UPDATE on an empty table locks nothing. Fix: define how the singleton row is created before the lock and the before image; verify two first PUTs on a database without the row.
- B7 low api.md:17 — Derived rows merge GET and POST under two prefixes; for example `GET /forecast/recipe/materials/:rm_slug` (`recipe.route.ts:53`, `materials/materials.route.ts:13-17`) and `GET /forecast/rm` (`rm-forecast.route.ts:230`) use other permissions. Fix: name method, path, and permission per derived endpoint; mark Recommendation as a consumer of its RM endpoint.


### Slice C — flow.md, ui.md (dispatch ctx_84256ff5affc)

Verdict: REVISE
Summary: The revised design covers the settings access split, the locked before-image read, the month copy, and the zero-based index. Classification parity, request-wide context reuse, and the history order still need explicit design changes.

- C1 medium BR1, BR8, BR13 flow.md:40 — No eligibility rule for a finalized Others FG that is now regular: the regular list excludes it (`forecast.read.shared.ts:200-207`), the detail accepts it through its live fallback (`:524-538`), and BOM passes live `fg.is_others` (`recipe-bom.shared.ts:170-172`). In the reverse move, the FG list adds and the BOM projection can drop. Fix: one shared effective-classification rule for the addition, BOM included; detail eligibility in both directions; test detail and a non-anchor BOM projection.
- C2 medium BR1, BR8, BR9 flow.md:66 — The sort candidate SQL lost the FG group id; `loadShownNeedProduce` (`:249-265`) selects none and its source SQL (`:322-324`) joins no forecast params, so the sort cannot tell Top 6 from Lainnya. Fix: select the live `forecast_group_id`; pass it with the classification to the same resolver; test different scope values with a PERCENTAGE M1 row.
- C3 medium D09, S22 flow.md:68 — The RM read has a second projection path: `rm-forecast.read.shared.ts:385-401` calls `fetchRmPlanningScope`, then `:408-413` and `:500-508` load Toko and project the page separately; the Toko loader reads `outlet_service_level` itself (`forecast.outlet-safety-stock.shared.ts:23`). Fix: one lazy context at the top-level RM read, passed to the sort scope and the page projection; the preview's two calls share one; include the Toko service level in the one settings read or count it.
- C4 medium D09, S22 flow.md:79 — The FG sort budget lacks the request total (600,000 rows over 50 batches). The BOM row contradicts line 67: AVG_SALES with a 12-month window loads 12, not max(4, W). 1,000 RMs do not bound BOM FG to 1,000 (`rm-planning.source.shared.ts:119-127`). Fix: request total and per-batch limit; BOM = max(existing months, W); RM sort and preview bound in linked FG, both preview calls.
- C5 medium BR10, T07 flow.md:103 — History lists by `created_at`, then `id` (`settings.service.ts:1354-1358`); `created_at` defaults to CURRENT_TIMESTAMP (migration `20260803000000_forecast_settings_grouping`:63), so the transaction that waited on the lock can get an earlier timestamp and reverse the chain. Fix: an ordering key assigned after the lock; AC20 asserts the chain in API order.
- C6 low ui.md:134 — Downstream Elements rows use prefixes and generic names; materials detail calls `GET /forecast/recipe/materials/:rm_slug` (`materials.service.ts:4-7`); Forecast RM and Recommendation share `GET /forecast/rm` (`rm.service.ts:72-74`). Fix: method and path entries and schema field names.
- C7 low flow.md:64 — The detail selects 13 months at `forecast.read.shared.ts:556-557` and `:580`, not `:424-426` and `:597`. Fix: cite those.


## Dispositions

All 22 findings are accepted. Fixes are in the commit after dbee46834.

| ID | Disposition |
| --- | --- |
| A1 | Accepted. AC24 states PURE and DISPLAY values for the three report endpoints, FC Safety once, and the detail fields. |
| A2 | Accepted. BR13 now gates the BOM projection too, with the COALESCE fallback; AC17 adds the detail and a non-anchor BOM projection and the reverse move. Same fix as C1. |
| A3 | Accepted as a user decision: the user kept the gold header and approved a recorded DS-C09 exception (README SOP decisions and Clarifications; ui.md Elements). The r1 record notes the change. |
| A4 | Accepted. AC26 fixes a 4-month window with PERCENTAGE M1–M4 (160, 160, 160, 0); AC17 uses the AC8 fixture with addition 280 and Need Produce 780. |
| A5 | Accepted. BR9 limits the claim to the three scope settings. |
| A6 | Accepted. AB4 renamed "History before image under parallel writes"; it states the stale whole-row PUT overwrite (existing behavior). |
| A7 | Accepted. README references corrected; r1 F7 disposition corrected (insert, then lock). |
| A8 | Accepted. r1 F12 label aligned. |
| B1 | Accepted. Rollout note: stop job intake of the old worker and drain active jobs before the migrations; start the new worker after. |
| B2 | Accepted. api.md states `i < application_months` and the PERCENTAGE row, counting every entry; new AC27 (n 2, M1 MODEL). |
| B3 | Accepted. The lock keeps the old contract exactly and adds optional `warehouse_safety`; phase 2 names the FE fallback `WAREHOUSE_SAFETY_DEFAULTS`; the ARC final task covers mapper removal, fixtures, and the shared, API, and web gates. |
| B4 | Accepted. Rollout note: an old tab fails on the settings GET and the horizon PUT and must reload; a horizon save can succeed while the tab shows a failure. |
| B5 | Accepted. The rollback boundary covers all six values and recreates the old column definition and CHECK before the old API and worker start. |
| B6 | Accepted. The write inserts the singleton row with `ON CONFLICT DO NOTHING`, then locks it; new AC28 (two first PUTs on an empty table). |
| B7 | Accepted. api.md lists method, path, and permission per derived endpoint; Recommendation is a consumer of `GET /forecast/rm`. |
| C1 | Accepted. Same fix as A2; flow.md has a reader table for the sort, the detail, and the BOM projection. |
| C2 | Accepted. The sort candidate SQL selects `f.status`, `f.is_others_snapshot`, and the live `forecast_group_id`; new AC29 (two scopes in the sort). |
| C3 | Accepted. One lazy context at the top of the Forecast RM read, passed to the sort scope and the page projection; the context settings read includes `outlet_service_level`, and the Toko loader takes it as an argument. |
| C4 | Accepted. The budget gives the FG sort request total (600,000 rows), BOM = max(issuanceMonths, W), and bounds in linked FG for the RM read and the anchor preview. |
| C5 | Accepted. The history row sets `created_at` after the lock is held; AC20 asserts the chain in API order. |
| C6 | Accepted. ui.md names the exact endpoints and the shared schemas of the recipe, materials, and RM list. |
| C7 | Accepted. flow.md cites `:556-557` and `:580` for the detail. |

## Candidate lessons

- One parallel slice can disagree with another on a shared rule (A3 versus C on DS-C09); resolve the conflict with the user, not by majority.
- A row lock on a singleton needs the row to exist first; an `id = 1` CHECK does not create it (B6).
- A history list ordered by a default timestamp can reverse a lock-serialized chain; set the timestamp after the lock (C5).
