# Suppliers Export CSV Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add synchronous CSV export endpoints `GET /suppliers/export` dan `GET /suppliers/fragrance/export`.

**Architecture:** Export inline di existing service/controller/route files (no sub-module). Single source of truth untuk headers di `import/import.schema.ts`. Fragrance mirrors regular supplier dengan `is_fragrance: true`. Service tests pakai monkey-patching; route tests pakai `spyOn`.

**Tech Stack:** ExcelJS (`csv.writeBuffer`), Hono, Prisma ORM, `bun test`, `spyOn` dari `bun:test`.

## Global Constraints

- `bun test` — bukan jest/vitest
- `ExcelJS` sudah installed — jangan install alternative
- Zero DB migration — semua index sudah ada
- `SUPPLIER_EXPORT_MAX_ROWS = 50_000` — define di `import/import.schema.ts`, import dari sana
- Route SOP: static path `/export` HARUS sebelum dynamic `/:slug`
- `validate("query", QuerySupplierSchema.omit({ page: true, take: true }))` — `.omit()` di route, bukan di schema file
- Setiap forced cast `as unknown as X` WAJIB ada `// reason:` comment
- `Object.hasOwn` untuk `visibleColumns` whitelist — bukan `as keyof`
- Round-trip test: `visibleColumns` excludes `addresses` untuk menghindari split(",") issue pada free-text field
- `rtk tsc --noEmit` harus green sebelum commit
- GET export: TIDAK ada `logActivity`, TIDAK ada `actorEmail`
- Response export: `new Response(buffer, { "Content-Type": "text/csv; charset=utf-8" })` — bukan `sendSuccess`

---

## File Map

| File                                                                  | Action     | Isi perubahan                                                                                                                      |
| --------------------------------------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `src/modules/application/suppliers/import/import.schema.ts`           | **Modify** | Tambah `SUPPLIER_EXPORT_DISPLAY_HEADERS`, `SUPPLIER_EXPORT_ALL_HEADERS`, `SUPPLIER_EXPORT_COLUMN_KEYS`, `SUPPLIER_EXPORT_MAX_ROWS` |
| `src/modules/application/suppliers/supplier.schema.ts`                | **Modify** | Tambah `visibleColumns?: z.string().optional()` ke `QuerySupplierSchema`                                                           |
| `src/modules/application/suppliers/supplier.service.ts`               | **Modify** | Tambah `exportCsv(query)` + import ExcelJS + import constants                                                                      |
| `src/modules/application/suppliers/supplier.controller.ts`            | **Modify** | Tambah `exportHandler`                                                                                                             |
| `src/modules/application/suppliers/supplier.route.ts`                 | **Modify** | Tambah `GET /export` sebelum `/:slug`                                                                                              |
| `src/modules/application/suppliers/fragrance/fragrance.service.ts`    | **Modify** | Tambah `exportCsv(query)` + import ExcelJS + import constants                                                                      |
| `src/modules/application/suppliers/fragrance/fragrance.controller.ts` | **Modify** | Tambah `exportHandler`                                                                                                             |
| `src/modules/application/suppliers/fragrance/fragrance.route.ts`      | **Modify** | Tambah `GET /export` sebelum `/:slug`                                                                                              |
| `src/test/suppliers/supplier.service.test.ts`                         | **Modify** | Tambah `describe("exportCsv")` block dengan monkey-patching                                                                        |
| `src/test/suppliers/supplier.routes.test.ts`                          | **Modify** | Tambah `describe("GET /api/app/suppliers/export")` dengan `spyOn`                                                                  |
| `src/test/suppliers/fragrance.service.test.ts`                        | **Modify** | Tambah `describe("exportCsv")` block dengan monkey-patching                                                                        |
| `src/test/suppliers/fragrance.routes.test.ts`                         | **Modify** | Tambah `describe("GET /api/app/suppliers/fragrance/export")` dengan `spyOn`                                                        |

**Zero new files. Zero DB migration.**

---

## Task 1: Schema Foundation

**Files:**

- Modify: `src/modules/application/suppliers/import/import.schema.ts`
- Modify: `src/modules/application/suppliers/supplier.schema.ts`

**Interfaces:**

- Produces: `SUPPLIER_EXPORT_ALL_HEADERS`, `SUPPLIER_EXPORT_COLUMN_KEYS`, `SUPPLIER_EXPORT_MAX_ROWS` — diimport Tasks 2 & 3
- Produces: `QuerySupplierSchema` dengan `visibleColumns` — `QueryFragranceSchema` dapat otomatis karena re-export

