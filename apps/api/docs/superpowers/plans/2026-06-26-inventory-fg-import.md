# Inventory FG Import Pipeline — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement async CSV/XLSX bulk import pipeline for Finish Goods (BullMQ + Redis) and extend Sheet Sync to include Z VALUE and LEAD TIME columns.

**Architecture:** Two-scope plan — (1) extend existing sheet sync with 2 new columns for round-trip support; (2) new import pipeline under `fg/import/` with 4 endpoints, Redis lock, BullMQ worker, and two-pass raw SQL bulk upsert (finish_goods + forecast_params). Worker runs as a separate process registered in `src/worker.ts`.

**Tech Stack:** Hono, Prisma v6 (PostgreSQL), BullMQ, Redis, Zod, exceljs (XLSX), csv-parse/sync (CSV), Bun

## Global Constraints

- All imports use `.js` extension (ESM)
- `bun test` not jest/vitest; `mock()` / `spyOn()` from `bun:test`
- `sendSuccess(c, data, status)` — never `c.json`
- `getValidated<T>(c, "json"|"query"|"param")` — never `c.req.json()` directly
- `requirePerm` explicit on every route
- `logActivity` on every POST/DELETE handler
- Raw SQL: `Prisma.sql` tagged templates only; `Prisma.join` for bulk arrays; explicit row types on `$queryRaw`
- Chunk size 500; `$transaction({ maxWait: 60_000, timeout: 120_000 })` per chunk
- `jobId = import_id` for idempotency
- No `any`; no lazy `unknown`
- Permissions: `inventory:fg:write` (POST), `inventory:fg:read` (GET)
- `QUEUES.FG_IMPORT = "${prefix}fg-import"` where prefix = `"test-"` in test env
- Worker options: `concurrency: 1`, `lockDuration: 60_000`, `attempts: 3`, `backoff: { type: "exponential", delay: 5000 }`, `removeOnComplete: { age: 3600, count: 100 }`, `removeOnFail: false`
- Spec: `docs/superpowers/specs/2026-06-26-inventory-fg-import-design.md`

---

## File Map

**New files:**

- `src/lib/excel.ts` — `ParseXLSX(buffer): Promise<string[][]>`
- `src/modules/application/inventory/fg/import/import.schema.ts` — headers SSOT + Zod schemas + DTOs
- `src/modules/application/inventory/fg/import/import.service.ts` — preview, getPreview, execute, getStatus
- `src/modules/application/inventory/fg/import/import.controller.ts` — 4 handlers
- `src/modules/application/inventory/fg/import/import.route.ts` — 4 routes
- `src/modules/application/inventory/fg/import/queue/queue.ts` — Queue + enqueueFGImport
- `src/modules/application/inventory/fg/import/queue/worker.ts` — processFGImportJob + createFGImportWorker
- `src/modules/application/inventory/fg/import/bulk/bulk.upsert.ts` — chunkArray + bulkUpsertFG
- `src/test/inventory/fg/import/import.service.test.ts`
- `src/test/inventory/fg/import/import.worker.test.ts`
- `src/test/inventory/fg/import/import.routes.test.ts`

**Modified files:**

- `src/modules/application/inventory/fg/sheet/sheet.utils.ts` — fgToDataRow +2 kolom
- `src/modules/application/inventory/fg/sheet/sheet.service.ts` — constants update
- `src/test/inventory/fg/sheet/sheet.utils.test.ts` — update length + assertions
- `src/test/inventory/fg/sheet/sheet.service.handle.test.ts` — update EXPECTED_HEADERS + range mocks
- `src/config/queue.ts` — add `FG_IMPORT` key
- `src/worker.ts` — register `createFGImportWorker`
- `src/modules/application/inventory/fg/fg.route.ts` — mount `/import` before `/:slug`

---

## Task 1: Sheet Sync Extension

**Files:**

- Modify: `src/modules/application/inventory/fg/sheet/sheet.utils.ts`
- Modify: `src/modules/application/inventory/fg/sheet/sheet.service.ts`
- Modify: `src/test/inventory/fg/sheet/sheet.utils.test.ts`
- Modify: `src/test/inventory/fg/sheet/sheet.service.handle.test.ts`

**Interfaces:**

- Produces: `fgToDataRow` returns 10 items; sheet service expects 10-column headers `B1:K1`

- [ ] **Step 1: Update sheet.utils.test.ts to fail (expect 10 items)**

In `src/test/inventory/fg/sheet/sheet.utils.test.ts`, change the length assertion and add J/K assertions:

```ts
// Change existing length test:
test("returns 10 values in correct order B-K", () => {
    const row = fgToDataRow(makeFG());
    expect(row).toHaveLength(10);
    expect(row[0]).toBe("FG-001"); // B: CODE
    expect(row[1]).toBe("15.25"); // C: SAFETY
    expect(row[2]).toBe("Test FG"); // D: NAME
    expect(row[3]).toBe("T-Shirt"); // E: CATEGORY
    expect(row[4]).toBe("UNISEX"); // F: GENDER
    expect(row[5]).toBe("40"); // G: SIZE
    expect(row[6]).toBe("PCS"); // H: UOM
    expect(row[7]).toBe("30.5"); // I: DISTRIBUTION
    expect(row[8]).toBe("1.65"); // J: Z VALUE
    expect(row[9]).toBe("14"); // K: LEAD TIME
});

// Add new null forecast tests after existing ones:
test("null forecast_param z_value returns empty string", () => {
    const row = fgToDataRow(makeFG({ forecast_param: null }));
    expect(row[8]).toBe("");
});

test("null forecast_param lead_time returns empty string", () => {
    const row = fgToDataRow(makeFG({ forecast_param: null }));
    expect(row[9]).toBe("");
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd api && bun test src/test/inventory/fg/sheet/sheet.utils.test.ts
```

Expected: FAIL — `toHaveLength(10)` received 8

- [ ] **Step 3: Update sheet.utils.ts — extend fgToDataRow to 10 items**

```ts
// src/modules/application/inventory/fg/sheet/sheet.utils.ts
// Returns 10 values (B-K). Caller prepends fg.id for append: [fg.id, ...fgToDataRow(fg)]
export const fgToDataRow = (fg: FGWithRelations): string[] => [
    fg.code, // B: CODE
    fg.forecast_param?.safety_percentage.toString() ?? "0", // C: SAFETY
    fg.name, // D: NAME
    fg.category?.name ?? "", // E: CATEGORY
    fg.gender, // F: GENDER
    fg.size?.size?.toString() ?? "", // G: SIZE
    fg.unit?.name ?? "", // H: UOM
    fg.forecast_param?.distribution_percentage.toString() ?? "0", // I: DISTRIBUTION
    fg.forecast_param?.z_value?.toString() ?? "", // J: Z VALUE
    fg.forecast_param?.lead_time?.toString() ?? "", // K: LEAD TIME
];
```

- [ ] **Step 4: Run utils test — must pass**

```bash
cd api && bun test src/test/inventory/fg/sheet/sheet.utils.test.ts
```

Expected: All tests PASS

- [ ] **Step 5: Update sheet.service.ts constants**

In `src/modules/application/inventory/fg/sheet/sheet.service.ts`, replace the 4 constants at the top:

```ts
const EXPECTED_HEADERS = [
    "CODE",
    "SAFETY",
    "NAME",
    "CATEGORY",
    "GENDER",
    "SIZE",
    "UOM",
    "DISTRIBUTION",
    "Z VALUE",
    "LEAD TIME",
];
const HEADER_RANGE = "B1:K1";
const UUID_COLUMN_RANGE = "A2:A";
const APPEND_ANCHOR = "A:K";
const rowDataRange = (n: number) => `B${n}:K${n}`;
```

- [ ] **Step 6: Update sheet.service.handle.test.ts — fix EXPECTED_HEADERS and range mocks**

In `src/test/inventory/fg/sheet/sheet.service.handle.test.ts`:

```ts
// Change at top:
const EXPECTED_HEADERS = [
    "CODE",
    "SAFETY",
    "NAME",
    "CATEGORY",
    "GENDER",
    "SIZE",
    "UOM",
    "DISTRIBUTION",
    "Z VALUE",
    "LEAD TIME",
];

// In beforeEach mock implementation, change the header range:
readRangeSpy.mockImplementation(async (range: string) => {
    if (range === "B1:K1") return [EXPECTED_HEADERS];
    return [];
});
```

