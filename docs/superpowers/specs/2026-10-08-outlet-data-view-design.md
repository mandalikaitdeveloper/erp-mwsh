# Outlet Sales dan BARDAT — View JSON Read-only

Tanggal: 2026-10-08. Branch: `feature/outlet-data-view`. Base/PR target: `main`.
Status: desain dan spec tertulis disetujui user pada 2026-10-08, termasuk urutan
FG berdasarkan kode ascending. Belum implementasi.

## 1. Tujuan dan keputusan user

Menampilkan Sales dan Barang Datang (BARDAT) yang sudah diunggah sebagai JSON
bulanan. User menyetujui view saja, tanpa write, kemudian menyetujui grid legacy,
filter URL, pagination FG, pembacaan JSON oleh backend, refresh sesudah upload,
dan permission baca terpisah dari upload.

Route UI: `/outlet/sales` dan `/outlet/bardat`. Kedua halaman berbagi feature view.
Tidak ada tambah/edit/hapus quantity atau sel yang dapat diklik untuk mutation.
Write tetap melalui halaman upload existing.

Di luar scope: export/download baru, list ledger alternatif, BARDAT Cycle, Safety
Stock, Stock Resilience, Forecast calculation, sinkronisasi inventory, migrasi
legacy, tabel ledger/metadata baru, deployment VPS dan perubahan aturan upload.

## 2. Evidence dan compatibility

Referensi existing:

- `docs/superpowers/specs/2026-10-08-outlet-json-upload-design.md`.
- `packages/shared/src/outlet/upload/upload.schema.ts`.
- `apps/api/src/modules/application/outlet/upload/upload.{service,shared,route}.ts`.
- `apps/api/src/lib/atomic-json-file.ts`.
- `apps/web/src/features/outlet/upload/{upload.queries,use.upload}.ts`.

Legacy lokal: `/Users/mikaeladityan/Documents/DEVELOPMENT/mandalika`:

- API `src/module/application/outlet/{issuance,bardat}`: list/grid, filter
  outlet/product/month/year/date/search; grid paginated per produk.
- App `src/components/pages/outlet/{issuance,bardat}/index.tsx` dan
  `table/grid-columns.tsx`: FG sebagai baris, outlet × tanggal sebagai kolom,
  sticky first column, footer quantity. Sel legacy bisa edit; tidak dibawa.
- Grid legacy hanya membuat kolom pasangan outlet/tanggal yang memiliki record.
  Missing cell kosong; zero ditampilkan. Footer menjumlahkan rows yang tampil.
- Urutan legacy memakai `outlet/shared/forecast-product-order.ts`, bergantung
  Forecast bulan berjalan dan model Product legacy. Bukan sort alfabet biasa.
- Mutation BARDAT legacy menyinkronkan inventory; view ini tidak menirunya.
- Label `CSV View` bukan bukti fitur export; halaman yang dibaca tidak memasang
  tombol export. UI baru menyebut `Data Sales` / `Data Barang Datang`.

API lokal HEAD `6477b0ae62130531cdebaf38a267bfcdf264ea6c`; HEAD GitHub
`894a78670fc86cb7190ba44807435aa243119616` terverifikasi via `git ls-remote`.
Belum mengklaim parity terhadap HEAD remote. Tidak mengubah checkout legacy.
Sebelum implementasi, periksa perubahan remote untuk file terkait secara read-only;
perbedaan material harus dilaporkan sebelum mengubah keputusan desain.

`RTK.md` root tidak tersedia; CodeGraph terpasang tetapi subcommand `explore`
tidak didukung. Investigasi memakai source langsung, bukan klaim graph lengkap.
`docs/DESIGN.md` belum tersedia menurut spec upload; verifikasi kembali saat UI
implementation. Baseline operasional: styles.css dan frontend-ui-design.

## 3. Source of truth dan reader

File aktif existing: `<OUTLET_JSON_STORAGE_DIR>/sales/YYYY-MM.json` dan
`.../bardat/YYYY-MM.json`. Row: outlet_code, product_code, date, quantity.
Upload tetap menggabungkan duplicate outlet × produk × tanggal, quantity finite
>= 0, dan replace seluruh jenis/periode secara atomic rename.

Reader mengambil bytes satu file melalui satu file handle. SHA-256 revision dan
parse rows berasal dari bytes yang sama: jangan baca hash dan isi terpisah.
Rename bersamaan boleh menghasilkan snapshot lama atau baru yang lengkap; tidak
boleh menghasilkan revision lama dengan rows baru. GET tidak membutuhkan lock
write, Redis session upload, atau mutation file.

