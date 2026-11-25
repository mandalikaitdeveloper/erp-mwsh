# Rounding primitives guard (#435)

Branch: `refactor/rounding-primitives-guard` · Tier: Standard (data-integrity trigger; more than one
module; a new convention rule and skill edits) · Team mode: solo · Issue: #435 · Related: #314–#317
(approved Kertas Tester rounding). Platform change: no module folder; discovery and design go to
this plan.

## Design

ADR: `docs/architecture/0016-rounding-primitives-guard.md` (D07 scope; R013 with scope, type-checked
matching, and the `R013_EXEMPT` allowlist; Decimal RM stock balances; dead float helpers removed; one
`hasMaxDecimals`). Approved with the plan in the start bundle (user, 2026-11-25; PLAN review r2 `APPROVED`). ADR status becomes `Accepted` in T12.

## Change brief

Add the ts-morph convention rule R013 (ADR 0016). In `modules/application/purchase/**` it fails a
`Math.round|floor|ceil|trunc` reference or a `Number#toFixed` call, with a reviewed `R013_EXEMPT`
allowlist. Write the D07 scope: float rounding only for percentages, ratios, and whole-unit FG
counts of approved planning formulas (BR7). Fix the confirmed bypasses on this branch: RM stock
balances sum in `Prisma.Decimal` (BR8), the dead float helpers go (BR9), and every `@erp/shared`
max-decimals validator uses `hasMaxDecimals` (BR10).

- Inspected, no change: `schema.prisma` (no model or migration), the `@erp/shared` wire shapes
  (BR10 changes only private validator helpers; parse results and messages stay), endpoints, and
  permission keys. So the plan has no contract lock (flow §6.2 step 1).
- Behavior: no response value changes. T7 and T8 add characterization tests that pass before and
  after (testing policy: a refactor keeps its tests green); T6 is test-first.
- Non-goals: as in Discovery → Problem and impact. No `apps/web` code change.

## Per position

Hand-off order: SA → ARC → BE → ARC (records) → QA. Solo mode: one holder in every position. FE is
`n/a` (no frontend track).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed (`5e98e2896`); SA hand-off note in `### Ready` | ARC (Mikael Aditya N) |
| ARC | Mikael Aditya N | T4–T5, T12–T13 | Start bundle approved, `self-review ARC` row, approved plan commit as hand-off SHA. Records: D07 and R013 docs, ADR 0016 `Accepted`, PRD row | BE (Mikael Aditya N); after T13: QA |
| BE | Mikael Aditya N | T6–T11 | `be` tasks in the ledger, affected tests, `check:conventions`, and API type check green, security self-review, track merged into `refactor/rounding-primitives-guard` | ARC (Mikael Aditya N) for records |
| QA | Mikael Aditya N | T14–T15 | CODE branch review `APPROVED`, no open high or medium finding, sign-off in the end stop | User (end stop) |

