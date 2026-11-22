# L225 — Idempotency record per action

Date: 2026-11-21 · Area: backend · Source: review · Status: active
Keywords: idempotency, S11, document, action, event, replay, request_hash

## Symptom

DESIGN review r1 F2 of the warehouse transfer. The header, the receipt, and the outcome each had one
idempotency slot. A send, an approval, or a confirmation had no place for its own key.

## Cause

The design copied the slot of a one-step document. A document with several posting actions needs one
record per action.

## Rule

Give each write action of a multi-step document its own idempotency record, not one slot per row.

## Guard

None yet. Follow-up after the start bundle: add the rule to `backend-database` schema design.

## Evidence

`docs/reviews/2026-11-21-warehouse-transfer-design-r1.md` F2. The fix stores the key on the event row
(`docs/modules/warehouse/transfer/data.md`).
