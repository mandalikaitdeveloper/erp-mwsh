# Rounding guard widening (#435 follow-up)

Branch: `refactor/rounding-guard-widen` · Tier: Standard (a convention rule over many modules, a data-integrity
fix in `forecast/recipe/materials`, a shared lib helper; one `be` track) · Team mode: solo · Issue: #435
(pilot merged in PR #473). Platform change: no module folder; discovery and design go to this plan.

## Design

ADR: `docs/architecture/0017-rounding-guard-widening.md` (scope over `src/modules/application/` with the
excluded folders `forecast/` and `prodev/`; `chunk` helper; `YearMonth` helpers in `@erp/shared`
`period-month`; exemptions for job progress and token time to live; Decimal stock opname count and
`stock_gap`; setup check for an unresolved `Prisma.Decimal`). It supersedes ADR 0016 Decision 3.
Approved with the plan in the start bundle (user, 2026-11-26; PLAN review r1 `APPROVED`). ADR status becomes `Accepted` in T13.

## Change brief

Widen R013 from `purchase/` to every application module except `forecast/` and `prodev/` (BR1, BR2).
First remove the 40 new references that are not business rounding: the repeated chunk count moves to
`src/lib/utils/chunk.ts`, the period index math moves to `YearMonth` helpers in
`packages/shared/src/lib/period-month.ts` (BR3), and each job progress percent and token time to live
gets an `R013_EXEMPT` entry (BR4). Fix the two D07 candidates in scope or approved by the user: the stock
opname count goes through `Prisma.Decimal` (BR5), and `stock_gap` floors a Decimal difference (BR6).
R013 reports one setup error when the Prisma client is not generated (BR7).

- Inspected, no change: `schema.prisma`, the `@erp/shared` wire schemas, endpoints, and permission keys.
  The `period-month.ts` change adds exports to a shared lib file; no wire shape changes. So the plan has
  no contract lock (flow §6.2 step 1).
- Behavior: no response value changes. T6, T7, T8, and T9 keep their callers' results (characterization
  tests); T10 is test-first. T9 is a refactor, not a bug fix: the total requirement is always whole (see N4).
- Non-goals: as in Discovery → Problem and impact. No change in `prodev/` or in `forecast/` beyond T9.
  No `apps/web` code change.

## Per position

Hand-off order: SA → ARC → BE → ARC (records) → QA. Solo mode: one holder in every position. FE is
`n/a` (no frontend track).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed (`b35ded500`); SA hand-off note in `### Ready` | ARC (Mikael Aditya N) |
| ARC | Mikael Aditya N | T4–T5, T13–T14 | Start bundle approved, `self-review ARC` row, approved plan commit as hand-off SHA. Records: D07 and R013 docs, ADR 0017 `Accepted`, PRD row | BE (Mikael Aditya N); after T14: QA |
| BE | Mikael Aditya N | T6–T12 | `be` tasks in the ledger, affected tests, `check:conventions` with the wider scope, and the API type check green, security self-review, track merged into `refactor/rounding-guard-widen` | ARC (Mikael Aditya N) for records |
| QA | Mikael Aditya N | T15–T16 | CODE branch review `APPROVED`, no open high or medium finding, sign-off in the end stop | User (end stop) |

