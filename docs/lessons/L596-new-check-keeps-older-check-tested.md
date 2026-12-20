# L596 — A new check must not hide an older check

Date: 2026-12-19 · Area: frontend · Source: review · Status: active
Keywords: check, mask, coverage, test, mutation, slug, size, both

## Symptom

Finding R2-02 (low) of `docs/reviews/2026-12-19-qc-ba-number-photos-code-branch-r2.md`: the new size check refused every failure case of the BA link test.
With the slug check removed, all cases still passed, and an answer with a replaced slug printed.

## Cause

The test cases of the older check also broke the new invariant, so no case reached the older check alone.

## Rule

When a new check refuses the cases of an older check, add a case that only the older check refuses.

## Guard

`use.ba-hold-print.test.tsx` → "a link of another photo" (one size, one replaced slug). Break-run without the slug check: it
fails.

## Evidence

The fix commit of CODE branch r2.
