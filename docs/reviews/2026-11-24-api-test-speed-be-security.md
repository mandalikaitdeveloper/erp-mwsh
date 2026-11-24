# Backend security evidence — API test suite speed (be track, T14)

Skill: backend-security-review (self-review of the `be` track, plan `docs/plans/2026-11-24-api-test-speed.md`, tasks T10–T12, ADR 0010)
Scope: apps/api/src/test/test-environment.ts, apps/api/src/test/test-environment.test.ts, apps/api/src/test/preload.ts, apps/api/src/test/isolation/parallel-database-isolation.test.ts, apps/api/src/test/isolation/parallel-redis-isolation.test.ts, apps/api/scripts/test-parallel.ts, apps/api/scripts/test-parallel.test.ts, apps/api/package.json (`test`, `test:serial`), .github/workflows/sop-gate.yml:254
Findings: 4 low, all accepted with the reason below. No high or medium finding.
Remediation: not needed for a blocker; the four low items are named with their fix and left in place on purpose (see Findings).
Re-review: `bun run --cwd apps/api test:serial src/test/test-environment.test.ts` → exit 0, 20 pass; `bun run --cwd apps/api test:serial scripts/test-parallel.test.ts` → exit 0, 16 pass (the run-lock case connects two real Postgres sessions); `bun run --cwd apps/api test:serial src/test/isolation/` → exit 0, 5 pass; `bun test --parallel=2 src/test/isolation/` → exit 0, 5 pass (worker clones and Redis 6380 indexes); `bun run --cwd apps/api check:conventions` → exit 0, 0 error, 0 warn; `bun run --cwd apps/api typecheck:heap` → exit 0; `bun run check:security -- --base f2ae45ab3 --head HEAD` → exit 0. Commits reviewed: `685329d21`, `0bd2cc61a`, `70e43671e`.
Status: PASS

## What can be destroyed, and what stops it

The change adds the only code in the repo that drops databases on every run. The blast radius is the review.

- **Target derivation.** `planParallelRun` builds every name from `DATABASE_URL` of `.env.test`, never from an argument. `assertTestEnvironment` runs first and requires `NODE_ENV=test`, a `postgres:` scheme, a name matching `/_test(?:$|_)/`, and a target that differs from `.env` `DATABASE_URL` by host, port, and pathname (`AC7`). `isLocalTestDatabaseUrl` then requires `localhost` or `127.0.0.1`, port 5432, a user, and no option beyond `?schema=public` (`AC11`). A remote host, another port, another scheme, or the development database stops the script before the first connection.
- **Destructive statements.** `cloneStatements` writes exactly three statements per worker: `DROP DATABASE IF EXISTS`, `CREATE DATABASE ... TEMPLATE`, and `ALTER DATABASE ... SET synchronous_commit = off`. The template itself is never dropped. `durabilityStatement` only sets `synchronous_commit` on the template. A test asserts that no statement contains `fsync`, `full_page_writes`, `ALTER SYSTEM`, or `TABLESPACE`, so the server and the other databases keep their durability (`BR7`, `AC9`).
- **Identifier injection.** Every identifier is quoted through `quoteIdentifier`, which doubles a `"`; a test covers the name `we"ird_test`. No statement is built from a shell string, and the name came from a URL that passed the `_test` rule.
- **No unsafe SQL.** The advisory lock and the probes use `client.query(text, values)` with `pg_try_advisory_lock(hashtext($1)::bigint)`. No `$queryRawUnsafe`, no interpolation into SQL text.
- **Concurrency.** The run holds a session advisory lock on the `postgres` maintenance database, keyed by the test database name, and releases it in `finally` (`AC10`, `N5`). A second concurrent run refuses with exit 1 instead of dropping a clone under a running worker. A test proves the refusal with two real sessions and the release.
- **Redis.** The test Redis is a separate server on port 6380, loopback only. The wrapper PINGs it once and stops with the start command when it does not answer (`AC5b`). It writes no key. The worker index is `BUN_TEST_WORKER_ID`, so a flush in `setup.ts` clears one index of 6380 and never index 0 of the shared Redis on 6379 or the development index (`BR3`, `AC5`, `AC8`).
- **Child processes.** `Bun.spawn` takes an argv array, not a shell string, so no argument is re-parsed. The child gets `process.env` plus the parsed `.env.test`, with `DATABASE_URL` pinned to the guarded template. Nothing is written back to a file. `stdout` and `stderr` inherit the terminal.
- **Secrets.** No log line and no error message prints a password: the startup line prints the database name, the Redis host, the port, and the worker count only. `maintenanceDatabaseUrl` keeps the user and password of the guarded URL in memory only, and clears the query string. `.env.test` is read by `Bun.file`, never written.
- **CI.** `.github/workflows/sop-gate.yml:254` now runs `bun run test:serial`, so CI keeps today's single-worker command and does not need the 6380 server or `CREATEDB` (`A3`). The parallel path is a developer command only.

## Findings

