# PO Client Duplicate RM Prevention — Design

## Goal

Prevent buyers from selecting the same Raw Material (RM) more than once while
editing a Purchase Order draft. The API and database remain authoritative;
this change provides immediate feedback before submit.

## Scope

- Draft PO manual lines and lines produced by Forecast Work Order selection.
- The RM combobox excludes RMs selected by other PO lines, while retaining the
  current line's selected RM so an existing valid selection remains visible.
- The PO form schema mirrors the shared request-schema invariant and reports a
  duplicate on the later `items[n].rm_slug` field.
- Tests cover both the form fallback and unavailable picker option.

Out of scope: new API endpoints, client-side data mutation, automatic merging
of quantities, or replacing server/database validation.

## Design

`PurchaseOrderEditor` owns the `useFieldArray` and watches the full `items`
array. It passes the selected slugs to each `PoLineEditor`. Each line editor
filters its existing inventory-RM query result by removing slugs selected on
other lines. The current line's own selected slug remains available.

When forecast Work Orders generate lines, their existing `replaceItems` flow
is unchanged. The form-schema fallback detects duplicate RM slugs that could
arrive from restored/form-controlled state and blocks submit with an inline
error on the second occurrence. The shared API schema and database unique
constraint continue to protect direct or stale requests.

## Error handling and accessibility

- The existing combobox exposes only eligible options, so the primary error
  path is prevention rather than a toast.
- The fallback uses the established per-field error rendering under the RM
  combobox, retaining the field's accessible error association.
- No new loading/error state is introduced; the current inventory query's
  loading, retry, and error behavior is preserved.

## Tests

1. `PurchaseOrderFormSchema` rejects two form items with the same `rm_slug` and
   attaches the issue to the second item.
2. The editor's second RM combobox does not offer the first line's selected RM.
3. Existing editor create, field-array removal, and forecast Work Order tests
   remain green.

## SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | Yes | Uses inferred `PurchaseOrderFormValues` and typed string collections only. |
| Return type `unknown` — use specific DTO (F006) | No | No exported data-returning function is added. |
| Mutation-hook naming (F002) | No | No mutation hook is changed or added. |
| Component ≤400 lines (F003, advisory) | Yes | Keep the small filtering expression in the existing line editor; no component expansion beyond the advisory threshold. |
| useMutation explicit generic (F004) | No | No mutation is added or changed. |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | Yes | Form schema extends the shared request schema; only form-only flags remain local. |
| No z.coerce.* — strict contract, FE converts at form boundary (F007, BLOCKING) | Yes | No coercion is introduced. |
| No cross-feature .service.ts import (FS1) | Yes | Uses the existing inventory-RM hook; no service import is added. |
| Layer direction (FL1-FL3) | Yes | Component depends on its existing form schema and RM hook only. |
| Leaf-prefix naming (FN1) | Yes | No new production file is required. |
