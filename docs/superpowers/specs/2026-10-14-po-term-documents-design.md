# Purchase — Dokumen Termin Pembayaran (Invoice Supplier & Bukti Bayar) (Design)

**Date:** 2026-10-14
**Branch:** `feature/po-term-payment-invoice`
**Base:** `main` @ `5181c7a9`
**Status:** Draft — menunggu review user
**Scope:** Spec B dari dua spec (Spec A: `2026-10-13-po-amend-price-currency-design.md`, sudah di `main`).
**Domain sources:** [`docs/App/purchase/PRD.md`](../../App/purchase/PRD.md), [`docs/App/purchase/business-flow.md`](../../App/purchase/business-flow.md), [`docs/product-context.md`](../../product-context.md)
**Related specs:** `2026-09-24-purchase-v15-phase-2a-payment-unpay-design.md`, `2026-10-13-user-signatures-design.md` (pola upload S3), `2026-10-14-po-charge-category-design.md` (basis termin = tagihan supplier)

---

## 1. Ringkasan

Setiap termin pembayaran PO yang sudah ORDERED dapat memiliki **banyak dokumen** (invoice supplier, bukti pembayaran, atau lainnya), masing-masing dengan **jenis** dan **judul**. Dokumen diunggah **satu per satu** (satu file per aksi unggah). Dokumen opsional, dapat diunggah kapan saja selama status PO mengizinkan pembayaran, dihapus secara *soft* dengan alasan, dan dibuka lewat URL presign berumur pendek. Dialog "Bayar" kini menjadi konfirmasi yang juga dapat melampirkan dokumen.

## 2. Keputusan yang Dikunci Saat Brainstorming

| # | Keputusan | Alasan |
|---|---|---|
| D1 | Dokumen yang diunggah: invoice supplier **dan** bukti pembayaran | Kebutuhan user |
| D2 | Semua dokumen **opsional**; bayar/unpay tidak memeriksanya | Invoice sering datang terlambat; DP bisa dibayar sebelum invoice |
| D3 | Satu termin bisa punya banyak dokumen; **setiap aksi unggah = satu file** (bukan multi-select). Setiap dokumen punya **jenis** (`SUPPLIER_INVOICE`, `PAYMENT_PROOF`, `OTHER`) + **judul bebas** | Klarifikasi user (2026-10-14): unggah satu-satu; judul + jenis agar bisa dibedakan, difilter, dan dilaporkan |
| D4 | Upload kapan saja (termin UNPAID/PAID); hapus = soft delete dengan alasan, tercatat di timeline, file S3 tidak dibuang | Jejak audit tanpa kehilangan file |
| D5 | Permission **baru** per kategori: `purchase:po:{fragrance,import,local}:document` untuk upload/hapus; lihat/unduh = `:read` | Keputusan user: pemisahan dari `pay` |
| D6 | Pendekatan A: dokumen sebagai sumber daya tersendiri (`po/term-document/`), bukan bagian dari request bayar | Upload S3 di luar lock PO; bayar tetap atomik seperti sekarang |
| D7 | Batas **50 MB per file, 1 file per request** via API; nginx vhost ERP dinaikkan ke 60m saat deploy | Keputusan user; nginx saat ini 25m |
| D8 | Dokumen dikaitkan lewat `po_id` + `term_slug` (bukan FK ke `id` termin) | Amend menulis ulang baris termin (hapus + buat, slug dipertahankan, `id` berganti) |
| D9 | Upload/hapus **tidak** menaikkan versi PO | Dokumen tidak mengubah komitmen; tidak boleh memicu 409 pada amend/bayar yang sedang terbuka |
| D10 | Bayar menjadi dialog konfirmasi (dua klik) dengan **satu** dokumen opsional; dokumen berikutnya lewat "Tambah dokumen" | Keputusan user (§8.3) |

## 3. Non-Goals

