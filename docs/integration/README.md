# ERP Integration API v1

API server-to-server untuk aplikasi internal (POS, Ecommerce). Kontrak mesin: [`openapi.v1.json`](openapi.v1.json) (OpenAPI 3.1, di-generate dari `@erp/shared/integration/*`; jangan edit manual — jalankan `cd apps/api && bun run integration:openapi`).

## Autentikasi

- Admin ERP membuat client di **Administrasi → Integrasi API** dan menerbitkan API key. Key ditampilkan **sekali**; simpan di secret manager server Anda.
- Setiap request: `Authorization: Bearer erp_<prefix>_<secret>`.
- Hanya dari **server** Anda. Jangan pernah menaruh key di aplikasi kasir/browser.
- Base URL: `https://<host-erp>/api/integration/v1`.

## Rotasi key tanpa downtime

1. Terbitkan key baru (maks. 2 key aktif per client).
2. Deploy key baru ke server Anda.
3. Revoke key lama di ERP. Revoke berlaku segera (pada request berikutnya); bila infrastruktur cache ERP sedang bermasalah, batas atasnya 60 detik.

## Error

Format: `{ "success": false, "error", "message", "code", "requestId" }`. Sertakan `requestId` saat melapor masalah.

| HTTP | code | Arti |
|---|---|---|
| 401 | `INTEGRATION_UNAUTHORIZED` | Key tidak ada / salah format / tidak dikenal / revoked / expired |
| 403 | `INTEGRATION_CLIENT_SUSPENDED` | Client dinonaktifkan admin |
| 403 | `INTEGRATION_FORBIDDEN_SCOPE` | Client tidak punya scope endpoint ini |
| 400 | `INVALID_INPUT` | Query param > 2000 karakter atau mengandung null byte; ditolak sanitizer global sebelum validasi schema (tanpa `details`) |
| 422 | `VALIDATION_ERROR` | Query tidak valid (lihat `details`) |
| 429 | `RATE_LIMIT_EXCEEDED` | Melebihi batas per client (default 600/menit), atau IP Anda terkena batas global karena request tanpa key valid; tunggu `Retry-After` detik |
| 429 | `RATE_LIMIT_BLOCKED` | IP Anda diblokir sementara karena terus melampaui batas global; `Retry-After` = sisa blokir (detik) |

## Katalog: full vs incremental sync

Endpoint: `GET /catalog/finished-goods` (padanan `GET products` pada dokumen kebutuhan Ecommerce), `GET /catalog/outlets` (scope `integration:catalog:read`).

- Identitas record: `slug` (stabil, tidak berubah saat nama berubah) dan `code` (SKU, immutable di ERP). ERP tidak menyimpan harga jual FG; harga dimiliki aplikasi Anda.
- Filter opsional di kedua mode: `codes=FG-001,FG-002` (1–100 kode, **total maksimal 1900 karakter**; 1901–2000 karakter → 422 `VALIDATION_ERROR`, lebih dari 2000 karakter → 400 `INVALID_INPUT`; pecah menjadi beberapa request) dan `search=<teks>` (code/nama; `%` dan `_` bertindak sebagai wildcard).
- Kedua mode mengembalikan `{ items, next_cursor, server_time }`. Ulangi dengan `&cursor=<next_cursor>` (dari mode yang sama) sampai `next_cursor` = `null`.
- **Full sync** (tanpa `updated_since`): `?take=500` → hanya record aktif (belum dihapus), urut `slug`. Penghapusan/perubahan di tengah run tidak menggeser halaman.
- **Incremental sync**: `?updated_since=<ISO>&take=500` → perubahan sejak waktu itu, urut `(updated_at, slug)`. Nilai `updated_since` harus di-**URL-encode**: `+07:00` yang tidak di-encode menjadi spasi dan ditolak 422 (pakai `Z` atau `%2B07:00`).
- **Protokol watermark (wajib):**
  1. Saat memulai run (full atau incremental), simpan `server_time` dari **halaman pertama** sebagai calon watermark `W`.
  2. Ambil semua halaman sampai `next_cursor` = `null`; upsert idempoten per `slug`.
  3. Hanya bila run selesai, simpan `W` sebagai watermark. Run kosong tetap memajukan watermark ke `W`. Run gagal di tengah: pertahankan watermark lama dan ulangi run dari awal.
  4. Run incremental berikutnya memakai `updated_since = watermark − 5 menit` (replay window untuk transaksi yang commit terlambat).
  5. **Jangan** menurunkan watermark dari `max(updated_at)` hasil sync — record yang dibuat selama full sync panjang bisa terlewat.
- Urutan setelah full sync: semua halaman → rekonsiliasi → watermark = `W(full)` → incremental berikutnya dari `W(full) − 5 menit`.
- Record dengan `deleted_at` terisi adalah **tombstone**: sembunyikan/hapus di sisi Anda. Barang yang dinonaktifkan memakai `status` (mis. `DISCONTINUE`) dan tetap dikirim.
- **Full sync + rekonsiliasi minimal setiap 24 jam (wajib):** ERP dapat menghapus permanen record yang sudah di-trash; penghapusan itu **tidak** muncul di incremental. Record lokal yang tidak ada di hasil full sync harus dinonaktifkan/dihapus — **hanya setelah seluruh halaman satu run berhasil** (`next_cursor` = `null`, tanpa error di tengah) dan **tidak pernah** dari hasil yang memakai `codes`/`search`. Bila run gagal di tengah, ulangi dari awal; jangan rekonsiliasi dengan hasil parsial. Full sync yang sama juga memperbarui data turunan: mengganti nama kategori atau unit, dan mengubah nilai ukuran (`size`), **tidak** mengubah `updated_at` FG sehingga tidak muncul di incremental.
- Abaikan field yang tidak dikenal; field baru dapat ditambahkan di `v1`. Perubahan breaking hanya di `v2`.

## Di luar v1 saat ini

Stok, reservasi (reserve/commit/release), riwayat mutasi stok, koreksi stok, ringkasan stok, allowlist barang/gudang per client, dan harga jual belum tersedia. ERP saat ini menyimpan stok sebagai snapshot bulanan; kebutuhan tersebut dirancang di spec terpisah.

## Contoh

```bash
curl -s -H "Authorization: Bearer $ERP_API_KEY" \
  "https://<host-erp>/api/integration/v1/catalog/finished-goods?updated_since=2026-10-01T00:00:00Z&take=500"
```

Generate client Go: `oapi-codegen -generate types,client -package erp docs/integration/openapi.v1.json > erp.gen.go` (diverifikasi dengan `oapi-codegen v2.8.0` + Go 1.26: `go build` dan `go vet` bersih; koordinat dan `size` menjadi `*float64`).

## Catatan operasional

- `last_used_ip` di admin berisi IP yang dilihat server ERP; di belakang reverse proxy nilainya bisa IP proxy.
