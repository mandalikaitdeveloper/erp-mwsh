# User Signatures (`/me`) — Design

- **Status:** Draft — menunggu review user
- **Branch:** `feature/user-signatures`
- **Tanggal:** 2026-10-13
- **Scope:** Backend (`apps/api`), shared contract (`@erp/shared`), frontend (`apps/web`), database (Prisma migration)

## 1. Problem & Outcome

Dokumen cetak ERP (mis. print Recommendation/Forecast, PO) sudah punya blok
"Dibuat Oleh / Diketahui Oleh / Disetujui Oleh", tetapi hanya berupa garis kosong
(`forecast-print.ts`, `po-print.ts`, `candidates-print.ts`). Tahap berikutnya
(di luar spec ini) adalah approval berbasis tanda tangan digital: dokumen yang
disetujui menampilkan gambar TTD penandatangan untuk semua user yang mencetaknya.

Spec ini hanya membangun fondasinya: **setiap user dapat mengelola satu tanda
tangan (TTD) aktif miliknya sendiri di halaman `/me`**, disimpan di S3 yang sudah
ada, sekali upload dan dapat dipakai ulang.

**Outcome yang terlihat:**
- Di `/me` ada kartu "Tanda Tangan": upload, lihat pratinjau, ganti, hapus.
- Backend menyimpan TTD sebagai baris `user_signatures` + objek S3, dengan riwayat
  yang tidak pernah dihapus permanen sehingga approval di masa depan dapat merujuk
  ke versi TTD yang tepat.

## 2. Keputusan yang Dikunci

| # | Keputusan | Alasan |
|---|-----------|--------|
| D1 | Satu TTD **aktif** per user; TTD lama disimpan sebagai riwayat (nonaktif) | User cukup upload sekali; approval masa depan butuh rujukan versi yang stabil |
| D2 | **Tanpa RBAC** pada CRUD TTD — semua user terautentikasi boleh mengelola TTD miliknya (konsisten dengan `/me` lain) | Pembatasan siapa yang boleh menandatangani diterapkan di tahap approval |
| D3 | UI hanya menampilkan TTD aktif; riwayat tidak terlihat / tidak dapat diaktifkan ulang | YAGNI; "cukup 1 TTD" |
| D4 | **Tidak ada hard-delete.** `DELETE` dan penggantian hanya mengisi `deactivated_at`; objek S3 tidak dihapus | Dokumen yang kelak merujuk TTD lama tidak boleh kehilangan gambar |
| D5 | Input upload file saja (tanpa canvas gambar) | Permintaan user |

**Konsekuensi D2 (wajib dibawa ke spec approval):** memiliki TTD **tidak** berarti
berhak menandatangani. Backend approval wajib memeriksa permission penandatangan.

## 3. Non-goals

- RBAC/permission penandatangan dan alur approval dokumen.
- Menempelkan TTD ke print/PDF (Recommendation, PO, dll.) dan snapshot TTD per dokumen.
- Riwayat TTD di UI, re-aktivasi TTD lama.
- Cleanup objek S3/baris TTD nonaktif yang tidak pernah dirujuk, termasuk objek S3 milik akun yang sudah di-hard-delete (tugas terpisah).
- Menggambar TTD di canvas, crop/edit gambar di client.
- Melihat TTD milik user lain.

## 4. Data Model (`backend-database`)

Model baru di `apps/api/prisma/schema.prisma` (preview `partialIndexes` sudah aktif
di generator):

```prisma
model UserSignature {
  id             String    @id @default(uuid())
  user_id        String
  file_key       String    @db.VarChar(255)
  created_at     DateTime  @default(now())
  deactivated_at DateTime?
  user           User      @relation(fields: [user_id], references: [id], onDelete: Cascade)

  @@unique([user_id], where: raw("deactivated_at IS NULL"), map: "user_signatures_one_active_per_user")
  @@index([user_id, created_at])
  @@map("user_signatures")
}
```

`User` mendapat relasi balik `signatures UserSignature[]`.

- **Partial unique index** `user_signatures_one_active_per_user` menjamin maksimal
  satu TTD aktif per user di level database, termasuk saat upload bersamaan. Pola
  serupa sudah ada (`20260811121000_unique_preferred_supplier_per_rm`). Jika Prisma
  `partialIndexes` tidak mendukung `@@unique` dengan `where`, fallback: index ditulis
  manual di `migration.sql`; plan wajib memverifikasi tidak ada drift via
  `prisma migrate diff` setelah migration.
