# Recipes — Import CSV, Export CSV, Print PDF, dan Dua Tabel

Tanggal: 2026-09-30
Branch: `feature/recipes-import-export`
Base: `main`, `1126ad5`
Status: spec disetujui; revisi satu checkpoint minimal diotorisasi pengguna saat penyusunan plan.
Execution mode dan executor: belum dipilih; tidak ada implementasi dalam tahap ini.

## Tujuan dan keputusan pengguna

Pengguna dapat membedakan FG yang sudah memiliki resep dari FG yang belum
memiliki resep, melihat bahan tanpa membuka editor, mengimpor resep dalam dua
mode, dan mengekspor atau mencetak data lengkap.

Keputusan yang disetujui:

1. Dua tabel pada satu halaman: **Recipes** di atas dan **FG Belum Ada Recipes**
   di bawah. Masing-masing memiliki pencarian dan pagination sendiri.
2. Baris Recipes dapat dibuka/tutup (collapse) untuk menampilkan detail RM.
3. Import CSV memiliki mode **Ganti resep yang ada** dan **Tambahkan bahan ke
   resep yang ada**, mengikuti tampilan import modul lain.
4. Satu baris bermasalah membuat seluruh kelompok FG tersebut dilewati;
   kelompok FG lain yang valid tetap diproses.
5. Pencocokan hanya berdasarkan Kode FG dan Barcode RM, tanpa fallback nama.
6. RM berulang, quantity, urutan baris, dan `use_size_calc` dipertahankan.
7. Mode ganti memakai deskripsi CSV; mode tambah mempertahankan deskripsi
   lama. Resep baru memakai deskripsi CSV pada kedua mode.
8. Print tersedia untuk satu resep, daftar Recipes, dan daftar FG tanpa resep.
9. Kedua tabel memiliki Export CSV dan Print PDF masing-masing; daftar mencakup
   seluruh hasil pencarian/filter, melampaui halaman pagination.
10. Print memakai tampilan cetak browser dan pilihan Cetak / Simpan PDF.
11. RM tanpa barcode tetap diekspor; saat import seluruh kelompok FG terkait
    dilewati dengan petunjuk untuk melengkapi master RM.
12. Permission read untuk list/detail/export/print; write untuk import/mutasi.
13. FG Others tetap tercakup. Penyimpanan resep atomik dan retry otomatis
    tidak boleh menggandakan bahan pada mode tambah.

## Konteks terverifikasi

- UI: `apps/web/src/features/forecast/recipe/components/index.tsx` dan
  `components/table/columns.tsx` mencampur FG dengan/tanpa resep; bahan hanya
  ditampilkan sebagai jumlah pada tabel.
- Shared: `packages/shared/src/forecast/recipe/recipe.schema.ts` sudah memuat
  detail bahan: slug, nama, barcode nullable, satuan, quantity, size-calc.
- API: `apps/api/src/modules/application/forecast/recipe/recipe.service.ts`
  memuat seluruh item dalam list, diurutkan `id ASC`. List menyaring
  `fg.deleted_at IS NULL`, tanpa menyaring status atau `is_others`.
- Upsert mengunci FG `FOR UPDATE`, RM `FOR SHARE`, dan mengganti seluruh item
  dalam transaksi. RM eligible: `deleted_at IS NULL`, `is_others = false`;
  tidak menambahkan syarat status baru.
- Prisma: `FGRecipe.fg_id` primary key; `FGRecipeItem` memiliki index
  `[fg_id, rm_id]` non-unik dan `[rm_id]`. Barcode RM nullable dan unik.
- Permission yang ada: `forecast:recipe:read`, `forecast:recipe:write`.
- Referensi UI import: Inventory FG dan Supplier menggunakan halaman empat
  tahap, dropzone, pratinjau, pemilihan mode, progres, dan ringkasan hasil.
- Referensi print: `apps/web/src/lib/utils/print-report.ts` dan
  `apps/web/src/features/inventory/fg/components/fg-print.ts`.
