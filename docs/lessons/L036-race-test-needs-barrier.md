# L036 — Race tests need a barrier

Date: 2026-10-23 · Area: backend · Source: review · Status: active
Keywords: race, Promise.all, barrier, lock, T07, mutation

## Symptom

CODE r3 F1: the cross-supplier idempotency test sent two requests with `Promise.all` and passed. The second request could read the key after the first committed. Then the code without the key lock also returned `[201, 409]`, and the test proved nothing.

## Cause

`Promise.all` starts requests together but does not make them overlap inside the critical section. A race test needs a barrier that holds both requests in flight. A mutation check (L009) then shows that it fails without the guard.

## Rule

Hold a lock until every racing request waits, then release; prove the test by removing the guard.

## Guard

The barrier in `apps/api/src/test/purchase/po/candidates/buckets.routes.test.ts` (RM row lock held until both requests wait in `pg_stat_activity`), and L009 for the mutation check. Follow-up (docs branch): name the barrier in the race section of `backend-testing`.

## Evidence

`docs/reviews/2026-10-23-po-negotiated-rate-code-branch-r3.md` F1; commit `51a825f8` (mutation-checked: removing the key lock gives 422).
