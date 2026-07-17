# Suppliers Print-to-PDF

**Date:** 2026-07-17
**Branch:** `feature/suppliers-export-column-picker`
**Status:** Draft — pending user review

## 1. Problem

Suppliers module (master + Fragrance) has CSV export with a column picker (shipped this branch) but no print-to-PDF, unlike RM/FG which both got a `Print PDF` button alongside their export button (commits `dfc03af`, `a56f26d`). The RM/FG pattern: a BE JSON endpoint (`GET .../export/print`) that returns the same rows `exportCsv` would produce, and an FE button that fetches that JSON and opens a browser print-preview window — same column-picker UX as export, different output.

## 2. Goal

Add `Print PDF` to both the Supplier master list and the Fragrance list, matching the RM/FG pattern exactly, with one simplification: Suppliers has no price/currency-conversion field, so — unlike RM's `exportRows(query, rates)` — the Supplier version takes no `rates` parameter.

**Non-goals:** BE changes to RM/FG (already shipped). A dedicated print layout beyond the existing spreadsheet-style table (`rm-print.ts`'s HTML/CSS is reused verbatim). Server-side PDF rendering — this stays a browser-print flow, same as RM/FG.

## 3. Backend Design

### 3.1 Shared schema — `packages/shared/src/suppliers/supplier.schema.ts`

New types, appended after `QuerySupplierDTO` (mirrors `packages/shared/src/inventory/rm/rm.schema.ts`'s `ExportColumnSchema`/`ExportRowSchema`/`ResponseRMExportRowsSchema` exactly — Fragrance needs no separate copy, its schema file re-exports this module's types verbatim already):

```ts
export const ExportColumnSchema = z.object({
  key: z.string(),
  label: z.string(),
});
export type ExportColumnDTO = z.infer<typeof ExportColumnSchema>;

export const ExportRowSchema = z.record(z.string(), z.union([z.string(), z.number()]));
export type ExportRowDTO = z.infer<typeof ExportRowSchema>;

export const ResponseSupplierExportRowsSchema = z.object({
  columns: z.array(ExportColumnSchema),
  rows: z.array(ExportRowSchema),
});
export type ResponseSupplierExportRowsDTO = z.infer<typeof ResponseSupplierExportRowsSchema>;
```

`apps/api/.../suppliers/supplier.schema.ts` already does `export * from "@erp/shared/suppliers/supplier.schema"` — no change needed there, the new exports flow through automatically. Same for `fragrance/fragrance.schema.ts`'s re-export.

### 3.2 Service — extract shared resolver, add `exportRows`

`apps/api/.../suppliers/supplier.service.ts`: the current `exportCsv` inlines where-clause building, the row-count guard, sort, and `findMany`. Extract that into `resolveSupplierExportRows`, shared by both `exportCsv` (CSV) and the new `exportRows` (JSON) — same split RM uses (`resolveRMExportRows`), minus the `rates: RatesMap` parameter (Supplier has no monetary field to convert):

```ts
type SupplierExportRow = Record<string, string | number>;

// Shared by exportCsv (CSV download) and exportRows (JSON, for the FE print
// column-picker) — same where/count-guard/sort/fetch, only the output format
// differs downstream.
const resolveSupplierExportRows = async (
    query: QuerySupplierDTO,
): Promise<{ allowedKeys: Array<keyof typeof SUPPLIER_EXPORT_ALL_HEADERS>; rows: SupplierExportRow[] }> => {
    const allKeys    = [...SUPPLIER_EXPORT_COLUMN_KEYS];
    const allowedKeys = query.visibleColumns
        ? query.visibleColumns
              .split(",")
              .map((k) => k.trim())
              .filter((k): k is keyof typeof SUPPLIER_EXPORT_ALL_HEADERS =>
                  Object.hasOwn(SUPPLIER_EXPORT_ALL_HEADERS, k),
              )
        : allKeys;

    const where: Prisma.SupplierWhereInput = {
        is_fragrance: false,
        deleted_at: query.trash ? { not: null } : null,
        ...(query.search && {
            OR: [
                { code:    { contains: query.search, mode: "insensitive" } },
                { name:    { contains: query.search, mode: "insensitive" } },
                { country: { contains: query.search, mode: "insensitive" } },
                { phone:   { contains: query.search, mode: "insensitive" } },
            ],
        }),
    };

    const total = await prisma.supplier.count({ where });
    if (total > SUPPLIER_EXPORT_MAX_ROWS)
        throw new BadRequestError(
            `Data terlalu besar (${total} baris). Gunakan filter. Maks ${SUPPLIER_EXPORT_MAX_ROWS} baris.`,
        );

    const sortBy    = query.sortBy    ?? "updated_at";
    const sortOrder = query.sortOrder ?? "desc";
    const orderBy: Prisma.SupplierOrderByWithRelationInput = { [sortBy]: sortOrder };

    const items = await prisma.supplier.findMany({ where, orderBy });

    const rows = items.map((row): SupplierExportRow => ({
        slug:       row.slug,
        code:       row.code,
        name:       row.name,
        country:    row.country    ?? "",
        phone:      row.phone      ?? "",
        currency:   row.currency,
        source:     row.source,
        addresses:  row.addresses  ?? "",
        updated_by: row.updated_by ?? "",
        created_at: row.created_at.toISOString(),
        updated_at: row.updated_at.toISOString(),
    }));

    return { allowedKeys, rows };
};

export const exportCsv = async (query: QuerySupplierDTO): Promise<Buffer> => {
    const { allowedKeys, rows } = await resolveSupplierExportRows(query);

    const wb    = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("Suppliers");
    sheet.columns = allowedKeys.map((key) => ({
        header: SUPPLIER_EXPORT_ALL_HEADERS[key],
        key,
        width: 20,
    }));
    rows.forEach((row) => sheet.addRow(row));

    // reason: ExcelJS types declare writeBuffer() → CsvStream, tapi runtime value adalah Buffer
    return wb.csv.writeBuffer() as unknown as Promise<Buffer>;
};

// JSON counterpart of exportCsv for the FE's print-preview column picker — same
// filter/column resolution, no ExcelJS/CSV wrapping.
export const exportRows = async (query: QuerySupplierDTO): Promise<ResponseSupplierExportRowsDTO> => {
    const { allowedKeys, rows } = await resolveSupplierExportRows(query);
    return {
        columns: allowedKeys.map((key) => ({ key, label: SUPPLIER_EXPORT_ALL_HEADERS[key] })),
        // Trim each row to allowedKeys — unlike exportCsv (ExcelJS's sheet.columns
        // definition silently drops keys not listed there), rows here are plain
        // objects and would otherwise leak every field regardless of the picker.
        rows: rows.map((row) =>
            Object.fromEntries(allowedKeys.map((key) => [key, row[key]])),
        ),
    };
};
```

`fragrance/fragrance.service.ts` gets the identical extraction (`resolveFragranceExportRows` scoped to `is_fragrance: true`, same field mapping) — its current `exportCsv` already duplicates supplier's row-building logic (confirmed: not shared between the two services), so this mirrors that existing duplication rather than introducing new coupling.

### 3.3 Controller

`apps/api/.../suppliers/supplier.controller.ts` — new handler, JSON response (not raw `Response` like the CSV handler):

```ts
export const exportRowsHandler = async (c: Context) => {
    const query = getValidated<QuerySupplierDTO>(c, "query");
    const data  = await supplierService.exportRows(query);
    return sendSuccess(c, data, 200);
};
```

Same for `fragrance/fragrance.controller.ts` calling `fragranceService.exportRows`.

### 3.4 Routes

`apps/api/.../suppliers/supplier.route.ts` — new route registered next to `/export`, before `/:slug`:

```ts
supplierRoute.get(
    "/export/print",
    requirePerm("supplier:read"),
    validate("query", QuerySupplierSchema.omit({ page: true, take: true })),
    exportRowsHandler,
);
```

`fragrance/fragrance.route.ts` — same, `requirePerm("supplier:fragrance:read")`, inserted next to its own `/export`. No new permission keys — both reuse the existing read perms, matching RM's `/export/print` reusing `inventory:rm:read`.

## 4. Frontend Design

### 4.1 Schema

`apps/web/src/features/suppliers/supplier.schema.ts` re-exports `ExportColumnDTO`/`ExportRowDTO`/`ResponseSupplierExportRowsDTO` from `@erp/shared/suppliers/supplier.schema` (these are response-only types with no FE-specific divergence — unlike `QuerySupplierSchema`, there's no reason to locally redeclare them). `fragrance/fragrance.schema.ts` re-exports the same three under its `Fragrance*` aliases, matching its existing re-export block.

### 4.2 Service

`apps/web/src/features/suppliers/supplier.service.ts` — new function, plain JSON `apiFetch` (not `apiFetchBlob` — this is JSON, not a binary download):

```ts
export const exportRows = (params: QuerySupplierDTO = {}): Promise<ResponseSupplierExportRowsDTO> =>
    apiFetch(`${BASE}/export/print`, {
        searchParams: toParams({ ...params, page: undefined, take: undefined }),
    });
```

Same in `fragrance/fragrance.service.ts` for `QueryFragranceDTO`/`ResponseFragranceExportRowsDTO` (re-exported alias) hitting `${BASE}/export/print`.

### 4.3 Print utility (new file)

`apps/web/src/features/suppliers/components/print-supplier-list.ts` — ports `apps/web/src/features/inventory/rm/components/rm-print.ts` verbatim (window.open + spreadsheet-style HTML table + `@media print` CSS + auto-trigger `window.print()` after 200ms, `escapeHtml` helper), renamed:

```ts
import type { ExportColumnDTO, ExportRowDTO } from "../supplier.schema";

export function printSupplierList(
    columns: ExportColumnDTO[],
    rows: ExportRowDTO[],
    title = "Daftar Supplier",
): boolean {
    // identical body to printRMList — window.open("", "_blank", "width=1024,height=720"),
    // same table/CSS/print-trigger script, same escapeHtml. Returns false (popup blocked)
    // or when rows/columns are empty, same as RM.
}
```

Reused as-is for Fragrance (same function, different `title` argument at the call site) — this is the one file genuinely shared between the two list pages' print flow, same reasoning as `SupplierExportButton`.

### 4.4 Print button (new file)

`apps/web/src/features/suppliers/components/supplier-print-button.tsx` — ports `rm-print-button.tsx` verbatim: dropdown column-picker identical to `SupplierExportButton`'s (reuses `deriveVisibleColumns`, `SUPPLIER_EXPORT_COLUMN_KEYS`, `SUPPLIER_EXPORT_COLUMN_LABELS` from `supplier.schema.ts` — no new column-key duplication), but the trigger calls `printAll.mutate(...)` and on success calls `printSupplierList(data.columns, data.rows, title)` instead of downloading a blob:

```tsx
interface Props {
    printAll: UseMutationResult<ResponseSupplierExportRowsDTO, ApiClientError, QuerySupplierDTO>;
    queryParams: QuerySupplierDTO;
    onPopupBlocked: () => void;
    title: string;
}
```

`title` is a prop (not hardcoded) so the same component renders `"Daftar Supplier (N item)"` from the master list and `"Daftar Supplier Fragrance (N item)"` from the Fragrance list — the one deliberate difference from copying `RMPrintButton` verbatim, where RM hardcodes its title inline since only one call site exists.

### 4.5 Hooks

`use.supplier.ts`'s `useSupplierActions()` gains a `printAll` mutation alongside `exportCsv`:

```ts
const printAll = useMutation<ResponseSupplierExportRowsDTO, ApiClientError, QuerySupplierDTO>({
    mutationFn: (params) => supplierService.exportRows(params),
    onError: (err) => {
        setError({ message: err.message || "Gagal memuat data cetak" });
    },
});
```

Returned from `useSupplierActions()` alongside `remove, restore, clean, exportCsv`. Same addition to `useFragranceActions()` in `fragrance/use.fragrance.ts`.

### 4.6 Wiring

`features/suppliers/components/index.tsx`: destructure `printAll` from `useSupplierActions()`, render `<SupplierPrintButton printAll={printAll} queryParams={table.queryParams} title={\`Daftar Supplier (${meta?.total ?? 0} item)\`} onPopupBlocked={() => setError({ message: "Popup print diblokir browser. Izinkan popup untuk situs ini." })} />` next to `SupplierExportButton`, inside the same `<Can perm={PERMISSIONS.supplier.read}>` gate. Same in `fragrance/components/index.tsx` with `PERMISSIONS.supplier.fragranceRead` and the Fragrance title.

## 5. Testing

### Backend
`apps/api/src/test/suppliers/supplier.service.test.ts` — new `describe("supplierService.exportRows", ...)` block, 3 cases mirroring `rm.service.test.ts`'s `exportRows` suite exactly:
1. No `visibleColumns` → all 11 columns, `rows.length >= 1`.
2. `visibleColumns: "slug,name"` → `columns` and each row's keys reduce to exactly `["slug", "name"]`.
3. `visibleColumns: "slug,__invalid__"` → invalid key silently dropped, `columns` reduces to `["slug"]`.

Same 3-case block added to `apps/api/src/test/suppliers/fragrance.service.test.ts` against `fragranceService.exportRows`.

Integration: extend `apps/api/src/test/suppliers/supplier.routes.test.ts` and `apps/api/src/test/suppliers/fragrance.routes.test.ts` with a `GET /export/print` case asserting `200` + JSON body shape, mirroring each file's existing `GET /export` CSV test structure.

### Frontend
No new test for `print-supplier-list.ts` — `rm-print.ts` (the file it's ported from) has no test in the codebase either; it's a pure `window.open`/DOM side-effect function, consistent with the existing precedent of not unit-testing it. `deriveVisibleColumns` is already covered by `supplier-export-button.test.ts` and reused unchanged by the print button, so no duplicate test needed there.

## 6. SOP Compliance — Backend (`docs/conventions/sop-design-rules.md`)

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema 4-pair + Iron Law (R005) | N/A | No new Request/Response/Query/Param CRUD schema — `ExportColumnSchema`/`ExportRowSchema`/`ResponseSupplierExportRowsSchema` are response-only, additive, mirror RM's existing precedent exactly. |
| Mutation handler logActivity (R002) | N/A | `exportRowsHandler` is a read (GET), not a mutation. |
| ≥2 mutations → $transaction (R003) | N/A | No mutation, single read query. |
| Single mutation try/catch (R007) | N/A | No mutation. |
| ApiResponse not c.json (R004) | Yes | `exportRowsHandler` returns `sendSuccess(c, data, 200)`, not raw `c.json`. |
| Route default export (R006) | Yes | `supplierRoute`/`fragranceRoute` already `export default`; unchanged. |
| DB-isolation — only service touches prisma (D1) | Yes | `resolveSupplierExportRows`/`resolveFragranceExportRows` are the only new code touching `prisma`, inside `*.service.ts`. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | New code added to existing `.service.ts`/`.controller.ts`/`.route.ts` files, same layer direction (route → controller → service → schema), no new files outside approved suffixes. |
| Index design (backend-database) | N/A | No new `where`/`orderBy` column — `exportRows` reuses `resolveSupplierExportRows`'s existing where/orderBy, already indexed (`[is_fragrance, deleted_at, ...]`). |
| Raw SQL safety (backend-service §B) | N/A | Prisma query builder only, no raw SQL. |
| HTTP status codes (backend-controller-routes) | Yes | 200 for the JSON read, matching the read-endpoint convention; no create/mutation status needed. |
| Type safety — no any (backend-type-safety) | Yes | `resolveSupplierExportRows` return type explicit (`{ allowedKeys, rows: SupplierExportRow[] }`), `SupplierExportRow = Record<string, string | number>` — no `any`. |
| Testing — unit + integration (backend-testing) | Yes | §5 above: 3-case unit suite per module + integration route test. |
| Import pipeline (backend-import-pipeline) | N/A | Not an import feature. |
| Export CSV (backend-export-csv) | Yes | `exportRows` reuses the exact same `SUPPLIER_EXPORT_COLUMN_KEYS`/`SUPPLIER_EXPORT_ALL_HEADERS` header source as `exportCsv` — round-trip consistency preserved by construction (same resolver, same header map). `EXPORT_MAX_ROWS` guard inherited via the shared resolver. |

## 7. SOP Compliance — Frontend (`docs/conventions/frontend-sop-design-rules.md`)

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| No explicit any (F001) | Yes | All new types explicit (`ExportColumnDTO`, `ExportRowDTO`, `ResponseSupplierExportRowsDTO`, mutation generics). |
| Mutation-hook naming (F002) | N/A | `printAll` mutation lives inside the existing `useSupplierActions`/`useFragranceActions` (already `useAction*`-named per the hook's own name), not a new bare `use[X]` hook. |
| Component ≤400 lines (F003) | Yes | `supplier-print-button.tsx` mirrors `rm-print-button.tsx` (~130 lines); `print-supplier-list.ts` mirrors `rm-print.ts` (~160 lines, not a component — a plain utility, F003 doesn't apply to it structurally but it's well under any reasonable size anyway). |
| useMutation explicit generic (F004) | Yes | `printAll: useMutation<ResponseSupplierExportRowsDTO, ApiClientError, QuerySupplierDTO>`. |
| No schema mirror (F005, advisory) | Yes | New response types (`ExportColumnDTO`/`ExportRowDTO`/`ResponseSupplierExportRowsDTO`) are re-exported directly from `@erp/shared`, not locally redeclared — no new F005 debt introduced (existing `QuerySupplierSchema` local-mirror debt is unrelated, pre-existing, untouched by this design). |
| No cross-feature .service.ts import (FS1) | Yes | Fragrance imports `printSupplierList` (a component-tier utility) and `SupplierPrintButton` from the parent `features/suppliers/components/` — intra-feature, same reasoning already established for `SupplierExportButton`. |
| Layer direction (FL1-FL3) | Yes | schema → service → components, unchanged direction; hooks (`use.supplier.ts`) sit between service and components as usual. |
| Leaf-prefix naming (FN1) | Yes | `print-supplier-list.ts` / `supplier-print-button.tsx` live in `features/suppliers/components/`, no ancestor-prefix repetition. |

## 8. Out of Scope

- Server-side/headless PDF rendering (Puppeteer, etc.) — stays browser-print, matching RM/FG.
- A dedicated print CSS/layout redesign — `rm-print.ts`'s existing table styling is reused as-is.
- New permission keys — reuses `supplier:read` / `supplier:fragrance:read`.
- Import/sheet-sync modules — untouched.
