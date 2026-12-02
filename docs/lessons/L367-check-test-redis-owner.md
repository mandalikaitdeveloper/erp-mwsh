# L367 — Check both test Redis ports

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

Before a full parallel API suite, confirm that the test Redis answers on 6380 and a Redis on 6379.

## Guard

None yet. Follow-up: put a two-port check into `backend-testing`, with its own review. Until then,
`docs/ai-development-flow.md` §6.4 owns the slot rules: the Redis index per worktree and one runner per
database and index pair. A `PONG` alone does not show which Redis answered. Match the server to the
managed test Redis, like the integration run (plan ledger, row `env O7 disposable parallel slot`).

## Evidence

Plan ledger, rows `cleanup T17 browser slot`, `verify backend test run 2`, `env final verify slot`
and `verify control Redis`. `apps/api/src/test/isolation/parallel-redis-isolation.test.ts:62`.
The po-number-format O7 baseline met it again on 2026-12-02 (plan `2026-12-02-po-number-format.md`, row "baseline O7"); its twin lesson merged here.
