# Large-data benchmark harness, phase 1 (#433)

Branch: `feature/large-data-benchmark` · Tier: Standard (one backend track; unclear thresholds
need discovery; more than three tasks) · Team mode: solo · Issue: #433 · Related: #441 (depends
on this), #443 (merged in PR #450). Platform change: no module folder; discovery and design go to
this plan.

## Design

ADR: `docs/architecture/0014-large-data-benchmark.md` (one manual script; guard, fixture loader, runner, explainer, reporter; local VPS-profile PostgreSQL). Approved with the plan in the start bundle (user, 2026-11-25; PLAN review r2 `APPROVED`).

## Change brief

Add a manual benchmark harness, `bun run --cwd apps/api bench:large`, under
`apps/api/scripts/benchmark/` (ADR 0014). It loads deterministic, skewed fixtures of 1,000,000 and
then 5,000,000 rows into a local `_test` database on a shared-VPS PostgreSQL profile. It sends four
flows through `app.request` at concurrency 1, 10, and 25, and runs EXPLAIN apart from the timed
runs. It writes a `baseline` report to `docs/benchmarks/` with bottleneck candidates (BR8).

- Inspected models, no schema change: `LoggingActivity` (`schema.prisma:384`), `StockMovement`
  (`:1432`), `FGStock` (`:1388`). No `@erp/shared` change, no endpoint, no permission key. So the
  plan has no contract lock and no migration.
- T12 (load tests): the user asked for this load test in #433 and in the Ready stop. Target: a
  local `_test` database (BR1); auth: a minted fixture token; load: concurrency 1, 10, 25 (Q6);
  thresholds: `baseline` only (Q2); data safety: AB1, AB2. No `test:k6:*` script is added
  (`k6-fixture-safety.test.ts:6-7`).
- T09 gap: no statement-count helper exists. The explainer captures the Prisma query events of
  one request per flow, which gives the statement count of each flow in the report.
- Non-goals: as in Discovery → Problem and impact. No index, pagination, or count change.

## Per position

Hand-off order: SA → ARC → BE → ARC (records) → QA. Solo mode: one holder in every position.
FE is `n/a` (no frontend track).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed (`b382ed1eb`); SA hand-off note in `### Ready` | ARC (Mikael Aditya N) |
| ARC | Mikael Aditya N | T4–T5, T13–T14 | Start bundle approved, `self-review ARC` row, approved plan commit as hand-off SHA. Records: ADR 0014 `Accepted`, playbook, report linked | BE (Mikael Aditya N); after T14: QA |
| BE | Mikael Aditya N | T6–T12 | `be` tasks in the ledger, affected tests and API type check green, security self-review, track merged into `feature/large-data-benchmark`, benchmark report committed | ARC (Mikael Aditya N) for records |
| QA | Mikael Aditya N | T15–T16 | CODE branch review `APPROVED`, no open high or medium finding, sign-off in the end stop | User (end stop) |

