# Suppliers FG Alignment — Import Preview Matrix + Resync-All — Design

**Tanggal:** 2026-07-04
**Branch:** `feature/suppliers-fg-alignment`
**Modul:** `api/src/modules/application/suppliers/**`

## 1. Latar Belakang & Tujuan

Module FG telah di-align ke pola SLUG di semua surface (import, export, sheet sync)
via PR #45. Module Suppliers punya struktur serupa tapi belum memiliki:

1. **Preview matrix berbasis SLUG** — preview hanya melakukan pencocokan naif, tanpa
   DB slug check, tanpa field `warnings[]`, tanpa instruksi eksplisit per-baris.
2. **Resync-all endpoint** — hanya tersedia `resync-failed` dan `resync/:slug`. Tidak
   ada cara rebuild seluruh sheet dari DB.
3. **Code conflict check untuk baris baru** — baris yang akan di-create tidak
   divalidasi apakah CODE sudah dipakai supplier lain.

Keputusan produk (hasil brainstorming):

1. **Import unknown SLUG = error** (Opsi A, sama seperti FG case 6) — bukan silent
   create-new. Slug stale/rusak harus dihapus dari file, bukan ditebak.
2. **Resync-all ditambahkan ke BOTH** — non-fragrance dan fragrance sheet sync,
   karena keduanya butuh rebuild dari DB.
3. **Import sukses → auto-trigger resync-all** (pola FG) — tidak sync per-record di
   worker, satu batch bersih.
4. **Suppliers ON CONFLICT (slug)** — beda dari FG (ON CONFLICT code). Matrix
   4-case, lebih sederhana dari FG 6-case. Tidak ada CODE-rename scenario.

## 2. Kontrak Header (single source — tidak berubah)

Header sudah sesuai: `SUPPLIER_IMPORT_HEADERS` di `import/import.schema.ts` sudah
punya key `slug: "SLUG"` (tidak ada UID). `supplierToRow()` di `sheet/sheet.utils.ts`
sudah menyertakan `s.slug` di index 0 (kolom A).

```ts
export const SUPPLIER_IMPORT_HEADERS = {
    slug:     "SLUG",      // A — optional di file import
    code:     "CODE",      // B — wajib
    name:     "NAME",      // C — wajib
    country:  "COUNTRY",   // D — optional
    phone:    "PHONE",     // E — optional
    currency: "CURRENCY",  // F — wajib
    source:   "SOURCE",    // G — wajib
    address:  "ADDRESS",   // H — optional
} as const;
```

`EXPECTED_HEADERS = Object.values(SUPPLIER_IMPORT_HEADERS)` — SSOT. Tidak ada
perubahan header, tidak ada perubahan export. Section ini confirmation bahwa
surface header sudah aligned, tidak butuh migration.

## 3. Import — Preview Matrix

SLUG bersifat optional di file. Konflik utama Suppliers = `slug` (ON CONFLICT slug
untuk upsert). Beda dari FG yang ON CONFLICT code.

| # | SLUG di file | derived slug (`normalizeSlug(name)`) di DB | Hasil |
|---|---|---|---|
| 1 | kosong | tidak ada | Create. `warnings[]`: "Supplier baru — akan di-create" |
| 2 | kosong | ada di DB | Update by derived. `warnings[]`: "Supplier akan di-update" |
| 3 | ada di file, ketemu di DB | — | Update by SLUG, clean (no warning, no error) |
| 4 | ada di file, tidak ketemu di DB | — | **Error**: "SLUG tidak dikenal. Hapus nilai SLUG di baris ini lalu upload ulang — sistem akan match by NAME. Slug benar dari DB otomatis dipakai saat export & sheet sync berikutnya." |

**Tambahan untuk semua case:**

- Supplier dalam trash (case 1–3) → append ke `warnings[]`: "Supplier di trash —
  akan di-restore saat mode update".
- **Code conflict check** (case 1 dan 2 saja — baris yang akan di-create):
  cek apakah `CODE` dari file sudah dipakai supplier lain → error per-row:
  "CODE sudah digunakan supplier lain". Case 3 (update by slug) tidak perlu cek ini
  karena ON CONFLICT (slug) DO UPDATE — code bisa berubah, Prisma handle P2002.

### Perubahan file import

**`import/import.schema.ts`:**
- Tambah `warnings: string[]` ke `SupplierImportPreviewRow`.
- `SupplierImportPreviewRow.slug` = `string | null` (sudah ada? jika belum, tambah).
- Fragrance `fragrance/import/import.schema.ts` re-export dari
  `../../import/import.schema.js` — `warnings[]` auto-inherited.

