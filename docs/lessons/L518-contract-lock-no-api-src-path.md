# L518 — Keep apps/api/src out of the contract lock task

Date: 2026-12-09 · Area: process · Source: review · Status: active
Keywords: contract, lock, plan, migration, test, setup, ownership

## Symptom

The PLAN review r1 of item S3b-1 found that the contract task T4 listed `apps/api/src/test/migration/*.test.ts` and
`apps/api/src/test/setup.ts`. The S8 plan had the same rows.

## Cause

The plan author copied the S8 contract row, which put the migration test in the lock. `docs/ai-development-flow.md`
§6.2 step 2 says the lock writes nothing under `apps/api/src/`.

## Rule

A contract-lock task lists no path under `apps/api/src/`, tests included; the first be task writes them.

## Guard

The PLAN review checks the contract row against flow §6.2 (`.agents/prompt-review.md`, PLAN stage). Plan S3b-1 moves
the migration test and the setup deletes to T30.

## Evidence

`docs/reviews/2026-12-09-item-s3b-rm-recommendation-plan-r1.md` F1; fix commit `126ea0d70`.