Also update any assertions that check `appendRange` or `writeRange` call arguments for the data array length (from 9 items `[uuid, ...8data]` to 11 items `[uuid, ...10data]`).

- [ ] **Step 7: Run sheet service tests**

```bash
cd api && bun test src/test/inventory/fg/sheet/
```

Expected: All tests PASS

- [ ] **Step 8: Run tsc**

```bash
cd api && rtk tsc --noEmit
```

Expected: 0 errors

- [ ] **Step 9: Commit**

```bash
cd api && rtk git add src/modules/application/inventory/fg/sheet/sheet.utils.ts src/modules/application/inventory/fg/sheet/sheet.service.ts src/test/inventory/fg/sheet/sheet.utils.test.ts src/test/inventory/fg/sheet/sheet.service.handle.test.ts && rtk git commit -m "feat(fg-sheet): extend sheet sync to 10 columns (add Z VALUE, LEAD TIME)"
```

---

## Task 2: Import Foundation (Schema + Queue + ParseXLSX)

**Files:**

- Create: `src/lib/excel.ts`
- Create: `src/modules/application/inventory/fg/import/import.schema.ts`
- Create: `src/modules/application/inventory/fg/import/queue/queue.ts`
- Modify: `src/config/queue.ts`

**Interfaces:**

- Produces:
    - `ParseXLSX(buffer: Buffer): Promise<string[][]>`
    - `FG_IMPORT_HEADERS`, `FGImportRowSchema`, `FGImportRowDTO`
    - `RequestFGImportSchema`, `RequestFGImportDTO`
    - `ResponseFGImportSchema`, `ResponseFGImportDTO`
    - `ParamFGImportSchema`, `ParamFGImportDTO`
    - All TS-only types: `FGImportPreviewRow`, `ResponseFGImportPreviewDTO`, `ResponseEnqueueFGImportDTO`, `ImportJobState`, `FGImportJobResult`, `ResponseFGImportStatusDTO`
    - `fgImportQueue`, `enqueueFGImport(importId, mode)`
    - `QUEUES.FG_IMPORT`

- [ ] **Step 1: Create ParseXLSX utility**

```ts
// src/lib/excel.ts
import ExcelJS from "exceljs";

export async function ParseXLSX(buffer: Buffer): Promise<string[][]> {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    const sheet = workbook.worksheets[0];
    if (!sheet) return [];
    const rows: string[][] = [];
    sheet.eachRow((row) => {
        const cells: string[] = [];
        (row as ExcelJS.Row).eachCell({ includeEmpty: true }, (cell) => {
            const v = cell.value;
            if (v === null || v === undefined) {
                cells.push("");
            } else if (typeof v === "object" && "richText" in v) {
                cells.push(v.richText.map((r) => r.text).join(""));
            } else if (typeof v === "object" && "result" in v) {
                cells.push(
                    String((v as ExcelJS.CellFormulaValue).result ?? ""),
                );
            } else {
                cells.push(String(v));
            }
        });
        rows.push(cells);
    });
    return rows;
}

export function isXlsx(buffer: Buffer): boolean {
    return (
        buffer.length >= 4 &&
        buffer[0] === 0x50 &&
        buffer[1] === 0x4b &&
        buffer[2] === 0x03 &&
        buffer[3] === 0x04
    );
}
```

- [ ] **Step 2: Add FG_IMPORT to QUEUES in config/queue.ts**

```ts
// src/config/queue.ts — add FG_IMPORT to the QUEUES object:
export const QUEUES = {
    EXAMPLE: `${prefix}example`,
    FX_RATE: `${prefix}fx-rate-refresh`,
    ACTIVITY_LOG: `${prefix}activity-log-cleanup`,
    FG_SHEET_SYNC: `${prefix}fg-sheet-sync`,
    FG_IMPORT: `${prefix}fg-import`,
} as const;
```

- [ ] **Step 3: Create import.schema.ts**

```ts
// src/modules/application/inventory/fg/import/import.schema.ts
import { z } from "zod";

export const FG_IMPORT_HEADERS = {
    uid: "UID",
    code: "CODE",
    safety: "SAFETY",
    name: "NAME",
    category: "CATEGORY",
    gender: "GENDER",
    size: "SIZE",
    uom: "UOM",
    distribution: "DISTRIBUTION",
    zValue: "Z VALUE",
    leadTime: "LEAD TIME",
} as const;

const sanitizeString = (val: unknown): unknown => {
    if (typeof val !== "string") return undefined;
    const trimmed = val.trim();
    return trimmed === "" ? undefined : trimmed;
};

const sanitizeNumber = (val: unknown): unknown => {
    if (val === null || val === undefined || val === "") return undefined;
    if (typeof val === "string") {
        const cleaned = val.replace(/[%,\s]/g, "");
        if (cleaned === "") return undefined;
        const num = Number(cleaned);
        return isNaN(num) ? undefined : num;
    }
    return val;
};

const normalizeGender = (val: unknown): unknown => {
    if (typeof val !== "string") return "UNISEX";
    const v = val.toLowerCase().trim();
    if (["women", "woman", "wanita"].includes(v)) return "WOMEN";
    if (["men", "man", "pria"].includes(v)) return "MEN";
    return "UNISEX";
};

export const FGImportRowSchema = z.object({
    [FG_IMPORT_HEADERS.uid]: z.preprocess(
        sanitizeString,
        z.string().optional(),
    ),
    [FG_IMPORT_HEADERS.code]: z
        .string()
        .min(1, "CODE wajib diisi")
        .regex(/^\S+$/, "CODE tidak boleh ada spasi"),
    [FG_IMPORT_HEADERS.name]: z.string().min(1, "NAME wajib diisi").max(100),
    [FG_IMPORT_HEADERS.category]: z.preprocess(
        sanitizeString,
        z.string().max(100).optional(),
    ),
    [FG_IMPORT_HEADERS.gender]: z.preprocess(
        normalizeGender,
        z.enum(["UNISEX", "MEN", "WOMEN"]).default("UNISEX"),
    ),
    [FG_IMPORT_HEADERS.size]: z.preprocess(
        sanitizeNumber,
        z.coerce.number().int().min(1, "SIZE minimal 1"),
    ),
    [FG_IMPORT_HEADERS.uom]: z.preprocess(
        sanitizeString,
        z.string().max(50).optional(),
    ),
    [FG_IMPORT_HEADERS.distribution]: z.preprocess(
        sanitizeNumber,
        z.coerce.number().min(0).optional().default(0),
    ),
    [FG_IMPORT_HEADERS.safety]: z.preprocess(
        sanitizeNumber,
        z.coerce.number().min(0).optional().default(0),
    ),
    [FG_IMPORT_HEADERS.zValue]: z.preprocess(
        sanitizeNumber,
        z.coerce.number().min(0).optional(),
    ),
    [FG_IMPORT_HEADERS.leadTime]: z.preprocess(
        sanitizeNumber,
        z.coerce.number().int().min(1).optional(),
    ),
});
export type FGImportRowDTO = z.input<typeof FGImportRowSchema>;

// 4-pair base schemas (R005)
export const RequestFGImportSchema = z.object({
    import_id: z.string().guid("Import ID tidak valid"),
    mode: z.enum(["skip", "update"]).default("update"),
});
export type RequestFGImportDTO = z.input<typeof RequestFGImportSchema>;

export const ResponseFGImportSchema = z.object({
    import_id: z.string(),
    total: z.number(),
    valid: z.number(),
    invalid: z.number(),
});
export type ResponseFGImportDTO = z.infer<typeof ResponseFGImportSchema>;

export const ParamFGImportSchema = z.object({
    import_id: z.string().guid("Import ID tidak valid"),
});
export type ParamFGImportDTO = z.input<typeof ParamFGImportSchema>;

// TS-only types (no Zod parse at FE)
export type FGImportPreviewRow = {
    code: string;
    name: string;
    gender: "UNISEX" | "MEN" | "WOMEN";
    size: number;
    category: string | null;
    uom: string | null;
    distribution_percentage: number;
    safety_percentage: number;
    z_value: number | null;
    lead_time: number | null;
    uid: string | null;
    errors: string[]; // Zod failures — row skipped by worker if non-empty
    warnings: string[]; // non-fatal (UID-CODE mismatch) — row still processed
};

export type ResponseFGImportPreviewDTO = ResponseFGImportDTO & {
    rows: FGImportPreviewRow[];
    createdAt: number;
};

export type ResponseEnqueueFGImportDTO = {
    import_id: string;
    jobId: string;
    state: "queued";
};

export type ImportJobState =
    | "queued"
    | "active"
    | "completed"
    | "failed"
    | "delayed"
    | "waiting-children"
    | "prioritized"
    | "unknown";

export type FGImportJobResult = {
    import_id: string;
    total: number;
    created: number;
    updated: number;
    skipped: number;
    restored: number;
    warnings: string[];
};

export type ResponseFGImportStatusDTO = {
    import_id: string;
    state: ImportJobState;
    progress: number;
    result?: FGImportJobResult;
    failedReason?: string;
    attemptsMade?: number;
};

// Job payload (used by queue + worker)
export const FGImportJobPayloadSchema = z.object({
    import_id: z.string().guid(),
    mode: z.enum(["skip", "update"]),
});
export type FGImportJobPayload = z.infer<typeof FGImportJobPayloadSchema>;
```