The full gate (`backend-verify`) runs once on the final commit in `branch-finish` §2.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | this plan → `## Discovery` | `feature-discovery` | – | Ready stop recorded 2026-11-25 (commit `b382ed1eb`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA` copied from the `### Ready` hand-off note | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in `### Ready`, next ARC. SA stops | T2 |
| T4 | docs | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist; every BR and AC maps to a Verification | T3 |
| T5 | docs | ARC | hand-off | – | none (hand-off) | – | Approved plan commit is the hand-off SHA (no contract lock); next BE. ARC stops until T12 | T4 |
| T6 | be | BE | tests, script | `apps/api/scripts/benchmark/guard.ts`, `apps/api/src/test/scripts/benchmark-guard.test.ts` | `backend-testing`, `backend-security-review` | T05, T11, S04 | `bun run --cwd apps/api test src/test/scripts/benchmark-guard.test.ts` fails first, then passes: AC1, AC2, AC3, AB1, AB2 (remote host with `_test` refused), AB4 (a `BENCH_PGDATA` whose `postmaster.pid` port differs from the URL port, equals the development port, or lacks the profile include is refused before any restart) | T5 |
| T7 | be | BE | script, database | `apps/api/scripts/benchmark/fixtures.ts`, `apps/api/scripts/benchmark/postgresql.vps-profile.conf`, `apps/api/src/test/scripts/benchmark-fixtures.test.ts` | `backend-database`, `backend-testing` | D04, D13, C05, G11 | `bun run --cwd apps/api test src/test/scripts/benchmark-fixtures.test.ts` fails first: AC4 (size 1,000, two loads give equal counts and equal top-10 emails), `fg_stocks` unique key holds, the growth step appends without duplicates, every row count is exact. See N1 | T6 |
| T8 | be | BE | script | `apps/api/scripts/benchmark/runner.ts`, `apps/api/scripts/benchmark/flows.ts`, `apps/api/scripts/benchmark/stats.ts`, `apps/api/src/test/scripts/benchmark-runner.test.ts` | `backend-testing`, `backend-database` | T07, D14, S11, C05, G06 | `bun run --cwd apps/api test src/test/scripts/benchmark-runner.test.ts` fails first: nearest-rank p95 and p99 on a known sample; each of the four flows returns 2xx at size 1,000 with concurrency 2 (AC11); the deepest activity log page is page 500 at `take=20` and page 501 returns 422 (AC6, BR4); the FG stock list and summary at page 100 (`take=20`, latest month) return rows with stock values (AC6b); each concurrent posting sends its own UUID key and creates exactly one movement row, and only the replay flow reuses a key (AC7b, S11); the hot-item write keeps balance = start + posted and never negative (AC7, AB3); the replay returns the first result. See N2 | T7 |
| T9 | be | BE | script | `apps/api/scripts/benchmark/explain.ts`, `apps/api/src/test/scripts/benchmark-explain.test.ts` | `backend-database`, `backend-testing` | D04, T09 | `bun run --cwd apps/api test src/test/scripts/benchmark-explain.test.ts` fails first: a read plan returns rows and buffers (AC5 shape); a write EXPLAIN leaves the `stock_movements` count unchanged (AC12); a forced EXPLAIN error still rolls back and releases the client, and the next query on the pool runs (AC12b); the statement count per flow is recorded | T8 |
| T10 | be | BE | script | `apps/api/scripts/benchmark/report.ts`, `apps/api/scripts/benchmark/index.ts`, `apps/api/package.json` (script `bench:large`), `apps/api/src/test/scripts/benchmark-report.test.ts` | `backend-testing` | T12, G14 | `bun run --cwd apps/api test src/test/scripts/benchmark-report.test.ts` fails first: every status cell is `baseline` (AC9); BR8 candidates at the two triggers and not below them (AC15); BR6 fields have a value or `n/a` with a reason (AC8); the profile header (AC16); four flows × two sizes × three levels (AC10, AC13). Then `rg -n -e bench -e benchmark .github/workflows apps/api/scripts/test-parallel.ts` finds no runner start (AC14); `bun run --cwd apps/api typecheck` | T9 |
| T11 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; security evidence file `docs/reviews/2026-11-25-large-data-benchmark-security.md`; ledger row `self-review BE` | T10 |
| T12 | be | BE | benchmark run | `docs/benchmarks/2026-11-25-large-data.md`, `docs/benchmarks/raw/2026-11-25-*.json` | `backend-database` | T12 | Runs on `feature/large-data-benchmark` after the `be` track merges and before T13 (N3). `bun run --cwd apps/api bench:large -- --size 1000000` then `--size 5000000` on the VPS-profile instance; report has every AC5–AC16 field and exact row counts per size (AC4b); every status `baseline` | T11 |
| T13 | docs | ARC | docs | `docs/architecture/0014-large-data-benchmark.md` (`Accepted`), `docs/architecture/README.md`, `docs/testing/large-data-benchmark.md` (playbook: instance setup, run, read the report), `docs/testing/README.md` (link) | `module-documentation` | G14 | Links resolve; ADR status `Accepted`; playbook commands match `apps/api/package.json` | T12 |
| T14 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA. ARC stops | T13 |
| T15 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: QA report `n/a` reason holds; every AC has a covering test or report check; CODE review `APPROVED` | T14 |
| T16 | qa | QA | hand-off | – | none (hand-off) | – | Sign-off in the end stop; BR8 candidates shown to the user; `branch-finish`. QA stops | T15 |

Notes:
- N1 (fixture SQL): each value is a pure function of the row number through a hash, inside
  `INSERT … SELECT … FROM generate_series` batches of 250,000. Values bind through tagged
  templates (D04); only table names come from a fixed allowlist. Parent rows (2,000 FG with
  slugs, 170 locations, 200 accounts, one benchmark account with the read and write keys of the
  four flows) load first. `ANALYZE` runs after each size step.
- N2 (runner): a bounded worker pool runs the requests (C05); no unbounded `Promise.all` over
  the 220 requests of a level. The lock sampler uses its own `pg` connection and stops in
  `finally`. `pg_ctl restart` runs only when `BENCH_PGDATA` is set.
- N3 (run order): T12 runs after the track merge, then T13 writes the records, then the
  whole-branch CODE review covers the harness, the report, and the records together (feature-plan
  rule 5). A CODE review fix that touches the harness reruns T12 before the next round.
  The user creates the VPS-profile instance and its database before T12 (ASSUMPTION A2); the
  orchestrator session runs T12 with the user present, because `initdb`, `pg_ctl`, and
  `createdb` need the user. A fix after T12 that touches the harness reruns T12.
- N4 (BR8): the orchestrator files a GitHub issue only for each candidate the user approves at
  the end stop. Each issue links the report and #433.

## Amendment 1 (2026-11-25): trigram search index and BR8 noise

Trigger: the end stop of run r4. The user chose to fix the activity log search on this branch, not
in a new issue, and to fix the noisy BR8 rule. The scope leaves "measure only" (#433 constraint):
it adds one Prisma migration. Tier stays Standard (one backend track, one module, migration
allowed). The PLAN review cap (2) is used up; the user approves this amendment directly, and the
CODE review covers its implementation.

Out of scope, with reason:
- `count(*)` of the activity log list: a fix changes the total shown on screen, an open decision
  (`AGENTS.md` → Open decisions, list loading mode) and #441 scope. Action: post the 1M/5M baseline
  numbers on #441.
- FG stock list application-side cost at concurrency 25: the cause is unknown (the load generator
  shares the API process). It stays an investigation item in the report.

Rule changes:

| ID | Rule | Source | Status |
|---|---|---|---|
| BR8 (revised) | The ratio trigger (processed rows above 100 × returned rows) applies to `read` cases only, and the per-request auth statements (plans that touch only `accounts` or `refresh_tokens`) do not count. The `Seq Scan` trigger stays as it is | User, end stop 2026-11-25 | planned |
| BR14 | `logging_activities` has GIN `gin_trgm_ops` indexes on `description` and `email`, so the `contains` (ILIKE) filters of the activity log list use an index instead of a Seq Scan | User, end stop 2026-11-25; `backend-database/references/performance.md` (contains → trigram) | planned |
| BR15 | The benchmark reruns at 1M and 5M after the index (run r5) and the report compares r4 (before) with r5 (after) for every case | User, end stop 2026-11-25 | planned |

| ID | Rule | Given / when / then | Covered by |
|---|---|---|---|
| AC17 | BR8 | Given a write case that processes 359 rows for 1 returned, when the report lists candidates, then the case is not a candidate; a read case at 1,001,562 for 20 is | `benchmark-report.test.ts` |
| AC18 | BR8 | Given a read case whose only large ratio comes from the auth statement, when the report lists candidates, then the case is not a candidate | `benchmark-report.test.ts` |
| AC19 | BR14 | Given 20,000 `logging_activities` rows, when the activity log list filters `description` or `email` with `contains`, then the count and the list plans use `logging_activities_description_trgm_idx` or `logging_activities_email_trgm_idx`, not a Seq Scan | `activity-log-index-plans.test.ts` (fails first) |
| AC20 | BR14 | Given the migration, when `migrate deploy` runs on a database with rows, then no row changes and the two indexes exist | `bun run test:migration` |
| AC21 | BR15 | Given run r5, when the report is written, then it has a before/after table for every case at both sizes, and integrity 20/20 ok | report review |

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T17 | be | BE | script | `apps/api/scripts/benchmark/report.ts`, `apps/api/src/test/scripts/benchmark-report.test.ts` | `backend-testing` | T05, G11 | `bun run --cwd apps/api test src/test/scripts/benchmark-report.test.ts` fails first: AC17, AC18 | T16 |
| T18 | be | BE | migration | `apps/api/prisma/schema.prisma` (`LoggingActivity`), `apps/api/prisma/migrations/<ts>_logging_activities_trgm/migration.sql`, `apps/api/src/test/migration/activity-log-index-plans.test.ts` | `backend-database`, `backend-testing` | D01, D02, D06 | Two phases (N5). `bun run --cwd apps/api test:migration` with the new plan test failing first (AC19), then green (AC19, AC20); `bunx prisma validate`; `check:parity` | T17 |
| T19 | be | BE | self-review | `docs/reviews/2026-11-25-large-data-benchmark-security.md` | `backend-security-review` | D01, D02 | Evidence file updated for T17–T18 with `Status: PASS`; ledger row | T18 |
| T20 | be | BE | benchmark run | `docs/benchmarks/2026-11-25-trgm/` (report and raw JSON of r5), comparison section | `backend-database` | T12 | Orchestrator session (N3): instance restarted, migrations deployed, Spotlight idle; `--size 1000000 --reset --out docs/benchmarks/2026-11-25-trgm`, then `--size 5000000`; AC21 | T19 |
| T21 | docs | ARC | docs | `docs/modules/activity-log/data.md` (index row), `docs/architecture/0014-large-data-benchmark.md` (consequence), this plan; comment on #441 | `module-documentation` | G14 | Links resolve; `git diff --check`; #441 comment posted with the 1M/5M count baseline | T20 |

Notes:
- N5 (migration): the worker edits `schema.prisma` only and stops (`Outcome: checkpoint`). The
  orchestrator writes the migration with `migrate diff --from-config-datasource --to-schema` on the
  track dev database (L085) and checks it holds only the two `CREATE INDEX` statements. The worker
  then deploys it, writes the plan test, and commits schema, migration, and test together.
- N6 (rollout): the migration runs a plain `CREATE INDEX` on `logging_activities` in production.
  The table holds a small number of rows today (365-day retention), so the write lock is short.
  [Guessing] for the production row count; the deploy owner reads it before the deploy.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| be | `claude:sonnet` (Orca worker), T6–T11; the orchestrator session for T12 (N3) | `../large-data-benchmark-be` / `feature/large-data-benchmark-be` (T6–T11); `feature/large-data-benchmark` (T12) | `apps/api/scripts/benchmark/`, `apps/api/src/test/scripts/benchmark-*.test.ts`, `apps/api/package.json` (script `bench:large` only), `docs/reviews/2026-11-25-large-data-benchmark-security.md`, `docs/benchmarks/` (T12) | `apps/api/src/modules/`, `apps/api/src/lib/`, `apps/api/prisma/`, `packages/`, `apps/web/`, `docs/architecture/` |
| docs | plan owner (`ARC`; orchestrator) | `feature/large-data-benchmark`, after the track merge | `docs/architecture/0014-large-data-benchmark.md`, `docs/architecture/README.md`, `docs/testing/`, the plan | `apps/`, `packages/` |
| qa | `QA` holder | `feature/large-data-benchmark`, after the records commit | the plan's ledger, `docs/reviews/` | `apps/`, `packages/`, `docs/architecture/` |

## Execution Context

- Execution mode: `1` (Full execution; start bundle approved by the user 2026-11-25)
- Transport: `orca`
- Orchestrator: this session (`claude:claude-opus-5-5`)
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6-luna`, effort `high` (user, 2026-11-25; chosen over `gpt-6.1-sol`)
- Main executor (only track `be`, T6–T11): `claude:sonnet` (Orca worker; user, 2026-11-25)
- Parallel executors: `be = claude:sonnet` (same as the main executor); `fe = none` (no frontend track)
- Code reviewer: `codex:gpt-6-luna`, effort `medium`
- Review cap: PLAN 2 (combined DESIGN+PLAN), whole-branch CODE 2 (Standard)
- Finish: push + draft PR + CI check
- GitHub tracking: `yes`
- Team mode: `solo`
- Positions: SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=n/a; QA=Mikael Aditya N
- QA report: `n/a — solo run, no endpoint, screen, or form change; the harness is dev tooling`
- Contract SHA: `n/a` (no contract lock)
- Fork SHA (track worktrees start here): `fb01d2c40`
- Base commit: `fb01d2c40` (baseline: `bun run --cwd apps/api typecheck` exit 0 in the `be` worktree; Bun 1.4.5 after the user upgraded it from 1.3.14)
- Environment per track: `be` (worktree `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/large-data-benchmark-be`, branch `feature/large-data-benchmark-be`, owner: the `be` worker until it settles): dev `flamboyan_ldb_be` (`.env`, Redis 6380 index 14), test `flamboyan_ldb_be_test` (`.env.test`, Redis 6380 index 15; every 6379 index is in use or claimed by another worktree), both migrated 2026-11-25. T12: VPS-profile instance, port, and `flamboyan_bench_test` — `PENDING` (user creates them before T12, A2)

## GitHub

- Milestone: #34
- Issues: be #458 (parent #433)
- Branch cleanup: `PENDING` (`POLICY.md:41`: `delete_branch_on_merge` is off; `branch-finish` step 6 asks after the merge)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | `b382ed1eb` | Definition of Ready checklist | 0 | Every BR has an AC; AB1–AB3; no open question (`### Ready`) |
| self-review ARC | – | claude:claude-opus-5-5 | `01a86bc99` → plan commit | `feature-plan` checklist | 0 | BR1–BR13 and AC1–AC16, AB1–AB3 map to T6–T12 Verifications; one track, no shared file; no contract lock; QA `n/a` reason recorded; roster copied, mode and Fork SHA `PENDING` |
| review-PLAN | r1 | codex:gpt-6-luna (high, Orca) | `a5d8e03ad` | Orca dispatch `ctx_b16d3c50d1b8` (`BLOCKED`, wrong worktree HEAD, L289), rerun `ctx_c2003fb861b0` | REVISE, 5 medium | `docs/reviews/2026-11-25-large-data-benchmark-plan-r1.md`; F1–F5 accepted and fixed |
| review-PLAN | r2 | codex:gpt-6-luna (high, Orca) | `5a6391a00` | Orca dispatch `ctx_74ff548217f1` (delta `a5d8e03ad..5a6391a00`) | APPROVED, 0 open | `docs/reviews/2026-11-25-large-data-benchmark-plan-r2.md` |
| readiness | – | claude:sonnet (Orca 1.4.271, Claude 2.1.325) | `fb01d2c40` | smoke dispatch `ctx_a9c8bae18667` in the `be` worktree: file create/delete, `bun --version`, `git status`, `pg_isready`, `redis-cli -p 6380 -n 15 ping` | 0 (5/5) | `worker_done` received; no file left |
| launch | T6–T11 | claude:sonnet (Orca) | `fb01d2c40` → `b54e4fd3b` | Orca dispatch `ctx_5c018fb3ccf9`, spec `/tmp/large-data-benchmark/be-t6-t11.spec.md` | checkpoint | Commits `2a6d71752` (T6), `22220b08a` (T7), `3f5a301e2` (T8), `4e9beaeb8` (T9), `f42ec33ff` (T10), `b54e4fd3b` (T11 evidence). Worker: 5 test files 80 pass, `typecheck:heap` 0, `check:conventions` 0, AC14 rg no match, end-to-end smoke at size 1,000 exit 0. Orchestrator checked: commits exist, worktree clean |
| security disposition | T11 | claude:claude-opus-5-5 | `b54e4fd3b` | read `docs/reviews/2026-11-25-large-data-benchmark-security.md`; checked `test-environment.ts:88`, `fixtures.ts:104`, `benchmark-runner.test.ts:158-167` | – | H1, M1, L1, L4 accepted (fix); L2, L5 accepted risk; L3 deferred to T12 |
| continuation | T11 | claude:sonnet (Orca) | `b54e4fd3b` → `b8f49ab6c` | Orca dispatch `ctx_2b65434b6927`, spec `/tmp/large-data-benchmark/be-continuation-1.spec.md` | exited without report | Commit `b8f49ab6c` (H1, M1, L1, L4 fixes with tests); evidence file and final checks not done; terminal output lost after a session restart |
| continuation | T11 | claude:sonnet (Orca) | `b8f49ab6c` → `fe692658b` | Orca dispatch `ctx_09dbefafdee3`, spec `/tmp/large-data-benchmark/be-continuation-2.spec.md` | succeeded | Fixes match dispositions; RED by revert of fix lines: H1 7 fail, M1 2 fail, L1 1 fail, L4 1 fail, each restored green; probe refuses `?host=`; 5 benchmark files 94 pass, `typecheck:heap` 0, `check:conventions` 0, `check:arch` 0, `check:parity` 0, AC14 rg no match; evidence `Status: PASS`. Orchestrator check: commits exist, worktree clean, guard test rerun 27 pass; transcript has one test run piped to `tail` with `PIPESTATUS` (L110 note), no forbidden command |
| self-review BE | – | claude:sonnet (Orca) | `fe692658b` | `backend-security-review` | 0 | `docs/reviews/2026-11-25-large-data-benchmark-security.md` PASS; track `be` settled |
| merge | – | claude:claude-opus-5-5 | `2aed662d1` → `f0941bd93` | `git merge --no-ff --no-edit feature/large-data-benchmark-be` | 0 | `be` track in the feature branch |
| T12 run 1 | T12 | claude:claude-opus-5-5 | `f0941bd93` | instance `~/pg-bench/data` port 5440 (VPS profile verified: shared_buffers 1GB, work_mem 8MB, 2 parallel workers); `bench:large -- --size 1000000 --reset` with `BENCH_PGDATA` | 0 | Load 48.1 s, exact 1,000,000 rows per table; 11 cases × 3 levels, 0 errors, 0 deadlocks; integrity 10/10 ok; pg-cold restart worked live (L3). Not committed: autovacuum ran during measurement (loader runs only ANALYZE); report kept at `/tmp/large-data-benchmark/run1/` |
| fix dispatch | T7 | claude:sonnet (Orca) | `fe692658b` → `98c87deb9` | Orca dispatch `ctx_79f408656bff`, spec `/tmp/large-data-benchmark/be-fix-vacuum.spec.md` | succeeded | RED → GREEN for the vacuum and report-row tests; 5 files 96 pass, `typecheck:heap` 0, `check:conventions` 0. Orchestrator: diff matches, merged `8600bed99`, fixture test rerun 16 pass |
| T12 run 2 | T12 | claude:claude-opus-5-5 | `8600bed99` | `bench:large -- --size 1000000 --reset`, then `--size 5000000` | 0 | Integrity 20/20, 0 errors. Anomaly: size-independent cases 4–7× slower at 1M than at 5M; kept at `/tmp/large-data-benchmark/run2/` |
| T12 run 3 (diagnosis) | T12 | claude:claude-opus-5-5 | `8600bed99` | `--size 5000000 --no-explain`, then `--size 1000000 --reset --no-explain`, `--out /tmp/large-data-benchmark/run3` | 0 | r3 1M matches 5M (replay p50 0.4 vs 0.3 ms): harness not the cause. Spotlight `mdworker` at ~157% CPU seen on `~/pg-bench`; data directory moved to `~/pg-bench.noindex` (L299). `rm -rf docs/benchmarks` attempt denied (L300) |
| T12 run 4 (official) | T12 | claude:claude-opus-5-5 | `8600bed99` → `ef2c67b08` | start gated on Spotlight idle; `--size 1000000 --reset`, then `--size 5000000` (EXPLAIN on) | 0 | Integrity 10/10 per size, 0 errors; r3 and r4 1M agree; report `docs/benchmarks/2026-11-25-large-data.md` with a run-to-run variance section (r2–r4); no secret in report or raw JSON (grep) |
| records | T13 | claude:claude-opus-5-5 | `ef2c67b08` → records commit | ADR 0014 `Accepted` + consequences; `docs/architecture/README.md`; playbook `docs/testing/large-data-benchmark.md`; `docs/testing/README.md` row; lessons L299, L300 | 0 | `git diff --check` clean; playbook flags match `apps/api/scripts/benchmark/index.ts` and `apps/api/package.json` |
| verify (O7 baseline) | – | claude:claude-opus-5-5 | `790a22bde` | `backend-verify --skip web,shared` (no `@erp/shared` or route type change) | 0 | bun, prisma, migrate, conventions, arch, typecheck green; `bun run --cwd apps/api test` 8043 pass 0 fail; `check-parity --strict` 0 error; `check:security` PASS (31 files, 0 security scopes). Log `/tmp/large-data-benchmark/verify-o7.log` |
| review-CODE | r1 | codex:gpt-6-luna (medium, Orca) | `790a22bde` | Orca dispatch `ctx_44195dc4319a`; review worktree detached at `790a22bde` before the start (L289) | REVISE, 1 medium | `docs/reviews/2026-11-25-large-data-benchmark-code-branch-r1.md`; F1 accepted |
| fix dispatch | T6 | claude:sonnet (Orca) | `98c87deb9` → `8d4f9d7a5` | Orca dispatch `ctx_7b590761b838`, spec `/tmp/large-data-benchmark/be-fix-code-r1.spec.md` | succeeded | F1: directive value parsed, exact base name; RED 2 fail (`.bak`, prefix) → GREEN; 5 files 103 pass, `typecheck:heap` 0, `check:conventions` 0. Orchestrator: merged `f65caf5e4`, guard test 34 pass, `typecheck:heap` 0, live instance `~/pg-bench.noindex/data` still accepted. T12 not rerun (N3 exception, reason): the fix only narrows a guard refusal; no measurement code changed |
| review-CODE | r2 | codex:gpt-6-luna (medium, Orca) | `3231c3579` | Orca dispatch `ctx_d7ca8f0b5bcc` (delta `790a22bde..3231c3579`) | APPROVED, 0 open | `docs/reviews/2026-11-25-large-data-benchmark-code-branch-r2.md` |
| lessons | – | claude:claude-opus-5-5 | `956bbea3d` → `0fe0da8cb` | `lessons.ts check` | 0 after fix | `origin/main` already held L289–L295: this branch's lessons renumbered to L289, L299, L300 with every citation (L280); L299/L300 rules shortened to 20 words; L289 long sentences split |
| merge main | – | claude:claude-opus-5-5 | `0fe0da8cb` → `12d36ea4a` | `git merge --no-edit origin/main` (100 commits) | conflict resolved | Only `docs/lessons/README.md` changed on both sides; main rows L289–L295 kept, branch rows L289–L300 after them; worktree DBs migrated (`purchase_order_numbers`) |
| verify (final) | – | claude:claude-opus-5-5 | `12d36ea4a` | `backend-verify --skip web,shared`; `--only migration-test`; `check-parity --strict`; `check:bun`; then `--only test,security` | 0 | bun, prisma, migrate, conventions, arch (33 pass), typecheck green; first `test` refused by the shared 6380 run lock of another session (`p2-forbid-i-o-imports…`), rerun after it: `bun run --cwd apps/api test` 8106 pass 0 fail; `check:security` PASS (33 files, 0 security scopes); `test:migration` 410 pass; parity 0 error; Bun 1.4.5. `web`, `shared` skipped: no `@erp/shared` or route type change. T09: harness has no per-row query loop; flows reuse the measured routes |
| self-review QA | – | claude:claude-opus-5-5 | `12d36ea4a` | QA checklist (`docs/qa/README.md`) | 0 | `QA report: n/a` holds (no endpoint, screen, or form change). AC1–AC16 (with AC4b, AC6b, AC7b, AC12b) and AB1–AB4: covered by the five benchmark test files or by the report checks (integrity 20/20 ok in run r4). CODE review APPROVED at `3231c3579`; later commits are records, lesson renumbering, and the main merge |
| review-CODE | r3 (fix-only) | codex:gpt-6-luna (medium, Orca) | `449e168f0` | Orca dispatch `ctx_1c75216db1cf` (renumbering and conflict-resolution delta) | APPROVED, 0 open | `docs/reviews/2026-11-25-large-data-benchmark-code-branch-r3.md` |
| launch | T17–T18A | claude:sonnet (Orca) | `77f630097` → `85418c295` | Orca dispatch `ctx_979fdc6ffb38`, spec `/tmp/large-data-benchmark/be-t17-t18a.spec.md` | checkpoint | T17: RED 3 fail → GREEN 47 pass; `typecheck:heap` 0; `check:conventions` 0. T18A: schema edit, `prisma validate` 0. The worker used `sed` once for a comment line against the spec; the committed diff is correct (no lesson: an executor slip already covered by the spec rule) |
| migration phase | T18 | claude:claude-opus-5-5 | `85418c295` | `prisma migrate diff --from-config-datasource --to-schema` on `flamboyan_ldb_be` → `20261125103308_logging_activities_trgm` | 0 | The diff also proposed `DROP INDEX` for `prqc_reject_replace_one_per_followup`, `prqc_reject_replace_reversal_one_per_followup`, `stock_opnames_one_active_per_warehouse` (raw-SQL partial indexes); removed. File holds two `CREATE INDEX` only |
| continuation | T18B–T19 | claude:sonnet (Orca) | `85418c295` → `4ae6af330` | Orca dispatch `ctx_cb5bf889bfa3`, spec `/tmp/large-data-benchmark/be-t18b-t19.spec.md` | succeeded | `b1fc9b151` schema + migration + `activity-log-index-plans.test.ts` (AC19 RED: 2 of 3 fail, Seq Scan; GREEN after deploy); `test:migration` 413 pass, 3 skip (pre-existing `test.skip` in `purchase-index-plans.test.ts` on main), 0 fail; activity-log tests 50 pass; arch 33 pass; parity 0. `4ae6af330` evidence `Status: PASS`. Orchestrator: migration checksum equals `shasum -a 256`; merged `1371fc164` |
| T20 run r5 | T20 | claude:claude-opus-5-5 | `de928a38d` | instance restarted, migration deployed on `flamboyan_bench_test` (both indexes present); Spotlight-idle gate; `--size 1000000 --reset`, then `--size 5000000`, `--out docs/benchmarks/2026-11-25-trgm` | 0 | Integrity 10/10 per size, 0 errors. Search p95 7–11× lower (5M c=25: description 5,316 → 467 ms, email 4,984 → 639 ms); count unchanged; no write slowdown beyond the spread; BR8 lists no write or replay case. The relative `--out` resolved from `apps/api`; output moved to `docs/benchmarks/2026-11-25-trgm/` and the playbook now asks for an absolute path (no lesson: the playbook is the guard) |
| records | T21 | claude:claude-opus-5-5 | → records commit | before/after section in the r5 report; ADR 0014 consequence; `docs/modules/activity-log/data.md` index row; playbook `--out` note; #441 comment with the count baseline (issuecomment-7159958393) | 0 | `git diff --check` clean |
| lessons (second renumbering) | – | claude:claude-opus-5-5 | `da90c5f7e` → renumber commit | `lessons.ts check` after `git fetch origin main` | 0 | origin/main added L296 (`arch-scan-uses-ast`) and L297 (`no-pipe-on-commit-guard`). This branch's review-worktree lesson duplicated main's L289 (`orca-new-child-base-main`, same rule and guard): dropped, incident added to L289 as a repeat. Spotlight lesson → L299, recursive-delete lesson → L300. Earlier ledger rows that named L296–L299 now read L289, L299, L300. A Python edit truncated six files mid-renumber (opened for write before read); restored from HEAD before the commit (no lesson: caught by the size check in the same step) |
| merge main + verify (final) | – | claude:claude-opus-5-5 | `5d97f8b14` | merge origin/main (README conflict, L289 repeat line); `backend-verify --skip shared` (web included: `apps/api/prisma` changed); `--only migration-test` | 0 | bun, prisma, migrate, conventions, arch, typecheck, web green; `bun run --cwd apps/api test` 8139 pass 0 fail; parity 0 error; `check:security` PASS (41 files, 0 security scopes); `test:migration` 413 pass, 3 skip (pre-existing on main), 0 fail; `lessons.ts check` ok; main ahead 0 |
| review-CODE | r4 | codex:gpt-6-luna (medium, Orca) | `8e5edd7d8` | Orca dispatch `ctx_028b6abb4011` (Amendment 1 delta `449e168f0..8e5edd7d8`, branch files only) | REVISE, 0 high/medium, 1 low | `docs/reviews/2026-11-25-large-data-benchmark-code-branch-r4.md`; F1 (stale "No migration" line) fixed |
| review-CODE | r5 (fix-only) | codex:gpt-6-luna (medium, Orca) | `27741abaf` | Orca dispatch `ctx_8b4212e3ee49` | APPROVED, 0 open | `docs/reviews/2026-11-25-large-data-benchmark-code-branch-r5.md` |
| lessons (third renumbering) | – | claude:claude-opus-5-5 | `a45e299f2` → renumber commit | `lessons.ts check` after the main merge | 0 | The lessons fold on main (PR #465) added L298 (`fold-check-open-pr-edits`) and kept L289 for this open PR. Spotlight lesson → L299, recursive-delete lesson → L300 (no id gap after main's L298). Earlier ledger rows that name L298/L299 for them now read L299/L300 |
| merge main (lessons fold) | – | claude:claude-opus-5-5 | `7d935645c` | merge origin/main (PR #465); README conflict resolved (main rows L290–L298, then L299, L300); `lessons.ts check` ok, no warning | 0 | The merge changes only `docs/` and `.agents/`: the code verify at `5d97f8b14` stays valid (testing policy: docs-only) |
| review-CODE | r6 (fix-only) | codex:gpt-6-luna (medium, Orca) | `56ad3293c` | Orca dispatch `ctx_f6f592bf783a`; review worktree recreated with `git worktree add --detach` (L289) | APPROVED, 0 open | `docs/reviews/2026-11-25-large-data-benchmark-code-branch-r6.md` |

## Discovery

### Problem and impact

- **Problem.** No evidence shows how the API behaves when a large table holds one million rows or
  more. The only query-plan test uses 20,000 rows and covers purchase lists only
  (`apps/api/src/test/migration/purchase-index-plans.test.ts:47`). #441 cannot choose an
  optimization without a baseline.
- **Who has it.** The developers and the architect who decide indexes, pagination, and count
  behavior. Every deployment depends on the result.
- **Outcome.** One repeatable harness loads skewed fixtures of at least one million rows into an
  isolated database. It measures a fixed set of flows and writes one report.
- **Success signal.** The report lists p95, p99, error rate, rows stored, rows processed per
  request, buffers, lock waits, and the plan for each flow. Each measured bottleneck becomes its
  own issue.
- **Non-goals (phase 1).** No index, pagination, or count change. No import benchmark. No outlet
  JSON file storage benchmark. No CI job. No production or development target. No frontend.
- **Affected data.** `logging_activities`, `stock_movements`, `fg_stocks` (stock list), and the
  read and write paths named in Codebase findings.

### Codebase findings

- Exists: `GetPagination` returns `skip = (page - 1) * take` (`apps/api/src/lib/utils/pagination.ts:1-9`). 56 module files use it; 61 module files call `.count(`.
- Exists: the list window bounds `page × take` at `MAX_LIST_WINDOW = 10_000` (`packages/shared/src/lib/boundary.ts:68-90`, ADR 0013, PR #450). The deepest page of a list therefore reads at most 10,000 rows. `count(*)` and filters still scan every matching row.
- Exists: activity log list = `findMany` with `skip/take`, `orderBy created_at desc`, and `count` in `Promise.all` (`apps/api/src/modules/application/activity-log/activity-log.service.ts:18-44`). Filters: `activity`, `email contains` (insensitive), `description contains` (insensitive), `created_at` range.
- Exists: `logging_activities` indexes `(email, activity)`, `(created_at)`, `(activity, created_at)` (`apps/api/prisma/schema.prisma:384-396`). No trigram index on `email` or `description`.
- Exists: `stock_movements` indexes `(entity_type, entity_id[, created_at | period_month])`, `(location_id)`, FKs, and unique `(idempotency_scope, idempotency_key)` (`apps/api/prisma/schema.prisma:1432-1471`).
- Not found: an endpoint that lists `stock_movements`. Reads are the idempotency replay (`apps/api/src/modules/application/inventory/fg/stock/stock.service.ts:447`), the trash purge check (`apps/api/src/modules/application/inventory/fg/fg.service.ts:740`), the stock-document check (`apps/api/src/modules/integration/stock-document/stock-document.service.ts:133`), and the receipt join (`apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts:350`).
- Exists: FG stock list and summary read `fg_stocks` with offset, `finishGood.count`, and raw SQL (`apps/api/src/modules/application/inventory/fg/stock/stock.service.ts:198-420`). `fg_stocks` grows by item × location × condition × month (`apps/api/prisma/schema.prisma:1388-1408`).
- Exists: every stock write goes through `apps/api/src/lib/stock-ledger.ts`: warehouse lock, outlet lock, item row `FOR UPDATE`, balance rows `FOR UPDATE`, then `stockMovement.createManyAndReturn` (`apps/api/src/lib/stock-ledger.ts:57-63,106,163-177,270,392`). 14 module services call it.
- Exists: `logActivityFor*` writes `logging_activities` directly through Prisma, not through a queue (`apps/api/src/lib/activity-logger.ts:41-70`). The measured flows need no Redis queue.
- Reuse: `assertTestEnvironment` refuses a database without `_test`, the development database, and a shared Redis index (`apps/api/src/test/test-environment.ts:19-45,78`).
- Reuse: the EXPLAIN JSON parser and plan-node walker in `purchase-index-plans.test.ts:58-80` (`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)`).
- Measured (development database `flamboyan`, 2026-11-25, read-only): `stock_movements` ≈ 2,984 rows (2026-10-08 → 2026-11-12), `logging_activities` ≈ 1,553 rows (2026-10-13 → 2026-11-20), `fg_stocks` ≈ 5,224, `fg_issuances` ≈ 10,376. Production volume is not known.
- Hardware of this machine: Apple M4, 10 cores, 16 GB, PostgreSQL 18.4 (Homebrew). Production VPS: 2 vCPU, 8 GB RAM, 80 GB SSD (user, 2026-11-25). No container tool is installed, so a local run cannot cap CPU cores.
- Practice: `OFFSET` rows "still have to be computed inside the server" (PostgreSQL, LIMIT and OFFSET, https://www.postgresql.org/docs/current/queries-limit.html, read 2026-11-25 for #441).
- Practice: `EXPLAIN ANALYZE` executes the statement and its side effects; wrap DML in `BEGIN … ROLLBACK`. `BUFFERS` reports shared hit and read blocks (PostgreSQL, EXPLAIN, https://www.postgresql.org/docs/current/sql-explain.html, read 2026-11-25).
- Practice: timing overhead "can slow down the query significantly on some systems" (same page, TIMING option). Measure latency without EXPLAIN; use EXPLAIN only for plans.
- Practice: `log_lock_waits` logs a wait longer than `deadlock_timeout`; default on (PostgreSQL, Error Reporting and Logging, https://www.postgresql.org/docs/current/runtime-config-logging.html, read 2026-11-25).
- Practice: `pg_stat_statements` gives calls, mean and total exec time, and shared blocks hit and read per statement; it needs `shared_preload_libraries` (https://www.postgresql.org/docs/current/pgstatstatements.html, read 2026-11-25).
- Practice: no public standard gives a pass or fail latency for one million rows (issue #433 research, 2026-11-25). Thresholds come from the user.
- Recommendation: measure through the service functions and `app.request` on an isolated `_test` database, with EXPLAIN runs separate from timed runs. Replace "ledger per item" with the stock write path and the FG stock list, because no ledger list endpoint exists.

### Weak points

1. The issue names "stock ledger" as a read flow. No endpoint reads `stock_movements` as a list. A read benchmark of it would measure a query that no user sends. Evidence: Not found above.
2. One million rows is an arbitrary target. The development database grew about 3,000 movements in five weeks. Production growth is unknown, so the fixture size can be too big or too small.
3. Results from an M4 laptop are optimistic against the 2 vCPU / 8 GB VPS. A VPS-like PostgreSQL profile narrows the memory gap but not the CPU gap (Q8).
4. The deep page is already bounded at 10,000 rows (#443). The unbounded costs are `count(*)` and `ILIKE '%x%'` filters.
5. Without agreed thresholds, the report can only say "baseline" (issue AC4).

### Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | The harness refuses a database without `_test` in its name, the development database, and a shared Redis index before it writes a row | #433 AC1; `test-environment.ts:19-45` | harness start | planned |
| BR2 | The fixture loader writes deterministic, skewed data from a fixed seed at two sizes, 1,000,000 and then 5,000,000 rows each in `logging_activities`, `stock_movements`, and `fg_stocks` | #433 scope 1; Q1, Q7 | fixture loader | planned |
| BR3 | Each measured flow records total stored rows, rows returned, and rows processed (EXPLAIN actual rows and buffers) as separate numbers | #433 AC2 | report | planned |
| BR4 | Each list flow runs page 1 and the deepest page inside `MAX_LIST_WINDOW`, each cold and warm | #433 AC3; `boundary.ts:74` | runner | planned |
| BR5 | The stock write flow runs parallel postings on one hot item and on distinct items, and records p95, p99, error rate, and lock waits | #433 scope 2, AC3; Q4 | runner | planned |
| BR6 | The report records hardware, PostgreSQL version, indexes, row counts, concurrency, p95, p99, error rate, peak memory, lock waits, and query plans | #433 scope 3 | report | planned |
| BR7 | Phase 1 states no pass or fail. Every row says `baseline`. Thresholds are agreed after the baseline and before any pass or fail claim | #433 AC4; Q2 | report | planned |
| BR9 | The runner measures four flows: activity log list (page 1, page 500, `description` and `email` search, count), parallel stock write (`postStockEntries`), FG stock list and summary, and the idempotency replay lookup | Q4 | runner | planned |
| BR10 | Latency comes from `app.request` through the real routes with a fixture token. Plans come from separate `EXPLAIN (ANALYZE, BUFFERS)` runs; DML plans run inside `BEGIN … ROLLBACK` | Q3; EXPLAIN docs | runner | planned |
| BR11 | Each flow runs at concurrency 1, 10, and 25, with 20 warm-up requests and 200 measured requests per level | Q6 | runner | planned |
| BR13 | The report names the hardware profile of each run (`local-vps-profile` or `staging-vps`) and the PostgreSQL settings it used. A local run is labeled optimistic against the 2 vCPU / 8 GB VPS | Q8 | report | planned |
| BR12 | The harness is a manual script in `apps/api/scripts/benchmark/` that no CI job and no `bun test` run starts. The report and raw JSON go to `docs/benchmarks/` | Q5 | script + docs | planned |
| BR8 | The report lists bottleneck candidates: a `Seq Scan` on a table of 1,000,000 rows or more, or processed rows above 100 × returned rows. The orchestrator files one scoped GitHub issue per candidate that the user approves | #433 scope 4; Q2 (no threshold, so no automatic fail) | report + orchestrator | planned |

### Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given `DATABASE_URL` names `flamboyan_bench_test`, when the harness starts, then it loads fixtures | - | harness guard test |
| AC2 | BR1 | Given `DATABASE_URL` names `flamboyan` (no `_test`), when the harness starts, then it exits non-zero with "require a database named with _test" and writes no row | - | harness guard test |
| AC3 | BR1 | Given the test URL equals the development URL, when the harness starts, then it exits non-zero and writes no row | - | harness guard test |
| AC4 | BR2 | Given seed 433 and size 1,000, when the loader runs twice on empty databases, then both runs give the same row counts and the same top-10 `email` frequencies | - | loader test |
| AC4b | BR2 | Given seed 433, when the loader runs at 1,000,000 and then grows to 5,000,000, then each table reports exactly that row count in the report | - | run log + report review |
| AC5 | BR3 | Given the activity log list with `take=20`, when the runner measures page 1, then the report shows stored ≈ 1,000,000, returned 20, and processed from EXPLAIN as three values | - | report review |
| AC6 | BR4 | Given `take=20`, when the runner measures the deepest page, then it uses page 500 (500 × 20 = 10,000) and a request for page 501 returns 422 | - | runner + existing window test |
| AC7 | BR5 | Given 20 parallel postings on one FG item, when the run ends, then the final balance equals the sum of the posted quantities and the error count is in the report | - | runner integrity check |
| AC8 | BR6 | Given a finished run, when the report is written, then every field of BR6 has a value or `n/a` with a reason | - | report review |
| AC9 | BR7 | Given phase 1, when the report is written, then every status cell says `baseline` and no cell says `pass` or `fail` | - | report review |
| AC15 | BR8 | Given the `description` search plan shows `Seq Scan` on `logging_activities` at 1,000,000 rows, when the report is written, then it lists that flow as a candidate; no issue exists until the user approves it | - | report review |
| AC16 | BR13 | Given a local run, when the report is written, then its header shows `local-vps-profile`, the `shared_buffers`, `work_mem`, and `max_parallel_workers` values, and the optimistic label | - | report review |
| AC6b | BR4 | Given 2,000 finish goods and `take=20`, when the runner measures the FG stock list deepest page, then it uses page 100 and the response has rows with stock values | - | runner test |
| AC7b | BR5 | Given 20 parallel postings, when each sends its own UUID key, then 20 new movement rows exist; only the replay flow reuses a key | - | runner test |
| AC12b | BR10 | Given a write EXPLAIN that throws, when the explainer returns, then the transaction rolled back and the client is released | - | explain test |
| AC10 | BR9 | Given a finished run, when the report is read, then it has one section for each of the four flows at both sizes | - | report review |
| AC11 | BR10 | Given the activity log flow, when the runner measures it, then the request goes through `GET /api/app/activity-logs` (`app.ts:147`, `app.routes.ts:27`) with a token and returns 200; the plan section comes from a separate EXPLAIN | - | runner log + report review |
| AC12 | BR10 | Given the EXPLAIN of a stock write, when it runs, then `stock_movements` has the same row count before and after (rollback) | - | runner integrity check |
| AC13 | BR11 | Given one flow, when the runner finishes, then the report shows concurrency 1, 10, and 25, each with 200 measured requests | - | report review |
| AC14 | BR12 | Given `bun run --cwd apps/api test` and the CI workflows, when they run, then no benchmark file starts | - | grep check in Verification |

QA scope: `QA report: n/a — solo run, no endpoint, screen, or form change; the harness is dev tooling`.

### Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Wrong target | A developer runs the harness with the development `.env` | Exit before any write; no row in `flamboyan` | BR1 | harness guard test | planned |
| AB2 | Production URL | `DATABASE_URL` points to a remote host without `_test` | Exit before any write | BR1 | harness guard test | planned |
| AB4 | Wrong cluster restart | `BENCH_PGDATA` points to the development cluster while the URL passes the guard | Stop before `pg_ctl restart`; no restart | BR1 | harness guard test | planned |
| AB3 | Lost stock in the race | Parallel postings on one item | Balance = sum of postings; no negative balance; no lost update | BR5, D12–D14 | runner integrity check | planned |

### Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | #433; Problem and impact |
| C2 | Actors, permissions, scope | N/A | Dev tooling; no endpoint or permission change. HTTP runs use a fixture token |
| C3 | Scope and non-goals | Clear | Q4; Non-goals |
| C4 | Rules and examples | Clear | BR1–BR13, AC1–AC16 |
| C5 | Data, lifecycle, delete strategy | Clear | Q1, Q7; ASSUMPTION A2 (the user creates and drops the databases) |
| C6 | States and transitions | N/A | No status in the harness |
| C7 | UX flow and list mode | N/A | No screen |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB3 |
| C9 | Integrations and background work | Clear | No queue in the measured flows (`activity-logger.ts:41-70`) |
| C10 | Non-functional, privacy, compliance | Clear | Q2 (baseline), Q3, Q6; fixtures hold synthetic data only (ASSUMPTION A3) |
| C11 | Impact on modules and the contract | Clear | No contract change; read-only use of module services |
| C12 | Terminology | Clear | Stock movement, activity log, list window (ADR 0013) |
| C13 | Completion signal | Clear | Q5; AC1–AC14 |

### Clarifications

### Session 2026-11-25

- Q1 Fixture size → 1,000,000 rows, then 5,000,000 rows, to show the cost curve.
- Q2 Thresholds → baseline first. Phase 1 states no pass or fail; thresholds are agreed after the baseline.
- Q3 Measurement layer → HTTP through `app.request` plus separate `EXPLAIN (ANALYZE, BUFFERS)`.
- Q4 Flows → activity log list, search, and count; parallel stock write; FG stock list and summary; idempotency replay lookup.
- Q5 Location → manual script in `apps/api/scripts/benchmark/`; report and raw JSON in `docs/benchmarks/`.
- Q6 Concurrency → 1, 10, 25; 20 warm-up and 200 measured requests per level.
- Q7 `fg_stocks` size → the same 1,000,000 and 5,000,000 steps.
- Q8 Target hardware → the production VPS has 2 vCPU, 8 GB RAM, 80 GB SSD (user, 2026-11-25). Run locally on a separate PostgreSQL instance (own data directory and port) with a VPS profile: memory settings sized for 8 GB and at most 2 parallel workers. The harness needs only Bun and a `_test` database URL, so the user can repeat it on a staging VPS with the same spec. Never on production (BR1).
- A1 (replaced by Q8): the local run cannot cap CPU cores (no container tool on this machine). The report marks local numbers as optimistic against the VPS and records both profiles.
- D1 (design) PostgreSQL on the VPS → shares the 8 GB VPS with the API, the worker, and Redis. Profile: `shared_buffers` 1GB, `effective_cache_size` 4GB, `work_mem` 8MB, 2 parallel workers (ADR 0014 §3).
- ASSUMPTION A2: the user creates the benchmark databases with `createdb` and drops them after the run. Workers cannot run `createdb`.
- ASSUMPTION A3: fixtures hold synthetic emails and descriptions only; no copy of real data.
- ASSUMPTION A4: Redis uses one free index on the test Redis 6380, checked with `dbsize` = 0 (L105). The measured flows do not need a queue.
- ASSUMPTION A5: seed `433`; skew = Zipf-like weights on item, location, and email, so a few hot keys hold most rows.

### Ready

Ready: 2026-11-25, user (solo). BR8 (candidate rule: `Seq Scan` on a table of 1,000,000 rows or
more, or processed rows above 100 × returned rows) approved with Ready.

SA hand-off (no screens): self-review against the Definition of Ready passed; every BR has an
AC; AB1–AB3 exist; no open question. Next: ARC (design and plan in this file).
