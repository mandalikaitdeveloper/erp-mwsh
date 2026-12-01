# ERP Integration API v1

API ini adalah API server-to-server untuk aplikasi internal (POS, Ecommerce).
Kontrak mesin ada di [`openapi.v1.json`](openapi.v1.json) (OpenAPI 3.1).

> Jangan edit `openapi.v1.json` secara manual. ERP membuat file ini dari
> `@erp/shared/integration/*`. Untuk membuat file baru, jalankan
> `cd apps/api && bun run integration:openapi`.

## Alur komunikasi

Hanya server backend Anda yang memanggil ERP.

```text
Frontend POS / Ecommerce  →  Backend Anda (menyimpan API key)  →  ERP Integration API
```

- Frontend memanggil API milik backend Anda sendiri.
- Backend Anda menyimpan katalog di database sendiri.
- Jangan simpan API key di aplikasi kasir, aplikasi mobile, atau browser.

## Autentikasi

1. Buka **Administrasi → Integrasi API** di ERP.
2. Buat client, lalu buat API key.
3. Salin API key segera. ERP menampilkan key hanya satu kali.
4. Simpan key di secret manager server backend Anda.
5. Kirim header ini pada setiap request: `Authorization: Bearer erp_<prefix>_<secret>`.

Base URL: `https://<host-erp>/api/integration/v1`.

## Ganti key tanpa downtime

Satu client dapat memiliki maksimal 2 key aktif.

1. Buat key baru.
2. Deploy key baru ke server Anda.
3. Revoke key lama di ERP.

Revoke berlaku pada request berikutnya. Bila cache ERP bermasalah, revoke berlaku paling lambat 60 detik kemudian.

## Error

Response error memakai format ini: `{ "success": false, "error", "message", "code", "requestId" }`.
Sertakan `requestId` saat Anda melapor masalah.

| HTTP | code | Artinya |
|---|---|---|
| 401 | `INTEGRATION_UNAUTHORIZED` | Key tidak ada, salah format, tidak dikenal, sudah di-revoke, atau sudah kedaluwarsa. |
| 403 | `INTEGRATION_CLIENT_SUSPENDED` | Admin menangguhkan client. |
| 403 | `INTEGRATION_FORBIDDEN_SCOPE` | Client tidak punya scope untuk endpoint ini. |
| 404 | `NOT_FOUND` | Code outlet tidak ada, atau ERP sudah menghapus outlet itu (endpoint stok outlet). Juga: `slug` gudang tidak ada, atau ERP sudah menghapus gudang itu (detail gudang). |
| 400 | `INVALID_INPUT` | Satu query param lebih dari 2000 karakter atau berisi null byte. Sanitizer global menolak request sebelum validasi schema. Response tidak berisi `details`. |
| 400 | `HTTP_EXCEPTION` | Body bukan JSON yang valid (endpoint dokumen stok). |
| 400 | `STOCK_QTY_OUT_OF_RANGE` | Saldo FG akan melewati batas angka ERP (sekitar ±2,1 miliar). ERP tidak mengubah stok. |
| 409 | `IDEMPOTENCY_CONFLICT` | `document_id` sudah dipakai untuk isi dokumen lain. ERP tidak mengubah stok. |
| 413 | `PAYLOAD_TOO_LARGE` | Body lebih dari 512 KB (endpoint dokumen stok). |
| 422 | `VALIDATION_ERROR` | Param, query, atau body tidak valid. Contoh: `fg_codes` atau `lines[].fg_code` tidak dikenal, outlet tidak dikenal, outlet belum diatur untuk client Anda, tanda `qty` salah untuk `kind`, `occurred_at` di luar batas waktu, atau `movement_id` sudah dipakai. Lihat `details`. |
| 429 | `RATE_LIMIT_EXCEEDED` | Client melewati batas request (default 600 per menit). IP tanpa key yang valid juga dapat melewati batas global. Tunggu `Retry-After` detik. |
| 429 | `RATE_LIMIT_BLOCKED` | ERP memblokir IP sementara karena IP terus melewati batas global. `Retry-After` berisi sisa waktu blokir (detik). |
| 503 | `INTEGRATION_BUSY` | Koneksi database ERP sedang penuh (endpoint stok outlet, dokumen stok, dan grup forecast). Tunggu `Retry-After` detik, lalu ulangi request. |

## Katalog

Endpoint (scope `integration:catalog:read`):

