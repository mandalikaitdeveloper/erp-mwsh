# L038 — Compare UUIDs in lowercase form

Date: 2026-10-26 · Area: backend · Source: review · Status: active
Keywords: uuid, case, lowercase, idempotency_key, createManyAndReturn, ledger

## Symptom

CODE review r1 (slice A, F1): a stock document with `movement_id` "AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA" failed with HTTP 500. The ledger threw "Stock movement insert returned rows out of input order".

## Cause

`postStockEntries` compared the key it sent with the key that `createManyAndReturn` returned, using `===`. PostgreSQL stores a `uuid` in lowercase, and `z.uuid()` accepts uppercase. The same check also broke FG and RM adjust keys in uppercase. Sorting by the raw key could also order the same keys differently in two documents.

## Rule

Lowercase a UUID before you compare or sort it against a value that PostgreSQL returned.

## Guard

Tests in `apps/api/src/test/inventory/stock-condition/stock-ledger.test.ts` → "uppercase idempotency keys (CODE review r1 A-F1)" and the mixed-case race test in `stock-document.race.test.ts`. A skill line follows at the next fold.

## Evidence

Fix `46bdbb1e`; review `docs/reviews/2026-10-26-pos-stock-documents-code-branch-r1-A.md`.
