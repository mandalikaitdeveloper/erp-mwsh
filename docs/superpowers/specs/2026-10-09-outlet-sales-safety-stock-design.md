# Outlet Sales Safety Stock — Halaman Read-only (Tahap 1)

Tanggal: 2026-10-09. Branch: `feature/outlet-legacy-parity`. Base/PR target: `main`.
Status: desain disetujui user dalam brainstorming 2026-10-08/09; spec tertulis menunggu
review user. Belum ada implementasi.

## 1. Tujuan dan keputusan user

Menyediakan halaman `/outlet/sales/safety-stock` yang menghitung Safety Stock Outlet
per FG dari Sales JSON bulanan yang sudah diunggah, tanpa write ke database, tanpa
tabel baru, dan tanpa snapshot. Ini Tahap 1. Tahap 2 (menampilkan hasilnya di
Forecast FG) ada di spec terpisah dan **tidak** dikerjakan di sini.

Keputusan user:

- Rumus mengikuti legacy ERP: simpangan baku sampel penjualan mingguan × Z,
  dibulatkan ke atas per pasangan outlet × FG, lalu dijumlahkan per FG.
- Penjualan tanggal 29–31 **tidak dibuang** (legacy membuangnya). Minggu dibentuk
  agar seluruh data terpakai, tanpa hitung ganda (lihat §4).
- Target layanan dipilih user dari 9 level, disimpan di `localStorage`. Backend tidak
  menerima Z bebas.
- Scope produk dapat diatur user dan disimpan di `localStorage`. Default: status
  ACTIVE dan FAVOURITE; kategori semua; FG `is_others` disertakan. NEW_LAUNCHING,
  DISCONTINUE dan PENDING tidak masuk default, tetapi dapat dicentang.
- Safety Stock **tidak** dipengaruhi BARDAT. Hanya Sales yang dibaca.
- Permission memakai `outlet:sales:read` yang sudah ada. Tidak ada permission baru.
- Rute UI `/outlet/sales/safety-stock`; API `/api/app/outlet/sales/safety-stock`.
- Bagian "SS Forecast + SS Outlet" (penjumlahan di Forecast) adalah Tahap 2; apakah
  total itu hanya tampilan atau masuk Need Produce belum diputuskan.

Di luar scope: integrasi Forecast, Need Produce, input Z bebas, BARDAT, BARDAT Cycle,
Stock Resilience, export, tabel atau migration baru, deployment, perubahan upload.

## 2. Evidence legacy (HEAD `894a786`, diverifikasi via clone read-only)

Repo: `mikaeladityan/mandalika-api-v2` dan `mikaeladityan/mandalika-app-v2`. Checkout
lokal `/Users/mikaeladityan/Documents/DEVELOPMENT/mandalika` tertinggal dari remote
(HEAD lokal `6477b0a`), sehingga klaim awal "legacy tidak punya Safety Stock Outlet"
salah. Modul ada di `src/module/application/forecast/safety-stock/`
(`calculation.ts`, `schema.ts`, `services.ts`) dengan spec legacy
`docs/superpowers/specs/2026-09-18-forecast-safety-stock-design.md`.

Yang dibawa: rumus (sampel SD, `CEIL(SD × Z)`, buffer minggu), tabel 9 target layanan
dan Z, dua tab (Detail Outlet, Ringkasan Produk), ringkasan `Σ CEIL(SD_outlet × Z)`,
pasangan tanpa record Sales tidak ditampilkan, status ACTIVE mendahului Discontinue.

Yang sengaja berbeda dari legacy:

| Legacy | Spec ini | Alasan |
| --- | --- | --- |
| 4 minggu tetap, tanggal 1–28; 29–31 dibuang | Minggu Senin–Minggu milik bulan tempat hari Kamisnya jatuh (4 atau 5 minggu) | Semua data terpakai |
| Sumber tabel `OutletIssuance` | File JSON Sales bulanan | Arsitektur project ini |
| Filter tipe produk hard-coded | Filter status/kategori/Others yang dapat diatur | Model FG project ini tidak punya tipe produk |
| FG wajib punya baris Forecast bulan itu | Basis FG yang punya Sales di JSON | Tahap 1 tidak bergantung Forecast |
| Menu di Forecast | Menu di bawah Outlet → Sales | Permintaan user |

