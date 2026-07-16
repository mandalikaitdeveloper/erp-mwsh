# Suppliers FE Alignment — Route/Sidebar Restructure + Export Column Picker

**Date:** 2026-07-16
**Branch:** `feature/suppliers-export-column-picker`
**Status:** Draft — pending user review

## 1. Problem

Two independent gaps found in the Suppliers module frontend while continuing its development:

**A. Route/sidebar placement violates the BE-mirror SOP.** Backend module layout is:

```
apps/api/src/modules/application/
├── inventory/
├── master/
├── outlet/
├── rbac/
├── suppliers/      ← top-level, peer to inventory/warehouse/outlet
├── user/
└── warehouse/
```

`suppliers` is a top-level `application/` module — same tier as `warehouse` and `outlet`. But the FE route and nav currently nest it three levels inside RM:

```
apps/web/src/app/(application)/inventory/rm/suppliers/            ← wrong: nested under inventory/rm
apps/web/src/app/(application)/inventory/rm/suppliers/import/
apps/web/src/app/(application)/inventory/rm/suppliers/fragrance/
apps/web/src/app/(application)/inventory/rm/suppliers/fragrance/import/
```

`frontend-dev-flow` SOP: "Frontend feature path WAJIB cermin backend module path." The feature code already lives correctly at the top level (`apps/web/src/features/suppliers/`) — only the route directory and sidebar nav drifted.

**B. No export column picker.** BE already supports `visibleColumns` on the export endpoint (`SUPPLIER_EXPORT_COLUMN_KEYS`, 11 columns, shared by both Supplier master and Fragrance sub-module since both partition the same `Supplier` table). FE ignores it — `toParams()` in both `supplier.service.ts` and `fragrance.service.ts` drops the field, and both list pages call `exportCsv.mutate(queryParams)` with no column selection UI. RM and FG shipped this exact pattern in the last 5 commits (`RMExportButton` / `FGExportButton`); Suppliers is the one remaining module without it.

## 2. Goal

1. Move the Suppliers route tree to the top level, matching the BE module tier, and move its sidebar entries out of "Bahan Baku (RM)" into two standalone top-level nav items (Supplier / Supplier Fragrance) — independently permission-gated, matching BE's separate RBAC namespaces.
2. Add an export column-picker to both the Supplier master list and the Fragrance list, reusing one component since both share the exact same 11-column export contract.

Non-goals: no BE changes (both `visibleColumns` support and the export column set already exist server-side), no changes to the RM-specific inline `supplier-picker.tsx` widget (API-only, no route coupling, confirmed via grep), no print/PDF (Suppliers has no print flow), no on-screen table column visibility toggle (separate concern from export columns).

## 3. Phase 0 — Route & Sidebar Restructure

### 3.1 Route moves (`git mv`, then edit the `createFileRoute` id string in each)

| From | To | Route id string |
|---|---|---|
| `app/(application)/inventory/rm/suppliers/index.tsx` | `app/(application)/suppliers/index.tsx` | `/(application)/suppliers/` |
| `app/(application)/inventory/rm/suppliers/import/index.tsx` | `app/(application)/suppliers/import/index.tsx` | `/(application)/suppliers/import/` |
| `app/(application)/inventory/rm/suppliers/fragrance/index.tsx` | `app/(application)/suppliers/fragrance/index.tsx` | `/(application)/suppliers/fragrance/` |
| `app/(application)/inventory/rm/suppliers/fragrance/import/index.tsx` | `app/(application)/suppliers/fragrance/import/index.tsx` | `/(application)/suppliers/fragrance/import/` |

`routeTree.gen.ts` is TanStack Router's generated output — do not hand-edit; it regenerates on next `bun run dev`/`bun run build`.

### 3.2 Hardcoded path references to update

