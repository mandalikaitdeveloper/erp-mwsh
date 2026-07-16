# FG Header SLUG Alignment + Sheet Resync-All — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Samakan header CSV/Sheet FG ke `SLUG CODE SAFETY NAME CATEGORY GENDER SIZE UOM DISTRIBUTION`, slug jadi identity (ganti UID/UUID), plus endpoint sheet resync-all batch dengan progress.

**Architecture:** Single-source header constants di `import.schema.ts`; import matching dua jalur (slug = key pasti, fallback code) dengan bulk upsert dua fase (UPDATE-by-slug + INSERT ON CONFLICT code) per-chunk transaction; sheet sync kolom A = slug; resync-all = satu job BullMQ batch `writeRange` chunk 5.000 dengan `updateProgress` object.

**Tech Stack:** Bun, Hono, Prisma (raw SQL `Prisma.sql` + unnest/VALUES), BullMQ + Redis, googleapis Sheets v4, Zod, `bun:test`.

**Spec:** `docs/superpowers/specs/2026-07-03-fg-header-slug-alignment-design.md` — baca dulu sebelum mengerjakan task.

## Global Constraints

- Header CSV (verbatim): `SLUG, CODE, SAFETY, NAME, CATEGORY, GENDER, SIZE, UOM, DISTRIBUTION, Z VALUE, LEAD TIME`; sheet hanya 9 pertama (tanpa Z VALUE/LEAD TIME).
- Slug write-once: di-generate `normalizeSlug(code)` saat create, TIDAK PERNAH di-`SET` pada UPDATE apa pun.
- R002: setiap handler mutasi panggil `logActivity`. R004: `sendSuccess`, bukan `c.json`. R005: tidak ada derived `RequestCreate*/RequestUpdate*` export. R006: route `export default`. R007: mutasi tunggal try/catch P2025/P2002. D1: prisma hanya di service/worker/bulk.
- Raw SQL: `Prisma.sql` tagged template + `Prisma.join`; row type eksplisit; TANPA `$queryRawUnsafe`.
- Type safety: tanpa `any` (test file boleh `as any` untuk mock, pola existing).
- Chunk import = 500 (per-chunk `$transaction`, `maxWait 10000, timeout 60000`); chunk resync-all writeRange = 5.000.
- Fixed jobId resync-all: `fg-sheet-resync-all`.
- HTTP: 202 enqueue, 200 status, 409 conflict, 503 sync off, 404 job absent.
- Test: `bun test <path>`. Commit pakai `rtk git ...`.
- Jalankan test dari root repo `/Users/flamboyan/Documents/api`.

---

### Task 1: Header constants + preview row type (`import.schema.ts`)

**Files:**

- Modify: `src/modules/application/inventory/fg/import/import.schema.ts`

**Interfaces:**

- Produces: `FG_IMPORT_HEADERS.slug = "SLUG"` (key `uid` DIHAPUS), `FG_SHEET_HEADERS: readonly string[]` (9 kolom), `FGImportRowSchema` dengan key `SLUG`, `FGImportPreviewRow.slug: string | null` (field `uid` DIHAPUS).
- Catatan: task ini MERUSAK kompilasi `import.service.ts` (masih pakai `UID`) — diperbaiki Task 2. Jangan jalankan full test suite di task ini, cukup pastikan edit sesuai. Commit digabung di Task 2.

- [ ] **Step 1: Edit `FG_IMPORT_HEADERS` + tambah `FG_SHEET_HEADERS`**

Ganti blok `FG_IMPORT_HEADERS` (baris 3-15) menjadi:

```ts
export const FG_IMPORT_HEADERS = {
    slug: "SLUG",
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

// Google Sheet: A..I — 9 kolom pertama, tanpa Z VALUE / LEAD TIME
export const FG_SHEET_HEADERS = [
    FG_IMPORT_HEADERS.slug,
    FG_IMPORT_HEADERS.code,
    FG_IMPORT_HEADERS.safety,
    FG_IMPORT_HEADERS.name,
    FG_IMPORT_HEADERS.category,
    FG_IMPORT_HEADERS.gender,
    FG_IMPORT_HEADERS.size,
    FG_IMPORT_HEADERS.uom,
    FG_IMPORT_HEADERS.distribution,
] as const;
```

- [ ] **Step 2: Ganti key schema `uid` → `slug` di `FGImportRowSchema`**

Baris `[FG_IMPORT_HEADERS.uid]: ...` menjadi:

```ts
    [FG_IMPORT_HEADERS.slug]:         z.preprocess(sanitizeString, z.string().optional()),
```

- [ ] **Step 3: Ganti `FGImportPreviewRow.uid` → `slug`**

Di type `FGImportPreviewRow`, ganti `uid: string | null;` menjadi `slug: string | null;`. Update komentar `warnings` menjadi `// non-fatal (update/create/CODE berubah/restore) — row tetap diproses`.

---

### Task 2: Preview decision matrix (`import.service.ts`)

**Files:**

- Modify: `src/modules/application/inventory/fg/import/import.service.ts`
- Test: `src/test/inventory/fg/import/import.service.test.ts`

**Interfaces:**

- Consumes: `FG_IMPORT_HEADERS`, `FGImportPreviewRow` (Task 1).
- Produces: `preview(buffer)` menerapkan matrix case 1–6 spec §3; response rows punya `slug` (bukan `uid`).

**Decision matrix (dari spec §3, CODE selalu wajib):**

| #   | SLUG file          | Kondisi                                              | Hasil                                                                                                                                                                               |
| --- | ------------------ | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | kosong             | code ada di DB                                       | warning `"Kode sudah ada di DB — akan di-update"`                                                                                                                                   |
| 2   | kosong             | code tidak ada                                       | warning `"Kode baru — akan di-create"`                                                                                                                                              |
| 3   | ketemu di DB       | code DB = code file                                  | tanpa warning                                                                                                                                                                       |
| 4   | ketemu di DB       | code DB ≠ code file, code file belum dipakai FG lain | warning `` `CODE berubah dari ${target.code} ke ${pr.code}` ``                                                                                                                      |
| 5   | ketemu di DB       | code file dipakai FG lain                            | error `"CODE sudah dipakai produk lain"`                                                                                                                                            |
| 6   | tidak ketemu di DB | apapun                                               | error `"SLUG tidak dikenal. Hapus nilai SLUG di baris ini lalu upload ulang — sistem akan match by CODE. Slug benar dari DB otomatis dipakai saat export & sheet sync berikutnya."` |

Tambahan: target match (case 1/3/4) yang `deleted_at != null` → warning `"FG di trash — akan di-restore saat mode update"`.

