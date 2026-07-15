# RM Import — Supplier by Code Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refactor RM import to resolve suppliers by `code` (not name), remove supplier create/upsert logic, and validate codes during preview.

**Architecture:** Four sequential tasks — schema strip, preview DB validation, worker refactor, lib cleanup. Each task has its own test cycle and produces working, testable software.

**Tech Stack:** Bun, Hono, Prisma, BullMQ, Zod, bun:test

## Global Constraints

- `bun test` must pass before each commit
- No explicit/implicit `any` — all `$queryRaw` rows must be typed
- `config/prisma` only imported in service files (D1)
- `src/lib/**` never imports `src/modules/**` (B1)
- No import cycles in `src/modules/**` or `src/lib/**` (C1/C2)
- Parametrized tagged templates only — never `$queryRawUnsafe` with interpolation
- Prisma transaction (`$transaction`) for ≥2 mutations; explicit `maxWait`/`timeout`
- `getOrCreateSupplier` in `lib/get-or-create.ts` must be gone by Task 4 (B1 violation — it dynamic-imports from `modules/`)

---

### Task 1: Strip source/country/currency from schema and service

**Files:**

- Modify: `src/modules/application/inventory/rm/import/import.schema.ts`
- Modify: `src/modules/application/inventory/rm/import/import.service.ts`
- Modify: `src/test/inventory/rm/import/import.service.test.ts`

**Interfaces:**

- Produces: `RM_IMPORT_HEADERS` (9 keys: barcode, name, category, unit, moq, minStock, leadTime, supplier, price)
- Produces: `RMImportPreviewRow` (no `source`, `country`, `currency` fields)
- Produces: `RMImportRowSchema` (9 fields, `supplier` = optional string max 15 chars, `price` replaces required `currency`)

---

- [ ] **Step 1: Write the failing test**

Open `src/test/inventory/rm/import/import.service.test.ts`.

Replace the happy path test and invalid-row test with new 9-column mock data:

```ts
test("preview happy path: parses buffer, validates rows, caches result", async () => {
    const mockRows = [
        [
            "BARCODE",
            "MATERIAL NAME",
            "CATEGORY",
            "UOM",
            "MOQ",
            "MIN STOCK",
            "LEAD TIME",
            "SUPPLIER",
            "PRICE",
        ],
        ["RM-001", "Kain Katun", "Kain", "Meter", "10", "50", "7", "", "25000"],
    ];
    spyOn(excel, "ParseXLSX").mockResolvedValueOnce(mockRows);
    const saveSpy = spyOn(ImportCacheService, "save").mockResolvedValueOnce(
        undefined,
    );

    const res = await preview(Buffer.from("dummy"));

    expect(res.total).toBe(1);
    expect(res.valid).toBe(1);
    expect(res.invalid).toBe(0);
    expect(res.rows[0]!.barcode).toBe("RM-001");
    expect(res.rows[0]!.supplier).toBeNull();
    expect(saveSpy).toHaveBeenCalled();
});

test("preview handles invalid rows and identifies error messages", async () => {
    const mockRows = [
        [
            "BARCODE",
            "MATERIAL NAME",
            "CATEGORY",
            "UOM",
            "MOQ",
            "MIN STOCK",
            "LEAD TIME",
            "SUPPLIER",
            "PRICE",
        ],
        ["", "", "Kain", "Meter", "10", "50", "7", "", "25000"],
    ];
    spyOn(excel, "ParseXLSX").mockResolvedValueOnce(mockRows);
    spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

    const res = await preview(Buffer.from("dummy"));

    expect(res.total).toBe(1);
    expect(res.valid).toBe(0);
    expect(res.invalid).toBe(1);
    expect(res.rows[0]!.errors.length).toBeGreaterThan(0);
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
bun test src/test/inventory/rm/import/import.service.test.ts
```

Expected: tests fail (schema still has `currency` as required, so row with no currency would error differently).

- [ ] **Step 3: Update `import.schema.ts`**

Replace the entire file content:

