# L610 — Put the label before a long value in an activity log text

Date: 2026-12-22 · Area: backend · Source: review · Status: active
Keywords: logActivity, activity-log, 255, truncate, act-as, prefix, label, description

## Symptom

CODE be r1 C3 and r2 C1 and C2 (medium, low): in act-as, the log of a receipt with an SJ number of 100 characters lost its mark "(nomor internal)".

## Cause

`activity-logger.ts` puts the act-as prefix first and cuts the description at 255 characters. The mark stood last, after a long user value.

## Rule

In an activity log text, put the label before the user value, and fit 255 characters with the act-as prefix.

## Guard

The act-as tests with 100-character numbers in `apps/api/src/test/qc/incoming/incoming.internal-sj.receive.test.ts` and `incoming.internal-sj.replace.test.ts`. The helper `fittingActivity` in `incoming.controller.ts` picks the first text that fits.

## Evidence

`docs/reviews/2026-12-22-qc-auto-sj-code-be-r2.md`; both new tests failed before the fix `47eda2674`.
