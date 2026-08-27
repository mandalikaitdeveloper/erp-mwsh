# PO Line — RM/Supplier Master Shortcut Design

**Date:** 2026-08-27
**Scope:** Purchase Order buyer form (`apps/web/src/features/purchase/po`) — remove
unused override checkboxes, add an inline shortcut to the RM Supplier master.

## Problem

`PoLineEditor` shows two checkboxes per line, "Supplier diganti baris N" and
"Harga diganti baris N" (`supplier_overridden` / `price_overridden`). They only
gate a client-side "override_reason wajib diisi" rule in `po.form.schema.ts`.
They are never sent to the API (`po-editor.tsx`'s submit mapping drops them),
and the backend already independently re-derives whether the price changed by
comparing `item.unit_price` against `SupplierMaterial.unit_price` for that
supplier+RM (`po.service.ts` ~L1167-1176), throwing its own validation error
regardless of these checkboxes. They are confusing dead UI with no write path
back to the RM Supplier master (`SupplierMaterial`).

Buyers who notice a stale/wrong master price while filling a PO currently have
no way to fix it without leaving the PO, going to Inventory → RM, finding the
RM, opening Edit, and coming back — losing their in-progress PO draft state.

## Decisions

1. PO stays out of the RM↔Supplier price-sync business entirely. There is no
   automatic or opt-in sync of a PO line's `unit_price` back into
   `SupplierMaterial`. The two master tables (PO line item, SupplierMaterial)
   remain fully independent, as they are today.
2. Remove `supplier_overridden` and `price_overridden` from the PO form
   entirely — the checkboxes, the schema fields, and their `superRefine`
   contribution. The backend's existing price-mismatch validation error
   surfaces through the existing `handleApiFormError` → `override_reason`
   field-error path with no client-side duplication.
3. Add a per-line button, "Update RM ↔ Supplier", that opens the existing
   `EditRMDialog` + `EditRMBody` (`apps/web/src/features/inventory/rm/components/`)
   inline inside the PO editor — no route change, no new page, no new API.
   Closing the dialog (save or cancel) returns the buyer to the PO form
   exactly where they were; nothing in the PO submission flow is touched.
4. The button is hidden (not just disabled) until the line's RM is selected,
   since `EditRMBody` requires a `slug` to load.
5. On successful save inside the dialog, the PO editor's own RM/Supplier
   queries are refreshed (they already share `inventoryRmQueries` /
   `supplierQueries` query keys with `EditRMBody`'s own invalidate, so no new
   invalidate call is needed — verified during implementation) so picker
   labels and price displays incorporate the update immediately. The current
   PO line's `unit_price` field is never auto-overwritten; if the buyer wants
   the new master price on this line they re-enter it themselves.

## Design

### Remove override checkboxes

- `po-line-editor.tsx`: delete the `supplier_overridden` / `price_overridden`
  `CheckboxForm` block and its wrapping `<div>`.
- `po.form.schema.ts`: drop both fields from `PurchaseOrderFormItemSchema`.
  Simplify the `superRefine` `changed` condition to only
  `item.allocations.length > 0 && item.ordered_qty !== allocated` (the
  Work-Order-allocation-mismatch reason requirement is a client-only concern
  and stays; the price/supplier-changed reason requirement is dropped from the
  client and left entirely to the backend's existing check).
- `po-editor-defaults.ts`: remove `supplier_overridden: false` /
  `price_overridden: false` from `defaultLine`, `lineFromWorkOrder`, and the
  `buildDefaultValues` item mapping.
- `po-editor.test.tsx`: remove assertions/fixtures referencing the two fields.

### "Update RM ↔ Supplier" button

- Location: `PoLineEditor`, near the RM combobox / price fields.
- Visibility: rendered only when `watch(items.${index}.rm_slug)` is non-empty
  (i.e. `selectedRm` is resolved). No RM selected → button not in the DOM.
- Behavior: clicking sets local state (`rmEditOpen`, scoped to that line
  instance) to open `EditRMDialog` wrapping `EditRMBody` with
  `slug={selectedRm.slug}`. `onSuccess`/`onCancel` both close the dialog.
- No prop drilling beyond what `PoLineEditor` already has (`selectedRm` is
  already resolved locally for the UoM suffix / options logic).
- New imports in `po-line-editor.tsx`: `EditRMDialog` from
  `@/features/inventory/rm/components/rm-form-dialog`, `EditRMBody` from
  `@/features/inventory/rm/components/form/edit`.

### Scope boundaries

- No new API endpoint, no new shared schema field, no `SupplierMaterial`
  write path added. This is a pure FE composition of two already-existing,
  already-tested components.
- `RequestPurchaseOrderSchema` / `RequestRMSchema` (packages/shared) are
  unchanged.

## Tests

- `po-editor.test.tsx` (or a new `po-line-editor.test.tsx` if the existing
  suite doesn't already cover line-level rendering in isolation):
  - Override checkboxes are gone (no matching accessible label/role).
  - "Update RM ↔ Supplier" is absent when a line's RM is unselected.
  - Selecting an RM reveals the button; clicking it opens the RM edit dialog
    with the correct `slug`.
  - Dialog close (cancel or successful save) returns to the PO form without
    navigating away or resetting other line values.
- `po.form.schema.ts` unit test (if one exists) updated to drop the removed
  fields and assert the simplified `superRefine` condition still fires only
  for the Work-Order-allocation mismatch case.

## SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | Yes | No new types are introduced beyond reusing existing typed props (`ResponseRMDTO`, `PurchaseOrderFormValues`). |
| Return type `unknown` — use specific DTO (F006) | Yes | No new functions/hooks are added; no new return types. |
| Mutation-hook naming (F002) | Yes | No new mutation hooks; `EditRMBody` reuses the existing `useFormInventoryRM`. |
| Component ≤400 lines (F003, advisory) | Yes | `po-line-editor.tsx` gains a small dialog wrapper and loses a checkbox block; net line count stays well under 400. |
| useMutation explicit generic (F004) | Yes | No new `useMutation` calls in this change. |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | Yes | `PurchaseOrderFormItemSchema` continues to `.extend()` the shared `RequestPurchaseOrderSchema` item shape; only form-only fields are removed, no mirroring added. |
| No z.coerce.* — strict contract, FE converts at form boundary (F007, BLOCKING) | Yes | No coercion schema is touched by this change. |
| No cross-feature .service.ts import (FS1) | Yes | `po-line-editor.tsx` imports the `inventory/rm` feature's **component** (`EditRMDialog`, `EditRMBody`) and hooks it already indirectly depends on via `use.rm`, not its `.service.ts`. |
| Layer direction (FL1-FL3) | Yes | A feature component (`PoLineEditor`) composing another feature's already-public component (`EditRMDialog`/`EditRMBody`) is a component→component composition, not a layer violation. |
| Leaf-prefix naming (FN1) | Yes | No new files are added; existing naming is retained. |
