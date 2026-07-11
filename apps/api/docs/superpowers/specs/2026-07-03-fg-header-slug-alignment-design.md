# FG Header SLUG Alignment + Sheet Resync-All — Design

**Tanggal:** 2026-07-03
**Branch:** `feature/fg-csv-header-alignment`
**Modul:** `api/src/modules/application/inventory/fg/**`

## 1. Latar Belakang & Tujuan

Header CSV FG diubah oleh pemilik data menjadi:

```
SLUG  CODE  SAFETY  NAME  CATEGORY  GENDER  SIZE  UOM  DISTRIBUTION
```

Kode saat ini memakai `UID` (fg.id) di CSV import/export dan UUID `fg.id` di kolom A
Google Sheet. Tiga surface (export, import, sheet sync) harus disamakan dengan
header baru, dengan `slug` sebagai identity pengganti UID/UUID.

Keputusan produk (hasil brainstorming):

1. **SLUG menggantikan semua identity.** Import match by slug, export mengisi slug
   asli, sheet kolom A = slug. Slug write-once (aturan global): di-generate backend
   dari CODE saat create, tidak pernah di-update.
2. **Z VALUE & LEAD TIME hilang dari sheet saja.** CSV import/export tetap punya
   keduanya (optional saat import, default saat proses — behavior schema sekarang).
3. **Export tetap membawa STATUS & UPDATED BY** (display-only) di belakang.
4. **Resync-all baru** dengan batch write (aman rate limit) + **endpoint progress**
   (jumlah synced + persentase) untuk polling FE.
5. Import selesai → **auto-enqueue resync-all** (import worker tidak sync per-record).

## 2. Kontrak Header (single source)

Semua header berasal dari `import/import.schema.ts`:

```ts
export const FG_IMPORT_HEADERS = {
    slug:         "SLUG",          // ← rename dari uid: "UID"
    code:         "CODE",
    safety:       "SAFETY",
    name:         "NAME",
    category:     "CATEGORY",
    gender:       "GENDER",
    size:         "SIZE",
    uom:          "UOM",
    distribution: "DISTRIBUTION",
    zValue:       "Z VALUE",
    leadTime:     "LEAD TIME",
} as const;

// Sheet: 9 kolom pertama (tanpa Z VALUE / LEAD TIME)
export const FG_SHEET_HEADERS = [
    FG_IMPORT_HEADERS.slug, FG_IMPORT_HEADERS.code, FG_IMPORT_HEADERS.safety,
    FG_IMPORT_HEADERS.name, FG_IMPORT_HEADERS.category, FG_IMPORT_HEADERS.gender,
    FG_IMPORT_HEADERS.size, FG_IMPORT_HEADERS.uom, FG_IMPORT_HEADERS.distribution,
] as const;
```

| Surface | Kolom |
|---|---|
| Import CSV | SLUG (optional), CODE, SAFETY, NAME, CATEGORY, GENDER, SIZE, UOM, DISTRIBUTION, Z VALUE (opt), LEAD TIME (opt) |
| Export CSV | 11 kolom import + STATUS, UPDATED BY. SLUG diisi `fg.slug` asli (bukan kosong seperti UID lama) |
| Google Sheet | A=SLUG, B=CODE, C=SAFETY, D=NAME, E=CATEGORY, F=GENDER, G=SIZE, H=UOM, I=DISTRIBUTION |

Header wajib di file import tetap: `CODE`, `NAME`, `GENDER`, `SIZE`.

## 3. Import — Decision Matrix Matching

CODE selalu ada (schema: `CODE wajib diisi`). SLUG optional.

| # | SLUG di file | CODE di DB | Hasil |
|---|---|---|---|
| 1 | kosong | ketemu | Update by CODE. Warning preview: "Kode sudah ada — akan di-update" |
| 2 | kosong | tidak ketemu | Create. Slug = `normalizeSlug(CODE)`. Warning: "Kode baru — akan di-create" |
| 3 | ketemu di DB, code DB = CODE file | — | Update by SLUG, tanpa warning |
| 4 | ketemu di DB, code DB ≠ CODE file | CODE belum dipakai FG lain | Update by SLUG + **CODE berubah**. Warning preview: "CODE berubah dari X ke Y". User setuju execute → CODE langsung di-update |
| 5 | ketemu di DB, code DB ≠ CODE file | CODE dipakai FG lain | **Error**: "CODE sudah dipakai produk lain". Row skip |
| 6 | tidak ketemu di DB | apapun | **Error**: "SLUG tidak dikenal. Hapus nilai SLUG di baris ini lalu upload ulang — sistem akan match by CODE. Slug benar dari DB otomatis dipakai saat export & sheet sync berikutnya." Row skip |