- Spec sebelumnya: `2026-09-30-recipe-multi-rm-lines-design.md` menetapkan
  RM berulang dan melarang inferensi size-calc dari quantity.

## Halaman dan interaksi

Recipes dan FG Belum Ada Recipes adalah dua Card/DataTable terpisah dengan
judul dan jumlah hasil. Definisi Recipes: FG non-deleted dengan minimal satu
baris item; daftar lainnya: FG non-deleted tanpa item, termasuk header resep
kosong bila ditemukan. Definisi yang sama digunakan list/export/print.
Label tidak menyebut semua FG sebagai status ACTIVE: cakupan saat ini hanya
mensyaratkan non-deleted dan mencakup FG Others.

Setiap tabel memiliki ID berbeda, search kode/nama FG, sort, page, take, dan
loading/error/empty state sendiri. State URL memakai namespace terpisah untuk
kedua tabel; perubahan pencarian mengembalikan page tabel itu ke 1. Query key
memuat scope dan seluruh parameter; loader dan hook memakai queryOptions yang
sama. Bila data menyusut setelah mutasi, page yang sudah tidak valid
dikembalikan ke halaman yang tersedia tanpa memengaruhi tabel lain.

Recipes: expand/collapse, Kode FG, Nama FG, Satuan FG, jumlah **Baris Bahan**,
terakhir diperbarui, dan aksi Kelola Resep/Hapus/Cetak Resep sesuai permission.
Jumlah adalah jumlah baris, bukan jumlah RM unik. Detail memuat deskripsi,
nomor baris, Barcode RM, Nama RM, Satuan RM, Quantity, dan
**Gunakan perhitungan ukuran** (Ya/Tidak). Tidak menggabungkan RM berulang.
Detail memakai items dari list; tidak membutuhkan fetch terpisah per baris.
Tombol collapse mendukung keyboard dan `aria-expanded`.

Tabel FG tanpa resep: Kode FG, Nama FG, Satuan, dan **Buat Resep** (write).
Pengguna read-only tetap dapat membaca resep melalui collapse. Penyimpanan,
penghapusan, dan import menyegarkan kedua daftar serta detail dan cache
Forecast RM yang saat ini bergantung pada Recipes. Partial import yang gagal
setelah sebagian transaksi commit juga menyegarkan cache saat status terminal.

Import berada pada halaman tersendiri di bawah `/forecast/recipe/import`.
Gunakan tata letak dan komponen yang sesuai pola existing, tanpa menyalin
label berbahasa Inggris yang kurang jelas atau seluruh logika modul lain.
Route existing Recipes dipertahankan; susunan file route menyesuaikan
konvensi TanStack Router agar parent tidak merender list pada halaman import.

## Kontrak CSV

CSV Recipes memakai satu baris per item dengan urutan kolom:

| Header | Peran | Aturan |
| --- | --- | --- |
| `FG CODE` | Input wajib | String trim; cocok tepat dengan kode FG |
| `FG NAME` | Display-only | Tidak dipakai untuk lookup/update master |
| `FG UNIT` | Display-only | Tidak dipakai untuk update satuan |
| `DESCRIPTION` | Input | Trim, maksimal 500 karakter; kosong berarti null |
| `RM BARCODE` | Input wajib | String trim; leading zero dipertahankan |
| `RM NAME` | Display-only | Tidak dipakai untuk lookup/update master |
| `RM UNIT` | Display-only | Tidak dipakai untuk update satuan |
| `QUANTITY` | Input wajib | Minimal 0.000001, kurang dari 1e12, maksimal 6 desimal |
| `USE SIZE CALC` | Input wajib | Token eksplisit `TRUE` atau `FALSE` |

Header input wajib hadir; display-only boleh tidak disertakan saat import.
Export selalu menyertakan semuanya. Header case/space-exact disimpan sebagai
konstanta tunggal di shared import schema dan di-re-export BE import schema;
export memakai konstanta yang sama. Parser tidak memperlakukan angka barcode
sebagai number; UI petunjuk menyarankan mempertahankan kolom kode/barcode
sebagai teks saat mengedit melalui spreadsheet.