```ts
import { z } from "zod";

// ── Header map ────────────────────────────────────────────────────────────────
export const RM_IMPORT_HEADERS = {
    barcode: "BARCODE",
    name: "MATERIAL NAME",
    category: "CATEGORY",
    unit: "UOM",
    moq: "MOQ",
    minStock: "MIN STOCK",
    leadTime: "LEAD TIME",
    supplier: "SUPPLIER",
    price: "PRICE",
} as const;

// ── Sanitizers ────────────────────────────────────────────────────────────────
const sanitizeNumber = (val: unknown): unknown => {
    if (val === "" || val === null || val === undefined) return 0;
    if (typeof val === "string") {
        const cleaned = val.replace(/[%,\s]/g, "");
        const n = Number(cleaned);
        return isNaN(n) ? 0 : n;
    }
    return val;
};

const sanitizeString = (val: unknown): unknown => {
    if (typeof val === "string") {
        const trimmed = val.trim();
        return trimmed === "" ? undefined : trimmed;
    }
    return val;
};

// ── Row schema ────────────────────────────────────────────────────────────────
export const RMImportRowSchema = z.object({
    [RM_IMPORT_HEADERS.barcode]: z
        .string()
        .trim()
        .min(1, "Barcode wajib diisi")
        .max(50),
    [RM_IMPORT_HEADERS.name]: z
        .string()
        .trim()
        .min(1, "Material name wajib diisi")
        .max(255),
    [RM_IMPORT_HEADERS.category]: z
        .string()
        .trim()
        .min(1, "Kategori wajib diisi")
        .max(255),
    [RM_IMPORT_HEADERS.unit]: z.preprocess(
        sanitizeString,
        z.string().min(1, "UOM wajib diisi").max(100),
    ),
    [RM_IMPORT_HEADERS.moq]: z.preprocess(
        sanitizeNumber,
        z.coerce.number().min(0).default(0),
    ),
    [RM_IMPORT_HEADERS.minStock]: z.preprocess(
        sanitizeNumber,
        z.coerce.number().min(0).default(0),
    ),
    [RM_IMPORT_HEADERS.leadTime]: z.preprocess(
        sanitizeNumber,
        z.coerce.number().int().min(0).default(0),
    ),
    [RM_IMPORT_HEADERS.supplier]: z.preprocess(
        sanitizeString,
        z.string().max(15).optional(),
    ),
    [RM_IMPORT_HEADERS.price]: z.preprocess(
        sanitizeNumber,
        z.coerce.number().min(0).default(0),
    ),
});
export type RMImportRowDTO = z.input<typeof RMImportRowSchema>;

// ── Execute body ──────────────────────────────────────────────────────────────
export const RequestExecuteRMImportSchema = z.object({
    import_id: z.string().guid("Import ID tidak valid"),
    mode: z.enum(["skip", "update"]).default("update"),
});
export type RequestExecuteRMImportDTO = z.input<
    typeof RequestExecuteRMImportSchema
>;

// ── Param ─────────────────────────────────────────────────────────────────────
export const ParamRMImportSchema = z.object({
    import_id: z.string().min(1, "Import ID wajib dilampirkan"),
});
export type ParamRMImportDTO = z.input<typeof ParamRMImportSchema>;

// ── Worker job payload ────────────────────────────────────────────────────────
export const RMImportJobPayloadSchema = z.object({
    import_id: z.string().guid(),
    mode: z.enum(["skip", "update"]),
});
export type RMImportJobPayloadDTO = z.infer<typeof RMImportJobPayloadSchema>;
export type RMImportJobPayload = RMImportJobPayloadDTO;

// ── Response / job types ──────────────────────────────────────────────────────
export type ImportMode = "skip" | "update";
export type ImportJobState =
    | "queued"
    | "active"
    | "completed"
    | "failed"
    | "delayed"
    | "waiting-children"
    | "prioritized"
    | "unknown";

export type RMImportPreviewRow = {
    barcode: string;
    name: string;
    category: string;
    unit: string;
    min_buy: number;
    min_stock: number;
    lead_time: number;
    supplier: string | null;
    price: number;
    errors: string[];
};

export type ResponseRMImportDTO = {
    import_id: string;
    total: number;
    valid: number;
    invalid: number;
};

export type ResponseRMImportPreviewDTO = ResponseRMImportDTO & {
    rows: RMImportPreviewRow[];
    createdAt: number;
};

export type ResponseEnqueueRMImportDTO = {
    import_id: string;
    jobId: string;
    state: "queued";
};

export type RMImportJobResult = {
    import_id: string;
    total: number;
    created: number;
    updated: number;
    skipped: number;
    restored: number;
    warnings: string[];
};

export type ResponseRMImportStatusDTO = {
    import_id: string;
    state: ImportJobState;
    progress: number;
    result?: RMImportJobResult;
    failedReason?: string;
    attemptsMade?: number;
};
```

- [ ] **Step 4: Update `import.service.ts` — strip removed columns**

Replace the entire file with the version below. Key changes from original:

- Removed `SupplierSource`/`SupplierCurrency` import
- Removed `source`/`country`/`currency` from `requiredKeys`, `colIdx`, `rowObj`
- Removed `source`/`country`/`currency` from both `previewRows.push()` calls
- Removed dead `allValidBarcodes` set

