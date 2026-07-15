# Inventory RM Import — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the CSV bulk-import flow for Raw Materials — preview → review → execute (async worker via BullMQ) → poll status — so buyers can mass-upload raw material catalogue from a spreadsheet.

**Architecture:** 4-endpoint REST module (`/api/app/inventory/rm/import`) with an async BullMQ worker. Preview parses CSV and caches rows in Redis (TTL 300s). Execute acquires a Redis NX lock and enqueues a job whose `jobId = import_id`. The worker resolves master data (category, unit, supplier) inside a Prisma `$transaction`, then bulk-upserts raw materials and supplier materials in 500-row chunks using `Prisma.sql` + `Prisma.join`.

**Tech Stack:** Bun, Hono, Prisma (PostgreSQL), BullMQ, Redis, csv-parse, Zod, `bun:test`

## Global Constraints

- Mount `importRoute` in `rm.route.ts` **before** `/:slug` — Hono route order matters
- `jobId = import_id` (stable BullMQ lookup without FE state)
- `warnings[]` capped at 100 entries to prevent OOM on large imports
- Worker validates job payload with Zod at entry — do not trust queue data blindly
- `afterAll` in worker tests: `rmImportQueue.close()` + flush Redis test keys — prevents test hang
- `getOrCreateSupplier` is added to `src/lib/get-or-create.ts` for consistency with existing get-or-create pattern
- CSV only — use `ParseCSV` from `src/lib/csv.ts`; no XLSX check needed
- `CURRENCY` invalid value (not IDR/USD/CNY/EUR) → row goes to `errors[]` (invalid), not defaulted to IDR
- All handlers: `sendSuccess(c, data, status)` — never `c.json()`
- No `any` anywhere — `$queryRaw` results must have explicit row types; `tx: Prisma.TransactionClient`
- `bun test` to run; `bun run tsc --noEmit` must stay clean after every commit

---

## File Structure

**New files:**

```
src/modules/application/inventory/rm/import/
  import.schema.ts          — CSV headers, Zod row schema, all DTO types, job types
  import.service.ts         — preview / getPreview / execute / getStatus
  import.controller.ts      — Hono handlers calling service
  import.route.ts           — 4 routes with requirePerm
  bulk/
    bulk.upsert.ts          — chunkArray, BulkUpsertRMResult, bulkUpsertRawMaterials, bulkUpsertSupplierMaterials
  queue/
    rm-import.queue.ts      — Queue instance + enqueueRMImport helper
    rm-import.worker.ts     — processRMImportJob + createRMImportWorker

src/test/inventory/rm/import/
  import.service.test.ts    — unit tests (vi.spyOn mocks for Redis + cache)
  import.worker.test.ts     — integration tests (real DB, mocked cache)
  import.route.test.ts      — route auth/perm tests (spyOn service)
```

**Modified files:**

```
src/config/queue.ts                          — add RM_IMPORT queue name
src/lib/get-or-create.ts                     — add getOrCreateSupplier
src/modules/application/inventory/rm/rm.route.ts  — mount importRoute before /:slug
src/worker.ts                                — register createRMImportWorker
```

---

## Task 1: Schema + Infra

**Files:**

- Modify: `src/config/queue.ts`
- Modify: `src/lib/get-or-create.ts`
- Create: `src/modules/application/inventory/rm/import/import.schema.ts`

**Interfaces:**

- Produces:
    - `QUEUES.RM_IMPORT` — queue name string consumed by Task 2 and Task 6
    - `getOrCreateSupplier(tx, { name, source, country, currency })` → `Promise<{ id: number; restored: boolean }>` — consumed by Task 3
    - `RM_IMPORT_HEADERS` — header map consumed by Task 3, 4
    - `RMImportRowSchema` — Zod schema consumed by Task 4
    - `RequestExecuteRMImportSchema`, `ParamRMImportSchema` — Zod schemas consumed by Task 5
    - `RMImportPreviewRow`, `ResponseRMImportDTO`, `ResponseRMImportPreviewDTO`, `ResponseEnqueueRMImportDTO`, `ResponseRMImportStatusDTO`, `RMImportJobResult`, `ImportMode`, `ImportJobState` — types consumed by Tasks 3, 4, 5

- [ ] **Step 1: Add RM_IMPORT to queue config**

Edit `src/config/queue.ts`, add one entry to `QUEUES`:

```ts
export const QUEUES = {
    EXAMPLE: `${prefix}example`,
    FX_RATE: `${prefix}fx-rate-refresh`,
    ACTIVITY_LOG: `${prefix}activity-log-cleanup`,
    FG_SHEET_SYNC: `${prefix}fg-sheet-sync`,
    FG_IMPORT: `${prefix}fg-import`,
    RM_IMPORT: `${prefix}rm-import`,
} as const;
```

- [ ] **Step 2: Add getOrCreateSupplier to lib/get-or-create.ts**

Append at the end of `src/lib/get-or-create.ts`:

```ts
import type { Prisma, SupplierSource, SupplierCurrency } from "@prisma/client";

export const getOrCreateSupplier = async (
    tx: Prisma.TransactionClient,
    opts: {
        name: string;
        source: SupplierSource;
        country: string;
        currency: SupplierCurrency;
    },
): Promise<{ id: number; restored: boolean }> => {
    const slug = normalizeSlug(opts.name);
    const existing = await tx.supplier.findUnique({
        where: { slug },
        select: { id: true, deleted_at: true },
    });
    if (existing) {
        if (existing.deleted_at !== null) {
            await tx.supplier.update({
                where: { slug },
                data: { deleted_at: null },
            });
            return { id: existing.id, restored: true };
        }
        return { id: existing.id, restored: false };
    }
    const created = await tx.supplier.create({
        data: {
            slug,
            name: opts.name,
            source: opts.source,
            country: opts.country,
            currency: opts.currency,
            addresses: "",
        },
        select: { id: true },
    });
    return { id: created.id, restored: false };
};
```

Note: `normalizeSlug` is already imported at the top of `get-or-create.ts`. Add `SupplierSource`, `SupplierCurrency` to the existing `@prisma/client` import at the top of the file:

```ts
import type { Prisma, SupplierSource, SupplierCurrency } from "@prisma/client";
```

(The original file only imports `Prisma`; extend that same import.)

- [ ] **Step 3: Create import.schema.ts**

Create `src/modules/application/inventory/rm/import/import.schema.ts`:

```ts
import { z } from "zod";
import type { SupplierSource, SupplierCurrency } from "@prisma/client";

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
    source: "LOCAL/IMPORT",
    country: "COUNTRY",
    currency: "CURRENCY",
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
        z.string().max(100).optional(),
    ),
    [RM_IMPORT_HEADERS.source]: z.preprocess(
        sanitizeString,
        z.enum(["LOCAL", "IMPORT"]).optional().default("LOCAL"),
    ),
    [RM_IMPORT_HEADERS.country]: z.preprocess(
        sanitizeString,
        z.string().max(100).optional(),
    ),
    [RM_IMPORT_HEADERS.currency]: z.preprocess(
        sanitizeString,
        z.enum(["IDR", "USD", "CNY", "EUR"]),
    ),
    [RM_IMPORT_HEADERS.price]: z.preprocess(
        sanitizeNumber,
        z.coerce.number().min(0).default(0),
    ),
});

// ── Execute body ──────────────────────────────────────────────────────────────
export const RequestExecuteRMImportSchema = z.object({
    import_id: z.string().guid("Import ID tidak valid"),
    mode: z.enum(["skip", "update"]).default("update"),
});
export type RequestExecuteRMImportDTO = z.infer<
    typeof RequestExecuteRMImportSchema
>;

// ── Param ─────────────────────────────────────────────────────────────────────
export const ParamRMImportSchema = z.object({
    import_id: z.string().min(1, "Import ID wajib dilampirkan"),
});
export type ParamRMImportDTO = z.infer<typeof ParamRMImportSchema>;

// ── Worker job payload ────────────────────────────────────────────────────────
export const RMImportJobPayloadSchema = z.object({
    import_id: z.string().guid(),
    mode: z.enum(["skip", "update"]),
});
export type RMImportJobPayload = z.infer<typeof RMImportJobPayloadSchema>;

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
    source: SupplierSource;
    country: string;
    currency: SupplierCurrency;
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

- [ ] **Step 4: Type-check**

```bash
cd /home/mandalikait/Documents/api && bun run tsc --noEmit
```

Expected: exit 0, no new errors.

- [ ] **Step 5: Commit**

```bash
git add src/config/queue.ts src/lib/get-or-create.ts \
    src/modules/application/inventory/rm/import/import.schema.ts
