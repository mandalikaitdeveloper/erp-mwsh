# RM Sheet Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build one-way DB → Google Sheet sync for Raw Materials: auto-sync on CRUD mutations, 4 resync endpoints, failure tracking, and resync-all with progress.

**Architecture:** BullMQ worker (`rm-sheet-sync` queue, concurrency 1) processes per-record jobs and bulk resync-all. CRUD service hooks fire `void enqueueRMSheetSync(...)` after commit — sheet failure never fails the business mutation. Identity column A = RM slug (write-once on append, never touched on update). Header contract checked on every job — mismatch hard-fails the job.

**Tech Stack:** Hono + Prisma v6 (PostgreSQL) + BullMQ + Redis + Bun test (`bun test`) + GoogleSheetsClient (`src/lib/google-sheets.ts`) + TypeScript strict.

## Global Constraints

- Bun runtime: `bun test`, `rtk tsc --noEmit` after every task
- All `bun test src/test/inventory/rm` must stay green throughout
- No `any` / lazy `unknown` — `// reason:` comment required for any `as unknown as X`
- `void enqueueRMSheetSync(...)` — fire-and-forget; sheet failure must never throw to caller
- Column A = RM slug (identity); `HEADER_RANGE = "B1:L1"` (11 data headers, skip col A)
- `RESYNC_ALL_JOB_ID = "rm-sheet-resync-all"` — fixed, never changes
- `removeOnComplete: { age: 3600 }` on resync-all job — status endpoint reads it at 100%
- `removeOnComplete: true` + `removeOnFail: true` on per-record jobs
- Worker concurrency 1 — serializes bulk vs per-record naturally, no extra lock
- Kill-switch: `env.RM_SHEET_SYNC_ENABLED` — enqueue no-ops when false; resync endpoints throw 503
- `RawMaterialSheetSyncFailure` has no FK to `RawMaterial` — survives hardDelete
- Spec: `docs/superpowers/specs/2026-07-06-rm-sheet-sync-redesign.md`
- Reference impl: `src/modules/application/inventory/fg/sheet/`

---

## File Map

| File                                                             | Action | Responsibility                                                                               |
| ---------------------------------------------------------------- | ------ | -------------------------------------------------------------------------------------------- |
| `prisma/schema.prisma`                                           | Modify | Add `RawMaterialSheetSyncFailure` model                                                      |
| `src/config/env.ts`                                              | Modify | Add `RM_SHEET_SYNC_ENABLED`, `GOOGLE_RM_SHEET_ID`, `GOOGLE_RM_TAB_NAME`                      |
| `src/config/queue.ts`                                            | Modify | Add `RM_SHEET_SYNC` key to `QUEUES`                                                          |
| `src/test/setup.ts`                                              | Modify | Add `rawMaterialSheetSyncFailure.deleteMany()` to `resetDatabase`                            |
| `src/modules/application/inventory/rm/sheet/sheet.schema.ts`     | Create | Job payload schema + DTO + param schema + TS response types                                  |
| `src/modules/application/inventory/rm/sheet/sheet.utils.ts`      | Create | `pickPreferredSupplier()` + `rmToDataRow()` — pure mapper                                    |
| `src/modules/application/inventory/rm/sheet/sheet.queue.ts`      | Create | BullMQ queue, `enqueueRMSheetSync`, `enqueueRMSheetResyncAll`, `getQueue`                    |
| `src/modules/application/inventory/rm/sheet/sheet.worker.ts`     | Create | `handleWorkerFailed`, `handleWorkerCompleted`, `createRMSheetSyncWorker`                     |
| `src/modules/application/inventory/rm/sheet/sheet.service.ts`    | Create | `handle`, `processResyncAll`, `resyncOne`, `resyncFailed`, `resyncAll`, `getResyncAllStatus` |
| `src/modules/application/inventory/rm/sheet/sheet.controller.ts` | Create | 4 handlers: resyncOne, resyncFailed, resyncAll, getResyncAllStatus                           |
| `src/modules/application/inventory/rm/sheet/sheet.route.ts`      | Create | 4 routes with requirePerm; `export default sheetRoute`                                       |
| `src/modules/application/inventory/rm/rm.service.ts`             | Modify | Add 5 `void enqueueRMSheetSync` hooks post-commit                                            |
| `src/modules/application/inventory/rm/rm.route.ts`               | Modify | Mount `rmRoute.route("/sheet", sheetRoute)` before `/:slug`                                  |
| `src/worker.ts`                                                  | Modify | Register `createRMSheetSyncWorker`                                                           |
| `src/test/inventory/rm/sheet/sheet.utils.test.ts`                | Create | Unit: mapper correctness                                                                     |
| `src/test/inventory/rm/sheet/sheet.service.test.ts`              | Create | Unit: handle() + resync\* (Google Sheets spied)                                              |
| `src/test/inventory/rm/sheet/sheet.route.test.ts`                | Create | Integration: 4 endpoints via `app.request`                                                   |
| `src/test/inventory/rm/rm.service.sheet-hook.test.ts`            | Create | Unit: hooks emitted/not-emitted per rm.service function                                      |

---

## Task 1: Infrastructure — Prisma, Env, Queue, Setup

**Files:**

- Modify: `prisma/schema.prisma`
- Modify: `src/config/env.ts`
- Modify: `src/config/queue.ts`
- Modify: `src/test/setup.ts`

**Interfaces:**

- Produces: `prisma.rawMaterialSheetSyncFailure` (Prisma client accessor); `env.RM_SHEET_SYNC_ENABLED`, `env.GOOGLE_RM_SHEET_ID`, `env.GOOGLE_RM_TAB_NAME`; `QUEUES.RM_SHEET_SYNC`

- [x] **Step 1: Add model to `prisma/schema.prisma`**

Find the `FGSheetSyncFailure` model block and add the new model immediately after it:

```prisma
model RawMaterialSheetSyncFailure {
  id                Int       @id @default(autoincrement())
  raw_material_id   String    @db.VarChar(36)
  action            String    @db.VarChar(16)
  error_message     String    @db.VarChar(4000)
  attempt_count     Int
  last_attempted_at DateTime
  resolved_at       DateTime?
  created_at        DateTime  @default(now())

  @@index([raw_material_id])
  @@index([resolved_at])
  @@index([raw_material_id, resolved_at])
  @@map("raw_material_sheet_sync_failures")
}
```

- [x] **Step 2: Run migration**

```bash
cd /Users/mandalika/Documents/api && bunx prisma migrate dev --name add_rm_sheet_sync_failure
```

Expected: migration created and applied. `bunx prisma generate` runs automatically.

- [x] **Step 3: Add env vars to `src/config/env.ts`**

Find the `SUPPLIER_SHEET_SYNC_ENABLED` block (around line 66). Add immediately after the last `GOOGLE_SUPPLIER_FRAGRANCE_*` line:

```ts
    RM_SHEET_SYNC_ENABLED: bool({ default: false, desc: "Aktifkan sync RM ke Google Sheet" }),
    GOOGLE_RM_SHEET_ID:    str({ default: "", desc: "spreadsheetId Google Sheet RM Master" }),
    GOOGLE_RM_TAB_NAME:    str({ default: "RM", desc: "Tab/worksheet name di Google Sheet RM" }),
```

- [x] **Step 4: Add queue key to `src/config/queue.ts`**

Find the `SUPPLIER_FRAGRANCE_SHEET_SYNC` line. Add immediately after:

```ts
  RM_SHEET_SYNC: `${prefix}rm-sheet-sync`,
```

Full updated `QUEUES` export will include `RM_SHEET_SYNC: \`${prefix}rm-sheet-sync\`` as a new key.

- [x] **Step 5: Update `resetDatabase` in `src/test/setup.ts`**

Find the `await prisma.fGSheetSyncFailure.deleteMany();` line. Add immediately after:

```ts
await prisma.rawMaterialSheetSyncFailure.deleteMany();
```

- [x] **Step 6: Verify TypeScript**

```bash
cd /Users/mandalika/Documents/api && rtk tsc --noEmit
```

Expected: 0 errors.

- [x] **Step 7: Commit**

```bash
cd /Users/mandalika/Documents/api && rtk git add prisma/schema.prisma prisma/migrations/ src/config/env.ts src/config/queue.ts src/test/setup.ts && rtk git commit -m "feat(rm/sheet): add RawMaterialSheetSyncFailure model, env vars, queue key"
```

---

## Task 2: Schema + Utils (TDD)

**Files:**

- Create: `src/modules/application/inventory/rm/sheet/sheet.schema.ts`
- Create: `src/modules/application/inventory/rm/sheet/sheet.utils.ts`
- Create: `src/test/inventory/rm/sheet/sheet.utils.test.ts`

**Interfaces:**