```ts
import { redisClient } from "../../../../../config/redis.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import { ParseXLSX } from "../../../../../lib/excel.js";
import {
    BadRequestError,
    NotFoundError,
    ConflictError,
    PayloadTooLargeError,
} from "../../../../../lib/errors.js";
import { enqueueRMImport, rmImportQueue } from "./queue/rm-import.queue.js";
import {
    RM_IMPORT_HEADERS,
    RMImportRowSchema,
    type RMImportPreviewRow,
    type ResponseRMImportPreviewDTO,
    type ResponseEnqueueRMImportDTO,
    type ResponseRMImportStatusDTO,
    type ImportJobState,
} from "./import.schema.js";

const PREFIX = "rm:import";
export const IMPORT_MAX_ROWS = 10_000;

export const preview = async (
    buffer: Buffer,
): Promise<ResponseRMImportPreviewDTO> => {
    const rawRows = await ParseXLSX(buffer);
    if (rawRows.length <= 1) {
        throw new BadRequestError("File kosong atau hanya berisi header");
    }

    const headers = rawRows[0]!.map((h) => h.toUpperCase().trim());
    const requiredKeys = [
        RM_IMPORT_HEADERS.barcode,
        RM_IMPORT_HEADERS.name,
        RM_IMPORT_HEADERS.category,
        RM_IMPORT_HEADERS.unit,
    ];
    for (const key of requiredKeys) {
        if (!headers.includes(key)) {
            throw new BadRequestError(`Header wajib '${key}' tidak ditemukan`);
        }
    }

    const colIdx = {
        barcode: headers.indexOf(RM_IMPORT_HEADERS.barcode),
        name: headers.indexOf(RM_IMPORT_HEADERS.name),
        category: headers.indexOf(RM_IMPORT_HEADERS.category),
        unit: headers.indexOf(RM_IMPORT_HEADERS.unit),
        moq: headers.indexOf(RM_IMPORT_HEADERS.moq),
        minStock: headers.indexOf(RM_IMPORT_HEADERS.minStock),
        leadTime: headers.indexOf(RM_IMPORT_HEADERS.leadTime),
        supplier: headers.indexOf(RM_IMPORT_HEADERS.supplier),
        price: headers.indexOf(RM_IMPORT_HEADERS.price),
    };

    const dataRows = rawRows.slice(1);
    if (dataRows.length > IMPORT_MAX_ROWS) {
        throw new PayloadTooLargeError(
            `Maksimal data import adalah ${IMPORT_MAX_ROWS} baris`,
        );
    }

    const previewRows: RMImportPreviewRow[] = [];

    for (const r of dataRows) {
        if (r.every((c) => !c.trim())) continue;

        const rowObj = {
            [RM_IMPORT_HEADERS.barcode]:
                colIdx.barcode >= 0 ? r[colIdx.barcode] : "",
            [RM_IMPORT_HEADERS.name]: colIdx.name >= 0 ? r[colIdx.name] : "",
            [RM_IMPORT_HEADERS.category]:
                colIdx.category >= 0 ? r[colIdx.category] : "",
            [RM_IMPORT_HEADERS.unit]: colIdx.unit >= 0 ? r[colIdx.unit] : "",
            [RM_IMPORT_HEADERS.moq]:
                colIdx.moq >= 0 ? r[colIdx.moq] : undefined,
            [RM_IMPORT_HEADERS.minStock]:
                colIdx.minStock >= 0 ? r[colIdx.minStock] : undefined,
            [RM_IMPORT_HEADERS.leadTime]:
                colIdx.leadTime >= 0 ? r[colIdx.leadTime] : undefined,
            [RM_IMPORT_HEADERS.supplier]:
                colIdx.supplier >= 0 ? r[colIdx.supplier] : undefined,
            [RM_IMPORT_HEADERS.price]:
                colIdx.price >= 0 ? r[colIdx.price] : undefined,
        };

        const parsed = RMImportRowSchema.safeParse(rowObj);
        const errors: string[] = [];

        if (!parsed.success) {
            errors.push(...parsed.error.issues.map((iss) => iss.message));
            previewRows.push({
                barcode: rowObj[RM_IMPORT_HEADERS.barcode] ?? "",
                name: rowObj[RM_IMPORT_HEADERS.name] ?? "",
                category: rowObj[RM_IMPORT_HEADERS.category] ?? "",
                unit: rowObj[RM_IMPORT_HEADERS.unit] ?? "",
                min_buy: 0,
                min_stock: 0,
                lead_time: 0,
                supplier: rowObj[RM_IMPORT_HEADERS.supplier] || null,
                price: 0,
                errors,
            });
        } else {
            const data = parsed.data;
            previewRows.push({
                barcode: data[RM_IMPORT_HEADERS.barcode],
                name: data[RM_IMPORT_HEADERS.name],
                category: data[RM_IMPORT_HEADERS.category],
                unit: data[RM_IMPORT_HEADERS.unit],
                min_buy: data[RM_IMPORT_HEADERS.moq],
                min_stock: data[RM_IMPORT_HEADERS.minStock],
                lead_time: data[RM_IMPORT_HEADERS.leadTime],
                supplier: data[RM_IMPORT_HEADERS.supplier] ?? null,
                price: data[RM_IMPORT_HEADERS.price],
                errors: [],
            });
        }
    }

    const totalCount = previewRows.length;
    const validCount = previewRows.filter((r) => r.errors.length === 0).length;
    const invalidCount = totalCount - validCount;

    const importId = crypto.randomUUID();
    const result: ResponseRMImportPreviewDTO = {
        import_id: importId,
        total: totalCount,
        valid: validCount,
        invalid: invalidCount,
        rows: previewRows,
        createdAt: Date.now(),
    };

    await ImportCacheService.save(PREFIX, importId, result, 300);
    return result;
};

export const getPreview = async (
    importId: string,
): Promise<ResponseRMImportPreviewDTO> => {
    const cache = await ImportCacheService.get<ResponseRMImportPreviewDTO>(
        PREFIX,
        importId,
    );
    if (!cache) {
        throw new NotFoundError(
            "Sesi import tidak ditemukan atau sudah kadaluwarsa",
        );
    }
    return cache;
};

export const execute = async (
    importId: string,
    mode: "skip" | "update",
): Promise<ResponseEnqueueRMImportDTO> => {
    const lockKey = `${PREFIX}:lock:${importId}`;
    const locked = await redisClient.set(lockKey, "1", "EX", 60, "NX");
    if (!locked) {
        throw new ConflictError("Proses import sedang berjalan");
    }

    try {
        const cache = await ImportCacheService.get<ResponseRMImportPreviewDTO>(
            PREFIX,
            importId,
        );
        if (!cache || cache.valid <= 0) {
            throw new BadRequestError(
                "Data preview tidak valid atau sudah kadaluwarsa",
            );
        }

        await enqueueRMImport(importId, mode);

        return {
            import_id: importId,
            jobId: importId,
            state: "queued",
        };
    } catch (err) {
        await redisClient.del(lockKey);
        throw err;
    }
};

export const getStatus = async (
    importId: string,
): Promise<ResponseRMImportStatusDTO> => {
    const job = await rmImportQueue.getJob(importId);
    if (!job) {
        throw new NotFoundError("Job import tidak ditemukan");
    }

    const state = (await job.getState()) as ImportJobState;
    const progress = Number(job.progress ?? 0);
    const result = job.returnvalue;
    const failedReason = job.failedReason;
    const attemptsMade = job.attemptsMade;

    return {
        import_id: importId,
        state,
        progress,
        ...(result && { result }),
        ...(failedReason && { failedReason }),
        ...(attemptsMade !== undefined && { attemptsMade }),
    };
};
```