- [ ] **Step 4: Create queue/queue.ts**

First create the directory:

```bash
mkdir -p /path-to-api/src/modules/application/inventory/fg/import/queue
mkdir -p /path-to-api/src/modules/application/inventory/fg/import/bulk
```

```ts
// src/modules/application/inventory/fg/import/queue/queue.ts
import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../config/queue.js";
import type { FGImportJobPayload } from "../import.schema.js";

export const fgImportQueue = new Queue<FGImportJobPayload>(QUEUES.FG_IMPORT, {
    connection: bullConnection,
});

export const enqueueFGImport = async (
    importId: string,
    mode: "skip" | "update",
): Promise<void> => {
    await fgImportQueue.add(
        "fg-import",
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

- [ ] **Step 5: Run tsc**

```bash
cd api && rtk tsc --noEmit
```

Expected: 0 errors

- [ ] **Step 6: Commit**

```bash
cd api && rtk git add src/lib/excel.ts src/config/queue.ts src/modules/application/inventory/fg/import/import.schema.ts src/modules/application/inventory/fg/import/queue/queue.ts && rtk git commit -m "feat(fg-import): add schema, queue config, ParseXLSX"
```

---

## Task 3: Bulk Upsert

**Files:**

- Create: `src/modules/application/inventory/fg/import/bulk/bulk.upsert.ts`

**Interfaces:**

- Consumes: `Prisma.TransactionClient`, `normalizeSlug` from `lib/utils/normalize-slug.js`
- Produces:
    - `chunkArray<T>(arr: T[], size: number): T[][]`
    - `BulkFGRow` type
    - `bulkUpsertFG(tx, rows, mode): Promise<Array<{ id: string; code: string }>>`

- [ ] **Step 1: Create bulk.upsert.ts**

```ts
// src/modules/application/inventory/fg/import/bulk/bulk.upsert.ts
import { Prisma } from "@prisma/client";
import { normalizeSlug } from "../../../../../lib/utils/normalize-slug.js";

export function chunkArray<T>(arr: T[], size: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < arr.length; i += size) {
        chunks.push(arr.slice(i, i + size));
    }
    return chunks;
}

export type BulkFGRow = {
    code: string;
    name: string;
    gender: "UNISEX" | "MEN" | "WOMEN";
    category_id: string | null;
    size_id: string;
    unit_id: string;
    safety_percentage: number;
    distribution_percentage: number;
    z_value: number | null;
    lead_time: number | null;
    updated_by: string;
};

type UpsertedRow = { id: string; code: string };

export async function bulkUpsertFG(
    tx: Prisma.TransactionClient,
    rows: BulkFGRow[],
    mode: "skip" | "update",
): Promise<UpsertedRow[]> {
    if (rows.length === 0) return [];

    const now = new Date();

    const fgValues = rows.map(
        (row) =>
            Prisma.sql`(
            ${crypto.randomUUID()},
            ${row.code},
            ${normalizeSlug(row.code)},
            ${row.name},
            CAST(${row.gender} AS "GENDER"),
            ${row.category_id},
            ${row.size_id},
            ${row.unit_id},
            ${row.updated_by},
            ${now},
            ${now}
        )`,
    );

    let upserted: UpsertedRow[];

    if (mode === "update") {
        upserted = await tx.$queryRaw<UpsertedRow[]>`
            INSERT INTO finish_goods
                (id, code, slug, name, gender, category_id, size_id, unit_id, updated_by, created_at, updated_at)
            VALUES ${Prisma.join(fgValues)}
            ON CONFLICT (code) DO UPDATE SET
                name        = EXCLUDED.name,
                gender      = EXCLUDED.gender,
                category_id = EXCLUDED.category_id,
                size_id     = EXCLUDED.size_id,
                unit_id     = EXCLUDED.unit_id,
                updated_by  = EXCLUDED.updated_by,
                updated_at  = NOW(),
                deleted_at  = NULL
            RETURNING id, code
        `;
    } else {
        upserted = await tx.$queryRaw<UpsertedRow[]>`
            INSERT INTO finish_goods
                (id, code, slug, name, gender, category_id, size_id, unit_id, updated_by, created_at, updated_at)
            VALUES ${Prisma.join(fgValues)}
            ON CONFLICT (code) DO NOTHING
            RETURNING id, code
        `;
    }

    if (upserted.length === 0) return [];

    // Pass 2: finish_good_forecast_params
    const rowsByCode = new Map(rows.map((r) => [r.code, r]));
    const forecastValues = upserted.map(({ id: fgId, code }) => {
        const row = rowsByCode.get(code)!;
        return Prisma.sql`(
            ${fgId},
            ${row.safety_percentage},
            ${row.distribution_percentage},
            ${row.z_value},
            ${row.lead_time},
            ${now},
            ${now}
        )`;
    });

    await tx.$executeRaw`
        INSERT INTO finish_good_forecast_params
            (fg_id, safety_percentage, distribution_percentage, z_value, lead_time, created_at, updated_at)
        VALUES ${Prisma.join(forecastValues)}
        ON CONFLICT (fg_id) DO UPDATE SET
            safety_percentage       = EXCLUDED.safety_percentage,
            distribution_percentage = EXCLUDED.distribution_percentage,
            z_value   = COALESCE(EXCLUDED.z_value,   finish_good_forecast_params.z_value),
            lead_time = COALESCE(EXCLUDED.lead_time,  finish_good_forecast_params.lead_time),
            updated_at = NOW()
    `;

    return upserted;
}
```

- [ ] **Step 2: Run tsc**

```bash
cd api && rtk tsc --noEmit
```

Expected: 0 errors

- [ ] **Step 3: Commit**

```bash
cd api && rtk git add src/modules/application/inventory/fg/import/bulk/bulk.upsert.ts && rtk git commit -m "feat(fg-import): add bulkUpsertFG two-pass raw SQL"
```

---

## Task 4: Worker + Worker Tests (TDD)

**Files:**

- Create: `src/modules/application/inventory/fg/import/queue/worker.ts`
- Modify: `src/worker.ts`
- Create: `src/test/inventory/fg/import/import.worker.test.ts`

**Interfaces:**

- Consumes: `bulkUpsertFG`, `chunkArray`, `BulkFGRow` from `bulk/bulk.upsert.js`; `ImportCacheService` from `lib/utils/import.cache.js`; `getOrCreateSize`, `getOrCreateCategory`, `getOrCreateUnit` from `lib/get-or-create.js`; `fgImportQueue` from `queue/queue.js`; `FGImportJobPayloadSchema` from `import.schema.js`
- Produces: `processFGImportJob(job)`, `createFGImportWorker()`

- [ ] **Step 1: Create import.worker.test.ts with failing tests**

```ts
// src/test/inventory/fg/import/import.worker.test.ts
import { describe, test, expect, mock, beforeEach, afterAll } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { flushRedis } from "../../setup.js";
import { fgImportQueue } from "../../../../modules/application/inventory/fg/import/queue/queue.js";
import { processFGImportJob } from "../../../../modules/application/inventory/fg/import/queue/worker.js";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";

const CACHE_PREFIX = "fg:import";
const IMPORT_ID    = "11111111-1111-1111-1111-111111111111";

// Valid row fixture
const validRow = {
    uid: null, errors: [], warnings: [],
    code: "WK-FG-001", name: "Worker Test FG",
    gender: "UNISEX" as const, size: 40,
    category: "WK-Cat", uom: "PCS",
    safety_percentage: 10, distribution_percentage: 20,
    z_value: 1.65, lead_time: 14,
};

