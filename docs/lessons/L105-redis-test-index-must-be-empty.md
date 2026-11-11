# L105 — Check a Redis index before use

Date: 2026-11-11 · Area: tooling · Source: execution · Status: active
Keywords: REDIS_DB, redis-cli, dbsize, test slot, flush, orchestrator O3, worktree

## Symptom

The orchestrator set `REDIS_DB=5` for the track test slot. `redis-cli -n 5 dbsize` then printed 9. The API tests flush their index.

## Cause

The index was picked as "a free number". Another session on this machine used it. Nothing in O3 asks for the check.

## Rule

Before you assign a `REDIS_DB` test index, run `redis-cli -n <n> dbsize` and use it only at 0.

## Guard

none yet (fold into `orchestrator` O3 step 2 and `start-feature` step 2B).

## Evidence

Plan `Environment per track`: index 6 for tests and 4 for development; "Redis index 5 was not used".