Validasi ulang shape row melalui shared schema serta periode setiap row. File
corrupt, periode salah, duplicate key yang melanggar format aktif, atau quantity
nonfinite tidak boleh diam-diam dilewati. Hanya ENOENT berarti belum ada data.
File hilang menghasilkan 200 empty, `revision: null`, `has_data: false`.
File valid tetapi filter tanpa hasil: `has_data: true`, revision tetap non-null.
File aktif empty array dianggap corrupt karena upload tidak menghasilkan empty.

Batas reader tidak boleh menolak file valid hasil upload: limit rows 50.000;
limit bytes ditentukan dari maksimum output sanitizer, bukan langsung menyamakan
dengan 10 MiB input (JSON escaping/normalisasi dapat mengubah ukuran output).
Implementasi harus membuktikan batas output dengan fixture atau memilih batas
konservatif yang mencakup semua output upload yang sah. Tidak menerima path user.

Batch lookup master Outlet/FinishGood berdasarkan business codes (unique indexes
existing), bukan ID integer legacy. Quantity berasal dari JSON, nama dari master
terkini. Master berubah/soft-deleted tidak menghilangkan histori: tampilkan nama
yang masih tersedia; jika master tidak ditemukan, tampilkan kode dengan fallback
`Nama tidak tersedia`. Tidak memfilter histori berdasarkan lifecycle FG.
Pencarian dilakukan in-memory setelah enrichment, tanpa query database per row.

Storage configuration/path helper bersama upload dan view dipindahkan seperlunya
ke helper bisnis outlet yang tidak berakhiran `.service.ts`; tidak mengimpor
upload.service dari view.service. Helper filesystem generik tetap di lib tanpa
import modules. Jangan mengubah algoritma execute/locking upload.

## 4. Filter, grid, pagination dan total

Query kanonis: month 1–12 dan year 2000–2100 wajib pada API; date optional
YYYY-MM-DD valid dan harus dalam bulan/tahun pilihan; outlet_code/product_code
optional exact trimmed code; search optional trimmed max 100; page default 1;
take default 25, max 100. Numeric URL via shared zQueryNumber. Empty filter
dinormalisasi menjadi absent pada URL boundary, bukan wildcard code.

Search case-insensitive pada kode/nama outlet dan FG. Semua filter digabung AND;
search sendiri OR pada empat field. Filter period tidak diganti diam-diam oleh
date. UI default bulan/tahun berjalan memakai kalender Asia/Jakarta, lalu
menuliskan periode eksplisit ke URL agar loader/client memakai pilihan sama.

Urutan proses: baca snapshot → enrich → filter → bentuk seluruh column set →
urutkan FG → paginate FG → bentuk sparse values dan total halaman.
Column set berasal dari seluruh hasil filter, sehingga pagination FG tidak
mengubah header. Kolom urut outlet_code lalu tanggal ascending. Key internal
dibentuk secara collision-safe dari tuple [outlet_code,date], bukan delimiter
yang bisa muncul dalam kode. Key row = product_code.

Urutan FG awal deterministik product_code ascending. Ini keputusan adaptasi
yang perlu terlihat saat review spec: ordering Forecast legacy tidak disalin
karena bukan bagian kontrak upload/view yang disetujui dan membawa dependency
lintas domain. Jika user meminta parity urutan Forecast, revisi spec sebelum code.

Grid menampilkan kode/nama FG pada kolom pertama sticky, grouped header outlet
dan tanggal, scroll horizontal, border setiap sel dan footer `Total halaman`.
Footer per kolom = sum quantity FG halaman aktif; bukan seluruh FG terfilter.
Ringkasan `Total quantity terfilter` menghitung semua rows terfilter sebelum
pagination, sehingga jelas berbeda dari footer. Missing cell kosong, explicit
zero `0`; quantity diformat locale id-ID tanpa perubahan nilai sumber.
Tidak menambah synthetic hari yang tidak ada record. Total FG = jumlah produk
unik hasil filter. Page di luar rentang menghasilkan rows kosong, total tetap
benar; UI mengoreksi ke halaman valid tanpa looping navigasi.

Filter search debounce; semua perubahan filter/take reset page ke 1. Perubahan
bulan/tahun menghapus date yang tidak lagi cocok. Reload/back/forward mempertahankan
query. Reset mengembalikan periode berjalan, filter kosong, page 1/take 25.
Option outlet/FG berasal dari dataset periode yang sudah enriched, sebelum filter,
agar pilihan tidak terpotong page/master picker cap. Search options lokal di UI.

## 5. API dan shared contract

Base relatif `/api/app/outlet`:

| Method | Path | Permission | Output |
| --- | --- | --- | --- |
| GET | `/sales/grid` | `outlet:sales:read` | Grid snapshot Sales, 200 |
| GET | `/bardat/grid` | `outlet:bardat:read` | Grid snapshot BARDAT, 200 |

Specific routes didaftarkan sebelum `/:slug`; existing upload paths tetap.
Auth/requireActive mengikuti application router; setiap GET requirePerm eksplisit.

Shared `packages/shared/src/outlet/view/view.schema.ts`; BE re-export
`apps/api/src/modules/application/outlet/view/view.schema.ts`; FE import langsung.
Nama usulan: QueryOutletViewSchema/DTO dan ResponseOutletViewSchema/DTO.
Supporting row/column/option schemas wajib pasangan DTO. Tidak membuat request
mutation atau param resource palsu demi empat pasangan: Request/Param N/A untuk
dua endpoint GET query-only ini; exception read-only dijelaskan di compliance.
Kind memakai OutletUploadKindSchema existing, tanpa enum duplikat.

Response data:

- kind, month, year, has_data, revision (SHA-256 lowercase 64 hex atau null).
- columns: key, outlet_code, outlet_name nullable, date.
- rows: product_code, product_name nullable, values (sparse finite nonnegative
  numbers keyed hanya oleh kolom response).
- total (FG terfilter), page, take, query (echo-back validated query).
- page_column_totals (setiap column key, zero jika halaman kosong).
- filtered_total_quantity (semua rows terfilter, bukan hanya halaman).
- outlet_options dan product_options: code/name nullable dari seluruh periode.

Response ini composite pivot, bukan ordinary list. Shared schema mengikat semua
field dan invariants; tidak membuat local FE pagination wrapper. Service explicit
return ResponseOutletViewDTO. Response dates tetap string kalender YYYY-MM-DD
untuk mencegah pergeseran timezone pada header, bukan timestamp.

| Status | Trigger |
| --- | --- |
| 200 | Snapshot valid, periode belum upload, atau filter kosong |
| 401 | Tidak authenticated |
| 403 | Tanpa permission baca jenis terkait |
| 422 | Query malformed, tanggal tidak valid/tidak cocok periode |
| 5xx | Storage/config/read/parse integrity failure; sanitized global error |

GET tidak logActivity. Tidak mengekspos storage path, exception host, raw file,
ID legacy atau upload session. Validasi response real serialized melalui schema.

## 6. Frontend, RBAC dan freshness

Feature bersama `apps/web/src/features/outlet/view/`: view.service.ts,
view.queries.ts, use.view.ts, components/index.tsx dan grid/filter sections.
Thin route `outlet/{sales,bardat}/index.tsx`: beforeLoad permission guard,
validateSearch shared query, loaderDeps, loader ensureQueryData dari factory sama
dengan hook, pending/error state. Transport apiFetch SSR-safe, error ApiClientError.

Permission baru outlet:sales:read dan outlet:bardat:read di shared registry;
tidak otomatis memberikan ke role non-system. System bypass existing berlaku.
Sidebar leaves dan parent union mencakup baca/upload. Read-only user melihat view;
tombol Upload memakai Can sesuai permission upload. Upload-only user tetap dapat
mengakses upload tanpa read permission dan tidak diarahkan paksa ke view.

Query key mencakup account scope existing, kind dan seluruh normalized filters.
Client cache tidak berbagi Sales/BARDAT atau akun. Backend tidak menambah Redis
cache; tiap GET membaca snapshot aktif. Query staleTime 0 dan refetch saat mount/
focus; tombol refresh menggunakan query aktif. Response HTTP no-store.
Success upload invalidates seluruh view kind itu, termasuk periode/options,
tanpa fetch view untuk user tanpa read permission. Invalidation hanya setelah
execute sukses, bukan preview atau save gagal. Loader harus revalidate stale data
saat kembali dari upload, bukan mengandalkan ensureQueryData default saja.
Race requests/filter changes tidak boleh menampilkan dataset periode sebelumnya
sebagai hasil periode baru; key params dan loading state jelas.

UI memakai full-width mobile-first, Poppins, semantic tokens, shadcn DataTable.
States: initial loading, refreshing, storage error+retry, belum upload, filter
tanpa hasil. Upload link hanya jika berhak; header tetap terbaca mobile.
Keyboard/focus dan accessible filter labels wajib; tidak ada localStorage rows.

## 7. Acceptance dan pengujian

1. Kedua route membaca file jenis/periode tepat tanpa mutation DB/file.
2. Grid legacy teradaptasi: FG rows, outlet/date columns, sticky, footer halaman;
   quantity zero berbeda dari missing dan seluruh precision tetap di sumber.