Baris dengan Kode FG yang sama dikelompokkan walau tidak bersebelahan; urutan
bahan mengikuti kemunculan dalam file. Semua `DESCRIPTION` pada satu FG wajib
sama setelah normalisasi; perbedaan membuat kelompok invalid, agar tidak ada
pilihan deskripsi arbitrer. Rule ini tetap berlaku pada kedua mode.
Boolean tidak diinferensikan dari quantity, jenis RM, atau nama. Tidak ada
deduplikasi bahan, termasuk baris identik.

CSV FG tanpa resep merupakan laporan terpisah: `FG CODE`, `FG NAME`, `FG UNIT`.
Ia bukan template import resep dan tidak memiliki baris bahan kosong buatan.
UI memberi keterangan fungsi laporan ini.

Export Recipes memakai quantity mentah tanpa suffix satuan dan deskripsi
diulang pada tiap bahan. Semua format CSV: RFC 4180, escaping quotes/newlines,
UTF-8 BOM, CRLF, `text/csv; charset=utf-8`, attachment filename.
Input teks tak terpercaya harus aman dari eksekusi formula spreadsheet.
Tetapkan marker literal `'ERP-TEXT:`: export menambahkan marker pada sel teks
yang diawali `=`, `+`, `-`, `@`, tab, CR, LF (termasuk setelah whitespace),
atau sudah diawali marker itu. Parser import menghapus tepat satu marker
sebelum validasi/lookup. Nilai asli yang menyerupai marker diberi marker lagi
agar decoding tetap reversible. Marker bukan bagian identitas database;
round-trip nilai teks dan leading zero wajib diuji. Numeric quantity tidak
diberi marker. Verifikasi Excel wajib membuktikan formula tidak dieksekusi.

Barcode kosong diekspor sebagai sel kosong. File tersebut tetap laporan yang
lengkap tetapi kelompoknya gagal validasi re-import. Pesan:
**Barcode bahan baku belum tersedia. Lengkapi barcode pada master RM sebelum
mengimpor resep ini.** Tidak menambahkan identitas alternatif atau menghilangkan
bahan. Round-trip valid dijamin untuk resep yang seluruh RM-nya memiliki
barcode dan masih eligible saat import; kasus barcode kosong diuji tersendiri.

## Import: alur, validasi, dan hasil

Tahap: **Unggah file → Pratinjau → Proses → Hasil**. Dropzone dan Pilih File,
format CSV, batas 10 MiB dan 50.000 baris bahan, diikuti ringkasan jumlah FG,
baris bahan, kelompok valid/dilewati, nomor baris sumber, dan alasan validasi.
File kosong, header wajib hilang/duplikat, CSV rusak ditolak sebelum cache.
Kode FG kosong atau melebihi batas pengelompokan 255 karakter adalah
kesalahan baris yang tidak dapat dikelompokkan; baris tersebut dilewati dan
dilaporkan, kelompok valid lainnya tetap diproses.

Pada pratinjau pengguna wajib memilih mode secara eksplisit; tidak ada default
yang diam-diam mengganti data. Tombol **Mulai Import** aktif hanya setelah
mode dipilih dan ada minimal satu kelompok valid.

| Mode | Penjelasan UI | Penyimpanan |
| --- | --- | --- |
| `replace` | Ganti resep yang ada — mengganti seluruh bahan pada resep FG yang tercantum dalam file. Resep FG lain tetap tersimpan. | Hapus item lama dan simpan seluruh item file; deskripsi mengikuti CSV |
| `append` | Tambahkan bahan ke resep yang ada — mempertahankan bahan sebelumnya dan menambahkan baris dari file. RM yang sama boleh muncul berulang. | Pertahankan item/urutan lama; tambah item file di akhir; pertahankan deskripsi lama |

Jika belum ada resep, kedua mode membuatnya dengan deskripsi CSV. Header
tanpa item diperlakukan sebagai belum ada resep, sesuai definisi dua tabel.
Upload baru merupakan operasi baru: pada append, mengunggah ulang file
menambahkan bahan lagi. UI menjelaskan perbedaan ini dari retry otomatis.