- Produces: `RMSheetSyncJobSchema`, `RMSheetSyncJobDTO`, `RMSheetRecordSyncJobDTO`; `ParamResyncRMSheetSchema`, `ParamResyncRMSheetDTO`; response types; `RM_SHEET_HEADERS`, `EXPECTED_HEADERS`; `pickPreferredSupplier()`; `rmToDataRow()`; `RMSheetWithRelations`

- [x] **Step 1: Write failing utils tests in `src/test/inventory/rm/sheet/sheet.utils.test.ts`**

```ts
import { describe, test, expect } from "bun:test";
import { Prisma } from "@prisma/client";
import type { SupplierSource, SupplierCurrency } from "@prisma/client";
import {
    pickPreferredSupplier,
    rmToDataRow,
} from "../../../../modules/application/inventory/rm/sheet/sheet.utils.js";
import type { RMSheetWithRelations } from "../../../../modules/application/inventory/rm/sheet/sheet.utils.js";

function makeRM(
    overrides: Partial<RMSheetWithRelations> = {},
): RMSheetWithRelations {
    return {
        id: "550e8400-e29b-41d4-a716-446655440000",
        slug: "test-rm",
        barcode: "RM-001",
        name: "Test Material",
        min_stock: new Prisma.Decimal("10"),
        unit_id: 1,
        raw_mat_categories_id: 1,
        updated_by: "user@test.local",
        created_at: new Date(),
        updated_at: new Date(),
        deleted_at: null,
        unit: { id: 1, name: "KG", slug: "kg" },
        raw_mat_category: { id: 1, name: "Kain", slug: "kain" },
        supplier_materials: [],
        ...overrides,
    };
}

function makeSupplierMaterial(
    overrides: Partial<{
        id: number;
        supplier_id: number;
        raw_material_id: string;
        unit_price: Prisma.Decimal;
        min_buy: Prisma.Decimal | null;
        lead_time: number | null;
        is_preferred: boolean;
        created_at: Date;
        updated_at: Date;
        supplier: {
            id: number;
            code: string;
            name: string;
            slug: string;
            currency: SupplierCurrency;
            source: SupplierSource;
            country: string | null;
            addresses: string | null;
            phone: string | null;
            is_fragrance: boolean;
            updated_by: string | null;
            deleted_at: Date | null;
            created_at: Date;
            updated_at: Date;
        };
    }> = {},
) {
    return {
        id: 1,
        supplier_id: 1,
        raw_material_id: "550e8400-e29b-41d4-a716-446655440000",
        unit_price: new Prisma.Decimal("50000"),
        min_buy: new Prisma.Decimal("100"),
        lead_time: 7,
        is_preferred: false,
        created_at: new Date(),
        updated_at: new Date(),
        supplier: {
            id: 1,
            code: "SUP-001",
            name: "Supplier A",
            slug: "supplier-a",
            currency: "IDR" as SupplierCurrency,
            source: "LOCAL" as SupplierSource,
            country: "Indonesia",
            addresses: null,
            phone: null,
            is_fragrance: false,
            updated_by: null,
            deleted_at: null,
            created_at: new Date(),
            updated_at: new Date(),
        },
        ...overrides,
    };
}

describe("pickPreferredSupplier", () => {
    test("returns is_preferred=true supplier", () => {
        const sm1 = makeSupplierMaterial({ id: 2, is_preferred: false });
        const sm2 = makeSupplierMaterial({ id: 3, is_preferred: true });
        const result = pickPreferredSupplier([sm1, sm2]);
        expect(result?.id).toBe(3);
    });

    test("fallback to smallest id when none is_preferred", () => {
        const sm1 = makeSupplierMaterial({ id: 5, is_preferred: false });
        const sm2 = makeSupplierMaterial({ id: 2, is_preferred: false });
        const result = pickPreferredSupplier([sm1, sm2]);
        expect(result?.id).toBe(2);
    });

    test("returns undefined when list is empty", () => {
        expect(pickPreferredSupplier([])).toBeUndefined();
    });
});

describe("rmToDataRow", () => {
    test("returns 11 values for cols B-L", () => {
        const rm = makeRM({
            supplier_materials: [makeSupplierMaterial({ is_preferred: true })],
        });
        const row = rmToDataRow(rm);
        expect(row).toHaveLength(11);
    });

    test("col B: barcode stringified", () => {
        const row = rmToDataRow(makeRM({ barcode: "RM-XYZ" }));
        expect(row[0]).toBe("RM-XYZ"); // B
    });

    test("col B: null barcode returns empty string", () => {
        const row = rmToDataRow(makeRM({ barcode: null }));
        expect(row[0]).toBe("");
    });

    test("col C: category name", () => {
        const row = rmToDataRow(
            makeRM({
                raw_mat_category: { id: 1, name: "Benang", slug: "benang" },
            }),
        );
        expect(row[1]).toBe("Benang"); // C
    });

    test("col C: null category returns empty string", () => {
        const row = rmToDataRow(
            makeRM({ raw_mat_category: null, raw_mat_categories_id: null }),
        );
        expect(row[1]).toBe("");
    });

    test("col D: material name", () => {
        const row = rmToDataRow(makeRM({ name: "Kain Katun" }));
        expect(row[2]).toBe("Kain Katun"); // D
    });

    test("col E: unit name", () => {
        const row = rmToDataRow(
            makeRM({ unit: { id: 1, name: "METER", slug: "meter" } }),
        );
        expect(row[3]).toBe("METER"); // E
    });

    test("col E: null unit returns empty string", () => {
        const row = rmToDataRow(makeRM({ unit: null, unit_id: null }));
        expect(row[3]).toBe("");
    });

    test("cols F-L empty when no supplier", () => {
        const row = rmToDataRow(makeRM({ supplier_materials: [] }));
        expect(row[4]).toBe(""); // F: SUPPLIER
        expect(row[5]).toBe(""); // G: CURRENCY
        expect(row[6]).toBe(""); // H: PRICE
        expect(row[7]).toBe(""); // I: MOQ
        expect(row[8]).toBe(""); // J: LEAD TIME
        expect(row[10]).toBe(""); // L: LOCAL/IMPORT
    });

    test("col F: supplier code (not name)", () => {
        const sm = makeSupplierMaterial({
            is_preferred: true,
            supplier: { ...makeSupplierMaterial().supplier, code: "SUP-ABC" },
        });
        const row = rmToDataRow(makeRM({ supplier_materials: [sm] }));
        expect(row[4]).toBe("SUP-ABC"); // F
    });

    test("col G: supplier currency", () => {
        const sm = makeSupplierMaterial({
            is_preferred: true,
            supplier: {
                ...makeSupplierMaterial().supplier,
                currency: "USD" as SupplierCurrency,
            },
        });
        const row = rmToDataRow(makeRM({ supplier_materials: [sm] }));
        expect(row[5]).toBe("USD"); // G
    });

    test("col H: unit_price as string", () => {
        const sm = makeSupplierMaterial({
            is_preferred: true,
            unit_price: new Prisma.Decimal("75000"),
        });
        const row = rmToDataRow(makeRM({ supplier_materials: [sm] }));
        expect(row[6]).toBe("75000"); // H
    });

    test("col I: min_buy as string", () => {
        const sm = makeSupplierMaterial({
            is_preferred: true,
            min_buy: new Prisma.Decimal("200"),
        });
        const row = rmToDataRow(makeRM({ supplier_materials: [sm] }));
        expect(row[7]).toBe("200"); // I
    });

    test("col I: null min_buy returns empty string", () => {
        const sm = makeSupplierMaterial({ is_preferred: true, min_buy: null });
        const row = rmToDataRow(makeRM({ supplier_materials: [sm] }));
        expect(row[7]).toBe(""); // I
    });

    test("col J: lead_time as string", () => {
        const sm = makeSupplierMaterial({ is_preferred: true, lead_time: 14 });
        const row = rmToDataRow(makeRM({ supplier_materials: [sm] }));
        expect(row[8]).toBe("14"); // J
    });

    test("col J: null lead_time returns empty string", () => {
        const sm = makeSupplierMaterial({
            is_preferred: true,
            lead_time: null,
        });
        const row = rmToDataRow(makeRM({ supplier_materials: [sm] }));
        expect(row[8]).toBe(""); // J
    });

    test("col K: min_stock as string", () => {
        const row = rmToDataRow(
            makeRM({ min_stock: new Prisma.Decimal("50") }),
        );
        expect(row[9]).toBe("50"); // K
    });

    test("col K: null min_stock returns '0'", () => {
        const row = rmToDataRow(makeRM({ min_stock: null }));
        expect(row[9]).toBe("0"); // K
    });

    test("col L: LOCAL verbatim", () => {
        const sm = makeSupplierMaterial({
            is_preferred: true,
            supplier: {
                ...makeSupplierMaterial().supplier,
                source: "LOCAL" as SupplierSource,
            },
        });
        const row = rmToDataRow(makeRM({ supplier_materials: [sm] }));
        expect(row[10]).toBe("LOCAL"); // L
    });

    test("col L: IMPORT verbatim", () => {
        const sm = makeSupplierMaterial({
            is_preferred: true,
            supplier: {
                ...makeSupplierMaterial().supplier,
                source: "IMPORT" as SupplierSource,
            },
        });
        const row = rmToDataRow(makeRM({ supplier_materials: [sm] }));
        expect(row[10]).toBe("IMPORT"); // L
    });
});
```