| # | Severity | Finding | Why it stays |
|---|---|---|---|
| F1 | low | With no `apps/api/.env`, `developmentTargets` returns nothing and the "differs from the development database" check is skipped. | The `_test` name rule still refuses any database whose name has no `_test`, so the remaining risk is a development database deliberately named `*_test*`. A developer without `.env` has no development target to protect. Fix later: require `.env` or refuse when it is missing. |
| F2 | low | `bun x prisma migrate deploy` resolves the local binary; if it were missing, Bun would fetch a package from the registry. | The command matches the documented local setup in `AGENTS.md`, and `prisma` is a direct dependency of `apps/api`, so the local binary resolves. Fix later: spawn `node_modules/.bin/prisma` directly. |
| F3 | low | The advisory lock uses `hashtext(name)::bigint`, a 32-bit key. A collision with another user of advisory locks would make the run refuse. | The failure is closed: the run exits 1 with "another parallel test run holds the lock". No data is written. Fix later: use a namespaced two-key form. |
| F4 | low | `assertTestRedis` probes without `REDIS_PASSWORD`, so a password-protected test Redis would report "not reachable". | Port 6380 runs without `requirepass` here. The failure is closed and prints the start command. Fix later: pass `REDIS_PASSWORD` to the probe. |

## Coverage (owasp.md)

- **Idempotency (S11, T08):** not found — the change adds no request, no money, no stock, and no document POST. It is test infrastructure plus a script. The `idempotency_key` lifecycle is untouched.
- **Race conditions:** not found as a defect — the one race that matters (two runs at once) is refused by the session advisory lock, proven by a test with two real sessions (`AC10`). The clone step is sequential on purpose: `CREATE DATABASE ... TEMPLATE` fails while another session is connected to the template, so parallel DDL would race. Peak connections stay bounded because the wrapper uses one maintenance connection.
- **N+1:** n/a — no request path, no row loop with `await`. The wrapper issues a fixed number of statements: 3 per worker plus one.
- **A01 Broken Access Control / API1 / API5:** n/a — no route, no permission key, no token, no middleware changed. The guard only narrows what a test process may reach. Tenant isolation: n/a (S09).
- **A02 / API8 Security Misconfiguration:** not found — no CORS, header, body limit, or debug route changed. The new script runs only on a developer machine: `NODE_ENV=test`, loopback Postgres, loopback Redis. `test:serial` (CI) keeps the old targets and writes to no new database.
- **A03 Software Supply Chain / API10:** not found — no dependency added or moved; `bun.lock` and `package.json` dependencies are unchanged. Only the two script entries changed.
- **A04 Cryptographic Failures:** n/a — no secret handling, hashing, or token change. The script passes the test `DATABASE_URL` to a child process of the same user, as `prisma` already did.
- **A05 Injection:** not found — quoted identifiers, parameterized lock query, argv spawn. No user text reaches a log header or a SQL string. The only free-form input is `--workers`, parsed as an integer in 1..16 and refused otherwise.
- **A06 Insecure Design:** not found — the design keeps one owner per target (a clone per worker, an index per worker), and the destructive step is bounded by a name that a guard derived, not by a caller.
- **A07 / API2 Authentication Failures:** n/a — no login, refresh, or session code changed.
- **A08 Software or Data Integrity Failures:** not found — the clone is a full copy of the migrated template, taken after `prisma migrate deploy` exits 0. A failed migration stops the run before any clone. Activity log, immutable posted records, and the missing outbox (J02) are untouched.
- **A09 Security Logging and Alerting / API9:** not found — the script prints the target, the worker count, and the exit code; no secret, no personal data. No public route added, so the inventory in `docs/integration/openapi.v1.json` is unchanged.
- **API3 Broken Object Property Level Authorization:** n/a — no request body, no response DTO.
- **API4 Unrestricted Resource Consumption:** not found — `--workers` is capped at 16 (10 cores on this machine), each worker holds at most the Prisma pool (10 + 5 advisory connections), and the wrapper holds one connection. The cap keeps the total under the 100-connection server limit (`AC1`).
- **API6 Unrestricted Access to Sensitive Business Flows:** n/a — no flow endpoint.
- **API7 SSRF:** not found — the only outbound connections are `localhost:5432` and `127.0.0.1:6380`, both checked as loopback before use (`AC11`).

## Known blocker outside this review

The full `--parallel` suite is red for a defect that this review does not cover and that test code cannot fix: Bun 1.3.14 `--parallel` implies `--isolate`, and under `--isolate` a module with top-level await never finishes evaluating. `apps/api/src/lib/oidc-signing.ts:95` (`export const oidcSigning = await …`) is in the import graph of the oidc and auth test files, so 152 tests fail with `Cannot access 'oidcSigning' before initialization`. Evidence: the same folder passes serial (261 pass), the same single file fails with `--isolate`, and a standalone two-file spike reproduces it with no repo code. This evidence file covers the security of the guard and the wrapper only; it is not a claim that the branch is green.