git commit -m "feat(rm-import): add queue config, getOrCreateSupplier, import schema"
```

---

## Task 2: Queue

**Files:**

- Create: `src/modules/application/inventory/rm/import/queue/rm-import.queue.ts`

**Interfaces:**

- Consumes: `QUEUES.RM_IMPORT` from `src/config/queue.ts`, `RMImportJobPayload`, `ImportMode` from `import.schema.ts`
- Produces: `rmImportQueue` (BullMQ Queue), `enqueueRMImport(import_id, mode)` — consumed by Task 4 (service)

- [ ] **Step 1: Create rm-import.queue.ts**

Create `src/modules/application/inventory/rm/import/queue/rm-import.queue.ts`:

```ts
import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import type { RMImportJobPayload, ImportMode } from "../import.schema.js";

export const rmImportQueue = new Queue<RMImportJobPayload>(QUEUES.RM_IMPORT, {
    connection: bullConnection,
});

export const enqueueRMImport = async (
    importId: string,
    mode: ImportMode,
): Promise<void> => {
    await rmImportQueue.add(
        "rm-import",
        { import_id: importId, mode },
        {
            jobId: importId,
            attempts: 3,
            backoff: { type: "exponential", delay: 5000 },
            removeOnComplete: { age: 3600, count: 100 },
            removeOnFail: false,
        },
    );
};
```

- [ ] **Step 2: Type-check**

```bash
cd /home/mandalikait/Documents/api && bun run tsc --noEmit
```

Expected: exit 0.

- [ ] **Step 3: Commit**

```bash
git add src/modules/application/inventory/rm/import/queue/rm-import.queue.ts
git commit -m "feat(rm-import): add BullMQ queue and enqueueRMImport helper"
```

---

## Task 3: Bulk Upsert + Worker (TDD)

**Files:**

- Create: `src/modules/application/inventory/rm/import/bulk/bulk.upsert.ts`
- Create: `src/modules/application/inventory/rm/import/queue/rm-import.worker.ts`
- Create: `src/test/inventory/rm/import/import.worker.test.ts`

**Interfaces:**

- Consumes:
    - `getOrCreateRMCategory`, `getOrCreateUnit`, `getOrCreateSupplier` from `src/lib/get-or-create.ts`
    - `ImportCacheService` from `src/lib/utils/import.cache.ts`
    - `QUEUES.RM_IMPORT`, `bullConnection` from `src/config/queue.ts`
    - `RMImportPreviewRow`, `RMImportJobPayload`, `RMImportJobPayloadSchema`, `RMImportJobResult`, `ImportMode` from `import.schema.ts`
    - `RM_IMPORT_HEADERS` from `import.schema.ts`
    - `rmImportQueue` from `rm-import.queue.ts` (for worker test cleanup)
    - `redisClient` from `src/config/redis.ts` (for lock DEL)
- Produces:
    - `chunkArray<T>(arr, size)` — consumed by worker
    - `BulkUpsertRMResult` type — consumed by worker
    - `bulkUpsertRawMaterials(prisma, chunk, mode, categoryMap, unitMap)` → `Promise<BulkUpsertRMResult>`
    - `bulkUpsertSupplierMaterials(prisma, upserted, chunk, supplierMap)` → `Promise<void>`
    - `processRMImportJob(job)` → `Promise<RMImportJobResult>` — consumed by worker test
    - `createRMImportWorker()` — consumed by Task 6

- [ ] **Step 1: Write failing worker tests**

Create `src/test/inventory/rm/import/import.worker.test.ts`:

```ts
import { describe, expect, test, beforeEach, afterAll, vi } from "bun:test";
import { processRMImportJob } from "../../../../modules/application/inventory/rm/import/queue/rm-import.worker.js";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";
import { rmImportQueue } from "../../../../modules/application/inventory/rm/import/queue/rm-import.queue.js";
import { redisClient } from "../../../../config/redis.js";
import prisma from "../../../../config/prisma.js";

const IMPORT_ID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

const makeJob = (mode: "skip" | "update" = "update") =>
    ({
        data: { import_id: IMPORT_ID, mode },
        updateProgress: vi.fn(),
    }) as any;

