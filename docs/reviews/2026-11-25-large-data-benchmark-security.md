# Security evidence: large-data benchmark harness, backend track (feature/large-data-benchmark-be)

Skill: backend-security-review
Scope: apps/api/scripts/benchmark/ (guard, fixtures, postgresql.vps-profile.conf, runner, flows, stats, explain, explain-types, report, index), apps/api/src/test/scripts/benchmark-*.test.ts, apps/api/package.json (script `bench:large`), tasks T6–T10, diff fb01d2c40..f42ec33ff. No production code under `apps/api/src/modules/`, `apps/api/src/lib/`, or `packages/` changed.
Scope, Amendment 1 (T17–T18, diff 77f630097..b1fc9b151): the BR8 report change in `apps/api/scripts/benchmark/report.ts` (T17, commit `85418c295`), and `apps/api/prisma/` (T18, commit `b1fc9b151`): `schema.prisma` (model `LoggingActivity`), the migration `20261125103308_logging_activities_trgm`, and `apps/api/src/test/migration/activity-log-index-plans.test.ts`. The Amendment 1 review is in the section "Amendment 1: trigram index and BR8 report change" below.
Findings: one high (H1), one medium (M1), five low (L1–L5). H1, M1, L1, and L4 are fixed. L2 and L5 are accepted risks. L3 is deferred to T12. Amendment 1 (T17–T18): no finding.
Remediation: commit `b8f49ab6c` (`fix(benchmark): close guard gaps from the security review`), each fix with a test first.
- H1: `assertBenchTarget` refuses any query parameter other than `schema=public` and refuses a fragment (`guard.ts`). Tests: `?host=`, `?port=`, `?hostaddr=`, `?options=`, `?service=`, `?host=a&schema=public`, a fragment; `?schema=public` and no query accepted.
- M1: `assertBenchDatabaseName` in `guard.ts`, called by `index.ts`. It refuses a database name without `bench`, unless `BENCH_DATABASE=<name>` equals the URL database. `assertBenchTarget` is unchanged for the unit tests.
- L1: `LockSampler` keeps the loop error through `.catch`. `stop()` ends the connection and then throws the error (`runner.ts`).
- L4: `assertBenchTarget` refuses a `REDIS_HOST` outside `localhost`, `127.0.0.1`, `::1`.
RED → GREEN (the original failing runs were lost, so this launch reverted only the fix lines in `/tmp/large-data-benchmark/red/<ID>.patch`, ran the test file, then restored the fix with `git apply -R`; log files `/tmp/large-data-benchmark/red/<ID>.red.log`):
- H1: `benchmark-guard.test.ts` → exit 1, 7 fail (the six query cases and the fragment case), 20 pass. Restored → green.
- L4: `benchmark-guard.test.ts` → exit 1, 1 fail ("refuses a Redis host outside the local host"). Restored → green.
- M1: `benchmark-guard.test.ts` → exit 1, 2 fail ("refuses the shared flamboyan_test", "accepts another name only when BENCH_DATABASE equals it"). Restored → green.
- L1: `benchmark-runner.test.ts` → exit 1, 1 fail ("stop() throws the loop error after the connection ends", `error: Connection terminated`). Restored → green.
- After restore: guard and runner files → exit 0, 50 pass, 0 fail.
Accepted risks:
- L2 (`restartPostgres` ignores connection errors during the restart): the path is manual, the data directory check (AB4) runs first, and the handler is removed in `finally`. The window is short.
- L5 (development target read from `apps/api/.env` only): same as `assertCurrentTestEnvironment`. It affects the AC3 comparison alone. H1, M1, and the `_test` name rule still stop a development database.
Deferred: L3 (live `pg_ctl restart` and `ps` reader) is deferred to T12, the first live run with the user present (plan note N3).
Re-review: on head `b8f49ab6c` plus this evidence commit, run from the repo root, 2026-11-25:
- `bun run --cwd apps/api test src/test/scripts/benchmark-guard.test.ts src/test/scripts/benchmark-fixtures.test.ts src/test/scripts/benchmark-runner.test.ts src/test/scripts/benchmark-explain.test.ts src/test/scripts/benchmark-report.test.ts` → exit 0, 94 pass, 0 fail
- `bun run --cwd apps/api typecheck:heap` → exit 0
- `bun run --cwd apps/api check:conventions` → exit 0, 0 error, 0 warn
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api check:arch` → exit 0, 33 pass, 0 fail
- `bun run check:parity` → exit 0, 0 error, 0 warn
- `rg -n -e bench -e benchmark .github/workflows apps/api/scripts/test-parallel.ts` → exit 1, no match (AC14)
- Probe `/tmp/large-data-benchmark/probe-url.ts` (`?host=db.example.com&port=5432`) → the guard now throws "The benchmark URL allows only the query parameter schema=public (a host or port parameter moves the connection)" at `guard.ts:65`. Before the fix the guard accepted it and `pg` held `db.example.com:5432`. H1 is closed.
Re-review, Amendment 1 (T17–T18): on head `b1fc9b151` plus this evidence commit, run from the repo root, 2026-11-25:
- `bun run --cwd apps/api test src/test/scripts/benchmark-report.test.ts src/test/scripts/benchmark-runner.test.ts src/test/scripts/benchmark-guard.test.ts` → exit 0, 81 pass, 0 fail
- `bun run --cwd apps/api test src/test/activity-log/` → exit 0, 50 pass, 0 fail
- `bun run --cwd apps/api test:migration` → exit 0, 413 pass, 3 skip, 0 fail (before the migration the new plan test failed: Seq Scan on `logging_activities`, 19,996 rows removed by the filter; the log is `/tmp/large-data-benchmark/t18-red.log`)
- `env DATABASE_URL=<development database> bunx prisma migrate deploy` → exit 0; `migrate status` → exit 0, "Database schema is up to date!"
- `env DATABASE_URL=<test database> bunx prisma migrate deploy` → exit 0
- `bunx prisma generate` → exit 0
- `bun run --cwd apps/api typecheck:heap` → exit 0
- `bun run --cwd apps/api check:conventions` → exit 0, 0 error, 0 warn
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api check:arch` → exit 0, 33 pass, 0 fail
- `bun run check:parity` → exit 0, 0 error, 0 warn
Earlier results on head `f42ec33ff`: the end-to-end smoke of `bench:large -- --size 1000 --reset --out /tmp/large-data-benchmark/smoke --levels 2 --warmup 2 --measured 6` → exit 0. Not run for lack of an instance: the `pg_ctl restart` path and the `ps` memory reader (`BENCH_PGDATA` unset; see L3).
Not run by the worker (by instruction): `check:security`, `check:parity --strict`, `backend-verify`.
Status: PASS (no high or medium finding stays open; L2 and L5 accepted, L3 deferred to T12)