- [ ] **Step 1: Update `colIdx` + `rowObj`**

Di `preview()`: ganti `uid: headers.indexOf("UID")` → `slug: headers.indexOf("SLUG")`. Di `rowObj`: ganti `UID: colIdx.uid >= 0 ? r[colIdx.uid] : undefined` → `SLUG: colIdx.slug >= 0 ? r[colIdx.slug] : undefined`. Di kedua cabang push `previewRows` ganti `uid: rowObj.UID ?? null` → `slug: rowObj.SLUG ?? null` dan `uid: data.UID ?? null` → `slug: data.SLUG ?? null`.

- [ ] **Step 2: Ganti blok lookup existing (baris ±108-126) dengan matrix**

Hapus blok `if (allValidCodes.size > 0) { ... }` lama, juga `allValidCodes` (ganti pengumpulan set). Kode baru setelah loop parsing:

```ts
const validRows = previewRows.filter((r) => r.errors.length === 0);
const slugSet = new Set(
    validRows.map((r) => r.slug).filter((s): s is string => !!s),
);
const codeSet = new Set(validRows.map((r) => r.code));

type ExistingFG = {
    id: string;
    slug: string;
    code: string;
    deleted_at: Date | null;
};
let bySlug = new Map<string, ExistingFG>();
let byCode = new Map<string, ExistingFG>();

if (codeSet.size > 0 || slugSet.size > 0) {
    const existing = await prisma.finishGood.findMany({
        where: {
            OR: [
                { slug: { in: Array.from(slugSet) } },
                { code: { in: Array.from(codeSet) } },
            ],
        },
        select: { id: true, slug: true, code: true, deleted_at: true },
    });
    bySlug = new Map(existing.map((fg) => [fg.slug, fg]));
    byCode = new Map(existing.map((fg) => [fg.code, fg]));
}

for (const pr of validRows) {
    if (pr.slug) {
        const target = bySlug.get(pr.slug);
        if (!target) {
            pr.errors.push(
                "SLUG tidak dikenal. Hapus nilai SLUG di baris ini lalu upload ulang — sistem akan match by CODE. Slug benar dari DB otomatis dipakai saat export & sheet sync berikutnya.",
            );
            continue;
        }
        if (target.code !== pr.code) {
            const codeOwner = byCode.get(pr.code);
            if (codeOwner && codeOwner.slug !== pr.slug) {
                pr.errors.push("CODE sudah dipakai produk lain");
                continue;
            }
            pr.warnings.push(`CODE berubah dari ${target.code} ke ${pr.code}`);
        }
        if (target.deleted_at)
            pr.warnings.push("FG di trash — akan di-restore saat mode update");
    } else {
        const codeOwner = byCode.get(pr.code);
        if (codeOwner) {
            pr.warnings.push("Kode sudah ada di DB — akan di-update");
            if (codeOwner.deleted_at)
                pr.warnings.push(
                    "FG di trash — akan di-restore saat mode update",
                );
        } else {
            pr.warnings.push("Kode baru — akan di-create");
        }
    }
}
```

Catatan: `totalCount/validCount/invalidCount` dihitung SETELAH loop matrix (matrix bisa menambah errors → row jadi invalid). Pindahkan tiga baris perhitungan itu ke bawah loop matrix.

- [ ] **Step 3: Update test existing yang menyebut `uid`/`UID`**

Di `src/test/inventory/fg/import/import.service.test.ts`: cari semua `UID`/`uid` → sesuaikan jadi `SLUG`/`slug` (header file test, assertion field). Header file XLSX/CSV buatan test yang memakai `"UID"` diganti `"SLUG"`.

- [ ] **Step 4: Tambah test matrix (append ke file test yang sama)**

```ts
describe("preview — slug matching matrix", () => {
    // Helper buildCsv sudah ada di file test ini (atau buat serupa pola existing):
    // header: SLUG,CODE,NAME,GENDER,SIZE

    test("case 6: slug tidak dikenal → row error dengan instruksi hapus SLUG", async () => {
        const buf = buildCsv([
            ["SLUG", "CODE", "NAME", "GENDER", "SIZE"],
            ["slug-tidak-ada", "IMP-X1", "Produk X", "UNISEX", "50"],
        ]);
        const res = await preview(buf);
        expect(res.invalid).toBe(1);
        expect(res.rows[0]!.errors[0]).toContain("SLUG tidak dikenal");
    });

    test("case 4: slug valid + code berubah → warning CODE berubah", async () => {
        const fg = await createTestFG({ code: "IMP-OLD" }); // helper existing di file test
        const buf = buildCsv([
            ["SLUG", "CODE", "NAME", "GENDER", "SIZE"],
            [fg.slug, "IMP-NEW", "Produk", "UNISEX", "50"],
        ]);
        const res = await preview(buf);
        expect(res.valid).toBe(1);
        expect(
            res.rows[0]!.warnings.some((w) =>
                w.includes("CODE berubah dari IMP-OLD ke IMP-NEW"),
            ),
        ).toBe(true);
    });

    test("case 5: slug valid + code dipakai FG lain → error", async () => {
        const fgA = await createTestFG({ code: "IMP-A" });
        await createTestFG({ code: "IMP-B" });
        const buf = buildCsv([
            ["SLUG", "CODE", "NAME", "GENDER", "SIZE"],
            [fgA.slug, "IMP-B", "Produk", "UNISEX", "50"],
        ]);
        const res = await preview(buf);
        expect(res.invalid).toBe(1);
        expect(res.rows[0]!.errors[0]).toBe("CODE sudah dipakai produk lain");
    });

    test("case 1-2: tanpa slug → behavior lama by CODE", async () => {
        await createTestFG({ code: "IMP-EXIST" });
        const buf = buildCsv([
            ["SLUG", "CODE", "NAME", "GENDER", "SIZE"],
            ["", "IMP-EXIST", "Produk", "UNISEX", "50"],
            ["", "IMP-BARU", "Produk", "UNISEX", "50"],
        ]);
        const res = await preview(buf);
        expect(res.valid).toBe(2);
        expect(res.rows[0]!.warnings[0]).toContain("akan di-update");
        expect(res.rows[1]!.warnings[0]).toContain("akan di-create");
    });
});
```

Sesuaikan nama helper (`buildCsv`, `createTestFG`) dengan yang benar-benar ada di file test — kalau tidak ada, buat mengikuti pola file test import existing (lihat bagaimana test existing membangun buffer XLSX via `ParseXLSX` counterpart).

- [ ] **Step 5: Run test**