function makeJob(overrides: Partial<{ import_id: string; mode: "skip" | "update" }> = {}) {
    const updateProgress = mock(() => Promise.resolve());
    return {
        data: { import_id: IMPORT_ID, mode: "update" as const, ...overrides },
        updateProgress,
    };
}

async function seedCache(rows: typeof validRow[], importId = IMPORT_ID) {
    const valid = rows.filter((r) => r.errors.length === 0).length;
    await ImportCacheService.save(CACHE_PREFIX, importId, {
        rows,
        total: rows.length,
        valid,
        invalid: rows.length - valid,
        createdAt: Date.now(),
    });
}

async function cleanup() {
    await prisma.finishGoodForecastParam.deleteMany({ where: { fg: { code: { startsWith: "WK-" } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "WK-" } } });
    await prisma.finishGoodCategory.deleteMany({ where: { slug: { startsWith: "wk-" } } });
    await prisma.finishGoodSize.deleteMany({ where: { size: { in: [40, 42, 44] } } });
}

beforeEach(async () => {
    await cleanup();
    await flushRedis();
    await seedCache([validRow]);
});

afterAll(async () => {
    await cleanup();
    await flushRedis();
    await fgImportQueue.close();
});

describe("processFGImportJob — mode=update", () => {
    test("creates new FG and forecast param", async () => {
        const result = await processFGImportJob(makeJob());
        expect(result.created).toBe(1);
        expect(result.updated).toBe(0);
        const fg = await prisma.finishGood.findUnique({ where: { code: "WK-FG-001" }, include: { forecast_param: true } });
        expect(fg).not.toBeNull();
        expect(fg!.name).toBe("Worker Test FG");
        expect(fg!.forecast_param?.z_value.toNumber()).toBe(1.65);
        expect(fg!.forecast_param?.lead_time).toBe(14);
    });

    test("updates existing FG on second import", async () => {
        await processFGImportJob(makeJob()); // first import
        const updatedRow = { ...validRow, name: "Updated Name" };
        await seedCache([updatedRow]);
        const result = await processFGImportJob(makeJob());
        expect(result.updated).toBe(1);
        expect(result.created).toBe(0);
        const fg = await prisma.finishGood.findUnique({ where: { code: "WK-FG-001" } });
        expect(fg!.name).toBe("Updated Name");
    });

    test("restores soft-deleted FG and adds warning", async () => {
        await processFGImportJob(makeJob());
        await prisma.finishGood.update({ where: { code: "WK-FG-001" }, data: { deleted_at: new Date() } });
        await seedCache([validRow]);
        const result = await processFGImportJob(makeJob());
        expect(result.restored).toBe(1);
        expect(result.warnings.length).toBeGreaterThan(0);
        const fg = await prisma.finishGood.findUnique({ where: { code: "WK-FG-001" } });
        expect(fg!.deleted_at).toBeNull();
    });

    test("COALESCE preserves z_value when null in CSV", async () => {
        await processF GImportJob(makeJob()); // set z_value=1.65
        const noZRow = { ...validRow, z_value: null };
        await seedCache([noZRow]);
        await processFGImportJob(makeJob());
        const fg = await prisma.finishGood.findUnique({ where: { code: "WK-FG-001" }, include: { forecast_param: true } });
        expect(fg!.forecast_param?.z_value.toNumber()).toBe(1.65); // preserved
    });

    test("COALESCE updates z_value when provided in CSV", async () => {
        await processFGImportJob(makeJob());
        const newZRow = { ...validRow, z_value: 2.05 };
        await seedCache([newZRow]);
        await processFGImportJob(makeJob());
        const fg = await prisma.finishGood.findUnique({ where: { code: "WK-FG-001" }, include: { forecast_param: true } });
        expect(fg!.forecast_param?.z_value.toNumber()).toBe(2.05);
    });

    test("dedupes CODE — last occurrence wins", async () => {
        const dupRow = { ...validRow, code: "WK-FG-001", name: "Second" };
        await seedCache([validRow, dupRow]);
        const result = await processFGImportJob(makeJob());
        expect(result.created).toBe(1);
        const fg = await prisma.finishGood.findUnique({ where: { code: "WK-FG-001" } });
        expect(fg!.name).toBe("Second");
    });
});

describe("processFGImportJob — mode=skip", () => {
    test("skips existing code, creates new", async () => {
        await processFGImportJob(makeJob()); // create WK-FG-001
        const newRow = { ...validRow, code: "WK-FG-002", name: "New FG" };
        await seedCache([validRow, newRow]);
        const result = await processFGImportJob(makeJob({ mode: "skip" }));
        expect(result.skipped).toBe(1);
        expect(result.created).toBe(1);
    });
});

describe("processFGImportJob — cleanup", () => {
    test("removes cache and lock in finally, even on error", async () => {
        // Corrupt cache to cause worker error
        await flushRedis();
        // No cache → worker should throw, but still clean up lock
        const redisClient = (await import("../../../../config/redis.js")).redisClient;
        const LOCK_KEY = `fg:import:lock:${IMPORT_ID}`;
        await redisClient.set(LOCK_KEY, "1", "EX", 60);
        await expect(processFGImportJob(makeJob())).rejects.toThrow();
        const lockExists = await redisClient.exists(LOCK_KEY);
        expect(lockExists).toBe(0); // lock released in finally
    });
});
```

- [ ] **Step 2: Run tests — must fail**

```bash
cd api && bun test src/test/inventory/fg/import/import.worker.test.ts
```

Expected: FAIL — `processFGImportJob` not found

- [ ] **Step 3: Create queue/worker.ts**

```ts
// src/modules/application/inventory/fg/import/queue/worker.ts
import { Worker } from "bullmq";
import type { Job } from "bullmq";
import prisma from "../../../../../config/prisma.js";
import { redisClient } from "../../../../../config/redis.js";
import { bullConnection, QUEUES } from "../../../../../config/queue.js";
import { logger } from "../../../../../lib/logger.js";
import {
    getOrCreateSize,
    getOrCreateCategory,
    getOrCreateUnit,
} from "../../../../../lib/get-or-create.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import { FGImportJobPayloadSchema } from "../import.schema.js";
import type {
    FGImportPreviewRow,
    FGImportJobResult,
    FGImportJobPayload,
} from "../import.schema.js";
import { bulkUpsertFG, chunkArray } from "../bulk/bulk.upsert.js";
import type { BulkFGRow } from "../bulk/bulk.upsert.js";

const CACHE_PREFIX = "fg:import";
const LOCK_KEY = (id: string) => `fg:import:lock:${id}`;
const WORKER_TTL = 1800;
const CHUNK_SIZE = 500;

type CachedImport = {
    rows: FGImportPreviewRow[];
    total: number;
    valid: number;
    invalid: number;
    createdAt: number;
};