Routes reviewed: 0 new routes. The harness adds no endpoint, permission key, or contract change. It calls four existing routes through `app.request`: `GET /api/app/activity-logs` (`activity_log:read`), `GET /api/app/inventory/fg/stock` and `/summary` (`inventory:fg-stock:read`), and `POST /api/app/inventory/fg/stock/adjust` (`inventory:fg-stock:write`). Each keeps its `requirePerm`. The benchmark token holds exactly those three keys and `is_system: false`.

## Findings

### High (fixed in b8f49ab6c)

**H1: the guard accepts a `DATABASE_URL` whose query string moves the connection to another host (S04, T11, AB2, BR1).**
`assertBenchTarget` checks `URL.hostname`. The `pg` driver reads `host`, `port`, and `hostaddr` from the query string, and they replace the URL host. Probe (`/tmp/large-data-benchmark/probe-url.ts`, 2026-11-25): the URL `postgresql://Flamboyan@localhost:5440/flamboyan_bench_test?host=db.example.com&port=5432` passes the guard (`localhost 5440`), and `new Client({ connectionString })` then holds `host = db.example.com`, `port = 5432`.
Risk: a copied or mistyped URL writes 5,000,000 rows to a remote database whose name has `_test`. This is the abuse case AB2 ("remote host with `_test`"), and the test of AB2 does not cover the query form. The guard also feeds `loadFixtures`, `resetFixtures` (`TRUNCATE … CASCADE`), and the runner, so the bypass reaches every write.
Proposed fix: in `assertBenchTarget`, refuse any query parameter other than `schema=public`, and refuse a fragment. This is the rule that `isLocalTestDatabaseUrl` already applies (`test-environment.ts`, `!url.search || url.search === "?schema=public"`). Add tests for `?host=`, `?port=`, `?hostaddr=`, `?options=`, and `?service=` that expect a refusal, and rerun the probe.

