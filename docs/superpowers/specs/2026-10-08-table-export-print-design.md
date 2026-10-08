# Sidebar PPIC/Inventory dan export/print seluruh hasil atau selection

> Scope terbaru: hanya sidebar dan 12 dataset yang sebelumnya mempunyai export/print: master FG/RM, Supplier/Fragrance, Issuance FG/RM normal/rekap, Forecast FG/Others/RM, Recipe. Registry tambahan di bawah superseded; migration indeks dibatalkan.

Tanggal: 2026-10-08. Status: desain dan spec tertulis disetujui user.
Workspace: checkout sekarang, `feature/outlet-json-upload`, sesuai instruksi user
untuk tidak pindah branch. Context commit: `57740ab3`. PR Outlet #71 masih OPEN
saat pemeriksaan; penulisan spec ini tidak otomatis mengubah isi PR di remote.

## Tujuan dan keputusan user

1. Label sidebar `Modules` menjadi `PPIC`; Inventory mempunyai grup label sendiri.
2. Semua halaman daftar/laporan mempunyai Export CSV dan Print PDF global.
3. Toolbar selected mempunyai Export CSV dan Print PDF untuk baris terpilih saja.
4. Global mengambil seluruh hasil filter/sorting, terlepas dari selection, page,
   dan take. Contoh: 200 hasil dengan take=25 menghasilkan 200 baris.
5. Selection bertahan lintas pagination; perubahan filter mereset selection.
   User memilih perilaku ini secara eksplisit. Sorting tidak mereset selection.
6. Pengaturan kolom export/print yang sudah tersedia dipertahankan.

Pendekatan yang disetujui: BE mengumpulkan data dengan query atau identifier
selection; FE memakai kontrol dan state selection yang seragam. Alternatif
loop pagination dari FE tidak dipilih karena banyak request dan inkonsistensi
antar-page. Tidak ada perubahan lifecycle, inventory ledger, atau perhitungan
Forecast/PO dalam pekerjaan ini.

## Evidence kondisi sekarang

- `apps/web/src/components/layout/sidebar.config.ts`: Inventory dan Forecast
  berada dalam grup `Modules`; sidebar filtering sudah mengikuti permission.
- `apps/web/src/components/ui/table/data.tsx`: manual pagination/sorting dan
  selection tersedia, tetapi selected row model hanya berisi data yang sedang
  dimuat. Export selected tidak boleh bersumber hanya dari row model ini.
- FG/RM dan Supplier sudah memiliki export CSV serta JSON print seluruh query.
- Forecast Others print memakai `forecasts` halaman aktif. Forecast RM memasukkan
  selected slugs ke opsi laporan pada toolbar global.
- Endpoint Issuance mempunyai jalur export tersendiri; semua jalur perlu diperiksa
  untuk cap, sorting, selection, dan hasil lengkap, bukan diasumsikan setara.
- Halaman kurs berupa kartu; candidates purchase lama merupakan redirect ke Draft.
  Inventaris tidak boleh dihitung hanya berdasarkan pemakaian `DataTable`.

Evidence ini merupakan hasil inspeksi source, bukan bukti perubahan sudah berjalan.

## Sidebar

- `PPIC` mempertahankan seluruh item Forecast FG/Forecast Others/Resep dan Forecast
  RM beserta subgroup yang sekarang tersedia.
- Node Inventory beserta master FG/RM, stok, summary dan Issuance dipindah utuh
  ke grup berlabel `Inventory`, tepat sebelum PPIC. Jangan duplikasi link.
- Label lain, URL, permission, active matching dan urutan internal node tetap
  mengikuti konfigurasi sekarang. Grup kosong tetap tersembunyi untuk role terbatas.
- Tidak ada permission baru hanya untuk relabel/sidebar regrouping.

## Matriks coverage halaman

Seluruh baris berikut wajib diperiksa dan diselesaikan dalam plan. Coverage
adalah kemampuan daftar/laporan, bukan hanya halaman yang sudah punya tombol.