Preview memvalidasi seluruh input dan lookup master secara batch, tanpa
create/restore FG/RM. FG non-deleted termasuk Others diterima; RM non-deleted
non-Others diterima. Identitas case-sensitive setelah trim; tidak fallback
nama, fuzzy matching, atau pencocokan kode yang berubah sejak preview.
Satu error pada item, lookup, description, atau quantity membuat seluruh
kelompok FG invalid. Baris baik dari kelompok invalid tidak boleh disimpan.

API parse/validate lalu menyimpan preview dalam Redis cache milik actor.
Execute mengambil lock `SET NX` dengan token kepemilikan, memverifikasi
owner/cache, menetapkan mode immutable untuk `import_id`, dan enqueue BullMQ.
Job ID = import ID; permintaan ulang dengan mode berbeda ditolak 409. Lock
enqueue dibebaskan pada error dan lifecycle-nya tidak menjadi satu-satunya
jaminan idempotency. Worker terpisah didaftarkan di `src/worker.ts`.
Konfigurasi: concurrency 1, lockDuration 60.000 ms; attempts 3, exponential
backoff 5.000 ms; completed retained 3.600 detik/max 100, failed retained.
Cache preview 300 detik; ketika diterima execute diperpanjang 3.600 detik,
worker memperbarui TTL selama pemrosesan. Hilangnya cache tidak boleh
menyebabkan bahan yang sudah commit diterapkan ulang.

Worker batch lookup dan mengunci FG dalam urutan ID konsisten, lalu RM
`FOR SHARE` dalam urutan ID. Revalidasi eligibility serta identitas FG/RM
di bawah lock sebelum menulis. Perubahan master yang membuat kelompok
tidak valid menghasilkan skip dengan alasan; tidak menulis sebagian resep.
Edit manual dan import menggunakan lock parent FG yang sama. Import bekerja
terhadap keadaan terbaru di bawah lock, bukan snapshot resep lama.

Proses dalam chunk berisi kelompok FG utuh, target maksimal 500 baris bahan
per transaksi; satu resep yang lebih besar ditangani sebagai chunk sendiri,
tidak dipecah lintas commit. Timeout eksplisit: maxWait 10.000 ms,
timeout 120.000 ms. Header dibuat/diubah secara bulk; item insert berurutan
menggunakan SQL parameterized/set-based. Jangan loop Prisma upsert per bahan.
Ordering `id ASC` harus diuji untuk batch insert, bukan diasumsikan dari
urutan result SQL. Seluruh bahan satu resep dan checkpoint disimpan atomik.

Kesalahan validasi terdeteksi menjadi hasil skip; kesalahan infrastruktur
membatalkan transaksi chunk dan memicu retry. Progress berasal dari kelompok
yang sudah memiliki hasil durable; UI tidak mengklaim sukses bila masih
ada job gagal. Status failed menampilkan alasan dan jumlah yang telah commit,
tanpa menyarankan upload ulang sebagai retry yang aman.

Hasil menyertakan total FG/baris, resep dibuat, resep diganti, resep ditambah,
FG dilewati, baris diterapkan/dilewati, serta daftar alasan per FG/nomor baris.
Selesai dengan kelompok skip diberi pesan yang akurat, bukan “seluruh data
berhasil”. Preview dan status wajib owner-scoped termasuk hasil terminal.

## Database: retry yang aman

Tambahkan hanya model internal `FGRecipeImportCheckpoint`: `import_id` UUID,
`fg_code` hasil normalisasi kode dalam file, `outcome` (`created`, `replaced`,
`appended`, `skipped`), `row_count`, `reasons` JSON, dan `created_at`.
Composite primary key `[import_id, fg_code]` menyediakan index lookup import
serta jaminan satu hasil per kelompok. Tidak ada relation ke FG/resep:
menghapus resep/FG tidak boleh menghilangkan penanda proses yang sudah commit.