Run: `bun test src/test/inventory/fg/import/import.service.test.ts`
Expected: PASS semua (existing yang di-update + matrix baru).

- [ ] **Step 6: Commit**

```bash
rtk git add src/modules/application/inventory/fg/import/import.schema.ts src/modules/application/inventory/fg/import/import.service.ts src/test/inventory/fg/import/import.service.test.ts
rtk git commit -m "feat(fg-import): SLUG header replaces UID, preview slug matching matrix"
```

---

### Task 3: Bulk upsert dua fase (`bulk.upsert.ts`)

**Files:**

- Modify: `src/modules/application/inventory/fg/import/bulk/bulk.upsert.ts`

**Interfaces:**

- Consumes: —
- Produces:
    - `BulkFGRow` + field `slug: string | null` (file slug; null = jalur CODE).
    - `bulkUpsertFG(tx, rows, mode): Promise<UpsertedRow[]>` — signature tetap, `UpsertedRow = { id: string; code: string }`; internal: fase U (UPDATE by slug) + fase I (INSERT ON CONFLICT code). Fase U SKIP saat `mode === "skip"`.
    - Slug TIDAK di-update di kedua fase (write-once).

- [ ] **Step 1: Tambah `slug` ke `BulkFGRow`**

```ts
export type BulkFGRow = {
    slug: string | null;
    code: string;
    // ...field lain tetap
};
```

- [ ] **Step 2: Implement dua fase di `bulkUpsertFG`**

Ganti isi fungsi (pertahankan pass forecast params di akhir):

```ts
export async function bulkUpsertFG(
    tx: Prisma.TransactionClient,
    rows: BulkFGRow[],
    mode: "skip" | "update",
): Promise<UpsertedRow[]> {
    if (rows.length === 0) return [];

    const now = new Date();
    const slugRows = rows.filter((r) => r.slug !== null);
    const codeRows = rows.filter((r) => r.slug === null);

    const upserted: UpsertedRow[] = [];

    // Fase U — match by slug (key pasti). mode=skip → slug rows dilewati (inherently update).
    if (mode === "update" && slugRows.length > 0) {
        const updateValues = slugRows.map(
            (row) =>
                Prisma.sql`(
                ${row.slug},
                ${row.code},
                ${row.name},
                ${row.gender},
                ${row.category_id},
                ${row.size_id},
                ${row.unit_id},
                ${row.updated_by}
            )`,
        );
        const updatedRows = await tx.$queryRaw<UpsertedRow[]>`
            UPDATE finish_goods SET
                code        = v.code,
                name        = v.name,
                gender      = CAST(v.gender AS "GENDER"),
                category_id = CAST(v.category_id AS INTEGER),
                size_id     = CAST(v.size_id AS INTEGER),
                unit_id     = CAST(v.unit_id AS INTEGER),
                updated_by  = v.updated_by,
                updated_at  = NOW(),
                deleted_at  = NULL
            FROM (VALUES ${Prisma.join(updateValues)})
                AS v(slug, code, name, gender, category_id, size_id, unit_id, updated_by)
            WHERE finish_goods.slug = v.slug
            RETURNING finish_goods.id, finish_goods.code
        `;
        upserted.push(...updatedRows);
    }

    // Fase I — jalur CODE (behavior lama, slug generate saat insert saja)
    if (codeRows.length > 0) {
        const fgValues = codeRows.map(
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

        if (mode === "update") {
            const res = await tx.$queryRaw<UpsertedRow[]>`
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
            upserted.push(...res);
        } else {
            const res = await tx.$queryRaw<UpsertedRow[]>`
                INSERT INTO finish_goods
                    (id, code, slug, name, gender, category_id, size_id, unit_id, updated_by, created_at, updated_at)
                VALUES ${Prisma.join(fgValues)}
                ON CONFLICT (code) DO NOTHING
                RETURNING id, code
            `;
            upserted.push(...res);
        }
    }

    if (upserted.length === 0) return [];

    // Pass 2: forecast params — TIDAK berubah dari existing, tapi rowsByCode
    // harus memuat SEMUA rows (slug + code path); RETURNING code = code baru = code file.
    const rowsByCode = new Map(rows.map((r) => [r.code, r]));
    // ...(blok forecastValues + INSERT ... ON CONFLICT (fg_id) existing, tidak berubah)

    return upserted;
}
```

PENTING: kolom `gender` di fase U dikirim sebagai text lalu `CAST(v.gender AS "GENDER")` di SET (VALUES dari parameter tidak membawa type enum). `category_id`/`size_id`/`unit_id` di-CAST INTEGER karena VALUES parameter bisa ter-infer text/unknown.

- [ ] **Step 3: Compile check**

Run: `bunx tsc --noEmit 2>&1 | grep -v "import.worker"` (worker masih error sampai Task 7 — abaikan errornya, pastikan `bulk.upsert.ts` sendiri bersih).
Expected: tidak ada error dari `bulk.upsert.ts`. (Test perilaku bulk dijalankan lewat worker test di Task 7.)

- [ ] **Step 4: Commit**

```bash
rtk git add src/modules/application/inventory/fg/import/bulk/bulk.upsert.ts
rtk git commit -m "feat(fg-import): two-phase bulk upsert — UPDATE by slug + INSERT ON CONFLICT code"
```

---

### Task 4: Export slug (`fg.service.ts`)

**Files:**

- Modify: `src/modules/application/inventory/fg/fg.service.ts` (fungsi `exportCsv`, ±baris 416-431)
- Test: `src/test/inventory/fg/fg.service.test.ts` (assertion export, bila ada)

**Interfaces:**

- Consumes: `EXPORT_ALL_HEADERS` (sudah otomatis memuat `slug: "SLUG"` dari Task 1).
- Produces: CSV export kolom SLUG terisi `fg.slug`.

- [ ] **Step 1: Ganti row builder**

Di `exportCsv`, ganti `uid: "",` (dengan komentarnya) menjadi:

```ts
            slug:         fg.slug,                                             // identity — round-trip via slug
```

- [ ] **Step 2: Update test export existing**

Di `src/test/inventory/fg/fg.service.test.ts` cari assertion yang menyebut `UID`/`uid` pada exportCsv → ganti `SLUG`/`slug`; assertion nilai kolom pertama yang tadinya `""` → sekarang slug FG test. Tambah assertion header:

```ts
const csv = buffer.toString("utf-8");
const headerLine = csv.split("\n")[0]!;
expect(headerLine).toContain(
    "SLUG,CODE,SAFETY,NAME,CATEGORY,GENDER,SIZE,UOM,DISTRIBUTION",
);
```

- [ ] **Step 3: Run test**

Run: `bun test src/test/inventory/fg/fg.service.test.ts`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
rtk git add src/modules/application/inventory/fg/fg.service.ts src/test/inventory/fg/fg.service.test.ts
rtk git commit -m "feat(fg-export): fill SLUG column with real slug"
```