**`import/import.service.ts` (preview):**

```
Sebelum loop:
  1. Collect semua slug dari file (tidak kosong) → Set<string> allSlugs
  2. Collect semua derived slug (normalizeSlug(name)) untuk baris tanpa slug → Set<string> derivedSlugs
  3. Collect semua code dari baris tanpa slug (case 1&2 saja, code conflict check) → Set<string> newRowCodes
  4. DB lookup:
     - existingBySlugs = prisma.supplier.findMany({ where: { slug: {in:[...allSlugs]}, is_fragrance:false }, select:{slug,deleted_at} })
     - existingByDerived = prisma.supplier.findMany({ where: { slug: {in:[...derivedSlugs]}, is_fragrance:false }, select:{slug,deleted_at} })
     - existingCodes = prisma.supplier.findMany({ where: { code: {in:[...newRowCodes]}, is_fragrance:false }, select:{code} })
  5. Build Map<slug, {deleted_at}> dari keduanya.
  6. Build Set<code> dari existingCodes.

Loop per row → terapkan matrix:
  - Case 4: slug ada di file, tidak ada di existingBySlugs → errors.push("SLUG tidak dikenal...")
  - Case 3: slug ada di file, ada di existingBySlugs → clean
  - Case 2: slug kosong, derived ada di existingByDerived → warnings.push("akan di-update")
  - Case 1: slug kosong, derived tidak ada → warnings.push("akan di-create")
            + code conflict check → jika code di existingCodes → errors.push("CODE sudah digunakan...")
  - Semua case: jika supplier ditemukan dan deleted_at != null → warnings.push("di trash...")

totalCount/validCount/invalidCount dihitung SETELAH loop (bukan dari schema.safeParse yang run sebelum matrix).
```

`normalizeSlug` import dari `"../../../../lib/utils/normalize-slug.js"`.

**`fragrance/import/import.service.ts`:**
Mirror identik dengan `is_fragrance: true` di semua DB queries.

## 4. Export

Tidak berubah. `exportCsv` di `supplier.service.ts` sudah membawa `slug` di row
output. `SUPPLIER_EXPORT_ALL_HEADERS` sudah include slug key. N/A untuk revision ini.

## 5. Sheet Sync Per-Record

Tidak ada perubahan logika per-record. `handle()` existing sudah:
- Col A = `s.slug` via `supplierToRow()` ✅
- Header check via `verifyHeader()` ✅
- `findSupplierRow()` cari by slug → code → phone ✅

Perubahan teknis: `handle()` parameter type diubah dari `SupplierSheetSyncJobDTO`
ke `SupplierSheetRecordSyncJobDTO` (union `upsert|delete` saja, tidak termasuk
`resync_all`) untuk type-safety di worker dispatch.

**Fragrance sheet per-record:** sama, tidak ada perubahan logika.

## 6. Resync-All (Non-Fragrance + Fragrance)

### 6.1 Schema (`sheet/sheet.schema.ts`)

Tambah:
```ts
// DiscriminatedUnion action: tambah "resync_all" ke existing upsert|delete
export const SupplierSheetSyncJobSchema = z.discriminatedUnion("action", [
    z.object({ action: z.literal("upsert"), supplierId: z.number(), slug: z.string() }),
    z.object({ action: z.literal("delete"), supplierId: z.number(), slug: z.string() }),
    z.object({ action: z.literal("resync_all") }),
]);

// Narrowed type untuk handle() — hanya upsert|delete
export const SupplierSheetRecordSyncJobSchema = z.discriminatedUnion("action", [
    z.object({ action: z.literal("upsert"), supplierId: z.number(), slug: z.string() }),
    z.object({ action: z.literal("delete"), supplierId: z.number(), slug: z.string() }),
]);
export type SupplierSheetRecordSyncJobDTO = z.infer<typeof SupplierSheetRecordSyncJobSchema>;

// Response schemas (4-pair per R005)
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

**`fragrance/sheet/sheet.schema.ts`:** re-export dengan alias Fragrance.

### 6.2 Queue (`sheet/sheet.queue.ts`)

Tambah:
```ts
export const RESYNC_ALL_JOB_ID = "supplier-sheet-resync-all";

