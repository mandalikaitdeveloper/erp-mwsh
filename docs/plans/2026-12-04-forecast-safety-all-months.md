# Plan: Forecast safety stock in every month

Date: 2026-12-04 · Branch: `feature/forecast-safety-all-months` (flow §2.0) · Tier: Standard
Modules: [forecast / fg-safety-stock](../modules/forecast/fg-safety-stock/README.md)

## Change brief

Safety Stock Toko and Gudang go only into Forecast M1 today. After this change, every PERCENTAGE
month of a regular FG gets the same Toko and Gudang as M1, live on read. The change reaches
Forecast FG, reports, Recipe BOM, materials, Forecast RM, and Recommendation. Need Produce stays
the M1 final. Rules: README → BR24–BR27, AC23–AC28. Worked examples: `ui.md` → "Safety Stock Toko
and Gudang in every month". Flow and caller list: `flow.md` → "Toko and Gudang per month".
Contract: `api.md` → Contract changes (2026-12-04, value meaning, two report labels).

Codebase findings: the addition sits at index 0 only (`internal/forecast.mapper.utils.ts:120`);
`resolveFgSafetyAddition` reads the M1 `model_used` (`:73-82`); the read callers are
`internal/forecast.read.shared.ts:466-474`, `:570`, and `recipe/recipe-bom.shared.ts:163-171`;
`allocateStock` gives Need Produce as `final[0]` (`apps/api/src/lib/planning/forecast.stock-allocation.utils.ts:39`).
No Prisma schema change and no `@erp/shared` schema change: the inspected model is `Forecast`
(`model_used` per month row); `ResponseForecastSchema` month `safety_addition` already exists
(`packages/shared/src/forecast/forecast.schema.ts:101`).

Non-goals: a stored addition; a new formula; MODEL or Others rules; Need Produce; the Need
Produce sort path (`internal/forecast.read.shared.ts:244`); a new report column.

