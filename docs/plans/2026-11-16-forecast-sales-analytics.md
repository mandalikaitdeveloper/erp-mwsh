# Plan: forecast sales analytics

Date: 2026-11-16 · Branch: `feature/forecast-sales-analytics` (flow §2.0) · Tier: Full
Modules: [forecast/sales-analytics](../modules/forecast/sales-analytics/README.md)

## Change brief

- Adds the read-only sub-module `forecast/sales-analytics`. It ports the legacy page
  "Sales/ACT Analytics" (`/forecasts/sales-analytics` of the legacy ERP).
- It shows the FG issuance per month, with MoM per FG, monthly totals, and tabs "Semua FG" and
  "Hampers": [README](../modules/forecast/sales-analytics/README.md) BR1–BR13, AC1–AC18, AB1–AB5.
- The screen: [ui.md](../modules/forecast/sales-analytics/ui.md).
- Five `forecast:read` endpoints (list, summary, channels, CSV, print):
  [api.md](../modules/forecast/sales-analytics/api.md).
- Data: no new table. One migration adds GIN trigram indexes on `finish_goods(name)` and
  `(code)` ([data.md](../modules/forecast/sales-analytics/data.md)).
- Read path and reports: [flow.md](../modules/forecast/sales-analytics/flow.md).
- Design reviews: [`design-r1`](../reviews/2026-11-16-forecast-sales-analytics-design-r1.md)
  REVISE, [`design-r2`](../reviews/2026-11-16-forecast-sales-analytics-design-r2.md) APPROVED.
- Non-goals: no edit of issuance data, no new permission key, no change to the inventory
  issuance contract. Sales Ranking, Inventory Turnover, Accuracy, and Compare are other jobs.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA. Solo mode: one developer holds every