- [ ] **Step 1: Tambah export constants ke `import/import.schema.ts`**

Buka `src/modules/application/suppliers/import/import.schema.ts`. Setelah baris terakhir existing export (setelah `SUPPLIER_IMPORT_HEADERS` block), tambahkan:

```ts
// ── Export constants ───────────────────────────────────────────────────────────
export const SUPPLIER_EXPORT_DISPLAY_HEADERS = {
    updated_by: "UPDATED BY",
    created_at: "CREATED AT",
    updated_at: "UPDATED AT",
} as const;

export const SUPPLIER_EXPORT_ALL_HEADERS = {
    ...SUPPLIER_IMPORT_HEADERS,
    ...SUPPLIER_EXPORT_DISPLAY_HEADERS,
} as const;

// reason: Object.keys() widens to string[]; cast aman — SUPPLIER_EXPORT_ALL_HEADERS adalah as-const object
export const SUPPLIER_EXPORT_COLUMN_KEYS = Object.keys(
    SUPPLIER_EXPORT_ALL_HEADERS,
) as Array<keyof typeof SUPPLIER_EXPORT_ALL_HEADERS>;

export const SUPPLIER_EXPORT_MAX_ROWS = 50_000;
```

Pastikan 4 constant ini di-export. Hasilnya `SUPPLIER_EXPORT_ALL_HEADERS` punya 11 keys:
`slug, code, name, country, phone, currency, source, addresses, updated_by, created_at, updated_at`

- [ ] **Step 2: Tambah `visibleColumns` ke `QuerySupplierSchema`**

Buka `src/modules/application/suppliers/supplier.schema.ts`. Tambah field ke `QuerySupplierSchema`:

```ts
export const QuerySupplierSchema = z.object({
    page: z.number().int().positive().default(1).optional(),
    take: z.number().int().positive().max(100).default(25).optional(),
    search: z.string().trim().optional(),
    sortBy: z.enum(SUPPLIER_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
    trash: z.boolean().default(false).optional(),
    visibleColumns: z.string().optional(),
});
export type QuerySupplierDTO = z.input<typeof QuerySupplierSchema>;
```

`QueryFragranceSchema` di `fragrance/fragrance.schema.ts` sudah re-export dari sini — tidak perlu diubah.

- [ ] **Step 3: Typecheck**

```bash
rtk tsc --noEmit
```

Expected: zero errors.

- [ ] **Step 4: Commit**

```bash
rtk git add src/modules/application/suppliers/import/import.schema.ts src/modules/application/suppliers/supplier.schema.ts
rtk git commit -m "feat(suppliers-export): add export header constants and visibleColumns to QuerySupplierSchema"
```

---

## Task 2: Regular Supplier Export

> **Parallel dengan Task 3** — file berbeda, tidak ada write conflict.

**Files:**

- Modify: `src/modules/application/suppliers/supplier.service.ts`
- Modify: `src/modules/application/suppliers/supplier.controller.ts`
- Modify: `src/modules/application/suppliers/supplier.route.ts`
- Test: `src/test/suppliers/supplier.service.test.ts`
- Test: `src/test/suppliers/supplier.routes.test.ts`

**Interfaces:**

- Consumes: `SUPPLIER_EXPORT_ALL_HEADERS`, `SUPPLIER_EXPORT_COLUMN_KEYS`, `SUPPLIER_EXPORT_MAX_ROWS` dari Task 1
- Consumes: `QuerySupplierDTO` (dengan `visibleColumns`) dari Task 1
- Produces: `exportCsv(query: QuerySupplierDTO): Promise<Buffer>` — dikonsumsi `exportHandler`
- Produces: `GET /api/app/suppliers/export` → `200 text/csv` | `400 BadRequestError`

- [ ] **Step 1: Tulis failing service tests**

Buka `src/test/suppliers/supplier.service.test.ts`. Tambahkan di bagian paling bawah file (setelah semua existing `describe` blocks):