The full gate (`backend-verify`) runs once on the final commit in `branch-finish` §2.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | this plan → `## Discovery` | `feature-discovery` | – | Ready stop recorded 2026-11-25 (commit `5e98e2896`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA` copied from the `### Ready` hand-off note | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in `### Ready`, next ARC. SA stops | T2 |
| T4 | docs | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist; every BR and AC maps to a Verification | T3 |
| T5 | docs | ARC | hand-off | – | none (hand-off) | – | Approved plan commit is the hand-off SHA (no contract lock); next BE. ARC stops until T11 | T4 |
| T6 | be | BE | tests, tooling | `apps/api/scripts/conventions/r013-decimal-rounding.ts`, `apps/api/scripts/conventions/index.ts`, `apps/api/src/test/conventions/r013.test.ts` | `backend-dev-flow`, `backend-testing` | D07, S12, G01 | `bun run --cwd apps/api test src/test/conventions/r013.test.ts` fails first, then passes: AC1, AC2, AC3, AC4, AC5, AC6, AC9, AC11, AC12, AB1 (empty reason and stale entry), AB2 (alias and destructuring). Then `bun run --cwd apps/api check:conventions --rule R013` exits 0 on the branch (AC10); `bun run --cwd apps/api typecheck`. See N1, N2 | T5 |
| T7 | be | BE | service | `apps/api/src/modules/application/inventory/rm/stock/stock.service.ts`, `apps/api/src/test/inventory/rm/stock/stock.service.test.ts` | `backend-dev-flow`, `backend-database`, `backend-testing` | D07, S12, A04 | New cases AC13 and AC14 in `stock.service.test.ts` (characterization: they pass before and after). `bun run --cwd apps/api test src/test/inventory/rm/stock/` green before and after the change with no edited expectation; `rg -n -e "Math.round" -e "round2" apps/api/src/modules/application/inventory/rm/stock/stock.service.ts` finds none. See N3 | T6 |
| T8 | be | BE | service, tests | `apps/api/src/modules/application/master/exchange-rate/exchange-rate.utils.ts` (delete), `apps/api/src/test/master/exchange-rate/utils.test.ts` (delete), `packages/shared/src/lib/unit-price.ts`, `apps/api/src/test/purchase/po/po.rounding.test.ts` (new) | `backend-dev-flow`, `backend-testing` | D07, S12, G01 | `bun run --cwd apps/api test src/test/purchase/po/po.rounding.test.ts` passes: AC7 (`round2(1.005)` = `1.01`, `round2(-1.005)` = `-1.01`, `roundUnitPrice(0.00005)` = `0.0001`). `rg -n -e convertToIdr -e "roundUnitPrice" apps/api/src packages/shared/src apps/web/src` shows only the Decimal `roundUnitPrice` in `purchase-order.shared.ts` and its callers (AC15); `bun run --cwd packages/shared gate`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`. See N4 | T7 |
| T9 | be | BE | shared validators | `packages/shared/src/forecast/discontinue/discontinue.schema.ts`, `packages/shared/src/forecast/rm/anchor-group.schema.ts`, `packages/shared/src/forecast/rm/buffer.schema.ts`, `packages/shared/src/inventory/stock-condition/stock-condition.schema.ts`, `packages/shared/src/forecast/recipe/recipe.schema.ts`, `packages/shared/src/inventory/fg/builder/builder.schema.ts`, `packages/shared/src/qc/incoming/incoming.schema.ts`, `packages/shared/src/warehouse/stock-opname/stock-opname.schema.ts`, `packages/shared/src/purchase/po/po.schema.ts` | `backend-dev-flow`, `backend-testing` | H01, G01 | `bun run --cwd packages/shared gate` green with no edited test expectation (AC16); `rg -n -e "const hasMaxDecimals" -e "hasTwoDecimals" -e "toFixed\(" packages/shared/src --glob "!*.test.ts" --glob "!**/compat-*/**"` shows only `lib/decimal.ts:4`; `git diff --stat origin/main -- packages/shared/src/purchase/po/compat-main packages/shared/src/purchase/po/compat-pre-discount` is empty; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`. See N5 | T8 |
| T10 | be | BE | self-review | `docs/reviews/2026-11-25-rounding-primitives-guard-security.md` | `backend-security-review` | S12, D07 | Evidence file with `Status: PASS`; AC8: `bun run --cwd apps/api test src/test/forecast/ src/test/lib/` green and `git diff --stat origin/main -- apps/api/src/test/forecast` empty; `bun run --cwd apps/api gate`; ledger row `self-review BE` | T9 |
| T11 | be | BE | hand-off | – | none (hand-off) | – | Track branch `refactor/rounding-primitives-guard-be` merged into `refactor/rounding-primitives-guard` (`git merge --no-ff`); next ARC for records. BE stops | T10 |
| T12 | docs | ARC | docs, skills | `.agents/skills/backend-dev-flow/references/rules.md` (D07, S12 rows), `.agents/skills/backend-dev-flow/references/rules/data.md` (D07 section), `.agents/skills/backend-dev-flow/references/anti-patterns.md`, `.agents/skills/backend-dev-flow/references/bootstrap.md`, `.agents/skills/backend-verify/SKILL.md`, `.agents/skills/backend-verify/scripts/backend-verify.ts`, `.agents/skills/backend-code-review/SKILL.md`, `.agents/skills/frontend-dev-flow/references/rules.md` (FA10), `docs/conventions/check-conventions.md`, `docs/architecture/0016-rounding-primitives-guard.md` (`Accepted`), `docs/architecture/README.md`, `docs/prd/README.md` | `module-documentation`, `backend-dev-flow` | – | AC17: D07 names R013, the pilot scope, the BR7 exception list, and the AB3 limit; `rg -n "R001–R012" .agents docs/conventions` finds none; FA10 says display rounding is allowed and formulas stay in the backend; links resolve; PRD row `qa`, `Next: QA`. See N6 | T11 |
| T13 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA. ARC stops | T12 |
| T14 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: QA report `n/a` reason holds; every AC has a covering test or check; CODE review `APPROVED` | T13 |
| T15 | qa | QA | hand-off | – | none (hand-off) | – | Sign-off in the end stop; `branch-finish`. QA stops | T14 |

Notes:
- N1 (R013 matching): follow `conventions/r012-void-best-effort.ts` for symbol resolution (L075).
  `Math` counts only when its symbol is the global `Math` declaration, so a local `Math` binding
  does not count. `toFixed` counts when the receiver type is `number` or a number literal; a
  `Prisma.Decimal` receiver never counts (AC3, AC9). The rule reads only files under
  `R013_SCOPES` = `/src/modules/application/purchase/` of `productionSourceFiles`.
- N2 (R013 allowlist): `R013_EXEMPT` entries are `{ file, member, reason }`, `file` relative to
  `src/modules/application/`. The first entry: `purchase/tracking/tracking.shared.ts`, `round`,
  "whole days between dates" (`tracking.shared.ts:48`). An empty reason, or an entry with no
  matching reference, is a violation at the rule file (AB1). Severity `error`.
- N3 (RM stock): present code `stock.service.ts:29` (`ConditionBalances` of numbers), `:43`
  (`round2`), `:46-56` (`addBalance`), `:297` and `:396` (`Number(r.qty)`). Change: an internal
  balance type of `Prisma.Decimal` fields, `.add()` in `addBalance`, and one conversion per value
  where the response is built, with `Number(value.toFixed(2)) + 0` as `qc.shared.ts:251` does.
  Keep `StockRow.qty` as `Prisma.Decimal` from the query. The response type stays
  `ResponseRMStockDTO`.
- N4 (dead helpers): `convertToIdr` has no production caller (only `utils.test.ts:2`); deleting the
  pair removes no rule proof (L234): BR9 replaces it. `exchange-rate.utils.ts` holds only
  `convertToIdr` and its local `SupportedCurrency` type (no other importer, checked 2026-11-25), so the
  whole file goes. In `unit-price.ts`, delete `roundUnitPrice` and `UNIT_PRICE_SCALE`, and change the `UnitPriceSchema` refine (`unit-price.ts:11-12`) to `hasMaxDecimals(UNIT_PRICE_DECIMALS)` with the same message (BR10).
- N5 (validators): scope = the nine active schema files of T9 plus `lib/unit-price.ts` (T8). Present
  helpers: `discontinue.schema.ts:11`, `anchor-group.schema.ts:9`, `buffer.schema.ts:26`,
  `stock-condition.schema.ts:28`, `recipe.schema.ts:12`, `builder.schema.ts:16`,
  `qc/incoming/incoming.schema.ts:31`, `warehouse/stock-opname/stock-opname.schema.ts:50`,
  `purchase/po/po.schema.ts:55` (PLAN r1 F1). Out of scope: the frozen snapshots in
  `packages/shared/src/purchase/po/compat-main/` and `compat-pre-discount/`; their header says
  "Never edit" (`compat-main/po.schema.frozen.ts:1-2`, AC32 compat test). The shared helper is curried, `hasMaxDecimals(n)(value)`
  (`packages/shared/src/lib/decimal.ts:3`). Replace each local helper and inline
  `Number(value.toFixed(n)) === value` with `.refine(hasMaxDecimals(n), <same message>)`. Keep
  `packages/shared/src/forecast/settings/percentage.schema.ts:21` unchanged: it compares
  `Math.round(value * 100) / 100` and is a percentage (BR7).
- N6 (skill edits): the records task edits `.agents/skills/`. Workers and reviewers launched after
  that commit read the new text (L013). The CODE reviewer gets the commit after T12.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| be | `claude:haiku` (Orca worker; BE = Mikael Aditya N) | `refactor/rounding-primitives-guard-be` | `apps/api/scripts/conventions/`, `apps/api/src/test/conventions/r013.test.ts`, `apps/api/src/modules/application/inventory/rm/stock/`, `apps/api/src/test/inventory/rm/stock/`, `apps/api/src/modules/application/master/exchange-rate/exchange-rate.utils.ts`, `apps/api/src/test/master/exchange-rate/utils.test.ts`, `apps/api/src/test/purchase/po/po.rounding.test.ts`, `apps/api/src/modules/application/purchase/` (only if R013 finds a site beyond N2), `packages/shared/src/lib/unit-price.ts`, the nine schema files of T9, `docs/reviews/2026-11-25-rounding-primitives-guard-security.md` | `apps/web/`, `.agents/`, `docs/` except its evidence file, `apps/api/prisma/` |
| docs | plan owner (`ARC`; orchestrator session `claude:opus`) | `refactor/rounding-primitives-guard`, after the track merges | the T12 files, the plan's ledger | `apps/*/src/`, `packages/` |

`packages/shared` has no contract track here: BR10 changes no wire shape (inspected), so the `be`
track owns the ten `packages/shared` files above.

## Execution Context

- Execution mode: `1` (Full execution; user, start bundle 2026-11-25)
- Transport: `orca`
- Orchestrator: `claude:opus` (this session)
- Doc author: `claude:opus` (this session)
- Doc reviewer: `codex:gpt-6-luna`, effort `high` (one combined DESIGN+PLAN review)
- Main executor (contract, or the only track; solo: may also run `be`): `claude:haiku` (user choice, start-feature step 4; confirmed in the start bundle 2026-11-25 after the warning of `roster.md` §2: the orchestrator reads every test file and checks every commit itself)
- Parallel executors: `be = main executor; fe = none`
- Code reviewer: `codex:gpt-6-luna`, effort `medium` (whole branch)
- Review cap: PLAN 2, CODE 2
- Finish: push + draft PR + CI check
- GitHub tracking: `yes`
- Team mode: `solo`
- Positions: `SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=n/a; QA=Mikael Aditya N`
- QA report: `n/a — solo run, no endpoint, screen, or form change; response values stay the same (T7 characterization tests)`
- Contract SHA: `n/a` (no contract lock)
- Fork SHA (track worktrees start here): `9c332cd7f`
- Base commit: `9af948f83` (`origin/main`)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): `be` → worktree `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/rounding-guard-be`, dev `flamboyan_rounding_be` (`.env` `REDIS_DB=1`, no server runs), test `flamboyan_rounding_be_test` (`.env.test` `REDIS_DB=10` on 6379, `dbsize` 0 at setup), no API or Vite port; both databases migrated, `prisma generate` and `apps/api` build done

