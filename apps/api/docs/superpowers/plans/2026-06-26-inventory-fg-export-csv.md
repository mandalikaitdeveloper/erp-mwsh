# FG Export CSV — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add `GET /api/app/inventory/fg/export` endpoint returning a CSV of Finish Goods, with RBAC-gated forecast columns and user-selectable `visibleColumns`.

**Architecture:** Three-layer change — (1) schema extension: `visibleColumns` query param + 13-column export header constants; (2) service: extract `buildFGWhere` helper + `exportCsv` function via ExcelJS; (3) controller + route: thin handler returning raw `Response` (file download, not JSON envelope).

**Tech Stack:** Hono, Prisma v6, ExcelJS ^4.4.0 (already installed), Zod, Bun

## Global Constraints

- All imports use `.js` extension (ESM)
- `bun test` — not jest/vitest; `mock()` / `spyOn()` from `bun:test`
- `sendSuccess(c, data, status)` — never `c.json` (export is the one exception: uses raw `Response`)
- `getValidated<T>(c, "query")` — never `c.req.query()` directly
- `requirePerm` on every route
- No `logActivity` on GET handlers (export is GET — no log)
- Export handler returns `new Response(buffer, { "Content-Type": "text/csv" })` — NOT `sendSuccess`
- `exceljs ^4.4.0` already in `package.json` — do NOT run `bun add exceljs`
- `EXPORT_MAX_ROWS = 50_000` — count BEFORE fetch; throw 400 if exceeded
- Permission: `inventory:fg:read` for export; `inventory:fg-forecast:read` gates forecast columns
- Spec: `docs/superpowers/specs/2026-06-26-inventory-fg-export-csv-design.md`

---

## File Map

**Modified files only — no new files, no DB migration, no new dependencies:**

| File                                                           | Change                                                                              |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `src/modules/application/inventory/fg/import/import.schema.ts` | Add `EXPORT_DISPLAY_HEADERS`, `EXPORT_ALL_HEADERS`, `EXPORT_COLUMN_KEYS` exports    |
| `src/modules/application/inventory/fg/fg.schema.ts`            | Add `visibleColumns: z.string().optional()` to `QueryFGSchema`                      |
| `src/modules/application/inventory/fg/fg.service.ts`           | Extract `buildFGWhere`; update `list` to use it; add `EXPORT_MAX_ROWS`, `exportCsv` |
| `src/modules/application/inventory/fg/fg.controller.ts`        | Add `exportCsvHandler`                                                              |
| `src/modules/application/inventory/fg/fg.route.ts`             | Add `GET /export` before `/:slug`                                                   |
| `src/test/inventory/fg/fg.service.test.ts`                     | Add `exportCsv` unit test describe block (8 tests)                                  |
| `src/test/inventory/fg/fg.route.test.ts`                       | Add `GET /export` integration test describe block (5 tests)                         |

---

## Task 1: Schema Foundation

**Files:**

- Modify: `src/modules/application/inventory/fg/import/import.schema.ts`
- Modify: `src/modules/application/inventory/fg/fg.schema.ts`

**Interfaces:**

- Produces:
    - `EXPORT_DISPLAY_HEADERS: { status: "STATUS"; updatedBy: "UPDATED BY" }` (const)
    - `EXPORT_ALL_HEADERS: { ...FG_IMPORT_HEADERS, ...EXPORT_DISPLAY_HEADERS }` (13 keys)
    - `EXPORT_COLUMN_KEYS: Array<keyof typeof EXPORT_ALL_HEADERS>` (13 elements)
    - `QueryFGSchema` extended with `visibleColumns: z.string().optional()`
    - `QueryFGDTO` now includes `visibleColumns?: string`

- [x] **Step 1: Add export constants to import.schema.ts**

In `src/modules/application/inventory/fg/import/import.schema.ts`, add the following block immediately after the closing `} as const;` of `FG_IMPORT_HEADERS`:

```ts
export const EXPORT_DISPLAY_HEADERS = {
    status: "STATUS",
    updatedBy: "UPDATED BY",
} as const;

export const EXPORT_ALL_HEADERS = {
    ...FG_IMPORT_HEADERS,
    ...EXPORT_DISPLAY_HEADERS,
} as const;

export const EXPORT_COLUMN_KEYS = Object.keys(EXPORT_ALL_HEADERS) as Array<
    keyof typeof EXPORT_ALL_HEADERS
>;
// ["uid","code","safety","name","category","gender","size","uom","distribution","zValue","leadTime","status","updatedBy"]
```

- [x] **Step 2: Add visibleColumns to QueryFGSchema in fg.schema.ts**

Replace the entire `QueryFGSchema` in `src/modules/application/inventory/fg/fg.schema.ts` with:

```ts
export const QueryFGSchema = z.object({
    category_id: z.string().optional(),
    size_id: z.string().optional(),
    unit_id: z.string().optional(),
    gender: z.enum(GENDER).optional(),
    status: z.enum(FGStatus).optional(),
    trash: z.boolean().optional(),
    page: z.number().int().min(1).default(1),
    take: z.number().int().min(1).max(100).default(20),
    search: z.string().optional(),
    sortBy: z
        .enum(["name", "code", "created_at", "updated_at"])
        .default("updated_at"),
    sortOrder: z.enum(["asc", "desc"]).default("desc"),
    visibleColumns: z.string().optional(),
});
export type QueryFGDTO = z.infer<typeof QueryFGSchema>;
```

- [x] **Step 3: Run tsc — expect 0 errors**

```bash
cd api && rtk tsc --noEmit
```

Expected: 0 errors

- [x] **Step 4: Commit**

```bash
cd api && rtk git add src/modules/application/inventory/fg/import/import.schema.ts src/modules/application/inventory/fg/fg.schema.ts && rtk git commit -m "feat(fg-export): add export column constants and visibleColumns query param"
```

---

## Task 2: Service — exportCsv (TDD)

**Files:**

- Modify: `src/modules/application/inventory/fg/fg.service.ts`
- Modify: `src/test/inventory/fg/fg.service.test.ts`

**Interfaces:**

- Consumes: `EXPORT_ALL_HEADERS`, `EXPORT_COLUMN_KEYS` from `./import/import.schema.js`; `FGWithRelations` (already defined in service); `BadRequestError` from `../../../../lib/errors.js`; `prisma` from config
- Produces:
    - `buildFGWhere(query: QueryFGDTO): Prisma.FinishGoodWhereInput` (private — not exported)
    - `exportCsv(query: QueryFGDTO, options: { includeForecast: boolean }): Promise<Buffer>` (exported)

- [x] **Step 1: Write failing unit tests for exportCsv**

Add the following to `src/test/inventory/fg/fg.service.test.ts`.

Add these imports at the top of the file if not already present:

```ts
import * as fgService from "../../../modules/application/inventory/fg/fg.service.js";
import { FGImportRowSchema } from "../../../modules/application/inventory/fg/import/import.schema.js";
import prisma from "../../../config/prisma.js";
```

Add this describe block at the end of the file:

```ts
// ── exportCsv ────────────────────────────────────────────────────────────────

const mockDecimal = (n: number) =>
    ({ toNumber: () => n }) as unknown as { toNumber: () => number };

const mockFGForExport = {
    id: "aaaaaaaa-0000-0000-0000-000000000001",
    code: "EXP-001",
    slug: "exp-001",
    name: "Export Test FG",
    gender: "UNISEX" as const,
    status: "ACTIVE" as const,
    description: null,
    updated_by: "admin@test.local",
    created_at: new Date("2026-01-01"),
    updated_at: new Date("2026-01-02"),
    deleted_at: null,
    size_id: "size-1",
    category_id: "cat-1",
    unit_id: "unit-1",
    size: { id: "size-1", size: 60 },
    category: { id: "cat-1", name: "T-Shirt", slug: "t-shirt" },
    unit: { id: "unit-1", name: "PCS" },
    forecast_param: {
        fg_id: "aaaaaaaa-0000-0000-0000-000000000001",
        z_value: mockDecimal(1.65),
        lead_time: 14,
        distribution_percentage: mockDecimal(30),
        safety_percentage: mockDecimal(15),
        created_at: new Date(),
        updated_at: new Date(),
    },
};

const baseExportQuery = {
    page: 1,
    take: 25,
    sortBy: "updated_at" as const,
    sortOrder: "desc" as const,
};

const parseCsvHeaders = (buf: Buffer): string[] => {
    const text = buf.toString("utf8").replace(/^﻿/, "");
    return text
        .split(/\r?\n/)[0]
        .split(",")
        .map((h: string) => h.trim().replace(/^"|"$/g, ""));
};

describe("exportCsv", () => {
    beforeEach(() => {
        prisma.finishGood.count.mockResolvedValue(1);
        prisma.finishGood.findMany.mockResolvedValue([mockFGForExport]);
    });

    it("returns Buffer with all 13 headers by default", async () => {
        const buf = await fgService.exportCsv(baseExportQuery, {
            includeForecast: true,
        });
        expect(buf).toBeInstanceOf(Buffer);
        const headers = parseCsvHeaders(buf);
        expect(headers).toContain("CODE");
        expect(headers).toContain("NAME");
        expect(headers).toContain("STATUS");
        expect(headers).toContain("UPDATED BY");
        expect(headers.length).toBe(13);
    });

    it("visibleColumns=code,name — only 2 columns", async () => {
        const buf = await fgService.exportCsv(
            { ...baseExportQuery, visibleColumns: "code,name" },
            { includeForecast: true },
        );
        const headers = parseCsvHeaders(buf);
        expect(headers).toHaveLength(2);
        expect(headers[0]).toBe("CODE");
        expect(headers[1]).toBe("NAME");
    });

    it("visibleColumns can include display-only status column", async () => {
        const buf = await fgService.exportCsv(
            { ...baseExportQuery, visibleColumns: "code,status" },
            { includeForecast: true },
        );
        const headers = parseCsvHeaders(buf);
        expect(headers).toContain("STATUS");
        expect(headers).toHaveLength(2);
    });

    it("invalid visibleColumns keys are silently filtered out", async () => {
        const buf = await fgService.exportCsv(
            { ...baseExportQuery, visibleColumns: "code,INVALID_KEY,name" },
            { includeForecast: true },
        );
        const headers = parseCsvHeaders(buf);
        expect(headers).toHaveLength(2);
        expect(headers).toContain("CODE");
        expect(headers).toContain("NAME");
    });

    it("includeForecast: false — 4 forecast columns absent", async () => {
        const buf = await fgService.exportCsv(baseExportQuery, {
            includeForecast: false,
        });
        const headers = parseCsvHeaders(buf);
        expect(headers).not.toContain("DISTRIBUTION");
        expect(headers).not.toContain("SAFETY");
        expect(headers).not.toContain("Z VALUE");
        expect(headers).not.toContain("LEAD TIME");
    });

    it("includeForecast: true — all 4 forecast columns present", async () => {
        const buf = await fgService.exportCsv(baseExportQuery, {
            includeForecast: true,
        });
        const headers = parseCsvHeaders(buf);
        expect(headers).toContain("DISTRIBUTION");
        expect(headers).toContain("SAFETY");
        expect(headers).toContain("Z VALUE");
        expect(headers).toContain("LEAD TIME");
    });

    it("throws BadRequestError 400 when count > EXPORT_MAX_ROWS", async () => {
        prisma.finishGood.count.mockResolvedValue(50_001);
        await expect(
            fgService.exportCsv(baseExportQuery, { includeForecast: true }),
        ).rejects.toMatchObject({ status: 400 });
    });

    it("round-trip: import-compatible columns pass FGImportRowSchema", async () => {
        const buf = await fgService.exportCsv(
            {
                ...baseExportQuery,
                // only import-compatible keys — exclude display-only (status, updatedBy)
                visibleColumns:
                    "uid,code,safety,name,category,gender,size,uom,distribution,zValue,leadTime",
            },
            { includeForecast: true },
        );
        const text = buf.toString("utf8").replace(/^﻿/, "");
        const lines = text.split(/\r?\n/).filter((l: string) => l.trim());
        expect(lines.length).toBeGreaterThan(1); // header + at least 1 data row

        const headers = lines[0]
            .split(",")
            .map((h: string) => h.trim().replace(/^"|"$/g, ""));
        const values = lines[1]
            .split(",")
            .map((v: string) => v.trim().replace(/^"|"$/g, ""));
        const obj: Record<string, string> = {};
        headers.forEach((h: string, i: number) => {
            obj[h] = values[i] ?? "";
        });

        const result = FGImportRowSchema.safeParse(obj);
        expect(result.success).toBe(true);
    });
});
```