```ts
// ── exportCsv ────────────────────────────────────────────────────────────────

import {
    SUPPLIER_EXPORT_MAX_ROWS,
    SupplierImportRowSchema,
} from "../../modules/application/suppliers/import/import.schema.js";

const mockSupplierForExport = {
    id: 1,
    slug: "pt-export-test",
    code: "SUP-PTEST-0001",
    name: "PT Export Test",
    country: "Indonesia",
    phone: "+62811111111",
    currency: "IDR" as const,
    source: "LOCAL" as const,
    addresses: "Jl Test No 1",
    is_fragrance: false,
    updated_by: "admin@test.local",
    created_at: new Date("2026-01-01T00:00:00Z"),
    updated_at: new Date("2026-06-01T00:00:00Z"),
    deleted_at: null,
};

const parseCsvHeaders = (buf: Buffer): string[] => {
    const text = buf.toString("utf8").replace(/^﻿/, "");
    return (text.split(/\r?\n/)[0] ?? "")
        .split(",")
        .map((h) => h.trim().replace(/^"|"$/g, ""));
};

describe("SupplierService.exportCsv", () => {
    let origCount: typeof prisma.supplier.count;
    let origFindMany: typeof prisma.supplier.findMany;

    beforeEach(() => {
        origCount = prisma.supplier.count;
        origFindMany = prisma.supplier.findMany;
        prisma.supplier.count = (() =>
            Promise.resolve(1)) as typeof prisma.supplier.count;
        prisma.supplier.findMany = (() =>
            Promise.resolve([
                mockSupplierForExport,
            ])) as typeof prisma.supplier.findMany;
    });

    afterEach(() => {
        prisma.supplier.count = origCount;
        prisma.supplier.findMany = origFindMany;
    });

    it("returns Buffer with all 11 headers by default", async () => {
        const buf = await SupplierService.exportCsv({});
        expect(buf).toBeInstanceOf(Buffer);
        const headers = parseCsvHeaders(buf);
        expect(headers).toContain("SLUG");
        expect(headers).toContain("CODE");
        expect(headers).toContain("NAME");
        expect(headers).toContain("UPDATED BY");
        expect(headers.length).toBe(11);
    });

    it("visibleColumns=slug,code,name — only 3 columns", async () => {
        const buf = await SupplierService.exportCsv({
            visibleColumns: "slug,code,name",
        });
        const headers = parseCsvHeaders(buf);
        expect(headers).toHaveLength(3);
        expect(headers[0]).toBe("SLUG");
        expect(headers[1]).toBe("CODE");
        expect(headers[2]).toBe("NAME");
    });

    it("invalid visibleColumns keys are silently filtered out", async () => {
        const buf = await SupplierService.exportCsv({
            visibleColumns: "slug,INVALID_KEY,code",
        });
        const headers = parseCsvHeaders(buf);
        expect(headers).toHaveLength(2);
        expect(headers).toContain("SLUG");
        expect(headers).toContain("CODE");
        expect(headers).not.toContain("INVALID_KEY");
    });

    it("throws BadRequestError when count > SUPPLIER_EXPORT_MAX_ROWS", async () => {
        prisma.supplier.count = (() =>
            Promise.resolve(
                SUPPLIER_EXPORT_MAX_ROWS + 1,
            )) as typeof prisma.supplier.count;
        await expect(SupplierService.exportCsv({})).rejects.toMatchObject({
            statusCode: 400,
        });
    });

    it("round-trip: import-compatible columns pass SupplierImportRowSchema", async () => {
        // Exclude addresses to avoid split(",") issue on free-text; addresses tested separately
        const buf = await SupplierService.exportCsv({
            visibleColumns: "slug,code,name,country,phone,currency,source",
        });
        const text = buf.toString("utf8").replace(/^﻿/, "");
        const lines = text.split(/\r?\n/).filter((l) => l.trim());
        expect(lines.length).toBeGreaterThan(1);

        const headers = (lines[0] ?? "")
            .split(",")
            .map((h) => h.trim().replace(/^"|"$/g, ""));
        const values = (lines[1] ?? "")
            .split(",")
            .map((v) => v.trim().replace(/^"|"$/g, ""));
        const obj: Record<string, string> = {};
        headers.forEach((h, i) => {
            obj[h] = values[i] ?? "";
        });

        const result = SupplierImportRowSchema.safeParse(obj);
        expect(result.success).toBe(true);
    });
});
```

- [ ] **Step 2: Jalankan tests — verifikasi FAIL**

```bash
bun test src/test/suppliers/supplier.service.test.ts --test-name-pattern="SupplierService.exportCsv"
```

Expected: FAIL — `exportCsv is not a function` atau similar.

- [ ] **Step 3: Implementasi `exportCsv` di `supplier.service.ts`**

Buka `src/modules/application/suppliers/supplier.service.ts`. Tambahkan imports di bagian atas (setelah existing imports):

```ts
import ExcelJS from "exceljs";
import {
    SUPPLIER_EXPORT_ALL_HEADERS,
    SUPPLIER_EXPORT_COLUMN_KEYS,
    SUPPLIER_EXPORT_MAX_ROWS,
} from "./import/import.schema.js";
```