- [x] **Step 2: Run tests — expect failures**

```bash
cd /Users/mandalika/Documents/api && bun test src/test/inventory/rm/sheet/sheet.utils.test.ts 2>&1 | grep -E "FAIL|fail|error" | head -5
```

Expected: FAIL — `sheet.utils.js` does not exist yet.

- [x] **Step 3: Create `sheet.utils.ts`**

Create `src/modules/application/inventory/rm/sheet/sheet.utils.ts`:

```ts
import type {
    Prisma,
    RawMaterial,
    Unit,
    RawMatCategories,
    SupplierMaterial,
    Supplier,
} from "@prisma/client";

export type RMSheetWithRelations = RawMaterial & {
    unit: Unit | null;
    raw_mat_category: RawMatCategories | null;
    supplier_materials: (SupplierMaterial & { supplier: Supplier })[];
};

type SupplierMaterialWithSupplier = SupplierMaterial & { supplier: Supplier };

export function pickPreferredSupplier(
    sms: SupplierMaterialWithSupplier[],
): SupplierMaterialWithSupplier | undefined {
    if (sms.length === 0) return undefined;
    const preferred = sms.find((s) => s.is_preferred);
    if (preferred) return preferred;
    return sms.reduce((min, s) => (s.id < min.id ? s : min));
}

// Returns 11 values for cols B-L. Caller prepends rm.slug for append: [rm.slug, ...rmToDataRow(rm)]
export function rmToDataRow(rm: RMSheetWithRelations): string[] {
    const p = pickPreferredSupplier(rm.supplier_materials);
    return [
        rm.barcode ?? "", // B: BARCODE
        rm.raw_mat_category?.name ?? "", // C: CATEGORY
        rm.name, // D: MATERIAL NAME
        rm.unit?.name ?? "", // E: UOM
        p?.supplier.code ?? "", // F: SUPPLIER (code)
        p?.supplier.currency ?? "", // G: CURRENCY
        p ? p.unit_price.toString() : "", // H: PRICE
        p?.min_buy != null ? p.min_buy.toString() : "", // I: MOQ
        p?.lead_time != null ? String(p.lead_time) : "", // J: LEAD TIME
        rm.min_stock != null ? rm.min_stock.toString() : "0", // K: MIN STOCK
        p?.supplier.source ?? "", // L: LOCAL/IMPORT
    ];
}
```

- [x] **Step 4: Run utils tests — expect all pass**

```bash
cd /Users/mandalika/Documents/api && bun test src/test/inventory/rm/sheet/sheet.utils.test.ts
```

Expected: all tests pass.

- [x] **Step 5: Create `sheet.schema.ts`**

Create `src/modules/application/inventory/rm/sheet/sheet.schema.ts`:

```ts
import { z } from "zod";

// ── Job payload ────────────────────────────────────────────────────────────────
export const RMSheetSyncJobSchema = z.discriminatedUnion("action", [
    z.object({
        action: z.literal("upsert"),
        rawMaterialId: z.string().guid(),
    }),
    z.object({
        action: z.literal("delete"),
        rawMaterialId: z.string().guid(),
        slug: z.string().min(1),
    }),
    z.object({ action: z.literal("resync_all") }),
]);
export type RMSheetSyncJobDTO = z.infer<typeof RMSheetSyncJobSchema>;
export type RMSheetRecordSyncJobDTO = Exclude<
    RMSheetSyncJobDTO,
    { action: "resync_all" }
>;

// ── Param ──────────────────────────────────────────────────────────────────────
export const ParamResyncRMSheetSchema = z.object({
    slug: z.string().min(1),
});
export type ParamResyncRMSheetDTO = z.input<typeof ParamResyncRMSheetSchema>;

// ── Response types (TS-only — consistent with FG reference pattern) ────────────
export type ResponseEnqueueRMSheetSyncDTO = {
    rawMaterialId: string;
    jobId: string;
    state: "queued";
};
export type ResponseResyncFailedRMSheetDTO = {
    enqueued: number;
    total: number;
};
export type ResponseResyncAllRMSheetDTO = {
    jobId: string;
    state: "queued";
};
export type RMSheetResyncState =
    | "queued"
    | "active"
    | "completed"
    | "failed"
    | "delayed"
    | "waiting-children"
    | "prioritized"
    | "unknown";
export type ResyncAllProgress = {
    synced: number;
    total: number;
    percent: number;
};
export type ResponseRMSheetResyncAllStatusDTO = {
    jobId: string;
    state: RMSheetResyncState;
    synced: number;
    total: number;
    percent: number;
};
```

- [x] **Step 6: Verify TypeScript**

```bash
cd /Users/mandalika/Documents/api && rtk tsc --noEmit
```

Expected: 0 errors.

- [x] **Step 7: Commit**

```bash
cd /Users/mandalika/Documents/api && rtk git add \
    src/modules/application/inventory/rm/sheet/sheet.schema.ts \
    src/modules/application/inventory/rm/sheet/sheet.utils.ts \
    src/test/inventory/rm/sheet/sheet.utils.test.ts && \
rtk git commit -m "feat(rm/sheet): schema + utils (mapper) with full test coverage"
```

---

## Task 3: Queue + Worker

**Files:**

- Create: `src/modules/application/inventory/rm/sheet/sheet.queue.ts`
- Create: `src/modules/application/inventory/rm/sheet/sheet.worker.ts`

**Interfaces:**

- Consumes: `RMSheetSyncJobSchema`, `RMSheetSyncJobDTO`, `RMSheetRecordSyncJobDTO` from Task 2; `QUEUES.RM_SHEET_SYNC` from Task 1; `env.RM_SHEET_SYNC_ENABLED` from Task 1
- Produces: `enqueueRMSheetSync(payload: RMSheetRecordSyncJobDTO): Promise<void>`; `enqueueRMSheetResyncAll(): Promise<"queued"|"already_running"|"disabled">`; `getQueue()`; `RESYNC_ALL_JOB_ID`; `createRMSheetSyncWorker()`; `handleWorkerFailed()`; `handleWorkerCompleted()`

No tests in this task — worker is tested implicitly via service tests in Task 4/5. Worker registration comes in Task 7.

- [x] **Step 1: Create `sheet.queue.ts`**

Create `src/modules/application/inventory/rm/sheet/sheet.queue.ts`:

```ts
import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../config/queue.js";
import { env } from "../../../../../config/env.js";
import type {
    RMSheetSyncJobDTO,
    RMSheetRecordSyncJobDTO,
} from "./sheet.schema.js";

export const RESYNC_ALL_JOB_ID = "rm-sheet-resync-all";

let _queue: Queue<RMSheetSyncJobDTO> | undefined;

export function getQueue(): Queue<RMSheetSyncJobDTO> {
    if (!_queue)
        _queue = new Queue<RMSheetSyncJobDTO>(QUEUES.RM_SHEET_SYNC, {
            connection: bullConnection,
        });
    return _queue;
}

export async function enqueueRMSheetSync(
    payload: RMSheetRecordSyncJobDTO,
): Promise<void> {
    if (!env.RM_SHEET_SYNC_ENABLED) return;
    const jobId = `${payload.action}-${payload.rawMaterialId}`;
    await getQueue().add("sync", payload, {
        jobId,
        attempts: 3,
        backoff: { type: "exponential", delay: 5000 },
        removeOnComplete: true,
        removeOnFail: true,
    });
}

export async function enqueueRMSheetResyncAll(): Promise<
    "queued" | "already_running" | "disabled"
> {
    if (!env.RM_SHEET_SYNC_ENABLED) return "disabled";
    const q = getQueue();
    const existing = await q.getJob(RESYNC_ALL_JOB_ID);
    if (existing) {
        const state = await existing.getState();
        if (state === "completed" || state === "failed") {
            await existing.remove();
        } else {
            return "already_running";
        }
    }
    await q.add(
        "resync-all",
        { action: "resync_all" },
        {
            jobId: RESYNC_ALL_JOB_ID,
            attempts: 3,
            backoff: { type: "exponential", delay: 5000 },
            removeOnComplete: { age: 3600 },
            removeOnFail: { age: 3600 },
        },
    );
    return "queued";
}
```

- [x] **Step 2: Create `sheet.worker.ts`**

Create `src/modules/application/inventory/rm/sheet/sheet.worker.ts`:

```ts
import { Worker } from "bullmq";
import type { Job } from "bullmq";
import { prisma } from "../../../../../config/prisma.js";
import { bullConnection, QUEUES } from "../../../../../config/queue.js";
import { logger } from "../../../../../lib/logger.js";
import { handle, processResyncAll } from "./sheet.service.js";
import { RMSheetSyncJobSchema } from "./sheet.schema.js";
import type { RMSheetSyncJobDTO } from "./sheet.schema.js";

export async function handleWorkerFailed(
    job: Job<RMSheetSyncJobDTO> | undefined,
    err: Error,
): Promise<void> {
    if (!job) return;
    if (job.data.action === "resync_all") return;
    const maxAttempts = job.opts.attempts ?? 3;
    if (job.attemptsMade < maxAttempts) return;
    await prisma.rawMaterialSheetSyncFailure.create({
        data: {
            raw_material_id: job.data.rawMaterialId,
            action: job.data.action,
            error_message: (err.message ?? "Unknown error").slice(0, 4000),
            attempt_count: job.attemptsMade,
            last_attempted_at: new Date(),
        },
    });
}

export async function handleWorkerCompleted(
    job: Job<RMSheetSyncJobDTO>,
): Promise<void> {
    if (job.data.action === "resync_all") return;
    await prisma.rawMaterialSheetSyncFailure.updateMany({
        where: { raw_material_id: job.data.rawMaterialId, resolved_at: null },
        data: { resolved_at: new Date() },
    });
}

export function createRMSheetSyncWorker(): Worker {
    const worker = new Worker<RMSheetSyncJobDTO>(
        QUEUES.RM_SHEET_SYNC,
        async (job: Job<RMSheetSyncJobDTO>) => {
            const payload = RMSheetSyncJobSchema.parse(job.data);
            if (payload.action === "resync_all") {
                return processResyncAll(job);
            }
            await handle(payload);
        },
        { connection: bullConnection, concurrency: 1 },
    );

    worker.on("failed", (job, err) => {
        handleWorkerFailed(job, err).catch((e: unknown) =>
            logger.error("RM sheet worker: failed to record failure", {
                error: (e as Error).message,
            }),
        );
    });
    worker.on("completed", (job) => {
        handleWorkerCompleted(job).catch((e: unknown) =>
            logger.error("RM sheet worker: failed to resolve failure", {
                error: (e as Error).message,
            }),
        );
    });

    return worker;
}
```

- [x] **Step 3: Verify TypeScript**

```bash
cd /Users/mandalika/Documents/api && rtk tsc --noEmit
```

Expected: errors only on missing `handle` and `processResyncAll` from `sheet.service.js` (not yet created) — this is expected. No other errors.

- [x] **Step 4: Commit**

```bash
cd /Users/mandalika/Documents/api && rtk git add \
    src/modules/application/inventory/rm/sheet/sheet.queue.ts \
    src/modules/application/inventory/rm/sheet/sheet.worker.ts && \
rtk git commit -m "feat(rm/sheet): queue + worker (handle/processResyncAll imported in next task)"
```

---

## Task 4: Service — `handle()` (TDD)

**Files:**

- Create: `src/modules/application/inventory/rm/sheet/sheet.service.ts` (partial — handle + processResyncAll only)
- Create: `src/test/inventory/rm/sheet/sheet.service.test.ts` (handle tests only)

**Interfaces:**

- Consumes: `rmToDataRow`, `RMSheetWithRelations` from Task 2; `enqueueRMSheetSync`, `enqueueRMSheetResyncAll`, `getQueue`, `RESYNC_ALL_JOB_ID` from Task 3; `RM_INCLUDE`, `RMWithRelations` from `rm.service.ts`
- Produces: `handle(payload: RMSheetRecordSyncJobDTO): Promise<void>`; `processResyncAll(job: Job): Promise<ResyncAllProgress>`

**Sheet constants used throughout service:**

```ts
const EXPECTED_HEADERS = [
    "BARCODE",
    "CATEGORY",
    "MATERIAL NAME",
    "UOM",
    "SUPPLIER",
    "CURRENCY",
    "PRICE",
    "MOQ",
    "LEAD TIME",
    "MIN STOCK",
    "LOCAL/IMPORT",
];
const HEADER_RANGE = "B1:L1";
const SLUG_COLUMN_RANGE = "A2:A";
const APPEND_ANCHOR = "A:L";
const rowDataRange = (n: number) => `B${n}:L${n}`;
const RESYNC_CHUNK = 5000;
```

- [x] **Step 1: Write failing handle tests in `src/test/inventory/rm/sheet/sheet.service.test.ts`**

```ts
import { describe, test, expect, beforeEach, afterEach, spyOn } from "bun:test";
import { prisma } from "../../../../config/prisma.js";
import { GoogleSheetsClient } from "../../../../lib/google-sheets.js";
import { handle } from "../../../../modules/application/inventory/rm/sheet/sheet.service.js";

const EXPECTED_HEADERS = [
    "BARCODE",
    "CATEGORY",
    "MATERIAL NAME",
    "UOM",
    "SUPPLIER",
    "CURRENCY",
    "PRICE",
    "MOQ",
    "LEAD TIME",
    "MIN STOCK",
    "LOCAL/IMPORT",
];

const readRangeSpy = spyOn(GoogleSheetsClient.prototype, "readRange" as any);
const writeRangeSpy = spyOn(GoogleSheetsClient.prototype, "writeRange" as any);
const appendRangeSpy = spyOn(
    GoogleSheetsClient.prototype,
    "appendRange" as any,
);
const deleteRowSpy = spyOn(GoogleSheetsClient.prototype, "deleteRow" as any);

async function cleanupSH() {
    await prisma.supplierMaterial.deleteMany({
        where: { raw_material: { name: { startsWith: "SH-RM-" } } },
    });
    await prisma.rawMaterial.deleteMany({
        where: { name: { startsWith: "SH-RM-" } },
    });
    await prisma.rawMaterialSheetSyncFailure.deleteMany();
}

beforeEach(async () => {
    await cleanupSH();
    readRangeSpy.mockClear();
    writeRangeSpy.mockClear();
    appendRangeSpy.mockClear();
    deleteRowSpy.mockClear();
    readRangeSpy.mockImplementation(async (range: string) => {
        if (range === "B1:L1") return [EXPECTED_HEADERS];
        return [];
    });
    writeRangeSpy.mockImplementation(async () => {});
    appendRangeSpy.mockImplementation(async () => {});
    deleteRowSpy.mockImplementation(async () => {});
});
afterEach(cleanupSH);

async function createTestRM() {
    const { create } =
        await import("../../../../modules/application/inventory/rm/rm.service.js");
    return create({ name: "SH-RM-001", unit: "KG" }, "test@test.local");
}

describe("handle — upsert (new row)", () => {
    test("appends row when slug not in sheet", async () => {
        const rm = await createTestRM();
        const dbRM = await prisma.rawMaterial.findFirst({
            where: { slug: rm.slug },
        });

        await handle({ action: "upsert", rawMaterialId: dbRM!.id });

        expect(appendRangeSpy).toHaveBeenCalledTimes(1);
        const [range, values] = appendRangeSpy.mock.calls[0] as [
            string,
            string[][],
        ];
        expect(range).toBe("A:L");
        expect(values[0]![0]).toBe(dbRM!.slug); // col A = slug
        expect(values[0]!).toHaveLength(12); // slug + 11 data cols
    });

    test("auto-resolves existing failures on successful upsert", async () => {
        const rm = await createTestRM();
        const dbRM = await prisma.rawMaterial.findFirst({
            where: { slug: rm.slug },
        });
        await prisma.rawMaterialSheetSyncFailure.create({
            data: {
                raw_material_id: dbRM!.id,
                action: "upsert",
                error_message: "old error",
                attempt_count: 3,
                last_attempted_at: new Date(),
            },
        });

        await handle({ action: "upsert", rawMaterialId: dbRM!.id });

        const resolved = await prisma.rawMaterialSheetSyncFailure.findFirst({
            where: { raw_material_id: dbRM!.id },
        });
        expect(resolved?.resolved_at).not.toBeNull();
    });
});

describe("handle — upsert (existing row)", () => {
    test("writes B-L when slug found at row n", async () => {
        const rm = await createTestRM();
        const dbRM = await prisma.rawMaterial.findFirst({
            where: { slug: rm.slug },
        });

        readRangeSpy.mockImplementation(async (range: string) => {
            if (range === "B1:L1") return [EXPECTED_HEADERS];
            if (range === "A2:A") return [[dbRM!.slug]];
            return [];
        });

        await handle({ action: "upsert", rawMaterialId: dbRM!.id });

        expect(writeRangeSpy).toHaveBeenCalledTimes(1);
        const [range, values] = writeRangeSpy.mock.calls[0] as [
            string,
            string[][],
        ];
        expect(range).toBe("B2:L2");
        expect(values[0]!).toHaveLength(11); // B-L only, no slug
        expect(appendRangeSpy).not.toHaveBeenCalled();
    });
});

describe("handle — delete", () => {
    test("deletes row when slug found", async () => {
        const rm = await createTestRM();
        const dbRM = await prisma.rawMaterial.findFirst({
            where: { slug: rm.slug },
        });

        readRangeSpy.mockImplementation(async (range: string) => {
            if (range === "B1:L1") return [EXPECTED_HEADERS];
            if (range === "A2:A") return [[dbRM!.slug]];
            return [];
        });

        await handle({
            action: "delete",
            rawMaterialId: dbRM!.id,
            slug: dbRM!.slug,
        });

        expect(deleteRowSpy).toHaveBeenCalledWith(2);
    });

    test("no-op when slug not found in sheet", async () => {
        await handle({
            action: "delete",
            rawMaterialId: "00000000-0000-0000-0000-000000000001",
            slug: "ghost-slug",
        });
        expect(deleteRowSpy).not.toHaveBeenCalled();
    });

    test("deletes by payload slug even when RM hard-deleted from DB", async () => {
        readRangeSpy.mockImplementation(async (range: string) => {
            if (range === "B1:L1") return [EXPECTED_HEADERS];
            if (range === "A2:A") return [["hard-deleted-slug"]];
            return [];
        });

        await handle({
            action: "delete",
            rawMaterialId: "00000000-0000-0000-0000-000000000002",
            slug: "hard-deleted-slug",
        });

        expect(deleteRowSpy).toHaveBeenCalledWith(2);
    });
});

describe("handle — error cases", () => {
    test("throws ServiceUnavailableError on header mismatch", async () => {
        const rm = await createTestRM();
        const dbRM = await prisma.rawMaterial.findFirst({
            where: { slug: rm.slug },
        });

        readRangeSpy.mockImplementation(async () => [["WRONG", "HEADERS"]]);

        await expect(
            handle({ action: "upsert", rawMaterialId: dbRM!.id }),
        ).rejects.toThrow("Sheet header mismatch");
    });

    test("throws NotFoundError when RM not in DB for upsert", async () => {
        await expect(
            handle({
                action: "upsert",
                rawMaterialId: "00000000-0000-0000-0000-000000000099",
            }),
        ).rejects.toThrow("not found in DB");
    });
});
```

