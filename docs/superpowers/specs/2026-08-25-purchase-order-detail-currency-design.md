# Purchase Order Detail Currency Design

**Date:** 2026-08-25  
**Branch:** `feature/po-candidate-idr-conversion`  
**Status:** Approved for implementation  
**Scope:** Make the PO's persisted currency snapshot visible throughout the existing purchase-order detail view.

## Summary

The PO detail response already provides `currency`, `exchange_rate`,
`exchange_rate_date`, original-currency line totals, and IDR line/PO totals. No
backend, database, or shared-contract change is required.

The detail UI will:

1. Show currency, exchange rate to IDR, and exchange-rate date in PO metadata.
2. Format each item's unit price in the PO currency and add its original-currency subtotal.
3. Show the PO total in its original currency.
4. For non-IDR POs only, also show the saved total in IDR.

For IDR POs, the exchange rate is displayed as `1` and the IDR equivalent total
is not duplicated. Missing `exchange_rate_date` is displayed as `-`.

## Data and Formatting

- Use the existing `ResponsePurchaseOrderDTO`; do not derive values from a live exchange-rate query.
- `unit_price`, `line_total`, and `total_amount` use `po.currency`.
- `exchange_rate` and `total_amount_idr` use IDR formatting.
- The UI displays persisted values directly so historical PO details do not change when the current market rate changes.

## Implementation Boundaries

Only the existing frontend PO-detail components and focused tests change:

- `apps/web/src/features/purchase/po/components/po-detail.tsx`
- `apps/web/src/features/purchase/po/components/po-lines-table.tsx`
- `apps/web/src/test/purchase/po/components/po-detail.test.tsx`

No new abstraction, dependency, endpoint, schema, or local state is needed.

## Testing

1. A non-IDR PO shows currency, saved rate/date, original-currency item price/subtotal and PO total, plus total IDR.
2. An IDR PO shows rate `1`, formats item/PO amounts as IDR, and does not duplicate a separate total-IDR row.
3. A PO without a rate date shows `-`.

## SOP Compliance — Frontend

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Type safety — no `any`, `as any`, `Record<string, any>`, bare `Function` (F001) | Yes | Components consume the existing typed PO DTO without casts. |
| Return type `unknown` — use specific DTO (F006) | N/A | No exported data-layer function is added or changed. |
| Mutation-hook naming (F002) | N/A | No hook or mutation changes. |
| Component ≤400 lines (F003, advisory) | Yes | The small display change stays in existing focused components. |
| `useMutation` explicit generic (F004) | N/A | No mutation changes. |
| No schema mirror — import from `@erp/shared` (F005, BLOCKING) | Yes | Reuse `ResponsePurchaseOrderDTO`; no schema is added. |
| No `z.coerce.*` — strict contract (F007, BLOCKING) | N/A | No schema or form-boundary changes. |
| No cross-feature `.service.ts` import (FS1) | Yes | No service import is introduced. |
| Layer direction (FL1-FL3) | Yes | Changes remain in presentation components. |
| Leaf-prefix naming (FN1) | Yes | No new production file is introduced. |
