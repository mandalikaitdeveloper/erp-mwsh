# Suppliers Sheet Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sync outbound DB → Google Sheet untuk master supplier non-fragrance: mutasi inti supplier memicu job BullMQ yang menulis row sheet (append/update/delete) di luar request HTTP, plus 2 endpoint resync.

**Architecture:** Sub-module `src/modules/application/suppliers/sheet/` meniru pola in-repo `inventory/fg/sheet/` (schema/utils/queue/service/controller/route/worker). Row lookup chain SLUG → CODE → PHONE → append; self-healing kolom SLUG. Failure audit di model baru `SupplierSheetSyncFailure` (tanpa FK). Off-by-default via env.

**Tech Stack:** Hono + Prisma v6 (PostgreSQL) + Bun + BullMQ/Redis + `lib/google-sheets.ts` (JWT Service Account, reuse).

**Spec:** `docs/superpowers/specs/2026-07-02-suppliers-sheet-sync-design.md`

## Global Constraints

- **R002:** setiap handler POST memanggil `logActivity(c, "CREATE", ...)` setelah service sukses, sebelum `sendSuccess`.
- **R004:** response via `sendSuccess(c, data, status)` (named export `lib/api.response.ts`) — tidak pernah `c.json`.
- **R005:** setiap exported `XSchema` punya `XDTO`; tanpa derived `RequestCreate*`/`RequestUpdate*`.
- **R006:** route file `export default` Hono instance.
- **R007:** single mutation di worker context dibungkus try/catch log-only.
- **D1:** hanya `sheet.service.ts` (+ `supplier.service.ts` existing) yang import `config/prisma` — worker & queue lewat fungsi service; `sheet.utils.ts` pure.
- **Type safety:** zero `any`/lazy `unknown`; error narrow via `instanceof`; DTO dari `z.infer`/`z.input`.
- **Layout sheet:** A–H = `SLUG, CODE, NAME, COUNTRY, PHONE, CURRENCY, SOURCE, ADDRESS` — SSOT `SUPPLIER_IMPORT_HEADERS` dari `import/import.schema.ts`, bukan hardcode baru.
- **Scope:** non-fragrance only; `fragrance.service.ts` TIDAK disentuh; `cleanTrash` + import worker TIDAK emit.
- **Off-by-default:** `SUPPLIER_SHEET_SYNC_ENABLED=false` → enqueue no-op, endpoint resync 503.
- **Permission:** `requirePerm("supplier:update")` di kedua endpoint resync.
- **Test:** `bun test` (bukan vitest/jest); mock via `spyOn` dari `bun:test`; auth via `TEST_SUPERADMIN_ID`/`TEST_STAFF_ID`; assert `res.status` eksplisit.
- Jalankan test dari `api/` root repo ini (working dir = repo root).
- Setiap commit: `rtk tsc --noEmit` bersih dulu.

---

### Task 1: Prisma model + env + queue registry

**Files:**
- Modify: `prisma/schema.prisma` (setelah blok `FGSheetSyncFailure`, sebelum `model Supplier`)
- Modify: `src/config/env.ts` (setelah blok `// FG sheet sync`)
- Modify: `src/config/queue.ts` (object `QUEUES`)
- Modify: `.env.example`

**Interfaces:**
- Produces: model Prisma `SupplierSheetSyncFailure` (client property `prisma.supplierSheetSyncFailure`), `env.SUPPLIER_SHEET_SYNC_ENABLED` / `env.GOOGLE_SUPPLIER_SHEET_ID` / `env.GOOGLE_SUPPLIER_TAB_NAME`, `QUEUES.SUPPLIER_SHEET_SYNC`.

- [ ] **Step 1: Tambah model Prisma**

Di `prisma/schema.prisma`, setelah blok `model FGSheetSyncFailure { ... }`:

```prisma
model SupplierSheetSyncFailure {
  id                Int       @id @default(autoincrement())
  supplier_id       Int
  action            String    @db.VarChar(16)
  error_message     String    @db.VarChar(4000)
  attempt_count     Int
  last_attempted_at DateTime
  resolved_at       DateTime?
  created_at        DateTime  @default(now())

  @@index([supplier_id])
  @@index([resolved_at])
  @@index([supplier_id, resolved_at])
  @@map("supplier_sheet_sync_failures")
}
```

Tanpa relasi/FK ke `Supplier` — audit harus survive `cleanTrash` (deleteMany permanen).

- [ ] **Step 2: Migration + generate**

```bash
bunx prisma migrate dev --name supplier_sheet_sync_failure
bunx prisma generate
NODE_ENV=test bunx prisma migrate deploy
```

Expected: migration baru di `prisma/migrations/<ts>_supplier_sheet_sync_failure/`, client punya `prisma.supplierSheetSyncFailure`, test DB ter-deploy.

- [ ] **Step 3: Env vars**

Di `src/config/env.ts`, setelah blok `// FG sheet sync` (3 baris FG), tambah:

```ts
    // Supplier sheet sync
    SUPPLIER_SHEET_SYNC_ENABLED: bool({ default: false }),
    GOOGLE_SUPPLIER_SHEET_ID: str({ default: "" }),
    GOOGLE_SUPPLIER_TAB_NAME: str({ default: "SUPPLIERS" }),
```

Di `.env.example`, tambah 3 entry:

```
SUPPLIER_SHEET_SYNC_ENABLED=false
GOOGLE_SUPPLIER_SHEET_ID=
GOOGLE_SUPPLIER_TAB_NAME=SUPPLIERS
```

- [ ] **Step 4: Queue name**

Di `src/config/queue.ts`, dalam object `QUEUES` (setelah `SUPPLIER_FRAGRANCE_IMPORT`):

```ts
  SUPPLIER_SHEET_SYNC:       `${prefix}supplier-sheet-sync`,
```

- [ ] **Step 5: Verify + commit**

```bash
bunx prisma validate
rtk tsc --noEmit
```

Expected: keduanya bersih.

```bash
rtk git add prisma/ src/config/env.ts src/config/queue.ts .env.example
rtk git commit -m "feat(suppliers-sheet-sync): add SupplierSheetSyncFailure model, env vars, queue name"
```

---

### Task 2: Schema, utils (mapper + row lookup), queue

**Files:**
- Create: `src/modules/application/suppliers/sheet/sheet.schema.ts`
- Create: `src/modules/application/suppliers/sheet/sheet.utils.ts`
- Create: `src/modules/application/suppliers/sheet/sheet.queue.ts`
- Test: `src/test/suppliers/sheet/sheet.utils.test.ts`

**Interfaces:**
- Consumes: `SUPPLIER_IMPORT_HEADERS` dari `../import/import.schema.js`; `QUEUES.SUPPLIER_SHEET_SYNC`, `env.SUPPLIER_SHEET_SYNC_ENABLED` (Task 1).
- Produces:
  - `SupplierSheetSyncJobSchema` + `type SupplierSheetSyncJobDTO = { action: "upsert" | "delete"; supplierId: number; slug: string }`
  - `ParamSupplierSheetSchema` + `type ParamSupplierSheetDTO = { slug: string }`
  - `type ResponseEnqueueSupplierSheetSyncDTO = { slug: string; jobId: string; state: "queued" }`
  - `type ResponseResyncFailedSupplierSheetDTO = { enqueued: number; total: number }`
  - `EXPECTED_HEADERS: string[]`, `HEADER_RANGE = "A1:H1"`, `DATA_RANGE = "A2:H"`, `APPEND_ANCHOR = "A:H"`, `rowDataRange(n): string`
  - `supplierToRow(s: Supplier): string[]` (8 sel)
  - `type SupplierSheetKeys = { slug: string; code?: string | null; phone?: string | null }`
  - `findSupplierRow(rows: string[][], keys: SupplierSheetKeys): number | null` (return nomor row sheet 1-based, data mulai row 2)
  - `enqueueSupplierSheetSync(payload: SupplierSheetSyncJobDTO): Promise<void>` (tidak pernah reject)
  - `getQueue(): Queue<SupplierSheetSyncJobDTO>`

- [ ] **Step 1: Tulis failing test utils**

`src/test/suppliers/sheet/sheet.utils.test.ts`:

```ts
import { describe, test, expect } from "bun:test";
import type { Supplier } from "@prisma/client";
import {
    EXPECTED_HEADERS,
    supplierToRow,
    findSupplierRow,
} from "../../../modules/application/suppliers/sheet/sheet.utils.js";
import { SUPPLIER_IMPORT_HEADERS } from "../../../modules/application/suppliers/import/import.schema.js";

const BASE: Supplier = {
    id:           1,
    code:         "SUP-TESTX-0001",
    name:         "Test Supplier",
    slug:         "test-supplier",
    addresses:    "Jl. Test No. 1",
    country:      "Indonesia",
    phone:        "+628123456789",
    source:       "LOCAL",
    currency:     "IDR",
    is_fragrance: false,
    updated_by:   "test@test.local",
    deleted_at:   null,
    created_at:   new Date(),
    updated_at:   new Date(),
};

describe("EXPECTED_HEADERS", () => {
    test("identik dengan SUPPLIER_IMPORT_HEADERS (urutan + spelling)", () => {
        expect(EXPECTED_HEADERS).toEqual(Object.values(SUPPLIER_IMPORT_HEADERS));
        expect(EXPECTED_HEADERS).toEqual([
            "SLUG", "CODE", "NAME", "COUNTRY", "PHONE", "CURRENCY", "SOURCE", "ADDRESS",
        ]);
    });
});

describe("supplierToRow", () => {
    test("8 sel urut A-H", () => {
        expect(supplierToRow(BASE)).toEqual([
            "test-supplier", "SUP-TESTX-0001", "Test Supplier", "Indonesia",
            "+628123456789", "IDR", "LOCAL", "Jl. Test No. 1",
        ]);
    });

    test("nullable → empty string", () => {
        const row = supplierToRow({ ...BASE, addresses: null, country: null, phone: null });
        expect(row[3]).toBe("");
        expect(row[4]).toBe("");
        expect(row[7]).toBe("");
    });

    test("enum verbatim", () => {
        const row = supplierToRow({ ...BASE, source: "IMPORT", currency: "USD" });
        expect(row[5]).toBe("USD");
        expect(row[6]).toBe("IMPORT");
    });
});

describe("findSupplierRow", () => {
    // rows = isi A2:H → index 0 = sheet row 2
    const rows: string[][] = [
        ["other-slug", "SUP-OTHER-0001", "Other", "", "+62800000001", "IDR", "LOCAL", ""],
        ["", "SUP-TESTX-0001", "Test Supplier", "", "", "IDR", "LOCAL", ""],
        ["", "", "No Keys Import Row", "", "+628123456789", "IDR", "LOCAL", ""],
    ];

    test("match by SLUG (primary)", () => {
        expect(findSupplierRow(rows, { slug: "other-slug", code: "X", phone: "Y" })).toBe(2);
    });

    test("fallback CODE saat slug tidak ketemu", () => {
        expect(findSupplierRow(rows, { slug: "test-supplier", code: "SUP-TESTX-0001", phone: null })).toBe(3);
    });

    test("fallback PHONE saat slug+code tidak ketemu", () => {
        expect(findSupplierRow(rows, { slug: "no-keys", code: "SUP-NOKEY-0001", phone: "+628123456789" })).toBe(4);
    });

    test("phone null → tidak fallback ke phone", () => {
        expect(findSupplierRow(rows, { slug: "no-keys", code: "SUP-NOKEY-0001", phone: null })).toBeNull();
    });

    test("cell kosong di-skip (slug kosong tidak match slug kosong)", () => {
        expect(findSupplierRow(rows, { slug: "", code: null, phone: null })).toBeNull();
    });

    test("no match → null", () => {
        expect(findSupplierRow(rows, { slug: "zzz", code: "ZZZ", phone: "+62999" })).toBeNull();
    });

    test("match ganda → row pertama", () => {
        const dup = [
            ["dup-slug", "C1", "A", "", "", "IDR", "LOCAL", ""],
            ["dup-slug", "C2", "B", "", "", "IDR", "LOCAL", ""],
        ];
        expect(findSupplierRow(dup, { slug: "dup-slug", code: null, phone: null })).toBe(2);
    });
});
```

- [ ] **Step 2: Run test — verify FAIL**

```bash
bun test src/test/suppliers/sheet/sheet.utils.test.ts
```

Expected: FAIL — `Cannot find module .../sheet.utils.js`.

- [ ] **Step 3: Implement `sheet.schema.ts`**

```ts
import { z } from "zod";

// Job payload (BullMQ) — worker re-validate via .parse() di entry
export const SupplierSheetSyncJobSchema = z.discriminatedUnion("action", [
    z.object({
        action:     z.literal("upsert"),
        supplierId: z.number().int().positive(),
        slug:       z.string().min(1),
    }),
    z.object({
        action:     z.literal("delete"),
        supplierId: z.number().int().positive(),
        slug:       z.string().min(1),
    }),
]);
export type SupplierSheetSyncJobDTO = z.infer<typeof SupplierSheetSyncJobSchema>;

export const ParamSupplierSheetSchema = z.object({
    slug: z.string().trim().min(1, "Slug supplier tidak valid"),
});
export type ParamSupplierSheetDTO = z.input<typeof ParamSupplierSheetSchema>;

export type ResponseEnqueueSupplierSheetSyncDTO = {
    slug:  string;
    jobId: string;      // `${action}-${slug}` — dedupe BullMQ
    state: "queued";
};

export type ResponseResyncFailedSupplierSheetDTO = {
    enqueued: number;
    total:    number;
};
```

- [ ] **Step 4: Implement `sheet.utils.ts`**

```ts
import type { Supplier } from "@prisma/client";
import { SUPPLIER_IMPORT_HEADERS } from "../import/import.schema.js";

// SSOT header — urutan object as-const: SLUG, CODE, NAME, COUNTRY, PHONE, CURRENCY, SOURCE, ADDRESS
export const EXPECTED_HEADERS: string[] = Object.values(SUPPLIER_IMPORT_HEADERS);

export const HEADER_RANGE  = "A1:H1";
export const DATA_RANGE    = "A2:H";
export const APPEND_ANCHOR = "A:H";
export const rowDataRange = (n: number): string => `A${n}:H${n}`;

// 8 sel A-H; nullable → "", enum verbatim
export const supplierToRow = (s: Supplier): string[] => [
    s.slug,               // A: SLUG
    s.code,               // B: CODE
    s.name,               // C: NAME
    s.country   ?? "",    // D: COUNTRY
    s.phone     ?? "",    // E: PHONE
    s.currency,           // F: CURRENCY
    s.source,             // G: SOURCE
    s.addresses ?? "",    // H: ADDRESS
];

export type SupplierSheetKeys = {
    slug:   string;
    code?:  string | null;
    phone?: string | null;
};

// rows = isi DATA_RANGE (A2:H) → index 0 = sheet row 2.
// Chain SLUG → CODE → PHONE (skip cell kosong). Return nomor row sheet 1-based, atau null.
export const findSupplierRow = (rows: string[][], keys: SupplierSheetKeys): number | null => {
    if (keys.slug !== "") {
        const bySlug = rows.findIndex((r) => (r[0] ?? "") !== "" && r[0] === keys.slug);
        if (bySlug !== -1) return bySlug + 2;
    }
    if (keys.code) {
        const byCode = rows.findIndex((r) => (r[1] ?? "") !== "" && r[1] === keys.code);
        if (byCode !== -1) return byCode + 2;
    }
    if (keys.phone) {
        const byPhone = rows.findIndex((r) => (r[4] ?? "") !== "" && r[4] === keys.phone);
        if (byPhone !== -1) return byPhone + 2;
    }
    return null;
};
```

- [ ] **Step 5: Implement `sheet.queue.ts`**

```ts
import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../config/queue.js";
import { env } from "../../../../config/env.js";
import { logger } from "../../../../lib/logger.js";
import type { SupplierSheetSyncJobDTO } from "./sheet.schema.js";

let _queue: Queue<SupplierSheetSyncJobDTO> | undefined;

export function getQueue(): Queue<SupplierSheetSyncJobDTO> {
    if (!_queue)
        _queue = new Queue<SupplierSheetSyncJobDTO>(QUEUES.SUPPLIER_SHEET_SYNC, { connection: bullConnection });
    return _queue;
}

// Tidak pernah reject — hook di supplier.service pakai `void enqueue(...)`;
// Redis down tidak boleh menggagalkan CRUD supplier.
export async function enqueueSupplierSheetSync(payload: SupplierSheetSyncJobDTO): Promise<void> {
    if (!env.SUPPLIER_SHEET_SYNC_ENABLED) return;
    try {
        await getQueue().add("sync", payload, {
            jobId:            `${payload.action}-${payload.slug}`,
            attempts:         3,
            backoff:          { type: "exponential", delay: 5000 },
            removeOnComplete: true,
            removeOnFail:     true,
        });
    } catch (err) {
        logger.error("Supplier sheet: enqueue failed", {
            error:   err instanceof Error ? err.message : String(err),
            payload,
        });
    }
}
```