| File | Line(s) | Change |
|---|---|---|
| `features/suppliers/use.supplier.ts` | 18–19 | `ROUTE_ID`/`ROUTE_PATH`: `/(application)/inventory/rm/suppliers/` → `/(application)/suppliers/`; `/inventory/rm/suppliers/` → `/suppliers/` |
| `features/suppliers/fragrance/use.fragrance.ts` | 18–19 | Same pattern → `/(application)/suppliers/fragrance/` / `/suppliers/fragrance/` |
| `features/suppliers/components/index.tsx` | 127 | `<Link to="/inventory/rm/suppliers/import">` → `/suppliers/import` |
| `features/suppliers/fragrance/components/index.tsx` | 127 | `<Link to="/inventory/rm/suppliers/fragrance/import">` → `/suppliers/fragrance/import` |
| `features/suppliers/import/components/index.tsx` | 104, 303 | `navigate({ to: "/inventory/rm/suppliers" })` → `/suppliers` |
| `features/suppliers/fragrance/import/components/index.tsx` | 104, 303 | `navigate({ to: "/inventory/rm/suppliers/fragrance" })` → `/suppliers/fragrance` |

Confirmed via full-repo grep: no test file hardcodes the old path; `features/inventory/rm/components/supplier-picker.tsx` has no route references (API-only widget) — untouched.

### 3.3 Sidebar (`components/layout/sidebar.config.ts`)

Remove "Vendor RM" and "Vendor Fragrance" from the nested `Bahan Baku (RM)` group (lines 88–101). Add **two flat top-level items** in the `Modules` group, peer to `Inventory` — not one parent with children. BE keeps `supplier:*` and `supplier:fragrance:*` as fully independent permission namespaces (`apps/api/src/lib/permissions.ts` — 5 distinct `SUPPLIER.*` keys, 5 distinct `SUPPLIER.FRAGRANCE_*` keys, no shared parent gate), so a role can be granted one without the other. Nesting Fragrance under a "Suppliers" parent that requires either permission to even render would obscure that independence; two standalone items each gated on their own key make the RBAC boundary visible in the nav itself:

```ts
{ title: "Supplier", url: "/suppliers", icon: TruckElectric, perm: PERMISSIONS.supplier.read },
{ title: "Supplier Fragrance", url: "/suppliers/fragrance", icon: FlaskConical, perm: PERMISSIONS.supplier.fragranceRead },
```

Both placed directly after `Inventory` in the `Modules` group. Each is independently hidden/shown by `filterSidebarItems` per its own `perm` — no OR-array parent gate needed since there's no parent.

`BLOCKED_SUBMODULES` (line ~147–168): remove the `"suppliers"` entry — it existed only to stop the old "Daftar RM" (`/inventory/rm`) item from lighting up while on `/inventory/rm/suppliers`; that prefix relationship no longer exists once Suppliers moves out. Keep `"fragrance"` — "Supplier" (`/suppliers`) and "Supplier Fragrance" (`/suppliers/fragrance`) are still URL-prefix nested even though they're sibling nav items now, so `isPathActive` must keep blocking `"fragrance"` as a segment or "Supplier" would show active while viewing the Fragrance page. Update the stale comment at line 159 to reference the new items/path.

### 3.4 Risk

Mechanical rename + one IA change. No BE, no schema, no data migration. Main risk is a missed reference leaving a dead link — mitigated by the grep-verified reference table above (§3.2) being exhaustive.

## 4. Phase 1 — Export Column Picker

### 4.1 Column set (BE canonical order, `SUPPLIER_EXPORT_COLUMN_KEYS`)

`slug, code, name, country, phone, currency, source, addresses, updated_by, created_at, updated_at` (11 columns — 8 from `SUPPLIER_IMPORT_HEADERS` + 3 display-only). Identical for Supplier master and Fragrance (same table, `is_fragrance` discriminator) — BE reuses the same constant for both; FE does too.

### 4.2 Changes