Tambahkan fungsi di bagian paling bawah file:

```ts
export const exportCsv = async (query: QuerySupplierDTO): Promise<Buffer> => {
    const allKeys = [...SUPPLIER_EXPORT_COLUMN_KEYS];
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
                { code: { contains: query.search, mode: "insensitive" } },
                { name: { contains: query.search, mode: "insensitive" } },
                { country: { contains: query.search, mode: "insensitive" } },
                { phone: { contains: query.search, mode: "insensitive" } },
            ],
        }),
    };

    const total = await prisma.supplier.count({ where });
    if (total > SUPPLIER_EXPORT_MAX_ROWS)
        throw new BadRequestError(
            `Data terlalu besar (${total} baris). Gunakan filter. Maks ${SUPPLIER_EXPORT_MAX_ROWS} baris.`,
        );

    const sortBy = query.sortBy ?? "updated_at";
    const sortOrder = query.sortOrder ?? "desc";
    const orderBy: Prisma.SupplierOrderByWithRelationInput = {
        [sortBy]: sortOrder,
    };

    const items = await prisma.supplier.findMany({ where, orderBy });

    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("Suppliers");
    sheet.columns = allowedKeys.map((key) => ({
        header: SUPPLIER_EXPORT_ALL_HEADERS[key],
        key,
        width: 20,
    }));

    items.forEach((row) => {
        sheet.addRow({
            slug: row.slug,
            code: row.code,
            name: row.name,
            country: row.country ?? "",
            phone: row.phone ?? "",
            currency: row.currency,
            source: row.source,
            addresses: row.addresses ?? "",
            updated_by: row.updated_by ?? "",
            created_at: row.created_at.toISOString(),
            updated_at: row.updated_at.toISOString(),
        });
    });

    // reason: ExcelJS types declare writeBuffer() → CsvStream, tapi runtime value adalah Buffer
    return wb.csv.writeBuffer() as unknown as Promise<Buffer>;
};
```

- [ ] **Step 4: Jalankan service tests — verifikasi PASS**

```bash
bun test src/test/suppliers/supplier.service.test.ts --test-name-pattern="SupplierService.exportCsv"
```

Expected: 5 tests pass.

- [ ] **Step 5: Tambah `exportHandler` ke `supplier.controller.ts`**

Buka `src/modules/application/suppliers/supplier.controller.ts`. Tambahkan di bagian paling bawah:

```ts
export const exportHandler = async (c: Context) => {
    const query = getValidated<QuerySupplierDTO>(c, "query");
    const buffer = await supplierService.exportCsv(query);
    // reason: Buffer structurally compatible dengan BodyInit tapi TypeScript requires explicit cast
    return new Response(buffer as unknown as BodyInit, {
        status: 200,
        headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="suppliers-export-${Date.now()}.csv"`,
        },
    });
};
```

- [ ] **Step 6: Tambah `GET /export` ke `supplier.route.ts`**

Buka `src/modules/application/suppliers/supplier.route.ts`.

Tambah `exportHandler` ke import dari controller:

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
} from "./supplier.controller.js";
```

Tambah route setelah `DELETE /trash/clean` dan SEBELUM `GET /:slug`:

```ts
supplierRoute.get(
    "/export",
    requirePerm("supplier:read"),
    validate("query", QuerySupplierSchema.omit({ page: true, take: true })),
    exportHandler,
);
```

Verifikasi route order (top-down):

```
supplierRoute.route("/fragrance", ...)
supplierRoute.route("/import", ...)
GET  /
POST /
DELETE /trash/clean
GET  /export          ← NEW (sebelum /:slug)
GET  /:slug
PUT  /:slug
DELETE /:slug
POST /:slug/restore
```

- [ ] **Step 7: Tulis route integration tests**

Buka `src/test/suppliers/supplier.routes.test.ts`. Tambahkan import berikut di bagian atas file (setelah existing imports):

```ts
import { spyOn } from "bun:test";
import * as supplierService from "../../modules/application/suppliers/supplier.service.js";
import { BadRequestError } from "../../lib/errors.js";
```

Tambahkan di bagian paling bawah file (setelah existing `describe` blocks):

