# API test suite speed

Job type: chore (test infrastructure). Branch: `chore/api-test-speed` (user, 2026-11-24; the discovery was written on `feature/wo-recommendation-signature` and merged to `main`). Tier: Standard (guard change of a destructive test target, new production configuration value, agent docs). Design: ADR `docs/architecture/0011-parallel-api-tests.md`.

## Discovery

### Problem and impact

- Problem: the full `apps/api` suite takes about 6 minutes on one machine. Every fix round of an agent run waits for it once or more.
- Who: every builder and reviewer that runs `bun run --cwd apps/api test` (agents and the user), and CI when it runs.
- Outcome: a shorter wall time for the full suite with the same coverage, and no new flaky test.
- Success signal: the shortest full-suite wall time that the measured worker count gives on this machine, with AC1 green (user: "secepat mungkin"). Baseline: 381 s serial (2026-11-24).
- Non-goals: no test removed, skipped, or weakened; no change of the test framework (bun test stays); no change to production durability settings.
- Affected parts: `apps/api/package.json` scripts, `apps/api/src/test/preload.ts`, `src/test/setup.ts`, `src/test/test-environment.ts`, `apps/api/scripts/prisma-test-target.sh`, `src/config/prisma.ts` (pool size), a few slow test files and the lock timeouts they wait for, `docs/testing/`, `docs/conventions/testing-policy.md`.

### Codebase findings

- Command: `test` = `NODE_ENV=test bun test --serial --timeout 60000 --path-ignore-patterns '**/migration/**'` (`apps/api/package.json:27`).
- Isolation: the preload runs `resetDatabase()` and `flushRedis()` in `beforeAll` and `afterAll` of every file (`src/test/preload.ts:17-28`). All files share one database and one `REDIS_DB` from `.env.test`.
- Reset cost: `resetDatabase()` runs 97 delete statements (`src/test/setup.ts`). Measured on an empty database, reset plus flush: 48, 29, 27, 26, 24 ms (5 runs, 2026-11-24). Two resets per file × 515 files ≈ 28 s.
- Timing run 2026-11-24 (JUnit reporter, merged branch `dfc0fba0b`, serial): 7755 pass, 0 fail, wall 381 s. Sum of file times 267 s; the other ≈ 114 s is outside the tests (preload, reset, module load).
- 478 of 515 files take less than 1 s each (65 s together). The time is in a few files:

  | Time | Test | Cause |
  |---|---|---|
  | 38.8 s | `forecast/discontinue/material-report.service.test.ts` S18 50,000 rows | Stale planner statistics after the 50,000-row seed (`n_live_tup` 1); the same test takes 8 s alone (be security evidence, 2026-11-24) |
  | 31.1 s | `purchase/po/po-draft-idempotency.service.test.ts` S22 lock timeout | Waits the real 30 s lock transaction timeout: "The Prisma client is a Proxy, so spyOn cannot shorten the 30 s lock timeout; the test waits it out" (line 99) |
  | 32.7 s | `forecast/settings/forecast-growth.seed.test.ts` (2 tests: 21.7 s, 11.0 s) | Not profiled yet |
  | 10.1 s | `purchase/tracking/tracking.arrival-files.test.ts` bounded lock wait | Waits a real bounded lock wait |
  | 8.9 s, 5.0 s, 3.2–3.8 s | reports and sales analytics 50,000-row cap tests | 50,000-row seeds |

  The top 5 files take 46 % of the test time; the top 20 take 68 %.
