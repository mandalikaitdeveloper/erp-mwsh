# L252 — Exclude receive-corrected lots from count controls

Date: 2026-11-23 · Area: frontend · Source: review · Status: active
Keywords: qc, lot, count, receive-correction, incoming

## Symptom

The branch CODE review found that RECEIVE-corrected lots remained eligible when `counted_at` was null. The API rejects those count requests.

## Cause

The UI treated `counted_at` as the only countability condition.

## Rule

Filter RECEIVE-corrected lots from count controls as well as counted lots.

## Guard

`incoming-forms.test.ts` checks the helper; `incoming-count-dialog.test.tsx` and `incoming-detail.test.tsx` check the two screens.

## Evidence

Review: `/tmp/qc-count-decision-ux/branch-fe-incoming-r1-out.txt`, finding inc-F1.
