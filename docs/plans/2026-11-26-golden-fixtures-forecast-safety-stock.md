# Golden fixtures for the Forecast FG MODEL safety stock (#431)

Branch: `feature/golden-fixtures-forecast-safety-stock` · Tier: Standard (one `be` track in the
`forecast` module, plus rule docs, skills, and one CI check) · Team mode: solo · Issue: #431
(absorbs #437). Platform change: test fixtures and a testing rule, no product feature. No module
folder and no `docs/prd/README.md` row; discovery and design go to this plan.

## Design

ADR: `docs/architecture/0019-golden-fixtures.md` (folder `apps/api/src/test/golden/`, JSON data,
pure helper `resolveModelSafetyStock`, runner with precision per field, arch shape test,
`check:golden` diff and label check, CI step in the `positions` job, rule T13). Platform change: no
module folder.

## Change brief

Add one golden fixture set for the Forecast FG MODEL safety stock chain (BR1–BR10), with
hand-computed values that the user approved (AC1–AC13). Move the run composition into one pure
helper so the fixture tests the defaults and the 2-decimal SS ratio rounding (BR19, no formula
change). Add the shape check (arch test), the diff and label check (`check:golden`), the CI step,
and rule T13. Replace the implementation calls in the prodev expected safety (BR20).

- Inspected, no change: `schema.prisma`, `@erp/shared`, endpoints, permission keys. No contract
  lock (flow §6.2 step 1).
- Behavior: no stored or returned value changes. T7 is a refactor; the existing FG run tests keep
  their expectations.
- Non-goals: as in Discovery → Problem and impact. `rm-forecast.run.shared.ts:429` rounds the RM
  SS ratio the same way; the RM chain is out of the pilot (Q2).

## Per position

Hand-off order: SA → ARC → BE → ARC (records) → QA. Solo mode: one holder in every position. FE is
`n/a` (no frontend track).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stops passed (`0a28e8836`, `a99dd3117`); SA hand-off note in `### Ready` | ARC (Mikael Aditya N) |
| ARC | Mikael Aditya N | T4–T5, T15–T16 | Start bundle approved, `self-review ARC` row, approved plan commit as hand-off SHA. Records: T13 rule docs, ADR 0019 `Accepted` | BE (Mikael Aditya N); after T16: QA (Mikael Aditya N) |
| BE | Mikael Aditya N | T6–T14 | `be` tasks in the ledger, affected tests, `check:arch`, API type check, `test:scripts` green, security self-review | ARC (Mikael Aditya N) for records |
| QA | Mikael Aditya N | T17–T18 | CODE branch review `APPROVED`, no open high or medium finding, sign-off in the end stop | User (end stop) |

The full gate (`backend-verify`) runs once on the final commit in `branch-finish` §2.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | this plan → `## Discovery` | `feature-discovery` | – | Ready stops recorded 2026-11-26 (`0a28e8836`, `a99dd3117`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA` copied from the `### Ready` hand-off note | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in `### Ready`, next ARC. SA stops | T2 |
| T4 | docs | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist; every BR and AC maps to a Verification (N1) | T3 |
| T5 | docs | ARC | hand-off | – | none (hand-off) | – | Approved plan commit `docs(plan): golden fixtures approved` is the hand-off SHA; next BE (Mikael Aditya N) | T4 |
| T6 | be | BE | lib helper | `apps/api/src/lib/planning/forecast.formula.utils.ts`, `apps/api/src/test/forecast/forecast.formula.utils.test.ts` | `backend-dev-flow`, `backend-testing` | A08, A09, D07, T06 | `bun run --cwd apps/api test src/test/forecast/forecast.formula.utils.test.ts` fails first (missing export), then green: Z null gives 1.65, lead time null gives 30, lead time 0 stays 0 (see N2); `bun run --cwd apps/api check:arch` | T5 |
| T7 | be | BE | service | `apps/api/src/modules/application/forecast/internal/forecast.run.shared.ts` | `backend-dev-flow`, `backend-testing` | A04, A09, T05 | Refactor, no new test: `bun run --cwd apps/api test src/test/forecast/` green with no changed expectation (AC21, BR19; covers the AC11 400 and skip paths in `forecast.run.shared.test.ts` and `forecast.service.test.ts`); `bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | tests | `apps/api/src/test/golden/model-safety-stock.json`, `apps/api/src/test/golden/model-safety-stock.golden.test.ts`, `apps/api/src/test/forecast/forecast.run.golden-storage.test.ts` | `backend-testing`, `backend-database` | T04, T06, T13 | `bun run --cwd apps/api test src/test/golden/` green with AC1–AC13 as cases, tags of AC17, inventory of AC18; mutation check AC19: `leadTimeFactor` returns LT ÷ 30, the AC2, AC3, AC13 cases fail; revert; ledger row records the run (N3). `bun run --cwd apps/api test src/test/forecast/forecast.run.golden-storage.test.ts` green: the `stored` values of AC2, AC5, AC7, AC8, AC10 equal the written rows (BR8, N6) | T7 |
| T9 | be | BE | tests | `apps/api/src/test/arch/golden-fixtures.arch.test.ts` | `backend-testing` | T05, T13 | Fails first against planted bad sets in `/tmp/golden-fixtures/` (a `.data.ts` file, a case without approver, a repeated `id`, an unknown BR ID, a missing tag): AC14, AC15, AC17; then `bun run --cwd apps/api check:arch` green on the real folder (N4) | T8 |
| T10 | be | BE | script | `scripts/check-golden-fixtures.ts`, `scripts/__tests__/check-golden-fixtures.test.ts`, `package.json` (`check:golden`) | `backend-testing` | T05, T13 | `bun test scripts/__tests__/check-golden-fixtures.test.ts` fails first, then green: new case with `change_reason` and `approved_on` passes, new case with an empty `change_reason` fails (BR15a); changed case without new `change_reason` and `approved_on` fails (AC20); removed case fails, retired case passes (AC23); folder change without the label fails when `--labels` is given, passes with it, no folder change needs no label (AC16); a label `x'; touch /tmp/golden-fixtures/pwn; '` is read as data from `--labels-env` and creates no file (F1); `bun run typecheck:scripts`; `bun run check:golden` exits 0 on this branch | T8 |
| T11 | be | BE | ci | `.github/workflows/sop-gate.yml` | `backend-testing`, `backend-security-review` | T13 | `bun run check:workflow`; `bun run test:scripts`; the new step has no `${{` inside its `run:` block (labels, SHAs, refs only through `env:`); diff shows `labeled` and `unlabeled` in the `pull_request` types and one step in `positions` that runs the base copy of the script and skips when it is missing (N5); CI result is a QA case while billing blocks CI | T10 |
| T12 | be | BE | tests | `apps/api/src/test/prodev/forecast/forecast.service.test.ts` | `backend-testing` | T06 | `bun run --cwd apps/api test src/test/prodev/forecast/` green; `rg -n -e resolveMae -e leadTimeFactor -e safetyStockQty apps/api/src/test/prodev/forecast/forecast.service.test.ts` finds nothing (AC22, BR20) | T5 |
| T13 | be | BE | self-review | `docs/reviews/2026-11-26-golden-fixtures-forecast-safety-stock-security.md` | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; security evidence file for the `forecast.run.shared.ts` and workflow diff; ledger row `self-review BE` | T6–T12 |
| T14 | be | BE | hand-off | – | none (hand-off) | – | Last `be` commit SHA; next ARC (Mikael Aditya N) for records | T13 |
| T15 | docs | ARC | docs | `.agents/skills/backend-dev-flow/references/rules/testing.md`, `.agents/skills/backend-dev-flow/references/rules.md`, `.agents/skills/backend-testing/SKILL.md`, `docs/conventions/testing-policy.md`, `.agents/skills/branch-finish/SKILL.md`, `docs/ai-development-flow.md` (§8.2 table), `docs/conventions/check-conventions.md`, `docs/architecture/0019-golden-fixtures.md`, `docs/architecture/README.md` | `module-documentation`, `backend-dev-flow` | – | T13 rule row with gate `machine` (BR18); `bun run check:workflow`; `bun run test:scripts`; ADR 0019 and its README row `Accepted`; committed before the CODE branch review | T14 |
| T16 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA (Mikael Aditya N). ARC stops | T15 |
| T17 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | CODE branch review by `codex:gpt-6-luna` `APPROVED` (cap 2); every finding has a status; ledger row `self-review QA` | T16 |
| T18 | qa | QA | hand-off | – | none (hand-off) | – | Sign-off in the end stop, then `branch-finish` (with `bun run check:golden`). QA stops | T17 |

Notes:
- N1: BR → task map. BR1–BR10, BR11, BR12, BR16, BR17 → T8; BR19 → T6, T7; BR14 → T9; BR13,
  BR15, BR15a, BR15b → T10, T11; BR8 → T8 (storage test); BR20 → T12; BR18 → T15. AC1–AC13, AC17–AC19 → T8; AC14, AC15 → T9;
  AC16, AC20, AC23 → T10 (AC16 CI part: T11 and QA); AC21 → T7; AC22 → T12.
- N2: today `forecast.run.shared.ts:182-183` reads `Number(fg.forecast_param?.z_value ?? 1.65)` and
  `fg.forecast_param?.lead_time ?? 30`. T6 keeps `??`, so 0 is not replaced. The run converts the
  Decimal to a number before the call (ADR 0019 Decision 3).
- N3: the mutation in T8 is a local probe. It is never committed; the ledger records the failing
  case IDs and the revert.
- N4: the arch test takes the folder as a parameter so that its negative cases read
  `/tmp/golden-fixtures/` (AGENTS.md coding guideline 8). The real run reads
  `apps/api/src/test/golden/`.
- N5: the step runs `bun scripts/check-golden-fixtures.ts --base "$BASE_SHA" --head "$HEAD_SHA"
  --labels-env PR_LABELS` from the base checkout, like the positions step (`sop-gate.yml:115-130`).
  `BASE_SHA`, `HEAD_SHA`, and `PR_LABELS` come only from `env:` (ADR 0019 Decision 7, review F1).
- N6: `processRunChunk` (`forecast.run.shared.ts:304`) is exported and takes `rowsByFg` and
  `safetyStockSeeds` as arguments, so the storage test sets the seed `ss_qty` 20.625 and the AC10 rows
  directly, with no engine run. It uses a unique FG prefix and scoped cleanup (T06).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| be | this session (`claude:opus-5.5`) | `feature/golden-fixtures-forecast-safety-stock` | `apps/api/src/lib/planning/forecast.formula.utils.ts`, `apps/api/src/modules/application/forecast/internal/forecast.run.shared.ts`, `apps/api/src/test/forecast/forecast.formula.utils.test.ts`, `apps/api/src/test/golden/`, `apps/api/src/test/forecast/forecast.run.golden-storage.test.ts`, `apps/api/src/test/arch/golden-fixtures.arch.test.ts`, `apps/api/src/test/prodev/forecast/forecast.service.test.ts`, `scripts/check-golden-fixtures.ts`, `scripts/__tests__/check-golden-fixtures.test.ts`, root `package.json`, `.github/workflows/sop-gate.yml`, `docs/reviews/2026-11-26-golden-fixtures-forecast-safety-stock-security.md` | `apps/web/`, `packages/`, `apps/api/prisma/`, `.agents/` |
| docs | plan owner (ARC, this session) | same branch, after T14 | the T15 files, this plan's ledger | `apps/`, `packages/`, `scripts/` |
| qa | QA (this session) | same branch, after T16 | review records in `docs/reviews/`, this plan's ledger | `apps/`, `packages/` |

## Execution Context

- Execution mode: `1` (Full execution; user, start bundle 2026-11-26)
- Transport: `orca` (Orca session; reviewers launch with `worker-start`, L274, L277)
- Orchestrator: `none` (inline)
- Doc author: this session (claude:opus-5.5)
- Doc reviewer: `codex:gpt-6-luna`, effort high (one DESIGN+PLAN review, Standard)
- Main executor (contract, or the only track; solo: may also run `be`): this session, `claude:opus-5.5` (user, start bundle 2026-11-26)
- Parallel executors: `be = none (Main executor); fe = none`
- Code reviewer: `codex:gpt-6-luna`, effort high
- Review cap: 2
- Finish: `push + draft PR + CI check`
- GitHub tracking: `yes` (user, start bundle 2026-11-26)
- Team mode: `solo`
- Positions: `SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=n/a; QA=Mikael Aditya N`
- QA report: `n/a — solo Standard change with no endpoint, screen, or form change (docs/qa/README.md)`
- Contract SHA: `n/a` (no contract lock)
- Fork SHA: `n/a` (inline, one branch)
- Base commit: `a3e15cb8f`
- Environment per track: the worktree `apps/api/.env.test` and test Redis 6380 (ADR 0011)

## GitHub

- Milestone: #39
- Issues: be #479 (backlog issue #431)
- Branch cleanup: ask after merge (`delete_branch_on_merge` is off, `POLICY.md:41`)

## Discovery

### Problem and impact

- **Problem.** The expected values of a critical calculation can come from the implementation
  itself. Then a wrong formula passes its own test. The Forecast FG MODEL safety stock chain
  (`SS = Z × MAE × √(LT/30)` → SS ratio → Final Forecast M1 → Need Produce) has no literal,
  approved example set. One test computes its expected safety through the implementation
  (`apps/api/src/test/prodev/forecast/forecast.service.test.ts:60-66`).
- **Who has it.** The developers and reviewers of `apps/api`. Planning users read the result:
  Forecast FG, Need Produce, and the RM demand that follows from them.
- **Outcome.** One fixture set holds hand-computed cases for the MODEL safety stock chain. Each
  case names its business rule, its inputs, its intermediate values with each rounding step, its
  expected output, and its approval. A test runs the public calculation boundary against the set.
  A rule in the skills says where expected values come from and who approves a change.
- **Success signal.** A planted formula change (for example `√(LT/30)` → `LT/30`) fails the
  fixture test. A fixture case without a business rule reference or an approval fails the local
  gate. A PR that changes the fixture path without the approval label fails the CI check.
- **Non-goals.** No change to a business formula (#431 constraint). No PERCENTAGE method, no
  Others FG, no RM BOM conversion, no RM forecast run, no engine model selection, and no Safety
  Stock Toko in this pilot. No Prisma schema, migration, `@erp/shared` wire contract, endpoint,
  permission, or `apps/web` change. No new CI workflow (#431: extend `sop-gate.yml`).
- **Affected code.** `apps/api/src/lib/planning/forecast.formula.utils.ts` (one new pure helper, Q5),
  `apps/api/src/lib/planning/forecast.stock-allocation.utils.ts`,
  `apps/api/src/modules/application/forecast/internal/forecast.run.shared.ts:170-230,430-456`,
  `apps/api/src/test/forecast/`, `apps/api/src/test/prodev/forecast/forecast.service.test.ts` (Q7),
  `.github/workflows/sop-gate.yml`, `scripts/check-workflow.ts`,
  `.agents/skills/backend-dev-flow/references/rules/testing.md`,
  `.agents/skills/backend-testing/SKILL.md`, `docs/conventions/testing-policy.md`.

### Codebase findings

Inventory of literal examples and golden-style tests (#431 scope item 1), on `a3e15cb8f`:

- Exists, literal and tied to approved rows: `forecast.mapper.test.ts:201-204`
  (`warehouseSafetyStock` 800 × 20% = 160, 805 × 30% = 242, p 0 and sales 0 give 0). These are
  AC3 of `docs/modules/forecast/fg-safety-stock/README.md:91`. AC1–AC17 of that README name
  their test (`README.md:89-110`).
- Exists, literal, no business rule reference: `forecast.formula.utils.test.ts:8-38` covers 3 of
  the 13 exports: `normalizeEngineForecast`, `safetyStockRatio` (one leftover case),
  `resolveFinalForecast` (floor at 0; 1000 → 1100 and 950).
- Exists, literal, RM BOM: `recipe/recipe-bom.utils.test.ts` (round then floor per recipe line,
  Decimal, overflow guard, Window Safety Stock 145 and 150). Out of the pilot.
- Gap: `safetyStockQty`, `leadTimeFactor`, `resolveMae`, `systemRatio`,
  `isSystemRatioOutOfRange`, `effectiveRatio`, and `calculateNeedProduce` have no direct literal
  test. `prodev/forecast/forecast.service.test.ts:60-66` derives its expected safety from
  `runForecastEngine`, `resolveMae`, `leadTimeFactor`, and `safetyStockQty`.
- No file or folder in the repo uses the word "golden" except the A09 rule text
  (`.agents/skills/backend-dev-flow/references/rules/architecture.md:141-144`) and
  `apps/api/src/test/arch/calc-purity.arch.test.ts:2`. A09 already keeps
  `forecast.formula.utils.ts` and `forecast.stock-allocation.utils.ts` free of I/O and clock reads.
- Chain in the FG run (`forecast.run.shared.ts`):
  1. Engine output: `normalizeEngineForecast` per month (:178), MAE = `resolveMae` (:180).
  2. Defaults: `z_value` 1.65 and `lead_time` 30 when the FG has no forecast parameter (:182-183).
  3. `ssQty = safetyStockQty(z, mae, leadTimeFactor(useLeadTime, leadTimeDays))` (:184-185).
  4. `ssRatio = safetyStockRatio(ssQty, firstForecast)`, `sysRatio = systemRatio(...)` (:187-188).
  5. System ratio out of range: a targeted run throws 400; a bulk run skips the FG (:191-196).
  6. Intermediate rounding: `baseSsRatio = Math.round(ss_ratio × 100) ÷ 100` (:447), in the service,
     not in the pure file.
  7. Gross = `resolveFinalForecast(isActionable, base, baseSsRatio, addSsRatio, manualRatio)` (:449).
  8. Opening stock allocation in month order: `allocateStock` (:468-473); Need Produce = unmet M1.
  9. Storage: `base_forecast`, `final_forecast`, `need_produce`, `safety_stock_quantity`, and
     `safety_stock_ratio` are `Decimal(18,2)` (`schema.prisma:544-580`). The values go through
     `jsonb_to_recordset(...numeric)` (:612-636); PostgreSQL rounds a numeric cast half away from zero.
- Limits from the code: `z_value` is `Decimal(5,2)` (max 999.99, `schema.prisma:513`). System ratio
  range is −99,999.99 to 99,999.99 (`forecast.formula.utils.ts:3-4`).
- `calculateNeedProduce` is used only by the RM forecast (`rm-forecast.mutation.shared.ts:216,258,349`,
  `rm-forecast.run.shared.ts`). The FG run uses `allocateStock` instead.
- R013 (rounding guard, ADR 0017) excludes `forecast/` and `prodev/`. The float rounding at :447 is a
  known, allowed percentage rounding (`docs/plans/2026-11-25-rounding-primitives-guard.md` → findings).
- CI: the last five `SOP Gate` runs (2026-11-26) ended `failure` in 5–6 s or `skipped`
  (`gh run list --workflow sop-gate.yml`). [Likely] the account billing block, so a new CI check does
  not run today. The repo has no `CODEOWNERS` file.
- Practice: a golden master (characterization test) records the current behavior. It does not prove
  that the behavior is correct. So the expected values come from the business rule or a hand
  calculation. Source: "Characterization test", <https://en.wikipedia.org/wiki/Characterization_test>
  (secondary, read 2026-11-25 for #431).
- Practice: Example Mapping gives one concrete example per rule, with the negative cases. Source:
  Matt Wynne, "Introducing Example Mapping",
  <https://medium.com/@mattwynne/introducing-example-mapping-42ccd15f8adf>.
- Practice: the safety stock shape is Z × σ × √LT, with σ from the forecast error. The ERP formula
  Z × MAE × √(LT/30) follows this shape without the 1.25 factor
  (`docs/modules/forecast/method-scope/README.md:48-52`). This change keeps the formula.
- Not retrieved: ISO/IEC/IEEE 29119-4 (test techniques). No claim in this plan depends on it.

### Weak points of the request

1. [Certain] "ERP lacks independent expected values" is mostly false: the mapper and RM BOM tests
   already use hand-computed literals tied to AC rows. The real gap is the MODEL safety stock chain.
2. [Certain] #431 joins three kinds of work: fixtures and tests, a new rule in the skills, and a CI
   change. The skill and CI parts need a reviewer of another model family (flow §2.0).
3. [Likely] A label check in `sop-gate.yml` protects nothing while CI is blocked. In solo mode the
   PR author can set the label. So a local check in `gate` carries the control today.
4. [Certain] MAE comes from `forecast.engine.ts` (statistical models). A hand calculation from a
   sales series costs much more than a case with MAE as an input. The user chose MAE as an input.
5. [Certain] The only intermediate rounding of the chain (:447) and the defaults (:182-183) live in
   the service, outside the pure file. A fixture on the pure file alone does not test them. Q5 moves
   them into one pure helper with no formula change.

### Business rules

Calculation rules (pilot: Forecast FG run, MODEL method, regular FG):

| ID | Rule | Source |
|---|---|---|
| BR1 | Safety stock quantity = Z × MAE × LTF. LTF = √(lead time ÷ 30) when `use_lead_time` is on, else 1. The formula does not round. | `method-scope/README.md:52`; `forecast.formula.utils.ts:27-36` |
| BR2 | MAE = the engine MAE when it is above 0. Otherwise MAE = \|first forecast − last actual\|. | `forecast.formula.utils.ts:18-25` |
| BR3 | An engine forecast below 0.005, non-finite, or negative counts as 0. | `forecast.formula.utils.ts:12-16` |
| BR4 | SS ratio = safety stock quantity ÷ first forecast × 100. It is 0 when the first forecast is 0 after BR3. | `forecast.formula.utils.ts:47-53` |
| BR5 | The run rounds the SS ratio to 2 decimals, half up, before BR6. | `forecast.run.shared.ts:447` |
| BR6 | Final Forecast M1 = max(0, base × (1 + (SS ratio + additional SS ratio + manual ratio) ÷ 100)). Final Forecast M2 and later = max(0, base × (1 + manual ratio ÷ 100)). | `forecast.formula.utils.ts:66-88` |
| BR7 | The opening stock covers the final forecasts in month order, once. Need Produce = the unmet part of M1. | `forecast.stock-allocation.utils.ts:22-50`; `fg-safety-stock` AC1, AC2 |
| BR8 | Stored quantities and ratios keep 2 decimals, half away from zero. | `schema.prisma:544-580`; PostgreSQL numeric cast |
| BR9 | System ratio = (first forecast − last actual) ÷ last actual × 100; 0 when last actual ≤ 0. A non-finite ratio or a ratio outside −99,999.99 to 99,999.99 skips the FG in a bulk run and gives 400 in a targeted run. | `forecast.formula.utils.ts:55-64`; `forecast.run.shared.ts:188-196` |
| BR10 | An FG without a forecast parameter uses Z 1.65 and lead time 30. | `forecast.run.shared.ts:182-183` |

Fixture rules:

| ID | Rule | Source |
|---|---|---|
| BR11 | Each expected value is a hand calculation from its BR. The fixture data takes no value from the implementation. The test imports the implementation only to call it. | #431 AC 1; Characterization test (Practice) |
| BR12 | Each fixture case records its ID, its BR references, its inputs, each intermediate value with its rounding step, its expected output, the approver, and the approval date. | #431 scope 3; user Q3 |
| BR13 | A change to an expected value records its reason and a new approval of the business owner. Nobody edits a case only to match the implementation. | #437 (absorbed); user Q3 |
| BR14 | A local check in `bun run --cwd apps/api gate` fails when a case misses a BR12 field, or when the fixture folder holds a file that is not JSON data or its runner. JSON data cannot import implementation code. | user Q4, design Q8 |
| BR15 | A PR that changes the fixture path fails the `sop-gate.yml` check unless it has the label `golden-fixture-approved`. | #431 review update; user Q4, Q6 |
| BR15a | Each case that a branch adds or changes has a `change_reason` and an `approved_on` date that the base does not have. A diff check against the merge base fails otherwise. It runs locally and in `sop-gate.yml`. | user Q6 |
| BR15b | Nobody deletes a case. A case that no longer applies gets a retire reason and an approval date, and the runner stops running it. The diff check fails on a removed case. | design (abuse case AB4) |
| BR16 | The cases cover at least one boundary, one missing-data, one rounding, and one large-supported-value case. | #431 AC 2 |
| BR17 | An existing literal test of the same rule is named in the fixture inventory and is not copied. | #431 AC 4 |
| BR19 | The run composition of BR2, BR4, BR5, BR9, and BR10 (`forecast.run.shared.ts:180-188` and `:447`) moves into one pure helper in `forecast.formula.utils.ts`. The run calls it. No formula, rounding, or default changes; the existing run tests pass with no changed expectation. | user Q5; #431 constraint |
| BR20 | `prodev/forecast/forecast.service.test.ts` takes its expected safety from literal values, not from `resolveMae`, `leadTimeFactor`, or `safetyStockQty`. It may still call `runForecastEngine`, because the engine is not the subject of the pilot. | user Q7; #431 AC 1 |
| BR18 | The testing rule (BR11–BR15) gets a rule ID in `backend-dev-flow/references/rules/testing.md`, with its gate, and the owning skill and `docs/conventions/testing-policy.md` describe it. | #431 skills list |

### Acceptance criteria

Numbers were computed by hand and checked with IEEE 754 doubles (the JS number type), not with
the implementation. "Stored" applies BR8.

| ID | BR | Example (Given / When / Then) |
|---|---|---|
| AC1 | BR1 | Z 1.65, MAE 40, `use_lead_time` off. Then safety stock = 66. |
| AC2 | BR1, BR8 | Z 1.65, MAE 40, `use_lead_time` on, lead time 60. Then LTF = √2 = 1.41421356…, safety stock = 93.33809511…, stored 93.34. |
| AC3 | BR1 | `use_lead_time` on, lead time 30 → LTF 1, safety stock 66. Lead time 7 → LTF 0.48304589…, safety stock 31.88102884…, stored 31.88. Lead time 0 → LTF 0, safety stock 0 (boundary). |
| AC4 | BR2 | Engine MAE 0, first forecast 120, last actual 100. Then MAE 20; with Z 1.65 and LTF 1, safety stock 33 (missing data). |
| AC5 | BR2, BR8 | Engine MAE 12.5, first forecast 120, last actual 100. Then MAE 12.5 (the deviation is not used), safety stock 20.625, stored 20.63 (rounding). |
| AC6 | BR3, BR4 | Safety stock 66. First forecast 0.004 → SS ratio 0. First forecast 0.005 → SS ratio 1,320,000. First forecast 600 → SS ratio 11. |
| AC7 | BR4, BR5 | Safety stock 93.33809511…, first forecast 700. Then SS ratio 13.33401358…, rounded 13.33. |
| AC8 | BR6 | M1 base 700, SS ratio 13.33, additional 0, manual 0 → Final Forecast 793.31. M2 base 800, manual −5 → 760; the SS ratio does not apply to M2. |
| AC9 | BR6 | M1 base 1,000, SS ratio 0, additional −100, manual −50 → Final Forecast 0, not −500 (reuse `forecast.formula.utils.test.ts:31`). |
| AC10 | BR7, BR8 | Final M1 793.31, M2 760. Opening stock 500 → Need Produce 293.31 (double 293.30999999999995). Opening stock 900 → Need Produce 0, M2 final 653.31. |
| AC11 | BR9 | Last actual 100. First forecast 100,099.99 → system ratio 99,999.99, the FG runs. First forecast 100,100 → 100,000: a bulk run skips the FG; a targeted run gives 400. Last actual 0 → system ratio 0. |
| AC12 | BR10 | An FG without a forecast parameter, MAE 40, `use_lead_time` on. Then Z 1.65 and lead time 30 apply: safety stock 66 (missing data). |
| AC13 | BR1, BR8 | Z 999.99 (column max), MAE 1,000,000, `use_lead_time` on, lead time 365. Then LTF 3.48807492…, safety stock 3,488,040,041.99349…, stored 3,488,040,041.99 (large supported value). |
| AC14 | BR11, BR14 | The fixture folder holds `model-safety-stock.data.ts`. Then the local gate fails and names the file. |
| AC15 | BR12, BR14 | A case has no approver. Then the local gate fails and names the case ID. |
| AC16 | BR13, BR15 | A PR changes an expected value in the fixture path without the label `golden-fixture-approved`. Then the CI check fails. With the label (and BR15a met) it passes. A PR that does not touch the fixture path needs no label. |
| AC20 | BR15a | A branch changes the expected value of AC5 from 20.63 to 20.62 and keeps the old `approved_on`. Then the diff check fails and names the case. With a new `change_reason` and `approved_on` it passes. |
| AC21 | BR19 | The run uses the helper. Then the existing FG run tests pass unchanged, and the fixture cases AC4, AC7, and AC12 run through the helper (rounding at 2 decimals and the defaults). |
| AC23 | BR15b | A branch deletes the case of AC5. Then the diff check fails and names the case. The same case with a retire reason and a new date passes, and the runner does not run it. |
| AC22 | BR20 | The prodev run test file imports none of `resolveMae`, `leadTimeFactor`, `safetyStockQty`. Its safety assertions still pass. |
| AC17 | BR16 | The fixture set has at least one case tagged boundary, missing data, rounding, and large value (AC3, AC4, AC5, AC13). |
| AC18 | BR17 | `warehouseSafetyStock` (fg-safety-stock AC3) is named in the inventory with its test path. No fixture case copies it. |
| AC19 | BR1 | Mutation check: `leadTimeFactor` returns LT ÷ 30 instead of √(LT ÷ 30). Then AC2, AC3, and AC13 fail. |

### Abuse cases

| ID | Misuse | Guard |
|---|---|---|
| AB1 | A developer changes a formula and then edits the fixture to match, in one PR. | BR13 reason and approval fields; BR15 label check; review gate |
| AB2 | A fixture computes its expected value by calling the implementation. | BR11; BR14 import check |
| AB4 | A developer deletes a failing case to get a green run. | BR15b: the diff check fails on a removed case |
| AB3 | The PR author sets the approval label without the business owner (solo mode). | [Likely] residual risk. The label records intent only. BR15a forces a new reason and date per changed case, and the review gate reads them |

### Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | #431; Codebase findings |
| C2 | Actors, permissions, scope | N/A | No endpoint or permission. Approver = the user (Q3) |
| C3 | Scope and non-goals | Clear | Q1, Q2; Non-goals |
| C4 | Rules and examples | Clear | BR1–BR20 with AC1–AC22; BR8 storage rounding is a recorded intermediate value, tested where a run test stores it |
| C5 | Data, lifecycle, delete strategy | N/A | No table change; fixtures are test files |
| C6 | States and transitions | N/A | No status |
| C7 | UX flow and list mode | N/A | No screen |
| C8 | Edge, failure, abuse cases | Clear | AB1–AB3; Q6 |
| C9 | Integrations and background work | Clear | CI only: `sop-gate.yml` label and diff check (Q4, Q6); no queue or external IO |
| C10 | Non-functional, privacy, compliance | Clear | Limits from `schema.prisma:513,544-580`; no personal data |
| C11 | Impact on modules and the contract | Clear | `forecast` (helper, Q5), `prodev` test only (Q7); no `@erp/shared` change |
| C12 | Terminology | Clear | Forecast FG, Need Produce, Safety Stock, MAE from `docs/product-context.md` and module docs |
| C13 | Completion signal | Clear | AC1–AC22 as automated tests; AC16 as a CI or QA case while CI is blocked |

### Clarifications

#### Session 2026-11-26

- Q1 Job type and scope? → `feature/` Standard, one branch: fixtures, tests, the skill rule, and
  the CI check together (#431: "same branch as the code").
- Q2 Pilot calculation? → Forecast FG MODEL safety stock chain, with MAE as a fixture input
  (not a sales series through the engine).
- Q3 Who approves the examples, and where? → The user, in this discovery at the Ready stop.
  Record: this Clarifications log, plus approver and date fields in the fixture file.
- Q4 Change control? → A local check in `gate` plus a label check in `sop-gate.yml` that runs
  when CI runs again.

- Q5 Which boundary does the fixture test? → Extract one pure helper from the run
  (`forecast.run.shared.ts:180-188`, `:447`) into `forecast.formula.utils.ts` with no formula
  change. The fixture tests the full chain, the 2-decimal SS ratio rounding and the defaults included.
- Q6 How does CI find an unapproved change? → The label `golden-fixture-approved` when the fixture
  path changes, plus a diff check: each added or changed case has a new `change_reason` and
  `approved_on`. The diff check also runs locally.
- Q7 The prodev test that derives its expected safety from the implementation? → Replace the
  formula calls with literal values on this branch. The engine call stays.

- Q8 (design) Fixture data format? → JSON.
- Q9 (design) Fixture folder? → `apps/api/src/test/golden/`, one protected path.
- Q10 (design) Where do the local checks run? → Shape: an arch test in `gate`. Diff and label:
  `scripts/check-golden-fixtures.ts` (`check:golden`), run by `branch-finish` and by `sop-gate.yml`
  from the base checkout.
- Q11 (design) How does the runner compare values? → `toBeCloseTo` with a precision per field,
  default 6 decimals; a rounded field uses 2.
- Design reopened BR14 and AC14 (Q8 makes the import check moot) and added BR15b, AC23, and AB4.
  The second Ready stop covers them.
- Second Ready stop → The user answered "ya" (2026-11-26): BR14, AC14, BR15b, AC23, and AB4 approved.
- DESIGN+PLAN review r1 (`docs/reviews/2026-11-26-golden-fixtures-forecast-safety-stock-design-r1.md`):
  F1 labels only through `env:`; F2 a storage test proves BR8; F3 a new case needs a `change_reason`
  as BR15a says (the ADR said null). No rule or example changed.
- Ready stop → The user answered "ya". This approves the example values of AC1–AC13 as the
  business owner (BR12, Q3). Approver: Mikael Aditya N; date 2026-11-26.

### Ready

Ready: 2026-11-26, user (Mikael Aditya N). Second Ready (design reopen): 2026-11-26, user.

SA hand-off note (solo mode, no screens):

- Self-review: every BRn has at least one ACn; each AC number was recomputed by hand and with
  IEEE 754 doubles in every addition order of the code (L313, L315). Coverage C1–C13 is `Clear`
  or `N/A`. No ASSUMPTION row. No organization boundary (S09).
- Open for ARC: the fixture data format and folder (TS literal module or JSON), the case schema
  that BR12 and BR15a check, the name and signature of the BR19 helper, the local check entry
  point (arch test or `scripts/` check) and how `sop-gate.yml` calls it, and the rule ID for BR18.
- Next: ARC (`feature-design`, Standard delta in this plan; no module folder).

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus-5.5 | `a3e15cb8f` → `a99dd3117` | – | – | Every BR has an AC; AC numbers recomputed by hand and with IEEE 754 doubles in code order (L313, L315); Coverage C1–C13 `Clear` or `N/A`; no ASSUMPTION; no S09 boundary |
| self-review ARC | – | claude:opus-5.5 | `a99dd3117` → plan commit | – | – | Plan checklist: every task has Owner, REQUIRED SKILL, Rules, Verification; groups in hand-off order with self-review and hand-off rows; QA report `n/a` with reason; no §6.3 file in two rows; BR1–BR20 (with BR15a, BR15b) and AC1–AC23 map to a Verification (N1); test paths match the `test-parallel.ts` path argument (L120); no pipe in a cell (L159); Ledger is the last section (L314) |
| review DESIGN+PLAN r1 | – | codex:gpt-6-luna high | `8d6168f79` | Orca worker-start | – | REVISE: F1 high, F2 and F3 medium; all accepted, fixed in `2dbdc753c` (`docs/reviews/2026-11-26-golden-fixtures-forecast-safety-stock-design-r1.md`) |
| review DESIGN+PLAN r2 | – | codex:gpt-6-luna high | `965724b1a` | Orca worker-start | – | APPROVED, no finding (`docs/reviews/2026-11-26-golden-fixtures-forecast-safety-stock-design-r2.md`) |
| start bundle | – | user | `ecd0bb77b` | – | – | Design (ADR 0019) and plan approved; Execution mode 1; Main executor this session; GitHub tracking yes (milestone #39, issue #479) |
| baseline | – | claude:opus-5.5 | `adf0f173f` | API typecheck; `test src/test/forecast/`; `test src/test/prodev/forecast/`; `test:scripts` | 0 | 1751 pass; 14 pass; 241 pass |
| task | T6 | claude:opus-5.5 | `adf0f173f` → `906b8c9bd` | `bun test forecast.formula.utils.test.ts`; `check:arch`; `check:conventions` | 0 | RED: missing export; GREEN 9 pass; arch 62 pass; conventions 0 error. No lesson |
| task | T7 | claude:opus-5.5 | `906b8c9bd` → `536644424` | API typecheck; `test src/test/forecast/` | 0 | 1755 pass (1751 + 4 new T6 tests), no changed expectation. No lesson |
| task | T8 | claude:opus-5.5 | `536644424` → `4e7f003e6`, fix `4cc9808d2` | `test src/test/golden/`; storage test; mutation probe | 0 | 20 pass; storage 6 pass; probe LT ÷ 30 failed MSS-AC2, MSS-AC3-LT7, MSS-AC7, MSS-AC13, reverted (N3). Typecheck TS2352 found at T9, fixed in `4cc9808d2`; lesson L319 |
| task | T9 | claude:opus-5.5 | `4cc9808d2` → `4a36d6860` | `ARCH_ONLY=1 bun test golden-fixtures.arch.test.ts`; `check:arch` | 0 | RED 9 fail with an empty checker; GREEN 12 pass; arch 74 pass. Lesson L319 (chained commit) |
| task | T10 | claude:opus-5.5 | `4a36d6860` → `02c57a2c8` | `bun test scripts/__tests__/check-golden-fixtures.test.ts`; `typecheck:scripts`; `test:scripts`; `check:golden`; `check:workflow` | 0 | RED module missing; GREEN 17 pass; scripts 258 pass; `golden: ok`; workflow 0 error. No lesson |
| task | T11 | claude:opus-5.5 | `02c57a2c8` → `4fc10cc29` | `check:workflow`; `test:scripts`; YAML parse; `${{` count in the new `run:` | 0 | 0 error; 258 pass; types include labeled, unlabeled; count 0. No lesson |
| task | T12 | claude:opus-5.5 | `4fc10cc29` → `95dd5fe7f` | `test src/test/prodev/forecast/`; `rg` for the helper names; API typecheck | 0 | 14 pass; rg exit 1 (no hit); 0 errors. No lesson |
| security | T13 | claude:opus-5.5 | `95dd5fe7f` | `backend-security-review` | – | `docs/reviews/2026-11-26-golden-fixtures-forecast-safety-stock-security.md`: no high or medium; L1, L2 low |
| hand-off be | T14 | claude:opus-5.5 | `95dd5fe7f` | – | – | Last be commit; next ARC (same holder, solo) |
| task | T15 | claude:opus-5.5 | `d7b1b23af` | `check:workflow`; `test:scripts`; sentence-length self-check | 0 | 0 error; 258 pass; only table rows over 25 words. No lesson |
| hand-off docs | T16 | claude:opus-5.5 | `d7b1b23af` | – | – | Records commit; next QA (same holder, solo) |
| review CODE branch r1 | – | codex:gpt-6-luna high | `e54706dbb` | Orca worker-start | – | REVISE: F1 medium, F2–F4 low; all accepted, fixed in `b06f4a97c` (`docs/reviews/2026-11-26-golden-fixtures-forecast-safety-stock-code-branch-r1.md`); script tests 19 pass, `test:scripts` 260 pass; lesson L320 |
| review CODE branch r2 | – | codex:gpt-6-luna high | `f78934fda` | Orca worker-start | – | APPROVED, no finding (`docs/reviews/2026-11-26-golden-fixtures-forecast-safety-stock-code-branch-r2.md`) |
| self-review QA | T17 | claude:opus-5.5 | `f78934fda` | QA checklist | – | CODE branch review APPROVED (r2, cap 2); every finding of DESIGN+PLAN r1 and CODE r1 has a disposition and a fix; no open high or medium; QA report n/a (solo Standard, no endpoint, screen, or form change) |
| finish §1 | – | claude:opus-5.5 | `6efda55dd` → `2bdb1da05` | protected-branch; commit-msg; `check:plan-gate`; `check:golden`; `lessons.ts check` | 0 | branch ok; 24 subjects ok (1 warning: T7 subject 73 chars); plan-gate ok; golden ok; lessons check refused the L318–L320 rule lines, fixed in `2bdb1da05` (no new lesson: the check is the guard) |
| review CODE fix-check r3 | – | codex:gpt-6-luna high | `2bdb1da05` | Orca worker-start | – | APPROVED, lesson delta only (`docs/reviews/2026-11-26-golden-fixtures-forecast-safety-stock-code-branch-r3.md`) |
| verify | – | claude:opus-5.5 | `2bdb1da05` | `backend-verify.ts --skip migrate` (`SEED_TARGET_DB=flamboyan_test`) | 0 | bun, prisma, conventions, arch, typecheck, shared (2002 pass), test (8240 pass, 0 fail), parity (0 error), web, security PASS (31 files). `migrate` skipped: the development database `flamboyan` lacks main's `20261125103308_logging_activities_trgm`; this branch has no schema change; the test database is up to date |
| verify (CI blocked, L065) | – | claude:opus-5.5 | `2bdb1da05` | arch without env files; `test:migration` | 0 | arch 74 pass; migration 413 pass, 0 fail, 3 skip (pre-existing; no migration test changed) |
