# L555 — A development REDIS_DB index outside the parallel worker indexes

Date: 2026-12-12 · Area: tooling · Source: verify · Status: active
Keywords: REDIS_DB, parallel, worker, benchmark, guard, worktree, env

## Symptom

The final verify of termin-tracking S3 had 8 failing API tests in `src/test/scripts/benchmark-*.test.ts`: "Destructive tests require an isolated Redis database". The purchase tests passed.

## Cause

The orchestrator set the worktree `.env` to `REDIS_DB=4` on a private Redis port. The parallel suite gives worker K the index K on 6380. The benchmark guard compares only the index numbers, so worker 4 matched the development index.

## Rule

Give a worktree's development REDIS_DB an index above the parallel test worker indexes, even on another Redis port.

## Guard

The `.env` index moved to 14 and the suite passed (10091). Guard: none yet; fold it into `orchestrator/references/worktree-env.md` step 4.

## Evidence

`/tmp/purchase-termin-tracking-s2s4/verify-s3-final2/api-test.log`; rerun `/tmp/purchase-termin-tracking-s2s4/s3-apitest3.log`; plan ledger row "verify final S3".