- [ ] **Step 5: Run test to verify it passes**

```bash
bun test src/test/inventory/rm/import/import.service.test.ts
```

Expected: all tests PASS.

- [ ] **Step 6: Run full import test suite**

```bash
bun test src/test/inventory/rm/import/
```

Expected: all tests PASS. (Route and worker tests should be unaffected.)

- [ ] **Step 7: Commit**

```bash
rtk git add src/modules/application/inventory/rm/import/import.schema.ts
rtk git add src/modules/application/inventory/rm/import/import.service.ts
rtk git add src/test/inventory/rm/import/import.service.test.ts
rtk git commit -m "refactor(rm-import): strip source/country/currency from schema and service"
```

---

### Task 2: Add supplier code DB validation in preview

**Files:**

- Modify: `src/modules/application/inventory/rm/import/import.service.ts`
- Modify: `src/test/inventory/rm/import/import.service.test.ts`

**Interfaces:**

- Consumes: `RMImportPreviewRow.supplier` (string | null) — now a supplier `code`
- Consumes: `prisma.supplier.findMany` — looks up by `code`, filters `deleted_at: null`
- Produces: rows with supplier code errors appended before valid/invalid count is computed

---

- [ ] **Step 1: Write the failing tests**

Add these three tests to `src/test/inventory/rm/import/import.service.test.ts`, after the existing tests.

First, add the prisma import at the top of the file (after existing imports):

```ts
import prisma from "../../../../config/prisma.js";
```

Then add to `beforeEach` the prisma spy restore:

```ts
beforeEach(() => {
    spyOn(excel, "ParseXLSX").mockRestore();
    spyOn(ImportCacheService, "save").mockRestore();
    spyOn(ImportCacheService, "get").mockRestore();
    spyOn(redisClient, "set").mockRestore();
    spyOn(redisClient, "del").mockRestore();
    spyOn(rmImportQueue, "add").mockRestore();
    spyOn(rmImportQueue, "getJob").mockRestore();
    spyOn(prisma.supplier, "findMany").mockRestore(); // add this line
});
```

Then add these tests:

```ts
test("preview: active supplier code passes validation (valid row)", async () => {
    const mockRows = [
        ["BARCODE", "MATERIAL NAME", "CATEGORY", "UOM", "SUPPLIER", "PRICE"],
        ["RM-010", "Kain A", "Kain", "Meter", "SUP-001", "10000"],
    ];
    spyOn(excel, "ParseXLSX").mockResolvedValueOnce(mockRows);
    spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);
    spyOn(prisma.supplier, "findMany").mockResolvedValueOnce([
        { code: "SUP-001", deleted_at: null },
    ] as any);

    const res = await preview(Buffer.from("dummy"));

    expect(res.valid).toBe(1);
    expect(res.invalid).toBe(0);
    expect(res.rows[0]!.errors).toHaveLength(0);
});

test("preview: unknown supplier code marks row as invalid", async () => {
    const mockRows = [
        ["BARCODE", "MATERIAL NAME", "CATEGORY", "UOM", "SUPPLIER", "PRICE"],
        ["RM-011", "Kain B", "Kain", "Meter", "NOTEXIST", "10000"],
    ];
    spyOn(excel, "ParseXLSX").mockResolvedValueOnce(mockRows);
    spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);
    spyOn(prisma.supplier, "findMany").mockResolvedValueOnce([]);

    const res = await preview(Buffer.from("dummy"));

    expect(res.valid).toBe(0);
    expect(res.invalid).toBe(1);
    expect(res.rows[0]!.errors).toContain(
        'Supplier code "NOTEXIST" tidak ditemukan di sistem',
    );
});

test("preview: soft-deleted supplier code marks row as invalid", async () => {
    const mockRows = [
        ["BARCODE", "MATERIAL NAME", "CATEGORY", "UOM", "SUPPLIER", "PRICE"],
        ["RM-012", "Kain C", "Kain", "Meter", "SUP-DEL", "10000"],
    ];
    spyOn(excel, "ParseXLSX").mockResolvedValueOnce(mockRows);
    spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);
    spyOn(prisma.supplier, "findMany").mockResolvedValueOnce([
        { code: "SUP-DEL", deleted_at: new Date() },
    ] as any);

    const res = await preview(Buffer.from("dummy"));

    expect(res.valid).toBe(0);
    expect(res.invalid).toBe(1);
    expect(res.rows[0]!.errors).toContain(
        'Supplier code "SUP-DEL" sudah dihapus, restore dulu via halaman Supplier',
    );
});

test("preview: rows without supplier skip DB validation", async () => {
    const mockRows = [
        ["BARCODE", "MATERIAL NAME", "CATEGORY", "UOM", "PRICE"],
        ["RM-013", "Kain D", "Kain", "Meter", "10000"],
    ];
    spyOn(excel, "ParseXLSX").mockResolvedValueOnce(mockRows);
    spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);
    const findManySpy = spyOn(prisma.supplier, "findMany");

    const res = await preview(Buffer.from("dummy"));

    expect(res.valid).toBe(1);
    expect(findManySpy).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run test to verify new tests fail**

```bash
bun test src/test/inventory/rm/import/import.service.test.ts
```

Expected: 4 new tests FAIL (supplier validation doesn't exist yet).

- [ ] **Step 3: Add DB validation to `import.service.ts`**

Add the prisma import at the top (after existing imports):

```ts
import prisma from "../../../../../config/prisma.js";
```

In the `preview` function, replace the count + cache block at the end:

```ts
// Before (current):
const totalCount = previewRows.length;
const validCount = previewRows.filter((r) => r.errors.length === 0).length;
const invalidCount = totalCount - validCount;
```

with:

```ts
// Batch-validate supplier codes against DB
const codesInFile = [
    ...new Set(
        previewRows.filter((r) => r.supplier != null).map((r) => r.supplier!),
    ),
];

