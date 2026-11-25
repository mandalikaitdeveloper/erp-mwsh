# Rounding guard: widen R013 beyond purchase

Status: discovery (2026-11-26). Branch `refactor/rounding-guard-widen` from `main` `597a5fa22`.
Follow-up of #435 and PR #473 (pilot). Prior decision: `docs/architecture/0016-rounding-primitives-guard.md`.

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
    Both are RM fractional quantities as `number`; the float difference is floored.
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
3. **Only 3 candidates touch quantities, and only one may change a result today**
   (`materials.service.ts:124`). The value of the widening is mostly the guard for new code.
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
| AC9 | BR6 | Given operational stock 1.13 and a total requirement 0.13 of one RM, when the materials read runs, then `stock_gap` is 1 (float gives `floor(0.9999999999999999)` = 0) | - | `materials.service.test.ts` |
| AC10 | BR6 | Given stock 0 and a total requirement 2.5, when the materials read runs, then `stock_gap` is −3 (the same as today) | - | `materials.service.test.ts` |
| AC11 | BR7 | Given a project in which `Prisma.Decimal` does not resolve, and two `.toFixed(2)` calls in scope, when R013 runs, then it reports exactly one setup violation | - | `r013.test.ts` |
| AC12 | BR8 | Given the existing tests of every touched module and the forecast tests, when the branch is done, then they pass with no changed expectation (the new AC9 test is the only new forecast expectation) | - | `bun run --cwd apps/api test` |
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
- Q3 (`stock_gap`) → "Ya, hitung di Decimal" (BR6, AC9, AC10).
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