- OCR / pembacaan isi invoice; pencocokan nominal invoice dengan termin.
- Dokumen di level PO atau receipt (hanya per termin).
- Pratinjau inline selain membuka file di tab baru.
- Upload langsung browser → S3 (presigned PUT).
- Konversi/kompresi file.
- Hapus permanen file dari S3.
- Dokumen pada PO DRAFT / PENDING_APPROVAL / CANCELLED.

## 4. Aturan Bisnis

### 4.1 Dokumen

- Milik tepat satu termin PO; field: jenis (wajib), judul (1–120 karakter, wajib, di-trim), file.
- Format: **PDF, JPEG, PNG, WebP** — divalidasi MIME **dan** magic bytes (`%PDF-`; PNG `89 50 4E 47 0D 0A 1A 0A`; JPEG `FF D8 FF`; WebP `RIFF....WEBP`). File disimpan apa adanya.
- Ukuran 1 byte – **50 MB** per file; satu file per request.
- Maksimal **30 dokumen aktif** per termin.
- Nama objek S3: `purchase-term-documents/<po_id>/<uuid>.<ext>`; ekstensi dari MIME tervalidasi, **bukan** nama file asli. Nama asli hanya metadata.

### 4.2 Status dan waktu

- Upload dan hapus diizinkan bila status PO **ORDERED, PARTIALLY_RECEIVED, RECEIVED** (sama dengan status bayar, `MUTABLE_ORDERED_PO_STATUSES`). Status lain → 422. Dokumen pada PO CANCELLED dibekukan (tetap bisa dilihat).
- Termin UNPAID maupun PAID boleh diberi dokumen.
- Bayar dan unpay tidak memeriksa dan tidak mengubah dokumen.

### 4.3 Hapus

- Soft delete: `deleted_at`, `deleted_by`, `delete_reason` (1–500 karakter, wajib). File S3 tetap.
- Dokumen terhapus tidak tampil di detail dan tidak bisa diunduh (404); jejaknya ada di timeline.

### 4.4 Interaksi dengan amend

- Termin yang dipertahankan amend (slug sama) tetap memegang dokumennya.
- Amend yang **menghilangkan** termin yang masih memiliki dokumen aktif ditolak → 400 `PAYMENT_TERM_HAS_DOCUMENTS` (pesan menyebut termin ke berapa). User menghapus dokumen dulu.
- Draft financials / replace / approve tidak terpengaruh karena dokumen tidak diizinkan sebelum ORDERED.

### 4.5 Akses

| Aksi | Permission (route) | Cek service |
|---|---|---|
| Upload, hapus | `requireAnyPerm(...documentPermissions)` | `assertPurchaseOrderPermission(actor, supplier, "document")` (kategori PO) |
| Lihat (detail), unduh | `requireAnyPerm(...readPermissions)` | `assertPurchaseOrderPermission(actor, supplier, "read")` |

Superadmin (`is_system`) melewati cek key. Posisi lain diberi akses lewat halaman Permissions.

### 4.6 Audit

- Timeline `PAYMENT_TERM_DOCUMENT_ADDED` (satu per file) dan `PAYMENT_TERM_DOCUMENT_REMOVED` (dengan alasan). Keduanya: `before.version = after.version = versi PO saat itu` + `term_slug`, `document_slug`, `document_type`, `title`.
- Activity log: satu baris per request upload/hapus. Unduh tidak di-log (bukan mutasi, R002).

## 5. Database

