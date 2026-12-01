# L363 — Check both test Redis ports

Date: 2026-12-01 · Area: tooling · Source: execution · Status: active
Keywords: redis, 6380, 6379, docker, container, test slot, isolation test, PING, lsof

## Symptom

On 2026-12-01 Redis 6380 and 6379 stopped answering. `docker ps -a` showed `erp-pr624-redis` and
`erp-pr624-redis-default` exited (0) when Docker stopped. The next full API suite failed
`parallel Redis isolation > writes no key to the shared Redis on 6379 (AC5)` with `Connection is closed`.

## Cause

The test slot of this branch used Redis containers that this session did not start. They stopped
together with Docker; the cause of the stop is unknown. The isolation test also needs a Redis on
6379, not only the test Redis on 6380.

## Rule

Before a full parallel API suite, send PING to Redis on 6380 and on 6379; the isolation test needs both.

## Guard

None yet. A shared, managed test Redis is correct (`docs/ai-development-flow.md` §6.4): the run lock
and one index per worker protect it.

A scoped serial run (`bun run test <path>`) uses the host, port, and index of `.env.test`
(`apps/api/scripts/test-parallel.ts:308-309`). A parallel worker K uses index K
(`apps/api/src/test/preload.ts:13`), and `flushRedis` empties the index of its run
(`apps/api/src/test/setup.ts:230-232`). So never run a serial run on the index of a running worker.

For a full parallel suite:

1. Read `REDIS_HOST` from `.env.test`. Both probes use this host, like the runner
   (`test-parallel.ts:316`) and the isolation test (`parallel-redis-isolation.test.ts:71-76`).
2. Find the process on each port with `lsof -nP -iTCP:6380 -sTCP:LISTEN`, and the same for 6379.
3. Send `PING` to that host on 6380 and on 6379, and expect `PONG`.
4. When a port has no Redis, start a temporary Redis without persistence on it.
5. Send `PING` again. Start the suite only after `PONG`.
6. After the run, stop only that temporary Redis, and only when no other run uses it.

## Evidence

Plan ledger, rows `cleanup T17 browser slot`, `verify backend test run 2`, `env final verify slot`
and `env control Redis`. `apps/api/src/test/isolation/parallel-redis-isolation.test.ts:62`.