Perbedaan hasil dibanding legacy untuk bulan yang sama itu disengaja dan harus tampak
di dokumentasi API/CHANGELOG. Tidak ada klaim parity angka.

## 3. Source of truth dan reader

Sumber: `<OUTLET_JSON_STORAGE_DIR>/sales/YYYY-MM.json` (kind `SALES`). BARDAT tidak
dibaca. Tidak ada mutation, lock, Redis session, atau cache backend; response memakai
`Cache-Control: no-store` seperti view.

Reader snapshot per file dipakai ulang dari view: satu file handle, SHA-256 dan rows
dari bytes yang sama, `parseSnapshot` memvalidasi shape, duplicate, dan periode
setiap row. `ACTIVE_JSON_MAX_BYTES` dan `parseSnapshot` dipindah dari
`view/view.shared.ts` ke helper bisnis bersama di `outlet/` (nama berakhiran
`.shared.ts`, bukan `.service.ts`); `readBoundedFile` tetap di
`lib/atomic-json-file.ts`. Helper bersama menambah fungsi baru
`readPeriodSnapshot(kind, year, month)` yang mengembalikan `OutletSnapshot | null`
(hanya ENOENT menjadi `null`). `view.service.ts` memakai helper yang sama; perilaku
view tidak berubah dan test view harus tetap hijau. Tidak ada impor service antar
feature (S1).

File corrupt, periode salah, atau quantity nonfinite menghasilkan 5xx sanitized, sama
seperti view; tidak ada pembacaan diam-diam yang dilewati. Periode di luar
2000–2100 (mis. Desember 1999) diperlakukan sebagai file tidak ada tanpa memanggil
path resolver.

Nama dan atribut master diambil batch (1000 kode per query) dari `finishGood`
(`code`, `name`, `status`, `category_id`, `is_others`, `deleted_at`) dan `outlet`
(`code`, `name`, `deleted_at`) memakai kode bisnis yang sudah punya unique index.
Tidak ada query per row.

- FG yang tidak ada di master atau soft-deleted dikeluarkan dari hasil karena tidak
  punya status untuk difilter; jumlahnya dilaporkan di `excluded_unknown_products`.
- Outlet yang tidak ada atau soft-deleted dikeluarkan (outlet tutup tidak boleh
  menggelembungkan buffer); jumlahnya dilaporkan di `excluded_unknown_outlets`.
  Keduanya keputusan desain yang terlihat saat review, bukan perilaku legacy.

## 4. Pembentukan minggu dan rumus

Semua tanggal diperlakukan sebagai tanggal kalender UTC (`YYYY-MM-DD`), tanpa
pergeseran zona waktu.

**Minggu milik bulan.** Satu minggu = Senin–Minggu. Minggu dimiliki bulan tempat hari
**Kamis**-nya jatuh. Maka minggu bulan M adalah satu per Kamis di bulan M, sehingga
bulan berisi 4 atau 5 minggu. Setiap hari kalender masuk tepat satu minggu dan setiap
minggu milik tepat satu bulan: tidak ada data hilang dan tidak ada hitung ganda
antar bulan berurutan.

Contoh (1 Okt 2026 = Kamis): Oktober punya 5 minggu — 28 Sep–4 Okt, 5–11, 12–18,
19–25, 26 Okt–1 Nov. November punya 4 minggu — 2–8, 9–15, 16–22, 23–29. 30 Nov–6 Des
milik Desember.

**File yang dibaca.** File bulan terpilih selalu; file bulan sebelumnya hanya jika
Senin minggu pertama jatuh di bulan sebelumnya; file bulan berikutnya hanya jika
Minggu minggu terakhir jatuh di bulan berikutnya. Row di luar rentang
Senin-pertama..Minggu-terakhir tidak dihitung (file bulan terpilih memuat tanggal
yang bisa jatuh di minggu bulan tetangga; ini memang keluar dari perhitungan bulan ini).

