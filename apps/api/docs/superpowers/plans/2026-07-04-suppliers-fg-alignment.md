# Suppliers FG Alignment — Import Preview Matrix + Resync-All — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Align Suppliers module with FG SLUG pattern — add 4-case import preview matrix with `warnings[]`, and add resync-all endpoints to both non-fragrance and fragrance sheet sync.

**Architecture:** Three independent changes: (1) import preview adds DB slug/code validation with `warnings[]`; (2) sheet sync gains `processResyncAll` + 2 new endpoints per polarity; (3) import workers auto-trigger resync-all after success. All changes are additive — existing per-record sync and resync-failed flows untouched.

**Tech Stack:** Hono + Prisma v6 + Bun + BullMQ + Redis + Google Sheets API v4. Tests via `bun test`.

## Global Constraints

- `warnings: string[]` added to `SupplierImportPreviewRow` — every `previewRows.push()` call must include `warnings: []` initializer or TypeScript will error
- `resync_all` action added to `SupplierSheetSyncJobSchema` discriminatedUnion — worker must guard `handleWorkerFailed` and `handleWorkerCompleted` against accessing `.supplierId` on resync_all jobs (no such field)
- `removeOnComplete/removeOnFail: { age: 3600 }` on resync-all job only (not `true`) — status endpoint reads the completed job for up to 1 hour
- Routes `/resync-all` and `/resync-all/status` MUST be registered BEFORE `/resync/:slug` (Hono literal-first matching)
- `processResyncAll` uses chunks of 5000 rows per `writeRange` call (rate limit: 60 req/min)
- Auto-trigger from import workers uses `.catch()` — never fails the import job
- `is_fragrance: false` in all non-fragrance DB queries; `is_fragrance: true` in all fragrance DB queries
- Zero `any` — all new types explicit
- Run `rtk tsc --noEmit` before every commit

---

### Task 1: Import Schema `warnings[]` + Non-Fragrance Preview Matrix

**Files:**
- Modify: `src/modules/application/suppliers/import/import.schema.ts`
- Modify: `src/modules/application/suppliers/import/import.service.ts`
- Modify: `src/test/suppliers/import/import.service.test.ts`

**Interfaces:**
- Produces: `SupplierImportPreviewRow.warnings: string[]` — consumed by Tasks 2, 3, 5
- Produces: `preview()` applies 4-case SLUG matrix + code conflict check

- [ ] **Step 1: Write 7 failing tests**

Add at end of `src/test/suppliers/import/import.service.test.ts`:

```ts
import prisma from "../../../config/prisma.js";

function buildRows(headers: string[], ...data: string[][]): string[][] {
    return [headers, ...data];
}

async function createTestSupplier(over: Record<string, unknown> = {}) {
    return prisma.supplier.create({
        data: {
            code: "SIM-0001", name: "Matrix Test", slug: "matrix-test",
            is_fragrance: false, currency: "IDR", source: "LOCAL", ...over,
        },
    });
}

async function cleanupMatrix() {
    await prisma.supplier.deleteMany({ where: { code: { startsWith: "SIM-" } } });
    await prisma.supplier.deleteMany({ where: { name: { startsWith: "Matrix" } } });
    await prisma.supplier.deleteMany({ where: { name: { startsWith: "Supplier Brand" } } });
}

describe("preview — SLUG matrix (DB integration)", () => {
    beforeEach(async () => {
        await cleanupMatrix();
        spyOn(excel, "ParseXLSX").mockRestore();
        spyOn(ImportCacheService, "save").mockResolvedValue(undefined);
    });
    afterAll(cleanupMatrix);

    test("case 4: SLUG tidak dikenal → error instruksi hapus SLUG", async () => {
        spyOn(excel, "ParseXLSX").mockResolvedValueOnce(buildRows(
            ["SLUG", "NAME", "CURRENCY", "SOURCE"],
            ["slug-definitely-unknown-xyz", "PT Unknown", "IDR", "LOCAL"],
        ));
        const res = await preview(Buffer.from("dummy"));
        expect(res.invalid).toBe(1);
        expect(res.rows[0]!.errors[0]).toContain("SLUG tidak dikenal");
    });

    test("case 3: SLUG valid di DB → clean (no warnings, no errors)", async () => {
        const s = await createTestSupplier({ slug: "matrix-valid-slug" });
        spyOn(excel, "ParseXLSX").mockResolvedValueOnce(buildRows(
            ["SLUG", "NAME", "CURRENCY", "SOURCE"],
            [s.slug, "Updated Name", "IDR", "LOCAL"],
        ));
        const res = await preview(Buffer.from("dummy"));
        expect(res.valid).toBe(1);
        expect(res.rows[0]!.warnings).toHaveLength(0);
        expect(res.rows[0]!.errors).toHaveLength(0);
    });

    test("case 2: no SLUG, derived ada di DB → warning 'akan di-update'", async () => {
        await createTestSupplier({ name: "Supplier Lama Derived", slug: "supplier-lama-derived" });
        spyOn(excel, "ParseXLSX").mockResolvedValueOnce(buildRows(
            ["NAME", "CURRENCY", "SOURCE"],
            ["Supplier Lama Derived", "IDR", "LOCAL"],
        ));
        const res = await preview(Buffer.from("dummy"));
        expect(res.rows[0]!.warnings[0]).toContain("akan di-update");
        expect(res.rows[0]!.errors).toHaveLength(0);
    });

    test("case 1: no SLUG, derived tidak ada → warning 'akan di-create'", async () => {
        spyOn(excel, "ParseXLSX").mockResolvedValueOnce(buildRows(
            ["NAME", "CURRENCY", "SOURCE"],
            ["Supplier Brand New Unique", "IDR", "LOCAL"],
        ));
        const res = await preview(Buffer.from("dummy"));
        expect(res.rows[0]!.warnings[0]).toContain("akan di-create");
        expect(res.rows[0]!.errors).toHaveLength(0);
    });

    test("supplier di trash (case 3) → warning di trash", async () => {
        const s = await createTestSupplier({ slug: "matrix-trashed", deleted_at: new Date() });
        spyOn(excel, "ParseXLSX").mockResolvedValueOnce(buildRows(
            ["SLUG", "NAME", "CURRENCY", "SOURCE"],
            [s.slug, "Trashed", "IDR", "LOCAL"],
        ));
        const res = await preview(Buffer.from("dummy"));
        expect(res.rows[0]!.warnings.some(w => w.includes("di trash"))).toBe(true);
    });

    test("code conflict untuk new row → error CODE", async () => {
        await createTestSupplier({ code: "SIM-CODE-TAKEN", slug: "matrix-code-taken" });
        spyOn(excel, "ParseXLSX").mockResolvedValueOnce(buildRows(
            ["NAME", "CODE", "CURRENCY", "SOURCE"],
            ["Supplier Different Name", "SIM-CODE-TAKEN", "IDR", "LOCAL"],
        ));
        const res = await preview(Buffer.from("dummy"));
        expect(res.rows[0]!.errors[0]).toContain("CODE sudah digunakan");
    });

    test("valid row punya field warnings array", async () => {
        spyOn(excel, "ParseXLSX").mockResolvedValueOnce(buildRows(
            ["NAME", "CURRENCY", "SOURCE"],
            ["Supplier Z New", "IDR", "LOCAL"],
        ));
        const res = await preview(Buffer.from("dummy"));
        expect(Array.isArray(res.rows[0]!.warnings)).toBe(true);
    });
});
```

- [ ] **Step 2: Run — verify fail**

```bash
bun test src/test/suppliers/import/import.service.test.ts --test-name-pattern="SLUG matrix"
```
Expected: compile error `Property 'warnings' does not exist`.

- [ ] **Step 3: Add `warnings: string[]` to `SupplierImportPreviewRow`**

In `src/modules/application/suppliers/import/import.schema.ts`, find `SupplierImportPreviewRow` (lines 103–113) and change to:

```ts
export type SupplierImportPreviewRow = {
    slug:      string | null;
    code:      string | null;
    name:      string;
    country:   string | null;
    phone:     string | null;
    currency:  "IDR" | "USD" | "CNY" | "EUR";
    source:    "LOCAL" | "IMPORT";
    addresses: string | null;
    errors:    string[];
    warnings:  string[];
};
```

- [ ] **Step 4: Add `normalizeSlug` import to import.service.ts**

In `src/modules/application/suppliers/import/import.service.ts`, add after existing imports:

```ts
import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";
```