if (codesInFile.length > 0) {
    const found = await prisma.supplier.findMany({
        where: { code: { in: codesInFile } },
        select: { code: true, deleted_at: true },
    });
    const activeSet = new Set(
        found.filter((s) => s.deleted_at === null).map((s) => s.code),
    );
    const deletedSet = new Set(
        found.filter((s) => s.deleted_at !== null).map((s) => s.code),
    );

    for (const row of previewRows) {
        if (row.supplier == null) continue;
        if (deletedSet.has(row.supplier)) {
            row.errors.push(
                `Supplier code "${row.supplier}" sudah dihapus, restore dulu via halaman Supplier`,
            );
        } else if (!activeSet.has(row.supplier)) {
            row.errors.push(
                `Supplier code "${row.supplier}" tidak ditemukan di sistem`,
            );
        }
    }
}

const totalCount = previewRows.length;
const validCount = previewRows.filter((r) => r.errors.length === 0).length;
const invalidCount = totalCount - validCount;
```

The rest of the function (importId, result construction, cache save, return) stays unchanged.

- [ ] **Step 4: Run test to verify all pass**

```bash
bun test src/test/inventory/rm/import/import.service.test.ts
```

Expected: all tests PASS including the 4 new ones.

- [ ] **Step 5: Run full import test suite**

```bash
bun test src/test/inventory/rm/import/
```

Expected: all tests PASS.

- [ ] **Step 6: Commit**

```bash
rtk git add src/modules/application/inventory/rm/import/import.service.ts
rtk git add src/test/inventory/rm/import/import.service.test.ts
rtk git commit -m "feat(rm-import): validate supplier code against DB in preview"
```

---

### Task 3: Refactor worker to resolve suppliers by code

**Files:**

- Modify: `src/modules/application/inventory/rm/import/queue/rm-import.worker.ts`
- Modify: `src/test/inventory/rm/import/import.worker.test.ts`

**Interfaces:**

- Consumes: `RMImportPreviewRow.supplier` (string | null) — supplier code
- Consumes: `prisma.supplier.findMany({ where: { code: { in: [...] }, deleted_at: null } })`
- Produces: `supplierMap: Record<code, id>` — used by `bulkUpsertSupplierMaterials` (unchanged interface)

---

- [ ] **Step 1: Write the failing worker tests**

Replace `src/test/inventory/rm/import/import.worker.test.ts` entirely:

```ts
import { describe, expect, test, beforeEach, afterAll, vi } from "bun:test";
import { processRMImportJob } from "../../../../modules/application/inventory/rm/import/queue/rm-import.worker.js";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";
import { rmImportQueue } from "../../../../modules/application/inventory/rm/import/queue/rm-import.queue.js";
import { redisClient } from "../../../../config/redis.js";
import { prisma } from "../../../../config/prisma.js";

const IMPORT_ID = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";

const makeJob = (mode: "skip" | "update" = "update") =>
    ({
        data: { import_id: IMPORT_ID, mode },
        updateProgress: vi.fn(),
    }) as unknown as Parameters<typeof processRMImportJob>[0]; // reason: mocking BullMQ Job partial for unit test

afterAll(async () => {
    await rmImportQueue.close();
    await prisma.supplierMaterial.deleteMany({
        where: { raw_material: { barcode: { startsWith: "TEST-" } } },
    });
    await prisma.rawMaterial.deleteMany({
        where: { barcode: { startsWith: "TEST-" } },
    });
    const keys = await redisClient.keys("*rm-import*");
    if (keys.length > 0) await redisClient.del(...keys);
});

beforeEach(() => {
    vi.restoreAllMocks();
});

describe("processRMImportJob — cache guard", () => {
    test("throws when cache is missing", async () => {
        vi.spyOn(ImportCacheService, "get").mockResolvedValueOnce(null);
        await expect(processRMImportJob(makeJob())).rejects.toThrow(/cache/i);
    });

    test("throws when valid rows = 0", async () => {
        vi.spyOn(ImportCacheService, "get").mockResolvedValueOnce({
            rows: [],
            total: 3,
            valid: 0,
            invalid: 3,
            createdAt: Date.now(),
        });
        vi.spyOn(ImportCacheService, "extendTTL").mockResolvedValueOnce(
            undefined,
        );
        await expect(processRMImportJob(makeJob())).rejects.toThrow(/valid/i);
    });
});

