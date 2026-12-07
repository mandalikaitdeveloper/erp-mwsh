# L397 — A refined shared request schema needs an unrefined base export

Date: 2026-12-01 · Area: process · Source: execution · Status: active
Keywords: superRefine, refine, extend, FF02, base-schema, contract-lock, zod4

## Symptom

The fe-3 worker of the unit conversion plan stopped before T16. Zod 4 refused `.extend()` on `RequestCreateUnitConversionSchema`: "Cannot overwrite keys on object schemas containing refinements; use safeExtend instead".

## Cause

The contract lock exported only the refined create and update schemas. FF02 builds each form from `RequestXBaseSchema.extend()`, and a form with string inputs cannot use `safeExtend`. The phase B spec did not name FF02.

## Rule

When a contract lock refines a request schema, also export its unrefined base for the FF02 form.

## Guard

`unit-conversion.schema.test.ts` asserts that the base schemas accept `.extend()` (commit ca9c018e8). The rule line in `.agents/skills/feature-plan/SKILL.md` → Task rules, rule 2 (records task T21).

## Evidence

fe-3 report (dispatch ctx_dc00259d0c12, Outcome failed) and the contract follow-up ca9c018e8 in the ledger of `docs/plans/2026-12-01-uom-conversion.md`.

2026-12-04: the PLAN reviewer of the QC sampling standard found F19. The lock task cited L397 and named no base export and no test. A plan names both in the lock task (`docs/reviews/2026-12-04-qc-sampling-standard-plan-r1.md`).