- [x] **Step 2: Run tests — expect failures**

```bash
cd /Users/mandalika/Documents/api && bun test src/test/inventory/rm/sheet/sheet.service.test.ts 2>&1 | grep -E "FAIL|fail|Cannot find" | head -5
```

Expected: FAIL — `sheet.service.js` does not exist yet.

- [x] **Step 3: Create `sheet.service.ts` with `handle` + `processResyncAll`**

Create `src/modules/application/inventory/rm/sheet/sheet.service.ts`:

```ts
import type { Job } from "bullmq";
import { prisma } from "../../../../../config/prisma.js";
import { env } from "../../../../../config/env.js";
import { GoogleSheetsClient } from "../../../../../lib/google-sheets.js";
import {
    NotFoundError,
    ServiceUnavailableError,
    ConflictError,
} from "../../../../../lib/errors.js";
import { rmToDataRow } from "./sheet.utils.js";
import {
    enqueueRMSheetSync,
    enqueueRMSheetResyncAll,
    RESYNC_ALL_JOB_ID,
    getQueue,
} from "./sheet.queue.js";
import { RMSheetSyncJobSchema } from "./sheet.schema.js";
import { RM_INCLUDE } from "../rm.service.js";

import type {
    RMSheetRecordSyncJobDTO,
    ResponseEnqueueRMSheetSyncDTO,
    ResponseResyncFailedRMSheetDTO,
    ResponseResyncAllRMSheetDTO,
    ResponseRMSheetResyncAllStatusDTO,
    ResyncAllProgress,
    RMSheetResyncState,
} from "./sheet.schema.js";

const EXPECTED_HEADERS = [
    "BARCODE",
    "CATEGORY",
    "MATERIAL NAME",
    "UOM",
    "SUPPLIER",
    "CURRENCY",
    "PRICE",
    "MOQ",
    "LEAD TIME",
    "MIN STOCK",
    "LOCAL/IMPORT",
];
const HEADER_RANGE = "B1:L1";
const SLUG_COLUMN_RANGE = "A2:A";
const APPEND_ANCHOR = "A:L";
const rowDataRange = (n: number) => `B${n}:L${n}`;
const RESYNC_CHUNK = 5000;

function getClient(): GoogleSheetsClient {
    return new GoogleSheetsClient(
        env.GOOGLE_RM_SHEET_ID || "dummy-id",
        env.GOOGLE_RM_TAB_NAME || "RM",
    );
}

export const handle = async (
    payload: RMSheetRecordSyncJobDTO,
): Promise<void> => {
    const client = getClient();

    const headers = await client.readRange(HEADER_RANGE);
    const headerRow = headers[0] ?? [];
    if (JSON.stringify(headerRow) !== JSON.stringify(EXPECTED_HEADERS)) {
        throw new ServiceUnavailableError(
            `Sheet header mismatch. Expected: ${JSON.stringify(EXPECTED_HEADERS)} Got: ${JSON.stringify(headerRow)}`,
        );
    }

    if (payload.action === "upsert") {
        const rm = await prisma.rawMaterial.findFirst({
            where: { id: payload.rawMaterialId },
            include: RM_INCLUDE,
        });
        if (!rm)
            throw new NotFoundError(
                `Raw material ${payload.rawMaterialId} not found in DB`,
            );

        const slugs = await client.readRange(SLUG_COLUMN_RANGE);
        const rowIndex = slugs.findIndex((row) => row[0] === rm.slug);
        const dataRow = rmToDataRow(rm);

        if (rowIndex === -1) {
            await client.appendRange(APPEND_ANCHOR, [[rm.slug, ...dataRow]]);
        } else {
            await client.writeRange(rowDataRange(rowIndex + 2), [dataRow]);
        }
    } else {
        // delete — use slug from payload (survives hardDelete)
        const slugs = await client.readRange(SLUG_COLUMN_RANGE);
        const rowIndex = slugs.findIndex((row) => row[0] === payload.slug);
        if (rowIndex !== -1) {
            await client.deleteRow(rowIndex + 2);
        }
    }

    await prisma.rawMaterialSheetSyncFailure.updateMany({
        where: { raw_material_id: payload.rawMaterialId, resolved_at: null },
        data: { resolved_at: new Date() },
    });
};

export const processResyncAll = async (
    job: Job,
): Promise<ResyncAllProgress> => {
    const client = getClient();
    const rms = await prisma.rawMaterial.findMany({
        where: { deleted_at: null },
        include: RM_INCLUDE,
        orderBy: { slug: "asc" },
    });
    const total = rms.length;

    await client.writeRange("A1:L1", [["SLUG", ...EXPECTED_HEADERS]]);

    const matrix = rms.map((rm) => [rm.slug, ...rmToDataRow(rm)]);
    const chunks: (typeof matrix)[] = [];
    for (let i = 0; i < matrix.length; i += RESYNC_CHUNK) {
        chunks.push(matrix.slice(i, i + RESYNC_CHUNK));
    }

    let synced = 0;
    let rowCursor = 2;
    for (const chunk of chunks) {
        await client.writeRange(
            `A${rowCursor}:L${rowCursor + chunk.length - 1}`,
            chunk,
        );
        rowCursor += chunk.length;
        synced += chunk.length;
        const percent =
            total === 0 ? 100 : Math.round((synced / total) * 1000) / 10;
        await job.updateProgress({ synced, total, percent });
    }

    await client.clearRange(`A${total + 2}:L`);

    await prisma.rawMaterialSheetSyncFailure.updateMany({
        where: { resolved_at: null },
        data: { resolved_at: new Date() },
    });

    return { synced, total, percent: 100 };
};

export const resyncOne = async (
    slug: string,
): Promise<ResponseEnqueueRMSheetSyncDTO> => {
    if (!env.RM_SHEET_SYNC_ENABLED)
        throw new ServiceUnavailableError("Sheet sync nonaktif");
    const rm = await prisma.rawMaterial.findFirst({ where: { slug } });
    if (!rm) throw new NotFoundError("Raw material tidak ditemukan");
    const action = rm.deleted_at !== null ? "delete" : "upsert";
    const payload =
        action === "delete"
            ? { action: "delete" as const, rawMaterialId: rm.id, slug: rm.slug }
            : { action: "upsert" as const, rawMaterialId: rm.id };
    await enqueueRMSheetSync(payload);
    return {
        rawMaterialId: rm.id,
        jobId: `${action}-${rm.id}`,
        state: "queued",
    };
};

export const resyncFailed =
    async (): Promise<ResponseResyncFailedRMSheetDTO> => {
        if (!env.RM_SHEET_SYNC_ENABLED)
            throw new ServiceUnavailableError("Sheet sync nonaktif");
        const failures = await prisma.rawMaterialSheetSyncFailure.findMany({
            where: { resolved_at: null },
            take: 1000,
            select: { raw_material_id: true, action: true },
        });
        const total = failures.length;
        if (total === 0) return { enqueued: 0, total: 0 };

        const ids = [...new Set(failures.map((f) => f.raw_material_id))];
        const existing = await prisma.rawMaterial.findMany({
            where: { id: { in: ids } },
            select: { id: true, slug: true, deleted_at: true },
        });
        const existMap = new Map(existing.map((rm) => [rm.id, rm]));
        const orphanIds = ids.filter((id) => !existMap.has(id));

        if (orphanIds.length > 0) {
            await prisma.rawMaterialSheetSyncFailure.updateMany({
                where: {
                    raw_material_id: { in: orphanIds },
                    resolved_at: null,
                },
                data: { resolved_at: new Date() },
            });
        }

        let enqueued = 0;
        for (const f of failures) {
            const rm = existMap.get(f.raw_material_id);
            if (!rm) continue;
            const action = f.action as "upsert" | "delete";
            const payload =
                action === "delete"
                    ? {
                          action: "delete" as const,
                          rawMaterialId: rm.id,
                          slug: rm.slug,
                      }
                    : { action: "upsert" as const, rawMaterialId: rm.id };
            const parsed = RMSheetSyncJobSchema.safeParse(payload);
            if (!parsed.success || parsed.data.action === "resync_all")
                continue;
            await enqueueRMSheetSync(parsed.data);
            enqueued++;
        }
        return { enqueued, total };
    };

export const resyncAll = async (): Promise<ResponseResyncAllRMSheetDTO> => {
    const result = await enqueueRMSheetResyncAll();
    if (result === "disabled")
        throw new ServiceUnavailableError("Sheet sync nonaktif");
    if (result === "already_running")
        throw new ConflictError("Resync sedang berjalan");
    return { jobId: RESYNC_ALL_JOB_ID, state: "queued" };
};

export const getResyncAllStatus =
    async (): Promise<ResponseRMSheetResyncAllStatusDTO> => {
        const job = await getQueue().getJob(RESYNC_ALL_JOB_ID);
        if (!job) throw new NotFoundError("Job resync tidak ditemukan");
        const rawState = await job.getState();
        // reason: BullMQ JobState superset — semua varian selain "waiting" tercakup RMSheetResyncState
        const state = (
            rawState === "waiting" ? "queued" : rawState
        ) as RMSheetResyncState;
        if (state === "completed" && job.returnvalue) {
            // reason: BullMQ returnvalue bertipe any — processResyncAll satu-satunya penulis, selalu ResyncAllProgress
            return {
                jobId: RESYNC_ALL_JOB_ID,
                state,
                ...(job.returnvalue as ResyncAllProgress),
            };
        }
        const p = job.progress;
        const progress: ResyncAllProgress =
            typeof p === "object" && p !== null
                ? // reason: BullMQ progress bertipe number|object — object hanya ditulis processResyncAll
                  (p as ResyncAllProgress)
                : { synced: 0, total: 0, percent: 0 };
        return { jobId: RESYNC_ALL_JOB_ID, state, ...progress };
    };
```