- [ ] **Step 6: Run test — verify PASS**

```bash
bun test src/test/suppliers/sheet/sheet.utils.test.ts
rtk tsc --noEmit
```

Expected: semua PASS, tsc bersih.

- [ ] **Step 7: Commit**

```bash
rtk git add src/modules/application/suppliers/sheet/ src/test/suppliers/sheet/
rtk git commit -m "feat(suppliers-sheet-sync): add job schema, row mapper with SLUG/CODE/PHONE lookup chain, queue"
```

---

### Task 3: Service — handle() + recordFailure/resolveFailures

**Files:**
- Create: `src/modules/application/suppliers/sheet/sheet.service.ts`
- Test: `src/test/suppliers/sheet/sheet.service.handle.test.ts`

**Interfaces:**
- Consumes: Task 2 exports; `GoogleSheetsClient` dari `lib/google-sheets.ts` (`readRange/writeRange/appendRange/deleteRow(rowIndex 1-based)`); `NotFoundError`, `ServiceUnavailableError` dari `lib/errors.ts`.
- Produces:
  - `handle(payload: SupplierSheetSyncJobDTO): Promise<void>`
  - `recordFailure(payload: SupplierSheetSyncJobDTO, errMessage: string, attemptCount: number): Promise<void>` (try/catch internal, tidak pernah reject)
  - `resolveFailures(supplierId: number): Promise<void>` (try/catch internal, tidak pernah reject)

- [ ] **Step 1: Tulis failing test handle**

`src/test/suppliers/sheet/sheet.service.handle.test.ts`:

```ts
import { describe, test, expect, beforeEach, afterAll, spyOn } from "bun:test";
import prisma from "../../../config/prisma.js";
import { GoogleSheetsClient } from "../../../lib/google-sheets.js";
import { handle } from "../../../modules/application/suppliers/sheet/sheet.service.js";
import { EXPECTED_HEADERS } from "../../../modules/application/suppliers/sheet/sheet.utils.js";

const readRangeSpy   = spyOn(GoogleSheetsClient.prototype, "readRange");
const writeRangeSpy  = spyOn(GoogleSheetsClient.prototype, "writeRange");
const appendRangeSpy = spyOn(GoogleSheetsClient.prototype, "appendRange");
const deleteRowSpy   = spyOn(GoogleSheetsClient.prototype, "deleteRow");

async function cleanup() {
    await prisma.supplier.deleteMany({ where: { code: { startsWith: "SHS-" } } });
    await prisma.supplierSheetSyncFailure.deleteMany();
}

// rows = A2:H; default: 1 row existing milik supplier lain
const OTHER_ROW = ["other-slug", "SHS-OTHER", "Other", "", "+62800000009", "IDR", "LOCAL", ""];

function mockSheet(dataRows: string[][], headers: string[] = EXPECTED_HEADERS) {
    readRangeSpy.mockImplementation(async (range: string) => {
        if (range === "A1:H1") return [headers];
        return dataRows;
    });
    writeRangeSpy.mockResolvedValue(undefined);
    appendRangeSpy.mockResolvedValue(undefined);
    deleteRowSpy.mockResolvedValue(undefined);
}

async function createSupplier(over: Record<string, unknown> = {}) {
    return prisma.supplier.create({
        data: {
            code: "SHS-0001", name: "Sheet Handle Test", slug: "shs-handle-test",
            phone: "+628111111111", is_fragrance: false, ...over,
        },
    });
}

beforeEach(async () => {
    await cleanup();
    readRangeSpy.mockClear(); writeRangeSpy.mockClear();
    appendRangeSpy.mockClear(); deleteRowSpy.mockClear();
});

afterAll(async () => {
    await cleanup();
    readRangeSpy.mockRestore(); writeRangeSpy.mockRestore();
    appendRangeSpy.mockRestore(); deleteRowSpy.mockRestore();
});

describe("handle upsert", () => {
    test("no match → append full row A:H", async () => {
        const s = await createSupplier();
        mockSheet([OTHER_ROW]);
        await handle({ action: "upsert", supplierId: s.id, slug: s.slug });
        expect(appendRangeSpy).toHaveBeenCalledWith("A:H", [[
            "shs-handle-test", "SHS-0001", "Sheet Handle Test", "",
            "+628111111111", "IDR", "LOCAL", "",
        ]]);
        expect(writeRangeSpy).not.toHaveBeenCalled();
    });

    test("match by slug → writeRange full row", async () => {
        const s = await createSupplier();
        mockSheet([OTHER_ROW, ["shs-handle-test", "", "Old Name", "", "", "IDR", "LOCAL", ""]]);
        await handle({ action: "upsert", supplierId: s.id, slug: s.slug });
        expect(writeRangeSpy).toHaveBeenCalledWith("A3:H3", [[
            "shs-handle-test", "SHS-0001", "Sheet Handle Test", "",
            "+628111111111", "IDR", "LOCAL", "",
        ]]);
        expect(appendRangeSpy).not.toHaveBeenCalled();
    });

    test("match by CODE fallback (slug sheet kosong) → self-heal slug", async () => {
        const s = await createSupplier();
        mockSheet([["", "SHS-0001", "Old", "", "", "IDR", "LOCAL", ""]]);
        await handle({ action: "upsert", supplierId: s.id, slug: s.slug });
        expect(writeRangeSpy).toHaveBeenCalledWith("A2:H2", [[
            "shs-handle-test", "SHS-0001", "Sheet Handle Test", "",
            "+628111111111", "IDR", "LOCAL", "",
        ]]);
    });

    test("match by PHONE fallback (slug+code sheet kosong)", async () => {
        const s = await createSupplier();
        mockSheet([["", "", "Old", "", "+628111111111", "IDR", "LOCAL", ""]]);
        await handle({ action: "upsert", supplierId: s.id, slug: s.slug });
        expect(writeRangeSpy).toHaveBeenCalledWith("A2:H2", [[
            "shs-handle-test", "SHS-0001", "Sheet Handle Test", "",
            "+628111111111", "IDR", "LOCAL", "",
        ]]);
    });

    test("supplier trashed → jalankan delete branch", async () => {
        const s = await createSupplier({ deleted_at: new Date() });
        mockSheet([["shs-handle-test", "SHS-0001", "X", "", "", "IDR", "LOCAL", ""]]);
        await handle({ action: "upsert", supplierId: s.id, slug: s.slug });
        expect(deleteRowSpy).toHaveBeenCalledWith(2);
        expect(appendRangeSpy).not.toHaveBeenCalled();
        expect(writeRangeSpy).not.toHaveBeenCalled();
    });

    test("supplier tidak ada di DB → throw", async () => {
        mockSheet([]);
        await expect(handle({ action: "upsert", supplierId: 999999, slug: "ghost" }))
            .rejects.toThrow("not found in DB");
    });

    test("supplier fragrance → throw out of scope", async () => {
        const s = await createSupplier({ is_fragrance: true });
        mockSheet([]);
        await expect(handle({ action: "upsert", supplierId: s.id, slug: s.slug }))
            .rejects.toThrow("out of sheet scope");
    });

    test("header mismatch → throw", async () => {
        const s = await createSupplier();
        mockSheet([], ["WRONG", "HEADER"]);
        await expect(handle({ action: "upsert", supplierId: s.id, slug: s.slug }))
            .rejects.toThrow("Sheet header mismatch");
    });

    test("sukses → resolve unresolved failures supplier itu", async () => {
        const s = await createSupplier();
        await prisma.supplierSheetSyncFailure.create({
            data: {
                supplier_id: s.id, action: "upsert", error_message: "old",
                attempt_count: 3, last_attempted_at: new Date(),
            },
        });
        mockSheet([OTHER_ROW]);
        await handle({ action: "upsert", supplierId: s.id, slug: s.slug });
        const unresolved = await prisma.supplierSheetSyncFailure.count({
            where: { supplier_id: s.id, resolved_at: null },
        });
        expect(unresolved).toBe(0);
    });
});

describe("handle delete", () => {
    test("row ketemu (chain via DB row) → deleteRow", async () => {
        const s = await createSupplier({ deleted_at: new Date() });
        mockSheet([OTHER_ROW, ["", "SHS-0001", "X", "", "", "IDR", "LOCAL", ""]]);
        await handle({ action: "delete", supplierId: s.id, slug: s.slug });
        expect(deleteRowSpy).toHaveBeenCalledWith(3);
    });

    test("row tidak ketemu → no-op", async () => {
        const s = await createSupplier({ deleted_at: new Date() });
        mockSheet([OTHER_ROW]);
        await handle({ action: "delete", supplierId: s.id, slug: s.slug });
        expect(deleteRowSpy).not.toHaveBeenCalled();
    });

    test("supplier hilang dari DB (race cleanTrash) → lookup slug payload saja, no-op", async () => {
        mockSheet([OTHER_ROW]);
        await handle({ action: "delete", supplierId: 999999, slug: "ghost-slug" });
        expect(deleteRowSpy).not.toHaveBeenCalled();
    });
});
```

