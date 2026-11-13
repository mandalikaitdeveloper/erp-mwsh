# L162 — Claimed a selection key changed without reading it

Date: 2026-11-13 · Area: frontend · Source: review · Status: active
Keywords: key, fingerprint, selection, planningSelectionKey, claim, ledger, derived, filter

## Symptom

The whole-branch CODE review r1 found that `planningSelectionKey` omits `category_slugs`. The T15 ledger row claimed the key changes with the filter. An open approval dialog or its result could stay on a new filter view.

## Cause

The claim was inferred from `queryParams` carrying the field. `planningSelectionKey` lists its fields one by one (`planning-state.ts:3-8`), and nobody read it. Its test lists every scope field, so a new filter needs a new entry there too.

## Rule

Before you claim a derived key covers a new field, read the key function and extend its test.

## Guard

`planning-state.test.ts` now changes `category_slugs`; `use.recommendation-bulk.test.tsx` checks a key change after approval. Fold the rule into `frontend-route` (URL state) at the next fold.

## Evidence

`docs/reviews/2026-11-13-wo-bulk-approve-selection-code-branch-r1.md`; `apps/web/src/test/forecast/rm/planning-state.test.ts`.
