# Outlet Sales dan BARDAT — Upload JSON ke File Lokal

Tanggal: 2026-10-08. Branch: `feature/outlet-json-upload`. Base: `main` (`af793349`).
Status: spec tertulis disetujui user; implementation plan menunggu review.

## 1. Tujuan dan keputusan yang disetujui

Menyediakan upload JSON bulanan Sales dan BARDAT tanpa memasukkan detail harian
ke tabel database. File disimpan pada disk persisten VPS untuk tahap GET/list dan
perhitungan Safety Stock Outlet berikutnya.

Keputusan user:

- Upload ulang mengganti seluruh data untuk jenis + bulan/tahun yang sama.
- Baris invalid dilewati; jumlah dan alasan ditampilkan. Semua baris invalid
  berarti upload ditolak dan data lama dipertahankan.
- Kode outlet dan produk wajib cocok dengan master ERP yang tersedia.
- Hanya JSON hasil validasi disimpan sebagai file aktif; tidak mengarsipkan file asli.
- Preview sebelum Simpan; preview tidak mengganti data aktif.
- Satu file memuat satu bulan. Periode campuran ditolak.
- Halaman `/outlet/sales/upload` dan `/outlet/bardat/upload` berbagi komponen.
- Batas file 10 MiB dan 50.000 baris; permission upload per jenis dipisahkan.

### Scope

Upload, preview ringkasan/invalid, konfirmasi penyimpanan, file replacement aman,
validasi master, RBAC, activity log, dokumentasi konfigurasi VPS dan pengujian.

### Di luar scope

List detail Sales/BARDAT, grid pivot, edit/hapus record, BARDAT Cycle, Stock
Resilience, Safety Stock dan integrasi Forecast, import CSV/XLSX, migrasi legacy,
S3/object storage, riwayat versi, deployment VPS aktual, dan perubahan master Outlet.

Tanpa database baru berarti tanpa tabel ledger/metadata/hasil hitungan baru.
Database yang sudah ada tetap dipakai untuk autentikasi, pencocokan master dan
activity log. Redis yang sudah ada dipakai untuk sesi preview dan lock sementara.

## 2. Evidence dan batas kompatibilitas

Legacy di `/Users/mandalika/Documents/Mandalika/erp-v0.1.1`:

- `api/src/module/application/outlet/{issuance,bardat}/import/import.service.ts`
  menggabungkan duplicate outlet × SKU × tanggal dan mengganti ledger per periode.
- `api/src/module/application/forecast/safety-stock/calculation.ts` menghitung
  `CEIL(STDEV.S(W1:W4) × Z)`; Forecast menjumlahkan hasil outlet pada layanan 80%.
  Sumber Sales saja, tanggal 1–28 bulan sebelum anchor Forecast. BARDAT bukan input
  rumus itu. Rumus tersebut adalah konteks tahap berikutnya, bukan output scope ini.

Contoh Sales di `/Users/mandalika/Desktop/results`: 21.911 baris, 3.890.952 bytes,
25 outlet, 187 SKU, April 2026; satu quantity negatif. Contoh BARDAT belum diberikan.
Format BARDAT mengikuti kontrak row empat field yang sama berdasarkan parser legacy;
implementasi harus memiliki fixture BARDAT valid tanpa mengklaim contoh produksi diuji.

ERP sekarang menggunakan `Outlet` dan `FinishGood` dengan ID UUID, bukan ID integer
legacy. File menggunakan business code; `product_id`/`outlet_id` legacy tidak dipercaya.
Unique index `Outlet.code` dan `FinishGood.code` sudah tersedia. Tidak ada kebutuhan
migrasi atau model baru. Master yang tersedia berarti `deleted_at = null`; tidak
menambah filter `FGStatus` di luar aturan pencocokan kode yang disetujui.

Referensi upload: inventory/issuance/fg/import route dan controller; transport FE
`apiFetch` mendukung `formData`. Master Outlet dan shared contract sudah tersedia.
`docs/DESIGN.md`, `reference-features.md`, dan `gotchas.md` belum ada pada checkout ini.
Baseline UI operasional adalah `styles.css`, `frontend-ui-design`, dan frontend SOP;
tidak membuat ulang dokumen global yang belum tersedia dalam task ini.

## 3. Format JSON dan validasi

Root file harus array JSON nonempty. Contoh file aktif:

```json
[
  {
    "outlet_code": "PMS",
    "product_code": "15GL-GOR",
    "date": "2026-04-07",
    "quantity": 1
  }
]
```