**Per pasangan outlet × FG**, `w` = total quantity per minggu (minggu tanpa row = 0),
`n = w.length` (4 atau 5):

```ts
const total_sales = sum(w);
const weekly_average = total_sales / n;
const standard_deviation = Math.sqrt(sum(w.map((v) => (v - weekly_average) ** 2)) / (n - 1));
const safety_stock = Math.ceil(standard_deviation * z_value);
const buffer_weeks = weekly_average > 0 ? safety_stock / weekly_average : null;
```

SD sampel (`n − 1`). Tidak ada pembulatan rata-rata, SD, atau Z sebelum CEIL. Nilai
nol tetap nol. Quantity row sudah finite dan ≥ 0 oleh validasi upload; penjumlahan
yang menjadi nonfinite dianggap integrity failure (5xx), bukan nilai.

**Z.** Tabel tetap 80, 85, 90, 95, 97.5, 98, 99, 99.5, 99.9 → 0.8416212335729143,
1.0364333894937898, 1.2815515655446004, 1.6448536269514722, 1.959963984540054,
2.0537489106318225, 2.3263478740408408, 2.5758293035489004, 3.090232306167813.
Default query 80. Backend menentukan Z dari tabel; request tidak membawa Z.

**Ringkasan per FG.** `safety_stock = Σ CEIL(SD_outlet × Z)` (CEIL per outlet, bukan
CEIL jumlah dan bukan SD gabungan); `total_sales = Σ total_sales_outlet`;
`sales_to_stock_ratio = total_sales / safety_stock` hanya jika keduanya > 0;
`buffer_percentage = safety_stock / total_sales × 100` hanya jika total_sales > 0;
selain itu `null`. Ringkasan selalu menghitung seluruh outlet; filter `outlet_code`
tidak berlaku di tab ini.

**Pasangan yang tampil.** Hanya pasangan yang punya minimal satu row Sales dalam
rentang minggu (seperti legacy). Row quantity 0 tetap membuat pasangan tampil.
Pasangan dengan total 0 menghasilkan SS 0 dan buffer `null`.

**Penanda kualitas** (tidak mengubah angka):

- `incomplete` pada minggu: file tetangga yang dibutuhkan tidak ada, atau akhir
  minggu (Minggu) setelah hari ini menurut kalender Asia/Jakarta (minggu belum selesai).
- `insufficient_history` pada pasangan: jumlah minggu dengan quantity > 0 kurang dari
  `MIN_ACTIVE_WEEKS = 3`. Ambang ini keputusan teknis awal yang perlu dikonfirmasi
  saat review spec; konstan tunggal, mudah diubah.
- Catatan halaman: ini simulasi variasi Sales mingguan; belum memasukkan lead time
  atau stok aktual; bukan jaminan tingkat layanan. Disalin dari catatan legacy.

**Rekonsiliasi.** Response memuat `reconciliation`: `calendar_month_sales` (jumlah
row Sales file bulan terpilih yang lolos filter scope/outlet), `counted_week_sales`
(jumlah seluruh minggu milik bulan itu yang lolos filter yang sama), dan `delta`.
`delta ≠ 0` wajar pada minggu batas dan ditampilkan sebagai penjelasan, bukan error.

## 5. Filter scope dan urutan

Query (kontrak di `@erp/shared`, validasi Indonesia, tanpa `z.coerce`):

| Field | Aturan |
| --- | --- |
| `month`, `year` | wajib; 1–12 dan 2000–2100 via `zQueryNumber` |
| `service_level` | salah satu dari 9 level; default 80 |
| `status` | daftar dari enum `FGStatus` shared; default `ACTIVE,FAVOURITE`; tidak boleh kosong |
| `category_id` | daftar integer positif opsional; kosong = semua |
| `include_others` | boolean via `zQueryBool`; default `true` |
| `outlet_code` | opsional, trimmed, maks 50; hanya tab Detail |
| `product_code` | opsional, trimmed, maks 100 |
| `search` | opsional, trimmed, maks 100; case-insensitive pada kode/nama outlet dan FG |
| `page`, `take` | default 1 dan 50; maks `take` 100 |
| `sortBy`, `order` | whitelist `z.enum`; default `product_code` asc |