```prisma
enum PurchaseOrderTermDocumentType {
  SUPPLIER_INVOICE
  PAYMENT_PROOF
  OTHER
}

model PurchaseOrderPaymentTermDocument {
  id            String                        @id @default(uuid())
  slug          String                        @unique @db.VarChar(255)
  po_id         String
  term_slug     String                        @db.VarChar(255)
  document_type PurchaseOrderTermDocumentType
  title         String                        @db.VarChar(120)
  file_key      String                        @db.VarChar(255)
  original_name String                        @db.VarChar(255)
  mime_type     String                        @db.VarChar(100)
  size_bytes    Int
  uploaded_by   String                        @db.VarChar(100)
  created_at    DateTime                      @default(now())
  deleted_at    DateTime?
  deleted_by    String?                       @db.VarChar(100)
  delete_reason String?                       @db.VarChar(500)
  po            PurchaseOrder                 @relation(fields: [po_id], references: [id], onDelete: Restrict)

  @@index([po_id, term_slug, deleted_at])
  @@map("purchase_order_payment_term_documents")
}
```

- `PurchaseOrder` mendapat relasi balik `term_documents PurchaseOrderPaymentTermDocument[]`.
- `PurchaseOrderChangeType` + `PAYMENT_TERM_DOCUMENT_ADDED`, `PAYMENT_TERM_DOCUMENT_REMOVED`.
- Satu migrasi aditif (enum, nilai enum, tabel, indeks); tanpa backfill.
- Indeks melayani `where po_id = ? AND term_slug = ? AND deleted_at IS NULL` (hitung batas, penjaga amend) dan `where po_id = ? AND deleted_at IS NULL` (detail). Lookup per dokumen memakai `slug @unique`.
- **Parity:** enum baru dan dua nilai `PurchaseOrderChangeType` ditambahkan identik ke `packages/shared/src/enums.ts` di commit yang sama (`check-parity.ts --strict`, pre-commit).

## 6. Kontrak (`@erp/shared`)

### 6.1 Enum — `packages/shared/src/enums.ts`

`PurchaseOrderTermDocumentType = ["SUPPLIER_INVOICE", "PAYMENT_PROOF", "OTHER"] as const` + `PurchaseOrderTermDocumentTypeEnumSchema`; `PurchaseOrderChangeType` + dua nilai baru.

### 6.2 File baru — `packages/shared/src/purchase/po/term-document/term-document.schema.ts`

| Export | Isi |
|---|---|
| `RequestPurchaseOrderTermDocumentSchema` + DTO (`z.input`) | `{ document_type, title }` strict; field teks multipart |
| `RequestPurchaseOrderTermDocumentDeleteSchema` + DTO | `{ reason }` strict, 1–500 |
| `ParamPurchaseOrderTermDocumentSchema` + DTO (`z.infer`) | `{ slug, term_slug, document_slug? }` |
| `ResponsePurchaseOrderTermDocumentSchema` + DTO | `{ slug, term_slug, document_type, title, original_name, mime_type, size_bytes, uploaded_by, created_at }` strict |
| `ResponsePurchaseOrderTermDocumentDownloadSchema` + DTO | `{ url, expires_at }` |
| `PURCHASE_TERM_DOCUMENT_MAX_BYTES`, `PURCHASE_TERM_DOCUMENT_MIME_TYPES`, `PURCHASE_TERM_DOCUMENT_MAX_ACTIVE` | konstanta bersama BE/FE |

Penamaan mengikuti preseden `RequestPurchaseOrderPaymentTermPaySchema` (bukan `RequestCreate*`/`RequestUpdate*`, R005).

### 6.3 `packages/shared/src/purchase/po/po.schema.ts`

- `PurchaseOrderPaymentTermResponseSchema` + `documents: z.array(ResponsePurchaseOrderTermDocumentSchema).optional()`.
- Union timeline + dua entri baru (§4.6).

### 6.4 `packages/shared/src/rbac/permissions.ts`

Tiga key: `purchase:po:fragrance:document`, `purchase:po:import:document`, `purchase:po:local:document` (grup sama dengan key purchase kategori masing-masing).

## 7. Backend

### 7.1 Struktur

```
apps/api/src/modules/application/purchase/po/term-document/
  term-document.schema.ts      // export * from "@erp/shared/purchase/po/term-document/term-document.schema"
  term-document.utils.ts       // deteksi magic bytes + ekstensi (murni)
  term-document.service.ts     // upload, remove, download
  term-document.controller.ts  // parse multipart, logActivity, sendSuccess
  term-document.route.ts       // export default; mount di po.route.ts
```