- Kode string nonempty, trim whitespace; exact match master setelah trim.
  Tidak mengubah huruf besar/kecil atau membuat kode baru secara implisit.
- `date` string `YYYY-MM-DD`, kalender valid, tahun 2000–2100, tanpa konversi timezone.
- `quantity` number finite >= 0; string angka, boolean dan null invalid. Angka 0 valid.
- Extra field legacy (`product_id`, `outlet_id`, `errors`, dll.) diabaikan dan dihapus
  dari file aktif. Seluruh row diperiksa ulang; `errors` input bukan otoritas validasi.
- Baris bukan object atau gagal validasi masuk daftar invalid dengan nomor row
  array 1-based dan alasan. Tanggal yang valid kalender pada seluruh input menentukan
  periode, termasuk row dengan kesalahan kode/quantity; lebih dari satu bulan menolak
  seluruh upload agar tidak diam-diam mengganti bulan yang salah. Tidak ada tanggal
  valid atau tidak ada baris valid menolak upload.
- Kode unik dicocokkan melalui batch query, bukan query per row. Kode master yang
  tidak tersedia atau soft-deleted membuat row invalid; tidak mengubah master.
- Duplicate row valid pada outlet × produk × tanggal digabung dengan penjumlahan
  quantity, mengikuti legacy. Hasil penjumlahan wajib finite; kegagalan menolak
  preview secara keseluruhan. Row invalid tidak berkontribusi ke penjumlahan.
- Ringkasan membedakan `total_rows`, `valid_rows`, `invalid_rows` (row sumber) dari
  `stored_rows` (hasil merge), jumlah outlet dan produk, serta total quantity.
- File aktif array compact, urut deterministik outlet_code, product_code, date.
  Tidak menyimpan ID, error, timestamp per row atau nama produk/outlet berulang.
- Batasi body multipart sebelum parsing, file aktual <= 10 MiB dan root <= 50.000
  row. Payload multipart boleh tambahan 1 MiB overhead seperti neighbor.

## 4. Arsitektur dan kontrak API

```mermaid
flowchart LR
  A[Halaman upload] --> B[POST preview]
  B --> C[Parse dan validasi batch master]
  C --> D[Sesi preview Redis]
  D --> E[Ringkasan dan invalid]
  E --> F[POST execute]
  F --> G[Lock jenis-periode dan revalidasi]
  G --> H[File sementara lalu atomic rename]
  H --> I[Sales atau BARDAT JSON aktif]
```

Shared contract kanonis: `packages/shared/src/outlet/upload/upload.schema.ts`.
BE: `apps/api/src/modules/application/outlet/upload/upload.{schema,service,controller,route}.ts`.
FE logic bersama: `apps/web/src/features/outlet/upload/`.
Route FE tipis: `apps/web/src/app/(application)/outlet/{sales,bardat}/upload.tsx`.
API upload route dipasang sebelum route master `/:slug`.

| Method | Path relatif `/api/app/outlet` | Input | Output/status |
| --- | --- | --- | --- |
| POST | `/sales/upload/preview` | multipart field `file` | Preview, 201 |
| POST | `/bardat/upload/preview` | multipart field `file` | Preview, 201 |
| GET | `/sales/upload/preview/:upload_id` | ID + query page/take invalid | Preview + invalid, 200 |
| GET | `/bardat/upload/preview/:upload_id` | ID + query page/take invalid | Preview + invalid, 200 |
| POST | `/sales/upload/execute` | JSON `{ upload_id }` | Result, 200 |
| POST | `/bardat/upload/execute` | JSON `{ upload_id }` | Result, 200 |

Tidak ada endpoint raw file publik, download, status queue atau edit manual.
Synchronous preview/execute berbatas input; tidak memakai BullMQ atau worker karena
ini penyimpanan file, bukan bulk upsert database. Redis failure tidak boleh melakukan
fallback commit tanpa lock atau tanpa ownership sesi.

Kontrak shared yang akan ditulis dan diuji setelah plan disetujui:

- `OutletUploadKindSchema/DTO`: `SALES | BARDAT`; konstanta kanonis per shared enum SOP.
- `OutletUploadRowSchema/DTO`: empat field file aktif.
- `RequestOutletUploadSchema/DTO`: `{ upload_id: uuid }` untuk execute.
- `ParamOutletUploadSchema/DTO`: `{ upload_id: uuid }` untuk GET preview.
- `QueryOutletUploadSchema/DTO`: page default 1, take default 25, max 100 untuk invalid.
- `ResponseOutletUploadPreviewSchema/DTO`: upload_id, kind, month, year, expires_at,
  original_filename (display saja), replaces_existing, current_revision, summary.