- [ ] **Step 2: Run test — verify FAIL**

```bash
bun test src/test/suppliers/sheet/sheet.service.handle.test.ts
```

Expected: FAIL — `Cannot find module .../sheet.service.js`.

- [ ] **Step 3: Implement `sheet.service.ts` (bagian handle + failure helpers)**

```ts
import prisma from "../../../../config/prisma.js";
import { env } from "../../../../config/env.js";
import { GoogleSheetsClient } from "../../../../lib/google-sheets.js";
import { logger } from "../../../../lib/logger.js";
import { NotFoundError, ServiceUnavailableError } from "../../../../lib/errors.js";
import {
    EXPECTED_HEADERS,
    HEADER_RANGE,
    DATA_RANGE,
    APPEND_ANCHOR,
    rowDataRange,
    supplierToRow,
    findSupplierRow,
} from "./sheet.utils.js";
import { enqueueSupplierSheetSync } from "./sheet.queue.js";
import type {
    SupplierSheetSyncJobDTO,
    ResponseEnqueueSupplierSheetSyncDTO,
    ResponseResyncFailedSupplierSheetDTO,
} from "./sheet.schema.js";
import type { SupplierSheetKeys } from "./sheet.utils.js";

function getClient(): GoogleSheetsClient {
    return new GoogleSheetsClient(
        env.GOOGLE_SUPPLIER_SHEET_ID || "dummy-id",
        env.GOOGLE_SUPPLIER_TAB_NAME || "SUPPLIERS",
    );
}

const verifyHeader = async (client: GoogleSheetsClient): Promise<void> => {
    const headers   = await client.readRange(HEADER_RANGE);
    const headerRow = headers[0] ?? [];
    if (JSON.stringify(headerRow) !== JSON.stringify(EXPECTED_HEADERS))
        throw new ServiceUnavailableError(
            `Sheet header mismatch. Expected: ${JSON.stringify(EXPECTED_HEADERS)} Got: ${JSON.stringify(headerRow)}`,
        );
};

export const handle = async (payload: SupplierSheetSyncJobDTO): Promise<void> => {
    const client   = getClient();
    const supplier = await prisma.supplier.findUnique({ where: { id: payload.supplierId } });

    if (payload.action === "upsert") {
        if (!supplier)
            throw new NotFoundError(`Supplier ${payload.supplierId} not found in DB`);
        if (supplier.is_fragrance)
            throw new NotFoundError(`Supplier ${payload.supplierId} is fragrance — out of sheet scope`);

        await verifyHeader(client);
        const rows      = await client.readRange(DATA_RANGE);
        const rowNumber = findSupplierRow(rows, supplier);

        if (supplier.deleted_at !== null) {
            // Race: softDelete terjadi setelah job upsert enqueued
            if (rowNumber !== null) await client.deleteRow(rowNumber);
        } else if (rowNumber === null) {
            await client.appendRange(APPEND_ANCHOR, [supplierToRow(supplier)]);
        } else {
            // Self-healing: full row A-H ditulis termasuk SLUG
            await client.writeRange(rowDataRange(rowNumber), [supplierToRow(supplier)]);
        }
    } else {
        await verifyHeader(client);
        const rows = await client.readRange(DATA_RANGE);
        // Supplier bisa sudah hilang dari DB (race cleanTrash) → lookup slug payload saja
        const keys: SupplierSheetKeys = supplier ?? { slug: payload.slug, code: null, phone: null };
        const rowNumber = findSupplierRow(rows, keys);
        if (rowNumber !== null) await client.deleteRow(rowNumber);
    }

    await resolveFailures(payload.supplierId);
};

export const recordFailure = async (
    payload: SupplierSheetSyncJobDTO,
    errMessage: string,
    attemptCount: number,
): Promise<void> => {
    try {
        await prisma.supplierSheetSyncFailure.create({
            data: {
                supplier_id:       payload.supplierId,
                action:            payload.action,
                error_message:     errMessage.slice(0, 4000),
                attempt_count:     attemptCount,
                last_attempted_at: new Date(),
            },
        });
    } catch (err) {
        logger.error("Supplier sheet: failed to record failure", {
            error: err instanceof Error ? err.message : String(err),
        });
    }
};

export const resolveFailures = async (supplierId: number): Promise<void> => {
    try {
        await prisma.supplierSheetSyncFailure.updateMany({
            where: { supplier_id: supplierId, resolved_at: null },
            data:  { resolved_at: new Date() },
        });
    } catch (err) {
        logger.error("Supplier sheet: failed to resolve failures", {
            error: err instanceof Error ? err.message : String(err),
        });
    }
};
```

> `enqueueSupplierSheetSync` + response types di-import sekarang tapi baru dipakai Task 4 (`resyncOne`/`resyncFailed`). Kalau linter komplain unused imports, tunda 3 import itu ke Task 4 (`enqueueSupplierSheetSync`, `ResponseEnqueueSupplierSheetSyncDTO`, `ResponseResyncFailedSupplierSheetDTO`).

- [ ] **Step 4: Run test — verify PASS**

```bash
bun test src/test/suppliers/sheet/sheet.service.handle.test.ts
rtk tsc --noEmit
```

Expected: semua PASS, tsc bersih.

- [ ] **Step 5: Commit**

```bash
rtk git add src/modules/application/suppliers/sheet/sheet.service.ts src/test/suppliers/sheet/sheet.service.handle.test.ts
rtk git commit -m "feat(suppliers-sheet-sync): add worker handle with lookup chain and failure helpers"
```

---

### Task 4: Service — resyncOne + resyncFailed

**Files:**
- Modify: `src/modules/application/suppliers/sheet/sheet.service.ts` (append 2 fungsi)
- Test: `src/test/suppliers/sheet/sheet.service.resync.test.ts`

**Interfaces:**
- Consumes: `enqueueSupplierSheetSync` (Task 2), model failure (Task 1).
- Produces:
  - `resyncOne(slug: string): Promise<ResponseEnqueueSupplierSheetSyncDTO>`
  - `resyncFailed(): Promise<ResponseResyncFailedSupplierSheetDTO>`

- [ ] **Step 1: Tulis failing test**

`src/test/suppliers/sheet/sheet.service.resync.test.ts`:

```ts
import { describe, test, expect, beforeEach, afterEach, afterAll, spyOn } from "bun:test";
import prisma from "../../../config/prisma.js";
import { env } from "../../../config/env.js";
import { resyncOne, resyncFailed } from "../../../modules/application/suppliers/sheet/sheet.service.js";
import * as sheetQueue from "../../../modules/application/suppliers/sheet/sheet.queue.js";

const enqueueSpy = spyOn(sheetQueue, "enqueueSupplierSheetSync");

async function cleanup() {
    await prisma.supplier.deleteMany({ where: { code: { startsWith: "SRS-" } } });
    await prisma.supplierSheetSyncFailure.deleteMany();
}

async function createSupplier(over: Record<string, unknown> = {}) {
    return prisma.supplier.create({
        data: { code: "SRS-0001", name: "Resync Test", slug: "srs-resync-test", is_fragrance: false, ...over },
    });
}

beforeEach(async () => {
    await cleanup();
    enqueueSpy.mockClear();
    enqueueSpy.mockImplementation(async () => {});
    (env as { SUPPLIER_SHEET_SYNC_ENABLED: boolean }).SUPPLIER_SHEET_SYNC_ENABLED = true;
});

afterEach(() => {
    (env as { SUPPLIER_SHEET_SYNC_ENABLED: boolean }).SUPPLIER_SHEET_SYNC_ENABLED = false;
});

afterAll(async () => {
    await cleanup();
    enqueueSpy.mockRestore();
});

describe("resyncOne", () => {
    test("503 saat sync disabled", async () => {
        (env as { SUPPLIER_SHEET_SYNC_ENABLED: boolean }).SUPPLIER_SHEET_SYNC_ENABLED = false;
        await expect(resyncOne("any-slug")).rejects.toMatchObject({ statusCode: 503 });
    });

    test("404 slug tidak ada", async () => {
        await expect(resyncOne("ghost-slug")).rejects.toMatchObject({ statusCode: 404 });
    });

    test("404 supplier fragrance (guard polarity)", async () => {
        const s = await createSupplier({ is_fragrance: true });
        await expect(resyncOne(s.slug)).rejects.toMatchObject({ statusCode: 404 });
        expect(enqueueSpy).not.toHaveBeenCalled();
    });

    test("aktif → enqueue upsert", async () => {
        const s = await createSupplier();
        const result = await resyncOne(s.slug);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "upsert", supplierId: s.id, slug: s.slug });
        expect(result).toEqual({ slug: s.slug, jobId: `upsert-${s.slug}`, state: "queued" });
    });

    test("trash → enqueue delete", async () => {
        const s = await createSupplier({ deleted_at: new Date() });
        const result = await resyncOne(s.slug);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "delete", supplierId: s.id, slug: s.slug });
        expect(result.jobId).toBe(`delete-${s.slug}`);
    });
});

describe("resyncFailed", () => {
    async function addFailure(supplierId: number) {
        await prisma.supplierSheetSyncFailure.create({
            data: {
                supplier_id: supplierId, action: "upsert", error_message: "err",
                attempt_count: 3, last_attempted_at: new Date(),
            },
        });
    }

    test("503 saat sync disabled", async () => {
        (env as { SUPPLIER_SHEET_SYNC_ENABLED: boolean }).SUPPLIER_SHEET_SYNC_ENABLED = false;
        await expect(resyncFailed()).rejects.toMatchObject({ statusCode: 503 });
    });

    test("tanpa failure → {0, 0}", async () => {
        const result = await resyncFailed();
        expect(result).toEqual({ enqueued: 0, total: 0 });
        expect(enqueueSpy).not.toHaveBeenCalled();
    });

    test("supplier aktif → re-enqueue upsert", async () => {
        const s = await createSupplier();
        await addFailure(s.id);
        const result = await resyncFailed();
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "upsert", supplierId: s.id, slug: s.slug });
        expect(result).toEqual({ enqueued: 1, total: 1 });
    });

    test("supplier trash → re-enqueue delete", async () => {
        const s = await createSupplier({ deleted_at: new Date() });
        await addFailure(s.id);
        await resyncFailed();
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "delete", supplierId: s.id, slug: s.slug });
    });

    test("orphan (supplier hilang dari DB) → auto-resolve, tidak enqueue", async () => {
        await addFailure(999999);
        const result = await resyncFailed();
        expect(result).toEqual({ enqueued: 0, total: 1 });
        expect(enqueueSpy).not.toHaveBeenCalled();
        const unresolved = await prisma.supplierSheetSyncFailure.count({ where: { resolved_at: null } });
        expect(unresolved).toBe(0);
    });

    test("failure milik fragrance → auto-resolve, tidak enqueue", async () => {
        const s = await createSupplier({ is_fragrance: true });
        await addFailure(s.id);
        const result = await resyncFailed();
        expect(result).toEqual({ enqueued: 0, total: 1 });
        expect(enqueueSpy).not.toHaveBeenCalled();
    });

    test("dua failure supplier sama → enqueue sekali (dedupe by id)", async () => {
        const s = await createSupplier();
        await addFailure(s.id);
        await addFailure(s.id);
        const result = await resyncFailed();
        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        expect(result).toEqual({ enqueued: 1, total: 2 });
    });
});
```

- [ ] **Step 2: Run test — verify FAIL**

```bash
bun test src/test/suppliers/sheet/sheet.service.resync.test.ts
```

Expected: FAIL — `resyncOne is not a function` (belum diexport).

- [ ] **Step 3: Append 2 fungsi ke `sheet.service.ts`**

```ts
export const resyncOne = async (slug: string): Promise<ResponseEnqueueSupplierSheetSyncDTO> => {
    if (!env.SUPPLIER_SHEET_SYNC_ENABLED) throw new ServiceUnavailableError("Sheet sync nonaktif");

    const supplier = await prisma.supplier.findUnique({ where: { slug } });
    if (!supplier || supplier.is_fragrance) throw new NotFoundError("Supplier tidak ditemukan");

    const action = supplier.deleted_at !== null ? "delete" as const : "upsert" as const;
    await enqueueSupplierSheetSync({ action, supplierId: supplier.id, slug: supplier.slug });
    return { slug: supplier.slug, jobId: `${action}-${supplier.slug}`, state: "queued" };
};

export const resyncFailed = async (): Promise<ResponseResyncFailedSupplierSheetDTO> => {
    if (!env.SUPPLIER_SHEET_SYNC_ENABLED) throw new ServiceUnavailableError("Sheet sync nonaktif");

    const failures = await prisma.supplierSheetSyncFailure.findMany({
        where:  { resolved_at: null },
        take:   1000,
        select: { supplier_id: true },
    });
    const total = failures.length;
    if (total === 0) return { enqueued: 0, total: 0 };

    const ids       = [...new Set(failures.map((f) => f.supplier_id))];
    const suppliers = await prisma.supplier.findMany({
        where:  { id: { in: ids } },
        select: { id: true, slug: true, deleted_at: true, is_fragrance: true },
    });
    const byId = new Map(suppliers.map((s) => [s.id, s]));

    // Orphan: supplier hilang (cleanTrash) atau fragrance (anomali) → resolve tanpa enqueue
    const orphanIds = ids.filter((id) => {
        const s = byId.get(id);
        return !s || s.is_fragrance;
    });
    if (orphanIds.length > 0) {
        await prisma.supplierSheetSyncFailure.updateMany({
            where: { supplier_id: { in: orphanIds }, resolved_at: null },
            data:  { resolved_at: new Date() },
        });
    }

    let enqueued = 0;
    for (const id of ids) {
        const s = byId.get(id);
        if (!s || s.is_fragrance) continue;
        const action = s.deleted_at !== null ? "delete" as const : "upsert" as const;
        await enqueueSupplierSheetSync({ action, supplierId: s.id, slug: s.slug });
        enqueued++;
    }
    return { enqueued, total };
};
```

- [ ] **Step 4: Run test — verify PASS**

```bash
bun test src/test/suppliers/sheet/
rtk tsc --noEmit
```

Expected: semua PASS (utils + handle + resync), tsc bersih.

- [ ] **Step 5: Commit**

```bash
rtk git add src/modules/application/suppliers/sheet/sheet.service.ts src/test/suppliers/sheet/sheet.service.resync.test.ts
rtk git commit -m "feat(suppliers-sheet-sync): add resyncOne and resyncFailed with orphan auto-resolve"
```

---

### Task 5: Controller + route + mount

**Files:**
- Create: `src/modules/application/suppliers/sheet/sheet.controller.ts`
- Create: `src/modules/application/suppliers/sheet/sheet.route.ts`
- Modify: `src/modules/application/suppliers/supplier.route.ts` (mount `/sheet`)
- Test: `src/test/suppliers/sheet/sheet.route.test.ts`

**Interfaces:**
- Consumes: `resyncOne`, `resyncFailed` (Task 4); `ParamSupplierSheetSchema`/`ParamSupplierSheetDTO` (Task 2).
- Produces: `POST /api/app/suppliers/sheet/resync/:slug` (202), `POST /api/app/suppliers/sheet/resync-failed` (202) — keduanya `requirePerm("supplier:update")`.

- [ ] **Step 1: Tulis failing test route**

`src/test/suppliers/sheet/sheet.route.test.ts`:

```ts
import { describe, test, expect, beforeAll, afterEach, afterAll, spyOn } from "bun:test";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { NotFoundError, ServiceUnavailableError } from "../../../lib/errors.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../../setup.js";
import * as sheetService from "../../../modules/application/suppliers/sheet/sheet.service.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);

let superToken: string;
let noPermToken: string;

const resyncOneSpy    = spyOn(sheetService, "resyncOne");
const resyncFailedSpy = spyOn(sheetService, "resyncFailed");

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_PERMS,
        is_system: true, email: "superadmin@test.local",
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", perms: [],
        is_system: false, email: "staff@test.local",
    });
});

afterEach(() => {
    resyncOneSpy.mockReset();
    resyncFailedSpy.mockReset();
});

afterAll(() => {
    resyncOneSpy.mockRestore();
    resyncFailedSpy.mockRestore();
});

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

describe("POST /api/app/suppliers/sheet/resync/:slug", () => {
    test("202 happy path", async () => {
        resyncOneSpy.mockImplementation(async () => ({
            slug: "test-supplier", jobId: "upsert-test-supplier", state: "queued" as const,
        }));
        const res = await app.request("/api/app/suppliers/sheet/resync/test-supplier", {
            method: "POST", headers: auth(superToken),
        });
        expect(res.status).toBe(202);
        const body = await res.json() as { data: { state: string; slug: string } };
        expect(body.data.state).toBe("queued");
        expect(body.data.slug).toBe("test-supplier");
    });

    test("400 slug whitespace", async () => {
        const res = await app.request("/api/app/suppliers/sheet/resync/%20", {
            method: "POST", headers: auth(superToken),
        });
        expect(res.status).toBe(400);
        expect(resyncOneSpy).not.toHaveBeenCalled();
    });

    test("404 supplier tidak ditemukan", async () => {
        resyncOneSpy.mockImplementation(async () => { throw new NotFoundError("Supplier tidak ditemukan"); });
        const res = await app.request("/api/app/suppliers/sheet/resync/ghost", {
            method: "POST", headers: auth(superToken),
        });
        expect(res.status).toBe(404);
    });

    test("503 sync disabled", async () => {
        resyncOneSpy.mockImplementation(async () => { throw new ServiceUnavailableError("Sheet sync nonaktif"); });
        const res = await app.request("/api/app/suppliers/sheet/resync/test-supplier", {
            method: "POST", headers: auth(superToken),
        });
        expect(res.status).toBe(503);
    });

    test("401 tanpa token", async () => {
        const res = await app.request("/api/app/suppliers/sheet/resync/test-supplier", { method: "POST" });
        expect(res.status).toBe(401);
    });

    test("403 tanpa perm supplier:update", async () => {
        const res = await app.request("/api/app/suppliers/sheet/resync/test-supplier", {
            method: "POST", headers: auth(noPermToken),
        });
        expect(res.status).toBe(403);
    });
});

describe("POST /api/app/suppliers/sheet/resync-failed", () => {
    test("202 happy path", async () => {
        resyncFailedSpy.mockImplementation(async () => ({ enqueued: 2, total: 3 }));
        const res = await app.request("/api/app/suppliers/sheet/resync-failed", {
            method: "POST", headers: auth(superToken),
        });
        expect(res.status).toBe(202);
        const body = await res.json() as { data: { enqueued: number; total: number } };
        expect(body.data).toEqual({ enqueued: 2, total: 3 });
    });

    test("503 sync disabled", async () => {
        resyncFailedSpy.mockImplementation(async () => { throw new ServiceUnavailableError("Sheet sync nonaktif"); });
        const res = await app.request("/api/app/suppliers/sheet/resync-failed", {
            method: "POST", headers: auth(superToken),
        });
        expect(res.status).toBe(503);
    });

    test("401 tanpa token", async () => {
        const res = await app.request("/api/app/suppliers/sheet/resync-failed", { method: "POST" });
        expect(res.status).toBe(401);
    });

    test("403 tanpa perm", async () => {
        const res = await app.request("/api/app/suppliers/sheet/resync-failed", {
            method: "POST", headers: auth(noPermToken),
        });
        expect(res.status).toBe(403);
    });
});
```

- [ ] **Step 2: Run test — verify FAIL**

```bash
bun test src/test/suppliers/sheet/sheet.route.test.ts
```

Expected: FAIL — 404 (route belum ada) / cannot find module controller.

- [ ] **Step 3: Implement `sheet.controller.ts`**

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import { getValidated } from "../../../../lib/validator.js";
import * as sheetService from "./sheet.service.js";
import type { ParamSupplierSheetDTO } from "./sheet.schema.js";

export const resyncOneHandler = async (c: Context) => {
    const { slug } = getValidated<ParamSupplierSheetDTO>(c, "param");
    const data = await sheetService.resyncOne(slug);
    await logActivity(c, "CREATE", `Resync supplier sheet ${slug}`);
    return sendSuccess(c, data, 202);
};

export const resyncFailedHandler = async (c: Context) => {
    const data = await sheetService.resyncFailed();
    await logActivity(c, "CREATE", `Resync supplier sheet failures (${data.enqueued}/${data.total})`);
    return sendSuccess(c, data, 202);
};
```

- [ ] **Step 4: Implement `sheet.route.ts`**

```ts
import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import { ParamSupplierSheetSchema } from "./sheet.schema.js";
import { resyncOneHandler, resyncFailedHandler } from "./sheet.controller.js";
import type { RequestUser } from "../../../../types/index.js";

const sheetRoute = new Hono<{ Variables: { user: RequestUser } }>();

sheetRoute.post(
    "/resync-failed",
    requirePerm("supplier:update"),
    resyncFailedHandler,
);

sheetRoute.post(
    "/resync/:slug",
    requirePerm("supplier:update"),
    validate("param", ParamSupplierSheetSchema),
    resyncOneHandler,
);

export default sheetRoute;
```

- [ ] **Step 5: Mount di `supplier.route.ts`**

Tambah import (setelah `import importRoute from "./import/import.route.js";`):

```ts
import sheetRoute from "./sheet/sheet.route.js";
```

Tambah mount (setelah `supplierRoute.route("/import", importRoute);`, sebelum handler `/:slug`):

```ts
supplierRoute.route("/sheet", sheetRoute);
```

- [ ] **Step 6: Run test — verify PASS**

```bash
bun test src/test/suppliers/sheet/sheet.route.test.ts
rtk tsc --noEmit
```

Expected: semua PASS, tsc bersih.

- [ ] **Step 7: Commit**

```bash
rtk git add src/modules/application/suppliers/sheet/ src/modules/application/suppliers/supplier.route.ts src/test/suppliers/sheet/sheet.route.test.ts
rtk git commit -m "feat(suppliers-sheet-sync): add resync endpoints with supplier:update gate"
```

---

### Task 6: Worker + registrasi

**Files:**
- Create: `src/modules/application/suppliers/sheet/sheet.worker.ts`
- Modify: `src/worker.ts` (registrasi)
- Test: `src/test/suppliers/sheet/sheet.worker.test.ts`

**Interfaces:**
- Consumes: `handle`, `recordFailure`, `resolveFailures` (Task 3); `SupplierSheetSyncJobSchema` (Task 2); `QUEUES.SUPPLIER_SHEET_SYNC` (Task 1).
- Produces: `createSupplierSheetSyncWorker(): Worker`, `handleWorkerFailed(job, err): Promise<void>`, `handleWorkerCompleted(job): Promise<void>`.

- [ ] **Step 1: Tulis failing test worker hooks**

`src/test/suppliers/sheet/sheet.worker.test.ts`:

```ts
import { describe, test, expect, beforeEach, afterAll } from "bun:test";
import type { Job } from "bullmq";
import prisma from "../../../config/prisma.js";
import {
    handleWorkerFailed,
    handleWorkerCompleted,
} from "../../../modules/application/suppliers/sheet/sheet.worker.js";
import type { SupplierSheetSyncJobDTO } from "../../../modules/application/suppliers/sheet/sheet.schema.js";

function fakeJob(over: Partial<{ attemptsMade: number; attempts: number }> = {}): Job<SupplierSheetSyncJobDTO> {
    return {
        data:         { action: "upsert", supplierId: 424242, slug: "wrk-test-supplier" },
        attemptsMade: over.attemptsMade ?? 3,
        opts:         { attempts: over.attempts ?? 3 },
    } as Job<SupplierSheetSyncJobDTO>;
}

async function cleanup() {
    await prisma.supplierSheetSyncFailure.deleteMany({ where: { supplier_id: 424242 } });
}

beforeEach(cleanup);
afterAll(cleanup);

