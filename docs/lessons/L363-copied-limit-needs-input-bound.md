# L363 — Check a copied limit against this module's input bound

Date: 2026-11-30 · Area: process · Source: review · Status: active
Keywords: timeout, limit, copy, neighbor, transaction, design

## Symptom

DESIGN review r1 F1 (medium): flow.md set a 120 s transaction timeout for an RM item import of up to 50,000 entries. The value came from the RM Issuance import, which takes at most 5,000 rows.

## Cause

The author copied a limit from the neighbor module without its input bound. The item import accepts ten times more entries.

## Rule

Before you copy a timeout or limit from a neighbor, compare its input bound with this module's bound.

## Guard

flow.md now states the basis (100 batches, fixed query count) and T9 measured the worst case: 1.77 s for 50,000 entries. Fold target: `feature-design` step 1 (copy a neighbor limit only with its bound).

## Evidence

`docs/reviews/2026-11-30-item-issuance-mode-design-r1.md` F1; fix commit dac125eed; T9 measure log in the plan ledger.