```ts
describe("GET /api/app/suppliers/export", () => {
    const exportSpy = spyOn(supplierService, "exportCsv");

    afterEach(() => {
        exportSpy.mockReset();
    });
    afterAll(() => {
        exportSpy.mockRestore();
    });

    test("200 — returns text/csv with valid Bearer token", async () => {
        exportSpy.mockResolvedValue(
            Buffer.from("SLUG,CODE,NAME\npt-test,SUP-0001,PT Test"),
        );
        const res = await app.request("/api/app/suppliers/export", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        expect(res.headers.get("Content-Type")).toContain("text/csv");
    });

    test("200 — Content-Disposition header contains attachment and .csv", async () => {
        exportSpy.mockResolvedValue(Buffer.from("SLUG,CODE\npt-test,SUP-0001"));
        const res = await app.request("/api/app/suppliers/export", {
            headers: auth(superToken),
        });
        const cd = res.headers.get("Content-Disposition") ?? "";
        expect(cd).toContain("attachment");
        expect(cd).toContain(".csv");
    });

    test("401 — without Bearer token", async () => {
        const res = await app.request("/api/app/suppliers/export");
        expect(res.status).toBe(401);
    });

    test("403 — no supplier:read permission", async () => {
        exportSpy.mockResolvedValue(Buffer.from("SLUG\npt-test"));
        const res = await app.request("/api/app/suppliers/export", {
            headers: auth(noPermToken),
        });
        expect(res.status).toBe(403);
    });

    test("400 — when exportCsv throws BadRequestError (too many rows)", async () => {
        exportSpy.mockRejectedValue(
            new BadRequestError(
                "Data terlalu besar (50001 baris). Gunakan filter. Maks 50000 baris.",
            ),
        );
        const res = await app.request("/api/app/suppliers/export", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(400);
    });

    test("passes visibleColumns query param through to service", async () => {
        exportSpy.mockResolvedValue(Buffer.from("SLUG,CODE\npt-test,SUP-0001"));
        await app.request(
            "/api/app/suppliers/export?visibleColumns=slug,code",
            {
                headers: auth(superToken),
            },
        );
        expect(exportSpy).toHaveBeenCalledWith(
            expect.objectContaining({ visibleColumns: "slug,code" }),
        );
    });
});
```

- [ ] **Step 8: Typecheck + jalankan semua supplier tests**

```bash
rtk tsc --noEmit
bun test src/test/suppliers/supplier.service.test.ts src/test/suppliers/supplier.routes.test.ts
```

Expected: zero type errors, semua tests pass.

- [ ] **Step 9: Commit**

```bash
rtk git add \
  src/modules/application/suppliers/supplier.service.ts \
  src/modules/application/suppliers/supplier.controller.ts \
  src/modules/application/suppliers/supplier.route.ts \
  src/test/suppliers/supplier.service.test.ts \
  src/test/suppliers/supplier.routes.test.ts
rtk git commit -m "feat(suppliers-export): add GET /suppliers/export endpoint with visibleColumns and EXPORT_MAX_ROWS guard"
```

---

## Task 3: Fragrance Supplier Export

> **Parallel dengan Task 2** — file berbeda, tidak ada write conflict. Mulai setelah Task 1 selesai.

**Files:**

- Modify: `src/modules/application/suppliers/fragrance/fragrance.service.ts`
- Modify: `src/modules/application/suppliers/fragrance/fragrance.controller.ts`
- Modify: `src/modules/application/suppliers/fragrance/fragrance.route.ts`
- Test: `src/test/suppliers/fragrance.service.test.ts`
- Test: `src/test/suppliers/fragrance.routes.test.ts`

**Interfaces:**

- Consumes: `SUPPLIER_EXPORT_ALL_HEADERS`, `SUPPLIER_EXPORT_COLUMN_KEYS`, `SUPPLIER_EXPORT_MAX_ROWS` dari `../import/import.schema.js`
- Consumes: `QueryFragranceDTO` (re-export `QuerySupplierDTO` dengan `visibleColumns`) dari Task 1
- Produces: `exportCsv(query: QueryFragranceDTO): Promise<Buffer>` — dikonsumsi `exportHandler`
- Produces: `GET /api/app/suppliers/fragrance/export` → `200 text/csv` | `400 BadRequestError`

- [ ] **Step 1: Tulis failing service tests untuk fragrance**

Buka `src/test/suppliers/fragrance.service.test.ts`. Tambahkan di bagian paling bawah file:

```ts
// ── exportCsv ────────────────────────────────────────────────────────────────

import {
    SUPPLIER_EXPORT_MAX_ROWS,
    SupplierImportRowSchema,
} from "../../modules/application/suppliers/import/import.schema.js";
import * as fragranceService from "../../modules/application/suppliers/fragrance/fragrance.service.js";

const mockFragranceForExport = {
    id: 2,
    slug: "fragrance-export-test",
    code: "SUP-FTEST-0001",
    name: "Fragrance Export Test",
    country: "France",
    phone: "+33111111111",
    currency: "EUR" as const,
    source: "IMPORT" as const,
    addresses: "10 Rue Test",
    is_fragrance: true,
    updated_by: "admin@test.local",
    created_at: new Date("2026-01-01T00:00:00Z"),
    updated_at: new Date("2026-06-01T00:00:00Z"),
    deleted_at: null,
};

const parseFCsvHeaders = (buf: Buffer): string[] => {
    const text = buf.toString("utf8").replace(/^﻿/, "");
    return (text.split(/\r?\n/)[0] ?? "")
        .split(",")
        .map((h) => h.trim().replace(/^"|"$/g, ""));
};

describe("fragranceService.exportCsv", () => {
    let origCount: typeof prisma.supplier.count;
    let origFindMany: typeof prisma.supplier.findMany;

    beforeEach(() => {
        origCount = prisma.supplier.count;
        origFindMany = prisma.supplier.findMany;
        prisma.supplier.count = (() =>
            Promise.resolve(1)) as typeof prisma.supplier.count;
        prisma.supplier.findMany = (() =>
            Promise.resolve([
                mockFragranceForExport,
            ])) as typeof prisma.supplier.findMany;
    });

    afterEach(() => {
        prisma.supplier.count = origCount;
        prisma.supplier.findMany = origFindMany;
    });

    it("returns Buffer with all 11 headers by default", async () => {
        const buf = await fragranceService.exportCsv({});
        expect(buf).toBeInstanceOf(Buffer);
        const headers = parseFCsvHeaders(buf);
        expect(headers).toContain("SLUG");
        expect(headers).toContain("CODE");
        expect(headers).toContain("NAME");
        expect(headers).toContain("UPDATED BY");
        expect(headers.length).toBe(11);
    });

    it("visibleColumns=slug,code,name — only 3 columns", async () => {
        const buf = await fragranceService.exportCsv({
            visibleColumns: "slug,code,name",
        });
        const headers = parseFCsvHeaders(buf);
        expect(headers).toHaveLength(3);
        expect(headers[0]).toBe("SLUG");
        expect(headers[1]).toBe("CODE");
        expect(headers[2]).toBe("NAME");
    });

    it("invalid visibleColumns keys are silently filtered out", async () => {
        const buf = await fragranceService.exportCsv({
            visibleColumns: "slug,INVALID_KEY,code",
        });
        const headers = parseFCsvHeaders(buf);
        expect(headers).toHaveLength(2);
        expect(headers).not.toContain("INVALID_KEY");
    });

    it("throws BadRequestError when count > SUPPLIER_EXPORT_MAX_ROWS", async () => {
        prisma.supplier.count = (() =>
            Promise.resolve(
                SUPPLIER_EXPORT_MAX_ROWS + 1,
            )) as typeof prisma.supplier.count;
        await expect(fragranceService.exportCsv({})).rejects.toMatchObject({
            statusCode: 400,
        });
    });

    it("round-trip: import-compatible columns pass SupplierImportRowSchema", async () => {
        const buf = await fragranceService.exportCsv({
            visibleColumns: "slug,code,name,country,phone,currency,source",
        });
        const text = buf.toString("utf8").replace(/^﻿/, "");
        const lines = text.split(/\r?\n/).filter((l) => l.trim());
        expect(lines.length).toBeGreaterThan(1);

        const headers = (lines[0] ?? "")
            .split(",")
            .map((h) => h.trim().replace(/^"|"$/g, ""));
        const values = (lines[1] ?? "")
            .split(",")
            .map((v) => v.trim().replace(/^"|"$/g, ""));
        const obj: Record<string, string> = {};
        headers.forEach((h, i) => {
            obj[h] = values[i] ?? "";
        });

        const result = SupplierImportRowSchema.safeParse(obj);
        expect(result.success).toBe(true);
    });
});
```

> **Catatan:** `fragrance.service.test.ts` mungkin sudah import `prisma` — jika sudah ada, hapus duplikasi import.

- [ ] **Step 2: Jalankan tests — verifikasi FAIL**

```bash
bun test src/test/suppliers/fragrance.service.test.ts --test-name-pattern="fragranceService.exportCsv"
```

Expected: FAIL — `exportCsv is not a function`.

- [ ] **Step 3: Implementasi `exportCsv` di `fragrance/fragrance.service.ts`**

Buka `src/modules/application/suppliers/fragrance/fragrance.service.ts`. Tambahkan imports (setelah existing imports):