### Medium (fixed in b8f49ab6c)

**M1: the guard accepts any local `_test` database, including the shared `flamboyan_test` (S04, D13, T11).**
`bench:large` runs with `NODE_ENV=test`, so Bun loads `apps/api/.env.test` unless the user overrides `DATABASE_URL`. That file points to the shared test database of the worktree. `--reset` runs `TRUNCATE TABLE logging_activities, stock_movements, fg_stocks RESTART IDENTITY CASCADE`. `CASCADE` also empties every table that references them (for example `purchase_receipt_items`). `removeFixtures` deletes rows by the prefix `bench` in accounts, roles, divisions, and logging. A 1,000,000-row load into the shared test database also slows or breaks the tests of other worktrees.
Risk: a developer who forgets the `DATABASE_URL` override destroys test data in the shared database and blocks other sessions. No production data is at risk, because the guard still needs `_test`.
Proposed fix: the entry (`index.ts`) requires a name that contains `bench` (the example of AC1 is `flamboyan_bench_test`), or an explicit `BENCH_DATABASE=<name>` that equals the URL database. Keep `assertBenchTarget` as it is, so the unit tests still use the test slot. Add a test for the refusal.

### Low (L1 and L4 fixed in b8f49ab6c; L2 and L5 accepted; L3 deferred to T12)

**L1: a failure of the lock sampler loop stays unhandled until `stop()` (C05, T07).**
`LockSampler.start()` stores the loop promise and nobody awaits it before `stop()`. If a sample query throws (for example, the connection ends), the rejection is unhandled and Bun can end the process in the middle of a level.
Proposed fix: attach `.catch` to the loop, keep the error, and throw it from `stop()` after the connection ends. Add a test with a closed client.

**L2: `restartPostgres` ignores expected connection errors for the whole process during the restart (S22, C05).**
It registers a temporary `uncaughtException` handler because the app pool has no error listener. The handler rethrows any error that is not a connection error, but an unrelated connection error in the same window is also ignored. The window is short (the `pg_ctl restart` call plus the ready loop).
Proposed disposition: accepted risk. The path is manual, the data directory check (AB4) runs first, and the handler is removed in `finally`.

**L3: the `pg_ctl restart` path and the `ps` reader have no live test (T07).**
The pure parts are tested (`sumPostgresRssMb`, `isRestartConnectionError`, the refusal of a wrong data directory before any restart). The restart itself needs a benchmark instance with `BENCH_PGDATA`, and the worker has none.
Proposed disposition: the first live run is T12 with the user present (plan note N3). Record the result there.

**L4: the guard does not check that `REDIS_HOST` is a local host (S04).**
`assertTestEnvironment` checks only the Redis index. The measured flows write no Redis key by themselves (the rate limiter skips under `NODE_ENV=test`, and the stock and activity routes use no queue), but the app opens its Redis client at import.
Proposed fix: refuse a `REDIS_HOST` outside `localhost`, `127.0.0.1`, and `::1`, with a test. A staging VPS run still passes, as for PostgreSQL.

**L5: the development target comes from `apps/api/.env` only (S04).**
`developmentTargets` reads that file. A development URL that exists only in the shell is not compared with the benchmark URL. This follows `assertCurrentTestEnvironment` and affects the AC3 check alone. H1, M1, and the `_test` name rule still stop a development database.
Proposed disposition: accepted risk, same as the existing test guard.

## Checked, no issue