- [ ] **Step 5: Add `warnings: []` to both previewRows.push() calls**

In `src/modules/application/suppliers/import/import.service.ts`, find the two `previewRows.push({` calls inside the row-parse loop (around lines 74 and 87). Add `warnings: [],` to each:

```ts
// In !parsed.success branch — add warnings: [] after errors:
previewRows.push({
    slug:      rowObj[SUPPLIER_IMPORT_HEADERS.slug]      || null,
    code:      rowObj[SUPPLIER_IMPORT_HEADERS.code]      || null,
    name:      rowObj[SUPPLIER_IMPORT_HEADERS.name]      ?? "",
    country:   rowObj[SUPPLIER_IMPORT_HEADERS.country]   || null,
    phone:     rowObj[SUPPLIER_IMPORT_HEADERS.phone]     || null,
    currency:  "IDR",
    source:    "LOCAL",
    addresses: rowObj[SUPPLIER_IMPORT_HEADERS.addresses] || null,
    errors,
    warnings:  [],
});

// In parsed.success branch — add warnings: [] after errors: []:
previewRows.push({
    slug:      data[SUPPLIER_IMPORT_HEADERS.slug]      ?? null,
    code:      data[SUPPLIER_IMPORT_HEADERS.code]      ?? null,
    name:      data[SUPPLIER_IMPORT_HEADERS.name],
    country:   data[SUPPLIER_IMPORT_HEADERS.country]   ?? null,
    phone:     data[SUPPLIER_IMPORT_HEADERS.phone]     ?? null,
    currency:  data[SUPPLIER_IMPORT_HEADERS.currency]  ?? "IDR",
    source:    data[SUPPLIER_IMPORT_HEADERS.source]    ?? "LOCAL",
    addresses: data[SUPPLIER_IMPORT_HEADERS.addresses] ?? null,
    errors:    [],
    warnings:  [],
});
```

- [ ] **Step 6: Add DB slug/code matrix block to preview()**

In `src/modules/application/suppliers/import/import.service.ts`, insert after the closing brace of the `phonesInFile` block (after line ~153) and BEFORE `const totalCount`:

```ts
    // ── DB slug matrix ────────────────────────────────────────────────────────
    const allSlugsFromFile = [
        ...new Set(
            previewRows
                .filter((r) => r.errors.length === 0 && r.slug)
                .map((r) => r.slug!.toLowerCase()),
        ),
    ];
    const rowsWithoutSlug = previewRows.filter((r) => r.errors.length === 0 && !r.slug);
    const allDerivedSlugs = [...new Set(rowsWithoutSlug.map((r) => normalizeSlug(r.name)))];
    const codesForNewRows = [...new Set(rowsWithoutSlug.filter((r) => r.code).map((r) => r.code!))];

    type ExistingRow = { slug: string; deleted_at: Date | null };
    const [existingBySlugs, existingByDerived, existingCodes] = await Promise.all([
        allSlugsFromFile.length > 0
            ? prisma.supplier.findMany({
                  where:  { slug: { in: allSlugsFromFile }, is_fragrance: false },
                  select: { slug: true, deleted_at: true },
              })
            : ([] as ExistingRow[]),
        allDerivedSlugs.length > 0
            ? prisma.supplier.findMany({
                  where:  { slug: { in: allDerivedSlugs }, is_fragrance: false },
                  select: { slug: true, deleted_at: true },
              })
            : ([] as ExistingRow[]),
        codesForNewRows.length > 0
            ? prisma.supplier.findMany({
                  where:  { code: { in: codesForNewRows }, is_fragrance: false },
                  select: { code: true },
              })
            : ([] as { code: string }[]),
    ]);

    const slugInDB     = new Map(existingBySlugs.map((s) => [s.slug.toLowerCase(), s]));
    const derivedInDB  = new Map(existingByDerived.map((s) => [s.slug.toLowerCase(), s]));
    const codesTakenDB = new Set(existingCodes.map((s) => s.code));

    for (const row of previewRows) {
        if (row.errors.length > 0) continue;

        if (row.slug) {
            const found = slugInDB.get(row.slug.toLowerCase());
            if (!found) {
                row.errors.push(
                    "SLUG tidak dikenal. Hapus nilai SLUG di baris ini lalu upload ulang — " +
                    "sistem akan match by NAME. Slug benar dari DB otomatis dipakai saat " +
                    "export & sheet sync berikutnya.",
                );
            } else if (found.deleted_at !== null) {
                row.warnings.push("Supplier di trash — akan di-restore saat mode update");
            }
        } else {
            const derivedSlug = normalizeSlug(row.name);
            const found = derivedInDB.get(derivedSlug.toLowerCase());
            if (!found) {
                row.warnings.push("Supplier baru — akan di-create");
                if (row.code && codesTakenDB.has(row.code)) {
                    row.errors.push("CODE sudah digunakan supplier lain");
                }
            } else {
                row.warnings.push("Supplier akan di-update");
                if (found.deleted_at !== null) {
                    row.warnings.push("Supplier di trash — akan di-restore saat mode update");
                }
            }
        }
    }
    // ── end DB slug matrix ─────────────────────────────────────────────────────
```

- [ ] **Step 7: Verify TypeScript**

```bash
rtk tsc --noEmit
```
Expected: no errors.

- [ ] **Step 8: Run tests**

```bash
bun test src/test/suppliers/import/import.service.test.ts
```
Expected: ALL pass including new 7 matrix tests.

- [ ] **Step 9: Commit**

```bash
rtk git add src/modules/application/suppliers/import/import.schema.ts \
            src/modules/application/suppliers/import/import.service.ts \
            src/test/suppliers/import/import.service.test.ts
rtk git commit -m "feat(suppliers/import): add warnings[] field + 4-case SLUG matrix + code conflict check"
```

---

### Task 2: Fragrance Import Preview Matrix

**Files:**
- Modify: `src/modules/application/suppliers/fragrance/import/import.service.ts`
- Modify: `src/test/suppliers/fragrance/import/import.service.test.ts`

**Interfaces:**
- Consumes: `SupplierImportPreviewRow.warnings` from Task 1 (auto-inherited via re-export)
- Produces: fragrance `preview()` with 4-case matrix using `is_fragrance: true`

- [ ] **Step 1: Write failing tests**

Add at end of `src/test/suppliers/fragrance/import/import.service.test.ts`:

```ts
import prisma from "../../../../config/prisma.js";

function buildFragRows(headers: string[], ...data: string[][]): string[][] {
    return [headers, ...data];
}

async function createFragSupplier(over: Record<string, unknown> = {}) {
    return prisma.supplier.create({
        data: {
            code: "FIM-0001", name: "Frag Matrix Test", slug: "frag-matrix-test",
            is_fragrance: true, currency: "IDR", source: "LOCAL", ...over,
        },
    });
}

async function cleanupFragMatrix() {
    await prisma.supplier.deleteMany({ where: { code: { startsWith: "FIM-" } } });
    await prisma.supplier.deleteMany({ where: { name: { startsWith: "Frag Matrix" } } });
    await prisma.supplier.deleteMany({ where: { name: { startsWith: "Frag Brand" } } });
}

describe("fragrance preview — SLUG matrix (DB integration)", () => {
    beforeEach(async () => {
        await cleanupFragMatrix();
        spyOn(excel, "ParseXLSX").mockRestore();
        spyOn(ImportCacheService, "save").mockResolvedValue(undefined);
    });
    afterAll(cleanupFragMatrix);

    test("case 4: SLUG tidak dikenal → error instruksi hapus SLUG", async () => {
        spyOn(excel, "ParseXLSX").mockResolvedValueOnce(buildFragRows(
            ["SLUG", "NAME", "CURRENCY", "SOURCE"],
            ["slug-frag-unknown-xyz", "PT Unknown Frag", "IDR", "LOCAL"],
        ));
        const res = await preview(Buffer.from("dummy"));
        expect(res.invalid).toBe(1);
        expect(res.rows[0]!.errors[0]).toContain("SLUG tidak dikenal");
    });

    test("case 3: SLUG valid di DB (fragrance) → clean", async () => {
        const s = await createFragSupplier({ slug: "frag-matrix-valid" });
        spyOn(excel, "ParseXLSX").mockResolvedValueOnce(buildFragRows(
            ["SLUG", "NAME", "CURRENCY", "SOURCE"],
            [s.slug, "Updated Frag", "IDR", "LOCAL"],
        ));
        const res = await preview(Buffer.from("dummy"));
        expect(res.valid).toBe(1);
        expect(res.rows[0]!.warnings).toHaveLength(0);
        expect(res.rows[0]!.errors).toHaveLength(0);
    });

    test("case 2: no SLUG, derived ada (fragrance) → warning 'akan di-update'", async () => {
        await createFragSupplier({ name: "Frag Matrix Derived", slug: "frag-matrix-derived" });
        spyOn(excel, "ParseXLSX").mockResolvedValueOnce(buildFragRows(
            ["NAME", "CURRENCY", "SOURCE"],
            ["Frag Matrix Derived", "IDR", "LOCAL"],
        ));
        const res = await preview(Buffer.from("dummy"));
        expect(res.rows[0]!.warnings[0]).toContain("akan di-update");
    });

    test("case 1: no SLUG, derived tidak ada → warning 'akan di-create'", async () => {
        spyOn(excel, "ParseXLSX").mockResolvedValueOnce(buildFragRows(
            ["NAME", "CURRENCY", "SOURCE"],
            ["Frag Brand New Unique", "IDR", "LOCAL"],
        ));
        const res = await preview(Buffer.from("dummy"));
        expect(res.rows[0]!.warnings[0]).toContain("akan di-create");
    });

    test("non-fragrance supplier dengan slug sama → case 4 error (polarity guard)", async () => {
        await prisma.supplier.create({
            data: {
                code: "FIM-NONFRAG", name: "Nonfrag Guard", slug: "frag-matrix-nonfrag-guard",
                is_fragrance: false, currency: "IDR", source: "LOCAL",
            },
        });
        spyOn(excel, "ParseXLSX").mockResolvedValueOnce(buildFragRows(
            ["SLUG", "NAME", "CURRENCY", "SOURCE"],
            ["frag-matrix-nonfrag-guard", "Nonfrag Guard", "IDR", "LOCAL"],
        ));
        const res = await preview(Buffer.from("dummy"));
        expect(res.rows[0]!.errors[0]).toContain("SLUG tidak dikenal");
        await prisma.supplier.deleteMany({ where: { code: "FIM-NONFRAG" } });
    });

    test("valid row punya field warnings array", async () => {
        spyOn(excel, "ParseXLSX").mockResolvedValueOnce(buildFragRows(
            ["NAME", "CURRENCY", "SOURCE"],
            ["Frag Z New Unique", "IDR", "LOCAL"],
        ));
        const res = await preview(Buffer.from("dummy"));
        expect(Array.isArray(res.rows[0]!.warnings)).toBe(true);
    });
});
```

- [ ] **Step 2: Run — verify fail**

```bash
bun test src/test/suppliers/fragrance/import/import.service.test.ts --test-name-pattern="SLUG matrix"
```
Expected: fail (no warnings in push, no matrix logic).

- [ ] **Step 3: Apply identical changes to fragrance import.service.ts**

In `src/modules/application/suppliers/fragrance/import/import.service.ts`:

**3a.** Add import after existing imports:
```ts
import { normalizeSlug } from "../../../../../lib/utils/normalize-slug.js";
```

**3b.** Add `warnings: []` to both `previewRows.push()` calls (same positions as Task 1 Step 5).

**3c.** After the DB phone validation block and BEFORE `const totalCount`, add the matrix block (identical to Task 1 Step 6, but with `is_fragrance: true` in all three `findMany` queries):

```ts
    // ── DB slug matrix ────────────────────────────────────────────────────────
    const allSlugsFromFile = [
        ...new Set(
            previewRows
                .filter((r) => r.errors.length === 0 && r.slug)
                .map((r) => r.slug!.toLowerCase()),
        ),
    ];
    const rowsWithoutSlug = previewRows.filter((r) => r.errors.length === 0 && !r.slug);
    const allDerivedSlugs = [...new Set(rowsWithoutSlug.map((r) => normalizeSlug(r.name)))];
    const codesForNewRows = [...new Set(rowsWithoutSlug.filter((r) => r.code).map((r) => r.code!))];

    type ExistingRow = { slug: string; deleted_at: Date | null };
    const [existingBySlugs, existingByDerived, existingCodes] = await Promise.all([
        allSlugsFromFile.length > 0
            ? prisma.supplier.findMany({
                  where:  { slug: { in: allSlugsFromFile }, is_fragrance: true },
                  select: { slug: true, deleted_at: true },
              })
            : ([] as ExistingRow[]),
        allDerivedSlugs.length > 0
            ? prisma.supplier.findMany({
                  where:  { slug: { in: allDerivedSlugs }, is_fragrance: true },
                  select: { slug: true, deleted_at: true },
              })
            : ([] as ExistingRow[]),
        codesForNewRows.length > 0
            ? prisma.supplier.findMany({
                  where:  { code: { in: codesForNewRows }, is_fragrance: true },
                  select: { code: true },
              })
            : ([] as { code: string }[]),
    ]);

    const slugInDB     = new Map(existingBySlugs.map((s) => [s.slug.toLowerCase(), s]));
    const derivedInDB  = new Map(existingByDerived.map((s) => [s.slug.toLowerCase(), s]));
    const codesTakenDB = new Set(existingCodes.map((s) => s.code));

    for (const row of previewRows) {
        if (row.errors.length > 0) continue;

        if (row.slug) {
            const found = slugInDB.get(row.slug.toLowerCase());
            if (!found) {
                row.errors.push(
                    "SLUG tidak dikenal. Hapus nilai SLUG di baris ini lalu upload ulang — " +
                    "sistem akan match by NAME. Slug benar dari DB otomatis dipakai saat " +
                    "export & sheet sync berikutnya.",
                );
            } else if (found.deleted_at !== null) {
                row.warnings.push("Supplier di trash — akan di-restore saat mode update");
            }
        } else {
            const derivedSlug = normalizeSlug(row.name);
            const found = derivedInDB.get(derivedSlug.toLowerCase());
            if (!found) {
                row.warnings.push("Supplier baru — akan di-create");
                if (row.code && codesTakenDB.has(row.code)) {
                    row.errors.push("CODE sudah digunakan supplier lain");
                }
            } else {
                row.warnings.push("Supplier akan di-update");
                if (found.deleted_at !== null) {
                    row.warnings.push("Supplier di trash — akan di-restore saat mode update");
                }
            }
        }
    }
    // ── end DB slug matrix ─────────────────────────────────────────────────────
```

- [ ] **Step 4: Verify TypeScript + run tests**

```bash
rtk tsc --noEmit
bun test src/test/suppliers/fragrance/import/import.service.test.ts
```
Expected: both clean, ALL pass.

- [ ] **Step 5: Commit**

```bash
rtk git add src/modules/application/suppliers/fragrance/import/import.service.ts \
            src/test/suppliers/fragrance/import/import.service.test.ts
rtk git commit -m "feat(suppliers/fragrance/import): add 4-case SLUG matrix + code conflict check"
```

---

### Task 3: Non-Fragrance Sheet Resync-All

**Files:**
- Modify: `src/modules/application/suppliers/sheet/sheet.schema.ts`
- Modify: `src/modules/application/suppliers/sheet/sheet.queue.ts`
- Modify: `src/modules/application/suppliers/sheet/sheet.service.ts`
- Modify: `src/modules/application/suppliers/sheet/sheet.worker.ts`
- Modify: `src/modules/application/suppliers/sheet/sheet.controller.ts`
- Modify: `src/modules/application/suppliers/sheet/sheet.route.ts`
- Modify: `src/test/suppliers/sheet/sheet.service.resync.test.ts`
- Modify: `src/test/suppliers/sheet/sheet.worker.test.ts`
- Modify: `src/test/suppliers/sheet/sheet.route.test.ts`

**Interfaces:**
- Produces: `enqueueSupplierSheetResyncAll(): Promise<"queued"|"already_running"|"disabled">` — consumed by Task 5
- Produces: `RESYNC_ALL_JOB_ID = "supplier-sheet-resync-all"` — consumed by Task 5
- Produces: `POST /api/app/suppliers/sheet/resync-all` (202/409/503/403)
- Produces: `GET /api/app/suppliers/sheet/resync-all/status` (200/404/403)

- [ ] **Step 1: Replace sheet.schema.ts**

Full replacement of `src/modules/application/suppliers/sheet/sheet.schema.ts`:

```ts
import { z } from "zod";

// Full union including resync_all — BullMQ job payload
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
    z.object({
        action: z.literal("resync_all"),
    }),
]);
export type SupplierSheetSyncJobDTO = z.infer<typeof SupplierSheetSyncJobSchema>;

// Narrowed union for handle() — excludes resync_all (no supplierId on that variant)
export const SupplierSheetRecordSyncJobSchema = z.discriminatedUnion("action", [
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
export type SupplierSheetRecordSyncJobDTO = z.infer<typeof SupplierSheetRecordSyncJobSchema>;

export const ParamSupplierSheetSchema = z.object({
    slug: z.string().trim().min(1, "Slug supplier tidak valid"),
});
export type ParamSupplierSheetDTO = z.input<typeof ParamSupplierSheetSchema>;

export type SupplierResyncAllProgress = {
    synced:  number;
    total:   number;
    percent: number;
};

export type ResponseEnqueueSupplierSheetSyncDTO = {
    slug:  string;
    jobId: string;
    state: "queued";
};

export type ResponseResyncFailedSupplierSheetDTO = {
    enqueued: number;
    total:    number;
};

export const ResponseResyncAllSupplierSheetSchema = z.object({
    jobId: z.string(),
    state: z.string(),
});
export type ResponseResyncAllSupplierSheetDTO = z.infer<typeof ResponseResyncAllSupplierSheetSchema>;

export const ResponseSupplierSheetResyncAllStatusSchema = z.object({
    jobId:   z.string(),
    state:   z.string(),
    synced:  z.number(),
    total:   z.number(),
    percent: z.number(),
});
export type ResponseSupplierSheetResyncAllStatusDTO = z.infer<typeof ResponseSupplierSheetResyncAllStatusSchema>;
```

- [ ] **Step 2: Replace sheet.queue.ts**

Full replacement of `src/modules/application/suppliers/sheet/sheet.queue.ts`:

```ts
import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../config/queue.js";
import { env } from "../../../../config/env.js";
import { logger } from "../../../../lib/logger.js";
import type { SupplierSheetSyncJobDTO, SupplierSheetRecordSyncJobDTO } from "./sheet.schema.js";

export const RESYNC_ALL_JOB_ID = "supplier-sheet-resync-all";

let _queue: Queue<SupplierSheetSyncJobDTO> | undefined;

export function getQueue(): Queue<SupplierSheetSyncJobDTO> {
    if (!_queue)
        _queue = new Queue<SupplierSheetSyncJobDTO>(QUEUES.SUPPLIER_SHEET_SYNC, { connection: bullConnection });
    return _queue;
}

export async function enqueueSupplierSheetSync(payload: SupplierSheetRecordSyncJobDTO): Promise<void> {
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

export async function enqueueSupplierSheetResyncAll(): Promise<"queued" | "already_running" | "disabled"> {
    if (!env.SUPPLIER_SHEET_SYNC_ENABLED) return "disabled";
    try {
        const queue    = getQueue();
        const existing = await queue.getJob(RESYNC_ALL_JOB_ID);
        if (existing) {
            const state = await existing.getState();
            if (state === "waiting" || state === "active" || state === "delayed") return "already_running";
            await existing.remove();
        }
        await queue.add("sync", { action: "resync_all" }, {
            jobId:            RESYNC_ALL_JOB_ID,
            attempts:         3,
            backoff:          { type: "exponential", delay: 5000 },
            removeOnComplete: { age: 3600 },
            removeOnFail:     { age: 3600 },
        });
        return "queued";
    } catch (err) {
        logger.error("Supplier sheet: resync-all enqueue failed", {
            error: err instanceof Error ? err.message : String(err),
        });
        return "disabled";
    }
}
```

- [ ] **Step 3: Update sheet.service.ts**

**3a.** Replace the imports block at top of `src/modules/application/suppliers/sheet/sheet.service.ts` with:

```ts
import type { Job } from "bullmq";
import prisma from "../../../../config/prisma.js";
import { env } from "../../../../config/env.js";
import { GoogleSheetsClient } from "../../../../lib/google-sheets.js";
import { logger } from "../../../../lib/logger.js";
import { ConflictError, NotFoundError, ServiceUnavailableError } from "../../../../lib/errors.js";
import {
    EXPECTED_HEADERS,
    HEADER_RANGE,
    DATA_RANGE,
    APPEND_ANCHOR,
    rowDataRange,
    supplierToRow,
    findSupplierRow,
} from "./sheet.utils.js";
import {
    enqueueSupplierSheetSync,
    enqueueSupplierSheetResyncAll,
    RESYNC_ALL_JOB_ID,
    getQueue,
} from "./sheet.queue.js";
import { chunkArray } from "../import/bulk/bulk.upsert.js";
import type {
    SupplierSheetRecordSyncJobDTO,
    SupplierResyncAllProgress,
    ResponseEnqueueSupplierSheetSyncDTO,
    ResponseResyncFailedSupplierSheetDTO,
    ResponseResyncAllSupplierSheetDTO,
    ResponseSupplierSheetResyncAllStatusDTO,
} from "./sheet.schema.js";
import type { SupplierSheetKeys } from "./sheet.utils.js";
```

**3b.** Change `handle()` parameter type (line 39):

```ts
export const handle = async (payload: SupplierSheetRecordSyncJobDTO): Promise<void> => {
```

**3c.** Append at end of file (after `resyncFailed`):

```ts
export const processResyncAll = async (job: Job): Promise<SupplierResyncAllProgress> => {
    const client    = getClient();
    const suppliers = await prisma.supplier.findMany({
        where:   { deleted_at: null, is_fragrance: false },
        orderBy: { code: "asc" },
    });
    const total = suppliers.length;

    await client.writeRange("A1:H1", [EXPECTED_HEADERS]);

    const chunks = chunkArray(suppliers, 5000);
    let synced = 0;
    for (const chunk of chunks) {
        const rows = chunk.map(supplierToRow);
        await client.writeRange(`A${synced + 2}:H${synced + rows.length + 1}`, rows);
        synced += rows.length;
        await job.updateProgress({ synced, total, percent: Math.round((synced / total) * 100) });
    }

    if (total > 0) await client.clearRange(`A${total + 2}:H`);

    await prisma.supplierSheetSyncFailure.updateMany({
        where: { resolved_at: null, is_fragrance: false },
        data:  { resolved_at: new Date() },
    });

    return { synced, total, percent: 100 };
};

export const resyncAll = async (): Promise<ResponseResyncAllSupplierSheetDTO> => {
    const result = await enqueueSupplierSheetResyncAll();
    if (result === "disabled")        throw new ServiceUnavailableError("Sheet sync nonaktif");
    if (result === "already_running") throw new ConflictError("Resync sedang berjalan");
    return { jobId: RESYNC_ALL_JOB_ID, state: "queued" };
};

export const getResyncAllStatus = async (): Promise<ResponseSupplierSheetResyncAllStatusDTO> => {
    const job = await getQueue().getJob(RESYNC_ALL_JOB_ID);
    if (!job) throw new NotFoundError("Job resync tidak ditemukan");
    const state = await job.getState();
    const p     = job.progress;
    // reason: BullMQ progress typed as unknown object
    const progress = typeof p === "object" && p !== null
        ? (p as SupplierResyncAllProgress)
        : { synced: 0, total: 0, percent: 0 };
    return { jobId: RESYNC_ALL_JOB_ID, state, ...progress };
};
```

- [ ] **Step 4: Replace sheet.worker.ts**

Full replacement of `src/modules/application/suppliers/sheet/sheet.worker.ts`:

```ts
import { Worker } from "bullmq";
import type { Job } from "bullmq";
import { bullConnection, QUEUES } from "../../../../config/queue.js";
import { handle, processResyncAll, recordFailure, resolveFailures } from "./sheet.service.js";
import { SupplierSheetSyncJobSchema } from "./sheet.schema.js";
import type { SupplierSheetSyncJobDTO } from "./sheet.schema.js";

export async function handleWorkerFailed(
    job: Job<SupplierSheetSyncJobDTO> | undefined,
    err: Error,
): Promise<void> {
    if (!job) return;
    if (job.data.action === "resync_all") return;
    const maxAttempts = job.opts.attempts ?? 3;
    if (job.attemptsMade < maxAttempts) return;
    await recordFailure(job.data, err.message ?? "Unknown error", job.attemptsMade);
}

export async function handleWorkerCompleted(job: Job<SupplierSheetSyncJobDTO>): Promise<void> {
    if (job.data.action === "resync_all") return;
    await resolveFailures(job.data.supplierId);
}

export function createSupplierSheetSyncWorker(): Worker {
    const worker = new Worker<SupplierSheetSyncJobDTO>(
        QUEUES.SUPPLIER_SHEET_SYNC,
        async (job: Job<SupplierSheetSyncJobDTO>) => {
            const payload = SupplierSheetSyncJobSchema.parse(job.data);
            if (payload.action === "resync_all") {
                return await processResyncAll(job);
            }
            await handle(payload);
        },
        { connection: bullConnection, concurrency: 1 },
    );

    worker.on("failed", (job, err) => { void handleWorkerFailed(job, err); });
    worker.on("completed", (job) => { void handleWorkerCompleted(job); });

    return worker;
}
```