---

### Task 5: `GoogleSheetsClient.clearRange` (`src/lib/google-sheets.ts`)

**Files:**

- Modify: `src/lib/google-sheets.ts`

**Interfaces:**

- Produces: `clearRange(range: string): Promise<void>` — `values.clear` pada `${tabName}!${range}`. Business-agnostic (B1 aman).

- [ ] **Step 1: Tambah method setelah `appendRange`**

```ts
    async clearRange(range: string): Promise<void> {
        await this.api.spreadsheets.values.clear({
            spreadsheetId: this.spreadsheetId,
            range:         `${this.tabName}!${range}`,
        });
    }
```

- [ ] **Step 2: Compile check + commit**

Run: `bunx tsc --noEmit 2>&1 | grep google-sheets`
Expected: kosong.

```bash
rtk git add src/lib/google-sheets.ts
rtk git commit -m "feat(lib): GoogleSheetsClient.clearRange via values.clear"
```

---

### Task 6: Sheet per-record — kolom A slug, drop Z VALUE/LEAD TIME

**Files:**

- Modify: `src/modules/application/inventory/fg/sheet/sheet.service.ts` (konstanta + `handle`)
- Modify: `src/modules/application/inventory/fg/sheet/sheet.utils.ts`
- Test: `src/test/inventory/fg/sheet/sheet.service.handle.test.ts`, `src/test/inventory/fg/sheet/sheet.utils.test.ts`

**Interfaces:**

- Consumes: `FG_SHEET_HEADERS` (Task 1).
- Produces: `fgToDataRow(fg): string[]` — 8 nilai (B–I); `handle(payload)` match baris by `fg.slug` di kolom A; konstanta `HEADER_RANGE = "A1:I1"`, `SLUG_COLUMN_RANGE = "A2:A"`, `APPEND_ANCHOR = "A:I"`, `rowDataRange = B{n}:I{n}` (dipakai lagi Task 7).

- [ ] **Step 1: Update `sheet.utils.ts` — hapus 2 baris terakhir**

`fgToDataRow` menjadi 8 nilai: hapus baris `// J: Z VALUE` dan `// K: LEAD TIME`; update komentar fungsi jadi `// Returns 8 values (B-I). Caller prepends fg.slug for append: [fg.slug, ...fgToDataRow(fg)]`.

- [ ] **Step 2: Update konstanta `sheet.service.ts`**

```ts
import { FG_SHEET_HEADERS } from "../import/import.schema.js";

const EXPECTED_HEADERS = [...FG_SHEET_HEADERS];
const HEADER_RANGE = "A1:I1";
const SLUG_COLUMN_RANGE = "A2:A";
const APPEND_ANCHOR = "A:I";
const rowDataRange = (n: number) => `B${n}:I${n}`;
```

(Hapus `UUID_COLUMN_RANGE`.)

- [ ] **Step 3: Update `handle()` — match by slug**

Branch `upsert`: setelah header check, ganti blok pencarian:

```ts
const slugs = await client.readRange(SLUG_COLUMN_RANGE);
const rowIndex = slugs.findIndex((row) => row[0] === fg.slug);
const dataRow = fgToDataRow(fg as FGWithRelations);

if (rowIndex === -1) {
    await client.appendRange(APPEND_ANCHOR, [[fg.slug, ...dataRow]]);
} else {
    const sheetRow = rowIndex + 2;
    await client.writeRange(rowDataRange(sheetRow), [dataRow]);
}
```

Branch `delete`: perlu fetch slug dulu (record soft-delete masih ada di DB):

```ts
    } else {
        const fg = await prisma.finishGood.findUnique({ where: { id: payload.fgId } });
        if (!fg) return; // hard-gone: biarkan; resync-all berikutnya membersihkan
        const slugs    = await client.readRange(SLUG_COLUMN_RANGE);
        const rowIndex = slugs.findIndex((row) => row[0] === fg.slug);
        if (rowIndex !== -1) {
            await client.deleteRow(rowIndex + 2);
        }
    }
```

- [ ] **Step 4: Update tests**

`sheet.utils.test.ts`: assertion panjang array `10` → `8`; hapus assertion index 8/9 (z_value/lead_time).

`sheet.service.handle.test.ts`:

- `EXPECTED_HEADERS` konstanta test → `["SLUG","CODE","SAFETY","NAME","CATEGORY","GENDER","SIZE","UOM","DISTRIBUTION"]`.
- Mock `readRange`: `if (range === "A1:I1") return [EXPECTED_HEADERS];`
- Assertion append: `expect(range).toBe("A:I");` dan `expect(values[0]![0]).toBe(dbFG!.slug);` (bukan `.id`).
- Assertion write existing row: range `B2:I2` dsb.
- Test delete: mock `readRange("A2:A")` mengembalikan `[[dbFG.slug]]` (bukan id).

- [ ] **Step 5: Run tests**

Run: `bun test src/test/inventory/fg/sheet/sheet.utils.test.ts src/test/inventory/fg/sheet/sheet.service.handle.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
rtk git add src/modules/application/inventory/fg/sheet/ src/test/inventory/fg/sheet/
rtk git commit -m "feat(fg-sheet): column A = slug, drop Z VALUE/LEAD TIME, header A1:I1"
```

---

### Task 7: Import worker — per-chunk tx, counter akurat, dedupe slug

**Files:**

- Modify: `src/modules/application/inventory/fg/import/queue/import.worker.ts`
- Test: `src/test/inventory/fg/import/import.worker.test.ts`

**Interfaces:**

- Consumes: `bulkUpsertFG` + `BulkFGRow.slug` (Task 3), `FGImportPreviewRow.slug` (Task 1).
- Produces: `processFGImportJob(job): Promise<FGImportJobResult>` dengan counter `{created, updated, skipped, restored}` akurat. (Trigger resync-all ditambahkan Task 8 — BUKAN di task ini.)

- [ ] **Step 1: Restruktur `processFGImportJob`**

Perubahan terhadap kode existing:

1. Dedupe key: `rowMap.set(row.slug ?? row.code, row);`
2. Master data (kategori/size/unit): pindah ke transaksi sendiri SEBELUM loop chunk (kode upsert master sama persis, hanya dibungkus `prisma.$transaction(async (tx) => { ... return { categoryMap, sizeMap, unitMap }; }, { maxWait: 10000, timeout: 60000 })`).
3. `bulkRows` mapping tambah `slug: r.slug,` di properti pertama.
4. Loop chunk — SATU `$transaction` PER CHUNK + pre-select untuk klasifikasi + catch P2002:

```ts
const chunks = chunkArray(bulkRows, 500);
let created = 0;
let updated = 0;
let restored = 0;
const warnings: string[] = validRows.flatMap((r) => r.warnings);

let done = 0;
for (const chunk of chunks) {
    try {
        const res = await prisma.$transaction(
            async (tx) => {
                const chunkSlugs = chunk
                    .map((r) => r.slug)
                    .filter((s): s is string => !!s);
                const chunkCodes = chunk.map((r) => r.code);
                const preExisting = await tx.finishGood.findMany({
                    where: {
                        OR: [
                            { slug: { in: chunkSlugs } },
                            { code: { in: chunkCodes } },
                        ],
                    },
                    select: { slug: true, code: true, deleted_at: true },
                });
                const upserted = await bulkUpsertFG(tx, chunk, mode);
                return { preExisting, upserted };
            },
            { maxWait: 10000, timeout: 60000 },
        );

        const preCodes = new Set(res.preExisting.map((p) => p.code));
        const preSlugs = new Set(res.preExisting.map((p) => p.slug));
        for (const u of res.upserted) {
            // fase U mengubah code — cek keanggotaan via slug ATAU code lama/baru
            if (preCodes.has(u.code)) updated++;
            else {
                const row = chunk.find((r) => r.code === u.code);
                if (row?.slug && preSlugs.has(row.slug)) updated++;
                else created++;
            }
        }
        if (mode === "update") {
            const processedSlugs = new Set(
                chunk.map((r) => r.slug).filter(Boolean),
            );
            const processedCodes = new Set(chunk.map((r) => r.code));
            for (const p of res.preExisting) {
                if (!p.deleted_at) continue;
                if (processedSlugs.has(p.slug) || processedCodes.has(p.code)) {
                    restored++;
                    warnings.push(`FG ${p.code} dipulihkan dari trash`);
                }
            }
        }
    } catch (err) {
        if (
            err instanceof Prisma.PrismaClientKnownRequestError &&
            err.code === "P2002"
        ) {
            warnings.push(
                `Chunk ${chunk.length} baris gagal: duplikasi CODE (race) — baris dilewati`,
            );
        } else {
            throw err;
        }
    }
    done += chunk.length;
    await job.updateProgress(30 + Math.floor((done / bulkRows.length) * 60));
}
```

Import tambahan di atas file: `import { Prisma } from "@prisma/client";`

5. Return:

```ts
return {
    import_id,
    total: cache.total,
    created,
    updated,
    skipped: cache.total - created - updated,
    restored,
    warnings,
};
```

- [ ] **Step 2: Update worker tests**

Di `import.worker.test.ts`: sesuaikan assertion counter (sekarang akurat, bukan heuristik mode). Tambah:

```ts
test("counter akurat: mix create + update + slug row", async () => {
    const fgOld = await createTestFG({ code: "IWK-OLD" }); // helper pola existing
    seedCache([
        row({ code: "IWK-OLD", slug: null }), // update by code
        row({ code: "IWK-NEW", slug: null }), // create
        row({ code: "IWK-REN", slug: fgOld2.slug }), // update by slug (fgOld2 dibuat terpisah)
    ]);
    const result = await processFGImportJob(fakeJob({ mode: "update" }));
    expect(result.created).toBe(1);
    expect(result.updated).toBe(2);
});

test("mode=skip: slug rows dilewati", async () => {
    const fg = await createTestFG({ code: "IWK-SKIP" });
    seedCache([row({ code: "IWK-SKIP2", slug: fg.slug })]);
    const result = await processFGImportJob(fakeJob({ mode: "skip" }));
    expect(result.updated).toBe(0);
    expect(result.skipped).toBeGreaterThanOrEqual(1);
});

test("restore-from-trash: restored++ dan warning", async () => {
    const fg = await createTestFG({ code: "IWK-TRASH" });
    await prisma.finishGood.update({
        where: { id: fg.id },
        data: { deleted_at: new Date() },
    });
    seedCache([row({ code: "IWK-TRASH", slug: null })]);
    const result = await processFGImportJob(fakeJob({ mode: "update" }));
    expect(result.restored).toBe(1);
    expect(
        result.warnings.some((w) => w.includes("dipulihkan dari trash")),
    ).toBe(true);
    const after = await prisma.finishGood.findUnique({ where: { id: fg.id } });
    expect(after!.deleted_at).toBeNull();
});

test("rename code via slug: code berubah, slug tetap", async () => {
    const fg = await createTestFG({ code: "IWK-R1" });
    seedCache([row({ code: "IWK-R2", slug: fg.slug })]);
    await processFGImportJob(fakeJob({ mode: "update" }));
    const after = await prisma.finishGood.findUnique({ where: { id: fg.id } });
    expect(after!.code).toBe("IWK-R2");
    expect(after!.slug).toBe(fg.slug); // write-once
});
```

Sesuaikan helper (`seedCache`, `row`, `fakeJob`, `createTestFG`) dengan yang ada di file test existing — kalau namanya beda, ikuti nama existing; kalau belum ada, buat mengikuti pola setup existing di file itu (cache Redis di-seed via `ImportCacheService.save`).

- [ ] **Step 3: Run tests**

