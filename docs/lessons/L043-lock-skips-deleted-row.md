# L043 — A FOR UPDATE lock skips a row deleted while it waited

Date: 2026-10-26 · Area: backend · Source: review · Status: active
Keywords: FOR UPDATE, deleted, P2003, foreign key, race, read then lock

## Symptom

Plan 2 CODE review r1 slice A F1: a client save that adds a trashed outlet answered 500 with P2003 (`integration_stock_locations_outlet_id_fkey`) when outlet clean deleted that outlet while the save waited on its lock.

## Cause

`applyStockOutlets` read the outlet ids without a lock, then ran `SELECT ... WHERE id IN (...) FOR UPDATE`. Under READ COMMITTED, a row deleted by the transaction the lock waited on is not returned. The code checked only the rows that came back, so the insert used an id that no longer existed.

## Rule

After locking ids from an earlier unlocked read, check that every id came back; answer 404 for the missing ones.

## Guard

Held-lock test `integration-client.race.test.ts` "a trashed outlet that clean deletes while the save waits on its lock answers 404". A line in `backend-database` follows at the next fold.

## Evidence

`docs/reviews/2026-10-26-pos-stock-documents-plan2-code-r1-A.md` F1; the r1 fix commit.
