# Plan: FG stock exact month, "no stock count" marker, stock import numbers

Date: 2026-11-13 · Branch: `bugfix/fg-stock-exact-month` (flow §2.0) · Tier: Full (short plan, user decision)
Modules: [inventory RM stock period rule](../modules/inventory/rm-stock/README.md), [integration stock document](../modules/integration/stock-document/README.md)

## Change brief

User decisions of 2026-11-13: the warehouse runs a stock count ("SO") at the start of every
month, so the stock of a month is the stock recorded in that month. PR #306 applied this rule
to RM. This plan applies it to every FG reader, so RM, FG, Forecast, and outlet screens agree.

1. Every FG stock read uses the exact period month: the FG stock list and summary, the Forecast
   FG stock (`loadOpeningFgStock`, used by Forecast FG, the recipe BOM, and the Recommendation
   paired FG stock), the `need_produce` SQL of the FG safety update, the outlet stock screen,
   and the Integration API outlet stock. A month without a row reads 0.
2. A marker tells the user that 0 means "no stock count this month": the RM stock list, the FG
   stock list, and the RM Recommendation show "Belum SO bulan ini" with the last balance.
3. The RM and FG stock import previews reject an ambiguous number: a thousands dot ("1.000")
   and a decimal comma ("12,5"). Today FG reads "1.000" as 1, and both read "12,5" as 125.

Design note:
- Approach: change the read SQL only. The stock ledger and every writer keep the carry-forward
  baseline (`stock-ledger.ts`, `bulk.upsert.ts`, `reject.service.ts`).
- Permissions: none added. Data change: none; no migration. Inspected models: `fg_stocks`,
  `rm_stocks` (unique `(item, location_id, stock_condition, period_month)`).
- Contract change (additive, optional): `last_balance` on the RM and FG stock list item;
  `stock_last_balance` on the Forecast RM row. See N1.
- Codebase findings: FG readers with `period_month <=` are
  `inventory/fg/stock/stock.service.ts:221-229,268-273,366-369`,
  `forecast/internal/forecast.stock.shared.ts:20-30`,
  `forecast/internal/forecast.mutation.shared.ts:527-536`,
  `outlet/stock/stock.service.ts:64-71,137-142`,
  `modules/integration/outlet-stock/outlet-stock.service.ts:38-43,53-57,85-90`.
  `need_produce` uses the stock only for the actionable month
  (`lib/planning/forecast.formula.utils.ts:94-98`), so future months do not change.
  Dev database, November 2026: 37 of 257 FG would read 0 and 56 lower; all FG stock is in
  4 warehouses; 625 of 760 item-location pairs already have a November row.

Non-goals: a month-opening job (the user chose the stock count instead); a marker on the
Forecast FG, outlet stock, or summary screens; the issuance and master-data imports, which use
the same `sanitizeNumber` and keep the ambiguity; "Di QC" (already exact month).

