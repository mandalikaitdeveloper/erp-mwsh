# Purchase PO — Candidate Supplier IDR Conversion Design

**Date:** 2026-08-25  
**Branch:** `feature/po-candidate-idr-conversion`  
**Status:** Approved for planning  
**Scope:** Show supplier prices and quantity totals in their original currency and, for non-IDR suppliers, their IDR equivalent in the RM candidate supplier-compare drawer.

## 1. Summary

`RmSupplierCompareDialog` currently compares a supplier's original `unit_price`, MOQ, and lead time, then adds the selected RM into a draft PO. The existing Add-to-PO orchestration already stores the PO currency, original item price, `exchange_rate`, and `exchange_rate_date` for non-IDR drafts. This change makes that stored financial context visible before the buyer chooses a supplier.

No database, API, shared-contract, or backend change is required. The drawer will consume the existing exchange-rate query and pass its loaded snapshot into the existing Add-to-PO action, avoiding a second rate fetch that could produce a different snapshot between display and persistence.

## 2. Goals

1. Display the original per-unit price and quantity-derived total for every supplier.
2. Display IDR equivalents for non-IDR suppliers using the existing exchange-rate snapshot.
3. Persist the exact rate snapshot displayed in the drawer when creating a new non-IDR draft PO.
4. Prevent a non-IDR Add-to-PO action if a usable rate is unavailable.
5. Allow a stale rate with a clear freshness warning, preserving the existing auditable snapshot behavior.

## 3. Non-Goals

- No new rate endpoint, exchange-rate refresh action, database column, migration, or shared DTO.
- No conversion of `PurchaseOrderItem.unit_price` into IDR; it remains the supplier's original-currency price.
- No persisted `total_original` or `total_idr` field. Both are derived from the item price, quantity, and saved exchange-rate snapshot.
- No change to IDR supplier behavior beyond showing its original price and total consistently.

## 4. Display and Availability Rules

`qty` is the dialog-level user input shared by all supplier rows.

| Supplier currency / rate state | Price and total displayed | Add to PO |
|---|---|---|
| `IDR` | `Rp` unit price and `Rp` total (`qty × unit_price`) | Enabled when qty is positive and user has `purchase:po:create` |
| Non-IDR, rate available | Original unit price and original total; `≈ Rp` unit equivalent and `≈ Rp` total equivalent | Enabled when qty is positive and user has permission |
| Non-IDR, rate available but `stale` | Same as available, plus “Kurs terakhir diperbarui …” warning | Enabled |
| Non-IDR, rate loading | Original unit price and total remain visible; IDR values show a loading state | Disabled |
| Non-IDR, rate unavailable / currency absent from snapshot | Original unit price and total remain visible; IDR values state “Kurs tidak tersedia” | Disabled |

### Calculations

For a supplier row with `unit_price`, selected `qty`, and exchange-rate `rate`:

```text
original_total = qty × unit_price
idr_unit_price = unit_price × rate
idr_total = original_total × rate
```

For `IDR`, the rate is conceptually `1`; no secondary approximate IDR values are shown because the original values are already IDR.

Currency and IDR amounts use the existing project formatting conventions. The `≈` marker explicitly communicates that the display is a conversion based on the displayed snapshot.

## 5. Data Flow and Persistence

1. `RmSupplierCompareDialog` uses the existing `exchangeRateQueries.rates()` query alongside `useRmCandidateSuppliers(rmSlug)`.
2. Each supplier row derives display values from the query result without local state or a duplicate wire schema.
3. The Add-to-PO action receives the loaded rate snapshot for non-IDR suppliers.
4. For a new non-IDR draft, the action sends the snapshot's `rates[currency]` as `exchange_rate` and `fetched_at` as `exchange_rate_date`; it continues sending `unit_price` in the original supplier currency.
5. When appending to an existing draft, the current behavior remains: the draft's persisted currency/rate/date are retained. A supplier-specific draft already represents one supplier/currency, so it must not be overwritten by a later rate-query result.

This preserves both values needed for downstream financial calculation and audit:

- original unit price and quantity from PO items;
- PO-level currency, exchange rate, and exchange-rate date snapshot.

## 6. Error Handling

| Case | Behavior |
|---|---|
| Rate query still loading | Disable non-IDR Add to PO; show loading IDR conversion state. |
| Rate query error or no rate for the supplier currency | Disable non-IDR Add to PO; show “Kurs tidak tersedia.” |
| Rate snapshot marked stale | Show its timestamp warning; keep Add to PO enabled. |
| Rate changes after drawer query resolves | The action uses the drawer-provided snapshot, so the displayed and newly persisted values remain identical. |
| Existing-draft append | Keep the existing draft's saved snapshot; do not silently change historical PO pricing context. |

## 7. Implementation Boundaries

Only these existing frontend files need changes:

- `apps/web/src/features/purchase/po/candidates/components/rm-supplier-compare-dialog.tsx`
- `apps/web/src/features/purchase/po/candidates/use.candidates.ts`
- focused tests for the dialog/action hook under `apps/web/src/test/purchase/po/candidates/`

Use the existing `exchangeRateQueries` cross-feature query import. Do not import the exchange-rate service directly, add an exchange-rate wrapper, or introduce a new dependency.

## 8. Testing Plan

1. IDR supplier displays original per-unit price and `qty × unit_price` total, with Add to PO enabled for a positive quantity.
2. Non-IDR supplier with a current rate displays original price/total plus IDR unit/total equivalents and passes the displayed rate/date when creating a new draft.
3. Non-IDR supplier with a stale rate displays the freshness warning but can be added.
4. While a non-IDR rate is loading, and when it is unavailable, Add to PO is disabled while original values remain visible.
5. Appending to an existing non-IDR draft retains that draft's persisted exchange fields.
6. Existing supplier sorting, preferred badge, quantity editing, and Add-to-PO behavior continue to pass.

## 9. SOP Compliance — Frontend

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Type safety — no `any`, `as any`, `Record<string, any>`, bare `Function` (F001) | Yes | Reuse typed `ResponseExchangeRateDTO`, PO DTOs, and currency unions; no unsafe casts or broad types. |
| Return type `unknown` — use specific DTO (F006) | Yes | No new exported service response; any helper returns a concrete local display shape. |
| Mutation-hook naming (F002) | Yes | Existing `useActionAddRmCandidateToPo` remains the mutation/action hook. |
| Component ≤400 lines (F003, advisory) | Yes | Keep display formatting in a small typed helper or focused row extraction if the dialog approaches the limit. |
| `useMutation` explicit generic (F004) | Yes | The existing action mutation retains its explicit response/error/input generics. |
| No schema mirror — import from `@erp/shared` (F005) | Yes | No contract or local Zod schema is added. |
| No `z.coerce.*` (F007) | Yes | Quantity conversion remains at the existing input boundary; no schema changes. |
| No cross-feature `.service.ts` import (FS1) | Yes | Reuse `exchangeRateQueries`, not `exchange-rate.service.ts`. |
| Layer direction (FL1-FL3) | Yes | Query usage remains in hook/component direction; no service imports an upper layer. |
| Leaf-prefix naming (FN1) | Yes | No new files are required. |
