# Plan: Activity log bounded list count (#441)

Date: 2026-11-25 · Branch: `feature/activity-log-bounded-count` (flow §2.0) · Tier: Full (be and fe
tracks, `@erp/shared` response change) · Team mode: solo · Issue: #441 · Evidence: #433 (PR #463,
`docs/benchmarks/2026-11-25-large-data.md`) · Related: #443 (PR #450, ADR 0013 list window).
Modules: [activity-log](../modules/activity-log/README.md)

## Change brief

- The activity log list counts at most 10,001 matching rows and returns `total` (at most 10,000)
  with a new `total_capped` flag ([README BR8, BR9](../modules/activity-log/README.md#business-rules),
  [api.md → Change of `GET /`](../modules/activity-log/api.md)).
- The list orders by `created_at desc, id desc` (BR7, D10).
- The list footer shows "10.000+" for a capped total; other lists keep the raw total (BR10,
  [ui.md → List](../modules/activity-log/ui.md)).
- Why: the exact count reads every matching row; at 5M rows the list p95 is 729.9 ms at
  concurrency 25 (benchmark). Page depth is not the cost (ADR 0013 window).
- No Prisma schema change and no migration. Inspected model: `LoggingActivity`
  (`apps/api/prisma/schema.prisma:385-398`); no new index (README SOP D02, `data.md` → List read rules).
- Non-goals: see Discovery → Problem and impact.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA. Solo mode: one developer holds every
position; the executors in `Execution Context` run the `contract`, `be`, and `fe` tasks.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed (2026-11-25); `self-review SA` row | ARC (Mikael Aditya N) |
| ARC | Mikael Aditya N | T4–T6, T15–T17 | Start bundle approved, `self-review ARC` row, contract SHA with `packages/shared gate` green. Records: benchmark rerun, module docs `implemented`, PRD row, Postman | BE, FE; after T17: QA |
| BE | Mikael Aditya N | T7–T9 | T7 in the ledger, affected tests and API type check green, security evidence, track merged into `feature/activity-log-bounded-count` | ARC for records |
| FE | Mikael Aditya N | T10–T13 | T10–T11 in the ledger, affected tests and web type check green, security evidence, track merged | ARC for records |
| QA | Mikael Aditya N | T18–T21 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, user sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | this plan → Discovery; `docs/modules/activity-log/README.md`, `docs/modules/activity-log/ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-11-25 (commit `64fef5b9e`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR7–BR12 has an AC, AC13/AC17/AC18 are boundary cases, the footer element names its source (`total`, `total_capped`) | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Design commit `6be2cb763`, next ARC. SA stops | T2 |
| T4 | contract | ARC | shared contract | `packages/shared/src/activity-log/activity-log.schema.ts`, `packages/shared/src/activity-log/activity-log.schema.test.ts` | `backend-endpoint`, `backend-testing` | H01, H06 | Contract lock (L111): `ResponseActivityLogListSchema` gets `total_capped` as an optional boolean (see N1); this is the final contract. `bun test packages/shared/src/activity-log` fails first (a list with `total_capped: true` keeps the flag; a non-boolean is refused); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (L247) | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist; every BR and AC maps to a Verification; the one endpoint has its consumer | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA in `Execution Context`; next BE and FE. ARC stops until T9 and T13 | T4 |
| T7 | be | BE | service, endpoint | `apps/api/src/modules/application/activity-log/activity-log.service.ts`, `apps/api/src/test/activity-log/service.test.ts`, `apps/api/src/test/activity-log/route.test.ts`, `apps/api/src/test/migration/activity-log-index-plans.test.ts` (only if its plan assertions need the new count shape, N2) | `backend-database`, `backend-endpoint`, `backend-testing` | D09, D10, H06, T01, T02, T04, T06, T09 | `bun run --cwd apps/api test src/test/activity-log/service.test.ts src/test/activity-log/route.test.ts` fails first: AC12, AC13, AC14, AC15, AC16, AC17, AC18, AC19 each as its own case, and AC26 as three cases (`search`, `email`, date range), each asserting that every returned row matches the filter, `total` is 30, and `total_capped` is false (see N2); route: the 200 body has a boolean `total_capped` and parses with `ResponseActivityLogListSchema`; AC23 401 and 403 kept. Then, from `apps/api`: `NODE_ENV=test bun test --serial src/test/migration/activity-log-index-plans.test.ts` stays green (both statements still use the trigram index, no Seq Scan); `bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and API type check green; evidence file `docs/reviews/2026-11-25-activity-log-bounded-count-be-security.md`; ledger row `self-review BE`. No full gate here | T7 |
| T9 | be | BE | hand-off | – | none (hand-off) | – | Track branch `feature/activity-log-bounded-count-be` settled, CODE track review `APPROVED`, merged; next ARC for records. BE stops | T8 |
| T10 | fe | FE | ui | `apps/web/src/components/ui/table/data-table-pagination.tsx`, `apps/web/src/components/ui/table/data.tsx`, `apps/web/src/test/components/table/data-table-pagination.test.tsx` | `frontend-ui`, `frontend-testing` | FU01, FT01, FD09 | `bun run --cwd apps/web test:ui src/test/components/table/data-table-pagination.test.tsx` fails first: with `totalCapped` the footer reads "Menampilkan 1-20 dari 10.000+", the info text shows, and "Halaman terakhir" calls page 500 at `take=20`, page 333 at `take=30`, and page 20 at `take=500`; with `totalCapped` and `total=10000` the info text shows at `take` 20, 25, and 500, where `isListWindowCapped` is false; without the prop every existing case keeps its text (see N3) | T6 |
| T11 | fe | FE | ui | `apps/web/src/features/activity-log/components/index.tsx`, `apps/web/src/test/activity-log/activity-log-total.test.tsx` (new) | `frontend-ui`, `frontend-api-client`, `frontend-testing` | FT01, FT02, FD02, FD04 | `bun run --cwd apps/web test:ui src/test/activity-log/activity-log-total.test.tsx` fails first: AC21 (capped, `take=20`), AC24 (capped, `take=30`), AC25 (capped, `take=500`), and AC22 (total 25, no info text), each as its own case, with a mocked `useActivityLogs`. Then check each `ui.md` Elements row of the list and the permission matrix against the component (L230); `bun run check:parity --strict` | T10 |
| T12 | fe | FE | self-review | – | `frontend-security-review` | – | `bun run --cwd apps/web typecheck` and the T10/T11 tests green; evidence file `docs/reviews/2026-11-25-activity-log-bounded-count-fe-security.md`; ledger row `self-review FE`. No full gate here | T11 |
| T13 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `feature/activity-log-bounded-count-fe` settled, CODE track review `APPROVED`, merged; next ARC. FE stops | T12 |
| T14 | docs | ARC | benchmark | `docs/benchmarks/2026-11-25-activity-log-bounded-count/` (report and raw JSON) | `backend-database` | D02, D10 | After T9 and T13 merge: `bun run --cwd apps/api bench:large -- --size 5000000 --out <abs path of the folder>` on the existing 5M fixture (no `--reset`; `docs/testing/large-data-benchmark.md`). AC20: the activity log count statement processes at most 10,001 rows. Plan check of `data.md` → List read rules: EXPLAIN (ANALYZE, BUFFERS) through `psql` on the benchmark instance for the six filter groups, old and new order. A new full Sort over more than 10,000 rows stops the run and goes to the user (README SOP D02). Save the plans in the folder. Record p95 before (PR #463 report) and after as evidence, no threshold (Q5) | T9, T13 |
| T15 | docs | ARC | docs | `docs/modules/activity-log/`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Links resolve; module doc rows `implemented`; PRD row `qa`, `Next: QA`; Postman list example shows `total_capped`; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T14 |
| T16 | docs | ARC | self-review | – | `module-documentation` | – | Records match the merged code: every `planned` row of this change is `implemented` | T15 |
| T17 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit, next QA. ARC stops | T16 |
| T18 | qa | QA | black box | `docs/qa/2026-11-25-activity-log-bounded-count.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC21, AC22, AC23, AC24, AC25 on a seeded track database (more than 10,000 rows for one filter), plus a page-edge case for AC12; every row PASS | T17 |
| T19 | qa | QA | white box | `docs/qa/2026-11-25-activity-log-bounded-count.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR7–BR12 with `path:line` and its test; both security evidence files PASS; CODE branch review `APPROVED` | T17 |
| T20 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` | T18, T19 |
| T21 | qa | QA | hand-off | `docs/qa/2026-11-25-activity-log-bounded-count.md` → Sign-off | none (hand-off) | – | Solo: the user signs the black box part in the end stop; then `branch-finish`. QA stops | T20 |

Notes:
- N1: `packages/shared/src/activity-log/activity-log.schema.ts:41-48` has no capped flag. T4 adds
  `total_capped` as an optional boolean, and it stays optional: the lock is additive (L212), and a
  required field would break the fe-owned fixture `apps/web/src/test/activity-log/activity-log.schema.test.ts:64-70`
  after the merge. T7 always sends it. `apps/web` reads `total_capped ?? false`. No task changes
  `packages/shared` after the lock, except the CODE be r1 F1 fix (N4).
- N2: `apps/api/src/modules/application/activity-log/activity-log.service.ts:34-42` runs `findMany`
  ordered by `created_at` only and an unbounded `count({ where })`. T7 orders by
  `[{ created_at: "desc" }, { id: "desc" }]` and counts with `take: MAX_LIST_WINDOW + 1`
  (`LoggingActivityCountArgs` accepts `take`). `total_capped = counted > MAX_LIST_WINDOW`;
  `total = Math.min(counted, MAX_LIST_WINDOW)`. Both queries keep the same `where` (BR12) and run
  in one `Promise.all` (D09). Tests isolate rows by a unique `email` per case, because other suites
  write activity rows to the same test database. AC16 and AC17 insert with one `createMany`. `apps/api/src/test/migration/activity-log-index-plans.test.ts:157-165`
  calls `listActivityLogs` and asserts that the list and the count use the trigram index. If the bounded
  count changes that plan, T7 reports it as a blocker; it never weakens the assertion (T05).
- N3: `apps/web/src/components/ui/table/data-table-pagination.tsx:31-35` derives `capped` from
  `isListWindowCapped(total, take)` and prints the raw `total`. T10 adds an optional `totalCapped`
  prop (default `false`): when true, the total text is `formatNumber(MAX_LIST_WINDOW)` + "+" and
  the info text shows. `capped` becomes `totalCapped || isListWindowCapped(total, take)`.
  `listPageCount(10000, take)` already gives the last page inside the window. `DataTable`
  (`apps/web/src/components/ui/table/data.tsx:29-35,422-425`) passes the prop through. Other
  `DataTable` callers pass nothing and keep their output.

- N4 (CODE review be r1 F1, user 2026-11-25): `packages/shared/src/activity-log/activity-log.schema.ts:6-7`
  has `search` and `email` without a length bound (S22). The be fix dispatch adds
  `.max(100, "Pencarian maksimal 100 karakter")` to `search` and a matching bound with its own message to `email`,
  with contract tests (100 accepted, 101 refused). The be track owns `packages/shared/src/activity-log/` for this fix
  (solo mode). The fe fix dispatch sets `maxLength={100}` on both filter inputs in
  `apps/web/src/features/activity-log/components/filter-bar.tsx` with a UI test.

- N5 (T14 decision, user 2026-11-25, hybrid): the bench rerun showed that Prisma renders `count({ take })` as
  `SELECT COUNT(*) FROM (SELECT id … ORDER BY id ASC LIMIT 10001)`. With an `email` filter at 5M rows the planner
  then scans the primary key (262 ms, 1,136,870 rows) instead of the trigram index (156 ms unbounded). Fix (be fix
  dispatch): `apps/api/src/modules/application/activity-log/activity-log.service.ts` passes `take: MAX_LIST_WINDOW + 1`
  only when neither `search` nor `email` is set; `total` and `total_capped` keep their formula. Tests: AC27 (capped with
  `search`), AC16–AC19 and AC26 stay green, and `activity-log-index-plans.test.ts` stays green. Then T14 reruns the
  activity log flow and records the count plans (AC20 as amended).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | Main executor | `feature/activity-log-bounded-count` | `packages/shared/src/activity-log/activity-log.schema.ts`, `packages/shared/src/activity-log/activity-log.schema.test.ts` | `apps/`, other `packages/` paths |
| be | Main executor | `feature/activity-log-bounded-count-be` | `apps/api/src/modules/application/activity-log/`, `apps/api/src/test/activity-log/`, `apps/api/src/test/migration/activity-log-index-plans.test.ts` | `apps/web/`, `apps/api/prisma/`, `packages/` |
| fe | fe executor | `feature/activity-log-bounded-count-fe` | `apps/web/src/components/ui/table/data-table-pagination.tsx`, `apps/web/src/components/ui/table/data.tsx`, `apps/web/src/test/components/table/data-table-pagination.test.tsx`, `apps/web/src/features/activity-log/`, `apps/web/src/test/activity-log/` | `apps/api/`, `packages/` |
| docs | Orchestrator (`ARC`) | `feature/activity-log-bounded-count`, after the tracks merge | `docs/benchmarks/2026-11-25-activity-log-bounded-count/`, `docs/modules/activity-log/`, `docs/prd/README.md`, the Postman collection, this plan's ledger | `apps/*/src/`, `packages/` |
| qa | Orchestrator (`QA`, new session) | `feature/activity-log-bounded-count`, after the records commit | `docs/qa/2026-11-25-activity-log-bounded-count.md`, its review records in `docs/reviews/`, this plan's ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (Full execution; user 2026-11-25, start bundle)
- Transport: `orca` (Orca 1.4.271; this session is an Orca terminal)
- Orchestrator: `claude:claude-opus-5-5` (this session)
- Doc author: `claude:claude-opus-5-5` (this session)
- Doc reviewer: `codex:gpt-6-luna`, effort `high`
- Main executor (contract and `be`): `opencode:9inf/deepseek-v4.1-flash-1017` (user 2026-11-25)
- Parallel executors: `be = Main executor; fe = agy:gemini-3.8-flash-high` with `--dangerously-skip-permissions` (user 2026-11-25; under Orca the agent id is `antigravity` and Orca passes no CLI flag)
- Code reviewer: `codex:gpt-6-luna`, effort `medium`; fallback `claude:sonnet`, effort `high`
- Review cap: 5 per stage (Full)
- Finish: `push + draft PR + CI check`
- GitHub tracking: `yes`
- Team mode: `solo`
- Positions: `SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N`
- QA report: `docs/qa/2026-11-25-activity-log-bounded-count.md` (black box AC21–AC25, white box BR7–BR12; README QA scope)
- Contract SHA: `9082afb6d`
- Fork SHA (track worktrees start here): `9082afb6d`
- Base commit: `bdcb181af`
- Environment per track (O3, 2026-11-25; Redis `127.0.0.1:6379`, indexes 8 and 10 had `dbsize` 0):

  | Owner | Development database | Test database | `REDIS_DB` (.env / .env.test) | Command scope |
  |---|---|---|---|---|
  | contract (feature worktree) | none | none | – | `bun test packages/shared/...`, shared gate, typecheck |
  | be (`feature/activity-log-bounded-count-be`) | `flamboyan_albc_be` | `flamboyan_albc_be_test` | 8 / 10 | `apps/api` tests of T7, `test:migration` file of T7 |
  | fe (`feature/activity-log-bounded-count-fe`) | none | none | – | Vitest `test:ui`, `test:logic`, web typecheck |
  | orchestrator O7, QA (feature worktree) | `flamboyan_albc_be` (after `be` settles) | `flamboyan_albc_be_test` (after `be` settles) | 8 / 10 | baseline verify, QA black box |
  | T14 benchmark | instance `~/pg-bench.noindex/data`, port 5440 | – | – | `bench:large` |

## GitHub

- Milestone: #35
- Issues: contract #466, be #467, fe #468, docs #469, qa #470 (parent #441)
- Branch cleanup: ask after merge (`delete_branch_on_merge` is off, `POLICY.md`); a `keep` choice is a ledger `cleanup` row

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | `64fef5b9e` | Definition of Ready checklist (`feature-discovery` coverage §4) | 0 | BR7–BR12 each have an AC; A1 recorded; Q1–Q5, Q-D1 answered |
| self-review ARC | – | claude:claude-opus-5-5 | `b8abedb72` → plan commit | `feature-plan` checklist | 0 | 2 fixes before PLAN review: `total_capped` stays optional (a required field breaks the fe-owned fixture `apps/web/src/test/activity-log/activity-log.schema.test.ts:64-70`, N1); T7 owns `activity-log-index-plans.test.ts` (L174, N2). AC12–AC25 and BR7–BR12 map to T7, T10, T11, T14; no path in two tracks |
| review-DESIGN | r1 | codex:gpt-6-luna (high, Orca `ctx_b46ec2e99e66`) | `6be2cb763` | `.agents/prompt-review.md` stage DESIGN | BLOCKED (author-side path); 2 medium accepted, 1 low rejected | `docs/reviews/2026-11-25-activity-log-bounded-count-design-r1.md` |
| review-PLAN | r1 | codex:gpt-6-luna (high, Orca `ctx_1b86ae0c8093`) | `13a84cd9e` | `.agents/prompt-review.md` stage PLAN | REVISE; 1 medium accepted | `docs/reviews/2026-11-25-activity-log-bounded-count-plan-r1.md` |
| review-PLAN | r2 | codex:gpt-6-luna (high, Orca `ctx_df36901cbeb7`) | `07d04066a` | stage PLAN, delta | REVISE; 1 medium accepted | `docs/reviews/2026-11-25-activity-log-bounded-count-plan-r2.md` |
| review-PLAN | r3 | codex:gpt-6-luna (high, Orca `ctx_916576ef468d`) | – | spec named a wrong SHA (`ee4ac70dd`, typed by hand) | stopped before a verdict | none; relaunched |
| review-PLAN | r3 | codex:gpt-6-luna (high, Orca `ctx_5390ab7f90e5`) | `fa19ee4ca` | stage PLAN, delta | APPROVED; 0 findings | `docs/reviews/2026-11-25-activity-log-bounded-count-plan-r3.md` |
| readiness | – | opencode:9inf/deepseek-v4.1-flash-1017 (Orca 1.4.271, OpenCode 2.4.1) | probe `876f215f1` | smoke `ctx_a20c190baeeb` in `albc-probe-oc` | 0 (pass) | file, `bun --version` 1.4.5, `git status`, `pg_isready`, `redis-cli ping`, commits `c4b4a8fba`, `17aca470c`, tree clean, `worker_done` received |
| readiness | – | agy:gemini-3.8-flash-high (Orca `antigravity`) | – | `worker-start` `ctx_d2719ddc5ee3` | fail | "The native Antigravity account changed" at `terminal_create`; fallback `agy -p --dangerously-skip-permissions` in a visible Orca tab |
| readiness | – | agy:gemini-3.8-flash-high (AGY CLI print mode in an Orca tab) | probe `876f215f1` | `agy -p <spec> --model gemini-3.8-flash-high --dangerously-skip-permissions` in `albc-probe-agy` | 0 (pass) | file, `bun --version` 1.4.5, `git status`, `pg_isready`, `redis-cli ping`, commits `3d3ce8a64`, `7719fc3da`, tree clean, `AGY_EXIT=0`. The fe track uses this transport: no `worker_done`; the orchestrator waits for `AGY_EXIT` |
| approval | – | user | `24f630010` | start bundle | approved | Design + plan approved; mode 1 |
| review-DESIGN | r2 | codex:gpt-6-luna (high, Orca `ctx_ae559e65ef16`) | `11e5ec7fa` | `.agents/prompt-review.md` stage DESIGN, whole target | APPROVED; 0 high, 0 medium, 1 low accepted | `docs/reviews/2026-11-25-activity-log-bounded-count-design-r2.md` |

## Discovery

### Problem and impact

- **Problem.** Every request of the activity log list runs an exact `count(*)` over all matching
  rows. The count cost grows with the table, not with the page. At 5,000,000 rows the count
  reads about 5,002,685 rows (240 ms in EXPLAIN), and the list p95 is 729.9 ms at concurrency 25
  (`docs/benchmarks/2026-11-25-large-data.md`). The list also sorts by `created_at` only, so rows
  with an equal `created_at` have no stable order between pages.
- **Who has it.** Holders of `activity_log:read` who open and filter `/activity-log`.
- **Outcome.** The count work of one list request is bounded by the list window
  (`MAX_LIST_WINDOW = 10,000`, ADR 0013), and the page order is stable.
- **Success signal.** In a `bench:large` rerun on the same data, filters, sort, and hardware, the
  count statement processes at most 10,001 rows (pass rule, Q5). The report records the p95
  before and after as evidence, with no latency threshold (Q5).
- **Non-goals.** Cursor or keyset pagination (page 1 and page 500 cost the same, benchmark). The
  `contains` search filters (trigram indexes, PR #463). Other lists and a shared count helper
  (user 2026-11-25, Q4). Status aggregates (no aggregate on this list). The FG stock list
  application-side cost (#433 investigation item).
- **Affected modules and data.** `activity-log` (service, `@erp/shared` list response, web list
  screen); table `logging_activities`. The shared `DataTablePagination` component only if the
  design chooses to show the capped total there.

### Codebase findings

- Exists: `listActivityLogs` runs `findMany` (`orderBy: { created_at: "desc" }`, `skip`, `take`)
  and `count({ where })` in `Promise.all`
  (`apps/api/src/modules/application/activity-log/activity-log.service.ts:9-45`). The sort has no
  unique tie-breaker.
- Exists: `QueryActivityLogSchema` bounds `take` to 1–500 and `page × take` to 10,000 through
  `withListWindow` (`packages/shared/src/activity-log/activity-log.schema.ts:5-13`,
  `packages/shared/src/lib/boundary.ts:68-90`). Filters: `search` (description), `email`,
  `activity`, `date_from`, `date_to`. No sort parameter: the order is always newest first.
- Exists: `ResponseActivityLogListSchema` returns `items`, `total`, `page`, `take`, `query`
  (`packages/shared/src/activity-log/activity-log.schema.ts:41-48`).
- Exists: indexes on `logging_activities`: `(email, activity)`, `(created_at)`,
  `(activity, created_at)`, and GIN trigram on `description` and `email`
  (`apps/api/prisma/schema.prisma:385-398`). `id` is an autoincrement primary key.
- Exists: the only caller of `GET /api/app/activity-logs` is the web screen `/activity-log`
  (`apps/web/src/features/activity-log/activity-log.service.ts:9`). No export, report, or
  integration API reads this list.
- Exists: `DataTablePagination` caps the page count at the window (`listPageCount`), shows
  "Hanya 10.000 data pertama yang bisa dibuka. …" when `isListWindowCapped`, and prints
  "Menampilkan a-b dari {total}" with the raw total
  (`apps/web/src/components/ui/table/data-table-pagination.tsx:1-60,131-136`). Every list screen
  uses it, so a capped total needs a per-response signal, not a global display rule.
- Exists: retention keeps 365 days of rows; a daily job deletes older rows (ADR 0012,
  `docs/modules/activity-log/README.md` BR1, BR2). Rows are append-only: no update path. So the
  table size is the daily write volume × 365. The production volume is unknown (Q1).
- Benchmark (`docs/benchmarks/2026-11-25-large-data.md`, PR #463): activity log p95 in ms,
  `take=20`: page 1 = 29.7 / 147.9 / 166.6 / 729.9 and page 500 = 26.7 / 140.8 / 164.3 / 745.8
  (1M c=1, 1M c=25, 5M c=1, 5M c=25). The count reads about 1,001,341 rows at 1M and 5,002,685
  rows at 5M. The row query reads at most 10,000 rows. Prisma renders `count` as
  `SELECT COUNT(*) FROM (SELECT id … OFFSET $1) AS sub`.
- [Likely] Prisma `count` accepts `take`, which renders a `LIMIT` inside that subquery. Verify in
  design on the generated client.
- Practice: "PostgreSQL **must** walk through all rows to determine visibility"
  (https://wiki.postgresql.org/wiki/Slow_Counting, read 2026-11-25). The page lists estimates as
  the alternative.
- Practice: `pg_class.reltuples` "is only an estimate used by the planner"; an EXPLAIN-based
  estimate gave 100 for an actual count of 99 (https://wiki.postgresql.org/wiki/Count_estimate,
  read 2026-11-25).
- Practice: "The rows skipped by an `OFFSET` clause still have to be computed inside the server"
  (https://www.postgresql.org/docs/current/queries-limit.html, read 2026-11-25 for #441).

### Weak points

1. The production size of `logging_activities` is unknown. With 365-day retention, 3,000 rows a
   day give about 1.1M rows, where the baseline p95 is 29.7 ms at c=1. If the volume is low, the
   count change is premature; the tie-breaker fix is still needed. Evidence: ADR 0012, benchmark.
2. A capped total removes information. An admin who counts events (for example, the logins of
   one email in a month) above 10,000 sees "10.000+", not the number. Evidence: the user chose
   this trade-off (Q2); the same admin cannot open rows above 10,000 anyway (ADR 0013).
3. The capped signal is a contract change of `ResponseActivityLogListSchema` (H06). The web app is
   the only client, so it is additive and ships in one release. Evidence: findings above.

### Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR7 | The activity log list orders rows by `created_at` newest first, then by `id` highest first | #441 AC "unique stable tie-breaker" | service | planned |
| BR8 | One list request counts at most `MAX_LIST_WINDOW + 1` (10,001) matching rows | #441; Q2 (user 2026-11-25); ADR 0013 | service | planned |
| BR9 | When more than 10,000 rows match, the response marks the total as capped. At 10,000 rows or fewer, the total is exact and not capped | Q2 | service + `@erp/shared` | planned |
| BR10 | A capped list shows "10.000+" as its total and keeps the window info text. An exact total shows as today | Q2 | web list | planned |
| BR11 | The list stays paged: the user can open any page inside the window | Q3 (user 2026-11-25) | web list | planned |
| BR12 | Every filter applies to the rows and to the count in the same way | #441 AC "scope … apply to rows, counts" | service | planned |

The numbering continues the module README (BR1–BR6 are the retention rules).

### Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC12 | BR7 | Given rows id 10, 11, 12 with the same `created_at` and `take=2`, when page 1 and page 2 load, then page 1 is [12, 11] and page 2 is [10] | - | service test |
| AC13 | BR7 | Given 5 rows and `take=2`, when page 3 loads, then it holds 1 row; when page 4 loads, then it holds 0 rows and the total is 5 | - | service test |
| AC14 | BR7 | Given page 1 loaded with `take=2` over rows [12, 11, 10], when row 13 is written and page 2 loads, then page 2 is [11, 10]: row 11 at the page edge repeats (offset paging; no row is skipped by an insert) | - | service test |
| AC15 | BR7 | Given page 1 loaded with `take=2` over rows [12, 11, 10, 9], when the retention job deletes row 9 and page 2 loads, then page 2 is [10] | - | service test |
| AC16 | BR8, BR9 | Given 10,001 rows match, when the list loads, then `total` is 10,000 and `total_capped` is true | - | service test |
| AC17 | BR9 | Given exactly 10,000 rows match, when the list loads, then `total` is 10,000 and `total_capped` is false | - | service test |
| AC18 | BR9 | Given no row matches, when the list loads, then `items` is empty, `total` is 0, and `total_capped` is false | - | service test |
| AC19 | BR12 | Given 20,000 rows where 30 have `activity = LOGIN`, when the list loads with `activity=LOGIN`, then `total` is 30 and `total_capped` is false | - | service test |
| AC26 | BR12 | Given 20,000 rows where 30 match each filter, when the list loads with `search`, then with `email`, then with `date_from` and `date_to`, then for each filter `total` is 30, `total_capped` is false, and every returned row matches it | - | service test (one case per filter) |
| AC20 | BR8 | Given 5,000,000 rows in the `bench:large` fixture, when the activity log flow runs without a text filter, then the count statement processes at most 10,001 rows; with `search` or `email`, the count plan uses the trigram index (Bitmap Index Scan), not the primary key; on the same data, filters, and hardware as the baseline | - | benchmark rerun |
| AC27 | BR8, BR9 | Given 10,001 rows whose `description` contains one needle, when the list loads with `search` = that needle, then `total` is 10,000 and `total_capped` is true | - | service test |
| AC21 | BR10, BR11 | Given a capped response with `take=20`, when the list renders, then the footer reads "Menampilkan 1-20 dari 10.000+", the window info text shows, and "Halaman terakhir" opens page 500 | `/activity-log` | UI test + QA black box |
| AC22 | BR10 | Given an exact total of 25 with `take=20`, when the list renders, then the footer reads "Menampilkan 1-20 dari 25" and no window info text shows | `/activity-log` | UI test |
| AC23 | - | Given no token, the list answers 401; given a token without `activity_log:read`, it answers 403 | - | route test (existing; keep) |

### Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB5 | Count flood | Many parallel list requests without a filter on a large table | Each request counts at most 10,001 rows | BR8 | AC20 | planned |
| AB6 | Deep page | `page × take` above 10,000 | 422 `VALIDATION_ERROR` (existing, ADR 0013) | - | existing shared test | implemented |

### Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | Benchmark; Q5: structural pass rule |
| C2 | Actors, permissions, scope | Clear | `activity_log:read`, all rows, no scope (module README) |
| C3 | Scope and non-goals | Clear | Q4; Non-goals |
| C4 | Rules and examples | Clear | BR7–BR12, AC12–AC26 (AC24, AC25 added in design, DESIGN r1 F1; AC26 added in PLAN r1 F1) |
| C5 | Data, lifecycle, delete strategy | Clear | ADR 0012: append-only, 365-day retention |
| C6 | States and transitions | N/A | No status on a log row |
| C7 | UX flow and list mode | Clear | Q3: paged |
| C8 | Edge, failure, and abuse cases | Clear | AC13–AC15, AC18; AB5, AB6 |
| C9 | Integrations and background work | Clear | Only the retention job deletes rows (AC15); no integration reads the list |
| C10 | Non-functional, privacy, compliance | Clear | ASSUMPTION A1 (Q1); no personal data change |
| C11 | Impact on modules and the contract | Clear | One caller; additive response field (H06) |
| C12 | Terminology | Clear | "list window" (ADR 0013); no new term |
| C13 | Completion signal | Clear | AC12–AC26 |

### Clarifications

#### Session 2026-11-25

- Q1 Production rows per day of `logging_activities`? → Unknown. The user chose to continue as
  ASSUMPTION A1.
- Q2 Total above 10,000 matching rows? → "10.000+"; the count stops at 10,001 rows (user).
- Q3 Loading mode of the activity log list? → Paged (user).
- Q4 Scope? → Activity log pilot only; no shared helper now (user).
- Q5 Success threshold for the benchmark rerun? → Structural only: the count statement processes
  at most 10,001 rows. p95 before and after is evidence, not a gate (user).
- ASSUMPTION A1: the production table can reach 1,000,000 rows or more within the 365-day
  retention. If the real volume is low, the count change gives little gain; BR7 is needed at any
  volume. Default applied: build BR8–BR10.

#### Design session 2026-11-25

- Q-D1 Contract of a capped total? → `total` (at most 10,000) plus a new `total_capped: boolean`;
  the shared `DataTablePagination` gets an optional capped flag (user).

### Ready

Ready: 2026-11-25, user. Screens change (`/activity-log` footer), so `Next: SA` writes the `ui.md`
requirements in `feature-design` step 6 part A.
| contract | T4 | opencode:9inf/deepseek-v4.1-flash-1017 (Orca `ctx_00558a3351af`) | `bdcb181af` → `9082afb6d` | `bun test packages/shared/src/activity-log`; `bun run --cwd packages/shared gate`; `bun run check:parity`; `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | 0 | RED 9 pass/2 fail → GREEN 11 pass; shared gate 1981 pass; parity 0 error; typecheck 3/3 (the default heap ran out, exit 137, L067). Orchestrator check: commit exists, only the two contract files changed, test content checked, rerun 11 pass |
| hand-off ARC | T6 | claude:claude-opus-5-5 | `9082afb6d` | contract SHA recorded | 0 | Next BE and FE (Mikael Aditya N) |
| executor change | fe | user | – | AGY `agy -p` fe launch | 3 | AGY quota reached (`RESOURCE_EXHAUSTED 429`, reset in about 135 h); fe worktree untouched. User chose `claude:sonnet` (Orca) for fe. The fallback code reviewer `claude:sonnet` does not apply to the fe track (same family as its executor) |
| be | T7 | opencode:9inf/deepseek-v4.1-flash-1017 (Orca `ctx_40a101a76bed`) | `9082afb6d` → `839974ef9` | service and route tests; `activity-log-index-plans.test.ts`; `bun run --cwd apps/api typecheck` (8 GB heap) | 0 | AC12–AC19 one case each, AC26 three cases; RED 11 fail → GREEN 32 pass; index-plan test 3 pass (harness gets `MAX_LIST_WINDOW`, no assertion changed; count shows `LIMIT 10001` on the trigram index). Orchestrator check: diff read, test bodies match AC Given/Then, rerun 32 pass on `flamboyan_albc_be_test`; reflog shows `reset: moving to HEAD` (a stash during RED), stash stack empty after; no transcript (OpenCode) |
| self-review BE | T8 | opencode:9inf/deepseek-v4.1-flash-1017 | `839974ef9` → `b95541eb5` | `bun run --cwd apps/api gate`; T7 tests; `bun run check:parity` | 0 | `docs/reviews/2026-11-25-activity-log-bounded-count-be-security.md`, Status: PASS, 0 findings; no continuation needed |
| review-CODE be | r1 | codex:gpt-6-luna (medium, Orca `ctx_d583d87640b4`) | `b95541eb5` | stage CODE, track be | REVISE; 1 medium (S22: `search`, `email` without `.max()`, existing gap) | `docs/reviews/2026-11-25-activity-log-bounded-count-code-be-r1.md` |
| fe | T10 | claude:sonnet (Orca `ctx_66632d8c9db8`) | `9082afb6d` → `b83386bd9` | `bun run --cwd apps/web test:ui src/test/components/table/data-table-pagination.test.tsx` | 0 | RED 3/10 fail → GREEN 10/10; last page 500, 333, 20; no-prop case keeps raw total. Deviation: one `sed -i` in `data.tsx` (spec said Edit); the edit is two correct pass-through lines |
| fe | T11 | claude:sonnet | `b83386bd9` → `5b867457d` | `bun run --cwd apps/web test:ui src/test/activity-log/activity-log-total.test.tsx`; web gate (8 GB); verify-greps; `check:parity --strict` | 0 | AC21, AC24, AC25 RED → GREEN; AC22 regression guard; gate 3900 tests pass; Elements and permission matrix checked (L230). Orchestrator check: diff read, assertions on rendered text and page numbers, rerun 23 pass |
| self-review FE | T12 | claude:sonnet | `5b867457d` → `f15c0edcf` | web typecheck | 0 | `docs/reviews/2026-11-25-activity-log-bounded-count-fe-security.md`, Status: PASS, 0 findings |
| review-CODE fe | r1 | codex:gpt-6-luna (medium, Orca `ctx_e8cc0ba7cb73`) | `f15c0edcf` | stage CODE, track fe | REVISE; 1 medium accepted (BR10 flag not authoritative when false) | `docs/reviews/2026-11-25-activity-log-bounded-count-code-fe-r1.md` |
| fix-CODE be | r1 F1 | opencode:9inf/deepseek-v4.1-flash-1017 (Orca `ctx_b24e71c0a146`) | `b95541eb5` → `c40bbbbf6` | `bun test packages/shared/src/activity-log`; shared gate; `bun run --cwd apps/api test src/test/activity-log/`; api gate (8 GB); `bun run check:parity` | 0 | S22: `search`, `email` `.max(100)`; RED 2 fail → 15 pass; route 422 `VALIDATION_ERROR` (RED 200). Orchestrator check: diff read, no stash or reset in reflog, rerun 15 pass |
| review-CODE be | r2 | codex:gpt-6-luna (medium, Orca `ctx_b46ce158d126`) | `c40bbbbf6` | stage CODE, track be, delta `b95541eb5..c40bbbbf6` | APPROVED; 0 findings | `docs/reviews/2026-11-25-activity-log-bounded-count-code-be-r2.md` |
| fix-CODE fe | r1 F1 + be r1 F1 (N4) | claude:sonnet (Orca `ctx_b5ecc694843b`) | `f15c0edcf` → `9e499c14a` | `bun run --cwd apps/web test:ui src/test/components/table src/test/activity-log`; web gate (8 GB); verify-greps; `check:parity --strict` | 0 | `totalCapped ?? isListWindowCapped`; "10.000+" only when true; `maxLength={100}` on both filter inputs; RED 3 fail → 68 pass. Deviation: one gate run through a pipe (L110), rerun without it. Orchestrator check: diff read, rerun 68 pass |
| review-CODE fe | r2 | codex:gpt-6-luna (medium, Orca `ctx_f1d7a8e98a6e`) | `9e499c14a` | stage CODE, track fe, delta `f15c0edcf..9e499c14a`, review worktree `activity-log-bounded-count-review-fe` | APPROVED; 1 low accepted (evidence text), fixed with the O7 evidence update | `docs/reviews/2026-11-25-activity-log-bounded-count-code-fe-r2.md` |
| merge | be | claude:claude-opus-5-5 | → `6ca98de82` | `git merge --no-ff --no-edit feature/activity-log-bounded-count-be` | 0 | no conflict |
| merge | fe | claude:claude-opus-5-5 | → `aa7db3252` | `git merge --no-ff --no-edit feature/activity-log-bounded-count-fe` | 0 | no conflict |
| docs | T14 | claude:claude-opus-5-5 | `aa7db3252` → `0fa061d02` | `bench:large -- --size 1000000 --reset`, then `--size 5000000` (new instance `~/pg-bench.noindex`, VPS profile, port 5440); plan check `psql -f plans/plan-check.sql`; count variants `psql -f plans/count-variants.sql` | 0 | List plan check PASS: six filter groups use Incremental Sort on `created_at` index, no full Sort, no new index. Count without filter 10,001 rows (0.8 ms); p95 5M c=25 page 1 729.9 → 3.8 ms. AC20 FAIL for text filters: `count({ take })` renders `ORDER BY id LIMIT`, email 5M p95 c=25 638.6 → 1,116.3 ms (vs trigram baseline). User decision: hybrid (N5) |
| fix-T14 | N5 | opencode:9inf/deepseek-v4.1-flash-1017 (Orca `ctx_9717b9095ce1`) | `4d52841ae` → `d0c7a053e` | `bun run --cwd apps/api test src/test/activity-log/`; index-plan test; api gate (8 GB); `bun run check:parity` | 0 | `take` only without `search`/`email`; AC27 guard (green before and after: N5 changes the plan, not the result); index-plan test shows the count without `LIMIT` on the trigram index. Orchestrator check: diff read, no stash, merged `7c9b641f0` |
| review-CODE be | r3 | codex:gpt-6-luna (medium, Orca `ctx_7cc95b870264`) | `d0c7a053e` | stage CODE, delta N5 | APPROVED; 0 findings | `docs/reviews/2026-11-25-activity-log-bounded-count-code-be-r3.md` |
| docs | T14 rerun | claude:claude-opus-5-5 | `7c9b641f0` | `bench:large -- --size 5000000 --out docs/benchmarks/2026-11-25-activity-log-bounded-count/n5` (same instance and data) | 0 | AC20 (amended) PASS: count without a text filter 10,001 rows (0.9 ms); `search` and `email` counts use Bitmap Index Scan (125 ms, 153 ms). p95 5M: page 1 166.6/729.9 → 0.9/8.2 (c=1/c=25); search description 110.5/466.9 → 113.1/484.4 and email 152.4/638.6 → 154.1/626.3 (equal to the trigram baseline). Integrity checks ok |
| docs | T15 | claude:claude-opus-5-5 | → records commit | module docs `implemented`; PRD row `qa`, `Next: QA`; `bun run --cwd apps/api postman:validate`; `git diff --check`; link check | 0 | Postman: the activity log requests have no saved response examples, so no example changes; `postman:validate` passes |
| self-review ARC | T16 | claude:claude-opus-5-5 | records commit | `module-documentation` checklist | 0 | Every bounded-count row of README, api.md, data.md, ui.md is `implemented`; BR8/AC20/AC27 match the merged service (`d0c7a053e`) |
| baseline | O7 | claude:claude-opus-5-5 | `daadf7ed4` | check:bun; prisma generate; api gate (8 GB); shared gate; `bun run --cwd apps/api test` (parallel); `check-parity --strict`; api build; web gate (8 GB); web `test:ui`; verify-greps; `check:security --base 8110fe92b` | 0 (all 12) | api tests 8152 pass 0 fail; shared 1985 pass; web logic 3900 pass; web ui 2861 pass; parity 0 error; security-quality PASS (40 files, 2 scopes). Log `/tmp/activity-log-bounded-count/baseline.log` |
| fix-CODE fe | r2 F1 (low) | claude:sonnet (Orca `ctx_b7c2dae8e715`) | `5674bec98` → `57e63aa62` | `git diff --check` | 0 | fe evidence sentence corrected; `Re-review:` line added; merged `431cd55e0` |
| lessons | – | claude:claude-opus-5-5 | → `55f8c1f9e` | `lessons.ts check` | 0 | L301 (review SHA typed by hand), L302 (Prisma `count({ take })` adds `ORDER BY id`), L303 (review spec named a gitignored path), L304 (worker `git stash`). No lesson: AGY quota (external account limit, not a repeatable mistake); AGY Orca account error (recorded in the readiness row) |
| review-CODE branch | r1 | codex:gpt-6-luna (medium, Orca `ctx_9ef86048f83b`) | `431cd55e0` | stage CODE, whole branch `8110fe92b..431cd55e0` | REVISE; 1 medium accepted (401/403 tests missing on `GET /clean/:jobId`, existing gap) | `docs/reviews/2026-11-25-activity-log-bounded-count-code-branch-r1.md` |
| fix-CODE branch | r1 F1 | opencode:9inf/deepseek-v4.1-flash-1017 (Orca `ctx_a6ade5744df4`) | `099a55e9d` → `273bb2228` | `bun run --cwd apps/api test src/test/activity-log/`; api gate (8 GB) | 0 | 401 and 403 on `GET /clean/:jobId`; RED: 403 case got 200 with `requirePerm` removed (route restored, diff empty); 65 pass. Orchestrator check: only the route test changed; merged `33485d207` |
| review-CODE branch | r2 | codex:gpt-6-luna (medium, Orca `ctx_da644dd1942f`) | `33485d207` | stage CODE, delta `431cd55e0..33485d207` | APPROVED; 0 findings | `docs/reviews/2026-11-25-activity-log-bounded-count-code-branch-r2.md` |
| qa black box API | T18 | claude:claude-opus-5-5 | `099a55e9d` | `curl` against the API on :3110 with `flamboyan_albc_be` (seed + 10,078 QA log rows) | 0 | capped at take 20/30/500, exact 25, empty, tie order, 401, 403, window 422, search and email 101 chars 422, capped via text filter: all as expected |
| qa black box UI | T18 | claude:claude-opus-5-5 | `33485d207` | Orca browser on web :3001 + API :3000 (`flamboyan_albc_be`), QA account `qa-activity-log@albc.local` (user request: "buatkan saja akun QA"; track database only) | 0 | BB12–BB18 PASS: "dari 10.000+" with info text at take 20/30/500, last page 500/333/20, exact 25, empty state, `maxLength` 100. Screenshots `.design-board/qa/activity-log-bounded-count/` |
| qa report | T18, T19 | claude:claude-opus-5-5 | → report commit | `docs/qa/2026-11-25-activity-log-bounded-count.md` | 0 | 18 BB rows, 10 WB rows, all PASS; Result PENDING (user black box sign-off, solo) |
| review-QA final | r1 | codex:gpt-6-luna (medium, Orca `ctx_d9039ff0d6dd`) | `322ebd1e1` | QA final review (`.agents/prompt-review.md` → Team mode) | REVISE; 2 medium accepted (WB rows without full `path:line`; no `self-review QA` row) | `docs/reviews/2026-11-25-activity-log-bounded-count-qa-final-r1.md` |
| self-review QA | T20 | claude:claude-opus-5-5 | `322ebd1e1` → `03a7a73b2` | QA checklist (`docs/qa/README.md` → Findings and result) | 0 | Every AC21–AC25 and AC23 has a BB case; every BR7–BR12 has a WB row with repo-relative `path:line` and a test; both security files `Status: PASS`; CODE branch r2 APPROVED; no credential in the evidence; Result PENDING until the user black box sign-off |
| review-QA final | r2 | codex:gpt-6-luna (medium, Orca `ctx_935adcf9fe9e`) | `03a7a73b2` | QA final review, delta `322ebd1e1..03a7a73b2` | REVISE; 1 medium accepted (placeholder SHA in the `self-review QA` row; report head line) | `docs/reviews/2026-11-25-activity-log-bounded-count-qa-final-r2.md` |
| review-QA final | r3 | codex:gpt-6-luna (medium, Orca `ctx_b254928d03f9`) | `4c49a23a9` | QA final review, delta `03a7a73b2..4c49a23a9` | APPROVED; 0 findings | `docs/reviews/2026-11-25-activity-log-bounded-count-qa-final-r3.md` |
| verify final | branch-finish §2 | claude:claude-opus-5-5 | `03a7a73b2` (later commits: review, ledger, QA report only) | check:bun; prisma generate; api gate (8 GB); shared gate; `bun run --cwd apps/api test`; `test:migration`; `check-parity --strict`; api build; web gate (8 GB); web `test:ui`; verify-greps; arch gate without env files (L065); `check:security --base 8110fe92b` | 0 (all 14) | api 8154 pass 0 fail; migration 413 pass; shared 1985 pass; web logic 3900, ui 2861 pass; arch 62 pass; parity 0 error; security-quality PASS (51 files, 2 scopes). Log `/tmp/activity-log-bounded-count/final-verify.log` |
| end stop | – | user | `ae657cb0c` | black box sign-off | ya | QA report Result PASS; readiness Ready for PR; Finish: push + draft PR + CI check |