afterAll(async () => {
    await rmImportQueue.close();
    // Clean up any test Redis keys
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
        supplier: "PT Test Supplier",
        source: "LOCAL" as const,
        country: "Indonesia",
        currency: "IDR" as const,
        price: 50000,
        errors: [],
        ...overrides,
    });

    test("creates category, unit, supplier and inserts raw material", async () => {
        const bc = barcode();
        mockCacheWithRows([
            makeRow({
                barcode: bc,
                category: `Cat-${bc}`,
                unit: `Unit-${bc}`,
                supplier: `Sup-${bc}`,
            }),
        ]);

        const result = await processRMImportJob(makeJob("update"));

        expect(result.created).toBe(1);
        expect(result.updated).toBe(0);

        const rm = await prisma.rawMaterial.findUnique({
            where: { barcode: bc },
        });
        expect(rm).not.toBeNull();

        const unit = await prisma.unit.findFirst({
            where: { name: `Unit-${bc}` },
        });
        expect(unit).not.toBeNull();

        const cat = await prisma.rawMatCategories.findFirst({
            where: { name: `Cat-${bc}` },
        });
        expect(cat).not.toBeNull();

        const sup = await prisma.supplier.findFirst({
            where: { name: `Sup-${bc}` },
        });
        expect(sup).not.toBeNull();
    });

    test("mode=update: updates existing raw material", async () => {
        const bc = barcode();
        // Insert first
        mockCacheWithRows([makeRow({ barcode: bc, name: "Original Name" })]);
        await processRMImportJob(makeJob("update"));

        vi.restoreAllMocks();

        // Update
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
        // Insert first
        mockCacheWithRows([makeRow({ barcode: bc, name: "Original" })]);
        await processRMImportJob(makeJob("update"));

        vi.restoreAllMocks();

        // Skip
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
        // Create then soft-delete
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

    test("restores soft-deleted supplier and adds to warnings", async () => {
        const bc = barcode();
        const supName = `SoftDelSup-${bc}`;
        const slug = supName
            .toLowerCase()
            .replace(/[^a-z0-9\s-]/g, "")
            .replace(/\s+/g, "-");
        await prisma.supplier.create({
            data: {
                name: supName,
                slug,
                deleted_at: new Date(),
                addresses: "",
            },
        });

        mockCacheWithRows([makeRow({ barcode: bc, supplier: supName })]);
        const result = await processRMImportJob(makeJob("update"));

        expect(result.warnings.some((w) => w.includes(supName))).toBe(true);
        const sup = await prisma.supplier.findFirst({
            where: { name: supName },
        });
        expect(sup?.deleted_at).toBeNull();
    });

    test("is_preferred reset: import supplier becomes preferred", async () => {
        const bc = barcode();
        // Create RM + supplier material without preferred
        const rm = await prisma.rawMaterial.create({
            data: { barcode: bc, slug: `pref-${bc}`, name: "Pref Test" },
        });
        const sup = await prisma.supplier.create({
            data: {
                name: `OtherSup-${bc}`,
                slug: `othersup-${bc}`,
                addresses: "",
            },
        });
        await prisma.supplierMaterial.create({
            data: {
                supplier_id: sup.id,
                raw_material_id: rm.id,
                unit_price: 1000,
                is_preferred: true,
            },
        });

        const importSupName = `ImportSup-${bc}`;
        mockCacheWithRows([makeRow({ barcode: bc, supplier: importSupName })]);
        await processRMImportJob(makeJob("update"));

        // Old supplier should no longer be preferred
        const old = await prisma.supplierMaterial.findFirst({
            where: { supplier_id: sup.id, raw_material_id: rm.id },
        });
        expect(old?.is_preferred).toBe(false);

        // New import supplier should be preferred
        const importSup = await prisma.supplier.findFirst({
            where: { name: importSupName },
        });
        const newSm = await prisma.supplierMaterial.findFirst({
            where: { supplier_id: importSup!.id, raw_material_id: rm.id },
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

- [ ] **Step 2: Run tests — verify they fail**

```bash
cd /home/mandalikait/Documents/api && bun test src/test/inventory/rm/import/import.worker.test.ts
```

Expected: **FAIL** — `Cannot find module '...rm-import.worker.js'`

- [ ] **Step 3: Create bulk/bulk.upsert.ts**

Create `src/modules/application/inventory/rm/import/bulk/bulk.upsert.ts`:

```ts
import { Prisma, type PrismaClient } from "@prisma/client";
import { normalizeSlug } from "../../../../../../lib/utils/normalize-slug.js";
import {
    RM_IMPORT_HEADERS,
    type ImportMode,
    type RMImportPreviewRow,
} from "../import.schema.js";

export function chunkArray<T>(arr: T[], size: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < arr.length; i += size) {
        chunks.push(arr.slice(i, i + size));
    }
    return chunks;
}

type UpsertedRM = { id: string; barcode: string; op: "insert" | "update" };

export type BulkUpsertRMResult = {
    upserted: UpsertedRM[];
    skipped: number;
    restored: number;
    chunkWarnings: string[];
};

export async function bulkUpsertRawMaterials(
    db: PrismaClient | Prisma.TransactionClient,
    chunk: RMImportPreviewRow[],
    mode: ImportMode,
    categoryMap: Record<string, string>,
    unitMap: Record<string, string>,
): Promise<BulkUpsertRMResult> {
    if (chunk.length === 0)
        return { upserted: [], skipped: 0, restored: 0, chunkWarnings: [] };

    const now = new Date();

    if (mode === "update") {
        // Pre-fetch which barcodes are currently soft-deleted
        const barcodes = chunk.map((r) => r.barcode);
        const softDeleted = await db.$queryRaw<Array<{ barcode: string }>>`
            SELECT barcode FROM raw_materials
            WHERE barcode IN (${Prisma.join(barcodes)}) AND deleted_at IS NOT NULL
        `;
        const softDeletedSet = new Set(softDeleted.map((r) => r.barcode));

        const values = chunk.map(
            (r) =>
                Prisma.sql`(
                ${crypto.randomUUID()},
                ${r.barcode},
                ${normalizeSlug(r.name)},
                ${r.name},
                ${r.min_stock},
                ${unitMap[r.unit] ?? null},
                ${categoryMap[r.category] ?? null},
                ${now},
                ${now}
            )`,
        );

        const rawResult = await db.$queryRaw<
            Array<{ id: string; barcode: string; is_insert: boolean }>
        >`
            INSERT INTO raw_materials
                (id, barcode, slug, name, min_stock, unit_id, raw_mat_categories_id, created_at, updated_at)
            VALUES ${Prisma.join(values)}
            ON CONFLICT (barcode) DO UPDATE SET
                name                  = EXCLUDED.name,
                min_stock             = EXCLUDED.min_stock,
                unit_id               = EXCLUDED.unit_id,
                raw_mat_categories_id = EXCLUDED.raw_mat_categories_id,
                updated_at            = NOW(),
                deleted_at            = NULL
            RETURNING id, barcode, (xmax = 0) AS is_insert
        `;

        const chunkWarnings: string[] = [];
        let restored = 0;
        const upserted: UpsertedRM[] = rawResult.map((row) => {
            if (!row.is_insert && softDeletedSet.has(row.barcode)) {
                restored++;
                chunkWarnings.push(
                    `Raw material "${row.barcode}" dipulihkan dari trash`,
                );
            }
            return {
                id: row.id,
                barcode: row.barcode,
                op: row.is_insert ? "insert" : "update",
            };
        });

        return { upserted, skipped: 0, restored, chunkWarnings };
    }

    // mode === "skip"
    const values = chunk.map(
        (r) =>
            Prisma.sql`(
            ${crypto.randomUUID()},
            ${r.barcode},
            ${normalizeSlug(r.name)},
            ${r.name},
            ${r.min_stock},
            ${unitMap[r.unit] ?? null},
            ${categoryMap[r.category] ?? null},
            ${now},
            ${now}
        )`,
    );

    const rawResult = await db.$queryRaw<
        Array<{ id: string; barcode: string }>
    >`
        INSERT INTO raw_materials
            (id, barcode, slug, name, min_stock, unit_id, raw_mat_categories_id, created_at, updated_at)
        VALUES ${Prisma.join(values)}
        ON CONFLICT (barcode) DO NOTHING
        RETURNING id, barcode
    `;

    const upserted: UpsertedRM[] = rawResult.map((row) => ({
        id: row.id,
        barcode: row.barcode,
        op: "insert",
    }));

    return {
        upserted,
        skipped: chunk.length - upserted.length,
        restored: 0,
        chunkWarnings: [],
    };
}

export async function bulkUpsertSupplierMaterials(
    db: PrismaClient | Prisma.TransactionClient,
    upserted: UpsertedRM[],
    chunk: RMImportPreviewRow[],
    supplierMap: Record<string, number>,
): Promise<void> {
    if (upserted.length === 0) return;

    const rowMap = new Map(chunk.map((r) => [r.barcode, r]));

    // Only process upserted rows that have a supplier
    const withSupplier = upserted.filter((u) => {
        const row = rowMap.get(u.barcode);
        return row?.supplier != null && supplierMap[row.supplier] != null;
    });

    if (withSupplier.length === 0) return;

    const rmIds = withSupplier.map((u) => u.id);

    // Reset is_preferred for all supplier materials of these RMs
    await db.$executeRaw`
        UPDATE supplier_materials
        SET is_preferred = FALSE
        WHERE raw_material_id IN (${Prisma.join(rmIds)})
    `;

    const now = new Date();
    const smValues = withSupplier.map((u) => {
        const row = rowMap.get(u.barcode)!;
        const supplierId = supplierMap[row.supplier!]!;
        return Prisma.sql`(
            ${supplierId},
            ${u.id},
            ${row.price},
            ${row.min_buy},
            ${row.lead_time},
            TRUE,
            ${now},
            ${now}
        )`;
    });

    await db.$executeRaw`
        INSERT INTO supplier_materials
            (supplier_id, raw_material_id, unit_price, min_buy, lead_time, is_preferred, created_at, updated_at)
        VALUES ${Prisma.join(smValues)}
        ON CONFLICT (supplier_id, raw_material_id) DO UPDATE SET
            unit_price   = EXCLUDED.unit_price,
            min_buy      = EXCLUDED.min_buy,
            lead_time    = EXCLUDED.lead_time,
            is_preferred = TRUE,
            updated_at   = NOW()
    `;
}
```

- [ ] **Step 4: Create rm-import.worker.ts**

Create `src/modules/application/inventory/rm/import/queue/rm-import.worker.ts`:

```ts
import { Worker, type Job } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import prisma from "../../../../../../config/prisma.js";
import { redisClient } from "../../../../../../config/redis.js";
import { logger } from "../../../../../../lib/logger.js";
import { ImportCacheService } from "../../../../../../lib/utils/import.cache.js";
import {
    getOrCreateRMCategory,
    getOrCreateUnit,
    getOrCreateSupplier,
} from "../../../../../../lib/get-or-create.js";
import {
    bulkUpsertRawMaterials,
    bulkUpsertSupplierMaterials,
    chunkArray,
} from "../bulk/bulk.upsert.js";
import {
    RMImportJobPayloadSchema,
    RM_IMPORT_HEADERS,
    type RMImportJobPayload,
    type RMImportJobResult,
    type RMImportPreviewRow,
} from "../import.schema.js";
import type { SupplierSource, SupplierCurrency } from "@prisma/client";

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

    // Collect unique master data
    const categoryNames = new Set<string>();
    const unitNames = new Set<string>();
    const supplierDataMap = new Map<
        string,
        { source: SupplierSource; country: string; currency: SupplierCurrency }
    >();

    for (const r of rowsToProcess) {
        categoryNames.add(r.category);
        unitNames.add(r.unit);
        if (r.supplier && !supplierDataMap.has(r.supplier)) {
            supplierDataMap.set(r.supplier, {
                source: r.source,
                country: r.country,
                currency: r.currency,
            });
        }
    }

    await job.updateProgress(20);

    // Resolve master data IDs in a single transaction
    const categoryMap: Record<string, string> = {};
    const unitMap: Record<string, string> = {};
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
            for (const [name, data] of supplierDataMap) {
                const { id, restored } = await getOrCreateSupplier(tx, {
                    name,
                    ...data,
                });
                if (restored)
                    warnings.push(`Supplier "${name}" dipulihkan dari trash`);
                supplierMap[name] = id;
            }
        },
        { maxWait: 60000, timeout: 120000 },
    );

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

**Note:** The `bulk.upsert.ts` functions accept `PrismaClient | Prisma.TransactionClient` (as shown in Task 3 Step 3), so passing `prisma` directly here works without a cast.

- [ ] **Step 5: Run worker tests — verify they pass**

```bash
cd /home/mandalikait/Documents/api && bun test src/test/inventory/rm/import/import.worker.test.ts
```

Expected: **PASS** — all tests green.

- [ ] **Step 6: Type-check**

```bash
cd /home/mandalikait/Documents/api && bun run tsc --noEmit
```

Expected: exit 0.

- [ ] **Step 7: Commit**

```bash
git add src/modules/application/inventory/rm/import/bulk/bulk.upsert.ts \
    src/modules/application/inventory/rm/import/queue/rm-import.worker.ts \
    src/test/inventory/rm/import/import.worker.test.ts
git commit -m "feat(rm-import): add bulk upsert, worker, and worker integration tests"
```

---

## Task 4: Service (TDD)

**Files:**

- Create: `src/modules/application/inventory/rm/import/import.service.ts`
- Create: `src/test/inventory/rm/import/import.service.test.ts`

**Interfaces:**

- Consumes:
    - `ParseCSV` from `src/lib/csv.ts`
    - `ImportCacheService` from `src/lib/utils/import.cache.ts`
    - `redisClient` from `src/config/redis.ts`
    - `enqueueRMImport`, `rmImportQueue` from `queue/rm-import.queue.ts`
    - `RMImportRowSchema`, `RM_IMPORT_HEADERS`, `RequestExecuteRMImportDTO`, all response types from `import.schema.ts`
    - `BadRequestError`, `NotFoundError`, `ConflictError` from `src/lib/errors.ts`
- Produces:
    - `preview(buffer: Buffer)` → `Promise<ResponseRMImportPreviewDTO>` — consumed by controller
    - `getPreview(importId: string)` → `Promise<ResponseRMImportPreviewDTO>` — consumed by controller
    - `execute(dto: RequestExecuteRMImportDTO)` → `Promise<ResponseEnqueueRMImportDTO>` — consumed by controller
    - `getStatus(importId: string)` → `Promise<ResponseRMImportStatusDTO>` — consumed by controller

- [ ] **Step 1: Write failing service tests**

Create `src/test/inventory/rm/import/import.service.test.ts`:

```ts
import { describe, expect, test, beforeEach, vi } from "bun:test";
import {
    preview,
    getPreview,
    execute,
    getStatus,
} from "../../../../modules/application/inventory/rm/import/import.service.js";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";
import { redisClient } from "../../../../config/redis.js";
import { rmImportQueue } from "../../../../modules/application/inventory/rm/import/queue/rm-import.queue.js";
import * as csv from "../../../../lib/csv.js";

const IMPORT_ID = "11111111-2222-3333-4444-555555555555";

const VALID_HEADERS = [
    "BARCODE",
    "MATERIAL NAME",
    "CATEGORY",
    "UOM",
    "MOQ",
    "MIN STOCK",
    "LEAD TIME",
    "SUPPLIER",
    "LOCAL/IMPORT",
    "COUNTRY",
    "CURRENCY",
    "PRICE",
];

describe("preview()", () => {
    beforeEach(() => vi.restoreAllMocks());

    test("throws 400 when file is empty (≤1 row)", async () => {
        vi.spyOn(csv, "ParseCSV").mockReturnValueOnce([VALID_HEADERS]);
        await expect(preview(Buffer.from(""))).rejects.toThrow(/kosong/i);
    });

    test("throws 400 when required header is missing", async () => {
        vi.spyOn(csv, "ParseCSV").mockReturnValueOnce([
            ["BARCODE", "MATERIAL NAME", "CATEGORY"], // missing UOM
            ["BC-001", "Mat 1", "Cat 1"],
        ]);
        await expect(preview(Buffer.from(""))).rejects.toThrow(/header wajib/i);
    });

    test("throws 400 when rows exceed MAX_ROWS (5000)", async () => {
        const dataRow = [
            "BC-1",
            "Name",
            "Cat",
            "KG",
            "10",
            "5",
            "7",
            "",
            "LOCAL",
            "",
            "IDR",
            "0",
        ];
        const rows = [VALID_HEADERS, ...Array(5001).fill(dataRow)];
        vi.spyOn(csv, "ParseCSV").mockReturnValueOnce(rows);
        await expect(preview(Buffer.from(""))).rejects.toThrow(/5000/);
    });

    test("invalid row (empty barcode) is counted as invalid and listed in errors[]", async () => {
        vi.spyOn(csv, "ParseCSV").mockReturnValueOnce([
            VALID_HEADERS,
            [
                "",
                "Mat 1",
                "Cat 1",
                "KG",
                "10",
                "5",
                "7",
                "",
                "LOCAL",
                "",
                "IDR",
                "0",
            ], // barcode empty
        ]);
        vi.spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

        const res = await preview(Buffer.from(""));
        expect(res.invalid).toBe(1);
        expect(res.valid).toBe(0);
        expect(res.rows[0]!.errors.length).toBeGreaterThan(0);
    });

    test("valid row: cache saved, returns correct counts", async () => {
        vi.spyOn(csv, "ParseCSV").mockReturnValueOnce([
            VALID_HEADERS,
            [
                "BC-001",
                "Material A",
                "Cat A",
                "KG",
                "10",
                "5",
                "7",
                "Sup A",
                "LOCAL",
                "ID",
                "IDR",
                "50000",
            ],
        ]);
        vi.spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

        const res = await preview(Buffer.from(""));
        expect(res.total).toBe(1);
        expect(res.valid).toBe(1);
        expect(res.invalid).toBe(0);
        expect(res.import_id).toBeString();
    });

    test("invalid currency value puts row in errors[]", async () => {
        vi.spyOn(csv, "ParseCSV").mockReturnValueOnce([
            VALID_HEADERS,
            [
                "BC-002",
                "Mat B",
                "Cat B",
                "KG",
                "10",
                "5",
                "7",
                "",
                "LOCAL",
                "",
                "BAHT",
                "0",
            ], // BAHT not in enum
        ]);
        vi.spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

        const res = await preview(Buffer.from(""));
        expect(res.invalid).toBe(1);
        expect(res.rows[0]!.errors.length).toBeGreaterThan(0);
    });
});

describe("getPreview()", () => {
    beforeEach(() => vi.restoreAllMocks());

    test("returns cached data when present", async () => {
        const mockData = {
            import_id: IMPORT_ID,
            total: 2,
            valid: 2,
            invalid: 0,
            rows: [],
            createdAt: Date.now(),
        };
        vi.spyOn(ImportCacheService, "get").mockResolvedValueOnce(mockData);
        const res = await getPreview(IMPORT_ID);
        expect(res.import_id).toBe(IMPORT_ID);
    });

    test("throws 404 when cache is missing", async () => {
        vi.spyOn(ImportCacheService, "get").mockResolvedValueOnce(null);
        await expect(getPreview(IMPORT_ID)).rejects.toThrow(/tidak ditemukan/i);
    });
});

describe("execute()", () => {
    beforeEach(() => vi.restoreAllMocks());

    test("happy path: acquires lock, checks cache, enqueues, returns queued state", async () => {
        vi.spyOn(ImportCacheService, "get").mockResolvedValueOnce({ valid: 3 });
        vi.spyOn(redisClient, "set").mockResolvedValueOnce("OK");
        vi.spyOn(rmImportQueue, "add").mockResolvedValueOnce({} as any);

        const res = await execute({ import_id: IMPORT_ID, mode: "update" });
        expect(res.state).toBe("queued");
        expect(res.jobId).toBe(IMPORT_ID);
    });

    test("throws 400 when cache is missing", async () => {
        vi.spyOn(ImportCacheService, "get").mockResolvedValueOnce(null);
        await expect(
            execute({ import_id: IMPORT_ID, mode: "update" }),
        ).rejects.toThrow(/tidak ditemukan/i);
    });

    test("throws 400 when valid = 0", async () => {
        vi.spyOn(ImportCacheService, "get").mockResolvedValueOnce({ valid: 0 });
        await expect(
            execute({ import_id: IMPORT_ID, mode: "update" }),
        ).rejects.toThrow(/tidak ada baris valid/i);
    });

    test("throws 409 when lock is already held", async () => {
        vi.spyOn(ImportCacheService, "get").mockResolvedValueOnce({ valid: 5 });
        vi.spyOn(redisClient, "set").mockResolvedValueOnce(null); // lock fail
        await expect(
            execute({ import_id: IMPORT_ID, mode: "update" }),
        ).rejects.toThrow(/sedang diproses/i);
    });

    test("releases lock and rethrows when enqueue fails", async () => {
        vi.spyOn(ImportCacheService, "get").mockResolvedValueOnce({ valid: 3 });
        vi.spyOn(redisClient, "set").mockResolvedValueOnce("OK");
        vi.spyOn(rmImportQueue, "add").mockRejectedValueOnce(
            new Error("Redis down"),
        );
        const delSpy = vi.spyOn(redisClient, "del").mockResolvedValueOnce(1);

        await expect(
            execute({ import_id: IMPORT_ID, mode: "update" }),
        ).rejects.toThrow("Redis down");
        expect(delSpy).toHaveBeenCalledOnce();
    });
});

describe("getStatus()", () => {
    beforeEach(() => vi.restoreAllMocks());

    test("throws 404 when job not found", async () => {
        vi.spyOn(rmImportQueue, "getJob").mockResolvedValueOnce(undefined);
        await expect(getStatus(IMPORT_ID)).rejects.toThrow(/tidak ditemukan/i);
    });

    test("returns status DTO for active job", async () => {
        const mockJob = {
            getState: vi.fn().mockResolvedValue("active"),
            progress: 40,
            returnvalue: undefined,
            failedReason: undefined,
            attemptsMade: 1,
        } as any;
        vi.spyOn(rmImportQueue, "getJob").mockResolvedValueOnce(mockJob);
        vi.spyOn(redisClient, "del").mockResolvedValueOnce(0);

        const res = await getStatus(IMPORT_ID);
        expect(res.state).toBe("active");
        expect(res.progress).toBe(40);
    });

    test("releases lock when job state is completed", async () => {
        const mockResult = {
            import_id: IMPORT_ID,
            total: 10,
            created: 10,
            updated: 0,
            skipped: 0,
            restored: 0,
            warnings: [],
        };
        const mockJob = {
            getState: vi.fn().mockResolvedValue("completed"),
            progress: 100,
            returnvalue: mockResult,
            failedReason: undefined,
            attemptsMade: 1,
        } as any;
        vi.spyOn(rmImportQueue, "getJob").mockResolvedValueOnce(mockJob);
        const delSpy = vi.spyOn(redisClient, "del").mockResolvedValueOnce(1);

        const res = await getStatus(IMPORT_ID);
        expect(res.state).toBe("completed");
        expect(res.result).toEqual(mockResult);
        expect(delSpy).toHaveBeenCalledOnce();
    });
});
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
cd /home/mandalikait/Documents/api && bun test src/test/inventory/rm/import/import.service.test.ts
```

Expected: **FAIL** — `Cannot find module '...import.service.js'`

- [ ] **Step 3: Create import.service.ts**

Create `src/modules/application/inventory/rm/import/import.service.ts`:

```ts
import { ParseCSV } from "../../../../../lib/csv.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import { redisClient } from "../../../../../config/redis.js";
import {
    BadRequestError,
    NotFoundError,
    ConflictError,
} from "../../../../../lib/errors.js";
import { enqueueRMImport, rmImportQueue } from "./queue/rm-import.queue.js";
import {
    RMImportRowSchema,
    RM_IMPORT_HEADERS,
    type RequestExecuteRMImportDTO,
    type RMImportPreviewRow,
    type ResponseRMImportPreviewDTO,
    type ResponseEnqueueRMImportDTO,
    type ResponseRMImportStatusDTO,
    type ImportJobState,
} from "./import.schema.js";
import type { SupplierSource, SupplierCurrency } from "@prisma/client";

const PREFIX = "rm:import";
const MAX_ROWS = 5000;
const REQUIRED_HEADERS = [
    RM_IMPORT_HEADERS.barcode,
    RM_IMPORT_HEADERS.name,
    RM_IMPORT_HEADERS.category,
    RM_IMPORT_HEADERS.unit,
];

export const preview = async (
    buffer: Buffer,
): Promise<ResponseRMImportPreviewDTO> => {
    const rawRows = ParseCSV(buffer);

    if (rawRows.length <= 1) {
        throw new BadRequestError("File kosong atau hanya berisi header");
    }

    const headers = rawRows[0]!.map((h) => h.toUpperCase().trim());
    for (const key of REQUIRED_HEADERS) {
        if (!headers.includes(key)) {
            throw new BadRequestError(`Header wajib '${key}' tidak ditemukan`);
        }
    }

    const colIdx: Record<string, number> = {};
    for (const [, header] of Object.entries(RM_IMPORT_HEADERS)) {
        colIdx[header] = headers.indexOf(header);
    }

    const dataRows = rawRows.slice(1);
    const previewRows: RMImportPreviewRow[] = [];

    for (const r of dataRows) {
        if (r.every((c) => !c.trim())) continue;

        const rowObj: Record<string, string | undefined> = {};
        for (const [, header] of Object.entries(RM_IMPORT_HEADERS)) {
            const idx = colIdx[header]!;
            rowObj[header] = idx >= 0 ? r[idx] : undefined;
        }

        const parsed = RMImportRowSchema.safeParse(rowObj);
        if (!parsed.success) {
            previewRows.push({
                barcode: (rowObj[RM_IMPORT_HEADERS.barcode] ?? "").trim(),
                name: (rowObj[RM_IMPORT_HEADERS.name] ?? "").trim(),
                category: (rowObj[RM_IMPORT_HEADERS.category] ?? "").trim(),
                unit: (rowObj[RM_IMPORT_HEADERS.unit] ?? "").trim(),
                min_buy: 0,
                min_stock: 0,
                lead_time: 0,
                supplier: null,
                source: "LOCAL" as SupplierSource,
                country: "",
                currency: "IDR" as SupplierCurrency,
                price: 0,
                errors: parsed.error.issues.map((i) => i.message),
            });
        } else {
            const d = parsed.data;
            previewRows.push({
                barcode: d[RM_IMPORT_HEADERS.barcode],
                name: d[RM_IMPORT_HEADERS.name],
                category: d[RM_IMPORT_HEADERS.category],
                unit: d[RM_IMPORT_HEADERS.unit] as string,
                min_buy: d[RM_IMPORT_HEADERS.moq] as number,
                min_stock: d[RM_IMPORT_HEADERS.minStock] as number,
                lead_time: d[RM_IMPORT_HEADERS.leadTime] as number,
                supplier:
                    (d[RM_IMPORT_HEADERS.supplier] as string | undefined) ??
                    null,
                source: ((d[RM_IMPORT_HEADERS.source] as string | undefined) ??
                    "LOCAL") as SupplierSource,
                country:
                    (d[RM_IMPORT_HEADERS.country] as string | undefined) ?? "",
                currency: d[
                    RM_IMPORT_HEADERS.currency
                ] as string as SupplierCurrency,
                price: d[RM_IMPORT_HEADERS.price] as number,
                errors: [],
            });
        }
    }

    const total = previewRows.length;
    const valid = previewRows.filter((r) => r.errors.length === 0).length;
    const invalid = total - valid;

    if (total > MAX_ROWS) {
        throw new BadRequestError(
            `File melebihi batas maksimum ${MAX_ROWS} baris`,
        );
    }

    const importId = crypto.randomUUID();
    const result: ResponseRMImportPreviewDTO = {
        import_id: importId,
        total,
        valid,
        invalid,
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
    if (!cache)
        throw new NotFoundError(
            "Import preview tidak ditemukan atau sudah kadaluarsa",
        );
    return cache;
};

export const execute = async (
    dto: RequestExecuteRMImportDTO,
): Promise<ResponseEnqueueRMImportDTO> => {
    const cache = await ImportCacheService.get<ResponseRMImportPreviewDTO>(
        PREFIX,
        dto.import_id,
    );
    if (!cache)
        throw new BadRequestError(
            "Import session tidak ditemukan atau sudah kadaluarsa",
        );
    if (cache.valid <= 0)
        throw new BadRequestError("Tidak ada baris valid untuk diimport");

    const lockKey = `${PREFIX}:lock:${dto.import_id}`;
    const locked = await redisClient.set(lockKey, "1", "EX", 60, "NX");
    if (!locked)
        throw new ConflictError("Import sedang diproses, coba lagi sebentar");

    try {
        await enqueueRMImport(dto.import_id, dto.mode ?? "update");
        return {
            import_id: dto.import_id,
            jobId: dto.import_id,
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
    if (!job) throw new NotFoundError("Import job tidak ditemukan");

    const state = (await job.getState()) as ImportJobState;
    const progress = Number(job.progress ?? 0);

    if (state === "completed" || state === "failed") {
        await redisClient.del(`${PREFIX}:lock:${importId}`);
    }

    return {
        import_id: importId,
        state,
        progress,
        ...(job.returnvalue && { result: job.returnvalue }),
        ...(job.failedReason && { failedReason: job.failedReason }),
        ...(job.attemptsMade !== undefined && {
            attemptsMade: job.attemptsMade,
        }),
    };
};
```

- [ ] **Step 4: Run service tests — verify they pass**

```bash
cd /home/mandalikait/Documents/api && bun test src/test/inventory/rm/import/import.service.test.ts
```

Expected: **PASS** — all tests green.

- [ ] **Step 5: Type-check**

```bash
cd /home/mandalikait/Documents/api && bun run tsc --noEmit
```

Expected: exit 0.

- [ ] **Step 6: Commit**

```bash
git add src/modules/application/inventory/rm/import/import.service.ts \
    src/test/inventory/rm/import/import.service.test.ts
git commit -m "feat(rm-import): add import service and service unit tests"
```

---

## Task 5: Controller + Route + Mount (TDD)

**Files:**

- Create: `src/modules/application/inventory/rm/import/import.controller.ts`
- Create: `src/modules/application/inventory/rm/import/import.route.ts`
- Modify: `src/modules/application/inventory/rm/rm.route.ts`
- Create: `src/test/inventory/rm/import/import.route.test.ts`

**Interfaces:**

- Consumes:
    - `preview`, `getPreview`, `execute`, `getStatus` from `import.service.ts`
    - `RequestExecuteRMImportSchema`, `ParamRMImportSchema` from `import.schema.ts`
    - `requirePerm` from `src/middleware/permission.ts`
    - `validate` from `src/lib/validator.ts`
    - `sendSuccess` from `src/lib/api.response.ts`
    - `logActivity` from `src/lib/activity-logger.ts`
    - `BadRequestError` from `src/lib/errors.ts`
    - `getValidated` from `src/lib/validator.ts`
- Produces: `importRoute` (default export) — mounted in `rm.route.ts`

- [ ] **Step 1: Write failing route tests**

Create `src/test/inventory/rm/import/import.route.test.ts`:

```ts
import {
    describe,
    test,
    expect,
    beforeAll,
    afterAll,
    afterEach,
    spyOn,
} from "bun:test";
import app from "../../../../app.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { getAllPermissions } from "../../../../lib/permissions.js";
import { NotFoundError, ConflictError } from "../../../../lib/errors.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../../../setup.js";
import * as importService from "../../../../modules/application/inventory/rm/import/import.service.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
let superToken: string;
let noPermToken: string;

const previewSpy = spyOn(importService, "preview");
const getPreviewSpy = spyOn(importService, "getPreview");
const executeSpy = spyOn(importService, "execute");
const getStatusSpy = spyOn(importService, "getStatus");

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID,
        role: "superadmin",
        perms: ALL_PERMS,
        is_system: true,
        email: "superadmin@test.local",
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "staff",
        perms: [],
        is_system: false,
        email: "staff@test.local",
    });
});

afterEach(() => {
    previewSpy.mockReset();
    getPreviewSpy.mockReset();
    executeSpy.mockReset();
    getStatusSpy.mockReset();
});

afterAll(() => {
    previewSpy.mockRestore();
    getPreviewSpy.mockRestore();
    executeSpy.mockRestore();
    getStatusSpy.mockRestore();
});

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const IMPORT_ID = crypto.randomUUID();

describe("POST /api/app/inventory/rm/import/preview", () => {
    test("201 happy path", async () => {
        previewSpy.mockResolvedValueOnce({
            import_id: IMPORT_ID,
            total: 5,
            valid: 5,
            invalid: 0,
            rows: [],
            createdAt: Date.now(),
        });
        const formData = new FormData();
        formData.append(
            "file",
            new File(["dummy"], "test.csv", { type: "text/csv" }),
        );

        const res = await app.request("/api/app/inventory/rm/import/preview", {
            method: "POST",
            headers: auth(superToken),
            body: formData,
        });

        expect(res.status).toBe(201);
        const body = (await res.json()) as { data: { import_id: string } };
        expect(body.data.import_id).toBe(IMPORT_ID);
    });

    test("401 without token", async () => {
        const res = await app.request("/api/app/inventory/rm/import/preview", {
            method: "POST",
        });
        expect(res.status).toBe(401);
    });

    test("403 without inventory:rm:write permission", async () => {
        const formData = new FormData();
        formData.append("file", new File(["x"], "x.csv", { type: "text/csv" }));
        const res = await app.request("/api/app/inventory/rm/import/preview", {
            method: "POST",
            headers: auth(noPermToken),
            body: formData,
        });
        expect(res.status).toBe(403);
    });

    test("400 when no file attached", async () => {
        const res = await app.request("/api/app/inventory/rm/import/preview", {
            method: "POST",
            headers: auth(superToken),
            body: new FormData(),
        });
        expect(res.status).toBe(400);
    });
});

describe("GET /api/app/inventory/rm/import/preview/:import_id", () => {
    test("200 happy path", async () => {
        getPreviewSpy.mockResolvedValueOnce({
            import_id: IMPORT_ID,
            total: 3,
            valid: 3,
            invalid: 0,
            rows: [],
            createdAt: Date.now(),
        });
        const res = await app.request(
            `/api/app/inventory/rm/import/preview/${IMPORT_ID}`,
            {
                headers: auth(superToken),
            },
        );
        expect(res.status).toBe(200);
    });

    test("404 when cache missing", async () => {
        getPreviewSpy.mockRejectedValueOnce(
            new NotFoundError(
                "Import preview tidak ditemukan atau sudah kadaluarsa",
            ),
        );
        const res = await app.request(
            `/api/app/inventory/rm/import/preview/${IMPORT_ID}`,
            {
                headers: auth(superToken),
            },
        );
        expect(res.status).toBe(404);
    });

    test("401 without token", async () => {
        const res = await app.request(
            `/api/app/inventory/rm/import/preview/${IMPORT_ID}`,
        );
        expect(res.status).toBe(401);
    });
});

describe("POST /api/app/inventory/rm/import/execute", () => {
    test("202 happy path", async () => {
        executeSpy.mockResolvedValueOnce({
            import_id: IMPORT_ID,
            jobId: IMPORT_ID,
            state: "queued",
        });
        const res = await app.request("/api/app/inventory/rm/import/execute", {
            method: "POST",
            headers: {
                ...auth(superToken),
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ import_id: IMPORT_ID, mode: "update" }),
        });
        expect(res.status).toBe(202);
    });

    test("409 when import already running", async () => {
        executeSpy.mockRejectedValueOnce(
            new ConflictError("Import sedang diproses, coba lagi sebentar"),
        );
        const res = await app.request("/api/app/inventory/rm/import/execute", {
            method: "POST",
            headers: {
                ...auth(superToken),
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ import_id: IMPORT_ID, mode: "update" }),
        });
        expect(res.status).toBe(409);
    });

    test("422 with invalid import_id (not UUID)", async () => {
        const res = await app.request("/api/app/inventory/rm/import/execute", {
            method: "POST",
            headers: {
                ...auth(superToken),
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ import_id: "not-a-uuid", mode: "update" }),
        });
        expect(res.status).toBe(422);
    });

    test("401 without token", async () => {
        const res = await app.request("/api/app/inventory/rm/import/execute", {
            method: "POST",
        });
        expect(res.status).toBe(401);
    });
});

describe("GET /api/app/inventory/rm/import/status/:import_id", () => {
    test("200 with job state", async () => {
        getStatusSpy.mockResolvedValueOnce({
            import_id: IMPORT_ID,
            state: "active",
            progress: 50,
        });
        const res = await app.request(
            `/api/app/inventory/rm/import/status/${IMPORT_ID}`,
            {
                headers: auth(superToken),
            },
        );
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { state: string } };
        expect(body.data.state).toBe("active");
    });

    test("401 without token", async () => {
        const res = await app.request(
            `/api/app/inventory/rm/import/status/${IMPORT_ID}`,
        );
        expect(res.status).toBe(401);
    });
});
```

- [ ] **Step 2: Run route tests — verify they fail**

```bash
cd /home/mandalikait/Documents/api && bun test src/test/inventory/rm/import/import.route.test.ts
```

Expected: **FAIL** — service module not found (or 404 responses because route not mounted).

- [ ] **Step 3: Create import.controller.ts**

Create `src/modules/application/inventory/rm/import/import.controller.ts`:

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { BadRequestError } from "../../../../../lib/errors.js";
import * as importService from "./import.service.js";
import type {
    RequestExecuteRMImportDTO,
    ParamRMImportDTO,
} from "./import.schema.js";

export const previewHandler = async (c: Context) => {
    const body = await c.req.parseBody();
    const file = body["file"];
    if (!file || !(file instanceof File)) {
        throw new BadRequestError(
            "File CSV wajib dilampirkan dalam form-data dengan key 'file'",
        );
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    const data = await importService.preview(buffer);
    return sendSuccess(c, data, 201);
};

export const getPreviewHandler = async (c: Context) => {
    const { import_id } = getValidated<ParamRMImportDTO>(c, "param");
    const data = await importService.getPreview(import_id);
    return sendSuccess(c, data, 200);
};

export const executeHandler = async (c: Context) => {
    const dto = getValidated<RequestExecuteRMImportDTO>(c, "json");
    const data = await importService.execute(dto);
    await logActivity(
        c,
        "CREATE",
        `Import RM enqueued #${dto.import_id} (mode=${dto.mode})`,
    );
    return sendSuccess(c, data, 202);
};