describe("processRMImportJob — DB integration", () => {
    const barcode = () => `TEST-${crypto.randomUUID().slice(0, 8)}`;

    const mockCacheWithRows = (rows: object[]) => {
        vi.spyOn(ImportCacheService, "get").mockResolvedValueOnce({
            rows,
            total: rows.length,
            valid: rows.length,
            invalid: 0,
            createdAt: Date.now(),
        });
        vi.spyOn(ImportCacheService, "extendTTL").mockResolvedValueOnce(
            undefined,
        );
        vi.spyOn(ImportCacheService, "remove").mockResolvedValueOnce(undefined);
        vi.spyOn(redisClient, "del").mockResolvedValueOnce(1);
    };

    const makeRow = (overrides: object = {}) => ({
        barcode: barcode(),
        name: "Test Material",
        category: "Test Category",
        unit: "KG",
        min_buy: 10,
        min_stock: 5,
        lead_time: 7,
        supplier: null,
        price: 50000,
        errors: [],
        ...overrides,
    });

    test("creates category, unit and inserts raw material (no supplier)", async () => {
        const bc = barcode();
        const cat = `Cat-${bc}`;
        const u = `Unit-${bc}`;
        mockCacheWithRows([
            makeRow({ barcode: bc, category: cat, unit: u, supplier: null }),
        ]);

        const result = await processRMImportJob(makeJob("update"));

        expect(result.created).toBe(1);
        expect(result.updated).toBe(0);

        const rm = await prisma.rawMaterial.findUnique({
            where: { barcode: bc },
        });
        const unit = await prisma.unit.findFirst({ where: { name: u } });
        const c = await prisma.rawMatCategories.findFirst({
            where: { name: cat },
        });
        expect(rm).not.toBeNull();
        expect(unit).not.toBeNull();
        expect(c).not.toBeNull();
    });

    test("links existing supplier by code and sets is_preferred", async () => {
        const bc = barcode();
        const supCode = `S${bc.slice(-5).toUpperCase()}`;
        const sup = await prisma.supplier.create({
            data: {
                code: supCode,
                name: `Sup-${bc}`,
                slug: `sup-${bc}`,
                addresses: "",
            },
        });

        mockCacheWithRows([makeRow({ barcode: bc, supplier: supCode })]);
        const result = await processRMImportJob(makeJob("update"));

        expect(result.created).toBe(1);
        const sm = await prisma.supplierMaterial.findFirst({
            where: { supplier_id: sup.id },
        });
        expect(sm).not.toBeNull();
        expect(sm!.is_preferred).toBe(true);
    });

    test("soft-deleted supplier code → warning, no supplier_material created", async () => {
        const bc = barcode();
        const supCode = `D${bc.slice(-5).toUpperCase()}`;
        await prisma.supplier.create({
            data: {
                code: supCode,
                name: `SoftDel-${bc}`,
                slug: `softdel-${bc.toLowerCase()}`,
                deleted_at: new Date(),
                addresses: "",
            },
        });

        mockCacheWithRows([makeRow({ barcode: bc, supplier: supCode })]);
        const result = await processRMImportJob(makeJob("update"));

        expect(result.warnings.some((w) => w.includes(supCode))).toBe(true);
        const sm = await prisma.supplierMaterial.findFirst({
            where: { raw_material: { barcode: bc } },
        });
        expect(sm).toBeNull();
        const stillDeleted = await prisma.supplier.findFirst({
            where: { code: supCode },
        });
        expect(stillDeleted?.deleted_at).not.toBeNull();
    });

    test("mode=update: updates existing raw material", async () => {
        const bc = barcode();
        mockCacheWithRows([makeRow({ barcode: bc, name: "Original Name" })]);
        await processRMImportJob(makeJob("update"));

        vi.restoreAllMocks();

        mockCacheWithRows([makeRow({ barcode: bc, name: "Updated Name" })]);
        const result = await processRMImportJob(makeJob("update"));

        expect(result.updated).toBe(1);
        expect(result.created).toBe(0);
        const rm = await prisma.rawMaterial.findUnique({
            where: { barcode: bc },
        });
        expect(rm?.name).toBe("Updated Name");
    });

    test("mode=skip: skips existing raw material", async () => {
        const bc = barcode();
        mockCacheWithRows([makeRow({ barcode: bc, name: "Original" })]);
        await processRMImportJob(makeJob("update"));

        vi.restoreAllMocks();

        mockCacheWithRows([
            makeRow({ barcode: bc, name: "Should Not Update" }),
        ]);
        const result = await processRMImportJob(makeJob("skip"));

        expect(result.skipped).toBe(1);
        expect(result.created).toBe(0);
        const rm = await prisma.rawMaterial.findUnique({
            where: { barcode: bc },
        });
        expect(rm?.name).toBe("Original");
    });

    test("deduplicates barcode: last occurrence wins", async () => {
        const bc = barcode();
        mockCacheWithRows([
            makeRow({ barcode: bc, name: "First" }),
            makeRow({ barcode: bc, name: "Second" }),
        ]);
        await processRMImportJob(makeJob("update"));

        const rm = await prisma.rawMaterial.findUnique({
            where: { barcode: bc },
        });
        expect(rm?.name).toBe("Second");
    });

    test("restores soft-deleted raw material (mode=update)", async () => {
        const bc = barcode();
        await prisma.rawMaterial.create({
            data: {
                barcode: bc,
                slug: `test-${bc}`,
                name: "Deleted RM",
                deleted_at: new Date(),
            },
        });

        mockCacheWithRows([makeRow({ barcode: bc, supplier: null })]);
        const result = await processRMImportJob(makeJob("update"));

        expect(result.restored).toBe(1);
        const rm = await prisma.rawMaterial.findUnique({
            where: { barcode: bc },
        });
        expect(rm?.deleted_at).toBeNull();
    });

    test("is_preferred reset: imported supplier code becomes preferred", async () => {
        const bc = barcode();
        const rm = await prisma.rawMaterial.create({
            data: { barcode: bc, slug: `pref-${bc}`, name: "Pref Test" },
        });
        const sup1 = await prisma.supplier.create({
            data: {
                code: `O${bc.slice(-5).toUpperCase()}`,
                name: `OtherSup-${bc}`,
                slug: `othersup-${bc}`,
                addresses: "",
            },
        });
        await prisma.supplierMaterial.create({
            data: {
                supplier_id: sup1.id,
                raw_material_id: rm.id,
                unit_price: 1000,
                is_preferred: true,
            },
        });

        const sup2Code = `I${bc.slice(-5).toUpperCase()}`;
        await prisma.supplier.create({
            data: {
                code: sup2Code,
                name: `ImportSup-${bc}`,
                slug: `importsup-${bc}`,
                addresses: "",
            },
        });

        mockCacheWithRows([makeRow({ barcode: bc, supplier: sup2Code })]);
        await processRMImportJob(makeJob("update"));

        const old = await prisma.supplierMaterial.findFirst({
            where: { supplier_id: sup1.id, raw_material_id: rm.id },
        });
        expect(old?.is_preferred).toBe(false);

        const sup2 = await prisma.supplier.findFirst({
            where: { code: sup2Code },
        });
        const newSm = await prisma.supplierMaterial.findFirst({
            where: { supplier_id: sup2!.id, raw_material_id: rm.id },
        });
        expect(newSm?.is_preferred).toBe(true);
    });

    test("idempotent: import twice produces updated count on second run", async () => {
        const bc = barcode();
        mockCacheWithRows([makeRow({ barcode: bc })]);
        const r1 = await processRMImportJob(makeJob("update"));
        expect(r1.created).toBe(1);

        vi.restoreAllMocks();
        mockCacheWithRows([makeRow({ barcode: bc })]);
        const r2 = await processRMImportJob(makeJob("update"));
        expect(r2.updated).toBe(1);
        expect(r2.created).toBe(0);
    });
});
```

- [ ] **Step 2: Run test to verify new tests fail**

```bash
bun test src/test/inventory/rm/import/import.worker.test.ts
```

Expected: "links existing supplier by code" and "soft-deleted supplier code" tests FAIL (worker still uses old name-based flow).

- [ ] **Step 3: Rewrite `rm-import.worker.ts`**

Replace the entire file:

```ts
import { Worker, type Job } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import { prisma } from "../../../../../../config/prisma.js";
import { redisClient } from "../../../../../../config/redis.js";
import { logger } from "../../../../../../lib/logger.js";
import { ImportCacheService } from "../../../../../../lib/utils/import.cache.js";
import {
    getOrCreateRMCategory,
    getOrCreateUnit,
} from "../../../../../../lib/get-or-create.js";
import {
    bulkUpsertRawMaterials,
    bulkUpsertSupplierMaterials,
    chunkArray,
} from "../bulk/bulk.upsert.js";
import {
    RMImportJobPayloadSchema,
    type RMImportJobPayload,
    type RMImportJobResult,
    type RMImportPreviewRow,
} from "../import.schema.js";