Daftar (`status`, `category_id`) dikirim sebagai string dipisah koma dan di-parse oleh
schema bersama; format final dikunci di plan memakai helper boundary shared yang ada.
Filter tidak ditambah diam-diam; scope default yang dikirim FE ditulis eksplisit di URL.

Urutan detail: kelompok status (ACTIVE/FAVOURITE, lalu NEW_LAUNCHING, lalu
DISCONTINUE/PENDING) **sebelum** pagination; di dalam kelompok `sortBy` yang dipilih
(default kode FG asc), lalu kode outlet asc, lalu kode FG sebagai tie-break stabil.
Urutan Forecast legacy tidak disalin (ketergantungan lintas domain).

Urutan proses: baca snapshot → enrich master → saring scope → hitung minggu →
hitung SS per pasangan → (ringkasan: agregasi) → sort → paginate → bentuk response.
Total dan rekonsiliasi dihitung sebelum pagination.

## 6. API dan kontrak shared

Base `/api/app/outlet`:

| Method | Path | Permission | Output |
| --- | --- | --- | --- |
| GET | `/sales/safety-stock` | `outlet:sales:read` | Detail Outlet, 200 |
| GET | `/sales/safety-stock/summary` | `outlet:sales:read` | Ringkasan Produk, 200 |

Didaftarkan sebelum `/sales` view dan sebelum `/:slug`. Auth/requireActive mengikuti
router application; `requirePerm` eksplisit pada setiap route. GET tidak `logActivity`.

Shared: `packages/shared/src/outlet/safety-stock/safety-stock.schema.ts`. BE re-export
di `apps/api/src/modules/application/outlet/safety-stock/safety-stock.schema.ts`; FE
import langsung. Schema: `QueryOutletSafetyStockSchema`, `ResponseOutletSafetyStockSchema`
(detail), `ResponseOutletSafetyStockSummarySchema`, beserta DTO. Request/Param N/A
(GET query-only; tidak ada body atau resource id).

Response detail: `month`, `year`, `service_level`, `z_value`, `weeks`
(`[{ start, end, incomplete }]`, 4 atau 5), `revisions` (`[{ period, revision|null }]`
untuk file yang dipakai), `has_data`, `data` baris (outlet_code/name, product_code/name/
status, `weeks` nilai, total_sales, weekly_average, standard_deviation, safety_stock,
buffer_weeks, insufficient_history), `total`, `page`, `take`, `reconciliation`,
`excluded_unknown_products`, `excluded_unknown_outlets`, `query`. Response summary
serupa dengan baris per FG (§4) dan `outlet_count`. Response divalidasi lewat schema
shared sebelum dikirim; invariants (4 atau 5 minggu, panjang `weeks` baris = jumlah
minggu, `has_data` konsisten dengan revisions) dikunci di schema.

| Status | Trigger |
| --- | --- |
| 200 | Snapshot valid, periode belum diunggah (`has_data: false`, data kosong), atau filter tanpa hasil |
| 401 | Tidak authenticated |
| 403 | Tanpa `outlet:sales:read` |
| 422 | Query malformed (bulan/tahun/level/status/daftar tidak valid) |
| 5xx | Storage/config/read/parse integrity failure; sanitized global error |

Tidak mengekspos path storage, raw file, atau stack.

## 7. Frontend

Route UI `apps/web/src/app/(application)/outlet/sales/safety-stock.tsx` (tipis:
`beforeLoad` guard permission, `validateSearch` dari schema shared, `loaderDeps`,
loader `ensureQueryData` dari factory yang sama dengan hook). Feature logic di
`apps/web/src/features/outlet/safety-stock/`: `safety-stock.service.ts`,
`safety-stock.queries.ts`, `use.safety-stock.ts`, `safety-stock.preferences.ts`,
`components/`. Transport `apiFetch` SSR-safe; error `ApiClientError`. Tidak ada
mutation, jadi tidak ada `useMutation`.