- Di-mount di `po.route.ts` lewat `poRoute.route("/", termDocumentRoute)` sebelum route dinamis, mengikuti preseden `receiptRoute`/`amendRoute`.
- `po.service.ts`: `PurchaseOrderAction` + `"document"` dan pemetaan di `PURCHASE_ORDER_PERMISSIONS`; `resolveDetail` memuat dokumen aktif (satu query) dan menempelkannya ke termin; mapper timeline + dua tipe.
- `amend/amend.service.ts`: penjaga §4.4.

### 7.2 Upload

| Langkah | Detail |
|---|---|
| Route | `requireAnyPerm(document)` → `validate("param")` → `bodyLimit(51 MB, PayloadTooLargeError "FILE_TOO_LARGE")` → controller |
| Controller | `parseBody()`; `file instanceof File` (422); `RequestPurchaseOrderTermDocumentSchema.parse({ document_type, title })` (422 dengan path) |
| Pra-cek (tanpa lock) | PO ada (404) → permission `document` (403) → status (422) → termin ada (404) → aktif < 30 (400 `PAYMENT_TERM_DOCUMENT_LIMIT`) |
| Validasi file | `size > 0`, `≤ 50 MB` (413 `FILE_TOO_LARGE`), MIME allowlist + magic bytes (422) |
| S3 | `putObject(key, buffer, mime)` di luar transaksi |
| Transaksi | `lockPurchaseOrder` → ulangi permission/status/termin/batas → `create` dokumen → timeline `ADDED` |
| Gagal setelah S3 | `deleteObject(key)` best effort; gagal lagi → `logger.warn({ key }, "orphan term document object")`; error asli dilempar |
| Respons | `logActivity(UPDATE, …)` → 201 `ResponsePurchaseOrderTermDocumentDTO` |

### 7.3 Hapus

`requireAnyPerm(document)` → `validate("param")` → `validate("json", RequestPurchaseOrderTermDocumentDeleteSchema)` → transaksi: `lockPurchaseOrder` → permission `document` → status → `updateMany({ where: { slug, po_id, term_slug, deleted_at: null }, data: { deleted_* } })`; `count === 0` → 404 → timeline `REMOVED` → `logActivity(DELETE, …)` → 200 DTO dokumen.

### 7.4 Unduh

`requireAnyPerm(read)` → `validate("param")` → PO + dokumen aktif (404) → permission `read` per kategori → `presignUrl(file_key)` (TTL `S3_PRESIGNED_TTL_SEC`, default 3600) → 200 `{ url, expires_at }`.

### 7.5 Konkurensi

| Skenario | Hasil |
|---|---|
| Upload vs amend menghilangkan termin yang sama | Lock PO menserialisasi: upload menang → amend 400 `PAYMENT_TERM_HAS_DOCUMENTS`; amend menang → upload 404 + objek S3 dihapus |
| Dua upload pada dokumen ke-29/30 | Hitung ulang di bawah lock: satu 201, satu 400 `PAYMENT_TERM_DOCUMENT_LIMIT` |
| Dua hapus dokumen yang sama | `updateMany` dengan guard: satu 200, satu 404 |
| Upload vs PO menjadi CANCELLED | Cek ulang di bawah lock → 422 + objek S3 dihapus |
| Upload/hapus vs bayar/unpay/amend lain | Tidak ada 409 (D9) |

### 7.6 Kode error

