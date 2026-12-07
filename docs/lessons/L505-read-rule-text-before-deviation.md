# L505 — Read the rule text before calling a design a deviation

Date: 2026-12-07 · Area: review · Source: review · Status: active
Keywords: deviation, A08, rule text, machine check, B1, review, disposition

## Symptom

DESIGN review r2 of F2 kept F1 (A08) open because the r1 fix called `src/lib/recipe-write.ts` "a recorded A08 deviation".

## Cause

The author labeled the move a deviation before reading how the rule row (`rules.md:95`) and its machine check (arch B1) define "business-agnostic": no import of `src/modules/**`.

## Rule

Before labeling a design a rule deviation, read the rule row and its machine check; quote both.

## Guard

This lesson; review dispositions quote the rule row and the check.

## Evidence

`docs/reviews/2026-12-07-item-fg-builder-recipe-design-r1.md` (r2, r3)