- [x] **Step 4: Run handle tests — expect all pass**

```bash
cd /Users/mandalika/Documents/api && bun test src/test/inventory/rm/sheet/sheet.service.test.ts
```

Expected: all tests pass.

- [x] **Step 5: Verify TypeScript**

```bash
cd /Users/mandalika/Documents/api && rtk tsc --noEmit
```

Expected: 0 errors.

- [x] **Step 6: Commit**

```bash
cd /Users/mandalika/Documents/api && rtk git add \
    src/modules/application/inventory/rm/sheet/sheet.service.ts \
    src/test/inventory/rm/sheet/sheet.service.test.ts && \
rtk git commit -m "feat(rm/sheet): service handle() + processResyncAll + resync* with tests"
```

---

## Task 5: Controller + Routes + Route Tests

**Files:**

- Create: `src/modules/application/inventory/rm/sheet/sheet.controller.ts`
- Create: `src/modules/application/inventory/rm/sheet/sheet.route.ts`
- Modify: `src/modules/application/inventory/rm/rm.route.ts`
- Create: `src/test/inventory/rm/sheet/sheet.route.test.ts`

**Interfaces:**

- Consumes: `resyncOne`, `resyncFailed`, `resyncAll`, `getResyncAllStatus` from Task 4; `ParamResyncRMSheetSchema`, `ParamResyncRMSheetDTO` from Task 2
- Produces: 4 HTTP endpoints under `/api/app/inventory/rm/sheet/`

- [x] **Step 1: Write failing route tests in `src/test/inventory/rm/sheet/sheet.route.test.ts`**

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
import {
    NotFoundError,
    ConflictError,
    ServiceUnavailableError,
} from "../../../../lib/errors.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../../../setup.js";
import * as sheetService from "../../../../modules/application/inventory/rm/sheet/sheet.service.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);

let superToken: string;
let noPermToken: string;

const resyncOneSpy = spyOn(sheetService, "resyncOne");
const resyncFailedSpy = spyOn(sheetService, "resyncFailed");
const resyncAllSpy = spyOn(sheetService, "resyncAll");
const resyncAllStatusSpy = spyOn(sheetService, "getResyncAllStatus");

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
    resyncOneSpy.mockReset();
    resyncFailedSpy.mockReset();
    resyncAllSpy.mockReset();
    resyncAllStatusSpy.mockReset();
});

afterAll(() => {
    resyncOneSpy.mockRestore();
    resyncFailedSpy.mockRestore();
    resyncAllSpy.mockRestore();
    resyncAllStatusSpy.mockRestore();
});

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const VALID_SLUG = "test-rm-slug";

describe("POST /api/app/inventory/rm/sheet/resync/:slug", () => {
    test("202 happy path", async () => {
        resyncOneSpy.mockImplementation(async () => ({
            rawMaterialId: "550e8400-e29b-41d4-a716-446655440000",
            jobId: "upsert-550e8400-e29b-41d4-a716-446655440000",
            state: "queued" as const,
        }));
        const res = await app.request(
            `/api/app/inventory/rm/sheet/resync/${VALID_SLUG}`,
            {
                method: "POST",
                headers: auth(superToken),
            },
        );
        expect(res.status).toBe(202);
        const body = (await res.json()) as { data: { state: string } };
        expect(body.data.state).toBe("queued");
    });

    test("404 when RM not found", async () => {
        resyncOneSpy.mockImplementation(async () => {
            throw new NotFoundError("Raw material tidak ditemukan");
        });
        const res = await app.request(
            `/api/app/inventory/rm/sheet/resync/${VALID_SLUG}`,
            {
                method: "POST",
                headers: auth(superToken),
            },
        );
        expect(res.status).toBe(404);
    });

    test("503 when sync disabled", async () => {
        resyncOneSpy.mockImplementation(async () => {
            throw new ServiceUnavailableError("Sheet sync nonaktif");
        });
        const res = await app.request(
            `/api/app/inventory/rm/sheet/resync/${VALID_SLUG}`,
            {
                method: "POST",
                headers: auth(superToken),
            },
        );
        expect(res.status).toBe(503);
    });

    test("401 without token", async () => {
        const res = await app.request(
            `/api/app/inventory/rm/sheet/resync/${VALID_SLUG}`,
            { method: "POST" },
        );
        expect(res.status).toBe(401);
    });

    test("403 without permission", async () => {
        resyncOneSpy.mockImplementation(async () => ({
            rawMaterialId: "550e8400-e29b-41d4-a716-446655440000",
            jobId: "upsert-550e8400-e29b-41d4-a716-446655440000",
            state: "queued" as const,
        }));
        const res = await app.request(
            `/api/app/inventory/rm/sheet/resync/${VALID_SLUG}`,
            {
                method: "POST",
                headers: auth(noPermToken),
            },
        );
        expect(res.status).toBe(403);
    });
});

describe("POST /api/app/inventory/rm/sheet/resync-failed", () => {
    test("202 happy path", async () => {
        resyncFailedSpy.mockImplementation(async () => ({
            enqueued: 3,
            total: 5,
        }));
        const res = await app.request(
            "/api/app/inventory/rm/sheet/resync-failed",
            {
                method: "POST",
                headers: auth(superToken),
            },
        );
        expect(res.status).toBe(202);
        const body = (await res.json()) as {
            data: { enqueued: number; total: number };
        };
        expect(body.data.enqueued).toBe(3);
    });

    test("503 when sync disabled", async () => {
        resyncFailedSpy.mockImplementation(async () => {
            throw new ServiceUnavailableError("Sheet sync nonaktif");
        });
        const res = await app.request(
            "/api/app/inventory/rm/sheet/resync-failed",
            {
                method: "POST",
                headers: auth(superToken),
            },
        );
        expect(res.status).toBe(503);
    });

    test("401 without token", async () => {
        const res = await app.request(
            "/api/app/inventory/rm/sheet/resync-failed",
            { method: "POST" },
        );
        expect(res.status).toBe(401);
    });
});

