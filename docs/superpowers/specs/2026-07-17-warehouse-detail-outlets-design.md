# Warehouse Detail Page + Supplied-Outlets Display + List Card-Grid

**Date:** 2026-07-17
**Branch:** `feature/warehouse-module-fe`
**Status:** Draft — pending user review

## 1. Problem

Warehouse FE (`apps/web/src/features/warehouse/`, `apps/web/src/app/(application)/warehouse/`) already ships full CRUD: list with search/filter/sort/pagination, create/edit dialog, soft-delete/restore/clean-trash, permission gating. All wired to the BE contract in `apps/api/src/modules/application/warehouse/`.

One BE-supported field is never surfaced: `GET /api/app/warehouse/:slug` returns `outlets` — the list of active outlets this warehouse supplies via the `OutletWarehouse` junction (`warehouse.service.ts:36-47`, `mapDetail`). The FE mirror schema (`features/warehouse/warehouse.schema.ts:51-73`, `WarehouseSuppliedOutletSchema`/`ResponseWarehouseSchema.outlets`) already models this field, but **no component in the codebase reads it** — the list table omits it (BE contract) and there is no detail view to show it.

This also means the codebase has never had a record-detail page for any master-data module. Confirmed by search: zero `$param` route folders anywhere under `apps/web/src/app/`, and no `errorComponent`/`notFoundComponent` used on any existing route. Every other module (suppliers, outlet, inventory RM/FG, master/unit, master/exchange-rate) is list-page + dialog only. This spec introduces that pattern for the first time — scoped to Warehouse only, not a router-wide change.

## 2. Goal

1. Add a read-only detail page at `/warehouse/$slug` showing all warehouse fields plus the `outlets` it supplies (code, name, type, priority).
2. Add a "Detail" row action in the warehouse table linking to it.
3. Reuse every existing piece of warehouse data/mutation plumbing (`warehouseQueries`, `useWarehouse`, `useWarehouseActions`, `useWarehouseForm`, `WarehouseFormDialog`) — zero new query, zero new mutation hook.
4. Convert the main Warehouse list (`/warehouse`) from `<DataTable>` (row/table) to a card grid, keeping search, type filter, sort, trash toggle, and pagination behavior identical to today.

Non-goals: print/PDF report for Warehouse (out of scope per user — separate concern from the RM/FG/Suppliers print work on another branch), inline/on-page edit form (Edit stays the existing dialog, opened from the detail page), editing the supply relation from the Warehouse side (that's owned by Outlet's `supply-warehouse-picker.tsx`, read-only here), bulk actions, geo/radius query on `latitude`/`longitude`, converting any **other** module's list to a card grid (Warehouse only).

## 3. Design

### 3.1 Route — `apps/web/src/app/(application)/warehouse/$slug/index.tsx` (NEW)

