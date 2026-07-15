# Suppliers Import Feature — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add async BullMQ import pipeline for Supplier (non-fragrance) and Supplier Fragrance as two fully isolated sub-modules.

**Architecture:** 4-endpoint async pattern (POST /preview → GET /preview/:id → POST /execute → GET /status/:id) with Redis lock + BullMQ queue. Dedup key is `slug` via `ON CONFLICT (slug)`. Phone is INSERT-only (not updated on conflict). Code is immutable after insert (not updated on conflict). Two separate queues + workers: `supplier-import` and `supplier-fragrance-import`. `is_fragrance` hardcoded in each worker.

**Tech Stack:** Hono + Prisma v6 (PostgreSQL `suppliers` table) + BullMQ + Redis + Bun + `bun:test`

## Global Constraints

- `bun test` (never jest/vitest). Import from `bun:test`.
- No `any` — `Prisma.TransactionClient` not `any`, `$queryRaw<Array<{...}>>` explicit types.
- `Boolean(row.is_insert)` to coerce PostgreSQL xmax result.
- `sanitizeString("")` returns `undefined` — use for optional string columns.
- All raw SQL via `Prisma.sql` template + `Prisma.join()` — never string concat.
- ENUM casts: `CAST(${val} AS "SupplierSource")`, `CAST(${val} AS "SupplierCurrency")`.
- `updated_by: "SYSTEM_IMPORT"` in worker (no request context).
- Redis lock EX 1800 (covers worker duration). Release only on enqueue error (catch) or worker success.
- Chunk size 500. Per-chunk `$transaction({ maxWait: 60_000, timeout: 120_000 })`.
- `buildCode` batch: group by prefix, N_prefix queries before chunk loop.
- Controller: `c.req.parseBody()` inline (NOT `GetUploadedFile`).
- Dedup key: `slug`. Phone @unique: INSERT-only (not in DO UPDATE). Code: immutable (not in DO UPDATE).
- Non-fragrance perms: `supplier:read` (preview/status), `supplier:create` (execute).
- Fragrance perms: `supplier:fragrance:read` (preview/status), `supplier:fragrance:create` (execute).
- Table: `suppliers` (@@map). Id: `Int @id @default(autoincrement())` — do NOT include in INSERT.
- Worker re-validates job payload: `SupplierImportJobPayloadSchema.parse(job.data)`.
- `processSupplierImportJob` exported (not just factory) — needed for direct test invocation.
- CSV column order: SLUG | CODE | NAME | COUNTRY | PHONE | CURRENCY | SOURCE | ADDRESS.

---

## File Map

**New files:**

- `src/modules/application/suppliers/import/import.schema.ts`
- `src/modules/application/suppliers/import/import.service.ts`
- `src/modules/application/suppliers/import/import.controller.ts`
- `src/modules/application/suppliers/import/import.route.ts`
- `src/modules/application/suppliers/import/queue/supplier-import.queue.ts`
- `src/modules/application/suppliers/import/queue/supplier-import.worker.ts`
- `src/modules/application/suppliers/import/bulk/bulk.upsert.ts`
- `src/modules/application/suppliers/fragrance/import/import.schema.ts`
- `src/modules/application/suppliers/fragrance/import/import.service.ts`
- `src/modules/application/suppliers/fragrance/import/import.controller.ts`
- `src/modules/application/suppliers/fragrance/import/import.route.ts`
- `src/modules/application/suppliers/fragrance/import/queue/supplier-fragrance-import.queue.ts`
- `src/modules/application/suppliers/fragrance/import/queue/supplier-fragrance-import.worker.ts`
- `src/modules/application/suppliers/fragrance/import/bulk/bulk.upsert.ts`
- `src/test/suppliers/import/import.service.test.ts`
- `src/test/suppliers/fragrance/import/import.service.test.ts`

**Modified files:**

- `src/config/queue.ts` — add `SUPPLIER_IMPORT` + `SUPPLIER_FRAGRANCE_IMPORT`
- `src/worker.ts` — register both new workers
- `src/modules/application/suppliers/supplier.route.ts` — mount `/import` before `/:slug`
- `src/modules/application/suppliers/fragrance/fragrance.route.ts` — mount `/import` before `/:slug`

---

### Task 1: Queue Config + Non-Fragrance Schema

**Files:**

- Modify: `src/config/queue.ts`
- Create: `src/modules/application/suppliers/import/import.schema.ts`

**Interfaces:**

- Produces:
    - `QUEUES.SUPPLIER_IMPORT`, `QUEUES.SUPPLIER_FRAGRANCE_IMPORT` from `config/queue.ts`
    - `SUPPLIER_IMPORT_HEADERS`, `SupplierImportRowSchema`, `RequestSupplierImportSchema`, `ParamSupplierImportSchema`, `SupplierImportJobPayloadSchema`, `ImportMode`, `SupplierImportJobPayload`, `SupplierImportPreviewRow`, `ResponseSupplierImportPreviewDTO`, `ResponseEnqueueSupplierImportDTO`, `ResponseSupplierImportStatusDTO`, `SupplierImportJobResult` from `import.schema.ts`

- [ ] **Step 1: Add queue keys to config/queue.ts**

Current file ends with `RM_IMPORT: \`${prefix}rm-import\`` — append two new keys:

```ts
// src/config/queue.ts
export const QUEUES = {
    EXAMPLE: `${prefix}example`,
    FX_RATE: `${prefix}fx-rate-refresh`,
    ACTIVITY_LOG: `${prefix}activity-log-cleanup`,
    FG_SHEET_SYNC: `${prefix}fg-sheet-sync`,
    FG_IMPORT: `${prefix}fg-import`,
    RM_IMPORT: `${prefix}rm-import`,
    SUPPLIER_IMPORT: `${prefix}supplier-import`,
    SUPPLIER_FRAGRANCE_IMPORT: `${prefix}supplier-fragrance-import`,
} as const;
```

- [ ] **Step 2: Create import.schema.ts**

```ts
// src/modules/application/suppliers/import/import.schema.ts
import { z } from "zod";

// ── Header map ─────────────────────────────────────────────────────────────────
export const SUPPLIER_IMPORT_HEADERS = {
    slug: "SLUG",
    code: "CODE",
    name: "NAME",
    country: "COUNTRY",
    phone: "PHONE",
    currency: "CURRENCY",
    source: "SOURCE",
    address: "ADDRESS",
} as const;

// ── Sanitizers ─────────────────────────────────────────────────────────────────
const sanitizeString = (val: unknown): unknown => {
    if (typeof val === "string") {
        const trimmed = val.trim();
        return trimmed === "" ? undefined : trimmed;
    }
    return val;
};

// ── Row schema ─────────────────────────────────────────────────────────────────
export const SupplierImportRowSchema = z.object({
    [SUPPLIER_IMPORT_HEADERS.slug]: z.preprocess(
        sanitizeString,
        z.string().max(255).optional(),
    ),
    [SUPPLIER_IMPORT_HEADERS.code]: z.preprocess(
        sanitizeString,
        z.string().max(15).toUpperCase().optional(),
    ),
    [SUPPLIER_IMPORT_HEADERS.name]: z
        .string()
        .trim()
        .min(1, "Nama supplier wajib diisi")
        .max(100),
    [SUPPLIER_IMPORT_HEADERS.country]: z.preprocess(
        sanitizeString,
        z.string().max(100).optional(),
    ),
    [SUPPLIER_IMPORT_HEADERS.phone]: z.preprocess(
        sanitizeString,
        z.string().max(20).optional(),
    ),
    [SUPPLIER_IMPORT_HEADERS.currency]: z.preprocess(
        sanitizeString,
        z.enum(["IDR", "USD", "CNY", "EUR"]).optional().default("IDR"),
    ),
    [SUPPLIER_IMPORT_HEADERS.source]: z.preprocess(
        sanitizeString,
        z.enum(["LOCAL", "IMPORT"]).optional().default("LOCAL"),
    ),
    [SUPPLIER_IMPORT_HEADERS.address]: z.preprocess(
        sanitizeString,
        z.string().optional(),
    ),
});
export type SupplierImportRowDTO = z.input<typeof SupplierImportRowSchema>;

// ── Execute body ───────────────────────────────────────────────────────────────
export const RequestSupplierImportSchema = z.object({
    import_id: z.string().guid("Import ID tidak valid"),
    mode: z.enum(["skip", "update"]).default("update"),
});
export type RequestSupplierImportDTO = z.input<
    typeof RequestSupplierImportSchema
>;

// ── Param ──────────────────────────────────────────────────────────────────────
export const ParamSupplierImportSchema = z.object({
    import_id: z.string().min(1, "Import ID wajib dilampirkan"),
});
export type ParamSupplierImportDTO = z.input<typeof ParamSupplierImportSchema>;

// ── Worker job payload ─────────────────────────────────────────────────────────
export const SupplierImportJobPayloadSchema = z.object({
    import_id: z.string().guid(),
    mode: z.enum(["skip", "update"]),
});
export type SupplierImportJobPayloadDTO = z.infer<
    typeof SupplierImportJobPayloadSchema
>;
export type SupplierImportJobPayload = SupplierImportJobPayloadDTO;

// ── Response / job types ───────────────────────────────────────────────────────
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

export type SupplierImportPreviewRow = {
    slug: string | null;
    code: string | null;
    name: string;
    country: string | null;
    phone: string | null;
    currency: "IDR" | "USD" | "CNY" | "EUR";
    source: "LOCAL" | "IMPORT";
    address: string | null;
    errors: string[];
};

export type ResponseSupplierImportDTO = {
    import_id: string;
    total: number;
    valid: number;
    invalid: number;
};

export type ResponseSupplierImportPreviewDTO = ResponseSupplierImportDTO & {
    rows: SupplierImportPreviewRow[];
    createdAt: number;
};

export type ResponseEnqueueSupplierImportDTO = {
    import_id: string;
    jobId: string;
    state: "queued";
};

export type SupplierImportJobResult = {
    import_id: string;
    total: number;
    created: number;
    updated: number;
    skipped: number;
    restored: number;
    warnings: string[];
};

export type ResponseSupplierImportStatusDTO = {
    import_id: string;
    state: ImportJobState;
    progress: number;
    result?: SupplierImportJobResult;
    failedReason?: string;
    attemptsMade?: number;
};
```

- [ ] **Step 3: Verify tsc**

```bash
cd /Users/mandalika/Documents/api && rtk tsc --noEmit 2>&1 | head -30
```

Expected: no new errors in `config/queue.ts` or `import.schema.ts`.

- [ ] **Step 4: Commit**

```bash
rtk git add src/config/queue.ts src/modules/application/suppliers/import/import.schema.ts
rtk git commit -m "feat(supplier-import): add queue keys + schema/DTO types"
```

---

### Task 2: Non-Fragrance Bulk Upsert

**Files:**

- Create: `src/modules/application/suppliers/import/bulk/bulk.upsert.ts`

**Interfaces:**