- `GET /catalog/finished-goods`: daftar finished goods. Endpoint ini sama dengan `GET products` di dokumen kebutuhan Ecommerce.
- `GET /catalog/finished-goods/page`: halaman finished goods dengan filter dan total. Lihat [Halaman finished goods dengan filter](#halaman-finished-goods-dengan-filter).
- `GET /catalog/finished-goods/filter-options`: opsi kategori dan ukuran untuk filter.
- `GET /catalog/outlets`: daftar outlet.

### Identitas record

- `slug` adalah ID yang stabil. Nilai `slug` tidak berubah bila nama berubah.
- `code` finished goods adalah kode SKU. ERP tidak mengubah `code` finished goods.
- `code` outlet adalah kunci outlet di dokumen stok. Selama outlet diatur untuk client integrasi, ERP mengunci `code` itu. Di luar itu admin ERP dapat mengubahnya.
- Untuk sync katalog, `slug` outlet tetap kunci upsert yang stabil.
- ERP tidak menyimpan harga jual finished goods. Aplikasi Anda memiliki harga jual.

### Filter

Kedua mode sync dapat memakai filter ini:

- `codes=FG-001,FG-002`: 1–100 code. Panjang total maksimal 1900 karakter.
  - Panjang 1901–2000 karakter mendapat 422 `VALIDATION_ERROR`.
  - Panjang lebih dari 2000 karakter mendapat 400 `INVALID_INPUT`.
  - Bila daftar terlalu panjang, bagi daftar menjadi beberapa request.
- `search=<teks>`: cari di code atau nama. Karakter `%` dan `_` berfungsi sebagai wildcard.

### Halaman dan cursor

Kedua mode mengirim `{ items, next_cursor, server_time }`.
Ulangi request dengan `&cursor=<next_cursor>` dari mode yang sama.
Berhenti bila `next_cursor` bernilai `null`.

### Full sync

- Request: `?take=500`, tanpa `updated_since`.
- ERP mengirim record aktif saja (belum dihapus), urut `slug`.
- Bila record berubah atau dihapus selama run, halaman berikutnya tidak bergeser.

### Incremental sync

- Request: `?updated_since=<ISO>&take=500`.
- ERP mengirim perubahan sejak waktu itu, urut `updated_at` lalu `slug`.
- URL-encode nilai `updated_since`. Tanda `+` yang tidak di-encode menjadi spasi, dan ERP menolak nilai itu dengan 422. Pakai `Z` atau `%2B07:00`.

### Protokol watermark (wajib)

1. Saat run dimulai (full atau incremental), simpan `server_time` dari **halaman pertama** sebagai calon watermark `W`.
2. Ambil semua halaman sampai `next_cursor` bernilai `null`. Upsert setiap record per `slug`.
3. Simpan `W` sebagai watermark hanya bila run selesai. Run kosong juga memajukan watermark ke `W`.
4. Bila run gagal di tengah, pertahankan watermark lama. Ulangi run dari awal.
5. Untuk run incremental berikutnya, pakai `updated_since = watermark − 5 menit`. Waktu 5 menit ini menangkap transaksi yang commit terlambat.
6. **Jangan** ambil watermark dari `max(updated_at)` hasil sync. Record yang ERP buat selama full sync yang panjang dapat terlewat.

Urutan setelah full sync: ambil semua halaman, lakukan rekonsiliasi, simpan watermark `W(full)`. Incremental berikutnya mulai dari `W(full) − 5 menit`.

### Record yang dihapus dan nonaktif

- Bila `deleted_at` terisi, record adalah tombstone. Hapus atau sembunyikan record itu di sisi Anda.
- Barang nonaktif memakai `status` (misalnya `DISCONTINUE`). ERP tetap mengirim barang itu.

### Full sync dan rekonsiliasi harian (wajib)

Lakukan full sync dan rekonsiliasi minimal satu kali setiap 24 jam.

- ERP dapat menghapus permanen record yang sudah ada di trash. Incremental sync **tidak** mengirim penghapusan permanen.
- Nonaktifkan atau hapus record lokal yang tidak ada di hasil full sync.
- Lakukan rekonsiliasi hanya bila semua halaman dalam satu run berhasil (`next_cursor` bernilai `null`, tanpa error).
- **Jangan** lakukan rekonsiliasi dari hasil yang memakai `codes` atau `search`.
- Bila run gagal di tengah, ulangi run dari awal. Jangan lakukan rekonsiliasi dengan hasil parsial.
- Full sync juga memperbarui data turunan. Perubahan nama kategori, nama unit, dan nilai `size` **tidak** mengubah `updated_at` finished goods. Incremental sync tidak mengirim perubahan ini.

### Halaman finished goods dengan filter

Dua endpoint ini melayani tampilan daftar produk. Keduanya tidak menggantikan sync di atas. Scope: `integration:catalog:read`.

- `GET /catalog/finished-goods/page`: satu halaman finished goods aktif dengan filter dan total.
- `GET /catalog/finished-goods/filter-options`: kategori dan ukuran dari master ERP untuk filter.

Query `page`:

| Query | Aturan |
| --- | --- |
| `page` | Bilangan bulat mulai dari 1. Default 1. Nilai `page × take` maksimal 10000. Nilai di atasnya mendapat 422 `VALIDATION_ERROR` pada `page`. |
| `take` | 1–500. Default 25. |
| `search` | Teks maksimal 100 karakter. Cari di code atau nama. Huruf besar dan kecil dianggap sama. `%` dan `_` berfungsi sebagai wildcard. |
| `category_slug` | `slug` dari `filter-options`. Slug yang tidak ada memberi hasil kosong. |
| `size` | Ukuran dalam angka dari `filter-options`. Bilangan bulat positif. |
| `status` | `PENDING`, `ACTIVE`, `FAVOURITE`, `DISCONTINUE`, atau `NEW_LAUNCHING`. Tanpa nilai ini ERP mengirim semua status. |
| `gender` | `WOMEN`, `MEN`, atau `UNISEX`. |

- Semua filter berlaku bersamaan (AND).
- Endpoint ini menolak `cursor`, `updated_since`, `codes`, `trash`, dan query param lain yang tidak dikenal dengan 422 `VALIDATION_ERROR`.
- Response `data` berisi `{ items, total, page, take }`.
- ERP hanya mengirim record aktif. Record yang dihapus tidak ada di `items` dan tidak masuk `total`. Tidak ada tombstone.
- Urutan: `updated_at` terbaru lebih dulu, lalu `slug`.
- Setiap item berisi `slug`, `code`, `name`, `size`, `unit`, `gender`, `is_others`, `status`, `category`, dan `deleted_at` (selalu `null`). Item tidak berisi deskripsi.
- ERP menghitung `total` dan membaca baris dalam satu snapshot. Halaman di luar data memberi `items` kosong dan `total` yang sama.
- Satu response maksimal 2 MiB dengan 500 item.

Response `filter-options`: `{ categories: [{ slug, name }], sizes: [number] }`.

- Data berasal dari master ERP, bukan dari pemakaian. Kategori atau ukuran tanpa produk tetap muncul.
- Kategori urut `name` lalu `slug`. Ukuran urut angka naik.
- Maksimal 500 kategori dan 500 ukuran. Satu response maksimal 1 MiB.
- Endpoint ini tidak punya query param.

Jangan pakai dua endpoint ini untuk sync katalog atau rekonsiliasi: halaman tidak memakai watermark dan tidak mengirim tombstone.

### Kompatibilitas

Abaikan field yang tidak dikenal. ERP dapat menambah field baru di `v1`. Perubahan breaking hanya terjadi di `v2`.

## Stok outlet

Endpoint (scope `integration:outlet-stock:read`):

- `GET /outlets/{code}/stock`: stok finished goods saat ini di satu outlet.

### Arti "stok saat ini"

- ERP mengubah stok saat admin melakukan import stok FG atau adjust stok manual.
- ERP juga mengubah stok saat client mengirim dokumen stok (lihat [Dokumen stok](#dokumen-stok)). Tanpa dokumen stok, penjualan di outlet tidak mengubah stok ERP.
- Stok saat ini adalah saldo bulan berjalan (zona Asia/Jakarta). Gudang melakukan stock opname setiap awal bulan.
- FG tanpa data di bulan berjalan memberi `qty` 0 dan `updated_at` null. ERP tidak membawa saldo bulan lalu (sejak 2026-11-13).
- Koreksi ke bulan lama tidak mengubah stok saat ini.
- Dokumen stok dengan tanggal lama juga mengubah stok bulan-bulan sesudahnya.
- Baca `last_updated_at` untuk menilai umur data stok outlet.

### Request

1. Ambil `code` outlet terbaru dari katalog outlet.
2. URL-encode `code` di path. Contoh: `OUT#1` menjadi `OUT%231`.
3. Untuk cek finished goods tertentu, kirim `fg_codes=FG-001,FG-002` (1–100 code unik, total maksimal 1900 karakter).
4. Untuk mengambil semua stok outlet, jangan kirim `fg_codes`. Ulangi request dengan `cursor=next_cursor` sampai `next_cursor` bernilai null.

Jangan kirim `take` atau `cursor` bersama `fg_codes`. ERP menolak kombinasi ini dengan 422.

### Response

- Tanpa `fg_codes`: ERP mengirim finished goods dengan `qty` selain 0 (termasuk negatif), urut `fg_slug`.
- Dengan `fg_codes`: ERP mengirim semua finished goods yang diminta dalam satu response, urut `fg_slug`.
- `qty` hanya menghitung stok layak jual (kondisi GOOD). Stok reject tidak dihitung.
- `qty` 0 atau kurang berarti stok tidak tersedia. `qty` negatif berasal dari dokumen stok.
- `updated_at` null berarti ERP tidak punya data stok finished goods itu di outlet itu.
- Response tidak berisi periode atau bulan stok.

### Bila ERP mengirim 404

Admin ERP dapat mengubah `code` outlet. Bila Anda menerima 404, lakukan langkah ini:

1. Cari outlet di katalog outlet dengan `slug` yang Anda simpan.
2. Simpan `code` baru dari katalog.
3. Ulangi request stok dengan `code` baru.

## Dokumen stok

Endpoint (scope `integration:stock:write`):

- `POST /stock-documents`: terapkan satu dokumen stok FG di satu outlet.

Header wajib: `Authorization`, `Content-Type: application/json`, dan `Idempotency-Key` dengan nilai sama dengan `document_id`.
Field body dan batasnya ada di `openapi.v1.json` (schema `IntegrationStockDocument`).

### Aturan

- `kind`: `sale`, `refund`, `transfer_out`, `transfer_in`, `transfer_cancel`, `receipt`, `adjust`, `count`, `opening`, atau `write_off`.
- `location.type` hanya `outlet`. `location.code` berisi `code` outlet ERP, harus ada di katalog outlet dan tidak terhapus.
- Admin ERP harus mengatur outlet itu pada client Anda (dialog **Ubah Client**, field **Outlet stok**). Satu outlet hanya milik satu client. Outlet lain, outlet tak dikenal, atau outlet terhapus → 422 pada `location.code` dengan satu pesan yang sama.
- `lines[].qty` adalah perubahan bertanda. Nilai negatif mengurangi stok. Nilai 0 tidak mengubah stok.
- Tanda `qty` harus cocok dengan `kind`. Nilai 0 selalu boleh. Tanda salah → 422 pada `lines.<n>.qty`.
  - `qty ≤ 0`: `sale`, `transfer_out`, `write_off`.
  - `qty ≥ 0`: `refund`, `transfer_in`, `transfer_cancel`, `receipt`.
  - Bebas: `adjust`, `count`, `opening`.
- `lines[].fg_code` harus code FG yang dikenal. FG yang terhapus tetap diterima.
- `lines[].movement_id` dengan `qty` selain 0 unik per client di semua dokumen. Pakai ulang → 422. Baris dengan `qty` 0 tidak memesan `movement_id`. Huruf besar dan kecil dianggap sama.
- ERP menerapkan satu dokumen dalam satu transaksi: semua baris berhasil, atau tidak ada yang berubah.
- Saldo GOOD boleh negatif. Stok reject tidak berubah.
- ERP menentukan bulan stok dari `occurred_at` (zona Asia/Jakarta). Dokumen dengan tanggal lama juga mengubah bulan-bulan sesudahnya.
- Bulan stok paling lama 6 bulan sebelum bulan berjalan. Contoh: pada November, Mei masih diterima dan April ditolak. Lebih lama → 422 pada `occurred_at`.
- `occurred_at` boleh sampai 24 jam ke depan (jam tablet bisa maju). ERP lalu memakai bulan dari waktu server. Lebih dari 24 jam ke depan → 422 pada `occurred_at`.
- Urutan kirim tidak penting. Setiap dokumen berlaku sendiri.
- Satu dokumen berisi 1–200 baris dan maksimal 512 KB. Pecah dokumen besar menjadi beberapa dokumen dengan `part`.
- ERP mengabaikan field yang tidak dikenal.

### Kirim ulang

- Kirim ulang dokumen yang sama dengan aman. ERP menjawab 200 dengan `status: "replayed"` dan `movement_ids` yang tersimpan. Jawaban ini tetap sama setelah admin melepas outlet dari client Anda.
- `document_id` yang sama dengan isi lain mendapat 409 `IDEMPOTENCY_CONFLICT`.
- Ulangi request setelah 429, 503, atau error jaringan. Jangan ulangi setelah 400, 401, 403, 409, 413, atau 422 tanpa perbaikan.

### Response

`{ "status": "success", "data": { "document_id", "status": "applied" | "replayed", "movement_ids": [...] } }`.
`movement_ids` berisi semua `movement_id`, urut baris, termasuk baris dengan `qty` 0.

### Mulai memakai dokumen stok (cutover per outlet)

Jalankan langkah ini sekali per outlet, berurutan, sebelum relay mengirim dokumen pertama untuk outlet itu:

1. Backend Anda: pastikan setiap mutasi ledger outlet punya baris outbox, termasuk mutasi sebelum outbox ada. Dokumen `opening` mengurangi semua mutasi itu.
2. Admin ERP: centang scope **Dokumen stok (tulis)** di dialog **Ubah Client**.
3. Admin ERP: import stok FG dengan QTY 0 untuk setiap FG yang punya saldo di outlet itu, di bulan berjalan. Jalankan langkah ini sebelum langkah 4. Setelah outlet diatur, ERP melewati baris import untuk outlet itu.
   - Tim ERP memastikan outlet tidak punya saldo FG di bulan sesudah bulan berjalan. Import bulan berjalan tidak mengubah bulan sesudahnya, dan setiap dokumen mengubah semua bulan sesudah bulan dokumennya.
   - Import dan adjust ERP tidak bisa menulis bulan depan. Saldo seperti itu hanya berasal dari dokumen stok bertanggal bulan depan. Bila ada, hentikan cutover dan hubungi tim ERP: tidak ada jalur di layar ERP untuk menolkannya.
4. Admin ERP: pilih outlet di field **Outlet stok**, lalu simpan. Sejak itu, ERP menolak adjust dan reject stok FG di outlet itu.
5. Backend Anda: nyalakan relay. Dokumen boleh tiba dalam urutan apa pun.
6. Setelah backlog habis, bandingkan `GET /outlets/{code}/stock` dengan stok live POS per FG.

Contoh tanpa langkah 3: saldo ERP 42 dan total ledger POS 50 menjadi saldo 92, bukan 50.

### Upgrade ke aturan outlet per client

Outlet yang sudah menerima dokumen sebelum aturan ini sudah melewati langkah 1 dan 3. Untuk outlet itu:

1. Hentikan relay sementara. Dokumen baru menunggu di outbox Anda.
2. Admin ERP mengatur outlet Anda (langkah 4 di atas).
3. Lanjutkan relay. Dokumen untuk outlet yang belum diatur mendapat 422.

## Purchase order

Endpoint (salah satu scope jenis PO: `integration:purchase-order:fragrance:read`,
`integration:purchase-order:import:read`, atau `integration:purchase-order:local:read`):

- `GET /purchase-orders`: daftar PO terbuka (status `ORDERED` atau `PARTIALLY_RECEIVED`) yang punya nomor PO.
- `GET /purchase-orders/{po_number}`: satu PO menurut nomor PO, dengan status `ORDERED`, `PARTIALLY_RECEIVED`,
  `RECEIVED`, atau `CANCELLED`.

### Jenis PO dan scope

- Admin ERP mencentang "Purchase order (baca)", lalu memilih jenis PO: Fragrance, Import, atau Local. Setiap jenis adalah satu scope.
- Client hanya menerima PO dari jenis yang dicentang. Client tanpa scope PO mendapat 403 `INTEGRATION_FORBIDDEN_SCOPE`.
- ERP menentukan jenis PO dari supplier saat request. Supplier fragrance memberi `FRAGRANCE`; supplier lain memberi `IMPORT` atau `LOCAL` menurut sumbernya.
- Bila admin mengubah sumber supplier, `category` semua PO supplier itu ikut berubah.

### Request

1. Ambil semua halaman daftar dengan `take` 1–100 (default 50). Ulangi dengan `cursor=next_cursor` sampai `next_cursor` bernilai null.
2. Simpan PO dengan kunci `slug` dan baris dengan kunci `items[].slug`. `po_number` tidak berubah setelah PO disetujui.
3. Untuk PO yang Anda simpan sebagai terbuka tetapi tidak muncul lagi di daftar, baca detailnya dengan nomor PO. URL-encode nomor PO.

### Response

- Response tidak berisi harga, nilai uang, mata uang, kurs, pembayaran, biaya, approval, atau nama pembuat.
- `open_qty` adalah `ordered_qty` dikurangi `cancelled_qty`, `received_qty`, dan `missing_qty`, minimal 0. Nilai sama dengan qty sisa di detail PO ERP.
- `received_qty` berisi penerimaan bersih ditambah koreksi hitung. `missing_qty` berisi kekurangan dari penerimaan lama sebelum QC; nilainya 0 pada data baru.
- `rm.code` berasal dari snapshot baris PO, lalu barcode RM saat ini. Nilai null bila keduanya kosong. Simpan juga `rm.slug`.

### Bila ERP mengirim 404

ERP mengirim 404 yang sama untuk nomor PO yang tidak ada dan untuk PO di luar jenis PO client.

1. Anggap client Anda tidak bisa membaca PO itu lagi. Tutup PO itu di sisi Anda.
2. Bila banyak PO mendapat 404 dalam satu sinkron, periksa alamat ERP dan scope client sebelum menutup PO.
3. Admin ERP yang mencabut jenis PO dari client mengikuti runbook di `docs/modules/integration/purchase-order/flow.md`.

## Gudang

Endpoint (scope `integration:warehouse:read`):

- `GET /warehouses`: halaman gudang aktif dengan filter dan total.
- `GET /warehouses/{slug}`: satu gudang aktif dengan outlet aktif yang disuplai.

Endpoint ini hanya membaca. ERP tidak mengirim gudang yang sudah dihapus. Client tanpa scope ini mendapat 403 `INTEGRATION_FORBIDDEN_SCOPE`.

### Identitas record

- `slug` adalah ID gudang yang stabil. Nilai `slug` tidak berubah bila nama berubah. Pakai `slug` sebagai kunci baris.
- Response tidak berisi `id`, `updated_by`, atau `deleted_at`.

### Request daftar

Query key: `page`, `take`, `search`, `type`, `sortBy`, `sortOrder`. Query key lain, termasuk `trash`, `stock_role`, dan `cursor`, mendapat 422 `VALIDATION_ERROR`.

- `page`: mulai dari 1 (default 1). Nilai `page × take` maksimal 10000. Nilai di atasnya mendapat 422 `VALIDATION_ERROR` pada `page`.
- `take`: 1–500 (default 25).
- `search`: maksimal 100 karakter. ERP mencari teks di `name`. Huruf besar dan huruf kecil dianggap sama. Karakter `%` dan `_` berfungsi sebagai wildcard, sama seperti pada daftar finished goods.
- `type`: `FINISH_GOODS` atau `RAW_MATERIAL`. Satu gudang dapat punya dua tipe. Gudang itu muncul di kedua filter.
- `sortBy`: `name`, `created_at`, atau `updated_at` (default `updated_at`). `sortOrder`: `asc` atau `desc` (default `desc`).
- Gudang dengan nilai urut yang sama diurut `slug` naik. Urutan ini tetap stabil antar halaman.

Response berisi `items`, `total`, `page`, dan `take`. `total` menghitung semua gudang yang cocok, di semua halaman.
ERP menghitung dan membaca dalam satu snapshot. Halaman di luar data memberi `items` kosong dan `total` yang sama.

### Request detail

1. Kirim `slug` gudang dari daftar. Format `slug`: huruf kecil, angka, dan tanda hubung, 1–255 karakter. Format lain mendapat 422.
2. Baca `outlets`. Isinya outlet aktif yang disuplai gudang, urut `name`, maksimal 500. Setiap outlet berisi `slug`, `code`, `name`, `type`, dan `priority`.

### Bila ERP mengirim 404

ERP mengirim 404 `NOT_FOUND` untuk `slug` yang tidak ada dan untuk gudang yang sudah dihapus. Kedua kasus memberi jawaban yang sama.
Anggap gudang itu tidak ada lagi di sisi Anda.

## Outlet

Endpoint (scope `integration:outlet:read`):

- `GET /outlets`: halaman outlet aktif dengan filter, total, dan gudang yang menyuplai.
- `GET /outlets/{code}`: satu outlet aktif dengan gudang aktif yang menyuplai.

Endpoint ini hanya membaca. ERP tidak mengirim outlet yang sudah dihapus. Client tanpa scope ini mendapat 403 `INTEGRATION_FORBIDDEN_SCOPE`.
Scope ini berbeda dari `integration:catalog:read` (katalog outlet untuk sinkron) dan `integration:outlet-stock:read` (stok outlet). Scope satu tidak membuka yang lain.

### Identitas record

- `slug` adalah ID outlet yang stabil. Nilai `slug` tidak berubah bila nama atau `code` berubah.
- `code` adalah kunci detail outlet di path. Admin ERP dapat mengubah `code`. Ambil nilai terbaru dari daftar sebelum Anda memanggil detail.
- Response tidak berisi `id`, `updated_by`, atau `deleted_at`.

### Request daftar

Query key: `page`, `take`, `search`, `type`, `sortBy`, `sortOrder`. Query key lain, termasuk `trash`, `updated_since`, dan `cursor`, mendapat 422 `VALIDATION_ERROR`.

- `page`: mulai dari 1 (default 1). Nilai `page × take` maksimal 10000. Nilai di atasnya mendapat 422 `VALIDATION_ERROR` pada `page`.
- `take`: 1–500 (default 25).
- `search`: maksimal 100 karakter. ERP mencari teks di `name` atau `code`. Huruf besar dan huruf kecil dianggap sama. Karakter `%` dan `_` berfungsi sebagai wildcard, sama seperti pada daftar finished goods.
- `type`: `RETAIL`, `ONLINE`, atau `POPUP`. ERP mencocokkan nilai ini persis.
- `sortBy`: `code`, `name`, `type`, atau `updated_at` (default `updated_at`). `created_at` mendapat 422. `sortOrder`: `asc` atau `desc` (default `desc`).
- Outlet dengan nilai urut yang sama diurut `slug` naik. Urutan ini tetap stabil antar halaman.

Response berisi `items`, `total`, `page`, dan `take`. `total` menghitung semua outlet yang cocok, di semua halaman.
ERP menghitung dan membaca dalam satu snapshot. Halaman di luar data memberi `items` kosong dan `total` yang sama.

### Gudang yang menyuplai

Setiap item daftar dan detail berisi `suppliers`. Isinya gudang aktif yang menyuplai outlet. Setiap gudang berisi `slug`, `name`, dan `priority`.

- ERP tidak mengirim gudang yang sudah dihapus.
- Urutan: `priority` naik, lalu `name` gudang, lalu `slug` gudang. Tampilkan `priority` apa adanya.
- Satu outlet punya maksimal 100 gudang di `suppliers`. Outlet tanpa gudang punya daftar kosong.

### Request detail

1. Kirim `code` outlet dari daftar. URL-encode karakter khusus. `code` terdiri dari 1–50 karakter. Format lain mendapat 422.
2. ERP membedakan huruf besar dan huruf kecil di `code`. `out-001` tidak cocok dengan `OUT-001`.
3. Baca `suppliers` dan field detail: `address`, `latitude`, `longitude`, dan `created_at`.

### Bila ERP mengirim 404

ERP mengirim 404 `NOT_FOUND` untuk `code` yang tidak ada dan untuk outlet yang sudah dihapus. Kedua kasus memberi jawaban yang sama.
Anggap outlet itu tidak ada lagi di sisi Anda.

## Grup forecast

Endpoint (scope `integration:forecast-group:read`):

- `GET /forecast-groups`: halaman bagian grup forecast ERP dengan FG anggotanya.

Endpoint ini hanya membaca. Scope `integration:catalog:read` tidak membuka endpoint ini: client tanpa scope grup mendapat 403 `INTEGRATION_FORBIDDEN_SCOPE`.
Katalog finished goods tidak berubah dan tidak berisi data grup.

### Request

Query key: `page`, `take`, `search`. Query key lain mendapat 422 `VALIDATION_ERROR`.

- `page`: mulai dari 1 (default 1). Nilai `page × take` maksimal 10000. Nilai di atasnya mendapat 422 `VALIDATION_ERROR` pada `page`.
- `take`: 1–100 (default 25). Satuannya bagian, bukan FG.
- `search`: maksimal 100 karakter. ERP mencari teks di nama grup, `code` FG, dan nama FG. Huruf besar dan huruf kecil dianggap sama. Karakter `%`, `_`, dan `\` dicari sebagai teks biasa. Nilai kosong berarti tanpa pencarian.

### Response

Response berisi `items`, `total`, `page`, dan `take`. Setiap item adalah satu bagian:

- `kind`: `GROUP` atau `UNGROUPED`. `UNGROUPED` ada bila minimal satu FG yang belum dihapus tidak punya grup. Bagian ini selalu terakhir dan dihitung satu di `total`.
- `id`: UUID grup. Nilai ini opak dan tidak berubah bila nama berubah. Pakai sebagai kunci baris. `UNGROUPED` memakai `null`.
- `name`: nama grup. `UNGROUPED` memakai `null`.
- `member_count`: jumlah FG yang belum dihapus di bagian itu, semua status (juga `DISCONTINUE`). Grup tanpa anggota memberi 0.
- `members`: `slug`, `code`, `name`, `role`, dan `status` per FG. Urutan `role`: `MAIN_BOTTLE`, `VIAL`, `ATOMIZER`, `SINGLE`, tanpa role; lalu `code` naik dalam urutan byte (collation C). `slug` adalah kunci baris FG.

ERP mengirim semua grup, juga grup dari proyeksi Prodev yang masih terbuka. FG yang sudah dihapus tidak muncul.
Response tidak berisi angka issuance, persentase forecast, peringatan, versi, `deleted_at`, atau data pengguna.

### Urutan

1. Bagian GROUP diurut menurut total issuance FG anggota di bulan tutup terakhir (bulan sebelum bulan berjalan, zona Asia/Jakarta), semua kanal, terbesar dulu.
2. Total yang sama, termasuk grup tanpa issuance, diurut nama grup dalam urutan byte (collation C), lalu `id`.
3. `UNGROUPED` selalu terakhir. Urutan stabil antar halaman. ERP tidak mengirim angka issuance; hanya urutannya.

### Pencarian

- Grup cocok bila nama grup atau salah satu FG anggota yang belum dihapus cocok. Grup yang cocok mengirim semua anggotanya.
- `UNGROUPED` hanya berisi FG yang cocok. `member_count` menghitung FG yang cocok itu. Tanpa FG yang cocok, `UNGROUPED` tidak muncul.

### Batas anggota

- Maksimal 500 anggota per bagian, 5.000 anggota per halaman, dan 3 MiB JSON anggota per halaman (UTF-8, tiap anggota diukur sendiri). ERP mengisi anggota sesuai urutan bagian.
- Bagian setelah batas halaman mengirim `members` kosong dengan `member_count` penuh. Bandingkan panjang `members` dengan `member_count` untuk menampilkan catatan "sebagian".
- Pakai `search` untuk mempersempit hasil.

ERP menghitung dan membaca dalam satu snapshot. Halaman di luar data memberi `items` kosong dan `total` yang sama.

## Belum tersedia di v1

Fitur ini belum tersedia: stok real-time, stok gudang, dokumen stok gudang, reservasi (reserve, commit, release), riwayat mutasi stok, allowlist barang atau gudang per client, dan harga jual.
Purchase order hanya bisa dibaca: belum ada mode incremental, filter jenis PO di query, atau notifikasi QC yang mengubah stok RM.
ERP saat ini menyimpan stok per bulan. Spec terpisah akan merancang stok real-time.

## Contoh

```bash
curl -s -H "Authorization: Bearer $ERP_API_KEY" \
  "https://<host-erp>/api/integration/v1/catalog/finished-goods?updated_since=2026-10-01T00:00:00Z&take=500"
```

```bash
curl -s -H "Authorization: Bearer $ERP_API_KEY" \
  "https://<host-erp>/api/integration/v1/outlets/KMG/stock?fg_codes=FG-001,FG-002"
```

Untuk membuat client Go, jalankan:

```bash
oapi-codegen -generate types,client -package erp docs/integration/openapi.v1.json > erp.gen.go
```

Perintah ini sudah diuji dengan `oapi-codegen v2.8.0` dan Go 1.26. Hasil `go build` dan `go vet` bersih. Koordinat dan `size` menjadi `*float64`.

## Uji lokal (developer ERP)

1. Jalankan Postgres, Redis, dan API server (`cd apps/api && bun src/server.ts`).
2. Buat client dan key: `SEED_TARGET_DB=<nama-db> bun run integration:seed-client [code] [name]`. Client baru dari script ini punya semua scope integrasi.
3. Uji semua endpoint dari file OpenAPI: `ERP_API_KEY=<key> bun run integration:smoke`. Smoke test memanggil endpoint stok outlet dengan code outlet pertama dari katalog outlet. Bila katalog outlet kosong, smoke test mencetak `[SKIP]` untuk endpoint itu. Bila lookup katalog outlet gagal, smoke test mencetak `[FAIL] lookup code outlet → HTTP <status>` dan keluar dengan kode 1.

## Catatan operasional

`last_used_ip` di halaman admin berisi IP yang server ERP lihat. Di belakang reverse proxy, nilai ini dapat berupa IP proxy.