const PREFIX = "rm:import";

export async function processRMImportJob(
    job: Job<RMImportJobPayload>,
): Promise<RMImportJobResult> {
    const { import_id, mode } = RMImportJobPayloadSchema.parse(job.data);

    await job.updateProgress(5);

    const cache = await ImportCacheService.get<{
        rows: RMImportPreviewRow[];
        total: number;
        valid: number;
        invalid: number;
    }>(PREFIX, import_id);

    if (!cache)
        throw new Error(
            "Cache tidak ditemukan — session import mungkin sudah kadaluarsa",
        );
    await ImportCacheService.extendTTL(PREFIX, import_id, 1800);

    await job.updateProgress(10);

    const validRows = cache.rows.filter((r) => r.errors.length === 0);
    if (validRows.length === 0)
        throw new Error("Tidak ada baris valid dalam cache");

    // Deduplicate by barcode (last occurrence wins)
    const rowMap = new Map<string, RMImportPreviewRow>();
    for (const r of validRows) rowMap.set(r.barcode, r);
    const rowsToProcess = Array.from(rowMap.values());

    // Collect unique master data keys
    const categoryNames = new Set<string>();
    const unitNames = new Set<string>();
    const supplierCodes = new Set<string>();

    for (const r of rowsToProcess) {
        categoryNames.add(r.category);
        unitNames.add(r.unit);
        if (r.supplier) supplierCodes.add(r.supplier);
    }

    await job.updateProgress(20);

    // Resolve category and unit IDs via transaction (getOrCreate writes)
    const categoryMap: Record<string, number> = {};
    const unitMap: Record<string, number> = {};
    const supplierMap: Record<string, number> = {};
    const warnings: string[] = [];

    await prisma.$transaction(
        async (tx) => {
            for (const name of categoryNames) {
                const { id } = await getOrCreateRMCategory(tx, name);
                categoryMap[name] = id;
            }
            for (const name of unitNames) {
                const { id } = await getOrCreateUnit(tx, name);
                unitMap[name] = id;
            }
        },
        { maxWait: 60000, timeout: 120000 },
    );

    // Resolve supplier IDs by code — lookup only, never create
    if (supplierCodes.size > 0) {
        const found = await prisma.supplier.findMany({
            where: { code: { in: [...supplierCodes] }, deleted_at: null },
            select: { id: true, code: true },
        });
        for (const s of found) supplierMap[s.code] = s.id;

        for (const code of supplierCodes) {
            if (!supplierMap[code]) {
                warnings.push(
                    `Supplier code "${code}" tidak ditemukan, diabaikan`,
                );
            }
        }
    }

    await job.updateProgress(35);

    // Chunk and upsert
    const counters = { created: 0, updated: 0, skipped: 0, restored: 0 };
    const chunks = chunkArray(rowsToProcess, 500);

    for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i]!;
        const { upserted, skipped, restored, chunkWarnings } =
            await bulkUpsertRawMaterials(
                prisma,
                chunk,
                mode,
                categoryMap,
                unitMap,
            );

        await bulkUpsertSupplierMaterials(prisma, upserted, chunk, supplierMap);

        counters.created += upserted.filter((r) => r.op === "insert").length;
        counters.updated += upserted.filter((r) => r.op === "update").length;
        counters.skipped += skipped;
        counters.restored += restored;
        warnings.push(...chunkWarnings);

        await job.updateProgress(
            35 + Math.floor(((i + 1) / chunks.length) * 55),
        );
    }

    // Cleanup
    await ImportCacheService.remove(PREFIX, import_id);
    await redisClient.del(`${PREFIX}:lock:${import_id}`);

    return {
        import_id,
        total: cache.total,
        ...counters,
        warnings: warnings.slice(0, 100),
    };
}