describe("POST /api/app/inventory/rm/sheet/resync-all", () => {
    test("202 happy path", async () => {
        resyncAllSpy.mockImplementation(async () => ({
            jobId: "rm-sheet-resync-all",
            state: "queued" as const,
        }));
        const res = await app.request(
            "/api/app/inventory/rm/sheet/resync-all",
            {
                method: "POST",
                headers: auth(superToken),
            },
        );
        expect(res.status).toBe(202);
    });

    test("409 already running", async () => {
        resyncAllSpy.mockImplementation(async () => {
            throw new ConflictError("Resync sedang berjalan");
        });
        const res = await app.request(
            "/api/app/inventory/rm/sheet/resync-all",
            {
                method: "POST",
                headers: auth(superToken),
            },
        );
        expect(res.status).toBe(409);
    });

    test("503 when sync disabled", async () => {
        resyncAllSpy.mockImplementation(async () => {
            throw new ServiceUnavailableError("Sheet sync nonaktif");
        });
        const res = await app.request(
            "/api/app/inventory/rm/sheet/resync-all",
            {
                method: "POST",
                headers: auth(superToken),
            },
        );
        expect(res.status).toBe(503);
    });

    test("403 without permission", async () => {
        const res = await app.request(
            "/api/app/inventory/rm/sheet/resync-all",
            {
                method: "POST",
                headers: auth(noPermToken),
            },
        );
        expect(res.status).toBe(403);
    });
});

describe("GET /api/app/inventory/rm/sheet/resync-all/status", () => {
    test("200 with progress", async () => {
        resyncAllStatusSpy.mockImplementation(async () => ({
            jobId: "rm-sheet-resync-all",
            state: "active" as const,
            synced: 5000,
            total: 10000,
            percent: 50,
        }));
        const res = await app.request(
            "/api/app/inventory/rm/sheet/resync-all/status",
            {
                headers: auth(superToken),
            },
        );
        expect(res.status).toBe(200);
        const body = (await res.json()) as {
            data: { synced: number; percent: number };
        };
        expect(body.data.synced).toBe(5000);
        expect(body.data.percent).toBe(50);
    });

    test("404 when job not found", async () => {
        resyncAllStatusSpy.mockImplementation(async () => {
            throw new NotFoundError("Job resync tidak ditemukan");
        });
        const res = await app.request(
            "/api/app/inventory/rm/sheet/resync-all/status",
            {
                headers: auth(superToken),
            },
        );
        expect(res.status).toBe(404);
    });

    test("401 without token", async () => {
        const res = await app.request(
            "/api/app/inventory/rm/sheet/resync-all/status",
        );
        expect(res.status).toBe(401);
    });
});
```

- [x] **Step 2: Run tests — expect failures (routes not registered yet)**

```bash
cd /Users/mandalika/Documents/api && bun test src/test/inventory/rm/sheet/sheet.route.test.ts 2>&1 | grep -E "FAIL|404|error" | head -5
```

Expected: all return 404 (routes not mounted yet).

- [x] **Step 3: Create `sheet.controller.ts`**

Create `src/modules/application/inventory/rm/sheet/sheet.controller.ts`:

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { getValidated } from "../../../../../lib/validator.js";
import * as sheetService from "./sheet.service.js";
import type { ParamResyncRMSheetDTO } from "./sheet.schema.js";

export const resyncOneHandler = async (c: Context) => {
    const { slug } = getValidated<ParamResyncRMSheetDTO>(c, "param");
    const data = await sheetService.resyncOne(slug);
    await logActivity(c, "CREATE", `Resync RM sheet ${slug}`);
    return sendSuccess(c, data, 202);
};

export const resyncFailedHandler = async (c: Context) => {
    const data = await sheetService.resyncFailed();
    await logActivity(
        c,
        "CREATE",
        `Resync RM sheet failures (${data.enqueued}/${data.total})`,
    );
    return sendSuccess(c, data, 202);
};

export const resyncAllHandler = async (c: Context) => {
    const data = await sheetService.resyncAll();
    await logActivity(c, "CREATE", `Resync all RM sheet`);
    return sendSuccess(c, data, 202);
};

export const getResyncAllStatusHandler = async (c: Context) => {
    const data = await sheetService.getResyncAllStatus();
    return sendSuccess(c, data, 200);
};
```

- [x] **Step 4: Create `sheet.route.ts`**

Create `src/modules/application/inventory/rm/sheet/sheet.route.ts`:

```ts
import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import { ParamResyncRMSheetSchema } from "./sheet.schema.js";
import {
    resyncOneHandler,
    resyncFailedHandler,
    resyncAllHandler,
    getResyncAllStatusHandler,
} from "./sheet.controller.js";
import type { RequestUser } from "../../../../../types/index.js";

const sheetRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Specific paths MUST come before dynamic /:slug
sheetRoute.post(
    "/resync-all",
    requirePerm("inventory:rm:write"),
    resyncAllHandler,
);
sheetRoute.get(
    "/resync-all/status",
    requirePerm("inventory:rm:read"),
    getResyncAllStatusHandler,
);
sheetRoute.post(
    "/resync-failed",
    requirePerm("inventory:rm:write"),
    resyncFailedHandler,
);
sheetRoute.post(
    "/resync/:slug",
    requirePerm("inventory:rm:write"),
    validate("param", ParamResyncRMSheetSchema),
    resyncOneHandler,
);

export default sheetRoute;
```

- [x] **Step 5: Mount sheet route in `rm.route.ts`**

Add import at the top of `src/modules/application/inventory/rm/rm.route.ts` (after `import importRoute`):

```ts
import sheetRoute from "./sheet/sheet.route.js";
```

Add mount immediately after `rmRoute.route("/import", importRoute)`:

```ts
rmRoute.route("/sheet", sheetRoute);
```

Full updated specific-paths block (lines after `const rmRoute = ...`):

```ts
// Specific paths — MUST come before /:slug
rmRoute.route("/import", importRoute);
rmRoute.route("/sheet", sheetRoute);   // ← add this line

rmRoute.get("/export", ...);
// ... rest unchanged
```

- [x] **Step 6: Run route tests — expect all pass**

```bash
cd /Users/mandalika/Documents/api && bun test src/test/inventory/rm/sheet/sheet.route.test.ts
```

Expected: all tests pass.

- [x] **Step 7: Run full RM test suite to check no regressions**

```bash
cd /Users/mandalika/Documents/api && bun test src/test/inventory/rm/
```

Expected: all pass.

- [x] **Step 8: Verify TypeScript**

```bash
cd /Users/mandalika/Documents/api && rtk tsc --noEmit
```

Expected: 0 errors.

- [x] **Step 9: Commit**

```bash
cd /Users/mandalika/Documents/api && rtk git add \
    src/modules/application/inventory/rm/sheet/sheet.controller.ts \
    src/modules/application/inventory/rm/sheet/sheet.route.ts \
    src/modules/application/inventory/rm/rm.route.ts \
    src/test/inventory/rm/sheet/sheet.route.test.ts && \
rtk git commit -m "feat(rm/sheet): controller + routes (4 endpoints) + route tests"
```

---

## Task 6: Hooks in `rm.service.ts` + Worker Registration

**Files:**

- Modify: `src/modules/application/inventory/rm/rm.service.ts`
- Modify: `src/worker.ts`
- Create: `src/test/inventory/rm/rm.service.sheet-hook.test.ts`

**Interfaces:**

- Consumes: `enqueueRMSheetSync` from Task 3
- Produces: 5 `void enqueueRMSheetSync(...)` calls in `create`, `update`, `softDelete`, `restore`, `forceDelete`

- [x] **Step 1: Write failing hook tests in `src/test/inventory/rm/rm.service.sheet-hook.test.ts`**

