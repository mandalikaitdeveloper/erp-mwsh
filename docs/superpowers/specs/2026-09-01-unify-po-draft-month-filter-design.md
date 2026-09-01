# Unify Month Filter — PO Draft & Candidates (purchase/draft/**)

## Problem

On `/purchase/draft/{fragrance,import,local}`, two `MonthPicker` controls exist
independently:

- `PurchaseOrderCandidatesCard` (RM candidates list) owns a local
  `useState({ month, year })`, seeded to the current month, not URL-synced.
- `PurchaseOrderFilters` (PO Draft list) reads/writes `table.poMonth` /
  `table.poYear` from `usePurchaseOrderTableState`, URL-synced via
  `po_month`/`po_year` search params, defaulting to unset (all drafts shown).

Picking a month in one control has no effect on the other, even though both
sit on the same draft page for the same category.

## Design

Keep both `MonthPicker` UI controls where they are. Unify the state/hook
driving them: `PurchaseOrderCandidatesCard` stops owning its own period state
and becomes a controlled component fed by the same `table.poMonth` /
`table.poYear` / `table.setPoPeriod` already used by `PurchaseOrderFilters`.

- `PurchaseOrderCandidatesCard` props gain `period: { month: number; year:
  number } | undefined` and `onPeriodChange: (month: number, year: number) =>
  void`; its internal `useState` for period is removed.
- `PurchaseOrderListPage` (the only caller of `PurchaseOrderCandidatesCard`,
  rendered only when `mode === "draft"`) passes `period={{ month:
  table.poMonth, year: table.poYear }}` and `onPeriodChange={table.setPoPeriod}`.
- No change to `candidatesQueries`, `poQueries.list`, or any shared schema —
  each list keeps its own query/endpoint; only the period *value* is now
  shared.

### Default behavior

Left unset by default (unchanged from today's PO Draft list default): no
`po_month`/`po_year` in the URL on first load. `PurchaseOrderCandidatesCard`'s
picker therefore shows the "Pilih bulan" placeholder instead of an explicit
current-month value; the underlying candidates query still resolves to the
current month because the backend
(`listCandidatesForSupplierWhere`) already falls back to `now` when
`month`/`year` are omitted — so the data shown does not change, only the
picker's displayed label. The PO Draft list keeps showing all drafts until a
month is explicitly picked, matching current behavior. This was confirmed
with the user as acceptable (no forced current-month default, since that
would newly restrict the PO Draft list on first load).

### Files touched

- `apps/web/src/features/purchase/po/candidates/components/candidates-card.tsx`
  — remove local `useState`; accept `period`/`onPeriodChange` props; wire the
  existing `MonthPicker` to them.
- `apps/web/src/features/purchase/po/components/index.tsx`
  (`PurchaseOrderListPage`) — pass `period`/`onPeriodChange` from `table` into
  `<PurchaseOrderCandidatesCard>`.

No backend, shared-schema, or route changes.

## Testing

- Update `apps/web/src/test/purchase/po/candidates/components/candidates-card.test.tsx`
  to exercise the new controlled props instead of the old internal state.
- Manual check: on a draft page, changing the month in either picker updates
  both the candidates list and the PO Draft list to the same period.

## SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | N/A | No new types introduced beyond existing `{ month: number; year: number }` shape already used by `MonthPicker`/`table.setPoPeriod`. |
| Return type `unknown` — use specific DTO (F006) | N/A | No new exported functions. |
| Mutation-hook naming (F002) | N/A | No hooks added. |
| Component ≤400 lines (F003, advisory) | Yes | `candidates-card.tsx` stays ~35 lines after the change, well under the limit. |
| useMutation explicit generic (F004) | N/A | No `useMutation` touched. |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | N/A | No schema changes; reuses existing `QueryPurchaseOrderDTO`/`QueryPurchaseRmCandidateDTO` from `@erp/shared` untouched. |
| No z.coerce.* — strict contract, FE converts at form boundary (F007, BLOCKING) | N/A | No schema changes. |
| No cross-feature .service.ts import (FS1) | N/A | No new imports; `candidates-card.tsx` keeps importing only its own feature's query. |
| Layer direction (FL1-FL3) | Yes | Change is component→component prop-drilling (`index.tsx` → `candidates-card.tsx`); no layer is skipped or inverted. |
| Leaf-prefix naming (FN1) | N/A | No new files created. |
