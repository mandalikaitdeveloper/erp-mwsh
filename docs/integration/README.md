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
| 400 | `STOCK_INSUFFICIENT` | Satu baris dokumen stok membuat saldo outlet di bawah 0. ERP tidak menyimpan dokumen dan tidak mengubah stok. `details` berisi satu objek per baris yang ditolak: `path`, `fg_code`, `available_qty`, `requested_qty`. |
| 400 | `STOCK_QTY_OUT_OF_RANGE` | Saldo item akan melewati batas angka ERP (9.999.999.999.999,99). ERP tidak mengubah stok. |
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

- `code` finished goods adalah kode SKU item. Pakai `code` sebagai kunci upsert finished goods. Baris finished goods tidak punya `slug`. ERP tidak mengubah `code` finished goods.
- `slug` outlet adalah ID yang stabil. Nilai `slug` tidak berubah bila nama berubah.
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

Cursor finished goods memakai `code` (SKU) sebagai kunci. Cursor outlet memakai `slug`. Dua cursor ini tidak dapat saling dipakai.
Cursor finished goods yang ERP buat sebelum S11 mendapat 422 `VALIDATION_ERROR` dengan pesan "Cursor tidak valid". Buang cursor tersimpan, lalu jalankan satu full sync.

### Full sync

- Request: `?take=500`, tanpa `updated_since`.
- ERP mengirim record aktif saja (belum dihapus), urut `code` untuk finished goods dan urut `slug` untuk outlet.
- Bila record berubah atau dihapus selama run, halaman berikutnya tidak bergeser.

### Incremental sync

- Request: `?updated_since=<ISO>&take=500`.
- ERP mengirim perubahan sejak waktu itu, urut `updated_at` lalu `code` untuk finished goods (`slug` untuk outlet).
- URL-encode nilai `updated_since`. Tanda `+` yang tidak di-encode menjadi spasi, dan ERP menolak nilai itu dengan 422. Pakai `Z` atau `%2B07:00`.

### Protokol watermark (wajib)

1. Saat run dimulai (full atau incremental), simpan `server_time` dari **halaman pertama** sebagai calon watermark `W`.
2. Ambil semua halaman sampai `next_cursor` bernilai `null`. Upsert setiap record per kunci record: `code` untuk finished goods, `slug` untuk outlet.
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
| `category_slug` | `slug` kategori item dari `filter-options`. Slug yang tidak ada memberi hasil kosong. |
| `size` | Ukuran dalam angka dari `filter-options`. Bilangan bulat positif. |
| `status` | `ACTIVE`, `NEW_LAUNCHING`, atau `DISCONTINUE`. Nilai lain mendapat 422 `VALIDATION_ERROR`. Tanpa nilai ini ERP mengirim semua status. |
| `gender` | `WOMEN`, `MEN`, atau `UNISEX`. |

- Semua filter berlaku bersamaan (AND).
- Endpoint ini menolak `cursor`, `updated_since`, `codes`, `trash`, dan query param lain yang tidak dikenal dengan 422 `VALIDATION_ERROR`.
- Response `data` berisi `{ items, total, page, take }`.
- ERP hanya mengirim record aktif. Record yang dihapus tidak ada di `items` dan tidak masuk `total`. Tidak ada tombstone.
- Urutan: `updated_at` terbaru lebih dulu, lalu `code`.
- Setiap item berisi `code`, `name`, `size`, `unit`, `gender`, `is_others`, `status`, `category`, dan `deleted_at` (selalu `null`). Item tidak berisi deskripsi.
- ERP menghitung `total` dan membaca baris dalam satu snapshot. Halaman di luar data memberi `items` kosong dan `total` yang sama.
- Satu response maksimal 2 MiB dengan 500 item.

Response `filter-options`: `{ categories: [{ slug, name }], sizes: [number] }`.

- Data berasal dari master ERP, bukan dari pemakaian. Kategori item atau ukuran tanpa produk tetap muncul.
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