export const getStatusHandler = async (c: Context) => {
    const { import_id } = getValidated<ParamRMImportDTO>(c, "param");
    const data = await importService.getStatus(import_id);
    return sendSuccess(c, data, 200);
};
```

- [ ] **Step 4: Create import.route.ts**

Create `src/modules/application/inventory/rm/import/import.route.ts`:

```ts
import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import {
    RequestExecuteRMImportSchema,
    ParamRMImportSchema,
} from "./import.schema.js";
import {
    previewHandler,
    getPreviewHandler,
    executeHandler,
    getStatusHandler,
} from "./import.controller.js";
import type { RequestUser } from "../../../../../types/index.js";

const importRoute = new Hono<{ Variables: { user: RequestUser } }>();

importRoute.post("/preview", requirePerm("inventory:rm:write"), previewHandler);

importRoute.get(
    "/preview/:import_id",
    requirePerm("inventory:rm:read"),
    validate("param", ParamRMImportSchema),
    getPreviewHandler,
);

importRoute.post(
    "/execute",
    requirePerm("inventory:rm:write"),
    validate("json", RequestExecuteRMImportSchema),
    executeHandler,
);

importRoute.get(
    "/status/:import_id",
    requirePerm("inventory:rm:read"),
    validate("param", ParamRMImportSchema),
    getStatusHandler,
);