| Kode | HTTP | Kapan |
|---|---|---|
| `PAYMENT_TERM_DOCUMENT_LIMIT` | 400 | Dokumen aktif termin sudah 30 |
| `PAYMENT_TERM_HAS_DOCUMENTS` | 400 | Amend menghilangkan termin berdokumen |
| `FILE_TOO_LARGE` | 413 | File/request > 50 MB |
| `VALIDATION_ERROR` | 422 | File kosong, format tidak didukung / magic bytes tidak cocok, field teks tidak valid, status PO tidak mengizinkan |
| (404) | 404 | PO, termin, atau dokumen aktif tidak ditemukan |

## 8. Frontend

### 8.1 Data layer

- `po.service.ts`: `uploadTermDocument(slug, termSlug, { file, document_type, title })` (opsi `formData` di `apiFetch`), `deleteTermDocument(slug, termSlug, documentSlug, body)`, `getTermDocumentDownload(slug, termSlug, documentSlug)` — return type DTO shared, parse dengan schema shared.
- `use.po.ts`: `useActionPurchaseOrderTermDocument()` → `upload`, `remove`, `download` (`useMutation<Response…DTO, ApiClientError, …>`); `upload`/`remove` meng-invalidate detail PO.
- Helper permission FE: `poPermission(category, "document")`.

### 8.2 Logika murni (TDD) — `apps/web/src/features/purchase/po/term-document-files.ts`

- `validateTermDocumentFile(file)` (tipe/ukuran memakai konstanta shared).
- `defaultTermDocumentTitle(fileName)`, `defaultTermDocumentType(termStatus)`.

### 8.3 UI

Komponen di `apps/web/src/features/purchase/po/components/term-documents/`:

| Komponen | Isi |
|---|---|
| `po-payment-terms-card.tsx` (dirapikan) | Baris termin dipecah ke `po-payment-term-row.tsx`; area **Dokumen (n)** (`Collapsible`) |
| `term-document-list.tsx` | `Badge` jenis, judul, nama file, ukuran, pengunggah, tanggal; "Lihat" (semua yang `:read`; tab dibuka sinkron lalu diarahkan ke URL presign, `opener = null`); "Hapus" (`<Can …:document>`) |
| `term-document-dropzone.tsx` | Dropzone **satu file** dari primitive shadcn: `Card` + `Button` "Pilih file" + `<input type="file" hidden accept=…>` (tanpa `multiple`, DS-N03), drag & drop satu file; menampilkan nama + ukuran file terpilih dan tombol ganti |
| `term-document-upload-dialog.tsx` | Satu file: `Select` jenis, `Input` judul (default nama file), dropzone; galat klien (tipe/ukuran) sebelum kirim; "Unggah" → satu request; galat server dipetakan ke field atau pesan global; sukses → dialog tutup, detail dimuat ulang |
| `pay-term-dialog.tsx` | "Bayar" membuka konfirmasi (nominal, jatuh tempo) + **satu** dokumen opsional (jenis default Bukti Pembayaran, judul, dropzone); urutan bayar → unggah; bayar gagal → tidak ada unggahan; unggahan gagal → termin tetap lunas, pesan galat + tombol "Coba unggah lagi" |
| `term-document-delete-dialog.tsx` | `Textarea` alasan (wajib) + tombol destructive |

- "Tambah dokumen" hanya tampil untuk `<Can …:document>` dan status PO yang mengizinkan.
- Timeline: label "Dokumen Termin Ditambahkan" / "Dokumen Termin Dihapus" dengan termin ke-n, jenis, judul, alasan.
- Seluruh kontrol memakai `apps/web/src/components/ui/` (DS-N01–N04); tanpa `<select>`, input file terlihat, `title` tooltip, atau `window.confirm`.

## 9. Testing

Mengikuti `docs/conventions/testing-policy.md`.