- `ResponseOutletUploadInvalidSchema/DTO`: row_number, optional kode/date yang aman
  untuk display, reasons; detail invalid berupa `PaginatedResponse` kanonis,
  dilampirkan pada GET preview bersama summary. Tidak mengirim semua row valid.
- `ResponseOutletUploadSchema/DTO`: upload_id, kind, month, year, stored_rows,
  invalid_rows, replaced, revision, saved_at. Revision adalah SHA-256 file aktif.

Request DTO `z.input`; Query/Param/Response `z.infer`. Konversi URL memakai shared
boundary helper; tidak memakai `z.coerce`. Multipart divalidasi pada file boundary,
row melalui shared schema; execute JSON/query/param melalui route validator.

Sesi preview TTL 30 menit, terikat actor account/email + kind, berisi sanitized rows,
invalid report dan revision file aktif saat preview. GET/execute tidak mengakses sesi
aktor/jenis lain (404). Raw upload tidak disimpan permanen. Sesi kedaluwarsa harus
upload ulang; UI menampilkan expiry dan tidak menyimpan payload di browser storage.

## 5. File replacement, concurrency dan VPS

- Server env `OUTLET_JSON_STORAGE_DIR`: direktori absolut, persisten, di luar source
  repo/release/static assets; contoh `/var/lib/erp/outlet-json`. Tidak ada default
  production di folder deployment. Dokumentasikan env development dan temp test dir.
- Path aktif dibuat server dari enum/angka tervalidasi:
  `<root>/sales/YYYY-MM.json` atau `<root>/bardat/YYYY-MM.json`.
  Original filename maupun kode row tidak pernah menjadi path.
- Semua proses API memakai disk/volume dan root yang sama. Desain menargetkan satu
  VPS; filesystem lokal beberapa host tidak didukung. Backup direktori ini bersama
  backup aplikasi; deploy/restart tidak menghapus file. Directory tidak diserve web.
- Preview merekam content hash existing file, atau null bila belum ada.
- Execute mengunci sesi dan jenis/periode via Redis SET NX dengan token ownership,
  TTL bounded yang diperpanjang selama commit, dan compare-token release di finally.
  Konflik lock 409. Kehilangan lease membatalkan commit; hindari floating promise.
- Di dalam lock, baca ulang revision. Bila berbeda dari preview, 409 dan user harus
  membuat preview baru; tidak menimpa data baru yang belum dilihat user.
- Untuk mencegah proses yang sempat kehilangan lease menimpa commit proses baru,
  critical section file juga memakai mutex filesystem non-expiring per jenis/periode
  pada VPS yang sama. Lease Redis saja bukan fencing untuk operasi rename. Mutex
  tidak dihapus otomatis saat owner masih hidup atau ownership tidak bisa dipastikan;
  orphan akibat crash dipulihkan hanya ketika proses owner terbukti telah berhenti.
- Revalidasi kode master sebelum commit. Jika master berubah dan ada row yang kini
  invalid, 409 dan minta preview ulang; jangan diam-diam mengurangi isi setelah
  user mengonfirmasi angka preview.
- Tulis JSON baru ke file temp unik di direktori tujuan/filesystem yang sama, flush
  dan close, lalu rename atomically ke path aktif. Pembaca melihat seluruh file lama
  atau baru. Penulisan gagal sebelum rename tidak mengubah file lama. Temp dibersihkan
  pada error; stale temp akibat process crash dibersihkan dengan batas umur yang
  tidak menyentuh upload berjalan.
- Flush file/directory mengikuti dukungan host untuk durability; kehilangan daya
  berbeda dari kegagalan write biasa dan tidak diklaim dijamin tanpa verifikasi VPS.
- Setelah rename, revision baru menjadi hasil commit; hapus sanitized preview rows
  dan simpan receipt ringan pada sesi TTL untuk retry execute yang sama. Replay hanya
  mengembalikan receipt, tidak menulis file lagi. Karena Redis dan filesystem bukan
  satu transaksi, recovery retry saat rename sukses tetapi receipt gagal ditulis
  membandingkan current hash dengan hash sanitized output; bila cocok, selesaikan
  receipt tanpa overwrite. Jika file telah diganti upload lain, 409, jangan replay write.