Run: `bun test src/test/inventory/fg/import/import.worker.test.ts`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
rtk git add src/modules/application/inventory/fg/import/queue/import.worker.ts src/test/inventory/fg/import/import.worker.test.ts
rtk git commit -m "feat(fg-import): per-chunk tx, accurate counters, slug dedupe + rename-code path"
```

---

### Task 8: Resync-all core — schema, queue, service, worker branch

**Files:**

- Modify: `src/modules/application/inventory/fg/sheet/sheet.schema.ts`
- Modify: `src/modules/application/inventory/fg/sheet/sheet.queue.ts`
- Modify: `src/modules/application/inventory/fg/sheet/sheet.service.ts`
- Modify: `src/modules/application/inventory/fg/sheet/sheet.worker.ts`
- Modify: `src/modules/application/inventory/fg/import/queue/import.worker.ts` (auto-trigger)
- Test: `src/test/inventory/fg/sheet/sheet.service.resync.test.ts` (tambah describe), `src/test/inventory/fg/sheet/sheet.worker.test.ts`

**Interfaces:**

- Consumes: `clearRange` (Task 5), `fgToDataRow` 8 kolom + `FG_SHEET_HEADERS` (Task 6), `chunkArray` (dari `../import/bulk/bulk.upsert.js`).
- Produces:
    - `RESYNC_ALL_JOB_ID = "fg-sheet-resync-all"` (export dari `sheet.queue.ts`).
    - `enqueueFGSheetResyncAll(): Promise<"queued" | "already_running" | "disabled">`.
    - `processResyncAll(job): Promise<ResyncAllProgress>`; `resyncAll(): Promise<ResponseResyncAllFGSheetDTO>`; `getResyncAllStatus(): Promise<ResponseFGSheetResyncAllStatusDTO>` (dipakai Task 9).

- [ ] **Step 1: `sheet.schema.ts` — union + DTO baru**

```ts
export const FGSheetSyncJobSchema = z.discriminatedUnion("action", [
    z.object({ action: z.literal("upsert"), fgId: z.string().guid() }),
    z.object({ action: z.literal("delete"), fgId: z.string().guid() }),
    z.object({ action: z.literal("resync_all") }),
]);
export type FGSheetSyncJobDTO = z.infer<typeof FGSheetSyncJobSchema>;
export type FGSheetRecordSyncJobDTO = Exclude<
    FGSheetSyncJobDTO,
    { action: "resync_all" }
>;

export type FGSheetResyncState =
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

export type ResponseResyncAllFGSheetDTO = { jobId: string; state: "queued" };

export type ResponseFGSheetResyncAllStatusDTO = {
    jobId: string;
    state: FGSheetResyncState;
    synced: number;
    total: number;
    percent: number;
};
```

(`ParamResyncFGSheetSchema`, `ResponseEnqueueFGSheetSyncDTO`, `ResponseResyncFailedFGSheetDTO` tetap.)

- [ ] **Step 2: `sheet.queue.ts` — enqueue resync-all**

```ts
export const RESYNC_ALL_JOB_ID = "fg-sheet-resync-all";

export async function enqueueFGSheetResyncAll(): Promise<
    "queued" | "already_running" | "disabled"
> {
    if (!env.FG_SHEET_SYNC_ENABLED) return "disabled";
    const q = getQueue();
    const existing = await q.getJob(RESYNC_ALL_JOB_ID);
    if (existing) {
        const state = await existing.getState();
        if (state === "completed" || state === "failed") {
            await existing.remove(); // BullMQ menolak jobId duplikat — bersihkan dulu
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
            removeOnComplete: { age: 3600 }, // job bertahan 1 jam agar status endpoint bisa baca 100%
            removeOnFail: { age: 3600 },
        },
    );
    return "queued";
}
```

- [ ] **Step 3: `sheet.service.ts` — processResyncAll + resyncAll + getResyncAllStatus**

Import tambahan: `import type { Job } from "bullmq";`, `ConflictError` dari lib errors, `chunkArray` dari `../import/bulk/bulk.upsert.js`, `enqueueFGSheetResyncAll, RESYNC_ALL_JOB_ID, getQueue` dari `./sheet.queue.js`, type `ResyncAllProgress, ResponseResyncAllFGSheetDTO, ResponseFGSheetResyncAllStatusDTO, FGSheetResyncState, FGSheetRecordSyncJobDTO` dari `./sheet.schema.js`. Signature `handle` diganti ke `FGSheetRecordSyncJobDTO`.

```ts
const RESYNC_CHUNK = 5000;

export const processResyncAll = async (
    job: Job,
): Promise<ResyncAllProgress> => {
    const client = getClient();
    const fgs = await prisma.finishGood.findMany({
        where: { deleted_at: null },
        include: {
            size: true,
            category: true,
            unit: true,
            forecast_param: true,
        },
        orderBy: { code: "asc" },
    });
    const total = fgs.length;

    await client.writeRange("A1:I1", [[...FG_SHEET_HEADERS]]);

    const matrix = (fgs as FGWithRelations[]).map((fg) => [
        fg.slug,
        ...fgToDataRow(fg),
    ]);
    const chunks = chunkArray(matrix, RESYNC_CHUNK);

    let synced = 0;
    let rowCursor = 2;
    for (const chunk of chunks) {
        await client.writeRange(
            `A${rowCursor}:I${rowCursor + chunk.length - 1}`,
            chunk,
        );
        rowCursor += chunk.length;
        synced += chunk.length;
        const percent =
            total === 0 ? 100 : Math.round((synced / total) * 1000) / 10;
        await job.updateProgress({ synced, total, percent });
    }

    // Bersihkan sisa baris lama di bawah data (mis. dari sheet era UUID)
    await client.clearRange(`A${total + 2}:I`);

    await prisma.fGSheetSyncFailure.updateMany({
        where: { resolved_at: null },
        data: { resolved_at: new Date() },
    });

    return { synced, total, percent: 100 };
};

export const resyncAll = async (): Promise<ResponseResyncAllFGSheetDTO> => {
    const result = await enqueueFGSheetResyncAll();
    if (result === "disabled")
        throw new ServiceUnavailableError("Sheet sync nonaktif");
    if (result === "already_running")
        throw new ConflictError("Resync sedang berjalan");
    return { jobId: RESYNC_ALL_JOB_ID, state: "queued" };
};

export const getResyncAllStatus =
    async (): Promise<ResponseFGSheetResyncAllStatusDTO> => {
        const job = await getQueue().getJob(RESYNC_ALL_JOB_ID);
        if (!job) throw new NotFoundError("Job resync tidak ditemukan");
        const rawState = await job.getState();
        const state = (
            rawState === "waiting" ? "queued" : rawState
        ) as FGSheetResyncState;
        if (state === "completed" && job.returnvalue) {
            return {
                jobId: RESYNC_ALL_JOB_ID,
                state,
                ...(job.returnvalue as ResyncAllProgress),
            };
        }
        const p = job.progress;
        const progress: ResyncAllProgress =
            typeof p === "object" && p !== null
                ? (p as ResyncAllProgress)
                : { synced: 0, total: 0, percent: 0 };
        return { jobId: RESYNC_ALL_JOB_ID, state, ...progress };
    };
```

- [ ] **Step 4: `sheet.worker.ts` — branch + guard**

Processor:

```ts
        async (job: Job<FGSheetSyncJobDTO>) => {
            const payload = FGSheetSyncJobSchema.parse(job.data);
            if (payload.action === "resync_all") {
                return processResyncAll(job);
            }
            await handle(payload);
        },