- Load-sensitive failure (2026-11-24, branch finish): `integration/forecast-group.service.test.ts` "member caps" (25 groups × 500) failed twice with `57014` statement timeout in one full run (15-minute load average 7.42 after the web gates). The service sets `SET LOCAL statement_timeout = '5s'` (`forecast-group.service.ts:88`). The file passes alone (18 pass, 7.4 s) and in a full rerun (7756 pass). Parallel workers must not make it worse (AC1).
- Runner: Bun 1.3.14 (pinned) has `--parallel=<N>` (test files in N worker processes, implies `--isolate`), `--shard=<i/n>`, `--concurrent`, and `--max-concurrency` (`bun test --help`).
- Machine: 10 CPU cores. Local Postgres 18.4: `max_connections` 100; `fsync`, `synchronous_commit`, `full_page_writes` on. Development, QA, and test databases share this server.
- Connections: each test process opens a `pg` pool (default max 10) and an advisory-lock pool (max 5) (`src/config/prisma.ts:6-8`). Four workers need up to about 60 connections.
- Guards: `scripts/prisma-test-target.sh` accepts only a database named `flamboyan_test` (L091); `test-environment.ts` accepts a name that matches `/_test(?:$|_)/`.
- Redis: on 2026-11-24, indexes 0, 1, 2, 3, 5, 6, 9, 13, 14, 15 hold keys; `.env` files of the worktrees claim 0, 1, 4, 9, 10, 12, 14; DRP tests use 11 (`redis-cli dbsize`, `.env` grep). Only 7 and 8 are empty and unclaimed.
- Practice: Bun gives each `--parallel` worker `BUN_TEST_WORKER_ID` (1-based) so that "tests pick a distinct database, port range, or temp directory per worker" ([Bun docs, Parallel & isolated test runs](https://bun.com/docs/test/parallel)).
- Practice: one database per worker, cloned from a migrated template with `CREATE DATABASE … TEMPLATE`. The clone copies files and replays no SQL. Only one clone of a template can run at a time, and the template must have no open connection ([pgtestdb](https://www.Github.com/peterldowns/pgtestdb), [IntegreSQL](https://www.github.com/allaboutapps/integresql), [Atlas guide](https://atlasgo.io/guides/postgres/schema-test-template-databases), [Deel](https://www.deel.com/blog/database-integrations-tests/)).
- Practice: Rails parallel tests create one database per worker with a numeric suffix ([Rails discussion](https://discuss.rubyonrails.org/t/why-is-the-database-truncated-when-using-test-parallalization/77632)). Shared singletons such as Redis and files cause flaky failures under parallel runs ([AppSignal](https://dev.to/appsignal/the-perils-of-parallel-testing-in-ruby-on-rails-abd?comments_sort=oldest)).
- Practice: for test databases, PostgreSQL documents non-durable settings: `synchronous_commit = off` (can be set per database or transaction; a crash loses recent commits, no corruption), `fsync = off` and `full_page_writes = off` (server-wide; a crash can corrupt every database on the server), unlogged tables ([PostgreSQL 18, Non-Durable Settings](https://www.postgresql.org/docs/18/non-durability.html)).

### Weak points

1. Parallel workers alone do not fix the long tail. Three tests wait 31–39 s each. With N workers the wall time cannot go below the slowest file (about 39 s), and timing-based tests get slower under CPU contention. Evidence: timing table above.
2. A wait-based test is the cheapest win: the S22 test waits a fixed 30 s that a shorter, test-only lock timeout would prove the same way. Evidence: `po-draft-idempotency.service.test.ts:99`.
3. Redis isolation per worker conflicts with the free indexes on this host: only 7 and 8 are free. Resolved by Q4b: a separate test Redis on port 6380.
4. `fsync = off` is server-wide: it puts the development and QA databases on the same server at risk after a crash. Only `synchronous_commit` can be scoped to the test databases.
5. The guards accept fixed names. Per-worker database names (`<name>_w<N>`) need a guard change, which is security-relevant code (destructive test target).
6. Scope: this change runs on the feature branch by user instruction. It grows the PR and its review; a failure here can hold back the WO signature merge.

### Business rules

| BR | Rule | Source |
|---|---|---|
| BR1 | The suite keeps every test and assertion. A faster form must prove the same behavior (same status, code, and data checks). | AGENTS.md → Testing policy ("Never skip, `.skip`, `.only`, or weaken a test") |
| BR2 | A test that waits for a timeout uses a test-only shorter timeout from configuration, not a real production wait. A large seed is followed by `ANALYZE` of the seeded tables. | User Q1 (stage 1) |
| BR3 | Under `--parallel`, each worker uses its own Postgres database and its own index on a separate test Redis (port 6380, index = worker id); no two workers share writable state. | User Q1, Q4, Q4b; Bun docs (worker id), Rails per-worker databases |
| BR4 | Each worker database is a clone of one migrated template database; migrations run once per suite run, not per worker. | pgtestdb, IntegreSQL, Atlas |
| BR5 | Every destructive target (database and Redis) still passes the guards: local host, a `_test` name, never the development database or index. | `test-environment.ts`, `prisma-test-target.sh`, L091 |
| BR6 | `test` runs in parallel by default; `test:serial` keeps today's one-database serial run for debugging and for machines with few connections. | User Q1 (option text) |
| BR7 | Durability shortcuts apply only to test databases: `synchronous_commit = off` per test database (template and clones); never `fsync` or `full_page_writes`, never server-wide. | User Q3; PostgreSQL non-durability docs |

### Acceptance criteria

| AC | BR | Given / When / Then |
|---|---|---|
| AC1 | BR1 | Given one commit, when the serial and the parallel suites run, then both report the same test count and every test passes. The tests that existed before this change keep their count (7755 at `dfc0fba0b`, recounted at the base commit); only the new infrastructure tests add to the total. No `.skip` or `.only` is added |
| AC2 | BR2 | Given the S22 draft lock test with a test lock timeout of 2 s, when a key lock is held past it, then the call is 409 `PURCHASE_PO_DRAFT_LOCK_TIMEOUT` and no PO exists, and the test takes less than 5 s |
| AC3 | BR2 | Given the production configuration, when the API starts without the test override, then the draft lock timeout is still 30 s |
| AC4 | BR3 | Given 4 workers, when two files that reset the database run at the same time, then neither sees the rows of the other (each worker database name ends with its worker id) |
| AC5 | BR3 | Given 4 workers on the test Redis (6380), when worker 2 flushes its index 2, then the keys in indexes 1, 3, and 4 stay, and Redis 6379 is not touched |
| AC5b | BR3 | Given the test Redis on 6380 is not running, when `test` starts, then it stops before the first test with a message that names the start command (negative case) |
| AC6 | BR4 | Given a new migration, when the parallel suite starts, then the template is migrated once and each worker database is a fresh clone of it |
| AC7 | BR5 | Given a `.env.test` that names the development database, when the parallel suite starts, then it refuses before the first write (negative case) |
| AC8 | BR6 | Given the serial command, when it runs, then it uses one database as today and passes |
| AC10 | BR3, BR5 | Given a parallel run in progress, when a second `test` starts with the same `.env.test`, then the second run refuses before it drops, clones, or flushes anything (negative case) |
| AC11 | BR5 | Given a `.env.test` with a remote Postgres host or a Redis host that is not loopback, when the parallel suite starts, then it refuses before the first write (negative case) |
| AC9 | BR7 | Given the parallel setup, when it runs, then each test database shows `synchronous_commit = off`, and the server and the development database keep `fsync`, `full_page_writes`, and `synchronous_commit` = on |

### Abuse cases

| Case | Expected |
|---|---|
| A misconfigured worker targets the development database | Guard refuses (AC7) |
| Two parallel runs start with the same `.env.test` | The second refuses (AC10) |
| `.env.test` names a remote host with a `_test` database | Refused before any write (AC11) |
| A crashed run leaves worker databases behind | The next run drops and re-clones them; no manual cleanup |
| A test passes only because a shorter timeout hides a slow path | The test still asserts the 409 code and the absence of rows (AC2) |

### Coverage

| # | Category | Status | Source or question |
|---|---|---|---|
| C1 | Problem and outcome | Clear | Measured baseline 381 s; target "secepat mungkin" (Q2) |
| C2 | Actors, permissions, scope | N/A | Developer tooling; no app actor or permission |
| C3 | Scope and non-goals | Clear | Two stages (Q1); CI unchanged (ASSUMPTION A3) |
| C4 | Rules and examples | Clear | BR1–BR7, AC1–AC9 |
| C5 | Data, lifecycle, delete strategy | Clear | Worker databases are disposable clones (BR4) |
| C6 | States and transitions | N/A | No business state |
| C7 | UX flow and list mode | N/A | No screen |
| C8 | Edge, failure, and abuse cases | Clear | Abuse cases above |
| C9 | Integrations and background work | Clear | Test Redis 6380, index per worker (Q4, Q4b) |
| C10 | Non-functional, privacy, compliance | Clear | Durability per test DB (Q3); connection budget A1 |
| C11 | Impact on modules and the contract | Clear | No `@erp/shared` change; test infra and lock timeout config only |
| C12 | Terminology | Clear | No new domain term |
| C13 | Completion signal | Clear | AC1–AC9 as automated checks and one timed run |

### Clarifications

#### Session 2026-11-24

- Branch → this branch (user).
- Q1 Approach → two stages: fix the slow tests first, then `--parallel` with one database per worker from a template; `test` parallel, `test:serial` kept.
- Q2 Target time → "secepat mungkin": no number; pick the worker count by measurement.
- Q3 Durability → `synchronous_commit = off` per test database only.
- Q4 Redis isolation → one index per worker from a list.
- Q4b Free indexes (only 7 and 8 on 6379) → a separate test Redis on port 6380; worker N uses index N.
- ASSUMPTION A1: the worker count is the fastest measured value that stays inside the current `max_connections` (100) with the development and QA servers running; no server-wide Postgres change.
- ASSUMPTION A2: the developer starts the test Redis on 6380 (one command in `docs/testing/` and `AGENTS.md` → Local setup); `test` does not start it.
- ASSUMPTION A3: CI keeps its current job definition in this change; a CI shard or parallel job is a later change.
- Design D1 Template → the `.env.test` database itself; migrate once, then clone to `<name>_w<K>` (user, 2026-11-24).
- Design D2 Lock timeout override → `PO_DRAFT_LOCK_TIMEOUT_MS` in `env.ts`, default `30000`; the test preload sets `2000` when empty (user).
- Design D3 Pool size → keep the defaults; change only when the measured worker count needs it (user).
- Design D4 Wrapper → `apps/api/scripts/test-parallel.ts`, reusing the guards of `test-environment.ts` (user).
- Review r1 (2026-11-24, codex) → AC1 reworded (F2); AC10 run lock and AC11 local hosts added (F1, F3). They make BR3 and BR5 testable; no rule changed.
- Decision D5 (user, 2026-11-24, after launch B failed): bump the Bun pin from 1.3.14 to 1.4.5. Under `--isolate`, Bun 1.3.14 never finishes a module with top-level await (`src/lib/oidc-signing.ts:95`); 151 oidc tests failed. The reproduction `/tmp/api-test-speed/spike2` fails on 1.3.14 and passes on 1.4.5 (`--isolate` and `--parallel=2`, 5 pass). No product code change.
- Decision D6 (user, 2026-11-24): fix on this branch the cross-file leak in `suppliers/sheet/sheet.service.resync.test.ts:168` (it received a slug that only `inventory/rm/import/import.worker.test.ts:309` creates) under `--parallel`.
- Decision D7 (user, 2026-11-24, end stop): fix on this branch the load-sensitive test `integration/forecast-group.service.test.ts` "member caps AC19" (`57014` under the 5 s statement timeout at N=6, and once in a loaded serial run). Task T21.
- ASSUMPTION A4: `forecast-growth.seed.test.ts` (32.7 s) is profiled in stage 1; its fix follows BR1 and BR2.

### Ready

Ready: 2026-11-24, user.

Superseded next step: design done in ADR 0011 on `chore/api-test-speed`. Earlier note: Next: ARC (no screens). SA hand-off: self-review done (every number in AC1–AC9 checked against the timing run and `bun test --help`). Open for ARC: the template clone step (once per run, before the workers start), the guard change for worker database names, and the measured worker count (A1). Order: design after the WO signature T40 and T41 steps of this branch.

---

# Plan: API test suite speed

Date: 2026-11-24 · Branch: `chore/api-test-speed` (flow §2.0) · Tier: Standard · Approved: 2026-11-24, user (design and plan, start bundle)
Modules: none (platform change). Design: [ADR 0011](../architecture/0011-parallel-api-tests.md).

## Change brief

- Stage 1 shortens the slow tests: a configurable PO draft lock timeout (`PO_DRAFT_LOCK_TIMEOUT_MS`,
  default 30000, test 2000), `ANALYZE` after large seeds, and a fix per profiled slow file.
- Stage 2 runs the suite in `bun test --parallel=<N>` workers. Each worker uses a clone of the
  `.env.test` database and its own index on a test Redis (port 6380). `test:serial` keeps today's run.
- Why: the serial suite takes 381 s and every fix round waits for it (Discovery → Problem and impact).
- Non-goals: no test removed or weakened (BR1), no framework change, no server-wide Postgres setting,
  no new CI job (A3). CI keeps the serial run through `test:serial`.
- Codebase findings: Discovery → Codebase findings. Added in design: `bun test --help` (1.3.14) lists
  `--parallel`, `--isolate`, `--parallel-delay`, and `--shard`. The CI job `backend-integration` runs
  `bun run test` (`.github/workflows/sop-gate.yml:254`); it must switch to `test:serial` (A3).
  `flushRedis()` runs `FLUSHDB` on the configured index only (`src/test/setup.ts:222-225`).
  `candidates.service.ts:448` has a second 30 s draft lock (Add To PO); see N1.
- [Likely] Bun runs the preload in every `--parallel` worker. T9 proves it before T10 and T11 build on it.

## Per position

Hand-off order: SA → ARC → BE → ARC (records) → QA. FE is `n/a` (no web change).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed (2026-11-24) | ARC (Mikael Aditya N) |
| ARC | Mikael Aditya N | T4–T5, T15–T16 | Start bundle approved, `self-review ARC` row. Records: ADR 0011 `Accepted`, testing docs, agent docs | BE; after T16: QA |
| BE | Mikael Aditya N | T6–T14 | `be` tasks in the ledger, affected tests and API type check green, security self-review | ARC for records |
| FE | n/a | – | – | – |
| QA | Mikael Aditya N | T17–T18 | CODE branch review `APPROVED`, no open high or medium finding | User (end stop) |

The full gate (`backend-verify`) runs once on the final commit in `branch-finish` §2. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | this plan → `## Discovery` | `feature-discovery` | – | Ready stop recorded 2026-11-24 (done) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from the Ready note | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Commit `1124eaafe`, next ARC. SA stops | T2 |
| T4 | docs | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC`: plan checklist; every BR and AC maps to a Verification | T3 |
| T5 | docs | ARC | hand-off | – | none (hand-off) | – | Approved plan commit, next BE. ARC stops | T4 |
| T6 | be | BE | config | `apps/api/src/config/env.ts`, `apps/api/src/modules/application/purchase/po/po.service.ts`, `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts` (N1), `apps/api/src/test/preload.ts`, `apps/api/src/test/purchase/po/po-draft-idempotency.service.test.ts`, `apps/api/src/test/config/env.test.ts` (new) | `backend-dev-flow`, `backend-testing` | A04, T01, T05 | AC3 env default test fails first: `bun run --cwd apps/api test:serial src/test/config/env.test.ts`. AC2: `bun run --cwd apps/api test:serial src/test/purchase/po/po-draft-idempotency.service.test.ts` green, S22 under 5 s in the JUnit output; same pass count as before | T5 |
| T7 | be | BE | tests | `apps/api/src/test/forecast/discontinue/material-report.service.test.ts`, `apps/api/src/test/reports/forecast-reports.service.test.ts`, `apps/api/src/test/reports/master-reports.service.test.ts`, `apps/api/src/test/reports/stock-issuance-reports.service.test.ts`, the sales analytics 50,000-row test file | `backend-testing`, `backend-database` | T01, D05 | `ANALYZE` after each 50,000-row seed (BR2); each file green with `test:serial`; S18 time recorded before and after in the ledger | T5 |
| T8 | be | BE | tests | `apps/api/src/test/forecast/settings/forecast-growth.seed.test.ts`, `apps/api/src/test/purchase/tracking/tracking.arrival-files.test.ts`, the code they wait on (only a configurable wait, as T6) | `backend-testing` | T01, A04 | Profile first (A4), cause in the ledger; each file green with `test:serial`, same assertions (BR1), time before and after | T5 |
| T9 | be | BE | spike | `/tmp/api-test-speed/` only | `backend-testing` | – | Prove that the preload runs in each `--parallel` worker and sees `BUN_TEST_WORKER_ID`; result in the ledger. A negative result stops the run: back to ARC | T5 |
| T10 | be | BE | tests | `apps/api/src/test/test-environment.ts`, `apps/api/src/test/test-environment.test.ts`, `apps/api/src/test/preload.ts` | `backend-testing`, `backend-security-review` | T05, BSEC | Guard tests fail first: worker name `_w<K>`, Redis port 6380 and index K, refusal of the development database (AC4, AC7), refusal of a non-local Postgres URL (`isLocalTestDatabaseUrl`) and a non-loopback Redis host under a worker id (AC11, N4); `bun run --cwd apps/api test:serial src/test/test-environment.test.ts` | T9 |
| T11 | be | BE | script | `apps/api/scripts/test-parallel.ts`, `apps/api/scripts/test-parallel.test.ts` (or under `src/test/scripts/`, glob checked per L120), `apps/api/package.json` (`test`, `test:serial`), `.github/workflows/sop-gate.yml:254` (`test:serial`) | `backend-testing`, `backend-database` | T05, C01 | Unit tests fail first for worker names, refusal before any write (AC7, AC11), Redis 6380 missing message (AC5b), a second concurrent run refused by the run lock (AC10, N5). Then one run shows: template migrated once, clones fresh (AC6), `SHOW synchronous_commit` off on clones and on on the development database, `fsync` and `full_page_writes` on (AC9) | T10 |
| T12 | be | BE | tests | `apps/api/src/test/isolation/parallel-isolation.test.ts` (new, two files) | `backend-testing` | T05 | Under `--parallel=4`: each worker sees only its own rows and its own Redis index; 6379 key count unchanged (AC4, AC5) | T11 |
| T13 | be | BE | measure | ADR 0011 → Worker count line (number only), ledger | `backend-verify` | – | Runs on Bun 1.4.5 after T19 and T20.  Full runs with N = 2, 4, 6, 8 and one `test:serial` run on the same commit: wall time, test and pass count equal to the serial run (N3), no `.skip` or `.only` added (`git diff` grep), peak connections from `pg_stat_activity` under 100 (AC1, AC8, A1). Pick N | T12, T19, T20, T6, T7, T8 |
| T19 | be | BE | toolchain | `package.json` (`packageManager`), `bun.lock` (only if `bun install` changes it) | `backend-dev-flow`, `backend-verify` | – | With Bun 1.4.5 (N6): `bun run check:bun`; `bun install --frozen-lockfile` or the lockfile diff in the report; `bun audit`; `bun run --cwd apps/api typecheck:heap`; `bun run --cwd apps/api test:serial` full suite green (same count as 1.3.14 on the same tests); `bun test --parallel=2 src/test/oidc/` green | T12 |
| T20 | be | BE | tests | the leaking test files only (`apps/api/src/test/suppliers/sheet/`, `apps/api/src/test/inventory/rm/import/`) | `backend-testing`, `bug-fix` | T05 | Root cause first: a failing case that reproduces the leak in one worker process; fix in the tests; both files green under `--parallel=2` and `test:serial` (BR1) | T19 |
| T21 | be | BE | service | `apps/api/src/modules/integration/forecast-group/forecast-group.service.ts` (around the `SET LOCAL statement_timeout = '5s'` at line 88), `apps/api/src/test/integration/forecast-group.service.test.ts` | `bug-fix`, `backend-database`, `backend-testing` | D05, T01, BR1 | Root cause first (query plan under load, `EXPLAIN (ANALYZE, BUFFERS)` read-only). The fix keeps the 5 s production guard unless the root cause proves it wrong (then the user decides). "member caps AC19" passes 5 of 5 full runs at N=6 and at N=4 (`--workers=6`), and the test still asserts the same rows | T20 |
| T14 | be | BE | self-review | – | `backend-security-review` | – | Ledger row `self-review BE`: guard changes, destructive targets, `check:security` evidence | T13 |
| T15 | docs | ARC | docs | `docs/architecture/0011-parallel-api-tests.md` (Accepted, N), `AGENTS.md` → Stack (Bun 1.4.5), `.agents/skills/backend-dev-flow/references/dependencies.md:8`, `apps/api/README.md` (Bun pin), `docs/architecture/README.md`, `docs/testing/README.md`, `docs/conventions/testing-policy.md`, `AGENTS.md` → Local setup and Definition of done (test Redis 6380 start command), `docs/ai-development-flow.md` §6.4 if it names the test database per worktree | `module-documentation`, `lessons-learned` | – | Links resolve; the start command in the docs matches the wrapper message (AC5b) | T14 |
| T16 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit, next QA. ARC stops | T15 |
| T17 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Cross-family review on the final commit: DESIGN (agent docs, workflow) and CODE, both `APPROVED`; ledger row `self-review QA` | T16 |
| T18 | qa | QA | hand-off | – | none (hand-off) | – | `branch-finish`, end stop: stop before push | T17 |

Notes:
- N1: `candidates.service.ts:448` (Add To PO) holds the same kind of draft lock with 30 s. T6 reads it
  from the same variable only when a test waits for it; otherwise it stays unchanged (surgical change).
- N2: the clones run one after the other: a template accepts one clone at a time and no open connection.
- N3: AC1 compares the parallel run with the serial run on the same commit. T13 first recounts the
  tests of the base commit (7755 at `dfc0fba0b`); the new tests of T6, T10, T11, and T12 add to it.
- N4: the local-host checks apply to the parallel path (wrapper and worker preload). The serial
  guard keeps its current rules, so the CI service-container URL still passes (review r1 F1).
- N6: until the merge, the global Bun of this machine stays 1.3.14, so other worktrees keep working. The `be` worker runs every command with `env PATH=/tmp/api-test-speed/bun145/bin:$PATH` (a link to the cached Bun 1.4.5). After the merge, each developer installs Bun 1.4.5 (`check:bun` prints the command). CI reads `package.json`.
- N5: the run lock is a session advisory lock taken by the wrapper on the `postgres` maintenance
  database, keyed by the test database name. It covers migrate, drop, clone, and the test run, and
  ends with the wrapper process. `pg_try_advisory_lock` false → refuse (review r1 F3).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| be | `opencode:9inf/deepseek-v4.1-flash-1017` | `chore/api-test-speed` | root `package.json` (`packageManager` only) and `bun.lock` (T19), `apps/api/src/config/env.ts`, the two PO lock services of N1, `apps/api/src/test/`, `apps/api/scripts/test-parallel*.ts`, `apps/api/package.json`, `.github/workflows/sop-gate.yml` (line 254 only), `/tmp/api-test-speed/` | `apps/web/`, `packages/`, `apps/api/prisma/`, `docs/` |
| docs | plan owner (this session, claude:opus-5-5) | `chore/api-test-speed`, after T14 | `docs/architecture/`, `docs/testing/`, `docs/conventions/testing-policy.md`, `AGENTS.md`, `docs/ai-development-flow.md`, `docs/lessons/`, this plan | `apps/`, `packages/` |

## Execution Context

- Execution mode: `1` (Full execution; user, 2026-11-24)
- Transport: `orca` (user, 2026-11-24, L277; this session is an Orca chat). Reviewers run as Orca workers too (L274)
- Orchestrator: `claude:opus-5-5` (this session)
- Doc author: `claude:opus-5-5`
- Doc reviewer: `codex:gpt-6-luna` effort high (one combined DESIGN+PLAN review, Standard)
- Main executor (only track: `be`): `opencode:9inf/deepseek-v4.1-flash-1017` (user, 2026-11-24)
- Parallel executors: `be` = Main executor; `fe = none`
- Code reviewer: `codex:gpt-6-luna` effort high
- Review cap: PLAN 2, whole-branch CODE 2 (Standard)
- Finish: stop before push
- GitHub tracking: `yes`
- Team mode: `solo`
- Positions: `SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=n/a; QA=Mikael Aditya N`
- QA report: `n/a — solo Standard change with no endpoint, screen, or form change`
- Contract SHA: `n/a` (no contract lock)
- Fork SHA: `f2ae45ab3`
- Base commit: `f2ae45ab3`
- Environment per track: `be` worktree `../ERP-FLAMBOYAN-api-test-speed-be` (branch `chore/api-test-speed-be`); dev database `flamboyan_ats_be`, `REDIS_DB` 1; test slot `flamboyan_ats_be_test`, `REDIS_DB` 7 on 6379; test Redis 6380 (no persistence) for T10–T13; no API or Vite port

## GitHub

- Milestone: #30
- Issues: be #420 (one track; docs and QA rows tracked in the same issue)
- Branch cleanup: `PENDING` (repo setting not verified; asked at `branch-finish`)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus | – → `1124eaafe` | – | – | Ready note: every number in AC1–AC9 checked against the timing run and `bun test --help` |
| self-review ARC | – | claude:opus-5-5 | `390385275` → plan commit | – | – | Checklist: BR1→T6–T8, T13; BR2→T6–T8; BR3→T10–T12; BR4→T11; BR5→T10, T11; BR6→T11, T13; BR7→T11. AC10→T11, AC11→T10, T11. AC1→T13, AC2→T6, AC3→T6, AC4→T10, T12, AC5→T12, AC5b→T11, AC6→T11, AC7→T10, T11, AC8→T13, AC9→T11. No two tracks share a path |
| incident | – | claude:opus-5-5 | – | codex reviewer and OpenCode worker launched by cli in an Orca session | – | User correction; lesson L277 |
| review DESIGN+PLAN r1 | – | codex:gpt-6-luna high | `fb1041494` | `codex exec -s read-only` | 0 | REVISE: F1 high, F2 and F3 medium, all accepted (`docs/reviews/2026-11-24-api-test-speed-plan-r1.md`) |
| review DESIGN+PLAN r2 | – | codex:gpt-6-luna high | `afa7c3e43` | `codex exec -s read-only` | 0 | APPROVED (`docs/reviews/2026-11-24-api-test-speed-plan-r2.md`) |
| smoke worker | – | opencode 2.4.1:9inf/deepseek-v4.1-flash-1017 | throwaway `probe/ats-opencode` | `opencode run --auto -m 9inf/deepseek-v4.1-flash-1017` | 0 | pass: two commits, `pg_isready` and `redis-cli ping` 0; worktree removed |
| launch be A | T6–T9 | opencode:9inf/deepseek-v4.1-flash-1017 | `f2ae45ab3` → `2614d225e` | `/tmp/api-test-speed/spec-a.md` (cli) | 144 | Stopped by the orchestrator after T6 on the user correction (L277); T7 edits left uncommitted in the worktree |
| launch be A2 | T7–T9 | opencode:9inf/deepseek-v4.1-flash-1017 | `2614d225e` → `f009b8086` | `/tmp/api-test-speed/spec-a2.md`, Orca `worker-start` | 0 | succeeded. Run `run_8012881c7ca5`, dispatch `ctx_71633d6d30cb`. Incidents: two `git reset` and one amend on the unpushed track branch (content kept, SHAs changed); one turn ended mid-task (`needs-input`), resumed by `send`; first `worker_done` rejected for a missing `taskId` |
| be | T6 | opencode:9inf/deepseek-v4.1-flash-1017 | `f2ae45ab3` → `2614d225e` | `bun run --cwd apps/api test <env.test, po-draft-idempotency>` | 0 | `PO_DRAFT_LOCK_TIMEOUT_MS` default 30000 (AC3); preload 2000; S22 asserts under 5 s (AC2) |
| be | T7 | opencode:9inf/deepseek-v4.1-flash-1017 | `2614d225e` → `a6766fa84` | `bun run --cwd apps/api test <4 files>` | 0 | material-report S18 45.39 → 5.50 s; master-reports 4.41 → 4.14 s; forecast-reports neutral; sales-analytics keeps no `ANALYZE` (A/B measured); 8-file batch 113.7 → 36.1 s |
| be | T8 | opencode:9inf/deepseek-v4.1-flash-1017 | `a6766fa84` → `f009b8086` | `bun run --cwd apps/api test <2 files>` | 0 | Arrival lock wait from `TRACKING_ARRIVAL_LOCK_WAIT_MS` (default 10000, preload 800): 10.17 → 0.90 s. forecast-growth: the seed child lives 10 s on the pg pool idle timeout; the test stops it after `Seed complete.` (`prisma/seed.ts:517`, after the last awaited write): 32.41 → 2.16 s |
| be | T9 | opencode:9inf/deepseek-v4.1-flash-1017 | – | `bun test --parallel=2/3/4` in `/tmp/api-test-speed/spike` | 0 | Positive: `BUN_TEST_WORKER_ID` is set before the preload in each worker. The preload body runs once per test file (`--isolate`), so per-worker work must be idempotent or live in the wrapper |
| verify orchestrator | T6–T8 | claude:opus-5-5 | `f009b8086` | `bun run test <env.test, po-draft-idempotency, forecast-growth.seed, tracking.arrival-files>` | 0 | 39 pass, 0 fail, 8.40 s; defaults unchanged in `env.ts` |
| launch be B | T10–T14 | opencode:9inf/deepseek-v4.1-flash-1017 | `f009b8086` → – | `/tmp/api-test-speed/spec-b.md`, Orca `worker-start` | running | run `run_8012881c7ca5`, dispatch `ctx_62f33cf4eae6`, task `task_20d2055d35b8`; A2 released first |
| launch be B | T10–T14 | opencode:9inf/deepseek-v4.1-flash-1017 | `f009b8086` → `72eb030d9` | Orca dispatch `ctx_62f33cf4eae6` | failed | T10 `685329d21`, T11 `0bd2cc61a`, T12 `70e43671e`, T14 `72eb030d9` committed; T13 blocked: N=2 run 7789 tests, 152 fail (151 `oidcSigning` TLA under `--isolate`, 1 sheet resync leak). One turn ended while a run was in progress; resumed by `send` |
| verify orchestrator | T13 blocker | claude:opus-5-5 | – | `bun test`, `--isolate`, `--parallel=2` in `/tmp/api-test-speed/spike2` on 1.3.14 and 1.4.5 | 0 | 1.3.14: `--isolate` and `--parallel` fail with `Cannot access 'keys' before initialization`; 1.4.5: 5 pass both. Only TLA module in `apps/api/src`: `src/lib/oidc-signing.ts:95` |
| blocker decision | – | user | – | – | – | D5 Bun 1.4.5, D6 fix the sheet resync leak here; tasks T19, T20 added, T13 now depends on them |
| launch be C | T19, T20, T13, T14 re-review | opencode:9inf/deepseek-v4.1-flash-1017 | `72eb030d9` → `863ee44a8` | `/tmp/api-test-speed/spec-c.md`, Orca `worker-start` | 0 | succeeded. T19 `3766f3dfd` (bun 1.4.5, `bun.lock` unchanged; oidc 261 pass under `--parallel=2`; serial 7794 pass on both versions), T20 `f95561dfa`, T13 `d1e9f4ceb`, T14 `863ee44a8` (check:security PASS) | dispatch `ctx_62f33cf4eae6` released; new dispatch `ctx_3a30a02c7470`, task `task_7bf3e1486d32`; Bun 1.4.5 via PATH prefix (N6). Issue #420 has no T19 or T20 checkbox: the ledger is the record |
| be | T13 | opencode:9inf/deepseek-v4.1-flash-1017 | `f95561dfa` → `d1e9f4ceb` | `bun run --cwd apps/api test --workers=N`, `test:serial` (Bun 1.4.5) | 0 | 7795 tests: N=2 208 s, N=4 143/145 s, N=6 127 s with 1 fail (forecast-group member caps `57014`), N=8 142/147 s, serial 220 s; peak connections 34/45/59/67–73/23. Default 4 |
| be | T20 | opencode:9inf/deepseek-v4.1-flash-1017 | `3766f3dfd` → `f95561dfa` | serial and `--parallel=2` on the two resync files | 0 | Cause: `processResyncAll` writes every supplier by code; the fixture read row 0, and `import.worker.test.ts` left `othersup-`/`importsup-` suppliers. Fixture reads its own row; new test with an earlier code (RED then GREEN); cleanup prefixes widened |
| verify orchestrator | T13 | claude:opus-5-5 | `863ee44a8` | `bun run --cwd apps/api test` (N=4, Bun 1.4.5, load 6.2) | 0 | 7795 pass, 0 fail, wall 162 s (bun 147.19 s). Baseline 381 s serial on 1.3.14 |
| merge | – | claude:opus-5-5 | `863ee44a8` → `18b5107fe` | `git merge --no-ff chore/api-test-speed-be` | 0 | no conflict |
| finding orchestrator | – | claude:opus-5-5 | `18b5107fe` | read `apps/api/scripts/test-parallel.ts:159-168` | – | high: the run lock keys on the test database name only; two worktrees share Redis 6380 indexes and flush each other (BR3). Fix dispatch `ctx_1af02e762797` (`/tmp/api-test-speed/spec-d.md`) |
| docs | T15 | claude:opus-5-5 | `18b5107fe` → `1b9208da4` | – | – | ADR 0011 Accepted with the measured N; AGENTS.md (Stack Bun 1.4.5, Local setup test Redis, DoD), testing README and policy, flow §6.4, apps/api README, dependencies.md |
| fix be | F5 run lock | opencode:9inf/deepseek-v4.1-flash-1017 | `863ee44a8` → `bbfcd8a41` | `bun run --cwd apps/api test:serial scripts/test-parallel.test.ts`; full `test` N=4 | 0 | Second advisory lock `erp-test-redis:<host>:6380` (`2d384eebb`); test uses its own port so it does not meet the live run lock (`86762b7cb`); evidence `bbfcd8a41`. Full run 7798 pass, 0 fail, 147 s |
| merge | – | claude:opus-5-5 | `bbfcd8a41` → `4bcc3b7c5` | `git merge --no-ff chore/api-test-speed-be` | 0 | no conflict |
| verify orchestrator | F5 | claude:opus-5-5 | `4bcc3b7c5` | `bun run test:serial scripts/test-parallel.test.ts` (main checkout, Bun 1.4.5) | 0 | 19 pass after `prisma generate` and `test:setup`; the first try failed on a stale Prisma client of the main checkout (`purchaseRejectFollowup` from `main`), not on this change |
| review DESIGN r1 | – | codex:gpt-6-luna high (Orca `ctx_41a3dd8b30be`) | `2df0cb54e` | Orca worker, detached review worktree | 0 | REVISE: F1 medium accepted (Orca chat in every transport check), fixed `ca6567894` |
| review CODE r1 | – | codex:gpt-6-luna high (Orca `ctx_75a07c2f7fea`) | `2df0cb54e` | Orca worker, detached review worktree | 0 | REVISE: F1 high (serial flush in the Redis isolation test); fix accepted, severity disputed (`docs/reviews/2026-11-24-api-test-speed-code-branch-r1.md`); plus orchestrator lows L1 (loopback key), L2 (`toContain`) |
| review DESIGN r2 | – | codex:gpt-6-luna high (Orca `ctx_aa0ad9fcd683`) | `ca6567894` | delta review | 0 | APPROVED |
| fix be | CODE r1 F1, L1, L2 | opencode:9inf/deepseek-v4.1-flash-1017 | `bbfcd8a41` → `7f45960f5` | scoped tests; full `test` N=4 | 0 | `7fb160f7f`, `a8062f9bb` (RED then GREEN), `7f45960f5`; 7800 pass, 0 fail, 145 s |
| incident | – | claude:opus-5-5 | – | worker report | – | The wrapper ignored path arguments; 8 workflow commands pass `src/test/<module>/`. Lesson L278 (`c1844e0ff`) |
| fix be | BR6 scoped paths | opencode:9inf/deepseek-v4.1-flash-1017 | `7f45960f5` → `ce9c14ac8` | wrapper tests; scoped run; full `test` N=4 | 0 | A path runs today's serial command (no clone, lock, or 6380); `--workers` with a path exits 2; 7805 pass, 0 fail, 144 s |
| verify orchestrator | BR6 | claude:opus-5-5 | merge of `ce9c14ac8` | `bun run --cwd apps/api test src/test/config/env.test.ts`; `test --workers=4 src/test/oidc/`; `test:serial scripts/test-parallel.test.ts` (Bun 1.4.5) | 0/2/0 | 6 pass, 6380 `dbsize` 0 before and after; refusal exit 2; 26 pass |
| review CODE r2 | – | codex:gpt-6-luna high (Orca `ctx_34e8f465f65b`) | `8c1ba1839` | delta review, detached review worktree (clean after) | 0 | APPROVED (`docs/reviews/2026-11-24-api-test-speed-code-branch-r2.md`) |
| self-review BE | T14 | opencode:9inf/deepseek-v4.1-flash-1017 | `72eb030d9`, re-review `863ee44a8`, `bbfcd8a41` | `bun run check:security -- --base f2ae45ab3 --head HEAD` | 0 | `docs/reviews/2026-11-24-api-test-speed-be-security.md`: destructive targets (drop, clone, flush) guarded; Status PASS |
| verify | final | claude:opus-5-5 | `7f1dc5fe0` | `backend-verify` (Bun 1.4.5): run 1 all steps, run 2 `--skip migrate`, run 3 `--only web,security` | 1/1/0 | bun, prisma, conventions, arch, typecheck, shared (1910 pass), test (7805 pass, 0 fail, 519 files, 137.46 s, parallel N=4), parity --strict ✅; migrate skipped: no `prisma/` change on this branch, the developer database `flamboyan` lacks 18 migrations of `main`; web failed first on missing `@radix-ui/react-toggle*` of the main checkout (stale install after pull), ✅ after `bun install --frozen-lockfile`; security-quality PASS (47 files) |
| verify | final | claude:opus-5-5 | `7f1dc5fe0` | `bun audit` on the branch and on `origin/main` | 1/1 | 11 vulnerabilities (6 high, 5 moderate) on both; `bun.lock` unchanged; none from this branch |
| self-review QA | T17 | claude:opus-5-5 | `7f1dc5fe0` | – | – | DESIGN r2 APPROVED (`ca6567894`), CODE r2 APPROVED (`8c1ba1839`); later commits add only review records and ledger rows; every review worktree clean before and after; QA report n/a (solo, no endpoint, screen, or form) |
| lessons | close-out | claude:opus-5-5 | – | `lessons.ts check` | 0 | L277 (Orca transport), L278 (script callers). No lesson: worker `git reset` (spec forbids it since launch B), `worker_done` without `taskId` (Orca rejects it; worker resent), Bun TLA under `--isolate` (ADR 0011 states it), stale main checkout (AGENTS.md Local setup already says generate and install after a pull). Fold due: 80 active lessons |
| end stop | – | user | `97b84d227` | – | – | D7: fix the forecast-group load-sensitive test here (T21); push + draft PR now; remove the review worktrees and the clone databases |
| push | – | claude:opus-5-5 | `2b8a74731` | `git push -u origin chore/api-test-speed`; `gh.ts pr create --draft` | 0 | Draft PR #422 (Closes #420, Milestone #30); T21 listed under Not done |
| cleanup | – | claude:opus-5-5 | – | `git worktree remove` (2 review worktrees, both clean); `dropdb` 12 `_test_w<K>` clones | 0 | The `be` worktree and its two databases stay for T21 |
| launch be G | T21 | opencode:9inf/deepseek-v4.1-flash-1017 | `ce9c14ac8` → – | `/tmp/api-test-speed/spec-g.md`, Orca `worker-start` | running | – |
| incident | – | user | – | PR #422 | – | Merge conflict with `origin/main` (#421): both branches took ADR 0010 and lesson L276 on 2026-11-24 |
| renumber | – | claude:opus-5-5 | `96226ef0b` → `9e2ec6e8b` | `git mv`; citation update in the branch files | 0 | ADR `0010-parallel-api-tests` → `0011`; L277 → L278, then L276 → L277 (`lessons-learned` → Merge two branches); code comments in `test-parallel.ts`, `preload.ts`, `test-environment.ts` changed only the ADR number |
| merge main | – | claude:opus-5-5 | → `80f220a47` | `git merge --no-ff origin/main` | 0 | Index conflicts in `docs/lessons/README.md` and `docs/architecture/README.md` kept both sides, main first; `lessons.ts merge-check` and `check` pass. Main adds migration `20261124092525_session_revocation_time`; verify reruns after T21 (the T21 worker holds the test Redis lock now) |