position; the executors are agents under the orchestrator (`Execution Context`).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed (`fb10185b7`); `ui.md` written; `self-review SA` row | ARC (Mikael Aditya N) |
| ARC | Mikael Aditya N | T4–T6, T18–T19 | Start bundle approved, `self-review ARC` row, contract SHA with the shared gate and both type checks green. Records: module docs `implemented`, PRD row, Postman, table-reports row | BE, FE (Mikael Aditya N); after T18: QA (Mikael Aditya N) |
| BE | Mikael Aditya N | T7–T11 | `be` tasks in the ledger, affected tests and API type check green, security evidence file, track merged into `feature/forecast-sales-analytics` | ARC (records) |
| FE | Mikael Aditya N | T12–T17 | `fe` tasks in the ledger, affected tests and web type check green, security evidence file, track merged | ARC (records) |
| QA | Mikael Aditya N | T20–T23 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/forecast/sales-analytics/README.md`, `ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded `fb10185b7`; design `0394cba86`…`a2aa8b0a4` (done before this plan) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, rejecting rules have a negative AC, every `ui.md` element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Solo: hand-off to ARC in the same session, commit `a2aa8b0a4` | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma` (`FinishGood` two `@@index` lines), `apps/api/prisma/migrations/<ts>_finish_goods_search_trgm/migration.sql`, `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.ts`, `sales-analytics.schema.test.ts`, `index.ts` | `backend-database`, `backend-module`, `export-csv`, `print-report` | D01, D02, D05, D10, H01, H06, H07, S18, S22 | One contract-lock commit (L111). Phase A: schema edit, `Outcome: checkpoint`. Orchestrator: `migrate dev --create-only` (or `migrate diff`, L085). Phase B, from `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration`. Then `cd packages/shared && bun test src/forecast/sales-analytics` (fails first); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`. See N1, N2 | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist; every endpoint has a consumer; every BR and AC maps to a Verification (table under N5) | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA recorded in `Execution Context`; Fork SHA = contract SHA; next BE and FE | T4, T5 |
| T7 | be | BE | service | `apps/api/src/modules/application/forecast/sales-analytics/sales-analytics.schema.ts` (re-export), `sales-analytics.service.ts`, `apps/api/src/test/forecast/sales-analytics/sales-analytics.service.test.ts`, `sales-analytics.fixtures.ts` | `backend-module`, `backend-database`, `backend-testing` | A01, A02, A04, A05, D04, D05, D09, D10, H04, T01 | `bun run --cwd apps/api test src/test/forecast/sales-analytics/sales-analytics.service.test.ts` (fails first). Covers AC1–AC15 and BR1–BR11 at service level. See N3, N4 | T6 |
| T8 | be | BE | endpoint | `apps/api/src/modules/application/forecast/sales-analytics/sales-analytics.controller.ts`, `sales-analytics.route.ts`, `apps/api/src/modules/application/forecast/forecast.route.ts` (mount `/sales-analytics` before `/:fg_slug`), `apps/api/src/test/forecast/sales-analytics/sales-analytics.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, H03, H05, S01, S20, T02 | `bun run --cwd apps/api test src/test/forecast/sales-analytics/sales-analytics.routes.test.ts` (401 and 403 on list, summary, channels fail first; 422 for AC5, AC6, AC8, AC14); `bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | endpoint (reports) | `sales-analytics.report.service.ts`, controller and route files of T8 (report handlers), `apps/api/src/test/forecast/sales-analytics/sales-analytics.report.test.ts` | `backend-endpoint`, `export-csv`, `print-report`, `backend-testing` | H02, S02, S06, S15, S18, D09, T02 | `bun run --cwd apps/api test src/test/forecast/sales-analytics/sales-analytics.report.test.ts` (fails first): AC16, 401/403, 400 cap, 400 period column, 409 SELECTED membership, 413 body, activity log row; the route file shows `rateLimiter` 30/min (AC18 is QA black box, N6). See N4 | T8 |
| T10 | be | BE | self-review | – | `backend-security-review` | – | `bun run --cwd apps/api test src/test/forecast/sales-analytics/` and `bun run --cwd apps/api typecheck` green; evidence file `docs/reviews/2026-11-16-forecast-sales-analytics-backend-security.md`; ledger row `self-review BE` | T9 |
| T11 | be | BE | hand-off | – | none (hand-off) | – | Track `feature/forecast-sales-analytics-be` settled; CODE review loop per track (Full) `APPROVED`; merged by the orchestrator; next ARC | T10 |
| T12 | fe | FE | api-client | `apps/web/src/features/forecast/sales-analytics/sales-analytics.service.ts`, `sales-analytics.queries.ts`, `use.sales-analytics.ts`, `apps/web/src/test/forecast/sales-analytics/sales-analytics.service.test.ts`, `sales-analytics.queries.test.ts`, `use.sales-analytics.test.tsx` | `frontend-api-client`, `frontend-testing` | FA02, FA06, FD02, FD10, FT02, FQ01, FQ03 | `bun run --cwd apps/web test:logic src/test/forecast/sales-analytics` (fails first): exact `apiFetch` call per endpoint; summary query key without `search`, `sort_*`, `page`, `take` (BR8, D2) | T6 |
| T13 | fe | FE | route | `apps/web/src/app/(application)/forecast/sales-analytics.tsx`, `apps/web/src/features/forecast/sales-analytics/sales-analytics-search.schema.ts`, `use.sales-analytics-table-state.ts`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/routeTree.gen.ts`, tests `apps/web/src/test/forecast/sales-analytics/sales-analytics-search.test.ts`, `route-guard.test.ts`, `sidebar.test.ts`, `use.sales-analytics-table-state.test.tsx` | `frontend-route`, `frontend-auth`, `frontend-testing` | FD04, FD07, FS01, FA05 | `bun run --cwd apps/web test:logic src/test/forecast/sales-analytics` (fails first): URL state of `ui.md` → List state, page reset on filter change, guard needs `forecast:read`, sidebar item after "Forecast Others"; `bun run --cwd apps/web typecheck` | T12 |
| T14 | fe | FE | ui | `apps/web/src/features/forecast/sales-analytics/components/` (page, total cards, columns, filter row, empty states), `sales-analytics.labels.ts`, `apps/web/src/test/forecast/sales-analytics/components/sales-analytics-columns.test.tsx`, `sales-analytics-page.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-testing` | FU01–FU10, FA08, FD08, FD09, FT08, DS-F02, DS-B02, DS-G06, DS-W05 | `bun run --cwd apps/web test:ui src/test/forecast/sales-analytics/components` (fails first): "—" for null MoM (AC9), trend colors, footer from summary (AC15), each empty state text; `visual: /forecast/sales-analytics` both tabs | T13 |
| T15 | fe | FE | ui (reports) | `apps/web/src/features/forecast/sales-analytics/use.sales-analytics-report.ts`, report wiring in `components/`, tests `apps/web/src/test/forecast/sales-analytics/use.sales-analytics-report.test.tsx` | `frontend-api-client`, `export-csv`, `print-report`, `frontend-testing` | FA02, FS03, FT09, FQ01 | `bun run --cwd apps/web test:logic src/test/forecast/sales-analytics` (fails first): ALL and SELECTED request built from the URL state, selection cleared on filter change, print uses `total_row`; `bun run check:parity` (no `--strict` before the `be` merge) | T14 |
| T16 | fe | FE | self-review | – | `frontend-security-review` | – | `bun run --cwd apps/web test:logic src/test/forecast/sales-analytics`, `bun run --cwd apps/web test:ui src/test/forecast/sales-analytics`, `bun run --cwd apps/web typecheck` green; evidence file `docs/reviews/2026-11-16-forecast-sales-analytics-frontend-security.md`; ledger row `self-review FE` | T15 |
| T17 | fe | FE | hand-off | – | none (hand-off) | – | Track `feature/forecast-sales-analytics-fe` settled; CODE review loop per track `APPROVED`; merged; next ARC | T16 |
| T18 | docs | ARC | docs | `docs/modules/forecast/sales-analytics/` (status `implemented`), `docs/modules/forecast/README.md` row, `docs/prd/README.md` row (`implemented`, solo), `docs/modules/table-reports.md` (dataset row), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Links resolve; `bun run --cwd apps/api postman:validate`; `bun scripts/check-parity.ts --strict`; committed before the CODE branch review | T11, T17 |
| T19 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA | T18 |
| T20 | qa | QA | black box | `docs/qa/2026-11-16-forecast-sales-analytics.md` → Black box | `frontend-testing`, `backend-testing` | – | `docs/qa/README.md` → Black box: one BB case per AC1–AC18, with negative, boundary, and permission cases; every row PASS; solo: user black-box sign-off at the end stop | T19 |
| T21 | qa | QA | white box | `docs/qa/2026-11-16-forecast-sales-analytics.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR13 with `path:line` and its test; both security evidence files PASS; CODE branch review `APPROVED` | T19 |
| T22 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` | T20, T21 |
| T23 | qa | QA | hand-off | `docs/qa/2026-11-16-forecast-sales-analytics.md` → Sign-off | none (hand-off) | – | Sign-off, then `branch-finish` (stop before push), end stop | T22 |

Notes (decisions a skill template cannot show):
- N1 Migration: two `@@index([<col>(ops: raw("gin_trgm_ops"))], type: Gin, map: "finish_goods_<col>_trgm_idx")`
  lines on `FinishGood`, the form of `units_name_trgm_idx` (`schema.prisma:364`). Review the SQL:
  only two `CREATE INDEX` statements; no `DROP`.
- N2 Contract: one set of query fields, picked per endpoint, each schema strict. List: `tab`,
  the four period fields (all or none), `channel_codes` (comma string), `search`, `sort_by`,
  `sort_order`, `page`, `take`. Summary: `tab`, the period fields, `channel_codes` only. Report
  `query`: the list fields without `page` and `take`, with JSON numbers for the period fields, as
  `issuanceReportQuery` (`packages/shared/src/inventory/issuance/fg/issuance.schema.ts:101-111`).
  The BR5 range refinements that do not need "now" sit in the schemas. The service checks "end ≤ latest closed period" (needs the clock). The list response
  is `PaginatedResponse` plus `periods`. The print response is
  `ResponseTableReportSchema.safeExtend({ periods, total_row })`. The report request uses
  `createReportRequestSchema(fg slug, query, column)`.
- N3 Query shape: one CTE per request. Window = BR4/BR5 periods plus the month before. Σ `qty` per
  FG and month joined to the tab scope (BR2/BR3) and the channel ids (BR6). Count, sort
  (`total_quantity` then `fg_name`, `fg_code`), and `LIMIT/OFFSET` in SQL. MoM in TypeScript from
  the grouped rows (no query per row, D09). The summary reuses the same CTE without search and
  paging.
- N4 MoM and totals: `percentage` rounded to one decimal on the server; `null` when the previous
  month is 0; trend from the sign of the difference (BR7, BR8). The report TOTAL ALL row reuses the
  summary function; CSV writes it last, print sets `total_row`.
- N5 BR and AC map: BR1–BR11 → T7 (service) and T8 (route 422 cases); BR12 → T9, T15; BR13 →
  T8, T9; BR7 display ("—", colors) → T14; AC18 → T20 (QA black box, N6); AB1–AB4 → T8, T9; AB5 → T20.
- N6 Rate limit: `rateLimiter` skips under `NODE_ENV=test` (`apps/api/src/middleware/rate.limit.ts:110`),
  so no automated test proves AC18. T9 adds the middleware; QA proves it on a dev server.
- N7 Period helpers: the service reuses `latestClosedPeriod` and the period math of
  `@erp/shared/lib/period-month`. It must not import the inventory internal
  `issuance-period.shared.ts` (A02).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | Main executor | feature worktree on `feature/forecast-sales-analytics` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `packages/shared/src/forecast/sales-analytics/` | `apps/web/`, `apps/api/src/` |
| be | `be` executor | `feature/forecast-sales-analytics-be` | `apps/api/src/modules/application/forecast/sales-analytics/`, `apps/api/src/modules/application/forecast/forecast.route.ts`, `apps/api/src/test/forecast/sales-analytics/`, `docs/reviews/2026-11-16-forecast-sales-analytics-backend-security.md`; after the lock: the contract paths above (pauses `fe`) | `apps/web/`, other `packages/` paths |
| fe | `fe` executor | `feature/forecast-sales-analytics-fe` | `apps/web/src/features/forecast/sales-analytics/`, `apps/web/src/app/(application)/forecast/sales-analytics.tsx`, `apps/web/src/test/forecast/sales-analytics/`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/routeTree.gen.ts`, `docs/reviews/2026-11-16-forecast-sales-analytics-frontend-security.md` | `apps/api/`, `packages/` |
| docs | orchestrator (ARC) | `feature/forecast-sales-analytics`, after the tracks merge | `docs/modules/forecast/`, `docs/modules/table-reports.md`, `docs/prd/README.md`, Postman collection, this plan's ledger | `apps/*/src/`, `packages/` |
| qa | orchestrator session as QA | `feature/forecast-sales-analytics`, after the records commit | `docs/qa/2026-11-16-forecast-sales-analytics.md`, its review records, this plan's ledger | `apps/`, `packages/`, `docs/modules/` |

