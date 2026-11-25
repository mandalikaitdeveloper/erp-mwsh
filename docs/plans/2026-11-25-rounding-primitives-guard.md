# Rounding primitives guard (#435)

Branch: `refactor/rounding-primitives-guard` · Tier: Standard (data-integrity trigger; more than one
module; a new convention rule and skill edits) · Team mode: solo · Issue: #435 · Related: #314–#317
(approved Kertas Tester rounding). Platform change: no module folder; discovery and design go to
this plan.

## Design

ADR: `docs/architecture/0016-rounding-primitives-guard.md` (D07 scope; R013 with scope, type-checked
matching, and the `R013_EXEMPT` allowlist; Decimal RM stock balances; dead float helpers removed; one
`hasMaxDecimals`). Status `Proposed` until the start bundle.

## Discovery

### Problem and impact

- **Problem.** Rule D07 forbids float arithmetic on money, rates, and fractional quantities, but its
  gate is `review` only (`.agents/skills/backend-dev-flow/references/rules.md:115`). No machine
  check stops a new float rounding in a business calculation. D07 also does not say whether
  percentages, ratios, and whole-unit counts may use float rounding.
- **Who has it.** The developers and reviewers of `apps/api`. Every deployment reads the numbers
  that these calculations produce: PO totals, stock balances, and forecast quantities.
- **Outcome.** D07 states which quantities may use float rounding. A convention rule fails the gate
  when a business calculation in the enforced scope bypasses the approved Decimal primitives.
  Confirmed bypasses outside the pilot are fixed on this branch.
- **Success signal.** A planted bypass in the pilot scope fails `bun run --cwd apps/api gate`.
  Pagination, progress, time, and display arithmetic stay valid. Existing formula tests pass with
  no changed expectation.