- Consumes: `SupplierImportPreviewRow`, `ImportMode` from `../import.schema.js`
- Produces:
    - `chunkArray<T>(arr: T[], size: number): T[][]`
    - `BulkSupplierRow` type
    - `BulkUpsertSupplierResult` type
    - `bulkUpsertSuppliers(db, chunk, mode, isFragrance): Promise<BulkUpsertSupplierResult>`

**Key decisions:**

- Dedup key: `slug` — `ON CONFLICT (slug) DO UPDATE`
- Phone: NOT in DO UPDATE (INSERT-only to avoid P2002 race; preview validates uniqueness)
- Code: NOT in DO UPDATE (immutable after insert)
- Slug: NOT in DO UPDATE (it's the conflict key)
- ENUM cast required: `CAST(${row.source} AS "SupplierSource")`, `CAST(${row.currency} AS "SupplierCurrency")`
- `xmax = 0` trick for INSERT vs UPDATE detection
- `Boolean(row.is_insert)` to coerce result (type safety)
- `id` is autoincrement — do NOT include in INSERT columns
- mode=update: `DO UPDATE SET ... deleted_at = NULL`, mode=skip: `DO NOTHING`
- Table: `suppliers`

- [ ] **Step 1: Create bulk/bulk.upsert.ts**

```ts
// src/modules/application/suppliers/import/bulk/bulk.upsert.ts
import { Prisma } from "@prisma/client";
import type { PrismaClient } from "@prisma/client";
import type { ImportMode, SupplierImportPreviewRow } from "../import.schema.js";

export function chunkArray<T>(arr: T[], size: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < arr.length; i += size) {
        chunks.push(arr.slice(i, i + size));
    }
    return chunks;
}

export type BulkSupplierRow = Omit<SupplierImportPreviewRow, "errors"> & {
    code: string; // guaranteed non-null; worker resolves before calling bulk
    slug: string; // guaranteed non-null; worker resolves before calling bulk
};

type UpsertedSupplier = { id: number; slug: string; op: "insert" | "update" };

export type BulkUpsertSupplierResult = {
    upserted: UpsertedSupplier[];
    skipped: number;
    restored: number;
    chunkWarnings: string[];
};

export async function bulkUpsertSuppliers(
    db: PrismaClient | Prisma.TransactionClient,
    chunk: BulkSupplierRow[],
    mode: ImportMode,
    isFragrance: boolean,
): Promise<BulkUpsertSupplierResult> {
    if (chunk.length === 0) {
        return { upserted: [], skipped: 0, restored: 0, chunkWarnings: [] };
    }

    const now = new Date();

    if (mode === "update") {
        const slugs = chunk.map((r) => r.slug);
        const softDeleted = await db.$queryRaw<Array<{ slug: string }>>`
            SELECT slug FROM suppliers
            WHERE slug IN (${Prisma.join(slugs)}) AND deleted_at IS NOT NULL
        `;
        const softDeletedSet = new Set(softDeleted.map((r) => r.slug));

        const values = chunk.map(
            (r) =>
                Prisma.sql`(
                ${r.code},
                ${r.name},
                ${r.slug},
                ${r.addresses ?? null},
                ${r.country ?? null},
                ${r.phone ?? null},
                CAST(${r.source} AS "SupplierSource"),
                CAST(${r.currency} AS "SupplierCurrency"),
                ${isFragrance},
                ${"SYSTEM_IMPORT"},
                ${now},
                ${now}
            )`,
        );

        const rawResult = await db.$queryRaw<
            Array<{ id: number; slug: string; is_insert: boolean }>
        >`
            INSERT INTO suppliers
                (code, name, slug, addresses, country, phone, source, currency, is_fragrance, updated_by, created_at, updated_at)
            VALUES ${Prisma.join(values)}
            ON CONFLICT (slug) DO UPDATE SET
                name        = EXCLUDED.name,
                country     = EXCLUDED.country,
                addresses   = EXCLUDED.addresses,
                source      = EXCLUDED.source,
                currency    = EXCLUDED.currency,
                is_fragrance = EXCLUDED.is_fragrance,
                updated_by  = EXCLUDED.updated_by,
                updated_at  = EXCLUDED.updated_at,
                deleted_at  = NULL
            RETURNING id, slug, (xmax = 0) AS is_insert
        `;

        const chunkWarnings: string[] = [];
        let restored = 0;
        const upserted: UpsertedSupplier[] = rawResult.map((row) => {
            const isInsert = Boolean(row.is_insert);
            if (!isInsert && softDeletedSet.has(row.slug)) {
                restored++;
                chunkWarnings.push(
                    `Supplier "${row.slug}" dipulihkan dari trash`,
                );
            }
            return {
                id: row.id,
                slug: row.slug,
                op: isInsert ? "insert" : "update",
            };
        });

        return { upserted, skipped: 0, restored, chunkWarnings };
    }

    // mode === "skip"
    const values = chunk.map(
        (r) =>
            Prisma.sql`(
            ${r.code},
            ${r.name},
            ${r.slug},
            ${r.addresses ?? null},
            ${r.country ?? null},
            ${r.phone ?? null},
            CAST(${r.source} AS "SupplierSource"),
            CAST(${r.currency} AS "SupplierCurrency"),
            ${isFragrance},
            ${"SYSTEM_IMPORT"},
            ${now},
            ${now}
        )`,
    );

    const rawResult = await db.$queryRaw<Array<{ id: number; slug: string }>>`
        INSERT INTO suppliers
            (code, name, slug, addresses, country, phone, source, currency, is_fragrance, updated_by, created_at, updated_at)
        VALUES ${Prisma.join(values)}
        ON CONFLICT (slug) DO NOTHING
        RETURNING id, slug
    `;

    const upserted: UpsertedSupplier[] = rawResult.map((row) => ({
        id: row.id,
        slug: row.slug,
        op: "insert",
    }));

    return {
        upserted,
        skipped: chunk.length - upserted.length,
        restored: 0,
        chunkWarnings: [],
    };
}
```

- [ ] **Step 2: Verify tsc**

```bash
cd /Users/mandalika/Documents/api && rtk tsc --noEmit 2>&1 | head -30
```

Expected: no new errors.

- [ ] **Step 3: Commit**

```bash
rtk git add src/modules/application/suppliers/import/bulk/bulk.upsert.ts
rtk git commit -m "feat(supplier-import): add bulk upsert (slug conflict, phone INSERT-only)"
```

---

### Task 3: Non-Fragrance Queue + Worker + worker.ts Registration

**Files:**

- Create: `src/modules/application/suppliers/import/queue/supplier-import.queue.ts`
- Create: `src/modules/application/suppliers/import/queue/supplier-import.worker.ts`
- Modify: `src/worker.ts`

**Interfaces:**

- Consumes: `QUEUES.SUPPLIER_IMPORT` from `config/queue.ts`, `BulkSupplierRow`, `bulkUpsertSuppliers`, `chunkArray` from `../bulk/bulk.upsert.js`, `SupplierImportJobPayloadSchema`, `SupplierImportJobPayload`, `SupplierImportJobResult`, `SupplierImportPreviewRow` from `../import.schema.js`
- Produces: `supplierImportQueue`, `enqueueSupplierImport`, `createSupplierImportWorker`, `processSupplierImportJob`

**Key decisions:**

- `processSupplierImportJob` exported (test harness calls it directly)
- `is_fragrance = false` hardcoded in worker (not from job payload)
- `buildCode` batch: group rows-needing-code by prefix, N_prefix queries, assign sequentially
- Dedup by slug (last occurrence wins) using Map
- Worker releases lock at end (success path) — `redisClient.del`
- Lock NOT released in catch — TTL expires on failure (matches RM production pattern)
- Progress: 5 → 10 → 20 → 35 → 35+55% per-chunk

- [ ] **Step 1: Create queue file**

```ts
// src/modules/application/suppliers/import/queue/supplier-import.queue.ts
import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import type { SupplierImportJobPayload, ImportMode } from "../import.schema.js";

export const supplierImportQueue = new Queue<SupplierImportJobPayload>(
    QUEUES.SUPPLIER_IMPORT,
    {
        connection: bullConnection,
    },
);

export const enqueueSupplierImport = async (
    importId: string,
    mode: ImportMode,
): Promise<void> => {
    await supplierImportQueue.add(
        "supplier-import",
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

- [ ] **Step 2: Create worker file**

```ts
// src/modules/application/suppliers/import/queue/supplier-import.worker.ts
import { Worker, type Job } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import prisma from "../../../../../../config/prisma.js";
import { redisClient } from "../../../../../../config/redis.js";
import { logger } from "../../../../../../lib/logger.js";
import { ImportCacheService } from "../../../../../../lib/utils/import.cache.js";
import { normalizeSlug } from "../../../../../../lib/utils/normalize-slug.js";
import {
    bulkUpsertSuppliers,
    chunkArray,
    type BulkSupplierRow,
} from "../bulk/bulk.upsert.js";
import {
    SupplierImportJobPayloadSchema,
    type SupplierImportJobPayload,
    type SupplierImportJobResult,
    type SupplierImportPreviewRow,
} from "../import.schema.js";

const PREFIX = "supplier:import";
const IS_FRAGRANCE = false;

export async function processSupplierImportJob(
    job: Job<SupplierImportJobPayload>,
): Promise<SupplierImportJobResult> {
    const { import_id, mode } = SupplierImportJobPayloadSchema.parse(job.data);

    await job.updateProgress(5);

    const cache = await ImportCacheService.get<{
        rows: SupplierImportPreviewRow[];
        total: number;
        valid: number;
        invalid: number;
    }>(PREFIX, import_id);

    if (!cache)
        throw new Error(
            "Cache tidak ditemukan — sesi import mungkin sudah kadaluarsa",
        );
    await ImportCacheService.extendTTL(PREFIX, import_id, 1800);

    await job.updateProgress(10);

    const validRows = cache.rows.filter((r) => r.errors.length === 0);
    if (validRows.length === 0)
        throw new Error("Tidak ada baris valid dalam cache");

    // Dedup by slug (last occurrence wins)
    const rowMap = new Map<string | null, SupplierImportPreviewRow>();
    for (const r of validRows) rowMap.set(r.slug, r);
    const rowsToProcess = Array.from(rowMap.values());

    // Resolve slugs for rows that didn't supply one
    for (const r of rowsToProcess) {
        if (!r.slug) {
            r.slug = normalizeSlug(r.name);
        }
    }

    await job.updateProgress(20);

    // Batch buildCode for rows without a code — group by prefix, N_prefix queries
    const rowsNeedCode = rowsToProcess.filter((r) => !r.code);
    const prefixGroups = new Map<string, SupplierImportPreviewRow[]>();
    for (const r of rowsNeedCode) {
        const prefix = r.name
            .replace(/[^A-Za-z0-9]/g, "")
            .slice(0, 5)
            .padEnd(5, "X")
            .toUpperCase();
        if (!prefixGroups.has(prefix)) prefixGroups.set(prefix, []);
        prefixGroups.get(prefix)!.push(r);
    }

    for (const [prefix, group] of prefixGroups) {
        const existing = await prisma.supplier.findMany({
            where: { code: { startsWith: `SUP-${prefix}-` } },
            select: { code: true },
        });
        let maxSeq = existing.reduce((max, s) => {
            const seq = parseInt(s.code.slice(-4), 10);
            return isNaN(seq) ? max : Math.max(max, seq);
        }, 0);
        for (const r of group) {
            maxSeq++;
            r.code = `SUP-${prefix}-${String(maxSeq).padStart(4, "0")}`;
        }
    }

    // Map to BulkSupplierRow (code + slug guaranteed non-null now)
    const bulkRows: BulkSupplierRow[] = rowsToProcess.map((r) => ({
        slug: r.slug!,
        code: r.code!,
        name: r.name,
        country: r.country,
        phone: r.phone,
        currency: r.currency,
        source: r.source,
        address: r.address,
        addresses: r.address ?? null,
    }));

    await job.updateProgress(35);

    const warnings: string[] = [];
    const counters = { created: 0, updated: 0, skipped: 0, restored: 0 };
    const chunks = chunkArray(bulkRows, 500);

    for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i]!;
        const { upserted, skipped, restored, chunkWarnings } =
            await prisma.$transaction(
                async (tx) =>
                    bulkUpsertSuppliers(tx, chunk, mode, IS_FRAGRANCE),
                { maxWait: 60_000, timeout: 120_000 },
            );

        counters.created += upserted.filter((r) => r.op === "insert").length;
        counters.updated += upserted.filter((r) => r.op === "update").length;
        counters.skipped += skipped;
        counters.restored += restored;
        warnings.push(...chunkWarnings);

        await job.updateProgress(
            35 + Math.floor(((i + 1) / chunks.length) * 55),
        );
    }

    await ImportCacheService.remove(PREFIX, import_id);
    await redisClient.del(`${PREFIX}:lock:${import_id}`);

    return {
        import_id,
        total: cache.total,
        ...counters,
        warnings: warnings.slice(0, 100),
    };
}

