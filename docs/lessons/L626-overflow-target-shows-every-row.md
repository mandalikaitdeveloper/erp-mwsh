# L626 — Overflow target must show every row

Date: 2026-12-21 · Area: frontend · Source: review · Status: active
Keywords: truncate, overflow, bell, notification, more, PO-Delivery, shipment

## Symptom

DESIGN review r2 F3 (high): the bell row showed 3 items and sent the user to the PO Delivery detail for the rest. That
detail reads only shipments (`tracking.service.ts:591-597`), so an Incoming without a shipment lost its other items.

## Cause

The design assumed the target screen lists every row of the source without reading its query.

## Rule

Before a truncated list points to another screen, check that screen shows every source row.

## Guard

BR4 now lists every item in the bell row; AC26 tests four items without a shipment. The skill line is a follow-up for
the next fold (`frontend-design`).

## Evidence

`docs/reviews/2026-12-21-qc-receive-quantity-difference-design-r2.md` F3.