- **Query paths & index:** `GET`/`DELETE`/`POST` mencari `where { user_id, deactivated_at: null }`
  → dilayani partial unique index. `@@index([user_id, created_at])` disiapkan untuk
  lookup riwayat oleh tahap approval/cleanup (kolom yang sama, biaya kecil).
- `onDelete: Cascade` — hard-delete akun (`hardDelete` di
  `apps/api/src/modules/application/user/user.service.ts`, hanya untuk akun `SUSPENDED`)
  berantai `Account → User → UserSignature`, sama seperti `Address`. `user.service.ts`
  **tidak diubah** dan **tidak menghapus objek S3** — konsisten dengan perilaku foto
  profil saat ini. Objek `signatures/{accountId}/…` milik akun terhapus tetap di S3
  (yatim, kecil) dan masuk scope tugas cleanup terpisah (sapu prefix akun yang tidak ada).
  Aturan D4 (tanpa hard-delete) berlaku untuk aksi user di `/me`, bukan pemusnahan akun
  oleh admin. Proteksi dokumen kelak datang dari FK dokumen approval → `user_signatures`
  (`Restrict`) di spec approval.
- Reset test (`apps/api/src/test/setup.ts`) tidak perlu diubah: `account.deleteMany()`
  ikut menghapus `user_signatures` lewat cascade.
- Migration: tambah tabel + index; tidak ada backfill.

## 5. Shared Contract (`@erp/shared`)

File baru `packages/shared/src/me/signature/signature.schema.ts` (meniru struktur
`packages/shared/src/me/address/`):

```ts
export const ResponseSignatureSchema = z.object({
  id: z.string().uuid(),
  url: z.string(),          // presigned GET URL (TTL = S3_PRESIGNED_TTL_SEC)
  created_at: zDate,
});
export type ResponseSignatureDTO = z.infer<typeof ResponseSignatureSchema>;
```

- `GET` mengembalikan `ResponseSignatureDTO | null`.
- Tidak ada Request/Query/Param schema: upload berupa multipart (`file`) yang
  divalidasi di service (sama seperti foto profil); tidak ada path param.
- Pesan validasi Zod berbahasa Indonesia, mengikuti `me.schema.ts`.
- Export didaftarkan di entry `@erp/shared` sesuai pola `me/address`.

## 6. Backend API (`apps/api/src/modules/application/me/signature/`)

Struktur meniru `me/address`: `signature.{schema,service,controller,route}.ts`,
di-mount di `me.route.ts` sebagai `meRoute.route("/signature", signatureRoute)`.
`signature.schema.ts` hanya re-export dari `@erp/shared`.

| Method | Path | Sukses | Perilaku |
|--------|------|--------|----------|
| `GET` | `/me/signature` | 200 `ResponseSignatureDTO \| null` | TTD aktif milik akun login |
| `POST` | `/me/signature` | 201 `ResponseSignatureDTO` | Upload / ganti TTD aktif |
| `DELETE` | `/me/signature` | 200 `{ ok: true }` | Nonaktifkan TTD aktif |

Semua endpoint di belakang auth middleware `/me` yang sudah ada; tanpa `requirePerm`
(D2). Semua query di-scope ke `user_id` milik akun login — tidak ada input ID dari client.

### 6.1 Upload (`POST`)

Route: `bodyLimit` 3 MB (multipart overhead di atas batas file 2 MB) dengan
`PayloadTooLargeError`, sama seperti `/me/photo`.

Service `uploadSignature(accountId, file)`:
1. Validasi `file` ada dan berupa `File`; MIME ∈ `image/png | image/jpeg | image/webp`
   → selain itu `ValidationError` (422, default constructor — konsisten dengan `/me/photo` dan `validator.ts`). Ukuran > 2 MB → `AppError` 413 `IMAGE_TOO_LARGE`.
2. `toWebp(buf, { maxSize: 800, quality: 90 })` (`src/lib/image.ts`). Gagal → `ImageProcessError` existing.
3. Resolve `user` dari `account_id`; tidak ada → `UnauthorizedError`.
4. `key = generateKey("signatures", accountId, "webp")` → `putObject(key, webp, "image/webp")`.
   **S3 dulu, baru DB** (kebalikan dari foto): baris DB adalah rujukan permanen,
   jadi tidak boleh ada baris tanpa file.