```ts
import ExcelJS from "exceljs";
import {
    SUPPLIER_EXPORT_ALL_HEADERS,
    SUPPLIER_EXPORT_COLUMN_KEYS,
    SUPPLIER_EXPORT_MAX_ROWS,
} from "../import/import.schema.js";
```

Tambahkan fungsi di bagian paling bawah file. **Identik dengan Task 2 Step 3** kecuali `is_fragrance: true` dan worksheet name:

```ts
export const exportCsv = async (query: QueryFragranceDTO): Promise<Buffer> => {
    const allKeys = [...SUPPLIER_EXPORT_COLUMN_KEYS];
    const allowedKeys = query.visibleColumns
        ? query.visibleColumns
              .split(",")
              .map((k) => k.trim())
              .filter((k): k is keyof typeof SUPPLIER_EXPORT_ALL_HEADERS =>
                  Object.hasOwn(SUPPLIER_EXPORT_ALL_HEADERS, k),
              )
        : allKeys;

    const where: Prisma.SupplierWhereInput = {
        is_fragrance: true, // ← satu-satunya perbedaan logic dari supplier.service.ts
        deleted_at: query.trash ? { not: null } : null,
        ...(query.search && {
            OR: [
                { code: { contains: query.search, mode: "insensitive" } },
                { name: { contains: query.search, mode: "insensitive" } },
                { country: { contains: query.search, mode: "insensitive" } },
                { phone: { contains: query.search, mode: "insensitive" } },
            ],
        }),
    };

    const total = await prisma.supplier.count({ where });
    if (total > SUPPLIER_EXPORT_MAX_ROWS)
        throw new BadRequestError(
            `Data terlalu besar (${total} baris). Gunakan filter. Maks ${SUPPLIER_EXPORT_MAX_ROWS} baris.`,
        );

    const sortBy = query.sortBy ?? "updated_at";
    const sortOrder = query.sortOrder ?? "desc";
    const orderBy: Prisma.SupplierOrderByWithRelationInput = {
        [sortBy]: sortOrder,
    };

    const items = await prisma.supplier.findMany({ where, orderBy });

    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("Fragrance Suppliers");
    sheet.columns = allowedKeys.map((key) => ({
        header: SUPPLIER_EXPORT_ALL_HEADERS[key],
        key,
        width: 20,
    }));

    items.forEach((row) => {
        sheet.addRow({
            slug: row.slug,
            code: row.code,
            name: row.name,
            country: row.country ?? "",
            phone: row.phone ?? "",
            currency: row.currency,
            source: row.source,
            addresses: row.addresses ?? "",
            updated_by: row.updated_by ?? "",
            created_at: row.created_at.toISOString(),
            updated_at: row.updated_at.toISOString(),
        });
    });

    // reason: ExcelJS types declare writeBuffer() → CsvStream, tapi runtime value adalah Buffer
    return wb.csv.writeBuffer() as unknown as Promise<Buffer>;
};
```

- [ ] **Step 4: Jalankan service tests — verifikasi PASS**

```bash
bun test src/test/suppliers/fragrance.service.test.ts --test-name-pattern="fragranceService.exportCsv"
```

Expected: 5 tests pass.

- [ ] **Step 5: Tambah `exportHandler` ke `fragrance/fragrance.controller.ts`**

Buka `src/modules/application/suppliers/fragrance/fragrance.controller.ts`. Tambahkan di bagian paling bawah:

```ts
export const exportHandler = async (c: Context) => {
    const query = getValidated<QueryFragranceDTO>(c, "query");
    const buffer = await fragranceService.exportCsv(query);
    // reason: Buffer structurally compatible dengan BodyInit tapi TypeScript requires explicit cast
    return new Response(buffer as unknown as BodyInit, {
        status: 200,
        headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="suppliers-fragrance-export-${Date.now()}.csv"`,
        },
    });
};
```

- [ ] **Step 6: Tambah `GET /export` ke `fragrance/fragrance.route.ts`**

Buka `src/modules/application/suppliers/fragrance/fragrance.route.ts`.

Tambah `exportHandler` ke import dari controller:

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
} from "./fragrance.controller.js";
```

Tambah route setelah `DELETE /trash/clean` dan SEBELUM `route("/import", ...)` dan `GET /:slug`:

```ts
fragranceRoute.get(
    "/export",
    requirePerm("supplier:fragrance:read"),
    validate("query", QueryFragranceSchema.omit({ page: true, take: true })),
    exportHandler,
);
```

Verifikasi route order (top-down):

