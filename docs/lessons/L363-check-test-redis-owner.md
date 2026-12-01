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

None yet. The slot rules belong to `docs/ai-development-flow.md` §6.4. They set the Redis index per
worktree, one runner per database and index pair, and the owner row in the ledger. Before any run starts, confirm
its effective Postgres target and Redis host, port, and index. `.env.test` values win, and a variable
that `.env.test` lacks comes from the environment (`apps/api/scripts/test-parallel.ts:309`). A
parallel worker K uses index K (`apps/api/src/test/preload.ts:13`), and `flushRedis` empties the index
of its run (`apps/api/src/test/setup.ts:230-232`). Keep a serial run off every index of a parallel
suite on the same Redis, whichever run starts first.

This lesson adds one check before a full parallel suite:

1. Read `REDIS_HOST` from `.env.test`.
2. Find the process on port 6380 with `lsof -nP -iTCP:6380 -sTCP:LISTEN`. Check that it is the
   managed test Redis or a Redis that you started for this run.
3. Send `PING` to that host on port 6380.
4. Send `PING` to that host on port 6379.
5. Check that each port answers `PONG`.
6. If a port gave no `PONG`, start a temporary Redis without persistence on it. Then repeat steps 3 to 5.
7. After the run, stop only a temporary Redis that you started, and only when no other run uses it.

## Evidence

Plan ledger, rows `cleanup T17 browser slot`, `verify backend test run 2`, `env final verify slot`
and `verify control Redis`. `apps/api/src/test/isolation/parallel-redis-isolation.test.ts:62`.