export async function processFGImportJob(
    job: Pick<Job<FGImportJobPayload>, "data" | "updateProgress">,
): Promise<FGImportJobResult> {
    const { import_id, mode } = FGImportJobPayloadSchema.parse(job.data);

    const cache = await ImportCacheService.get<CachedImport>(
        CACHE_PREFIX,
        import_id,
    );
    if (!cache) throw new Error(`Cache not found for import_id=${import_id}`);
    await ImportCacheService.extendTTL(CACHE_PREFIX, import_id, WORKER_TTL);

    // Filter valid rows + dedupe by CODE (last wins)
    const validRows = cache.rows.filter((r) => r.errors.length === 0);
    const deduped = new Map<string, FGImportPreviewRow>();
    for (const row of validRows) deduped.set(row.code, row);
    const rows = [...deduped.values()];

    // Pre-scan existing FGs
    const allCodes = rows.map((r) => r.code);
    const existing = await prisma.finishGood.findMany({
        where: { code: { in: allCodes } },
        select: { code: true, deleted_at: true },
    });
    const existingMap = new Map(existing.map((e) => [e.code, e]));

    // Classify
    let created = 0,
        updated = 0,
        skipped = 0,
        restored = 0;
    const warnings: string[] = [];

    for (const row of rows) {
        const ex = existingMap.get(row.code);
        if (!ex) {
            created++;
        } else if (mode === "skip") {
            skipped++;
        } else if (ex.deleted_at !== null) {
            restored++;
            if (warnings.length < 100)
                warnings.push(`Code ${row.code} dipulihkan dari trash`);
        } else {
            updated++;
        }
    }

    // Collect unique masters
    const uniqueCategories = [
        ...new Set(rows.map((r) => r.category).filter(Boolean)),
    ] as string[];
    const uniqueSizes = [...new Set(rows.map((r) => r.size))];
    const uniqueUoms = [...new Set(rows.map((r) => r.uom ?? "PCS"))];

    // Chunk + upsert
    const chunks = chunkArray(rows, CHUNK_SIZE);
    const totalChunks = chunks.length;
    const actorEmail = "system-import@erp";

    try {
        for (let i = 0; i < chunks.length; i++) {
            const chunk = chunks[i]!;

            await prisma.$transaction(
                async (tx) => {
                    // getOrCreate masters
                    const catMap = new Map<string, string>();
                    for (const name of uniqueCategories) {
                        const rec = await getOrCreateCategory(tx, name);
                        catMap.set(name, rec.id);
                    }
                    const sizeMap = new Map<number, string>();
                    for (const size of uniqueSizes) {
                        const rec = await getOrCreateSize(tx, size);
                        sizeMap.set(size, rec.id);
                    }
                    const uomMap = new Map<string, string>();
                    for (const uom of uniqueUoms) {
                        const rec = await getOrCreateUnit(tx, uom);
                        uomMap.set(uom, rec.id);
                    }

                    const bulkRows: BulkFGRow[] = chunk
                        .filter(
                            (row) =>
                                mode === "update" || !existingMap.has(row.code),
                        )
                        .map((row) => ({
                            code: row.code,
                            name: row.name,
                            gender: row.gender,
                            category_id: row.category
                                ? (catMap.get(row.category) ?? null)
                                : null,
                            size_id: sizeMap.get(row.size)!,
                            unit_id: uomMap.get(row.uom ?? "PCS")!,
                            safety_percentage: row.safety_percentage,
                            distribution_percentage:
                                row.distribution_percentage,
                            z_value: row.z_value ?? null,
                            lead_time: row.lead_time ?? null,
                            updated_by: actorEmail,
                        }));

                    await bulkUpsertFG(tx, bulkRows, mode);
                },
                { maxWait: 60_000, timeout: 120_000 },
            );

            await job.updateProgress(Math.round(((i + 1) / totalChunks) * 100));
        }

        return {
            import_id,
            total: rows.length,
            created,
            updated,
            skipped,
            restored,
            warnings,
        };
    } finally {
        await ImportCacheService.remove(CACHE_PREFIX, import_id);
        await redisClient.del(LOCK_KEY(import_id));
    }
}

export function createFGImportWorker(): Worker<FGImportJobPayload> {
    return new Worker<FGImportJobPayload>(
        QUEUES.FG_IMPORT,
        async (job) => processFGImportJob(job),
        {
            connection: bullConnection,
            concurrency: 1,
            lockDuration: 60_000,
        },
    );
}
```

- [ ] **Step 4: Register worker in src/worker.ts**

Add the following to `src/worker.ts` after the existing fgSheetWorker block:

```ts
import { createFGImportWorker } from "./modules/application/inventory/fg/import/queue/worker.js";

