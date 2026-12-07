# L501 — A new Prisma back relation changes the count type of the other model

Date: 2026-12-07 · Area: backend · Source: execute · Status: active
Keywords: prisma, relation, back relation, CountOutputType, _count, contract lock, typecheck, caller

## Symptom

The F1 contract lock (`feature/item-recipe-line-unit`, T4) added `production_recipe_lines.unit_id` with an FK to `units`.
The API type check then failed in `master/unit/unit.service.ts:162,188` (TS2345), a file the plan did not list as a lock caller.

## Cause

Prisma requires the back relation `Unit.production_recipe_lines`. It adds a key to the generated `Prisma.UnitCountOutputType`.
`isUsed(counts: Prisma.UnitCountOutputType)` receives a `_count` select without that key, so it no longer type-checks.
The plan checks grep callers of the changed table, not of the referenced model's generated types.

## Rule

Before a plan adds an FK to an existing model, grep `<Model>CountOutputType` and `_count` uses of the referenced model, and list each hit as a lock caller.

## Guard

None yet. Check: `rg -e "UnitCountOutputType" -e "_count" apps/api/src` for the referenced model before the plan commit.

## Evidence

Worker question at T4 (Orca run `run_8c7ad092fe71`, 2026-12-07). The plan N3 now lists the caller, and T7 fixes it with a type-only change.