- [x] **Step 2: Run tests — expect FAIL**

```bash
cd api && bun test src/test/inventory/fg/fg.service.test.ts --test-name-pattern="exportCsv"
```

Expected: FAIL — `fgService.exportCsv is not a function`

- [x] **Step 3: Add ExcelJS import + EXPORT_ALL_HEADERS import to fg.service.ts**

At the top of `src/modules/application/inventory/fg/fg.service.ts`, add two new imports after the existing imports block:

```ts
import ExcelJS from "exceljs";
import {
    EXPORT_ALL_HEADERS,
    EXPORT_COLUMN_KEYS,
} from "./import/import.schema.js";
```

- [x] **Step 4: Extract buildFGWhere from list() in fg.service.ts**

Add the following private helper **before** the `export const list = ...` function:

```ts
const buildFGWhere = (query: QueryFGDTO): Prisma.FinishGoodWhereInput => ({
    deleted_at: query.trash ? { not: null } : null,
    ...(query.status && { status: query.status as FGStatus }),
    ...(query.gender && { gender: query.gender as GENDER }),
    ...(query.category_id && { category_id: String(query.category_id) }),
    ...(query.size_id && { size_id: String(query.size_id) }),
    ...(query.unit_id && { unit_id: String(query.unit_id) }),
    ...(query.search && {
        name: { contains: String(query.search), mode: "insensitive" },
    }),
});
```

Then replace the inline `where` block inside `list()` to use the helper. The `list` function becomes:

```ts
export const list = async (
    query: QueryFGDTO,
): Promise<PaginatedResponse<ResponseFGDTO, QueryFGDTO>> => {
    const { skip, take } = GetPagination(
        Number(query.page ?? 1),
        Number(query.take ?? 20),
    );
    const where = buildFGWhere(query);

    const [items, total] = await Promise.all([
        prisma.finishGood.findMany({
            where,
            include: {
                size: true,
                category: true,
                unit: true,
                forecast_param: true,
            },
            orderBy: {
                [String(query.sortBy ?? "updated_at")]: String(
                    query.sortOrder ?? "desc",
                ),
            },
            skip,
            take,
        }),
        prisma.finishGood.count({ where }),
    ]);

    return {
        items: (items as FGWithRelations[]).map(mapFGResponse),
        total,
        page: Number(query.page ?? 1),
        take,
        query,
    };
};
```

- [x] **Step 5: Add EXPORT_MAX_ROWS, FORECAST_KEYS, and exportCsv to fg.service.ts**

Append the following at the end of `src/modules/application/inventory/fg/fg.service.ts`:

```ts
export const EXPORT_MAX_ROWS = 50_000;

const FORECAST_KEYS = new Set(["distribution", "safety", "zValue", "leadTime"]);

export const exportCsv = async (
    query: QueryFGDTO,
    options: { includeForecast: boolean },
): Promise<Buffer> => {
    const allKeys = [...EXPORT_COLUMN_KEYS];
    const requestedKeys = query.visibleColumns
        ? query.visibleColumns
              .split(",")
              .map((k) => k.trim())
              .filter((k) =>
                  allKeys.includes(k as keyof typeof EXPORT_ALL_HEADERS),
              )
        : allKeys;
    const allowedKeys = options.includeForecast
        ? requestedKeys
        : requestedKeys.filter((k) => !FORECAST_KEYS.has(k));

    const where = buildFGWhere(query);
    const total = await prisma.finishGood.count({ where });
    if (total > EXPORT_MAX_ROWS)
        throw new BadRequestError(
            `Data terlalu besar (${total} baris). Gunakan filter. Maks ${EXPORT_MAX_ROWS} baris.`,
        );

    const items = await prisma.finishGood.findMany({
        where,
        include: {
            size: true,
            category: true,
            unit: true,
            forecast_param: true,
        },
        orderBy: {
            [String(query.sortBy ?? "updated_at")]: String(
                query.sortOrder ?? "desc",
            ),
        },
    });

    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("Finish Goods");
    sheet.columns = allowedKeys.map((key) => ({
        header: EXPORT_ALL_HEADERS[key as keyof typeof EXPORT_ALL_HEADERS],
        key,
        width: 20,
    }));

    (items as FGWithRelations[]).forEach((fg) => {
        const row: Record<string, unknown> = {
            uid: "", // always empty — round-trip via code
            code: fg.code,
            name: fg.name,
            category: fg.category?.name ?? "",
            gender: fg.gender, // enum token: UNISEX/MEN/WOMEN
            size: fg.size?.size ?? "", // raw number — NOT "60 ML"
            uom: fg.unit?.name ?? "",
            distribution:
                fg.forecast_param?.distribution_percentage.toNumber() ?? 0,
            safety: fg.forecast_param?.safety_percentage.toNumber() ?? 0,
            zValue: fg.forecast_param?.z_value.toNumber() ?? "",
            leadTime: fg.forecast_param?.lead_time ?? "",
            status: fg.status, // display-only
            updatedBy: fg.updated_by ?? "", // display-only
        };
        sheet.addRow(row);
    });

    return wb.csv.writeBuffer() as Promise<Buffer>;
};
```

- [x] **Step 6: Run tests — expect PASS**

```bash
cd api && bun test src/test/inventory/fg/fg.service.test.ts --test-name-pattern="exportCsv"
```

Expected: All 8 tests PASS

- [x] **Step 7: Run full service test suite — regression check**

```bash
cd api && bun test src/test/inventory/fg/fg.service.test.ts
```

Expected: All tests PASS (no regressions in list, create, update, etc.)

- [x] **Step 8: Run tsc**

```bash
cd api && rtk tsc --noEmit
```

Expected: 0 errors

- [x] **Step 9: Commit**

```bash
cd api && rtk git add src/modules/application/inventory/fg/fg.service.ts src/test/inventory/fg/fg.service.test.ts && rtk git commit -m "feat(fg-export): add exportCsv service with RBAC forecast gating and visibleColumns"
```

---

## Task 3: Controller + Route + Integration Tests (TDD)

**Files:**

- Modify: `src/modules/application/inventory/fg/fg.controller.ts`
- Modify: `src/modules/application/inventory/fg/fg.route.ts`
- Modify: `src/test/inventory/fg/fg.route.test.ts`

**Interfaces:**

- Consumes: `exportCsv(query: QueryFGDTO, options: { includeForecast: boolean }): Promise<Buffer>` from `fgService`; `getValidated<QueryFGDTO>(c, "query")`; `hasPerm(c, "inventory:fg-forecast:read")`; `QueryFGSchema` from `fg.schema.js`; `requirePerm("inventory:fg:read")`
- Produces:
    - `exportCsvHandler` named export from `fg.controller.ts`
    - `GET /export` route registered before `/:slug` in `fg.route.ts`
    - Response: status 200, `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="fg-export-<timestamp>.csv"`

