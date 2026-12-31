# L703 — Check short scroll ranges for collapsing headers

Date: 2026-12-31 · Area: frontend · Source: review · Status: active
Keywords: sticky, header, scroll, compact

## Symptom

A short PO detail page reopened its summary after the header collapsed.

## Cause

The collapse reduced the maximum scroll position below the expansion threshold.

## Rule

Check the remaining scroll range before a sticky header collapses.

## Guard

The browser verification matrix checks short pages. The PO navigation test checks both scroll ranges.

## Evidence

See `docs/reviews/2026-12-31-po-draft-header-jitter-code-branch-r1.md` and `po-detail-navigation.test.tsx`.
