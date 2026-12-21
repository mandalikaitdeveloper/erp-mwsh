# L592 — Build a legacy fixture within the old contract

Date: 2026-12-19 · Area: backend · Source: review · Status: active
Keywords: fixture, legacy, older, contract, limit, photos, lines, seed

## Symptom

Finding S1-03 (low) of `docs/reviews/2026-12-19-qc-ba-number-photos-code-branch-r1.md`: `seedOlderHold(30, 3)` wrote 10 photos per line.
The old contract allowed 5 per line, so the fixture had a shape that no real decision has.

## Cause

The fixture writes rows directly and bypasses the parse schema. Nothing compared its shape with the old limits.

## Rule

Build a fixture of older data within the limits of the old contract; an impossible shape hides a wrong limit.

## Guard

The two tests use 30 photos over 6 lines, with a comment that names `QC_DECISION_MAX_PHOTOS_PER_DEFECT`.

## Evidence

The fix commit of CODE branch r1.