- [ ] **Step 5: Update sheet.controller.ts — append handlers**

Append to `src/modules/application/suppliers/sheet/sheet.controller.ts`:

```ts
export const resyncAllHandler = async (c: Context) => {
    const data = await sheetService.resyncAll();
    await logActivity(c, "CREATE", "Trigger resync-all supplier sheet");
    return sendSuccess(c, data, 202);
};

export const getResyncAllStatusHandler = async (c: Context) => {
    const data = await sheetService.getResyncAllStatus();
    return sendSuccess(c, data);
};
```

- [ ] **Step 6: Replace sheet.route.ts**

Full replacement of `src/modules/application/suppliers/sheet/sheet.route.ts`:

```ts
import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import { ParamSupplierSheetSchema } from "./sheet.schema.js";
import {
    resyncOneHandler,
    resyncFailedHandler,
    resyncAllHandler,
    getResyncAllStatusHandler,
} from "./sheet.controller.js";
import type { RequestUser } from "../../../../types/index.js";

const sheetRoute = new Hono<{ Variables: { user: RequestUser } }>();

sheetRoute.post("/resync-failed",      requirePerm("supplier:update"), resyncFailedHandler);
sheetRoute.post("/resync-all",         requirePerm("supplier:update"), resyncAllHandler);
sheetRoute.get( "/resync-all/status",  requirePerm("supplier:update"), getResyncAllStatusHandler);
sheetRoute.post("/resync/:slug",       requirePerm("supplier:update"), validate("param", ParamSupplierSheetSchema), resyncOneHandler);

export default sheetRoute;
```

- [ ] **Step 7: Verify TypeScript**

```bash
rtk tsc --noEmit
```
Expected: no errors.

- [ ] **Step 8: Add processResyncAll + resyncAll + getResyncAllStatus tests**

Add to `src/test/suppliers/sheet/sheet.service.resync.test.ts` — add at top of file (after existing imports):

```ts
import { GoogleSheetsClient } from "../../../lib/google-sheets.js";
import * as sheetQueueModule from "../../../modules/application/suppliers/sheet/sheet.queue.js";
import { processResyncAll, resyncAll, getResyncAllStatus } from "../../../modules/application/suppliers/sheet/sheet.service.js";

const writeRangeSpy = spyOn(GoogleSheetsClient.prototype, "writeRange").mockResolvedValue(undefined);
const clearRangeSpy = spyOn(GoogleSheetsClient.prototype, "clearRange").mockResolvedValue(undefined);
```

Add new describe blocks at end of file:

```ts
describe("processResyncAll", () => {
    let s: Awaited<ReturnType<typeof createSupplier>>;

    beforeEach(async () => {
        await cleanup();
        writeRangeSpy.mockClear();
        clearRangeSpy.mockClear();
        s = await createSupplier({ code: "SRS-RA-0001", name: "Resync All Test", slug: "srs-resync-all-test" });
    });

    test("writeRange A1:H1 (header) dipanggil pertama", async () => {
        await processResyncAll({ updateProgress: async () => {} } as any);
        expect(writeRangeSpy.mock.calls[0]![0]).toBe("A1:H1");
    });

    test("col A row data = supplier.slug", async () => {
        await processResyncAll({ updateProgress: async () => {} } as any);
        const [[, dataValues]] = writeRangeSpy.mock.calls.slice(1) as [[string, string[][]]];
        expect(dataValues[0]![0]).toBe(s.slug);
    });

    test("updateProgress last call percent=100", async () => {
        const progress: unknown[] = [];
        await processResyncAll({ updateProgress: async (p: unknown) => { progress.push(p); } } as any);
        expect((progress.at(-1) as { percent: number }).percent).toBe(100);
    });

    test("clearRange dipanggil A{total+2}:H", async () => {
        await processResyncAll({ updateProgress: async () => {} } as any);
        // total=1 → data at A2:H2 → clear A3:H
        expect(clearRangeSpy.mock.calls[0]![0]).toBe("A3:H");
    });

    test("resolve open failures is_fragrance:false", async () => {
        await prisma.supplierSheetSyncFailure.create({
            data: { supplier_id: s.id, is_fragrance: false, action: "upsert",
                    error_message: "x", attempt_count: 3, last_attempted_at: new Date() },
        });
        await processResyncAll({ updateProgress: async () => {} } as any);
        const f = await prisma.supplierSheetSyncFailure.findFirst({ where: { supplier_id: s.id } });
        expect(f!.resolved_at).not.toBeNull();
    });
});

describe("resyncAll service", () => {
    test("503 saat sync disabled", async () => {
        (env as { SUPPLIER_SHEET_SYNC_ENABLED: boolean }).SUPPLIER_SHEET_SYNC_ENABLED = false;
        await expect(resyncAll()).rejects.toMatchObject({ statusCode: 503 });
        (env as { SUPPLIER_SHEET_SYNC_ENABLED: boolean }).SUPPLIER_SHEET_SYNC_ENABLED = true;
    });

    test("409 saat already_running", async () => {
        const spy = spyOn(sheetQueueModule, "enqueueSupplierSheetResyncAll").mockResolvedValueOnce("already_running");
        await expect(resyncAll()).rejects.toMatchObject({ statusCode: 409 });
        spy.mockRestore();
    });

    test("happy path → { jobId, state: 'queued' }", async () => {
        const spy = spyOn(sheetQueueModule, "enqueueSupplierSheetResyncAll").mockResolvedValueOnce("queued");
        const result = await resyncAll();
        expect(result.state).toBe("queued");
        expect(result.jobId).toBe("supplier-sheet-resync-all");
        spy.mockRestore();
    });
});

describe("getResyncAllStatus service", () => {
    test("404 saat job tidak ada", async () => {
        await expect(getResyncAllStatus()).rejects.toMatchObject({ statusCode: 404 });
    });
});
```

- [ ] **Step 9: Add worker guard test**

Add to `src/test/suppliers/sheet/sheet.worker.test.ts`:

```ts
test("handleWorkerFailed: resync_all job → no failure record (guard)", async () => {
    const job = {
        data:         { action: "resync_all" },
        attemptsMade: 3,
        opts:         { attempts: 3 },
    } as any;
    await handleWorkerFailed(job, new Error("bulk error"));
    expect(await prisma.supplierSheetSyncFailure.count({ where: { supplier_id: 424242 } })).toBe(0);
});
```

- [ ] **Step 10: Run service + worker tests**

```bash
bun test src/test/suppliers/sheet/sheet.service.resync.test.ts
bun test src/test/suppliers/sheet/sheet.worker.test.ts
```
Expected: ALL pass.

- [ ] **Step 11: Add route tests**

In `src/test/suppliers/sheet/sheet.route.test.ts`, add:

At top with existing spies:
```ts
import { ConflictError } from "../../../lib/errors.js";
const resyncAllSpy          = spyOn(sheetService, "resyncAll");
const getResyncAllStatusSpy = spyOn(sheetService, "getResyncAllStatus");
```

In `afterEach`: add `resyncAllSpy.mockReset(); getResyncAllStatusSpy.mockReset();`
In `afterAll`: add `resyncAllSpy.mockRestore(); getResyncAllStatusSpy.mockRestore();`

Add describe blocks:

```ts
describe("POST /api/app/suppliers/sheet/resync-all", () => {
    test("202 happy path", async () => {
        resyncAllSpy.mockImplementation(async () => ({ jobId: "supplier-sheet-resync-all", state: "queued" }));
        const res = await app.request("/api/app/suppliers/sheet/resync-all", { method: "POST", headers: auth(superToken) });
        expect(res.status).toBe(202);
        const body = await res.json() as { data: { state: string } };
        expect(body.data.state).toBe("queued");
    });

    test("409 sudah berjalan", async () => {
        resyncAllSpy.mockImplementation(async () => { throw new ConflictError("Resync sedang berjalan"); });
        const res = await app.request("/api/app/suppliers/sheet/resync-all", { method: "POST", headers: auth(superToken) });
        expect(res.status).toBe(409);
    });

    test("503 sync disabled", async () => {
        resyncAllSpy.mockImplementation(async () => { throw new ServiceUnavailableError("Sheet sync nonaktif"); });
        const res = await app.request("/api/app/suppliers/sheet/resync-all", { method: "POST", headers: auth(superToken) });
        expect(res.status).toBe(503);
    });

    test("403 tanpa perm", async () => {
        const res = await app.request("/api/app/suppliers/sheet/resync-all", { method: "POST", headers: auth(noPermToken) });
        expect(res.status).toBe(403);
    });

    test("401 tanpa token", async () => {
        const res = await app.request("/api/app/suppliers/sheet/resync-all", { method: "POST" });
        expect(res.status).toBe(401);
    });
});

describe("GET /api/app/suppliers/sheet/resync-all/status", () => {
    test("200 dengan progress", async () => {
        getResyncAllStatusSpy.mockImplementation(async () => ({
            jobId: "supplier-sheet-resync-all", state: "active", synced: 5, total: 10, percent: 50,
        }));
        const res = await app.request("/api/app/suppliers/sheet/resync-all/status", { method: "GET", headers: auth(superToken) });
        expect(res.status).toBe(200);
        const body = await res.json() as { data: { synced: number; percent: number } };
        expect(body.data.synced).toBe(5);
        expect(body.data.percent).toBe(50);
    });

    test("404 job tidak ada", async () => {
        getResyncAllStatusSpy.mockImplementation(async () => { throw new NotFoundError("Job resync tidak ditemukan"); });
        const res = await app.request("/api/app/suppliers/sheet/resync-all/status", { method: "GET", headers: auth(superToken) });
        expect(res.status).toBe(404);
    });

    test("403 tanpa perm", async () => {
        const res = await app.request("/api/app/suppliers/sheet/resync-all/status", { method: "GET", headers: auth(noPermToken) });
        expect(res.status).toBe(403);
    });
});
```

- [ ] **Step 12: Run all route tests**

```bash
bun test src/test/suppliers/sheet/sheet.route.test.ts
```
Expected: ALL pass.

- [ ] **Step 13: Run full sheet suite**

```bash
bun test src/test/suppliers/sheet/
```
Expected: ALL pass, zero failures.

- [ ] **Step 14: Commit**

```bash
rtk git add src/modules/application/suppliers/sheet/ src/test/suppliers/sheet/
rtk git commit -m "feat(suppliers/sheet): add resync-all endpoint + processResyncAll + worker resync_all guard"
```

---

### Task 4: Fragrance Sheet Resync-All

**Files:**
- Modify: `src/modules/application/suppliers/fragrance/sheet/sheet.schema.ts`
- Modify: `src/modules/application/suppliers/fragrance/sheet/sheet.queue.ts`
- Modify: `src/modules/application/suppliers/fragrance/sheet/sheet.service.ts`
- Modify: `src/modules/application/suppliers/fragrance/sheet/sheet.worker.ts`
- Modify: `src/modules/application/suppliers/fragrance/sheet/sheet.controller.ts`
- Modify: `src/modules/application/suppliers/fragrance/sheet/sheet.route.ts`
- Modify: `src/test/suppliers/fragrance/sheet/sheet.service.resync.test.ts`
- Modify: `src/test/suppliers/fragrance/sheet/sheet.worker.test.ts`
- Modify: `src/test/suppliers/fragrance/sheet/sheet.route.test.ts`

**Interfaces:**
- Produces: `enqueueSupplierFragranceSheetResyncAll()` — consumed by Task 5
- Produces: `RESYNC_ALL_JOB_ID = "supplier-fragrance-sheet-resync-all"` in fragrance queue
- Produces: `POST /api/app/suppliers/fragrance/sheet/resync-all`
- Produces: `GET /api/app/suppliers/fragrance/sheet/resync-all/status`

- [ ] **Step 1: Replace fragrance/sheet/sheet.schema.ts**

Full replacement of `src/modules/application/suppliers/fragrance/sheet/sheet.schema.ts`:

```ts
// Re-exports supplier sheet schema — review setiap kali ../../sheet/sheet.schema.ts berubah.
export {
    SupplierSheetSyncJobSchema              as SupplierFragranceSheetSyncJobSchema,
    SupplierSheetRecordSyncJobSchema        as SupplierFragranceSheetRecordSyncJobSchema,
    type SupplierSheetSyncJobDTO            as SupplierFragranceSheetSyncJobDTO,
    type SupplierSheetRecordSyncJobDTO      as SupplierFragranceSheetRecordSyncJobDTO,
    type SupplierResyncAllProgress          as SupplierFragranceResyncAllProgress,
    ParamSupplierSheetSchema                as ParamSupplierFragranceSheetSchema,
    type ParamSupplierSheetDTO              as ParamSupplierFragranceSheetDTO,
    type ResponseEnqueueSupplierSheetSyncDTO         as ResponseEnqueueSupplierFragranceSheetSyncDTO,
    type ResponseResyncFailedSupplierSheetDTO        as ResponseResyncFailedSupplierFragranceSheetDTO,
    ResponseResyncAllSupplierSheetSchema             as ResponseResyncAllSupplierFragranceSheetSchema,
    type ResponseResyncAllSupplierSheetDTO           as ResponseResyncAllSupplierFragranceSheetDTO,
    ResponseSupplierSheetResyncAllStatusSchema       as ResponseSupplierFragranceSheetResyncAllStatusSchema,
    type ResponseSupplierSheetResyncAllStatusDTO     as ResponseSupplierFragranceSheetResyncAllStatusDTO,
} from "../../sheet/sheet.schema.js";
```

- [ ] **Step 2: Replace fragrance/sheet/sheet.queue.ts**

Full replacement of `src/modules/application/suppliers/fragrance/sheet/sheet.queue.ts`:

```ts
import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../config/queue.js";
import { env } from "../../../../../config/env.js";
import { logger } from "../../../../../lib/logger.js";
import type { SupplierFragranceSheetSyncJobDTO, SupplierFragranceSheetRecordSyncJobDTO } from "./sheet.schema.js";

export const RESYNC_ALL_JOB_ID = "supplier-fragrance-sheet-resync-all";

let _queue: Queue<SupplierFragranceSheetSyncJobDTO> | undefined;

export function getQueue(): Queue<SupplierFragranceSheetSyncJobDTO> {
    if (!_queue)
        _queue = new Queue<SupplierFragranceSheetSyncJobDTO>(QUEUES.SUPPLIER_FRAGRANCE_SHEET_SYNC, { connection: bullConnection });
    return _queue;
}

export async function enqueueSupplierFragranceSheetSync(payload: SupplierFragranceSheetRecordSyncJobDTO): Promise<void> {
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

export async function enqueueSupplierFragranceSheetResyncAll(): Promise<"queued" | "already_running" | "disabled"> {
    if (!env.SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED) return "disabled";
    try {
        const queue    = getQueue();
        const existing = await queue.getJob(RESYNC_ALL_JOB_ID);
        if (existing) {
            const state = await existing.getState();
            if (state === "waiting" || state === "active" || state === "delayed") return "already_running";
            await existing.remove();
        }
        await queue.add("sync", { action: "resync_all" }, {
            jobId:            RESYNC_ALL_JOB_ID,
            attempts:         3,
            backoff:          { type: "exponential", delay: 5000 },
            removeOnComplete: { age: 3600 },
            removeOnFail:     { age: 3600 },
        });
        return "queued";
    } catch (err) {
        logger.error("Supplier fragrance sheet: resync-all enqueue failed", {
            error: err instanceof Error ? err.message : String(err),
        });
        return "disabled";
    }
}
```

- [ ] **Step 3: Update fragrance/sheet/sheet.service.ts**

**3a.** Replace imports block at top of `src/modules/application/suppliers/fragrance/sheet/sheet.service.ts`:

```ts
import type { Job } from "bullmq";
import prisma from "../../../../../config/prisma.js";
import { env } from "../../../../../config/env.js";
import { GoogleSheetsClient } from "../../../../../lib/google-sheets.js";
import { logger } from "../../../../../lib/logger.js";
import { ConflictError, NotFoundError, ServiceUnavailableError } from "../../../../../lib/errors.js";
import {
    EXPECTED_HEADERS,
    HEADER_RANGE,
    DATA_RANGE,
    APPEND_ANCHOR,
    rowDataRange,
    supplierToRow,
    findSupplierRow,
} from "../../sheet/sheet.utils.js";
import {
    enqueueSupplierFragranceSheetSync,
    enqueueSupplierFragranceSheetResyncAll,
    RESYNC_ALL_JOB_ID,
    getQueue,
} from "./sheet.queue.js";
import { chunkArray } from "../import/bulk/bulk.upsert.js";
import type {
    SupplierFragranceSheetRecordSyncJobDTO,
    SupplierFragranceResyncAllProgress,
    ResponseEnqueueSupplierFragranceSheetSyncDTO,
    ResponseResyncFailedSupplierFragranceSheetDTO,
    ResponseResyncAllSupplierFragranceSheetDTO,
    ResponseSupplierFragranceSheetResyncAllStatusDTO,
} from "./sheet.schema.js";
import type { SupplierSheetKeys } from "../../sheet/sheet.utils.js";
```

**3b.** Change `handle()` parameter type (line 39):
```ts
export const handle = async (payload: SupplierFragranceSheetRecordSyncJobDTO): Promise<void> => {
```

**3c.** Append at end of file (after `resyncFailed`):

```ts
export const processResyncAll = async (job: Job): Promise<SupplierFragranceResyncAllProgress> => {
    const client    = getClient();
    const suppliers = await prisma.supplier.findMany({
        where:   { deleted_at: null, is_fragrance: true },
        orderBy: { code: "asc" },
    });
    const total = suppliers.length;

    await client.writeRange("A1:H1", [EXPECTED_HEADERS]);

    const chunks = chunkArray(suppliers, 5000);
    let synced = 0;
    for (const chunk of chunks) {
        const rows = chunk.map(supplierToRow);
        await client.writeRange(`A${synced + 2}:H${synced + rows.length + 1}`, rows);
        synced += rows.length;
        await job.updateProgress({ synced, total, percent: Math.round((synced / total) * 100) });
    }

    if (total > 0) await client.clearRange(`A${total + 2}:H`);

    await prisma.supplierSheetSyncFailure.updateMany({
        where: { resolved_at: null, is_fragrance: true },
        data:  { resolved_at: new Date() },
    });

    return { synced, total, percent: 100 };
};

export const resyncAll = async (): Promise<ResponseResyncAllSupplierFragranceSheetDTO> => {
    const result = await enqueueSupplierFragranceSheetResyncAll();
    if (result === "disabled")        throw new ServiceUnavailableError("Sheet sync nonaktif");
    if (result === "already_running") throw new ConflictError("Resync sedang berjalan");
    return { jobId: RESYNC_ALL_JOB_ID, state: "queued" };
};

export const getResyncAllStatus = async (): Promise<ResponseSupplierFragranceSheetResyncAllStatusDTO> => {
    const job = await getQueue().getJob(RESYNC_ALL_JOB_ID);
    if (!job) throw new NotFoundError("Job resync tidak ditemukan");
    const state = await job.getState();
    const p     = job.progress;
    // reason: BullMQ progress typed as unknown object
    const progress = typeof p === "object" && p !== null
        ? (p as SupplierFragranceResyncAllProgress)
        : { synced: 0, total: 0, percent: 0 };
    return { jobId: RESYNC_ALL_JOB_ID, state, ...progress };
};
```

- [ ] **Step 4: Replace fragrance/sheet/sheet.worker.ts**

Full replacement of `src/modules/application/suppliers/fragrance/sheet/sheet.worker.ts`:

```ts
import { Worker } from "bullmq";
import type { Job } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../config/queue.js";
import { handle, processResyncAll, recordFailure, resolveFailures } from "./sheet.service.js";
import { SupplierFragranceSheetSyncJobSchema } from "./sheet.schema.js";
import type { SupplierFragranceSheetSyncJobDTO } from "./sheet.schema.js";

export async function handleWorkerFailed(
    job: Job<SupplierFragranceSheetSyncJobDTO> | undefined,
    err: Error,
): Promise<void> {
    if (!job) return;
    if (job.data.action === "resync_all") return;
    const maxAttempts = job.opts.attempts ?? 3;
    if (job.attemptsMade < maxAttempts) return;
    await recordFailure(job.data, err.message ?? "Unknown error", job.attemptsMade);
}

export async function handleWorkerCompleted(job: Job<SupplierFragranceSheetSyncJobDTO>): Promise<void> {
    if (job.data.action === "resync_all") return;
    await resolveFailures(job.data.supplierId);
}

export function createSupplierFragranceSheetSyncWorker(): Worker {
    const worker = new Worker<SupplierFragranceSheetSyncJobDTO>(
        QUEUES.SUPPLIER_FRAGRANCE_SHEET_SYNC,
        async (job: Job<SupplierFragranceSheetSyncJobDTO>) => {
            const payload = SupplierFragranceSheetSyncJobSchema.parse(job.data);
            if (payload.action === "resync_all") {
                return await processResyncAll(job);
            }
            await handle(payload);
        },
        { connection: bullConnection, concurrency: 1 },
    );

    worker.on("failed", (job, err) => { void handleWorkerFailed(job, err); });
    worker.on("completed", (job) => { void handleWorkerCompleted(job); });

    return worker;
}
```

- [ ] **Step 5: Update fragrance/sheet/sheet.controller.ts — append handlers**

Append to `src/modules/application/suppliers/fragrance/sheet/sheet.controller.ts`:

```ts
export const resyncAllHandler = async (c: Context) => {
    const data = await sheetService.resyncAll();
    await logActivity(c, "CREATE", "Trigger resync-all fragrance supplier sheet");
    return sendSuccess(c, data, 202);
};

export const getResyncAllStatusHandler = async (c: Context) => {
    const data = await sheetService.getResyncAllStatus();
    return sendSuccess(c, data);
};
```

- [ ] **Step 6: Replace fragrance/sheet/sheet.route.ts**

Full replacement of `src/modules/application/suppliers/fragrance/sheet/sheet.route.ts`:

```ts
import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import { ParamSupplierFragranceSheetSchema } from "./sheet.schema.js";
import {
    resyncOneHandler,
    resyncFailedHandler,
    resyncAllHandler,
    getResyncAllStatusHandler,
} from "./sheet.controller.js";
import type { RequestUser } from "../../../../../types/index.js";

const sheetRoute = new Hono<{ Variables: { user: RequestUser } }>();

sheetRoute.post("/resync-failed",     requirePerm("supplier:fragrance:update"), resyncFailedHandler);
sheetRoute.post("/resync-all",        requirePerm("supplier:fragrance:update"), resyncAllHandler);
sheetRoute.get( "/resync-all/status", requirePerm("supplier:fragrance:update"), getResyncAllStatusHandler);
sheetRoute.post("/resync/:slug",      requirePerm("supplier:fragrance:update"), validate("param", ParamSupplierFragranceSheetSchema), resyncOneHandler);

export default sheetRoute;
```

- [ ] **Step 7: Add fragrance sheet tests**

Add to `src/test/suppliers/fragrance/sheet/sheet.service.resync.test.ts`:

```ts
import { GoogleSheetsClient } from "../../../../lib/google-sheets.js";
import * as fragSheetQueueModule from "../../../../modules/application/suppliers/fragrance/sheet/sheet.queue.js";
import { processResyncAll, resyncAll, getResyncAllStatus } from "../../../../modules/application/suppliers/fragrance/sheet/sheet.service.js";

const writeRangeSpy = spyOn(GoogleSheetsClient.prototype, "writeRange").mockResolvedValue(undefined);
const clearRangeSpy = spyOn(GoogleSheetsClient.prototype, "clearRange").mockResolvedValue(undefined);

describe("fragrance processResyncAll", () => {
    let s: Awaited<ReturnType<typeof createFragrance>>;

    beforeEach(async () => {
        await cleanup();
        writeRangeSpy.mockClear();
        clearRangeSpy.mockClear();
        s = await createFragrance({ code: "FSR-RA-0001", slug: "fsr-resync-all-test" });
    });

    test("writeRange A1:H1 dipanggil pertama", async () => {
        await processResyncAll({ updateProgress: async () => {} } as any);
        expect(writeRangeSpy.mock.calls[0]![0]).toBe("A1:H1");
    });

    test("col A = supplier.slug (fragrance)", async () => {
        await processResyncAll({ updateProgress: async () => {} } as any);
        const [[, dataValues]] = writeRangeSpy.mock.calls.slice(1) as [[string, string[][]]];
        expect(dataValues[0]![0]).toBe(s.slug);
    });

    test("resolve open failures is_fragrance:true", async () => {
        await prisma.supplierSheetSyncFailure.create({
            data: { supplier_id: s.id, is_fragrance: true, action: "upsert",
                    error_message: "x", attempt_count: 3, last_attempted_at: new Date() },
        });
        await processResyncAll({ updateProgress: async () => {} } as any);
        const f = await prisma.supplierSheetSyncFailure.findFirst({ where: { supplier_id: s.id } });
        expect(f!.resolved_at).not.toBeNull();
    });
});

describe("fragrance resyncAll service", () => {
    test("503 saat sync disabled", async () => {
        (env as { SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED: boolean }).SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED = false;
        await expect(resyncAll()).rejects.toMatchObject({ statusCode: 503 });
        (env as { SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED: boolean }).SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED = true;
    });

    test("409 saat already_running", async () => {
        const spy = spyOn(fragSheetQueueModule, "enqueueSupplierFragranceSheetResyncAll").mockResolvedValueOnce("already_running");
        await expect(resyncAll()).rejects.toMatchObject({ statusCode: 409 });
        spy.mockRestore();
    });

    test("happy path → queued", async () => {
        const spy = spyOn(fragSheetQueueModule, "enqueueSupplierFragranceSheetResyncAll").mockResolvedValueOnce("queued");
        const result = await resyncAll();
        expect(result.state).toBe("queued");
        spy.mockRestore();
    });
});

describe("fragrance getResyncAllStatus", () => {
    test("404 saat job tidak ada", async () => {
        await expect(getResyncAllStatus()).rejects.toMatchObject({ statusCode: 404 });
    });
});
```

Add to `src/test/suppliers/fragrance/sheet/sheet.worker.test.ts`:

```ts
test("handleWorkerFailed: resync_all job → no failure record", async () => {
    const job = { data: { action: "resync_all" }, attemptsMade: 3, opts: { attempts: 3 } } as any;
    await handleWorkerFailed(job, new Error("bulk error"));
    // supplier_id 424242 used by existing tests — count should still be 0 for resync_all
    expect(await prisma.supplierSheetSyncFailure.count({ where: { supplier_id: 424242 } })).toBe(0);
});
```

Add to `src/test/suppliers/fragrance/sheet/sheet.route.test.ts`:

```ts
import { ConflictError } from "../../../../lib/errors.js";

// Add spies alongside existing ones:
const resyncAllSpy          = spyOn(fragSheetService, "resyncAll");
const getResyncAllStatusSpy = spyOn(fragSheetService, "getResyncAllStatus");
// Add to afterEach/afterAll.

describe("POST /api/app/suppliers/fragrance/sheet/resync-all", () => {
    test("202 happy path", async () => {
        resyncAllSpy.mockImplementation(async () => ({ jobId: "supplier-fragrance-sheet-resync-all", state: "queued" }));
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync-all", { method: "POST", headers: auth(superToken) });
        expect(res.status).toBe(202);
    });

    test("409 sudah berjalan", async () => {
        resyncAllSpy.mockImplementation(async () => { throw new ConflictError("Resync sedang berjalan"); });
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync-all", { method: "POST", headers: auth(superToken) });
        expect(res.status).toBe(409);
    });

    test("503 sync disabled", async () => {
        resyncAllSpy.mockImplementation(async () => { throw new ServiceUnavailableError("Sheet sync nonaktif"); });
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync-all", { method: "POST", headers: auth(superToken) });
        expect(res.status).toBe(503);
    });

    test("403 tanpa perm", async () => {
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync-all", { method: "POST", headers: auth(noPermToken) });
        expect(res.status).toBe(403);
    });
});

describe("GET /api/app/suppliers/fragrance/sheet/resync-all/status", () => {
    test("200 dengan progress", async () => {
        getResyncAllStatusSpy.mockImplementation(async () => ({
            jobId: "supplier-fragrance-sheet-resync-all", state: "active", synced: 3, total: 6, percent: 50,
        }));
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync-all/status", { method: "GET", headers: auth(superToken) });
        expect(res.status).toBe(200);
        const body = await res.json() as { data: { synced: number } };
        expect(body.data.synced).toBe(3);
    });

    test("404 job tidak ada", async () => {
        getResyncAllStatusSpy.mockImplementation(async () => { throw new NotFoundError("Job resync tidak ditemukan"); });
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync-all/status", { method: "GET", headers: auth(superToken) });
        expect(res.status).toBe(404);
    });
});
```

- [ ] **Step 8: Verify TypeScript + run tests**

```bash
rtk tsc --noEmit
bun test src/test/suppliers/fragrance/sheet/
```
Expected: no TS errors, ALL tests pass.

- [ ] **Step 9: Commit**

```bash
rtk git add src/modules/application/suppliers/fragrance/sheet/ src/test/suppliers/fragrance/sheet/
rtk git commit -m "feat(suppliers/fragrance/sheet): add resync-all endpoint + processResyncAll + worker guard"
```

---

### Task 5: Import Workers Auto-Trigger

**Files:**
- Modify: `src/modules/application/suppliers/import/queue/supplier-import.worker.ts`
- Modify: `src/modules/application/suppliers/fragrance/import/queue/supplier-fragrance-import.worker.ts`

**Interfaces:**
- Consumes: `enqueueSupplierSheetResyncAll` from Task 3
- Consumes: `enqueueSupplierFragranceSheetResyncAll` from Task 4

- [ ] **Step 1: Update non-fragrance import worker**

In `src/modules/application/suppliers/import/queue/supplier-import.worker.ts`:

**1a.** Add after existing imports:
```ts
import { env } from "../../../../../config/env.js";
import { enqueueSupplierSheetResyncAll } from "../../sheet/sheet.queue.js";
```

**1b.** After line `await redisClient.del(\`${PREFIX}:lock:${import_id}\`);` (line 127) and before `return {`, insert:

```ts
    if (env.SUPPLIER_SHEET_SYNC_ENABLED) {
        enqueueSupplierSheetResyncAll().catch((err: unknown) => {
            logger.warn("supplier import: gagal enqueue resync-all sheet", {
                error: err instanceof Error ? err.message : String(err),
            });
        });
    }
```

- [ ] **Step 2: Update fragrance import worker**

In `src/modules/application/suppliers/fragrance/import/queue/supplier-fragrance-import.worker.ts`:

**2a.** Add after existing imports:
```ts
import { env } from "../../../../../../config/env.js";
import { enqueueSupplierFragranceSheetResyncAll } from "../../sheet/sheet.queue.js";
```

**2b.** After line `await redisClient.del(\`${PREFIX}:lock:${import_id}\`);` (line 122) and before `return {`, insert:

```ts
    if (env.SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED) {
        enqueueSupplierFragranceSheetResyncAll().catch((err: unknown) => {
            logger.warn("supplier fragrance import: gagal enqueue resync-all sheet", {
                error: err instanceof Error ? err.message : String(err),
            });
        });
    }
```

- [ ] **Step 3: Verify TypeScript**

```bash
rtk tsc --noEmit
```
Expected: no errors.

- [ ] **Step 4: Regression — existing import tests still pass**

```bash
bun test src/test/suppliers/import/import.service.test.ts
bun test src/test/suppliers/fragrance/import/import.service.test.ts
```
Expected: ALL pass.

- [ ] **Step 5: Commit**

```bash
rtk git add src/modules/application/suppliers/import/queue/supplier-import.worker.ts \
            src/modules/application/suppliers/fragrance/import/queue/supplier-fragrance-import.worker.ts
rtk git commit -m "feat(suppliers/import): auto-trigger sheet resync-all after import success (fire-and-forget)"
```

---

### Task 6: Regression Gate

- [ ] **Step 1: Full suppliers test suite**

```bash
bun test src/test/suppliers/
```
Expected: ALL pass, zero failures.

- [ ] **Step 2: TypeScript final**

```bash
rtk tsc --noEmit
```
Expected: no errors.

- [ ] **Step 3: Verify branch commits**

```bash
rtk git log --oneline -6
```
Expected: 5 feature commits on `feature/suppliers-fg-alignment`.