| Area | Halaman/data yang tercakup | Identitas selection |
| --- | --- | --- |
| Inventory master | FG, RM | Slug record |
| Inventory stock | FG/RM stock dan summary | ID row atau composite key server sesuai grouping/warehouse/period |
| Inventory Issuance | FG/RM list dan rekap, Channel | ID record atau aggregate key sesuai grain laporan |
| PPIC Forecast | FG, Others, RM beserta ALL/FFO/FP Import/FP Local | Slug produk/material dalam query periode aktif |
| PPIC Recipe | Daftar BOM dan halaman material detail yang menampilkan daftar | Identitas recipe/material row sesuai grain |
| PPIC settings | Daftar group dan history yang mempunyai row data | ID group/history; konfigurasi form bukan laporan |
| Supplier | General, Fragrance | Slug supplier |
| Outlet | Daftar master Outlet | Slug outlet |
| Warehouse | Daftar gudang dan daftar stok pada detail gudang | Slug gudang atau identitas stok |
| Purchasing Draft | Fragrance, Import, Local; daftar kandidat dalam halaman Draft | Identitas kandidat/draft; selection terpisah per dataset/tab |
| Purchasing PO | Daftar PO per kategori, approvals, deleted-draft audit | Slug PO atau ID audit; category/capability tetap diperiksa |
| Purchasing report | Discrepancy | Identitas row laporan sesuai grouping |
| Master | Unit | ID/slug unit kanonis |
| Administrasi | User, division, position di settings | ID/slug kanonis; projection yang sudah diizinkan |
| Activity log | Daftar activity log | ID log |
| Personal | Daftar alamat milik actor pada halaman alamat | ID alamat; ownership actor wajib |

Halaman kartu kurs, dashboard, form profil/alamat pribadi, dokumentasi, builder/editor,
login, upload/import dan preview invalid bukan halaman daftar/laporan utama.
Redirect legacy tidak dibuat menjadi halaman baru. Tabel baris dalam form edit
PO tidak diberi bulk report; print dokumen PO individual tetap mengikuti template
dan izin yang sudah ada. Halaman tanpa dataset tidak diberi tombol tanpa aksi.

## Selection dan query

- Simpan set identifier stabil per dataset, bukan indeks row atau salinan DTO.
  `getRowId` harus menggunakan identitas server yang stabil dan unik.
- Pilih semua pada header berarti semua row pada halaman aktif; tambahkan ke set
  yang sudah dipilih. Bukan otomatis memilih seluruh hasil pencarian.
- Counter toolbar menghitung identifier terpilih lintas halaman; Clear Selection
  mengosongkan seluruh set. Uncheck halaman aktif tidak membuang pilihan halaman lain.
- Reset selection ketika nilai filter efektif berubah: search yang sudah diterapkan,
  trash/status, kategori, supplier, warehouse, range bulan/tahun, group, horizon,
  tab/dataset atau field lain yang mengubah membership/grain. Reset juga ketika
  berpindah scope/route atau actor/session berubah.
- Jangan reset karena page, take, sortBy/sortOrder atau pengaturan kolom berubah.
  Perubahan default/normalisasi query tanpa perubahan nilai efektif bukan filter baru.
- Snapshot query, column settings dan selected IDs pada saat klik; perubahan UI
  selama request tidak mengubah request berjalan. Cegah double submit.
- Global selalu membuang selection termasuk parameter legacy selected slugs.
  Selected menggunakan semua ID dalam set dan filter aktif, tanpa page/take.
- BE mengurutkan kedua mode sesuai sorting tabel, bukan urutan klik/ID dari FE.
  Tambahkan tie-breaker identitas kanonis bila sort utama sama, juga pada list.
- Selection kosong menonaktifkan selected tools. Jika ID sudah hilang, tidak
  diizinkan, atau tidak cocok query saat aksi dijalankan: gagalkan selected report
  dengan pesan umum 409 dan minta refresh/reset; jangan sukses dengan subset diam-diam
  atau membocorkan record di luar izin. Unknown ID tidak menjadi lookup bebas.

## Kontrak BE–FE

Semua kontrak baru menjadi source di `@erp/shared`; BE re-export, FE import langsung.
Tidak ada Prisma schema/migration yang direncanakan. Verifikasi model/index yang
ada dilakukan sebelum shared handoff; kebutuhan migration yang ditemukan harus
dilaporkan sebelum implementasi terkait, bukan ditambahkan diam-diam.

- Pertahankan endpoint GET export/print yang sudah ada untuk kompatibilitas.
  Semantik globalnya tetap semua hasil filter tanpa pagination.
- Tambahkan report action per module/subscope yang memiliki daftar, memakai
  `POST <existing-scope>/report/csv` dan `POST <existing-scope>/report/print`.
  Gunakan body JSON agar set ID tidak terkena batas panjang URL. Print endpoint
  mengembalikan JSON typed untuk renderer FE; CSV endpoint mengembalikan attachment.
- Request schema kanonis per scope memuat `scope: ALL | SELECTED`, `query` typed
  sesuai filter/sort dataset, `selected_ids` dan pengaturan kolom yang berlaku.
  ALL tidak menerima ID; SELECTED wajib nonempty, unik dan maksimal 50.000 ID.
  Identifier divalidasi menurut tipe nyata module, bukan cast string ke UUID.
  Composite key aggregate divalidasi strukturnya dan tidak dipakai sebagai raw SQL.