- Activity log setelah service success mengikuti helper fail-safe saat ini; kegagalan
  log tidak mengembalikan commit file. Tidak ada ledger atau inventory DB mutation.
- Scope ini belum membuat cache GET Sales/BARDAT atau cache Safety Stock; future reader
  harus memakai revision untuk invalidasi ketika file diganti.

## 6. Akses, error dan audit

Permission baru `outlet:sales:upload` dan `outlet:bardat:upload` di shared registry.
Setiap endpoint memakai permission sesuai kind serta auth/requireActive aplikasi.
System-role bypass tetap mengikuti RBAC saat ini. Non-system roles tidak otomatis
diberi akses. FE guard, `<Can>` pada aksi dan sidebar entries memakai registry sama.
Menu master `/outlet` tetap memakai `outlet:read`; entry upload dapat tampil untuk
pemegang upload permission tanpa memerlukan permission master read tambahan.

POST preview/execute memanggil `logActivity` setelah service success; description
menyebut kind, periode, session dan jumlah, tanpa raw data/file path. GET tidak log.

| Status | Kondisi |
| --- | --- |
| 400 | Missing file, ekstensi selain JSON, malformed JSON, root bukan array/empty, periode campuran, tidak ada row valid, aggregate nonfinite |
| 401/403 | Auth/permission sesuai middleware standar |
| 404 | Sesi missing/expired atau bukan actor/kind peminta |
| 409 | Commit berjalan, revision berubah, lease hilang atau master berubah setelah preview |
| 413 | File/body/row limit terlampaui |
| 422 | Execute/query/param tidak memenuhi shared route schema sesuai validator standar |
| 5xx | Redis/storage tak tersedia; global error handler, detail host/path tidak bocor |

Error row adalah hasil preview, bukan kegagalan HTTP selama masih ada row valid.
Upload respons tidak mengekspos UUID master, credential, path absolut atau raw error
exception filesystem. Row strings dirender React text; tidak memakai HTML injection.

## 7. UI

UI memakai pola upload yang sudah ada, bukan desain visual baru/custom mockup.
Halaman jenis terpisah mempunyai heading, informasi JSON/max file/replace satu bulan,
file picker + drag/drop, tombol Lihat Preview, pending/error, kemudian summary card.
Summary menampilkan jenis, periode terdeteksi, valid/invalid/stored, outlet/produk,
warning mengganti data aktif, expiry dan tabel invalid paginated berisi row/alasan.
Tombol Simpan hanya aktif untuk preview valid yang belum disimpan dan belum expired;
double-submit dicegah. Batal/kembali memilih file menghapus preview dari UI saja.
Simpan sukses menampilkan hasil dan aksi Upload berikutnya; tidak membuka list yang
belum ada. Conflict 409 menawarkan preview ulang; error simpan tidak menampilkan sukses.

Form memakai shadcn dan Form wrapper; full-width/mobile-first, semantic tokens dari
styles.css, Poppins, label file accessible, fokus dan busy state jelas. Jangan
menyimpan file, row, token atau full preview di localStorage/sessionStorage.
Service functional `apiFetch(formData/json)`; hooks preview/execute dipisah, mutation
generic explicit DTO/ApiClientError. GET preview memakai queryOptions factory yang
sama di loader/hook bila preview ditampilkan melalui URL; selection lokal tidak
memerlukan prefetch sesi yang belum ada. Tidak membuat dead list/detail hooks.

## 8. Acceptance dan pengujian

1. Sales dan BARDAT file valid dapat preview lalu simpan ke path jenis/periode benar.
2. Preview sendiri tidak mengubah file aktif atau menulis ledger DB.
3. Row invalid/master missing/soft-deleted dilewati dengan row source/alasan tepat;
   hasil tersimpan hanya empat field, duplicate valid terjumlah, zero tetap tersimpan.
4. Malformed/empty/semua-invalid/lebih limit/periode campuran ditolak tanpa mengganti data.
5. Re-upload mengganti seluruh bulan, termasuk menghilangkan row lama yang tidak ada
   pada upload baru; jenis/bulan lain tetap utuh.
6. Failure write sebelum rename mempertahankan bytes file lama; reader tidak melihat
   JSON parsial. Concurrent execute, stale preview, session replay dan lease failure
   memiliki hasil yang terdefinisi dan tidak menimpa file tanpa persetujuan preview.
