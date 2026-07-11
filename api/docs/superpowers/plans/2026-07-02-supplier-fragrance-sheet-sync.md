# Supplier Fragrance Sheet Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sync outbound DB → Google Sheet untuk supplier fragrance (`is_fragrance = true`) — mirror fase 1 non-fragrance dengan polarity flip, queue/worker/env terpisah, failure table shared ber-flag.

**Architecture:** Sub-module `src/modules/application/suppliers/fragrance/sheet/` (pendekatan A — mirror pola fragrance CRUD/import): schema re-export, service duplikat dengan polarity `is_fragrance === true`, reuse penuh `../../sheet/sheet.utils.js`. Kolom baru `is_fragrance` di `SupplierSheetSyncFailure` memisahkan `resyncFailed` kedua sisi.

**Tech Stack:** Hono + Prisma v6 (PostgreSQL) + Bun + BullMQ/Redis + `lib/google-sheets.ts` (reuse).

**Spec:** `docs/superpowers/specs/2026-07-02-supplier-fragrance-sheet-sync-design.md`
**Base (fase 1, implemented):** `src/modules/application/suppliers/sheet/` + `docs/superpowers/plans/2026-07-02-suppliers-sheet-sync.md`

## Global Constraints

- **R002/R004/R005/R006/R007/D1** — sama persis fase 1 (logActivity di POST, `sendSuccess`, schema ber-DTO via re-export tanpa derived variant, route default export, worker mutations try/catch log-only, prisma hanya di service).
- **Polarity:** semua guard fragrance = `is_fragrance === true`; guard `!supplier.is_fragrance` → reject. Satu karakter `!` beda dari non-fragrance — cross-contamination test wajib.
- **Kode non-fragrance existing:** HANYA 1 baris berubah (`resyncFailed` where + `is_fragrance: false`). `handle`/`recordFailure`/`resolveFailures`/`resyncOne` non-fragrance TIDAK disentuh.
- **Reuse:** `sheet.utils.ts` non-fragrance dipakai langsung — TIDAK ada file utils fragrance, TIDAK ada duplikasi mapper/ranges/headers.
- **Scope emit:** `fragrance.service.ts` create/update/restore → upsert, softDelete → delete; `cleanTrash` + fragrance import worker TIDAK emit.
- **Off-by-default:** `SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED=false` → enqueue no-op, endpoint resync 503.
- **Permission:** `requirePerm("supplier:fragrance:update")` di kedua endpoint (key sudah ada di `lib/permissions.ts`).
- **Test:** `bun test` + `spyOn` dari `bun:test`; prefix code test unik (`FSH-`/`FSR-`/`FSHK-`); regression suite non-fragrance tetap hijau.
- Setiap commit: `rtk tsc --noEmit` bersih dulu.

---

### Task 1: Migration is_fragrance + env + queue + filter non-fragrance

**Files:**
- Modify: `prisma/schema.prisma` (model `SupplierSheetSyncFailure`)
- Modify: `src/config/env.ts` (setelah blok `// Supplier sheet sync`)
- Modify: `src/config/queue.ts` (object `QUEUES`)
- Modify: `.env.example`
- Modify: `src/modules/application/suppliers/sheet/sheet.service.ts` (1 baris `resyncFailed`)
- Test: `src/test/suppliers/sheet/sheet.service.resync.test.ts` (tambah 1 test cross-contamination)

**Interfaces:**
- Produces: kolom `SupplierSheetSyncFailure.is_fragrance Boolean @default(false)` + index `[is_fragrance, resolved_at]`; `env.SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED` / `GOOGLE_SUPPLIER_FRAGRANCE_SHEET_ID` / `GOOGLE_SUPPLIER_FRAGRANCE_TAB_NAME`; `QUEUES.SUPPLIER_FRAGRANCE_SHEET_SYNC`; non-frag `resyncFailed` hanya proses `is_fragrance: false`.

- [ ] **Step 1: Update model Prisma**

Di `prisma/schema.prisma`, model `SupplierSheetSyncFailure` — tambah field setelah `supplier_id` dan index baru:

```prisma
model SupplierSheetSyncFailure {
  id                Int       @id @default(autoincrement())
  supplier_id       Int
  is_fragrance      Boolean   @default(false)
  action            String    @db.VarChar(16)
  error_message     String    @db.VarChar(4000)
  attempt_count     Int
  last_attempted_at DateTime
  resolved_at       DateTime?
  created_at        DateTime  @default(now())

  @@index([supplier_id])
  @@index([resolved_at])
  @@index([supplier_id, resolved_at])
  @@index([is_fragrance, resolved_at])
  @@map("supplier_sheet_sync_failures")
}
```

- [ ] **Step 2: Migration + generate**

```bash
bunx prisma migrate dev --name supplier_sheet_sync_failure_is_fragrance
bunx prisma generate
NODE_ENV=test bunx prisma migrate deploy
```

Expected: migration `ALTER TABLE ... ADD COLUMN "is_fragrance" BOOLEAN NOT NULL DEFAULT false` + `CREATE INDEX`, test DB ter-deploy.

- [ ] **Step 3: Env vars + queue name**

Di `src/config/env.ts`, setelah blok `// Supplier sheet sync` (3 baris):

```ts
    // Supplier fragrance sheet sync
    SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED: bool({ default: false }),
    GOOGLE_SUPPLIER_FRAGRANCE_SHEET_ID: str({ default: "" }),
    GOOGLE_SUPPLIER_FRAGRANCE_TAB_NAME: str({ default: "FRAGRANCE" }),
```

Di `.env.example`:

```
SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED=false
GOOGLE_SUPPLIER_FRAGRANCE_SHEET_ID=
GOOGLE_SUPPLIER_FRAGRANCE_TAB_NAME=FRAGRANCE
```

Di `src/config/queue.ts`, object `QUEUES` (setelah `SUPPLIER_SHEET_SYNC`):

```ts
  SUPPLIER_FRAGRANCE_SHEET_SYNC: `${prefix}supplier-fragrance-sheet-sync`,
```

- [ ] **Step 4: Tulis failing test cross-contamination (non-frag side)**

Di `src/test/suppliers/sheet/sheet.service.resync.test.ts`, dalam `describe("resyncFailed")`, tambah:

```ts
    test("failure ber-flag is_fragrance:true TIDAK disentuh (tidak enqueue, tidak resolve)", async () => {
        await prisma.supplierSheetSyncFailure.create({
            data: {
                supplier_id: 888888, is_fragrance: true, action: "upsert",
                error_message: "frag err", attempt_count: 3, last_attempted_at: new Date(),
            },
        });
        const result = await resyncFailed();
        expect(result).toEqual({ enqueued: 0, total: 0 });
        expect(enqueueSpy).not.toHaveBeenCalled();
        const untouched = await prisma.supplierSheetSyncFailure.count({
            where: { supplier_id: 888888, resolved_at: null },
        });
        expect(untouched).toBe(1);
    });
```

- [ ] **Step 5: Run test — verify FAIL**

```bash
NODE_ENV=test bun test --serial src/test/suppliers/sheet/sheet.service.resync.test.ts
```

Expected: FAIL — `total` = 1 (row fragrance masih ke-scan) atau `untouched` = 0 (ke-resolve sebagai orphan).

- [ ] **Step 6: Filter 1 baris di non-frag `resyncFailed`**

Di `src/modules/application/suppliers/sheet/sheet.service.ts`, fungsi `resyncFailed()`:

```ts
    const failures = await prisma.supplierSheetSyncFailure.findMany({
        where:  { resolved_at: null, is_fragrance: false },
        take:   1000,
        select: { supplier_id: true },
    });
```

Orphan guard existing (`!s || s.is_fragrance`) dibiarkan — defensif. Tidak ada perubahan lain.

- [ ] **Step 7: Run test — verify PASS + regression**

```bash
NODE_ENV=test bun test --serial src/test/suppliers/sheet/
rtk tsc --noEmit
bunx prisma validate
```

Expected: semua PASS (termasuk test lama "failure milik fragrance → auto-resolve" — masih lewat via orphan guard karena row itu ber-flag `is_fragrance: false` default), tsc + prisma bersih.

- [ ] **Step 8: Commit**

```bash
rtk git add prisma/ src/config/env.ts src/config/queue.ts .env.example src/modules/application/suppliers/sheet/sheet.service.ts src/test/suppliers/sheet/sheet.service.resync.test.ts
rtk git commit -m "feat(supplier-fragrance-sheet-sync): add is_fragrance failure flag, env vars, queue name"
```

---

### Task 2: Schema re-export + queue fragrance

**Files:**
- Create: `src/modules/application/suppliers/fragrance/sheet/sheet.schema.ts`
- Create: `src/modules/application/suppliers/fragrance/sheet/sheet.queue.ts`

**Interfaces:**
- Consumes: `SupplierSheetSyncJobSchema`/`ParamSupplierSheetSchema` + DTO/response types dari `../../sheet/sheet.schema.js`; `QUEUES.SUPPLIER_FRAGRANCE_SHEET_SYNC` + `env.SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED` (Task 1).
- Produces:
  - Re-export rename: `SupplierFragranceSheetSyncJobSchema` + `SupplierFragranceSheetSyncJobDTO`, `ParamSupplierFragranceSheetSchema` + `ParamSupplierFragranceSheetDTO`, `ResponseEnqueueSupplierFragranceSheetSyncDTO`, `ResponseResyncFailedSupplierFragranceSheetDTO`
  - `enqueueSupplierFragranceSheetSync(payload: SupplierFragranceSheetSyncJobDTO): Promise<void>` (tidak pernah reject)
  - `getQueue(): Queue<SupplierFragranceSheetSyncJobDTO>`

- [ ] **Step 1: Implement `sheet.schema.ts`**

```ts
// Re-exports supplier sheet schema — review setiap kali ../../sheet/sheet.schema.ts berubah.
// Pisah jika fragrance memerlukan payload berbeda di masa depan.
export {
    SupplierSheetSyncJobSchema        as SupplierFragranceSheetSyncJobSchema,
    type SupplierSheetSyncJobDTO      as SupplierFragranceSheetSyncJobDTO,
    ParamSupplierSheetSchema          as ParamSupplierFragranceSheetSchema,
    type ParamSupplierSheetDTO        as ParamSupplierFragranceSheetDTO,
    type ResponseEnqueueSupplierSheetSyncDTO  as ResponseEnqueueSupplierFragranceSheetSyncDTO,
    type ResponseResyncFailedSupplierSheetDTO as ResponseResyncFailedSupplierFragranceSheetDTO,
} from "../../sheet/sheet.schema.js";
```

- [ ] **Step 2: Implement `sheet.queue.ts`**

```ts
import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../config/queue.js";
import { env } from "../../../../../config/env.js";
import { logger } from "../../../../../lib/logger.js";
import type { SupplierFragranceSheetSyncJobDTO } from "./sheet.schema.js";

let _queue: Queue<SupplierFragranceSheetSyncJobDTO> | undefined;

export function getQueue(): Queue<SupplierFragranceSheetSyncJobDTO> {
    if (!_queue)
        _queue = new Queue<SupplierFragranceSheetSyncJobDTO>(QUEUES.SUPPLIER_FRAGRANCE_SHEET_SYNC, { connection: bullConnection });
    return _queue;
}

// Tidak pernah reject — hook di fragrance.service pakai `void enqueue(...)`;
// Redis down tidak boleh menggagalkan CRUD fragrance supplier.
export async function enqueueSupplierFragranceSheetSync(payload: SupplierFragranceSheetSyncJobDTO): Promise<void> {
    if (!env.SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED) return;
    try {
        await getQueue().add("sync", payload, {
            jobId:            `${payload.action}-${payload.slug}`,
            attempts:         3,
            backoff:          { type: "exponential", delay: 5000 },
            removeOnComplete: true,
            removeOnFail:     true,
        });
    } catch (err) {
        logger.error("Supplier fragrance sheet: enqueue failed", {
            error:   err instanceof Error ? err.message : String(err),
            payload,
        });
    }
}
```

- [ ] **Step 3: Verify + commit**

```bash
rtk tsc --noEmit
```

Expected: bersih.

```bash
rtk git add src/modules/application/suppliers/fragrance/sheet/
rtk git commit -m "feat(supplier-fragrance-sheet-sync): add schema re-export and queue"
```

---

### Task 3: Service fragrance — handle() + failure helpers (polarity TRUE)

**Files:**
- Create: `src/modules/application/suppliers/fragrance/sheet/sheet.service.ts`
- Test: `src/test/suppliers/fragrance/sheet/sheet.service.handle.test.ts`

**Interfaces:**
- Consumes: utils dari `../../sheet/sheet.utils.js` (`EXPECTED_HEADERS`, `HEADER_RANGE`, `DATA_RANGE`, `APPEND_ANCHOR`, `rowDataRange`, `supplierToRow`, `findSupplierRow`, `SupplierSheetKeys`); Task 2 exports.
- Produces:
  - `handle(payload: SupplierFragranceSheetSyncJobDTO): Promise<void>`
  - `recordFailure(payload, errMessage: string, attemptCount: number): Promise<void>` — set `is_fragrance: true`
  - `resolveFailures(supplierId: number): Promise<void>`

- [ ] **Step 1: Tulis failing test handle**

`src/test/suppliers/fragrance/sheet/sheet.service.handle.test.ts`:

```ts
import { describe, test, expect, beforeEach, afterAll, spyOn } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { GoogleSheetsClient } from "../../../../lib/google-sheets.js";
import { handle } from "../../../../modules/application/suppliers/fragrance/sheet/sheet.service.js";
import { EXPECTED_HEADERS } from "../../../../modules/application/suppliers/sheet/sheet.utils.js";

const readRangeSpy   = spyOn(GoogleSheetsClient.prototype, "readRange");
const writeRangeSpy  = spyOn(GoogleSheetsClient.prototype, "writeRange");
const appendRangeSpy = spyOn(GoogleSheetsClient.prototype, "appendRange");
const deleteRowSpy   = spyOn(GoogleSheetsClient.prototype, "deleteRow");

async function cleanup() {
    await prisma.supplier.deleteMany({ where: { code: { startsWith: "FSH-" } } });
    await prisma.supplierSheetSyncFailure.deleteMany();
}

const OTHER_ROW = ["other-frag-slug", "FSH-OTHER", "Other Frag", "", "+62800000019", "IDR", "LOCAL", ""];

function mockSheet(dataRows: string[][], headers: string[] = EXPECTED_HEADERS) {
    readRangeSpy.mockImplementation(async (range: string) => {
        if (range === "A1:H1") return [headers];
        return dataRows;
    });
    writeRangeSpy.mockResolvedValue(undefined);
    appendRangeSpy.mockResolvedValue(undefined);
    deleteRowSpy.mockResolvedValue(undefined);
}

async function createFragrance(over: Record<string, unknown> = {}) {
    return prisma.supplier.create({
        data: {
            code: "FSH-0001", name: "Frag Handle Test", slug: "fsh-handle-test",
            phone: "+628122222222", is_fragrance: true, ...over,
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

describe("fragrance handle upsert", () => {
    test("no match → append full row A:H", async () => {
        const s = await createFragrance();
        mockSheet([OTHER_ROW]);
        await handle({ action: "upsert", supplierId: s.id, slug: s.slug });
        expect(appendRangeSpy).toHaveBeenCalledWith("A:H", [[
            "fsh-handle-test", "FSH-0001", "Frag Handle Test", "",
            "+628122222222", "IDR", "LOCAL", "",
        ]]);
    });

    test("match by slug → writeRange full row", async () => {
        const s = await createFragrance();
        mockSheet([OTHER_ROW, ["fsh-handle-test", "", "Old", "", "", "IDR", "LOCAL", ""]]);
        await handle({ action: "upsert", supplierId: s.id, slug: s.slug });
        expect(writeRangeSpy).toHaveBeenCalledWith("A3:H3", [[
            "fsh-handle-test", "FSH-0001", "Frag Handle Test", "",
            "+628122222222", "IDR", "LOCAL", "",
        ]]);
    });

    test("match by CODE fallback → self-heal slug", async () => {
        const s = await createFragrance();
        mockSheet([["", "FSH-0001", "Old", "", "", "IDR", "LOCAL", ""]]);
        await handle({ action: "upsert", supplierId: s.id, slug: s.slug });
        expect(writeRangeSpy).toHaveBeenCalledWith("A2:H2", [[
            "fsh-handle-test", "FSH-0001", "Frag Handle Test", "",
            "+628122222222", "IDR", "LOCAL", "",
        ]]);
    });

    test("supplier trashed → delete branch", async () => {
        const s = await createFragrance({ deleted_at: new Date() });
        mockSheet([["fsh-handle-test", "FSH-0001", "X", "", "", "IDR", "LOCAL", ""]]);
        await handle({ action: "upsert", supplierId: s.id, slug: s.slug });
        expect(deleteRowSpy).toHaveBeenCalledWith(2);
        expect(appendRangeSpy).not.toHaveBeenCalled();
    });

    test("supplier tidak ada di DB → throw", async () => {
        mockSheet([]);
        await expect(handle({ action: "upsert", supplierId: 999999, slug: "ghost" }))
            .rejects.toThrow("not found in DB");
    });

    test("POLARITY: supplier non-fragrance → throw out of fragrance scope", async () => {
        const s = await createFragrance({ is_fragrance: false });
        mockSheet([]);
        await expect(handle({ action: "upsert", supplierId: s.id, slug: s.slug }))
            .rejects.toThrow("out of fragrance sheet scope");
    });

    test("header mismatch → throw", async () => {
        const s = await createFragrance();
        mockSheet([], ["WRONG", "HEADER"]);
        await expect(handle({ action: "upsert", supplierId: s.id, slug: s.slug }))
            .rejects.toThrow("Sheet header mismatch");
    });

    test("sukses → resolve unresolved failures supplier itu", async () => {
        const s = await createFragrance();
        await prisma.supplierSheetSyncFailure.create({
            data: {
                supplier_id: s.id, is_fragrance: true, action: "upsert",
                error_message: "old", attempt_count: 3, last_attempted_at: new Date(),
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

describe("fragrance handle delete", () => {
    test("row ketemu via CODE fallback → deleteRow", async () => {
        const s = await createFragrance({ deleted_at: new Date() });
        mockSheet([OTHER_ROW, ["", "FSH-0001", "X", "", "", "IDR", "LOCAL", ""]]);
        await handle({ action: "delete", supplierId: s.id, slug: s.slug });
        expect(deleteRowSpy).toHaveBeenCalledWith(3);
    });

    test("row tidak ketemu → no-op", async () => {
        const s = await createFragrance({ deleted_at: new Date() });
        mockSheet([OTHER_ROW]);
        await handle({ action: "delete", supplierId: s.id, slug: s.slug });
        expect(deleteRowSpy).not.toHaveBeenCalled();
    });

    test("supplier hilang dari DB → lookup slug payload saja, no-op", async () => {
        mockSheet([OTHER_ROW]);
        await handle({ action: "delete", supplierId: 999999, slug: "ghost-frag-slug" });
        expect(deleteRowSpy).not.toHaveBeenCalled();
    });
});
```

- [ ] **Step 2: Run test — verify FAIL**

```bash
NODE_ENV=test bun test --serial src/test/suppliers/fragrance/sheet/sheet.service.handle.test.ts
```

Expected: FAIL — `Cannot find module .../fragrance/sheet/sheet.service.js`.

- [ ] **Step 3: Implement `sheet.service.ts` (handle + failure helpers)**

`src/modules/application/suppliers/fragrance/sheet/sheet.service.ts`:

```ts
import prisma from "../../../../../config/prisma.js";
import { env } from "../../../../../config/env.js";
import { GoogleSheetsClient } from "../../../../../lib/google-sheets.js";
import { logger } from "../../../../../lib/logger.js";
import { NotFoundError, ServiceUnavailableError } from "../../../../../lib/errors.js";
import {
    EXPECTED_HEADERS,
    HEADER_RANGE,
    DATA_RANGE,
    APPEND_ANCHOR,
    rowDataRange,
    supplierToRow,
    findSupplierRow,
} from "../../sheet/sheet.utils.js";
import { enqueueSupplierFragranceSheetSync } from "./sheet.queue.js";
import type {
    SupplierFragranceSheetSyncJobDTO,
    ResponseEnqueueSupplierFragranceSheetSyncDTO,
    ResponseResyncFailedSupplierFragranceSheetDTO,
} from "./sheet.schema.js";
import type { SupplierSheetKeys } from "../../sheet/sheet.utils.js";

function getClient(): GoogleSheetsClient {
    return new GoogleSheetsClient(
        env.GOOGLE_SUPPLIER_FRAGRANCE_SHEET_ID || "dummy-id",
        env.GOOGLE_SUPPLIER_FRAGRANCE_TAB_NAME || "FRAGRANCE",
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

export const handle = async (payload: SupplierFragranceSheetSyncJobDTO): Promise<void> => {
    const client   = getClient();
    const supplier = await prisma.supplier.findUnique({ where: { id: payload.supplierId } });

    if (payload.action === "upsert") {
        if (!supplier)
            throw new NotFoundError(`Supplier ${payload.supplierId} not found in DB`);
        // Guard polarity: !is_fragrance → reject (kebalikan non-fragrance)
        if (!supplier.is_fragrance)
            throw new NotFoundError(`Supplier ${payload.supplierId} is non-fragrance — out of fragrance sheet scope`);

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
    payload: SupplierFragranceSheetSyncJobDTO,
    errMessage: string,
    attemptCount: number,
): Promise<void> => {
    try {
        await prisma.supplierSheetSyncFailure.create({
            data: {
                supplier_id:       payload.supplierId,
                is_fragrance:      true,
                action:            payload.action,
                error_message:     errMessage.slice(0, 4000),
                attempt_count:     attemptCount,
                last_attempted_at: new Date(),
            },
        });
    } catch (err) {
        logger.error("Supplier fragrance sheet: failed to record failure", {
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
        logger.error("Supplier fragrance sheet: failed to resolve failures", {
            error: err instanceof Error ? err.message : String(err),
        });
    }
};
```