Checkpoint melindungi retry, bukan menyimpan lifecycle/riwayat import. Owner,
mode, hash dan ringkasan input immutable berada pada payload BullMQ; preview
serta pemilihan request berada di Redis. Status/progress/failure dan hasil
terminal mengikuti BullMQ seperti modul lain. Tidak ada tabel lifecycle job
atau endpoint riwayat import. Status job yang telah dihapus: 404, tanpa
fallback database. Checkpoint bukan endpoint publik/sumber otorisasi.

Checkpoint dan perubahan header/item berada dalam transaksi yang sama.
Gunakan transaction-scoped advisory lock berdasarkan import ID sebelum
memeriksa checkpoint dan mengunci FG/RM dalam urutan yang konsisten. Retry
melewati kelompok yang selesai, lalu menghitung ulang ringkasan dari
checkpoint serta metadata job. Ini menangani crash sesudah commit/sebelum
progress atau acknowledgment. Skip juga dicatat agar hasil retry konsisten.
Baris tanpa FG code dihitung dari metadata preview/job, bukan FG buatan.

Jika cache hilang, kelompok yang belum selesai tidak dapat dilanjutkan dan
job gagal dengan jumlah yang telah commit; kelompok selesai tidak diterapkan
ulang. Jika seluruh kelompok telah memiliki checkpoint, worker menyelesaikan
hasil memakai metadata job tanpa cache. Jika queue job sudah dihapus, ID yang
memiliki checkpoint tidak boleh dipakai enqueue ulang. Upload baru adalah
operasi baru, sesuai penjelasan mode tambah.

Checkpoint tidak dihapus otomatis dalam scope ini; retention queue/cache
terpisah. Migration additive tanpa backfill/perubahan resep existing;
Prisma validate/generate dan test migration selesai sebelum contract handoff.
Rollback aplikasi tidak memerlukan drop tabel. Jangan menghapus checkpoint
selama job lama masih bisa retry; retention terjadwal merupakan scope terpisah.

## Kontrak API dan boundary

Seluruh path relatif terhadap existing `/forecast/recipe`, dengan prefix app
API yang sudah ada. Rute statis/subroute didaftarkan sebelum `/:fg_slug`.

| Method/path | Permission | Kontrak/sukses |
| --- | --- | --- |
| GET `/` | read | Tambah query `recipe_state=all\|with_recipe\|without_recipe`; default all untuk compatibility; response paginated existing |
| GET `/:fg_slug` | read | Detail existing |
| PUT/DELETE `/:fg_slug` | write | Mutasi existing |
| POST `/import/preview` | write | Multipart CSV → import ID + counts, 201 |
| GET `/import/preview/:id` | write | Preview owner-scoped, 200 |
| POST `/import/execute` | write | JSON `{import_id, mode}` → ID accepted, 202 |
| GET `/import/status/:id` | write | State/progress/counts/result owner-scoped, 200 |
| GET `/export/csv` | read | `recipe_state=with_recipe\|without_recipe`, search/sort → CSV, 200 |
| GET `/export/print` | read | Scope/search/sort → array shared report rows, 200 |

Print satu resep menggunakan detail existing; daftar memakai report endpoint
agar tidak terbatas pagination. Report memakai shared item DTO, tidak membuat
mirror FE atau pagination wrapper tersendiri. List/export/print memanfaatkan
filter bersama yang sama, termasuk deterministic FG ID tie-break.

Import wire Request/Response/Param, row schema, mode tokens, header constants,
counts/errors/status schemas berada di
`packages/shared/src/forecast/recipe/import/import.schema.ts`; BE re-export
di `forecast/recipe/import/import.schema.ts`. Query recipe_state dan response
report berada di shared recipe schema. Enums/tokens canonical di shared;
internal worker payload dan sanitizer boleh berada di BE. Semua response
JSON memakai sendSuccess dan existing error envelope; CSV memakai raw
Response attachment sebagai pengecualian yang memang diperlukan.

