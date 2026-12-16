# L563 — Two backend worktrees cannot run the parallel test runner together

Date: 2026-12-16 · Area: process · Source: execution · Status: active
Keywords: parallel, worktree, test, redis, lock, serial

## Symptom

Setting up the second backend worktree (be2) for S4-2c showed that both worktrees would run `bun run test` at once against one test Redis.

## Cause

The parallel runner takes one run lock on the 6380 test Redis (`apps/api/scripts/test-parallel.ts:255-259`) and refuses a second parallel run, whatever its database.

## Rule

Give a second parallel backend worktree test:serial with its own database and REDIS_DB; the runner locks the 6380 test Redis.

## Guard

The be2 worktree got its own database clone and REDIS_DB and ran only `test:serial` (plan c Execution Context, N12); both tracks finished without a lock refusal.

## Evidence

Plan c ledger row "be2 split"; docs/plans/2026-12-15-item-s4-2c-qc-warehouse-reject.md → N12.
