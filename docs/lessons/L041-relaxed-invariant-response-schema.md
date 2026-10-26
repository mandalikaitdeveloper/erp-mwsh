# L041 — Relax response schemas with the invariant

Date: 2026-10-26 · Area: backend · Source: review · Status: active
Keywords: invariant, negative, min-zero, response, schema, BR19, 502

## Symptom

CODE review r1 (slice B, F1): the outlet stock view would answer "ApiClientError(502)" for a negative GOOD balance. `FGStockBalanceQuantitySchema` still had `.min(0)` after the migration allowed a negative GOOD balance.

## Cause

The design and the plan listed the database CHECK and the reader SQL filters (BR19) but not the shared response schemas that encode the same bound. The web app parses responses with those schemas.

## Rule

When a change relaxes a stored invariant, grep @erp/shared response schemas for the old bound and relax them too.

## Guard

Shared tests "a negative GOOD balance from a stock document parses…" in `packages/shared/src/outlet/stock/stock.schema.test.ts` and `packages/shared/src/inventory/fg/stock/stock.schema.test.ts`; BR19 backend tests parse with the response schema. A skill line follows at the next fold.

## Evidence

Fix `46bdbb1e`; review `docs/reviews/2026-10-26-pos-stock-documents-code-branch-r1-B.md`.