Tiga jalur: SLUG kosong → jalur CODE (behavior lama). SLUG valid → key pasti
(satu-satunya jalan rename CODE). SLUG tidak dikenal → selalu error + instruksi
hapus SLUG (file stale/rusak; fallback diam-diam berisiko update produk salah).

### Mode `skip | update` (default `update`)

| Case | `mode=update` | `mode=skip` |
|---|---|---|
| 1 (code exists) | Update; FG ter-trash → restore `deleted_at=NULL`, `restored`++, warning | `skipped`++ |
| 2 (code baru) | Create | Create |
| 3/4 (slug valid) | Update by slug; trashed → restore + warning | `skipped`++ (slug row = inherently update) |
| 5/6 (error) | Row skip + error | Row skip + error |

Hasil job `{created, updated, skipped, restored, warnings}` dihitung **akurat**:
worker pre-select existing (by slug + by code, satu query `IN` per set) dalam
transaksi yang sama untuk klasifikasi — bukan heuristik `mode` seperti sekarang.

### Perubahan file import

- `import/import.schema.ts` — rename key `uid` → `slug`; `FGImportPreviewRow.uid`
  → `slug: string | null`; tambah `FG_SHEET_HEADERS`.
- `import/import.service.ts` (preview) — `colIdx.slug` ganti `uid`; lookup existing
  by slug set + code set; terapkan matrix (warnings/errors per row di atas).
- `import/queue/import.worker.ts` — bagi valid rows: `slugRows` vs `codeRows`;
  panggil bulk dua fase; klasifikasi counter; setelah sukses → enqueue resync-all
  (bila `FG_SHEET_SYNC_ENABLED`).
- `import/bulk/bulk.upsert.ts` — dua fase, **satu `prisma.$transaction` per chunk
  500** (timeout eksplisit; master data di transaksi terpisah sebelum loop chunk —
  Postgres abort seluruh tx saat error, jadi catch `P2002` per chunk mensyaratkan
  tx terpisah per chunk):
  - **Fase U (slugRows, mode=update):** `UPDATE finish_goods SET code, name, gender,
    category_id, size_id, unit_id, updated_by, updated_at=NOW(), deleted_at=NULL
    FROM unnest(...) AS v WHERE finish_goods.slug = v.slug RETURNING id, code`.
    Parametrized tagged template, row type eksplisit. `mode=skip` → fase U dilewati,
    dihitung `skipped`.
  - **Fase I (codeRows):** existing `INSERT ... ON CONFLICT (code) DO UPDATE /
    DO NOTHING` (tidak berubah, slug tetap `normalizeSlug(code)` hanya saat insert).
  - **Race code-collision (TOCTOU):** preview sudah validasi case 5, tapi race tetap
    mungkin → catch `P2002` per chunk → rows chunk itu dihitung gagal + masuk
    `warnings[]`, chunk lain lanjut.
  - Forecast params: tetap `ON CONFLICT (fg_id) DO UPDATE` dengan `COALESCE` untuk
    z_value/lead_time (tidak berubah).

## 4. Export

`fg.service.ts exportCsv`:

- Row: `slug: fg.slug` (ganti `uid: ""`).
- Urutan/nama kolom otomatis ikut `EXPORT_ALL_HEADERS` (derive dari
  `FG_IMPORT_HEADERS` + STATUS/UPDATED BY) — tidak ada perubahan lain.
- `visibleColumns`: key `uid` tidak valid lagi, `slug` valid (filter existing
  sudah menangani key tak dikenal — didokumentasikan ke FE).
- Round-trip: header export identik dengan header import (+2 kolom display yang
  diabaikan importer).

## 5. Sheet Sync (per-record)

`sheet/sheet.service.ts`:

| Konstanta | Lama | Baru |
|---|---|---|
| `EXPECTED_HEADERS` | B1:K1 = CODE..LEAD TIME (10) | **A1:I1** = `FG_SHEET_HEADERS` (9, mulai SLUG) |
| Key column | `A2:A` = fg.id (UUID) | `A2:A` = **fg.slug** |
| Append anchor | `A:K` | `A:I` |
| Data row | `B{n}:K{n}` | `B{n}:I{n}` |

- Row match: cari `fg.slug` di kolom A (bukan `payload.fgId`). Payload job tetap
  `fgId` (stabil); worker resolve slug dari DB record yang sudah di-fetch.
