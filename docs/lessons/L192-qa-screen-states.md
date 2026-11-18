# L192 — Black box covers screen states

Date: 2026-11-18 · Area: process · Source: review · Status: active
Keywords: QA, black-box, states, loading, error, ui.md

## Symptom

QA final r1 F1 (medium): the QA report covered only the search-empty state. The loading, load-failed, and empty-tab states of `ui.md` had no black-box case.

## Cause

The QA author derived the cases from the AC rows only. The states in `ui.md` → States are not AC rows.

## Rule

Run black-box cases for the loading, error, and empty states that ui.md names, not only data cases.

## Guard

`docs/qa/README.md` → Black box testing already lists the states. none yet for a check. Follow-up: state rows in `docs/qa/template.md`.

## Evidence

`docs/reviews/2026-11-18-forecast-sales-analytics-qa-r1.md` (F1); BB26–BB28 in `docs/qa/2026-11-18-forecast-sales-analytics.md`.
