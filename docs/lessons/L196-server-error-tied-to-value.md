# L196 — Server field error tied to its value

Date: 2026-11-19 · Area: frontend · Source: review · Status: active
Keywords: setError, clearErrors, server, warehouse, aria-invalid

## Symptom

A server completeness error on the destination warehouse stayed red after the buyer picked another warehouse (R2-F3). The first fix cleared it for good, so going back to the rejected warehouse showed no error (R3-F2).

## Cause

`form.setError` set the server error once on load. Nothing linked it to the rejected value.

## Rule

Bind a server-set field error to the rejected value; clear it on change and restore it on return.

## Guard

`use-clear-warehouse-error.ts` and its tests in `po-editor.test.tsx` (pick another, pick back). No general check: none yet.

## Evidence

Fixes `2c8f2e678`, `c9c9901bc`; review `docs/reviews/2026-11-19-purchase-flow-simplify-code-full-r1.md` rounds 2–4.