5. `prisma.$transaction`:
   - `updateMany({ where: { user_id, deactivated_at: null }, data: { deactivated_at: now } })`
   - `create({ user_id, file_key: key })`
6. Jika transaksi gagal → `deleteObject(key)` best-effort (`.catch(() => {})`), lalu
   lempar ulang. P2002 pada index `user_signatures_one_active_per_user` (upload
   bersamaan) → `ConflictError` 409 "Upload tanda tangan lain sedang diproses, coba lagi".
   Ini konflik konkurensi, bukan data duplikat, sehingga memakai 409 (bukan 400 dup).
7. Return `{ id, url: presignUrl(key), created_at }`.

Objek S3 TTD lama **tidak** dihapus (D4).

### 6.2 Read (`GET`)

`findFirst({ where: { user: { account_id }, deactivated_at: null } })` →
`null` atau `{ id, url: presignUrl(file_key), created_at }`.

### 6.3 Delete (`DELETE`)

`updateMany({ where: { user_id, deactivated_at: null }, data: { deactivated_at: now } })`;
`count === 0` → `NotFoundError` 404 "Tanda tangan tidak ditemukan". Tidak memanggil
`deleteObject`. Mutasi tunggal atomik (tanpa read-then-write). `updateMany` tidak
pernah melempar P2025/P2002, jadi pemetaan R007 dilakukan lewat cek `count`, bukan try/catch.

### 6.4 Controller & activity log

Controller tipis, `sendSuccess`, `logActivity`:
- `POST` → `logActivity(c, "UPDATE", "Uploaded signature")`
- `DELETE` → `logActivity(c, "DELETE", "Deleted signature")`

### 6.5 Error matrix

| Kondisi | Status |
|---------|--------|
| Tanpa token / token invalid | 401 (middleware existing) |
| `file` hilang / bukan file / MIME tidak didukung | 422 `VALIDATION_ERROR` |
| File > 2 MB | 413 `IMAGE_TOO_LARGE` |
| Multipart > 3 MB | 413 (`bodyLimit`) |
| Gambar korup | error `ImageProcessError` existing |
| Upload bersamaan bentrok index | 409 |
| `DELETE` tanpa TTD aktif | 404 |
| Gagal S3 | `StorageError` existing |

## 7. Frontend (`apps/web/src/features/me/signature/`)

Kartu "Tanda Tangan" ditambahkan di halaman `/me` existing (bukan route baru).
`features/me/components/index.tsx` sudah 313 baris, jadi kartu dibuat sebagai
sub-feature terpisah:

```
apps/web/src/features/me/signature/
  signature.service.ts          getSignature / uploadSignature (FormData) / deleteSignature via apiFetch
  signature.queries.ts          signatureQueryOptions → queryKey ["me", "signature"]
  use.signature.ts              useSignature (READ) + useFormSignature (upload & delete mutations)
  components/signature-card.tsx
```

- `MeProfilePage` hanya menambah `<SignatureCard />` di kolom kanan, di bawah kartu foto.
- DTO diimpor langsung dari `@erp/shared` — tanpa mirror lokal.
- Mutation generic eksplisit: `useMutation<ResponseSignatureDTO, ApiClientError, File>`
  dan `useMutation<void, ApiClientError, void>`; sukses → `invalidateQueries(["me","signature"])`
  + toast; error → toast pesan `ApiClientError` (pola foto).
- **Tanpa prefetch di loader `/me`.** Loader existing tetap hanya `ensureQueryData(meQueries.profile())`;
  `SignatureCard` mengambil data lewat `useSignature` miliknya sendiri, sehingga kegagalan
  `GET /me/signature` tidak menolak loader dan tidak menjatuhkan halaman profil.
- **Presigned URL kedaluwarsa** (TTL default `S3_PRESIGNED_TTL_SEC` = 3600 dtk;
  `refetchOnWindowFocus: false` global):
  - `signatureQueryOptions` memakai `staleTime` 30 menit (di bawah TTL) sehingga
    mount ulang kartu mengambil URL baru.
  - `<img onError>` → refetch query signature **sekali** per TTD (guard menyimpan `id`
    TTD yang sudah dicoba — bukan URL, karena setiap refetch menghasilkan URL baru dan
    guard per-URL akan berulang tanpa batas). Jika URL baru tetap gagal dimuat → tampilkan state error
    gambar dengan tombol **Muat ulang** (refetch manual), tanpa loop otomatis.
  - Logic guard retry dipisah ke helper/hook murni agar dapat diuji unit.

