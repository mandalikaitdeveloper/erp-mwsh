# Large-data benchmark harness, phase 2 (#433)

## Design

ADR: `docs/architecture/0020-large-data-benchmark-phase-2.md` (extends ADR 0014: fixtures,
read flows, import flows, outlet storage isolation, threshold status, `http` transport, FG stock
investigation, skills and docs). Approved with the plan in the start bundle (user, 2026-11-28;
DESIGN+PLAN review r2 `APPROVED`).

## Change brief

Extend the manual harness `bun run --cwd apps/api bench:large` (ADR 0014) with the open #433
scope. It adds an `fg_issuances` fixture at the same 1M and 5M steps, the FG detail control,
three issuance report cases, the outlet grid, and two import flows (FG issuance 50,000 entries,
outlet SALES 50,000 rows). The report gets `pass`/`fail` at 1M, c=10 with the thresholds of Q2.
An `http` transport and a CPU profile name the cause of the FG stock c=25 cost. Run r6 writes
`docs/benchmarks/2026-11-28-phase-2/`. The playbook and three skill files point to the harness.

- No Prisma schema change, no `@erp/shared` change, no endpoint, no permission key. So the plan
  has no contract lock and no migration. Inspected models: `FGIssuance`
  (`apps/api/prisma/schema.prisma:2416-2437`), `IssuanceChannel`, `Outlet`, `FinishGood`.
- The harness calls the module routes and one worker processor (`processFGIssuanceImportJob`).
  It changes no file under `apps/api/src/`.
- T12 (load tests): the user asked for these runs in #433 and in Q1–Q3. Target: the local
  VPS-profile `_test` instance (phase 1 guard); auth: a minted fixture token; load: c=1, 10, 25;
  thresholds: Q2.
- Non-goals: Discovery → Problem and impact. No bottleneck fix (Q4).

## Per position

Hand-off order: SA → ARC → BE → ARC (records) → QA. Solo mode: one holder in every position.
FE is `n/a` (no frontend track).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed (`4d7252581`); SA hand-off note in `### Ready` | ARC (Mikael Aditya N) |
| ARC | Mikael Aditya N | T4–T5, T13–T14 | Start bundle approved, `self-review ARC` row, approved plan commit as hand-off SHA. Records: ADR 0020 `Accepted`, playbook, skills, report linked | BE (Mikael Aditya N); after T14: QA |
| BE | Mikael Aditya N | T6–T12 | `be` tasks in the ledger, affected tests and API type check green, security self-review, run r6 report committed | ARC (Mikael Aditya N) for records |
| QA | Mikael Aditya N | T15–T16 | CODE branch review `APPROVED`, no open high or medium finding, sign-off and candidate list in the end stop | User (end stop) |

