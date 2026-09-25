# PO Draft — Sync Harga Supplier Master Design

**Date:** 2026-08-27
**Supersedes:** `2026-08-27-po-line-rm-supplier-shortcut-design.md`
**Scope:** Purchase Order draft line items, shared PO request contract, and PO
draft backend service.

## Problem

The previous design added an inline shortcut from a PO line to `EditRMDialog`.
PO editing is rendered in `PurchaseOrderEditorDrawer` (`Sheet`), so the
shortcut created a nested `Sheet → Dialog → EnhancedCreatableCombobox Popover`
stack. All three use Radix portals/focus management, which makes the master
form's combobox prone to overlay, focus, and click conflicts.

More importantly, opening the RM master form is the wrong workflow. A PO price
is a transaction-level override. A buyer should be able to explicitly decide
whether that price also becomes the price for the existing supplier/RM master
relation, without leaving the PO draft.

## Decisions

1. Remove the `Update RM ↔ Supplier` shortcut and all inline `EditRMDialog` /
   `EditRMBody` composition from the PO form. No PO UI opens an RM master
   drawer, page, or dialog.
2. Add an explicit per-line **Edit Harga** action. The numeric price input and
   form-only **Update harga master supplier** checkbox stay hidden until the
   buyer opens that action for a line with a resolved RM.
3. The checkbox is a one-shot command for the current Create Draft / Replace
   Draft request, not persisted in `purchase_order_items`. After a successful
   save, reopening the draft shows it unchecked.
4. A checked line updates only the existing `SupplierMaterial` relation for
   `(PO header supplier, PO line RM)`. It never creates a SupplierMaterial row,
   changes `is_preferred`, MoQ, lead time, or any other master field.
5. If a checked line has no matching SupplierMaterial relation, reject the
   entire draft save and return the project validation-detail shape with path
   `items.<index>.sync_master_price`. Extend the existing frontend form-error
   mapper to accept that backend validation status/detail response so the issue
   renders below the checkbox. There is no silent skip or partial save.
6. The existing `override_reason` is the audit reason. Backend validation keeps
   requiring it whenever a PO unit price differs from the supplier/RM master
   price; no second reason field is added.
7. Sync occurs only during the existing create/replace **DRAFT** flows. PO
   publishing/amending never processes this command.
8. PO row persistence and SupplierMaterial price updates execute in the same
   Prisma transaction. A failed line prevents both the PO replacement and every
   selected master update from being committed.

## Contract

Extend the shared item input within `RequestPurchaseOrderSchema.items` with:

```ts
sync_master_price: z.boolean().optional(),
```

The default is effectively false when absent. It is a request command, so it is
intentionally excluded from `ResponsePurchaseOrderItemSchema`, Prisma PO item
writes, and `purchase_order_items` storage.

The PO frontend form extends this shared item contract only for its input
normalization. It also carries a transient `master_unit_price` comparison
baseline which is never serialized to the API. Its new line defaults are:

```ts
sync_master_price: false,
master_unit_price: null,
```

Before the existing PO API call, the frontend sends the checked line value in
the normal `items[]` payload. The normal response reload/reset discards it.

## Backend flow

For both `createDraft` and `replaceDraft`:

1. Resolve the PO supplier and all line RMs using the existing draft resolver.
2. Validate quantities, price-override reason, allocations, and draft status
   using the existing rules. A missing price reason produces validation detail
   path `items.<index>.override_reason` so the form can focus the reason field.
3. For every `item.sync_master_price === true`, verify the resolver found an
   existing `SupplierMaterial` for the resolved supplier and RM. Missing rows
   produce the project's validation error with details
   `[{ path: ["items", index, "sync_master_price"], message: ... }]`.
4. In the same transaction that writes the PO header/items/allocations, update
   only matching `supplier_materials.unit_price` and `updated_at` to the PO
   line's validated `unit_price`.
5. Any validation or database failure rolls back all PO and master-price work.

`override_reason` remains stored only as the PO line audit value under the
current schema. This change does not invent master-price history/audit tables.

## UI behavior

- `PoLineEditor` shows a compact read-only price summary after RM selection.
- The numeric input and sync checkbox stay visually hidden until the buyer
  selects `Edit Harga` for that line.
- Label: `Update harga master supplier baris {N}`.
- The checkbox is `type=checkbox`, is available in both create and edit draft
  forms, and is never shown for non-draft forms because they do not mount the
  editor.
- It replaces the removed master-edit shortcut. No Dialog, Sheet, Popover,
  route, or redirect behavior is added.
- Existing `Alasan Override` remains the only reason field. Extend
  `handleApiFormError` only as needed to map the API's validation status plus
  nested `details` path for a failed sync to the checkbox field.
