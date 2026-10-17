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
| 404 | `NOT_FOUND` | Code outlet tidak ada, atau ERP sudah menghapus outlet itu (endpoint stok outlet). |
| 400 | `INVALID_INPUT` | Satu query param lebih dari 2000 karakter atau berisi null byte. Sanitizer global menolak request sebelum validasi schema. Response tidak berisi `details`. |
| 422 | `VALIDATION_ERROR` | Param atau query tidak valid, atau `fg_codes` berisi code FG yang tidak dikenal. Lihat `details`. |
| 429 | `RATE_LIMIT_EXCEEDED` | Client melewati batas request (default 600 per menit). IP tanpa key yang valid juga dapat melewati batas global. Tunggu `Retry-After` detik. |
| 429 | `RATE_LIMIT_BLOCKED` | ERP memblokir IP sementara karena IP terus melewati batas global. `Retry-After` berisi sisa waktu blokir (detik). |
| 503 | `INTEGRATION_BUSY` | Koneksi database ERP sedang penuh (endpoint stok outlet). Tunggu `Retry-After` detik, lalu ulangi request. |

## Katalog

Endpoint (scope `integration:catalog:read`):

- `GET /catalog/finished-goods`: daftar finished goods. Endpoint ini sama dengan `GET products` di dokumen kebutuhan Ecommerce.
- `GET /catalog/outlets`: daftar outlet.

### Identitas record

- `slug` adalah ID yang stabil. Nilai `slug` tidak berubah bila nama berubah.
- `code` finished goods adalah kode SKU. ERP tidak mengubah `code` finished goods.
- `code` outlet dapat diubah oleh admin ERP. Pakai `slug` outlet sebagai kunci tetap di sistem Anda.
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

### Kompatibilitas

Abaikan field yang tidak dikenal. ERP dapat menambah field baru di `v1`. Perubahan breaking hanya terjadi di `v2`.

## Stok outlet

Endpoint (scope `integration:outlet-stock:read`):

- `GET /outlets/{code}/stock`: stok finished goods saat ini di satu outlet.

### Arti "stok saat ini"

- ERP mengubah stok hanya saat admin melakukan import stok FG atau adjust stok manual.
- Penjualan di outlet tidak mengubah stok ERP. Stok ini tidak live.
- Koreksi ke bulan lama tidak mengubah stok saat ini bila bulan yang lebih baru sudah punya data.
- Baca `last_updated_at` untuk menilai umur data stok outlet.

### Request

1. Ambil `code` outlet terbaru dari katalog outlet.
2. URL-encode `code` di path. Contoh: `OUT#1` menjadi `OUT%231`.
3. Untuk cek finished goods tertentu, kirim `fg_codes=FG-001,FG-002` (1–100 code unik, total maksimal 1900 karakter).
4. Untuk mengambil semua stok outlet, jangan kirim `fg_codes`. Ulangi request dengan `cursor=next_cursor` sampai `next_cursor` bernilai null.

Jangan kirim `take` atau `cursor` bersama `fg_codes`. ERP menolak kombinasi ini dengan 422.

### Response

- Tanpa `fg_codes`: ERP mengirim finished goods dengan `qty` lebih dari 0, urut `fg_slug`.
- Dengan `fg_codes`: ERP mengirim semua finished goods yang diminta dalam satu response, urut `fg_slug`.
- `qty` hanya menghitung stok layak jual (kondisi GOOD). Stok reject tidak dihitung.
- `qty` 0 atau kurang berarti stok tidak tersedia.
- `updated_at` null berarti ERP tidak punya data stok finished goods itu di outlet itu.
- Response tidak berisi periode atau bulan stok.

### Bila ERP mengirim 404

Admin ERP dapat mengubah `code` outlet. Bila Anda menerima 404, lakukan langkah ini:

1. Cari outlet di katalog outlet dengan `slug` yang Anda simpan.
2. Simpan `code` baru dari katalog.
3. Ulangi request stok dengan `code` baru.

## Belum tersedia di v1

Fitur ini belum tersedia: stok real-time, stok gudang, reservasi (reserve, commit, release), riwayat mutasi stok, koreksi stok lewat API, allowlist barang atau gudang per client, dan harga jual.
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
