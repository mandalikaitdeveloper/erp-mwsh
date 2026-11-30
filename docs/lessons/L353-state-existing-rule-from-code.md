# L353 — State an existing rule from the code line, not from memory

Date: 2026-11-30 · Area: process · Source: review · Status: active
Keywords: design, existing rule, polarity, safety stock, fgForecastActive, module docs, review

## Symptom

DESIGN r2 F16 (high): flow.md said the RM run stores safety stock 0 while FG Forecast is active; the code computes it while active and stores 0 while inactive.

## Cause

The author restated the existing rule from memory and reversed the condition `fgForecastActive ? safetyStockQty(...) : 0`.

## Rule

When a design restates an existing rule, quote its path:line and check the polarity of each condition before the review.

## Guard

AC39 pins the stored values in both modes (`rm-forecast.run.shared.test.ts`); flow.md quotes `rm-forecast.run.shared.ts:160-162`.

## Evidence

`docs/reviews/2026-11-30-issuance-mode-design-r2.md` F16.