- [x] **Step 1: Write failing integration tests**

In `src/test/inventory/fg/fg.routes.test.ts`, add the following at the end of the file.

**Add this import** at the top if not already present:

```ts
import { spyOn } from "bun:test";
import * as fgService from "../../../modules/application/inventory/fg/fg.service.js";
```

**Add this describe block** at the end:

```ts
describe("GET /api/app/inventory/fg/export", () => {
    const exportSpy = spyOn(fgService, "exportCsv");

    afterEach(() => {
        exportSpy.mockReset();
    });

    afterAll(() => {
        exportSpy.mockRestore();
    });

    it("200 — returns text/csv with valid Bearer token", async () => {
        exportSpy.mockResolvedValue(Buffer.from("CODE,NAME\nEXP-001,Test FG"));
        const res = await app.request("/api/app/inventory/fg/export", {
            headers: { Authorization: `Bearer ${superToken}` },
        });
        expect(res.status).toBe(200);
        expect(res.headers.get("Content-Type")).toContain("text/csv");
    });

    it("200 — Content-Disposition header includes attachment and .csv", async () => {
        exportSpy.mockResolvedValue(Buffer.from("CODE\nEXP-001"));
        const res = await app.request("/api/app/inventory/fg/export", {
            headers: { Authorization: `Bearer ${superToken}` },
        });
        const cd = res.headers.get("Content-Disposition") ?? "";
        expect(cd).toContain("attachment");
        expect(cd).toContain(".csv");
    });

    it("401 — without Bearer token", async () => {
        const res = await app.request("/api/app/inventory/fg/export");
        expect(res.status).toBe(401);
    });

    it("400 — when exportCsv throws BadRequestError (too many rows)", async () => {
        exportSpy.mockRejectedValue(
            Object.assign(new Error("Data terlalu besar"), { status: 400 }),
        );
        const res = await app.request("/api/app/inventory/fg/export", {
            headers: { Authorization: `Bearer ${superToken}` },
        });
        expect(res.status).toBe(400);
    });

    it("passes visibleColumns query param through to service", async () => {
        exportSpy.mockResolvedValue(Buffer.from("CODE,NAME\nEXP-001,Test"));
        await app.request(
            "/api/app/inventory/fg/export?visibleColumns=code,name",
            {
                headers: { Authorization: `Bearer ${superToken}` },
            },
        );
        expect(exportSpy).toHaveBeenCalledWith(
            expect.objectContaining({ visibleColumns: "code,name" }),
            expect.any(Object),
        );
    });
});
```

- [x] **Step 2: Run failing tests**

```bash
cd api && bun test src/test/inventory/fg/fg.routes.test.ts --test-name-pattern="export"
```

Expected: FAIL — 404 or `exportCsvHandler is not a function`

- [x] **Step 3: Add exportCsvHandler to fg.controller.ts**

Append the following at the end of `src/modules/application/inventory/fg/fg.controller.ts`:

