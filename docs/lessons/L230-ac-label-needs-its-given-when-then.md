# L230 — A test that names an AC proves its Given, When, and Then

Date: 2026-11-22 · Area: backend · Source: review · Status: active
Keywords: AC label, test name, Given When Then, T01, coverage, worker report, AC16

## Symptom

CODE review r1 of the be track of the `arrival-sj-document` rework (F1): a file type test carried the label AC16. AC16 is the second arrival after a QC cancel. No test proved its refusal or its file owner.

## Cause

The worker spec listed AC ids without their text. The worker put the id on the nearest test. The orchestrator checked the test names, not each AC text.

## Rule

Quote each new AC text in the worker spec. Before the review, match each AC label to its Given and Then.

## Guard

The fix dispatch quoted AC16 verbatim. Candidate line for `orchestrator` → worker-spec at the next fold.

## Evidence

`docs/reviews/2026-11-20-arrival-sj-document-rework-code-be-r1.md`.