```
GET    /
POST   /
DELETE /trash/clean
GET    /export           ← NEW (sebelum /import dan /:slug)
route  /import
GET    /:slug
PUT    /:slug
DELETE /:slug
POST   /:slug/restore
```

- [ ] **Step 7: Tulis route integration tests untuk fragrance**

Buka `src/test/suppliers/fragrance.routes.test.ts`. Tambahkan imports berikut (jika belum ada):

```ts
import { spyOn } from "bun:test";
import * as fragranceService from "../../modules/application/suppliers/fragrance/fragrance.service.js";
import { BadRequestError } from "../../lib/errors.js";
```

Tambahkan di bagian paling bawah file:

```ts
describe("GET /api/app/suppliers/fragrance/export", () => {
    const exportSpy = spyOn(fragranceService, "exportCsv");

    afterEach(() => {
        exportSpy.mockReset();
    });
    afterAll(() => {
        exportSpy.mockRestore();
    });

    test("200 — returns text/csv with valid Bearer token", async () => {
        exportSpy.mockResolvedValue(
            Buffer.from(
                "SLUG,CODE,NAME\nfragrance-test,SUP-0001,Fragrance Test",
            ),
        );
        const res = await app.request("/api/app/suppliers/fragrance/export", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        expect(res.headers.get("Content-Type")).toContain("text/csv");
    });

    test("200 — Content-Disposition contains attachment and fragrance .csv filename", async () => {
        exportSpy.mockResolvedValue(
            Buffer.from("SLUG,CODE\nfragrance-test,SUP-0001"),
        );
        const res = await app.request("/api/app/suppliers/fragrance/export", {
            headers: auth(superToken),
        });
        const cd = res.headers.get("Content-Disposition") ?? "";
        expect(cd).toContain("attachment");
        expect(cd).toContain("fragrance");
        expect(cd).toContain(".csv");
    });

    test("401 — without Bearer token", async () => {
        const res = await app.request("/api/app/suppliers/fragrance/export");
        expect(res.status).toBe(401);
    });

    test("403 — no supplier:fragrance:read permission", async () => {
        exportSpy.mockResolvedValue(Buffer.from("SLUG\nfragrance-test"));
        const res = await app.request("/api/app/suppliers/fragrance/export", {
            headers: auth(noPermToken),
        });
        expect(res.status).toBe(403);
    });

    test("400 — when exportCsv throws BadRequestError (too many rows)", async () => {
        exportSpy.mockRejectedValue(
            new BadRequestError(
                "Data terlalu besar (50001 baris). Gunakan filter. Maks 50000 baris.",
            ),
        );
        const res = await app.request("/api/app/suppliers/fragrance/export", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(400);
    });

    test("passes visibleColumns query param through to service", async () => {
        exportSpy.mockResolvedValue(
            Buffer.from("SLUG,CODE\nfragrance-test,SUP-0001"),
        );
        await app.request(
            "/api/app/suppliers/fragrance/export?visibleColumns=slug,code",
            {
                headers: auth(superToken),
            },
        );
        expect(exportSpy).toHaveBeenCalledWith(
            expect.objectContaining({ visibleColumns: "slug,code" }),
        );
    });
});
```

- [ ] **Step 8: Typecheck + jalankan semua fragrance tests**

```bash
rtk tsc --noEmit
bun test src/test/suppliers/fragrance.service.test.ts src/test/suppliers/fragrance.routes.test.ts
```

Expected: zero type errors, semua tests pass.

- [ ] **Step 9: Final run semua supplier tests**

```bash
bun test src/test/suppliers/
```

Expected: semua tests pass (supplier + fragrance + import).

- [ ] **Step 10: Commit**

```bash
rtk git add \
  src/modules/application/suppliers/fragrance/fragrance.service.ts \
  src/modules/application/suppliers/fragrance/fragrance.controller.ts \
  src/modules/application/suppliers/fragrance/fragrance.route.ts \
  src/test/suppliers/fragrance.service.test.ts \
  src/test/suppliers/fragrance.routes.test.ts
rtk git commit -m "feat(suppliers-export): add GET /suppliers/fragrance/export endpoint"
```

---

## Pre-merge Checklist

- [ ] `rtk tsc --noEmit` — zero errors
- [ ] `bun test src/test/suppliers/` — semua pass
- [ ] Buka file CSV hasil export di Excel macOS — verifikasi BOM + karakter aksen di `name`/`country`
- [ ] Verifikasi route `/export` muncul sebelum `/:slug` di kedua route files
- [ ] `rtk git log` — 3 commits pada branch `feature/suppliers-export`