export const createSupplierImportWorker = () => {
    const worker = new Worker<
        SupplierImportJobPayload,
        SupplierImportJobResult
    >(QUEUES.SUPPLIER_IMPORT, async (job) => processSupplierImportJob(job), {
        connection: bullConnection,
        concurrency: 1,
        lockDuration: 60_000,
    });

    worker.on("error", (err) => {
        logger.error(`Worker error on queue '${QUEUES.SUPPLIER_IMPORT}'`, {
            error: err.message,
        });
    });

    return worker;
};
```

**Note on BulkSupplierRow mapping:** `SupplierImportPreviewRow` uses `address` field; `BulkSupplierRow` extends it but the `bulkUpsertSuppliers` expects `addresses` (DB column name). Check: the bulk.upsert.ts uses `r.addresses` — fix `BulkSupplierRow` to use `addresses: string | null` instead of `address`. Update the schema type accordingly.

Actually, looking at the Prisma model, the column is `addresses String?`. So both the preview row and the bulk row should use `addresses`. Fix the schema in Task 1:

In `SupplierImportPreviewRow`, use `addresses: string | null` (not `address`). The CSV header is `ADDRESS` but the preview row field should be `addresses` to match the DB column. Update `SUPPLIER_IMPORT_HEADERS.address = "ADDRESS"` stays as the CSV key, but `SupplierImportPreviewRow.addresses` is the mapped field name.

- [ ] **Step 3: Fix SupplierImportPreviewRow field name — use `addresses` not `address`**

Edit `src/modules/application/suppliers/import/import.schema.ts`:

Change `SupplierImportPreviewRow`:

```ts
export type SupplierImportPreviewRow = {
    slug: string | null;
    code: string | null;
    name: string;
    country: string | null;
    phone: string | null;
    currency: "IDR" | "USD" | "CNY" | "EUR";
    source: "LOCAL" | "IMPORT";
    addresses: string | null; // ← was "address", matches DB column
    errors: string[];
};
```

- [ ] **Step 4: Fix worker mapping to use `addresses`**

In `supplier-import.worker.ts`, update the `bulkRows` map:

```ts
const bulkRows: BulkSupplierRow[] = rowsToProcess.map((r) => ({
    slug: r.slug!,
    code: r.code!,
    name: r.name,
    country: r.country,
    phone: r.phone,
    currency: r.currency,
    source: r.source,
    addresses: r.addresses,
}));
```

And fix `BulkSupplierRow` in `bulk/bulk.upsert.ts`:

```ts
export type BulkSupplierRow = Omit<SupplierImportPreviewRow, "errors"> & {
    code: string; // guaranteed non-null
    slug: string; // guaranteed non-null
};
```

(`SupplierImportPreviewRow` now uses `addresses`, so `BulkSupplierRow` inherits it correctly.)

- [ ] **Step 5: Register workers in src/worker.ts**

Add after the `rmImportWorker` block (before `bootstrapActivityLogCleanup`):

```ts
import { createSupplierImportWorker } from "./modules/application/suppliers/import/queue/supplier-import.worker.js";
import { createSupplierFragranceImportWorker } from "./modules/application/suppliers/fragrance/import/queue/supplier-fragrance-import.worker.js";
```

And at the bottom (before `bootstrapActivityLogCleanup`):

```ts
const supplierImportWorker = createSupplierImportWorker();
supplierImportWorker.on("error", (err) =>
    logger.error(`Worker error on queue '${QUEUES.SUPPLIER_IMPORT}'`, {
        error: err.message,
    }),
);
workers.push(supplierImportWorker);
logger.info(`Registered worker for queue: ${QUEUES.SUPPLIER_IMPORT}`);

const supplierFragranceImportWorker = createSupplierFragranceImportWorker();
supplierFragranceImportWorker.on("error", (err) =>
    logger.error(
        `Worker error on queue '${QUEUES.SUPPLIER_FRAGRANCE_IMPORT}'`,
        { error: err.message },
    ),
);
workers.push(supplierFragranceImportWorker);
logger.info(`Registered worker for queue: ${QUEUES.SUPPLIER_FRAGRANCE_IMPORT}`);
```

**Note:** `createSupplierFragranceImportWorker` is created in Task 6. Because `worker.ts` imports it, TypeScript will error until Task 6 is complete. Either create a stub in Task 3 or skip the fragrance import in worker.ts until Task 6. Recommended: add only the supplier (non-fragrance) worker in Task 3, add fragrance worker in Task 6.

So in Task 3 only add:

```ts
// In worker.ts imports section:
import { createSupplierImportWorker } from "./modules/application/suppliers/import/queue/supplier-import.worker.js";

// After rmImportWorker block:
const supplierImportWorker = createSupplierImportWorker();
supplierImportWorker.on("error", (err) =>
    logger.error(`Worker error on queue '${QUEUES.SUPPLIER_IMPORT}'`, {
        error: err.message,
    }),
);
workers.push(supplierImportWorker);
logger.info(`Registered worker for queue: ${QUEUES.SUPPLIER_IMPORT}`);
```

- [ ] **Step 6: Verify tsc**

```bash
cd /Users/mandalika/Documents/api && rtk tsc --noEmit 2>&1 | head -30
```

Expected: no errors.

- [ ] **Step 7: Commit**

```bash
rtk git add \
  src/modules/application/suppliers/import/queue/supplier-import.queue.ts \
  src/modules/application/suppliers/import/queue/supplier-import.worker.ts \
  src/modules/application/suppliers/import/import.schema.ts \
  src/modules/application/suppliers/import/bulk/bulk.upsert.ts \
  src/worker.ts
rtk git commit -m "feat(supplier-import): add queue, worker, bulk upsert + register in worker.ts"
```

---

### Task 4: Non-Fragrance Service (TDD)

**Files:**

- Create: `src/modules/application/suppliers/import/import.service.ts`
- Create: `src/test/suppliers/import/import.service.test.ts`

**Interfaces:**

- Consumes: `SUPPLIER_IMPORT_HEADERS`, `SupplierImportRowSchema`, `ResponseSupplierImportPreviewDTO`, `ResponseEnqueueSupplierImportDTO`, `ResponseSupplierImportStatusDTO` from `./import.schema.js`; `ParseXLSX` from `lib/excel.js`; `ImportCacheService` from `lib/utils/import.cache.js`; `redisClient` from `config/redis.js`; `enqueueSupplierImport`, `supplierImportQueue` from `./queue/supplier-import.queue.js`
- Produces:
    - `preview(buffer: Buffer): Promise<ResponseSupplierImportPreviewDTO>`
    - `getPreview(importId: string): Promise<ResponseSupplierImportPreviewDTO>`
    - `execute(importId: string, mode: ImportMode): Promise<ResponseEnqueueSupplierImportDTO>`
    - `getStatus(importId: string): Promise<ResponseSupplierImportStatusDTO>`
    - `IMPORT_MAX_ROWS: number` (exported for test)

**Preview logic:**

1. ParseXLSX → rawRows; if ≤ 1 row → throw BadRequestError
2. Extract headers (row 0), validate required headers (SLUG, NAME) present
3. If rows > IMPORT_MAX_ROWS → throw PayloadTooLargeError
4. For each data row: build rowObj keyed by header, safeParse, accumulate previewRows
5. Within-file slug dedup: track `slugSeenAt: Map<string, number>` — if slug already seen, mark current row error "SLUG duplikat dalam file"
6. Within-file phone dedup: track `phoneToSlugMap: Map<string, string>` — if phone seen by different slug, mark current row error "Nomor telepon duplikat dalam file"
7. DB batch checks on slugs: for slugs in file, lookup existing for phone conflict detection (phone in DB owned by different slug → error)
8. DB phone check: collect all phones in file, lookup `prisma.supplier.findMany({ where: { phone: { in: phones } } })` — if phone found AND slug doesn't match → mark error
9. Import cache save, return DTO

- [ ] **Step 1: Write failing tests first**

```ts
// src/test/suppliers/import/import.service.test.ts
import { describe, expect, test, beforeEach, spyOn } from "bun:test";
import {
    preview,
    getPreview,
    execute,
    getStatus,
    IMPORT_MAX_ROWS,
} from "../../../../modules/application/suppliers/import/import.service.js";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";
import { redisClient } from "../../../../config/redis.js";
import { supplierImportQueue } from "../../../../modules/application/suppliers/import/queue/supplier-import.queue.js";
import * as excel from "../../../../lib/excel.js";

const IMPORT_ID = "11111111-2222-3333-4444-555555555555";

