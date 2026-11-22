# L217 — Screen AC needs a UI test

Date: 2026-11-22 · Area: process · Source: browser · Status: active
Keywords: AC20, UI test, rendered value, po_coverage, Dalam QC, black box

## Symptom

Live walkthrough Q4: AC20 asks the PO detail, Tracking, and QC Incoming to show the same four quantities. Tracking had no "Dalam QC" column. QC Incoming showed no quantities. Every gate was green.

## Cause

The plan mapped AC20 to `tracking.quantities.test.ts`, which compares the three API reads. No UI test asserted the rendered values on Tracking and QC Incoming. The browser walkthrough had not run before the first push.

## Rule

Prove each screen AC with a UI test of the rendered value; an API test alone missed the screen.

## Guard

UI tests for the four quantities on the Tracking items table and the QC Incoming detail (`incoming-lots.test.tsx`, tracking detail tests). Owner skill line: none yet (next lessons fold into `feature-plan` Verification rules and the QA black box checklist).

## Evidence

Fix `1a87281bd`; QA report finding Q4; screenshots `.design-board/qa/receipt-flow/shots/28-retest-tracking-quantities.png`, `30-retest-qc-incoming.png`.