**Perilaku kartu (`frontend-ui-design`, baseline `apps/web/src/styles.css`):**
- *Loading:* skeleton area pratinjau.
- *Kosong:* area kosong + teks bantu "PNG transparan disarankan, maks 2 MB" + tombol **Upload**.
- *Ada TTD:* pratinjau `<img>` di atas latar putih bergaris tipis (agar transparansi
  terlihat), alt "Tanda tangan", tombol **Ganti** dan **Hapus**.
- **Hapus** memakai dialog konfirmasi.
- Input file `accept="image/png,image/jpeg,image/webp"`; pengecekan tipe/ukuran di
  client hanya untuk UX, backend tetap otoritatif.
- Tombol disabled + indikator saat mutation pending.
- *Error GET:* pesan error + tombol **Muat ulang** di dalam kartu; profil, foto, dan password di `/me` tetap tampil.

## 8. Testing (`docs/conventions/testing-policy.md`)

**Backend (TDD wajib)** — `apps/api/src/test/me/signature/`:
- Service: upload pertama membuat baris aktif + memanggil `putObject`; upload kedua
  menonaktifkan baris lama (baris lama tetap ada, `deactivated_at` terisi) dan tidak
  memanggil `deleteObject` untuk key lama; `file` hilang / bukan file / MIME tidak didukung → 422; > 2 MB → 413;
  transaksi gagal → `deleteObject(key baru)` dipanggil; `DELETE` menonaktifkan tanpa
  `deleteObject`; `DELETE` tanpa TTD aktif → 404; `GET` tanpa TTD → `null`.
- Race: dua upload bersamaan → tepat satu baris aktif, satu request 409 atau keduanya
  berurutan sukses — invariant "≤1 aktif" selalu terpenuhi.
- Image: hasil `toWebp` dari PNG transparan tetap memiliki alpha channel (sharp metadata `hasAlpha`).
- Regression `hardDelete`: akun `SUSPENDED` yang punya TTD aktif + nonaktif berhasil dihapus permanen; baris `user_signatures`-nya ikut hilang; `deleteObject` tidak dipanggil.
- Route (`app.request`): status 401 tanpa token, 201/200/404 sesuai matriks;
  isolasi akun (akun A tidak melihat/menghapus TTD akun B).
- S3 dimock mengikuti pola `apps/api/src/test/me/me.service.test.ts`.

**Shared:** test schema `ResponseSignatureSchema` (valid, `created_at` ISO → `Date`, invalid).

**Frontend (Vitest)** — `apps/web/src/test/me/signature/`:
- Service: path, method, `FormData` field `file`.
- Hooks: invalidate `["me","signature"]` setelah upload/hapus sukses.
- Retry gambar: `onError` pertama untuk sebuah TTD (`id`) memicu tepat satu refetch;
  `onError` berikutnya untuk `id` yang sama tidak memicu refetch dan masuk state error;
  "Muat ulang" manual mereset guard.
- Browser: `/me` tetap menampilkan profil ketika `GET /me/signature` gagal (mis. 500 via
  network override).
- Kartu: verifikasi browser + screenshot untuk kosong → upload → ganti → hapus →
  error, termasuk keyboard/focus dan responsive (tanpa unit test komponen sesuai policy).

## 9. Acceptance Criteria

1. User tanpa TTD membuka `/me` → kartu kosong dengan tombol Upload.
2. Upload PNG/JPEG/WebP ≤ 2 MB → pratinjau tampil; DB punya tepat satu baris aktif; objek `signatures/{accountId}/{uuid}.webp` ada di S3.
3. Ganti TTD → pratinjau berubah; baris lama `deactivated_at` terisi; objek S3 lama tetap ada.
4. Hapus → kartu kembali kosong; baris dinonaktifkan; objek S3 tetap ada.
5. File tidak didukung / > 2 MB → ditolak dengan pesan jelas, TTD aktif tidak berubah.
6. User tidak dapat membaca atau mengubah TTD user lain melalui API.
7. Database tidak pernah memiliki > 1 TTD aktif per user.
8. PNG transparan tetap transparan setelah diproses.

## 10. Security