> `enqueueSupplierFragranceSheetSync` + 2 response types dipakai Task 4 — kalau linter komplain unused, tunda 3 import itu ke Task 4.

- [ ] **Step 4: Run test — verify PASS**

```bash
NODE_ENV=test bun test --serial src/test/suppliers/fragrance/sheet/sheet.service.handle.test.ts
rtk tsc --noEmit
```

Expected: semua PASS, tsc bersih.

- [ ] **Step 5: Commit**

```bash
rtk git add src/modules/application/suppliers/fragrance/sheet/sheet.service.ts src/test/suppliers/fragrance/sheet/
rtk git commit -m "feat(supplier-fragrance-sheet-sync): add worker handle with fragrance polarity guard"
```

---

### Task 4: Service fragrance — resyncOne + resyncFailed

**Files:**
- Modify: `src/modules/application/suppliers/fragrance/sheet/sheet.service.ts` (append 2 fungsi)
- Test: `src/test/suppliers/fragrance/sheet/sheet.service.resync.test.ts`

**Interfaces:**
- Consumes: `enqueueSupplierFragranceSheetSync` (Task 2).
- Produces:
  - `resyncOne(slug: string): Promise<ResponseEnqueueSupplierFragranceSheetSyncDTO>`
  - `resyncFailed(): Promise<ResponseResyncFailedSupplierFragranceSheetDTO>`

- [ ] **Step 1: Tulis failing test**

`src/test/suppliers/fragrance/sheet/sheet.service.resync.test.ts`:

```ts
import { describe, test, expect, beforeEach, afterEach, afterAll, spyOn } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { env } from "../../../../config/env.js";
import { resyncOne, resyncFailed } from "../../../../modules/application/suppliers/fragrance/sheet/sheet.service.js";
import * as fragSheetQueue from "../../../../modules/application/suppliers/fragrance/sheet/sheet.queue.js";

const enqueueSpy = spyOn(fragSheetQueue, "enqueueSupplierFragranceSheetSync");

async function cleanup() {
    await prisma.supplier.deleteMany({ where: { code: { startsWith: "FSR-" } } });
    await prisma.supplierSheetSyncFailure.deleteMany();
}

async function createFragrance(over: Record<string, unknown> = {}) {
    return prisma.supplier.create({
        data: { code: "FSR-0001", name: "Frag Resync Test", slug: "fsr-resync-test", is_fragrance: true, ...over },
    });
}

async function addFailure(supplierId: number, isFragrance: boolean) {
    await prisma.supplierSheetSyncFailure.create({
        data: {
            supplier_id: supplierId, is_fragrance: isFragrance, action: "upsert",
            error_message: "err", attempt_count: 3, last_attempted_at: new Date(),
        },
    });
}

beforeEach(async () => {
    await cleanup();
    enqueueSpy.mockClear();
    enqueueSpy.mockImplementation(async () => {});
    (env as { SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED: boolean }).SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED = true;
});

afterEach(() => {
    (env as { SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED: boolean }).SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED = false;
});

afterAll(async () => {
    await cleanup();
    enqueueSpy.mockRestore();
});

describe("fragrance resyncOne", () => {
    test("503 saat sync disabled", async () => {
        (env as { SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED: boolean }).SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED = false;
        await expect(resyncOne("any-slug")).rejects.toMatchObject({ statusCode: 503 });
    });

    test("404 slug tidak ada", async () => {
        await expect(resyncOne("ghost-slug")).rejects.toMatchObject({ statusCode: 404 });
    });

    test("POLARITY: 404 supplier non-fragrance", async () => {
        const s = await createFragrance({ is_fragrance: false });
        await expect(resyncOne(s.slug)).rejects.toMatchObject({ statusCode: 404 });
        expect(enqueueSpy).not.toHaveBeenCalled();
    });

    test("aktif → enqueue upsert", async () => {
        const s = await createFragrance();
        const result = await resyncOne(s.slug);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "upsert", supplierId: s.id, slug: s.slug });
        expect(result).toEqual({ slug: s.slug, jobId: `upsert-${s.slug}`, state: "queued" });
    });

    test("trash → enqueue delete", async () => {
        const s = await createFragrance({ deleted_at: new Date() });
        const result = await resyncOne(s.slug);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "delete", supplierId: s.id, slug: s.slug });
        expect(result.jobId).toBe(`delete-${s.slug}`);
    });
});

describe("fragrance resyncFailed", () => {
    test("503 saat sync disabled", async () => {
        (env as { SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED: boolean }).SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED = false;
        await expect(resyncFailed()).rejects.toMatchObject({ statusCode: 503 });
    });

    test("tanpa failure → {0, 0}", async () => {
        const result = await resyncFailed();
        expect(result).toEqual({ enqueued: 0, total: 0 });
    });

    test("failure fragrance + supplier aktif → re-enqueue upsert", async () => {
        const s = await createFragrance();
        await addFailure(s.id, true);
        const result = await resyncFailed();
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "upsert", supplierId: s.id, slug: s.slug });
        expect(result).toEqual({ enqueued: 1, total: 1 });
    });

    test("failure fragrance + supplier trash → re-enqueue delete", async () => {
        const s = await createFragrance({ deleted_at: new Date() });
        await addFailure(s.id, true);
        await resyncFailed();
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "delete", supplierId: s.id, slug: s.slug });
    });

    test("CROSS-CONTAMINATION: failure is_fragrance:false TIDAK disentuh", async () => {
        await addFailure(777777, false);
        const result = await resyncFailed();
        expect(result).toEqual({ enqueued: 0, total: 0 });
        expect(enqueueSpy).not.toHaveBeenCalled();
        const untouched = await prisma.supplierSheetSyncFailure.count({
            where: { supplier_id: 777777, resolved_at: null },
        });
        expect(untouched).toBe(1);
    });

    test("orphan (supplier hilang) → auto-resolve, tidak enqueue", async () => {
        await addFailure(999999, true);
        const result = await resyncFailed();
        expect(result).toEqual({ enqueued: 0, total: 1 });
        expect(enqueueSpy).not.toHaveBeenCalled();
        const unresolved = await prisma.supplierSheetSyncFailure.count({
            where: { supplier_id: 999999, resolved_at: null },
        });
        expect(unresolved).toBe(0);
    });

    test("POLARITY: failure ber-flag fragrance tapi supplier non-fragrance → auto-resolve orphan", async () => {
        const s = await createFragrance({ is_fragrance: false });
        await addFailure(s.id, true);
        const result = await resyncFailed();
        expect(result).toEqual({ enqueued: 0, total: 1 });
        expect(enqueueSpy).not.toHaveBeenCalled();
    });

    test("dua failure supplier sama → enqueue sekali", async () => {
        const s = await createFragrance();
        await addFailure(s.id, true);
        await addFailure(s.id, true);
        const result = await resyncFailed();
        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        expect(result).toEqual({ enqueued: 1, total: 2 });
    });
});
```

- [ ] **Step 2: Run test — verify FAIL**

```bash
NODE_ENV=test bun test --serial src/test/suppliers/fragrance/sheet/sheet.service.resync.test.ts
```

Expected: FAIL — `resyncOne is not a function`.

- [ ] **Step 3: Append 2 fungsi ke fragrance `sheet.service.ts`**