7. 401/403, actor ownership dan kind isolation berlaku pada seluruh endpoint.
8. Preview/simpan menghasilkan respons serialized yang lolos shared ResponseSchema.
9. File tetap tersedia setelah restart dengan storage root persisten yang sama;
   test menggunakan temporary directory sendiri, bukan data pengguna/VPS.
10. UI success/error/invalid/overwrite/expired/conflict, keyboard, focus dan responsive
    mempunyai visual/browser evidence saat implementasi; unavailable dicatat jujur.

Shared contracts, backend service/filesystem dan routes, FE service/query/hooks/state
mengikuti RED → GREEN → REFACTOR. Service/master dan route tests memakai real test
Postgres/Redis dengan target terisolasi; filesystem real temp directory dan fault
injection boundary sempit. Jangan mock Prisma atau mengubah target untuk sandbox.
Presentation-only UI tidak memerlukan component TDD; existing UI/logic gates wajib.
Implementasi memerlukan BE/FE security review, code review, bounded tests/checks dan
CI sesuai workflow; spec-only tidak menjalankan application tests/build.

## 9. SOP Compliance — Backend

| Rule (ID) | Applies? | How the design satisfies it |
| --- | --- | --- |
| Schema shared + BE re-export (R005/CS1) | Yes | Semua wire/file row schemas di shared; BE re-export |
| Base pairs / Iron Law (R005) | Yes | Request/Response/Query/Param digunakan; preview/invalid item adalah kontrak tersendiri, tanpa create/update derivative |
| Mutation logActivity (R002) | Yes | Kedua POST log setelah service success |
| Multi-DB mutations transaction (R003) | N/A | Tidak ada business DB mutation; file commit atomic rename |
| Single mutation Prisma errors (R007) | N/A | Hanya read master; activity memakai helper existing |
| sendSuccess (R004) | Yes | Controller thin, named export, status explicit |
| Route default export (R006) | Yes | Upload Hono route default-export |
| DB isolation (D1) | Yes | Batch Prisma read hanya service; logger existing |
| Layers/naming/cycles (L1–L3/N1/N2/B1/C1/C2/S1) | Yes | upload leaf structure; no cross-service import; generic filesystem helper boleh di lib, business orchestration di service |
| Index design | N/A new index | Unique code dan deleted_at index Outlet/FinishGood sudah tersedia; tanpa migration |
| Raw SQL | N/A | Prisma batch IN reads |
| HTTP status | Yes | Matrix section 6; synchronous execute 200 |
| Type safety (R001/R008) | Yes | Zod narrowing JSON, explicit DTO result, no any/forced cast |
| No coerce (R009/F007) | Yes | Strict row number dan shared URL helpers |
| Unit/integration tests | Yes | Section 8, real isolated DB/Redis/temp files |
| Import pipeline | N/A | File upload bounded, tanpa DB upsert/BullMQ; Redis session + lock tetap wajib |
| Export CSV | N/A | Tidak ada export |

## 10. SOP Compliance — Frontend

| Rule (ID) | Applies? | How the design satisfies it |
| --- | --- | --- |
| No any / forced casts (F001) | Yes | Shared DTO dan ApiClientError narrowing |
| Specific returns (F006) | Yes | Explicit service DTO return |
| Mutation names (F002) | Yes | useForm preview/write dan useAction execute |
| <=400 lines (F003 advisory) | Yes | Shared upload sections dan invalid table terpisah |
| Mutation generics (F004) | Yes | ResponseDTO, ApiClientError, input DTO/File |
| No local wire mirror (F005) | Yes | Direct imports shared |
| No coerce (F007) | Yes | Shared URL helper, strict JSON input |
| No cross-feature service (FS1) | Yes | Upload feature service sendiri; component dipakai ulang dua route |
| Layer direction (FL1–FL3) | Yes | service → queries → hooks → UI, route thin |
| Leaf naming (FN1) | Yes | upload.service/queries dan use.upload, bukan outlet.upload.* |

## 11. Handoff setelah review spec

Setelah user review spec, writing-plans membuat plan dengan execution mode/executor
`PENDING`; mode tidak dipilih pada tahap spec. Catat no-migration evidence terlebih
dahulu, lalu author/test/commit shared contract sebelum consumer BE/FE. Plan mencakup
module README/frontend-integration, Postman entries dan UIT matrix berdasarkan
schema/implementation nyata; tidak memalsukan verbatim schema yang belum ditulis.
Tidak ada implementasi, deployment atau perubahan data VPS dalam tahap spec ini.