Errors: 401 tanpa auth; 403 permission; 404 preview/status bukan milik actor
atau sudah tidak ditemukan; 400 execute tanpa cache/kelompok valid, file
malformed, export di atas cap; 409 lock/mode/hash conflict; 413 upload/file
row limit. Kesalahan baris ditampilkan pada preview, bukan 500. Identitas
owner dicek melalui metadata job sebelum mengungkap keberadaan job atau hasil; checkpoint tidak menyediakan akses publik.

## Export dan Print PDF

Export mengabaikan page/take. Count sebelum materialisasi: Recipes maksimal
50.000 baris bahan, daftar FG tanpa resep maksimal 50.000 FG. Count tidak
menghitung jumlah FG sebagai pengganti jumlah item. Snapshot konsisten untuk
count/read export agar concurrent append tidak melewati batas tanpa terdeteksi.
Di atas cap: 400 dengan instruksi mempersempit pencarian. Print daftar memakai
cap yang sama agar tidak memuat laporan tanpa batas. Empty result memberi
pesan tidak ada data; CSV dapat berupa header-only, Print dinonaktifkan bila
hasil kosong.

Print satu resep memuat kode/nama/satuan FG, deskripsi dan seluruh bahan.
Print daftar memakai satu baris per item dengan identitas FG/deskripsi
diulang, menjaga pengelompokan FG dan urutan bahan. Kolom ukuran ditampilkan
dengan label bahasa Indonesia dan Ya/Tidak, CSV tetap TRUE/FALSE.
FG tanpa resep memakai tiga kolom identitas. Semua print memakai helper
kanonikal, netral grayscale, A4 landscape, borders, repeating header, tanggal
cetak, dan tiga kolom tanda tangan. Collapse tidak memengaruhi isi print.
Konten selalu escaped. Browser popup dibuka dari aksi pengguna; kegagalan
fetch atau popup blocked menampilkan pesan dan tidak menghasilkan print
kosong. Tidak membuat engine PDF/download PDF server.

## Struktur implementasi dan dokumentasi berikutnya

BE mempertahankan recipe.{schema,service,controller,route}.ts, menambahkan
import/{import.schema,import.service,import.controller,import.route}.ts,
queue/{recipe-import.queue,recipe-import.worker}.ts,
bulk/bulk.upsert.ts. Worker hanya mengorkestrasi; akses database pada service
dan helper bulk di lapisan service. Queue config dan worker registry tetap
global. Payload cache/job/returnvalue divalidasi sebelum digunakan.

FE mempertahankan feature path forecast/recipe; pisahkan komponen dua tabel,
detail collapse, action export/print, dan empat tahap import. Service SSR-safe
apiFetch, queryOptions factory, serta hook READ/WRITE/ACTION/TableState/
QueryWrapper dipisah menurut tanggung jawab. UI full-width mobile-first,
shadcn, Poppins, semantic tokens dari styles.css, file komponen <400 baris.
Gunakan baseline operasional ini; jangan mengklaim DESIGN.md pending telah
diterapkan atau otomatis digate.

Saat implementation plan disusun, sertakan update scope README dan
frontend-integration di `apps/api/docs/application/forecast/recipe/`, Postman
collection existing (upsert scope saja), dan UIT
`docs/testing/forecast-recipe-fe-uit.md`. Dokumentasi implemented hanya
mengutip kontrak/kode yang sudah terverifikasi; spec ini menyatakan target.
Database → tested shared-contract commit → consumer tracks adalah dependency
wajib. Mode dan executor tetap PENDING sampai plan disetujui pengguna.

## Security, pengujian, dan acceptance

Tidak menambah permission baru. BE requirePerm eksplisit di semua subroute;
import route FE write-guard; Recipes read-guard; Can untuk write controls dan
sidebar permission existing dipertahankan. Cache/status hanya pemilik import.
CSV parsing terbatasi bytes/rows, raw SQL parameterized, isi cetak escaped,
tidak ada penyimpanan token baru, secret VITE, atau request Google Sheets baru.
Audit setiap POST setelah service success; activity enqueue menjelaskan
bahwa job diterima, bukan bahwa seluruh resep sudah tersimpan. updated_by
berasal dari actor server.

