# QA: Forecast safety stock in every month

Date: 2026-12-04 · Branch: `feature/forecast-safety-all-months` · Plan: [2026-12-04-forecast-safety-all-months](../plans/2026-12-04-forecast-safety-all-months.md)
Modules: [forecast / fg-safety-stock](../modules/forecast/fg-safety-stock/README.md)
Head commit: `004d6be5b` (code; later commits add only QA, review, and ledger records) · Team mode: solo · QA holder: solo (orchestrator claude:opus)
Result: PENDING (user black box sign-off; solo only) · Sign-off: pending

## Environment

- API: `app.request()` in `bun test` (no server) · Web: Vitest + React Testing Library (jsdom) · Database: `flamboyan_fsam_be_test` (track test database, never production)
- Accounts per role: test tokens from `encryptAccess` in the route tests (`forecast:read`)
- Tools: `bun test` (API), Vitest 4 (web). No browser run: the testing policy needs the user's yes first; the end stop offers it.

## Black box

The change adds no endpoint, form, permission, or state. The screen states (loading, error, empty) do not change.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC23 | main | Build the FG response: PERCENTAGE M1 1,000 and M2 900, Toko 120, Gudang 160, stock 500 | Gross 1,280 and 1,180; final 780 and 1,180; Total Fc 1,960; Total Demand 2,110; Need Produce 780 | As expected | PASS | `apps/api/src/test/forecast/forecast.mapper.test.ts` → "AC23: adds Toko and Gudang to gross of every PERCENTAGE month…" |
| BB2 | AC23 | main (screen) | Render the Forecast FG table with M2 `safety_addition` 280 | "+Toko 120" and "+Gudang 160" under M2 | As expected | PASS | `apps/web/src/test/forecast/components/columns.test.tsx` → "shows the Toko and Gudang note under each Percentage month…" |
| BB3 | AC24 | boundary | Stock 2,000, PERCENTAGE M1 and M2 | Final 0 and 460; surplus 720 | As expected | PASS | `forecast.mapper.test.ts` (AC24 lines) |
| BB4 | AC25 | negative | M1 PERCENTAGE, M2 no row, M3 MODEL; an FG Others with PERCENTAGE rows | Only M1 gets 280; Others 0 in every month | As expected | PASS | `forecast.mapper.test.ts` → "AC25: …"; `forecast.safety-addition.test.ts` (Others case) |
| BB5 | AC25 | negative (screen) | Render a month with `safety_addition` 0 | No note under that month | As expected | PASS | `columns.test.tsx` (same test, Jan 2026 has no note) |
| BB6 | AC26 | main | FINALIZED period, PERCENTAGE M1–M3, p 20 → 30 through the list and detail | Gudang 160 → 240 in all months; no forecast row changes | As expected (Toko 0: no Outlet file in tests) | PASS | `apps/api/src/test/forecast/forecast.safety-addition.test.ts` → "AC26: a FINALIZED period shows Gudang 160 → 240…" |
| BB7 | AC27 | main | FG PERCENTAGE 100/100/100, Toko 3, stock 150, recipe 2 | FG 0, 56, 103; RM need 0, 112, 206; RM safety 18 | As expected | PASS | `apps/api/src/test/forecast/rm/rm-planning.read.test.ts` → "AC27: …" |
| BB8 | AC28 | negative | Anchor member and `RM_ENGINE` RM with Toko and Gudang | Projection equal with and without them | As expected | PASS | `apps/api/src/test/forecast/rm/anchor-group/anchor-group.read.test.ts` → "AC28: …"; `rm-planning.read.test.ts` → "AC28: …" |
| BB9 | AC29 | negative | M1 MODEL 1,000, M2 PERCENTAGE 900, stock 500 | Final 500 and 1,180; Need Produce 500; Total Demand 1,680; the sort uses 500 | As expected (mapper with Toko 120; list and sort with Toko 0) | PASS | `forecast.mapper.test.ts` → "AC29: …"; `forecast.safety-addition.test.ts` → "AC29 (Gudang only): …"; `recipe-bom.shared.test.ts` → "AC29: …" |
| BB10 | AC30 | boundary | Window from January 2027; December 2026 issuance 900, p 20 | Gudang 180; gross 1,080 and 1,130 in list, detail, and BOM | As expected | PASS | `forecast.safety-addition.test.ts` → "AC30: …"; `recipe-bom.shared.test.ts` → "AC30: …" |
| BB11 | AC12 | main (screen) | Tooltip of M2 and M1 | M2: "Safety Stock Gudang (20% × Sales M−1, nilai M1)"; M1 without the suffix | As expected | PASS | `apps/web/src/test/forecast/components/forecast-components.test.tsx` (2 tests) |
| BB12 | – | main (report) | FG CSV and print headers | "SS TOKO (PER BULAN)", "SS GUDANG (PER BULAN)" | As expected | PASS | `packages/shared/src/forecast/forecast-report.test.ts`; `forecast-print.test.ts`; `apps/api/src/test/outlet/safety-stock/safety-stock.service.test.ts` |
| BB13 | – | permission | GET list and detail without a token / without `forecast:read` | 401 / 403 unchanged | As expected | PASS | `apps/api/src/test/forecast/forecast.routes.test.ts` (existing 401/403 cases, green in the full run) |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR24 | `apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts:122` | `f?.model_used === "PERCENTAGE"` true (adds) and false (no row, MODEL) | `forecast.mapper.test.ts` → AC23, AC25, AC29, example 1 | PASS | RED proof: 5 fail before T7 |
| WB2 | BR24 | `forecast.mapper.utils.ts:74-83` | `!isOthers && hasPercentageMonth` both sides | `forecast.mapper.test.ts` → `resolveFgSafetyAddition` table (5 rows) | PASS | |
| WB3 | BR24 (Need Produce) | `apps/api/src/modules/application/forecast/internal/forecast.read.shared.ts:245` | sort reads the M1 row only | `forecast.safety-addition.test.ts` → "AC29 … sorts by 500, not 780"; the 2 existing sort tests | PASS | |
| WB4 | BR25 | `forecast.read.shared.ts:475`, `:570` | live on read; `hasPercentageMonth` from window-bounded rows (`:427-433`) | `forecast.safety-addition.test.ts` → "AC26 …" | PASS | RED proof: 6 fail on the fork SHA |
| WB5 | BR26 | `apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts:169-172` | anchor member (none) and regular FG (per month) | `recipe-bom.shared.test.ts`, `rm-planning.read.test.ts`, `anchor-group.read.test.ts`, `recipe-bom.paired-gross.test.ts` | PASS | RED proof: 7 fail on the fork SHA |
| WB6 | BR27 | `apps/web/src/features/forecast/components/forecast-month-cell.tsx:47-55`, `columns.tsx:228` | note when `safety_addition > 0`; `isFirstMonth` suffix | `columns.test.tsx`; `forecast-components.test.tsx` | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-04-forecast-safety-all-months-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-12-04-forecast-safety-all-months-fe-security.md` | 0 | PASS |

CODE review (another model family): `codex:gpt-6-luna` (medium), round 1 (5 slices) with 2 low findings, both
fixed; round 2 (delta) APPROVED on `004d6be5b`. Records `docs/reviews/2026-12-04-forecast-safety-all-months-code-branch-r1.md`, `…-code-branch-r2.md`.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | full API run | `recipe-bom.paired-gross.test.ts:96` asserted the old M2 value; the plan grep missed it | BE | fixed in `91cc630fc` |
| Q2 | low | integration | The FE columnIds print test asserted the old `@erp/shared` label | FE | fixed in `8b1f92f96` |
| Q3 | low | CODE r1 | Two stale "M1 only" comments | BE | fixed in `039a989ed` |
| Q4 | low | `check:security` | The be evidence file had no exact `Status: PASS` line | BE | fixed in `039a989ed`, `0ff62d04e`; fe Re-review `aadbe8c24` |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: solo (claude:opus), 2026-12-04. Black box sign-off (solo mode): pending user.
