# L113 — Grep guard tests before naming cache keys

Date: 2026-11-11 · Area: frontend · Source: execution · Status: active
Keywords: invalidateQueries, query key, cache, forecast-rm, run, guard test, plan, invalidate

## Symptom

Plan N6 told the fe worker to invalidate `["forecast-rm"]` from the FG delete and restore hooks. Three tests in `apps/web/src/test/forecast/rm/use.source-cache.test.tsx` failed: the FG actions must keep the RM forecast run status.

## Cause

The plan author grepped the hooks that use the keys, not the tests that assert which keys stay valid. A broad key also invalidates a child key that a guard test protects.

## Rule

Before a plan names query keys to invalidate, grep the tests that assert those keys stay valid.

## Guard

None yet in a skill. The fe worker split the helper (`apps/web/src/lib/rm-cache.ts`) and the guard test stays green. Fold the rule into `feature-plan` discovery or `frontend-api-client` at the next lessons fold.

## Evidence

Plan ledger row `build T5`; worker report of the fe track; `apps/web/src/test/forecast/rm/use.source-cache.test.tsx:26-36`.