export default importRoute;
```

- [ ] **Step 5: Mount importRoute in rm.route.ts**

Edit `src/modules/application/inventory/rm/rm.route.ts`. Add the import and the route mount **before** the collection routes (at the top of the specific-path section, before `/:slug`):

```ts
// Add at top of file with other imports:
import importRoute from "./import/import.route.js";

// Add after the existing specific-path routes (clean, restore, force) but BEFORE the collection routes:
rmRoute.route("/import", importRoute);
```

Full updated `rm.route.ts`:

```ts
import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import { RequestRMSchema, QueryRMSchema, ParamRMSchema } from "./rm.schema.js";
import {
    listHandler,
    detailHandler,
    createHandler,
    updateHandler,
    softDeleteHandler,
    restoreHandler,
    forceDeleteHandler,
    cleanHandler,
} from "./rm.controller.js";
import importRoute from "./import/import.route.js";
import type { RequestUser } from "../../../../types/index.js";

const rmRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Specific paths — MUST come before /:slug
rmRoute.delete("/clean", requirePerm("inventory:rm:delete"), cleanHandler);

rmRoute.patch(
    "/restore/:slug",
    requirePerm("inventory:rm:delete"),
    validate("param", ParamRMSchema),
    restoreHandler,
);

rmRoute.delete(
    "/force/:slug",
    requirePerm("inventory:rm:delete"),
    validate("param", ParamRMSchema),
    forceDeleteHandler,
);

