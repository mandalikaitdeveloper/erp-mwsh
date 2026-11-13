# L153 — Scope lock assertions to the blocked session

Date: 2026-11-13 · Area: backend · Source: execution · Status: active
Keywords: pg_locks, advisory, flaky, snapshot

## Symptom

Issue #264 reported unrelated advisory locks in a reject posting test.
A focused reproduction also timed out while polling pg_stat_activity inside a transaction.

## Cause

The assertion counted locks across the cluster.
The activity snapshot could omit a connection opened after the first poll.

## Rule

Observe lock owners directly through pg_locks and scope assertions to the blocked session and database.

## Guard

The reject posting test holds an unrelated advisory lock on its observer connection.
It reads current lock owners from pg_locks and selects sessions blocked by the observer.

## Evidence

Issue #264; apps/api/src/test/inventory/fg/stock/reject/reject.service.test.ts:
"the posting transaction takes no advisory lock for the number".