The full gate (`backend-verify`) runs once on the final commit in `branch-finish` §2.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | this plan → `## GitHub

- Milestone: #37
- Issues: be #474 (backlog issue #435)
- Branch cleanup: ask after merge (`delete_branch_on_merge` is off, `POLICY.md:41`)

## Discovery` | `feature-discovery` | – | Ready stop recorded 2026-11-26 (commit `b35ded500`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA` copied from the `### Ready` hand-off note | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in `### Ready`, next ARC. SA stops | T2 |
| T4 | docs | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist; every BR and AC maps to a Verification | T3 |
| T5 | docs | ARC | hand-off | – | none (hand-off) | – | Approved plan commit is the hand-off SHA (no contract lock); next BE. ARC stops until T12 | T4 |
| T6 | be | BE | lib helper, service | `apps/api/src/lib/utils/chunk.ts` (new), `apps/api/src/test/lib/chunk.test.ts` (new), `apps/api/src/modules/application/suppliers/supplier.service.ts`, `apps/api/src/modules/application/suppliers/fragrance/fragrance.service.ts`, `apps/api/src/modules/application/inventory/fg/fg.service.ts`, `apps/api/src/modules/application/inventory/rm/rm.service.ts` | `backend-dev-flow`, `backend-testing` | A08, G01, BR3, BR8 | `bun run --cwd apps/api test src/test/lib/chunk.test.ts` fails first (no module), then passes: AC5. Then the five callers use `chunk(ids, 1000)`; `bun run --cwd apps/api test src/test/suppliers/ src/test/inventory/fg/ src/test/inventory/rm/` green with no edited expectation. See N1 | T5 |
| T7 | be | BE | shared lib, service | `packages/shared/src/lib/period-month.ts`, `packages/shared/src/lib/period-month.test.ts`, `apps/api/src/modules/application/inventory/issuance/internal/issuance-period.shared.ts`, `apps/api/src/modules/application/inventory/issuance/fg/issuance.service.ts`, `apps/api/src/modules/application/inventory/issuance/rm/issuance.service.ts` | `backend-dev-flow`, `backend-testing` | A08, H01, G01, BR3, BR8 | New `period-month.test.ts` cases fail first, then pass: AC6 (shift across a year end, inclusive range, empty range). `bun run --cwd packages/shared gate` green; existing `period-month` cases unchanged. `bun run --cwd apps/api test src/test/inventory/issuance/` green with no edited expectation. See N2 | T6 |
| T8 | be | BE | service | `apps/api/src/modules/application/warehouse/stock-opname/count/count.service.ts`, `apps/api/src/test/warehouse/stock-opname/count.service.test.ts` | `backend-dev-flow`, `backend-database`, `backend-testing` | D07, S12, BR5 | New case AC8 (characterization: it passes before and after). `bun run --cwd apps/api test src/test/warehouse/stock-opname/` green with no edited expectation. See N3 | T7 |
| T9 | be | BE | service | `apps/api/src/modules/application/forecast/recipe/materials/materials.service.ts`, `apps/api/src/test/forecast/recipe/materials.service.test.ts` | `backend-dev-flow`, `backend-testing` | D07, S12, BR6 | New cases AC9 and AC10 pass before and after (characterization; N4 says why no case can fail first). `bun run --cwd apps/api test src/test/forecast/recipe/` green with no edited expectation. See N4 | T8 |
| T10 | be | BE | tests, tooling | `apps/api/scripts/conventions/r013-decimal-rounding.ts`, `apps/api/src/test/conventions/r013.test.ts` | `backend-dev-flow`, `backend-testing` | D07, G01, L075, BR1, BR2, BR4, BR7 | New `r013.test.ts` cases fail first, then pass: AC1, AC2, AC4, AC7, AC11; the 21 existing cases pass unchanged. AC3: `bun run --cwd apps/api check:conventions --rule R013` 0 errors on the real code. See N5, N6 | T9 |
| T11 | be | BE | self-review | `docs/reviews/2026-11-26-rounding-guard-widen-security.md` | `backend-security-review` | S12, D07, A08 | Evidence file with `Status: PASS`; AC12: `bun run --cwd apps/api test src/test/forecast/ src/test/lib/ src/test/inventory/ src/test/suppliers/ src/test/warehouse/` green and `git diff --stat origin/main -- apps/api/src/test/forecast` shows only `materials.service.test.ts`; `bun run --cwd apps/api gate`; ledger row `self-review BE` | T10 |
| T12 | be | BE | hand-off | – | none (hand-off) | – | Track branch `refactor/rounding-guard-widen-be` merged into `refactor/rounding-guard-widen` (`git merge --no-ff`); next ARC for records. BE stops | T11 |
| T13 | docs | ARC | docs, skills | `.agents/skills/backend-dev-flow/references/rules.md` (D07 row), `.agents/skills/backend-dev-flow/references/rules/data.md` (D07 section), `.agents/skills/backend-dev-flow/references/anti-patterns.md`, `docs/conventions/check-conventions.md`, `docs/architecture/0017-rounding-guard-widening.md` (`Accepted`), `docs/architecture/0016-rounding-primitives-guard.md` (status line), `docs/architecture/README.md`, `docs/prd/README.md` | `module-documentation`, `backend-dev-flow` | – | AC13: D07 and `check-conventions.md` name the scope, `forecast/` and `prodev/` as excluded, the setup check, and the helpers; each hit of `rg -n "R013" .agents/skills/backend-dev-flow/references docs/conventions/check-conventions.md` names the new scope, not `purchase/` alone; links resolve; PRD row `qa`, `Next: QA`. See N7 | T12 |
| T14 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA. ARC stops | T13 |
| T15 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: QA report `n/a` reason holds; every AC has a covering test or check; CODE review `APPROVED` | T14 |
| T16 | qa | QA | hand-off | – | none (hand-off) | – | Sign-off in the end stop; `branch-finish`. QA stops | T15 |

Notes:
- N1 (chunk): present code `suppliers/supplier.service.ts:268`, `suppliers/fragrance/fragrance.service.ts:272`,
  `inventory/fg/fg.service.ts:787` and `:811`, `inventory/rm/rm.service.ts:402`, each
  `Array.from({ length: Math.ceil(n / 1000) }, (_, i) => ids.slice(i * 1000, (i + 1) * 1000))`. Change (T6):
  `chunk<T>(items: readonly T[], size: number): T[][]` in `src/lib/utils/chunk.ts` returns the same slices,
  and `[]` for an empty list; a `size` below 1 throws. The callers keep their `selectedIds ? … : [undefined]`
  branches. `src/lib/` is outside R013 (BR9), so the helper may use `Math.ceil`.
- N2 (year-month): present code `packages/shared/src/lib/period-month.ts:39-43` (`addPeriodMonths` index math),
  `inventory/issuance/internal/issuance-period.shared.ts:17-21` (`Math.floor(startIndex / 12)`),
  `inventory/issuance/fg/issuance.service.ts:114` and `:506`, `inventory/issuance/rm/issuance.service.ts:110`
  and `:527` (`periodValue` and the report loop). Change (T7): export `type YearMonth = { year: number; month: number }`,
  `shiftYearMonth(period, months)`, and `yearMonthRange(from, to)` from `period-month.ts`; `addPeriodMonths`
  calls `shiftYearMonth`. `resolveDefaultIssuanceRange` uses `shiftYearMonth(end, -6)`; the two report loops
  use `yearMonthRange`. Remove a `periodValue` helper only when no other line uses it. `prodev/` stays
  unchanged (ADR 0017 Decision 3).
- N3 (stock opname count): present code `warehouse/stock-opname/count/count.service.ts:107`
  (`row.counted_qty.toFixed(2)`). Change (T8): `new Prisma.Decimal(row.counted_qty).toFixed(2)`, as
  `qc/issue/issue.service.ts:350`. AC8 reads `stock_opname_items.counted_qty` after a save of 12.34.
- N4 (stock gap): present code `forecast/recipe/materials/materials.service.ts:81` (`stock` from
  `loadOperationalRmStock`, a `float8` sum), `:109-111` (`totalRequirement` = `bomDecimalToNumber` of a Decimal
  sum), `:124` (`Math.floor(stock - totalRequirement)`). Each BOM line is floored before the sum
  (`src/lib/planning/recipe-bom.utils.ts:60`), so the total requirement is always a whole number, and the float
  difference floors the same as the Decimal one (correction 2026-11-26, L315). Change (T9): keep the Decimal sum
  in a variable, return `total_requirement` from it as today, and compute `stock_gap` as
  `new Prisma.Decimal(stock).sub(<that sum>).floor()` converted to a number. The gap then stays exact if the
  per-line floor changes. AC9 and AC10 are characterization cases.
- N5 (R013 scope): present code `apps/api/scripts/conventions/r013-decimal-rounding.ts` (`R013_SCOPES`,
  `R013_EXEMPT`, `makeR013`). Change (T10): `R013_SCOPES` = `["/src/modules/application/"]`; a new
  `R013_EXCLUDED_SCOPES` of `{ folder, reason }` (`forecast/`, `prodev/`, reason "approved planning formulas
  (ADR 0016 Decision 1)"); an excluded folder with no production file is a violation at the rule file line 0, as
  a stale exemption. Twelve new `R013_EXEMPT` entries: `round` in `suppliers/sheet/sheet.service.ts`,
  `suppliers/fragrance/sheet/sheet.service.ts`, `inventory/fg/sheet/sheet.service.ts`, `inventory/rm/sheet/sheet.service.ts`;
  `floor` in `inventory/fg/import/queue/import.worker.ts`, `inventory/rm/import/queue/rm-import.worker.ts`,
  `suppliers/import/queue/supplier-import.worker.ts`, `suppliers/fragrance/import/queue/supplier-fragrance-import.worker.ts`;
  `trunc` in `inventory/issuance/fg/import/import.service.ts`, `inventory/issuance/rm/import/import.service.ts`
  (reason "job progress percent"); `floor` in `me/act-as/act-as.service.ts` and `ceil` in
  `outlet/upload/upload.shared.ts` (reason "token time to live in whole seconds").
- N6 (setup check): `makeR013` takes `decimalResolves: (project: Project) => boolean`. The default creates an
  in-memory source file under `apps/api/` with `import { Prisma } from "@prisma/client"; export type R013DecimalProbe = Prisma.Decimal;`,
  reads `isAny()` of that type, and removes the file. When it is `any`: one violation at the rule file line 0,
  "Prisma.Decimal does not resolve: run bunx prisma generate", and the `toFixed` references with an `any`
  receiver are skipped. `Math.*` references and `number` receivers still count. Tests pass `() => true` or
  `() => false`.
- N7 (records): the records task edits `.agents/skills/`. Workers and reviewers launched after that commit read
  the new text (L013). The CODE reviewer gets the commit after T13.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| be | `claude:haiku` (Orca worker; BE = Mikael Aditya N) | `refactor/rounding-guard-widen-be` | the `Files` of T6–T11 | `docs/` except the T11 evidence file, `.agents/`, `apps/web/`, other `packages/shared/src/` files, `prodev/` |
| docs | plan owner (`ARC`; orchestrator session `claude:opus`) | `refactor/rounding-guard-widen`, after the track merges | the T13 files, the plan's ledger | `apps/*/src/`, `packages/` |

`packages/shared` has no contract track here: T7 adds lib exports and changes no wire shape (inspected), so
the `be` track owns `period-month.ts` and its test.

## Execution Context

- Execution mode: `1` (Full execution; user, start bundle 2026-11-26)
- Transport: `orca`
- Orchestrator: `claude:opus` (this session)
- Doc author: `claude:opus` (this session)
- Doc reviewer: `codex:gpt-6-luna`, effort `high` (one combined DESIGN+PLAN review)
- Main executor (contract, or the only track; solo: may also run `be`): `claude:haiku` (user choice, start-feature step 4; confirmed in the start bundle 2026-11-26 after the `roster.md` §2 warning: the orchestrator reads every test file and checks every commit itself)
- Parallel executors: `be = main executor; fe = none`
- Code reviewer: `codex:gpt-6-luna`, effort `medium` (whole branch)
- Review cap: PLAN 2, CODE 2
- Finish: push + draft PR + CI check
- GitHub tracking: `yes`
- Team mode: `solo`
- Positions: `SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=n/a; QA=Mikael Aditya N`
- QA report: `n/a — solo run, no endpoint, screen, or form change; response values stay the same (T6–T9 characterization tests)`
- Contract SHA: `n/a` (no contract lock)
- Fork SHA (track worktrees start here): `PENDING`
- Base commit: `597a5fa22` (`origin/main`)
- Environment per track: `PENDING` (`feature-execute` §2)

## Discovery

### Problem and impact

- **Problem.** R013 (`apps/api/scripts/conventions/r013-decimal-rounding.ts`) checks only
  `src/modules/application/purchase/` (ADR 0016 Decision 3). Every other module keeps D07 as a
  review item, so a new float rounding of a fractional quantity in inventory, QC, or warehouse
  code passes the gate.
- **Who has it.** The developers and reviewers of `apps/api`. Every deployment reads the stock,
  QC, warehouse, and forecast quantities that these modules produce.
- **Outcome.** R013 runs in a wider scope that the user approves. Each R013 reference in that
  scope is fixed, moved to an approved primitive, excluded as an approved planning formula
  (ADR 0016 Decision 1), or exempted with a reason.
- **Success signal.** `bun run --cwd apps/api check:conventions` exits 0 with the wider scope. A
  planted float rounding in a newly covered module fails the gate. Approved formula tests pass
  with no changed expectation.
- **Non-goals.** No change to an approved formula result (#314–#317). No integer-only money
  arithmetic. No rule in `apps/web`. No Prisma schema, migration, `@erp/shared` wire contract,
  endpoint, or permission change. Float arithmetic without a rounding call stays a review item
  (ADR 0016 Decision 5).
- **Affected code.** `apps/api/scripts/conventions/r013-decimal-rounding.ts` and its test, the
  modules listed in Codebase findings, and the D07 and R013 docs.

### Codebase findings

Inventory: R013 with `scopes: ["/src/modules/application/"]` and no exemption, on `597a5fa22`
after `bunx prisma generate` (`/tmp/rounding-guard-widen/widen-probe.ts`): **41 references**. One
is the existing `purchase/tracking/tracking.shared.ts:48` exemption, so **40 are new**.

- Chunk count for 1,000-row batches, `Math.ceil(ids.length / 1000)` (5, the same expression):
  `suppliers/supplier.service.ts:268`, `inventory/fg/fg.service.ts:787`, `:811`,
  `inventory/rm/rm.service.ts:402`, `suppliers/fragrance/fragrance.service.ts:272`. No chunk
  helper exists in `src/lib/` or `packages/shared/src/lib/`.
- Job progress percent (12): `suppliers/sheet/sheet.service.ts:188`,
  `suppliers/fragrance/sheet/sheet.service.ts:190`, `inventory/fg/sheet/sheet.service.ts:143`,
  `inventory/rm/sheet/sheet.service.ts:100`, `forecast/recipe/import/import.service.ts:351`,
  `forecast/recipe/import/queue/recipe-import.worker.ts:42`, `inventory/fg/import/queue/import.worker.ts:207`,
  `inventory/rm/import/queue/rm-import.worker.ts:135`, `suppliers/import/queue/supplier-import.worker.ts:130`,
  `suppliers/fragrance/import/queue/supplier-fragrance-import.worker.ts:125`,
  `inventory/issuance/fg/import/import.service.ts:208`, `inventory/issuance/rm/import/import.service.ts:157`.
  The formulas differ (`35 + floor(x * 55)`, `round(x * 1000) / 10`, `trunc`).
- Token time to live in seconds (2): `me/act-as/act-as.service.ts:68`, `outlet/upload/upload.shared.ts:110`.
- Period index to year and month, `Math.floor(index / 12)` (4): `prodev/internal/prodev.period.utils.ts:6`,
  `inventory/issuance/internal/issuance-period.shared.ts:20`, `inventory/issuance/fg/issuance.service.ts:506`,
  `inventory/issuance/rm/issuance.service.ts:527`.
- Approved planning formulas and their display (BR7 of #435, ADR 0016 Decision 1) (14):
  `forecast/forecast.percentage.engine.ts:128`, `forecast/forecast.service.ts:49`, `:93`, `:258`,
  `forecast/internal/forecast.run.shared.ts:447` and `forecast/rm/internal/rm-forecast.run.shared.ts:429`
  (`ss_ratio`), `forecast/recipe/recipe-bom.shared.ts:171`, `forecast/rm/rm-forecast.service.ts:100`, `:562` (two),
  `forecast/sales-analytics/sales-analytics.service.ts:145`, `forecast/settings/settings.diagnostics.engine.ts:22`,
  `forecast/settings/settings.service.ts:65`, `prodev/recommendation/recommendation.service.ts:36`.
- D07 candidates (3):
  - `warehouse/stock-opname/count/count.service.ts:107`: `row.counted_qty.toFixed(2)` on a wire
    `number` goes into SQL `numeric`. The request schema limits it to 2 decimals
    (`packages/shared/src/warehouse/stock-opname/stock-opname.schema.ts:120`), so the value does not
    change today. Neighbors convert through Decimal: `new Prisma.Decimal(item.qty).toFixed(2)`
    (`qc/issue/issue.service.ts:350`).
  - `forecast/recipe/materials/materials.service.ts:124`: `stock_gap: Math.floor(stock - totalRequirement)`.
    Both are RM fractional quantities as `number`; the float difference is floored. Correction 2026-11-26 (T9
    preparation, L315): `totalRequirement` is a sum of floored BOM lines (`src/lib/planning/recipe-bom.utils.ts:60`),
    so it is whole, and the float floor equals the Decimal floor. No result changes today.
  - `forecast/rm/rm-forecast.service.ts:573`: `BigInt(value.toFixed(2).replace(".", ""))` turns a
    float `effective_need` into hundredths for an exact cumulative sum.
- Outside `src/modules/application/`: `src/lib/outlet-safety-stock.ts:87` (outlet safety stock, BR7),
  `src/lib/account-session-lock.ts:21`, `src/lib/oidc-signing.ts:79`, `src/lib/rbac/act-as-session.ts:64`,
  and `src/lib/planning/` (approved formulas).
- R013 depends on the Prisma client types. Without `bunx prisma generate`, `Prisma.Decimal` is `any`,
  and R013 reports every `Decimal#toFixed` (112 references in the same probe). `typecheck` fails in
  the same worktree with `TS2305`, so the gate stays red, but the R013 message names correct code.
- Practice: an exact type for money and quantities, float only for approximate values (PostgreSQL,
  Numeric Types, <https://www.postgresql.org/docs/current/datatype-numeric.html>). Rounding to the
  smallest unit belongs to one money abstraction (Fowler, Money, <https://martinfowler.com/eaaCatalog/money.html>).
  `decimal.js` `toFixed(dp)` rounds with the configured mode, `ROUND_HALF_UP` by default
  (<https://mikemcl.github.io/decimal.js/#toFixed>). A lint rule with an allowlist works only when the
  allowlist stays small and reviewed (ESLint `no-restricted-properties` docs,
  <https://eslint.org/docs/latest/rules/no-restricted-properties>) — [Likely] for the "small" part.

### Weak points

1. **Most references are not business calculations.** 23 of 40 are chunk counts, progress
   percents, time to live, and period indexes. An allowlist entry for each makes `R013_EXEMPT`
   large, and a large allowlist is reviewed less (Codebase findings, ESLint docs).
2. **14 references are approved planning formulas.** ADR 0016 Decision 1 allows float there. A
   scope over all of `src/modules/application/` needs a folder exclusion or 14 more entries.
3. **Only 3 candidates touch quantities, and none changes a result today** (`materials.service.ts:124`
   was thought to; see the correction in Codebase findings). The value of the widening is mostly the guard for new code.
4. **A fix in a forecast file can change an approved result.** `stock_gap` and the RM
   hundredths sum are forecast outputs; #435 forbids changing approved formula behavior.
5. **The R013 message depends on a generated Prisma client** (Codebase findings, last bullet).

### Business rules

| ID | Rule | Source | Gate | Status |
|---|---|---|---|---|
| BR1 | R013 checks every file in `src/modules/application/`, except the approved planning folders `forecast/` and `prodev/` | Q1; ADR 0016 Decision 1 | R013 | planned |
| BR2 | The excluded folders live in one list in the rule file. An excluded folder that matches no file is an error | Q1; R013 stale-entry rule (ADR 0016 Decision 4) | R013 | planned |
| BR3 | A non-business pattern that repeats moves to a business-agnostic helper: the 1,000-row chunk (5 uses) to `src/lib/`, and the period index to year and month (3 uses in scope) to the existing period helpers of `packages/shared/src/lib/period-month.ts`. Each caller keeps its result | Q2, D1; `AGENTS.md` Coding guideline 3 (DRY), A08 | test | planned |
| BR4 | Each other non-business reference in scope (job progress percent, token time to live) gets an `R013_EXEMPT` entry with a reason | Q2; ADR 0016 Decision 4 | R013 | planned |
| BR5 | `warehouse/stock-opname/count` converts `counted_qty` through `Prisma.Decimal` before SQL. The stored value does not change | #435 Q4 ("fix all bypasses"); `qc/issue/issue.service.ts:350` | R013 + test | planned |
| BR6 | `forecast/recipe/materials` computes `stock_gap` as the floor of `stock − total_requirement` in `Prisma.Decimal` | Q3; D07 | test | planned |
| BR7 | When the Prisma `Decimal` type does not resolve, R013 reports one setup violation that names `bunx prisma generate`, and no per-line `toFixed` violation from an `any` receiver | Q4 | R013 test | planned |
| BR8 | Behavior outside BR6 stays the same: batches, progress values, periods, time to live, and every approved formula result | #435 constraint; ADR 0016 Consequences | test | planned |
| BR9 | `src/lib/` stays outside R013. Business rounding in `src/lib/` is a D07 review finding | Q5; A08 | review | planned |
| BR10 | D07, the rule catalog, `check-conventions.md`, and an ADR record the new scope, the exclusions, and the helpers | ADR 0016 Decision 9 | doc review | planned |

### Acceptance criteria

| ID | Rule | Example (Given / When / Then) | Screen | Test |
|---|---|---|---|---|
| AC1 | BR1 | Given `Math.round(x)` in `inventory/fg/fg.service.ts`, when `check:conventions` runs, then R013 reports that line | - | `r013.test.ts` |
| AC2 | BR1 | Given the same call in `forecast/x.ts` and in `prodev/x.ts`, when R013 runs, then it reports nothing | - | `r013.test.ts` |
| AC3 | BR1, BR4 | Given the real code after this branch, when `check:conventions` runs, then R013 has 0 errors | - | gate output |
| AC4 | BR2 | Given an excluded folder `reports/` that has no file, when R013 runs, then it reports the stale exclusion on the rule file | - | `r013.test.ts` |
| AC5 | BR3 | Given 2,500 ids and a chunk size of 1,000, when the chunk helper runs, then it returns batches of 1,000, 1,000, and 500; given 0 ids, it returns no batch | - | helper unit test |
| AC6 | BR3 | Given November 2026 shifted by 2 months, when the year-month shift helper runs, then it returns year 2027, month 1; given the range October 2026 to January 2027, the range helper returns 4 months in order; given a start after the end, it returns none | - | `period-month.test.ts` |
| AC7 | BR4 | Given an `R013_EXEMPT` entry for `Math.round` in `inventory/fg/sheet/sheet.service.ts`, when R013 runs, then that file passes and the same call in `inventory/rm/rm.service.ts` is reported | - | `r013.test.ts` + gate |
| AC8 | BR5 | Given a count with `counted_qty` 12.34, when the count is saved, then `stock_opname_items.counted_qty` is 12.34 | - | `stock-opname` count service test |
| AC9 | BR6 | Given operational stock 1.13 and one FG line of quantity 0.13 with forecast 10 (the line floors 1.3 to a requirement of 1), when the materials read runs, then `total_requirement` is 1 and `stock_gap` is 0, the same as today. Amended 2026-11-26: the first example (requirement 0.13, gap 1) cannot occur, because each BOM line floors (L315) | - | `materials.service.test.ts` |
| AC10 | BR6 | Given stock 0.5 and one FG line of quantity 0.5 with forecast 5 (the line floors 2.5 to a requirement of 2), when the materials read runs, then `stock_gap` is −2, the floor of −1.5 (the same as today). Amended 2026-11-26: a requirement of 2.5 cannot occur (L315) | - | `materials.service.test.ts` |
| AC11 | BR7 | Given a project in which `Prisma.Decimal` does not resolve, and two `.toFixed(2)` calls in scope, when R013 runs, then it reports exactly one setup violation | - | `r013.test.ts` |
| AC12 | BR8 | Given the existing tests of every touched module and the forecast tests, when the branch is done, then they pass with no changed expectation (the new AC9 and AC10 tests are the only new forecast expectations) | - | `bun run --cwd apps/api test` |
| AC13 | BR10 | Given the records, when the branch is done, then D07 and `check-conventions.md` name the scope, the two excluded folders, and the helpers, and the ADR is `Accepted` | - | doc review |

### Abuse cases

| ID | Misuse | Example | Expected | Rule | Test |
|---|---|---|---|---|---|
| AB1 | Business code in an excluded folder | A money calculation added under `forecast/` to avoid R013 | R013 does not report it; the CODE review rejects money or fractional quantity code in `forecast/` or `prodev/` outside the approved formulas | BR1 | review |
| AB2 | Rounding hidden in a helper | A money rounding written in `src/lib/` and called from `inventory/` | R013 does not report it; the CODE review flags business logic in `src/lib/` (D07, A08) | BR9 | review |
| AB3 | Exemption for money | An `R013_EXEMPT` entry with a reason for a price or a quantity | R013 accepts it; the entry shows in the rule file diff, and the CODE review rejects a money or quantity reason | BR4 | review |

### Coverage

| Category | Status | Source |
|---|---|---|
| Problem and outcome | Clear | #435; ADR 0016 Decision 3 ("A later issue widens it"); user request 2026-11-26 |
| Users and roles | N/A | Developer tooling; no role or permission |
| Scope and non-goals | Clear | Q1, Q5; Problem and impact |
| Business rules | Clear | Q1–Q5; ADR 0016 |
| Data and states | N/A | No schema or wire change |
| Edge cases | Clear | AC5 (0 ids), AC10 (negative gap), AC11 (no Prisma client) |
| Errors and messages | Clear | R013 messages; AC4, AC11 |
| Permissions and security | N/A | No route, permission, or auth change |
| Integrity (idempotency, races, N+1) | N/A | No write path change except BR5, which keeps one SQL statement |
| Integrations | N/A | None |
| Performance | Clear | The helpers keep the 1,000-row batch size |
| Non-functional (audit, logs) | N/A | No log or activity change |
| Rollout and compatibility | Clear | Gate-only change plus BR5 and BR6; no migration |

### Clarifications

### Session 2026-11-26

- Q1 (scope) → "Semua modul, kecuali forecast & prodev": `R013_SCOPES` = `src/modules/application/`, excluded `forecast/`, `prodev/` (BR1, BR2).
- Q2 (non-business references) → "Helper src/lib + allowlist sisa": chunk and period index helpers in `src/lib/`; progress and time to live as `R013_EXEMPT` entries (BR3, BR4).
- Q3 (`stock_gap`) → "Ya, hitung di Decimal" (BR6, AC9, AC10). Correction 2026-11-26 (T9 preparation): the float bug that Q3 named cannot occur (L315); BR6 stays as the user chose, as a refactor with characterization tests.
- Q4 (Prisma `any`) → "R013 lapor satu error setup" (BR7, AC11).
- Q5 (`src/lib/`) → "src/lib di luar scope, celah jadi item review" (BR9, AB2).
- D1 (design, period helper home) → "Tambah di period-month.ts shared": BR3 and AC6 name the shared period helpers (ADR 0017 Decision 3).

### Ready

Ready: 2026-11-26, user (solo).

SA hand-off (no screens): self-review against the Definition of Ready passed. Every BR has an AC or a
review row (BR1: AC1, AC2, AC3; BR2: AC4; BR3: AC5, AC6; BR4: AC3, AC7; BR5: AC8; BR6: AC9, AC10;
BR7: AC11; BR8: AC12; BR9: AB2; BR10: AC13). AB1–AB3 exist. Open items for ARC: the helper names and
files in `src/lib/`, the shape of the excluded-folder list, how R013 detects an unresolved Prisma
`Decimal`, and whether a new ADR supersedes ADR 0016 Decision 3. Next: ARC.

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus | `b35ded500` | Definition of Ready (`feature-discovery/references/coverage.md` §4) | 0 | Copied from `### Ready`: every BR has an AC or a review row; AB1–AB3 exist; no open question |
| self-review ARC | – | claude:opus | `53eda7856` → plan commit | `feature-plan` checklist | 0 | Every task has Owner, REQUIRED SKILL, Rules, Verification. AC1, AC2, AC4, AC7, AC11 → T10; AC3 → T10 (gate); AC5 → T6; AC6 → T7; AC8 → T8; AC9, AC10 → T9; AC12 → T11; AC13 → T13. BR1–BR10 mapped (BR9 → AB2 review). One track, no shared path; QA `n/a` reason recorded |
| review-PLAN | r1 | codex:gpt-6-luna (high, orca) | `d434fd674` | `.agents/prompt-review.md` stage PLAN, dispatch `ctx_b94f491921b4` | APPROVED | No finding; reviewer checked every in-scope R013 hit against T6–T8, N5, and Decimal receivers; `docs/reviews/2026-11-26-rounding-guard-widen-plan-r1.md` |
| start bundle | – | user | `26dda2bd7` | design + plan + mode + executor | approved | ADR 0017 and plan approved; mode 1; main executor `claude:haiku` confirmed; GitHub milestone #37, issue #474 |
| plan-fix | T9 | claude:opus | `f856a59bb` → this commit | read `src/lib/planning/recipe-bom.utils.ts:57-64` before the T9 spec | 0 | AC9 example unreachable: every BOM line floors, so the requirement is whole. AC9, AC10, N4, T9 Verification, brief, findings, and ADR 0017 Decision 6 amended; T9 becomes a characterization refactor; BR6 and the user's Q3 answer stay. Lesson L315 |
| build | T6 | claude:haiku (orca, ctx_13dc16e38c59) | `f856a59bb` → `b0c5bac85` | `bun run --cwd apps/api test src/test/lib/chunk.test.ts src/test/suppliers/ src/test/inventory/fg/ src/test/inventory/rm/` (orchestrator rerun) | 0 | chunk.test.ts RED (no module) then GREEN, 8 cases (AC5 both clauses); callers 1202 pass before and after, 1210 with chunk; `check:conventions` 0 errors; `typecheck` 0 with the 8 GB heap (L067); no lesson |
| build | T7 | claude:haiku (orca, ctx_86b1577ab511) | `f0a2ec578` → `fed42591b` | `bun test packages/shared/src/lib/period-month.test.ts`; `bun run --cwd apps/api test src/test/inventory/issuance/`; shared gate (orchestrator rerun) | 0 | 7 new cases RED (missing export) then GREEN, 19 pass (AC6 all three clauses); issuance 292 pass before and after; shared gate 0; worker ran web typecheck 0 and `check:conventions` 0; worker read only part of `feature-context-load` (gap noted, no effect on the diff); no lesson |
| build | T8 | claude:haiku (orca, ctx_2f88f42b1b06) | `fed42591b` → `a81da7b55` | `bun run --cwd apps/api test src/test/warehouse/stock-opname/` (orchestrator rerun) | 0 | AC8 case passes before and after (characterization; stored "12.34"); 144 pass; worker `check:conventions` 0 and typecheck 0; no lesson |
| build | T9 | claude:haiku (orca, ctx_375b817bb739) | `75b217756` → `f1f605a98` | `bun run --cwd apps/api test src/test/forecast/recipe/` (orchestrator rerun) | 0 | AC9 (requirement 1, gap 0) and AC10 (requirement 2, gap −2) pass before and after (characterization, L315); 192 pass; only `materials.service.test.ts` changed under `src/test/forecast` (additions only); no lesson beyond L315 |
| build | T10 | claude:haiku (orca, ctx_3a34a4bcba57) | `f1f605a98` → `b2419b3fb` | `bun run --cwd apps/api test src/test/conventions/`; `bun run --cwd apps/api check:conventions` (orchestrator rerun) | 0 | r013 33 pass (21 old unchanged + 12 new; AC1, AC2, AC4 both clauses, AC7, AC11 both, BR7 probe); conventions suite 91 pass; AC3 real code 0 errors (all 12 exemptions and both exclusions matched, else stale errors). Worker RED 6 fail; its first real run gave a false setup error (probe placed in `packages/shared/src`), fixed with a regression case. Three probe cases were written after the code (TDD order gap, recorded). No lesson: the task's own AC3 run caught it |
| self-review BE | T11 | claude:opus (BE holder, solo) | `b2419b3fb` → `96042e62a` | `backend-security-review`; AC12 test run; `apps/api gate` | 0 | `docs/reviews/2026-11-26-rounding-guard-widen-security.md` Status PASS; no high or medium finding; O1 low (allowlist granularity, by design); AC12 4184 pass; gate 0 (conventions 0, arch 62, tsc 0) |
| merge | T12 | claude:opus | `96042e62a` → `508b2b1b2` | `git merge --no-ff refactor/rounding-guard-widen-be` | 0 | Track be merged into `refactor/rounding-guard-widen`; no conflict |
| records | T13 | claude:opus | `508b2b1b2` → `2355ad2cf` | `rg -n R013 .agents/skills/backend-dev-flow/references docs/conventions/check-conventions.md` | 0 | AC13: D07 (rules.md, data.md), anti-patterns, S12 row, and check-conventions name the scope, `forecast/` and `prodev/` excluded, the setup check, and the helpers; no R013 hit names `purchase/` alone; ADR 0017 Accepted, ADR 0016 status line and architecture README updated; PRD row `qa`, Next QA |
| hand-off | T14 | claude:opus | `2355ad2cf` | – | – | Records commit; next QA (solo, same holder) |
| verify | O7 | claude:opus | `6a59d174d` | `bun .agents/skills/backend-verify/scripts/backend-verify.ts` (be worktree, fast-forwarded to `6a59d174d`) | 0 | bun, prisma, migrate, conventions 0 error 0 warn (R013 wide scope), arch 62 pass, typecheck, shared 2002 pass, API test 8198 pass 0 fail, parity, web typecheck, `check:security` PASS (31 changed files, 1 security scope) |
| review-CODE | r1 | codex:gpt-6-luna (medium, orca) | `234caca7d` | `.agents/prompt-review.md` stage CODE, dispatch `ctx_d50dd2ede8ad` | APPROVED | No finding; AC9/AC10 correction confirmed; `docs/reviews/2026-11-26-rounding-guard-widen-code-branch-r1.md` |
| self-review QA | T15 | claude:opus (QA holder, solo) | `234caca7d` | QA checklist (`docs/qa/README.md`) | 0 | QA report `n/a` reason holds (no endpoint, screen, or form change; values unchanged, AC8–AC10 characterization); every AC has a test or check (AC1–AC13 mapped in the ARC row; AC3 and AC12 in O7 and T11); CODE r1 APPROVED; no open finding |