- **SQL (D04, D05).** No `$queryRawUnsafe` and no `$executeRawUnsafe`. Values bind as parameters in `fixtures.ts`, `runner.ts`, and `report.ts`. Text that enters SQL comes from constants: the three table names (`FIXTURE_TABLES`, a typed union), the hash salts and the seed, and the `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` prefix. The explainer adds that prefix to the SQL text that Prisma wrote in the same process, never to input. `assertExplainable` refuses a statement that is not SELECT, INSERT, UPDATE, DELETE, or WITH, and `explainReads` refuses a write statement in a read flow.
- **Identity and permission (S01, S10, S20).** The token is a PASETO access token for the benchmark account. Its three keys match the three routes, and `is_system` is false. The flows send no actor or role in a body. The existing 401 and 403 tests of the four routes stay in their modules.
- **Idempotency and integrity (S11, D12–D14, T07, T08).** Each posting builds a new UUID key (`flows.ts`, test "the case builder gives each posting a new UUID key"). Only the replay case reuses a key (test "only the replay case reuses a key"). The runner checks one new movement per posting, balance = start + posted, no negative balance written by the run, and the replay answer equals the first result. The explainer's rollback and the unchanged `stock_movements` count are tests (AC12, AC12b).
- **Data exposure (H04, S03).** The raw JSON and the report hold the host, port, and database name of the target, never the URL, user, or password. The captured SQL is stored as text with `$n` placeholders, without bound values. The fixtures hold synthetic emails and descriptions (ASSUMPTION A3). The fixture accounts have the password `not-a-login`, which is not an argon2 hash, so nobody can log in with them.
- **Configuration (S04, S07, S08).** No secret in code, tests, or fixtures. No new dependency, so `check:audit` is not needed. No new environment variable in `env.ts`: the harness reads `BENCH_PGDATA`, `BENCH_PROFILE`, `DATABASE_URL`, and `REDIS_*` from the process. `LOG_LEVEL=error` is set by the entry before the app loads, so a request log line does not distort latency.
- **No CI start (BR12, AC14).** `rg` finds no benchmark text in `.github/workflows` or `test-parallel.ts`. `bench:large` is the only script that names the benchmark. No `test:k6:*` script exists. No file in `scripts/benchmark/` ends in `.test.ts`.
- **Process execution.** `Bun.spawn` runs `pg_ctl` and `ps` with an argument array and no shell. `BENCH_PGDATA` is an argument, not a command text. The data directory check (AB4) runs at startup and again inside `restartPostgres`, before the spawn.
- **Resources (S22).** The explainer sets `statement_timeout = 120s` inside the write transaction and holds one client from the pool. The runner uses a bounded worker pool (`runBoundedPool`, tested). The load itself is large by design, and it runs only on a guarded local database.
- **Organization scope (S09).** The change adds no tenant boundary and claims no isolation between organizations.

## Amendment 1: trigram index and BR8 report change (T17–T18)

Remediation: none needed. No high, medium, or low finding. Checks below.

**T17, BR8 report change (`report.ts`).** The change narrows a report trigger: the processed-rows ratio now covers `read` cases only and skips plans that touch only `accounts` or `refresh_tokens`. The Seq Scan trigger is unchanged. The code is a pure function over recorded results. It adds no SQL, no process call, no input from outside the recorded run, and no new import except a type. A plan without a scan list does not count as an auth plan, and a scan without a relation does not count as one, so a plan cannot hide from the ratio by missing data. Tests: AC17, AC18, and a test that the Seq Scan trigger still covers a write case.