| Lapisan | File | Cakupan |
|---|---|---|
| Shared | `packages/shared/src/purchase/po/term-document/term-document.schema.test.ts`, `po.schema.test.ts` | enum jenis; judul 1–120 (trim); alasan 1–500; strict; `documents` opsional; dua tipe timeline; tanpa coerce |
| BE utils | `apps/api/src/test/purchase/po/term-document/term-document.utils.test.ts` | magic bytes tiap format; file `.pdf` berisi PNG ditolak; ekstensi dari MIME |
| BE service | `.../term-document/term-document.service.test.ts` | urutan guard §7.2; S3 lebih dulu; objek S3 dihapus saat transaksi gagal; batas 30 + race; soft delete + timeline; hapus ganda 404; unduh dokumen terhapus 404; versi PO tetap; detail mengelompokkan dokumen per termin; status CANCELLED/DRAFT ditolak |
| BE amend | `apps/api/src/test/purchase/po/amend/amend.service.test.ts` | termin berdokumen dihapus → `PAYMENT_TERM_HAS_DOCUMENTS`; termin dipertahankan tetap memegang dokumen |
| BE routes | `.../term-document/term-document.routes.test.ts` | `app.request` + `FormData`; 201/200; 401; 403 (token `is_system: false`); 404; 413; 422; satu baris activity per upload/hapus |
| S3 | — | `spyOn` pada `lib/s3` (`putObject`, `deleteObject`, `presignUrl`); bukan `mock.module` |
| FE logic | `apps/web/src/test/purchase/po/term-document-files.test.ts`, `po.service.test.ts`, `use.po.test.tsx` | validasi klien (tipe, ukuran, kosong), judul/jenis default; request `formData` (satu file + jenis + judul); invalidasi cache |
| UI | browser + screenshot | kartu termin + beberapa dokumen, dialog unggah satu file (sukses, tipe salah, > 50 MB), dialog bayar (dengan/tanpa dokumen, unggah gagal setelah bayar), hapus, timeline, 390 px, keyboard/focus. Lingkungan (DB test terisolasi vs pengecualian) diputuskan di plan |

Gate: `check` per paket, `check-parity --strict`, test purchase API, `test:logic` + `test:ui` purchase web, `check:security` (bukti BE + FE), `check:workflow`. DB test dibuat untuk gate lalu dihapus setelah selesai (preferensi user).

## 10. Dokumentasi

- `docs/App/purchase/PRD.md`: aturan dokumen termin, permission `:document`, katalog error.
- `docs/App/purchase/business-flow.md`: flow upload/hapus/unduh; interaksi amend & unpay; tabel guard.
- `apps/api/docs/application/purchase/po/README.md` + `frontend-integration.md`: tiga endpoint, contoh multipart.
- Halaman panduan Purchase: teks singkat.

## 11. Rollout

1. `pg_dump -Fc` produksi ke `/home/ubuntu/backups/`; `migrate status` + `migrate diff` (deteksi drift) dengan `DATABASE_URL` eksplisit; `migrate deploy`.
2. Nginx vhost ERP: `client_max_body_size 60m` → `nginx -t` → reload (**konfirmasi user terpisah**).
3. `pm2 restart` api, worker, web; cek status dan log.
4. Beri `…:document` ke posisi terkait lewat halaman Permissions.
5. Rollback: revert PR + restart; tabel/enum aditif boleh tetap; file S3 tetap.

## 12. Acceptance Criteria

1. User dengan `…:document` dapat mengunggah dokumen **satu per satu** (≤ 50 MB; PDF/JPEG/PNG/WebP) dengan jenis dan judul, berulang kali hingga 30 dokumen aktif per termin, pada termin UNPAID maupun PAID di PO ORDERED/PARTIALLY_RECEIVED/RECEIVED.
2. File dengan isi tidak cocok ekstensi, > 50 MB, dokumen ke-31, atau status PO lain ditolak dengan pesan jelas; tidak ada objek S3 tertinggal kecuali tercatat sebagai yatim di log.
3. User dengan `:read` dapat melihat daftar dan membuka dokumen lewat URL berumur pendek; dokumen terhapus tidak bisa dibuka.
4. Hapus wajib alasan, file tetap tersimpan, tercatat di timeline.
5. Bayar/unpay tetap berjalan tanpa dokumen; dialog bayar dapat melampirkan satu dokumen; dokumen berikutnya lewat "Tambah dokumen".
6. Amend yang menghilangkan termin berdokumen ditolak; amend lain tidak terpengaruh.
7. Upload/hapus tidak menaikkan versi PO dan tidak memicu 409 pada aksi lain.
8. Seluruh test, gate, dan bukti security BE + FE lulus; verifikasi browser dilakukan atau dikecualikan secara eksplisit oleh user.