describe("Supplier Import Service", () => {
    beforeEach(() => {
        spyOn(excel, "ParseXLSX").mockRestore();
        spyOn(ImportCacheService, "save").mockRestore();
        spyOn(ImportCacheService, "get").mockRestore();
        spyOn(redisClient, "set").mockRestore();
        spyOn(redisClient, "del").mockRestore();
        spyOn(supplierImportQueue, "add").mockRestore();
        spyOn(supplierImportQueue, "getJob").mockRestore();
    });

    test("preview happy path: parses buffer, validates rows, caches result", async () => {
        const mockRows = [
            [
                "SLUG",
                "CODE",
                "NAME",
                "COUNTRY",
                "PHONE",
                "CURRENCY",
                "SOURCE",
                "ADDRESS",
            ],
            [
                "supplier-abc",
                "SUP-ABCDE-0001",
                "PT ABC",
                "Indonesia",
                "0811111111",
                "IDR",
                "LOCAL",
                "Jl. Test 1",
            ],
        ];
        spyOn(excel, "ParseXLSX").mockResolvedValueOnce(mockRows);
        const saveSpy = spyOn(ImportCacheService, "save").mockResolvedValueOnce(
            undefined,
        );

        const res = await preview(Buffer.from("dummy"));

        expect(res.total).toBe(1);
        expect(res.valid).toBe(1);
        expect(res.invalid).toBe(0);
        expect(res.rows[0]!.name).toBe("PT ABC");
        expect(res.rows[0]!.slug).toBe("supplier-abc");
        expect(saveSpy).toHaveBeenCalled();
    });

    test("preview handles invalid row: missing NAME", async () => {
        const mockRows = [
            ["SLUG", "CODE", "NAME", "COUNTRY"],
            ["supplier-xyz", "SUP-ABCDE-0001", "", "Indonesia"],
        ];
        spyOn(excel, "ParseXLSX").mockResolvedValueOnce(mockRows);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

        const res = await preview(Buffer.from("dummy"));

        expect(res.total).toBe(1);
        expect(res.valid).toBe(0);
        expect(res.invalid).toBe(1);
        expect(res.rows[0]!.errors.length).toBeGreaterThan(0);
    });

    test("preview throws BadRequestError when file is empty or header only", async () => {
        spyOn(excel, "ParseXLSX").mockResolvedValueOnce([["SLUG", "NAME"]]);
        await expect(preview(Buffer.from("dummy"))).rejects.toThrow(
            /hanya berisi header/i,
        );
    });

    test("preview throws BadRequestError when required header NAME is missing", async () => {
        spyOn(excel, "ParseXLSX").mockResolvedValueOnce([
            ["SLUG", "CODE", "COUNTRY"],
            ["supplier-abc", "SUP-ABCDE-0001", "Indonesia"],
        ]);
        await expect(preview(Buffer.from("dummy"))).rejects.toThrow(
            /Header wajib 'NAME'/i,
        );
    });

    test("preview throws PayloadTooLargeError when rows > IMPORT_MAX_ROWS", async () => {
        const header = ["SLUG", "NAME"];
        const dummyRows: string[][] = [header];
        for (let i = 0; i < IMPORT_MAX_ROWS + 1; i++) {
            dummyRows.push([`supplier-${i}`, `Supplier ${i}`]);
        }
        spyOn(excel, "ParseXLSX").mockResolvedValueOnce(dummyRows);
        await expect(preview(Buffer.from("dummy"))).rejects.toThrow(
            /Maksimal data import/i,
        );
    });

    test("preview marks duplicate SLUG within file as error", async () => {
        const mockRows = [
            ["SLUG", "NAME"],
            ["dup-slug", "PT ABC"],
            ["dup-slug", "PT DEF"],
        ];
        spyOn(excel, "ParseXLSX").mockResolvedValueOnce(mockRows);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

        const res = await preview(Buffer.from("dummy"));
        const dupRow = res.rows.find((r) =>
            r.errors.some((e) => /duplikat/i.test(e)),
        );
        expect(dupRow).toBeDefined();
    });

    test("preview marks duplicate PHONE within file (different slug) as error", async () => {
        const mockRows = [
            ["SLUG", "NAME", "PHONE"],
            ["slug-a", "PT ABC", "0811111111"],
            ["slug-b", "PT DEF", "0811111111"],
        ];
        spyOn(excel, "ParseXLSX").mockResolvedValueOnce(mockRows);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

        const res = await preview(Buffer.from("dummy"));
        const dupRow = res.rows.find((r) =>
            r.errors.some((e) => /telepon.*duplikat/i.test(e)),
        );
        expect(dupRow).toBeDefined();
    });

    test("getPreview returns cached preview DTO", async () => {
        const mockCache = {
            import_id: IMPORT_ID,
            total: 1,
            valid: 1,
            invalid: 0,
            rows: [],
            createdAt: Date.now(),
        };
        spyOn(ImportCacheService, "get").mockResolvedValueOnce(mockCache);

        const res = await getPreview(IMPORT_ID);
        expect(res).toEqual(mockCache);
    });

    test("getPreview throws NotFoundError when cache is missing", async () => {
        spyOn(ImportCacheService, "get").mockResolvedValueOnce(null);
        await expect(getPreview(IMPORT_ID)).rejects.toThrow(/tidak ditemukan/i);
    });

    test("execute acquires lock, checks cache, enqueues job", async () => {
        spyOn(redisClient, "set").mockResolvedValueOnce("OK");
        spyOn(ImportCacheService, "get").mockResolvedValueOnce({
            valid: 3,
        } as any);
        spyOn(supplierImportQueue, "add").mockResolvedValueOnce({} as any);

        const res = await execute(IMPORT_ID, "update");

        expect(res.state).toBe("queued");
        expect(res.jobId).toBe(IMPORT_ID);
    });

    test("execute throws ConflictError when lock conflict", async () => {
        spyOn(redisClient, "set").mockResolvedValueOnce(null);
        await expect(execute(IMPORT_ID, "update")).rejects.toThrow(/berjalan/i);
    });

    test("execute throws BadRequestError and releases lock when cache missing", async () => {
        spyOn(redisClient, "set").mockResolvedValueOnce("OK");
        spyOn(ImportCacheService, "get").mockResolvedValueOnce(null);
        const delSpy = spyOn(redisClient, "del").mockResolvedValueOnce(1);

        await expect(execute(IMPORT_ID, "update")).rejects.toThrow(
            /tidak valid/i,
        );
        expect(delSpy).toHaveBeenCalled();
    });

    test("getStatus returns job DTO", async () => {
        const mockJob = {
            getState: () => Promise.resolve("completed"),
            progress: 100,
            returnvalue: {
                import_id: IMPORT_ID,
                total: 5,
                created: 5,
                updated: 0,
                skipped: 0,
                restored: 0,
                warnings: [],
            },
            failedReason: undefined,
            attemptsMade: 1,
        } as any;
        spyOn(supplierImportQueue, "getJob").mockResolvedValueOnce(mockJob);

        const res = await getStatus(IMPORT_ID);
        expect(res.state).toBe("completed");
        expect(res.progress).toBe(100);
    });

    test("getStatus throws NotFoundError when job missing", async () => {
        spyOn(supplierImportQueue, "getJob").mockResolvedValueOnce(undefined);
        await expect(getStatus(IMPORT_ID)).rejects.toThrow(/tidak ditemukan/i);
    });
});
```

- [ ] **Step 2: Run tests — expect all to fail (service not yet created)**

```bash
cd /Users/mandalika/Documents/api && bun test src/test/suppliers/import/import.service.test.ts 2>&1 | tail -20
```

Expected: FAIL — module not found or function not defined.

- [ ] **Step 3: Create import.service.ts**

```ts
// src/modules/application/suppliers/import/import.service.ts
import prisma from "../../../../../config/prisma.js";
import { redisClient } from "../../../../../config/redis.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import { ParseXLSX } from "../../../../../lib/excel.js";
import {
    BadRequestError,
    NotFoundError,
    ConflictError,
    PayloadTooLargeError,
} from "../../../../../lib/errors.js";
import {
    enqueueSupplierImport,
    supplierImportQueue,
} from "./queue/supplier-import.queue.js";
import {
    SUPPLIER_IMPORT_HEADERS,
    SupplierImportRowSchema,
    type SupplierImportPreviewRow,
    type ResponseSupplierImportPreviewDTO,
    type ResponseEnqueueSupplierImportDTO,
    type ResponseSupplierImportStatusDTO,
    type ImportMode,
    type ImportJobState,
} from "./import.schema.js";

const PREFIX = "supplier:import";
export const IMPORT_MAX_ROWS = 10_000;

