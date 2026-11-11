# L103 — List only files with a caller

Date: 2026-11-11 · Area: process · Source: review · Status: active
Keywords: feature-plan, Files, dead code, unused component, caller, codegraph callers, PoChargeScopeSummary

## Symptom

Plan task T11 listed `po-charge-scope-summary.tsx`. The builder added a "Diskon" line there. The component has no caller, so the line never renders. CODE review r4 reported it.

## Cause

The plan author took the file from a directory listing and from the name. No caller check ran. L055 covers renamed labels and removed symbols, not unused files.

## Rule

Before a plan lists a component file, check that the component has a caller.

## Guard

none yet (fold into `feature-plan` → Ownership rules, next to L055: run `codegraph callers <symbol>` for each listed component).

## Evidence

`docs/reviews/2026-11-10-po-discount-code-branch-r4.md` F1 (accepted risk).
