# L195 — Wizard summary shows money values

Date: 2026-11-19 · Area: frontend · Source: review · Status: active
Keywords: wizard, summary, vat_exempt, charges, treatment

## Symptom

The Purchase wizard summary listed each charge by label and value only. It hid the charge treatment, Non-PPN, and no-additional-charges (full review S09-F1).

## Cause

The summary was built from the visible fields of the charges list, not from every form value that changes the total or the supplier payable.

## Rule

Show every form value that changes a total or payable in the wizard summary.

## Guard

`po-wizard-summary.test.tsx` asserts treatment, "Non-PPN", and "Tanpa biaya tambahan". No general check: none yet.

## Evidence

Fix `018555870`; review `docs/reviews/2026-11-19-purchase-flow-simplify-code-full-r1.md`; browser `/tmp/purchase-flow-execute/finish/browser/t30-summary.json`.