## 13. Kepatuhan Alur & Konvensi

| Sumber | Butir | Pemenuhan |
|---|---|---|
| `ai-development-flow.md` §3.2 | Branch sebelum desain | `feature/po-term-payment-invoice` dari `main` @ `5181c7a9` |
| §3.3 / brainstorming | Satu pertanyaan per giliran, pendekatan, desain bertahap, persetujuan per bagian | Dicatat di §2 |
| §3.4 / §5 | DB → kontrak shared → konsumen paralel | Plan: gate DB (migrasi + generate + parity) → commit kontrak → BE & FE paralel |
| §3.5 | Execution mode `PENDING` sampai plan disetujui | Diterapkan di plan |
| §6.1 / §6.2 | Rantai skill per layer | Plan mencantumkan REQUIRED SKILL per task; kondisional `rbac-permissions`, `component-refactoring` |
| §7 / §10 | Bukti, review track + whole-branch, review lintas agen opsional | Ledger di plan; `docs/superpowers/reviews/` |
| §11–§12, §16 | Gate fresh; status Ready for PR/merge/deploy dengan bukti | §9, §11 |
| `testing-policy.md` | TDD BE/shared/FE logic; UI via browser; bounded execution | §9 |
| `architecture-tests.md` | L1–L3, D1, B1, C1/C2, N1/N2, S1 | §7.1 + tabel §14 |
| `check-conventions.md` | R001–R009; pre-commit parity | §5 (parity), §14 |
| `frontend-*` | F001–F007, FS1, FL1–FL3, FN1 | §15 |
| `DESIGN.md` | DS-N01–N04 (shadcn, file input tersembunyi) | §8.3 |

## 14. Temuan dan Risiko

| Risiko | Mitigasi |
|---|---|
| nginx saat ini 25m → upload > 25 MB gagal 413 di nginx sampai rollout §11.2 | Langkah rollout eksplisit dengan konfirmasi user; pesan 413 di FE |
| Memori API: hingga ~2× ukuran file per upload berjalan (buffer + Buffer) pada host 2 CPU / 7,7 GB yang dipakai produksi | 1 file/request; `bodyLimit` sebelum parse |
| Objek S3 yatim bila transaksi gagal dan `deleteObject` juga gagal | Log `warn` dengan key; dapat dibersihkan manual |
| Bayar sukses, unggahan gagal (dialog bayar) | Termin tetap lunas (D2); pesan galat + "Coba unggah lagi" di dialog |
| Verifikasi browser di host ini menyentuh DB produksi | Diputuskan di plan (lingkungan terisolasi atau pengecualian eksplisit) |
| `PaymentTermsCard` saat ini satu baris JSX panjang | Dipecah sebagai bagian dari §8.3 (component-refactoring) |