No permission key is added, so `permission-scopes.ts` does not change. The §6.3 files the plan
touches have one owner each: `schema.prisma` and `migrations/` (contract), `sidebar.config.ts` and
`routeTree.gen.ts` (fe). `apps/api/src/rpc.ts` and `app.routes.ts` do not change: the new route
mounts inside `forecast.route.ts`.

## Execution Context

- Execution mode: 1 = Full execution (user, start bundle 2026-11-16)
- Transport: `cli`
- Orchestrator: `claude:claude-opus-5-5` (this session)
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `agy:gemini-4-hydrogen-high`, effort high
- Main executor (contract; solo: also `be`): `claude:sonnet` (user answer "sonnet claude", 2026-11-16)
- Parallel executors: `be = claude:sonnet` (user answer for contract + be); `fe = claude:sonnet` (user answer, 2026-11-16)
- Cost cap per Claude worker launch: USD 25 (`--max-budget-usd`)
- Code reviewer: `agy:gemini-4-hydrogen-high`, effort high
- Review cap: 5 per stage (Full)
- Finish: stop before push
- GitHub tracking: no
- Team mode: solo
- Positions: `SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N`
- QA report: `docs/qa/2026-11-16-forecast-sales-analytics.md`
- Contract SHA: `203b64b76`
- Fork SHA (track worktrees start here): `203b64b76`
- Base commit: `c4d2bf3f8` (approved plan)
- Environment per track (O3, 2026-11-16; Postgres on 127.0.0.1:5432, `REDIS_DB` indexes checked empty with `redis-cli -n <n> dbsize`):

  | Owner | Worktree | Development database (`.env`) | Test database (`.env.test`) | `REDIS_DB` dev / test | Command scope |
  |---|---|---|---|---|---|
  | contract (Main executor) | `../ERP-FLAMBOYAN-sales-analytics` on `feature/forecast-sales-analytics` | `flamboyan_sales_analytics_contract` | `flamboyan_sales_analytics_contract_test` | 4 / 5 | prisma migrate deploy/status, `test:migration`, `packages/shared` gate, typechecks |
  | be | `../ERP-FLAMBOYAN-sales-analytics-be` on `feature/forecast-sales-analytics-be` | `flamboyan_sales_analytics_be` | `flamboyan_sales_analytics_be_test` | 6 / 8 | `bun run --cwd apps/api test src/test/forecast/sales-analytics/` |
  | fe | `../ERP-FLAMBOYAN-sales-analytics-fe` on `feature/forecast-sales-analytics-fe` | – | – | – | Vitest only |
  | orchestrator (O7 baseline) | `../ERP-FLAMBOYAN-sales-analytics` | reuses the contract slot after the contract track settles | | 4 / 5 | full `backend-verify`, `frontend-verify` |

  API port 3000, Vite 3001: only the QA black-box run starts the dev servers.

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | fb10185b7 → a2aa8b0a4 | discovery + design checklist (`feature-design` step 6 part A) | 0 | BR1–BR13 each have an AC; rejecting rules BR5, BR6, BR10 have negative ACs (AC5, AC6, AC8, AC14); every `ui.md` element names an `api.md` field |
| review-DESIGN | r1 | agy:gemini-4-hydrogen-high | 0394cba86 | `agy --mode plan --sandbox` | REVISE, 1 high / 5 medium open | [design-r1](../reviews/2026-11-16-forecast-sales-analytics-design-r1.md) |
| review-DESIGN | r2 | agy:gemini-4-hydrogen-high | 982803988 | `agy --mode plan --sandbox` | APPROVED, 0 high / 0 medium | [design-r2](../reviews/2026-11-16-forecast-sales-analytics-design-r2.md) |
| self-review ARC | – | claude:claude-opus-5-5 | a2aa8b0a4 → plan commit | `feature-plan` checklist | 0 | Every task has Owner, REQUIRED SKILL, Rules, Verification; groups end with self-review and hand-off; no two tracks share a path; no `fe` task before T6; BR/AC map N5; endpoints all consumed (`ui.md` Elements) |
| review-PLAN | r1 | agy:gemini-4-hydrogen-high | f085cb9ea | `agy --mode plan --sandbox` | APPROVED, 0 high / 0 medium | [plan-r1](../reviews/2026-11-16-forecast-sales-analytics-plan-r1.md); low F1 fixed in N2 |
| start-bundle | – | user | 088fc2ecc | AskUserQuestion | approved | Design + plan approved as one set; mode 1 |
| launch | O3 probe | agy 1.5.7:gemini-4-hydrogen-high | – (scratch worktree `chore/pipeline-probe-sa`) | reviewer probe, `--mode plan --sandbox` | pass | command auto-denied; no file left (L070) |
| launch | O3 probe | claude 2.1.325:sonnet | c4d2bf3f8 → e6cfce02e (throwaway, deleted) | worker probe, `CLAUDE_WORKER_TOOLS` + `git rm`, `--max-budget-usd 2` | pass | both commits; bun 1.3.14; Postgres and Redis reachable; no file left; exit codes inferred |
| launch | T4 phase A | claude 2.1.325:sonnet | c4d2bf3f8 → (uncommitted schema edit) | `claude -p` worker, cap USD 25 | 0, checkpoint | two GIN `@@index` lines on `FinishGood` |
| task | T4 migrate | claude:claude-opus-5-5 (orchestrator) | – | `env DATABASE_URL=<contract dev> bunx prisma migrate dev --create-only --name finish_goods_search_trgm` | 0 | `20261116163028_finish_goods_search_trgm`: two `CREATE INDEX … gin_trgm_ops`, no `DROP` |
| task | T4 | claude 2.1.325:sonnet | e2395a8e4 → 203b64b76 | phase B worker: migrate deploy dev/test, generate, `test:migration` (255 pass), shared gate (1375 pass), `check:parity` (0), typecheck api+web via `NODE_OPTIONS=… bun run typecheck` | 0, succeeded | RED `Cannot find module` → GREEN 31 pass; orchestrator rerun 31 pass; checksum `8e967ec0…` equal on file, contract dev, contract test |
| launch | T7–T10 | claude 2.1.325:sonnet | 203b64b76 → e50d50b1d | be worker, cap USD 25, slot `flamboyan_sales_analytics_be_test`/8 | 0, checkpoint | T7 0fc4ed7f7 (22 pass), T8 586f2053d (12 pass), T9 002643347 (22 pass); gate 0 error; parity 0; RED→GREEN per file |
| security | T10 | claude 2.1.325:sonnet | 002643347 → e50d50b1d | `backend-security-review` | 0 🔴 / 4 🟡 | `docs/reviews/2026-11-16-forecast-sales-analytics-backend-security.md`; dispositions: F1, F2b, F3 accepted (fix), F2a, F4 accepted risk/QA |
| launch | T12–T16 | claude 2.1.325:sonnet | 203b64b76 → 2aa1cd2fa | fe worker, cap USD 25, Vitest only | 0, checkpoint | T12 ae08f8bd6, T13 d626aada0, T14 3db4e33fe, T15 1b807b46a; web gate 2775 logic; test:ui 20; verify-greps clean |
| security | T16 | claude 2.1.325:sonnet | 1b807b46a → 2aa1cd2fa | `frontend-security-review` | 4 low/info | `docs/reviews/2026-11-16-forecast-sales-analytics-frontend-security.md`; all accepted (finding 4 accepted risk) |
| launch | be continuation | claude 2.1.325:sonnet | e50d50b1d → c6f4c7697 | fixes F1 (`::bigint`), F2b (55 s), F3 (route guard test) | 0, succeeded | 60 pass (orchestrator rerun 60); evidence Status PASS |
| launch | fe continuation | claude 2.1.325:sonnet | 2aa1cd2fa → ed7925eff | evidence finalized; host slept ~35 h mid-run | 0, succeeded | orchestrator rerun: test:logic 78, test:ui 20 |
| review-CODE-be | r1 | agy 1.5.7:gemini-4-hydrogen-high | c6f4c7697 | two slices, `--mode plan --sandbox` | REVISE, 0 high / 2 medium | [code-be-r1](../reviews/2026-11-17-forecast-sales-analytics-code-be-r1.md); 9 accepted |
| launch | be fix r1 | claude 2.1.325:sonnet | c6f4c7697 → c222aec0b | fix dispatch | 0, succeeded | 76d394569, c222aec0b; orchestrator rerun 64 pass |
| review-CODE-be | r2 | agy 1.5.7:gemini-4-hydrogen-high | c222aec0b | delta | APPROVED, 0 high / 0 medium | [code-be-r2](../reviews/2026-11-18-forecast-sales-analytics-code-be-r2.md); low raw BOM accepted |
| review-CODE-fe | r1 | agy 1.5.7:gemini-4-hydrogen-high | ed7925eff | four slices | REVISE, 0 high / 5 medium | [code-fe-r1](../reviews/2026-11-18-forecast-sales-analytics-code-fe-r1.md); 18 accepted |
| launch | fe fix r1 | claude 2.1.325:sonnet | ed7925eff → 2a9c36640 | fix dispatch | 0, succeeded | 747eb3c28, 5786c2499, 2a9c36640; orchestrator rerun test:logic 82, test:ui 22 |
| review-CODE-fe | r2 | agy 1.5.7:gemini-4-hydrogen-high | 2a9c36640 | delta | APPROVED, 0 high / 0 medium | [code-fe-r2](../reviews/2026-11-18-forecast-sales-analytics-code-fe-r2.md) |
| task | O7 merge | claude:claude-opus-5-5 | ad97b4a7f → c5312a783 | `git merge --no-ff` be (68d92b036), fe (c5312a783) | 0 | no conflict |
| task | T18 | claude:claude-opus-5-5 | c5312a783 → cbd844ba7 | module docs `implemented`, ui.md toolbar and footer text, forecast README, PRD `implemented`, table-reports rows, Postman folder (5 requests) | 0 | `bun run --cwd apps/api postman:validate` ✓ |
| task | O7 merge main | claude:claude-opus-5-5 | cbd844ba7 → 5d6424968 | `git merge --no-ff origin/main` (197 commits; user request) | 0 | one conflict `docs/prd/README.md` (adjacent Planning rows), kept both; no migration or dependency from main |
| verify | O7 baseline backend | claude:claude-opus-5-5 | 5d6424968 | `backend-verify.ts` full | 1 | bun, prisma, migrate, conventions, arch, typecheck, shared ✅; test ❌ 5922 pass / 7 fail / 3 errors (60 s timeouts in `discontinue/material-report.service.test.ts`, `rm/rm-issuance-order.test.ts`, `rm/rm-planning.paired-stock.report.test.ts`; outside this change); the three files alone: 16 pass, 0 fail |
| verify | O7 baseline backend (rest) | claude:claude-opus-5-5 | 5d6424968 | `backend-verify.ts --only parity,web,security,migration-test` | 0 | parity ✅, web ✅, security ✅ PASS, migration-test 255 pass |
| verify | O7 baseline frontend | claude:claude-opus-5-5 | 5d6424968 | shared gate; web gate; test:ui; build; routeTree; verify-greps | 0 | shared 1389 pass; web logic 2789 pass; ui 1889 pass; build ✅; routeTree clean; greps no hit (2565 lines) |
| review-CODE-branch | r1 | agy 1.5.7:gemini-4-hydrogen-high | 6315080c6 | nine slices (first launch started none: zsh word split, rerun via bash) | REVISE, 0 high / 3 medium | [code-branch-r1](../reviews/2026-11-18-forecast-sales-analytics-code-branch-r1.md); docs and Postman fixed in f83091544 |
| launch | branch fix r1 | claude 2.1.325:sonnet | f83091544 → 17a9fd2fc | fix dispatch in the integrated worktree (contract slot) | 0, succeeded | 122903c9e (channel_codes cap), 17a9fd2fc (hampers tab test); shared 32, api 64, web logic 83 pass; typecheck api+web ✅ |
| review-CODE-branch | r2 | agy 1.5.7:gemini-4-hydrogen-high | 17a9fd2fc | delta | APPROVED, 0 high / 0 medium | [code-branch-r2](../reviews/2026-11-18-forecast-sales-analytics-code-branch-r2.md) |
| verify | after branch fix | claude:claude-opus-5-5 | 17a9fd2fc | `check:security`; `check-parity --strict`; reruns of the affected tests | 0 | security PASS (72 files, 2 scopes); parity 0; shared 32, web logic 83 |
| qa | T20–T21 | claude:claude-opus-5-5 | 546574db5 | worktree dev DB seeded + `QA-SA-` fixtures; API :3000 and web :3001 from the worktree; `bb.py` (API) and `visual.py` (Playwright) in `/tmp/forecast-sales-analytics/qa/` | PENDING (user black box sign-off) | [QA report](../qa/2026-11-18-forecast-sales-analytics.md): BB1–BB23 PASS, WB1–WB14 PASS; Q1 low open (Hampers labels), Q2 low accepted, Q3 low (suite timeouts outside the module) |
| review-QA | r1 | agy 1.5.7:gemini-4-hydrogen-high | 0c37b60db | QA final review | REVISE, 0 high / 1 medium | missing loading, error, empty-tab states; low: test titles, print and route-guard BB rows. All accepted: BB24–BB29 added (Playwright with CDP latency and route fulfill), WB12–WB14 titles, Q4 low (full-page pending skeleton) |
| review-QA | r2 | agy 1.5.7:gemini-4-hydrogen-high | 292b09325 | QA final review, delta | APPROVED, 0 high / 0 medium | [qa-r2](../reviews/2026-11-18-forecast-sales-analytics-qa-r2.md) |
| task | finish: merge main | claude:claude-opus-5-5 | d76102be2 → 76b9fa85f | `git merge --no-ff origin/main` (108 commits) | 0 | no conflict; main adds migration `20261117085533_act_as_grant_divisions` |
| task | finish: L138 rename | claude:claude-opus-5-5 | 76b9fa85f → rename commit | `git mv` `20261116163028_finish_goods_search_trgm` → `20261118080000_finish_goods_search_trgm`; `_prisma_migrations` name updated on the contract dev and test databases; `migrate deploy` + `status` | 0 | unreleased migration now sorts after main's newest (L138); SQL unchanged |
| review-CODE-branch | r3 | agy 1.5.7:gemini-4-hydrogen-high | 1cf52fad0 | delta: second main merge + migration rename | APPROVED, 0 high / 0 medium | [code-branch-r3](../reviews/2026-11-18-forecast-sales-analytics-code-branch-r3.md) |
| verify | branch-finish §2 (final) | claude:claude-opus-5-5 | 1cf52fad0 | `backend-verify --skip test`; `apps/api test`; `migration-test`; web gate; test:ui; build; routeTree; verify-greps; `check:security`; `check-parity --strict`; `check:bun`; `postman:validate`; `lessons check` | API test 1, test:ui 1, rest 0 | backend steps ✅; API suite 6162 pass / 4 fail / 2 errors (timeouts: `arch/naming.arch.test.ts` N1, `forecast/settings/forecast-growth.seed.test.ts`, `forecast/discontinue/material-report.service.test.ts`); alone 10 pass, 0 fail (L069). migration-test 255 pass. Web gate 2877 pass; test:ui 1925 pass / 1 timeout (`forecast/rm/components/recommendation-bulk.flow.test.tsx`), alone 5 pass. Build ✅, greps no hit, security PASS (76 files, 2 scopes), parity 0, bun pin ✅, postman ✅ |
| lessons | close-out | claude:claude-opus-5-5 | 1cf52fad0 → lessons commit | `lessons.ts check` | 0 | New: L187 (raw BOM), L188 (empty Postman query), L189 (report total row field), L190 (429 is QA-only), L191 (hook → components cycle), L192 (QA screen states). No lesson: suite timeouts (L069), worker stall after host sleep (L025, inspected before action), zsh word split of the reviewer launcher (flow §8.1), QA harness table name (one-step slip), the other accepted review findings (one-step fixes recorded in their review files) |
| review-CODE-branch | r4 | agy 1.5.7:gemini-4-hydrogen-high | 3f354a690 | lessons delta | APPROVED, 0 high / 0 medium | [code-branch-r4](../reviews/2026-11-18-forecast-sales-analytics-code-branch-r4.md); 2 low fixed |
| review-CODE-branch | r5 | agy 1.5.7:gemini-4-hydrogen-high | d54f1334c | delta of the r4 lows | APPROVED | [code-branch-r5](../reviews/2026-11-18-forecast-sales-analytics-code-branch-r5.md) |
| end-stop | – | user | d15fcf6cb | AskUserQuestion | answered | black box signed off; Q1 fix now (extra review round approved); Q4 accepted, follow-up; rerun the full suites |
| launch | Q1 fix | claude 2.1.325:sonnet | d15fcf6cb → 0bcf16363 | fix dispatch | 0, succeeded | labels per tab; test:ui 24, test:logic 83, typecheck ✅, greps no hit; orchestrator rerun test:ui 24 |
| review-CODE-branch | r6 | agy 1.5.7:gemini-4-hydrogen-high | 0bcf16363 | Q1 delta (above the cap, user-approved) | APPROVED, 0 high / 0 medium | [code-branch-r6](../reviews/2026-11-18-forecast-sales-analytics-code-branch-r6.md) |
| verify | full suites alone | claude:claude-opus-5-5 | 0bcf16363 | `bun run --cwd apps/api test`; `bun run --cwd apps/web test:ui` (one at a time, no other load) | 1, 1 | API 6160 pass / 7 fail / 3 errors in 1277 s (`discontinue/material-report.service.test.ts` over 180 s, then the AC7 paired-stock cascade); UI 1927 pass / 1 fail (`forecast/rm/components/recommendation-bulk.flow.test.tsx`). Pre-existing slow tests of main; this branch does not touch them. no lesson: L069 covers full-suite timeouts; the slow-test fix is a follow-up |
| qa | BB22 rerun | claude:claude-opus-5-5 | 0bcf16363 | Playwright on the worktree servers | PASS | Hampers labels on cards and footer; all tab unchanged; QA report Result PASS with the user sign-off |