- `page`/`take` tidak membatasi report; query shared tidak memakai default pagination
  sebagai batas export. Validasi field filter/sort tetap dipertahankan.
- Semua report memakai predicate/filter, domain grouping, projection dan sorting
  yang sama dengan list. Module service memiliki akses DB; helper lib hanya
  serialisasi, collection atau rendering yang business-agnostic.
- Hindari cross-module service imports dan giant endpoint dengan dynamic model
  names. Adapter typed per scope dapat memakai helper umum untuk operasi generik.
- Response print memiliki metadata judul, kolom berurutan dan rows typed yang
  cukup untuk template module; tidak mengembalikan full Prisma record. Total/grand
  total dihitung dari scope report, bukan halaman aktif.
- Predicate read/category/actor/capability yang sudah ada berlaku di kedua aksi.
  Setiap endpoint memakai requirePerm eksplisit dan boundary validate. POST report
  mencatat activity metadata melalui helper existing sesuai R002; jangan log raw
  body, isi report, credential atau seluruh daftar ID.

## CSV dan PDF

- CSV synchronous: 200, `text/csv; charset=utf-8`, filename attachment server yang
  aman, UTF-8 BOM, CRLF dan escaping RFC 4180 melalui helper existing yang sesuai.
- CSV pada modul importable memakai header kanonis case/space-exact dan semua field
  wajib import, enum token asli, numeric SIZE/quantity mentah. Header constants
  import/export tetap satu source. Selected membatasi row, bukan mengubah kontrak ini.
- Pertahankan pilihan kolom/mode CSV existing. Kolom import wajib tidak boleh
  dihilangkan dalam mode yang diklaim re-importable. Report display dengan subset
  kolom, aggregate, computed values atau grand total didokumentasikan display-only;
  jangan mengklaim file itu dapat di-import. Jangan menambah mode picker baru pada
  modul tanpa kebutuhan; default CSV master tetap re-importable.
- Print PDF berarti print-preview browser dengan opsi Save as PDF, mengikuti
  renderer existing. Tidak menambah layanan server PDF atau XLSX.
- Pertahankan column picker dan pilihan kolom/urutan yang sudah ada. Renderer
  dengan layout kolom tabel memakai urutan visible columns yang sebenarnya;
  checkbox/action column tidak dicetak. Kolom yang tidak berizin tetap dikeluarkan.
- Print membuka popup dalam handler klik sebelum async fetch, menutup popup ketika
  gagal/empty, menghapus opener, dan menampilkan error popup blocked. Escape
  semua isi report sebelum HTML; tidak memakai raw user-authored HTML.
- Header berulang/page breaks untuk daftar panjang; grand total/identitas pembuat
  dipertahankan pada template laporan yang sudah memakainya. Kosong tampilkan
  feedback, tidak mencetak tabel kosong yang seolah lengkap.

## Batas, keamanan dan error

- `EXPORT_MAX_ROWS = 50_000` untuk CSV/print, termasuk expanded rows pada report
  multi-periode. Count/sizing scope final sebelum materialisasi/render; jangan
  potong diam-diam di 50.000 atau mengikuti max take list.
- Di atas batas: 400 dengan instruksi mempersempit filter; tidak ada file parsial.
  Batasi JSON body report maksimal 16 MiB sebelum parse dan jumlah ID; chunk lookup ID bila perlu untuk
  batas parameter database. Jangan N+1 fetch per selected ID.
- 401/403 mengikuti auth existing; invalid schema 422; stale selection 409;
  body terlalu besar 413; dependency error memakai handler existing.
- User/administrasi/PO/activity reports hanya memuat field publik yang boleh dibaca
  actor. Password/hash/token/secret/payload audit internal bukan kolom export.
- Tidak ada perubahan token storage, refresh flow, tenant scope, permission bypass,
  queue worker atau mutation domain. Jangan persist selection di localStorage.

## Acceptance dan verifikasi

1. Global dari page 2 dengan take=25, 200 hasil, dan 5 selected IDs: export/print
   berisi tepat 200 row sesuai filter/sort, bukan 25 atau 5.
2. Pilih 3 row halaman 1 dan 2 row halaman 2: counter dan kedua selected actions
   menghasilkan tepat 5 row. Uncheck/clear bekerja lintas halaman.
3. Filter berubah mereset selection; page/take/sorting/columns tidak mereset.
4. Filter, trash, category, period, group/horizon dan aggregate grain konsisten
   pada list, CSV dan print; ties mempunyai urutan stabil.