```ts
import { describe, test, expect, afterEach, spyOn } from "bun:test";
import { prisma } from "../../../config/prisma.js";
import * as sheetQueue from "../../../modules/application/inventory/rm/sheet/sheet.queue.js";
import * as rmService from "../../../modules/application/inventory/rm/rm.service.js";

const enqueueSpy = spyOn(sheetQueue, "enqueueRMSheetSync");

afterEach(async () => {
    enqueueSpy.mockClear();
    await prisma.supplierMaterial.deleteMany({
        where: { raw_material: { name: { startsWith: "HK-RM-" } } },
    });
    await prisma.rawMaterial.deleteMany({
        where: { name: { startsWith: "HK-RM-" } },
    });
});

async function makeRM() {
    return rmService.create(
        { name: "HK-RM-Hook", unit: "KG" },
        "hook@test.local",
    );
}

describe("rm.service hooks — sheet sync", () => {
    test("create → enqueues upsert", async () => {
        enqueueSpy.mockResolvedValue(undefined);
        await makeRM();
        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        const call = enqueueSpy.mock.calls[0]![0];
        expect(call.action).toBe("upsert");
        expect(typeof (call as any).rawMaterialId).toBe("string");
    });

    test("update → enqueues upsert", async () => {
        enqueueSpy.mockResolvedValue(undefined);
        const rm = await makeRM();
        enqueueSpy.mockClear();
        await rmService.update(
            rm.slug,
            { name: "HK-RM-Updated" },
            "hook@test.local",
        );
        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        expect(enqueueSpy.mock.calls[0]![0].action).toBe("upsert");
    });

    test("softDelete → enqueues delete with slug", async () => {
        enqueueSpy.mockResolvedValue(undefined);
        const rm = await makeRM();
        enqueueSpy.mockClear();
        await rmService.softDelete(rm.slug, "hook@test.local");
        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        const call = enqueueSpy.mock.calls[0]![0];
        expect(call.action).toBe("delete");
        expect((call as any).slug).toBe(rm.slug);
    });

    test("restore → enqueues upsert", async () => {
        enqueueSpy.mockResolvedValue(undefined);
        const rm = await makeRM();
        await rmService.softDelete(rm.slug, "hook@test.local");
        enqueueSpy.mockClear();
        await rmService.restore(rm.slug, "hook@test.local");
        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        expect(enqueueSpy.mock.calls[0]![0].action).toBe("upsert");
    });

    test("forceDelete → enqueues delete with slug (pre-deletion)", async () => {
        enqueueSpy.mockResolvedValue(undefined);
        const rm = await makeRM();
        await rmService.softDelete(rm.slug, "hook@test.local");
        enqueueSpy.mockClear();
        await rmService.forceDelete(rm.slug, "hook@test.local");
        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        const call = enqueueSpy.mock.calls[0]![0];
        expect(call.action).toBe("delete");
        expect((call as any).slug).toBe(rm.slug);
    });

    test("clean → does NOT enqueue", async () => {
        enqueueSpy.mockResolvedValue(undefined);
        const rm = await makeRM();
        await rmService.softDelete(rm.slug, "hook@test.local");
        enqueueSpy.mockClear();
        await rmService.clean("hook@test.local");
        expect(enqueueSpy).not.toHaveBeenCalled();
    });
});
```

- [x] **Step 2: Run tests — expect failures**

```bash
cd /Users/mandalika/Documents/api && bun test src/test/inventory/rm/rm.service.sheet-hook.test.ts 2>&1 | grep -E "FAIL|fail" | head -5
```

Expected: FAIL — hooks not added to `rm.service.ts` yet.

- [x] **Step 3: Add import + 5 hooks to `rm.service.ts`**

Add import at the top of `src/modules/application/inventory/rm/rm.service.ts` (after existing imports):

```ts
import { enqueueRMSheetSync } from "./sheet/sheet.queue.js";
```

**Hook 1 — `create`:** Add after `return mapResponse(rm as RMWithRelations);` inside the try block (the `rm` variable is the result from `$transaction`):

```ts
void enqueueRMSheetSync({ action: "upsert", rawMaterialId: rm.id });
return mapResponse(rm as RMWithRelations);
```

**Hook 2 — `update`:** Add after `return mapResponse(rm as RMWithRelations);` inside the try block:

```ts
void enqueueRMSheetSync({ action: "upsert", rawMaterialId: rm.id });
return mapResponse(rm as RMWithRelations);
```

**Hook 3 — `softDelete`:** Add after `return { deleted: true };` inside try:

```ts
        await prisma.rawMaterial.update({ ... });
        void enqueueRMSheetSync({ action: "delete", rawMaterialId: rm.id, slug: rm.slug });
        return { deleted: true };
```

**Hook 4 — `restore`:** Add after `return { restored: true };` inside try:

```ts
        await prisma.rawMaterial.update({ ... });
        void enqueueRMSheetSync({ action: "upsert", rawMaterialId: rm.id });
        return { restored: true };
```

**Hook 5 — `forceDelete`:** Add after `prisma.rawMaterial.delete(...)` and before `return { deleted: true }`:

```ts
await prisma.rawMaterial.delete({ where: { id: rm.id } });
void enqueueRMSheetSync({
    action: "delete",
    rawMaterialId: rm.id,
    slug: rm.slug,
});
return { deleted: true };
```

Full updated `forceDelete` function:

```ts
export const forceDelete = async (
    slug: string,
    _actorEmail: string,
): Promise<{ deleted: boolean }> => {
    const rm = await prisma.rawMaterial.findFirst({ where: { slug } });
    if (!rm) throw new NotFoundError("Raw material tidak ditemukan");
    if (!rm.deleted_at)
        throw new BadRequestError(
            "Pindahkan ke trash dulu sebelum hapus permanen",
        );
    try {
        await prisma.rawMaterial.delete({ where: { id: rm.id } });
        void enqueueRMSheetSync({
            action: "delete",
            rawMaterialId: rm.id,
            slug: rm.slug,
        });
        return { deleted: true };
    } catch (err) {
        if (isPrismaNotFoundError(err))
            throw new NotFoundError("Raw material tidak ditemukan");
        throw err;
    }
};
```

- [x] **Step 4: Run hook tests — expect all pass**

```bash
cd /Users/mandalika/Documents/api && bun test src/test/inventory/rm/rm.service.sheet-hook.test.ts
```

Expected: all tests pass.

- [x] **Step 5: Register worker in `src/worker.ts`**

Add import (after existing imports, with other sheet sync workers):

```ts
import { createRMSheetSyncWorker } from "./modules/application/inventory/rm/sheet/sheet.worker.js";
```

Add registration block after the `supplierSheetSyncWorker` block:

```ts
const rmSheetSyncWorker = createRMSheetSyncWorker();
rmSheetSyncWorker.on("error", (err) => {
    logger.error(`Worker error on queue '${QUEUES.RM_SHEET_SYNC}'`, {
        error: err.message,
    });
});
workers.push(rmSheetSyncWorker);
logger.info(`Registered worker for queue: ${QUEUES.RM_SHEET_SYNC}`);
```

- [x] **Step 6: Run full RM test suite**

```bash
cd /Users/mandalika/Documents/api && bun test src/test/inventory/rm/
```

Expected: all tests pass (including new hook tests + existing rm.service.test.ts + import + route + sheet).

- [x] **Step 7: Verify TypeScript**

```bash
cd /Users/mandalika/Documents/api && rtk tsc --noEmit
```

Expected: 0 errors.

- [x] **Step 8: Commit**

```bash
cd /Users/mandalika/Documents/api && rtk git add \
    src/modules/application/inventory/rm/rm.service.ts \
    src/worker.ts \
    src/test/inventory/rm/rm.service.sheet-hook.test.ts && \
rtk git commit -m "feat(rm/sheet): hooks in rm.service + worker registration"
```

---

## Task 7: Final Verification

**Files:** no code changes — verification only.

- [x] **Step 1: Run full RM + sheet test suite**

```bash
cd /Users/mandalika/Documents/api && bun test src/test/inventory/rm/
```

Expected output includes:

```
✓ src/test/inventory/rm/sheet/sheet.utils.test.ts
✓ src/test/inventory/rm/sheet/sheet.service.test.ts
✓ src/test/inventory/rm/sheet/sheet.route.test.ts
✓ src/test/inventory/rm/rm.service.sheet-hook.test.ts
✓ src/test/inventory/rm/rm.service.test.ts
✓ src/test/inventory/rm/rm.routes.test.ts
✓ src/test/inventory/rm/import/...
```

All must be green. Fix any failure before proceeding.

- [x] **Step 2: Run TypeScript check**

```bash
cd /Users/mandalika/Documents/api && rtk tsc --noEmit
```

Expected: zero errors.

- [x] **Step 3: Verify sheet route ordering**

```bash
cd /Users/mandalika/Documents/api && grep -n "route\|sheet" src/modules/application/inventory/rm/rm.route.ts | head -10
```

Expected: `/sheet` mount appears before `/:slug` routes.

- [x] **Step 4: Run gate**

```bash
cd /Users/mandalika/Documents/api && bun run gate
```

Expected: conventions ✅, arch-tests ✅, typecheck ✅.

- [x] **Step 5: Final commit log**

```bash
cd /Users/mandalika/Documents/api && rtk git log --oneline -8
```

Expected: 7 feature commits from this plan in sequence.