export const preview = async (
    buffer: Buffer,
): Promise<ResponseSupplierImportPreviewDTO> => {
    const rawRows = await ParseXLSX(buffer);
    if (rawRows.length <= 1) {
        throw new BadRequestError("File kosong atau hanya berisi header");
    }

    const headers = rawRows[0]!.map((h) => String(h).toUpperCase().trim());
    const requiredKeys = [SUPPLIER_IMPORT_HEADERS.name];
    for (const key of requiredKeys) {
        if (!headers.includes(key)) {
            throw new BadRequestError(`Header wajib '${key}' tidak ditemukan`);
        }
    }

    const colIdx = {
        slug: headers.indexOf(SUPPLIER_IMPORT_HEADERS.slug),
        code: headers.indexOf(SUPPLIER_IMPORT_HEADERS.code),
        name: headers.indexOf(SUPPLIER_IMPORT_HEADERS.name),
        country: headers.indexOf(SUPPLIER_IMPORT_HEADERS.country),
        phone: headers.indexOf(SUPPLIER_IMPORT_HEADERS.phone),
        currency: headers.indexOf(SUPPLIER_IMPORT_HEADERS.currency),
        source: headers.indexOf(SUPPLIER_IMPORT_HEADERS.source),
        address: headers.indexOf(SUPPLIER_IMPORT_HEADERS.address),
    };

    const dataRows = rawRows.slice(1);
    if (dataRows.length > IMPORT_MAX_ROWS) {
        throw new PayloadTooLargeError(
            `Maksimal data import adalah ${IMPORT_MAX_ROWS} baris`,
        );
    }

    const previewRows: SupplierImportPreviewRow[] = [];
    const slugSeenAt = new Map<string, number>(); // slug → first row index
    const phoneToSlug = new Map<string, string>(); // phone → slug of first occurrence

    for (const r of dataRows) {
        const cells = r as string[];
        if (cells.every((c) => !String(c ?? "").trim())) continue;

        const rowObj = {
            [SUPPLIER_IMPORT_HEADERS.slug]:
                colIdx.slug >= 0 ? cells[colIdx.slug] : undefined,
            [SUPPLIER_IMPORT_HEADERS.code]:
                colIdx.code >= 0 ? cells[colIdx.code] : undefined,
            [SUPPLIER_IMPORT_HEADERS.name]:
                colIdx.name >= 0 ? cells[colIdx.name] : "",
            [SUPPLIER_IMPORT_HEADERS.country]:
                colIdx.country >= 0 ? cells[colIdx.country] : undefined,
            [SUPPLIER_IMPORT_HEADERS.phone]:
                colIdx.phone >= 0 ? cells[colIdx.phone] : undefined,
            [SUPPLIER_IMPORT_HEADERS.currency]:
                colIdx.currency >= 0 ? cells[colIdx.currency] : undefined,
            [SUPPLIER_IMPORT_HEADERS.source]:
                colIdx.source >= 0 ? cells[colIdx.source] : undefined,
            [SUPPLIER_IMPORT_HEADERS.address]:
                colIdx.address >= 0 ? cells[colIdx.address] : undefined,
        };

        const parsed = SupplierImportRowSchema.safeParse(rowObj);
        const errors: string[] = [];

        let previewRow: SupplierImportPreviewRow;

        if (!parsed.success) {
            errors.push(...parsed.error.issues.map((i) => i.message));
            previewRow = {
                slug:
                    (rowObj[SUPPLIER_IMPORT_HEADERS.slug] as
                        | string
                        | undefined) ?? null,
                code:
                    (rowObj[SUPPLIER_IMPORT_HEADERS.code] as
                        | string
                        | undefined) ?? null,
                name:
                    (rowObj[SUPPLIER_IMPORT_HEADERS.name] as
                        | string
                        | undefined) ?? "",
                country: null,
                phone: null,
                currency: "IDR",
                source: "LOCAL",
                addresses: null,
                errors,
            };
        } else {
            const d = parsed.data;
            previewRow = {
                slug: d[SUPPLIER_IMPORT_HEADERS.slug] ?? null,
                code: d[SUPPLIER_IMPORT_HEADERS.code] ?? null,
                name: d[SUPPLIER_IMPORT_HEADERS.name],
                country: d[SUPPLIER_IMPORT_HEADERS.country] ?? null,
                phone: d[SUPPLIER_IMPORT_HEADERS.phone] ?? null,
                currency: d[SUPPLIER_IMPORT_HEADERS.currency] ?? "IDR",
                source: d[SUPPLIER_IMPORT_HEADERS.source] ?? "LOCAL",
                addresses: d[SUPPLIER_IMPORT_HEADERS.address] ?? null,
                errors: [],
            };
        }

        previewRows.push(previewRow);
    }

    // Within-file slug dedup
    for (let i = 0; i < previewRows.length; i++) {
        const row = previewRows[i]!;
        if (!row.slug) continue;
        if (slugSeenAt.has(row.slug)) {
            row.errors.push(
                `SLUG "${row.slug}" duplikat dalam file (baris ${slugSeenAt.get(row.slug)! + 2} sudah menggunakan slug ini)`,
            );
        } else {
            slugSeenAt.set(row.slug, i);
        }
    }

    // Within-file phone dedup
    for (const row of previewRows) {
        if (!row.phone) continue;
        const ownerSlug = phoneToSlug.get(row.phone);
        if (ownerSlug === undefined) {
            phoneToSlug.set(row.phone, row.slug ?? row.name);
        } else if (ownerSlug !== (row.slug ?? row.name)) {
            row.errors.push(`Nomor telepon "${row.phone}" duplikat dalam file`);
        }
    }

    // DB phone conflict check: phones in file already used by different supplier in DB
    const phonesInFile = [
        ...new Set(previewRows.filter((r) => r.phone).map((r) => r.phone!)),
    ];
    if (phonesInFile.length > 0) {
        const existingByPhone = await prisma.supplier.findMany({
            where: { phone: { in: phonesInFile }, deleted_at: null },
            select: { phone: true, slug: true },
        });
        const phoneToDbSlug = new Map(
            existingByPhone.map((s) => [s.phone!, s.slug]),
        );

        for (const row of previewRows) {
            if (!row.phone) continue;
            const dbSlug = phoneToDbSlug.get(row.phone);
            if (dbSlug && dbSlug !== row.slug) {
                row.errors.push(
                    `Nomor telepon "${row.phone}" sudah digunakan supplier lain (slug: ${dbSlug})`,
                );
            }
        }
    }

    const totalCount = previewRows.length;
    const validCount = previewRows.filter((r) => r.errors.length === 0).length;
    const invalidCount = totalCount - validCount;

    const importId = crypto.randomUUID();
    const result: ResponseSupplierImportPreviewDTO = {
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
): Promise<ResponseSupplierImportPreviewDTO> => {
    const cache =
        await ImportCacheService.get<ResponseSupplierImportPreviewDTO>(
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
    mode: ImportMode,
): Promise<ResponseEnqueueSupplierImportDTO> => {
    const lockKey = `${PREFIX}:lock:${importId}`;
    const locked = await redisClient.set(lockKey, "1", "EX", 1800, "NX");
    if (!locked) {
        throw new ConflictError("Proses import sedang berjalan");
    }

    try {
        const cache =
            await ImportCacheService.get<ResponseSupplierImportPreviewDTO>(
                PREFIX,
                importId,
            );
        if (!cache || cache.valid <= 0) {
            throw new BadRequestError(
                "Data preview tidak valid atau sudah kadaluwarsa",
            );
        }

        await enqueueSupplierImport(importId, mode);

        return { import_id: importId, jobId: importId, state: "queued" };
    } catch (err) {
        await redisClient.del(lockKey);
        throw err;
    }
};

export const getStatus = async (
    importId: string,
): Promise<ResponseSupplierImportStatusDTO> => {
    const job = await supplierImportQueue.getJob(importId);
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

- [ ] **Step 4: Run tests — expect pass**

```bash
cd /Users/mandalika/Documents/api && bun test src/test/suppliers/import/import.service.test.ts 2>&1 | tail -20
```

Expected: all tests pass.

- [ ] **Step 5: Verify tsc**

```bash
cd /Users/mandalika/Documents/api && rtk tsc --noEmit 2>&1 | head -30
```

Expected: no new errors.

- [ ] **Step 6: Commit**

```bash
rtk git add \
  src/modules/application/suppliers/import/import.service.ts \
  src/test/suppliers/import/import.service.test.ts
rtk git commit -m "feat(supplier-import): add import service + unit tests (TDD)"
```

---

### Task 5: Non-Fragrance Controller + Route + Mount

**Files:**

- Create: `src/modules/application/suppliers/import/import.controller.ts`
- Create: `src/modules/application/suppliers/import/import.route.ts`
- Modify: `src/modules/application/suppliers/supplier.route.ts`

**Interfaces:**

- Consumes: `preview`, `getPreview`, `execute`, `getStatus` from `./import.service.js`; `RequestSupplierImportSchema`, `ParamSupplierImportSchema` from `./import.schema.js`
- Produces: HTTP endpoints mounted at `/api/app/suppliers/import/*`

**Perm mapping:**

- POST /preview → `supplier:read`
- GET /preview/:import_id → `supplier:read`
- POST /execute → `supplier:create`
- GET /status/:import_id → `supplier:read`

- [ ] **Step 1: Create import.controller.ts**

```ts
// src/modules/application/suppliers/import/import.controller.ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { BadRequestError } from "../../../../../lib/errors.js";
import * as importService from "./import.service.js";
import type {
    RequestSupplierImportDTO,
    ParamSupplierImportDTO,
} from "./import.schema.js";

const ALLOWED_XLSX_MIME = [
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.ms-excel",
];
const MAX_FILE_BYTES = 10 * 1024 * 1024;

export const previewHandler = async (c: Context) => {
    const body = await c.req.parseBody();
    const file = body["file"];
    if (!file || !(file instanceof File)) {
        throw new BadRequestError(
            "File wajib diunggah dalam form-data dengan key 'file'",
        );
    }
    if (!ALLOWED_XLSX_MIME.includes(file.type)) {
        throw new BadRequestError(
            "Format file tidak valid. Hanya .xlsx yang diterima",
        );
    }
    if (file.size > MAX_FILE_BYTES) {
        throw new BadRequestError("Ukuran file melebihi batas 10 MB");
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    const data = await importService.preview(buffer);
    return sendSuccess(c, data, 201);
};

export const getPreviewHandler = async (c: Context) => {
    const { import_id } = getValidated<ParamSupplierImportDTO>(c, "param");
    const data = await importService.getPreview(import_id);
    return sendSuccess(c, data, 200);
};

export const executeHandler = async (c: Context) => {
    const { import_id, mode } = getValidated<RequestSupplierImportDTO>(
        c,
        "json",
    );
    const data = await importService.execute(import_id, mode ?? "update");
    await logActivity(
        c,
        "CREATE",
        `Enqueued supplier import ${import_id} mode=${mode ?? "update"}`,
    );
    return sendSuccess(c, data, 202);
};

export const getStatusHandler = async (c: Context) => {
    const { import_id } = getValidated<ParamSupplierImportDTO>(c, "param");
    const data = await importService.getStatus(import_id);
    return sendSuccess(c, data, 200);
};
```

- [ ] **Step 2: Create import.route.ts**

```ts
// src/modules/application/suppliers/import/import.route.ts
import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import {
    RequestSupplierImportSchema,
    ParamSupplierImportSchema,
} from "./import.schema.js";
import {
    previewHandler,
    getPreviewHandler,
    executeHandler,
    getStatusHandler,
} from "./import.controller.js";
import type { RequestUser } from "../../../../../types/index.js";

const importRoute = new Hono<{ Variables: { user: RequestUser } }>();

importRoute.post("/preview", requirePerm("supplier:read"), previewHandler);

importRoute.get(
    "/preview/:import_id",
    requirePerm("supplier:read"),
    validate("param", ParamSupplierImportSchema),
    getPreviewHandler,
);

importRoute.post(
    "/execute",
    requirePerm("supplier:create"),
    validate("json", RequestSupplierImportSchema),
    executeHandler,
);

importRoute.get(
    "/status/:import_id",
    requirePerm("supplier:read"),
    validate("param", ParamSupplierImportSchema),
    getStatusHandler,
);

export default importRoute;
```

- [ ] **Step 3: Mount in supplier.route.ts**

Add import and mount BEFORE `/:slug` dynamic routes. Add this after the `fragranceRoute` mount:

```ts
// Add import at top of file:
import importRoute from "./import/import.route.js";

// Add after fragranceRoute mount (before static /trash/clean route):
supplierRoute.route("/import", importRoute);
```

Final route registration order in `supplier.route.ts`:

1. `/fragrance` (already there)
2. `/import` (new)
3. `/` GET list
4. `/` POST create
5. `/trash/clean` DELETE
6. `/:slug` GET detail
7. `/:slug` PUT update
8. `/:slug` DELETE soft-delete
9. `/:slug/restore` POST restore

- [ ] **Step 4: Verify tsc**

```bash
cd /Users/mandalika/Documents/api && rtk tsc --noEmit 2>&1 | head -30
```

Expected: no errors.

- [ ] **Step 5: Commit**

```bash
rtk git add \
  src/modules/application/suppliers/import/import.controller.ts \
  src/modules/application/suppliers/import/import.route.ts \
  src/modules/application/suppliers/supplier.route.ts
rtk git commit -m "feat(supplier-import): add controller + route + mount at /suppliers/import"
```

---

### Task 6: Fragrance Import — Schema + Bulk + Queue + Worker

**Files:**

- Create: `src/modules/application/suppliers/fragrance/import/import.schema.ts`
- Create: `src/modules/application/suppliers/fragrance/import/bulk/bulk.upsert.ts`
- Create: `src/modules/application/suppliers/fragrance/import/queue/supplier-fragrance-import.queue.ts`
- Create: `src/modules/application/suppliers/fragrance/import/queue/supplier-fragrance-import.worker.ts`
- Modify: `src/worker.ts` (add fragrance worker)

**Key difference from non-fragrance:**

- Queue: `QUEUES.SUPPLIER_FRAGRANCE_IMPORT`
- PREFIX: `"supplier:fragrance:import"`
- IS_FRAGRANCE: `true` hardcoded in worker
- All other logic identical

- [ ] **Step 1: Create fragrance import.schema.ts (re-export from non-fragrance)**

The schema types are identical. Re-export with renamed types for clarity.

```ts
// src/modules/application/suppliers/fragrance/import/import.schema.ts
export {
    SUPPLIER_IMPORT_HEADERS,
    SupplierImportRowSchema,
    RequestSupplierImportSchema,
    ParamSupplierImportSchema,
    SupplierImportJobPayloadSchema,
} from "../../import/import.schema.js";
export type {
    SupplierImportRowDTO,
    RequestSupplierImportDTO,
    ParamSupplierImportDTO,
    SupplierImportJobPayloadDTO,
    SupplierImportJobPayload,
    ImportMode,
    ImportJobState,
    SupplierImportPreviewRow,
    ResponseSupplierImportDTO,
    ResponseSupplierImportPreviewDTO,
    ResponseEnqueueSupplierImportDTO,
    SupplierImportJobResult,
    ResponseSupplierImportStatusDTO,
} from "../../import/import.schema.js";
```

- [ ] **Step 2: Create fragrance bulk/bulk.upsert.ts (re-export from non-fragrance)**

Logic is identical — `isFragrance` is passed as param so same function handles both.

```ts
// src/modules/application/suppliers/fragrance/import/bulk/bulk.upsert.ts
export {
    chunkArray,
    bulkUpsertSuppliers,
} from "../../../import/bulk/bulk.upsert.js";
export type {
    BulkSupplierRow,
    BulkUpsertSupplierResult,
} from "../../../import/bulk/bulk.upsert.js";
```

- [ ] **Step 3: Create fragrance queue file**

```ts
// src/modules/application/suppliers/fragrance/import/queue/supplier-fragrance-import.queue.ts
import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../../config/queue.js";
import type { SupplierImportJobPayload, ImportMode } from "../import.schema.js";

export const supplierFragranceImportQueue = new Queue<SupplierImportJobPayload>(
    QUEUES.SUPPLIER_FRAGRANCE_IMPORT,
    { connection: bullConnection },
);

export const enqueueSupplierFragranceImport = async (
    importId: string,
    mode: ImportMode,
): Promise<void> => {
    await supplierFragranceImportQueue.add(
        "supplier-fragrance-import",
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

- [ ] **Step 4: Create fragrance worker file**

```ts
// src/modules/application/suppliers/fragrance/import/queue/supplier-fragrance-import.worker.ts
import { Worker, type Job } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../../config/queue.js";
import prisma from "../../../../../../../config/prisma.js";
import { redisClient } from "../../../../../../../config/redis.js";
import { logger } from "../../../../../../../lib/logger.js";
import { ImportCacheService } from "../../../../../../../lib/utils/import.cache.js";
import { normalizeSlug } from "../../../../../../../lib/utils/normalize-slug.js";
import {
    bulkUpsertSuppliers,
    chunkArray,
    type BulkSupplierRow,
} from "../bulk/bulk.upsert.js";
import {
    SupplierImportJobPayloadSchema,
    type SupplierImportJobPayload,
    type SupplierImportJobResult,
    type SupplierImportPreviewRow,
} from "../import.schema.js";

const PREFIX = "supplier:fragrance:import";
const IS_FRAGRANCE = true;

export async function processSupplierFragranceImportJob(
    job: Job<SupplierImportJobPayload>,
): Promise<SupplierImportJobResult> {
    const { import_id, mode } = SupplierImportJobPayloadSchema.parse(job.data);

    await job.updateProgress(5);

    const cache = await ImportCacheService.get<{
        rows: SupplierImportPreviewRow[];
        total: number;
        valid: number;
        invalid: number;
    }>(PREFIX, import_id);

    if (!cache)
        throw new Error(
            "Cache tidak ditemukan — sesi import mungkin sudah kadaluarsa",
        );
    await ImportCacheService.extendTTL(PREFIX, import_id, 1800);

    await job.updateProgress(10);

    const validRows = cache.rows.filter((r) => r.errors.length === 0);
    if (validRows.length === 0)
        throw new Error("Tidak ada baris valid dalam cache");

    // Dedup by slug (last occurrence wins)
    const rowMap = new Map<string | null, SupplierImportPreviewRow>();
    for (const r of validRows) rowMap.set(r.slug, r);
    const rowsToProcess = Array.from(rowMap.values());

    for (const r of rowsToProcess) {
        if (!r.slug) r.slug = normalizeSlug(r.name);
    }

    await job.updateProgress(20);

    // Batch buildCode for rows without code
    const rowsNeedCode = rowsToProcess.filter((r) => !r.code);
    const prefixGroups = new Map<string, SupplierImportPreviewRow[]>();
    for (const r of rowsNeedCode) {
        const prefix = r.name
            .replace(/[^A-Za-z0-9]/g, "")
            .slice(0, 5)
            .padEnd(5, "X")
            .toUpperCase();
        if (!prefixGroups.has(prefix)) prefixGroups.set(prefix, []);
        prefixGroups.get(prefix)!.push(r);
    }

    for (const [prefix, group] of prefixGroups) {
        const existing = await prisma.supplier.findMany({
            where: { code: { startsWith: `SUP-${prefix}-` } },
            select: { code: true },
        });
        let maxSeq = existing.reduce((max, s) => {
            const seq = parseInt(s.code.slice(-4), 10);
            return isNaN(seq) ? max : Math.max(max, seq);
        }, 0);
        for (const r of group) {
            maxSeq++;
            r.code = `SUP-${prefix}-${String(maxSeq).padStart(4, "0")}`;
        }
    }

    const bulkRows: BulkSupplierRow[] = rowsToProcess.map((r) => ({
        slug: r.slug!,
        code: r.code!,
        name: r.name,
        country: r.country,
        phone: r.phone,
        currency: r.currency,
        source: r.source,
        addresses: r.addresses,
    }));

    await job.updateProgress(35);

    const warnings: string[] = [];
    const counters = { created: 0, updated: 0, skipped: 0, restored: 0 };
    const chunks = chunkArray(bulkRows, 500);

    for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i]!;
        const { upserted, skipped, restored, chunkWarnings } =
            await prisma.$transaction(
                async (tx) =>
                    bulkUpsertSuppliers(tx, chunk, mode, IS_FRAGRANCE),
                { maxWait: 60_000, timeout: 120_000 },
            );

        counters.created += upserted.filter((r) => r.op === "insert").length;
        counters.updated += upserted.filter((r) => r.op === "update").length;
        counters.skipped += skipped;
        counters.restored += restored;
        warnings.push(...chunkWarnings);

        await job.updateProgress(
            35 + Math.floor(((i + 1) / chunks.length) * 55),
        );
    }

    await ImportCacheService.remove(PREFIX, import_id);
    await redisClient.del(`${PREFIX}:lock:${import_id}`);

    return {
        import_id,
        total: cache.total,
        ...counters,
        warnings: warnings.slice(0, 100),
    };
}

export const createSupplierFragranceImportWorker = () => {
    const worker = new Worker<
        SupplierImportJobPayload,
        SupplierImportJobResult
    >(
        QUEUES.SUPPLIER_FRAGRANCE_IMPORT,
        async (job) => processSupplierFragranceImportJob(job),
        {
            connection: bullConnection,
            concurrency: 1,
            lockDuration: 60_000,
        },
    );

    worker.on("error", (err) => {
        logger.error(
            `Worker error on queue '${QUEUES.SUPPLIER_FRAGRANCE_IMPORT}'`,
            { error: err.message },
        );
    });

    return worker;
};
```

- [ ] **Step 5: Add fragrance worker to src/worker.ts**

Add import (alongside the non-fragrance import added in Task 3):

```ts
import { createSupplierFragranceImportWorker } from "./modules/application/suppliers/fragrance/import/queue/supplier-fragrance-import.worker.js";
```

Add after `supplierImportWorker` block:

```ts
const supplierFragranceImportWorker = createSupplierFragranceImportWorker();
supplierFragranceImportWorker.on("error", (err) =>
    logger.error(
        `Worker error on queue '${QUEUES.SUPPLIER_FRAGRANCE_IMPORT}'`,
        { error: err.message },
    ),
);
workers.push(supplierFragranceImportWorker);
logger.info(`Registered worker for queue: ${QUEUES.SUPPLIER_FRAGRANCE_IMPORT}`);
```

- [ ] **Step 6: Verify tsc**

```bash
cd /Users/mandalika/Documents/api && rtk tsc --noEmit 2>&1 | head -30
```

Expected: no errors.

- [ ] **Step 7: Commit**

```bash
rtk git add \
  src/modules/application/suppliers/fragrance/import/import.schema.ts \
  src/modules/application/suppliers/fragrance/import/bulk/bulk.upsert.ts \
  src/modules/application/suppliers/fragrance/import/queue/supplier-fragrance-import.queue.ts \
  src/modules/application/suppliers/fragrance/import/queue/supplier-fragrance-import.worker.ts \
  src/worker.ts
rtk git commit -m "feat(supplier-fragrance-import): add schema, bulk, queue, worker + register in worker.ts"
```

---

### Task 7: Fragrance Service + Controller + Route + Mount (TDD)

**Files:**

- Create: `src/modules/application/suppliers/fragrance/import/import.service.ts`
- Create: `src/modules/application/suppliers/fragrance/import/import.controller.ts`
- Create: `src/modules/application/suppliers/fragrance/import/import.route.ts`
- Modify: `src/modules/application/suppliers/fragrance/fragrance.route.ts`
- Create: `src/test/suppliers/fragrance/import/import.service.test.ts`

**Key differences from non-fragrance:**

- PREFIX: `"supplier:fragrance:import"`
- Queue: `supplierFragranceImportQueue`, `enqueueSupplierFragranceImport`
- Perms: `supplier:fragrance:read` (preview/status), `supplier:fragrance:create` (execute)
- Preview DB lookup: filter `is_fragrance: true` for phone conflict check (avoid cross-contamination)

**Note:** Phone conflict check in preview should only look at fragrance suppliers for the fragrance import module — `prisma.supplier.findMany({ where: { phone: { in: phones }, is_fragrance: true, deleted_at: null } })`.

- [ ] **Step 1: Write failing tests**

```ts
// src/test/suppliers/fragrance/import/import.service.test.ts
import { describe, expect, test, beforeEach, spyOn } from "bun:test";
import {
    preview,
    getPreview,
    execute,
    getStatus,
    IMPORT_MAX_ROWS,
} from "../../../../../modules/application/suppliers/fragrance/import/import.service.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import { redisClient } from "../../../../../config/redis.js";
import { supplierFragranceImportQueue } from "../../../../../modules/application/suppliers/fragrance/import/queue/supplier-fragrance-import.queue.js";
import * as excel from "../../../../../lib/excel.js";

const IMPORT_ID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

describe("Supplier Fragrance Import Service", () => {
    beforeEach(() => {
        spyOn(excel, "ParseXLSX").mockRestore();
        spyOn(ImportCacheService, "save").mockRestore();
        spyOn(ImportCacheService, "get").mockRestore();
        spyOn(redisClient, "set").mockRestore();
        spyOn(redisClient, "del").mockRestore();
        spyOn(supplierFragranceImportQueue, "add").mockRestore();
        spyOn(supplierFragranceImportQueue, "getJob").mockRestore();
    });

    test("preview happy path: returns valid preview DTO", async () => {
        const mockRows = [
            ["SLUG", "NAME", "PHONE"],
            ["frag-supplier-a", "PT Fragrance A", "0822222222"],
        ];
        spyOn(excel, "ParseXLSX").mockResolvedValueOnce(mockRows);
        const saveSpy = spyOn(ImportCacheService, "save").mockResolvedValueOnce(
            undefined,
        );

        const res = await preview(Buffer.from("dummy"));

        expect(res.total).toBe(1);
        expect(res.valid).toBe(1);
        expect(res.invalid).toBe(0);
        expect(saveSpy).toHaveBeenCalled();
    });

    test("preview throws BadRequestError for header-only file", async () => {
        spyOn(excel, "ParseXLSX").mockResolvedValueOnce([["SLUG", "NAME"]]);
        await expect(preview(Buffer.from("dummy"))).rejects.toThrow(
            /hanya berisi header/i,
        );
    });

    test("execute acquires lock, checks cache, enqueues job", async () => {
        spyOn(redisClient, "set").mockResolvedValueOnce("OK");
        spyOn(ImportCacheService, "get").mockResolvedValueOnce({
            valid: 2,
        } as any);
        spyOn(supplierFragranceImportQueue, "add").mockResolvedValueOnce(
            {} as any,
        );

        const res = await execute(IMPORT_ID, "update");
        expect(res.state).toBe("queued");
    });

    test("execute throws ConflictError when lock taken", async () => {
        spyOn(redisClient, "set").mockResolvedValueOnce(null);
        await expect(execute(IMPORT_ID, "update")).rejects.toThrow(/berjalan/i);
    });

    test("execute releases lock and throws when cache missing", async () => {
        spyOn(redisClient, "set").mockResolvedValueOnce("OK");
        spyOn(ImportCacheService, "get").mockResolvedValueOnce(null);
        const delSpy = spyOn(redisClient, "del").mockResolvedValueOnce(1);

        await expect(execute(IMPORT_ID, "update")).rejects.toThrow(
            /tidak valid/i,
        );
        expect(delSpy).toHaveBeenCalled();
    });

    test("getStatus throws NotFoundError when job missing", async () => {
        spyOn(supplierFragranceImportQueue, "getJob").mockResolvedValueOnce(
            undefined,
        );
        await expect(getStatus(IMPORT_ID)).rejects.toThrow(/tidak ditemukan/i);
    });
});
```

- [ ] **Step 2: Run tests — expect fail**

```bash
cd /Users/mandalika/Documents/api && bun test src/test/suppliers/fragrance/import/import.service.test.ts 2>&1 | tail -15
```

Expected: FAIL — module not found.

- [ ] **Step 3: Create fragrance import.service.ts**

Copy the non-fragrance service, change PREFIX and queue imports:

```ts
// src/modules/application/suppliers/fragrance/import/import.service.ts
import prisma from "../../../../../../config/prisma.js";
import { redisClient } from "../../../../../../config/redis.js";
import { ImportCacheService } from "../../../../../../lib/utils/import.cache.js";
import { ParseXLSX } from "../../../../../../lib/excel.js";
import {
    BadRequestError,
    NotFoundError,
    ConflictError,
    PayloadTooLargeError,
} from "../../../../../../lib/errors.js";
import {
    enqueueSupplierFragranceImport,
    supplierFragranceImportQueue,
} from "./queue/supplier-fragrance-import.queue.js";
import {
    SUPPLIER_IMPORT_HEADERS,
    SupplierImportRowSchema,
    type SupplierImportPreviewRow,
    type ResponseSupplierImportPreviewDTO,
    type ResponseEnqueueSupplierImportDTO,
    type ResponseSupplierImportStatusDTO,
    type ImportMode,
    type ImportJobState,
} from "./import.schema.js";

const PREFIX = "supplier:fragrance:import";
export const IMPORT_MAX_ROWS = 10_000;

export const preview = async (
    buffer: Buffer,
): Promise<ResponseSupplierImportPreviewDTO> => {
    const rawRows = await ParseXLSX(buffer);
    if (rawRows.length <= 1) {
        throw new BadRequestError("File kosong atau hanya berisi header");
    }

    const headers = rawRows[0]!.map((h) => String(h).toUpperCase().trim());
    const requiredKeys = [SUPPLIER_IMPORT_HEADERS.name];
    for (const key of requiredKeys) {
        if (!headers.includes(key)) {
            throw new BadRequestError(`Header wajib '${key}' tidak ditemukan`);
        }
    }

    const colIdx = {
        slug: headers.indexOf(SUPPLIER_IMPORT_HEADERS.slug),
        code: headers.indexOf(SUPPLIER_IMPORT_HEADERS.code),
        name: headers.indexOf(SUPPLIER_IMPORT_HEADERS.name),
        country: headers.indexOf(SUPPLIER_IMPORT_HEADERS.country),
        phone: headers.indexOf(SUPPLIER_IMPORT_HEADERS.phone),
        currency: headers.indexOf(SUPPLIER_IMPORT_HEADERS.currency),
        source: headers.indexOf(SUPPLIER_IMPORT_HEADERS.source),
        address: headers.indexOf(SUPPLIER_IMPORT_HEADERS.address),
    };

    const dataRows = rawRows.slice(1);
    if (dataRows.length > IMPORT_MAX_ROWS) {
        throw new PayloadTooLargeError(
            `Maksimal data import adalah ${IMPORT_MAX_ROWS} baris`,
        );
    }

    const previewRows: SupplierImportPreviewRow[] = [];
    const slugSeenAt = new Map<string, number>();
    const phoneToSlug = new Map<string, string>();

    for (const r of dataRows) {
        const cells = r as string[];
        if (cells.every((c) => !String(c ?? "").trim())) continue;

        const rowObj = {
            [SUPPLIER_IMPORT_HEADERS.slug]:
                colIdx.slug >= 0 ? cells[colIdx.slug] : undefined,
            [SUPPLIER_IMPORT_HEADERS.code]:
                colIdx.code >= 0 ? cells[colIdx.code] : undefined,
            [SUPPLIER_IMPORT_HEADERS.name]:
                colIdx.name >= 0 ? cells[colIdx.name] : "",
            [SUPPLIER_IMPORT_HEADERS.country]:
                colIdx.country >= 0 ? cells[colIdx.country] : undefined,
            [SUPPLIER_IMPORT_HEADERS.phone]:
                colIdx.phone >= 0 ? cells[colIdx.phone] : undefined,
            [SUPPLIER_IMPORT_HEADERS.currency]:
                colIdx.currency >= 0 ? cells[colIdx.currency] : undefined,
            [SUPPLIER_IMPORT_HEADERS.source]:
                colIdx.source >= 0 ? cells[colIdx.source] : undefined,
            [SUPPLIER_IMPORT_HEADERS.address]:
                colIdx.address >= 0 ? cells[colIdx.address] : undefined,
        };

        const parsed = SupplierImportRowSchema.safeParse(rowObj);
        const errors: string[] = [];

        let previewRow: SupplierImportPreviewRow;
        if (!parsed.success) {
            errors.push(...parsed.error.issues.map((i) => i.message));
            previewRow = {
                slug:
                    (rowObj[SUPPLIER_IMPORT_HEADERS.slug] as
                        | string
                        | undefined) ?? null,
                code:
                    (rowObj[SUPPLIER_IMPORT_HEADERS.code] as
                        | string
                        | undefined) ?? null,
                name:
                    (rowObj[SUPPLIER_IMPORT_HEADERS.name] as
                        | string
                        | undefined) ?? "",
                country: null,
                phone: null,
                currency: "IDR",
                source: "LOCAL",
                addresses: null,
                errors,
            };
        } else {
            const d = parsed.data;
            previewRow = {
                slug: d[SUPPLIER_IMPORT_HEADERS.slug] ?? null,
                code: d[SUPPLIER_IMPORT_HEADERS.code] ?? null,
                name: d[SUPPLIER_IMPORT_HEADERS.name],
                country: d[SUPPLIER_IMPORT_HEADERS.country] ?? null,
                phone: d[SUPPLIER_IMPORT_HEADERS.phone] ?? null,
                currency: d[SUPPLIER_IMPORT_HEADERS.currency] ?? "IDR",
                source: d[SUPPLIER_IMPORT_HEADERS.source] ?? "LOCAL",
                addresses: d[SUPPLIER_IMPORT_HEADERS.address] ?? null,
                errors: [],
            };
        }

        previewRows.push(previewRow);
    }

    // Within-file slug dedup
    for (let i = 0; i < previewRows.length; i++) {
        const row = previewRows[i]!;
        if (!row.slug) continue;
        if (slugSeenAt.has(row.slug)) {
            row.errors.push(
                `SLUG "${row.slug}" duplikat dalam file (baris ${slugSeenAt.get(row.slug)! + 2} sudah menggunakan slug ini)`,
            );
        } else {
            slugSeenAt.set(row.slug, i);
        }
    }

    // Within-file phone dedup
    for (const row of previewRows) {
        if (!row.phone) continue;
        const ownerSlug = phoneToSlug.get(row.phone);
        if (ownerSlug === undefined) {
            phoneToSlug.set(row.phone, row.slug ?? row.name);
        } else if (ownerSlug !== (row.slug ?? row.name)) {
            row.errors.push(`Nomor telepon "${row.phone}" duplikat dalam file`);
        }
    }

    // DB phone conflict check — fragrance scope only (cross-contamination prevention)
    const phonesInFile = [
        ...new Set(previewRows.filter((r) => r.phone).map((r) => r.phone!)),
    ];
    if (phonesInFile.length > 0) {
        const existingByPhone = await prisma.supplier.findMany({
            where: {
                phone: { in: phonesInFile },
                is_fragrance: true,
                deleted_at: null,
            },
            select: { phone: true, slug: true },
        });
        const phoneToDbSlug = new Map(
            existingByPhone.map((s) => [s.phone!, s.slug]),
        );

        for (const row of previewRows) {
            if (!row.phone) continue;
            const dbSlug = phoneToDbSlug.get(row.phone);
            if (dbSlug && dbSlug !== row.slug) {
                row.errors.push(
                    `Nomor telepon "${row.phone}" sudah digunakan supplier fragrance lain (slug: ${dbSlug})`,
                );
            }
        }
    }

    const totalCount = previewRows.length;
    const validCount = previewRows.filter((r) => r.errors.length === 0).length;
    const invalidCount = totalCount - validCount;

    const importId = crypto.randomUUID();
    const result: ResponseSupplierImportPreviewDTO = {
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
): Promise<ResponseSupplierImportPreviewDTO> => {
    const cache =
        await ImportCacheService.get<ResponseSupplierImportPreviewDTO>(
            PREFIX,
            importId,
        );
    if (!cache)
        throw new NotFoundError(
            "Sesi import tidak ditemukan atau sudah kadaluwarsa",
        );
    return cache;
};

export const execute = async (
    importId: string,
    mode: ImportMode,
): Promise<ResponseEnqueueSupplierImportDTO> => {
    const lockKey = `${PREFIX}:lock:${importId}`;
    const locked = await redisClient.set(lockKey, "1", "EX", 1800, "NX");
    if (!locked) throw new ConflictError("Proses import sedang berjalan");

    try {
        const cache =
            await ImportCacheService.get<ResponseSupplierImportPreviewDTO>(
                PREFIX,
                importId,
            );
        if (!cache || cache.valid <= 0) {
            throw new BadRequestError(
                "Data preview tidak valid atau sudah kadaluwarsa",
            );
        }
        await enqueueSupplierFragranceImport(importId, mode);
        return { import_id: importId, jobId: importId, state: "queued" };
    } catch (err) {
        await redisClient.del(lockKey);
        throw err;
    }
};

export const getStatus = async (
    importId: string,
): Promise<ResponseSupplierImportStatusDTO> => {
    const job = await supplierFragranceImportQueue.getJob(importId);
    if (!job) throw new NotFoundError("Job import tidak ditemukan");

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

- [ ] **Step 4: Run tests — expect pass**

```bash
cd /Users/mandalika/Documents/api && bun test src/test/suppliers/fragrance/import/import.service.test.ts 2>&1 | tail -20
```

Expected: all pass.

- [ ] **Step 5: Create fragrance import.controller.ts**

```ts
// src/modules/application/suppliers/fragrance/import/import.controller.ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../../../lib/api.response.js";
import { getValidated } from "../../../../../../lib/validator.js";
import { logActivity } from "../../../../../../lib/activity-logger.js";
import { BadRequestError } from "../../../../../../lib/errors.js";
import * as importService from "./import.service.js";
import type {
    RequestSupplierImportDTO,
    ParamSupplierImportDTO,
} from "./import.schema.js";

const ALLOWED_XLSX_MIME = [
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.ms-excel",
];
const MAX_FILE_BYTES = 10 * 1024 * 1024;

export const previewHandler = async (c: Context) => {
    const body = await c.req.parseBody();
    const file = body["file"];
    if (!file || !(file instanceof File)) {
        throw new BadRequestError(
            "File wajib diunggah dalam form-data dengan key 'file'",
        );
    }
    if (!ALLOWED_XLSX_MIME.includes(file.type)) {
        throw new BadRequestError(
            "Format file tidak valid. Hanya .xlsx yang diterima",
        );
    }
    if (file.size > MAX_FILE_BYTES) {
        throw new BadRequestError("Ukuran file melebihi batas 10 MB");
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    const data = await importService.preview(buffer);
    return sendSuccess(c, data, 201);
};

export const getPreviewHandler = async (c: Context) => {
    const { import_id } = getValidated<ParamSupplierImportDTO>(c, "param");
    const data = await importService.getPreview(import_id);
    return sendSuccess(c, data, 200);
};

export const executeHandler = async (c: Context) => {
    const { import_id, mode } = getValidated<RequestSupplierImportDTO>(
        c,
        "json",
    );
    const data = await importService.execute(import_id, mode ?? "update");
    await logActivity(
        c,
        "CREATE",
        `Enqueued supplier fragrance import ${import_id} mode=${mode ?? "update"}`,
    );
    return sendSuccess(c, data, 202);
};

export const getStatusHandler = async (c: Context) => {
    const { import_id } = getValidated<ParamSupplierImportDTO>(c, "param");
    const data = await importService.getStatus(import_id);
    return sendSuccess(c, data, 200);
};
```

- [ ] **Step 6: Create fragrance import.route.ts**

```ts
// src/modules/application/suppliers/fragrance/import/import.route.ts
import { Hono } from "hono";
import { requirePerm } from "../../../../../../middleware/permission.js";
import { validate } from "../../../../../../lib/validator.js";
import {
    RequestSupplierImportSchema,
    ParamSupplierImportSchema,
} from "./import.schema.js";
import {
    previewHandler,
    getPreviewHandler,
    executeHandler,
    getStatusHandler,
} from "./import.controller.js";
import type { RequestUser } from "../../../../../../types/index.js";

const fragImportRoute = new Hono<{ Variables: { user: RequestUser } }>();

fragImportRoute.post(
    "/preview",
    requirePerm("supplier:fragrance:read"),
    previewHandler,
);

fragImportRoute.get(
    "/preview/:import_id",
    requirePerm("supplier:fragrance:read"),
    validate("param", ParamSupplierImportSchema),
    getPreviewHandler,
);

fragImportRoute.post(
    "/execute",
    requirePerm("supplier:fragrance:create"),
    validate("json", RequestSupplierImportSchema),
    executeHandler,
);

fragImportRoute.get(
    "/status/:import_id",
    requirePerm("supplier:fragrance:read"),
    validate("param", ParamSupplierImportSchema),
    getStatusHandler,
);

export default fragImportRoute;
```

- [ ] **Step 7: Mount in fragrance.route.ts**

Add import and mount BEFORE `/:slug` dynamic routes. Add after the closing of the `fragranceRoute` declaration but before `fragranceRoute.get("/:slug"`:

```ts
// Add import at top of fragrance.route.ts:
import fragImportRoute from "./import/import.route.js";

// Add after the /trash/clean route (before /:slug dynamic routes):
fragranceRoute.route("/import", fragImportRoute);
```

Final route order in `fragrance.route.ts`:

1. GET `/` list
2. POST `/` create
3. DELETE `/trash/clean`
4. `/import` mount (new)
5. GET `/:slug` detail
6. PUT `/:slug` update
7. DELETE `/:slug` soft-delete
8. POST `/:slug/restore`

- [ ] **Step 8: Run all supplier tests**

```bash
cd /Users/mandalika/Documents/api && bun test src/test/suppliers/ 2>&1 | tail -20
```

Expected: all pass.

- [ ] **Step 9: Verify tsc**

```bash
cd /Users/mandalika/Documents/api && rtk tsc --noEmit 2>&1 | head -30
```

Expected: no errors.

- [ ] **Step 10: Commit**

```bash
rtk git add \
  src/modules/application/suppliers/fragrance/import/import.service.ts \
  src/modules/application/suppliers/fragrance/import/import.controller.ts \
  src/modules/application/suppliers/fragrance/import/import.route.ts \
  src/modules/application/suppliers/fragrance/fragrance.route.ts \
  src/test/suppliers/fragrance/import/import.service.test.ts
rtk git commit -m "feat(supplier-fragrance-import): add service, controller, route + unit tests"
```

---

### Task 8: Final Typecheck + Full Test Run

**Files:** No new files. Verification only.

- [ ] **Step 1: Full typecheck**

```bash
cd /Users/mandalika/Documents/api && rtk tsc --noEmit 2>&1
```

Expected: zero errors (exit code 0).

- [ ] **Step 2: Run all supplier tests**

```bash
cd /Users/mandalika/Documents/api && bun test src/test/suppliers/ --verbose 2>&1 | tail -40
```

Expected: all pass.

- [ ] **Step 3: Run full test suite**

```bash
cd /Users/mandalika/Documents/api && bun test 2>&1 | tail -20
```

Expected: no regressions — all existing tests still pass.

- [ ] **Step 4: Final commit**

```bash
rtk git status
```

If any unstaged changes: stage and commit. Otherwise nothing to do.

---

## Self-Review

**Spec coverage check:**

| Spec requirement                                               | Task                 |
| -------------------------------------------------------------- | -------------------- |
| 4-endpoint async pattern (preview/get-preview/execute/status)  | Tasks 4,5,7          |
| Slug dedup key (ON CONFLICT slug)                              | Task 2               |
| Phone INSERT-only (not in DO UPDATE)                           | Task 2               |
| Code immutable (not in DO UPDATE)                              | Task 2               |
| Within-file slug dedup                                         | Tasks 4,7            |
| Within-file phone dedup                                        | Tasks 4,7            |
| DB phone conflict check (preview-time)                         | Tasks 4,7            |
| Fragrance phone check scoped to is_fragrance=true              | Task 7               |
| Redis lock EX 1800, release on success in worker               | Tasks 3,6            |
| Lock release on enqueue error (catch, not finally)             | Tasks 4,7            |
| BullMQ job options (attempts:3, exponential, removeOnComplete) | Tasks 3,6            |
| Worker concurrency:1, lockDuration:60_000                      | Tasks 3,6            |
| buildCode batch by prefix                                      | Tasks 3,6            |
| is_fragrance hardcoded in worker                               | Tasks 3,6            |
| updated_by: "SYSTEM_IMPORT"                                    | Tasks 3,6 (via bulk) |
| Chunk 500, per-chunk $transaction 120s                         | Tasks 3,6            |
| xmax=(0) IS is_insert, Boolean() coerce                        | Task 2               |
| SupplierImportJobPayloadSchema.parse() in worker               | Tasks 3,6            |
| ENUM CAST in raw SQL                                           | Task 2               |
| Prisma.sql + Prisma.join (no string concat)                    | Task 2               |
| c.req.parseBody() inline (not GetUploadedFile)                 | Tasks 5,7            |
| MIME + size check before parsing                               | Tasks 5,7            |
| requirePerm explicit on every route                            | Tasks 5,7            |
| Non-fragrance perms: supplier:read/create                      | Task 5               |
| Fragrance perms: supplier:fragrance:read/create                | Task 7               |
| Two isolated queues + workers                                  | Tasks 3,6            |
| Worker registered in worker.ts                                 | Tasks 3,6            |
| logActivity on executeHandler                                  | Tasks 5,7            |
| SUPPLIER_IMPORT_HEADERS exported (SSOT)                        | Task 1               |
| Unit tests: preview/getPreview/execute/lock/cache/status       | Tasks 4,7            |
| tsc clean                                                      | Task 8               |

**Placeholder scan:** None found — all steps have full code.

**Type consistency:** `SupplierImportPreviewRow.addresses` (not `address`) used consistently in schema, service, worker. `BulkSupplierRow` uses `addresses` via `Omit<SupplierImportPreviewRow, "errors">`. `bulkUpsertSuppliers` accesses `r.addresses` — consistent.
