# L363 — Check both test Redis ports

Date: 2026-12-01 · Area: tooling · Source: execution · Status: active
Keywords: redis, 6380, 6379, docker, container, test slot, isolation test, lsof

## Symptom

On 2026-12-01 Redis 6380 and 6379 stopped answering, and the next API suite failed
`parallel Redis isolation > writes no key to the shared Redis on 6379 (AC5)` with `Connection is closed`.
`docker ps -a` showed `erp-pr624-redis` and `erp-pr624-redis-default` exited (0) when Docker stopped.

## Cause

The test slot of this branch used Redis containers that this session did not start. They stopped
together with Docker; the cause of the stop is unknown. The isolation test also needs a Redis on
6379, not only the test Redis on 6380.

## Rule

Before an API test run, check that a Redis answers on 6380 and on 6379; the isolation test needs both.

## Guard

None yet. A shared, managed test Redis is correct (`docs/ai-development-flow.md` §6.4): the run lock
and one index per worker protect it. Check with `lsof -nP -iTCP:6380 -sTCP:LISTEN` and the same for
6379. When none answers, start one without persistence on that port, and remove it after the run.

## Evidence

Plan ledger, rows `cleanup T17 browser slot`, `env final verify slot` and `verify backend final`.
`apps/api/src/test/isolation/parallel-redis-isolation.test.ts:62`.
