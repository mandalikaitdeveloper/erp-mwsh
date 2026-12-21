# L591 — Test a growing sequence with both widths stored

Date: 2026-12-19 · Area: backend · Source: review · Status: active
Keywords: sequence, number, char_length, sort, 999, 1000, BA, generator, mutation

## Symptom

Finding S1-02 (low) of `docs/reviews/2026-12-19-qc-ba-number-photos-code-branch-r1.md`: the AC63 test stored only number 999.
With the order by length removed, the generator still gave 1000, so the test passed.

## Cause

A text sort fails only when a shorter and a longer number exist together. The test stored one number.

## Rule

Test a sequence that grows a digit with the last short and the first long number both stored.

## Guard

`incoming.ba-number.test.ts` → "with 999 and 1000 stored, 1001 follows". Break-run without the order by length: it fails.

## Evidence

The fix commit of CODE branch r1.