Thin route, mirrors `frontend-dev-flow` Step 5 canonical shape (`$id/index.tsx` pattern, keyed on `slug` since Warehouse's public identity is the slug, not `id`, consistent with every other warehouse route/hook already using `slug`):

```tsx
import { createFileRoute, Link } from "@tanstack/react-router";
import { ApiClientError } from "@/lib/api";
import { warehouseQueries } from "@/features/warehouse/warehouse.queries";
import { WarehouseDetail } from "@/features/warehouse/components/detail";

export const Route = createFileRoute("/(application)/warehouse/$slug/")({
    loader: ({ context, params }) =>
        context.queryClient.ensureQueryData(warehouseQueries.detail(params.slug)),
    component: WarehouseDetailPage,
    pendingComponent: WarehouseDetailPending,
    errorComponent: WarehouseDetailError,
});

function WarehouseDetailPage() {
    const { slug } = Route.useParams();
    return <WarehouseDetail slug={slug} />;
}
```

`errorComponent` checks `error instanceof ApiClientError && error.status === 404` (`ApiClientError.status`, confirmed `lib/api.ts:32`) to render "Gudang tidak ditemukan" + a `Link to="/warehouse"` back to the list, vs. a generic failure message for anything else (network, 500). `pendingComponent` renders a lightweight skeleton block (not `TableSkeleton` — that's table-shaped; a simple `Card` + pulse placeholder matching the detail layout).

### 3.2 Component — `apps/web/src/features/warehouse/components/detail.tsx` (NEW)

Flat file per `frontend-dev-flow` canonical tree (`components/detail.tsx`, not a `detail/` folder — Warehouse detail has no sub-parts needing their own files, unlike `table/columns.tsx` which separates a genuinely large `ColumnDef` array).

```tsx
interface Props {
    slug: string;
}

export function WarehouseDetail({ slug }: Props) {
    const { warehouse, isLoading } = useWarehouse(undefined, slug);
    const { has } = usePermissions();
    const canWrite = has(PERMISSIONS.warehouse.update);
    const canDelete = has(PERMISSIONS.warehouse.delete);
    const canRestore = has(PERMISSIONS.warehouse.restore);
    const navigate = useNavigate();
    const { remove, restore } = useWarehouseActions();
    const [editOpen, setEditOpen] = useState(false);

    // ... loading guard, then:
    const isTrashed = warehouse?.deleted_at != null;
    const outlets = warehouse?.outlets ?? [];

    // header: back link, name + slug + type badges + status badge
    // action buttons: isTrashed ? Restore (canRestore) : Edit (canWrite) + Hapus (canDelete)
    //   remove.mutate(slug, { onSuccess: () => navigate({ to: "/warehouse" }) })
    //   restore.mutate(slug, { onSuccess: () => navigate({ to: "/warehouse" }) })
    // info grid: address, coordinates, updated_by + updated_at, created_at
    // outlets section: "OUTLET YANG DISUPLAI (n)", empty state when outlets.length === 0
    // <WarehouseFormDialog open={editOpen} warehouse={warehouse} onOpenChange={setEditOpen} />
}
```

`useWarehouse(undefined, slug)` is the existing hook, used exactly as `frontend-query-hooks` prescribes: *"use[Module] — LIST + DETAIL (gabung, via `enabled` flag) — dipakai di List page + Detail page."* No new hook file.

Data reused as-is, nothing new:
- `warehouseQueries.detail(slug)` (`warehouse.queries.ts` — already exists)
- `useWarehouse(undefined, slug)` (`use.warehouse.ts` — already exists)
- `useWarehouseActions()` → `remove`, `restore` (already exists, same mutations the list uses)
- `WarehouseFormDialog` (`components/warehouse-form-dialog.tsx` — already exists, untouched, opened from here instead of the list)

Styling reuses exact classes already in this module (`components/index.tsx` heading gradient, `table/columns.tsx` type-badge classes) — no new visual language introduced.

### 3.3 Table — `apps/web/src/features/warehouse/components/table/columns.tsx` (MODIFY)

Add a "Detail" button to the `actions` cell (both active and trash mode — viewing a trashed record's detail before deciding to restore is useful), using `Link` from `@tanstack/react-router`:

```tsx
<Link to="/warehouse/$slug" params={{ slug: row.original.slug }}>
    <Button variant="outline" size="sm"
        className="h-7 text-[10px] py-0 px-2 font-black uppercase text-slate-600 hover:bg-slate-50 border-slate-200">
        <Eye className="h-3.5 w-3.5 mr-1" /> Detail
    </Button>
</Link>
```

Color is **slate** (neutral), not blue — blue is already the semantic color for Edit in this table; reusing it for Detail would make the two actions visually indistinguishable at a glance. Gated only by the existing `warehouse:read` permission already required to reach the list — no new permission key.

### 3.4 DRY fix — `OUTLET_TYPE_STYLES` extraction (MODIFY, 2 files)

The outlets section needs the same RETAIL/ONLINE/POPUP badge coloring already used in `features/outlet/components/table/columns.tsx:24-28` (`TYPE_STYLES` — local, unexported `const`). Copy-pasting those 3 lines into `warehouse/components/detail.tsx` would violate Code Hygiene SOP §2 ("pattern ≥2x harus jadi shared, jangan copy-paste antar fitur"). Fix: promote it to the shared FE-schema location it already sits next to.

| File | Change |
|---|---|
| `features/outlet/outlet.schema.ts` | Export `OUTLET_TYPE_STYLES: Record<string, string>` (`RETAIL`/`ONLINE`/`POPUP` → same 3 class strings), placed next to the existing `OUTLET_TYPE_LABELS` export. |
| `features/outlet/components/table/columns.tsx` | Delete the local `TYPE_STYLES` const; import `OUTLET_TYPE_STYLES` from `../../outlet.schema` instead. Zero behavior change. |
| `features/warehouse/components/detail.tsx` | Import `OUTLET_TYPE_LABELS`, `OUTLET_TYPE_STYLES` from `@/features/outlet/outlet.schema`. |

Cross-feature import of a schema-adjacent constant (not a `.service.ts`) — allowed under `FS1` ("No cross-feature `.service.ts` import... Cross-feature `.queries.ts`/hook/type import is fine — DRY-mandated reuse").

### 3.5 List — `<DataTable>` → card grid (MODIFY + delete dead code)

`<DataTable>` (`@/components/ui/table/data.tsx`) is TanStack-table-row-based — no card-render mode. Its `ColumnDef` API only ever feeds row/cell rendering, so once the table is gone, `WarehouseColumns` has zero remaining consumer.

| File | Change |
|---|---|
| `features/warehouse/components/table/columns.tsx` | **DELETE** (and the now-empty `table/` folder). `WarehouseColumns` only fed `DataTable`'s `ColumnDef`; no consumer left → dead code per Code Hygiene SOP §4. |
| **NEW** `features/warehouse/components/warehouse-card-grid.tsx` | Flat file (same convention as the existing flat `warehouse-form-dialog.tsx`). Renders `data: ResponseWarehouseDTO[]` as `grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4` of read-only `<Card>`s. Each card: name + slug (mono), type badges, address (`line-clamp-2`), coordinates (mono), `updated_at` + `Tooltip` for `updated_by`, and the same action-button block (Detail / Edit / Hapus / Restore — same permission gates, same `ConfirmDialog` usage) — all ported **verbatim** from the deleted `columns.tsx` cells, just stacked vertically in a card instead of laid out in table columns. Empty state: same `Inbox` icon + "Tidak ada data ditemukan." text `DataTable` used to show. |
| `features/warehouse/components/index.tsx` | Replace `<DataTable tableId="warehouse-table" columns={columns} data={data} .../>` with `<WarehouseCardGrid data={data} page={...} pageSize={...} total={meta?.total ?? 0} onPageChange={table.setPage} onPageSizeChange={table.setPageSize} .../>`. Drop the `columns`/`useMemo(WarehouseColumns...)` block — no `ColumnDef` needed anymore. Replace `<TableSkeleton />` with a small local card-skeleton (pulse-`Card` placeholders in the same grid classes, so layout doesn't jump on load). Add one sort `<Select>` (styled like `SelectFilter` — `h-9 text-xs font-bold`) to the existing filter row: cards have no clickable column headers, so sorting needs an explicit control. Options: Nama (A-Z) / Nama (Z-A) / Terbaru Diperbarui / Terlama Diperbarui / Terbaru Dibuat / Terlama Dibuat, each mapped to a `{sortBy, sortOrder}` pair. `onValueChange` calls `table.patch({ sortBy, sortOrder, page: 1 })` — `patch` is already returned by `useWarehouseTableState`, **zero hook changes needed**. Search input, type-filter buttons, trash toggle, clean-trash button, result count — all untouched. |

### 3.6 DRY fix — extract `DataTable`'s pagination footer (MODIFY 1, NEW 1)

`WarehouseCardGrid` needs the exact same pagination UI/behavior `<DataTable>` already has inline (page-size select, first/prev/next/last, "Menampilkan X-Y dari Z" — `data.tsx:537-627`, ~90 lines). Copy-pasting it would violate Code Hygiene SOP §2 (DRY). Fix: extract to a standalone component both consume.

| File | Change |
|---|---|
| **NEW** `apps/web/src/components/ui/table/pagination.tsx` | `DataTablePagination({ page, pageSize, total, onPageChange, onPageSizeChange, pageLength? })` — the exact prop subset `data.tsx` already uses for its footer; `totalPages`/`startItem`/`endItem` computed internally from these, same formulas as today. |
| `apps/web/src/components/ui/table/data.tsx` | Replace the inline footer JSX (lines ~537-627) with `<DataTablePagination page={page} pageSize={pageSize} total={total} onPageChange={onPageChange} onPageSizeChange={onPageSizeChange} pageLength={pageLength} />`. Pure extraction — same JSX, same props, same logic, just relocated. **Zero behavior/visual change** for every other module's table (RM, FG, Suppliers, Outlet, etc. all keep rendering identically). |

This is the one change in this spec touching a shared primitive used by every other module — scoped strictly to a mechanical, behavior-preserving extraction, verified by keeping the exact JSX/logic (no rewrite).

## 4. Error Handling

| Case | Handling |
|---|---|
| `GET /:slug` 404 (unknown slug) | Route `errorComponent` — "Gudang tidak ditemukan" card + back-to-list link. |
| `GET /:slug` network/500 | Route `errorComponent` — generic "Gagal memuat data gudang" fallback (same component, different message branch). |
| Delete fails (400 — still active outlet supplier) | Same as list: `useWarehouseActions().remove` `onError` → `errorAtom` toast. Unchanged, already implemented. |
| Restore fails | Same as list, unchanged. |

## 5. Tests

| File | Coverage |
|---|---|
| **NEW** `apps/web/src/test/warehouse/components/detail.test.tsx` | Render success (all fields + non-empty `outlets`); render with `outlets: []` → empty-state text; render `deleted_at != null` → status badge "Trash" + Restore button shown instead of Edit/Hapus; permission-gated buttons hidden when `canWrite`/`canDelete`/`canRestore` false. Mock `@tanstack/react-router` (`useNavigate`, `useParams`/`Route.useParams`), wrap in a test `QueryClientProvider` per `frontend-testing` pattern. |
— | No outlet test exists for `components/table/columns.tsx` (confirmed: `test/outlet/` only has `outlet.schema.test.ts` + `outlet.service.test.ts`). `OUTLET_TYPE_STYLES` extraction is a pure refactor with no behavior change, so no new test is added for it. |
| **NEW** `apps/web/src/test/warehouse/components/warehouse-card-grid.test.tsx` | Render N warehouses as cards; empty state (`Inbox` + text); trash mode shows Restore not Edit/Hapus; permission gating hides buttons per `canWrite`/`canDelete`/`canRestore`; action callbacks fire with the right slug. |
| — | No new test for `DataTablePagination` extraction. Zero test precedent exists yet for `apps/web/src/components/ui/*` primitives (confirmed: `test/components/` doesn't exist), and this is a behavior-preserving refactor of code every existing table-based module already exercises in practice — same judgment call as the `OUTLET_TYPE_STYLES` extraction above. |

Test placement follows the mirrored global tree (`frontend-testing`): `features/warehouse/components/detail.tsx` → `test/warehouse/components/detail.test.tsx`, not a co-located `__tests__/`.

No new BE test — `GET /:slug` already covered by `apps/api/src/test/warehouse/warehouse.routes.test.ts` (23 passing, includes detail-outlets coverage per `README.md` §7).

## 6. SOP Compliance (frontend)

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| No explicit `any` (F001) | Yes | All types come from existing `ResponseWarehouseDTO`/`WarehouseSuppliedOutletDTO` (`warehouse.schema.ts`) — no `any` introduced. |
| Mutation-hook naming (F002) | N/A | Zero new `useMutation` — reuses `useWarehouseActions().remove`/`.restore` and `useWarehouseForm` (via the reused dialog) as-is. |
| Component ≤400 lines (F003, advisory) | Yes | `detail.tsx`, `warehouse-card-grid.tsx`, and `pagination.tsx` are each single-purpose (read-only view / card renderer / pagination footer); each estimated well under 400 lines. If any grows past that during implementation, split per `component-refactoring` rather than exceed. |
| `useMutation` explicit generic (F004) | N/A | No new mutation defined in this change. |
| No schema mirror (F005, advisory) | Yes, pre-existing | `warehouse.schema.ts` already locally redeclares Request/Response/Query (SP4 not yet done for this module). This change adds zero new schema, only consumes the existing local mirror — no new drift. |
| No cross-feature `.service.ts` import (FS1) | Yes | `detail.tsx` imports `OUTLET_TYPE_LABELS`/`OUTLET_TYPE_STYLES` from `features/outlet/outlet.schema.ts` (schema constants, not a service) — explicitly allowed. |
| Layer direction (FL1-FL3) | Yes | route → component → hooks → queries/service, unchanged direction; no upper layer imported by a lower one. |
| Leaf-prefix naming (FN1) | Yes | `components/detail.tsx`, `components/warehouse-card-grid.tsx` — not sub-modules, so leaf-prefix doesn't apply; both match the existing flat-file convention already used by `warehouse-form-dialog.tsx` in this feature. |
| DRY — no copy-paste across features (Code Hygiene §2) | Yes | Two extractions instead of copy-paste: `OUTLET_TYPE_STYLES` (§3.4) and `DataTablePagination` (§3.6) — both are pre-existing patterns promoted to a shared location rather than duplicated. |
| No dead code (Code Hygiene §4) | Yes | `table/columns.tsx` deleted outright once `<DataTable>` is no longer used for Warehouse — its `ColumnDef` shape has no other consumer. |

## 7. Out of Scope

- Print/PDF report for Warehouse (separate future work, not requested here).
- Inline edit on the detail page (Edit stays the existing `WarehouseFormDialog`, just triggered from a new location).
- Editing the outlet supply relation from Warehouse (owned by Outlet's `supply-warehouse-picker.tsx`; Warehouse side stays read-only).
- Bulk actions, geo/radius query on `latitude`/`longitude` (reserved for future HRIS work per BE `README.md`).
- SP4 shared-schema migration for `warehouse.schema.ts` / `outlet.schema.ts` (pre-existing local-mirror pattern, not introduced or expanded by this change beyond the one new `OUTLET_TYPE_STYLES` export).
- Converting any other module's list (RM, FG, Suppliers, Outlet, master data, etc.) from table to card grid — Warehouse only, per explicit user scope.
- Multi-select / bulk row actions on the card grid (the table version never had them either — no regression, no new feature).
