# L104 — Find every caller before the design

Date: 2026-11-11 · Area: process · Source: review · Status: active
Keywords: discovery, feature-design, Codebase findings, callers, calculatePurchaseOrderTotals, writers, submit, approve, cancel

## Symptom

The DESIGN review of the PO discount needed five rounds. Rounds 1 and 2 found writers that the first draft did not name: remainder cancel, submit, approve, and the approval preview.

## Cause

Discovery searched for the word "charge" and for the treatment enum. It did not ask CodeGraph for the callers of `calculatePurchaseOrderTotals` and `chargeInputsFromRows`.

## Rule

Before a design changes a shared formula, list every caller of that function in Codebase findings.

## Guard

none yet (fold into `docs/conventions/discovery.md` §1 and `feature-design` step 1: run `codegraph callers` and `codegraph impact` on each function the design changes).

## Evidence

`docs/reviews/2026-11-10-po-discount-design-r1.md` F2 and `-design-r2.md` F1.
