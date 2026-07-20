# FG/RM Stock Import Pipeline (BullMQ) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bulk import stok FG/RM per lokasi dari file CSV (SET semantics) lewat pipeline BullMQ, melengkapi endpoint manual `/adjust` yang sudah live.

**Architecture:** Reuse pola `apps/api/src/modules/application/inventory/{fg,rm}/import/` (master-data import BullMQ, sudah live) diterapkan ke domain stok — target model `FGStock`/`RMStock`/`StockMovement` yang sudah merged (PR #1). Preview→cache Redis→execute→lock+enqueue→worker bulk-upsert via Prisma native `upsert()` per location-group (bukan raw SQL unnest — satu `$transaction` per grup), row-lock `SELECT...FOR UPDATE` reuse dari `adjust()` (tidak ada lock Redis kedua).

**Tech Stack:** Prisma (PostgreSQL), Hono (BE), BullMQ + Redis (import.cache + queue), TanStack Start + TanStack Query + React 19 (FE), Bun, Zod.

**Spec:** `docs/superpowers/specs/2026-07-20-fg-rm-stock-import-design.md`

## Global Constraints

Gate rules carried from the design spec's SOP Compliance section (§9) — apply to every task below:

- **R002** — `executeHandler` calls `logActivity(c, "CREATE", "Import stock {FG|RM} #<import_id>")` after enqueue success.
- **R003** — bulk upsert per location-group wraps `SELECT...FOR UPDATE` + `tx.stockMovement.create()` + `tx.{fg,rm}Stock.upsert()` in one `prisma.$transaction` (one transaction per group, not batched across groups — see spec §5.3).
- **R004** — all handlers return `sendSuccess(c, data, status)`, never raw `c.json`.
- **R005 + Iron Law** — shared schema exports exactly the base pairs (Request/Response/Param + DTO); no derived `RequestCreate*`/`RequestUpdate*`.
- **R006** — route files `export default`.
- **R007** — `execute()`'s Redis lock acquire wrapped try/catch releasing lock in `catch` before rethrow.
- **D1** — only `import.service.ts` and `bulk/bulk.upsert.ts` import `config/prisma.ts` within each `stock/import/` dir.
- **Race safety** — bulk upsert MUST row-lock via `SELECT...FOR UPDATE` (raw, parameterized, inside `$transaction`) before computing delta — same pattern as `adjust()`, no separate Redis per-location lock needed (verified in spec §2.6).
- **Identity columns** — file uses `CODE` (FG, matches `FinishGood.code` + master-export headers) / `BARCODE` (RM, matches `RawMaterial.barcode`) — NOT slug (that's the `/adjust` convention, deliberately different, see spec §2.3).
- **Semantics** — SET (replace), not ADD. Delta computed server-side; skip movement when delta == 0.
- **Reason** — hardcoded server-side per batch: `"Stock Opname <Bulan Indonesia> <Tahun>"`, computed at worker-processing time, not upload time.
- **Invalid rows** — skip per-row (partial success), never reject the whole file for one bad row.
- **CSV only** — reuse `GetUploadedFile` (`lib/get.file.ts`) as-is. No XLSX (`lib/excel.ts` removed — zero real consumers, see commit history on this branch).
- **RBAC FE wiring** — every FE route entry gates via `beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.inventory.{fgWrite,rmWrite})` (upload/execute is a write action); sidebar entry with matching `perm:`. See `rbac-permissions` skill.
- **Testing** — every bulk-upsert test file includes a race-condition case (worker bulk-upsert vs `/adjust` manual on same `(entity_id, location_id)`, assert no lost update), per `backend-testing`.

## Execution order — read before dispatching

Shared schema (Task 1+2) is the only real fork point. This module needs **zero
migration** (all Prisma models already exist from the stock-monitoring feature) —
there is no DB gate at all, unlike the prior plan. Three tracks run in parallel
once Task 0 (tiny, shared `config/queue.ts` edit) and Tasks 1-2 (shared schema)
land. Note Task 1 Step 1 creates `packages/shared/src/lib/sanitize-number.ts` —
Task 2 imports that same file rather than redefining it, so Task 2's Step 1
strictly depends on Task 1's Step 1 (not all of Task 1) even though they're
otherwise parallel-safe (different schema files).

```
Task 0 (config/queue.ts — add 2 queue name constants) — quick, sequential first
Task 1+2 (shared schema FG+RM, @erp/shared) — the fork point
        │
   ┌────┴─────────────────────────────────────┐
   ▼                                            ▼
BE track                                      FE track — starts immediately,
Task 3→4→5→6 (FG: service→bulk→worker→route)  zero DB/queue dependency, only
Task 7 (RM: mirror 3-6)                       imports @erp/shared
                                               Task 8→9 (FE FG)
                                               Task 10 (FE RM: mirror 8-9)
```

Within BE: Task 3 (service) needs Task 1 (schema) done. Task 4 (bulk) is
independent of Task 3 (different file, no import between them until Task 5
wires them together) — Task 3 and Task 4 CAN run parallel. Task 5 (worker)
needs both Task 3 (service's `ImportCacheService` usage pattern) and Task 4
(bulk upsert function) — sequential after both. Task 6 (controller/route)
needs Task 3+5. Task 7 (RM) is fully parallel to Tasks 3-6 (different files,
`rm/stock/import/` vs `fg/stock/import/`) once Task 2 lands.

See root `CLAUDE.md` § "Execution Order — Contract-First Fork Point" for the
project-wide rule this follows.

---

## File Map

### Global config (modify, no migration)

- `apps/api/src/config/queue.ts` — add `FG_STOCK_IMPORT`, `RM_STOCK_IMPORT`
- `apps/api/src/worker.ts` — register both new workers

### Shared schemas (new)

- `packages/shared/src/inventory/fg/stock/import/import.schema.ts`
- `packages/shared/src/inventory/rm/stock/import/import.schema.ts`

### BE — FG Stock Import domain (new dir)

| File                                                                                         | Action                                           |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `apps/api/src/modules/application/inventory/fg/stock/import/import.schema.ts`                | Create — re-export from `@erp/shared`            |
| `apps/api/src/modules/application/inventory/fg/stock/import/import.service.ts`               | Create — preview, execute, getStatus, getPreview |
| `apps/api/src/modules/application/inventory/fg/stock/import/bulk/bulk.upsert.ts`             | Create — `applyFGStockImport`                    |
| `apps/api/src/modules/application/inventory/fg/stock/import/queue/fg-stock-import.queue.ts`  | Create                                           |
| `apps/api/src/modules/application/inventory/fg/stock/import/queue/fg-stock-import.worker.ts` | Create                                           |
| `apps/api/src/modules/application/inventory/fg/stock/import/import.controller.ts`            | Create                                           |
| `apps/api/src/modules/application/inventory/fg/stock/import/import.route.ts`                 | Create                                           |
| Modify: `apps/api/src/modules/application/inventory/fg/stock/stock.route.ts`                 | Add `.route("/import", importRoute)`             |
| `apps/api/src/test/inventory/fg/stock/import/bulk.test.ts`                                   | Create                                           |
| `apps/api/src/test/inventory/fg/stock/import/service.test.ts`                                | Create                                           |
| `apps/api/src/test/inventory/fg/stock/import/route.test.ts`                                  | Create                                           |

### BE — RM Stock Import domain

Same as FG, mirror `fg` → `rm` in path and content (Task 7).

### FE — FG Stock Import domain (new dir, mirrors `fg/import` FE wizard)

| File                                                                   | Action                     |
| ---------------------------------------------------------------------- | -------------------------- |
| `apps/web/src/features/inventory/fg/stock/import/import.service.ts`    | Create                     |
| `apps/web/src/features/inventory/fg/stock/import/import.queries.ts`    | Create                     |
| `apps/web/src/features/inventory/fg/stock/import/use.import.ts`        | Create                     |
| `apps/web/src/features/inventory/fg/stock/import/components/index.tsx` | Create — 4-step wizard     |
| `apps/web/src/app/(application)/inventory/fg/stock/import/index.tsx`   | Create — route entry       |
| Modify: `apps/web/src/components/layout/sidebar.config.ts`             | Add "Import Stok FG" entry |

### FE — RM Stock Import domain

Same as FG, mirror (Task 10).

---

## Tasks

### TASK 0: Global config — queue names

**REQUIRED SKILL:** `backend-import-pipeline`

**Files:**

- Modify: `apps/api/src/config/queue.ts`

- [ ] **Step 1: Add queue name constants**

Current file (`apps/api/src/config/queue.ts`) has a `QUEUES` const object. Add two
keys, keeping the existing `prefix` pattern:

```ts
export const QUEUES = {
  EXAMPLE: `${prefix}example`,
  FX_RATE: `${prefix}fx-rate-refresh`,
  ACTIVITY_LOG: `${prefix}activity-log-cleanup`,
  FG_SHEET_SYNC: `${prefix}fg-sheet-sync`,
  FG_IMPORT: `${prefix}fg-import`,
  RM_IMPORT: `${prefix}rm-import`,
  FG_STOCK_IMPORT: `${prefix}fg-stock-import`,
  RM_STOCK_IMPORT: `${prefix}rm-stock-import`,
  SUPPLIER_IMPORT: `${prefix}supplier-import`,
  SUPPLIER_FRAGRANCE_IMPORT: `${prefix}supplier-fragrance-import`,
  SUPPLIER_SHEET_SYNC: `${prefix}supplier-sheet-sync`,
  SUPPLIER_FRAGRANCE_SHEET_SYNC: `${prefix}supplier-fragrance-sheet-sync`,
  RM_SHEET_SYNC: `${prefix}rm-sheet-sync`,
} as const;
```

(Insert `FG_STOCK_IMPORT`/`RM_STOCK_IMPORT` lines after `RM_IMPORT` — exact
position doesn't matter, object key order is not semantic here.)

- [ ] **Step 2: Verify typecheck**

```bash
cd apps/api && bunx tsc --noEmit
```

Expected: clean (no consumers yet, just adding unused-so-far constants).

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/config/queue.ts
git commit -m "feat(stock-import): add FG/RM stock import queue names"
```

---

### TASK 1: Shared schema — FG Stock Import

**REQUIRED SKILL:** `backend-schema-dto`

**Files:**

- Create: `packages/shared/src/inventory/fg/stock/import/import.schema.ts`

- [ ] **Step 1: Create the shared sanitizer helper**

FG and RM row schemas both need identical numeric sanitization. Extract it
once instead of duplicating — `packages/shared/src/lib/` already exists as
the convention for cross-domain shared helpers:

```ts
// packages/shared/src/lib/sanitize-number.ts
export function sanitizeNumber(val: unknown): unknown {
  if (val === "" || val === null || val === undefined) return undefined;
  if (typeof val === "number") return val;
  if (typeof val === "string") {
    const cleaned = val.replace(/[,\s]/g, "").trim();
    if (cleaned === "") return undefined;
    const num = Number(cleaned);
    return Number.isNaN(num) ? undefined : num;
  }
  return val;
}
```

- [ ] **Step 2: Write the shared schema, importing the sanitizer**

```ts
// packages/shared/src/inventory/fg/stock/import/import.schema.ts
import { z } from "zod";
import { sanitizeNumber } from "../../../../lib/sanitize-number.js";

// ─── Header constants ───────────────────────────────────────────────────
export const FG_STOCK_IMPORT_HEADERS = {
  code: "CODE",
  location: "LOCATION",
  qty: "QTY",
} as const;

// ─── Row schema (preview-time Zod validation) ───────────────────────────
export const FGStockImportRowSchema = z.object({
  [FG_STOCK_IMPORT_HEADERS.code]: z
    .string()
    .min(1, "CODE wajib diisi")
    .max(100),
  [FG_STOCK_IMPORT_HEADERS.location]: z
    .string()
    .min(1, "LOCATION wajib diisi")
    .max(255),
  [FG_STOCK_IMPORT_HEADERS.qty]: z.preprocess(
    sanitizeNumber,
    z.coerce.number().int("QTY harus integer").min(0, "QTY harus >= 0"),
  ),
});
export type FGStockImportRowDTO = z.input<typeof FGStockImportRowSchema>;

// ─── Request: execute ────────────────────────────────────────────────────
export const RequestExecuteFGStockImportSchema = z.object({
  import_id: z.string().guid("Import ID tidak valid"),
});
export type RequestExecuteFGStockImportDTO = z.input<
  typeof RequestExecuteFGStockImportSchema
>;

// ─── Param: :import_id path ──────────────────────────────────────────────
export const ParamFGStockImportSchema = z.object({
  import_id: z.string().guid("Import ID tidak valid"),
});
export type ParamFGStockImportDTO = z.input<typeof ParamFGStockImportSchema>;

// ─── Preview row (post-lookup, cached) ───────────────────────────────────
export type FGStockImportPreviewRow = {
  code: string;
  location: string;
  qty: number;
  errors: string[];
};

// ─── Response: preview summary ───────────────────────────────────────────
export const ResponseFGStockImportSchema = z.object({
  import_id: z.string(),
  total: z.number().int(),
  valid: z.number().int(),
  invalid: z.number().int(),
});
export type ResponseFGStockImportDTO = z.infer<
  typeof ResponseFGStockImportSchema
>;

export type ResponseFGStockImportPreviewDTO = ResponseFGStockImportDTO & {
  rows: FGStockImportPreviewRow[];
  createdAt: number;
};

// ─── Response: enqueue result ────────────────────────────────────────────
export type ResponseEnqueueFGStockImportDTO = {
  import_id: string;
  jobId: string;
  state: "queued";
};

// ─── Job state + result ──────────────────────────────────────────────────
export type ImportJobState =
  | "queued"
  | "active"
  | "completed"
  | "failed"
  | "delayed"
  | "waiting-children"
  | "prioritized"
  | "unknown";

export type FGStockImportJobResult = {
  import_id: string;
  total: number;
  applied: number;
  unchanged: number;
  skipped: number;
  warnings: string[];
};

export type ResponseFGStockImportStatusDTO = {
  import_id: string;
  state: ImportJobState;
  progress: number;
  result?: FGStockImportJobResult;
  failedReason?: string;
  attemptsMade?: number;
};

// ─── Worker job payload ───────────────────────────────────────────────────
export const FGStockImportJobPayloadSchema = z.object({
  import_id: z.string().guid(),
  actorEmail: z.string().email(),
});
export type FGStockImportJobPayload = z.infer<
  typeof FGStockImportJobPayloadSchema
>;
```

- [ ] **Step 3: Typecheck**

```bash
cd packages/shared && bunx tsc --noEmit
```

Expected: clean.

- [ ] **Step 4: Commit**

```bash
git add packages/shared/src/lib/sanitize-number.ts packages/shared/src/inventory/fg/stock/import/import.schema.ts
git commit -m "feat(stock-import): add FG stock import shared schema (contract) + shared sanitizer"
```

---

### TASK 2: Shared schema — RM Stock Import

**REQUIRED SKILL:** `backend-schema-dto`

**Files:**

- Create: `packages/shared/src/inventory/rm/stock/import/import.schema.ts`

- [ ] **Step 1: Write the shared schema, reusing Task 1's sanitizer**

Same shape as Task 1, substituting `code`→`barcode`, FG→RM, and `qty` as
Decimal (no `.int()`) matching `RMStock.qty`. Do NOT redefine `sanitizeNumber`
here — import the same helper Task 1 created:

```ts
// packages/shared/src/inventory/rm/stock/import/import.schema.ts
import { z } from "zod";
import { sanitizeNumber } from "../../../../lib/sanitize-number.js";

export const RM_STOCK_IMPORT_HEADERS = {
  barcode: "BARCODE",
  location: "LOCATION",
  qty: "QTY",
} as const;

export const RMStockImportRowSchema = z.object({
  [RM_STOCK_IMPORT_HEADERS.barcode]: z
    .string()
    .min(1, "BARCODE wajib diisi")
    .max(50),
  [RM_STOCK_IMPORT_HEADERS.location]: z
    .string()
    .min(1, "LOCATION wajib diisi")
    .max(255),
  [RM_STOCK_IMPORT_HEADERS.qty]: z.preprocess(
    sanitizeNumber,
    z.coerce.number().min(0, "QTY harus >= 0"),
  ),
});
export type RMStockImportRowDTO = z.input<typeof RMStockImportRowSchema>;

export const RequestExecuteRMStockImportSchema = z.object({
  import_id: z.string().guid("Import ID tidak valid"),
});
export type RequestExecuteRMStockImportDTO = z.input<
  typeof RequestExecuteRMStockImportSchema
>;

export const ParamRMStockImportSchema = z.object({
  import_id: z.string().guid("Import ID tidak valid"),
});
export type ParamRMStockImportDTO = z.input<typeof ParamRMStockImportSchema>;

export type RMStockImportPreviewRow = {
  barcode: string;
  location: string;
  qty: number;
  errors: string[];
};

export const ResponseRMStockImportSchema = z.object({
  import_id: z.string(),
  total: z.number().int(),
  valid: z.number().int(),
  invalid: z.number().int(),
});
export type ResponseRMStockImportDTO = z.infer<
  typeof ResponseRMStockImportSchema
>;

export type ResponseRMStockImportPreviewDTO = ResponseRMStockImportDTO & {
  rows: RMStockImportPreviewRow[];
  createdAt: number;
};

export type ResponseEnqueueRMStockImportDTO = {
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

export type RMStockImportJobResult = {
  import_id: string;
  total: number;
  applied: number;
  unchanged: number;
  skipped: number;
  warnings: string[];
};

export type ResponseRMStockImportStatusDTO = {
  import_id: string;
  state: ImportJobState;
  progress: number;
  result?: RMStockImportJobResult;
  failedReason?: string;
  attemptsMade?: number;
};

export const RMStockImportJobPayloadSchema = z.object({
  import_id: z.string().guid(),
  actorEmail: z.string().email(),
});
export type RMStockImportJobPayload = z.infer<
  typeof RMStockImportJobPayloadSchema
>;
```

- [ ] **Step 2: Typecheck**

```bash
cd packages/shared && bunx tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add packages/shared/src/inventory/rm/stock/import/import.schema.ts
git commit -m "feat(stock-import): add RM stock import shared schema (contract)"
```

---

### TASK 3: BE FG Stock Import — Schema re-export + Service

**REQUIRED SKILL:** `backend-schema-dto`, `backend-service`, `backend-type-safety`

**Files:**

- Create: `apps/api/src/modules/application/inventory/fg/stock/import/import.schema.ts`
- Create: `apps/api/src/modules/application/inventory/fg/stock/import/import.service.ts`
- Create: `apps/api/src/test/inventory/fg/stock/import/service.test.ts`

- [ ] **Step 1: Schema re-export**

```ts
// apps/api/src/modules/application/inventory/fg/stock/import/import.schema.ts
export * from "@erp/shared/inventory/fg/stock/import/import.schema";
```

- [ ] **Step 2: Write failing service tests**

```ts
// apps/api/src/test/inventory/fg/stock/import/service.test.ts
import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { prisma } from "../../../../../config/prisma.js";
import { redisClient } from "../../../../../config/redis.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import * as importService from "../../../../../modules/application/inventory/fg/stock/import/import.service.js";
import type { ResponseFGStockImportPreviewDTO } from "../../../../../modules/application/inventory/fg/stock/import/import.schema.js";

const ACTOR = "stock-import.test@test.local";
const PREFIX = "fg:stock:import";

async function seedWarehouse() {
  return prisma.warehouse.upsert({
    where: { slug: "stkimp-wh-fg" },
    update: {},
    create: {
      slug: "stkimp-wh-fg",
      name: "StkImp WH FG",
      type: ["FINISH_GOODS"],
      updated_by: ACTOR,
    },
  });
}

beforeEach(async () => {
  await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
  await prisma.fGStock.deleteMany();
  await prisma.finishGood.deleteMany({
    where: { code: { startsWith: "STKIMP-" } },
  });
});

afterEach(async () => {
  await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
  await prisma.fGStock.deleteMany();
  await prisma.finishGood.deleteMany({
    where: { code: { startsWith: "STKIMP-" } },
  });
});

describe("stockImportService.preview", () => {
  test("returns valid=0 when no rows match master", async () => {
    const buffer = Buffer.from("CODE,LOCATION,QTY\nNOPE-CODE,nope-loc,10\n");
    const result = await importService.preview(buffer, ACTOR);
    expect(result.total).toBe(1);
    expect(result.valid).toBe(0);
    expect(result.invalid).toBe(1);
  });

  test("returns valid row when CODE + LOCATION match master", async () => {
    const fg = await prisma.finishGood.create({
      data: {
        code: "STKIMP-FG-001",
        slug: "stkimp-fg-001",
        name: "Import Test FG",
        category: { create: { slug: "stkimp-cat", name: "StkImp Cat" } },
        size: { create: { size: 99001 } },
        unit: { create: { slug: "pcs-imp", name: "PCS" } },
      },
    });
    const wh = await seedWarehouse();
    const buffer = Buffer.from(`CODE,LOCATION,QTY\n${fg.code},${wh.slug},25\n`);

    const result = await importService.preview(buffer, ACTOR);
    expect(result.valid).toBe(1);
    expect(result.invalid).toBe(0);
  });

  test("throws 400 on empty file", async () => {
    const buffer = Buffer.from("CODE,LOCATION,QTY\n");
    await expect(importService.preview(buffer, ACTOR)).rejects.toMatchObject({
      statusCode: 400,
    });
  });
});

describe("stockImportService.execute", () => {
  test("throws 400 when cache missing", async () => {
    await expect(
      importService.execute(crypto.randomUUID(), ACTOR),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  test("throws 409 on double execute before lock expires", async () => {
    const importId = crypto.randomUUID();
    const payload: ResponseFGStockImportPreviewDTO = {
      import_id: importId,
      total: 1,
      valid: 1,
      invalid: 0,
      createdAt: Date.now(),
      rows: [
        {
          code: "STKIMP-FG-001",
          location: "stkimp-wh-fg",
          qty: 10,
          errors: [],
        },
      ],
    };
    await ImportCacheService.save(PREFIX, importId, payload, ACTOR);

    await importService.execute(importId, ACTOR);
    await expect(importService.execute(importId, ACTOR)).rejects.toMatchObject({
      statusCode: 409,
    });

    await redisClient.del(`${PREFIX}:lock:${importId}`);
    await ImportCacheService.remove(PREFIX, importId);
  });

  test("enqueues job with jobId = import_id", async () => {
    const importId = crypto.randomUUID();
    const payload: ResponseFGStockImportPreviewDTO = {
      import_id: importId,
      total: 1,
      valid: 1,
      invalid: 0,
      createdAt: Date.now(),
      rows: [
        {
          code: "STKIMP-FG-001",
          location: "stkimp-wh-fg",
          qty: 10,
          errors: [],
        },
      ],
    };
    await ImportCacheService.save(PREFIX, importId, payload, ACTOR);

    const result = await importService.execute(importId, ACTOR);
    expect(result.import_id).toBe(importId);
    expect(result.jobId).toBe(importId);
    expect(result.state).toBe("queued");

    await redisClient.del(`${PREFIX}:lock:${importId}`);
    await ImportCacheService.remove(PREFIX, importId);
  });
});

describe("stockImportService.getPreview / getStatus", () => {
  test("getPreview throws 404 when cache expired/missing", async () => {
    await expect(
      importService.getPreview(crypto.randomUUID(), ACTOR),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  test("getStatus throws 404 when job not found", async () => {
    await expect(
      importService.getStatus(crypto.randomUUID(), ACTOR),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
cd apps/api
NODE_ENV=test bun test src/test/inventory/fg/stock/import/service.test.ts
```

Expected: fails — `import.service.js` module not found / functions undefined.

- [ ] **Step 4: Implement the service**

```ts
// apps/api/src/modules/application/inventory/fg/stock/import/import.service.ts
import { prisma } from "../../../../../../config/prisma.js";
import { redisClient } from "../../../../../../config/redis.js";
import { ImportCacheService } from "../../../../../../lib/utils/import.cache.js";
import { ParseCSV } from "../../../../../../lib/csv.js";
import {
  BadRequestError,
  NotFoundError,
  ConflictError,
} from "../../../../../../lib/errors.js";
import {
  enqueueFGStockImport,
  fgStockImportQueue,
} from "./queue/fg-stock-import.queue.js";
import {
  FG_STOCK_IMPORT_HEADERS,
  FGStockImportRowSchema,
  type FGStockImportPreviewRow,
  type ResponseFGStockImportPreviewDTO,
  type ResponseEnqueueFGStockImportDTO,
  type ResponseFGStockImportStatusDTO,
  type ImportJobState,
} from "./import.schema.js";

const PREFIX = "fg:stock:import";
const MAX_ROWS = 5000;

export const preview = async (
  buffer: Buffer,
  ownerEmail: string,
): Promise<ResponseFGStockImportPreviewDTO> => {
  const rawRows = ParseCSV(buffer);
  if (rawRows.length <= 1) {
    throw new BadRequestError("File kosong atau hanya berisi header");
  }

  const headers = rawRows[0]!.map((h) => h.toUpperCase().trim());
  const expectedKeys = [
    FG_STOCK_IMPORT_HEADERS.code,
    FG_STOCK_IMPORT_HEADERS.location,
    FG_STOCK_IMPORT_HEADERS.qty,
  ];
  for (const key of expectedKeys) {
    if (!headers.includes(key)) {
      throw new BadRequestError(`Header wajib '${key}' tidak ditemukan`);
    }
  }

  const dataRows = rawRows.slice(1).filter((r) => r.some((c) => c.trim()));
  if (dataRows.length > MAX_ROWS) {
    throw new BadRequestError(`File melebihi batas maksimum ${MAX_ROWS} baris`);
  }

  const colIdx = {
    code: headers.indexOf(FG_STOCK_IMPORT_HEADERS.code),
    location: headers.indexOf(FG_STOCK_IMPORT_HEADERS.location),
    qty: headers.indexOf(FG_STOCK_IMPORT_HEADERS.qty),
  };

  const parsedRows = dataRows.map((r) => {
    const rowObj = {
      [FG_STOCK_IMPORT_HEADERS.code]: r[colIdx.code] ?? "",
      [FG_STOCK_IMPORT_HEADERS.location]: r[colIdx.location] ?? "",
      [FG_STOCK_IMPORT_HEADERS.qty]: r[colIdx.qty] ?? "",
    };
    const parsed = FGStockImportRowSchema.safeParse(rowObj);
    if (!parsed.success) {
      return {
        code: rowObj[FG_STOCK_IMPORT_HEADERS.code],
        location: rowObj[FG_STOCK_IMPORT_HEADERS.location],
        qty: 0,
        errors: parsed.error.issues.map((i) => i.message),
      };
    }
    return {
      code: parsed.data[FG_STOCK_IMPORT_HEADERS.code],
      location: parsed.data[FG_STOCK_IMPORT_HEADERS.location],
      qty: parsed.data[FG_STOCK_IMPORT_HEADERS.qty],
      errors: [] as string[],
    };
  });

  // Batch-lookup master — no N+1
  const codes = [...new Set(parsedRows.map((r) => r.code).filter(Boolean))];
  const [fgs, warehouses, outlets] = await Promise.all([
    prisma.finishGood.findMany({
      where: { code: { in: codes }, deleted_at: null },
      select: { code: true },
    }),
    prisma.warehouse.findMany({
      where: { type: { has: "FINISH_GOODS" }, deleted_at: null },
      select: { slug: true },
    }),
    prisma.outlet.findMany({
      where: { deleted_at: null },
      select: { code: true },
    }),
  ]);
  const knownCodes = new Set(fgs.map((f) => f.code));
  const knownLocations = new Set([
    ...warehouses.map((w) => w.slug),
    ...outlets.map((o) => o.code),
  ]);

  const rows: FGStockImportPreviewRow[] = parsedRows.map((r) => {
    const errors = [...r.errors];
    if (errors.length === 0) {
      if (!knownCodes.has(r.code))
        errors.push(`FG dengan CODE '${r.code}' tidak ditemukan`);
      if (!knownLocations.has(r.location))
        errors.push(`Lokasi '${r.location}' tidak ditemukan`);
    }
    return { code: r.code, location: r.location, qty: r.qty, errors };
  });

  const valid = rows.filter((r) => r.errors.length === 0).length;
  const invalid = rows.length - valid;
  const importId = crypto.randomUUID();
  const createdAt = Date.now();

  const payload: ResponseFGStockImportPreviewDTO = {
    import_id: importId,
    total: rows.length,
    valid,
    invalid,
    createdAt,
    rows,
  };
  await ImportCacheService.save(PREFIX, importId, payload, ownerEmail);

  return payload;
};

export const getPreview = async (
  importId: string,
  requesterEmail: string,
): Promise<ResponseFGStockImportPreviewDTO> => {
  const cache = await ImportCacheService.get<ResponseFGStockImportPreviewDTO>(
    PREFIX,
    importId,
    requesterEmail,
  );
  if (!cache)
    throw new NotFoundError(
      "Import preview tidak ditemukan atau sudah kadaluarsa",
    );
  return cache;
};

export const execute = async (
  importId: string,
  actorEmail: string,
): Promise<ResponseEnqueueFGStockImportDTO> => {
  const lockKey = `${PREFIX}:lock:${importId}`;
  const locked = await redisClient.set(lockKey, "1", "EX", 1800, "NX");
  if (!locked) {
    throw new ConflictError("Proses import sedang berjalan");
  }

  try {
    const cache = await ImportCacheService.get<ResponseFGStockImportPreviewDTO>(
      PREFIX,
      importId,
      actorEmail,
    );
    if (!cache || cache.valid <= 0) {
      throw new BadRequestError(
        "Data preview tidak valid atau sudah kadaluarsa",
      );
    }

    await enqueueFGStockImport(importId, actorEmail);

    return { import_id: importId, jobId: importId, state: "queued" };
  } catch (err) {
    await redisClient.del(lockKey);
    throw err;
  }
};

export const getStatus = async (
  importId: string,
  requesterEmail: string,
): Promise<ResponseFGStockImportStatusDTO> => {
  const job = await fgStockImportQueue.getJob(importId);
  if (!job || job.data.actorEmail !== requesterEmail) {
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

Note: this imports `enqueueFGStockImport`/`fgStockImportQueue` from
`./queue/fg-stock-import.queue.js` — that file doesn't exist until Task 5.
Service won't typecheck standalone until Task 5 lands; that's expected for
this task's scope (tests in Step 3 will still fail to _run_ until Task 5 —
acceptable since Task 3/4/5 are meant to land together before Task 6 mounts
the route). If executing sequentially rather than in parallel tracks, do
Task 5 immediately after this step before attempting Step 5 below.

- [ ] **Step 5: Run tests — should pass (after Task 5's queue file exists)**

```bash
cd apps/api
NODE_ENV=test bun test src/test/inventory/fg/stock/import/service.test.ts
```

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/modules/application/inventory/fg/stock/import/import.schema.ts apps/api/src/modules/application/inventory/fg/stock/import/import.service.ts apps/api/src/test/inventory/fg/stock/import/service.test.ts
git commit -m "feat(fg-stock-import): add schema re-export + service"
```

---

### TASK 4: BE FG Stock Import — Bulk upsert

**REQUIRED SKILL:** `backend-service` (raw SQL §B), `backend-type-safety`

**Files:**

- Create: `apps/api/src/modules/application/inventory/fg/stock/import/bulk/bulk.upsert.ts`
- Create: `apps/api/src/test/inventory/fg/stock/import/bulk.test.ts`

- [ ] **Step 1: Write failing bulk tests**

```ts
// apps/api/src/test/inventory/fg/stock/import/bulk.test.ts
import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { prisma } from "../../../../../config/prisma.js";
import { applyFGStockImport } from "../../../../../modules/application/inventory/fg/stock/import/bulk/bulk.upsert.js";

const ACTOR = "bulk-test@test.local";

async function seedFg(codeSuffix: string) {
  return prisma.finishGood.create({
    data: {
      code: `BULK-FG-${codeSuffix}`,
      slug: `bulk-fg-${codeSuffix}`,
      name: "Bulk Test FG",
      category: {
        create: { slug: `bulk-cat-${codeSuffix}`, name: "Bulk Cat" },
      },
      size: { create: { size: Number(`9${codeSuffix}`) } },
      unit: { create: { slug: `bulk-uom-${codeSuffix}`, name: "PCS" } },
    },
  });
}

async function seedWh(slugSuffix: string) {
  return prisma.warehouse.upsert({
    where: { slug: `bulk-wh-${slugSuffix}` },
    update: {},
    create: {
      slug: `bulk-wh-${slugSuffix}`,
      name: "Bulk WH",
      type: ["FINISH_GOODS"],
      updated_by: ACTOR,
    },
  });
}

beforeEach(async () => {
  await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
  await prisma.fGStock.deleteMany();
  await prisma.finishGood.deleteMany({
    where: { code: { startsWith: "BULK-FG-" } },
  });
});

afterEach(async () => {
  await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
  await prisma.fGStock.deleteMany();
  await prisma.finishGood.deleteMany({
    where: { code: { startsWith: "BULK-FG-" } },
  });
});

describe("applyFGStockImport", () => {
  test("SET semantics: creates FGStock at qty from file (lazy seed)", async () => {
    const fg = await seedFg("1");
    const wh = await seedWh("1");

    const result = await applyFGStockImport(
      [{ fg_id: fg.id, location_id: wh.id, qty: 40 }],
      ACTOR,
    );

    expect(result.applied).toBe(1);
    expect(result.unchanged).toBe(0);
    const stock = await prisma.fGStock.findUnique({
      where: { fg_id_location_id: { fg_id: fg.id, location_id: wh.id } },
    });
    expect(stock!.qty).toBe(40);
    expect(stock!.qty_before).toBe(0);
  });

  test("SET semantics: delta=0 counted as unchanged, no movement created", async () => {
    const fg = await seedFg("2");
    const wh = await seedWh("2");
    await prisma.fGStock.create({
      data: {
        fg_id: fg.id,
        location_id: wh.id,
        qty: 50,
        qty_before: 0,
        updated_by: ACTOR,
      },
    });

    const result = await applyFGStockImport(
      [{ fg_id: fg.id, location_id: wh.id, qty: 50 }],
      ACTOR,
    );

    expect(result.unchanged).toBe(1);
    expect(result.applied).toBe(0);
    const movements = await prisma.stockMovement.count({
      where: { entity_id: fg.id, location_id: wh.id },
    });
    expect(movements).toBe(0);
  });

  test("SET semantics: negative delta records OUT movement", async () => {
    const fg = await seedFg("3");
    const wh = await seedWh("3");
    await prisma.fGStock.create({
      data: {
        fg_id: fg.id,
        location_id: wh.id,
        qty: 100,
        qty_before: 0,
        updated_by: ACTOR,
      },
    });

    await applyFGStockImport(
      [{ fg_id: fg.id, location_id: wh.id, qty: 30 }],
      ACTOR,
    );

    const mov = await prisma.stockMovement.findFirst({
      where: { entity_id: fg.id, location_id: wh.id },
    });
    expect(mov!.type).toBe("OUT");
    expect(Number(mov!.qty)).toBe(70);
    const stock = await prisma.fGStock.findUnique({
      where: { fg_id_location_id: { fg_id: fg.id, location_id: wh.id } },
    });
    expect(stock!.qty).toBe(30);
  });

  test("dedup last-wins within same batch", async () => {
    const fg = await seedFg("4");
    const wh = await seedWh("4");

    const result = await applyFGStockImport(
      [
        { fg_id: fg.id, location_id: wh.id, qty: 10 },
        { fg_id: fg.id, location_id: wh.id, qty: 99 },
      ],
      ACTOR,
    );

    expect(result.applied).toBe(1);
    const stock = await prisma.fGStock.findUnique({
      where: { fg_id_location_id: { fg_id: fg.id, location_id: wh.id } },
    });
    expect(stock!.qty).toBe(99);
  });

  test("multiple location-groups processed independently", async () => {
    const fg = await seedFg("5");
    const wh1 = await seedWh("5a");
    const wh2 = await seedWh("5b");

    const result = await applyFGStockImport(
      [
        { fg_id: fg.id, location_id: wh1.id, qty: 15 },
        { fg_id: fg.id, location_id: wh2.id, qty: 25 },
      ],
      ACTOR,
    );

    expect(result.applied).toBe(2);
    const s1 = await prisma.fGStock.findUnique({
      where: { fg_id_location_id: { fg_id: fg.id, location_id: wh1.id } },
    });
    const s2 = await prisma.fGStock.findUnique({
      where: { fg_id_location_id: { fg_id: fg.id, location_id: wh2.id } },
    });
    expect(s1!.qty).toBe(15);
    expect(s2!.qty).toBe(25);
  });

  test("empty input returns zeroed result", async () => {
    const result = await applyFGStockImport([], ACTOR);
    expect(result).toEqual({
      applied: 0,
      unchanged: 0,
      skipped: 0,
      warnings: [],
    });
  });

  test("race: bulk import vs concurrent /adjust on same (fg_id, location_id) — no lost update", async () => {
    const stockService =
      await import("../../../../../modules/application/inventory/fg/stock/stock.service.js");
    const fg = await seedFg("6");
    const wh = await seedWh("6");
    await prisma.fGStock.create({
      data: {
        fg_id: fg.id,
        location_id: wh.id,
        qty: 100,
        qty_before: 0,
        updated_by: ACTOR,
      },
    });

    await Promise.all([
      applyFGStockImport(
        [{ fg_id: fg.id, location_id: wh.id, qty: 150 }],
        ACTOR,
      ),
      stockService.adjust(
        {
          fg_slug: fg.slug,
          location_slug: wh.slug,
          mode: "IN",
          qty: 10,
          reason: "Race test",
        },
        ACTOR,
      ),
    ]);

    // Final state must reflect BOTH operations having applied serially (row-locked),
    // not one clobbering the other. Two valid orderings depending on lock order:
    // SET(150) then +10 = 160, OR +10 (100->110) then SET(150) = 150.
    const stock = await prisma.fGStock.findUnique({
      where: { fg_id_location_id: { fg_id: fg.id, location_id: wh.id } },
    });
    expect([150, 160]).toContain(stock!.qty);
  });
});
```

- [ ] **Step 2: Run to verify failure**

```bash
cd apps/api
NODE_ENV=test bun test src/test/inventory/fg/stock/import/bulk.test.ts
```

Expected: module not found.

- [ ] **Step 3: Implement bulk upsert**

```ts
// apps/api/src/modules/application/inventory/fg/stock/import/bulk/bulk.upsert.ts
import { Prisma } from "@prisma/client";
import { prisma } from "../../../../../../../config/prisma.js";
import type { FGStockImportJobResult } from "../import.schema.js";

export type BulkFGStockRow = {
  fg_id: string;
  location_id: string;
  qty: number;
};

type LockedRow = { qty: number; qty_before: number };

function monthYearReason(): string {
  const months = [
    "Januari",
    "Februari",
    "Maret",
    "April",
    "Mei",
    "Juni",
    "Juli",
    "Agustus",
    "September",
    "Oktober",
    "November",
    "Desember",
  ];
  const now = new Date();
  return `Stock Opname ${months[now.getMonth()]} ${now.getFullYear()}`;
}

/**
 * Group rows by (fg_id, location_id), dedup last-wins, apply SET semantics
 * per group inside its own $transaction with a FOR UPDATE row-lock — same
 * race-safety pattern as adjust() in stock.service.ts, no separate Redis lock.
 */
export async function applyFGStockImport(
  rows: BulkFGStockRow[],
  actorEmail: string,
): Promise<{
  applied: number;
  unchanged: number;
  skipped: number;
  warnings: string[];
}> {
  if (rows.length === 0) {
    return { applied: 0, unchanged: 0, skipped: 0, warnings: [] };
  }

  // Dedup last-wins per (fg_id, location_id)
  const grouped = new Map<string, BulkFGStockRow>();
  for (const row of rows) {
    grouped.set(`${row.fg_id}:${row.location_id}`, row);
  }

  const reason = monthYearReason();
  let applied = 0;
  let unchanged = 0;
  const warnings: string[] = [];

  for (const row of grouped.values()) {
    try {
      await prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<LockedRow[]>`
                    SELECT qty, qty_before FROM fg_stocks
                    WHERE fg_id = ${row.fg_id} AND location_id = ${row.location_id}
                    FOR UPDATE
                `;
        const qtyBefore = locked[0]?.qty ?? 0;
        const qtyAfter = row.qty;

        if (qtyAfter === qtyBefore) {
          unchanged++;
          return;
        }

        await tx.stockMovement.create({
          data: {
            entity_type: "FG",
            entity_id: row.fg_id,
            location_id: row.location_id,
            type: qtyAfter > qtyBefore ? "IN" : "OUT",
            qty: Math.abs(qtyAfter - qtyBefore),
            qty_before: qtyBefore,
            qty_after: qtyAfter,
            reason,
            created_by: actorEmail,
          },
        });

        await tx.fGStock.upsert({
          where: {
            fg_id_location_id: {
              fg_id: row.fg_id,
              location_id: row.location_id,
            },
          },
          create: {
            fg_id: row.fg_id,
            location_id: row.location_id,
            qty: qtyAfter,
            qty_before: 0,
            updated_by: actorEmail,
          },
          update: {
            qty: qtyAfter,
            qty_before: qtyBefore,
            updated_by: actorEmail,
          },
        });

        applied++;
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        warnings.push(
          `Konflik pada FG ${row.fg_id} @ lokasi ${row.location_id} — baris dilewati`,
        );
      } else {
        throw err;
      }
    }
  }

  return { applied, unchanged, skipped: 0, warnings };
}
```

- [ ] **Step 4: Run tests — should pass**

```bash
cd apps/api
NODE_ENV=test bun test src/test/inventory/fg/stock/import/bulk.test.ts
```

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/inventory/fg/stock/import/bulk/bulk.upsert.ts apps/api/src/test/inventory/fg/stock/import/bulk.test.ts
git commit -m "feat(fg-stock-import): implement bulk upsert with FOR UPDATE race safety"
```

---

### TASK 5: BE FG Stock Import — Queue + Worker

**REQUIRED SKILL:** `backend-import-pipeline`, `backend-type-safety`

**Files:**

- Create: `apps/api/src/modules/application/inventory/fg/stock/import/queue/fg-stock-import.queue.ts`
- Create: `apps/api/src/modules/application/inventory/fg/stock/import/queue/fg-stock-import.worker.ts`

- [ ] **Step 1: Create the queue file**

```ts
// apps/api/src/modules/application/inventory/fg/stock/import/queue/fg-stock-import.queue.ts
import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../../config/queue.js";
import type { FGStockImportJobPayload } from "../import.schema.js";

export const fgStockImportQueue = new Queue<FGStockImportJobPayload>(
  QUEUES.FG_STOCK_IMPORT,
  {
    connection: bullConnection,
  },
);

export const enqueueFGStockImport = async (
  importId: string,
  actorEmail: string,
): Promise<void> => {
  await fgStockImportQueue.add(
    "fg-stock-import",
    { import_id: importId, actorEmail },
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

- [ ] **Step 2: Create the worker**

```ts
// apps/api/src/modules/application/inventory/fg/stock/import/queue/fg-stock-import.worker.ts
import { Worker, type Job } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../../config/queue.js";
import { prisma } from "../../../../../../../config/prisma.js";
import { redisClient } from "../../../../../../../config/redis.js";
import { logger } from "../../../../../../../lib/logger.js";
import { ImportCacheService } from "../../../../../../../lib/utils/import.cache.js";
import { applyFGStockImport } from "../bulk/bulk.upsert.js";
import {
  FGStockImportJobPayloadSchema,
  type FGStockImportJobPayload,
  type FGStockImportJobResult,
  type ResponseFGStockImportPreviewDTO,
} from "../import.schema.js";

const PREFIX = "fg:stock:import";

export async function processFGStockImportJob(
  job: Job<FGStockImportJobPayload>,
): Promise<FGStockImportJobResult> {
  const { import_id, actorEmail } = FGStockImportJobPayloadSchema.parse(
    job.data,
  );

  await job.updateProgress(10);

  const cache = await ImportCacheService.get<ResponseFGStockImportPreviewDTO>(
    PREFIX,
    import_id,
    actorEmail,
  );
  if (!cache || cache.valid <= 0) {
    throw new Error("Cache tidak ditemukan atau tidak ada baris valid");
  }

  await ImportCacheService.extendTTL(PREFIX, import_id, 1800);
  await job.updateProgress(20);

  const validRows = cache.rows.filter((r) => r.errors.length === 0);

  // Resolve CODE → fg_id, LOCATION → location_id via batch lookup (worker
  // runs after preview, master data could have changed — re-resolve, don't
  // trust cached IDs which don't exist since preview only cached code/location strings).
  const codes = [...new Set(validRows.map((r) => r.code))];
  const locations = [...new Set(validRows.map((r) => r.location))];

  const [fgs, warehouses, outlets] = await Promise.all([
    prisma.finishGood.findMany({
      where: { code: { in: codes }, deleted_at: null },
      select: { id: true, code: true },
    }),
    prisma.warehouse.findMany({
      where: {
        slug: { in: locations },
        type: { has: "FINISH_GOODS" },
        deleted_at: null,
      },
      select: { id: true, slug: true },
    }),
    prisma.outlet.findMany({
      where: { code: { in: locations }, deleted_at: null },
      select: { id: true, code: true },
    }),
  ]);
  const codeToId = new Map(fgs.map((f) => [f.code, f.id]));
  const locToId = new Map<string, string>();
  for (const w of warehouses) locToId.set(w.slug, w.id);
  for (const o of outlets) locToId.set(o.code, o.id);

  await job.updateProgress(40);

  const warnings: string[] = [];
  const bulkRows: { fg_id: string; location_id: string; qty: number }[] = [];
  let skipped = 0;

  for (const r of validRows) {
    const fgId = codeToId.get(r.code);
    const locId = locToId.get(r.location);
    if (!fgId || !locId) {
      skipped++;
      warnings.push(
        `Baris CODE=${r.code} LOCATION=${r.location} dilewati — master hilang antara preview dan execute`,
      );
      continue;
    }
    bulkRows.push({ fg_id: fgId, location_id: locId, qty: r.qty });
  }

  await job.updateProgress(60);

  const result = await applyFGStockImport(bulkRows, actorEmail);
  warnings.push(...result.warnings);

  await ImportCacheService.remove(PREFIX, import_id);
  await redisClient.del(`${PREFIX}:lock:${import_id}`);

  await job.updateProgress(100);

  return {
    import_id,
    total: cache.total,
    applied: result.applied,
    unchanged: result.unchanged,
    skipped: skipped + result.skipped,
    warnings,
  };
}

export const createFGStockImportWorker = () => {
  const worker = new Worker<FGStockImportJobPayload, FGStockImportJobResult>(
    QUEUES.FG_STOCK_IMPORT,
    async (job) => processFGStockImportJob(job),
    { connection: bullConnection, concurrency: 1, lockDuration: 60_000 },
  );

  worker.on("error", (err) => {
    logger.error(`Worker error on queue '${QUEUES.FG_STOCK_IMPORT}'`, {
      error: err.message,
    });
  });

  worker.on("failed", async (job) => {
    if (!job) return;
    const importId = (job.data as FGStockImportJobPayload).import_id;
    await redisClient.del(`${PREFIX}:lock:${importId}`).catch((e: unknown) => {
      logger.error("FG stock import: gagal release lock saat job failed", {
        importId,
        error: (e as Error).message,
      });
    });
  });

  return worker;
};
```

- [ ] **Step 3: Run FG service + bulk tests together — should now fully pass**

```bash
cd apps/api
NODE_ENV=test bun test src/test/inventory/fg/stock/import/
```

Expected: all tests from Task 3 + Task 4 pass now that the queue module Task 3
depends on exists.

- [ ] **Step 4: Typecheck**

```bash
cd apps/api && bunx tsc --noEmit
```

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/inventory/fg/stock/import/queue/
git commit -m "feat(fg-stock-import): add BullMQ queue + worker"
```

---

### TASK 6: BE FG Stock Import — Controller + Route + Mount + Register Worker + Integration Tests

**REQUIRED SKILL:** `backend-controller-routes`, `rbac-permissions`, `backend-testing`, `backend-security-review`

**Files:**

- Create: `apps/api/src/modules/application/inventory/fg/stock/import/import.controller.ts`
- Create: `apps/api/src/modules/application/inventory/fg/stock/import/import.route.ts`
- Modify: `apps/api/src/modules/application/inventory/fg/stock/stock.route.ts`
- Modify: `apps/api/src/worker.ts`
- Create: `apps/api/src/test/inventory/fg/stock/import/route.test.ts`

- [ ] **Step 1: Create controller**

```ts
// apps/api/src/modules/application/inventory/fg/stock/import/import.controller.ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../../../lib/api.response.js";
import { getValidated } from "../../../../../../lib/validator.js";
import { logActivity } from "../../../../../../lib/activity-logger.js";
import { GetUploadedFile } from "../../../../../../lib/get.file.js";
import * as importService from "./import.service.js";
import type {
  RequestExecuteFGStockImportDTO,
  ParamFGStockImportDTO,
} from "./import.schema.js";
import type { RequestUser } from "../../../../../../types/index.js";

export const previewHandler = async (c: Context) => {
  const buffer = await GetUploadedFile(c);
  const actorEmail = (c.get("user") as RequestUser).email;
  const data = await importService.preview(buffer, actorEmail);
  return sendSuccess(c, data, 201);
};

export const getPreviewHandler = async (c: Context) => {
  const { import_id } = getValidated<ParamFGStockImportDTO>(c, "param");
  const actorEmail = (c.get("user") as RequestUser).email;
  const data = await importService.getPreview(import_id, actorEmail);
  return sendSuccess(c, data, 200);
};

export const executeHandler = async (c: Context) => {
  const { import_id } = getValidated<RequestExecuteFGStockImportDTO>(c, "json");
  const actorEmail = (c.get("user") as RequestUser).email;
  const data = await importService.execute(import_id, actorEmail);
  await logActivity(c, "CREATE", `Import stock FG #${import_id}`);
  return sendSuccess(c, data, 202);
};

export const getStatusHandler = async (c: Context) => {
  const { import_id } = getValidated<ParamFGStockImportDTO>(c, "param");
  const actorEmail = (c.get("user") as RequestUser).email;
  const data = await importService.getStatus(import_id, actorEmail);
  return sendSuccess(c, data, 200);
};
```

- [ ] **Step 2: Create route**

```ts
// apps/api/src/modules/application/inventory/fg/stock/import/import.route.ts
import { Hono } from "hono";
import { requirePerm } from "../../../../../../middleware/permission.js";
import { validate } from "../../../../../../lib/validator.js";
import {
  RequestExecuteFGStockImportSchema,
  ParamFGStockImportSchema,
} from "./import.schema.js";
import {
  previewHandler,
  getPreviewHandler,
  executeHandler,
  getStatusHandler,
} from "./import.controller.js";
import type { RequestUser } from "../../../../../../types/index.js";

const importRoute = new Hono<{ Variables: { user: RequestUser } }>();

importRoute.post("/preview", requirePerm("inventory:fg:write"), previewHandler);

importRoute.get(
  "/preview/:import_id",
  requirePerm("inventory:fg:read"),
  validate("param", ParamFGStockImportSchema),
  getPreviewHandler,
);

importRoute.post(
  "/execute",
  requirePerm("inventory:fg:write"),
  validate("json", RequestExecuteFGStockImportSchema),
  executeHandler,
);

importRoute.get(
  "/status/:import_id",
  requirePerm("inventory:fg:read"),
  validate("param", ParamFGStockImportSchema),
  getStatusHandler,
);

export default importRoute;
```

- [ ] **Step 3: Mount in stock.route.ts**

Add to `apps/api/src/modules/application/inventory/fg/stock/stock.route.ts`:

```ts
// Add import at top:
import importRoute from "./import/import.route.js";

// Add mount — sub-routers MUST be registered before any dynamic "/:x" pattern.
// Current stock.route.ts has no dynamic param routes, so add anywhere before export:
fgStockRoute.route("/import", importRoute);
```

Full resulting file:

```ts
// apps/api/src/modules/application/inventory/fg/stock/stock.route.ts
import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import {
  QueryFGStockSchema,
  RequestAdjustFGStockSchema,
} from "./stock.schema.js";
import {
  listHandler,
  summaryHandler,
  adjustHandler,
} from "./stock.controller.js";
import importRoute from "./import/import.route.js";
import type { RequestUser } from "../../../../../types/index.js";

const fgStockRoute = new Hono<{ Variables: { user: RequestUser } }>();

fgStockRoute.route("/import", importRoute);

fgStockRoute.get(
  "/",
  requirePerm("inventory:fg:read"),
  validate("query", QueryFGStockSchema),
  listHandler,
);

fgStockRoute.get("/summary", requirePerm("inventory:fg:read"), summaryHandler);

fgStockRoute.post(
  "/adjust",
  requirePerm("inventory:fg:write"),
  validate("json", RequestAdjustFGStockSchema),
  adjustHandler,
);

export default fgStockRoute;
```

- [ ] **Step 4: Register worker in src/worker.ts**

Add to `apps/api/src/worker.ts`:

```ts
// Add import near the other inventory worker imports:
import { createFGStockImportWorker } from "./modules/application/inventory/fg/stock/import/queue/fg-stock-import.worker.js";

// Add registration line near the other attachWorkerLogging calls:
attachWorkerLogging(QUEUES.FG_STOCK_IMPORT, createFGStockImportWorker());
```

- [ ] **Step 5: Write integration tests (route-level, service mocked via spyOn — matches `fg/import`'s real test pattern)**

```ts
// apps/api/src/test/inventory/fg/stock/import/route.test.ts
import { describe, test, expect, beforeAll, afterEach, spyOn } from "bun:test";
import app from "../../../../../app.js";
import { encryptAccess } from "../../../../../lib/paseto.js";
import { getAllPermissions } from "../../../../../lib/permissions.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../../../../setup.js";
import * as importService from "../../../../../modules/application/inventory/fg/stock/import/import.service.js";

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

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const IMPORT_ID = crypto.randomUUID();

describe("POST /api/app/inventory/fg/stock/import/preview", () => {
  test("401 without token", async () => {
    const formData = new FormData();
    formData.append(
      "file",
      new File(["dummy"], "test.csv", { type: "text/csv" }),
    );
    const res = await app.request(
      "/api/app/inventory/fg/stock/import/preview",
      { method: "POST", body: formData },
    );
    expect(res.status).toBe(401);
  });

  test("403 without inventory:fg:write", async () => {
    const formData = new FormData();
    formData.append(
      "file",
      new File(["dummy"], "test.csv", { type: "text/csv" }),
    );
    const res = await app.request(
      "/api/app/inventory/fg/stock/import/preview",
      {
        method: "POST",
        headers: auth(noPermToken),
        body: formData,
      },
    );
    expect(res.status).toBe(403);
  });

  test("201 happy path", async () => {
    previewSpy.mockResolvedValueOnce({
      import_id: IMPORT_ID,
      total: 1,
      valid: 1,
      invalid: 0,
      createdAt: Date.now(),
      rows: [],
    });
    const formData = new FormData();
    formData.append(
      "file",
      new File(["CODE,LOCATION,QTY\nX,Y,1"], "test.csv", { type: "text/csv" }),
    );
    const res = await app.request(
      "/api/app/inventory/fg/stock/import/preview",
      {
        method: "POST",
        headers: auth(superToken),
        body: formData,
      },
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as { data: { import_id: string } };
    expect(body.data.import_id).toBe(IMPORT_ID);
  });
});

describe("POST /api/app/inventory/fg/stock/import/execute", () => {
  test("202 happy path", async () => {
    executeSpy.mockResolvedValueOnce({
      import_id: IMPORT_ID,
      jobId: IMPORT_ID,
      state: "queued",
    });
    const res = await app.request(
      "/api/app/inventory/fg/stock/import/execute",
      {
        method: "POST",
        headers: { ...auth(superToken), "content-type": "application/json" },
        body: JSON.stringify({ import_id: IMPORT_ID }),
      },
    );
    expect(res.status).toBe(202);
  });

  test("400 on invalid body", async () => {
    const res = await app.request(
      "/api/app/inventory/fg/stock/import/execute",
      {
        method: "POST",
        headers: { ...auth(superToken), "content-type": "application/json" },
        body: JSON.stringify({ import_id: "not-a-uuid" }),
      },
    );
    expect(res.status).toBe(400);
  });
});

describe("GET /api/app/inventory/fg/stock/import/preview/:import_id", () => {
  test("200 happy path", async () => {
    getPreviewSpy.mockResolvedValueOnce({
      import_id: IMPORT_ID,
      total: 1,
      valid: 1,
      invalid: 0,
      createdAt: Date.now(),
      rows: [],
    });
    const res = await app.request(
      `/api/app/inventory/fg/stock/import/preview/${IMPORT_ID}`,
      { headers: auth(superToken) },
    );
    expect(res.status).toBe(200);
  });
});

describe("GET /api/app/inventory/fg/stock/import/status/:import_id", () => {
  test("200 happy path", async () => {
    getStatusSpy.mockResolvedValueOnce({
      import_id: IMPORT_ID,
      state: "completed",
      progress: 100,
    });
    const res = await app.request(
      `/api/app/inventory/fg/stock/import/status/${IMPORT_ID}`,
      { headers: auth(superToken) },
    );
    expect(res.status).toBe(200);
  });
});
```

- [ ] **Step 6: Run all FG stock import tests**

```bash
cd apps/api
NODE_ENV=test bun test src/test/inventory/fg/stock/import/
```

Expected: all pass (service + bulk + route).

- [ ] **Step 7: Full gate**

```bash
cd /path/to/repo
bun run gate
```

- [ ] **Step 8: Commit**

```bash
git add apps/api/src/modules/application/inventory/fg/stock/import/import.controller.ts apps/api/src/modules/application/inventory/fg/stock/import/import.route.ts apps/api/src/modules/application/inventory/fg/stock/stock.route.ts apps/api/src/worker.ts apps/api/src/test/inventory/fg/stock/import/route.test.ts
git commit -m "feat(fg-stock-import): add controller, route, mount, worker registration, integration tests"
```

---

### TASK 7: BE RM Stock Import — Mirror Tasks 3–6

**REQUIRED SKILL:** `backend-schema-dto`, `backend-service`, `backend-import-pipeline`, `backend-controller-routes`, `rbac-permissions`, `backend-testing`, `backend-type-safety`

**Pattern:** Same as Tasks 3–6 with these substitutions:

| FG                                             | RM                                                                                                                                         |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `fg_id`, `FinishGood`, `fGStock`, `fg_stocks`  | `rm_id`, `RawMaterial`, `rMStock`, `rm_stocks`                                                                                             |
| `CODE` header, `FinishGood.code`               | `BARCODE` header, `RawMaterial.barcode`                                                                                                    |
| `qty: number` (Int)                            | `qty: number` (Decimal — no `.int()` in Zod row schema, `Number()` cast on `$queryRaw` results same as `stock.service.ts`'s RM `adjust()`) |
| Location: `Warehouse(FINISH_GOODS)` + `Outlet` | Location: `Warehouse(RAW_MATERIAL)` only, no outlet lookup                                                                                 |
| `inventory:fg:read`/`inventory:fg:write`       | `inventory:rm:read`/`inventory:rm:write`                                                                                                   |
| `QUEUES.FG_STOCK_IMPORT`                       | `QUEUES.RM_STOCK_IMPORT` (already added in Task 0)                                                                                         |
| `PREFIX = "fg:stock:import"`                   | `PREFIX = "rm:stock:import"`                                                                                                               |

- [ ] **Step 1: Shared schema re-export** — `apps/api/src/modules/application/inventory/rm/stock/import/import.schema.ts`:
      `export * from "@erp/shared/inventory/rm/stock/import/import.schema";`

- [ ] **Step 2: Service** — `apps/api/src/modules/application/inventory/rm/stock/import/import.service.ts`, same shape as Task 3 Step 4. In `preview()`, master lookup becomes:

  ```ts
  const [rms, warehouses] = await Promise.all([
    prisma.rawMaterial.findMany({
      where: { barcode: { in: barcodes }, deleted_at: null },
      select: { barcode: true },
    }),
    prisma.warehouse.findMany({
      where: { type: { has: "RAW_MATERIAL" }, deleted_at: null },
      select: { slug: true },
    }),
  ]);
  const knownBarcodes = new Set(
    rms.map((r) => r.barcode).filter((b): b is string => b !== null),
  );
  const knownLocations = new Set(warehouses.map((w) => w.slug));
  ```

  No `outlets` lookup — RM has no outlet path.

- [ ] **Step 3: Bulk upsert** — `apps/api/src/modules/application/inventory/rm/stock/import/bulk/bulk.upsert.ts`, mirrors Task 4 Step 3's `applyFGStockImport`, renamed `applyRMStockImport`, operating on `rm_stocks`/`rMStock`/`rm_id`, `qty: number` (Decimal — Prisma accepts `number` for `Decimal` columns on write; reads via `$queryRaw` need `Number(locked[0]?.qty ?? 0)` cast, matching `adjust()`'s RM path).

- [ ] **Step 4: Queue + worker** — `apps/api/src/modules/application/inventory/rm/stock/import/queue/rm-stock-import.queue.ts` + `rm-stock-import.worker.ts`, mirrors Task 5, using `QUEUES.RM_STOCK_IMPORT` and `createRMStockImportWorker`.

- [ ] **Step 5: Controller + route** — mirrors Task 6 Steps 1-2, `inventory:rm:read`/`inventory:rm:write`.

- [ ] **Step 6: Mount in `rm/stock/stock.route.ts`** — same pattern as Task 6 Step 3:

  ```ts
  import importRoute from "./import/import.route.js";
  rmStockRoute.route("/import", importRoute);
  ```

- [ ] **Step 7: Register worker in `src/worker.ts`**:

  ```ts
  import { createRMStockImportWorker } from "./modules/application/inventory/rm/stock/import/queue/rm-stock-import.worker.js";
  attachWorkerLogging(QUEUES.RM_STOCK_IMPORT, createRMStockImportWorker());
  ```

- [ ] **Step 8: Tests** — mirror Tasks 3/4/6's test files under `apps/api/src/test/inventory/rm/stock/import/{service,bulk,route}.test.ts`. Bulk test's race-condition case imports `rm/stock/stock.service.js`'s `adjust()` with `rm_slug`/RM warehouse-only location (no outlet).

- [ ] **Step 9: Full gate**

```bash
cd /path/to/repo
bun run gate
```

- [ ] **Step 10: Commit** (per-layer, matching Task 3/4/5/6's granularity)

```bash
git add apps/api/src/modules/application/inventory/rm/stock/import/ apps/api/src/test/inventory/rm/stock/import/ apps/api/src/modules/application/inventory/rm/stock/stock.route.ts apps/api/src/worker.ts
git commit -m "feat(rm-stock-import): mirror FG stock import pipeline for RM"
```

---

### TASK 8: FE FG Stock Import — Service, Queries, Hooks

**REQUIRED SKILL:** `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks`

**Files:**

- Create: `apps/web/src/features/inventory/fg/stock/import/import.service.ts`
- Create: `apps/web/src/features/inventory/fg/stock/import/import.queries.ts`
- Create: `apps/web/src/features/inventory/fg/stock/import/use.import.ts`

- [ ] **Step 1: Service — imports DTOs from `@erp/shared`, not a local mirror**

```ts
// apps/web/src/features/inventory/fg/stock/import/import.service.ts
import { apiFetch } from "@/lib/api";
import type {
  ResponseFGStockImportDTO,
  ResponseFGStockImportPreviewDTO,
  ResponseEnqueueFGStockImportDTO,
  ResponseFGStockImportStatusDTO,
} from "@erp/shared/inventory/fg/stock/import/import.schema";

const BASE = "/inventory/fg/stock/import";

export const preview = (file: File): Promise<ResponseFGStockImportDTO> => {
  const fd = new FormData();
  fd.append("file", file);
  return apiFetch(`${BASE}/preview`, { method: "POST", formData: fd });
};

export const getPreview = (
  importId: string,
): Promise<ResponseFGStockImportPreviewDTO> =>
  apiFetch(`${BASE}/preview/${importId}`);

export const execute = (
  importId: string,
): Promise<ResponseEnqueueFGStockImportDTO> =>
  apiFetch(`${BASE}/execute`, {
    method: "POST",
    json: { import_id: importId },
  });

export const getStatus = (
  importId: string,
): Promise<ResponseFGStockImportStatusDTO> =>
  apiFetch(`${BASE}/status/${importId}`);
```

- [ ] **Step 2: Queries factory**

```ts
// apps/web/src/features/inventory/fg/stock/import/import.queries.ts
import { queryOptions } from "@tanstack/react-query";
import * as fgStockImportService from "./import.service";

const TERMINAL = new Set(["completed", "failed"]);

export const fgStockImportQueries = {
  preview: (importId: string) =>
    queryOptions({
      queryKey: ["inventory.fg.stock.import", "preview", importId],
      queryFn: () => fgStockImportService.getPreview(importId),
      enabled: !!importId,
    }),
  status: (importId: string) =>
    queryOptions({
      queryKey: ["inventory.fg.stock.import", "status", importId],
      queryFn: () => fgStockImportService.getStatus(importId),
      enabled: !!importId,
      refetchInterval: (q) =>
        q.state.data && TERMINAL.has(q.state.data.state) ? false : 700,
    }),
};
```

- [ ] **Step 3: Hooks**

```ts
// apps/web/src/features/inventory/fg/stock/import/use.import.ts
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { fgStockImportQueries } from "./import.queries";
import * as fgStockImportService from "./import.service";
import type {
  ResponseFGStockImportDTO,
  ResponseEnqueueFGStockImportDTO,
} from "@erp/shared/inventory/fg/stock/import/import.schema";

export function useFGStockImportActions() {
  const setNotif = useSetAtom(notificationAtom);
  const setError = useSetAtom(errorAtom);
  const qc = useQueryClient();

  const preview = useMutation<ResponseFGStockImportDTO, ApiClientError, File>({
    mutationKey: ["inventory.fg.stock.import", "preview"],
    mutationFn: (file) => fgStockImportService.preview(file),
    onSuccess: (r) =>
      setNotif({
        title: "Preview Import Stok",
        message: `${r.valid}/${r.total} baris valid`,
      }),
    onError: (err) =>
      setError({ message: err.message || "Gagal memproses file import" }),
  });

  const execute = useMutation<
    ResponseEnqueueFGStockImportDTO,
    ApiClientError,
    string
  >({
    mutationKey: ["inventory.fg.stock.import", "execute"],
    mutationFn: (importId) => fgStockImportService.execute(importId),
    onSuccess: () =>
      setNotif({
        title: "Import Stok",
        message: "Import diproses di latar belakang",
      }),
    onError: (err) =>
      setError({ message: err.message || "Gagal menjalankan import" }),
  });

  return {
    preview,
    execute,
    invalidateFGStock: () =>
      qc.invalidateQueries({ queryKey: ["inventory.fg.stock"], type: "all" }),
  };
}

export function useFGStockImportPreview(importId: string) {
  return useQuery(fgStockImportQueries.preview(importId));
}

export function useFGStockImportStatus(importId: string) {
  const q = useQuery(fgStockImportQueries.status(importId));
  const done = q.data?.state === "completed";
  return {
    ...q,
    done,
    failed: q.data?.state === "failed",
    progress: q.data?.progress ?? 0,
    result: q.data?.result,
  };
}
```

- [ ] **Step 4: Typecheck**

```bash
cd apps/web && bunx tsc --noEmit
```

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/inventory/fg/stock/import/import.service.ts apps/web/src/features/inventory/fg/stock/import/import.queries.ts apps/web/src/features/inventory/fg/stock/import/use.import.ts
git commit -m "feat(fg-stock-import-fe): add service, queries, hooks"
```

---

### TASK 9: FE FG Stock Import — Wizard Component + Route Entry + Sidebar + Tests

**REQUIRED SKILL:** `frontend-ui-design`, `rbac-permissions`, `frontend-testing`

**Files:**

- Create: `apps/web/src/features/inventory/fg/stock/import/components/index.tsx`
- Create: `apps/web/src/app/(application)/inventory/fg/stock/import/index.tsx`
- Modify: `apps/web/src/components/layout/sidebar.config.ts`
- Create: `apps/web/src/test/inventory/fg/stock/import/components.test.tsx`

- [ ] **Step 1: Wizard component — 4-step (upload → preview → execute → result), adapted from the live `fg/import` wizard**

```tsx
// apps/web/src/features/inventory/fg/stock/import/components/index.tsx
import { useState, useEffect, useRef } from "react";
import {
  Upload,
  FileText,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowRight,
  ChevronLeft,
  Check,
  Info,
} from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { errorAtom } from "@/shared/store";
import { usePageTitle } from "@/components/providers/page-title";
import {
  Card,
  CardHeader,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  useFGStockImportActions,
  useFGStockImportPreview,
  useFGStockImportStatus,
} from "../use.import";

type Step = "upload" | "preview" | "execute" | "result";

export function FGStockImportWizard() {
  usePageTitle("Import Stok FG");
  const navigate = useNavigate();
  const setError = useSetAtom(errorAtom);
  const [step, setStep] = useState<Step>("upload");
  const [importId, setImportId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const { preview, execute, invalidateFGStock } = useFGStockImportActions();
  const { data: previewData, isLoading: previewLoading } =
    useFGStockImportPreview(importId || "");
  const {
    data: statusData,
    done,
    progress,
    result,
  } = useFGStockImportStatus(importId || "");

  const [shown, setShown] = useState(0);
  const transitioned = useRef(false);

  useEffect(() => {
    if (step !== "execute") return;
    const id = setInterval(() => {
      setShown((cur) => {
        const ceiling = done ? 100 : Math.max(progress, Math.min(cur + 1, 90));
        if (cur >= ceiling) return cur;
        return Math.min(
          ceiling,
          cur + Math.max(1, Math.ceil((ceiling - cur) / 8)),
        );
      });
    }, 100);
    return () => clearInterval(id);
  }, [step, done, progress]);

  useEffect(() => {
    if (done && shown >= 100 && !transitioned.current) {
      transitioned.current = true;
      invalidateFGStock();
      const t = setTimeout(() => setStep("result"), 600);
      return () => clearTimeout(t);
    }
  }, [done, shown, invalidateFGStock]);

  const onUpload = async (e: React.ChangeEvent<HTMLInputElement> | File) => {
    const selectedFile = e instanceof File ? e : e.target.files?.[0];
    if (!(e instanceof File)) e.target.value = "";
    if (!selectedFile) return;
    if (!selectedFile.name.toLowerCase().endsWith(".csv")) {
      setError({ message: "Format tidak didukung. Unggah file CSV." });
      return;
    }
    try {
      const res = await preview.mutateAsync(selectedFile);
      setImportId(res.import_id);
      setStep("preview");
    } catch {
      // Error surfaced via preview mutation's onError toast; stay on upload step.
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };
  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const droppedFile = e.dataTransfer.files?.[0];
    if (droppedFile) onUpload(droppedFile);
  };

  const onExecute = async () => {
    if (!importId) return;
    transitioned.current = false;
    setShown(0);
    try {
      await execute.mutateAsync(importId);
      setStep("execute");
    } catch {
      // Error surfaced via execute mutation's onError toast; stay on preview step.
    }
  };

  const renderHeader = () => {
    const steps = [
      { id: "upload", label: "Upload" },
      { id: "preview", label: "Preview" },
      { id: "execute", label: "Proses" },
      { id: "result", label: "Selesai" },
    ] as const;
    return (
      <div className="flex items-center justify-center w-full mb-8">
        {steps.map((s, i) => (
          <div key={s.id} className="flex items-center">
            <div className="flex flex-col items-center gap-2">
              <div
                className={cn(
                  "w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all",
                  step === s.id
                    ? "bg-primary text-white scale-110 shadow-none border-2 border-primary"
                    : steps.findIndex((x) => x.id === step) > i
                      ? "bg-emerald-500 text-white"
                      : "bg-slate-100 text-slate-400",
                )}
              >
                {steps.findIndex((x) => x.id === step) > i ? (
                  <Check className="w-4 h-4" />
                ) : (
                  i + 1
                )}
              </div>
              <span
                className={cn(
                  "text-[10px] font-black uppercase tracking-widest",
                  step === s.id ? "text-primary" : "text-slate-400",
                )}
              >
                {s.label}
              </span>
            </div>
            {i < steps.length - 1 && (
              <div
                className={cn(
                  "w-12 md:w-24 h-0.5 mx-2 -mt-6",
                  steps.findIndex((x) => x.id === step) > i
                    ? "bg-emerald-500"
                    : "bg-slate-100",
                )}
              />
            )}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-6 w-full py-4">
      <div className="flex items-center gap-4">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigate({ to: "/inventory/fg/stock" })}
          className="font-bold text-slate-500 hover:bg-slate-100 rounded-md transition-all"
        >
          <ChevronLeft className="h-4 w-4 mr-1" /> Kembali
        </Button>
        <h1 className="text-xl font-bold tracking-tight text-slate-800 uppercase bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent">
          Import Stok FG
        </h1>
      </div>

      {renderHeader()}

      {step === "upload" && (
        <Card
          className={cn(
            "border-dashed border-2 transition-all duration-200 bg-slate-50/30 rounded-md shadow-none",
            isDragging
              ? "border-primary bg-primary/5 scale-[1.01]"
              : "border-slate-200",
          )}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          <CardContent className="flex flex-col items-center justify-center py-20 gap-6">
            <div
              className={cn(
                "p-5 rounded-full transition-colors duration-200",
                isDragging
                  ? "bg-primary text-white"
                  : "bg-primary/10 text-primary",
              )}
            >
              <Upload className="w-12 h-12" />
            </div>
            <div className="text-center">
              <h3 className="text-xl font-bold text-slate-800 uppercase tracking-tight">
                {isDragging ? "Lepas file di sini" : "Upload file stock opname"}
              </h3>
              <p className="text-sm text-slate-500 max-w-md mt-2">
                Seret dan lepas file CSV di sini, atau klik tombol di bawah.
                Kolom wajib: CODE, LOCATION, QTY.
              </p>
            </div>
            <div className="flex flex-col items-center gap-4">
              <input
                type="file"
                id="file-upload-fg-stock"
                className="hidden"
                accept=".csv"
                onChange={onUpload}
                disabled={preview.isPending}
              />
              <Button
                size="lg"
                className="font-black uppercase tracking-widest px-10 bg-primary hover:bg-primary/90 text-white shadow-none transition-all"
                asChild
                disabled={preview.isPending}
              >
                <label
                  htmlFor="file-upload-fg-stock"
                  className="cursor-pointer flex items-center"
                >
                  {preview.isPending ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <FileText className="mr-2 h-4 w-4" />
                  )}
                  Pilih File
                </label>
              </Button>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                Format: CSV (Max 10MB)
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {step === "preview" && (
        <div className="flex flex-col gap-4 animate-in fade-in slide-in-from-bottom-2">
          <div className="flex items-center gap-3">
            <Badge
              variant="outline"
              className="bg-primary/5 text-primary border-primary/20 px-3 py-1 text-[10px] font-black uppercase tracking-widest rounded-full"
            >
              {previewData?.total} Baris ditemukan
            </Badge>
            <Badge
              variant="outline"
              className="bg-emerald-50 text-emerald-700 border-emerald-200 px-3 py-1 text-[10px] font-black uppercase tracking-widest rounded-full"
            >
              {previewData?.valid} Valid
            </Badge>
            {previewData?.invalid && previewData.invalid > 0 ? (
              <Badge
                variant="outline"
                className="bg-red-50 text-red-700 border-red-200 px-3 py-1 text-[10px] font-black uppercase tracking-widest rounded-full"
              >
                {previewData.invalid} Invalid
              </Badge>
            ) : null}
          </div>

          <Card className="rounded-md border-slate-200 overflow-hidden shadow-none">
            <CardContent className="p-0 max-h-[500px] overflow-auto">
              {previewLoading ? (
                <div className="flex flex-col items-center justify-center py-20 gap-3">
                  <Loader2 className="h-8 w-8 animate-spin text-primary" />
                  <span className="text-sm font-medium text-slate-400">
                    Memuat preview...
                  </span>
                </div>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 bg-slate-50 z-10 border-b border-slate-200">
                    <tr>
                      <th className="p-3 text-[9px] font-black uppercase tracking-widest text-slate-400">
                        Status
                      </th>
                      <th className="p-3 text-[9px] font-black uppercase tracking-widest text-slate-400">
                        Code
                      </th>
                      <th className="p-3 text-[9px] font-black uppercase tracking-widest text-slate-400">
                        Lokasi
                      </th>
                      <th className="p-3 text-[9px] font-black uppercase tracking-widest text-slate-400">
                        Qty
                      </th>
                      <th className="p-3 text-[9px] font-black uppercase tracking-widest text-slate-400">
                        Error
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewData?.rows?.map((row, i) => (
                      <tr
                        key={i}
                        className={cn(
                          "border-b border-slate-100 last:border-0 hover:bg-slate-50/50 transition-colors",
                          row.errors.length > 0 && "bg-red-50/30",
                        )}
                      >
                        <td className="p-3">
                          {row.errors.length > 0 ? (
                            <AlertCircle className="w-4 h-4 text-red-500" />
                          ) : (
                            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                          )}
                        </td>
                        <td className="p-3 font-mono text-[10px] font-bold text-slate-500 whitespace-nowrap">
                          {row.code}
                        </td>
                        <td className="p-3 text-xs text-slate-500 whitespace-nowrap">
                          {row.location}
                        </td>
                        <td className="p-3 text-sm font-bold text-slate-800">
                          {row.qty}
                        </td>
                        <td className="p-3 max-w-[240px]">
                          {row.errors.map((err, j) => (
                            <p
                              key={j}
                              className="text-[10px] text-red-600 font-medium leading-tight mb-1"
                            >
                              • {err}
                            </p>
                          ))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>

          <div className="flex justify-between items-center mt-4">
            <Button
              variant="ghost"
              onClick={() => setStep("upload")}
              className="font-bold text-slate-500 hover:bg-slate-100 rounded-md px-6"
            >
              Ganti File
            </Button>
            <Button
              size="lg"
              className="font-black uppercase tracking-widest px-10 bg-primary hover:bg-primary/90 text-white shadow-none transition-all"
              onClick={onExecute}
              disabled={execute.isPending || !previewData?.valid}
            >
              Execute Import <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {step === "execute" && (
        <Card className="animate-in zoom-in-95 rounded-md border-slate-200 shadow-none bg-white">
          <CardContent className="flex flex-col items-center justify-center py-20 gap-8">
            <div className="relative">
              <div className="w-20 h-20 rounded-full border-4 border-slate-100 flex items-center justify-center">
                <Loader2 className="w-10 h-10 text-primary animate-spin" />
              </div>
              <div className="absolute -bottom-2 -right-2 bg-white rounded-full p-1 border border-slate-100">
                <div className="bg-primary/10 rounded-full p-1.5 text-[10px] font-black text-primary">
                  {shown}%
                </div>
              </div>
            </div>
            <div className="text-center w-full max-w-sm space-y-4">
              <h3 className="text-lg font-bold text-slate-800 uppercase tracking-tight">
                Sedang Memproses Import
              </h3>
              <p className="text-sm text-slate-500">
                Mohon jangan tutup halaman ini.
              </p>
              <Progress
                value={shown}
                className="h-2 rounded-full bg-slate-100"
              />
              <div className="flex justify-between text-[10px] font-black uppercase tracking-widest text-slate-400">
                <span>Status: {statusData?.state}</span>
                <span>{shown}% Selesai</span>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {step === "result" && (
        <Card className="animate-in fade-in slide-in-from-top-4 rounded-md border-slate-200 shadow-none bg-white overflow-hidden">
          <CardHeader className="text-center pb-0 pt-10">
            <div className="mx-auto p-5 bg-emerald-50 rounded-full w-fit mb-6 border border-emerald-100">
              <CheckCircle2 className="w-12 h-12 text-emerald-600" />
            </div>
            <h2 className="text-2xl font-bold text-slate-800 uppercase tracking-tight">
              Import Selesai!
            </h2>
            <p className="text-sm text-slate-500 mt-1 font-medium">
              Stok berhasil diperbarui.
            </p>
          </CardHeader>
          <CardContent className="py-10">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="p-5 bg-slate-50 rounded-md border border-slate-100 text-center">
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">
                  Total
                </p>
                <p className="text-3xl font-black text-slate-800">
                  {result?.total}
                </p>
              </div>
              <div className="p-5 bg-emerald-50 rounded-md border border-emerald-100 text-center">
                <p className="text-[10px] font-black uppercase tracking-widest text-emerald-700 mb-2">
                  Applied
                </p>
                <p className="text-3xl font-black text-emerald-700">
                  {result?.applied}
                </p>
              </div>
              <div className="p-5 bg-blue-50 rounded-md border border-blue-100 text-center">
                <p className="text-[10px] font-black uppercase tracking-widest text-blue-700 mb-2">
                  Unchanged
                </p>
                <p className="text-3xl font-black text-blue-700">
                  {result?.unchanged}
                </p>
              </div>
              <div className="p-5 bg-amber-50 rounded-md border border-amber-100 text-center">
                <p className="text-[10px] font-black uppercase tracking-widest text-amber-700 mb-2">
                  Skipped
                </p>
                <p className="text-3xl font-black text-amber-700">
                  {result?.skipped}
                </p>
              </div>
            </div>
            {result?.warnings && result.warnings.length > 0 && (
              <div className="mt-8 p-5 bg-amber-50 border border-amber-200 rounded-md">
                <div className="flex items-center gap-2 mb-4">
                  <div className="p-1 bg-amber-200/50 rounded-md">
                    <Info className="w-4 h-4 text-amber-800" />
                  </div>
                  <h4 className="text-[11px] font-black text-amber-900 uppercase tracking-widest">
                    Peringatan ({result.warnings.length})
                  </h4>
                </div>
                <div className="space-y-2 max-h-[150px] overflow-auto pr-2">
                  {result.warnings.map((w, i) => (
                    <p
                      key={i}
                      className="text-xs text-amber-800 font-medium leading-relaxed"
                    >
                      • {w}
                    </p>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
          <CardFooter className="flex justify-center pb-12 pt-4 bg-slate-50/50 border-t border-slate-100">
            <Button
              size="lg"
              className="font-black uppercase tracking-widest px-16 bg-slate-800 hover:bg-slate-900 text-white shadow-none rounded-md transition-all"
              onClick={() => navigate({ to: "/inventory/fg/stock" })}
            >
              Tutup & Kembali
            </Button>
          </CardFooter>
        </Card>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Route entry — RBAC-gated (write permission, this is a mutating wizard)**

```tsx
// apps/web/src/app/(application)/inventory/fg/stock/import/index.tsx
import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { FGStockImportWizard } from "@/features/inventory/fg/stock/import/components";

export const Route = createFileRoute(
  "/(application)/inventory/fg/stock/import/",
)({
  beforeLoad: ({ context }) =>
    requirePermission(context.store, PERMISSIONS.inventory.fgWrite),
  component: () => <FGStockImportWizard />,
});
```

- [ ] **Step 3: Sidebar entry**

In `apps/web/src/components/layout/sidebar.config.ts`, under "Produk Jadi (FG)" group's `items`, add alongside the existing "Daftar Produk"/"Stok FG" entries:

```ts
{ title: "Import Stok FG", url: "/inventory/fg/stock/import", icon: Upload, perm: PERMISSIONS.inventory.fgWrite },
```

(Import `Upload` from `lucide-react` if not already imported in that file.)

- [ ] **Step 4: FE test — mocked hooks, mirrors `frontend-testing` pattern already used for the stock module's `index.test.tsx`**

```tsx
// apps/web/src/test/inventory/fg/stock/import/components.test.tsx
// @vitest-environment jsdom
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { FGStockImportWizard } from "@/features/inventory/fg/stock/import/components";
import * as hooks from "@/features/inventory/fg/stock/import/use.import";
import { RootProvider } from "@/components/providers";

vi.mock("@/features/inventory/fg/stock/import/use.import", () => ({
  useFGStockImportActions: vi.fn(),
  useFGStockImportPreview: vi.fn(),
  useFGStockImportStatus: vi.fn(),
}));

describe("FGStockImportWizard", () => {
  test("renders upload step by default", () => {
    (hooks.useFGStockImportActions as any).mockReturnValue({
      preview: { mutateAsync: vi.fn(), isPending: false },
      execute: { mutateAsync: vi.fn(), isPending: false },
      invalidateFGStock: vi.fn(),
    });
    (hooks.useFGStockImportPreview as any).mockReturnValue({
      data: undefined,
      isLoading: false,
    });
    (hooks.useFGStockImportStatus as any).mockReturnValue({
      data: undefined,
      done: false,
      progress: 0,
      result: undefined,
    });

    render(
      <RootProvider>
        <FGStockImportWizard />
      </RootProvider>,
    );
    expect(screen.getByText("Pilih File")).toBeTruthy();
  });
});
```

- [ ] **Step 5: Run FE tests + gate**

```bash
cd apps/web && bunx vitest run src/test/inventory/fg/stock/import/
cd /path/to/repo && bun run gate
```

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/inventory/fg/stock/import/components/ apps/web/src/app/\(application\)/inventory/fg/stock/import/ apps/web/src/components/layout/sidebar.config.ts apps/web/src/test/inventory/fg/stock/import/
git commit -m "feat(fg-stock-import-fe): add wizard component, route entry, sidebar, tests"
```

---

### TASK 10: FE RM Stock Import — Mirror Tasks 8–9

**REQUIRED SKILL:** `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks`, `frontend-ui-design`, `rbac-permissions`, `frontend-testing`

**Pattern:** Same as Tasks 8–9 with substitutions:

| FG                                                             | RM                                                             |
| -------------------------------------------------------------- | -------------------------------------------------------------- |
| `import "@erp/shared/inventory/fg/stock/import/import.schema"` | `import "@erp/shared/inventory/rm/stock/import/import.schema"` |
| `useFGStockImport*` hooks                                      | `useRMStockImport*` hooks                                      |
| Preview table column "Code"                                    | Preview table column "Barcode"                                 |
| `PERMISSIONS.inventory.fgWrite`                                | `PERMISSIONS.inventory.rmWrite`                                |
| Back-nav `/inventory/fg/stock`                                 | Back-nav `/inventory/rm/stock`                                 |
| Sidebar under "Bahan Baku (RM)" group                          | Same section as existing "Stok RM" entry                       |

- [ ] **Step 1: Service/queries/hooks** — `apps/web/src/features/inventory/rm/stock/import/{import.service,import.queries,use.import}.ts`, mirrors Task 8 exactly with the substitution table above.

- [ ] **Step 2: Wizard component** — `apps/web/src/features/inventory/rm/stock/import/components/index.tsx`, mirrors Task 9 Step 1. Preview table row renders `row.barcode` instead of `row.code`.

- [ ] **Step 3: Route entry** — `apps/web/src/app/(application)/inventory/rm/stock/import/index.tsx`, mirrors Task 9 Step 2 with `PERMISSIONS.inventory.rmWrite`.

- [ ] **Step 4: Sidebar entry** — under "Bahan Baku (RM)" group:

  ```ts
  { title: "Import Stok RM", url: "/inventory/rm/stock/import", icon: Upload, perm: PERMISSIONS.inventory.rmWrite },
  ```

- [ ] **Step 5: FE test** — `apps/web/src/test/inventory/rm/stock/import/components.test.tsx`, mirrors Task 9 Step 4.

- [ ] **Step 6: Run tests + gate**

```bash
cd apps/web && bunx vitest run src/test/inventory/rm/stock/import/
cd /path/to/repo && bun run gate
```

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/features/inventory/rm/stock/import/ apps/web/src/app/\(application\)/inventory/rm/stock/import/ apps/web/src/components/layout/sidebar.config.ts apps/web/src/test/inventory/rm/stock/import/
git commit -m "feat(rm-stock-import-fe): mirror FG stock import wizard for RM"
```

---

## Self-Review Checklist

**1. Spec coverage:** All spec sections mapped — §2.1 SET semantics (Task 4 bulk upsert), §2.2 multi-location (Task 4 grouping), §2.3 CODE/BARCODE identity (Task 1/2 schema), §2.4 hardcoded reason (Task 4 `monthYearReason()`), §2.5 skip-invalid-row (Task 3 `preview()`), §2.6 FOR UPDATE race safety (Task 4, tested in bulk.test.ts race case), §5.2-5.3 service/worker (Task 3/5), §5.4 error catalog (400/404/409/413 all covered in service.test.ts + route.test.ts), §7 FE deferred-but-included (Task 8-10), §9 SOP Compliance (Global Constraints). ✅

**2. Placeholder scan:** No TBD/TODO. All code blocks complete and copy-pasteable. Task 7/10 mirror-tables specify concrete field/type deltas, not just "same but different" — each substitution has full context. ✅

**3. Type consistency:** `FGStockImportPreviewRow` (Task 1) matches usage in `preview()` (Task 3), `processFGStockImportJob` (Task 5), and the FE wizard's `row.code`/`row.location`/`row.qty`/`row.errors` (Task 9). `FGStockImportJobResult` (`applied`/`unchanged`/`skipped`/`warnings`) consistent across Task 5's worker return, Task 6's status handler passthrough, and Task 9's result-step display. `BulkFGStockRow` (Task 4) matches the mapping built in Task 5's worker (`{ fg_id, location_id, qty }`). ✅

**4. Verified against real precedent, not `_temp` docs:** Every code pattern in this plan (service structure, `ImportCacheService` usage, lock key format `${PREFIX}:lock:${id}` EX 1800, queue/worker registration, controller/route shape, route-test `spyOn` pattern, FE wizard 4-step structure) was read directly from the live `fg/import`/`rm/import` modules during plan-writing, not inferred from the debunked `docs/_temp/` references. ✅
