# L614 — Before a back-merge design, check that main's code uses the same entity model as staging

Date: 2026-12-21 · Area: process · Source: review · Status: active
Keywords: back-merge, port, item, rm, fg, design

## Symptom

The T6 worker stopped with `failed` and no change: the #995 incoming code used `rm_id`, `rawMaterial`, and `paired_fg` in about 72 places, so the planned ledger-call swap (design D3) could not compile on staging's item model.

## Cause

The design sized the port from the deleted `lib/stock-ledger.ts` importers only. It did not grep main's changed QC code for the old entity model. Staging had replaced that model with items (ADR 0029, S4).

## Rule

Before a back-merge design, grep main's changed code for an entity model that staging retired; size the port from it.

## Guard

Guard: none yet. Fold into `feature-discovery` (back-merge findings): grep main's changed files for the retired model names before the design.

## Evidence

Plan `docs/plans/2026-12-21-back-merge-qc-final-decision.md` ledger (T6 failed row), Design → Revision R, review `docs/reviews/2026-12-21-back-merge-qc-final-decision-plan-r7.md`.