```

Guard di kedua handler (baris pertama fungsi):

```ts
if (job.data.action === "resync_all") return; // tidak punya fgId — bukan failure per-record
```

(`handleWorkerFailed` dan `handleWorkerCompleted`.)

- [ ] **Step 5: Auto-trigger setelah import sukses**

Di `import.worker.ts` `processFGImportJob`, SETELAH `ImportCacheService.remove(...)` dan sebelum `updateProgress(100)`:

```ts
// Sheet stale setelah bulk import — satu resync-all batch, bukan N job per-record
const trigger = await enqueueFGSheetResyncAll().catch((e: unknown) => {
    logger.warn("FG import: gagal enqueue resync-all", {
        error: (e as Error).message,
    });
    return "disabled" as const;
});
if (trigger === "queued") {
    warnings.push("Sheet resync-all di-enqueue otomatis setelah import");
}
```

Import: `import { enqueueFGSheetResyncAll } from "../../sheet/sheet.queue.js";`

- [ ] **Step 6: Tests**

Tambah ke `sheet.service.resync.test.ts` (pola spy `GoogleSheetsClient.prototype` seperti `sheet.service.handle.test.ts`; mock queue via `spyOn` module `sheet.queue.js`):

```ts
describe("processResyncAll", () => {
    test("writes header + data chunks + clears leftover + resolves failures", async () => {
        const fg = await createTestFG(); // FG dengan relasi lengkap
        await prisma.fGSheetSyncFailure.create({
            data: {
                fg_id: fg.id,
                action: "upsert",
                error_message: "x",
                attempt_count: 3,
                last_attempted_at: new Date(),
            },
        });

        const progressCalls: unknown[] = [];
        const fakeJob = {
            updateProgress: async (p: unknown) => {
                progressCalls.push(p);
            },
        } as any;

        const result = await processResyncAll(fakeJob);

        expect(writeRangeSpy.mock.calls[0]![0]).toBe("A1:I1"); // header dulu
        const [dataRange, dataValues] = writeRangeSpy.mock.calls[1] as [
            string,
            string[][],
        ];
        expect(dataRange).toBe(`A2:I${1 + result.total}`);
        expect(dataValues[0]![0]).toBe(fg.slug ?? ""); // col A = slug
        expect(clearRangeSpy).toHaveBeenCalledWith(`A${result.total + 2}:I`);
        expect(progressCalls.at(-1)).toMatchObject({ percent: 100 });
        const failure = await prisma.fGSheetSyncFailure.findFirst({
            where: { fg_id: fg.id },
        });
        expect(failure!.resolved_at).not.toBeNull();
    });

    test("resyncAll: 503 saat disabled, 409 saat already_running", async () => {
        // spy enqueueFGSheetResyncAll return "disabled" → expect ServiceUnavailableError
        // spy return "already_running" → expect ConflictError
    });
});
```

(Test kedua: implement dengan `spyOn` pada modul queue; assert `expect(resyncAll()).rejects.toThrow(...)`.)

`sheet.worker.test.ts`: tambah test guard —

```ts
test("handleWorkerFailed ignores resync_all jobs", async () => {
    const job = {
        data: { action: "resync_all" },
        attemptsMade: 3,
        opts: { attempts: 3 },
    } as any;
    await handleWorkerFailed(job, new Error("boom"));
    const count = await prisma.fGSheetSyncFailure.count();
    expect(count).toBe(0);
});
```

- [ ] **Step 7: Run tests**

Run: `bun test src/test/inventory/fg/sheet/ src/test/inventory/fg/import/import.worker.test.ts`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
rtk git add src/modules/application/inventory/fg/sheet/ src/modules/application/inventory/fg/import/queue/import.worker.ts src/test/inventory/fg/
rtk git commit -m "feat(fg-sheet): resync-all batch job with progress + auto-trigger after import"
```

---

### Task 9: Endpoints resync-all + status

**Files:**

- Modify: `src/modules/application/inventory/fg/sheet/sheet.controller.ts`
- Modify: `src/modules/application/inventory/fg/sheet/sheet.route.ts`
- Test: `src/test/inventory/fg/sheet/sheet.route.test.ts`

**Interfaces:**

- Consumes: `resyncAll()`, `getResyncAllStatus()` (Task 8).
- Produces: `POST /api/app/inventory/fg/sheet/resync-all` → 202; `GET /api/app/inventory/fg/sheet/resync-all/status` → 200.

- [ ] **Step 1: Cek permission key read**

Run: `rtk grep -rn "inventory:fg" src/lib/permissions.ts`
Pakai key read yang ada (mis. `inventory:fg:read`) untuk GET status; kalau tidak ada key read, pakai `inventory:fg:write` untuk keduanya.

- [ ] **Step 2: Controller**

```ts
export const resyncAllHandler = async (c: Context) => {
    const data = await sheetService.resyncAll();
    await logActivity(
        c,
        "CREATE",
        `Resync-all FG sheet enqueued #${data.jobId}`,
    );
    return sendSuccess(c, data, 202);
};

export const resyncAllStatusHandler = async (c: Context) => {
    const data = await sheetService.getResyncAllStatus();
    return sendSuccess(c, data, 200);
};
```

- [ ] **Step 3: Routes (sebelum `/resync/:slug` agar rapi, konflik path tidak ada)**

```ts
sheetRoute.post(
    "/resync-all",
    requirePerm("inventory:fg:write"),
    resyncAllHandler,
);

sheetRoute.get(
    "/resync-all/status",
    requirePerm("inventory:fg:read"), // sesuaikan hasil Step 1
    resyncAllStatusHandler,
);
```

- [ ] **Step 4: Integration tests (pola existing di `sheet.route.test.ts` — spy service)**

```ts
const resyncAllSpy = spyOn(sheetService, "resyncAll");
const resyncAllStatusSpy = spyOn(sheetService, "getResyncAllStatus");

describe("POST /api/app/inventory/fg/sheet/resync-all", () => {
    test("202 happy path", async () => {
        resyncAllSpy.mockImplementation(async () => ({
            jobId: "fg-sheet-resync-all",
            state: "queued" as const,
        }));
        const res = await app.request(
            "/api/app/inventory/fg/sheet/resync-all",
            { method: "POST", headers: auth(superToken) },
        );
        expect(res.status).toBe(202);
    });

    test("409 saat sudah berjalan", async () => {
        resyncAllSpy.mockImplementation(async () => {
            throw new ConflictError("Resync sedang berjalan");
        });
        const res = await app.request(
            "/api/app/inventory/fg/sheet/resync-all",
            { method: "POST", headers: auth(superToken) },
        );
        expect(res.status).toBe(409);
    });

    test("503 saat sync nonaktif", async () => {
        resyncAllSpy.mockImplementation(async () => {
            throw new ServiceUnavailableError("Sheet sync nonaktif");
        });
        const res = await app.request(
            "/api/app/inventory/fg/sheet/resync-all",
            { method: "POST", headers: auth(superToken) },
        );
        expect(res.status).toBe(503);
    });

    test("403 tanpa permission", async () => {
        const res = await app.request(
            "/api/app/inventory/fg/sheet/resync-all",
            { method: "POST", headers: auth(noPermToken) },
        );
        expect(res.status).toBe(403);
    });
});