describe("handleWorkerFailed", () => {
    test("job undefined → no-op", async () => {
        await handleWorkerFailed(undefined, new Error("x"));
        expect(await prisma.supplierSheetSyncFailure.count({ where: { supplier_id: 424242 } })).toBe(0);
    });

    test("attempt belum exhausted → tidak record", async () => {
        await handleWorkerFailed(fakeJob({ attemptsMade: 1 }), new Error("transient"));
        expect(await prisma.supplierSheetSyncFailure.count({ where: { supplier_id: 424242 } })).toBe(0);
    });

    test("attempt exhausted → record failure", async () => {
        await handleWorkerFailed(fakeJob(), new Error("terminal error"));
        const rec = await prisma.supplierSheetSyncFailure.findFirst({ where: { supplier_id: 424242 } });
        expect(rec).not.toBeNull();
        expect(rec!.action).toBe("upsert");
        expect(rec!.error_message).toBe("terminal error");
        expect(rec!.attempt_count).toBe(3);
        expect(rec!.resolved_at).toBeNull();
    });

    test("error message truncate 4000", async () => {
        await handleWorkerFailed(fakeJob(), new Error("x".repeat(5000)));
        const rec = await prisma.supplierSheetSyncFailure.findFirst({ where: { supplier_id: 424242 } });
        expect(rec!.error_message.length).toBe(4000);
    });
});

describe("handleWorkerCompleted", () => {
    test("resolve semua unresolved supplier target saja", async () => {
        await prisma.supplierSheetSyncFailure.createMany({
            data: [
                { supplier_id: 424242, action: "upsert", error_message: "a", attempt_count: 3, last_attempted_at: new Date() },
                { supplier_id: 424242, action: "delete", error_message: "b", attempt_count: 3, last_attempted_at: new Date() },
                { supplier_id: 555555, action: "upsert", error_message: "c", attempt_count: 3, last_attempted_at: new Date() },
            ],
        });
        await handleWorkerCompleted(fakeJob());
        expect(await prisma.supplierSheetSyncFailure.count({ where: { supplier_id: 424242, resolved_at: null } })).toBe(0);
        expect(await prisma.supplierSheetSyncFailure.count({ where: { supplier_id: 555555, resolved_at: null } })).toBe(1);
        await prisma.supplierSheetSyncFailure.deleteMany({ where: { supplier_id: 555555 } });
    });
});
```

- [ ] **Step 2: Run test — verify FAIL**

```bash
bun test src/test/suppliers/sheet/sheet.worker.test.ts
```

Expected: FAIL — `Cannot find module .../sheet.worker.js`.

- [ ] **Step 3: Implement `sheet.worker.ts`**

```ts
import { Worker } from "bullmq";
import type { Job } from "bullmq";
import { bullConnection, QUEUES } from "../../../../config/queue.js";
import { logger } from "../../../../lib/logger.js";
import { handle, recordFailure, resolveFailures } from "./sheet.service.js";
import { SupplierSheetSyncJobSchema } from "./sheet.schema.js";
import type { SupplierSheetSyncJobDTO } from "./sheet.schema.js";

export async function handleWorkerFailed(
    job: Job<SupplierSheetSyncJobDTO> | undefined,
    err: Error,
): Promise<void> {
    if (!job) return;
    const maxAttempts = job.opts.attempts ?? 3;
    if (job.attemptsMade < maxAttempts) return;
    await recordFailure(job.data, err.message ?? "Unknown error", job.attemptsMade);
}

export async function handleWorkerCompleted(job: Job<SupplierSheetSyncJobDTO>): Promise<void> {
    await resolveFailures(job.data.supplierId);
}

export function createSupplierSheetSyncWorker(): Worker {
    const worker = new Worker<SupplierSheetSyncJobDTO>(
        QUEUES.SUPPLIER_SHEET_SYNC,
        async (job: Job<SupplierSheetSyncJobDTO>) => {
            const payload = SupplierSheetSyncJobSchema.parse(job.data);
            await handle(payload);
        },
        { connection: bullConnection, concurrency: 1 },
    );

    // recordFailure/resolveFailures punya try/catch internal — void aman
    worker.on("failed", (job, err) => {
        void handleWorkerFailed(job, err);
    });
    worker.on("completed", (job) => {
        void handleWorkerCompleted(job);
    });

    return worker;
}
```

- [ ] **Step 4: Registrasi di `src/worker.ts`**

Tambah import (setelah `createSupplierFragranceImportWorker`):

```ts
import { createSupplierSheetSyncWorker } from './modules/application/suppliers/sheet/sheet.worker.js';
```

Tambah blok registrasi (setelah blok `supplierFragranceImportWorker`, sebelum `bootstrapActivityLogCleanup`):

```ts
const supplierSheetSyncWorker = createSupplierSheetSyncWorker();
supplierSheetSyncWorker.on('error', (err) =>
  logger.error(`Worker error on queue '${QUEUES.SUPPLIER_SHEET_SYNC}'`, { error: err.message }),
);
workers.push(supplierSheetSyncWorker);
logger.info(`Registered worker for queue: ${QUEUES.SUPPLIER_SHEET_SYNC}`);
```

- [ ] **Step 5: Run test — verify PASS**

```bash
bun test src/test/suppliers/sheet/sheet.worker.test.ts
rtk tsc --noEmit
```

Expected: semua PASS, tsc bersih.

- [ ] **Step 6: Commit**

```bash
rtk git add src/modules/application/suppliers/sheet/sheet.worker.ts src/worker.ts src/test/suppliers/sheet/sheet.worker.test.ts
rtk git commit -m "feat(suppliers-sheet-sync): add BullMQ worker with failure record and auto-resolve hooks"
```

---

### Task 7: Hooks di supplier.service.ts

**Files:**
- Modify: `src/modules/application/suppliers/supplier.service.ts`
- Test: `src/test/suppliers/sheet/supplier.service.sheet-hook.test.ts`

**Interfaces:**
- Consumes: `enqueueSupplierSheetSync` (Task 2); fungsi existing `create/update/softDelete/restore/cleanTrash`.
- Produces: emisi job post-commit dari 4 mutasi; `cleanTrash` TIDAK emit; `fragrance.service.ts` TIDAK disentuh.

- [ ] **Step 1: Tulis failing test hook**

`src/test/suppliers/sheet/supplier.service.sheet-hook.test.ts`:

```ts
import { describe, test, expect, beforeEach, afterAll, spyOn } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as supplierService from "../../../modules/application/suppliers/supplier.service.js";
import * as sheetQueue from "../../../modules/application/suppliers/sheet/sheet.queue.js";

const enqueueSpy = spyOn(sheetQueue, "enqueueSupplierSheetSync");

async function cleanup() {
    await prisma.supplier.deleteMany({ where: { code: { startsWith: "SHK-" } } });
    await prisma.supplierSheetSyncFailure.deleteMany();
}

beforeEach(async () => {
    await cleanup();
    enqueueSpy.mockClear();
    enqueueSpy.mockImplementation(async () => {});
});

afterAll(async () => {
    await cleanup();
    enqueueSpy.mockRestore();
});

const BODY = { code: "SHK-0001", name: "Hook Test Supplier" };

async function getRow() {
    return prisma.supplier.findFirstOrThrow({ where: { code: "SHK-0001" } });
}

describe("supplier.service sheet hooks", () => {
    test("create → emit upsert", async () => {
        const dto = await supplierService.create(BODY, "test@test.local");
        const row = await getRow();
        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "upsert", supplierId: row.id, slug: dto.slug });
    });

    test("update → emit upsert", async () => {
        const dto = await supplierService.create(BODY, "test@test.local");
        enqueueSpy.mockClear();
        await supplierService.update(dto.slug, { name: "Hook Test Supplier Renamed" }, "test@test.local");
        const row = await getRow();
        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "upsert", supplierId: row.id, slug: dto.slug });
    });

    test("softDelete → emit delete", async () => {
        const dto = await supplierService.create(BODY, "test@test.local");
        enqueueSpy.mockClear();
        await supplierService.softDelete(dto.slug, "test@test.local");
        const row = await getRow();
        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "delete", supplierId: row.id, slug: dto.slug });
    });

    test("restore → emit upsert", async () => {
        const dto = await supplierService.create(BODY, "test@test.local");
        await supplierService.softDelete(dto.slug, "test@test.local");
        enqueueSpy.mockClear();
        await supplierService.restore(dto.slug, "test@test.local");
        const row = await getRow();
        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "upsert", supplierId: row.id, slug: dto.slug });
    });

    test("cleanTrash → TIDAK emit", async () => {
        const dto = await supplierService.create(BODY, "test@test.local");
        await supplierService.softDelete(dto.slug, "test@test.local");
        enqueueSpy.mockClear();
        await supplierService.cleanTrash("test@test.local");
        expect(enqueueSpy).not.toHaveBeenCalled();
    });

    test("create gagal (duplicate code) → TIDAK emit", async () => {
        await supplierService.create(BODY, "test@test.local");
        enqueueSpy.mockClear();
        await expect(
            supplierService.create({ code: "SHK-0001", name: "Different Name X" }, "test@test.local"),
        ).rejects.toThrow();
        expect(enqueueSpy).not.toHaveBeenCalled();
    });
});
```

- [ ] **Step 2: Run test — verify FAIL**

```bash
bun test src/test/suppliers/sheet/supplier.service.sheet-hook.test.ts
```

Expected: FAIL — `expect(enqueueSpy).toHaveBeenCalledTimes(1)` → received 0 (hook belum ada).

- [ ] **Step 3: Pasang hooks di `supplier.service.ts`**

Tambah import (setelah blok import `./import/import.schema.js`):

```ts
import { enqueueSupplierSheetSync } from "./sheet/sheet.queue.js";
```

Di `create` — setelah `const row = await prisma.supplier.create({...})`, sebelum `return mapResponse(row);`:

```ts
        void enqueueSupplierSheetSync({ action: "upsert", supplierId: row.id, slug: row.slug });
