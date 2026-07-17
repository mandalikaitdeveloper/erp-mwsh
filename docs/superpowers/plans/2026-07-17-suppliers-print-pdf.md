# Suppliers Print-to-PDF Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `Print PDF` button (with the same column picker as the export button) to both the Supplier master list and the Fragrance list, backed by a new `GET .../export/print` JSON endpoint on both BE routes.

**Architecture:** BE: extract a shared `resolve*ExportRows` helper out of each module's existing `exportCsv`, reused by a new `exportRows` service function; a thin controller handler wraps it in `sendSuccess`; a new route registers it next to `/export`. FE: a single `printSupplierList` utility (window.open + HTML table + auto-`window.print()`) and a single `SupplierPrintButton` component are shared by both the Supplier master and Fragrance list pages — mirrors the RM/FG `exportRows`/print pattern (`apps/web/src/features/inventory/rm/components/rm-print.ts` / `rm-print-button.tsx`), minus RM's currency-conversion (`RatesMap`) parameter, which Suppliers has no use for.

**Tech Stack:** Hono + Prisma + Bun (BE), TanStack Start + React 19 + TanStack Query (FE), Zod (`@erp/shared`), Vitest 4 (FE tests) / `bun test` (BE tests).

## Global Constraints

- No new permission keys — reuses `supplier:read` / `supplier:fragrance:read` on the new routes, matching RM's `/export/print` reusing `inventory:rm:read`.
- No explicit `any` (F001 / backend-type-safety). `SupplierExportRow = Record<string, string | number>` typed explicitly throughout.
- `ApiResponse.sendSuccess(c, data, status)` for the new controller handler, never raw `c.json` (R004).
- Route `validate("query", QuerySupplierSchema.omit({ page: true, take: true }))` before the handler, static route registered before `/:slug` (R006 pattern, matches existing `/export`).
- Only `*.service.ts` touches `prisma` (D1) — the new `resolveSupplierExportRows`/`resolveFragranceExportRows` live in the service files, nowhere else.
- FE: `useMutation` explicit generic `<ResponseSupplierExportRowsDTO, ApiClientError, QuerySupplierDTO>` (F004). New response types re-exported from `@erp/shared`, not locally redeclared (F005 — no new debt). Fragrance importing `SupplierPrintButton`/`printSupplierList` from the parent `features/suppliers/components/` is intra-feature, not FS1 cross-feature.
- Component files ≤ 400 lines (F003).
- Run `bun test src/test/suppliers/` (from `apps/api`) after each BE task; run `cd apps/web && bun run check && bunx vitest run src/test/suppliers/` after each FE task.

---

## Task 1: Shared export-rows schema (`packages/shared`)

**Files:**
- Modify: `packages/shared/src/suppliers/supplier.schema.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: `ExportColumnSchema`/`ExportColumnDTO`, `ExportRowSchema`/`ExportRowDTO`, `ResponseSupplierExportRowsSchema`/`ResponseSupplierExportRowsDTO`. Tasks 2-3 (BE service/controller) and Tasks 4, 6 (FE schema/service) import these by name.

- [ ] **Step 1: Add the export-rows types**

Append to `packages/shared/src/suppliers/supplier.schema.ts` (after the existing `export type QuerySupplierDTO = z.input<typeof QuerySupplierSchema>;` line, before `ParamSupplierSchema`):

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

- [ ] **Step 2: Typecheck the shared package**

Run: `bunx tsc --noEmit -p packages/shared` (or, if that package has no standalone tsconfig, run `bunx tsc --noEmit -p apps/api` — it re-exports this file, so a type error here surfaces there)
Expected: 0 errors.

- [ ] **Step 3: Commit**

```bash
git add packages/shared/src/suppliers/supplier.schema.ts
git commit -m "feat(shared): add ExportColumnSchema/ExportRowSchema/ResponseSupplierExportRowsSchema"
```

---

## Task 2: Supplier BE — `exportRows` service + controller + route

**Files:**
- Modify: `apps/api/src/modules/application/suppliers/supplier.service.ts`
- Modify: `apps/api/src/modules/application/suppliers/supplier.controller.ts`
- Modify: `apps/api/src/modules/application/suppliers/supplier.route.ts`
- Test: `apps/api/src/test/suppliers/supplier.service.test.ts`
- Test: `apps/api/src/test/suppliers/supplier.routes.test.ts`

**Interfaces:**
- Consumes: `ResponseSupplierExportRowsDTO` (Task 1).
- Produces: `supplierService.exportRows(query: QuerySupplierDTO): Promise<ResponseSupplierExportRowsDTO>`; `exportRowsHandler`; `GET /api/app/suppliers/export/print`. Task 5 (FE service) calls this route by URL, not by importing BE code — no direct code dependency, only the HTTP contract.

- [ ] **Step 1: Write the failing unit test**

In `apps/api/src/test/suppliers/supplier.service.test.ts`, append after the existing `describe("SupplierService.exportCsv", ...)` block (which ends around line 494 with the round-trip test) — reuse the same `mockSupplierForExport` fixture already defined above that block:

```ts

