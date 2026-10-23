# L034 — Never add keys to a strict response

Date: 2026-10-23 · Area: backend · Source: review · Status: active
Keywords: strict, response, schema, H06, old-client, contract

## Symptom

PLAN r2 F2: the plan added `master_exchange_rate` to `ResponsePurchaseOrderApprovalPreviewSchema`, which is `.strict()`. An open tab of the previous web build parses the preview with that strict schema (`apps/web/src/features/purchase/po/po.service.ts:155`). The preview then fails, and approve stays disabled.

## Cause

The author assumed an added response field is backward compatible. A `.strict()` client schema rejects unknown keys. A deploy does not reload JavaScript that is already open in a tab.

## Rule

Never add a key to a .strict() response schema that a deployed client parses; add a new field elsewhere.

## Guard

Test "preview keeps its strict shape and allows a missing master snapshot" in `packages/shared/src/purchase/approval/approval.schema.test.ts`. Follow-up (docs branch): name `.strict()` response schemas in rule H06 of `backend-dev-flow/references/rules.md`.

## Evidence

`docs/reviews/2026-10-23-po-negotiated-rate-plan-r2.md` F2; test "preview keeps its strict shape and allows a missing master snapshot" in `packages/shared/src/purchase/approval/approval.schema.test.ts`.