```

Di `update` — setelah `const row = await prisma.supplier.update({...})`, sebelum `return mapResponse(row);`:

```ts
        void enqueueSupplierSheetSync({ action: "upsert", supplierId: row.id, slug: row.slug });
```

Di `softDelete` — setelah guard `if (result.count === 0) throw ...`, sebelum `return { deleted: true };`:

```ts
    void enqueueSupplierSheetSync({ action: "delete", supplierId: existing.id, slug });
```

Di `restore` — setelah guard `if (result.count === 0) throw ...`, sebelum `return { restored: true };`:

```ts
    void enqueueSupplierSheetSync({ action: "upsert", supplierId: existing.id, slug });
```

`cleanTrash` TIDAK diubah. `fragrance.service.ts` TIDAK diubah. Import bulk upsert (`import/bulk/bulk.upsert.ts`) TIDAK diubah.

- [ ] **Step 4: Run test — verify PASS + regression**

```bash
bun test src/test/suppliers/
rtk tsc --noEmit
```

Expected: hook test PASS + seluruh suite suppliers existing (supplier/fragrance/import) tetap hijau, tsc bersih.

- [ ] **Step 5: Commit**

```bash
rtk git add src/modules/application/suppliers/supplier.service.ts src/test/suppliers/sheet/supplier.service.sheet-hook.test.ts
rtk git commit -m "feat(suppliers-sheet-sync): emit sync jobs from create/update/softDelete/restore"
```

---

### Task 8: Dokumentasi module + verifikasi final

**Files:**
- Create: `docs/application/suppliers/sheet/README.md`
- Modify: `docs/application/suppliers/README.md` (daftar sub-module + out-of-scope)

**Interfaces:**
- Consumes: seluruh hasil Task 1–7.
- Produces: dokumentasi kontrak sub-module sheet; suite penuh hijau.

- [ ] **Step 1: Tulis `docs/application/suppliers/sheet/README.md`**

```markdown
# Sub-module: Suppliers / Sheet Sync

## 0. Meta

| | |
|---|---|
| **Base path** | `/api/app/suppliers/sheet` |
| **Source** | `src/modules/application/suppliers/sheet/` |
| **Tests** | `src/test/suppliers/sheet/` |
| **Prisma model** | `SupplierSheetSyncFailure` (audit kegagalan terminal, tanpa FK) |
| **Worker** | `src/worker.ts` → `createSupplierSheetSyncWorker()` |
| **Spec** | `docs/superpowers/specs/2026-07-02-suppliers-sheet-sync-design.md` |
| **Parent module** | [`../README.md`](../README.md) |

Sync **DB → Google Sheet** (outbound only) untuk supplier **non-fragrance**. Mutasi inti
(`create`/`update`/`softDelete`/`restore`) memicu job BullMQ post-commit; worker menulis
row sheet di luar request HTTP. Off-by-default (`SUPPLIER_SHEET_SYNC_ENABLED=false` →
enqueue no-op, endpoint resync 503).

## 1. Layout sheet (SSOT = `SUPPLIER_IMPORT_HEADERS`)

```
A    | B    | C    | D       | E     | F        | G      | H
SLUG | CODE | NAME | COUNTRY | PHONE | CURRENCY | SOURCE | ADDRESS
```

Header row 1 harus persis (case+space exact) — drift → worker hard-error → failure record.
Tanpa kolom UID (beda dari FG/RM sheet).

## 2. Row lookup chain

`SLUG (A)` → `CODE (B)` → `PHONE (E)` → tidak ketemu = **append** row baru.
Cell kosong di-skip; match ganda → row pertama. Match via fallback → full row A–H ditulis
ulang **termasuk SLUG** (self-healing — kolom SLUG terisi bertahap pasca bootstrap import).
Delete pakai chain sama (worker load supplier dari DB; hilang → slug payload saja → no-op).

## 3. Trigger

| Mutasi | Emit |
|---|---|
| `create` / `update` / `restore` | `{upsert, supplierId, slug}` |
| `softDelete` | `{delete, supplierId, slug}` |
| `cleanTrash` | — (row sudah dihapus saat softDelete) |
| import worker (bulk) | — (drift → resync) |

Queue `supplier-sheet-sync`: attempts 3, backoff exp 5s, `jobId = "${action}-${slug}"`
(dedupe). Enqueue tidak pernah reject (try/catch internal + logger).

## 4. Routing

| Method | Path | Perm | Status | Error |
|---|---|---|---|---|
| POST | `/suppliers/sheet/resync/:slug` | `supplier:update` | 202 | 400/401/403/404/503 |
| POST | `/suppliers/sheet/resync-failed` | `supplier:update` | 202 | 401/403/503 |

`resync/:slug`: trash → enqueue delete, aktif → upsert; fragrance/missing → 404.
`resync-failed`: unresolved cap 1000; orphan (supplier hilang/fragrance) → auto-resolve.

## 5. Env

```
SUPPLIER_SHEET_SYNC_ENABLED=false
GOOGLE_SUPPLIER_SHEET_ID=
GOOGLE_SUPPLIER_TAB_NAME=SUPPLIERS
```

Reuse `GOOGLE_SERVICE_ACCOUNT_EMAIL` + `GOOGLE_PRIVATE_KEY`. Share spreadsheet ke SA
(Editor) sebelum aktivasi.

## 6. Out of scope

Sheet → DB (pakai [`../import/`](../import/README.md)) · fragrance sync (fase 2) ·
resync-all bulk backfill · `GET /sheet/failures` dashboard · FE.
```

- [ ] **Step 2: Update parent `docs/application/suppliers/README.md`**

Di tabel **Sub-modules** (§1), tambah row:

```markdown
| Sheet Sync (DB → Google Sheet) | `/suppliers/sheet` | [`sheet/README.md`](./sheet/README.md) |
```

Di **Di luar scope** (§1), tidak ada perubahan (export CSV row tetap). Di tabel Meta (§0), tidak ada perubahan.

- [ ] **Step 3: Verifikasi final penuh**

```bash
rtk tsc --noEmit
bun test src/test/suppliers/
bun test
```

Expected: tsc bersih; suite suppliers hijau; suite penuh hijau (termasuk FG/RM/inventory lama).

- [ ] **Step 4: Commit**

```bash
rtk git add docs/application/suppliers/
rtk git commit -m "docs(suppliers-sheet-sync): add sheet sync sub-module documentation"
```

---

## Self-Review Checklist (sudah dijalankan saat menulis plan)

- **Spec coverage:** §1 keputusan → Task 1–7; §3 lookup chain → Task 2+3; §4 DB → Task 1; §6 schema → Task 2; §7 service/queue/worker → Task 2–4+6; §8 routes → Task 5; §10 testing → semua task TDD; §12 SOP → Global Constraints. Dokumentasi → Task 8.
- **Placeholder scan:** tidak ada TBD/TODO; semua step berisi kode/command lengkap.
- **Type consistency:** `SupplierSheetSyncJobDTO {action, supplierId, slug}` konsisten di queue/service/worker/hooks/test; `findSupplierRow(rows, keys) → number | null` (1-based) konsisten dengan `deleteRow(rowIndex 1-based)` dan `rowDataRange(n)`.