The full gate (`backend-verify`) runs once on the final commit in `branch-finish` §2.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | this plan → `## Discovery` | `feature-discovery` | – | Ready stop recorded 2026-11-28 (commit `4d7252581`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA` copied from the `### Ready` hand-off note | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in `### Ready`, next ARC. SA stops | T2 |
| T4 | docs | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist; every BR and AC maps to a Verification | T3 |
| T5 | docs | ARC | hand-off | – | none (hand-off) | – | Approved plan commit is the hand-off SHA (no contract lock); next BE. ARC stops until T12 | T4 |
| T6 | be | BE | script, database | `apps/api/scripts/benchmark/fixtures.ts`, `apps/api/src/test/scripts/benchmark-fixtures.test.ts` | `backend-database`, `backend-testing` | D04, D13, C05, G11 | `bun run --cwd apps/api test src/test/scripts/benchmark-fixtures.test.ts` fails first: AC3 (size 1,000: two loads give equal `fg_issuances` counts and equal top-10 `(fg_id, channel_id)` frequencies, no duplicate unique key); 25 bench channels exist, `fg_issuances` uses the first 10; the current month holds no `fg_issuances` row; the latest loaded month holds every bench item; `--reset` and `removeFixtures` clear the new rows. Then `bun run --cwd apps/api typecheck`. See N1 | T5 |
| T7 | be | BE | script | `apps/api/scripts/benchmark/transport.ts` (new), `apps/api/scripts/benchmark/outlet-storage.ts` (new), `apps/api/scripts/benchmark/runner.ts`, `apps/api/scripts/benchmark/index.ts`, `apps/api/src/test/scripts/benchmark-transport.test.ts` (new) | `backend-testing`, `backend-security-review` | T05, S04, C05 | `bun run --cwd apps/api test src/test/scripts/benchmark-transport.test.ts` fails first: AC13 and AB3 (the `http` child listens on 127.0.0.1, `GET /health` 200, the sender reaches it); AB4 (a forced run error stops the child: its pid is gone after `finally`); AC1 and AB1 (with `OUTLET_JSON_STORAGE_DIR` set to a sentinel directory, the outlet storage is a new temp directory, and the sentinel directory is unchanged); AC2 (a non-empty owned directory stops the run before any write); the directory is removed in `finally`; `--cases` keeps only the named flows or cases and rejects an unknown id. Then `bun run --cwd apps/api typecheck`. See N2 | T6 |
| T8 | be | BE | script | `apps/api/scripts/benchmark/flows.ts`, `apps/api/scripts/benchmark/fixtures.ts` (`BENCH_PERMISSIONS`), `apps/api/scripts/benchmark/runner.ts`, `apps/api/src/test/scripts/benchmark-runner.test.ts` | `backend-testing`, `backend-auth` | T07, C05, G06 | `bun run --cwd apps/api test src/test/scripts/benchmark-runner.test.ts` fails first: at size 1,000 with concurrency 2, `fg-detail:hot`, the three `issuance-report` cases, and `outlet-grid:sales` return 2xx (BR3, BR4); AC5 (rekap last page returns rows, the next page beyond the window returns 400); the old four flows still pass. Then `bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | script, jobs | `apps/api/scripts/benchmark/imports.ts` (new), `apps/api/scripts/benchmark/runner.ts`, `apps/api/src/test/scripts/benchmark-imports.test.ts` (new) | `backend-testing`, `import-pipeline`, `backend-jobs` | J01, C05, S10, G06 | `bun run --cwd apps/api test src/test/scripts/benchmark-imports.test.ts` fails first: the full-size FG issuance file builder gives 2,000 rows × 25 channels, every cell ≥ 1, 50,000 entries, and a size under 10 MiB (ADR 0020 §3); AC7 at a small file (the target month holds exactly the file quantities; every other month's row count is unchanged; run 2 updates in place); AC8 (5,001 SKU rows → 413, no queued job); AC9 (a small SALES file: the grid returns every source row, and the revision equals the SHA-256 of the stored file); the queued BullMQ job is removed after the run; timings `preview_ms`, `enqueue_ms`, `worker_ms`, `total_ms` are positive. Then `bun run --cwd apps/api typecheck`. See N3 | T8 |
| T10 | be | BE | script | `apps/api/scripts/benchmark/report.ts`, `apps/api/src/test/scripts/benchmark-report.test.ts` | `backend-testing` | T12, G14 | `bun run --cwd apps/api test src/test/scripts/benchmark-report.test.ts` fails first: AC10 (list p95 280 ms at 1M c=10 `pass`, 320 ms `fail`, the same case at c=25 `info`); AC11 (import total 61 s `fail`); AC12 (outlet grid p95 1,400 ms `pass` as a report); errors above 0 → `fail`; a failed integrity check turns every status of the run into `fail`; a 5M row and an `http` row are `info`; the transport shows in the run facts and every table title; the import table shows each run with insert and update path. Then `bun run --cwd apps/api typecheck` | T9 |
| T11 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; security evidence file `docs/reviews/2026-11-28-large-data-benchmark-phase-2-security.md`; `rg -n -e bench -e benchmark .github/workflows apps/api/scripts/test-parallel.ts` finds no runner start; ledger row `self-review BE` | T10 |
| T12 | be | BE | benchmark run | `docs/benchmarks/2026-11-28-phase-2/2026-11-28-large-data.md`, `docs/benchmarks/2026-11-28-phase-2/raw/` | `backend-database` | T12 | Run r6 on the VPS-profile instance (N4): `--size 1000000 --reset`, then `--size 5000000`; FG stock in both transports; one CPU profile. Report: AC4 (exact `fg_issuances` count per size), AC6 (detail p50 at 1M and 5M within 2×), AC14 (FG stock investigation section with the cause), every threshold row `pass` or `fail`, integrity all `ok` | T11 |
| T13 | docs | ARC | docs, skills | `docs/architecture/0020-large-data-benchmark-phase-2.md` (`Accepted`), `docs/architecture/README.md`, `docs/testing/large-data-benchmark.md`, `docs/testing/README.md`, `.agents/skills/backend-testing/SKILL.md`, `.agents/skills/backend-dev-flow/references/rules/testing.md` (T09 note), `.agents/skills/backend-database/references/performance.md` | `module-documentation`, `lessons-learned` | G14 | AC16: `rg -n large-data-benchmark .agents/skills/backend-testing/SKILL.md .agents/skills/backend-database/references/performance.md` finds the playbook link; `rg -n -e benchmark .agents/skills/backend-dev-flow/references/rules/testing.md` finds the T09 note; links resolve; playbook options match `index.ts` | T12 |
| T14 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA. ARC stops | T13 |
| T15 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: QA report `n/a` reason holds; every AC has a covering test or report check; CODE review `APPROVED` | T14 |
| T16 | qa | QA | hand-off | – | none (hand-off) | – | End stop: sign-off; candidate list shown to the user; one GitHub issue per approved candidate, none for the others (AC15, N5); `branch-finish`. QA stops | T15 |

Notes:
- N1 (fixture SQL): the present loader fills three tables with `INSERT … SELECT … FROM
  generate_series` (`apps/api/scripts/benchmark/fixtures.ts:80-110`). T6 adds `fg_issuances` the
  same way: row number → (month index, channel, item), month-major from the month before the
  current month back, so the latest loaded month is complete. Qty from the seeded hash. The 25
  channels load with the parents. `fg_issuances` joins `FIXTURE_TABLES`, so `--reset` and the
  stored-row count cover it.
- N2 (transport): `createSender` (`runner.ts:199-217`) gets a transport argument. `http` spawns
  `bun src/server.ts` with `HOSTNAME=127.0.0.1`, a free `PORT`, `LOG_LEVEL=error`, and stops it in
  `finally` (SIGTERM, then SIGKILL after 5 s). The outlet storage helper sets
  `process.env.OUTLET_JSON_STORAGE_DIR` before the first outlet request and restores the old
  value in `finally`; in `http` mode the child gets the owned directory in its environment.
- N3 (import flow): the runner calls `processFGIssuanceImportJob`
  (`apps/api/src/modules/application/inventory/issuance/fg/import/queue/issuance-import.worker.ts`)
  with the job data of the execute response and a no-op `updateProgress`, as
  `import.worker.test.ts:44` does, then removes the queued job by id. The import runs at
  concurrency 1, five runs per size (ADR 0020 §3).
- N4 (run order): T12 runs on this branch after T11 and before T13. The session starts the
  existing instance (`pg_ctl -D ~/pg-bench.noindex/data start`), checks Spotlight idle (L299),
  and uses a free Redis index on 6380 checked with `dbsize` = 0. A CODE review fix that touches
  the harness reruns T12 before the next round.
- N6 (T9 deviation, 2026-11-28): the FG issuance import accepts only a closed period
  (`apps/api/src/modules/application/inventory/issuance/internal/issuance-period.shared.ts:8`).
  The import month is therefore the month before the current one, and the `fg_issuances` fixture
  ends two months back. T6 test and ADR 0020 §1 and §3 changed with T9. The outlet upload keeps the
  current month (no closed-period rule in `upload.service.ts`).
- N5 (BR13): the session files a GitHub issue only for each candidate the user approves at the
  end stop. Each issue links the report and #433.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| be | this session (`claude:claude-opus-5-5`), T6–T12 | this worktree / `feature/large-data-benchmark-phase-2` | `apps/api/scripts/benchmark/`, `apps/api/src/test/scripts/benchmark-*.test.ts`, `docs/reviews/2026-11-28-large-data-benchmark-phase-2-security.md`, `docs/benchmarks/2026-11-28-phase-2/` (T12) | `apps/api/src/modules/`, `apps/api/src/lib/`, `apps/api/prisma/`, `packages/`, `apps/web/`, `docs/architecture/`, `.agents/` |
| docs | plan owner (`ARC`; this session), T13 | same branch, after T12 | `docs/architecture/0020-large-data-benchmark-phase-2.md`, `docs/architecture/README.md`, `docs/testing/`, `.agents/skills/backend-testing/SKILL.md`, `.agents/skills/backend-dev-flow/references/rules/testing.md`, `.agents/skills/backend-database/references/performance.md`, the plan | `apps/`, `packages/` |
| qa | `QA` holder, T15–T16 | same branch, after the records commit | the plan's ledger, `docs/reviews/` | `apps/`, `packages/`, `docs/architecture/` |

## Execution Context

- Execution mode: `1` (Full execution; start bundle approved by the user 2026-11-28)
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6-luna`, effort `high` (user, 2026-11-28)
- Main executor (only track `be`, T6–T12): `claude:claude-opus-5-5` (this session; user, 2026-11-28)
- Parallel executors: `fe = none` (no frontend track)
- Code reviewer: `codex:gpt-6-luna`, effort `medium` (user, 2026-11-28)
- Review cap: combined DESIGN+PLAN 2, whole-branch CODE 2 (Standard)
- Finish: push + PR ready + CI check (user, 2026-11-28)
- GitHub tracking: `yes`
- Team mode: `solo`
- Positions: SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=n/a; QA=Mikael Aditya N
- QA report: `n/a — solo run, no endpoint, screen, or form change; the harness is dev tooling`
- Contract SHA: `n/a` (no contract lock)
- Base commit: `fad69605d` (baseline: `bun run check:bun` ok; `bun run --cwd apps/api typecheck` exit 0; the five benchmark test files 107 pass, 0 fail)
- Environment per track: `be` (this worktree): dev `flamboyan_ldb2` (`.env`, Redis 6380 index 13), test `flamboyan_ldb2_test` (`.env.test`, Redis 6380 index 12), both migrated 2026-11-28. T12: the VPS-profile instance `~/pg-bench.noindex` (port 5440), `flamboyan_bench_test`

## GitHub

- Milestone: #44
- Issues: be #515 (parent #433)
- Branch cleanup: ask after merge (`POLICY.md`: `delete_branch_on_merge` is off; `branch-finish` step 6 asks)

## Discovery

### Problem and impact

- **Problem.** Phase 1 (#463, ADR 0014) measured four flows and stated no pass or fail. Issue #433
  still has open scope: the detail, report, and import flows are not measured, and the outlet JSON
  storage is not measured. No threshold exists (#433 AC4). The FG stock list cost at concurrency
  25 has no known cause. The skills do not point to the harness.
- **Who has it.** The developers and the architect who decide indexes, pagination, query shape,
  and capacity of the shared 2 vCPU / 8 GB VPS. Every deployment depends on the result.
- **Outcome.** The same harness measures four more flows at 1,000,000 and 5,000,000 rows. It runs
  the API in a separate process when asked. The report states `pass` or `fail` against agreed
  thresholds. Each bottleneck becomes a separate scoped issue, and #433 closes.
- **Success signal.** Run r6 at both sizes: every AC row of #433 has evidence; every threshold row
  says `pass` or `fail`; integrity checks are all `ok`; the FG stock c=25 cause is named with
  evidence.
- **Non-goals.** No fix of a measured bottleneck on this branch (Q4). No index, pagination, count,
  or query change. No CI job. No production or development target. No frontend. No change to
  `@erp/shared`, to an endpoint, or to a permission key.
- **Affected data.** Benchmark database only: `fg_issuances` (new fixture table),
  `issuance_channels` (bench rows), the existing three fixture tables, and an outlet JSON storage
  directory that the harness owns.

### Codebase findings

- Exists: the phase 1 harness in `apps/api/scripts/benchmark/` (guard, fixtures, flows, runner,
  explain, report; ADR 0014). A flow is a `FlowCase` in `buildCases`
  (`apps/api/scripts/benchmark/flows.ts:56`). The runner sends each case through `app.request`
  in the same Bun process (`runner.ts:199-217`) and records `load_generator`
  (`runner.ts:420`).
- Exists: the guard refuses a database name without `_test` or `bench`, a remote host, the
  development target, and a shared Redis index (`guard.ts`, `docs/testing/large-data-benchmark.md`).
- Measured (phase 1 report r4, `docs/benchmarks/2026-11-25-large-data.md:211-240,423-437`):
  FG stock list page 1 at 1M: p50 6.6 ms at c=1, 64.9 ms at c=10, 168.5 ms at c=25; its SQL is
  about 1 ms per statement (0.9 ms, 7 statements). Latency grows about linearly with concurrency
  while the database time stays small. This points to CPU queueing in the one Bun process
  `[Likely]`.
- Exists: FG issuance import, multi-channel mode. Limits: `IMPORT_MAX_ROWS = 5000`
  (`apps/api/src/modules/application/inventory/issuance/fg/import/import.service.ts:22`; 413 at
  `:54`), `IMPORT_MAX_ENTRIES = 50_000` (`:24`), 10 MB file (`:25`).
  The preview parses in the request; the worker `processFGIssuanceImportJob`
  (`queue/issuance-import.worker.ts`) writes through `applyFGIssuanceImport`
  (`bulk/bulk.upsert.ts:28`): per chunk one `findMany` and one batched `INSERT … ON CONFLICT`. No
  stock posting. The worker runs in a test without a separate process
  (`apps/api/src/test/inventory/issuance/fg/import/import.worker.test.ts:44,104`).
- Exists: other imports (RM, FG master, suppliers, fragrance, recipe) write master or recipe
  tables with 10,000 or 50,000 row caps. None writes a high-cardinality table. Only the FG
  issuance import writes `fg_issuances`.
- Exists: `fg_issuances` unique `(fg_id, channel_id, year, month)`, indexes `(year, month)`,
  `(fg_id, year, month)`, `(channel_id)` (`apps/api/prisma/schema.prisma:2416-2437`).
- Measured (development database `flamboyan`, 2026-11-28, read-only): `issuance_channels` 9,
  `fg_issuances` 10,376 rows over 10 months for 251 of 374 finish goods, `outlets` 33. One real
  SALES period file is 491,241 bytes; one BARDAT file is 121,052 bytes. Production volume is not known.
- Exists: report reads over `fg_issuances`: sales analytics list and summary
  (`apps/api/src/modules/application/forecast/sales-analytics/sales-analytics.service.ts:211-264`,
  `GROUP BY` per item and month inside a period window, `forecast:read`) and the FG issuance rekap
  (`apps/api/src/modules/application/inventory/issuance/fg/issuance.route.ts:64`, `GROUP BY fg.id`,
  `LIMIT/OFFSET`).
- Exists: outlet JSON storage, one file per kind and period
  (`apps/api/src/lib/outlet-json-storage.ts:28-31`), at most 50,000 rows
  (`packages/shared/src/outlet/upload/upload.schema.ts:11`) and 64 MiB
  (`outlet-json-storage.ts:35`). `GET /grid` reads the whole file, runs `JSON.parse`, validates
  every row with Zod, and checks duplicate keys on every request
  (`apps/api/src/modules/application/outlet/view/view.service.ts:9-27`, `outlet-json-storage.ts:39-52`).
  Upload: `POST /preview` (10 MB body), `GET /preview/:upload_id`, `POST /execute`
  (`apps/api/src/modules/application/outlet/upload/upload.route.ts:33-56`). The storage root must
  be absolute and outside the app directories (`outlet-json-storage.ts:14-25`).
- Not found: a detail endpoint whose cost grows with a large table. `GET /inventory/fg/:slug`
  loads only master relations (`apps/api/src/modules/application/inventory/fg/fg.service.ts:51-57,242-249`).
- Exists: the rate limiter skips every request under `NODE_ENV=test` (L190), so the outlet grid
  limiter does not affect the run.
- Practice: no public standard gives a pass or fail latency for one million rows (#433 research,
  2026-11-25). Thresholds come from the user (Q2).
- Practice: run the load generator apart from the system under test, so that the generator does
  not compete for the same CPU `[Guessing]` (general load-test practice; no source read in this
  session). Q3 records the user choice.

### Weak points

1. One million `fg_issuances` rows is far above today's volume. With 2,000 items and 10 channels,
   1M rows is 50 months and 5M rows is 250 months. The numbers show the cost curve, not an
   expected size (same reading as ADR 0014 for the activity log).
2. The import cap is 50,000 entries. With 2,000 fixture items, one multi-channel file needs 25
   channel columns to reach the cap. Today's data has 9 channels, so the file is a ceiling case.
3. The detail flow has no size-dependent endpoint. It is a control case only (Q1).
4. The outlet JSON grid is bounded by the 50,000-row cap, not by a table size. Its cost is per
   file, so "1M rows" does not apply. The report says so.
5. Thresholds are a proposal from one baseline, labeled `[Guessing]` when asked. They hold for
   `local-vps-profile` only; the VPS is slower (BR13 of phase 1).
6. The HTTP transport adds network and serialization cost that `app.request` skips. The two modes
   are compared, never mixed in one table.

### Business rules

| ID | Rule | Source | Applies to | Status |
| --- | --- | --- | --- | --- |
| BR1 | Every phase 1 guard rule stays (phase 1 BR1, AB1–AB4). The harness also refuses to start the outlet flows unless it uses its own new, empty storage directory under the OS temp directory; it never reads or writes the `OUTLET_JSON_STORAGE_DIR` of the environment | #433 AC1; Q1 | harness start | planned |
| BR2 | The fixture loader writes deterministic, skewed `fg_issuances` rows from seed 433 at the same size steps (1,000,000, then 5,000,000), unique on `(fg_id, channel_id, year, month)`, over bench channels | #433 scope 1; Q1 | fixture loader | planned |
| BR3 | The report flow measures the sales analytics list (page 1), the sales analytics summary, and the FG issuance rekap (page 1 and the last page inside the list window). The sales analytics cases use a 12-month window; the rekap uses one month (`QueryFGIssuanceRekapSchema` takes `year` and `month`). Concurrency 1, 10, 25 | Q1 | runner | planned |
| BR4 | The detail control flow measures `GET /api/app/inventory/fg/:slug` of the hot item at concurrency 1, 10, 25 | Q1 | runner | planned |
| BR5 | The import flow sends one FG issuance multi-channel file of 50,000 entries (2,000 SKU rows × 25 channel columns) through preview, execute, and the worker processor in-process, for one target month, five times per size. It records preview ms, worker ms, total ms, peak RSS, lock waits, and rows written | Q1; `import.service.ts:24` | runner | planned |
| BR6 | After each import, the target month in `fg_issuances` holds exactly the file quantities, and no other month changed | #433 AC; S10 | runner integrity check | planned |
| BR7 | The outlet JSON flow uploads one SALES period file of 50,000 rows through preview and execute (five times), then measures `GET /grid` for that period at concurrency 1, 10, 25 | Q1; `upload.schema.ts:11` | runner | planned |
| BR8 | The grid response of BR7 returns 50,000 source rows and the revision equals the SHA-256 of the stored file | `outlet-json-storage.ts:39-52` | runner integrity check | planned |
| BR9 | The report marks each row at `local-vps-profile`, 1,000,000 rows, concurrency 10 as `pass` or `fail`: list and detail p95 ≤ 300 ms; report p95 ≤ 1,500 ms; stock write and replay p95 ≤ 150 ms; import total ≤ 60 s per file; error rate 0%; integrity 100%. Every other row says `info` | Q2; #433 AC4 | report | planned |
| BR10 | The outlet grid counts as a report for BR9, and the outlet upload counts as an import | Q2 | report | planned |
| BR11 | The runner has a transport option: `in-process` (default, phase 1 behavior) or `http`. In `http` mode the API runs in a child process bound to 127.0.0.1 on a free port, and the runner sends `fetch` requests. The report names the transport of every table | Q3 | runner | planned |
| BR12 | The FG stock investigation runs the FG stock flow in both transports at concurrency 1, 10, 25, and records one CPU profile of one FG stock list request. The report names the cause with this evidence | Q3 | runner + report | planned |
| BR13 | A bottleneck candidate (phase 1 BR8, revised) becomes one GitHub issue per candidate that the user approves. This branch fixes no bottleneck | Q4 | report + orchestrator | planned |
| BR14 | `docs/testing/large-data-benchmark.md`, `backend-testing`, `backend-database/references/performance.md`, and the T09 row point to the harness and say how to read the report | #433 "Skills and docs to update" | docs + skills | planned |

### Acceptance criteria

| ID | Rule | Example (Given / When / Then) | Negative | Verification |
| --- | --- | --- | --- | --- |
| AC1 | BR1 | Given `OUTLET_JSON_STORAGE_DIR=/srv/outlet` in the environment, when the harness starts the outlet flow, then it uses a new directory under the OS temp directory, and `/srv/outlet` is never opened | - | guard or runner test |
| AC2 | BR1 | Given the harness storage directory is not empty at the start, when the outlet flow starts, then the run stops before any write | yes | guard or runner test |
| AC3 | BR2 | Given seed 433 and size 1,000, when the loader runs twice on empty databases, then both give the same `fg_issuances` row count and the same top-10 `(fg_id, channel_id)` frequencies, with no duplicate unique key | - | loader test |
| AC4 | BR2 | Given the 1,000,000 step, when the loader grows to 5,000,000, then `fg_issuances` holds exactly 5,000,000 rows | - | run log + report review |
| AC5 | BR3 | Given the 1M fixture, when the runner measures the FG issuance rekap last page inside the window, then the request returns 200 with rows, and the next page beyond the window returns 400 (`issuance.route.ts:66`, `withListWindow`) | yes | runner test at small size |
| AC6 | BR4 | Given the hot item slug, when the detail flow runs, then each request returns 200, and the report shows p50 at 1M and 5M within the 2× noise rule | - | report review |
| AC7 | BR5, BR6 | Given a file of 2,000 SKU rows × 25 channels, every cell a known quantity of at least 1, when the import runs, then the target month holds 50,000 rows whose quantities equal the file, and the row count of every other month is unchanged | yes | runner integrity check |
| AC8 | BR5 | Given an import of 5,001 SKU rows, when the preview runs, then it returns 413 with the import row limit (`import.service.ts:54`), and no job starts | yes | runner test at small size |
| AC9 | BR7, BR8 | Given a 50,000-row SALES file for 2026-01, when the upload executes and the grid is read, then the grid holds 50,000 source rows and its revision equals the SHA-256 of the stored file | - | runner integrity check |
| AC10 | BR9 | Given a list row at 1M, c=10 with p95 280 ms and 0 errors, when the report is written, then its status is `pass`; with p95 320 ms it is `fail`; the same case at c=25 is `info` | yes | `benchmark-report.test.ts` |
| AC11 | BR9 | Given an import with total 61 s, when the report is written, then its status is `fail` | yes | `benchmark-report.test.ts` |
| AC12 | BR10 | Given the outlet grid row at 1M, c=10 with p95 1,400 ms, when the report is written, then its status is `pass` under the report threshold | - | `benchmark-report.test.ts` |
| AC13 | BR11 | Given `--transport http`, when the runner starts, then the API child listens on 127.0.0.1 only, the report shows `http` as the transport, and the child stops in `finally`, also after a failed run | yes | runner test |
| AC14 | BR12 | Given run r6, when the report is written, then the FG stock section has both transports at c=1, 10, 25 and a cause statement with the CPU profile summary | - | report review |
| AC15 | BR13 | Given a candidate in the report, when the user does not approve it, then no issue exists for it | yes | end stop |
| AC16 | BR14 | Given the merged branch, when an agent loads `backend-testing`, then it finds the playbook link and the T09 note | - | grep check |

### Abuse cases

| ID | Abuse | Attempt | Expected | Rule | Verification | Status |
| --- | --- | --- | --- | --- | --- | --- |
| AB1 | Real outlet files overwritten | The developer's `.env` sets `OUTLET_JSON_STORAGE_DIR` to the real storage | The harness ignores it and writes only to its own temp directory | BR1 | AC1 | planned |
| AB2 | Import into a shared queue | The test Redis index holds another app's keys | The guard stops before any write (phase 1 guard, Redis index check) | BR1 | phase 1 guard test | planned |
| AB3 | Benchmark API reachable from the network | `http` mode binds to every interface | The child binds 127.0.0.1 only | BR11 | AC13 | planned |
| AB4 | Orphan API process | The run fails while the child runs | The child stops in `finally` | BR11 | AC13 | planned |

### Coverage

| # | Category | Status | Source |
| --- | --- | --- | --- |
| C1 | Problem and outcome | Clear | #433; Problem and impact |
| C2 | Actors, permissions, scope | N/A | Dev tooling; no endpoint or permission change. Requests use a minted fixture token with the read and write keys of the measured flows |
| C3 | Scope and non-goals | Clear | Q1, Q4; Non-goals |
| C4 | Rules and examples | Clear | BR1–BR14, AC1–AC16 |
| C5 | Data, lifecycle, delete strategy | Clear | Benchmark database and a temp directory only; phase 1 ASSUMPTION A2 (the user creates and drops the databases) |
| C6 | States and transitions | N/A | No status in the harness |
| C7 | UX flow and list mode | N/A | No screen |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB4; AC2, AC5, AC8, AC13 |
| C9 | Integrations and background work | Clear | Import worker processor runs in-process (`import.worker.test.ts:44`); Redis isolation by the phase 1 guard |
| C10 | Non-functional, privacy, compliance | Clear | Q2 thresholds; synthetic data only (phase 1 ASSUMPTION A3) |
| C11 | Impact on modules and the contract | Clear | No contract change; the harness calls module routes and the import worker processor |
| C12 | Terminology | Clear | Issuance, issuance channel, rekap, outlet sales (`docs/product-context.md`) |
| C13 | Completion signal | Clear | AC1–AC16; #433 AC rows closed with evidence |

### Clarifications

### Session 2026-11-28

- Q0 Delivery → the user asked for a direct push to `main`. Refused: `POLICY.md` → Contribution forbids it. The work goes through a PR into `main` on `feature/large-data-benchmark-phase-2`.
- Q1 New flows → all four: report over `fg_issuances`, FG issuance import of 50,000 entries, outlet JSON of 50,000 rows (upload and grid), FG detail as a control.
- Q2 Thresholds → the proposal: at `local-vps-profile`, 1M rows, c=10: list and detail p95 ≤ 300 ms; report p95 ≤ 1,500 ms; stock write p95 ≤ 150 ms; import ≤ 60 s per file; error 0%; integrity 100%. c=25 and 5M are information only.
- Q3 FG stock c=25 investigation → an `http` transport with the API in a child process, compared with `in-process`, plus one CPU profile.
- Q4 Bottlenecks → measure only on this branch; one scoped issue per candidate that the user approves.
- ASSUMPTION A1: bench channels are 25 `issuance_channels` rows named `BENCH-CH-01` … `BENCH-CH-25`; the `fg_issuances` fixture uses the first 10, and the import file uses all 25.
- ASSUMPTION A2: the outlet SALES file uses the existing 170 bench locations as outlets and the 2,000 bench items as products, with unique `(outlet_code, product_code, date)` inside one month.
- ASSUMPTION A3: the run uses the existing benchmark instance (`~/pg-bench.noindex`, port 5440) and a free test Redis index checked with `dbsize` = 0.

### Ready

Ready: 2026-11-28, user (solo).

SA hand-off (no screens): self-review against the Definition of Ready passed; every BR has an
AC; AB1–AB4 exist; no open question; three ASSUMPTION rows. Next: ARC (design as an ADR 0014
amendment, and the plan in this file).

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | T2 | claude:claude-opus-5-5 | `4d7252581` | Definition of Ready checklist | 0 | Every BR has an AC; AB1–AB4; no open question; A1–A3 (`### Ready`) |
| self-review ARC | T4 | claude:claude-opus-5-5 | `508bb24cc` → plan commit | `feature-plan` checklist | 0 | BR1–BR14 and AC1–AC16, AB1–AB4 map to T6–T13, T16 Verifications; one track, no shared file; no contract lock; QA `n/a` reason recorded; roster copied; mode and executor `PENDING` |
| review DESIGN+PLAN r1 | – | codex:gpt-6-luna (high, Orca) | `e7dcb65ca` | `.agents/prompt-review.md` stage DESIGN+PLAN | 0 | REVISE, F1 medium (import file cells and 10 MiB limit) → fixed `b44d12506`; `docs/reviews/2026-11-28-large-data-benchmark-phase-2-plan-r1.md` |
| review DESIGN+PLAN r2 | – | codex:gpt-6-luna (high, Orca) | `295a10013` | delta review | 0 | APPROVED, 0 findings; `docs/reviews/2026-11-28-large-data-benchmark-phase-2-plan-r2.md` |
| T6 | T6 | claude:claude-opus-5-5 | `fad69605d` → T6 commit | `bun run --cwd apps/api test src/test/scripts/benchmark-fixtures.test.ts`; `bun run --cwd apps/api typecheck` | 0 | RED: 5 fail (no `fg_issuances` fixture). GREEN: 20 pass; typecheck 0 errors. `FixtureCounts` gained `fg_issuances`, so the `stored` literals in `benchmark-runner.test.ts:241` and `benchmark-report.test.ts:49` changed too (47 pass). One wrong test (default 2,000 items reach only channel 1 at 1,000 rows) fixed with `finishGoods: 40`; no lesson (a test-data slip, caught by RED/GREEN) |
| T7 | T7 | claude:claude-opus-5-5 | `10674a50c` → T7 commit | `bun run --cwd apps/api test src/test/scripts/benchmark-transport.test.ts src/test/scripts/benchmark-runner.test.ts src/test/scripts/benchmark-report.test.ts`; `bun run --cwd apps/api typecheck` | 0 | RED: module `transport.js` not found. GREEN: 56 pass (transport 9: AC1, AC2, AC13, AB1, AB3, AB4, `--cases`); typecheck 0 errors. Self-found gap fixed before commit: the EXPLAIN pass ran after the storage restore, so a later outlet case would read the environment's directory; the owned storage now wraps run, EXPLAIN, and report. The integrity run takes the hot item from the unfiltered cases. `RunResult.transport` added (report test literal). No lesson (caught in the same task) |
| T8 | T8 | claude:claude-opus-5-5 | `17c7b0ed1` → T8 commit | `bun run --cwd apps/api test src/test/scripts/`; `bun run --cwd apps/api typecheck` | 0 | RED: 6 fail (no new flows, no AC5 check, no storage guard). GREEN: 141 pass across the benchmark test files; typecheck 0 errors. New cases `fg-detail:hot`, four `issuance-report` cases, `outlet-grid:sales`; AC5 check (rekap page 501 → 400); BR1 storage guard `requireOwnedOutletStorage` before any outlet request; `BENCH_PERMISSIONS` gained the phase 2 keys. Outside the task files (needed by the `FlowId` and fixture-table change): `report.ts` titles, order, tables (T10 file), `index.ts` and `benchmark-explain.test.ts` call `caseContext`, `outlet-storage.ts` owned set (T7 file). No lesson |
| T9 | T9 | claude:claude-opus-5-5 | `f92ab2d28` → T9 commit | `bun run --cwd apps/api test src/test/scripts/`; `bun run --cwd apps/api typecheck` | 0 | RED: module `imports.js` not found. GREEN: 149 pass (imports 7: full-size builders 2,000 × 25 = 50,000 cells ≥ 1 under 10 MiB, outlet 50,000 unique rows under 10 MiB; AC7 insert then update path, other months unchanged, queue empty; AC8 5,001 rows → 413, no job; AC9 stored file rows and SHA-256 = execute and grid revisions; BR1 refusal); typecheck 0 errors. Deviation N6: the import refuses an open period (`PERIOD_NOT_CLOSED`), so the import month is the month before the current one and the fixture ends two months back (T6 test, ADR 0020 §1, §3 amended). AC9 reads the stored file for the row count, because the grid `total` counts products. Two assertion fixes (wrong relative import path; BullMQ adds a `paused` count). No new lesson: L046 covers reading the validators before a doc drives an ERP action |
| T10 | T10 | claude:claude-opus-5-5 | `eb95798b5` → T10 commit | `bun run --cwd apps/api test src/test/scripts/`; `bun run --cwd apps/api typecheck` | 0 | RED: `levelStatus` and `importStatus` not exported. GREEN: 158 pass (report 33: AC10 280/320/c=25, class limits, AC12 outlet grid 1,400 ms pass, errors fail, 5M/http/staging info, failed check fails the run, AC11 61 s fail, thresholds section, transport row and headings, import rows with insert/update path, http run under its own heading); typecheck 0 errors. The phase 1 test "every status cell says baseline" (old BR7) is replaced by the BR9 rule. Raw files carry a `-http` suffix, so an http run never overwrites the in-process run of the same size. No lesson |
| T11 security | T11 | claude:claude-opus-5-5 | `23ebbdd27` → evidence commit | `backend-security-review` checklist; `bun run check:security -- --base 78446c4c7 --head HEAD`; `rg -n -e bench -e benchmark .github/workflows apps/api/scripts/test-parallel.ts` | 0 | No finding; OWASP block filled; scan PASS (20 files, 0 security scopes); rg no match (AC14). Evidence `docs/reviews/2026-11-28-large-data-benchmark-phase-2-security.md` |
| self-review BE | T11 | claude:claude-opus-5-5 | evidence commit | affected tests + API typecheck | 0 | 158 pass, 0 fail; typecheck 0 errors; T6–T10 in the ledger |
| T12 run r6 | T12 | claude:claude-opus-5-5 | T11 evidence → T12 commit | `/tmp/ldb-phase-2/run-r6.sh`: `bench:large -- --size 1000000 --reset` (BENCH_PGDATA), `--size 1000000 --transport http --cases fg-stock-read`, `bun --cpu-prof-md … --cases fg-stock:list-page-1 --levels 25 --no-explain --out /tmp/…`, `--size 5000000` (BENCH_PGDATA); instance `~/pg-bench.noindex` port 5440, Redis 6380 index 7; Spotlight idle | 0 | 13 min in total. AC4: `fg_issuances` exactly 1,000,000 and 5,000,000. Every threshold row `pass` at 1M c=10 in-process; every integrity check `ok` (imports 5/5 per size, uploads 5/5, AC5, AC6, AC7, AB3). AC6: detail p50 1.6 ms at both sizes. AC14: hand-written FG stock investigation (http = in-process latency; CPU profile → about 6,800 `fg_stocks` rows decoded, mapped, and pivoted per page). Render fix found in the report: the http run repeated the heading `Candidates at 1,000,000 rows` and the checks `Size`; both now name the transport (`report.ts`, test first: 1 fail → 33 pass); report re-rendered from the raw files without a new measurement (`/tmp/ldb-phase-2/tools/rerender.ts`). No lesson (caught by reading the first real report) |
| T13 | T13 | claude:claude-opus-5-5 | `fa351d665` → T13 commit | AC16: `rg -n large-data-benchmark .agents/skills/backend-testing/SKILL.md .agents/skills/backend-database/references/performance.md`; `rg -n -e benchmark .agents/skills/backend-dev-flow/references/rules/testing.md`; option list of `index.ts` against the playbook; link check; sentence-length pass | 0 | Both greps hit (SKILL.md:174, performance.md:20, testing.md:148); every `index.ts` option is in the playbook; links resolve; one sentence over 25 words split. ADR 0020 `Accepted`; README rows updated; playbook: flow table, `--transport`, `--cases`, owned outlet storage, import month, investigation recipe, threshold table, latest report link. No build or test (docs and skills only) |
| hand-off ARC → QA | T14 | claude:claude-opus-5-5 | T13 commit | – | – | Records commit; next QA (solo: same holder) |
| review CODE r1 | – | codex:gpt-6-luna (medium; Orca ×6 unread, then cli) | `7b9ec5762` | `.agents/prompt-review.md` stage CODE, 4 slices on saved diffs | 0 | Orca attempts unread (L333). cli: A1 REVISE F1 medium (outlet check without content compare), A2 REVISE F1 medium (`--cases outlet-grid` without upload), B1 APPROVED F1 low (AC3 frequency), B2 APPROVED. All three accepted; `docs/reviews/2026-11-28-large-data-benchmark-phase-2-code-branch-r1.md` |
| fix CODE r1 | – | claude:claude-opus-5-5 | `203398896` → fix commit | `bun run --cwd apps/api test src/test/scripts/`; `bun run --cwd apps/api typecheck`; `lessons.ts check` | 0 | RED: imports file fails (export missing), `selectImports` returns `[]`. GREEN: 162 pass; typecheck 0 errors; lessons ok. L333 + guard line in `orchestrator/references/transports.md`. T12 reruns (N4) |
| T12 run r7 | T12 | claude:claude-opus-5-5 | `ac401ad63` → r7 commit | `/tmp/ldb-phase-2/run-r6.sh` again (N4: the r1 fix changed a harness check) | 0 | 14 min. 44 `pass` rows, 0 `fail`, 0 `not ok` checks; every AC9 check reports `mismatches 0`. FG stock investigation and notes rewritten with r7 numbers (http = in-process latency; CPU profile again pg decoding, Prisma `Date` mapping, `stringify`). ADR 0020 and the playbook name run r7 |
| review CODE r2 | – | codex:gpt-6-luna (medium, cli) | `0f8d618e1` | delta review | 0 | APPROVED, 0 findings; `docs/reviews/2026-11-28-large-data-benchmark-phase-2-code-branch-r2.md` |
| verify | – | claude:claude-opus-5-5 | `2761b4f48` | `backend-verify.ts --skip web` (web: no contract change); L065 `ARCH_ONLY=1 bun --no-env-file test src/test/arch/` with an empty environment; L257 `bunx turbo run typecheck --filter=@erp/web`; `check-commit-msg`, `check:plan-gate`, `check:golden`, `lessons.ts check` | 0 | bun, prisma, migrate, conventions (0 error, 0 warn), arch 74 pass, typecheck, shared 2,008 pass, test 8,304 pass, parity 0 error, security PASS (34 files, 0 security scopes); arch without env 74 pass; web typecheck ok; 20 subjects ok (one 74-char warning); plan-gate ok; golden ok; lessons ok. `test:migration` not run: no migration changed |
| self-review QA | T15 | claude:claude-opus-5-5 | `2761b4f48` | QA checklist (`docs/qa/README.md`) | 0 | QA report `n/a` reason holds (dev tooling, no endpoint, screen, or form). AC1–AC16 and AB1–AB4 each have a test or a report check (T6–T13 rows). CODE review r2 `APPROVED` at `0f8d618e1`; later commits only add review records and ledger rows. Lessons: L333 (Orca reviewer transport) |
| end stop | T16 | user (solo) | `5057b870e` | `branch-finish` §5 | 0 | Black box sign-off `ya` (2026-11-28). PR #516 (ready, base `main`). All four candidates approved as issues: #517 FG stock list CPU, #518 outlet grid snapshot cache, #519 sales analytics window, #520 activity log search at 5M. Review worktree removal approved |
| back-merge | – | claude:claude-opus-5-5 | `origin/staging` 200238de2 → `dd5b32029` | `git merge --no-ff origin/main` on `chore/back-merge-large-data-benchmark` (flow §2.0.1 step 3) | 0 | Conflict only in `docs/lessons/README.md` (both rows kept). Lesson L333 of this plan collided with `staging` L333 (parallel review slices) and became L343 (file, index row, `orchestrator/references/transports.md` guard line); the earlier ledger rows keep the old id as history (L118, L280) |
| back-merge lessons | – | claude:claude-opus-5-5 | `dd5b32029` → renumber commit | `lessons.ts check` | 1 then 0 | `origin/staging` already failed the check: two L331 rows after the back-merge #511 (staging L331 presentation-task-visual-check of 2026-11-18; main L331 check-bun-before-baseline, renumbered on main by `e60b43b6f`). The later one (main's) became L344 (file and index row); history rows keep the old id. User asked to fix it on this branch (2026-11-28) |