const fgImportWorker = createFGImportWorker();
fgImportWorker.on("error", (err) =>
    logger.error(`Worker error on queue '${QUEUES.FG_IMPORT}'`, {
        error: err.message,
    }),
);
workers.push(fgImportWorker);
logger.info(`Registered worker for queue: ${QUEUES.FG_IMPORT}`);
```

- [ ] **Step 5: Fix typo in test (Step 1 had a typo "processF GImportJob")**

In `import.worker.test.ts`, fix the COALESCE preserve test:

```ts
    test("COALESCE preserves z_value when null in CSV", async () => {
        await processFGImportJob(makeJob()); // set z_value=1.65
```

- [ ] **Step 6: Run worker tests**

```bash
cd api && bun test src/test/inventory/fg/import/import.worker.test.ts
```

Expected: All tests PASS

- [ ] **Step 7: Commit**

```bash
cd api && rtk git add src/modules/application/inventory/fg/import/queue/worker.ts src/worker.ts src/test/inventory/fg/import/import.worker.test.ts && rtk git commit -m "feat(fg-import): add BullMQ worker + worker tests"
```

---

## Task 5: Import Service + Service Tests (TDD)

**Files:**

- Create: `src/modules/application/inventory/fg/import/import.service.ts`
- Create: `src/test/inventory/fg/import/import.service.test.ts`

**Interfaces:**

- Consumes: `ImportCacheService`, `redisClient`, `fgImportQueue`, `enqueueFGImport`, `FGImportJobPayloadSchema`, all schema types
- Produces: `preview(rawRows, headers?)`, `getPreview(import_id)`, `execute(import_id, mode)`, `getStatus(import_id)`

- [ ] **Step 1: Create import.service.test.ts (failing tests)**

```ts
// src/test/inventory/fg/import/import.service.test.ts
import {
    describe,
    test,
    expect,
    mock,
    spyOn,
    beforeEach,
    afterAll,
} from "bun:test";
import prisma from "../../../../config/prisma.js";
import { flushRedis } from "../../setup.js";
import { fgImportQueue } from "../../../../modules/application/inventory/fg/import/queue/queue.js";
import * as importService from "../../../../modules/application/inventory/fg/import/import.service.js";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";
import { redisClient } from "../../../../config/redis.js";
import { FG_IMPORT_HEADERS } from "../../../../modules/application/inventory/fg/import/import.schema.js";

const IMPORT_ID = "22222222-2222-2222-2222-222222222222";
const CACHE_KEY = "fg:import";
const LOCK_KEY = `fg:import:lock:${IMPORT_ID}`;

// Valid CSV header row + 1 data row
const VALID_HEADERS = [
    FG_IMPORT_HEADERS.uid,
    FG_IMPORT_HEADERS.code,
    FG_IMPORT_HEADERS.safety,
    FG_IMPORT_HEADERS.name,
    FG_IMPORT_HEADERS.category,
    FG_IMPORT_HEADERS.gender,
    FG_IMPORT_HEADERS.size,
    FG_IMPORT_HEADERS.uom,
    FG_IMPORT_HEADERS.distribution,
    FG_IMPORT_HEADERS.zValue,
    FG_IMPORT_HEADERS.leadTime,
];
const VALID_DATA_ROW = [
    "",
    "SVC-FG-001",
    "10",
    "Service Test FG",
    "SVC-Cat",
    "UNISEX",
    "40",
    "PCS",
    "20",
    "1.65",
    "14",
];
const INVALID_DATA_ROW = [
    "",
    "",
    "bad",
    "X",
    "",
    "UNISEX",
    "0",
    "PCS",
    "bad",
    "",
    "",
];

const rawRows = (dataRows: string[][]) => [VALID_HEADERS, ...dataRows];

beforeEach(async () => {
    await flushRedis();
});

afterAll(async () => {
    await flushRedis();
    await fgImportQueue.close();
});

describe("preview", () => {
    test("counts total/valid/invalid correctly", async () => {
        const result = await importService.preview(
            rawRows([VALID_DATA_ROW, INVALID_DATA_ROW]),
        );
        expect(result.total).toBe(2);
        expect(result.valid).toBe(1);
        expect(result.invalid).toBe(1);
        expect(result.import_id).toBeDefined();
    });

    test("saves rows to cache", async () => {
        const result = await importService.preview(rawRows([VALID_DATA_ROW]));
        const cached = await ImportCacheService.get<any>(
            CACHE_KEY,
            result.import_id,
        );
        expect(cached).not.toBeNull();
        expect(cached!.rows).toHaveLength(1);
    });

    test("throws 413 when rows exceed MAX_ROWS (5000)", async () => {
        const manyRows = Array(5001).fill(VALID_DATA_ROW);
        await expect(
            importService.preview(rawRows(manyRows)),
        ).rejects.toMatchObject({ status: 413 });
    });

    test("UID-CODE mismatch goes to warnings[], not errors[]", async () => {
        // Seed a FG with code "SVC-REAL-CODE"
        const fg = await prisma.finishGood.create({
            data: {
                id: "33333333-3333-3333-3333-333333333333",
                code: "SVC-REAL-CODE",
                slug: "svc-real-code",
                name: "Real FG",
                gender: "UNISEX",
                status: "ACTIVE",
                updated_by: "test",
            },
        });
        // Row with UID pointing to that FG but different CODE
        const mismatchRow = [
            "33333333-3333-3333-3333-333333333333",
            "SVC-DIFFERENT-CODE",
            "10",
            "Test",
            "Cat",
            "UNISEX",
            "40",
            "PCS",
            "20",
            "",
            "",
        ];
        const result = await importService.preview(rawRows([mismatchRow]));
        expect(result.valid).toBe(1); // still valid
        expect(result.invalid).toBe(0);
        const cached = await ImportCacheService.get<any>(
            CACHE_KEY,
            result.import_id,
        );
        const row = cached!.rows[0];
        expect(row.warnings.length).toBeGreaterThan(0);
        expect(row.errors.length).toBe(0);
        // cleanup
        await prisma.finishGood.delete({ where: { id: fg.id } });
    });
});

describe("getPreview", () => {
    test("returns cached rows", async () => {
        const { import_id } = await importService.preview(
            rawRows([VALID_DATA_ROW]),
        );
        const result = await importService.getPreview(import_id);
        expect(result.rows).toHaveLength(1);
        expect(result.import_id).toBe(import_id);
    });

    test("throws 404 when cache expired", async () => {
        await expect(importService.getPreview(IMPORT_ID)).rejects.toMatchObject(
            { status: 404 },
        );
    });
});

describe("execute", () => {
    test("happy path returns jobId and queued state", async () => {
        const { import_id } = await importService.preview(
            rawRows([VALID_DATA_ROW]),
        );
        const result = await importService.execute(import_id, "update");
        expect(result.state).toBe("queued");
        expect(result.jobId).toBe(import_id);
        // cleanup job
        const job = await fgImportQueue.getJob(import_id);
        await job?.remove();
    });

    test("throws 409 on lock conflict", async () => {
        const { import_id } = await importService.preview(
            rawRows([VALID_DATA_ROW]),
        );
        await redisClient.set(`fg:import:lock:${import_id}`, "1", "EX", 60);
        await expect(
            importService.execute(import_id, "update"),
        ).rejects.toMatchObject({ status: 409 });
    });

    test("throws 400 and releases lock when cache missing", async () => {
        await expect(
            importService.execute(IMPORT_ID, "update"),
        ).rejects.toMatchObject({ status: 400 });
        const lockExists = await redisClient.exists(
            `fg:import:lock:${IMPORT_ID}`,
        );
        expect(lockExists).toBe(0);
    });

    test("throws 400 when valid = 0 and releases lock", async () => {
        const { import_id } = await importService.preview(
            rawRows([INVALID_DATA_ROW]),
        );
        await expect(
            importService.execute(import_id, "update"),
        ).rejects.toMatchObject({ status: 400 });
        const lockExists = await redisClient.exists(
            `fg:import:lock:${import_id}`,
        );
        expect(lockExists).toBe(0);
    });
});

describe("getStatus", () => {
    test("throws 404 when job not found", async () => {
        await expect(importService.getStatus(IMPORT_ID)).rejects.toMatchObject({
            status: 404,
        });
    });

    test("returns queued state for enqueued job", async () => {
        const { import_id } = await importService.preview(
            rawRows([VALID_DATA_ROW]),
        );
        await importService.execute(import_id, "update");
        const status = await importService.getStatus(import_id);
        expect(["queued", "active", "waiting"]).toContain(status.state);
        // cleanup
        const job = await fgImportQueue.getJob(import_id);
        await job?.remove();
    });
});
```

- [ ] **Step 2: Run tests — must fail**

```bash
cd api && bun test src/test/inventory/fg/import/import.service.test.ts
```

Expected: FAIL — `importService` not found

- [ ] **Step 3: Create import.service.ts**

```ts
// src/modules/application/inventory/fg/import/import.service.ts
import { randomUUID } from "crypto";
import prisma from "../../../../config/prisma.js";
import { redisClient } from "../../../../config/redis.js";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";
import {
    BadRequestError,
    NotFoundError,
    ConflictError,
    PayloadTooLargeError,
} from "../../../../lib/errors.js";
import { FGImportRowSchema, FG_IMPORT_HEADERS } from "./import.schema.js";
import type {
    FGImportPreviewRow,
    ResponseFGImportDTO,
    ResponseFGImportPreviewDTO,
    ResponseEnqueueFGImportDTO,
    ResponseFGImportStatusDTO,
    ImportJobState,
} from "./import.schema.js";
import { fgImportQueue, enqueueFGImport } from "./queue/queue.js";

const CACHE_PREFIX = "fg:import";
const LOCK_KEY = (id: string) => `fg:import:lock:${id}`;
const MAX_ROWS = 5000;
const LOCK_TTL = 60;
const CACHE_TTL = 300;

type CachedImport = {
    rows: FGImportPreviewRow[];
    total: number;
    valid: number;
    invalid: number;
    createdAt: number;
};

const HEADER_KEYS = Object.values(FG_IMPORT_HEADERS);

export const preview = async (
    rawRows: string[][],
): Promise<ResponseFGImportDTO> => {
    const [headerRow, ...dataRows] = rawRows;
    if (!headerRow)
        throw new BadRequestError("File kosong atau tidak memiliki header");

    if (dataRows.length > MAX_ROWS) {
        throw new PayloadTooLargeError(
            `File melebihi batas maksimum ${MAX_ROWS} baris`,
        );
    }

    // Build header index map
    const headerIndex = new Map<string, number>();
    headerRow.forEach((h, i) => headerIndex.set(h.trim(), i));
    const col = (key: string, row: string[]): string =>
        row[headerIndex.get(key) ?? -1] ?? "";

    // Parse rows
    const rows: FGImportPreviewRow[] = [];

    for (const raw of dataRows) {
        const obj: Record<string, string> = {};
        for (const key of HEADER_KEYS) {
            obj[key] = col(key, raw);
        }
        const parsed = FGImportRowSchema.safeParse(obj);
        if (!parsed.success) {
            rows.push({
                code: obj[FG_IMPORT_HEADERS.code] ?? "",
                name: obj[FG_IMPORT_HEADERS.name] ?? "",
                gender: "UNISEX",
                size: 0,
                category: obj[FG_IMPORT_HEADERS.category] || null,
                uom: obj[FG_IMPORT_HEADERS.uom] || null,
                distribution_percentage: 0,
                safety_percentage: 0,
                z_value: null,
                lead_time: null,
                uid: obj[FG_IMPORT_HEADERS.uid] || null,
                errors: parsed.error.errors.map((e) => e.message),
                warnings: [],
            });
        } else {
            const d = parsed.data;
            rows.push({
                code: d[FG_IMPORT_HEADERS.code],
                name: d[FG_IMPORT_HEADERS.name],
                gender: d[FG_IMPORT_HEADERS.gender],
                size: d[FG_IMPORT_HEADERS.size] as number,
                category:
                    (d[FG_IMPORT_HEADERS.category] as string | undefined) ??
                    null,
                uom: (d[FG_IMPORT_HEADERS.uom] as string | undefined) ?? null,
                distribution_percentage: d[
                    FG_IMPORT_HEADERS.distribution
                ] as number,
                safety_percentage: d[FG_IMPORT_HEADERS.safety] as number,
                z_value:
                    (d[FG_IMPORT_HEADERS.zValue] as number | undefined) ?? null,
                lead_time:
                    (d[FG_IMPORT_HEADERS.leadTime] as number | undefined) ??
                    null,
                uid: (d[FG_IMPORT_HEADERS.uid] as string | undefined) ?? null,
                errors: [],
                warnings: [],
            });
        }
    }

    // Batch UID cross-check
    const uids = rows.map((r) => r.uid).filter((u): u is string => !!u);
    if (uids.length > 0) {
        const dbFGs = await prisma.finishGood.findMany({
            where: { id: { in: uids } },
            select: { id: true, code: true },
        });
        const uidCodeMap = new Map(dbFGs.map((fg) => [fg.id, fg.code]));
        for (const row of rows) {
            if (row.uid && uidCodeMap.has(row.uid)) {
                const dbCode = uidCodeMap.get(row.uid)!;
                if (dbCode !== row.code) {
                    row.warnings.push(
                        `UID ${row.uid} ditemukan di DB tapi CODE tidak sesuai (DB: ${dbCode})`,
                    );
                }
            }
        }
    }

    const valid = rows.filter((r) => r.errors.length === 0).length;
    const invalid = rows.length - valid;
    const import_id = randomUUID();

    await ImportCacheService.save<CachedImport>(
        CACHE_PREFIX,
        import_id,
        { rows, total: rows.length, valid, invalid, createdAt: Date.now() },
        CACHE_TTL,
    );

    return { import_id, total: rows.length, valid, invalid };
};

export const getPreview = async (
    import_id: string,
): Promise<ResponseFGImportPreviewDTO> => {
    const cache = await ImportCacheService.get<CachedImport>(
        CACHE_PREFIX,
        import_id,
    );
    if (!cache)
        throw new NotFoundError(
            "Import preview tidak ditemukan atau sudah kadaluarsa",
        );
    return { import_id, ...cache };
};

export const execute = async (
    import_id: string,
    mode: "skip" | "update",
): Promise<ResponseEnqueueFGImportDTO> => {
    const locked = await redisClient.set(
        LOCK_KEY(import_id),
        "1",
        "EX",
        LOCK_TTL,
        "NX",
    );
    if (!locked)
        throw new ConflictError("Import sedang diproses, coba lagi sebentar");

    try {
        const cache = await ImportCacheService.get<CachedImport>(
            CACHE_PREFIX,
            import_id,
        );
        if (!cache)
            throw new BadRequestError(
                "Import session tidak ditemukan atau sudah kadaluarsa",
            );
        if (cache.valid <= 0)
            throw new BadRequestError("Tidak ada baris valid untuk diimport");
        await enqueueFGImport(import_id, mode);
        return { import_id, jobId: import_id, state: "queued" };
    } catch (e) {
        await redisClient.del(LOCK_KEY(import_id));
        throw e;
    }
};

const BQ_STATE_MAP: Record<string, ImportJobState> = {
    waiting: "queued",
    "waiting-children": "waiting-children",
    active: "active",
    completed: "completed",
    failed: "failed",
    delayed: "delayed",
    prioritized: "prioritized",
};

export const getStatus = async (
    import_id: string,
): Promise<ResponseFGImportStatusDTO> => {
    const job = await fgImportQueue.getJob(import_id);
    if (!job) throw new NotFoundError("Import job tidak ditemukan");

    const rawState = await job.getState();
    const state: ImportJobState = BQ_STATE_MAP[rawState] ?? "unknown";
    const progress = typeof job.progress === "number" ? job.progress : 0;
    const result =
        state === "completed"
            ? (job.returnvalue as import("./import.schema.js").FGImportJobResult)
            : undefined;
    const failedReason = job.failedReason ?? undefined;
    const attemptsMade = job.attemptsMade;

    return { import_id, state, progress, result, failedReason, attemptsMade };
};
```

- [ ] **Step 4: Run service tests**

```bash
cd api && bun test src/test/inventory/fg/import/import.service.test.ts
```

Expected: All tests PASS

- [ ] **Step 5: Run tsc**

```bash
cd api && rtk tsc --noEmit
```

Expected: 0 errors

- [ ] **Step 6: Commit**

```bash
cd api && rtk git add src/modules/application/inventory/fg/import/import.service.ts src/test/inventory/fg/import/import.service.test.ts && rtk git commit -m "feat(fg-import): add import service + service tests"
```

---

## Task 6: Controller + Route + Mount

**Files:**

- Create: `src/modules/application/inventory/fg/import/import.controller.ts`
- Create: `src/modules/application/inventory/fg/import/import.route.ts`
- Modify: `src/modules/application/inventory/fg/fg.route.ts`

**Interfaces:**

- Consumes: all service functions, `GetUploadedFile`, `ParseCSV`, `ParseXLSX`, `isXlsx`, `getValidated`, `validate`, `requirePerm`, `sendSuccess`, `logActivity`
- Produces: `importRoute` (default export)

- [ ] **Step 1: Create import.controller.ts**

```ts
// src/modules/application/inventory/fg/import/import.controller.ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import { GetUploadedFile } from "../../../../lib/get.file.js";
import { ParseCSV } from "../../../../lib/csv.js";
import { ParseXLSX, isXlsx } from "../../../../lib/excel.js";
import * as importService from "./import.service.js";
import type { RequestFGImportDTO, ParamFGImportDTO } from "./import.schema.js";
import type { RequestUser } from "../../../../types/index.js";

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

export const previewHandler = async (c: Context) => {
    const buffer = await GetUploadedFile(c);
    if (buffer.byteLength > MAX_FILE_SIZE) {
        throw new (
            await import("../../../../lib/errors.js")
        ).PayloadTooLargeError("File melebihi batas 10MB");
    }
    const rawRows = isXlsx(buffer) ? await ParseXLSX(buffer) : ParseCSV(buffer);
    const data = await importService.preview(rawRows);
    await logActivity(
        c,
        "CREATE",
        `FG import preview uploaded #${data.import_id}`,
    );
    return sendSuccess(c, data, 201);
};

export const getPreviewHandler = async (c: Context) => {
    const { import_id } = getValidated<ParamFGImportDTO>(c, "param");
    const data = await importService.getPreview(import_id);
    return sendSuccess(c, data, 200);
};

export const executeHandler = async (c: Context) => {
    const { import_id, mode } = getValidated<RequestFGImportDTO>(c, "json");
    const data = await importService.execute(import_id, mode);
    await logActivity(
        c,
        "CREATE",
        `Import FG enqueued #${import_id} (mode=${mode})`,
    );
    return sendSuccess(c, data, 202);
};

export const getStatusHandler = async (c: Context) => {
    const { import_id } = getValidated<ParamFGImportDTO>(c, "param");
    const data = await importService.getStatus(import_id);
    return sendSuccess(c, data, 200);
};
```

- [ ] **Step 2: Create import.route.ts**

```ts
// src/modules/application/inventory/fg/import/import.route.ts
import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import { RequestFGImportSchema, ParamFGImportSchema } from "./import.schema.js";
import {
    previewHandler,
    getPreviewHandler,
    executeHandler,
    getStatusHandler,
} from "./import.controller.js";
import type { RequestUser } from "../../../../types/index.js";

const importRoute = new Hono<{ Variables: { user: RequestUser } }>();

importRoute.post("/preview", requirePerm("inventory:fg:write"), previewHandler);

importRoute.get(
    "/preview/:import_id",
    requirePerm("inventory:fg:read"),
    validate("param", ParamFGImportSchema),
    getPreviewHandler,
);

importRoute.post(
    "/execute",
    requirePerm("inventory:fg:write"),
    validate("json", RequestFGImportSchema),
    executeHandler,
);

importRoute.get(
    "/status/:import_id",
    requirePerm("inventory:fg:read"),
    validate("param", ParamFGImportSchema),
    getStatusHandler,
);

export default importRoute;
```

- [ ] **Step 3: Mount importRoute in fg.route.ts**

In `src/modules/application/inventory/fg/fg.route.ts`, add before the `fgRoute.get("/", ...)` line:

```ts
// Add import at top:
import importRoute from "./import/import.route.js";

// Add mount BEFORE the first fgRoute.get("/", ...) call and AFTER sheetRoute mount:
fgRoute.route("/import", importRoute);
```

- [ ] **Step 4: Run tsc**

```bash
cd api && rtk tsc --noEmit
```

Expected: 0 errors

- [ ] **Step 5: Commit**

```bash
cd api && rtk git add src/modules/application/inventory/fg/import/import.controller.ts src/modules/application/inventory/fg/import/import.route.ts src/modules/application/inventory/fg/fg.route.ts && rtk git commit -m "feat(fg-import): add controller, route, mount /import in fg.route"
```

---

## Task 7: Route Integration Tests + Final Verification

**Files:**

- Create: `src/test/inventory/fg/import/import.routes.test.ts`

- [ ] **Step 1: Create import.routes.test.ts**

```ts
// src/test/inventory/fg/import/import.routes.test.ts
import {
    describe,
    test,
    expect,
    spyOn,
    beforeAll,
    afterAll,
    afterEach,
} from "bun:test";
import app from "../../../../app.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { getAllPermissions } from "../../../../lib/permissions.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import * as importService from "../../../../modules/application/inventory/fg/import/import.service.js";
import { fgImportQueue } from "../../../../modules/application/inventory/fg/import/queue/queue.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
let superToken: string;

const previewSpy = spyOn(importService, "preview");
const getPreviewSpy = spyOn(importService, "getPreview");
const executeSpy = spyOn(importService, "execute");
const getStatusSpy = spyOn(importService, "getStatus");

const VALID_IMPORT_ID = "44444444-4444-4444-4444-444444444444";

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID,
        role: "superadmin",
        perms: ALL_PERMS,
        is_system: true,
        email: "superadmin@test.local",
    });
});