// Import sub-router — before /:slug
rmRoute.route("/import", importRoute);

// Collection routes
rmRoute.get(
    "/",
    requirePerm("inventory:rm:read"),
    validate("query", QueryRMSchema),
    listHandler,
);

rmRoute.post(
    "/",
    requirePerm("inventory:rm:write"),
    validate("json", RequestRMSchema),
    createHandler,
);

// Resource routes — /:slug last
rmRoute.put(
    "/:slug",
    requirePerm("inventory:rm:write"),
    validate("param", ParamRMSchema),
    validate("json", RequestRMSchema.partial()),
    updateHandler,
);

rmRoute.get(
    "/:slug",
    requirePerm("inventory:rm:read"),
    validate("param", ParamRMSchema),
    detailHandler,
);

rmRoute.delete(
    "/:slug",
    requirePerm("inventory:rm:delete"),
    validate("param", ParamRMSchema),
    softDeleteHandler,
);

export default rmRoute;
```

- [ ] **Step 6: Run route tests — verify they pass**

```bash
cd /home/mandalikait/Documents/api && bun test src/test/inventory/rm/import/import.route.test.ts
```

Expected: **PASS** — all tests green.

- [ ] **Step 7: Run full RM test suite to catch regressions**

```bash
cd /home/mandalikait/Documents/api && bun test src/test/inventory/rm/
```

Expected: all passing (existing RM route tests should still pass).

- [ ] **Step 8: Type-check**

```bash
cd /home/mandalikait/Documents/api && bun run tsc --noEmit
```

Expected: exit 0.

- [ ] **Step 9: Commit**

```bash
git add src/modules/application/inventory/rm/import/import.controller.ts \
    src/modules/application/inventory/rm/import/import.route.ts \
    src/modules/application/inventory/rm/rm.route.ts \
    src/test/inventory/rm/import/import.route.test.ts