Acceptance dan test cases:

1. List scoped membentuk dua himpunan tanpa overlap; header kosong masuk tanpa
   resep, FG Others tercakup, FG deleted tidak muncul. Search/sort/page kedua
   tabel independen dan cache keys tidak bertabrakan.
2. Collapse menampilkan semua item dalam urutan, barcode kosong, description,
   quantity enam desimal, unit, flag; jumlah menyatakan baris, bukan RM unik.
3. Replace memengaruhi hanya FG upload; append mempertahankan bahan lama dan
   menambah bahan di akhir; FG baru/empty header memakai description CSV.
4. Tiga baris RM yang sama dengan flags berbeda/identik tersimpan utuh dalam
   urutan; tidak ada dedupe, inferensi flag, atau agregasi quantity.
5. Baris invalid, missing/unknown barcode, FG/RM deleted, RM Others, conflicting
   description menyebabkan skip seluruh FG; FG valid tetap commit.
6. Preview kemudian master berubah: execute revalidates di bawah locks; tidak
   silent remap identity. Import bersamaan edit/delete tidak meninggalkan
   header/item sebagian. Transaction rollback juga membatalkan checkpoint.
7. Retry sesudah commit/sebelum acknowledgment, dua execute bersamaan, mode
   berbeda, Redis lock expired, cache hilang, dan worker crash tidak menggandakan
   append. Counters dihitung dari checkpoint dan metadata job; hasil terminal disimpan BullMQ.
8. 201/202/200 dan 400/404/409/413 diuji; 401/403 menggunakan non-system fixture.
   Actor lain tidak bisa preview/execute/status, termasuk saat preview Redis kedaluwarsa tetapi job masih tersedia. Job yang dihapus menghasilkan 404.
9. Export → parse → shared row safeParse → replace mempertahankan nilai, urutan,
   duplicate RM, description, quotes/newlines, unicode, leading-zero barcode,
   dan flag. Missing barcode diuji sebagai known invalid group, bukan round-trip
   sukses palsu. Formula-like text reversible dan aman ketika dibuka Excel.
10. Export/print menampilkan seluruh hasil filter melampaui pagination; cap
    menghitung bahan/FG sesuai scope, termasuk race count/read. CSV BOM/CRLF,
    content type/disposition/header exact diperiksa.
11. Print satu/daftar/FG tanpa resep memuat seluruh konten dan tidak mencetak
    app shell; repeating header, page breaks, signature, escaping dan popup
    blocked diverifikasi. Collapse tertutup tetap menghasilkan semua bahan.
12. Import terminal success/partial/failure menyegarkan list/detail/cache
    Forecast RM; jumlah dua tabel berubah sesudah create/delete sesuai hasil.

Backend/shared/FE logic wajib RED→GREEN→REFACTOR; Prisma tidak dimock. Import
service memakai exception sempit Redis/BullMQ mock sesuai pipeline skill;
integration boundary/worker durability menggunakan real test dependencies.
FE presentation memakai browser/visual verification, existing UI tests tetap
dijalankan. Browser matrix disiapkan sebelum membuka browser: actor read/write,
fixtures tepat, upload kedua mode, mixed valid/invalid, collapse, independent
tables, empty/loading/error, responsive, keyboard/focus, print multi-page,
permission, dan cleanup. Bukti browser yang tidak tersedia dilaporkan jujur.

Verification saat implementation: shared tests; API recipe/import/export/
worker/route tests dan BOM regression; migration tests terpisah; FE service/
query/hooks/print helpers plus test:logic/test:ui; package check/gate dan
palette architecture test; fresh security/code reviews BE/FE, whole-branch
review, check:security, check:workflow, diff --check. Buka CSV di Excel macOS
untuk BOM/accents/barcode/formula protection sebelum merge. Optional K6 dan
TestSprite tidak diminta dan tidak menggantikan checks wajib.

## Batas scope