3. Combined filters/URL reload/back/reset/date-period validation terbukti.
4. Pagination berdasarkan FG; header stabil; total halaman dan filtered total
   berasal dari snapshot/filter yang sama.
5. Missing/corrupt/storage unavailable dibedakan; fallback master menjaga histori.
6. Concurrent replace menghasilkan old/new complete snapshot dengan hash cocok.
7. Save upload menyegarkan view tepat jenis; preview/error tidak invalidate;
   kembali/focus/refresh menangkap upload proses lain tanpa persistent server cache.
8. Non-system 401/403 dan read-only/upload-only/kind isolation teruji BE dan FE.
9. Real serialized endpoint payload lolos shared response schema.
10. Tidak ada edit/create/delete/export/cycle/inventory side effect.

Shared schema, BE snapshot/pivot/filter/service/routes serta FE transport/query/
URL state/cache mengikuti RED → GREEN → REFACTOR. Gunakan temp storage nyata;
BE integration real isolated test PostgreSQL/Redis, slot eksklusif controller,
backup/restore dan explicit child env sesuai testing-policy. Jangan seed/reset
development. Presentation memakai browser/visual, bukan mandatory component TDD.
Browser evidence: URL → request query → response → rendered grid, combined filter,
pagination, reload/reset, 0/empty/error, keyboard/mobile dan upload refresh.

Saat implementation: affected regressions dahulu, lalu required typecheck,
check/conventions/architecture, tests dan build; fresh CI terpisah dari local.
Security evidence BE/FE dan quality/whole-branch review sebelum delivery.
Spec-only: workflow/reference/diff checks, tanpa application tests/build.

## 8. Dokumentasi dan handoff

Implementation memperbarui API scope README/frontend-integration, existing global
Postman collection secara folder upsert, UIT `docs/testing/outlet-data-view-fe-uit.md`,
CHANGELOG dan task checklist plan. README env baru N/A (storage env existing);
arsitektur file reader documented pada scope, tanpa global architecture rewrite.
Tidak mengklaim schemas/endpoints sudah tersedia sebelum code/gates landed.

Setelah spec tertulis disetujui, buat implementation plan kecil berdependency dan
required skills, execution mode/executor PENDING. Pilihan FULL/STEP dilakukan
sesudah plan approved; approval desain tidak otomatis memilih execution mode.

## 9. SOP Compliance — Backend

| Rule (ID) | Applies? | Design |
| --- | --- | --- |
| Shared schema / BE re-export (R005/CS1) | Yes | Canonical view schema di shared |
| Four pairs / Iron Law (R005) | Query/Response yes; Request/Param N/A | Read-only query endpoints, tanpa body/resource param; tanpa derivative exports |
| logActivity mutation (R002) | N/A | GET only |
| Multi-mutation transaction (R003) | N/A | No business DB writes |
| Single mutation error mapping (R007) | N/A | Batch reads only |
| sendSuccess (R004) | Yes | Thin controller, explicit 200 |
| Default route export (R006) | Yes | Hono route default export |
| Prisma isolation (D1) | Yes | Master lookup service only |
| Layer/naming/cycles (L1-L3,N1/N2,B1,C1/C2,S1) | Yes | view leaf layers; business helper shared within outlet; no cross-service import |
| Index design | Existing | Master code unique indexes; no new model/migration |
| Raw SQL | N/A | Prisma batch code lookup |
| HTTP status | Yes | Section 5 matrix |
| Type safety (R001/R008) | Yes | Zod narrowing and specific return DTO, no any/casts |
| No coerce (R009/F007) | Yes | Shared URL boundary helpers |
| Unit/integration tests | Yes | Snapshot/filter/pivot/permissions/serialization |
| Import pipeline | N/A | Reader only, existing upload retained |
| Export CSV | N/A | No export |

## 10. SOP Compliance — Frontend

| Rule (ID) | Applies? | Design |
| --- | --- | --- |
| Type safety (F001) | Yes | Shared DTOs and narrowing, no any/unchecked casts |
| Specific returns (F006) | Yes | Explicit ResponseOutletViewDTO |
| Mutation naming (F002) | Existing upload only | useActionOutletUpload retains invalidation; view read hooks |
| Component <=400 lines (F003 advisory) | Yes | Grid/filter sections split |
| Mutation generics (F004) | Existing upload only | Preserve explicit upload DTO/error/input generics |
| No local wire mirrors (F005) | Yes | Direct shared imports |
| No coerce (F007) | Yes | Shared validateSearch/boundary helpers |
| No cross-feature service (FS1) | Yes | Own transport; cross-feature query key export only |
| Layer direction (FL1-FL3) | Yes | service → queries → hooks → components |
| Leaf naming (FN1) | Yes | view.* under outlet/view |