```ts
export const resyncOne = async (slug: string): Promise<ResponseEnqueueSupplierFragranceSheetSyncDTO> => {
    if (!env.SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED) throw new ServiceUnavailableError("Sheet sync nonaktif");

    const supplier = await prisma.supplier.findUnique({ where: { slug } });
    // Guard polarity: !is_fragrance → 404 (kebalikan non-fragrance)
    if (!supplier || !supplier.is_fragrance) throw new NotFoundError("Supplier tidak ditemukan");

    const action = supplier.deleted_at !== null ? "delete" as const : "upsert" as const;
    await enqueueSupplierFragranceSheetSync({ action, supplierId: supplier.id, slug: supplier.slug });
    return { slug: supplier.slug, jobId: `${action}-${supplier.slug}`, state: "queued" };
};

export const resyncFailed = async (): Promise<ResponseResyncFailedSupplierFragranceSheetDTO> => {
    if (!env.SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED) throw new ServiceUnavailableError("Sheet sync nonaktif");

    const failures = await prisma.supplierSheetSyncFailure.findMany({
        where:  { resolved_at: null, is_fragrance: true },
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

    // Orphan: supplier hilang (cleanTrash) atau non-fragrance (anomali) → resolve tanpa enqueue
    const orphanIds = ids.filter((id) => {
        const s = byId.get(id);
        return !s || !s.is_fragrance;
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
        if (!s || !s.is_fragrance) continue;
        const action = s.deleted_at !== null ? "delete" as const : "upsert" as const;
        await enqueueSupplierFragranceSheetSync({ action, supplierId: s.id, slug: s.slug });
        enqueued++;
    }
    return { enqueued, total };
};
```

- [ ] **Step 4: Run test — verify PASS**

```bash
NODE_ENV=test bun test --serial src/test/suppliers/fragrance/sheet/
rtk tsc --noEmit
```

Expected: semua PASS, tsc bersih.

- [ ] **Step 5: Commit**

```bash
rtk git add src/modules/application/suppliers/fragrance/sheet/sheet.service.ts src/test/suppliers/fragrance/sheet/sheet.service.resync.test.ts
rtk git commit -m "feat(supplier-fragrance-sheet-sync): add resyncOne and resyncFailed with fragrance polarity"
```

---

### Task 5: Controller + route + mount

**Files:**
- Create: `src/modules/application/suppliers/fragrance/sheet/sheet.controller.ts`
- Create: `src/modules/application/suppliers/fragrance/sheet/sheet.route.ts`
- Modify: `src/modules/application/suppliers/fragrance/fragrance.route.ts` (mount `/sheet`)
- Test: `src/test/suppliers/fragrance/sheet/sheet.route.test.ts`

**Interfaces:**
- Consumes: `resyncOne`, `resyncFailed` (Task 4); `ParamSupplierFragranceSheetSchema`/DTO (Task 2).
- Produces: `POST /api/app/suppliers/fragrance/sheet/resync/:slug` (202), `POST /api/app/suppliers/fragrance/sheet/resync-failed` (202) — keduanya `requirePerm("supplier:fragrance:update")`.

- [ ] **Step 1: Tulis failing test route**

`src/test/suppliers/fragrance/sheet/sheet.route.test.ts`:

```ts
import { describe, test, expect, beforeAll, afterEach, afterAll, spyOn } from "bun:test";
import app from "../../../../app.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { getAllPermissions } from "../../../../lib/permissions.js";
import { NotFoundError, ServiceUnavailableError } from "../../../../lib/errors.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../../../setup.js";
import * as fragSheetService from "../../../../modules/application/suppliers/fragrance/sheet/sheet.service.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);

let superToken: string;
let noPermToken: string;

const resyncOneSpy    = spyOn(fragSheetService, "resyncOne");
const resyncFailedSpy = spyOn(fragSheetService, "resyncFailed");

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

describe("POST /api/app/suppliers/fragrance/sheet/resync/:slug", () => {
    test("202 happy path", async () => {
        resyncOneSpy.mockImplementation(async () => ({
            slug: "frag-supplier", jobId: "upsert-frag-supplier", state: "queued" as const,
        }));
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync/frag-supplier", {
            method: "POST", headers: auth(superToken),
        });
        expect(res.status).toBe(202);
        const body = await res.json() as { data: { state: string; slug: string } };
        expect(body.data.state).toBe("queued");
    });

    test("400 slug whitespace", async () => {
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync/%20", {
            method: "POST", headers: auth(superToken),
        });
        expect(res.status).toBe(400);
        expect(resyncOneSpy).not.toHaveBeenCalled();
    });

    test("404 supplier tidak ditemukan / non-fragrance", async () => {
        resyncOneSpy.mockImplementation(async () => { throw new NotFoundError("Supplier tidak ditemukan"); });
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync/ghost", {
            method: "POST", headers: auth(superToken),
        });
        expect(res.status).toBe(404);
    });

    test("503 sync disabled", async () => {
        resyncOneSpy.mockImplementation(async () => { throw new ServiceUnavailableError("Sheet sync nonaktif"); });
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync/frag-supplier", {
            method: "POST", headers: auth(superToken),
        });
        expect(res.status).toBe(503);
    });

    test("401 tanpa token", async () => {
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync/frag-supplier", { method: "POST" });
        expect(res.status).toBe(401);
    });

    test("403 tanpa perm supplier:fragrance:update", async () => {
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync/frag-supplier", {
            method: "POST", headers: auth(noPermToken),
        });
        expect(res.status).toBe(403);
    });
});

describe("POST /api/app/suppliers/fragrance/sheet/resync-failed", () => {
    test("202 happy path", async () => {
        resyncFailedSpy.mockImplementation(async () => ({ enqueued: 1, total: 2 }));
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync-failed", {
            method: "POST", headers: auth(superToken),
        });
        expect(res.status).toBe(202);
        const body = await res.json() as { data: { enqueued: number; total: number } };
        expect(body.data).toEqual({ enqueued: 1, total: 2 });
    });

    test("503 sync disabled", async () => {
        resyncFailedSpy.mockImplementation(async () => { throw new ServiceUnavailableError("Sheet sync nonaktif"); });
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync-failed", {
            method: "POST", headers: auth(superToken),
        });
        expect(res.status).toBe(503);
    });

    test("401 tanpa token", async () => {
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync-failed", { method: "POST" });
        expect(res.status).toBe(401);
    });

    test("403 tanpa perm", async () => {
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync-failed", {
            method: "POST", headers: auth(noPermToken),
        });
        expect(res.status).toBe(403);
    });
});
```

- [ ] **Step 2: Run test — verify FAIL**

```bash
NODE_ENV=test bun test --serial src/test/suppliers/fragrance/sheet/sheet.route.test.ts
```

Expected: FAIL — 404 route belum ada.

- [ ] **Step 3: Implement `sheet.controller.ts`**

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { getValidated } from "../../../../../lib/validator.js";
import * as sheetService from "./sheet.service.js";
import type { ParamSupplierFragranceSheetDTO } from "./sheet.schema.js";

export const resyncOneHandler = async (c: Context) => {
    const { slug } = getValidated<ParamSupplierFragranceSheetDTO>(c, "param");
    const data = await sheetService.resyncOne(slug);
    await logActivity(c, "CREATE", `Resync fragrance supplier sheet ${slug}`);
    return sendSuccess(c, data, 202);
};

export const resyncFailedHandler = async (c: Context) => {
    const data = await sheetService.resyncFailed();
    await logActivity(c, "CREATE", `Resync fragrance supplier sheet failures (${data.enqueued}/${data.total})`);
    return sendSuccess(c, data, 202);
};
```

- [ ] **Step 4: Implement `sheet.route.ts`**

```ts
import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import { ParamSupplierFragranceSheetSchema } from "./sheet.schema.js";
import { resyncOneHandler, resyncFailedHandler } from "./sheet.controller.js";
import type { RequestUser } from "../../../../../types/index.js";