- **Non-goals.** No integer-only money arithmetic (#435 constraint). No blanket `Math.round` ban. No
  rule in `apps/web` (display rounding is allowed there). No change to an approved formula result
  (#314–#317). No Prisma schema, migration, `@erp/shared` wire contract, endpoint, or permission
  change.
- **Affected code.** `apps/api/scripts/conventions/`, `apps/api/src/modules/application/purchase/`
  (pilot), `inventory/rm/stock/stock.service.ts`, `master/exchange-rate/exchange-rate.utils.ts`,
  `packages/shared/src/lib/unit-price.ts`, and the rule docs named in Codebase findings.

### Codebase findings

- Exists, approved primitives (Decimal): `round2` = `toDecimalPlaces(2, ROUND_HALF_UP)` and
  `roundUnitPrice` = `toDecimalPlaces(UNIT_PRICE_DECIMALS, ROUND_HALF_UP)`
  (`apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts:232-236`). Wire
  converters after Decimal rounding: `toMoneyNumber`, `toUnitPriceNumber`, `toNumber`
  (`purchase-order.shared.ts:858-860`), `toQty` (`qc/internal/qc.shared.ts:251`,
  `warehouse/transfer/internal/transfer.shared.ts:77`, `purchase/tracking/tracking.shared.ts:28`).
  Named scales with `ROUND_HALF_UP`: `forecast/discontinue/discontinue.calc.utils.ts:54-121`.
- Exists, boundary validators (not rounding): `hasMaxDecimals` (`packages/shared/src/lib/decimal.ts:3`),
  `UnitPriceSchema` (`packages/shared/src/lib/unit-price.ts:11`).
- Duplicate: `hasMaxDecimals(value, decimals)` is copied locally in
  `packages/shared/src/forecast/discontinue/discontinue.schema.ts:11`,
  `forecast/rm/anchor-group.schema.ts:9`, `forecast/rm/buffer.schema.ts:26`; variants in
  `inventory/stock-condition/stock-condition.schema.ts:28`, `forecast/recipe/recipe.schema.ts:12`,
  `inventory/fg/builder/builder.schema.ts:16`.
- Dead code: `roundUnitPrice(number)` in `packages/shared/src/lib/unit-price.ts:8` uses float and no
  source file imports it (the web app imports only `UNIT_PRICE_DECIMALS`). Two functions named
  `roundUnitPrice` exist with different types.
- Dead code: `convertToIdr` (`master/exchange-rate/exchange-rate.utils.ts:3-9`) rounds money with
  `Math.round(amount * rate)`. Only `apps/api/src/test/master/exchange-rate/utils.test.ts` imports it.
- D07 bypass: `inventory/rm/stock/stock.service.ts:43` sums fractional RM quantities in float
  (`Number(r.qty)`, line 396) and corrects the drift with `round2(number)`. Inputs carry 2
  decimals, so no wrong result is known today [Likely]; it still breaks D07.
- Float rounding of percentages and ratios: `forecast/settings/settings.service.ts:65` (edar and
  acuan), `forecast/internal/forecast.run.shared.ts:447` and
  `forecast/rm/internal/rm-forecast.run.shared.ts:429` (`ss_ratio`),
  `forecast/sales-analytics/sales-analytics.service.ts:145` (BR7 of that module, 1 decimal).
- Float rounding of whole FG units in approved planning formulas:
  `lib/planning/forecast.formula.utils.ts:44,92` ("ROUND(Sales M−1 × percentage ÷ 100)"),
  `lib/planning/recipe-bom.utils.ts:37,60,143,150`, `lib/outlet-safety-stock.ts:87`,
  `forecast/recipe/recipe-bom.shared.ts:171`, `prodev/recommendation/recommendation.service.ts:36`.
  These mirror spreadsheet `ROUND(...)` cells.
- Pair: `applyRmForecastBuffer` (`packages/shared/src/forecast/rm/buffer.schema.ts:21`, `Math.round`)
  mirrors SQL `ROUND(...)` in `forecast/rm/internal/rm-planning.scope.shared.ts:56`. They differ only
  on a negative `.5` tie.
- Non-business arithmetic that must stay valid: chunks (`Math.ceil(ids.length / 1000)`,
  `suppliers/supplier.service.ts:268`), job progress (`suppliers/sheet/sheet.service.ts:188`),
  time and TTL (`me/act-as/act-as.service.ts:68`), period index
  (`inventory/issuance/fg/issuance.service.ts:506`), display text
  (`forecast/forecast.service.ts:258`), whole days between dates
  (`purchase/tracking/tracking.shared.ts:48`, inside the pilot candidate).
- Safe: `toFixed` on `Prisma.Decimal` serializes a Decimal for SQL `::numeric` (for example
  `purchase/po/po.service.ts:1431`, `qc/incoming/incoming.service.ts:1531`). A rule must tell
  `Decimal#toFixed` from `Number#toFixed` through the type checker (L075).
- Pilot candidate `modules/application/purchase/**`: every money and quantity path uses Decimal.
  The only float rounding call is `tracking.shared.ts:48` (whole days).
- Tooling: no ESLint config exists in the repo. `apps/api/scripts/check-conventions.ts` runs ts-morph
  rules R001–R012 from `apps/api/scripts/conventions/`, each with a test in
  `apps/api/src/test/conventions/`. R012 shows symbol resolution through the type checker
  (`conventions/r012-void-best-effort.ts`). `calc-purity.arch.test.ts` lists the pure formula files.
- Web: 54 `Math.round|floor|ceil|trunc` uses in `apps/web/src`, most of them display formatting.
- Measured (Bun 1.4.5, Prisma 7.9.1 Decimal runtime, 2026-11-25): Decimal default rounding is
  `4` = `ROUND_HALF_UP`. `new Decimal("1.005").toFixed(2)` = `1.01`; `toDecimalPlaces(2)` = `1.01`;
  `new Decimal("-2.5").toFixed(0)` = `-3`. Float: `Math.round(1.005 * 100) / 100` = `1`,
  `(1.005).toFixed(2)` = `"1.00"`, `Math.round(-2.5)` = `-2`.
- Practice: PostgreSQL `numeric` is exact and recommended for money; `real` and `double precision`
  are inexact; `numeric` rounds ties away from zero, floats usually to even (PostgreSQL, Numeric
  Types, https://www.postgresql.org/docs/current/datatype-numeric.html; cited in #435).
- Practice: "Monetary calculations are often rounded to the smallest currency unit. When you do this
  it's easy to lose pennies" (Fowler, Money, https://martinfowler.com/eaaCatalog/money.html, read
  2026-11-25 per #435).
- Practice: the reference repo bans `Math.ceil|floor|round` everywhere through ESLint
  `no-restricted-properties`, except one domain number module (`pengiriman-gudang`
  `eslint.config.mjs` at `83b09e29`). #435 forbids copying that blanket ban.
- Lessons: L075 (resolve symbols through the type checker), L108 (judge float money risk by the
  spacing of doubles at the maximum amount), L116 (CHECK with `round(x, n) = x`).

### Weak points

1. The pilot scope is already clean. R013 on `purchase/**` finds nothing today, so its value is
   prevention only. Evidence: the pilot candidate finding above.
2. A rounding-call check does not catch float arithmetic without a rounding call, for example
   `Number(decimal) * rate`. The root risk of D07 is the arithmetic; the rounding call is a symptom.
3. The forecast formulas mirror spreadsheet `ROUND(...)` cells, and Google Sheets computes in
   doubles. A move to Decimal can change a result that users compare with their sheet [Likely].
   That conflicts with the #314–#317 constraint.
4. The `rm/stock` fix is hygiene, not a bug fix: no wrong output is known. The tests must prove
   the same output before and after.
5. An exemption comment can become a silent escape. The rule must require a reason and the review
   must read it.

### Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | Money, prices, rates, and fractional quantities are computed and rounded only with `Prisma.Decimal` and the approved primitives (`round2`, `roundUnitPrice`, `toDecimalPlaces` with a named mode) | D07, S12; #435 | R013 (pilot) + review | planned |
| BR2 | Non-business arithmetic stays valid: pagination, chunks, job progress, time and TTL, period index, display text | #435 AC2 | R013 scope and exemption | planned |
| BR3 | A business calculation keeps its approved intermediate and final rounding; existing formula tests pass with no changed expectation | #435 AC3, constraint (#314–#317) | tests | planned |
| BR4 | The check complements `Prisma.Decimal`; it never requires integer-only arithmetic | #435 AC4 | R013 design | planned |
| BR5 | In the enforced scope, a reference to `Math.round`, `Math.floor`, `Math.ceil`, or `Math.trunc`, or a call of `Number#toFixed`, is an error unless an `R013_EXEMPT` entry in the rule file names its file, its member, and a non-empty reason (as `R002_EXEMPT`). An entry that matches no reference is an error. R013 checks rounding only; float arithmetic without a rounding call stays a D07 review item | #435 AC1; Q3; D1 | R013 | planned |
| BR6 | The enforced scope of R013 is `apps/api/src/modules/application/purchase/**`. A later issue widens it | #435 scope 4; Q2 | R013 | planned |
| BR7 | Percentages, ratios, and whole-unit FG counts from approved planning formulas may use float rounding. D07 lists them as an exception: forecast formulas, recipe BOM, outlet safety stock, `ss_ratio`, edar and acuan, sales analytics, prodev recommendation. Money, rates, and fractional quantities never do | Q1; PostgreSQL Numeric Types; Fowler Money | D07 text | planned |
| BR8 | RM stock balances sum fractional quantities with `Prisma.Decimal` and convert to a wire number once, after the sum. The response values stay the same | D07; Q4 | `inventory/rm/stock` tests | planned |
| BR9 | Dead float money helpers are removed: `convertToIdr` with its test, and the float `roundUnitPrice` in `@erp/shared`. One `roundUnitPrice` name remains (Decimal) | Q4; one term, one meaning | grep + typecheck | planned |
| BR10 | Every max-decimals validator in `@erp/shared` uses `hasMaxDecimals` from `lib/decimal.ts`. Each schema keeps its decimals and its error message | Q4; DRY (`AGENTS.md` rule 3) | shared tests | planned |
| BR11 | D07, the rule catalog, and `docs/conventions/check-conventions.md` name R013 with gate `machine` for the pilot scope and `review` elsewhere. The frontend rules state that display rounding is allowed and formulas stay in the backend | #435 Skills and docs; Q1 | docs | planned |

### Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR5 | Given a pilot file with `const total = Math.round(amount * 100) / 100`, when `check:conventions` runs, then R013 reports an error at that line and the gate exits non-zero | - | `r013.test.ts` |
| AC2 | BR5 | Given a pilot file with `Number(value).toFixed(2)`, when R013 runs, then it reports an error | - | `r013.test.ts` |
| AC3 | BR1, BR5 | Given a pilot file with `new Prisma.Decimal(value).toFixed(2)`, when R013 runs, then it reports no violation | - | `r013.test.ts` |
| AC4 | BR2, BR5 | Given `Math.round` in `purchase/tracking/tracking.shared.ts` and the entry `{ file: "purchase/tracking/tracking.shared.ts", member: "round", reason: "whole days between dates" }`, when R013 runs, then no violation; the same call in another purchase file is an error | - | `r013.test.ts` |
| AC5 | BR2 | Given `Math.ceil(ids.length / 1000)` in a file outside the enforced scope, when R013 runs, then no violation | - | `r013.test.ts` |
| AC6 | BR5 | Given `const r = Math.round; r(x)` in a pilot file, when R013 runs, then it reports the reference to `Math.round` | - | `r013.test.ts` |
| AC7 | BR1, BR3 | Given the Decimal value `1.005`, when `round2` runs, then the result is `1.01` (float `Math.round(1.005 * 100) / 100` gives `1`) | - | purchase calc unit test |
| AC8 | BR3 | Given the current forecast, recipe, outlet safety stock, and anchor-group tests, when the branch is done, then they pass with no changed expectation | - | `bun run --cwd apps/api test` |
| AC9 | BR4 | Given R013, when it runs, then it never reports Decimal arithmetic or `Decimal#toFixed` | - | `r013.test.ts` |
| AC10 | BR6 | Given the current `main` code, when `bun run --cwd apps/api gate` runs on the branch, then R013 reports zero errors; `purchase/tracking/tracking.shared.ts:48` has its `R013_EXEMPT` entry | - | gate output |
| AC11 | BR6, BR7 | Given `Math.round` in `lib/planning/forecast.formula.utils.ts:44`, when R013 runs, then no violation (outside the scope; D07 exception) | - | `r013.test.ts` + gate output |
| AC12 | BR5 | Given `Number(decimal) * rate` with no rounding call in a pilot file, when R013 runs, then no violation; the D07 review row names this limit | - | `r013.test.ts` |
| AC13 | BR8 | Given RM stock rows GOOD 0.10, 0.20, and 0.30 in one non-QC location, when the stock list runs, then `good_qty`, `available_qty`, and `physical_qty` are `0.6` (a float sum gives `0.6000000000000001`) | - | `inventory/rm/stock` service test |
| AC14 | BR8 | Given GOOD 1.25 and HOLD 0.75 and REJECT 0.5, when the stock list runs, then `physical_qty` is `2.5` and the per-condition values are unchanged | - | `inventory/rm/stock` service test |
| AC15 | BR9 | Given the branch, when a search runs for `convertToIdr` and the float `roundUnitPrice` export of `@erp/shared/lib/unit-price`, then it finds none; the API and web typechecks pass | - | grep + gates |
| AC16 | BR10 | Given each shared schema that limits decimals, when its existing tests run, then they pass with the same messages; a value with one decimal too many is still rejected | - | `bun run --cwd packages/shared gate` |
| AC17 | BR11 | Given the rule docs, when a reader opens D07, then it names R013, the pilot scope, the BR7 exception list, and the AB3 limit | - | doc review |

### Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Silent exemption | A developer adds an `R013_EXEMPT` entry with an empty reason, or leaves a stale entry after the call is gone | R013 reports an error for the entry | BR5 | `r013.test.ts` | planned |
| AB2 | Alias bypass | `const r = Math.round` or destructuring `const { round } = Math` | R013 reports the reference | BR5 | `r013.test.ts` | planned |
| AB3 | Float arithmetic without a rounding call | `Number(decimal) * rate` in the pilot scope | R013 does not report it (Q3). The D07 review row names this limit; the code review checks it | BR1, BR5 | `r013.test.ts` (AC12) + review | planned |
| AB4 | Exemption for money | A developer adds an `R013_EXEMPT` entry for a money file | R013 accepts the entry; the entry shows in the rule file diff, and the code review rejects a money reason | BR5 | review | planned |

### Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | #435; Problem and impact |
| C2 | Actors, permissions, scope | N/A | Dev tooling; no endpoint or permission change |
| C3 | Scope and non-goals | Clear | Q2, Q4; Non-goals |
| C4 | Rules and examples | Clear | BR1–BR11, AC1–AC17 |
| C5 | Data, lifecycle, delete strategy | N/A | No table or column change |
| C6 | States and transitions | N/A | No status |
| C7 | UX flow and list mode | N/A | No screen |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB4 |
| C9 | Integrations and background work | N/A | No queue, sheet, or storage change |
| C10 | Non-functional, privacy, compliance | Clear | S12 money invariant; no personal data |
| C11 | Impact on modules and the contract | Clear | No wire contract change; callers in Codebase findings |
| C12 | Terminology | Clear | D07 terms: money, rate, fractional quantity, whole-unit quantity |
| C13 | Completion signal | Clear | AC1–AC17; `apps/api` gate and tests |

### Clarifications

### Session 2026-11-25

- Q1 D07 scope → percentages, ratios, and whole-unit FG counts from approved planning formulas may
  use float rounding, as a listed exception (BR7). Money, rates, and fractional quantities use Decimal.
- Q2 Pilot scope → `modules/application/purchase/**` (BR6).
- Q3 Rule reach → rounding calls and `Number#toFixed` only. Float arithmetic without a rounding call
  stays a D07 review item (BR5, AB3).
- Q4 Fixes on this branch → all: `rm/stock` Decimal sum, delete `convertToIdr` and the float
  `roundUnitPrice`, move every max-decimals validator to `hasMaxDecimals` (BR8–BR10).
- ~~ASSUMPTION A1~~ (replaced by D1): exemption comment `// R013-exempt: <reason>`.
- D1 (design) Exemption form → an `R013_EXEMPT` allowlist in the rule file with file, member, and
  reason, as `R002_EXEMPT` (`apps/api/scripts/conventions/r002-log-activity.ts:15`). A stale or
  reasonless entry is an error (BR5, AC4, AB1, AB4 updated).
- ASSUMPTION A2: deleting the `convertToIdr` test does not weaken a gate: the function has no
  production caller.
- Roster (start-feature step 4): inline run in Orca; doc author `claude:opus` (this session);
  reviewer `codex:gpt-6-luna` (PLAN high, CODE medium), cap 2 per stage; main executor
  `claude:haiku` (a named executor: `orchestrator` loads before the plan); finish = push, draft
  PR, CI check; GitHub tracking = yes.

### Ready

Ready: 2026-11-25, user (solo).

SA hand-off (no screens): self-review against the Definition of Ready passed. Every BR has an AC
(BR1: AC3, AC7; BR2: AC4, AC5; BR3: AC7, AC8; BR4: AC9; BR5: AC1, AC2, AC4, AC6, AC12; BR6: AC10,
AC11; BR7: AC11; BR8: AC13, AC14; BR9: AC15; BR10: AC16; BR11: AC17). AB1–AB4 exist. Open items for
ARC: the R013 exemption syntax (A1), the Decimal accumulator shape in `rm/stock`, and the order of
the shared `hasMaxDecimals` move against the web imports. Next: ARC (design and plan in this file).