## 15. SOP Compliance — Backend (`docs/conventions/sop-design-rules.md`)

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | Kontrak di `packages/shared/src/purchase/po/term-document/term-document.schema.ts`; `term-document.schema.ts` BE hanya `export *` |
| Schema 4-pair + Iron Law (R005) | yes | Request/Response/Param + DTO; nama aksi (`…Delete…`, `…Download…`) mengikuti preseden; tanpa `RequestCreate*`/`RequestUpdate*` |
| Mutation handler logActivity (R002) | yes | Upload (UPDATE) dan hapus (DELETE) memanggil `logActivity` sekali; unduh adalah GET |
| ≥2 mutations → $transaction (R003) | yes | Insert/soft-delete dokumen + timeline dalam satu `$transaction` dengan lock PO |
| Single mutation try/catch (R007) | N/A | Soft delete memakai `updateMany` + guard `deleted_at IS NULL` (count → 404), di dalam transaksi |
| ApiResponse not c.json (R004) | yes | `sendSuccess(c, data, 201/200)` |
| Route default export (R006) | yes | `term-document.route.ts` `export default` |
| DB-isolation — only service touches prisma (D1) | yes | Hanya `term-document.service.ts`, `po.service.ts`, `amend.service.ts` |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | Suffix `schema/utils/service/controller/route`; sub-fitur mengimpor helper `po.service.js` seperti `receipt`/`amend`; `lib/s3` tetap business-agnostic |
| Index design (backend-database) | yes | `@@index([po_id, term_slug, deleted_at])`; `slug @unique` |
| Raw SQL safety (backend-service §B) | N/A | Tidak ada raw SQL baru; `lockPurchaseOrder` yang ada sudah parametrized |
| HTTP status codes (backend-controller-routes) | yes | 201 upload; 200 hapus/unduh; 400 aturan bisnis; 401/403; 404; 413; 422 validasi; tanpa 500 manual |
| Type safety — no any, Record<string, any>, bare Function (R001) | yes | DTO shared, `Prisma.TransactionClient`, `File`/`Buffer`; tanpa `any` |
| No z.coerce.* — strict contract + shared validated boundary helpers (R009/F007) | yes | Field teks multipart berupa string; tanpa coerce |
| Validate middleware before handler (backend-controller-routes) | yes, dengan pengecualian berpreseden | Param via `validate("param")`; JSON hapus via `validate("json")`; field teks multipart di-parse dengan schema shared di controller karena `validate()` hanya mendukung json/query/param (preseden `me/signature`); `bodyLimit` sebelum parse |
| Testing — unit + integration (backend-testing) | yes | §9; S3 via `spyOn` |
| Import pipeline (backend-import-pipeline) | N/A | Bukan import data |
| Export CSV (backend-export-csv) | N/A | Tidak ada export |
| Security review triggers (backend-security-review §5) | yes | Upload file: `bodyLimit` sebelum parse, MIME + magic bytes, key S3 UUID, permission per kategori |

## 16. SOP Compliance — Frontend (`docs/conventions/frontend-sop-design-rules.md`)

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | yes | DTO shared; `File` typed; tanpa `any` |
| Return type `unknown` — use specific DTO (F006) | yes | Service/helper ber-return type eksplisit |
| Mutation-hook naming (F002) | yes | `useActionPurchaseOrderTermDocument` |
| Component ≤400 lines (F003, advisory) | yes (advisory) | Kartu termin dipecah; dialog per tanggung jawab |
| useMutation explicit generic (F004) | yes | `useMutation<Response…DTO, ApiClientError, {…}>` |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | yes | Import langsung dari `@erp/shared/purchase/po/term-document/term-document.schema`; konstanta batas dari shared |
| No z.coerce.* — strict contract, FE converts at form boundary (F007, BLOCKING) | yes | Tanpa coerce; field multipart dikirim sebagai string |
| No cross-feature .service.ts import (FS1) | yes | Semua di `features/purchase/po` |
| Layer direction (FL1-FL3) | yes | service → hooks → components; logika murni tidak mengimpor komponen |
| Leaf-prefix naming (FN1) | yes | `term-document-*.tsx`, `term-document-files.ts`, `pay-term-dialog.tsx` |
| DESIGN.md DS-N01–N04 | yes | §8.3: shadcn-only; input file tersembunyi + `Button`; dropzone dari primitive |
| rbac-permissions Checklist B (FE) | yes | `<Can …:document>` pada aksi tulis; tanpa route baru (guard `beforeLoad` N/A); permission UI menampilkan key baru dari registry |