- Branch `delete` (saat ini tidak fetch DB): fetch `findUnique({ where: { id } })`
  tanpa filter soft-delete untuk dapat slug (soft-delete → record selalu ada).
  Record benar-benar hilang → resolve failure saja (baris sheet dibiarkan;
  resync-all berikutnya membersihkan).
- `sheet/sheet.utils.ts fgToDataRow` — 8 nilai (B–I), drop `z_value` & `lead_time`.
- Header mismatch tetap `ServiceUnavailableError` (fail fast, masuk
  `fGSheetSyncFailure` via mekanisme existing).
- **Serialisasi resync-all vs per-record:** keduanya di queue yang sama dengan
  `concurrency: 1` (existing) — job berjalan berurutan, tidak mungkin interleave.
  Tanpa lock Redis tambahan.

**Migrasi sheet lama** (kolom A berisi UUID): tidak ada migrasi in-place — satu kali
`POST /resync-all` setelah deploy menulis ulang header + seluruh data dengan slug.

## 6. Resync-All + Progress

### Endpoint

| Method & Path | Auth/Perm | Status | Response |
|---|---|---|---|
| `POST /api/app/inventory/fg/sheet/resync-all` | pola perm sama dengan `resync-failed` | **202** | `{ jobId: "fg-sheet-resync-all", state: "queued" }` |
| `GET /api/app/inventory/fg/sheet/resync-all/status` | sama | **200** | `{ jobId, state, synced, total, percent }` |

- `POST`: cek `FG_SHEET_SYNC_ENABLED` (503 bila off); cek job existing by
  **jobId tetap** `fg-sheet-resync-all` — state `waiting/active/delayed` = **409**
  `ConflictError("Resync sedang berjalan")`; state `completed/failed` → remove dulu
  lalu add baru (BullMQ tidak menerima jobId duplikat). Tanpa Redis lock manual —
  dedupe via jobId, serialisasi via queue `concurrency: 1`. `logActivity` di handler.
- `GET status`: `queue.getJob("fg-sheet-resync-all")` → tidak ada = 404. Response:

```json
{ "jobId": "fg-sheet-resync-all", "state": "active", "synced": 7500, "total": 12000, "percent": 62.5 }
```

`state`: `queued | active | completed | failed | ...` (reuse `ImportJobState`).
Setelah `completed`, `synced == total`, `percent == 100`.

### Job (worker, action baru di sheet queue)

1. Query semua FG aktif (`deleted_at IS NULL`, include relasi, urut `code`).
2. Build matrix: baris 1 = `FG_SHEET_HEADERS`, baris data = `[fg.slug, ...fgToDataRow(fg)]`.
3. `writeRange` mulai `A1`, **chunk 5.000 baris per call** → 10.000 FG ≈ 3 API call
   (quota Sheets: 60 req/min/user — aman).
4. Tiap chunk: `job.updateProgress({ synced, total, percent })`.
5. Bersihkan baris sisa di bawah data terakhir (butuh method baru
   `GoogleSheetsClient.clearRange(range)` — `values.clear`; `src/lib` tetap
   business-agnostic).
6. Selesai: resolve semua `fGSheetSyncFailure` open (`resolved_at = NOW()`).

### Trigger otomatis

Import worker sukses → enqueue resync-all (jobId tetap → kalau sudah queued/active,
add jadi no-op). CRUD single tetap per-record sync (murah, real-time).

## 7. Error Matrix

| Kondisi | Error | HTTP |
|---|---|---|
| Sheet header ≠ `FG_SHEET_HEADERS` | `ServiceUnavailableError` (pesan berisi expected vs got) | 503 |
| Resync-all saat sync disabled | `ServiceUnavailableError("Sheet sync nonaktif")` | 503 |
| Resync-all concurrent | `ConflictError("Resync sedang berjalan")` | 409 |
| Status: job tidak ada | `NotFoundError` | 404 |
| Import: SLUG tidak dikenal | error per-row di preview (case 6), bukan HTTP error | — |
| Import: CODE collision | error per-row (case 5) + `P2002` catch di worker (race) | — |

## 8. Dokumentasi FE (deliverable terpisah, module-documentation)

Update `_temp/inventory/fg/` (README + frontend-integration + Postman):

- Header CSV baru + arti kolom SLUG (jangan diedit/diisi manual; hapus nilai SLUG
  bila muncul error "SLUG tidak dikenal").
- Decision matrix + teks warning/error per-row untuk ditampilkan di preview UI.
- Mode `skip|update` (sudah ada, tidak berubah kontraknya).
- **Resync-all progress:** FE `POST /resync-all` → 202, lalu poll
  `GET /resync-all/status` interval ±2 detik → render progress bar dari
  `synced/total` + `percent`; stop poll saat `state ∈ {completed, failed}`;
  409 saat POST = resync sudah jalan → langsung mulai poll status.