Tidak ada perubahan formula Forecast RM, eligibility status FG/RM existing,
penghapusan RM Others, versioning resep, drag reorder, master auto-create,
bulk delete resep melalui CSV kosong, XLSX, PDF server, filter lintas modul,
organisasi/tenant baru, atau Google Sheets sync baru. Refactor terbatas pada
file yang diperlukan untuk fitur ini.

## Backend SOP Compliance

| Rule (ID) | Applies? | Design |
| --- | --- | --- |
| Shared schema + BE re-export (R005/CS1) | Yes | Query/report/import contracts canonical di @erp/shared |
| Four pairs/Iron Law (R005) | Yes | Recipe CRUD pairs retained; import Request/Response/Param mengikuti exception submodule; tanpa named derived variants |
| Mutation logActivity (R002) | Yes | Preview/execute POST log sesudah service success, metadata actor server |
| Multi-write transaction (R003) | Yes | Header/item/checkpoint atomik dalam chunk kelompok utuh |
| Single mutation errors (R007) | Yes | Map P2002/P2025 bila ada single-write path; multi-write checkpoint dalam transaksi |
| sendSuccess (R004) | Yes | Semua JSON; CSV raw Response attachment adalah pengecualian output file |
| Route default export (R006) | Yes | Hono route default, RequestUser generic |
| Prisma isolation (D1) | Yes | Service/bulk service helper akses DB, worker orchestrates |
| Layers/naming/cycles (L1-L3,N1/N2,B1,C1/C2,S1) | Yes | Existing tree + import submodule, tanpa repository/cross-feature service imports |
| Index design | Yes | Checkpoint composite primary key import_id/fg_code untuk lookup dan uniqueness; existing recipe/material indexes reused |
| SQL safety | Yes | Prisma.sql/join, typed rows, enum sort whitelist, no interpolated identifiers |
| HTTP status | Yes | Endpoint/error table specifies 201/202/200/400/404/409/413 plus auth |
| Type safety (R001/R008) | Yes | Concrete DTOs, TransactionClient, Zod cache/job parsing, no any/double assertion |
| No coerce (R009/F007) | Yes | Explicit CSV boundary sanitizers, strict quantities/booleans, validated URL helpers |
| Service/route tests | Yes | Group rules/concurrency/checkpoints, HTTP/RBAC/owner/integration cases |
| Import pipeline | Yes | Redis lock, BullMQ separate registered worker, chunk transaction explicit timeout, durable retry checkpoints |
| Export CSV | Yes | SSOT headers, BOM/CRLF/text-csv, count-before-render cap, round-trip and Excel verification |

## Frontend SOP Compliance

| Rule (ID) | Applies? | Design |
| --- | --- | --- |
| Type safety (F001) | Yes | Shared DTOs, narrowed external input, no any/unchecked assertions |
| Specific return type (F006) | Yes | Explicit service return types/report arrays/shared DTOs |
| Mutation names (F002) | Yes | useForm/useAction prefix for mutation hooks |
| Component size (F003 advisory) | Yes | Two table components, detail and separate wizard sections; scoped extraction |
| Mutation generics (F004) | Yes | ResponseDTO, ApiClientError, RequestDTO explicit |
| No mirrors (F005) | Yes | Direct shared imports, no local re-export/schema copy |
| No coerce (F007) | Yes | Producer conversion/shared boundary helpers; explicit mode tokens |
| Cross-feature services (FS1) | Yes | Own feature services; reuse shared UI/print utilities |
| Layer direction (FL1-FL3) | Yes | Shared schema→service→queries→hooks→components; loader consumes factory |
| Leaf naming (FN1) | Yes | recipe/import leaf-prefix files; route remains thin |

## Spec self-review

Scope, approved decisions, compatibility, CSV header roles, barcode absence,
group atomicity, description, retry durability, ownership, count caps, print
boundary, test scope, and SOP rows checked. Target contracts are distinguished
from existing behavior. No implementation has started. The written spec is
the next user review gate; an implementation plan is authored only after that
approval.