const sheetRoute = new Hono<{ Variables: { user: RequestUser } }>();

sheetRoute.post(
    "/resync-failed",
    requirePerm("supplier:fragrance:update"),
    resyncFailedHandler,
);

sheetRoute.post(
    "/resync/:slug",
    requirePerm("supplier:fragrance:update"),
    validate("param", ParamSupplierFragranceSheetSchema),
    resyncOneHandler,
);

export default sheetRoute;
```

- [ ] **Step 5: Mount di `fragrance.route.ts`**

Tambah import (setelah `import fragImportRoute from "./import/import.route.js";`):

```ts
import sheetRoute from "./sheet/sheet.route.js";
```

Tambah mount (setelah `fragranceRoute.route("/import", fragImportRoute);`, sebelum `fragranceRoute.get("/:slug", ...)`):

```ts
fragranceRoute.route("/sheet", sheetRoute);
```

- [ ] **Step 6: Run test — verify PASS**

```bash
NODE_ENV=test bun test --serial src/test/suppliers/fragrance/sheet/sheet.route.test.ts
rtk tsc --noEmit
```

Expected: semua PASS, tsc bersih.

- [ ] **Step 7: Commit**

```bash
rtk git add src/modules/application/suppliers/fragrance/sheet/ src/modules/application/suppliers/fragrance/fragrance.route.ts src/test/suppliers/fragrance/sheet/sheet.route.test.ts
rtk git commit -m "feat(supplier-fragrance-sheet-sync): add resync endpoints with supplier:fragrance:update gate"
```

---

### Task 6: Worker + registrasi

**Files:**
- Create: `src/modules/application/suppliers/fragrance/sheet/sheet.worker.ts`
- Modify: `src/worker.ts`
- Test: `src/test/suppliers/fragrance/sheet/sheet.worker.test.ts`

**Interfaces:**
- Consumes: `handle`, `recordFailure`, `resolveFailures` (Task 3); `SupplierFragranceSheetSyncJobSchema` (Task 2); `QUEUES.SUPPLIER_FRAGRANCE_SHEET_SYNC` (Task 1).
- Produces: `createSupplierFragranceSheetSyncWorker(): Worker`, `handleWorkerFailed`, `handleWorkerCompleted`.

- [ ] **Step 1: Tulis failing test worker hooks**

`src/test/suppliers/fragrance/sheet/sheet.worker.test.ts`:

```ts
import { describe, test, expect, beforeEach, afterAll } from "bun:test";
import type { Job } from "bullmq";
import prisma from "../../../../config/prisma.js";
import {
    handleWorkerFailed,
    handleWorkerCompleted,
} from "../../../../modules/application/suppliers/fragrance/sheet/sheet.worker.js";
import type { SupplierFragranceSheetSyncJobDTO } from "../../../../modules/application/suppliers/fragrance/sheet/sheet.schema.js";

function fakeJob(over: Partial<{ attemptsMade: number; attempts: number }> = {}): Job<SupplierFragranceSheetSyncJobDTO> {
    return {
        data:         { action: "upsert", supplierId: 626262, slug: "wrk-frag-supplier" },
        attemptsMade: over.attemptsMade ?? 3,
        opts:         { attempts: over.attempts ?? 3 },
    } as Job<SupplierFragranceSheetSyncJobDTO>;
}

async function cleanup() {
    await prisma.supplierSheetSyncFailure.deleteMany({ where: { supplier_id: { in: [626262, 636363] } } });
}

beforeEach(cleanup);
afterAll(cleanup);

describe("fragrance handleWorkerFailed", () => {
    test("attempt belum exhausted → tidak record", async () => {
        await handleWorkerFailed(fakeJob({ attemptsMade: 1 }), new Error("transient"));
        expect(await prisma.supplierSheetSyncFailure.count({ where: { supplier_id: 626262 } })).toBe(0);
    });

    test("attempt exhausted → record failure dengan is_fragrance TRUE", async () => {
        await handleWorkerFailed(fakeJob(), new Error("terminal error"));
        const rec = await prisma.supplierSheetSyncFailure.findFirst({ where: { supplier_id: 626262 } });
        expect(rec).not.toBeNull();
        expect(rec!.is_fragrance).toBe(true);
        expect(rec!.action).toBe("upsert");
        expect(rec!.error_message).toBe("terminal error");
        expect(rec!.resolved_at).toBeNull();
    });

    test("error message truncate 4000", async () => {
        await handleWorkerFailed(fakeJob(), new Error("x".repeat(5000)));
        const rec = await prisma.supplierSheetSyncFailure.findFirst({ where: { supplier_id: 626262 } });
        expect(rec!.error_message.length).toBe(4000);
    });
});

describe("fragrance handleWorkerCompleted", () => {
    test("resolve semua unresolved supplier target saja", async () => {
        await prisma.supplierSheetSyncFailure.createMany({
            data: [
                { supplier_id: 626262, is_fragrance: true, action: "upsert", error_message: "a", attempt_count: 3, last_attempted_at: new Date() },
                { supplier_id: 636363, is_fragrance: true, action: "upsert", error_message: "b", attempt_count: 3, last_attempted_at: new Date() },
            ],
        });
        await handleWorkerCompleted(fakeJob());
        expect(await prisma.supplierSheetSyncFailure.count({ where: { supplier_id: 626262, resolved_at: null } })).toBe(0);
        expect(await prisma.supplierSheetSyncFailure.count({ where: { supplier_id: 636363, resolved_at: null } })).toBe(1);
    });
});
```

- [ ] **Step 2: Run test — verify FAIL**

```bash
NODE_ENV=test bun test --serial src/test/suppliers/fragrance/sheet/sheet.worker.test.ts
```

Expected: FAIL — `Cannot find module .../fragrance/sheet/sheet.worker.js`.

- [ ] **Step 3: Implement `sheet.worker.ts`**

```ts
import { Worker } from "bullmq";
import type { Job } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../config/queue.js";
import { handle, recordFailure, resolveFailures } from "./sheet.service.js";
import { SupplierFragranceSheetSyncJobSchema } from "./sheet.schema.js";
import type { SupplierFragranceSheetSyncJobDTO } from "./sheet.schema.js";

export async function handleWorkerFailed(
    job: Job<SupplierFragranceSheetSyncJobDTO> | undefined,
    err: Error,
): Promise<void> {
    if (!job) return;
    const maxAttempts = job.opts.attempts ?? 3;
    if (job.attemptsMade < maxAttempts) return;
    await recordFailure(job.data, err.message ?? "Unknown error", job.attemptsMade);
}

export async function handleWorkerCompleted(job: Job<SupplierFragranceSheetSyncJobDTO>): Promise<void> {
    await resolveFailures(job.data.supplierId);
}