## 9. Testing

**Unit (service/worker):**
- Matching matrix case 1–6 (preview): warnings/errors sesuai tabel.
- `mode=skip` vs `update` di kedua fase; restore-from-trash (`restored`++, warning).
- Counter akurat: created/updated/skipped/restored.
- `fgToDataRow` = 8 kolom, tanpa z_value/lead_time.
- Resync-all: chunk math + `updateProgress` payload; lock 409; disabled 503.
- Race P2002 di fase U/I → chunk gagal dicatat, chunk lain lanjut.

**Integration (routes, `app.request()`):**
- `POST /sheet/resync-all` → 202; dobel → 409; `GET /sheet/resync-all/status` →
  200/404. Assert `res.status` + body. `TEST_SUPERADMIN_ID`/`TEST_STAFF_ID` untuk
  gate perm.
- Import preview: file header baru (dengan SLUG) & file lama tanpa SLUG
  (backward compat — kolom SLUG optional).
- Export: header CSV = SLUG..UPDATED BY, kolom SLUG terisi.

## 10. SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema 4-pair + Iron Law (R005) | yes | Sheet endpoints reuse pola `sheet.schema.ts` existing; tambah `ResponseResyncAllFGSheetSchema`+DTO & `ResponseFGSheetResyncAllStatusSchema`+DTO (Response via `z.infer`). Tidak ada `RequestCreate*/RequestUpdate*` derived export. Import schema hanya rename key `uid`→`slug`. |
| Mutation handler logActivity (R002) | yes | Handler `POST /resync-all` panggil `logActivity` (pola sama `resync-failed`). Endpoint import existing tidak berubah kontrak. |
| ≥2 mutations → $transaction (R003) | yes | Bulk dua fase (UPDATE by slug + INSERT ON CONFLICT + forecast params) dalam satu `prisma.$transaction` chunk 500 dengan timeout eksplisit. |
| Single mutation try/catch (R007) | yes | Worker catch `P2002` per chunk (race code-collision) via `prisma-errors`; resync-all resolve failures pakai `updateMany` (no-throw path). |
| ApiResponse not c.json (R004) | yes | Semua handler baru pakai `ApiResponse.sendSuccess` (202/200). |
| Route default export (R006) | yes | `sheet.route.ts` sudah `export default`; hanya menambah dua route. |
| DB-isolation — only service touches prisma (D1) | yes | Prisma hanya di `*.service.ts`, worker, dan `bulk.upsert.ts` (layer service pipeline import — pola existing). Controller/route bersih. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | Tidak ada file baru di luar pola `sheet.*`/`import.*` existing; `GoogleSheetsClient.clearRange` di `src/lib` tetap business-agnostic; route→controller→service→schema dipertahankan; tanpa cross-feature import. |
| Index design (backend-database) | yes | Tidak ada kolom/model baru. Key query: `finish_goods.slug` sudah `@unique` (dipakai `resyncOne` existing), `code` sudah `@unique` (ON CONFLICT). Fase U `WHERE slug = v.slug` memakai unique index existing. Tanpa migration. |
| Raw SQL safety (backend-service §B) | yes | Fase U/I: `Prisma.sql` tagged template + `unnest`/`Prisma.join`, row type eksplisit (`UpsertedRow`), tanpa `$queryRawUnsafe`, multi-statement dalam `$transaction`. |
| HTTP status codes (backend-controller-routes) | yes | 202 enqueue async, 200 status read, 409 lock conflict, 503 sync disabled, 404 job absent (lihat §7). |
| Type safety — no any (backend-type-safety) | yes | Progress payload bertipe `{synced: number; total: number; percent: number}`; `tx: Prisma.TransactionClient`; `$queryRaw` rows typed; tanpa `any`/lazy `unknown`. |
| Testing — unit + integration (backend-testing) | yes | §9: unit matrix/mode/counter/chunk + integration routes via `app.request()` dengan global mocks `src/test/setup.ts`. |
| Import pipeline (backend-import-pipeline) | yes | Pipeline existing dipertahankan (BullMQ, Redis lock `SET NX` + release di `finally`, chunked `$transaction`, worker terdaftar di `src/worker.ts`). Perubahan hanya matching & counter. |
| Export CSV (backend-export-csv) | yes | CSV default (ExcelJS `csv.writeBuffer`), header identik import (round-trip, +STATUS/UPDATED BY display yang diabaikan importer), `EXPORT_MAX_ROWS` 50.000 tetap. |
