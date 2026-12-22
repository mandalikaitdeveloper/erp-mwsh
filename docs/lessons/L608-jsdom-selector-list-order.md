# L608 — Filter disabled elements after a jsdom selector list

Date: 2026-12-22 · Area: frontend · Source: execution · Status: active
Keywords: jsdom, querySelectorAll, selector list, disabled, enabled, document order, focus, DS-O04

## Symptom

A UI test of the first field with an error failed: `expected <input data-slot="input" …> to be <button …>`.
The button stands before the input in the document.

## Cause

`querySelectorAll("[a]:not(:disabled), [b]:not(:disabled)")` in jsdom 28.1.0 returns the matches grouped by selector, not in document order.
`:enabled` in the list does the same. The same list without the pseudo-class keeps the document order. A browser always keeps it.

## Rule

In a selector list for querySelectorAll, filter :disabled in code; jsdom returns a list with :not(:disabled) out of order.

## Guard

`firstError` in `apps/web/src/features/qc/use.focus-first-error.ts` filters with `matches(":disabled")`, and a comment gives the reason.
The test "the missing Packing List comes first, before every other error" in `incoming-receive-focus.test.tsx` fails on the wrong order.

## Evidence

The T1 commit `f611f1fde`. A probe on nested elements gave `2,5,1,3` with `:not(:disabled)` and `1,2,3,5` without it.
