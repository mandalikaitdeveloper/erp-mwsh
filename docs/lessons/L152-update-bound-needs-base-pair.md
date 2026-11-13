# L152 — A different update bound is a base pair, not an update schema

Date: 2026-11-13 · Area: backend · Source: review · Status: active
Keywords: H01, RequestUpdate, derived, partial, extend, shared schema, base pair, update, limit, max

## Symptom

The CODE review of `feature/rm-supplier-array-limit` (be r1, F1) refused `RequestRMUpdateSchema`, exported from `packages/shared/src/inventory/rm/rm.schema.ts` as `RequestRMSchema.partial().extend({ suppliers })`.

## Cause

The update needed a supplier row cap (50) that differs from the create limit (5). The design wrote "the RM update gets its own request schema", and two DESIGN rounds passed it. H01 forbids a derived `RequestUpdate*` export: the consumer derives the update body inline.

## Rule

When an update needs a bound that differs from the create, export a base pair for that field only and derive the update body inline in the route.

## Guard

`backend-code-review` checklist row H01 (review). No machine guard: R005 checks only the schema and DTO pair. Example: `RequestRMSupplierRowsSchema` + `rm.route.ts` `RequestRMSchema.partial().extend({ suppliers: RequestRMSupplierRowsSchema.optional() })`.

## Evidence

`docs/reviews/2026-11-13-rm-supplier-array-limit-code-be-r1.md` F1; the fix commit follows `3980f37c`.