UI: dua tab (Detail Outlet, Ringkasan Produk); filter bulan/tahun, outlet, FG,
search; panel "Scope & Target Layanan" (target layanan dengan nilai Z per opsi,
status, kategori, Others); tabel dengan kolom minggu bertingkat (tanggal mulai
minggu), badge status (New Launching, Discontinue, Pending), badge "histori kurang"
dan "minggu tidak lengkap", blok rekonsiliasi, catatan simulasi. Loading, empty
(belum ada upload / filter kosong), error dengan retry. Sidebar: leaf di bawah Sales,
union dengan permission baca. Baca `docs/DESIGN.md` dan ikuti `frontend-ui-design` serta
`styles.css` sebagai baseline; komponen shadcn/app yang sudah ada dipakai ulang.

**localStorage.** Satu key berversi (`outlet.sales-safety-stock.prefs.v1`) berisi
`service_level`, `status`, `category_id`, `include_others`. Dibaca setelah client
mount sebelum query pertama, divalidasi dengan schema; nilai invalid atau storage
tidak tersedia (try/catch) kembali ke default dan halaman tetap bekerja di memori.
Tidak menulis default sebelum user mengubah. Preferensi per browser, bukan
sumber kebenaran; server memvalidasi ulang semua nilai. URL memuat scope yang efektif
agar reload/back/forward konsisten; nilai URL menang atas storage.

Query key: akun (scope existing), tab, dan seluruh filter ternormalisasi. `staleTime 0`;
refetch saat mount dan setelah upload Sales (invalidasi mengikuti pola view).

## 8. Pengujian dan verifikasi

Backend TDD (RED → GREEN) mengikuti `docs/conventions/testing-policy.md`:

- Unit pure: penetapan minggu (bulan 4 vs 5 Kamis, Okt/Nov 2026, batas Des–Jan lintas
  tahun, Februari kabisat/non-kabisat, Kamis di tanggal 1 dan 7), file tetangga yang
  dibutuhkan atau tidak, SD sampel n=4 dan n=5, CEIL, pembagi nol, ringkasan CEIL per
  outlet, ratio/buffer `null`, urutan status sebelum pagination.
- Service: fixture JSON di storage test + DB test; file bulan tetangga hilang →
  `incomplete`; ENOENT bulan terpilih → `has_data: false`; file corrupt → error;
  FG/outlet tidak ada di master dikeluarkan dan dihitung; filter status/kategori/Others;
  rekonsiliasi; total tidak berubah antar-halaman.
- Route: 200, 401, 403, 422 (level, status kosong, bulan), dan urutan route
  tidak tertimpa `/:slug`. Test view yang ada tetap hijau setelah helper dipindah.
- Shared: schema query/response beserta invariants.
- Frontend (logic): preferences (valid, invalid, storage throw), normalisasi query,
  service, dan query factory. Presentasi diverifikasi lewat browser, termasuk
  loading/error/empty/responsif/fokus/kontras.

Quality gates: typecheck, check, test, build (shared, API, web). Dokumentasi:
API docs endpoint baru, CHANGELOG, Postman/UIT jika pola outlet-data-view
memilikinya, dan TODO.

## 9. Risiko dan hal terbuka

- Hasil berbeda dari legacy untuk bulan yang sama (aturan minggu); harus dinyatakan,
  bukan disebut parity.
- Ambang `MIN_ACTIVE_WEEKS = 3` dan pengecualian outlet/FG yang tidak ada di master
  adalah keputusan saya yang belum disetujui eksplisit user.
- Tahap 2 akan memanggil perhitungan ini dari modul Forecast. Aturan S1 melarang
  impor service antar feature, sehingga fungsi pure perhitungan dan reader harus
  diposisikan agar bisa dibagi (mis. helper bersama) saat Tahap 2. Spec Tahap 2
  memutuskan; Tahap 1 menjaga perhitungan sebagai fungsi pure terpisah dari I/O.