Risk the user accepted: an Integration API client reads 0 for an outlet FG from the first day
of a month until that outlet has a row in the month.

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | shared contract | `packages/shared/src/inventory/rm/stock/stock.schema.ts`, `packages/shared/src/inventory/fg/stock/stock.schema.ts` (+ `.schema.test.ts`), `packages/shared/src/forecast/rm/rm-forecast.schema.ts` (+ test), `packages/shared/src/lib/ambiguous-number.ts` (+ test), `packages/shared/src/lib/index` export if one exists | `backend-dev-flow`, `backend-testing` | H01, H07, R009 | `cd packages/shared && bun test src/inventory src/forecast/rm src/lib` (new tests fail first); `bun run --cwd packages/shared gate`; `bun run check:parity` | – |
| T2 | be | service | `apps/api/src/modules/application/inventory/fg/stock/stock.service.ts`, `apps/api/src/modules/application/inventory/rm/stock/stock.service.ts`, `apps/api/src/test/inventory/fg/stock/stock.service.test.ts`, `apps/api/src/test/inventory/rm/stock/stock.service.test.ts` | `backend-database`, `backend-testing` | D04, D09, D10, T09 | `bun run --cwd apps/api test src/test/inventory/fg/stock src/test/inventory/rm/stock` (exact-month and `last_balance` tests fail first) | T1 |
| T3 | be-forecast | service | `apps/api/src/modules/application/forecast/internal/forecast.stock.shared.ts`, `forecast.mutation.shared.ts`, `forecast/rm/internal/rm-forecast.read.shared.ts` or the mapper that sets `current_stock`, `apps/api/src/test/forecast/` | `backend-database`, `backend-testing` | D04, D09, T09 | `bun run --cwd apps/api test src/test/forecast` (FG exact-month and `stock_last_balance` tests fail first) | T1 |
| T4 | be-outlet | service | `apps/api/src/modules/application/outlet/stock/stock.service.ts`, `apps/api/src/test/outlet/` | `backend-database`, `backend-testing` | D04, T09 | `bun run --cwd apps/api test src/test/outlet` (exact-month test fails first) | – |
| T5 | be-integration | service | `apps/api/src/modules/integration/outlet-stock/outlet-stock.service.ts`, `apps/api/src/test/integration/` (outlet stock tests), `docs/integration/openapi.v1.json`, `docs/integration/README.md` | `backend-database`, `backend-testing` | D04, S24, T09 | `bun run --cwd apps/api test src/test/integration` (exact-month test fails first) | – |
| T6 | be | service | `apps/api/src/modules/application/inventory/rm/stock/import/import.service.ts`, `apps/api/src/modules/application/inventory/fg/stock/import/import.service.ts`, `apps/api/src/test/inventory/{rm,fg}/stock/import/service.test.ts` | `import-pipeline`, `backend-testing` | S12, H02 | `bun run --cwd apps/api test src/test/inventory/rm/stock/import src/test/inventory/fg/stock/import` (FG "1.000" and "12,5" tests fail first) | T1 |
| T7 | fe | ui | `apps/web/src/features/inventory/rm/stock/components/table/`, `apps/web/src/features/inventory/fg/stock/components/table/`, their `__tests__` | `frontend-design`, `frontend-ui`, `frontend-testing` | DS-M, FU, FT | `bun run --cwd apps/web test:ui` for the two table tests (marker test fails first); `visual: /inventory/rm/stock, /inventory/fg/stock` | T1, T2 |
| T8 | fe | ui | `apps/web/src/features/forecast/rm/components/recommendation-columns.tsx` or `column-cells.tsx`, `apps/web/src/test/forecast/rm/components/recommendation-columns.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-testing` | DS-M, FU, FT | `bun run --cwd apps/web test:ui src/test/forecast/rm/components/recommendation-columns.test.tsx` (marker test fails first); `visual: /forecast/rm` | T1, T3 |
| T9 | docs | docs | `docs/modules/inventory/rm-stock/README.md`, `docs/modules/integration/stock-document/` (as-of rule), `docs/modules/qc/handover-to-fg/README.md` if it cites the FG rule, `apps/api/docs/application/inventory/fg/stock/README.md` (two lines), `docs/reviews/2026-11-12-stock-month-sop-debt-be-security.md` (correct the FG thousands-dot sentence), `docs/testing/inventory-stock-exact-month-fe-uit.md` | `module-documentation` | – | links resolve; every BR names a test (L007); runs before the last CODE review | T2–T8 |

Notes:
- N1 (contract): `last_balance` is `{ period_month: "YYYY-MM", physical_qty: number } | null`,
  optional. It is set only when the item has no row in the selected month (inside the location
  filter) and the latest earlier month has a physical total other than 0. `stock_last_balance`
  on the Forecast RM row is `{ period_month, qty } | null`, optional: the latest earlier
  operational GOOD total, only when the RM has no operational row in the read month. A Kertas
  Tester member row (its stock is the paired FG stock) carries null.
- N2 (query shape): one batched query per page for the last balance (`DISTINCT ON` over the
  page ids with `period_month <` the selected month). No query per row (D09).
- N3 (numbers): `isAmbiguousNumberText` is true for a thousands dot (`^\d{1,3}(\.\d{3})+$`) and
  for a comma that is not a thousands comma (a text with a comma that does not match
  `^\d{1,3}(,\d{3})+(\.\d+)?$`). The RM preview replaces its local `THOUSANDS_DOT` with it.
- N4 (UI wording): badge "Belum SO bulan ini"; caption "Saldo terakhir <Mon YYYY>: <qty>".
- N5 (integration): the response shape does not change. `qty` is the quantity of the current
  month only; the OpenAPI description and the README state it.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:fable (this session) | `bugfix/fg-stock-exact-month` | `packages/shared/src/inventory/{rm,fg}/stock/`, `packages/shared/src/forecast/rm/`, `packages/shared/src/lib/ambiguous-number.ts` | `apps/` |
