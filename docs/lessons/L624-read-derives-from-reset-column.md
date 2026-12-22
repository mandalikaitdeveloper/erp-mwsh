# L624 — Snapshot values a later write resets

Date: 2026-12-21 · Area: database · Source: review · Status: active
Keywords: snapshot, derive, read, reset, allocated_qty, notification, reference

## Symptom

DESIGN review r1 F1 (high): the bell read derived the reference of an Incoming without a shipment from `allocated_qty`.
The receive sets `allocated_qty` to 0 (`incoming.receive.service.ts:309-318`), so 80 of 100 kg would read as +80 kg.

## Cause

The design read the column as it is at receive time. It did not check the writes that run in the same transaction.

## Rule

Before a read derives from a column, check later writes; snapshot the value when a write resets it.

## Guard

The design stores `qc_incoming_items.receive_reference_qty` and AC20 tests the read after the reset. The skill line is a
follow-up for the next fold (`feature-design` step 1).

## Evidence

`docs/reviews/2026-12-21-qc-receive-quantity-difference-design-r1.md` F1; fix commit `1d0feb628`.
