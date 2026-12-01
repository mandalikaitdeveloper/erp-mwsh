# L370 — Throttle Redis writes inside a long database transaction

Date: 2026-11-30 · Area: backend · Source: security · Status: active
Keywords: redis, transaction, progress, status, lock, worker, import

## Symptom

be security L1 (low): the RM item import worker wrote the Redis status once per batch inside one database transaction that held `FOR SHARE` on the settings row for up to 600 s.

## Cause

A Redis stall inside the transaction would keep the shared lock and block the Forecast Settings save, which times out after 5 s.

## Rule

Inside a long transaction that holds a shared lock, write Redis progress at most once per ten batches.

## Guard

`import.worker.test.ts` asserts at most ceil(batches/10) running-status writes inside the RM transaction. Fold target: `backend-jobs` (writes inside a long transaction).

## Evidence

`docs/reviews/2026-11-30-item-issuance-mode-be-security.md` L1; fix commit 2f1b40ab4.
