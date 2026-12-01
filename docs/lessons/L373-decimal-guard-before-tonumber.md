# L373 — Guard Decimal before toNumber

Date: 2026-12-01 · Area: backend · Source: review · Status: active
Keywords: Decimal, toNumber, MAX_SAFE_INTEGER, precision, clone, overflow, 2^53, Prisma.Decimal

## Symptom

CODE review be r1 found three medium defects near `Number.MAX_SAFE_INTEGER`. A safety part of
9,007,199,254,740,991.499954 became …991.5, so a valid value answered 400 (BA1, BB1). The BOM
product rounded before the floor (BA2). The guard compared after `toNumber`, so …991.01 passed (BB2).

## Cause

`Prisma.Decimal` keeps 20 significant digits by default. A sum near 2^53 with six decimals needs
more. `toNumber()` rounds to the nearest double, so a guard after it sees an in-range value.

## Rule

Compare a Decimal with the safe-integer bound before you call toNumber.

## Guard

Two computations need more than the 20 significant digits of the default `Prisma.Decimal`:

- The Model safety part S and the M1 read need up to 38 digits for their column ranges
  (`apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts:65`). The module uses a
  precision-40 clone in `resolveModelSafety`.
- A BOM product at or below the bound needs up to 22 digits
  (`apps/api/src/lib/planning/recipe-bom.utils.ts:12`). These are 16 whole digits and 6 recipe decimals.

`toWireNumber` in `apps/api/src/lib/planning/recipe-bom.utils.ts` checks the Decimal magnitude
before `toNumber()`. The `large_value` cases of `apps/api/src/test/golden/rm-model-safety.json`
and the route tests cover both reads.

## Evidence

`docs/reviews/2026-11-30-rm-model-safety-code-be-r1.md` (BA1, BA2, BB1, BB2), fix-1 `0ecfacd9c`,
approval in `docs/reviews/2026-11-30-rm-model-safety-code-be-r2.md`.
