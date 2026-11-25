# L289 — Print with all charge sections

Date: 2026-11-25 · Area: frontend · Source: browser · Status: active
Keywords: print, pdf, pagination, signatures, purchase order, third-party charges

## Symptom

Orca QA found a second page containing only the signature boxes on both short PO samples.

## Cause

The first one-page fixture had supplier charges only. The third-party charge table used the space reserved for signatures.

## Rule

Render a short PO with supplier charges and third-party charges before approving A4 pagination.

## Guard

The visual QA cases in `docs/plans/2026-11-25-official-po-print-layout.md` require both charge sections.

## Evidence

Commit `327648acd` reduces row padding and keeps the closing section together.