afterEach(() => {
    previewSpy.mockReset();
    getPreviewSpy.mockReset();
    executeSpy.mockReset();
    getStatusSpy.mockReset();
});

afterAll(async () => {
    previewSpy.mockRestore();
    getPreviewSpy.mockRestore();
    executeSpy.mockRestore();
    getStatusSpy.mockRestore();
    await fgImportQueue.close();
});

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

function makeMultipartCSV(content: string): FormData {
    const fd = new FormData();
    fd.append("file", new File([content], "import.csv", { type: "text/csv" }));
    return fd;
}

const PREVIEW_RESPONSE = {
    import_id: VALID_IMPORT_ID,
    total: 1,
    valid: 1,
    invalid: 0,
};
const PREVIEW_ROW_RESPONSE = {
    ...PREVIEW_RESPONSE,
    rows: [
        {
            code: "FG-001",
            name: "Test",
            gender: "UNISEX",
            size: 40,
            category: null,
            uom: "PCS",
            distribution_percentage: 0,
            safety_percentage: 0,
            z_value: null,
            lead_time: null,
            uid: null,
            errors: [],
            warnings: [],
        },
    ],
    createdAt: Date.now(),
};

describe("POST /api/app/inventory/fg/import/preview", () => {
    test("201 happy path", async () => {
        previewSpy.mockResolvedValue(PREVIEW_RESPONSE);
        const csv =
            "UID,CODE,SAFETY,NAME,CATEGORY,GENDER,SIZE,UOM,DISTRIBUTION,Z VALUE,LEAD TIME\n,FG-001,0,Test,,UNISEX,40,PCS,0,,";
        const res = await app.request("/api/app/inventory/fg/import/preview", {
            method: "POST",
            headers: auth(superToken),
            body: makeMultipartCSV(csv),
        });
        expect(res.status).toBe(201);
        const body = (await res.json()) as any;
        expect(body.data.import_id).toBe(VALID_IMPORT_ID);
    });

    test("401 without token", async () => {
        const res = await app.request("/api/app/inventory/fg/import/preview", {
            method: "POST",
        });
        expect(res.status).toBe(401);
    });

    test("400 without file", async () => {
        const res = await app.request("/api/app/inventory/fg/import/preview", {
            method: "POST",
            headers: auth(superToken),
            body: new FormData(),
        });
        expect(res.status).toBe(400);
    });
});