## GitHub

- Milestone: #36
- Issues: be #472 (backlog issue #435)
- Branch cleanup: ask after merge (`delete_branch_on_merge` is off, `POLICY.md:41`)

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
  `inventory/fg/builder/builder.schema.ts:16`, `qc/incoming/incoming.schema.ts:31`,
  `warehouse/stock-opname/stock-opname.schema.ts:50`, `purchase/po/po.schema.ts:55`. The frozen
  snapshots in `purchase/po/compat-*/` copy it too; they are never edited.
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
| BR10 | Every active max-decimals validator in `@erp/shared` uses `hasMaxDecimals` from `lib/decimal.ts`. Each schema keeps its decimals and its error message. The frozen compat snapshots (`purchase/po/compat-*/`) stay unchanged | Q4; DRY (`AGENTS.md` rule 3) | shared tests | planned |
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
| AC13 | BR8 | Given one RM with GOOD rows 0.10, 0.10, and 0.10 in three non-QC locations of the same month, when the stock list runs, then the item totals `good_qty`, `available_qty`, and `physical_qty` are `0.3` (a float sum gives `0.30000000000000004` in every row order). Amended 2026-11-26: one location cannot hold three GOOD rows (`rm_stock_period_unique`), and 0.10/0.20/0.30 sums to exactly 0.6 in two of six float orders | - | `inventory/rm/stock` service test |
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

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus | `5e98e2896` | Definition of Ready (`feature-discovery/references/coverage.md` §4) | 0 | Copied from `### Ready`: every BR has an AC; AB1–AB4 exist; no open question |
| self-review ARC | – | claude:opus | `401e610b3` → plan commit | `feature-plan` checklist | 0 | Every task has Owner, REQUIRED SKILL, Rules, Verification; AC1–AC6, AC9–AC12 → T6; AC7, AC15 → T8; AC8 → T10; AC13–AC14 → T7; AC16 → T9; AC17 → T12; BR1–BR11 mapped; AB1–AB2 → T6, AB3 → T6 (AC12) + CODE review, AB4 → CODE review; one track, no shared path; QA `n/a` reason recorded |
| review-PLAN | r1 | codex:gpt-6-luna (high, orca) | `fc489e93c` | `.agents/prompt-review.md` stage PLAN | REVISE, 1 medium | `docs/reviews/2026-11-25-rounding-primitives-guard-plan-r1.md`; F1 accepted and fixed |
| review-PLAN | r2 | codex:gpt-6-luna (high, orca) | `2df18dfa2` | `.agents/prompt-review.md` stage PLAN, delta | APPROVED, 0 open | `docs/reviews/2026-11-25-rounding-primitives-guard-plan-r2.md` |
| start bundle | – | user | `6268e0edb` | design + plan + mode + executor | approved | Mode 1; main executor `claude:haiku` confirmed after the `roster.md` §2 warning; milestone #36, issue #472 |
| readiness | – | claude:haiku (orca 1.4.271, Claude 2.1.325) | `9c332cd7f` → probe `41ae6d084` (throwaway branch, deleted) | `transports.md` §4 worker probe | pass | Every command exit 0, two commits, `worker_done` ran |
| build | T6 | claude:haiku (orca) | `2cd4bdbd1` → – | dispatch `ctx_b947904b0ab3` | exited (no `worker_done`) | Agent exited with the Orca restart; files written uncommitted; RED `Cannot find module` (exit 1), GREEN 15 pass |
| build | T6 | claude:haiku (orca) | `2cd4bdbd1` → `e0ae167e6` | continuation `ctx_cac8f4a8fc8f`: `test src/test/conventions/r013.test.ts`; `check:conventions --rule R013`; `check:conventions`; typecheck (8 GB heap, L067) | 0 | Orchestrator reread both files and reran: 15 pass, R013 0 error on real code (AC10); transcript has no forbidden command |
| build | T7 | claude:haiku (orca) | `d7eecee5f` → `19e0221fd` | `ctx_f19cb8f646f7`: `test src/test/inventory/rm/stock/` (old and new code), sensitivity edit, `rg` no match, typecheck, `check:conventions` | 0 | Orchestrator read the diff (N3: Decimal sums, one `toWireQty` per value, no `Number(r.qty)`) and both new tests (exact `toBe`); rerun 57 pass across 2 files. AC13 example amended in `9b41e40f5` and sent to the worker |
| build | T8 | claude:haiku (orca) | `828b58040` → `cca127e99` | `ctx_8b001303dc6b`: importer `rg`, `test src/test/purchase/po/po.rounding.test.ts` (ROUND_DOWN sensitivity FAIL, restored pass), `packages/shared gate` (1985 pass), API and web typecheck, `check:conventions` | 0 | Orchestrator read the new test (4 assertions in 3 tests: AC7 and the float trap) and the `unit-price.ts` diff; rerun 3 pass; `rg` shows only the Decimal `roundUnitPrice` (AC15) |
| build | T9 | claude:haiku (orca) | `cca127e99` → `3660fccab` | `ctx_ed090d897875`: 10 exact-message tests on old code, sensitivity FAIL and restore, `packages/shared gate`, API and web typecheck | 0 | Orchestrator read the diff: nine schemas keep decimals and messages, test files have 0 deleted lines, `rg` hits only `lib/decimal.ts:3-4`, compat-* and `percentage.schema.ts` no diff; rerun gate 1995 pass |
| self-review BE | T10 | claude:haiku (orca) | `501ed4fa9` → `aba4f2c9a` | `ctx_faf74a669c63`: `test src/test/forecast/ src/test/lib/` (AC8), forecast test diff, `apps/api gate` | 0 | 1945 pass, 0 fail, forecast tests unchanged; checkpoint with F1 medium (R013 missed five rounding forms); orchestrator reran the probe and accepted F1 |
| build | T10 F1 | claude:haiku (orca) | `aba4f2c9a` → `305608874` | `ctx_4abaa7f4cd56`: `test src/test/conventions/r013.test.ts` RED 5 fail → GREEN 21 pass, probe, `check:conventions`, `gate` | 0 | Orchestrator read the diff and the six new tests, reran: 21 pass, every probe form 1, conventions 0 error. Evidence text left stale → evidence fix dispatch |
| hand-off BE | T11 | claude:opus (orchestrator) | `22ccc8979` → `8f40157e3` | `git merge --no-ff refactor/rounding-primitives-guard-be` | 0 | 27 files under `apps/` and `packages/`, 656 insertions, 87 deletions; BE stops |
| records | T12 | claude:opus (orchestrator, ARC) | `8f40157e3` → `bfca66a0d` | `rg -n "R001–R012" .agents docs/conventions AGENTS.md` (exit 1, none); `lessons.ts check` | 0 | AC17: D07 names R013, the pilot scope, the BR7 list, and the AB3 limit; FA10 added; ADR 0016 Accepted; PRD row `qa`/`QA`; L311–L313 written with guard lines; transports.md §4 haiku row. `check` warns 17 active lessons (fold threshold 15): the fold is its own `docs/lessons-fold-*` job with a user stop |
| verify O7 | – | claude:opus (orchestrator) | `bfca66a0d` | `backend-verify.ts` (all default steps) in `rounding-guard-be` | 0 | bun, prisma, migrate (dev + test up to date), conventions 0 error, arch 62 pass, typecheck, shared 1995 pass, API test 8175 pass 0 fail (4 workers), parity, web typecheck, `check:security` PASS (48 changed files, 1 scope, base `9af948f83`) |
| review-CODE r1 | branch | codex:gpt-6-luna medium (orca) | `21e6c5d19` | `ctx_5a34b806fa1d` on detached `rounding-guard-review`; 50 files, OWASP block filled | APPROVED | One low (F1: ADR context line read as current); accepted and fixed by the orchestrator; `docs/reviews/2026-11-25-rounding-primitives-guard-code-branch-r1.md` |
| hand-off ARC | T13 | claude:opus (orchestrator, ARC) | `21ca2d0ed` | records `bfca66a0d` and the CODE review record `21ca2d0ed` | – | Next: QA. ARC stops |
| self-review QA | T14 | claude:opus (orchestrator, QA) | `21ca2d0ed` | AC map check against the ledger | – | QA report `n/a` holds: no endpoint, screen, form, or wire shape change (T7 values pinned by AC13/AC14, T9 messages by 10 new exact-message tests). AC1–AC6, AC9, AC11, AC12 + F1 forms: `r013.test.ts` 21 pass; AC7: `po.rounding.test.ts` 3 pass; AC8: 1945 pass, forecast tests unchanged; AC10/AC11: R013 0 error in O7; AC13/AC14: stock tests 57 pass; AC15: `rg` (T8); AC16: shared gate 1995 pass; AC17: records `rg` none + CODE r1. CODE branch review `APPROVED` |
| review-CODE r2 | branch | codex:gpt-6-luna medium (orca) | `e94c2a53e` | `ctx_d4f21761b555`, delta `21e6c5d19..e94c2a53e` (ADR F1 fix, ledger-last reorder, L314) | APPROVED | No finding; `docs/reviews/2026-11-25-rounding-primitives-guard-code-branch-r2.md`. Lesson L314 for the misplaced ledger rows |
