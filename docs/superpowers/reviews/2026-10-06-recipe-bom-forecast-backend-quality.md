# Recipes BOM Forecast — backend code review

Date: 2026-10-06. Branch `feature/recipe-bom-forecast`. Reviewed range
`bc0675a4..d8276e59` (merge-base `main` to head), production files under
`apps/api/src/modules/application/forecast/recipe/` and
`packages/shared/src/forecast/recipe/`.

Skills: backend-code-review; backend-type-safety; backend-service;
backend-controller-routes; rbac-permissions

## Code Review Summary

✅ No critical issues found.

Found 3 suggestions for improvement:

## 🟡 Suggestions (Should Consider)

### 1. Index-based period alignment in `accumulateBomAllocation`

FilePath: `apps/api/src/modules/application/forecast/recipe/recipe-bom.utils.ts` line 117

`accumulateBomAllocation` matches allocation periods to total periods by array
index. Both call sites currently build the period arrays with identical
`shiftMonth` order, so it is correct today, but a future change to either
period construction would silently misalign totals.

#### Suggested Fix
Match by `` `${month}|${year}` `` key, or assert the period key equality before
adding, so the coupling is explicit.

### 2. Duplicate FG read in material detail

FilePath: `apps/api/src/modules/application/forecast/recipe/materials/materials.service.ts` line 48

`fGRecipeItem.findMany` selects FG identity through the recipe relation, then
`loadBomProjection` performs a second `finishGood.findMany` for the same ids to
obtain `FG_SELECT` fields. Both are batched, so there is no N+1, but it is one
redundant query per request.

#### Suggested Fix
Optionally accept an identity map into `loadBomProjection`, or return identity
on the projection entry, to reuse the single read.

### 3. Shared missing-amount object reference

FilePath: `apps/api/src/modules/application/forecast/recipe/recipe.service.ts` line 12

`MISSING_BOM_AMOUNT` is a module-level object reused across every missing period
and ingredient. It is never mutated, but a shared mutable reference in a
response graph is easy to mutate by accident later.

#### Suggested Fix
Freeze it (`Object.freeze`) or return a fresh `{ available: false, value: null }`
per entry.

## ✅ What's Good

- Layer direction is clean: controller is thin, service owns Prisma and the
  repeatable-read transaction, `recipe-bom.*` helpers stay database-agnostic and
  accept the caller's transaction client.
- Every new route declares explicit `requirePerm`; the commercial field is
  omitted from the payload rather than hidden client-side, and the shared
  contract is a strict discriminated union.
- Raw RM-stock SQL is parameterized via `Prisma.sql`; no dynamic identifiers or
  unsafe raw calls.
- Decimal arithmetic runs to the wire boundary and rejects overflow with a
  Bahasa Indonesia `BadRequestError`; missing vs zero is modeled explicitly.
- Batched reads keep query count flat (asserted 1 vs 20 FG); no per-FG queries.
- RED/GREEN coverage exists for math, projection parity, list enrichment,
  material aggregation and route status codes.

## Spec-compliance review

| Spec acceptance | Where satisfied | Status |
| --- | --- | --- |
| 2/7 Forecast parity, missing vs zero | `recipe-bom.shared.test.ts`, `recipe-bom.service.test.ts` | Pass |
| 3 Forecast × quantity × size | `recipe-bom.utils.test.ts` | Pass |
| 4 Duplicate lines aggregate once | `materials.service.test.ts` | Pass |
| 5 Decimal before display rounding | `recipe-bom.utils.test.ts` | Pass |
| 6 Horizon 1/4 and period alignment | `recipe-bom.service.test.ts`, `materials.service.test.ts` | Pass |
| 8 Stock excludes future snapshots, one per location | `materials.service.test.ts` | Pass |
| 9 Route 200/401/403/404/422 + shared Zod parse | `materials.routes.test.ts` | Pass |
| 11 Existing Recipes CRUD/import/export pass | `recipe.routes.test.ts`, `recipe.service.test.ts` | Pass |

## Verification evidence

- API `bun run check`: 0 conventions, 21 architecture tests pass.
- API `tsc --noEmit`: exit 0.
- API `src/test/forecast/recipe/`: 118 passed, 0 failed.
- `bun run check:security`: PASS.

## Gate decision

Suggestions 1–3 are non-blocking and do not affect current behavior. Applying
them is optional; awaiting the required quality-review go-ahead before any fix.

## Closure update — 12:00 WIB

User explicitly resumed remaining BE scopes. Proceeded from this quality checkpoint;
optional suggestions 1–3 deferred, with no production refactor. Fresh verification
and final task reconciliation live in
`2026-10-06-recipe-bom-forecast-verification.md`.
