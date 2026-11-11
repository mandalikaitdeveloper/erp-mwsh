# L116 — A CHECK bounded the value but not the scale

Date: 2026-11-11 · Area: database · Source: review · Status: active
Keywords: CHECK, decimal, scale, round, precision, D13, quantity, migration

## Symptom

CODE review be r2 of the forecast discontinue plan found F6 (medium, D13). CHECK `discontinue_anchors_quantity_check` bounded the anchor quantity to 999,999,999. It did not bound the scale, so a direct write could store 8 decimals although plan note N10 allows 6.

## Cause

The orchestrator narrowed the rule to 6 decimals but kept the column `Decimal(24,8)`. Its fix spec said that 0.00000001 "stays allowed by the column". It treated the column scale as the rule, so the database no longer enforced the rule (D13).

## Rule

When a rule limits decimals below the column scale, add round(x, n) = x to the CHECK.

## Guard

`.agents/skills/backend-database/references/schema-design.md`, the quantity row of the CHECK table: the line that ends with `(L116)`. The migration test `apps/api/src/test/migration/forecast-discontinue.test.ts` refuses 7 and 8 decimals.

## Evidence

`docs/reviews/2026-11-11-forecast-discontinue-code-be-r2.md` (F6); the be fix commit after `6e89e298` on `feature/forecast-discontinue-be`.