```ts
export const exportCsvHandler = async (c: Context) => {
    const query = getValidated<QueryFGDTO>(c, "query");
    const includeForecast = hasPerm(c, "inventory:fg-forecast:read");
    const buffer = await fgService.exportCsv(query, { includeForecast });
    return new Response(buffer as ArrayBuffer, {
        status: 200,
        headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="fg-export-${Date.now()}.csv"`,
        },
    });
};
```

No additional imports needed — `Context`, `getValidated`, `hasPerm`, `fgService`, `QueryFGDTO` are all already imported at the top of the file.

- [x] **Step 4: Add GET /export route to fg.route.ts**

**a) Add `exportCsvHandler` to the import from `./fg.controller.js`:**

```ts
import {
    listHandler,
    detailHandler,
    createHandler,
    updateHandler,
    changeStatusHandler,
    softDeleteHandler,
    restoreHandler,
    cleanHandler,
    exportCsvHandler,
} from "./fg.controller.js";
```

**b) Add the route after `fgRoute.post("/", ...)` and BEFORE `fgRoute.patch("/status/:slug", ...)`:**

```ts
fgRoute.get(
    "/export",
    requirePerm("inventory:fg:read"),
    validate("query", QueryFGSchema),
    exportCsvHandler,
);
```

The full route registration order must be:

```
fgRoute.route("/sheet", sheetRoute)          // sub-router
fgRoute.route("/import", importRoute)        // sub-router
fgRoute.get("/", ...)                        // list
fgRoute.post("/", ...)                       // create
fgRoute.get("/export", ...)                  // ← NEW — before /:slug
fgRoute.patch("/status/:slug", ...)
fgRoute.patch("/restore/:slug", ...)
fgRoute.delete("/clean", ...)
fgRoute.get("/:slug", ...)                   // dynamic — always last
fgRoute.patch("/:slug", ...)
fgRoute.delete("/:slug", ...)
```

- [x] **Step 5: Run integration tests — expect PASS**

```bash
cd api && bun test src/test/inventory/fg/fg.routes.test.ts --test-name-pattern="export"
```

Expected: All 5 tests PASS

- [x] **Step 6: Run full FG test suite — regression check**

```bash
cd api && bun test src/test/inventory/fg/
```

Expected: All tests PASS — no regressions in list, CRUD, trash, import, sheet

- [x] **Step 7: Run tsc**

```bash
cd api && rtk tsc --noEmit
```

Expected: 0 errors

- [x] **Step 8: Commit**

```bash
cd api && rtk git add src/modules/application/inventory/fg/fg.controller.ts src/modules/application/inventory/fg/fg.route.ts src/test/inventory/fg/fg.routes.test.ts docs/superpowers/plans/2026-06-26-inventory-fg-export-csv.md && rtk git commit -m "feat(fg-export): add exportCsvHandler and GET /export route with integration tests"
```

- [ ] **Step 9: Run full test suite — final regression check**

```bash
cd api && bun test
```

Expected: All tests PASS across all modules

---

## Self-Review

**Spec coverage:**

- ✅ `visibleColumns` in `QueryFGSchema` — Task 1
- ✅ `EXPORT_DISPLAY_HEADERS` + `EXPORT_ALL_HEADERS` + `EXPORT_COLUMN_KEYS` — Task 1
- ✅ `buildFGWhere` extracted; `list` refactored to use it — Task 2
- ✅ `EXPORT_MAX_ROWS = 50_000` count guard before fetch — Task 2
- ✅ `FORECAST_KEYS` masking when `includeForecast: false` — Task 2
- ✅ 13 columns: 11 import-compatible + 2 display-only (status, updatedBy) — Task 2
- ✅ `size` = raw number, `gender` = enum token, `uid` = `""` — Task 2
- ✅ Round-trip test: import-compatible cols pass `FGImportRowSchema` — Task 2
- ✅ `exportCsvHandler`: raw `Response`, `hasPerm` → `includeForecast`, no `logActivity` — Task 3
- ✅ `GET /export` registered before `/:slug` with `requirePerm("inventory:fg:read")` — Task 3
- ✅ Integration tests: 200 CSV, Content-Type, Content-Disposition, 401, 400, visibleColumns passthrough — Task 3

**Placeholder scan:** None. All steps contain complete code.

**Type consistency:**

- `exportCsv(query: QueryFGDTO, options: { includeForecast: boolean }): Promise<Buffer>` — defined Task 2, consumed Task 3 ✅
- `EXPORT_ALL_HEADERS` — exported Task 1, imported in service Task 2 ✅
- `EXPORT_COLUMN_KEYS` — exported Task 1, imported in service Task 2 ✅
- `QueryFGDTO` — extended Task 1 with `visibleColumns`, consumed in service Task 2 + controller Task 3 ✅
- `hasPerm(c, "inventory:fg-forecast:read")` returns `boolean` → `includeForecast: boolean` ✅
