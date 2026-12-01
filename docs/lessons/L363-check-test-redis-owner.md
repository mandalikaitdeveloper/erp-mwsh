# L363 — Own the test Redis you use

Date: 2026-12-01 · Area: tooling · Source: execution · Status: active
Keywords: redis, 6380, docker, container, test slot, another session, lsof

## Symptom

On 2026-12-01 Redis 6380 and 6379 stopped answering, and `dropdb` failed with `Connection refused`.
`docker ps -a` showed `erp-pr624-redis` and `erp-pr624-redis-default` exited (0) at the same time.

## Cause

The test slot of this branch (Redis 6380, index 9) and its QA runs used Redis containers that
another session had started. When that session stopped them, this branch lost its test Redis.

## Rule

Before a test run, check which process or container owns Redis 6380; use it only when your session owns it.

## Guard

None yet. Check with `lsof -nP -iTCP:6380 -sTCP:LISTEN` and `docker ps --format '{{.Names}} {{.Ports}}'`.
This branch then started its own containers: `rms-qa-redis` on 6391 for QA and `rms-test-redis` on
6380 for the suite. It removes them after use.

## Evidence

Plan ledger, rows `cleanup T17 browser slot` and `env QA final r1 fix slot`.