describe("GET /api/app/inventory/fg/import/preview/:import_id", () => {
    test("200 returns rows", async () => {
        getPreviewSpy.mockResolvedValue(PREVIEW_ROW_RESPONSE);
        const res = await app.request(
            `/api/app/inventory/fg/import/preview/${VALID_IMPORT_ID}`,
            {
                headers: auth(superToken),
            },
        );
        expect(res.status).toBe(200);
    });

    test("404 cache miss", async () => {
        getPreviewSpy.mockRejectedValue(
            Object.assign(new Error("not found"), { status: 404 }),
        );
        const res = await app.request(
            `/api/app/inventory/fg/import/preview/${VALID_IMPORT_ID}`,
            {
                headers: auth(superToken),
            },
        );
        expect(res.status).toBe(404);
    });

    test("400 invalid UUID param", async () => {
        const res = await app.request(
            "/api/app/inventory/fg/import/preview/not-a-uuid",
            {
                headers: auth(superToken),
            },
        );
        expect(res.status).toBe(400);
    });
});

describe("POST /api/app/inventory/fg/import/execute", () => {
    test("202 happy path", async () => {
        executeSpy.mockResolvedValue({
            import_id: VALID_IMPORT_ID,
            jobId: VALID_IMPORT_ID,
            state: "queued" as const,
        });
        const res = await app.request("/api/app/inventory/fg/import/execute", {
            method: "POST",
            headers: {
                ...auth(superToken),
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ import_id: VALID_IMPORT_ID }),
        });
        expect(res.status).toBe(202);
    });

    test("409 lock conflict", async () => {
        executeSpy.mockRejectedValue(
            Object.assign(new Error("conflict"), { status: 409 }),
        );
        const res = await app.request("/api/app/inventory/fg/import/execute", {
            method: "POST",
            headers: {
                ...auth(superToken),
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ import_id: VALID_IMPORT_ID }),
        });
        expect(res.status).toBe(409);
    });

    test("400 Zod — import_id not UUID", async () => {
        const res = await app.request("/api/app/inventory/fg/import/execute", {
            method: "POST",
            headers: {
                ...auth(superToken),
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ import_id: "not-a-uuid" }),
        });
        expect(res.status).toBe(400);
    });

    test("400 Zod — mode invalid", async () => {
        const res = await app.request("/api/app/inventory/fg/import/execute", {
            method: "POST",
            headers: {
                ...auth(superToken),
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                import_id: VALID_IMPORT_ID,
                mode: "invalid",
            }),
        });
        expect(res.status).toBe(400);
    });

    test("401 without token", async () => {
        const res = await app.request("/api/app/inventory/fg/import/execute", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ import_id: VALID_IMPORT_ID }),
        });
        expect(res.status).toBe(401);
    });
});

describe("GET /api/app/inventory/fg/import/status/:import_id", () => {
    test("200 returns state", async () => {
        getStatusSpy.mockResolvedValue({
            import_id: VALID_IMPORT_ID,
            state: "queued" as const,
            progress: 0,
        });
        const res = await app.request(
            `/api/app/inventory/fg/import/status/${VALID_IMPORT_ID}`,
            {
                headers: auth(superToken),
            },
        );
        expect(res.status).toBe(200);
    });

    test("404 job not found", async () => {
        getStatusSpy.mockRejectedValue(
            Object.assign(new Error("not found"), { status: 404 }),
        );
        const res = await app.request(
            `/api/app/inventory/fg/import/status/${VALID_IMPORT_ID}`,
            {
                headers: auth(superToken),
            },
        );
        expect(res.status).toBe(404);
    });

    test("401 without token", async () => {
        const res = await app.request(
            `/api/app/inventory/fg/import/status/${VALID_IMPORT_ID}`,
        );
        expect(res.status).toBe(401);
    });
});
```

- [ ] **Step 2: Run route tests**

```bash
cd api && bun test src/test/inventory/fg/import/import.routes.test.ts
```

Expected: All tests PASS

- [ ] **Step 3: Run full import test suite**

```bash
cd api && bun test src/test/inventory/fg/import/
```

Expected: All tests PASS

- [ ] **Step 4: Run all FG tests (regression check)**

```bash
cd api && bun test src/test/inventory/fg/
```

Expected: All tests PASS

- [ ] **Step 5: Run tsc**

```bash
cd api && rtk tsc --noEmit
```

Expected: 0 errors

- [ ] **Step 6: Commit**

```bash
cd api && rtk git add src/test/inventory/fg/import/import.routes.test.ts && rtk git commit -m "test(fg-import): add route integration tests"
```

- [ ] **Step 7: Run full test suite**

```bash
cd api && bun test
```

Expected: All tests PASS — no regressions

---

## Self-Review Checklist

- [x] Sheet sync extension (Task 1) — fgToDataRow 10 items, constants updated, tests updated
- [x] ParseXLSX (Task 2) — exceljs, handles rich text + formula cells, isXlsx magic bytes
- [x] Schema (Task 2) — 4-pair base (Request/Response/Param; Query N/A), FGImportJobPayloadSchema exported for worker re-validation
- [x] Queue (Task 2) — jobId=import_id, worker options per spec
- [x] Bulk upsert (Task 3) — two-pass SQL, COALESCE for z_value/lead_time, explicit row type UpsertedRow, no any
- [x] Worker (Task 4) — FGImportJobPayloadSchema.parse at top, dedupe last-wins, pre-scan classify, chunk 500, $transaction maxWait/timeout, finally releases cache+lock
- [x] Service (Task 5) — MAX_ROWS 413, UID cross-check batch query, warnings[] not errors[], lock release in catch, getStatus maps BullMQ states
- [x] Controller (Task 6) — MAX_FILE_SIZE check, isXlsx detection, logActivity on both POST handlers, sendSuccess with correct status codes
- [x] Routes (Task 6) — requirePerm on every route, validate on json/param routes, default export
- [x] fg.route.ts mount (Task 6) — /import before /:slug
- [x] All tests (Task 7) — service unit, worker unit, route integration; afterAll closes queue
- [x] Security — MIME via magic bytes (not user-provided header), file size before parse, UUID-validated Redis keys, worker re-validates payload