**T18, migration `20261125103308_logging_activities_trgm`.**
- D01 (additive, no data change): the file holds two `CREATE INDEX ... USING GIN (... gin_trgm_ops)` statements and a comment. It has no `DROP`, `ALTER`, `UPDATE`, or `DELETE`. The orchestrator removed three `DROP INDEX` statements that `migrate diff` proposed for raw-SQL partial indexes (`prqc_reject_replace_one_per_followup`, `prqc_reject_replace_reversal_one_per_followup`, `stock_opnames_one_active_per_warehouse`), because `schema.prisma` does not declare them. Those three indexes stay in place. `migrate deploy` on the development and the test database applied only this migration, and `migrate status` says "Database schema is up to date!".
- D02 (the index has a measured reason): the activity log list and count use `ILIKE '%x%'` on `description` and `email`. The plan test AC19 shows the cause. Before the migration, the two statements ran a Seq Scan on 20,000 rows with 19,996 rows removed by the filter, and the test failed. After the migration, both statements use the trigram index and no Seq Scan remains. The pattern is the one in `backend-database/references/performance.md` (contains → trigram) and the one the `finish_goods` name index already uses. The extension `pg_trgm` exists since `20260708062748_outlet_crud`.
- D06 (naming and Prisma): the index names follow `<table>_<column>_trgm_idx`. `schema.prisma` and the migration agree, so no drift appears.
- Lock impact (plan N6): a plain `CREATE INDEX` takes a SHARE lock on `logging_activities` and blocks writes during the build. The activity log write path is synchronous (`logActivityFor` and `logActivityForTransaction` in `src/lib/activity-logger.ts`), so a request that writes a log waits for the build. `logActivityForTransaction` holds the caller's transaction open during that wait. `logActivityFor` swallows errors but also waits. The block is therefore a short delay, not a failure, when the build is short. The table holds few rows in production (365-day retention). [Guessing] for the production row count: the deploy owner reads it before the deploy. If the table is large, the owner builds the indexes with `CREATE INDEX CONCURRENTLY` outside the migration instead.
- Write cost: two GIN indexes add work to each activity log insert. The insert already maintains three B-tree indexes, and the insert runs inside the request. A GIN index buffers new entries in a pending list, so the cost per row is small, but this is [Likely], not measured here. The benchmark rerun (T20, BR15) measures the stock write flows only, and it does not cover this insert. The cost stays an open observation for the deploy owner.
- Data exposure and access: the change adds no route, no permission key, no column, and no contract change. The indexes hold the same text as the table columns, with the same database access rules.
- The plan test runs in an isolated schema inside one rollback-only transaction on a `_test` database. It leaves no fixture data. The schema name is built from the process id and a timestamp only.


The harness adds no endpoint, so the seven questions apply to the one mutating route that it calls, `POST /api/app/inventory/fg/stock/adjust`, as a client. The route logic and its tests are unchanged.

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /api/app/inventory/fg/stock/adjust (as called by the harness) | ok: the body holds slugs, qty 1, mode IN, a reason, and a key (S10) | ok: a new key per posting; the replay flow resends one key and gets the first result (S11, AC7b) | ok: the token has the write key only for this benchmark account, `is_system` false (S01) | n/a: stock has no owner scope | ok: qty is 1, IN only, so no negative balance (AB3) | n/a: the harness reverses nothing and edits no posted row | n/a |

Abuse cases of the plan: AB1 (development `.env`) and AB2 (remote host with `_test`) have tests, but AB2 has the gap of H1. AB3 (lost stock in the race) has the runner integrity tests. AB4 (wrong cluster restart) has tests for the port, the development port, the missing include, and the missing `postmaster.pid`.

### Coverage (owasp.md)
- Idempotency: found: tested, see "Checked, no issue". Every measured posting has its own key and the replay returns the first result.
- Race conditions: found: parallel postings on one hot item keep balance = start + posted (AC7, AB3). No new check-then-act code in the harness. The fixture loader has no concurrent writer.
- N+1: not found: the runner and loader have no `await` inside a loop over rows. The loops run over a fixed list of tables, cases, or levels. The measured routes keep their own query counts, and T9 records the statement count per flow.
- A01 Access control / API1 / API5 / API7: not found: no route added. The benchmark token holds three keys and no system flag.
- A02 Misconfiguration / API8: found: M1 (shared test database accepted) and L4 (Redis host not checked).
- A03 Supply chain: n/a: no dependency added.
- A04 Cryptography: n/a: no crypto code. The harness mints a token with `encryptAccess`.
- A05 Injection: found: H1 (connection string parameters). Not found for SQL: see "Checked, no issue".
- A06 Insecure design / API6: found: H1 and M1 are guard gaps. The design of the guard (BR1) is sound, and the gaps are in its implementation.
- A07 Authentication / API2: n/a: no login or token change. The fixture accounts cannot log in.
- A08 Data integrity: not found: the integrity checks and the rollback checks are tests. M1 names the destructive `CASCADE` on a shared database.
- A09 Logging and alerting: not found: the harness logs to stdout only, and the app log is set to `error` during a run. No secret is logged.
- A10 Exceptional conditions: found: L1 (unhandled sampler failure). The explainer's `finally` releases the client and rolls back (AC12b).
- API3 Object properties: n/a: no response schema change.
- API4 Resource consumption: not found: bounded pool, `statement_timeout` in the write explain. The load is intended and local.
- API9 Inventory: n/a: no route added. `bench:large` is documented in the entry file, and T13 adds the playbook.
- API10 Third-party APIs: n/a: no outbound call.