export const enqueueSupplierSheetResyncAll = async (): Promise<"queued" | "already_running" | "disabled"> => {
    if (!env.SUPPLIER_SHEET_SYNC_ENABLED) return "disabled";
    const existing = await supplierSheetQueue.getJob(RESYNC_ALL_JOB_ID);
    if (existing) {
        const state = await existing.getState();
        if (state === "waiting" || state === "active" || state === "delayed") return "already_running";
        await existing.remove();
    }
    await supplierSheetQueue.add("supplier-sheet-sync", { action: "resync_all" }, {
        jobId:           RESYNC_ALL_JOB_ID,
        attempts:        3,
        backoff:         { type: "exponential", delay: 5000 },
        removeOnComplete: { age: 3600 },
        removeOnFail:    { age: 3600 },
    });
    return "queued";
};
```

**Fragrance:** `RESYNC_ALL_JOB_ID = "supplier-fragrance-sheet-resync-all"`,
`enqueueSupplierFragranceSheetResyncAll()`, guard `SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED`.

### 6.3 Service (`sheet/sheet.service.ts`)

Tambah fungsi:

```ts
export const processResyncAll = async (job: Job): Promise<SupplierResyncAllProgress> => {
    const client = getClient();
    const suppliers = await prisma.supplier.findMany({
        where:   { deleted_at: null, is_fragrance: false },
        orderBy: { code: "asc" },
    });
    const total = suppliers.length;

    // Header self-heal
    await client.writeRange("A1:H1", [EXPECTED_HEADERS]);

    const chunks = chunkArray(suppliers, 5000);
    let synced = 0;
    for (const chunk of chunks) {
        const rows = chunk.map(supplierToRow);
        await client.writeRange(`A${synced + 2}:H${synced + 2 + rows.length - 1}`, rows);
        synced += rows.length;
        await job.updateProgress({ synced, total, percent: Math.round((synced / total) * 100) });
    }

    // Hapus sisa baris stale
    if (total > 0) await client.clearRange(`A${total + 2}:H`);

    // Resolve semua open failures non-fragrance
    await prisma.supplierSheetSyncFailure.updateMany({
        where: { resolved_at: null, is_fragrance: false },
        data:  { resolved_at: new Date() },
    });

    return { synced, total, percent: 100 };
};

export const resyncAll = async (): Promise<ResponseResyncAllSupplierSheetDTO> => {
    const result = await enqueueSupplierSheetResyncAll();
    if (result === "disabled")       throw new ServiceUnavailableError("Sheet sync nonaktif");
    if (result === "already_running") throw new ConflictError("Resync sedang berjalan");
    return { jobId: RESYNC_ALL_JOB_ID, state: "queued" };
};

export const getResyncAllStatus = async (): Promise<ResponseSupplierSheetResyncAllStatusDTO> => {
    const job = await supplierSheetQueue.getJob(RESYNC_ALL_JOB_ID);
    if (!job) throw new NotFoundError("Job resync tidak ditemukan");
    const state = await job.getState();
    const p = job.progress;
    // reason: BullMQ progress typed as unknown object
    const progress = typeof p === "object" && p !== null
        ? (p as SupplierResyncAllProgress)
        : { synced: 0, total: 0, percent: 0 };
    return { jobId: RESYNC_ALL_JOB_ID, state, ...progress };
};
```

`chunkArray` dari `"../import/bulk/bulk.upsert.js"` (sudah di-export di sana).

**Fragrance service:** mirror dengan `is_fragrance: true`, env `SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED`,
`RESYNC_ALL_JOB_ID = "supplier-fragrance-sheet-resync-all"`.

### 6.4 Worker (`sheet/sheet.worker.ts`)

```ts
// Di processor:
if (payload.action === "resync_all") {
    return await processResyncAll(job);
}
// else: existing handle(payload) path

// Di handleWorkerFailed — guard resync_all:
if (job.data.action === "resync_all") return; // tidak record failure per-record

// Di handleWorkerCompleted — guard resync_all:
if (job.data.action === "resync_all") return; // tidak call resolveFailures per-record
```

**Fragrance worker:** mirror.

### 6.5 Endpoints (`sheet/sheet.route.ts`)

Tambah **SEBELUM** `/resync/:slug` (penting — pola Hono match literal dulu):

```
POST  /sheet/resync-all          requirePerm("supplier:update") → resyncAllHandler
GET   /sheet/resync-all/status   requirePerm("supplier:update") → getResyncAllStatusHandler
```

Handler:
```ts
export const resyncAllHandler = async (c: Context) => {
    const data = await resyncAll();
    await logActivity(c, "CREATE", "Trigger resync-all supplier sheet");
    return sendSuccess(c, data, 202);
};