export function createSupplierFragranceSheetSyncWorker(): Worker {
    const worker = new Worker<SupplierFragranceSheetSyncJobDTO>(
        QUEUES.SUPPLIER_FRAGRANCE_SHEET_SYNC,
        async (job: Job<SupplierFragranceSheetSyncJobDTO>) => {
            const payload = SupplierFragranceSheetSyncJobSchema.parse(job.data);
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

Tambah import (setelah `createSupplierSheetSyncWorker`):

```ts
import { createSupplierFragranceSheetSyncWorker } from './modules/application/suppliers/fragrance/sheet/sheet.worker.js';
```

Tambah blok (setelah blok `supplierSheetSyncWorker`, sebelum `bootstrapActivityLogCleanup`):

```ts
const supplierFragranceSheetSyncWorker = createSupplierFragranceSheetSyncWorker();
supplierFragranceSheetSyncWorker.on('error', (err) =>
  logger.error(`Worker error on queue '${QUEUES.SUPPLIER_FRAGRANCE_SHEET_SYNC}'`, { error: err.message }),
);
workers.push(supplierFragranceSheetSyncWorker);
logger.info(`Registered worker for queue: ${QUEUES.SUPPLIER_FRAGRANCE_SHEET_SYNC}`);
```

- [ ] **Step 5: Run test — verify PASS**

```bash
NODE_ENV=test bun test --serial src/test/suppliers/fragrance/sheet/sheet.worker.test.ts
rtk tsc --noEmit
```

Expected: semua PASS, tsc bersih.

- [ ] **Step 6: Commit**

```bash
rtk git add src/modules/application/suppliers/fragrance/sheet/sheet.worker.ts src/worker.ts src/test/suppliers/fragrance/sheet/sheet.worker.test.ts
rtk git commit -m "feat(supplier-fragrance-sheet-sync): add BullMQ worker with is_fragrance failure flag"
```

---

### Task 7: Hooks di fragrance.service.ts

**Files:**
- Modify: `src/modules/application/suppliers/fragrance/fragrance.service.ts`
- Test: `src/test/suppliers/fragrance/sheet/fragrance.service.sheet-hook.test.ts`

**Interfaces:**
- Consumes: `enqueueSupplierFragranceSheetSync` (Task 2); fungsi existing `create/update/softDelete/restore/cleanTrash`.
- Produces: emisi job dari 4 mutasi fragrance; `cleanTrash` TIDAK emit; enqueue non-fragrance TIDAK terpanggil.

- [ ] **Step 1: Tulis failing test hook**

`src/test/suppliers/fragrance/sheet/fragrance.service.sheet-hook.test.ts`:

```ts
import { describe, test, expect, beforeEach, afterAll, spyOn } from "bun:test";
import prisma from "../../../../config/prisma.js";
import * as fragranceService from "../../../../modules/application/suppliers/fragrance/fragrance.service.js";
import * as fragSheetQueue from "../../../../modules/application/suppliers/fragrance/sheet/sheet.queue.js";
import * as supplierSheetQueue from "../../../../modules/application/suppliers/sheet/sheet.queue.js";

const fragEnqueueSpy    = spyOn(fragSheetQueue, "enqueueSupplierFragranceSheetSync");
const nonFragEnqueueSpy = spyOn(supplierSheetQueue, "enqueueSupplierSheetSync");

async function cleanup() {
    await prisma.supplier.deleteMany({ where: { code: { startsWith: "FSHK-" } } });
    await prisma.supplierSheetSyncFailure.deleteMany();
}

beforeEach(async () => {
    await cleanup();
    fragEnqueueSpy.mockClear();
    fragEnqueueSpy.mockImplementation(async () => {});
    nonFragEnqueueSpy.mockClear();
    nonFragEnqueueSpy.mockImplementation(async () => {});
});

afterAll(async () => {
    await cleanup();
    fragEnqueueSpy.mockRestore();
    nonFragEnqueueSpy.mockRestore();
});

const BODY = { code: "FSHK-0001", name: "Frag Hook Test Supplier" };

async function getRow() {
    return prisma.supplier.findFirstOrThrow({ where: { code: "FSHK-0001" } });
}

describe("fragrance.service sheet hooks", () => {
    test("create → emit upsert ke queue FRAGRANCE saja", async () => {
        const dto = await fragranceService.create(BODY, "test@test.local");
        const row = await getRow();
        expect(fragEnqueueSpy).toHaveBeenCalledTimes(1);
        expect(fragEnqueueSpy).toHaveBeenCalledWith({ action: "upsert", supplierId: row.id, slug: dto.slug });
        expect(nonFragEnqueueSpy).not.toHaveBeenCalled();
    });

    test("update → emit upsert", async () => {
        const dto = await fragranceService.create(BODY, "test@test.local");
        fragEnqueueSpy.mockClear();
        await fragranceService.update(dto.slug, { name: "Frag Hook Renamed" }, "test@test.local");
        const row = await getRow();
        expect(fragEnqueueSpy).toHaveBeenCalledTimes(1);
        expect(fragEnqueueSpy).toHaveBeenCalledWith({ action: "upsert", supplierId: row.id, slug: dto.slug });
    });

    test("softDelete → emit delete", async () => {
        const dto = await fragranceService.create(BODY, "test@test.local");
        fragEnqueueSpy.mockClear();
        await fragranceService.softDelete(dto.slug, "test@test.local");
        const row = await getRow();
        expect(fragEnqueueSpy).toHaveBeenCalledTimes(1);
        expect(fragEnqueueSpy).toHaveBeenCalledWith({ action: "delete", supplierId: row.id, slug: dto.slug });
    });

    test("restore → emit upsert", async () => {
        const dto = await fragranceService.create(BODY, "test@test.local");
        await fragranceService.softDelete(dto.slug, "test@test.local");
        fragEnqueueSpy.mockClear();
        await fragranceService.restore(dto.slug, "test@test.local");
        const row = await getRow();
        expect(fragEnqueueSpy).toHaveBeenCalledTimes(1);
        expect(fragEnqueueSpy).toHaveBeenCalledWith({ action: "upsert", supplierId: row.id, slug: dto.slug });
    });

    test("cleanTrash → TIDAK emit", async () => {
        const dto = await fragranceService.create(BODY, "test@test.local");
        await fragranceService.softDelete(dto.slug, "test@test.local");
        fragEnqueueSpy.mockClear();
        await fragranceService.cleanTrash("test@test.local");
        expect(fragEnqueueSpy).not.toHaveBeenCalled();
    });

    test("create gagal (duplicate code) → TIDAK emit", async () => {
        await fragranceService.create(BODY, "test@test.local");
        fragEnqueueSpy.mockClear();
        await expect(
            fragranceService.create({ code: "FSHK-0001", name: "Different Frag Name" }, "test@test.local"),
        ).rejects.toThrow();
        expect(fragEnqueueSpy).not.toHaveBeenCalled();
    });

    test("CROSS-CONTAMINATION: seluruh mutasi fragrance tidak pernah panggil enqueue non-fragrance", async () => {
        const dto = await fragranceService.create(BODY, "test@test.local");
        await fragranceService.update(dto.slug, { name: "Renamed Again X" }, "test@test.local");
        await fragranceService.softDelete(dto.slug, "test@test.local");
        await fragranceService.restore(dto.slug, "test@test.local");
        expect(nonFragEnqueueSpy).not.toHaveBeenCalled();
    });
});
```

- [ ] **Step 2: Run test — verify FAIL**

```bash
NODE_ENV=test bun test --serial src/test/suppliers/fragrance/sheet/fragrance.service.sheet-hook.test.ts
```

Expected: FAIL — `toHaveBeenCalledTimes(1)` received 0.

- [ ] **Step 3: Pasang hooks di `fragrance.service.ts`**

Tambah import (setelah blok import `../import/import.schema.js`):

```ts
import { enqueueSupplierFragranceSheetSync } from "./sheet/sheet.queue.js";
```

Di `create` — setelah `const row = await prisma.supplier.create({...})`, sebelum `return mapResponse(row);`:

```ts
        void enqueueSupplierFragranceSheetSync({ action: "upsert", supplierId: row.id, slug: row.slug });
```

Di `update` — setelah `const row = await prisma.supplier.update({...})`, sebelum `return mapResponse(row);`:

```ts
        void enqueueSupplierFragranceSheetSync({ action: "upsert", supplierId: row.id, slug: row.slug });
```

Di `softDelete` — setelah guard `if (result.count === 0) throw ...`, sebelum `return { deleted: true };`:

```ts
    void enqueueSupplierFragranceSheetSync({ action: "delete", supplierId: existing.id, slug });
```

Di `restore` — setelah guard `if (result.count === 0) throw ...`, sebelum `return { restored: true };`:

```ts
    void enqueueSupplierFragranceSheetSync({ action: "upsert", supplierId: existing.id, slug });
```

`cleanTrash` TIDAK diubah. `supplier.service.ts` TIDAK diubah. Fragrance import bulk upsert TIDAK diubah.

- [ ] **Step 4: Run test — verify PASS + full regression suppliers**

```bash
NODE_ENV=test bun test --serial src/test/suppliers/
rtk tsc --noEmit
```

Expected: hook test PASS + seluruh suite suppliers (non-fragrance sheet, fragrance CRUD, import) tetap hijau.

- [ ] **Step 5: Commit**

```bash
rtk git add src/modules/application/suppliers/fragrance/fragrance.service.ts src/test/suppliers/fragrance/sheet/fragrance.service.sheet-hook.test.ts
rtk git commit -m "feat(supplier-fragrance-sheet-sync): emit sync jobs from fragrance create/update/softDelete/restore"
```

---

### Task 8: Dokumentasi + Postman + verifikasi final

**Files:**
- Create: `docs/application/suppliers/fragrance/sheet/README.md`
- Create: `docs/application/suppliers/fragrance/sheet/frontend-integration.md`
- Modify: `docs/application/suppliers/fragrance/README.md` (tabel Sub-modules)
- Modify: `docs/application/suppliers/sheet/README.md` (catatan fase 2 + kolom is_fragrance)
- Modify: `docs/postman/erp-mandalika.postman_collection.json` (folder `Suppliers/Fragrance/Sheet Sync`, upsert by name)

**Interfaces:**
- Consumes: hasil Task 1–7.
- Produces: kontrak terdokumentasi; suite penuh + gate hijau.

- [ ] **Step 1: Tulis `docs/application/suppliers/fragrance/sheet/README.md`**

Mirror struktur `docs/application/suppliers/sheet/README.md` (12 section) dengan delta:
- Meta: base path `/api/app/suppliers/fragrance/sheet`, source `src/modules/application/suppliers/fragrance/sheet/`, tests `src/test/suppliers/fragrance/sheet/`, spec `2026-07-02-supplier-fragrance-sheet-sync-design.md`.
- Catatan khusus: polarity `is_fragrance = true`; schema re-export; utils reuse dari non-fragrance; failure table shared ber-flag `is_fragrance: true`.
- DTO section: tampilkan blok re-export verbatim (§6 spec).
- Routing: 2 endpoint dengan perm `supplier:fragrance:update`.
- Database: tunjuk kolom `is_fragrance` + index `[is_fragrance, resolved_at]` (migration fase 2) — model penuh lihat non-fragrance README.
- Env: 3 var fragrance (§5 spec).
- Error catalog: §10 spec verbatim.
- Testing: 5 file + cross-contamination.

- [ ] **Step 2: Tulis `frontend-integration.md`**

Mirror `docs/application/suppliers/sheet/frontend-integration.md` dengan penggantian: path `/api/app/suppliers/fragrance/sheet/...`, perm `supplier:fragrance:update`, nama type `*Fragrance*`, service functions `resyncFragranceSupplierSheet`/`resyncFailedFragranceSupplierSheet`, hooks `useResyncFragranceSupplierSheet`/`useResyncFailedFragranceSupplierSheet`, folder FE `app/src/features/suppliers/fragrance/sheet/`. Status: 🚧 Contract terkunci, FE belum diimplementasi. Diff vs BE = empty.

- [ ] **Step 3: Update parent docs**

Di `docs/application/suppliers/fragrance/README.md`, tabel **Sub-modules**, tambah row:

```markdown
| Sheet Sync (DB → Google Sheet) | `/suppliers/fragrance/sheet` | [`sheet/README.md`](./sheet/README.md) |
```

Dan di **Di luar scope**, hapus baris `- Export CSV fragrance` jika sudah tidak akurat — biarkan; hanya hapus/ganti baris sheet sync jika ada. Tambah di Meta: `| **Sheet Sync spec** | docs/superpowers/specs/2026-07-02-supplier-fragrance-sheet-sync-design.md |`.

Di `docs/application/suppliers/sheet/README.md`:
- Section 6 (Database): update snippet model — tambah `is_fragrance Boolean @default(false)` + index `[is_fragrance, resolved_at]`, dan catatan: "Kolom `is_fragrance` ditambahkan fase 2 — `resyncFailed()` non-fragrance filter `is_fragrance: false`."
- Out of scope: ganti `fragrance sync (fase 2)` → link `[fragrance/sheet](../fragrance/sheet/README.md) (implemented fase 2)`.

- [ ] **Step 4: Postman upsert**

Tambah folder `Sheet Sync` di dalam `Suppliers → Fragrance` (upsert by name, JANGAN rewrite root) dengan 2 item:
- `Resync Fragrance Supplier Sheet` — POST `{{base_url}}/api/app/suppliers/fragrance/sheet/resync/{{supplier_slug}}`, header `Authorization: Bearer {{access_token}}`, description: perm `supplier:fragrance:update`, 202, env vars fragrance.
- `Resync Failed Fragrance Supplier Sheets` — POST `{{base_url}}/api/app/suppliers/fragrance/sheet/resync-failed`, header sama, description: unresolved `is_fragrance: true` cap 1000, orphan auto-resolve.

Validasi:

```bash
bun run postman:validate
```

Expected: `✓ JSON valid`.

- [ ] **Step 5: Verifikasi final penuh**

```bash
bun run gate
NODE_ENV=test bun test --serial
```

Expected: gate hijau (conventions 0 error, arch pass, tsc bersih); suite penuh hijau.

- [ ] **Step 6: Commit**

```bash
rtk git add docs/application/suppliers/ docs/postman/erp-mandalika.postman_collection.json
rtk git commit -m "docs(supplier-fragrance-sheet-sync): add fragrance sheet sync documentation and postman entries"
```

---

## Self-Review Checklist (sudah dijalankan saat menulis plan)

- **Spec coverage:** §3 DB → Task 1; §4 filter non-frag → Task 1; §5 env → Task 1; §6 schema → Task 2; §7 polarity service → Task 3+4; §8 routes → Task 5; §9 hooks → Task 7; worker → Task 6; §11 testing (cross-contamination dua arah: non-frag di Task 1, frag di Task 4+7) → semua; dokumentasi → Task 8.
- **Placeholder scan:** bersih — Task 8 README merujuk struktur mirror + delta eksplisit (konten template sudah ada di fase 1).
- **Type consistency:** `SupplierFragranceSheetSyncJobDTO {action, supplierId, slug}` konsisten queue/service/worker/hooks/test; `findSupplierRow` + ranges dari utils non-fragrance (tidak didefinisi ulang); nama worker `createSupplierFragranceSheetSyncWorker` konsisten Task 6 + registrasi.