describe("SupplierService.exportRows", () => {
    let origCount:   typeof prisma.supplier.count;
    let origFindMany: typeof prisma.supplier.findMany;

    beforeEach(() => {
        origCount    = prisma.supplier.count;
        origFindMany = prisma.supplier.findMany;
        prisma.supplier.count    = (() => Promise.resolve(1)) as typeof prisma.supplier.count;
        prisma.supplier.findMany = (() => Promise.resolve([mockSupplierForExport])) as typeof prisma.supplier.findMany;
    });

    afterEach(() => {
        prisma.supplier.count    = origCount;
        prisma.supplier.findMany = origFindMany;
    });

    it("returns all 11 columns by default, same shape as exportCsv", async () => {
        const data = await SupplierService.exportRows({});
        expect(data.columns).toHaveLength(11);
        expect(data.columns.map((c) => c.key)).toContain("slug");
        expect(data.columns.map((c) => c.key)).toContain("updated_by");
        expect(data.rows).toHaveLength(1);
        expect(data.rows[0]!.slug).toBe("pt-export-test");
    });

    it("visibleColumns filters both columns and each row's keys", async () => {
        const data = await SupplierService.exportRows({ visibleColumns: "slug,code,name" });
        expect(data.columns.map((c) => c.key)).toEqual(["slug", "code", "name"]);
        expect(Object.keys(data.rows[0]!).sort()).toEqual(["code", "name", "slug"]);
    });

    it("invalid visibleColumns keys are silently ignored", async () => {
        const data = await SupplierService.exportRows({ visibleColumns: "slug,INVALID_KEY" });
        expect(data.columns.map((c) => c.key)).toEqual(["slug"]);
    });

    it("throws BadRequestError when count > SUPPLIER_EXPORT_MAX_ROWS", async () => {
        prisma.supplier.count = (() => Promise.resolve(SUPPLIER_EXPORT_MAX_ROWS + 1)) as typeof prisma.supplier.count;
        await expect(SupplierService.exportRows({})).rejects.toMatchObject({ statusCode: 400 });
    });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd apps/api && bun test src/test/suppliers/supplier.service.test.ts -t "exportRows"`
Expected: FAIL — `SupplierService.exportRows` is not a function.

- [ ] **Step 3: Extract `resolveSupplierExportRows` and add `exportRows`**

In `apps/api/src/modules/application/suppliers/supplier.service.ts`, replace the existing `exportCsv` function:

```ts
export const exportCsv = async (query: QuerySupplierDTO): Promise<Buffer> => {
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

    const wb    = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("Suppliers");
    sheet.columns = allowedKeys.map((key) => ({
        header: SUPPLIER_EXPORT_ALL_HEADERS[key],
        key,
        width: 20,
    }));

    items.forEach((row) => {
        sheet.addRow({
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
        });
    });

    // reason: ExcelJS types declare writeBuffer() → CsvStream, tapi runtime value adalah Buffer
    return wb.csv.writeBuffer() as unknown as Promise<Buffer>;
};
```

with:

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

And add `ResponseSupplierExportRowsDTO` to the type-only import block at the top of the file:

```ts
import type {
    RequestSupplierDTO,
    ResponseSupplierDTO,
    QuerySupplierDTO,
    ResponseSupplierExportRowsDTO,
} from "./supplier.schema.js";
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd apps/api && bun test src/test/suppliers/supplier.service.test.ts`
Expected: PASS — both the new `exportRows` suite and the pre-existing `exportCsv` suite (unaffected by the extraction) are green.

- [ ] **Step 5: Add the controller handler**

In `apps/api/src/modules/application/suppliers/supplier.controller.ts`, append after `exportHandler`:

```ts
export const exportRowsHandler = async (c: Context) => {
    const query = getValidated<QuerySupplierDTO>(c, "query");
    const data  = await supplierService.exportRows(query);
    return sendSuccess(c, data, 200);
};
```

- [ ] **Step 6: Register the route**

In `apps/api/src/modules/application/suppliers/supplier.route.ts`, add `exportRowsHandler` to the controller import:

```ts
import {
    listHandler,
    detailHandler,
    createHandler,
    updateHandler,
    softDeleteHandler,
    restoreHandler,
    cleanTrashHandler,
    exportHandler,
    exportRowsHandler,
} from "./supplier.controller.js";
```

Then insert the new route immediately after the existing `/export` route (still before the `// Dynamic /:slug routes` comment):

```ts
supplierRoute.get(
    "/export",
    requirePerm("supplier:read"),
    validate("query", QuerySupplierSchema.omit({ page: true, take: true })),
    exportHandler,
);

// JSON counterpart of /export for the FE print column-picker — MUST be before /:slug
supplierRoute.get(
    "/export/print",
    requirePerm("supplier:read"),
    validate("query", QuerySupplierSchema.omit({ page: true, take: true })),
    exportRowsHandler,
);
```

- [ ] **Step 7: Write the failing integration test**

In `apps/api/src/test/suppliers/supplier.routes.test.ts`, append after the existing `describe("GET /api/app/suppliers/export", ...)` block:

```ts

describe("GET /api/app/suppliers/export/print", () => {
    const exportRowsSpy = spyOn(supplierService, "exportRows");

    afterEach(() => { exportRowsSpy.mockReset(); });
    afterAll(() => { exportRowsSpy.mockRestore(); });

    it("200 — returns JSON { columns, rows } with valid Bearer token", async () => {
        exportRowsSpy.mockResolvedValue({
            columns: [{ key: "slug", label: "SLUG" }],
            rows: [{ slug: "pt-test" }],
        });
        const res = await app.request("/api/app/suppliers/export/print", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.columns).toEqual([{ key: "slug", label: "SLUG" }]);
        expect(body.data.rows).toEqual([{ slug: "pt-test" }]);
    });

    it("401 — without Bearer token", async () => {
        const res = await app.request("/api/app/suppliers/export/print");
        expect(res.status).toBe(401);
    });

    it("403 — no supplier:read permission", async () => {
        exportRowsSpy.mockResolvedValue({ columns: [], rows: [] });
        const res = await app.request("/api/app/suppliers/export/print", {
            headers: auth(noPermToken),
        });
        expect(res.status).toBe(403);
    });

    it("400 — when exportRows throws BadRequestError (too many rows)", async () => {
        exportRowsSpy.mockRejectedValue(new BadRequestError("Data terlalu besar (50001 baris). Gunakan filter. Maks 50000 baris."));
        const res = await app.request("/api/app/suppliers/export/print", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(400);
    });
});
```

- [ ] **Step 8: Run the test to verify it passes**

Run: `cd apps/api && bun test src/test/suppliers/supplier.routes.test.ts`
Expected: PASS, all cases in the new block green plus every pre-existing case in the file unaffected.

- [ ] **Step 9: Full suite + typecheck**

Run: `cd apps/api && bun test src/test/suppliers/supplier.service.test.ts src/test/suppliers/supplier.routes.test.ts && bunx tsc --noEmit`
Expected: 0 failures, 0 type errors.

- [ ] **Step 10: Commit**

```bash
git add apps/api/src/modules/application/suppliers/supplier.service.ts apps/api/src/modules/application/suppliers/supplier.controller.ts apps/api/src/modules/application/suppliers/supplier.route.ts apps/api/src/test/suppliers/supplier.service.test.ts apps/api/src/test/suppliers/supplier.routes.test.ts
git commit -m "feat(api): add GET /suppliers/export/print (exportRows JSON, for FE print)"
```

---

## Task 3: Fragrance BE — `exportRows` service + controller + route

**Files:**
- Modify: `apps/api/src/modules/application/suppliers/fragrance/fragrance.service.ts`
- Modify: `apps/api/src/modules/application/suppliers/fragrance/fragrance.controller.ts`
- Modify: `apps/api/src/modules/application/suppliers/fragrance/fragrance.route.ts`
- Test: `apps/api/src/test/suppliers/fragrance.service.test.ts`
- Test: `apps/api/src/test/suppliers/fragrance.routes.test.ts`

**Interfaces:**
- Consumes: `ResponseFragranceExportRowsDTO` — actually the same `ResponseSupplierExportRowsDTO` re-exported under the fragrance schema's alias (Task 1, via `fragrance.schema.ts`'s existing verbatim re-export block — no change needed to that file, `ResponseSupplierExportRowsDTO` already flows through once Task 1 lands, same as every other type in that file).
- Produces: `fragranceService.exportRows(query: QueryFragranceDTO): Promise<ResponseSupplierExportRowsDTO>`; `exportRowsHandler`; `GET /api/app/suppliers/fragrance/export/print`.

- [ ] **Step 1: Write the failing unit test**

`apps/api/src/test/suppliers/fragrance.service.test.ts` already has a `mockFragranceForExport` fixture and a `describe("fragranceService.exportCsv", ...)` block (lines 195-219) that monkey-patches `prisma.supplier.count`/`findMany` the same way `supplier.service.test.ts` does. Append a new block directly after that `exportCsv` describe block closes, reusing `mockFragranceForExport`:

```ts

describe("fragranceService.exportRows", () => {
    let origCount:   typeof prisma.supplier.count;
    let origFindMany: typeof prisma.supplier.findMany;

    beforeEach(() => {
        origCount    = prisma.supplier.count;
        origFindMany = prisma.supplier.findMany;
        prisma.supplier.count    = (() => Promise.resolve(1)) as typeof prisma.supplier.count;
        prisma.supplier.findMany = (() => Promise.resolve([mockFragranceForExport])) as typeof prisma.supplier.findMany;
    });

    afterEach(() => {
        prisma.supplier.count    = origCount;
        prisma.supplier.findMany = origFindMany;
    });

    it("returns all 11 columns by default, same shape as exportCsv", async () => {
        const data = await FragranceService.exportRows({});
        expect(data.columns).toHaveLength(11);
        expect(data.rows).toHaveLength(1);
    });

    it("visibleColumns filters both columns and each row's keys", async () => {
        const data = await FragranceService.exportRows({ visibleColumns: "slug,code,name" });
        expect(data.columns.map((c) => c.key)).toEqual(["slug", "code", "name"]);
        expect(Object.keys(data.rows[0]!).sort()).toEqual(["code", "name", "slug"]);
    });

    it("invalid visibleColumns keys are silently ignored", async () => {
        const data = await FragranceService.exportRows({ visibleColumns: "slug,INVALID_KEY" });
        expect(data.columns.map((c) => c.key)).toEqual(["slug"]);
    });

    it("throws BadRequestError when count > SUPPLIER_EXPORT_MAX_ROWS", async () => {
        prisma.supplier.count = (() => Promise.resolve(SUPPLIER_EXPORT_MAX_ROWS + 1)) as typeof prisma.supplier.count;
        await expect(FragranceService.exportRows({})).rejects.toMatchObject({ statusCode: 400 });
    });
});
```

`FragranceService`, `mockFragranceForExport`, and `SUPPLIER_EXPORT_MAX_ROWS` are all already imported/defined earlier in this file (lines 3, 6-9, 195) — no new imports needed for this step.

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd apps/api && bun test src/test/suppliers/fragrance.service.test.ts -t "exportRows"`
Expected: FAIL — `exportRows` is not a function.

- [ ] **Step 3: Extract `resolveFragranceExportRows` and add `exportRows`**

In `apps/api/src/modules/application/suppliers/fragrance/fragrance.service.ts`, replace the existing `exportCsv` function (the one building `allKeys`/`allowedKeys`/`where` with `is_fragrance: true`, worksheet `"Fragrance Suppliers"`) with:

```ts
type SupplierExportRow = Record<string, string | number>;

// Shared by exportCsv (CSV download) and exportRows (JSON, for the FE print
// column-picker) — same where/count-guard/sort/fetch, only the output format
// differs downstream. Mirrors supplier.service.ts's resolveSupplierExportRows,
// scoped to is_fragrance: true.
const resolveFragranceExportRows = async (
    query: QueryFragranceDTO,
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
        is_fragrance: true,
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

export const exportCsv = async (query: QueryFragranceDTO): Promise<Buffer> => {
    const { allowedKeys, rows } = await resolveFragranceExportRows(query);

    const wb    = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("Fragrance Suppliers");
    sheet.columns = allowedKeys.map((key) => ({
        header: SUPPLIER_EXPORT_ALL_HEADERS[key],
        key,
        width: 20,
    }));
    rows.forEach((row) => sheet.addRow(row));

    // reason: ExcelJS types declare writeBuffer() → CsvStream, tapi runtime value adalah Buffer
    return wb.csv.writeBuffer() as unknown as Promise<Buffer>;
};

// JSON counterpart of exportCsv for the FE's print-preview column picker.
export const exportRows = async (query: QueryFragranceDTO): Promise<ResponseSupplierExportRowsDTO> => {
    const { allowedKeys, rows } = await resolveFragranceExportRows(query);
    return {
        columns: allowedKeys.map((key) => ({ key, label: SUPPLIER_EXPORT_ALL_HEADERS[key] })),
        rows: rows.map((row) =>
            Object.fromEntries(allowedKeys.map((key) => [key, row[key]])),
        ),
    };
};
```

Add `ResponseSupplierExportRowsDTO` to the type-only import block at the top of the file:

```ts
import type {
    RequestFragranceDTO,
    ResponseFragranceDTO,
    QueryFragranceDTO,
    ResponseSupplierExportRowsDTO,
} from "./fragrance.schema.js";
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd apps/api && bun test src/test/suppliers/fragrance.service.test.ts`
Expected: PASS — new `exportRows` suite and pre-existing `exportCsv` suite both green.

- [ ] **Step 5: Add the controller handler**

In `apps/api/src/modules/application/suppliers/fragrance/fragrance.controller.ts`, append after `exportHandler`:

```ts
export const exportRowsHandler = async (c: Context) => {
    const query = getValidated<QueryFragranceDTO>(c, "query");
    const data  = await fragranceService.exportRows(query);
    return sendSuccess(c, data, 200);
};
```

- [ ] **Step 6: Register the route**

In `apps/api/src/modules/application/suppliers/fragrance/fragrance.route.ts`, add `exportRowsHandler` to the controller import:

```ts
import {
    listHandler,
    detailHandler,
    createHandler,
    updateHandler,
    softDeleteHandler,
    restoreHandler,
    cleanTrashHandler,
    exportHandler,
    exportRowsHandler,
} from "./fragrance.controller.js";
```

Insert the new route immediately after the existing `/export` route:

```ts
fragranceRoute.get("/export",
    requirePerm("supplier:fragrance:read"),
    validate("query", QueryFragranceSchema.omit({ page: true, take: true })),
    exportHandler,
);

// JSON counterpart of /export for the FE print column-picker — MUST be before /:slug
fragranceRoute.get("/export/print",
    requirePerm("supplier:fragrance:read"),
    validate("query", QueryFragranceSchema.omit({ page: true, take: true })),
    exportRowsHandler,
);
```

- [ ] **Step 7: Write the failing integration test**

In `apps/api/src/test/suppliers/fragrance.routes.test.ts`, append after the existing `describe("GET /api/app/suppliers/fragrance/export", ...)` block:

```ts

describe("GET /api/app/suppliers/fragrance/export/print", () => {
    const exportRowsSpy = spyOn(fragranceService, "exportRows");

    afterEach(() => { exportRowsSpy.mockReset(); });
    afterAll(() => { exportRowsSpy.mockRestore(); });

    it("200 — returns JSON { columns, rows } with valid Bearer token", async () => {
        exportRowsSpy.mockResolvedValue({
            columns: [{ key: "slug", label: "SLUG" }],
            rows: [{ slug: "fragrance-test" }],
        });
        const res = await app.request("/api/app/suppliers/fragrance/export/print", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.columns).toEqual([{ key: "slug", label: "SLUG" }]);
        expect(body.data.rows).toEqual([{ slug: "fragrance-test" }]);
    });

    it("401 — without Bearer token", async () => {
        const res = await app.request("/api/app/suppliers/fragrance/export/print");
        expect(res.status).toBe(401);
    });

    it("403 — no supplier:fragrance:read permission", async () => {
        exportRowsSpy.mockResolvedValue({ columns: [], rows: [] });
        const res = await app.request("/api/app/suppliers/fragrance/export/print", {
            headers: auth(noPermToken),
        });
        expect(res.status).toBe(403);
    });

    it("400 — when exportRows throws BadRequestError (too many rows)", async () => {
        exportRowsSpy.mockRejectedValue(new BadRequestError("Data terlalu besar (50001 baris). Gunakan filter. Maks 50000 baris."));
        const res = await app.request("/api/app/suppliers/fragrance/export/print", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(400);
    });
});
```

`fragranceService`, `superToken`, `noPermToken`, `auth`, and `BadRequestError` are all already imported/defined earlier in this file (the same names `spyOn(fragranceService, "exportCsv")` in the block above already uses).

- [ ] **Step 8: Run the test to verify it passes**

Run: `cd apps/api && bun test src/test/suppliers/fragrance.routes.test.ts`
Expected: PASS.

- [ ] **Step 9: Full suite + typecheck**

Run: `cd apps/api && bun test src/test/suppliers/ && bunx tsc --noEmit`
Expected: 0 failures, 0 type errors — includes Task 2's suppliers suite too, confirming both modules coexist cleanly.

- [ ] **Step 10: Commit**

```bash
git add apps/api/src/modules/application/suppliers/fragrance/fragrance.service.ts apps/api/src/modules/application/suppliers/fragrance/fragrance.controller.ts apps/api/src/modules/application/suppliers/fragrance/fragrance.route.ts apps/api/src/test/suppliers/fragrance.service.test.ts apps/api/src/test/suppliers/fragrance.routes.test.ts
git commit -m "feat(api): add GET /suppliers/fragrance/export/print (exportRows JSON, for FE print)"
```

---

## Task 4: FE schema re-exports

**Files:**
- Modify: `apps/web/src/features/suppliers/supplier.schema.ts`
- Modify: `apps/web/src/features/suppliers/fragrance/fragrance.schema.ts`

**Interfaces:**
- Consumes: `ExportColumnDTO`, `ExportRowDTO`, `ResponseSupplierExportRowsDTO` from `@erp/shared/suppliers/supplier.schema` (Task 1).
- Produces: same three types available from `./supplier.schema` and (aliased) `./fragrance.schema` for Tasks 5-9.

- [ ] **Step 1: Re-export in the supplier schema**

In `apps/web/src/features/suppliers/supplier.schema.ts`, add to the existing shared import block:

```ts
import {
    SUPPLIER_SORT_KEYS,
    ParamSupplierSchema,
    type ParamSupplierDTO,
    ExportColumnSchema,
    type ExportColumnDTO,
    ExportRowSchema,
    type ExportRowDTO,
    ResponseSupplierExportRowsSchema,
    type ResponseSupplierExportRowsDTO,
} from "@erp/shared/suppliers/supplier.schema";

export {
    SUPPLIER_SORT_KEYS,
    ParamSupplierSchema,
    type ParamSupplierDTO,
    ExportColumnSchema,
    type ExportColumnDTO,
    ExportRowSchema,
    type ExportRowDTO,
    ResponseSupplierExportRowsSchema,
    type ResponseSupplierExportRowsDTO,
};
```

- [ ] **Step 2: Re-export in the fragrance schema**

In `apps/web/src/features/suppliers/fragrance/fragrance.schema.ts`, add to both the `export { ... }` and `export type { ... }` blocks that already re-export from `../supplier.schema`:

```ts
export {
    RequestSupplierSchema as RequestFragranceSchema,
    ResponseSupplierSchema as ResponseFragranceSchema,
    QuerySupplierSchema as QueryFragranceSchema,
    ParamSupplierSchema as ParamFragranceSchema,
    SUPPLIER_SOURCE_VALUES as FRAGRANCE_SOURCE_VALUES,
    SUPPLIER_CURRENCY_VALUES as FRAGRANCE_CURRENCY_VALUES,
    SUPPLIER_SORT_KEYS as FRAGRANCE_SORT_KEYS,
    ExportColumnSchema,
    ExportRowSchema,
    ResponseSupplierExportRowsSchema as ResponseFragranceExportRowsSchema,
} from "../supplier.schema";

export type {
    RequestSupplierDTO as RequestFragranceDTO,
    ResponseSupplierDTO as ResponseFragranceDTO,
    QuerySupplierDTO as QueryFragranceDTO,
    ParamSupplierDTO as ParamFragranceDTO,
    ExportColumnDTO,
    ExportRowDTO,
    ResponseSupplierExportRowsDTO as ResponseFragranceExportRowsDTO,
} from "../supplier.schema";
```

- [ ] **Step 3: Typecheck**

Run: `cd apps/web && bun run typecheck`
Expected: 0 errors.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/features/suppliers/supplier.schema.ts apps/web/src/features/suppliers/fragrance/fragrance.schema.ts
git commit -m "feat(web): re-export export-rows types in supplier/fragrance schema"
```

---

## Task 5: FE service — `exportRows`

**Files:**
- Modify: `apps/web/src/features/suppliers/supplier.service.ts`
- Modify: `apps/web/src/features/suppliers/fragrance/fragrance.service.ts`
- Test: `apps/web/src/test/suppliers/supplier.service.test.ts`

**Interfaces:**
- Consumes: `ResponseSupplierExportRowsDTO` (Task 4).
- Produces: `supplierService.exportRows(params?: QuerySupplierDTO): Promise<ResponseSupplierExportRowsDTO>`; `fragranceService.exportRows(params?: QueryFragranceDTO): Promise<ResponseFragranceExportRowsDTO>`. Task 8 (hooks) calls both.

- [ ] **Step 1: Write the failing test**

Append to `apps/web/src/test/suppliers/supplier.service.test.ts`, as a new top-level `describe` block:

```ts

describe("supplierService.exportRows", () => {
    it("GETs /suppliers/export/print as JSON with filter params, dropping pagination", async () => {
        apiFetchMock.mockResolvedValueOnce({
            columns: [{ key: "slug", label: "SLUG" }],
            rows: [{ slug: "pt-kimia" }],
        } as never);

        const data = await supplierService.exportRows({ search: "kimia", page: 2, take: 25 });

        expect(apiFetchMock).toHaveBeenCalledWith("/suppliers/export/print", {
            searchParams: expect.objectContaining({
                search: "kimia",
                page: undefined,
                take: undefined,
            }),
        });
        expect(data.rows).toEqual([{ slug: "pt-kimia" }]);
    });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd apps/web && bunx vitest run src/test/suppliers/supplier.service.test.ts`
Expected: FAIL — `supplierService.exportRows` is not a function.

- [ ] **Step 3: Add `exportRows` to the supplier service**

In `apps/web/src/features/suppliers/supplier.service.ts`, add after `exportCsv`:

```ts

export const exportRows = (params: QuerySupplierDTO = {}): Promise<ResponseSupplierExportRowsDTO> =>
    apiFetch(`${BASE}/export/print`, {
        searchParams: toParams({ ...params, page: undefined, take: undefined }),
    });
```

Add `ResponseSupplierExportRowsDTO` to the top-of-file type import from `./supplier.schema`.

- [ ] **Step 4: Add `exportRows` to the fragrance service**

In `apps/web/src/features/suppliers/fragrance/fragrance.service.ts`, add after `exportCsv`:

```ts

export const exportRows = (params: QueryFragranceDTO = {}): Promise<ResponseFragranceExportRowsDTO> =>
    apiFetch(`${BASE}/export/print`, {
        searchParams: toParams({ ...params, page: undefined, take: undefined }),
    });
```

Add `ResponseFragranceExportRowsDTO` to the top-of-file type import from `./fragrance.schema`.

- [ ] **Step 5: Run the test to verify it passes**

Run: `cd apps/web && bunx vitest run src/test/suppliers/supplier.service.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/suppliers/supplier.service.ts apps/web/src/features/suppliers/fragrance/fragrance.service.ts apps/web/src/test/suppliers/supplier.service.test.ts
git commit -m "feat(web): add exportRows service call for supplier/fragrance print"
```

---

## Task 6: FE print utility — `printSupplierList`

**Files:**
- Create: `apps/web/src/features/suppliers/components/print-supplier-list.ts`

**Interfaces:**
- Consumes: `ExportColumnDTO`, `ExportRowDTO` (Task 4).
- Produces: `export function printSupplierList(columns: ExportColumnDTO[], rows: ExportRowDTO[], title?: string): boolean`. Task 7 (`SupplierPrintButton`) calls this on the print mutation's `onSuccess`.

- [ ] **Step 1: Create the file**

Create `apps/web/src/features/suppliers/components/print-supplier-list.ts`, ported from `apps/web/src/features/inventory/rm/components/rm-print.ts` verbatim except the import path, function name, and default title:

```ts
import type { ExportColumnDTO, ExportRowDTO } from "../supplier.schema";

/**
 * Cetak baris supplier terpilih (dan kolom terpilih) sebagai tabel "spreadsheet-style"
 * di window baru. Pakai window.open + auto-trigger print, BUKAN window.print()
 * di-halaman utama (yang akan ikut print sidebar/topbar/seluruh chrome website).
 *
 * `columns`/`rows` datang dari BE `GET /suppliers/export/print` (atau
 * `/suppliers/fragrance/export/print`) — kolom & key yang sama persis dengan
 * Export CSV, jadi print & export selalu konsisten. Dipakai bareng oleh Supplier
 * master dan Fragrance list (satu tabel Supplier, is_fragrance discriminator).
 *
 * Kalau popup blocker aktif, kembalikan false agar caller bisa kasih warning.
 */
export function printSupplierList(
    columns: ExportColumnDTO[],
    rows: ExportRowDTO[],
    title = "Daftar Supplier",
): boolean {
    if (rows.length === 0 || columns.length === 0) return false;

    const win = window.open("", "_blank", "width=1024,height=720");
    if (!win) return false;

    const now = new Date().toLocaleString("id-ID", {
        dateStyle: "long",
        timeStyle: "short",
    });

    const thead = columns
        .map((c) => `<th>${escapeHtml(c.label)}</th>`)
        .join("");

    const tbody = rows
        .map((row, i) => {
            const cells = columns
                .map((c) => {
                    const value = row[c.key];
                    const isNum = typeof value === "number";
                    return `<td class="${isNum ? "num" : ""}">${escapeHtml(String(value ?? "—"))}</td>`;
                })
                .join("");
            return `<tr><td class="num">${i + 1}</td>${cells}</tr>`;
        })
        .join("");

    const html = `<!doctype html>
<html lang="id">
<head>
    <meta charset="utf-8" />
    <title>${escapeHtml(title)}</title>
    <style>
        * { box-sizing: border-box; }
        html, body {
            margin: 0;
            padding: 0;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            color: #0f172a;
            background: #fff;
        }
        body { padding: 24px; }
        h1 {
            margin: 0 0 4px;
            font-size: 16px;
            font-weight: 700;
            letter-spacing: 0.02em;
        }
        .meta {
            font-size: 11px;
            color: #64748b;
            margin-bottom: 14px;
        }
        table {
            width: 100%;
            border-collapse: collapse;
            font-size: 11px;
        }
        thead th {
            background: #f1f5f9;
            color: #0f172a;
            text-align: left;
            font-weight: 700;
            font-size: 9.5px;
            letter-spacing: 0.05em;
            text-transform: uppercase;
            padding: 6px 8px;
            border: 1px solid #cbd5e1;
        }
        tbody td {
            padding: 5px 8px;
            border: 1px solid #e2e8f0;
            vertical-align: top;
        }
        tbody tr:nth-child(even) td { background: #f8fafc; }
        td.num { text-align: right; font-variant-numeric: tabular-nums; }
        .toolbar {
            display: flex;
            gap: 8px;
            margin-bottom: 12px;
        }
        button {
            font-family: inherit;
            font-size: 12px;
            font-weight: 600;
            padding: 6px 14px;
            border: 1px solid #cbd5e1;
            background: #fff;
            border-radius: 4px;
            cursor: pointer;
        }
        button.primary {
            background: #0f172a;
            color: #fff;
            border-color: #0f172a;
        }
        @media print {
            body { padding: 16px; }
            .toolbar { display: none; }
            h1 { font-size: 14px; }
            .meta { font-size: 10px; margin-bottom: 10px; }
            thead { display: table-header-group; }
            tr { page-break-inside: avoid; }
        }
        @page { margin: 16mm 12mm; size: A4 landscape; }
    </style>
</head>
<body>
    <div class="toolbar">
        <button class="primary" onclick="window.print()">Cetak / Simpan PDF</button>
        <button onclick="window.close()">Tutup</button>
    </div>
    <h1>${escapeHtml(title)}</h1>
    <div class="meta">Dicetak: ${escapeHtml(now)} &middot; Total: ${rows.length} item</div>
    <table>
        <thead>
            <tr><th style="width:40px">#</th>${thead}</tr>
        </thead>
        <tbody>${tbody}
        </tbody>
    </table>
    <script>
        window.addEventListener("load", () => {
            setTimeout(() => window.print(), 200);
        });
    </script>
</body>
</html>`;

    win.document.open();
    win.document.write(html);
    win.document.close();
    return true;
}

function escapeHtml(s: string | null | undefined): string {
    if (s == null) return "";
    return String(s)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}
```

- [ ] **Step 2: Typecheck**

Run: `cd apps/web && bun run typecheck`
Expected: 0 errors.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/features/suppliers/components/print-supplier-list.ts
git commit -m "feat(web): add printSupplierList window-print utility"
```

---

## Task 7: FE print button — `SupplierPrintButton`

**Files:**
- Create: `apps/web/src/features/suppliers/components/supplier-print-button.tsx`

**Interfaces:**
- Consumes: `SUPPLIER_EXPORT_COLUMN_KEYS`, `SUPPLIER_EXPORT_COLUMN_LABELS`, `SupplierExportColumnKey`, `QuerySupplierDTO` (existing, from `supplier.schema.ts`), `ResponseSupplierExportRowsDTO` (Task 4), `printSupplierList` (Task 6), `deriveVisibleColumns` — reused from `./supplier-export-button` rather than redefined, since it's an identical pure function already tested.
- Produces: `export function SupplierPrintButton(props: { printAll: UseMutationResult<ResponseSupplierExportRowsDTO, ApiClientError, QuerySupplierDTO>; queryParams: QuerySupplierDTO; onPopupBlocked: () => void; title: string }): JSX.Element`. Task 9 wires this into both list pages.

- [ ] **Step 1: Create the component**

Create `apps/web/src/features/suppliers/components/supplier-print-button.tsx`, ported from `apps/web/src/features/inventory/rm/components/rm-print-button.tsx`, importing `deriveVisibleColumns` from the sibling export button (not redefining it), and taking `title` as a prop (RM/FG each have one call site and hardcode their title; Suppliers shares this component between two list pages with different labels):

```tsx
import { useState } from "react";
import { Printer, ChevronDown } from "lucide-react";
import type { UseMutationResult } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuTrigger,
    DropdownMenuContent,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuCheckboxItem,
    DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import type { ApiClientError } from "@/lib/api";
import {
    SUPPLIER_EXPORT_COLUMN_KEYS,
    SUPPLIER_EXPORT_COLUMN_LABELS,
    type SupplierExportColumnKey,
    type QuerySupplierDTO,
    type ResponseSupplierExportRowsDTO,
} from "../supplier.schema";
import { deriveVisibleColumns } from "./supplier-export-button";
import { printSupplierList } from "./print-supplier-list";

interface Props {
    printAll: UseMutationResult<ResponseSupplierExportRowsDTO, ApiClientError, QuerySupplierDTO>;
    queryParams: QuerySupplierDTO;
    onPopupBlocked: () => void;
    title: string;
}

const ALL_KEYS = new Set<SupplierExportColumnKey>(SUPPLIER_EXPORT_COLUMN_KEYS);

// Print with an optional column picker — mirrors SupplierExportButton's dropdown,
// same column keys (BE exportRows shares its row-builder with exportCsv), just
// triggers a print-preview window instead of a CSV download. Shared by the
// Supplier master and Fragrance list pages (same 11-column contract, same table).
export function SupplierPrintButton({ printAll, queryParams, onPopupBlocked, title }: Props) {
    const [selected, setSelected] = useState<Set<SupplierExportColumnKey>>(new Set(ALL_KEYS));

    const toggle = (key: SupplierExportColumnKey) =>
        setSelected((prev) => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        });

    const allSelected = selected.size === SUPPLIER_EXPORT_COLUMN_KEYS.length;
    const noneSelected = selected.size === 0;

    const runPrint = () => {
        printAll.mutate(
            { ...queryParams, visibleColumns: deriveVisibleColumns(selected) },
            {
                onSuccess: (data) => {
                    const ok = printSupplierList(
                        data.columns,
                        data.rows,
                        `${title} (${data.rows.length} item)`,
                    );
                    if (!ok) onPopupBlocked();
                },
            },
        );
    };

    return (
        <div className="inline-flex items-center rounded-md border border-border">
            <Button
                variant="ghost"
                size="sm"
                className="h-9 rounded-r-none font-bold"
                disabled={printAll.isPending || noneSelected}
                onClick={runPrint}
            >
                <Printer className="h-4 w-4 mr-2" />
                {printAll.isPending ? "Memuat..." : "Print PDF"}
            </Button>
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button
                        variant="ghost"
                        size="sm"
                        className="h-9 rounded-l-none border-l border-border px-2"
                        aria-label="Pilih kolom cetak"
                    >
                        <ChevronDown className="h-4 w-4" />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                    <DropdownMenuLabel className="flex items-center justify-between">
                        <span>Kolom Cetak</span>
                        <button
                            type="button"
                            className="text-[10px] font-bold uppercase text-primary hover:underline"
                            onClick={() =>
                                setSelected(allSelected ? new Set() : new Set(ALL_KEYS))
                            }
                        >
                            {allSelected ? "Kosongkan" : "Pilih semua"}
                        </button>
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    {SUPPLIER_EXPORT_COLUMN_KEYS.map((key) => (
                        <DropdownMenuCheckboxItem
                            key={key}
                            checked={selected.has(key)}
                            onCheckedChange={() => toggle(key)}
                            onSelect={(e) => e.preventDefault()}
                        >
                            {SUPPLIER_EXPORT_COLUMN_LABELS[key]}
                        </DropdownMenuCheckboxItem>
                    ))}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                        disabled={printAll.isPending || noneSelected}
                        onSelect={runPrint}
                        className="font-bold"
                    >
                        <Printer className="h-4 w-4 mr-2" />
                        Cetak {allSelected ? "semua kolom" : `${selected.size} kolom`}
                    </DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
        </div>
    );
}
```

- [ ] **Step 2: Export `deriveVisibleColumns` if not already exported**

Check `apps/web/src/features/suppliers/components/supplier-export-button.tsx` — it already has `export function deriveVisibleColumns(...)` (confirmed in the existing file from the export-column-picker work). No change needed there; this step is a verification only.

Run: `grep -n "export function deriveVisibleColumns" apps/web/src/features/suppliers/components/supplier-export-button.tsx`
Expected: one match.

- [ ] **Step 3: Typecheck**

Run: `cd apps/web && bun run typecheck`
Expected: 0 errors.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/features/suppliers/components/supplier-print-button.tsx
git commit -m "feat(web): add SupplierPrintButton with column picker"
```

---

## Task 8: FE hooks — `printAll` mutation

**Files:**
- Modify: `apps/web/src/features/suppliers/use.supplier.ts`
- Modify: `apps/web/src/features/suppliers/fragrance/use.fragrance.ts`

**Interfaces:**
- Consumes: `supplierService.exportRows` / `fragranceService.exportRows` (Task 5).
- Produces: `useSupplierActions()` and `useFragranceActions()` each return an additional `printAll` mutation. Task 9 destructures it.

- [ ] **Step 1: Add `printAll` to `useSupplierActions`**

In `apps/web/src/features/suppliers/use.supplier.ts`, inside `useSupplierActions()`, add after the existing `exportCsv` mutation and before the `return`:

```ts

    // Fetch rows for the print-preview window. onSuccess opens a new window via
    // printSupplierList (see SupplierPrintButton); a BadRequestError (>50k rows)
    // surfaces via errorAtom the same way exportCsv's does.
    const printAll = useMutation<ResponseSupplierExportRowsDTO, ApiClientError, QuerySupplierDTO>({
        mutationFn: (params) => supplierService.exportRows(params),
        onError: (err) => {
            setError({ message: err.message || "Gagal memuat data untuk dicetak" });
        },
    });
```

Change the function's `return` statement:

```ts
    return { remove, restore, clean, exportCsv, printAll };
```

Add `ResponseSupplierExportRowsDTO` to the top-of-file type import from `./supplier.schema`.

- [ ] **Step 2: Add `printAll` to `useFragranceActions`**

In `apps/web/src/features/suppliers/fragrance/use.fragrance.ts`, same pattern inside `useFragranceActions()`:

```ts

    const printAll = useMutation<ResponseFragranceExportRowsDTO, ApiClientError, QueryFragranceDTO>({
        mutationFn: (params) => fragranceService.exportRows(params),
        onError: (err) => {
            setError({ message: err.message || "Gagal memuat data untuk dicetak" });
        },
    });
```

Change the function's `return` statement:

```ts
    return { remove, restore, clean, exportCsv, printAll };
```

Add `ResponseFragranceExportRowsDTO` to the top-of-file type import from `./fragrance.schema`.

- [ ] **Step 3: Typecheck**

Run: `cd apps/web && bun run typecheck`
Expected: 0 errors.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/features/suppliers/use.supplier.ts apps/web/src/features/suppliers/fragrance/use.fragrance.ts
git commit -m "feat(web): add printAll mutation to supplier/fragrance action hooks"
```

---

## Task 9: Wire `SupplierPrintButton` into both list pages

**Files:**
- Modify: `apps/web/src/features/suppliers/components/index.tsx`
- Modify: `apps/web/src/features/suppliers/fragrance/components/index.tsx`

**Interfaces:**
- Consumes: `SupplierPrintButton` (Task 7); `printAll` from `useSupplierActions()`/`useFragranceActions()` (Task 8).
- Produces: both list pages render the Print PDF button next to Export CSV. Last task — nothing depends on it.

- [ ] **Step 1: Wire into the Supplier master list**

In `apps/web/src/features/suppliers/components/index.tsx`:

Add the jotai imports (not currently present in this file):

```tsx
import { useSetAtom } from "jotai";
import { errorAtom } from "@/shared/store";
```

Add the import for the new component:

```tsx
import { SupplierPrintButton } from "./supplier-print-button";
```

Inside `SupplierList()`, add `setError` and destructure `printAll`:

```tsx
    const setError = useSetAtom(errorAtom);
    const { remove, restore, clean, exportCsv, printAll } = useSupplierActions();
```

Render the print button right after `SupplierExportButton`, inside the same permission gate:

```tsx
                    <Can perm={PERMISSIONS.supplier.read}>
                        <SupplierExportButton exportCsv={exportCsv} queryParams={table.queryParams} />
                    </Can>
                    <Can perm={PERMISSIONS.supplier.read}>
                        <SupplierPrintButton
                            printAll={printAll}
                            queryParams={table.queryParams}
                            title="Daftar Supplier"
                            onPopupBlocked={() =>
                                setError({
                                    message: "Popup print diblokir browser. Izinkan popup untuk situs ini.",
                                })
                            }
                        />
                    </Can>
```

- [ ] **Step 2: Wire into the Fragrance list**

In `apps/web/src/features/suppliers/fragrance/components/index.tsx`, same pattern:

```tsx
import { useSetAtom } from "jotai";
import { errorAtom } from "@/shared/store";
import { SupplierPrintButton } from "../../components/supplier-print-button";
```

```tsx
    const setError = useSetAtom(errorAtom);
    const { remove, restore, clean, exportCsv, printAll } = useFragranceActions();
```

```tsx
                    <Can perm={PERMISSIONS.supplier.fragranceRead}>
                        <SupplierExportButton exportCsv={exportCsv} queryParams={table.queryParams} />
                    </Can>
                    <Can perm={PERMISSIONS.supplier.fragranceRead}>
                        <SupplierPrintButton
                            printAll={printAll}
                            queryParams={table.queryParams}
                            title="Daftar Supplier Fragrance"
                            onPopupBlocked={() =>
                                setError({
                                    message: "Popup print diblokir browser. Izinkan popup untuk situs ini.",
                                })
                            }
                        />
                    </Can>
```

- [ ] **Step 3: Full verification**

Run: `cd apps/web && bun run check`
Expected: 0 errors.

Run: `cd apps/web && bun run test`
Expected: all suites green, including Task 5's new `supplierService.exportRows` test.

Run (from `apps/api`): `bun test src/test/suppliers/`
Expected: all suites green, including Task 2/3's new `exportRows` unit + integration tests.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/features/suppliers/components/index.tsx apps/web/src/features/suppliers/fragrance/components/index.tsx
git commit -m "feat(web): wire SupplierPrintButton into supplier and fragrance lists"
```

---

## Manual Verification (after Task 9)

1. `cd apps/api && bun run dev` (or the project's dev script) and `cd apps/web && bun run dev` in a second terminal.
2. Navigate to `/suppliers` — click "Print PDF", confirm a new window opens with a spreadsheet-style table and the browser print dialog auto-opens after ~200ms.
3. Toggle off a few columns in the print dropdown, click "Cetak N kolom" — confirm the print window only shows the selected columns.
4. Repeat on `/suppliers/fragrance` — confirm the title reads "Daftar Supplier Fragrance (N item)".
5. Block popups for the site and retry — confirm the `errorAtom` toast "Popup print diblokir browser..." appears instead of a silent failure.
