# L077 — Reconcile verification evidence

Date: 2026-11-05 · Area: docs · Source: review · Status: active
Keywords: evidence, verification, status, history, summary, review

## Symptom

CODE review found stale browser and security summaries after a menu search UI follow-up.
A pending verification row also appeared outside its table.

## Cause

New evidence was appended without reconciling the original summary and table boundaries.
Readers could mistake historical placement evidence or pending checks for the current result.

## Rule

Reconcile verification summaries against the latest observed implementation before requesting code review.

## Guard

The menu search UIT includes an evidence reconciliation instruction before CODE review.
Its historical placement rows are labeled superseded, and pending cases remain inside their verification table.
The security evidence identifies the current production file count and distinguishes historical checks.

## Evidence

`docs/reviews/2026-11-05-menu-search-code-branch-r1.md`, findings F4 and F5.
`docs/testing/menu-search-fe-uit.md` and `docs/reviews/2026-11-04-menu-search-fe-security.md` contain the corrected evidence.