5. Deleted/ineligible selection menghasilkan 409, tanpa partial success; 401/403
   diuji untuk endpoint baru dan restricted role/sidebar.
6. Cap 50.000 termasuk row expansion diuji sebelum render; duplicate/empty IDs,
   invalid sort/columns dan oversized body ditolak.
7. Round-trip integration test pada setiap importable adapter: CSV parse lalu
   schema import canonical safeParse seluruh rows. Display reports diuji BOM,
   CRLF/escaping, columns, quantities dan report totals; tidak diuji sebagai import.
8. FE logic tests untuk set ID/filter fingerprint/query builder, API services,
   query hooks dan popup/download lifecycle; scoped backend service/route tests
   memakai test PostgreSQL/Redis terisolasi sesuai testing-policy.
9. Sidebar regression untuk label, URL/active state dan visibility role terbatas.
   Browser/visual check toolbar, responsive, keyboard, loading/empty/error dan
   print 200 rows/columns; CSV dibuka di Excel macOS sebelum merge sesuai skill.
10. Scope ledger mencatat setiap baris coverage, endpoint, stable ID, permission,
    importable/display-only, tests dan hasil. Tidak mengklaim semua halaman selesai
    dengan hanya memeriksa shared DataTable atau beberapa neighbor module.

Quality gates: shared/API/FE conventions, architecture, typecheck dan scoped
tests; root parity/workflow/security; existing UI suite/build sesuai impact;
manual BE/FE security/code review dan CI sebelum merge. Tidak menjalankan runner
aplikasi untuk commit spec-only. UIT dan module API docs/Postman diperbarui saat
implementasi endpoint konkret; tidak memalsukan response dari desain ini.

## SOP Compliance — Backend

| Rule | Applies | Satisfaction |
| --- | --- | --- |
| R005/CS1 shared source | Yes | Report/query/response contracts canonical in shared; BE re-export |
| R005 base pairs/Iron Law | Yes | Base report Request/Response and used Query/Param pairs; no Create/Update derivatives or dead pairs |
| R002 activity | Yes | POST report metadata log after service success, existing mutation audit preserved |
| R003 DB mutations transaction | N/A | Report reads; no new business mutations |
| R007 mutation errors | N/A | No new single Prisma mutations |
| R004 response | Yes | JSON print via sendSuccess; CSV explicit attachment response |
| R006 default route export | Yes | Existing Hono router default export retained |
| D1 DB isolation | Yes | Prisma access only service layer |
| L1–L3/N1/N2/B1/C1/C2/S1 | Yes | Per-scope layers and naming, generic lib, no service cross-imports/cycles |
| Index design | Yes | Inspect existing identifier/filter/sort indexes; no migration planned |
| Raw SQL safety | Conditional | Parameterized tagged templates, typed rows and whitelist if existing aggregate requires SQL |
| HTTP status | Yes | 200 reports; 400 cap, 401/403 auth, 409 stale, 413 body, 422 validation |
| R001/R008 typing | Yes | Typed scope adapters/DTOs, boundary narrowing, no any/unchecked casts |
| R009 strict schema | Yes | No coerce; shared URL boundary helpers and strict JSON |
| Backend testing | Yes | Scoped service and route integration; real isolated dependencies |
| Import pipeline | N/A | No import/queue change |
| Export CSV | Yes | BOM/CRLF, canonical headers, pre-render cap and per-importable round-trip |

## SOP Compliance — Frontend

| Rule | Applies | Satisfaction |
| --- | --- | --- |
| F001 type safety | Yes | Typed stable identity, adapters and callbacks; no any/forced casts |
| F006 returns | Yes | Concrete DTO/Blob/void; unknown narrowed at boundary only |
| F002 mutation hooks | Yes | useAction/useForm naming |
| F003 component size | Yes | Extract shared report controls/state; avoid expanding large page orchestrators |
| F004 mutation generics | Yes | Explicit response, ApiClientError, request DTO |
| F005 shared schemas | Yes | Direct shared imports; no local wire mirror |
| F007 strict boundary | Yes | No coerce; validated report request |
| FS1 | Yes | No cross-feature service imports; generic hooks/components reuse |
| FL1–FL3 | Yes | Service → query → hook → component consumers |
| FN1 | Yes | Leaf-prefix filenames in each scope |
| RBAC | Yes | Existing route guards, controls and sidebar permission; BE checks authoritative |
| Testing policy | Yes | Logic TDD; presentation browser/visual evidence and existing quality gates |

## Handoff

User approved conceptual design, cross-page selection dan spec tertulis dengan
"approve". Implementation mode and executor are not selected in
this spec; choose after plan approval. No production implementation in this phase.