| # | File | Change |
|---|---|---|
| 1 | `features/suppliers/supplier.schema.ts` | Add `visibleColumns: z.string().trim().optional()` to `QuerySupplierSchema`. Add `SUPPLIER_EXPORT_COLUMN_KEYS` (as-const tuple, order above) + `SUPPLIER_EXPORT_COLUMN_LABELS` (`SLUG, CODE, NAME, COUNTRY, PHONE, CURRENCY, SOURCE, ADDRESS, UPDATED BY, CREATED AT, UPDATED AT`). |
| 2 | `features/suppliers/supplier.service.ts` | `toParams()` forwards `visibleColumns: q.visibleColumns`. |
| 3 | `features/suppliers/fragrance/fragrance.service.ts` | Same `toParams()` change (type auto-inherits from #1 via the existing re-export). |
| 4 | **NEW** `features/suppliers/components/supplier-export-button.tsx` | `SupplierExportButton` component + exported `deriveVisibleColumns()`, ported 1:1 from `features/inventory/rm/components/rm-export-button.tsx` (dropdown checkbox list, "Pilih semua"/"Kosongkan" toggle, disabled when zero selected, canonical-order join). |
| 5 | `features/suppliers/components/index.tsx` | Replace the plain "Export CSV" `Button` with `<SupplierExportButton exportCsv={exportCsv} queryParams={table.queryParams} />`. |
| 6 | `features/suppliers/fragrance/components/index.tsx` | Same wiring. Import from the parent `features/suppliers/components/` — intra-feature (fragrance is a sub-module of suppliers), not a cross-feature `.service.ts` import, so `FS1` doesn't apply. |

One component, not two: unlike RM/FG (genuinely different entities, different column sets), Supplier and Fragrance share the exact same export contract, so building a second copy would violate the Code Hygiene DRY rule (§2 — "pattern muncul ≥2x harus jadi shared component").

`QueryFragranceDTO` is a type alias of `QuerySupplierDTO` (verbatim re-export), so `SupplierExportButton`'s prop type (`UseMutationResult<Blob, ApiClientError, QuerySupplierDTO>`) accepts both call sites without generics.

### 4.3 Tests

| File | Coverage |
|---|---|
| **NEW** `test/suppliers/supplier-export-button.test.ts` | `deriveVisibleColumns`: all-selected → `undefined`; subset → canonical order (not click order); none-selected → `""`; mirrors `test/inventory/rm/rm-export-button.test.ts` exactly. |
| `test/suppliers/supplier.schema.test.ts` | `visibleColumns` accepted by `QuerySupplierSchema`. |
| `test/suppliers/supplier.service.test.ts` | `toParams`/`exportCsv` forwards `visibleColumns` onto the request. |

## 5. SOP Compliance (frontend)

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| No explicit `any` (F001) | Yes | New component/schema fields are fully typed via Zod inference; no `any` introduced. |
| Mutation-hook naming (F002) | N/A | No new `useMutation` hook — reuses existing `useSupplierActions().exportCsv` / `useFragranceActions().exportCsv`. |
| Component ≤300 lines (F003) | Yes | `supplier-export-button.tsx` mirrors `rm-export-button.tsx` (~120 lines). |
| `useMutation` explicit generic (F004) | N/A | No new mutation defined in this change. |
| No schema mirror (F005, advisory) | Yes, pre-existing | `supplier.schema.ts` already locally redeclares Request/Response/Query (SP4 migration not yet done for this module, same as RM) — adding `visibleColumns` follows the existing local pattern, does not introduce new drift beyond what already exists. |
| No cross-feature `.service.ts` import (FS1) | Yes | Fragrance imports the new button component (not a service) from its parent `features/suppliers/`, which is intra-feature. |
| Layer direction (FL1-FL3) | Yes | schema → service → components, unchanged direction. |
| Leaf-prefix naming (FN1) | Yes | New file `supplier-export-button.tsx` lives in `features/suppliers/components/`, no ancestor-prefix repetition. |

## 6. Out of Scope

- BE changes (none needed).
- RM's inline `supplier-picker.tsx` widget.
- Print/PDF export.
- On-screen `DataTable` column visibility (distinct from CSV export column selection).
- SP4 shared-schema migration for `supplier.schema.ts` (pre-existing local-mirror pattern, not introduced by this change).