- Bucket tetap privat; akses gambar hanya via presigned GET URL berumur pendek.
- Tidak ada ID dari client → tidak ada IDOR; scope selalu akun login.
- Validasi MIME + re-encode via sharp (membuang payload non-gambar/metadata EXIF).
- Batas ukuran ganda (`bodyLimit` + cek service).
- Gate: `backend-security-review` dan `frontend-security-review` sebelum commit akhir.

## 11. Backend SOP Compliance (`docs/conventions/sop-design-rules.md`)

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | `ResponseSignatureSchema` di `packages/shared/src/me/signature/`; BE `signature.schema.ts` hanya `export *` |
| Schema 4-pair + Iron Law (R005) | partial | Hanya `Response` pair; Request = multipart divalidasi service (pola `/me/photo`), tidak ada query/param. Tidak ada `RequestCreate*`/`RequestUpdate*` |
| Mutation handler logActivity (R002) | yes | `POST` → UPDATE, `DELETE` → DELETE (§6.4) |
| ≥2 mutations → $transaction (R003) | yes | Upload: `updateMany` + `create` dalam `$transaction` (§6.1) |
| Single mutation try/catch (R007) | yes | `DELETE` = single `updateMany` (tidak melempar P2025/P2002); `count === 0` → 404. Upload memetakan P2002 → 409 di catch transaksi |
| ApiResponse not c.json (R004) | yes | Semua handler `sendSuccess` |
| Route default export (R006) | yes | `export default signatureRoute` |
| DB-isolation — only service touches prisma (D1) | yes | Prisma hanya di `signature.service.ts` |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | Struktur `me/signature/signature.*.ts` meniru `me/address`; `lib/s3`, `lib/image` dipakai via import ke `lib`, tidak ada import service lintas feature |
| Index design (backend-database) | yes | Partial unique `(user_id) WHERE deactivated_at IS NULL` + `@@index([user_id, created_at])` (§4) |
| Raw SQL safety (backend-service §B) | N/A | Tidak ada raw SQL; partial index via Prisma `where: raw(...)` di schema (DDL statis) |
| HTTP status codes (backend-controller-routes) | yes | 200/201; 404/409/413/422 per matriks §6.5; 409 untuk konflik konkurensi |
| Type safety — no any, Record<string, any>, bare Function (R001) | yes | `File` type guard di service; return type DTO eksplisit |
| No z.coerce.* (R009/F007) | yes | `created_at` memakai `zDate`; tanpa coerce |
| Testing — unit + integration (backend-testing) | yes | §8 backend |
| Import pipeline (backend-import-pipeline) | N/A | Tidak ada import CSV/XLSX |
| Export CSV (backend-export-csv) | N/A | Tidak ada export |

## 12. Frontend SOP Compliance (`docs/conventions/frontend-sop-design-rules.md`)

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | yes | DTO dari `@erp/shared`; file input dinarrow `instanceof File` |
| Return type `unknown` — use specific DTO (F006, warn) | yes | Service return `ResponseSignatureDTO \| null` / `void` |
| Mutation-hook naming (F002) | yes | Mutation di `useFormSignature`; `useSignature` read-only |
| Component ≤400 lines (F003, advisory) | yes (advisory) | Kartu di file terpisah `signature-card.tsx`; `components/index.tsx` hanya +1 baris render |
| useMutation explicit generic (F004) | yes | `<ResponseSignatureDTO, ApiClientError, File>` dan `<void, ApiClientError, void>` |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | yes | Tidak ada `z.object` lokal; tanpa file `signature.schema.ts` lokal |
| No z.coerce.* (F007, BLOCKING) | yes | Tidak ada schema lokal |
| No cross-feature .service.ts import (FS1) | yes | `signature.service.ts` hanya dipakai di sub-feature sendiri |
| Layer direction (FL1-FL3) | yes | service → queries → hooks → components |
| Leaf-prefix naming (FN1) | yes | `signature.service.ts`, bukan `me.signature.service.ts` |

## 13. Forward Compatibility (catatan untuk spec approval, bukan scope)

- Dokumen approval menyimpan FK ke `user_signatures.id` (snapshot), bukan ke user,
  sehingga mengganti TTD tidak mengubah dokumen lama.
- Permission penandatangan per dokumen (mis. Recommendation "Dibuat Oleh" oleh PPIC)
  ditambahkan ke `packages/shared/src/rbac/permissions.ts` di spec tersebut.
- Print menampilkan TTD via presigned URL yang di-resolve backend saat render/print.