User risk decision (README → Clarifications 2026-12-04): the buffer counts once per month, against
the MRP practice of netting it once.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA. Solo mode: one developer holds every
position; the orchestrator session runs the self-review and hand-off rows.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | solo | T1–T3 | Ready stop passed (2026-12-04); `ui.md` delta with worked examples | ARC (solo) |
| ARC | solo | T4–T6, T16–T17 | Start bundle approved; `self-review ARC` row; approval commit is the hand-off SHA. Records: module docs `implemented`, method-scope BR3 text, PRD row | BE, FE; after T16: QA |
| BE | solo (executor `claude:haiku`) | T7–T11 | `be` tasks in the ledger; affected tests and API typecheck green; security evidence file | ARC for records |
| FE | solo (executor `claude:haiku`) | T12–T15 | `fe` tasks in the ledger; affected tests and web typecheck green; security evidence file | ARC for records |
| QA | solo | T18–T21 | CODE branch review `APPROVED`; QA report PASS; sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/forecast/fg-safety-stock/README.md` (BR24–BR27, AC23–AC30), `ui.md` delta | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-12-04 (commit `6e0c35d1d`, `5ddf8974d`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR24–BR27 has an AC; AC25, AC28, and AC29 are the negative cases; every example number checked with `allocateStock` (`/tmp/forecast-safety-all-months/check.ts`) | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off to ARC with the T1 commits. SA stops | T2 |
| T4 | docs | ARC | docs | `docs/modules/forecast/fg-safety-stock/{flow,api}.md` delta, this plan | `feature-design`, `module-documentation` | – | Combined DESIGN+PLAN review `APPROVED` (Codex, cap 2) | T3 |
| T5 | docs | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC`: plan checklist; no two tracks share a path; every BR and AC maps to a Verification | T4 |
| T6 | docs | ARC | hand-off | – | none (hand-off) | – | Approval commit `docs(plan): forecast-safety-all-months approved` is the fork SHA; next BE and FE. ARC stops | T5 |
| T7 | be | BE | service (mapper and callers) | `apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts`, `apps/api/src/modules/application/forecast/internal/forecast.read.shared.ts`, `apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts`, `apps/api/src/test/forecast/forecast.mapper.test.ts` | `backend-dev-flow`, `backend-testing` | A04, T01 | RED first in `forecast.mapper.test.ts`: AC23 (gross 1,280 and 1,180; final 780 and 1,180; Total Fc 1,960; Total Demand 2,110; Need Produce 780; `safety_addition` 280 on both months), AC24 (final 0 and 460, surplus 720), AC25 (a month without a row and a MODEL month get 0), AC29 (M1 MODEL, M2 PERCENTAGE: final 500 and 1,180; Total Demand 1,680; FG fields 120 and 160; `safety_addition` 0 in M1 and 280 in M2), and `ui.md` example 1 (final 0, 960, 1,230, 1,380). Change the old "M2 gets no addition" expectation to BR24. Then N1 and N2 in the source. `bun test apps/api/src/test/forecast/forecast.mapper.test.ts`; `bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | tests (read) | `apps/api/src/test/forecast/forecast.safety-addition.test.ts`, `apps/api/src/test/forecast/forecast.routes.test.ts` | `backend-testing` | T01 | New cases: list and detail return `safety_addition` 280 for M1–M3 of a PERCENTAGE FG; AC26 (FINALIZED, p 20 → 30: Gudang 240 in all three months, no forecast row changes); an FG Others gets 0 in every month; AC29 through the list (M2 gets 280, M1 gets 0) and through `sortBy=need_produce` (the FG sorts by 500, not 780); AC30 (window from January 2027: Gudang 180 from December 2026 issuance, gross 1,080 and 1,130); the 2 existing Need Produce sort tests stay green unchanged. RED proof per N4. `bun run --cwd apps/api test src/test/forecast/forecast.safety-addition.test.ts src/test/forecast/forecast.routes.test.ts`; `bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | tests (BOM) | `apps/api/src/test/forecast/recipe/recipe-bom.shared.test.ts`, `apps/api/src/test/forecast/rm/rm-planning.read.test.ts`, `apps/api/src/test/forecast/rm/anchor-group/anchor-group.read.test.ts` | `backend-testing` | T01 | New cases: AC27 (FG final 0, 56, 103; RM need 0, 112, 206; RM safety 18); AC28 (an anchor member projection is equal with and without Toko and Gudang in every month; an `RM_ENGINE` RM is unchanged); AC29 through the BOM projection (M1 MODEL gets no addition, M2 PERCENTAGE gets 280); AC30 through the BOM projection (gross 1,080 and 1,130). Change an existing expectation only when its FG has a PERCENTAGE M2 or later row, and name the BR24 reason in the test. RED proof per N4. `bun run --cwd apps/api test src/test/forecast/recipe/recipe-bom.shared.test.ts src/test/forecast/rm/rm-planning.read.test.ts src/test/forecast/rm/anchor-group/anchor-group.read.test.ts`; `bun run --cwd apps/api typecheck` | T8 |
| T10 | be | BE | shared report labels | `packages/shared/src/forecast/forecast-report.ts`, `packages/shared/src/forecast/forecast-report.test.ts`, `apps/api/src/test/reports/forecast-reports.service.test.ts`, `apps/api/src/test/outlet/safety-stock/safety-stock.service.test.ts` (header expectation at `:185`) | `backend-dev-flow`, `export-csv`, `print-report` | H06 | RED first: CSV header shows `SS TOKO (PER BULAN)` and `SS GUDANG (PER BULAN)`. `bun run --cwd apps/api test src/test/outlet/safety-stock/safety-stock.service.test.ts`; `cd packages/shared && bun test src/forecast/forecast-report.test.ts`; `bun run --cwd packages/shared gate`; `bun run --cwd apps/api test src/test/reports/forecast-reports.service.test.ts`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | T6 |
| T11 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and API typecheck green; `docs/reviews/2026-12-04-forecast-safety-all-months-be-security.md`; ledger row `self-review BE` | T9, T10 |
| T12 | fe | FE | ui (text and month cell) | `apps/web/src/features/forecast/components/forecast-periods-header.tsx`, `forecast-month-cell.tsx`, `columns.tsx`, `forecast-safety-hints.ts`, `forecast-print.ts`, `apps/web/src/features/forecast/settings/components/operational-settings-section.tsx` | `frontend-dev-flow`, `frontend-ui`, `print-report` | DS-W, F002 | The 8 rows of `ui.md` → "Text changes" match the components word for word. `visual: /forecast` (screenshot by the orchestrator in QA) | T6 |
| T13 | fe | FE | tests | `apps/web/src/test/forecast/components/columns.test.tsx`, `index.test.tsx`, `forecast-print.test.ts`, `apps/web/src/test/forecast/others/components/columns-scope.test.tsx`, `apps/web/src/test/forecast/settings/components/global-settings-panel.test.tsx` | `frontend-testing` | FT02 | RED first: a row with `safety_addition` 280 in M2 shows "+Toko 120" and "+Gudang 160" under M2 (AC23, BR27); a month with `safety_addition` 0 shows no note (AC25); the new legend and print labels. `bun run --cwd apps/web test:ui src/test/forecast`; `bun run --cwd apps/web test:logic src/test/forecast`; `bun run --cwd apps/web typecheck` | T12 |
| T14 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and web typecheck green; `docs/reviews/2026-12-04-forecast-safety-all-months-fe-security.md`; ledger row `self-review FE` | T13 |
| T15 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `feature/forecast-safety-all-months-fe` settled; next ARC for records. FE stops | T14 |
| T16 | docs | ARC | docs | `docs/modules/forecast/fg-safety-stock/{README,flow,api,ui}.md` (proposed → implemented; BR4 and AC12 text), `docs/modules/forecast/method-scope/README.md` (BR3 per month), `docs/modules/forecast/method-scope/api.md:12`, `docs/prd/README.md` | `module-documentation` | – | Links resolve; no "proposed" left for BR24–BR27; committed before the CODE branch review. No endpoint change, so no Postman change | T11, T15 |
| T17 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA. ARC stops | T16 |
| T18 | qa | QA | black box | `docs/qa/2026-12-04-forecast-safety-all-months.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC23–AC30 with the worked-example numbers of `ui.md`; every row PASS | T17 |
| T19 | qa | QA | white box | `docs/qa/2026-12-04-forecast-safety-all-months.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR24–BR27 with `path:line` and its test; security evidence files PASS; CODE branch review `APPROVED` | T17 |
| T20 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` | T18, T19 |
| T21 | qa | QA | hand-off | `docs/qa/2026-12-04-forecast-safety-all-months.md` → Sign-off | none (hand-off) | – | Sign-off, then `branch-finish`; end stop. QA stops | T20 |

T11 is the BE hand-off as well: the track branch `feature/forecast-safety-all-months-be` settles,
next ARC for records.

Notes:
- N1: `internal/forecast.mapper.utils.ts:120` sets `safetyAdditionQty = index === 0 ? m1Addition : 0`.
  T7 changes it to the addition when that month's row has `model_used` PERCENTAGE, else 0. A month
  without a row gets 0 (BR24), also in the preview path.
- N2: `resolveFgSafetyAddition` (`internal/forecast.mapper.utils.ts:73-82`) takes `m1ModelUsed`.
  T7 changes the scope to "any window month row is PERCENTAGE" and updates every caller in the
  same commit, so the typecheck stays green: `forecast.read.shared.ts:244` (Need Produce sort: pass
  whether the M1 row is PERCENTAGE, because Need Produce is M1 only), `:466-474` (list), `:570`
  (detail), and `recipe/recipe-bom.shared.ts:169-171` (BOM).
- N3: BOM path `recipe/recipe-bom.shared.ts:181-182` replaces only index 0 for a Model M1
  (`modelSafety.m1Read`). A PERCENTAGE FG has no `modelSafety`, so the per-month gross of N1 flows
  into `allocateBomForecast` unchanged. Anchor members keep `NO_SAFETY_ADDITION` (`:169`).
- N4: T8 and T9 add tests after T7 changed the source. The orchestrator proves RED: it copies each
  new test file into a detached worktree at the fork SHA, runs it, and records the failing cases in
  the ledger. A new case that passes there is a finding (it does not test BR24).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| be | `claude:haiku` | `feature/forecast-safety-all-months-be` | `apps/api/src/modules/application/forecast/internal/forecast.{mapper.utils,read.shared}.ts`, `apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts`, `apps/api/src/test/forecast/`, `apps/api/src/test/reports/forecast-reports.service.test.ts`, `apps/api/src/test/outlet/safety-stock/safety-stock.service.test.ts`, `packages/shared/src/forecast/forecast-report{,.test}.ts`, `docs/reviews/2026-12-04-forecast-safety-all-months-be-security.md` | `apps/web/`, `docs/modules/` |
| fe | `claude:haiku` | `feature/forecast-safety-all-months-fe` | `apps/web/src/features/forecast/`, `apps/web/src/test/forecast/`, `docs/reviews/2026-12-04-forecast-safety-all-months-fe-security.md` | `apps/api/`, `packages/`, `docs/modules/` |
| docs | orchestrator (`claude:opus`) | `feature/forecast-safety-all-months`, after the tracks merge | `docs/modules/forecast/`, `docs/prd/README.md`, this plan's ledger | `apps/*/src/`, `packages/` |
| qa | orchestrator (`claude:opus`) | `feature/forecast-safety-all-months`, after the records commit | `docs/qa/2026-12-04-forecast-safety-all-months.md`, `docs/reviews/`, this plan's ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (Full execution; user 2026-12-04)
- Transport: `orca` (user 2026-12-04)
- Orchestrator: `claude:opus` (this session)
- Doc author: `claude:opus` (this session)
- Doc reviewer: `codex:gpt-6-luna` (effort medium)
- Main executor: `none` (no contract track; Standard tier without a schema change)
- Parallel executors: `be = claude:haiku; fe = claude:haiku` (user decision 2026-12-04, after the roster.md:99 risk was shown; the orchestrator opens every test file and reruns each Verification)
- Code reviewer: `codex:gpt-6-luna` (effort medium; slices of at most 5 files)
- Review cap: 2 rounds (flow §7, Standard)
- Finish: push + draft PR to `main` + CI check
- GitHub tracking: no
- Team mode: solo
- Positions: `SA=solo; ARC=solo; BE=solo; FE=solo; QA=solo`
- QA report: `docs/qa/2026-12-04-forecast-safety-all-months.md`
- Contract SHA: `n/a` (no contract lock)
- Fork SHA (track worktrees start here): `6834794bb`
- Base commit: `c668a9b10` (`origin/main`)
- Environment per track: be = worktree `../forecast-safety-all-months-be`, dev DB `flamboyan_fsam_be`, test DB `flamboyan_fsam_be_test`, test Redis `127.0.0.1:6380` index 15 (every 6379 index was in use), no API or Vite port; fe = worktree `../forecast-safety-all-months-fe`, Vitest only, no database
- Orca run: `run_703252719a5f`

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus | `5ddf8974d` | `bun /tmp/forecast-safety-all-months/check.ts` | 0 | Every BR24–BR27 has an AC; AC25, AC28 negative; all example numbers match `allocateStock` |
| review PLAN r1 | T4 | codex:gpt-6-luna (medium) | `ea634106e` | `codex exec -s read-only` | 0 | REVISE: F1, F3 medium, F2 low; all accepted (`docs/reviews/2026-12-04-forecast-safety-all-months-plan-r1.md`) |
| review PLAN r2 | T4 | codex:gpt-6-luna (medium) | `d6fe88204` | `codex exec -s read-only` | 0 | APPROVED (`docs/reviews/2026-12-04-forecast-safety-all-months-plan-r2.md`) |
| self-review ARC | – | claude:opus | `d6fe88204` | plan checklist | 0 | Every task has Owner, REQUIRED SKILL, Rules, Verification; be and fe share no path; BR24–BR27 and AC23–AC30 map to T7–T10, T13, T18; no schema or permission change |
| smoke O3 | – | claude:haiku (Orca 1.4.288, claude 2.1.332) | `6834794bb` | `worker-start --agent claude --model haiku` (dispatch `ctx_d53bfdc14345`) | 0 | worker_done succeeded; HEAD 6834794bb, clean tree |
| baseline be | – | claude:opus | `6834794bb` | scoped `bun run --cwd apps/api test` on the 8 be test files | 0 | 269 pass, 0 fail |
| T7 | T7 | claude:haiku (Orca `ctx_b8466fb0b23a`) | `6834794bb` → `2e1538139` | mapper test; API typecheck (8 GB heap) | 0 | RED 5 fail (AC23, AC24, AC29, example 1, helper); GREEN 30 pass. Orchestrator rerun: 30 pass, tsc 0. Queries window-bounded (`forecast.read.shared.ts:427-433`, `recipe-bom.shared.ts:123-127`). AC25 is a guard, not RED |
| T12–T14 | T12, T13, T14 | claude:haiku (Orca `ctx_f9bc582a66cd`) | `6834794bb` → `51c4a53d7`, `61623cdc4`, `25a72e937` | test:ui, test:logic `src/test/forecast`; web typecheck | 0 | RED ui 6 fail, logic 2 fail; GREEN ui 759, logic 830. Orchestrator rerun: ui 759, logic 830, tsc 0. Tests assert rendered text in the M2 cell. Open: the columnIds print test keeps `DI M1` from `@erp/shared` until T10; fix dispatch after integration |
| T8 | T8 | claude:haiku (Orca `ctx_244bb07d4973`) | `2e1538139` → `8cee856c6` | safety-addition + routes tests; API typecheck | 0 | GREEN 123 pass (orchestrator rerun 123 pass). RED proof N4 on fork SHA (detached worktree): 6 new cases fail, Others guard passes. Numbers adapted to Toko 0 (no Outlet file in tests); 280 covered by T7 mapper tests |
| T9 | T9 | claude:haiku (Orca `ctx_6d24dc52abc6`) | `8cee856c6` → `1003a275d` | recipe-bom, rm-planning, anchor-group tests; API typecheck | 0 | GREEN 105 pass (orchestrator rerun 105). RED proof N4: 7 fail on fork SHA; AC28 guards pass (unchanged behavior). 4 old expectations changed, each with a PERCENTAGE M2 row (BR24) |
| T10–T11 | T10, T11 | claude:haiku (Orca `ctx_1d8fa608e92f`) | `1003a275d` → `8b7716155`, `2128944da` | shared test + gate; reports and outlet SS tests; turbo typecheck api+web | 0 | RED on old labels; shared 9/9, gate 2246 pass; API 24/24; typecheck 0. BE security evidence: no finding |
| integrate | – | claude:opus | `7ee95b7bd` → `c22f12270` | `git merge --no-ff` be, fe | 0 | No conflict |
| fix fe | T13 | claude:haiku (Orca `ctx_b6bfe77ee72a`) | `c22f12270` → `8b1f92f96` | test:logic, test:ui `src/test/forecast`; web typecheck | 0 | The columnIds print test expected the old `@erp/shared` label; now `PER BULAN`. Orchestrator rerun 31 pass |
| fix be | T9 | claude:haiku (Orca `ctx_ad2c9802eb5e`) | `2128944da` → `91cc630fc` | recipe folder tests; API typecheck | 0 | Full API run found `recipe-bom.paired-gross.test.ts:96` (M2 PERCENTAGE, BR24) outside the plan files; expectations 900 → 1,180; 240 pass |
| records | T16 | claude:opus | → `e14ce40b2` | – | 0 | fg-safety-stock docs implemented; method-scope BR3 and api.md:12; PRD row `qa` |
| integrate | – | claude:opus | → `906033817` | `git merge --no-ff` be fix | 0 | Integrated head for the baseline and the CODE review |
| self-review BE | – | claude:haiku | `2128944da` | `backend-security-review` checklist | 0 | `docs/reviews/2026-12-04-forecast-safety-all-months-be-security.md`: no finding; exact `Status: PASS` was missing (L240), fixed in `0ff62d04e` |
| self-review FE | – | claude:haiku | `25a72e937` | `frontend-security-review` checklist | 0 | `docs/reviews/2026-12-04-forecast-safety-all-months-fe-security.md`: no finding; Re-review `aadbe8c24` |
| baseline O7 | – | claude:opus | `906033817` | check:bun; api gate; shared gate; api test (8,903 pass); parity --strict; web gate (4,268 pass); web test:ui; check:security | 0 except security | security FAIL: be evidence had no exact `Status: PASS` line (L240, no new lesson) |
| review CODE r1 | – | codex:gpt-6-luna (medium) | `906033817` | `codex exec -s read-only`, 5 slices | 0 | S2–S5 APPROVED; S1 2 low (stale comments), accepted (`docs/reviews/2026-12-04-forecast-safety-all-months-code-branch-r1.md`), no lesson |
| fix be | – | claude:haiku (Orca `ctx_15af04271369`) | `906033817` → `039a989ed`, `0ff62d04e` | API typecheck; mapper + recipe tests (76 pass); check:security | 0 | Comments fixed; be evidence `Status: PASS`; security PASS (37 files) |
| fix fe | – | claude:haiku (Orca `ctx_f4fb5381eed0`) | → `aadbe8c24` | check:security | 0 | fe Re-review recorded: PASS (38 files) |
| review CODE r2 | – | codex:gpt-6-luna (medium) | `004d6be5b` | `codex exec -s read-only`, delta | 0 | APPROVED (`docs/reviews/2026-12-04-forecast-safety-all-months-code-branch-r2.md`) |
| self-review QA | – | claude:opus | `004d6be5b` | `docs/qa/README.md` checklist | 0 | `docs/qa/2026-12-04-forecast-safety-all-months.md`: 13 BB, 6 WB PASS; black box sign-off pending user. Lessons: L420 (missed paired-gross owner); L240 (Status line); plan r1 F3 is the L420 class |
