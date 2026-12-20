# L600 — Five review slices of a stock change found nothing, and a stronger model found twelve

Date: 2026-12-17 · Area: review · Source: review · Status: active
Keywords: codex, zero findings, slice, stock, model, approval, deep review

## Symptom

Five parallel slices approved a change of 507 files with zero findings. A deep read of the stock path by a stronger model then gave
twelve findings, four of them high. Ten were accepted in full or in part.

## Cause

Each slice saw one layer. The defects were in paths between layers. Examples: a Goods Issue after a Release,
and a lock order across two postings.

## Rule

When every slice of a stock or money review has zero findings, run one deep read with a stronger model.

## Guard

None yet. The deep read had a list of state traces with numbers; `review-lessons.md` is the place for that rule at the next fold.

## Evidence

`docs/reviews/2026-12-17-qc-final-decision-code-r1.md` and `docs/reviews/2026-12-17-qc-final-decision-code-r2.md`.
