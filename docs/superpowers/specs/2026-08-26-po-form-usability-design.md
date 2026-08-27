# Purchase Order Form Usability Design

**Date:** 2026-08-26  
**Scope:** Findings #14–#25 in the PO buyer form and lifecycle dialogs.

## Goal

Make the Purchase Order form safe and usable for buyers: searchable master data,
visible money and units, master-sourced foreign-exchange rates, clear validation,
correct edit access, and recoverable lifecycle conflicts.

## Decisions

1. A PO has exactly one supplier. Forecast Work Orders whose preferred supplier
   differs from the PO supplier are disabled; changing the PO supplier clears
   incompatible selected Work Orders.
2. For a non-IDR supplier, the PO uses the loaded master exchange-rate snapshot.
   Rate and rate date are populated automatically and read-only. There is no
   buyer override path.
3. Draft editing is allowed only for users with `purchase:po:create` and only
   while the fetched PO status is `DRAFT`. A non-draft edit URL renders a
   read-only state with a link back to PO detail.
4. A lifecycle 409 invalidates and refetches PO detail immediately. Its dialog
   remains open and presents an explicit reload action before the buyer retries.

## Design

### Master-data search and line context

Supplier and RM selectors use their existing list query hooks with a debounced,
server-side search parameter rather than `take: 50` snapshots. The currently
selected option remains in the list even if it falls outside a new result page.

Each line shows the selected RM's UoM next to its quantity. Combobox and remove
button accessible names include the line number; the debug selected-RM text is
removed.

### Totals and currency

The editor derives line subtotal from `ordered_qty × unit_price`, and grand total
from the visible lines. Both display the PO currency. A foreign-currency PO also
shows its IDR estimate using the loaded master rate. Totals are display-only; the
API remains authoritative.

### Form-boundary normalization

The generic number input preserves an empty value instead of converting it to
zero. PO form fields use strict shared request schemas and Indonesian local
messages for buyer-facing constraints. Optional textarea values normalize an
empty string to `null`, so clearing `override_reason` restores its optional state.

Backend issue paths are joined completely (for example,
`items.0.override_reason`) before `react-hook-form.setError`. A validation issue
that cannot be mapped to a registered form path is surfaced through the global
error channel rather than discarded.

### Saving and routes

The save button is disabled during its mutation and says `Menyimpan...`.
Successful create/replace operations use the existing notification store.

The edit route uses the create permission only. Its loaded PO status determines
whether the editor mounts; non-drafts show a read-only state and preserve the
user on a safe PO route rather than submitting a doomed update.

### Lifecycle actions

Amend, order, and cancel dialogs use a common local stale-state behavior. On a
409 they invalidate PO list/detail queries, refetch the latest detail, retain the
dialog, and show `Muat Ulang Data`. The explicit action resets dialog data from
the current PO before another mutation can be sent.

## Tests

- PO editor RTL: totals, UoM, contextual accessible names, submit pending/success,
  empty number/override normalization, server search wiring, master rate display,
  and supplier/WO consistency.
- Form utility tests: nested validation path mapping and empty-string behavior.
- Route/action dialog tests: draft-only edit, permission guard, and each 409
  reload flow.

## SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | Yes | New feature code uses DTOs, typed form values, and typed error narrowing; existing generic primitive exceptions are not expanded. |
| Return type `unknown` — use specific DTO (F006) | Yes | No new exported unknown return types. |
| Mutation-hook naming (F002) | Yes | Existing `useFormPurchaseOrder` / `useActionPurchaseOrder` remain the mutation boundary. |
| Component ≤400 lines (F003, advisory) | Yes | Extract display/recovery helpers if editor growth would exceed the advisory ceiling. |
| useMutation explicit generic (F004) | Yes | No new mutations; existing typed action hooks are reused. |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | Yes | PO wire schemas remain imported from `@erp/shared`; only the existing form extension is changed. |
| No z.coerce.* — strict contract, FE converts at form boundary (F007, BLOCKING) | Yes | Input normalization occurs in form primitives; no coercion schema is added. |
| No cross-feature .service.ts import (FS1) | Yes | Exchange-rate access uses the existing feature hook/query interface, not its service. |
| Layer direction (FL1-FL3) | Yes | Components consume hooks/primitives; no lower layer imports a component. |
| Leaf-prefix naming (FN1) | Yes | Existing PO feature naming is retained. |
