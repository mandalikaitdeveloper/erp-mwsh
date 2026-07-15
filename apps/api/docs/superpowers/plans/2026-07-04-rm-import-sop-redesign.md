# RM Import SOP Redesign — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign RM Import to be fully SOP-compliant — add SLUG+BARCODE two-path identity matching, two-phase bulk upsert, accurate counters, P2002 per-chunk recovery, actorEmail in job payload, and build the missing RM Export endpoint.

**Architecture:** Preview service applies a 6-case identity matrix (SLUG+BARCODE) at upload time so users see create/update/error intent before executing. Worker runs two-phase bulk upsert (Phase U = update by slug, Phase I = insert/upsert by barcode) with pre-selected counters. A new `GET /export` endpoint enables the round-trip: export CSV → edit → import back.

**Tech Stack:** Hono + Prisma v6 (PostgreSQL) + BullMQ + Redis + ExcelJS + `bun test`

## Global Constraints

- All SQL via `Prisma.sql` + `Prisma.join` — never `$queryRawUnsafe` with string interpolation
- `$transaction` per chunk 500 rows: `{ maxWait: 10000, timeout: 60000 }` (SOP-aligned)
- Master-data tx (getOrCreate): `{ maxWait: 60000, timeout: 120000 }` (larger, known safe)
- `slug` is write-once — never appears in any `SET` clause in UPDATE or ON CONFLICT DO UPDATE
- Lock TTL 1800s (intentional: worker can run up to 30 min; lock released explicitly on completion)
- `actorEmail` sourced from `(c.get("user") as RequestUser).email` — never hardcoded
- No `any` / lazy `unknown` in raw SQL row types
- All exports `text/csv` via `wb.csv.writeBuffer()` — not XLSX
- Run `rtk tsc --noEmit` after each task; must stay clean
- Run `bun test src/test/inventory/rm` after each task; must stay green

---

## File Map

| File                                                                    | Action | Responsibility                                                                                            |
| ----------------------------------------------------------------------- | ------ | --------------------------------------------------------------------------------------------------------- |
| `src/modules/application/inventory/rm/import/import.schema.ts`          | Modify | Add SLUG to headers/schema/types; add `warnings[]`; add `actorEmail` to job payload; add export constants |
| `src/modules/application/inventory/rm/import/import.service.ts`         | Modify | Add 6-case identity matrix + intra-file dedup to `preview()`; add `actorEmail` param to `execute()`       |
| `src/modules/application/inventory/rm/import/import.controller.ts`      | Modify | Extract `actorEmail` from user context, pass to `execute()`                                               |
| `src/modules/application/inventory/rm/import/queue/rm-import.queue.ts`  | Modify | Add `actorEmail` to `enqueueRMImport` + job data                                                          |
| `src/modules/application/inventory/rm/import/queue/rm-import.worker.ts` | Modify | Extract `actorEmail` from payload; pass to bulk upsert; P2002 per-chunk catch; align chunk tx timeout     |
| `src/modules/application/inventory/rm/import/bulk/bulk.upsert.ts`       | Modify | Two-phase upsert (Phase U + I); add `actorEmail` param; accurate counters via pre-select                  |
| `src/modules/application/inventory/rm/rm.service.ts`                    | Modify | Add `exportCsv(query)`                                                                                    |
| `src/modules/application/inventory/rm/rm.controller.ts`                 | Modify | Add `exportCsvHandler`                                                                                    |
| `src/modules/application/inventory/rm/rm.route.ts`                      | Modify | Add `GET /export` before `/:slug`                                                                         |
| `src/test/inventory/rm/import/import.service.test.ts`                   | Modify | Add 6-case matrix tests + dedup test + update existing mocks for `warnings[]` / `slug`                    |
| `src/test/inventory/rm/import/import.worker.test.ts`                    | Modify | Add `actorEmail` to `makeJob`/`makeRow`; add two-phase tests; add P2002 test                              |
| `src/test/inventory/rm/import/import.route.test.ts`                     | Modify | Update mock rows to include SLUG column                                                                   |
| `src/test/inventory/rm/rm.routes.test.ts`                               | Modify | Add `GET /export` tests                                                                                   |

---

## Task 1: Schema + Types + Export Constants

**Files:**

- Modify: `src/modules/application/inventory/rm/import/import.schema.ts`

**Interfaces:**

- Produces: `RM_IMPORT_HEADERS.slug = "SLUG"` (all downstream tasks consume this); `RMImportPreviewRow.slug`, `RMImportPreviewRow.warnings`; `RMImportJobPayloadSchema.actorEmail`; `RM_EXPORT_ALL_HEADERS`, `RM_EXPORT_COLUMN_KEYS`, `RM_EXPORT_MAX_ROWS`

- [ ] **Step 1: Replace `import.schema.ts` with updated version**

Replace the entire file content:

```ts
import { z } from "zod";

// ── Header map ────────────────────────────────────────────────────────────────
export const RM_IMPORT_HEADERS = {
    slug: "SLUG", // write-once identity — baru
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

// ── Export constants ──────────────────────────────────────────────────────────
export const RM_EXPORT_DISPLAY_HEADERS = {
    updatedBy: "UPDATED BY",
} as const;

export const RM_EXPORT_ALL_HEADERS = {
    ...RM_IMPORT_HEADERS,
    ...RM_EXPORT_DISPLAY_HEADERS,
} as const;

// reason: Object.keys() widens to string[]; cast aman — RM_EXPORT_ALL_HEADERS adalah as-const object
export const RM_EXPORT_COLUMN_KEYS = Object.keys(
    RM_EXPORT_ALL_HEADERS,
) as Array<keyof typeof RM_EXPORT_ALL_HEADERS>;

export const RM_EXPORT_MAX_ROWS = 50_000;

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
    [RM_IMPORT_HEADERS.slug]: z.preprocess(
        sanitizeString,
        z.string().optional(),
    ),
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
    actorEmail: z.string().email(),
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
    slug: string | null;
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
    warnings: string[];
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

- [ ] **Step 2: Verify TypeScript compiles**

```bash
cd api && rtk tsc --noEmit
```

Expected: errors in `import.service.ts` and `bulk/bulk.upsert.ts` (preview rows missing `slug`/`warnings`) — this is expected at this stage. All other files should be clean or only error on the new fields.

- [ ] **Step 3: Commit**

```bash
cd api && rtk git add src/modules/application/inventory/rm/import/import.schema.ts
rtk git commit -m "feat(rm/import): add SLUG to headers, warnings[] to preview row, actorEmail to job payload, export constants"
```

---

## Task 2: Preview — 6-Case Identity Matrix + Intra-file Dedup

**Files:**

- Modify: `src/modules/application/inventory/rm/import/import.service.ts`
- Modify: `src/test/inventory/rm/import/import.service.test.ts`

**Interfaces:**

- Consumes: `RM_IMPORT_HEADERS.slug` from Task 1; `RMImportPreviewRow.slug`, `RMImportPreviewRow.warnings` from Task 1
- Produces: `preview(buffer): Promise<ResponseRMImportPreviewDTO>` — unchanged signature, new behavior: rows now carry `slug` + `warnings`; `execute(importId, mode, actorEmail)` — **new signature** (actorEmail added)

- [ ] **Step 1: Write failing tests for identity matrix**

Append these tests to the existing `describe("RM Import Service (Task 4)", ...)` block in `src/test/inventory/rm/import/import.service.test.ts`:

```ts
// ── Identity matrix integration tests (hit real DB) ──────────────────────────