- Tahap 2 harus memutuskan apakah penjumlahan SS Forecast + SS Outlet hanya tampilan
  atau masuk Need Produce (risiko hitung ganda: variasi Sales sudah memengaruhi MAE).
- Repo GitHub legacy berubah terus; verifikasi di sini mengacu HEAD `894a786`.

## 10. SOP Compliance — Backend

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | Kontrak di `packages/shared/src/outlet/safety-stock/safety-stock.schema.ts`; BE file hanya `export *` |
| Schema 4-pair + Iron Law (R005) | yes, dengan pengecualian read-only | Query dan Response dengan DTO; Request/Param N/A karena GET query-only (preseden: view spec 2026-10-08); tidak ada `RequestCreate*`/`RequestUpdate*` |
| Mutation handler logActivity (R002) | N/A | Hanya GET; tidak ada mutation |
| ≥2 mutations → $transaction (R003) | N/A | Tidak ada write DB |
| Single mutation try/catch (R007) | N/A | Tidak ada write DB |
| ApiResponse not c.json (R004) | yes | Controller memakai `sendSuccess` bernama dengan 200 |
| Route default export (R006) | yes | `safety-stock.route.ts` `export default` factory/Hono instance seperti `view.route.ts` |
| DB-isolation — only service touches prisma (D1) | yes | Hanya `safety-stock.service.ts` mengimpor prisma; utils/shared pure atau filesystem |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | Suffix `.schema/.service/.controller/.route/.utils/.shared`; reader dipindah ke `.shared.ts` bersama agar tidak ada impor service antar feature; `lib` tidak mengimpor modules |
| Index design (backend-database) | N/A | Tanpa kolom baru; lookup memakai unique index `code` yang sudah ada |
| Raw SQL safety (backend-service §B) | N/A | Hanya Prisma `findMany`; tanpa raw SQL |
| HTTP status codes (backend-controller-routes) | yes | 200/401/403/422/5xx sanitized sesuai §6 |
| Type safety — no any, Record<string, any>, bare Function (R001) | yes | Tipe dari schema shared; row JSON lewat `OutletUploadRowSchema`; service explicit return DTO; tanpa `any`/double cast |
| No z.coerce.* — strict contract + shared validated boundary helpers (R009/F007) | yes | `zQueryNumber`/`zQueryBool` dari boundary shared; daftar di-parse eksplisit |
| Testing — unit + integration (backend-testing) | yes | §8; unit pure + service fixture + route `app.request` |
| Import pipeline (backend-import-pipeline) | N/A | Tidak ada import; upload tidak diubah |
| Export CSV (backend-export-csv) | N/A | Tidak ada export |

## 11. SOP Compliance — Frontend

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | yes | DTO dari `@erp/shared`; storage dibaca lewat schema, bukan cast |
| Return type `unknown` — use specific DTO (F006) | yes | Service/hook mengembalikan DTO response spesifik |
| Mutation-hook naming (F002) | N/A | Tidak ada `useMutation` |
| Component ≤400 lines (F003, advisory) | yes (advisory) | Halaman dipecah: filter/scope panel, tabel detail, tabel ringkasan, rekonsiliasi |
| useMutation explicit generic (F004) | N/A | Tidak ada mutation |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | yes | Query/Response diimpor langsung; schema preferensi lokal hanya jika berupa `.extend`/UI-only dalam `safety-stock.preferences.ts` tanpa menyalin kontrak wire |
| No z.coerce.* — strict contract, FE converts at form boundary (F007, BLOCKING) | yes | Tanpa coerce; URL memakai helper boundary shared |
| No cross-feature .service.ts import (FS1) | yes | Tidak mengimpor service feature lain; query/hook upload hanya untuk invalidasi (diizinkan) |
| Layer direction (FL1-FL3) | yes | schema → service → queries → hooks → components |
| Leaf-prefix naming (FN1) | yes | Folder `features/outlet/safety-stock/` dengan file `safety-stock.*`/`use.safety-stock.ts`; tidak mengulang `outlet.` sebagai prefix gabungan |