| be, be-forecast, be-outlet, be-integration | claude:fable (this session) | same branch | the `apps/api/src` files and tests in T2–T6, `docs/integration/` | `apps/web/`, `packages/` after T1 |
| fe | claude:fable (this session) | same branch | the `apps/web/src` files and tests in T7–T8 | `apps/api/`, `packages/` |
| docs | claude:fable (this session) | same branch | the files in T9, this plan's ledger | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: `1` (Full execution, user choice 2026-11-13)
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `claude:fable` (this session)
- Doc reviewer: `none` (user decision: short plan, no separate design phase)
- Main executor (contract + be): `claude:fable` (this session)
- Parallel executors (fe, be-<module>, or `none`): `none`
- Code reviewer: `codex:gpt-6-luna`, effort `medium`
- Review cap: 5
- Finish: push + draft PR
- GitHub tracking: `no`
- Team mode: `solo`
- Contract SHA: `c546486a`
- Fork SHA (track worktrees start here): `n/a` (one branch)
- Base commit: `2290eaa9` (plan commit; code base `f813b050`)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): main checkout; test database `flamboyan_test`, `REDIS_DB` 4 (`apps/api/.env.test`); no dev server needed until the visual checks

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| T1 | T1 | claude:opus-5.5 | 5171ef11 → c546486a | `cd packages/shared && bun test src/lib src/inventory src/forecast/rm`; `bun run --cwd packages/shared gate`; `bun run check:parity` | RED 7 fail → 0; gate 1303 pass; parity 0/0 | no lesson |
| T2 | T2 | claude:opus-5.5 | c546486a → ebe94946 | `bun run --cwd apps/api test src/test/inventory/fg/stock src/test/inventory/rm/stock` | RED 7 fail → 267 pass | no lesson |
| T3 | T3 | claude:opus-5.5 | ebe94946 → 8bf1d453 | `bun run --cwd apps/api test src/test/forecast` | RED (stock reader, Others need_produce, read-time) → 1466 pass; the BR9 list and anchor tests were written with the code, not RED first; the Open PO query count rose by one batched query | no lesson |
| T4 | T4 | claude:opus-5.5 | 8bf1d453 → 4823b148 | `bun run --cwd apps/api test src/test/outlet` | RED 3 fail → 151 pass | no lesson |
| T5 | T5 | claude:opus-5.5 | 4823b148 → d4fa3ac7 | `bun run --cwd apps/api test src/test/integration`; `bun run --cwd apps/api integration:openapi` | RED 4 fail → 156 pass; openapi test 13 pass | no lesson |
| T6 | T6 | claude:opus-5.5 | d4fa3ac7 → 6e60e72d | `bun run --cwd apps/api test src/test/inventory/rm/stock/import src/test/inventory/fg/stock/import`; API gate | RED 2 fail → 120 pass; gate pass | no lesson |
| T7 | T7 | claude:opus-5.5 | 6e60e72d → 008cbbef | `bunx vitest run --config vitest.ui.config.ts src/features/inventory` | RED 2 fail → 35 pass; visual U01, U02 | no lesson |
| T8 | T8 | claude:opus-5.5 | 008cbbef → cae381e8 | `bunx vitest run --config vitest.ui.config.ts src/test/forecast/rm`; web gate | RED 1 fail → 189 pass; gate pass (1 warn in an untouched file); visual U03 | no lesson |
| T9 | T9 | claude:opus-5.5 | cae381e8 → this commit | links; `lessons.ts check` | ok | Correction of the 2026-11-12 evidence sentence (FG "1.580"); no lesson: a one-off wrong claim, fixed with its test (AC7b) |
| security | be, fe | claude:opus-5.5 | 0de59958 → c81de9b2 | backend-security-review, frontend-security-review; `bun run check:security --base f813b050` | PASS, 1 low accepted | [be](../reviews/2026-11-13-fg-stock-exact-month-be-security.md), [fe](../reviews/2026-11-13-fg-stock-exact-month-fe-security.md) |
| review-CODE-r1 | all | codex:gpt-6-luna (medium) | c81de9b2 | `codex exec -s read-only`, 3 slices | a, b APPROVED; c REVISE 1 medium (FD08) | [r1](../reviews/2026-11-13-fg-stock-exact-month-code-branch-r1.md) |
| review-CODE-r2 | c | codex:gpt-6-luna (medium) | 827fcbbd | `codex exec -s read-only` | APPROVED | [r2](../reviews/2026-11-13-fg-stock-exact-month-code-branch-r2.md) |
| merge-main | – | claude:opus-5.5 | → 82fb2ec9 → 81e9a497 | `git merge origin/main` (PR #309); affected UI tests; `tsc` | clean merge dropped the Badge import; fixed | L151 |
| review-CODE-r3 | merge | codex:gpt-6-luna (medium) | 81e9a497 | `codex exec -s read-only` | APPROVED | [r3](../reviews/2026-11-13-fg-stock-exact-month-code-branch-r3.md) |
| verify | all | claude:opus-5.5 | c81de9b2 (API), 81e9a497 (web) | check:bun; API gate; shared gate; API test; parity; web gate; test:ui; check:security --base merge-base | all exit 0; API 5375 pass; web 2615 logic, 1766 UI; parity 0/0; security PASS | session scratchpad logs |