export const getResyncAllStatusHandler = async (c: Context) => {
    const data = await getResyncAllStatus();
    return sendSuccess(c, data);
};
```

**Fragrance route:** `POST /fragrance/sheet/resync-all` + `GET /fragrance/sheet/resync-all/status`,
perm `supplier:fragrance:update`.

### 6.6 Import Worker — Auto-Trigger

**`import/queue/supplier-import.worker.ts`** (setelah `ImportCacheService.remove()`):
```ts
// Auto-trigger resync-all setelah import sukses
if (env.SUPPLIER_SHEET_SYNC_ENABLED) {
    enqueueSupplierSheetResyncAll().catch((err) => {
        logger.warn("supplier import: gagal enqueue resync-all", { error: err });
    });
}
```

**`fragrance/import/queue/supplier-fragrance-import.worker.ts`:** mirror dengan
`enqueueSupplierFragranceSheetResyncAll()`.

## 7. Error Matrix

**Import (per-row, bukan HTTP error):**

| Kondisi | errors[] / warnings[] |
|---|---|
| Case 4: SLUG tidak dikenal | `errors[]`: "SLUG tidak dikenal. Hapus nilai SLUG di baris ini lalu upload ulang — sistem akan match by NAME. Slug benar dari DB otomatis dipakai saat export & sheet sync berikutnya." |
| Code conflict (new row) | `errors[]`: "CODE sudah digunakan supplier lain" |
| Case 1: new supplier | `warnings[]`: "Supplier baru — akan di-create" |
| Case 2: update by derived | `warnings[]`: "Supplier akan di-update" |
| Supplier di trash | append `warnings[]`: "Supplier di trash — akan di-restore saat mode update" |

**Sheet resync-all (HTTP):**

| HTTP | Class | Message | Trigger |
|---|---|---|---|
| 202 | — | `{ jobId, state:"queued" }` | enqueue sukses |
| 409 | `ConflictError` | "Resync sedang berjalan" | job masih waiting/active |
| 503 | `ServiceUnavailableError` | "Sheet sync nonaktif" | env flag off |
| 404 | `NotFoundError` | "Job resync tidak ditemukan" | GET status — job expired/tidak ada |
| 200 | — | `{ jobId, state, synced, total, percent }` | GET status sukses |
| 403 | — | — | tanpa perm `supplier:update` / `supplier:fragrance:update` |

## 8. Testing

**`src/test/suppliers/import.service.test.ts` — tambah:**

| Test | Assert |
|---|---|
| Case 4: SLUG tidak dikenal → error + instruksi hapus SLUG | `row.errors[0].includes("SLUG tidak dikenal")` |
| Case 3: SLUG valid → clean | `warnings.length === 0`, `errors.length === 0` |
| Case 2: no SLUG, derived ada → warning update | `row.warnings[0].includes("akan di-update")` |
| Case 1: no SLUG, derived tidak ada → warning create | `row.warnings[0].includes("akan di-create")` |
| Supplier di trash → warning di-restore | `row.warnings.some(w => w.includes("di trash"))` |
| Code conflict (new row) → error | `row.errors[0].includes("CODE sudah digunakan")` |
| Valid row punya `warnings` array | `Array.isArray(row.warnings)` |

**`src/test/suppliers/sheet/sheet.service.resync.test.ts` — tambah:**

| Test | Assert |
|---|---|
| `processResyncAll`: writeRange A1:H1 (header) pertama | `spy.mock.calls[0][0] === "A1:H1"` |
| `processResyncAll`: col A = `supplier.slug` | data `values[0][0] === supplier.slug` |
| `processResyncAll`: `updateProgress` last call `percent === 100` | progress array |
| `processResyncAll`: clearRange dipanggil A{total+2}:H | clearRange arg |
| `processResyncAll`: resolve open failures `is_fragrance:false` | `resolved_at !== null` |
| `resyncAll`: 503 saat disabled | `throws ServiceUnavailableError` |
| `resyncAll`: 409 saat already_running | `throws ConflictError` |
| `getResyncAllStatus`: 404 saat job tidak ada | `throws NotFoundError` |

**`src/test/suppliers/sheet/sheet.worker.test.ts` — tambah:**

| Test | Assert |
|---|---|
| `handleWorkerFailed` ignore `resync_all` — no failure record | `supplierSheetSyncFailure.count === 0` |

**`src/test/suppliers/sheet/sheet.route.test.ts` — tambah:**

| Test | Status |
|---|---|
| `POST /sheet/resync-all` happy path | 202 |
| `POST /sheet/resync-all` sudah berjalan | 409 |
| `POST /sheet/resync-all` sync off | 503 |
| `POST /sheet/resync-all` tanpa perm | 403 |
| `GET /sheet/resync-all/status` ada job | 200, `body.data.synced` exists |
| `GET /sheet/resync-all/status` tidak ada | 404 |

**`src/test/suppliers/import.worker.test.ts` — tambah:**

| Test | Assert |
|---|---|
| Import sukses → `enqueueSupplierSheetResyncAll` dipanggil | spy `called once` |

**Fragrance mirror:** `src/test/suppliers/fragrance/` — 6 file, pola identik.

**Regression gate:** `bun test src/test/suppliers/` hijau.

## 9. SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Schema 4-pair + Iron Law (R005) | Partial | Import: tambah `warnings: string[]` ke plain type (no new Schema, R005 N/A untuk plain type extension). Sheet: `ResponseResyncAllSupplierSheetSchema`+DTO & `ResponseSupplierSheetResyncAllStatusSchema`+DTO via `z.infer`. Fragrance re-export rename. Zero derived variants exported dari schema file. |
| Mutation handler logActivity (R002) | Yes | `resyncAllHandler` panggil `logActivity(c, "CREATE", ...)`. GET status tidak log (GET tidak pernah di-log). Import preview = Redis write (bukan DB mutation) tidak log. |
| ≥2 mutations → $transaction (R003) | N/A | `processResyncAll`: `writeRange` bukan DB + `updateMany` satu query. Import preview: read-only. Tidak ada ≥2 DB mutations baru. |
| Single mutation try/catch (R007) | N/A | Tidak ada single ORM mutation baru di luar pattern existing. |
| ApiResponse not c.json (R004) | Yes | `sendSuccess(c, data, 202/200)` di semua handler baru. |
| Route default export (R006) | Yes | `export default sheetRoute` existing tidak berubah — hanya tambah 2 route di dalam. |
| DB-isolation — only service touches prisma (D1) | Yes | Prisma hanya di `sheet.service.ts` dan `import.service.ts`. Worker dispatch ke fungsi service. |
| Layer direction / naming / cycles (S1) | Yes | `chunkArray` dari sibling `import/bulk/bulk.upsert.js` dalam module yang sama (bukan cross-feature). `normalizeSlug` dari `lib/utils` (library). Zero cross-feature import. |
| Index design (backend-database) | N/A | Tidak ada kolom/model baru. Existing indexes cover `slug` (@unique), `code` (@unique), `is_fragrance`, `deleted_at`. Semua query baru (slug IN, code IN, is_fragrance) covered. |
| Raw SQL safety | N/A | Tidak ada raw SQL baru. Preview: Prisma ORM `findMany` parameterized `{ slug: { in: [...] } }`. |
| HTTP status codes (backend-controller-routes) | Yes | 202 async enqueue, 200 status read, 409 conflict, 503 off, 404 absent, 403 perm (§7). |
| Type safety — no any (backend-type-safety) | Yes | `ExistingRow` explicit; `job.progress` narrowed via `typeof` check + `// reason:` cast; `SupplierSheetRecordSyncJobDTO` narrowed `handle()` param; `processResyncAll` return type eksplisit `Promise<SupplierResyncAllProgress>`; zero `any`. |
| Testing — unit + integration (backend-testing) | Yes | §8: unit matrix 7 cases + resync-all 8 cases + worker guard + route 6 cases; integration via `app.request()`; fragrance mirror; regression gate. |
| Import pipeline (backend-import-pipeline) | Yes | Auto-trigger resync-all via `.catch()` wrapped call — tidak pernah throw ke worker. Fire-and-forget pattern identik FG. |
| Export CSV (backend-export-csv) | N/A | Export tidak berubah — slug sudah included, header sudah correct. |
| Sheet sync (backend-sheet-sync) | Yes | `processResyncAll`: findMany→writeRange header→chunks 5000→clearRange→resolve failures. Guard `resync_all` di worker `failed`/`completed` handler. Fixed jobId. `removeOnComplete/Fail: {age:3600}`. Fire-and-forget dari CRUD tetap. |
| Security (backend-security-review) | Yes | `requirePerm("supplier:update")` pada kedua route baru. Fragrance: `requirePerm("supplier:fragrance:update")`. Worker payload re-validate `SupplierSheetSyncJobSchema.parse(job.data)` cover action `resync_all`. Tidak ada SQL injection surface baru. |