- Stok saat ini adalah saldo live stok item di outlet: kondisi GOOD ditambah kondisi RETURN. Tidak ada bulan stok.
- ERP mengubah stok outlet saat admin mengirim atau menerima transfer item, dan saat client mengirim dokumen stok (lihat [Dokumen stok](#dokumen-stok)). Di outlet yang belum diatur untuk client, adjust, pindah kondisi, dan Impor Penjualan Outlet juga mengubah stok.
- Item FG tanpa saldo di outlet memberi `qty` 0 dan `updated_at` null.
- Data FG master lama dan stok FG lama tidak dibaca lagi (S11). Di server `staging`, daftar kosong sampai item FG dan saldonya diisi.
- Baca `last_updated_at` untuk menilai umur data stok outlet.

### Request

1. Ambil `code` outlet terbaru dari katalog outlet.
2. URL-encode `code` di path. Contoh: `OUT#1` menjadi `OUT%231`.
3. Untuk cek finished goods tertentu, kirim `fg_codes=FG-001,FG-002` (1–100 SKU unik, total maksimal 1900 karakter). Setiap code harus SKU item FG yang aktif; code lain → 422.
4. Untuk mengambil semua stok outlet, jangan kirim `fg_codes`. Ulangi request dengan `cursor=next_cursor` sampai `next_cursor` bernilai null. Cursor dari sebelum S11 ditolak dengan 422: mulai lagi tanpa `cursor`.

Jangan kirim `take` atau `cursor` bersama `fg_codes`. ERP menolak kombinasi ini dengan 422.

### Response

- Tanpa `fg_codes`: ERP mengirim item FG dengan `qty` selain 0, urut `fg_code` (SKU).
- Dengan `fg_codes`: ERP mengirim semua item FG yang diminta dalam satu response, urut `fg_code`.
- `fg_code` adalah SKU item. Baris tidak berisi `fg_slug` lagi.
- `qty` menghitung stok GOOD dan RETURN. Stok reject tidak dihitung. Saldo tidak pernah negatif.
- `updated_at` adalah perubahan terakhir saldo GOOD atau RETURN item itu; null berarti item itu tidak punya saldo di outlet itu.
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
- `lines[].fg_code` harus SKU item FG yang tidak di Trash. SKU tak dikenal, SKU item RM, atau item di Trash → 422 pada `lines.<n>.fg_code`.
- `refund` menambah stok RETURN. Semua `kind` lain mengubah stok GOOD.
- Satu dokumen boleh memuat SKU yang sama di beberapa baris. ERP menerapkan baris itu berurutan.
- `lines[].movement_id` dengan `qty` selain 0 unik per client di semua dokumen, termasuk dokumen sebelum S11. Pakai ulang → 422. Baris dengan `qty` 0 tidak memesan `movement_id`. Huruf besar dan kecil dianggap sama.
- ERP menerapkan satu dokumen dalam satu transaksi: semua baris berhasil, atau tidak ada yang berubah.
- Saldo tidak boleh negatif. Baris yang membuat saldo di bawah 0 menolak seluruh dokumen dengan 400 `STOCK_INSUFFICIENT`. ERP tidak menyimpan dokumen itu.
- Urutan kirim penting. Kirim dokumen sesuai urutan kejadian di POS: penerimaan sebelum penjualan barang itu.
- ERP mencatat mutasi pada waktu server saat dokumen diterima. `occurred_at` disimpan sebagai informasi. `occurred_at` paling lama 6 bulan ke belakang dan paling jauh 24 jam ke depan; di luar itu → 422 pada `occurred_at`.
- Satu dokumen berisi 1–200 baris dan maksimal 512 KB. Pecah dokumen besar menjadi beberapa dokumen dengan `part`.
- ERP mengabaikan field yang tidak dikenal.
- Jangan kirim `receipt` atau `transfer_in` untuk barang yang dikirim ERP lewat transfer item: ERP sudah mencatatnya saat transfer diterima.

### Kirim ulang

- Kirim ulang dokumen yang sama dengan aman. ERP menjawab 200 dengan `status: "replayed"` dan `movement_ids` yang tersimpan. Jawaban ini tetap sama setelah admin melepas outlet dari client Anda.
- `document_id` yang sama dengan isi lain mendapat 409 `IDEMPOTENCY_CONFLICT`.
- Ulangi request setelah 429, 503, atau error jaringan.
- Setelah 400 `STOCK_INSUFFICIENT`, simpan dokumen di antrean dan kirim lagi setelah dokumen penerimaan barang itu diterima ERP. ERP tidak menyimpan dokumen yang ditolak, jadi kiriman berikutnya dengan `document_id` dan isi yang sama diproses sebagai dokumen baru.
- Jangan ulangi setelah 400 lain, 401, 403, 409, 413, atau 422 tanpa perbaikan.

### Response

`{ "status": "success", "data": { "document_id", "status": "applied" | "replayed", "movement_ids": [...] } }`.
`movement_ids` berisi semua `movement_id`, urut baris, termasuk baris dengan `qty` 0.

### Mulai memakai dokumen stok (cutover per outlet)

Jalankan langkah ini sekali per outlet, berurutan, sebelum relay mengirim dokumen pertama untuk outlet itu:

1. Admin ERP: centang scope **Dokumen stok (tulis)** di dialog **Ubah Client**.
2. Admin ERP: pastikan stok item outlet itu 0 di semua item (menu Stok Outlet; adjust bila perlu). Jalankan langkah ini sebelum langkah 3: sesudah outlet diatur, ERP menolak adjust di outlet itu.
3. Admin ERP: pilih outlet di field **Outlet stok**, lalu simpan. Sejak itu, ERP menolak adjust, pindah kondisi, dan Impor Penjualan Outlet di outlet itu (409 `STOCK_LOCATION_INTEGRATION_MANAGED`). Transfer item dari dan ke Gudang tetap berjalan.
4. Backend Anda: kirim satu dokumen `opening` per outlet dengan stok live POS per item FG saat cutover (nilai positif).
5. Backend Anda: nyalakan relay. Kirim hanya mutasi sesudah `opening`, sesuai urutan kejadian.
6. Bandingkan `GET /outlets/{code}/stock` dengan stok live POS per item.

### Upgrade dari dokumen stok sebelum S11

S11 memindahkan dokumen stok ke stok item. Saldo yang dibuat dokumen sebelum S11 tetap di stok FG lama dan tidak dibaca lagi. Untuk setiap outlet yang sudah memakai dokumen stok, jalankan ulang cutover di atas (langkah 2–6).

## Purchase order (dihapus)

Status: removed (item slice S4-1, BR19 of [PO and QC on items](../modules/purchase/po-qc-items/README.md)).

- `GET /purchase-orders` dan `GET /purchase-orders/{po_number}` sudah dihapus. Kedua path mengirim 404.
- Scope `integration:purchase-order:fragrance:read`, `integration:purchase-order:import:read`, dan
  `integration:purchase-order:local:read` sudah dihapus. Migration ERP menghapus scope itu dari client yang ada.
- Hentikan sinkron PO di sisi client. Dokumen lama: [`docs/modules/integration/purchase-order/`](../modules/integration/purchase-order/README.md).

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

## Rollout (item integration, S11)

- **Release.** S11 reaches production only with the final `staging` → `main` release (D5), together with S12.
- **Ecommerce (catalog).** Read `code` instead of `slug`. Drop every stored cursor and run one full sync; an old cursor
  answers 422. Map the status values to ACTIVE, NEW_LAUNCHING, DISCONTINUE; a `status` filter with PENDING or FAVOURITE
  answers 422. `category` and `category_slug` now name item categories: read the new slugs from `/filter-options`.
- **POS and Ecommerce (outlet stock).** Read `fg_code` instead of `fg_slug`. `qty` now includes RETURN stock.
- **POS (stock documents).** Send documents in posting order. Handle 400 `STOCK_INSUFFICIENT` as "retry later" (the
  document is not stored). Send `fg_code` as the item SKU. A `refund` goes to RETURN stock. Do not send `receipt` or
  `transfer_in` for goods that an ERP item transfer delivered (BR17).
- **ERP users.** At an outlet set on an integration client, the outlet adjust, condition move, and sales import are refused.