export const createRMImportWorker = () => {
    const worker = new Worker<RMImportJobPayload, RMImportJobResult>(
        QUEUES.RM_IMPORT,
        async (job) => processRMImportJob(job),
        {
            connection: bullConnection,
            concurrency: 1,
            lockDuration: 60_000,
        },
    );

    worker.on("error", (err) => {
        logger.error(`Worker error on queue '${QUEUES.RM_IMPORT}'`, {
            error: err.message,
        });
    });

    return worker;
};
```

- [ ] **Step 4: Run test to verify all pass**

```bash
bun test src/test/inventory/rm/import/import.worker.test.ts
```

Expected: all tests PASS.

- [ ] **Step 5: Run full import test suite**

```bash
bun test src/test/inventory/rm/import/
```

Expected: all tests PASS.

- [ ] **Step 6: Commit**

```bash
rtk git add src/modules/application/inventory/rm/import/queue/rm-import.worker.ts
rtk git add src/test/inventory/rm/import/import.worker.test.ts
rtk git commit -m "feat(rm-import): resolve supplier by code via findMany, remove getOrCreateSupplier usage"
```

---

### Task 4: Remove orphaned getOrCreateSupplier from lib

**Files:**

- Modify: `src/lib/get-or-create.ts`

**Interfaces:**

- This task removes a function. No new interfaces.
- Verify: `getOrCreateSupplier` is not imported anywhere after removal.

---

- [ ] **Step 1: Verify no remaining usages**

```bash
grep -r "getOrCreateSupplier" src/ --include="*.ts"
```

Expected output: only `src/lib/get-or-create.ts` (the definition). If any other file appears, stop and investigate before continuing.

- [ ] **Step 2: Remove `getOrCreateSupplier` from `get-or-create.ts`**

The file currently has 5 exports. Remove the last one (`getOrCreateSupplier`) and trim the `@prisma/client` import.

Replace the entire file:

```ts
import type { Prisma } from "@prisma/client";
import { normalizeSlug } from "./utils/normalize-slug.js";

export const getOrCreateSize = async (
    tx: Prisma.TransactionClient,
    size: number,
): Promise<{ id: number }> =>
    tx.finishGoodSize.upsert({ where: { size }, create: { size }, update: {} });

export const getOrCreateCategory = async (
    tx: Prisma.TransactionClient,
    name: string,
): Promise<{ id: number }> => {
    const slug = normalizeSlug(name);
    return tx.finishGoodCategory.upsert({
        where: { slug },
        create: { slug, name },
        update: {},
    });
};

export const getOrCreateUnit = async (
    tx: Prisma.TransactionClient,
    name: string,
): Promise<{ id: number }> => {
    const slug = normalizeSlug(name);
    return tx.unit.upsert({
        where: { slug },
        create: { slug, name },
        update: {},
    });
};

export const getOrCreateRMCategory = async (
    tx: Prisma.TransactionClient,
    name: string,
): Promise<{ id: number }> => {
    const slug = normalizeSlug(name);
    return tx.rawMatCategories.upsert({
        where: { slug },
        create: { slug, name },
        update: {},
    });
};
```

- [ ] **Step 3: Run full test suite**

```bash
bun test src/test/inventory/rm/
```

Expected: all tests PASS.

- [ ] **Step 4: Run broader test suite to confirm no regressions**

```bash
bun test
```

Expected: all tests PASS.

- [ ] **Step 5: Commit**

```bash
rtk git add src/lib/get-or-create.ts
rtk git commit -m "refactor(lib): remove orphaned getOrCreateSupplier — fixes B1 violation (lib importing modules)"
```