git commit -m "feat(rm-import): add controller, route, mount in rm.route, and route tests"
```

---

## Task 6: Register Worker

**Files:**

- Modify: `src/worker.ts`

**Interfaces:**

- Consumes: `createRMImportWorker` from `src/modules/application/inventory/rm/import/queue/rm-import.worker.ts`, `QUEUES.RM_IMPORT` from config

- [ ] **Step 1: Register RM import worker in worker.ts**

Edit `src/worker.ts`. Add after the `fgImportWorker` block (before `bootstrapActivityLogCleanup`):

```ts
import { createRMImportWorker } from "./modules/application/inventory/rm/import/queue/rm-import.worker.js";
```

Add to imports at top of file (after the existing `createFGImportWorker` import line):

```ts
import { createRMImportWorker } from "./modules/application/inventory/rm/import/queue/rm-import.worker.js";
```

Add worker registration after the `fgImportWorker` block:

```ts
const rmImportWorker = createRMImportWorker();
rmImportWorker.on("error", (err) =>
    logger.error(`Worker error on queue '${QUEUES.RM_IMPORT}'`, {
        error: err.message,
    }),
);
workers.push(rmImportWorker);
logger.info(`Registered worker for queue: ${QUEUES.RM_IMPORT}`);
```

Full updated `src/worker.ts`:

```ts
import { Worker } from "bullmq";
import type { Processor } from "bullmq";
import { logger } from "./lib/logger.js";
import { bullConnection, QUEUES } from "./config/queue.js";
import { exampleProcessor } from "./queues/example.processor.js";
import {
    exchangeRateProcessor,
    bootstrapExchangeRate,
} from "./queues/exchange-rate.processor.js";
import { redisClient } from "./config/redis.js";
import {
    activityLogProcessor,
    bootstrapActivityLogCleanup,
} from "./queues/activity-log.processor.js";
import {
    ACTIVITY_LOG_QUEUE,
    CLEAN_LOCK_KEY,
} from "./queues/activity-log.queue.js";
import { createFGSheetSyncWorker } from "./modules/application/inventory/fg/sheet/sheet.worker.js";
import { createFGImportWorker } from "./modules/application/inventory/fg/import/queue/import.worker.js";
import { createRMImportWorker } from "./modules/application/inventory/rm/import/queue/rm-import.worker.js";

