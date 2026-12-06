# Plan: Forecast FG top 6 forecast groups

Date: 2026-12-05 · Branch: `feature/forecast-group-top6-gold` (flow §2.0) · Tier: Standard
Modules: [forecast / group-top6](../modules/forecast/group-top6/README.md)

## Change brief

The Forecast FG table colors forecast groups by `id` order, so the color says nothing about
importance. This change ranks the groups by total sales M−1 in the backend and marks rank #1–#6
with a new `highlight` token (`#B8935A`), a rank pill, and a boundary line, on the screen and in
the print. Other groups keep the current cycle; adjacent groups always differ.

- Requirements: [README → Business rules, Acceptance criteria](../modules/forecast/group-top6/README.md).
- Design delta: [ui.md](../modules/forecast/group-top6/ui.md), [api.md](../modules/forecast/group-top6/api.md).
- Codebase findings: [README → Codebase findings](../modules/forecast/group-top6/README.md#codebase-findings).
  The list order already uses group sales M−1 (`forecast.read.shared.ts:67-76`); the rank is not
  returned. The top 6 span 37 rows on development data, so a frontend rank is wrong on page 2.
- Inspected model: `ForecastGroup` (`apps/api/prisma/schema.prisma:645`). No schema change, no
  migration (flow §6.2 step 1).
- Non-goals: the Others tab, CSV export, row order, forecast numbers.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA. One holder (Mikael Aditya N) holds
every position; this inline session runs each group in order and records each hand-off in the
ledger.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed (2026-12-05); SA self-review copied as the `self-review SA` row | ARC (Mikael Aditya N) |
| ARC | Mikael Aditya N | T4–T6, T17–T18 | Start bundle approved, `self-review ARC` row, contract SHA with `packages/shared gate` green. Records: module docs `implemented`, PRD row `qa` | BE, FE (Mikael Aditya N); after T18: QA |
| BE | Mikael Aditya N | T7–T10 | `be` tasks in the ledger, affected tests and API type check green, security self-review | ARC (Mikael Aditya N) |
| FE | Mikael Aditya N | T11–T16 | `fe` tasks in the ledger, affected tests and web type check green, security self-review | ARC (Mikael Aditya N) |
| QA | Mikael Aditya N | T19–T22 | CODE branch review `APPROVED`, QA report PASS, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/forecast/group-top6/README.md`, `docs/modules/forecast/group-top6/ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-12-05 (commit `e3512eaac`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, AC2/AC3 cover the tie and zero-sales boundaries, every `ui.md` element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Ledger hand-off: commit `3352e226f`, next ARC (Mikael Aditya N) | T2 |
| T4 | contract | ARC | shared contract | `packages/shared/src/forecast/forecast.schema.ts`, `packages/shared/src/forecast/forecast.schema.test.ts`, `packages/shared/src/forecast/table-report.schema.test.ts` | `backend-dev-flow`, `backend-module`, `print-report` | H01, H06, H07 | `cd packages/shared && bun test src/forecast` (rank field and print selector cases fail first); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (L247). See N1 | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC`: plan checklist, `references/plan-checks.md` greps, every endpoint has a consumer | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Ledger hand-off: contract SHA, next BE and FE (Mikael Aditya N) | T4, T5 |
| T7 | be | BE | service | `apps/api/src/modules/application/forecast/internal/forecast.read.shared.ts`, `apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts`, `apps/api/src/test/forecast/forecast.service.test.ts` | `backend-database`, `backend-testing` | D04, R010 | `bun run --cwd apps/api test src/test/forecast/forecast.service.test.ts` (AC1, AC2, AC3, AC4 page 2 with take 25, AC5 search, Others rows null: fail first); `bun run --cwd apps/api typecheck`. See N2 | T6 |
| T8 | be | BE | endpoint | `apps/api/src/modules/application/forecast/forecast.service.ts`, `apps/api/src/test/forecast/forecast.service.test.ts`, `apps/api/src/test/reports/forecast-reports.routes.test.ts` | `backend-endpoint`, `print-report`, `backend-testing` | A01, S01, H06 | `bun run --cwd apps/api test src/test/reports/forecast-reports.routes.test.ts` (print with the three `forecast_group_*` keys returns id, name, rank; without them the legacy shape; CSV and Others print reject the keys with 422 (route validation, L292); 401 and 403 stay: fail first); `bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; security evidence file; ledger row `self-review BE` | T8 |
| T10 | be | BE | hand-off | – | none (hand-off) | – | Ledger hand-off: BE commits, next ARC (Mikael Aditya N) | T9 |
| T11 | fe | FE | ui | `apps/web/src/styles.css`, `docs/DESIGN.md`, `docs/design.rules.json`, `apps/web/src/test/arch/palette.arch.test.ts` | `frontend-ui` | DS-C02, DS-C03, DS-C08, DS-P01 | `bun run --cwd apps/web test src/test/arch/palette.arch.test.ts` (locks `--highlight: #B8935A` and its foreground: fails first; AC9); `bun run --cwd apps/web typecheck`. See N3, N4 | T6 |
| T12 | fe | FE | ui | `apps/web/src/features/forecast/components/forecast-group-colors.ts`, `apps/web/src/test/forecast/components/forecast-group-colors.test.ts` | `frontend-ui`, `frontend-testing` | DS-C07, FT02 | `bun run --cwd apps/web test:logic src/test/forecast/components/forecast-group-colors.test.ts` (rank tints AC6, cycle by appearance with adjacent groups different AC7, no group no class, boundary on first non-top row after a top row: fail first); `bun run --cwd apps/web typecheck` | T11 |
| T13 | fe | FE | ui | `apps/web/src/features/forecast/components/forecast-group-label.tsx`, `apps/web/src/features/forecast/components/forecast-product-label.tsx`, `apps/web/src/features/forecast/components/index.tsx`, `apps/web/src/test/forecast/components/forecast-components.test.tsx`, `apps/web/src/test/forecast/components/index.test.tsx` | `frontend-ui`, `frontend-testing` | DS-N04, DS-C04, FT03 | `bun run --cwd apps/web test:ui src/test/forecast/components/forecast-components.test.tsx src/test/forecast/components/index.test.tsx` (rank 1–6 rows show the pill "#<rank> <name>" with highlight classes; rank 7, rank null, and ungrouped rows show no pill; `index.test.tsx` color case keeps passing with rank null: fail first; AC5, AC6); `bun run --cwd apps/web typecheck` | T12 |
| T14 | fe | FE | api-client | `apps/web/src/features/forecast/forecast.service.ts`, `apps/web/src/test/reports/forecast-reports.service.test.ts` | `frontend-api-client`, `print-report`, `frontend-testing` | FA02, FT02 | `bun run --cwd apps/web test:logic src/test/reports/forecast-reports.service.test.ts` (FG print request appends `forecast_group_id`, `forecast_group_name`, `forecast_group_rank` next to `model_used` when `fg_name` is selected, `forecast.service.ts:132`; CSV and Others print do not: fail first); `bun run --cwd apps/web typecheck` | T6 |
| T15 | fe | FE | ui | `apps/web/src/features/forecast/components/forecast-print.ts`, `apps/web/src/test/forecast/components/forecast-print.test.ts` | `print-report`, `frontend-ui`, `frontend-testing` | FS03, DS-C02 | `bun run --cwd apps/web test:logic src/test/forecast/components/forecast-print.test.ts` (top 6 rows get tint classes and the rank pill, boundary class on the first non-top row, other groups cycle, group name is HTML-escaped: fail first; AC8); `bun run --cwd apps/web typecheck`; `visual: Forecast FG print` | T12, T14 |
| T16 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; security evidence file; each `ui.md` Elements row and permission matrix line checked against the components (L230); `visual: /forecast` page 1 and page 2 with take 25; ledger row `self-review FE` | T13, T15 |
| T17 | docs | ARC | docs | `docs/modules/forecast/group-top6/`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Links resolve; status `implemented`; PRD row `qa` with `Next: QA`; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T10, T16 |
| T18 | docs | ARC | hand-off | – | none (hand-off) | – | Ledger hand-off: records commit, next QA (Mikael Aditya N) | T17 |
| T19 | qa | QA | black box | `docs/qa/2026-12-05-forecast-group-top6.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC1–AC9 with the boundary (rank 6/7, page 2, zero sales) and permission cases; every row PASS | T18 |
| T20 | qa | QA | white box | `docs/qa/2026-12-05-forecast-group-top6.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR9 with `path:line` and its test; security evidence PASS; CODE branch review (Codex) `APPROVED` | T18 |
| T21 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a BB case, every BR a WB row, every finding a status | T19, T20 |
| T22 | qa | QA | hand-off | `docs/qa/2026-12-05-forecast-group-top6.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`, end stop to the user | T21 |

Notes:
- N1: `ResponseForecastSchema` (`packages/shared/src/forecast/forecast.schema.ts:129`) gets
  `forecast_group_rank` as an optional nullable positive integer (L212: the lock adds response
  fields as optional). `ResponseForecastGroupMembershipSchema` (`settings/group.schema.ts:10`)
  does not change. The print column union (`forecast.schema.ts:274`) adds the literals
  `forecast_group_id`, `forecast_group_name`, and `forecast_group_rank`, with a refine that
  each needs `fg_name`, as `model_used` does (`forecast.schema.ts:276-279`). The print response
  validates the projected values (rank: positive integer or null; id and name: string or null),
  next to `validateForecastModelProjection` (`forecast.schema.ts:308`). The CSV and Others
  report columns stay unchanged, so they reject the keys. One cell is one primitive and row keys
  must match the columns (`packages/shared/src/report/report.schema.ts:28`, `:48-53`), so the
  three values are three columns (ARC correction before T4, 2026-12-05).
- N2: present code `forecast.read.shared.ts:42-58` sums group sales M−1 in `groupSalesJoin`.
  T7 ranks the groups with `ROW_NUMBER() OVER (ORDER BY total_sales DESC, name_key, id)` over
  groups with `total_sales > 0`, in the same join, before search and paging (BR3). The Others
  tab returns `null`. Raw SQL stays a tagged template.
- N3: `DS-P01` (`docs/DESIGN.md:851-856`) and the checklist line `docs/DESIGN.md:872` say the print is grayscale. T11 amends both: the print base stays neutral; Forecast prints (`forecast-print.ts`) may use data colors with the screen meaning. Reason: the colored RM prints predate DS-P01 (`24190b438` vs `5922a953e`).
- N4: `DS-C03` keeps the ban on `gold`. A new rule (`DS-C09`) in `docs/DESIGN.md` allows
  `highlight` only for rank emphasis; `highlight-foreground` must reach 4.5:1 on both tints
  (`ui.md` → Contrast).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC (this session) | `feature/forecast-group-top6-gold` | `packages/shared/src/forecast/` | `apps/web/`, `apps/api/src/` |
| be | BE (this session) | `feature/forecast-group-top6-gold` | `apps/api/src/modules/application/forecast/`, `apps/api/src/test/forecast/` | `apps/web/`, `packages/` |
| fe | FE (this session) | `feature/forecast-group-top6-gold` | `apps/web/src/features/forecast/`, `apps/web/src/test/forecast/`, `apps/web/src/test/reports/forecast-reports.service.test.ts`, `apps/web/src/styles.css`, `apps/web/src/test/arch/palette.arch.test.ts`, `docs/DESIGN.md`, `docs/design.rules.json` | `apps/api/`, `packages/` |
| docs | ARC (this session) | `feature/forecast-group-top6-gold`, after the tracks | `docs/modules/forecast/group-top6/`, `docs/prd/README.md`, Postman collection, this plan's ledger | `apps/*/src/`, `packages/` |
| qa | QA (this session) | `feature/forecast-group-top6-gold`, after the records commit | `docs/qa/2026-12-05-forecast-group-top6.md`, its review records in `docs/reviews/`, this plan's ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (Full execution; user, 2026-12-05)
- Transport: `orca` (named executors turn the run into a pipeline; `orchestrator`)
- Orchestrator: `claude:claude-opus-5-5` (this session: planning, specs, verification, gates)
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6-luna` (effort medium)
- Main executor (contract, or the only track; solo: may also run `be`): `claude:haiku` (Orca worker; contract)
- Parallel executors: `be = claude:haiku; fe = codex:gpt-6.1-terra` (effort high, L439)
- Code reviewer: split per track (user, 2026-12-05): contract + be = `codex:gpt-6-luna` (effort medium); fe = `claude:sonnet` (read-only, new session). The CODE branch review runs as the same two slices
- Review cap: 2 rounds per stage (Standard, `.agents/prompt-review.md` rule 5; the roster asked 3)
- Finish: `push + draft PR + CI check`, PR base `main` (user, 2026-12-05: "ini langsung ke main")
- GitHub tracking: `no`
- Team mode: `team`
- Positions: `SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N`
- QA report: `docs/qa/2026-12-05-forecast-group-top6.md`
- Contract SHA: `3fa778451`
- Fork SHA: `3fa778451` (track worktrees `../Forecast-Big-6-be`, `../Forecast-Big-6-fe`)
- Base commit: `cabb33da2`
- Environment per track: feature worktree (contract, O7 baseline): dev `flamboyan_top6`, test `flamboyan_top6_test`, test Redis 6380 index 8. be: dev `flamboyan_top6_be`, test `flamboyan_top6_be_test`, test Redis 6380 index 9. fe: Vitest only, no database or Redis. Indexes 8 and 9 had `dbsize` 0 on 2026-12-05

## Discovery

Discovery lives in the module README (`docs/modules/forecast/group-top6/README.md`).

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | `e3512eaac` → `3352e226f` | manual checklist | 0 | 9 BR, 9 AC; AC2 tie, AC3 zero sales, AC4 page split; every `ui.md` element names its endpoint and field |
| review DESIGN+PLAN r1 | – | codex:gpt-6-luna (medium) | `b4a6483f6` | Orca worker review | 0 | REVISE; F1, F2 rejected with evidence (`docs/reviews/2026-12-05-forecast-group-top6-design-plan-r1.md`) |
| review DESIGN+PLAN r2 | – | codex:gpt-6-luna (medium) | `66470afb5` | Orca worker review | 0 | APPROVED (`docs/reviews/2026-12-05-forecast-group-top6-design-plan-r2.md`) |
| self-review ARC | – | claude:claude-opus-5-5 | `66470afb5` | plan checklist + `references/plan-checks.md` greps | 0 | Every task has Owner, skill, rules, Verification; BR1–BR9 and AC1–AC9 map to T4, T7, T8, T11–T15; print column callers (`forecast.service.ts:132`, `forecast-reports.service.test.ts:100`) and color test (`index.test.tsx:540`) have owner rows; no path in two tracks |
| O3 probe | – | claude:haiku (Orca 1.4.290, claude 2.1.332) | – | worker smoke probe | 0 | pass: file, `bun --version` 1.4.5, `git status`, `pg_isready`, `redis-cli ping`, two commits, `worker_done` |
| O3 probe | – | codex:gpt-6.1-terra effort high (Orca 1.4.290, codex 0.172.0) | – | worker smoke probe | 0 | pass: same checks, two commits, `worker_done` |
| contract | T4 | claude:haiku | `cabb33da2` → `3fa778451` | `cd packages/shared && bun test src/forecast`; `bun run --cwd packages/shared gate`; `bun run check:parity`; `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | 0 | RED 10 fail → GREEN; shared gate 2277 pass; orchestrator rerun `bun test src/forecast` 544 pass, 0 fail |
| hand-off ARC | T6 | claude:claude-opus-5-5 | `3fa778451` | – | 0 | Contract SHA `3fa778451`; next BE and FE (Mikael Aditya N) |
| be | T7 | claude:haiku | `3fa778451` → `8c444f925` | `bun run --cwd apps/api test src/test/forecast/forecast.service.test.ts`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` | 0 | RED 7 fail → GREEN 156 pass; AC4 fixture uses 9 members for the rank 5 group so take 25 splits it (spec number was wrong); constant query count 10 → 11; orchestrator rerun 156 pass |
| fe | T11 | codex:gpt-6.1-terra (high) | `3fa778451` → `73c7d7ccc` | `bun run --cwd apps/web test src/test/arch/palette.arch.test.ts`; `bun run --cwd apps/web typecheck` | 0 | RED 1 fail → GREEN 4 pass; DS-C09 added, DS-P01 amended; orchestrator rerun 4 pass |
| fe | T12 | codex:gpt-6.1-terra (high) | `73c7d7ccc` → `cad3e2011` | `bun run --cwd apps/web test:logic src/test/forecast/components/forecast-group-colors.test.ts`; `test:ui .../index.test.tsx`; typecheck | 0 | RED 2 fail → GREEN 2 pass (exact class strings for tints, cycle, boundary, left edge); index 33 pass; orchestrator rerun 2 pass |
| be | T8 | claude:haiku | `8c444f925` → `fdf6fb04e` | `bun run --cwd apps/api test src/test/forecast/forecast.service.test.ts`; `bun run --cwd apps/api test src/test/reports/forecast-reports.routes.test.ts`; API typecheck | 0 | RED → GREEN 158 and 8 pass; CSV and Others reject the keys with 422 (plan text said 400; route validation returns 422, L292); route test file is `apps/api/src/test/reports/forecast-reports.routes.test.ts`; orchestrator rerun 8 pass |
| fe | T13 | codex:gpt-6.1-terra (high) | `cad3e2011` → `7f3d57481` | `bun run --cwd apps/web test:ui src/test/forecast/components/forecast-components.test.tsx src/test/forecast/components/index.test.tsx`; typecheck | 0 | RED → GREEN 57 pass; orchestrator rerun 57 pass |
| be | T9 | claude:haiku | `fdf6fb04e` → `78ac97e95` | backend-security-review on `3fa778451..fdf6fb04e` | 0 | `docs/reviews/2026-12-05-forecast-group-top6-be-security.md` Status: PASS; 3 low notes: N1 `columns` array without `.max()` in `createReportRequestSchema` (pre-existing, not in this diff), group id in print response (hidden column), one bounded aggregate per list call |
| fe | T14 | codex:gpt-6.1-terra (high) | `7f3d57481` → `e168a634c` | `bun run --cwd apps/web test:logic src/test/reports/forecast-reports.service.test.ts`; `test:ui src/test/reports`; typecheck | 0 | RED 1 fail → GREEN 9 pass; 52 UI pass; orchestrator rerun 9 pass |
| hand-off BE | T10 | claude:claude-opus-5-5 | `78ac97e95` → `f2d82c19b` | `git merge --no-ff feature/forecast-group-top6-gold-be` | 0 | be track merged into the feature branch; next ARC (Mikael Aditya N) for records |
| fe | T15 | codex:gpt-6.1-terra (high) | `e168a634c` → `87d7925cc` | `bun run --cwd apps/web test:logic src/test/forecast/components/forecast-print.test.ts src/test/forecast/components/forecast-group-colors.test.ts`; typecheck | 0 | RED → GREEN; shared `forecastGroupTones` helper for screen and print; group name escaped; orchestrator rerun 34 pass |
| fe | T16 | codex:gpt-6.1-terra (high) | `87d7925cc` → `1f934818b` | frontend-security-review; `verify-greps.ts --include-ui`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` | 0 | 1 medium (muted text on the 24 % tint = 4.48:1) accepted; 1 low (boundary before an ungrouped row) rejected: the line marks the end of the top 6 (`ui.md` updated `98f396add`) |
| fe | T16 fix | codex:gpt-6.1-terra (high) | `1f934818b` → `4ed5ca6e1` | logic + UI tests, verify-greps, web gate | 0 | strong tint 20 % (`90ad0a29c`), print `#f1e9de`; evidence Status: PASS |
| hand-off FE | T16 | claude:claude-opus-5-5 | `4ed5ca6e1` → `ba61d90ab` | `git merge --no-ff feature/forecast-group-top6-gold-fe` | 0 | fe track merged; next ARC for records |
| O7 baseline | – | claude:claude-opus-5-5 | `ba61d90ab` | `bun run check:bun`; API build; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`; `bun run --cwd packages/shared gate`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui`; `bun scripts/check-parity.ts --strict`; `bun run --cwd apps/api test` | 0 | shared 2277 pass; web 4287 pass; UI 3298 pass; parity 0 error; API 8938 pass, 0 fail |
| O7 security | – | claude:claude-opus-5-5 | `ba61d90ab` | `bun run check:security -- --base 5cb886f1d --head HEAD` | 1 | `Evidence is missing Re-review:` in the be evidence; 0 findings |
| be evidence fix | T9 | claude:haiku | `78ac97e95` → `f2cebcd3f` | service and route tests | 0 | Re-review line: 158 and 8 pass; merged into the feature branch |
| O7 security | – | claude:claude-opus-5-5 | merge of `f2cebcd3f` | `bun run check:security -- --base 5cb886f1d --head HEAD` | 0 | PASS (31 changed files, 2 security scopes); matches both evidence `Re-review:` lines |
| records | T17 | claude:claude-opus-5-5 | – | module docs `implemented`; PRD row `qa`, Next QA; plan T8 file and 422 text corrected | 0 | no endpoint or permission change, so no Postman change |
| hand-off ARC | T18 | claude:claude-opus-5-5 | – | – | 0 | next QA (Mikael Aditya N): CODE branch review, then QA report |
| CODE branch r1 | – | be: codex:gpt-6-luna (medium); fe: claude:sonnet | `43b61463d` | 5 read-only slices (`cli`) | 0 | be1, fe1, fe2, fe3 APPROVED; be2 REVISE (F1 medium accepted); lows: 3 accepted, 2 rejected (`docs/reviews/2026-12-05-forecast-group-top6-code-branch-r1.md`) |
| fix be | – | claude:haiku | `f2cebcd3f` → `cbe6191f4` | `bun run --cwd apps/api test src/test/reports/forecast-reports.routes.test.ts`; API typecheck | 0 | route test asserts columns and id, name, rank values; 9 pass |
| fix fe | – | codex:gpt-6.1-terra (high) | `4ed5ca6e1` → `13b82c65d` | logic, UI, verify-greps, web gate | 0 | `isTopForecastRank`; edge tests; logic 35, UI 57, gate 4288 pass |
| merge + rerun | – | claude:claude-opus-5-5 | → `da02376b4` | route test; `test:logic src/test/forecast/components`; UI tests; web typecheck | 0 | 9, 44, 57 pass; tsc 0 |
| CODE branch r2 | – | be: codex:gpt-6-luna (medium); fe: claude:sonnet | `da02376b4` | delta review | 0 | both APPROVED (`docs/reviews/2026-12-05-forecast-group-top6-code-branch-r2.md`) |
| live QA | T19 | claude:haiku (Agent subagent, Orca browser) | `0840fde2a` | scripted browser checks on `flamboyan_top6` (dev copy), API :3100, web :3101 | 0 | AC4–AC8 PASS; light and strong tints too close (Q1) |
| fix fe (QA Q1) | – | codex:gpt-6.1-terra (high) | `13b82c65d` → `d88a993ea` | logic 44, UI 57, verify-greps, typecheck | 0 | light tint 6 % (user decision); merged `57cc50054` |
| CODE branch r3 | – | claude:sonnet | `57cc50054` | scope-limited review of the fix diff | 0 | APPROVED (`docs/reviews/2026-12-05-forecast-group-top6-code-branch-r3.md`) |
| live QA recheck | T19 | claude:haiku | `892318e8c` | browser recheck | 0 | screen `/6` and `/20`, print rgb(251,249,245) and rgb(241,233,222); orchestrator checked S5 and S7 |
| QA report | T19, T20 | claude:claude-opus-5-5 | `892318e8c` | – | 0 | `docs/qa/2026-12-05-forecast-group-top6.md`: BB1–BB13 and WB1–WB9 PASS |
| self-review QA | T21 | claude:claude-opus-5-5 | `892318e8c` | QA checklist (`docs/qa/README.md`) | 0 | every AC has a BB case, every BR a WB row, every finding a status |
| QA final r1 | – | codex:gpt-6-luna (medium) | `d9e2e8137` | read-only review | 0 | REVISE; F1 rejected: rule 5 "Docs last" requires module `implemented` + PRD `qa` |
| QA final r2 | – | codex:gpt-6-luna (medium) | `3cb512a08` | read-only review | 0 | APPROVED (`docs/reviews/2026-12-05-forecast-group-top6-qa-final-r2.md`) |
| hand-off QA | T22 | claude:claude-opus-5-5 | `3cb512a08` | – | 0 | QA sign-off; next `branch-finish`, end stop to the user |
| lessons close-out | – | claude:claude-opus-5-5 | – | `lessons.ts check` | 0 | L439 DS-P before print changes (user, DS-P01); L440 one report column per value (projection design, before T4); L441 route tests assert projected values (be2 F1); L442 fix the tint, not the note (fe security medium). No lesson: T7 AC4 fixture count (spec arithmetic; `feature-discovery` step 4 already says compute every example number); be evidence `Re-review:` line (owner line of folded L240 in `worker-spec.md` lacks it; fold candidate); QA Q1 tint levels (product decision); rejected findings |
| review lessons | – | codex:gpt-6-luna (medium) | `ed97d9b06` | read-only review of the lessons delta | 0 | APPROVED (`docs/reviews/2026-12-05-forecast-group-top6-lessons-r1.md`) |
| final verify | – | claude:claude-opus-5-5 | `e7cc47dce` | `bun run check:bun`; API build; API gate; shared gate; `bun run --cwd apps/api test`; web gate; `test:ui`; `verify-greps.ts --include-ui`; `check-parity.ts --strict`; `check:security --base 5cb886f1d`; `postman:validate` | 0 | API 8939 pass; shared 2277; web 4288; UI 3298; parity 0 error; security PASS (43 files); later commits: lessons (reviewed `ed97d9b06`), review records, ledger |
