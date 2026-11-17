# QA: Forecast Method Scope

Date: 2026-11-17 · Branch: `feature/forecast-fg-model-label` (PR #347) · Plan: [2026-11-17-forecast-method-scope](../plans/2026-11-17-forecast-method-scope.md)
Modules: [Forecast Method Scope](../modules/forecast/method-scope/README.md), deltas in [fg-safety-stock](../modules/forecast/fg-safety-stock/README.md) and [model-label](../modules/forecast/model-label/README.md)
Head commit: `6b8e9a094` · Team mode: solo · QA holder: michael@mandalikaperfume.co.id (solo, run by claude:opus-5.5)
Result: PASS · Sign-off: 2026-11-17 (QA holder claude:opus-5.5; black box: the user)

## Environment

- API: service and route tests through `app.request()` · Web: Vitest logic and UI projects (jsdom) · Database: `flamboyan_test` and `flamboyan_methodscope_be_test` (never the production database)
- Accounts per role: test tokens from `encryptAccess` with `forecast:read`, `forecast:rm:read`, `forecast:adjust`, `forecast:settings`, and a token without them
- Tools: `bun test` (API serial), Vitest 4. No browser run: the user has not asked for one. The screen cases need the user's visual check at the end stop.

## Black box

Every case runs through the public service, route, or rendered component. "Visual" marks a case that the user checks on the screen.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | Model, FG Forecast inactive, FG with LINEAR_REGRESSION for 4 months; open Forecast FG and print | `Model · Regresi linear` once under Nama FG, and in the PDF name cell | As expected in the component and print tests | PASS (user visual check OK) | `forecast-list.test.tsx` → "shows one model above the entire FG horizon in Model, with FG Forecast active or inactive, and hides it in Percentage (AC1, AC4)"; `model-label.test.ts` |
| BB2 | AC2 | main | Model, FG Forecast active, Master RM row with HOLT_WINTERS; open and print | `Model · Holt-Winters` | As expected | PASS (user visual check OK) | `rm/components/index.test.tsx` → "shows the RM model with FG Forecast active when the gate allows it (AC2)"; `forecast-reports.service.test.ts` → "RM forecast model projection follows the Model method for every FG Forecast state" |
| BB3 | AC3 | negative | Model, FG Forecast active, Recommendation row with source `FG_BOM` | No label | No label | PASS | `recommendation-columns.test.tsx` (existing `RM_ENGINE` source cases, unchanged and green) |
| BB4 | AC4 | negative | Percentage; open and print Forecast FG and Forecast RM | No label | No label | PASS | `forecast-list.test.tsx` (AC1, AC4); `rm/components/index.test.tsx` → "hides the Master RM model in Percentage (AC4)"; `model-label.test.ts` → "hides the label for Percentage and for missing settings" |
| BB5 | AC5 | main | Regular FG, M1 LINEAR_REGRESSION, gross 1,000, Sales M−1 800, Gudang 20 %, Toko 50; open list and detail | M1 gross 1,000, no `+Toko`, no `+Gudang` | 1,000, additions 0 | PASS | `forecast.safety-addition.test.ts` → "AC5: a regular FG whose M1 row is not PERCENTAGE gets no Toko and no Gudang, in the list and the detail"; `safety-stock.service.test.ts` → "Forecast FG reads no Outlet SS when its M1 row is LINEAR_REGRESSION (BR3, AC5)" |
| BB6 | AC6 | main | Same data, M1 PERCENTAGE | M1 gross 1,000 + 50 + 160 = 1,210 | 1,210 | PASS | `forecast.safety-addition.test.ts` (PERCENTAGE cases, green); `recipe-bom.shared.test.ts` → AC16 |
| BB7 | AC7 | boundary | AC5 FG; change Gudang 20 % → 50 % | M1 stays 1,000 | 1,000 | PASS | `forecast.safety-addition.test.ts` → "AC7: a change of Safety Stock Gudang % changes no M1 of an FG whose M1 row is not PERCENTAGE" |
| BB8 | AC8 | main | FG Others, % Safety 20, manual M1 500, Percentage | M1 gross 500, safety 0 | 500, safety 0 | PASS | `forecast.safety-addition.test.ts` → "AC8: an FG Others gets no Toko, no Gudang, and Safety Stock 0, whatever its % Safety and M1 model" |
| BB9 | AC8 | negative | Others with stored safety ratios above 0 | Ratio fields and top-level `add_ss_ratio` 0; a regular FG keeps its ratios | As expected | PASS | `forecast.safety-addition.test.ts` → both "BR4: an FG Others reads no stored …" cases |
| BB10 | AC9 | main | FG Forecast inactive, Others FG with % Safety 0 and issuance; open Recipe BOM | Safety line 0 (no 25 % fallback) | 0 | PASS | `recipe-bom.shared.test.ts` → "AC9: FG Forecast inactive, an FG Others has safety line 0: no 25% fallback, no % Safety (BR4)" |
| BB11 | AC10 | main | Any method; open and print Forecast Others | No %Safety, Safety Stock FC, `+Toko`, `+Gudang`; Total Demand hint "Total Demand = Total Fc" | As expected | PASS (user visual check OK) | `others/components/columns-scope.test.tsx` (AC10); `others/components/index.test.tsx` → "CSV preserves Others filters and omits every safety column (AC10)" |
| BB12 | AC11 | regression | FG Forecast inactive, Window 4, RM mean usage 120 | Master RM Safety Stock 120 | Unchanged path, green | PASS | `rm-planning.read.test.ts` (window cases, green) |
| BB13 | AC12 | main | Model, FG Forecast active; open Settings | Four inputs and the card hidden | Hidden | PASS (user visual check OK) | `global-settings-panel.test.tsx` → "AC12: …" |
| BB14 | AC13 | main | Model, FG Forecast inactive | Only Window Safety Stock shows | As expected | PASS (user visual check OK) | `global-settings-panel.test.tsx` → "AC13: …" |
| BB15 | AC14 | main | Percentage | All four inputs with method help text | As expected | PASS (user visual check OK) | `global-settings-panel.test.tsx` → "AC14: …" |
| BB16 | AC15 | boundary | Riwayat 6, Model; save Settings | PUT body keeps 6; Prodev copies 6 months | PUT keeps 6; Prodev read unchanged | PASS | `global-settings-panel.test.tsx` → "AC15: hidden inputs keep their stored values in the PUT body"; Prodev path unchanged (`prodev.fg.shared.ts:13-16`) |
| BB17 | AC16 | main | FG Forecast active, regular FG, stock 0; open Recipe BOM | M1 1,210 (PERCENTAGE) and 1,000 (LINEAR_REGRESSION) | As expected | PASS | `recipe-bom.shared.test.ts` → "AC16: …"; `rm-planning.read.test.ts` → "AC16: …" |
| BB18 | AC17 | main | Percentage; print Forecast FG with SS TOKO and SS GUDANG | PERCENTAGE row 50 and 160; LINEAR_REGRESSION row 0 and 0 | As expected | PASS | `forecast-reports.service.test.ts` → "FG and Others report columns follow the method; Toko and Gudang follow the M1 model (D3, D4, AC17)" |
| BB19 | AB1 | permission | PUT Settings without `forecast:settings` | 403, nothing changes | 403 | PASS | existing `settings.routes.test.ts` (unchanged, green) |
| BB20 | AB2 | negative | PATCH Others % Safety to 30 with `forecast:adjust`, then read Others | 200, then safety 0, no Toko, no Gudang | As expected | PASS | `forecast.routes.test.ts` → "AB2: …" |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1, BR2 | `packages/shared/src/forecast/model-label.ts:11` | MODEL → true; PERCENTAGE or no settings → false | `model-label.test.ts` (both tests) | PASS | Callers keep the Others and `RM_ENGINE` checks |
| WB2 | BR3 | `apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts:73-81` (`resolveFgSafetyAddition`) | Others → none; PERCENTAGE M1 → add; other or no M1 → none | `forecast.mapper.test.ts` → "Safety addition decision (method-scope BR3, BR4)" | PASS | One decision (N2) |
| WB3 | BR3 | `apps/api/src/modules/application/forecast/internal/forecast.read.shared.ts:225-244` | `need_produce` sort query applies the same decision | `forecast.safety-addition.test.ts` → "N2: sortBy=need_produce applies the same addition decision as the list; the order flips when it is wrong" | PASS | |
| WB4 | BR3, BR6 | `apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts:136-138` | BOM addition by M1 model; anchor member exception kept; FG inactive regular FG keeps BR8b | `recipe-bom.shared.test.ts` → AC16 and "an FG Others and an FG without an M1 row …"; `anchor-group.read.test.ts` → AC4e | PASS | |
| WB5 | BR4 | `apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts:104-105, 179-185, 235` | Others: safety_stock 0, summary null, % Safety 0, ratios 0 | `forecast.safety-addition.test.ts` → AC8 and both BR4 cases | PASS | L1 and CODE branch A/F1 |
| WB6 | BR4 | `apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts:165-173` | Others → 0 in both FG Forecast states | `recipe-bom.shared.test.ts` → AC9 and "FG Forecast active, Others …" | PASS | |
| WB7 | BR4, D4 | `apps/api/src/modules/application/forecast/forecast.service.ts:42-45, 234-235, 268` | Others default columns omit safety; named safety columns return 0 | `forecast-reports.service.test.ts` → D3, D4, AC17 case | PASS | |
| WB8 | BR5 | `apps/web/src/features/forecast/others/components/columns.tsx:124-128`, `index.tsx:98-99` | Safety columns and notes removed; report options filtered | `columns-scope.test.tsx`; `others/components/index.test.tsx` | PASS | Popover, hook, and service function removed (69949d321) |
| WB9 | BR6 | `rm-forecast.mapper.utils.ts:76-79` (unchanged) | FG inactive RM safety from the window | `rm-planning.read.test.ts` (window cases) | PASS | No code change |
| WB10 | BR7 | `apps/web/src/features/forecast/settings/components/operational-settings-section.tsx:28-36` | Three states by method and FG Forecast | `global-settings-panel.test.tsx` → AC12, AC13, AC14, "the card follows the unsaved method and FG Forecast fields" | PASS | |
| WB11 | BR8, BR9 | `apps/web/src/features/forecast/settings/components/operational-settings-section.tsx:36-55` | Hidden inputs stay registered | `global-settings-panel.test.tsx` → AC15 | PASS | |
| WB12 | D3 | `apps/web/src/features/forecast/components/index.tsx:143-151` | Model omits SS TOKO and SS GUDANG; Percentage adds them | `index.test.tsx` → "report columns by configured method (D3)"; "report actions wait for the Forecast Settings (D3)" | PASS | Q3 fixed: CSV and Print PDF stay disabled until Settings loads (`3f1c64103`) |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-11-17-forecast-method-scope-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-11-17-forecast-method-scope-fe-security.md` | 0 | PASS |

`bun run check:security -- --base 411a3d81b --head HEAD`: `security-quality: PASS (95 changed files, 2 security scope(s))`. After the Q3 fix at `6b8e9a094`: `security-quality: PASS (101 changed files, 2 security scope(s))`; the fe evidence has a Q3 `Re-review:` line.

CODE review (another model family): `codex:gpt-6-luna` effort high. Per track: fe r1–r2, be r1, all APPROVED. Whole branch: r1–r2, APPROVED at `8e7580eb0`; r3 (Q3 delta) APPROVED at `6b8e9a094`. Records `docs/reviews/2026-11-17-forecast-method-scope-code-*.md`.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | medium | O7 baseline | `safety-stock.service.test.ts:164` expected Toko 2 for an FG without an M1 row; BR3 gives 0. Plan gap: the test was outside the be ownership | BE | fixed in `de4c83ba2` |
| Q2 | low | CODE branch r1 A/F1 | Others `monthly_data` ratios and top-level `add_ss_ratio` read stored ratios | BE | fixed in `c8bf152e3`, `8b6da9542` |
| Q3 | low | CODE branch r1 B/F2 | Before Settings loads, the FG report options can include SS TOKO and SS GUDANG (values stay correct) | FE | fixed in `3f1c64103` (CODE branch r3 APPROVED) |
| Q4 | low | CODE branch r1 C/F1 | model-label BR2 text did not cover FG Forecast inactive | ARC | fixed in `a9cd94271` |

## Sign-off

- [x] Every BB and WB row is PASS (the user checked BB1, BB2, BB11, BB13–BB15 at the end stop).
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: claude:opus-5.5 for the solo QA holder, 2026-11-17. Black box sign-off (solo mode): the user answered "OK" at the end stop, 2026-11-17, head `eebb9e664`.
