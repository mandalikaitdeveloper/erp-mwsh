# L414 — Required response field breaks stored snapshots

Date: 2026-12-01 · Area: backend · Source: review · Status: active
Keywords: response, schema, required, snapshot, replay, idempotency, H06, parse

## Symptom

The po-number-format design made `number_series` a required field of `ResponsePurchaseOrderSchema`.
DESIGN review r2 (finding R2-F1, high) found two other readers of that schema.
`findDecisionReplay` parses stored approve and submit responses with it, and the PO list maps rows through it.
A replay of a pre-release snapshot would fail to parse.

## Cause

The design checked only the live detail response. It missed two other readers of the same schema.
Stored idempotency snapshots and list rows never carry the new field.

## Rule

Before a response field becomes required, list every stored snapshot and list row that its schema parses.

## Guard

none yet. A line in `backend-endpoint` next to the H06 and L034 rules is a fold candidate.
AC57 and AC58 of `docs/modules/purchase/po-number-format/README.md` test replays after the change.

## Evidence

`docs/reviews/2026-12-01-po-number-format-design-r2.md`, finding R2-F1.