- Initial edit hydration preserves the PO's stored price snapshot. If the buyer
  changes the RM, a pristine price field adopts the new RM's supplier master
  price; a price explicitly typed by the buyer is never overwritten.
- The frontend stores the resolved master price only as form state and rejects
  a differing price without `override_reason` before sending the request.

## Tests

### Frontend

- The old `Update RM ↔ Supplier` shortcut and its dialog test/mocks are absent.
- The sync checkbox is absent with no selected RM and remains visually hidden
  with the price input until `Edit Harga` is selected.
- A checked line serializes `sync_master_price: true`; an unchecked line sends
  false/omits it according to the final shared-schema serialization.
- A successful save followed by form reset/reopen starts with an unchecked
  sync command.
- Existing edit hydration preserves the persisted PO price. A deliberate RM
  change autofills the new master price unless the buyer already edited price.
- A client-side price mismatch maps its reason error to
  `items.<index>.override_reason`.

### Backend

- Create draft with an existing matching SupplierMaterial + checked flag
  updates only its price.
- Replace draft with an existing matching relation updates only its price and
  honors optimistic version checks.
- Unchecked flag leaves the existing master price unchanged.
- Checked flag with no relation rejects the request and leaves both PO and all
  selected master prices unchanged.
- A multi-line request where one selected relation is missing rolls back a
  price update selected on another line.
- The missing-relation HTTP response includes the nested detail path and the
  frontend renders its message below the corresponding sync checkbox.
- Missing `override_reason` when PO price differs from master still rejects the
  request with detail path `items.<index>.override_reason`; the sync flag does
  not bypass that audit requirement.
- Published/ordered PO flows do not accept a draft replacement and do not sync.

## SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | Yes | Add the request command only in `packages/shared/src/purchase/po/po.schema.ts`; the API keeps consuming/re-exporting that contract and web imports it directly. |
| Schema 4-pair + Iron Law (R005) | Yes | Modify the existing base request item shape only. No derived request schema or DTO export is added. |
| Mutation handler `logActivity` (R002) | Yes | Existing PO create/replace controller handlers already own audit activity; no route or controller is added. The plan verifies no handler bypass is introduced. |
| ≥2 mutations → `$transaction` (R003) | Yes | The existing create/replace draft Prisma transactions encompass PO header/items/allocations and selected SupplierMaterial price updates. |
| Single mutation try/catch (R007) | N/A | The new master mutation is a member of the existing multi-write transaction, not a standalone mutation. |
| ApiResponse not `c.json` (R004) | Yes | Existing controller response flow is reused; no controller response implementation changes. |
| Route default export (R006) | Yes | Existing PO routes and JSON validation remain unchanged except for the shared request schema accepting the flag. |
| DB-isolation — only service touches prisma (D1) | Yes | Only `po.service.ts` reads/updates SupplierMaterial; controller and UI do not access Prisma. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | Changes stay in existing shared schema, PO service, PO feature form, and tests; no new cross-feature service dependency or layer inversion. |
| Index design (backend-database) | N/A | No schema column, query predicate, or ordering is added. SupplierMaterial's existing unique supplier/RM relation is used. |
| Raw SQL safety (backend-service §B) | N/A | No raw SQL is introduced. |
| HTTP status codes (backend-controller-routes) | Yes | Existing create/replace route statuses remain; validation failures use the project's existing validation-error mapping. |
| Type safety — no `any`, `Record<string, any>`, bare `Function` (R001) | Yes | Use the validated shared DTO and typed Prisma transaction client; no cast or untyped row is needed. |
| No `z.coerce.*` — strict contract + shared validated boundary helpers (R009/F007) | Yes | `sync_master_price` is strict `z.boolean().optional()` in the JSON contract; the checkbox is normalized by React Hook Form. |
| Testing — unit + integration (backend-testing) | Yes | Add real-DB PO service and/or route coverage for success, missing relation, unchanged flag, rollback, and draft-only status. |
| Import pipeline (backend-import-pipeline) | N/A | No file import/queue behavior is involved. |
| Export CSV (backend-export-csv) | N/A | No export behavior is involved. |
| Frontend no schema mirror / strict boundary (F005/F007) | Yes | The PO form extends the shared item schema only with transient checkbox/baseline fields; both are explicitly mapped at submit, `master_unit_price` is omitted from the wire payload, and no local wire schema or coercion is added. |
| Frontend mutation/cache patterns (F002/F004) | Yes | Existing typed `useFormPurchaseOrder` mutation and cache invalidation are reused; no ad-hoc master mutation is added in UI. |
| UI layering/accessibility | Yes | The nested Sheet → Dialog → Popover path is removed. Each line uses one accessible `Edit Harga` action followed by the existing labeled numeric input and a labeled sync checkbox. |