describe("GET /api/app/inventory/fg/sheet/resync-all/status", () => {
    test("200 dengan progress", async () => {
        resyncAllStatusSpy.mockImplementation(async () => ({
            jobId: "fg-sheet-resync-all",
            state: "active" as const,
            synced: 7500,
            total: 12000,
            percent: 62.5,
        }));
        const res = await app.request(
            "/api/app/inventory/fg/sheet/resync-all/status",
            { headers: auth(superToken) },
        );
        expect(res.status).toBe(200);
        const body = (await res.json()) as {
            data: { synced: number; percent: number };
        };
        expect(body.data.synced).toBe(7500);
        expect(body.data.percent).toBe(62.5);
    });

    test("404 saat job tidak ada", async () => {
        resyncAllStatusSpy.mockImplementation(async () => {
            throw new NotFoundError("Job resync tidak ditemukan");
        });
        const res = await app.request(
            "/api/app/inventory/fg/sheet/resync-all/status",
            { headers: auth(superToken) },
        );
        expect(res.status).toBe(404);
    });
});
```

Import `ConflictError, ServiceUnavailableError, NotFoundError` dari lib errors; reset/restore spy di `afterEach`/`afterAll` pola existing.

- [ ] **Step 5: Run + commit**

Run: `bun test src/test/inventory/fg/sheet/sheet.route.test.ts`
Expected: PASS.

```bash
rtk git add src/modules/application/inventory/fg/sheet/ src/test/inventory/fg/sheet/sheet.route.test.ts
rtk git commit -m "feat(fg-sheet): resync-all + status endpoints"
```

---

### Task 10: Dokumentasi FE + Postman (`_temp/inventory/fg/`)

**Files:**

- Modify: `_temp/inventory/fg/import/README.md`, `_temp/inventory/fg/import/frontend-integration.md`
- Modify/Create: dokumentasi sheet FG di `_temp/inventory/fg/` (ikuti struktur folder existing; kalau belum ada folder `sheet/`, buat `_temp/inventory/fg/sheet/README.md` + `frontend-integration.md` meniru struktur `import/`)
- Modify: Postman collection tempat entri FG berada (cari: `rtk grep -rln "resync-failed" docs/ _temp/ --include="*.json"`)

**Interfaces:**

- Consumes: kontrak final Task 1–9.

- [ ] **Step 1: Update dokumen import**

Wajib termuat (spec §8):

1. Header CSV baru: `SLUG, CODE, SAFETY, NAME, CATEGORY, GENDER, SIZE, UOM, DISTRIBUTION, Z VALUE, LEAD TIME` — SLUG menggantikan UID; export mengisi SLUG asli; STATUS/UPDATED BY hanya di export (diabaikan importer).
2. Kolom SLUG: jangan diisi/diedit manual; datang dari export. Error `"SLUG tidak dikenal..."` → user hapus nilai SLUG di baris itu, upload ulang.
3. Decision matrix 6 case (salin tabel dari spec §3) + teks warning/error verbatim untuk preview UI.
4. Mode `skip|update` tidak berubah; hasil job kini akurat `{created, updated, skipped, restored, warnings}`; rename CODE hanya via baris ber-SLUG.
5. Setelah import sukses, BE auto-enqueue sheet resync-all (informasi, bukan aksi FE).

- [ ] **Step 2: Update/buat dokumen sheet + resync-all progress**

Wajib termuat:

1. Endpoint tabel: `POST /api/app/inventory/fg/sheet/resync-all` → 202 `{jobId, state}`; 409 sedang berjalan; 503 nonaktif. `GET /api/app/inventory/fg/sheet/resync-all/status` → 200 `{jobId, state, synced, total, percent}`; 404 belum pernah/expired (>1 jam).
2. Alur FE: POST → 202 → poll GET status tiap ±2 detik → progress bar dari `synced/total` + `percent` → stop saat `state ∈ {completed, failed}` → 409 saat POST berarti resync sudah jalan → langsung mulai poll.
3. Contoh response JSON tiap state (queued/active/completed/failed).
4. Sheet layout baru: A=SLUG (key), B–I data, tanpa Z VALUE/LEAD TIME.

- [ ] **Step 3: Tambah entri Postman**

Dua request baru (folder FG Sheet): POST resync-all (tanpa body) + GET status. Ikuti format entri `resync-failed` existing.

- [ ] **Step 4: Commit**

```bash
rtk git add _temp/inventory/fg/ docs/
rtk git commit -m "docs(fg): SLUG header contract, matrix, resync-all progress FE guide + postman"
```

---

### Task 11: Verifikasi akhir

**Files:** —

- [ ] **Step 1: Type check penuh**

Run: `bunx tsc --noEmit`
Expected: 0 error.

- [ ] **Step 2: Full test FG**

Run: `bun test src/test/inventory/fg/`
Expected: PASS semua.

- [ ] **Step 3: Full suite**

Run: `bun test`
Expected: PASS (tidak ada regresi module lain — perhatikan test yang mem-parse header export FG).

- [ ] **Step 4: Commit sisa (kalau ada perbaikan)**

```bash
rtk git add -A && rtk git commit -m "test(fg): fix remaining assertions for SLUG header alignment"
```

---

## Self-Review Checklist (sudah dijalankan)

- Spec coverage: §2→T1/T4/T6, §3→T2/T3/T7, §4→T4, §5→T6, §6→T8/T9, §7→T2/T8/T9 tests, §8→T10, §9→semua task test steps. Migrasi sheet lama = jalankan `POST /resync-all` sekali setelah deploy (operasional, tercatat di T10 docs).
- Placeholder: tidak ada TBD/TODO; helper test yang tidak pasti namanya diberi instruksi eksplisit "ikuti pola existing di file itu".
- Type consistency: `FGSheetRecordSyncJobDTO` (T8 schema = T8 service), `ResyncAllProgress` konsisten T8, `UpsertedRow {id, code}` tetap (T3→T7), `BulkFGRow.slug` (T3→T7), `FG_SHEET_HEADERS` (T1→T6→T8).