const workers: Worker[] = [];

function registerQueue(name: string, processor: Processor) {
    const worker = new Worker(name, processor, { connection: bullConnection });
    worker.on("error", (err) => {
        logger.error(`Worker error on queue '${name}'`, { error: err.message });
    });
    workers.push(worker);
    logger.info(`Registered worker for queue: ${name}`);
}

registerQueue(QUEUES.EXAMPLE, exampleProcessor);
registerQueue(QUEUES.FX_RATE, exchangeRateProcessor);
bootstrapExchangeRate().catch((err) =>
    logger.error("Exchange rate bootstrap failed", { error: err.message }),
);

const activityLogWorker = new Worker(ACTIVITY_LOG_QUEUE, activityLogProcessor, {
    connection: bullConnection,
});
activityLogWorker.on("error", (err) =>
    logger.error(`Worker error on queue '${ACTIVITY_LOG_QUEUE}'`, {
        error: err.message,
    }),
);
activityLogWorker.on("completed", async (job) => {
    if (job.name === "clean") await redisClient.del(CLEAN_LOCK_KEY);
});
activityLogWorker.on("failed", async (job) => {
    if (job?.name === "clean") await redisClient.del(CLEAN_LOCK_KEY);
});
workers.push(activityLogWorker);
logger.info(`Registered worker for queue: ${ACTIVITY_LOG_QUEUE}`);

const fgSheetWorker = createFGSheetSyncWorker();
fgSheetWorker.on("error", (err) =>
    logger.error(`Worker error on queue '${QUEUES.FG_SHEET_SYNC}'`, {
        error: err.message,
    }),
);
workers.push(fgSheetWorker);
logger.info(`Registered worker for queue: ${QUEUES.FG_SHEET_SYNC}`);

const fgImportWorker = createFGImportWorker();
fgImportWorker.on("error", (err) =>
    logger.error(`Worker error on queue '${QUEUES.FG_IMPORT}'`, {
        error: err.message,
    }),
);
workers.push(fgImportWorker);
logger.info(`Registered worker for queue: ${QUEUES.FG_IMPORT}`);

const rmImportWorker = createRMImportWorker();
rmImportWorker.on("error", (err) =>
    logger.error(`Worker error on queue '${QUEUES.RM_IMPORT}'`, {
        error: err.message,
    }),
);
workers.push(rmImportWorker);
logger.info(`Registered worker for queue: ${QUEUES.RM_IMPORT}`);

bootstrapActivityLogCleanup().catch((err) =>
    logger.error("Activity log cleanup bootstrap failed", {
        error: err.message,
    }),
);

const shutdown = async () => {
    logger.info("Shutting down worker process...");
    await Promise.all(workers.map((w) => w.close()));
    logger.info("Workers shutdown complete.");
    process.exit(0);
};

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

logger.info("BullMQ Worker registry started and listening for jobs.");
```

- [ ] **Step 2: Type-check**

```bash
cd /home/mandalikait/Documents/api && bun run tsc --noEmit
```

Expected: exit 0.

- [ ] **Step 3: Run all RM import tests**

```bash
cd /home/mandalikait/Documents/api && bun test src/test/inventory/rm/import/
```

Expected: all tests pass.

- [ ] **Step 4: Commit**

```bash
git add src/worker.ts
git commit -m "feat(rm-import): register RM import worker in worker registry"
```

---

## Post-Implementation Checklist

- [ ] All 4 endpoints reachable via Postman (preview/getPreview/execute/status)
- [ ] `bun run tsc --noEmit` clean
- [ ] `bun test src/test/inventory/rm/import/` all green
- [ ] Existing RM routes tests still green (`bun test src/test/inventory/rm/`)
- [ ] PR to `dev` via `superpowers:finishing-a-development-branch`
