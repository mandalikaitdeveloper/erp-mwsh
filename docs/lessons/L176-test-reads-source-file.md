# L176 — Audit source reads, not only imports

Date: 2026-11-15 · Area: process · Source: review · Status: active
Keywords: audit, import, Bun.file, readFileSync, N9, test-mapping, plan

## Symptom

The T1 phase B1 worker ran `test:migration` and `purchase-index-plans.test.ts` failed with `PrismaClientValidationError: Unknown argument slug`. The plan's N9 table, built from a transitive import audit, had placed this test in T1.

## Cause

The test reads `po.service.ts` with `Bun.file` and runs its list query, so it depends on T16 code without importing it. The audit script followed only `import` statements and test helpers.

## Rule

When you map tests to tasks by imports, also grep the tests for source files read with Bun.file or readFileSync.

## Guard

`feature-plan` ownership rules now hold the line. The plan moves the test to T16 (N9).

## Evidence

The T1 phase B1 continuation report (`/tmp/item-master/T1B1c.out`, section 4) on branch `feature/item-master-be`; the plan N9 update on `feature/item-master`.
