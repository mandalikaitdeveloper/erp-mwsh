# L383 — Pin literal output in a characterization test

Date: 2026-12-04 · Area: review · Source: review · Status: active
Keywords: characterization, mapper, select, include, refactor, toEqual, detail, list

## Symptom

The BE CODE review (#694, slice S1) found that the QC issue and handover characterization tests compared each list row with the detail response. The refactor made both use one mapper, so a wrong mapper change passed both.

## Cause

The test was written after the refactor and took its expected value from the new code path, not from the old output.

## Rule

Pin a characterization test to literal output captured from the old code, never to a second output of one mapper.

## Guard

none yet. The review prompt checks it; `backend-testing` has no line for characterization tests.

## Evidence

`docs/reviews/2026-12-04-datatable-page-size-cap-code-be-r1.md` (S1 F1); fix 209b3abd0 pins output captured from f226fcf88; bite check fails at `apps/api/src/test/qc/issue/issue.service.test.ts:391`.