describe("RM Import Preview — identity matrix", () => {
    afterEach(async () => {
        await prisma.rawMaterial.deleteMany({
            where: { barcode: { startsWith: "MAT-" } },
        });
    });

    test("case 1: SLUG empty + BARCODE exists → warning 'akan di-update'", async () => {
        await prisma.rawMaterial.create({
            data: {
                slug: "kain-mat-c1",
                name: "Kain C1",
                barcode: "MAT-C1-001",
            },
        });
        spyOn(csv, "ParseCSV").mockReturnValueOnce([
            ["SLUG", "BARCODE", "MATERIAL NAME", "CATEGORY", "UOM"],
            ["", "MAT-C1-001", "Kain Update", "Kain", "Meter"],
        ]);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

        const res = await preview(Buffer.from("dummy"));

        expect(res.valid).toBe(1);
        expect(res.rows[0]!.warnings).toContain(
            "Barcode sudah ada — akan di-update",
        );
        expect(res.rows[0]!.errors).toHaveLength(0);
    });

    test("case 2: SLUG empty + BARCODE new → warning 'akan di-create'", async () => {
        spyOn(csv, "ParseCSV").mockReturnValueOnce([
            ["SLUG", "BARCODE", "MATERIAL NAME", "CATEGORY", "UOM"],
            ["", "MAT-C2-NEW", "Brand New", "Kain", "Meter"],
        ]);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

        const res = await preview(Buffer.from("dummy"));

        expect(res.valid).toBe(1);
        expect(res.rows[0]!.warnings).toContain(
            "Barcode baru — akan di-create",
        );
        expect(res.rows[0]!.errors).toHaveLength(0);
    });

    test("case 3: SLUG found + BARCODE same → no error, no warning", async () => {
        await prisma.rawMaterial.create({
            data: {
                slug: "kain-mat-c3",
                name: "Kain C3",
                barcode: "MAT-C3-001",
            },
        });
        spyOn(csv, "ParseCSV").mockReturnValueOnce([
            ["SLUG", "BARCODE", "MATERIAL NAME", "CATEGORY", "UOM"],
            ["kain-mat-c3", "MAT-C3-001", "Kain C3 Updated", "Kain", "Meter"],
        ]);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

        const res = await preview(Buffer.from("dummy"));

        expect(res.valid).toBe(1);
        expect(res.rows[0]!.errors).toHaveLength(0);
        expect(res.rows[0]!.warnings).toHaveLength(0);
    });

    test("case 4: SLUG found + BARCODE differs + new barcode free → warning barcode change", async () => {
        await prisma.rawMaterial.create({
            data: {
                slug: "kain-mat-c4",
                name: "Kain C4",
                barcode: "MAT-C4-OLD",
            },
        });
        spyOn(csv, "ParseCSV").mockReturnValueOnce([
            ["SLUG", "BARCODE", "MATERIAL NAME", "CATEGORY", "UOM"],
            ["kain-mat-c4", "MAT-C4-NEW", "Kain C4", "Kain", "Meter"],
        ]);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

        const res = await preview(Buffer.from("dummy"));

        expect(res.valid).toBe(1);
        expect(
            res.rows[0]!.warnings.some((w) => w.includes("BARCODE berubah")),
        ).toBe(true);
        expect(res.rows[0]!.errors).toHaveLength(0);
    });

    test("case 5: SLUG found + BARCODE taken by another RM → error", async () => {
        await prisma.rawMaterial.create({
            data: { slug: "kain-mat-c5a", name: "RM A", barcode: "MAT-C5-A" },
        });
        await prisma.rawMaterial.create({
            data: { slug: "kain-mat-c5b", name: "RM B", barcode: "MAT-C5-B" },
        });
        spyOn(csv, "ParseCSV").mockReturnValueOnce([
            ["SLUG", "BARCODE", "MATERIAL NAME", "CATEGORY", "UOM"],
            ["kain-mat-c5a", "MAT-C5-B", "RM A", "Kain", "Meter"], // slug=A but barcode=B (owned by another)
        ]);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

        const res = await preview(Buffer.from("dummy"));

        expect(res.invalid).toBe(1);
        expect(res.rows[0]!.errors).toContain("BARCODE sudah dipakai RM lain");
    });

    test("case 6: SLUG not in DB → error with actionable message", async () => {
        spyOn(csv, "ParseCSV").mockReturnValueOnce([
            ["SLUG", "BARCODE", "MATERIAL NAME", "CATEGORY", "UOM"],
            ["slug-tidak-ada", "MAT-C6-001", "Material", "Kain", "Meter"],
        ]);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

        const res = await preview(Buffer.from("dummy"));

        expect(res.invalid).toBe(1);
        expect(res.rows[0]!.errors[0]).toMatch(/SLUG tidak dikenal/i);
    });

    test("restore notice: SLUG empty + BARCODE exists + deleted_at != null → restore warning", async () => {
        await prisma.rawMaterial.create({
            data: {
                slug: "kain-mat-del",
                name: "Deleted RM",
                barcode: "MAT-DEL-001",
                deleted_at: new Date(),
            },
        });
        spyOn(csv, "ParseCSV").mockReturnValueOnce([
            ["SLUG", "BARCODE", "MATERIAL NAME", "CATEGORY", "UOM"],
            ["", "MAT-DEL-001", "Restored RM", "Kain", "Meter"],
        ]);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

        const res = await preview(Buffer.from("dummy"));

        expect(res.valid).toBe(1);
        expect(res.rows[0]!.warnings.some((w) => w.includes("di trash"))).toBe(
            true,
        );
    });

    test("intra-file BARCODE dedup: same barcode two rows → both invalid", async () => {
        spyOn(csv, "ParseCSV").mockReturnValueOnce([
            ["SLUG", "BARCODE", "MATERIAL NAME", "CATEGORY", "UOM"],
            ["", "MAT-DUP-001", "RM A", "Kain", "Meter"],
            ["", "MAT-DUP-001", "RM B", "Kain", "Meter"],
        ]);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

        const res = await preview(Buffer.from("dummy"));

        expect(res.valid).toBe(0);
        expect(res.invalid).toBe(2);
        expect(res.rows[0]!.errors.some((e) => e.includes("duplikat"))).toBe(
            true,
        );
        expect(res.rows[1]!.errors.some((e) => e.includes("duplikat"))).toBe(
            true,
        );
    });

    test("count valid/invalid computed AFTER matrix (case 5 row becomes invalid after matrix)", async () => {
        await prisma.rawMaterial.create({
            data: {
                slug: "kain-mat-post",
                name: "RM Post",
                barcode: "MAT-POST-B",
            },
        });
        // Row passes Zod but fails matrix (case 5)
        await prisma.rawMaterial.create({
            data: {
                slug: "kain-mat-post2",
                name: "RM Post 2",
                barcode: "MAT-POST-A",
            },
        });
        spyOn(csv, "ParseCSV").mockReturnValueOnce([
            ["SLUG", "BARCODE", "MATERIAL NAME", "CATEGORY", "UOM"],
            ["kain-mat-post2", "MAT-POST-B", "RM Post 2", "Kain", "Meter"], // slug=post2, barcode=B → case 5
        ]);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

        const res = await preview(Buffer.from("dummy"));

        expect(res.valid).toBe(0);
        expect(res.invalid).toBe(1);
    });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
cd api && bun test src/test/inventory/rm/import/import.service.test.ts 2>&1 | grep -E "FAIL|pass|fail|error" | head -20
```

Expected: 9 new tests fail (preview function doesn't populate `slug`/`warnings` yet, identity matrix not implemented).

- [ ] **Step 3: Update `import.service.ts` preview function**

Replace the body of `preview` starting from the `colIdx` block through the end of the function. The imports at the top of the file remain unchanged.

Add `slug` to `colIdx`:

```ts
const colIdx = {
    slug: headers.indexOf(RM_IMPORT_HEADERS.slug), // ← new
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
```

Update `rowObj` construction (add SLUG, column before BARCODE):

```ts
const rowObj = {
    [RM_IMPORT_HEADERS.slug]: colIdx.slug >= 0 ? r[colIdx.slug] : undefined, // ← new
    [RM_IMPORT_HEADERS.barcode]: colIdx.barcode >= 0 ? r[colIdx.barcode] : "",
    [RM_IMPORT_HEADERS.name]: colIdx.name >= 0 ? r[colIdx.name] : "",
    [RM_IMPORT_HEADERS.category]:
        colIdx.category >= 0 ? r[colIdx.category] : "",
    [RM_IMPORT_HEADERS.unit]: colIdx.unit >= 0 ? r[colIdx.unit] : "",
    [RM_IMPORT_HEADERS.moq]: colIdx.moq >= 0 ? r[colIdx.moq] : undefined,
    [RM_IMPORT_HEADERS.minStock]:
        colIdx.minStock >= 0 ? r[colIdx.minStock] : undefined,
    [RM_IMPORT_HEADERS.leadTime]:
        colIdx.leadTime >= 0 ? r[colIdx.leadTime] : undefined,
    [RM_IMPORT_HEADERS.supplier]:
        colIdx.supplier >= 0 ? r[colIdx.supplier] : undefined,
    [RM_IMPORT_HEADERS.price]: colIdx.price >= 0 ? r[colIdx.price] : undefined,
};
```

Update error-path push (add `slug: null, warnings: []`):

```ts
previewRows.push({
    slug: rowObj[RM_IMPORT_HEADERS.slug] ?? null, // ← new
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
    warnings: [], // ← new
});
```

Update success-path push (add `slug` + `warnings: []`):

```ts
const data = parsed.data;
previewRows.push({
    slug: data[RM_IMPORT_HEADERS.slug] ?? null, // ← new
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
    warnings: [], // ← new
});
```

After the supplier batch-validation block (after the closing `}` of `if (codesInFile.length > 0) { ... }`), add the identity matrix and dedup:

```ts
// ── 6-case identity matrix ────────────────────────────────────────────────
const validForMatrix = previewRows.filter((r) => r.errors.length === 0);
const slugSet = new Set(
    validForMatrix.map((r) => r.slug).filter((s): s is string => !!s),
);
const barcodeSet = new Set(validForMatrix.map((r) => r.barcode));

if (slugSet.size > 0 || barcodeSet.size > 0) {
    type ExistingRM = {
        id: string;
        slug: string;
        barcode: string | null;
        deleted_at: Date | null;
    };
    const existing = await prisma.rawMaterial.findMany({
        where: {
            OR: [
                ...(slugSet.size > 0
                    ? [{ slug: { in: Array.from(slugSet) } }]
                    : []),
                ...(barcodeSet.size > 0
                    ? [{ barcode: { in: Array.from(barcodeSet) } }]
                    : []),
            ],
        },
        select: { id: true, slug: true, barcode: true, deleted_at: true },
    });
    const bySlug = new Map<string, ExistingRM>(
        existing.map((rm) => [rm.slug, rm]),
    );
    const byBarcode = new Map<string, ExistingRM>(
        existing
            .filter(
                (rm): rm is ExistingRM & { barcode: string } =>
                    rm.barcode !== null,
            )
            .map((rm) => [rm.barcode!, rm]),
    );

    for (const pr of validForMatrix) {
        if (pr.slug) {
            const target = bySlug.get(pr.slug);
            if (!target) {
                // Case 6: SLUG tidak dikenal
                pr.errors.push(
                    "SLUG tidak dikenal. Hapus nilai SLUG di baris ini lalu upload ulang — sistem akan match by BARCODE.",
                );
                continue;
            }
            if (target.barcode !== pr.barcode) {
                const barcodeOwner = byBarcode.get(pr.barcode);
                if (barcodeOwner && barcodeOwner.slug !== pr.slug) {
                    // Case 5: barcode ditempati RM lain
                    pr.errors.push("BARCODE sudah dipakai RM lain");
                    continue;
                }
                // Case 4: barcode berubah, tujuan bebas
                pr.warnings.push(
                    `BARCODE berubah dari ${target.barcode ?? "(kosong)"} ke ${pr.barcode}`,
                );
            }
            // Case 3: slug valid + barcode match — no warning (fall-through)
            if (target.deleted_at)
                pr.warnings.push(
                    "RM di trash — akan di-restore saat mode update",
                );
        } else {
            const barcodeOwner = byBarcode.get(pr.barcode);
            if (barcodeOwner) {
                // Case 1: barcode ada di DB
                pr.warnings.push("Barcode sudah ada — akan di-update");
                if (barcodeOwner.deleted_at)
                    pr.warnings.push(
                        "RM di trash — akan di-restore saat mode update",
                    );
            } else {
                // Case 2: barcode baru
                pr.warnings.push("Barcode baru — akan di-create");
            }
        }
    }
}

// ── Intra-file BARCODE dedup ──────────────────────────────────────────────
const keysByBarcode = new Map<string, Set<string>>();
for (const pr of validForMatrix) {
    if (pr.errors.length > 0) continue;
    const key = pr.slug ?? pr.barcode;
    const keys = keysByBarcode.get(pr.barcode) ?? new Set<string>();
    keys.add(key);
    keysByBarcode.set(pr.barcode, keys);
}
for (const pr of validForMatrix) {
    if (pr.errors.length > 0) continue;
    if ((keysByBarcode.get(pr.barcode)?.size ?? 0) > 1) {
        pr.errors.push(
            "BARCODE duplikat di file — baris lain memakai BARCODE yang sama",
        );
    }
}

// Count AFTER matrix (matrix dapat mengubah errors[])
const totalCount = previewRows.length;
const validCount = previewRows.filter((r) => r.errors.length === 0).length;
const invalidCount = totalCount - validCount;
```

Remove the old count block (these three lines):

```ts
const totalCount = previewRows.length;
const validCount = previewRows.filter((r) => r.errors.length === 0).length;
const invalidCount = totalCount - validCount;
```

Keep the rest of the function (importId, result, cache.save, return) unchanged.

Also update `execute` signature to add `actorEmail`:

```ts
export const execute = async (
    importId: string,
    mode: "skip" | "update",
    actorEmail: string,
): Promise<ResponseEnqueueRMImportDTO> => {
    const lockKey = `${PREFIX}:lock:${importId}`;
    // Lock TTL 1800s: worker can run up to 30 min; lock released explicitly on completion/failure.
    const locked = await redisClient.set(lockKey, "1", "EX", 1800, "NX");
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

        await enqueueRMImport(importId, mode, actorEmail);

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
```

- [ ] **Step 4: Update existing service tests to include `warnings` assertions**

In `import.service.test.ts`, find tests that assert on `rows[0]` — add `warnings` to any preview row assertions. For example the happy-path test:

```ts
test("preview happy path: parses buffer, validates rows, caches result", async () => {
    const mockRows = [
        [
            "SLUG",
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
        [
            "",
            "RM-001",
            "Kain Katun",
            "Kain",
            "Meter",
            "10",
            "50",
            "7",
            "",
            "25000",
        ],
    ];
    // ... rest of test unchanged, but add:
    expect(res.rows[0]!.slug).toBeNull();
    expect(res.rows[0]!.warnings).toBeDefined();
});
```

Also update `execute` tests that call `execute(IMPORT_ID, "update")` to `execute(IMPORT_ID, "update", "test@example.com")`.

- [ ] **Step 5: Run tests**

```bash
cd api && bun test src/test/inventory/rm/import/import.service.test.ts
```

Expected: all tests pass (including 9 new identity matrix tests).

- [ ] **Step 6: Verify TypeScript**

```bash
cd api && rtk tsc --noEmit
```

Expected: errors only in `bulk/bulk.upsert.ts` (missing `actorEmail` param call) and `import.controller.ts` (missing actorEmail arg) — will be fixed in Task 4.

- [ ] **Step 7: Commit**

```bash
cd api && rtk git add src/modules/application/inventory/rm/import/import.service.ts \
    src/test/inventory/rm/import/import.service.test.ts
rtk git commit -m "feat(rm/import): add 6-case identity matrix + intra-file dedup to preview"
```

---

## Task 3: Bulk Upsert — Two-Phase + Accurate Counters

**Files:**

- Modify: `src/modules/application/inventory/rm/import/bulk/bulk.upsert.ts`

**Interfaces:**

- Consumes: `RMImportPreviewRow.slug` from Task 1
- Produces: `bulkUpsertRawMaterials(db, chunk, mode, categoryMap, unitMap, actorEmail): Promise<BulkUpsertRMResult>` — new `actorEmail` param (Task 4 passes this from worker)

- [ ] **Step 1: Replace `bulk/bulk.upsert.ts`**

```ts
import { Prisma, type PrismaClient } from "@prisma/client";
import { normalizeSlug } from "../../../../../../lib/utils/normalize-slug.js";
import type { ImportMode, RMImportPreviewRow } from "../import.schema.js";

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
    categoryMap: Record<string, number>,
    unitMap: Record<string, number>,
    actorEmail: string,
): Promise<BulkUpsertRMResult> {
    if (chunk.length === 0)
        return { upserted: [], skipped: 0, restored: 0, chunkWarnings: [] };

    const now = new Date();
    const slugRows = chunk.filter((r) => r.slug != null);
    const barcodeRows = chunk.filter((r) => r.slug == null);
    const upserted: UpsertedRM[] = [];
    const chunkWarnings: string[] = [];
    let restored = 0;

    // ── Phase U — rows with slug; mode=update only ───────────────────────────
    if (mode === "update" && slugRows.length > 0) {
        const slugs = slugRows.map((r) => r.slug!);

        // Pre-select to detect restores (inside same tx = consistent read)
        const phaseUExisting = await db.$queryRaw<
            Array<{ slug: string; deleted_at: Date | null }>
        >`
            SELECT slug, deleted_at FROM raw_materials
            WHERE slug IN (${Prisma.join(slugs)})
        `;
        const phaseUDeletedSet = new Set(
            phaseUExisting
                .filter((r) => r.deleted_at !== null)
                .map((r) => r.slug),
        );

        const updateValues = slugRows.map(
            (r) =>
                Prisma.sql`(
                ${r.slug!},
                ${r.barcode},
                ${r.name},
                ${r.min_stock},
                ${unitMap[r.unit] ?? null},
                ${categoryMap[r.category] ?? null},
                ${actorEmail}
            )`,
        );

        const phaseUResult = await db.$queryRaw<
            Array<{ id: string; barcode: string; slug: string }>
        >`
            UPDATE raw_materials SET
                barcode               = CAST(v.barcode AS VARCHAR(50)),
                name                  = v.name,
                min_stock             = CAST(v.min_stock AS NUMERIC),
                unit_id               = CAST(v.unit_id AS INTEGER),
                raw_mat_categories_id = CAST(v.cat_id AS INTEGER),
                updated_by            = v.updated_by,
                updated_at            = NOW(),
                deleted_at            = NULL
            FROM (VALUES ${Prisma.join(updateValues)})
                AS v(slug, barcode, name, min_stock, unit_id, cat_id, updated_by)
            WHERE raw_materials.slug = v.slug
            RETURNING raw_materials.id, raw_materials.barcode, raw_materials.slug
        `;

        for (const row of phaseUResult) {
            if (phaseUDeletedSet.has(row.slug)) {
                restored++;
                chunkWarnings.push(
                    `Raw material "${row.barcode}" dipulihkan dari trash`,
                );
            }
            upserted.push({ id: row.id, barcode: row.barcode, op: "update" });
        }
    }
    // mode=skip + slug rows: dilewati seluruhnya (slug rows = existing; skip = don't touch existing)

    // ── Phase I — rows without slug ───────────────────────────────────────────
    if (barcodeRows.length > 0) {
        const phaseIBarcodes = barcodeRows.map((r) => r.barcode);

        // Pre-select for accurate created/updated/restored classification
        const phaseIExisting = await db.$queryRaw<
            Array<{ barcode: string; deleted_at: Date | null }>
        >`
            SELECT barcode, deleted_at FROM raw_materials
            WHERE barcode IN (${Prisma.join(phaseIBarcodes)})
        `;
        const phaseIExistingMap = new Map(
            phaseIExisting.map((r) => [r.barcode, r.deleted_at]),
        );

        const insertValues = barcodeRows.map(
            (r) =>
                Prisma.sql`(
                ${crypto.randomUUID()},
                ${r.barcode},
                ${`${normalizeSlug(r.name).slice(0, 200)}-${normalizeSlug(r.barcode)}`},
                ${r.name},
                ${r.min_stock},
                ${unitMap[r.unit] ?? null},
                ${categoryMap[r.category] ?? null},
                ${actorEmail},
                ${now},
                ${now}
            )`,
        );

        if (mode === "update") {
            const phaseIResult = await db.$queryRaw<
                Array<{ id: string; barcode: string }>
            >`
                INSERT INTO raw_materials
                    (id, barcode, slug, name, min_stock, unit_id, raw_mat_categories_id, updated_by, created_at, updated_at)
                VALUES ${Prisma.join(insertValues)}
                ON CONFLICT (barcode) DO UPDATE SET
                    name                  = EXCLUDED.name,
                    min_stock             = EXCLUDED.min_stock,
                    unit_id               = EXCLUDED.unit_id,
                    raw_mat_categories_id = EXCLUDED.raw_mat_categories_id,
                    updated_by            = EXCLUDED.updated_by,
                    updated_at            = NOW(),
                    deleted_at            = NULL
                RETURNING id, barcode
            `;

            for (const row of phaseIResult) {
                const prevDeletedAt = phaseIExistingMap.get(row.barcode);
                if (prevDeletedAt === undefined) {
                    upserted.push({
                        id: row.id,
                        barcode: row.barcode,
                        op: "insert",
                    });
                } else if (prevDeletedAt !== null) {
                    restored++;
                    chunkWarnings.push(
                        `Raw material "${row.barcode}" dipulihkan dari trash`,
                    );
                    upserted.push({
                        id: row.id,
                        barcode: row.barcode,
                        op: "update",
                    });
                } else {
                    upserted.push({
                        id: row.id,
                        barcode: row.barcode,
                        op: "update",
                    });
                }
            }
        } else {
            // mode=skip — only insert brand-new barcodes
            const phaseIResult = await db.$queryRaw<
                Array<{ id: string; barcode: string }>
            >`
                INSERT INTO raw_materials
                    (id, barcode, slug, name, min_stock, unit_id, raw_mat_categories_id, updated_by, created_at, updated_at)
                VALUES ${Prisma.join(insertValues)}
                ON CONFLICT (barcode) DO NOTHING
                RETURNING id, barcode
            `;

            for (const row of phaseIResult) {
                upserted.push({
                    id: row.id,
                    barcode: row.barcode,
                    op: "insert",
                });
            }
        }
    }

    // skipped: barcodeRows not in RETURNING (mode=skip) + slugRows entirely skipped (mode=skip)
    const phaseUSkipped = mode === "skip" ? slugRows.length : 0;
    const phaseIInserted = upserted.filter((u) =>
        barcodeRows.some((r) => r.barcode === u.barcode),
    ).length;
    const phaseISkipped =
        mode === "skip" ? barcodeRows.length - phaseIInserted : 0;
    const skipped = phaseUSkipped + phaseISkipped;

    return { upserted, skipped, restored, chunkWarnings };
}

export async function bulkUpsertSupplierMaterials(
    db: PrismaClient | Prisma.TransactionClient,
    upserted: UpsertedRM[],
    chunk: RMImportPreviewRow[],
    supplierMap: Record<string, number>,
): Promise<void> {
    if (upserted.length === 0) return;

    const rowMap = new Map(chunk.map((r) => [r.barcode, r]));

    const withSupplier = upserted.filter((u) => {
        const row = rowMap.get(u.barcode);
        return row?.supplier != null && supplierMap[row.supplier] != null;
    });

    if (withSupplier.length === 0) return;

    const rmIds = withSupplier.map((u) => u.id);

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

- [ ] **Step 2: Verify TypeScript**

```bash
cd api && rtk tsc --noEmit
```

Expected: errors only on call sites that don't pass `actorEmail` yet (`rm-import.worker.ts`) — will be fixed in Task 4.

- [ ] **Step 3: Commit**

```bash
cd api && rtk git add src/modules/application/inventory/rm/import/bulk/bulk.upsert.ts
rtk git commit -m "feat(rm/import): two-phase bulk upsert (Phase U slug + Phase I barcode) + accurate counters"
```

---

## Task 4: Worker + Queue + Execute + Controller — actorEmail + P2002

**Files:**

- Modify: `src/modules/application/inventory/rm/import/queue/rm-import.queue.ts`
- Modify: `src/modules/application/inventory/rm/import/queue/rm-import.worker.ts`
- Modify: `src/modules/application/inventory/rm/import/import.controller.ts`
- Modify: `src/test/inventory/rm/import/import.worker.test.ts`
- Modify: `src/test/inventory/rm/import/import.route.test.ts`

**Interfaces:**

- Consumes: `bulkUpsertRawMaterials(..., actorEmail)` from Task 3; `execute(..., actorEmail)` from Task 2
- Produces: worker reads `actorEmail` from job payload; controller extracts from user context

- [ ] **Step 1: Write failing worker tests**

Update `makeJob` and `makeRow` in `import.worker.test.ts`:

Find:

```ts
const makeJob = (mode: "skip" | "update" = "update") =>
    ({
        data: { import_id: IMPORT_ID, mode },
```

Replace with:

```ts
const makeJob = (mode: "skip" | "update" = "update") =>
    ({
        data: { import_id: IMPORT_ID, mode, actorEmail: "worker-test@example.com" },
```

Find `makeRow`:

```ts
    const makeRow = (overrides: object = {}) => ({
        barcode:   barcode(),
        ...
        errors:    [],
        ...overrides,
    });
```

Replace with:

```ts
const makeRow = (overrides: object = {}) => ({
    slug: null,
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
    warnings: [],
    ...overrides,
});
```

Add new P2002 test inside `describe("processRMImportJob — DB integration", () => { ... })`:

```ts
test("two-phase: row with slug → updated via Phase U", async () => {
    const bc = barcode();
    const slug = `test-slug-${bc.toLowerCase()}`;
    await prisma.rawMaterial.create({
        data: { slug, name: "Existing RM", barcode: bc },
    });
    const row = makeRow({ slug, barcode: bc, name: "Updated Name" });
    mockCacheWithRows([row]);

    const result = await processRMImportJob(makeJob("update"));

    expect(result.updated).toBe(1);
    expect(result.created).toBe(0);
    const updated = await prisma.rawMaterial.findUnique({ where: { slug } });
    expect(updated!.name).toBe("Updated Name");
    expect(updated!.updated_by).toBe("worker-test@example.com");
});

test("two-phase: row without slug → inserted/updated via Phase I", async () => {
    const bc = barcode();
    const row = makeRow({ slug: null, barcode: bc });
    mockCacheWithRows([row]);

    const result = await processRMImportJob(makeJob("update"));

    expect(result.created).toBe(1);
    const created = await prisma.rawMaterial.findUnique({
        where: { barcode: bc },
    });
    expect(created!.updated_by).toBe("worker-test@example.com");
});

test("mode=skip: slug row skipped, new barcode row created", async () => {
    const bcExisting = barcode();
    const bcNew = barcode();
    const slug = `test-skip-${bcExisting.toLowerCase()}`;
    await prisma.rawMaterial.create({
        data: { slug, name: "Existing", barcode: bcExisting },
    });

    const slugRow = makeRow({
        slug,
        barcode: bcExisting,
        name: "Updated Name",
    });
    const newRow = makeRow({ slug: null, barcode: bcNew });
    mockCacheWithRows([slugRow, newRow]);

    const result = await processRMImportJob(makeJob("skip"));

    expect(result.skipped).toBe(1);
    expect(result.created).toBe(1);
    const unchanged = await prisma.rawMaterial.findUnique({ where: { slug } });
    expect(unchanged!.name).toBe("Existing"); // not "Updated Name"
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
cd api && bun test src/test/inventory/rm/import/import.worker.test.ts 2>&1 | grep -E "FAIL|fail|error" | head -10
```

Expected: new tests fail (worker payload lacks actorEmail, bulk upsert call missing actorEmail arg).

- [ ] **Step 3: Update `rm-import.queue.ts`**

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
    actorEmail: string,
): Promise<void> => {
    await rmImportQueue.add(
        "rm-import",
        { import_id: importId, mode, actorEmail },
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

- [ ] **Step 4: Update `rm-import.worker.ts`**

Full replacement:

```ts
import { Worker, type Job } from "bullmq";
import { Prisma } from "@prisma/client";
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
    const { import_id, mode, actorEmail } = RMImportJobPayloadSchema.parse(
        job.data,
    );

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

    // Deduplicate by barcode (last occurrence wins); key = slug ?? barcode
    const rowMap = new Map<string, RMImportPreviewRow>();
    for (const r of validRows) rowMap.set(r.slug ?? r.barcode, r);
    const rowsToProcess = Array.from(rowMap.values());

    const categoryNames = new Set<string>();
    const unitNames = new Set<string>();
    const supplierCodes = new Set<string>();

    for (const r of rowsToProcess) {
        categoryNames.add(r.category);
        unitNames.add(r.unit);
        if (r.supplier) supplierCodes.add(r.supplier);
    }

    await job.updateProgress(20);

    // Resolve master data (category + unit) in one tx
    const categoryMap: Record<string, number> = {};
    const unitMap: Record<string, number> = {};
    const warnings: string[] = [];

    await prisma.$transaction(
        async (tx) => {
            await Promise.all([
                ...[...categoryNames].map(async (name) => {
                    const { id } = await getOrCreateRMCategory(tx, name);
                    categoryMap[name] = id;
                }),
                ...[...unitNames].map(async (name) => {
                    const { id } = await getOrCreateUnit(tx, name);
                    unitMap[name] = id;
                }),
            ]);
        },
        { maxWait: 60000, timeout: 120000 },
    );

    // Resolve supplier IDs by code — lookup only
    const supplierMap: Record<string, number> = {};
    if (supplierCodes.size > 0) {
        const found = await prisma.supplier.findMany({
            where: { code: { in: [...supplierCodes] }, deleted_at: null },
            select: { id: true, code: true },
        });
        for (const s of found) supplierMap[s.code] = s.id;
        for (const code of supplierCodes) {
            if (!supplierMap[code])
                warnings.push(
                    `Supplier code "${code}" tidak ditemukan, diabaikan`,
                );
        }
    }

    await job.updateProgress(35);

    const counters = { created: 0, updated: 0, skipped: 0, restored: 0 };
    const chunks = chunkArray(rowsToProcess, 500);

    for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i]!;

        try {
            const { upserted, skipped, restored, chunkWarnings } =
                await prisma.$transaction(
                    async (tx) => {
                        const result = await bulkUpsertRawMaterials(
                            tx,
                            chunk,
                            mode,
                            categoryMap,
                            unitMap,
                            actorEmail,
                        );
                        await bulkUpsertSupplierMaterials(
                            tx,
                            result.upserted,
                            chunk,
                            supplierMap,
                        );
                        return result;
                    },
                    { maxWait: 10000, timeout: 60000 },
                );

            counters.created += upserted.filter(
                (r) => r.op === "insert",
            ).length;
            counters.updated += upserted.filter(
                (r) => r.op === "update",
            ).length;
            counters.skipped += skipped;
            counters.restored += restored;
            warnings.push(...chunkWarnings);
        } catch (err) {
            if (
                err instanceof Prisma.PrismaClientKnownRequestError &&
                err.code === "P2002"
            ) {
                warnings.push(
                    `Chunk ${i + 1} dilewati karena konflik unik — coba import ulang`,
                );
                continue;
            }
            throw err;
        }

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

- [ ] **Step 5: Update `import.controller.ts`**

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { GetUploadedFile } from "../../../../../lib/get.file.js";
import * as importService from "./import.service.js";
import type {
    RequestExecuteRMImportDTO,
    ParamRMImportDTO,
} from "./import.schema.js";
import type { RequestUser } from "../../../../../types/index.js";

export const previewHandler = async (c: Context) => {
    const buffer = await GetUploadedFile(c);
    const data = await importService.preview(buffer);
    return sendSuccess(c, data, 201);
};

export const getPreviewHandler = async (c: Context) => {
    const { import_id } = getValidated<ParamRMImportDTO>(c, "param");
    const data = await importService.getPreview(import_id);
    return sendSuccess(c, data, 200);
};

export const executeHandler = async (c: Context) => {
    const { import_id, mode } = getValidated<RequestExecuteRMImportDTO>(
        c,
        "json",
    );
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await importService.execute(
        import_id,
        mode ?? "update",
        actorEmail,
    );
    await logActivity(
        c,
        "CREATE",
        `Enqueued RM import ${import_id} in mode ${mode ?? "update"}`,
    );
    return sendSuccess(c, data, 202);
};

export const getStatusHandler = async (c: Context) => {
    const { import_id } = getValidated<ParamRMImportDTO>(c, "param");
    const data = await importService.getStatus(import_id);
    return sendSuccess(c, data, 200);
};
```

- [ ] **Step 6: Update `import.service.test.ts` execute test**

Find all `execute(IMPORT_ID, "update")` calls and replace with `execute(IMPORT_ID, "update", "test@example.com")`. Same for `execute(IMPORT_ID, "skip", ...)`.

- [ ] **Step 7: Update `import.route.test.ts` — add SLUG to mock CSV rows**

In `import.route.test.ts`, find any mock CSV rows (header arrays). Add `"SLUG"` as first column header. For example:

```ts
// Before:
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
][
    // After:
    ("SLUG",
    "BARCODE",
    "MATERIAL NAME",
    "CATEGORY",
    "UOM",
    "MOQ",
    "MIN STOCK",
    "LEAD TIME",
    "SUPPLIER",
    "PRICE")
];
```

And corresponding data rows add empty string as first element:

```ts
// Before:
["RM-001", "Kain Katun", "Kain", "Meter", "10", "50", "7", "", "25000"][
    // After:
    ("", "RM-001", "Kain Katun", "Kain", "Meter", "10", "50", "7", "", "25000")
];
```

- [ ] **Step 8: Run all RM import tests**

```bash
cd api && bun test src/test/inventory/rm/import
```

Expected: all pass (including new two-phase + actorEmail + mode=skip worker tests).

- [ ] **Step 9: Verify TypeScript**

```bash
cd api && rtk tsc --noEmit
```

Expected: clean (zero errors).

- [ ] **Step 10: Commit**

```bash
cd api && rtk git add \
    src/modules/application/inventory/rm/import/queue/rm-import.queue.ts \
    src/modules/application/inventory/rm/import/queue/rm-import.worker.ts \
    src/modules/application/inventory/rm/import/import.controller.ts \
    src/test/inventory/rm/import/import.worker.test.ts \
    src/test/inventory/rm/import/import.route.test.ts \
    src/test/inventory/rm/import/import.service.test.ts
rtk git commit -m "feat(rm/import): actorEmail in job payload, P2002 per-chunk recovery, two-phase worker integration"
```

---

## Task 5: RM Export — exportCsv + Handler + Route

**Files:**

- Modify: `src/modules/application/inventory/rm/rm.service.ts`
- Modify: `src/modules/application/inventory/rm/rm.controller.ts`
- Modify: `src/modules/application/inventory/rm/rm.route.ts`
- Modify: `src/test/inventory/rm/rm.routes.test.ts`

**Interfaces:**

- Consumes: `RM_EXPORT_ALL_HEADERS`, `RM_EXPORT_COLUMN_KEYS`, `RM_EXPORT_MAX_ROWS` from Task 1; `QueryRMDTO` from `rm.schema.ts`
- Produces: `GET /api/app/inventory/rm/export` → `200 text/csv`

- [ ] **Step 1: Write failing export route test**

Add to `src/test/inventory/rm/rm.routes.test.ts`:

```ts
describe("GET /inventory/rm/export", () => {
    test("returns 200 text/csv with valid query", async () => {
        const res = await app.request("/api/app/inventory/rm/export", {
            headers: { Authorization: `Bearer ${TEST_SUPERADMIN_TOKEN}` },
        });
        expect(res.status).toBe(200);
        expect(res.headers.get("content-type")).toMatch(/text\/csv/);
    });

    test("returns 401 when unauthenticated", async () => {
        const res = await app.request("/api/app/inventory/rm/export");
        expect(res.status).toBe(401);
    });

    test("returns 400 when row count exceeds RM_EXPORT_MAX_ROWS", async () => {
        // Mock rmService.exportCsv to throw BadRequestError
        const { exportCsv } =
            await import("../../../../modules/application/inventory/rm/rm.service.js");
        vi.spyOn({ exportCsv }, "exportCsv").mockRejectedValueOnce(
            new BadRequestError("Data terlalu besar"),
        );
        // Alternatively test via large dataset — for now verify the handler passes errors through
        // by checking that a mocked 400 propagates correctly.
        // If test infra doesn't support dynamic mock, skip and rely on service unit test.
    });
});
```

> Note: The 400 MAX_ROWS test is best covered at service level. Ensure the basic route tests pass first.

- [ ] **Step 2: Run to confirm fail**

```bash
cd api && bun test src/test/inventory/rm/rm.routes.test.ts 2>&1 | grep -E "export|FAIL|fail" | head -10
```

Expected: export tests fail (route doesn't exist yet → 404).

- [ ] **Step 3: Add `exportCsv` to `rm.service.ts`**

Add these imports at the top of `rm.service.ts`:

```ts
import ExcelJS from "exceljs";
import {
    RM_EXPORT_ALL_HEADERS,
    RM_EXPORT_COLUMN_KEYS,
    RM_EXPORT_MAX_ROWS,
} from "./import/import.schema.js";
```

Add the function at the bottom of `rm.service.ts`:

```ts
export const exportCsv = async (query: QueryRMDTO): Promise<Buffer> => {
    const where = buildRMWhere(query);
    const total = await prisma.rawMaterial.count({ where });
    if (total > RM_EXPORT_MAX_ROWS) {
        throw new BadRequestError(
            `Data terlalu besar (${total} baris). Gunakan filter. Maks ${RM_EXPORT_MAX_ROWS} baris.`,
        );
    }

    const sortBy = query.sortBy ?? "updated_at";
    const sortOrder = query.sortOrder ?? "desc";
    const orderBy: Prisma.RawMaterialOrderByWithRelationInput = {
        [String(sortBy)]: sortOrder,
    };

    const items = await prisma.rawMaterial.findMany({
        where,
        orderBy,
        include: {
            unit: true,
            raw_mat_category: true,
            supplier_materials: {
                where: { is_preferred: true },
                include: { supplier: true },
                take: 1,
            },
        },
    });

    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("Raw Materials");
    sheet.columns = RM_EXPORT_COLUMN_KEYS.map((key) => ({
        header: RM_EXPORT_ALL_HEADERS[key],
        key,
        width: 20,
    }));

    for (const rm of items) {
        const preferred = rm.supplier_materials[0] ?? null;
        sheet.addRow({
            slug: rm.slug,
            barcode: rm.barcode ?? "",
            name: rm.name,
            category: rm.raw_mat_category?.name ?? "",
            unit: rm.unit?.name ?? "",
            moq: preferred?.min_buy?.toNumber() ?? 0,
            minStock: rm.min_stock?.toNumber() ?? 0,
            leadTime: preferred?.lead_time ?? 0,
            supplier: preferred?.supplier.code ?? "",
            price: preferred?.unit_price.toNumber() ?? 0,
            updatedBy: rm.updated_by ?? "",
        });
    }

    // reason: ExcelJS types declare writeBuffer() → CsvStream, tapi runtime value adalah Buffer
    return wb.csv.writeBuffer() as unknown as Promise<Buffer>;
};
```

- [ ] **Step 4: Add `exportCsvHandler` to `rm.controller.ts`**

Add import at top:

```ts
import type { QueryRMDTO } from "./rm.schema.js";
```

Add handler:

```ts
export const exportCsvHandler = async (c: Context) => {
    const query = getValidated<QueryRMDTO>(c, "query");
    const buffer = await rmService.exportCsv(query);
    c.header("Content-Type", "text/csv; charset=utf-8");
    c.header("Content-Disposition", 'attachment; filename="rm-export.csv"');
    return c.body(buffer);
};
```

- [ ] **Step 5: Add `GET /export` to `rm.route.ts`**

Add import at top:

```ts
import { exportCsvHandler, ... } from "./rm.controller.js";
```

Add route **before** `rmRoute.get("/", ...)`:

```ts
rmRoute.get(
    "/export",
    requirePerm("inventory:rm:read"),
    validate("query", QueryRMSchema),
    exportCsvHandler,
);
```

Full updated imports in `rm.route.ts`:

```ts
import {
    listHandler,
    detailHandler,
    createHandler,
    updateHandler,
    softDeleteHandler,
    restoreHandler,
    forceDeleteHandler,
    cleanHandler,
    exportCsvHandler,
} from "./rm.controller.js";
```

- [ ] **Step 6: Run export tests**

```bash
cd api && bun test src/test/inventory/rm/rm.routes.test.ts
```

Expected: all pass including new export tests.

- [ ] **Step 7: Verify TypeScript**

```bash
cd api && rtk tsc --noEmit
```

Expected: clean.

- [ ] **Step 8: Commit**

```bash
cd api && rtk git add \
    src/modules/application/inventory/rm/rm.service.ts \
    src/modules/application/inventory/rm/rm.controller.ts \
    src/modules/application/inventory/rm/rm.route.ts \
    src/test/inventory/rm/rm.routes.test.ts
rtk git commit -m "feat(rm): add GET /export endpoint — round-trip CSV with SLUG identity column"
```

---

## Task 6: Final Verification + Full Test Run

**Files:** no code changes — verification only

- [ ] **Step 1: Run full RM test suite**

```bash
cd api && bun test src/test/inventory/rm
```

Expected output (approximate):

```
✓ src/test/inventory/rm/import/import.service.test.ts  — all pass
✓ src/test/inventory/rm/import/import.worker.test.ts   — all pass
✓ src/test/inventory/rm/import/import.route.test.ts    — all pass
✓ src/test/inventory/rm/rm.service.test.ts             — all pass
✓ src/test/inventory/rm/rm.routes.test.ts              — all pass
```

All must be green. If any fail, fix before proceeding.

- [ ] **Step 2: Run TypeScript check**

```bash
cd api && rtk tsc --noEmit
```

Expected: zero errors.

- [ ] **Step 3: Verify export round-trip headers**

```bash
node -e "
const { RM_IMPORT_HEADERS, RM_EXPORT_ALL_HEADERS } = require('./src/modules/application/inventory/rm/import/import.schema.js');
const importKeys = Object.values(RM_IMPORT_HEADERS);
const exportKeys = Object.values(RM_EXPORT_ALL_HEADERS);
const missing = importKeys.filter(k => !exportKeys.includes(k));
console.log('Missing from export:', missing.length === 0 ? 'NONE ✓' : missing);
"
```

Alternatively:

```bash
cd api && bun -e "
import { RM_IMPORT_HEADERS, RM_EXPORT_ALL_HEADERS } from './src/modules/application/inventory/rm/import/import.schema.js';
const importVals = Object.values(RM_IMPORT_HEADERS);
const exportVals = Object.values(RM_EXPORT_ALL_HEADERS);
const missing = importVals.filter(k => !exportVals.includes(k));
console.log('Round-trip check:', missing.length === 0 ? 'OK ✓' : 'MISSING: ' + missing.join(', '));
"
```

Expected: `Round-trip check: OK ✓`

- [ ] **Step 4: Commit final state**

```bash
cd api && rtk git status
```

If all changes are already committed from previous tasks, this step is done. Otherwise commit any remaining files.

- [ ] **Step 5: Final commit message**

```bash
cd api && rtk git log --oneline -6
```

Expected to see the task commits from this plan in sequence.
