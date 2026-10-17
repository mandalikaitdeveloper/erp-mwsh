# Integrasi — Stok Outlet Saat Ini via Integration API v1 (Design)

**Date:** 2026-10-16
**Branch:** `feature/outlet-stock-integration`
**Base:** `main` @ `787097ed`
**Status:** Draft — menunggu review user
**Scope:** Endpoint read-only baru di Integration API v1. Client mengirim code outlet dan menerima stok FG outlet itu saat ini.
**Domain sources:** [`docs/product-context.md`](../../product-context.md)
**Spec dasar:** [`2026-10-15-internal-integration-api-design.md`](2026-10-15-internal-integration-api-design.md) (fondasi, auth, rate limit, OpenAPI) dan [`2026-10-15-outlet-inventory-view-design.md`](2026-10-15-outlet-inventory-view-design.md) (definisi stok as-of).

---

## 1. Tujuan

Aplikasi internal lain (server-to-server) perlu mengecek stok FG di satu outlet. Aplikasi itu mengirim code outlet. ERP mengembalikan stok outlet itu saat ini.

Kontrak API bermakna **"stok saat ini"**, bukan "stok bulan X". Saat ini ERP menyimpan stok per bulan (`fg_stocks.period_month`). Data berubah hanya bila admin melakukan import stok FG atau adjust stok manual (`POST /api/app/inventory/fg/stock/adjust`). Penjualan di outlet tidak mengubah stok ERP. Jadi, angka stok tidak live dan bisa tertinggal dari kondisi fisik. Kelak modul transaksi inventory dapat mengganti sumber data. Kontrak API tidak berubah, jadi consumer tidak perlu diubah.

## 2. Keputusan user

| # | Keputusan | Sumber |
|---|---|---|
| U1 | Consumer mencari outlet dengan **code outlet** | User: "endpoint itu akan mencari code outlet" |
| U2 | Kontrak = stok **saat ini** (NOW). Consumer tidak mengirim periode | User: "iya bener stock saat ini" |
| U3 | Stok belum live (berubah hanya saat import atau adjust manual). User menerima batasan ini sampai modul transaksi inventory ada | User: "untuk sekarang mungkin tidak live karena belum ada transaction inventory" |
| U4 | Satu endpoint melayani dua kebutuhan: ambil seluruh stok outlet, dan cek FG tertentu dengan filter code FG | Usulan agent, user setuju ("ya") |
| U5 | Tanpa filter: hanya FG dengan qty > 0. Dengan filter: setiap FG yang diminta selalu muncul; tanpa data stok → qty 0. Code FG yang tidak dikenal → error yang menyebut code itu | Usulan agent, user setuju ("ya setuju, lanjut") |
| U6 | Endpoint read-only, scope baru, API key dan rate limit yang sudah ada | Usulan agent, user tidak mengoreksi |
| U7 | Bila `fg_codes` ada, endpoint tidak memakai paging: `cursor` dan `take` ditolak (422), dan semua FG yang diminta kembali dalam satu respons | User memilih opsi ini setelah review spec r5 ("Hapus paging fg_codes") |

## 3. Keputusan agent (dapat dikoreksi saat review)

| # | Keputusan | Alasan |
|---|---|---|
| A1 | Status error untuk code FG tidak dikenal = **422 `VALIDATION_ERROR`**, bukan 400 seperti usulan awal di chat | Semua error query di Integration API v1 memakai 422 (`lib/validator.ts`, spec dasar §17.1). Satu status untuk satu jenis masalah memudahkan consumer |
| A2 | Nama scope = `integration:outlet-stock:read` | Scope hanya memberi akses ke stok outlet. Kelak stok gudang memakai scope sendiri. Client lama tidak otomatis mendapat akses stok |
| A3 | Path = `GET /api/integration/v1/outlets/{code}/stock`, tag OpenAPI `outlet-stock` | Path membaca seperti kalimat "stok outlet X". Path katalog `/catalog/outlets` tetap untuk data master |
| A4 | Nama query filter = `fg_codes` (bukan `codes`) | Path sudah berisi code outlet. Nama `codes` dapat membingungkan consumer |
| A5 | Periode internal = bulan berjalan UTC, sama dengan default view stok outlet (`stock.utils.ts` `resolvePeriodMonth`) | Satu definisi "saat ini" di ERP. Risiko zona waktu dicatat di §10 |
| A6 | Respons tidak mengirim `period_month` | Consumer tidak boleh bergantung pada model snapshot bulanan (U2). Consumer menilai umur data dari `last_updated_at` dan `updated_at` |
| A7 | `qty` dikirim sesuai nilai as-of di database, tanpa pembulatan ke 0 | ERP tidak menyembunyikan data. Nilai ≤ 0 berarti stok tidak tersedia. README menulis aturan ini |
| A8 | Paging (hanya tanpa `fg_codes`, U7) memakai keyset cursor by `fg_slug`, format cursor sama dengan cursor mode full katalog | Pola yang sama dengan katalog. Cursor tetap stabil bila data berubah di tengah paging |
| A9 | Deskripsi OpenAPI field `code` outlet di katalog dikoreksi | Deskripsi sekarang "Nilai tidak berubah". Faktanya admin dapat mengedit `Outlet.code` (`outlet.service.ts:194`). Endpoint baru bergantung pada code outlet, jadi consumer harus tahu fakta ini |
| A10 | README dan OpenAPI menulis: stok berubah saat import atau adjust manual, bukan saat penjualan. Consumer membaca `updated_at` dan `last_updated_at` untuk umur data | Fakta kode (`inventory/fg/stock/stock.service.ts:352-420`). Builder check menemukan bahwa teks awal ("hanya import bulanan") salah |
| A11 | Koreksi mundur (adjust ke bulan lalu) tidak mengubah stok saat ini bila bulan yang lebih baru sudah punya baris. Endpoint mengikuti definisi as-of ERP ini apa adanya dan README menulisnya | Sama dengan view stok outlet di ERP web. Mengubah definisi as-of adalah perubahan lintas modul, di luar spec ini |
| A12 | Halaman dokumentasi admin menampilkan field envelope (`outlet`, `last_updated_at`) dan menandai `code` sebagai path param. Parser OpenAPI FE diperluas sedikit untuk ini | Tanpa perluasan, halaman hanya menampilkan field item. Admin yang memberi dokumentasi ke tim consumer akan melihat kontrak yang tidak lengkap |
| A13 | Contoh "Tes koneksi" di halaman dokumentasi tetap memakai endpoint katalog. Teks di sebelahnya menulis bahwa client tanpa scope katalog mendapat 403 di sana, dan memberi contoh `curl` stok | Perubahan kecil. Logika pemilihan contoh per scope tidak sepadan dengan manfaatnya |
| A14 | Helper daftar code di shared menerima nama field, agar pesan error `fg_codes` menyebut `fg_codes` | Pesan error `codes` katalog sekarang menyebut "codes" (`catalog.schema.ts:56-58`). Pesan katalog tidak berubah |

## 4. Non-goals

- Stok real-time per transaksi, reservasi, movement, adjustment, atau penulisan stok apa pun.
- Stok gudang (warehouse) dan stok RM.
- Stok beberapa outlet dalam satu request.
- Incremental sync (`updated_since`) untuk stok.
- Parameter periode dari consumer (stok bulan lalu, histori).
- Batas akses per outlet untuk satu client (client dengan scope dapat membaca semua outlet).
- Perubahan halaman Outlet → Stok di ERP web dan perubahan endpoint `/api/app/outlet/stock`.
- Perubahan model `fg_stocks`, index, atau migration.

## 5. Fakta kode (diverifikasi pada `787097ed`)

- Integration API v1 di-mount di `/api/integration/v1` (`apps/api/src/app.ts:133`). Router: `apps/api/src/modules/integration/integration.routes.ts`. Middleware: `authenticateIntegration` → `integrationRateLimit` → `requireScope(scope)` per route.
- Registry scope: `packages/shared/src/integration/scope.ts` berisi `["integration:catalog:read"]`. Kolom `integration_clients.scopes` adalah `String[]`. Scope baru tidak butuh migration.
- Registry auth di Redis membaca `scopes` sebagai `z.array(z.string())` (`lib/integration-auth-registry.ts:20`). Entry lama tetap terbaca.
- Stok as-of: baris `fg_stocks` terakhir dengan `period_month <= P` per `(fg_id, location_id)` (`application/outlet/stock/stock.service.ts`, fungsi `detail`). FG dengan `deleted_at` terisi tidak dihitung.
- `fg_stocks.location_id` menyimpan UUID `Outlet.id` atau `Warehouse.id`, tanpa foreign key. Index `[period_month, location_id, fg_id]` sudah ada.
- Dua jalur menulis `fg_stocks` untuk outlet: import stok FG (`inventory/fg/stock/import/`) dan adjust manual (`inventory/fg/stock/stock.service.ts:352-420`, default bulan berjalan, koreksi maksimal 6 bulan ke belakang di `stock.service.ts:53-62`). Adjust mencari outlet dengan `code` (`stock.service.ts:377`).
- Parser OpenAPI FE (`integration-docs.openapi.ts`) hanya membaca `data.items[].$ref` dari respons 200 dan tidak menyimpan `in` dari parameter. Contoh "Tes koneksi" memakai path pertama di OpenAPI (`integration-docs.tsx:128`).
- `Outlet.code` unik (`VarChar(50)`, regex `^\S+$`) dan dapat diedit. `Outlet.slug` tidak berubah.
- `FinishGood.code` tidak berubah (spec dasar §18).
- OpenAPI dibuat dari kode di `apps/api/src/lib/integration-openapi.ts` → `docs/integration/openapi.v1.json` (`bun run integration:openapi`). Test drift ada di `apps/api/src/test/integration/openapi.test.ts`.
- Halaman dokumentasi admin di ERP web membaca file OpenAPI yang sama (`apps/web/src/features/integration-client/integration-docs.openapi.ts`). Scope per endpoint berasal dari tag operasi (`TAG_SCOPE` di `components/integration-docs.tsx`). Test FE memeriksa bahwa setiap endpoint, parameter, dan status error di OpenAPI punya teks di `integration-docs.content.ts`.
- Label scope di form client: `INTEGRATION_SCOPE_LABELS` (`integration-client.labels.ts`) bertipe `Record<IntegrationScopeDTO, …>`. Scope baru tanpa label menyebabkan error typecheck.
- `docs/product-context.md` menulis bahwa Integration API v1 "tidak mencakup … stok/reservasi". Teks ini harus diperbarui sebelum implementasi.

## 6. Kontrak API

### 6.1 Request

`GET /api/integration/v1/outlets/{code}/stock`

Header: `Authorization: Bearer erp_<prefix>_<secret>`. Scope wajib: `integration:outlet-stock:read`.

| Param | Lokasi | Tipe | Aturan |
|---|---|---|---|
| `code` | path | string | wajib; trim; 1–50 karakter. Cocok persis (huruf besar dan kecil berbeda) dengan `Outlet.code` |
| `fg_codes` | query | daftar code FG dipisah koma | opsional; aturan sama dengan `codes` di katalog: 1–100 item, unik, setiap item ≤ 100 karakter, total ≤ 1900 karakter |
| `take` | query | `zQueryNumber` int | opsional; 1–500; default 100. Hanya tanpa `fg_codes`; bersama `fg_codes` → 422 (U7) |
| `cursor` | query | string | opsional; isi dengan `next_cursor` dari halaman sebelumnya; hanya cursor mode full yang diterima. Hanya tanpa `fg_codes`; bersama `fg_codes` → 422 (U7) |

Query lain → `422` (schema `.strict()`).

### 6.2 Response 200

```json
{
  "status": "success",
  "data": {
    "outlet": { "slug": "outlet-kemang", "code": "KMG", "name": "Outlet Kemang", "type": "RETAIL" },
    "items": [
      { "fg_slug": "tuberose-50ml", "fg_code": "FG-001", "fg_name": "Tuberose 50ml", "qty": 12, "updated_at": "2026-10-03T02:10:00.000Z" },
      { "fg_slug": "vetiver-50ml", "fg_code": "FG-002", "fg_name": "Vetiver 50ml", "qty": 0, "updated_at": null }
    ],
    "last_updated_at": "2026-10-03T02:10:00.000Z",
    "next_cursor": null,
    "server_time": "2026-10-16T08:00:00.000Z"
  }
}
```

| Field | Arti |
|---|---|
| `outlet` | Identitas outlet: `slug`, `code`, `name`, `type`. Tanpa UUID |
| `items[].fg_slug`, `fg_code`, `fg_name` | Identitas FG, sama dengan `slug`/`code`/`name` di katalog finished goods |
| `items[].qty` | Stok saat ini (integer). Nilai ≤ 0 berarti stok tidak tersedia |
| `items[].updated_at` | Waktu tulis terakhir pada baris stok as-of yang menentukan `qty` item ini (`fg_stocks.updated_at` baris itu). Perubahan pada baris bulan lain tidak mengubah nilai ini (A11). `null` bila ERP tidak punya baris as-of untuk FG ini di outlet ini |
| `last_updated_at` | Nilai `updated_at` terbesar dari semua baris as-of di outlet ini, untuk semua FG aktif (termasuk qty ≤ 0), bukan hanya item di halaman ini. Definisinya sama dengan `items[].updated_at`: hanya baris yang menentukan qty saat ini. `null` bila outlet belum punya data stok. ERP menghitung nilai ini pada setiap request, dari snapshot data yang sama dengan `items` di respons itu (§7.2). Bila stok berubah di antara dua halaman, nilai di halaman berikutnya dapat berbeda |
| `next_cursor` | Cursor halaman berikutnya. `null` = halaman terakhir. Selalu `null` bila request memakai `fg_codes` |
| `server_time` | Jam server ERP saat request diproses |

Semua schema respons `.strict()`. Respons tidak berisi `id`, `fg_id`, `location_id`, `period_month`, `qty_before`, atau `updated_by`.

### 6.3 Aturan data

- **P (periode internal)** = hari pertama bulan berjalan UTC saat request diproses.
- **Stok as-of** = untuk setiap FG, baris `fg_stocks` dengan `location_id = outlet.id` dan `period_month <= P` yang paling baru. Baris bulan depan tidak dihitung.
- **FG yang dihitung** = `finish_goods.deleted_at IS NULL`. Status FG (termasuk `DISCONTINUE`) tidak difilter.
- **Outlet** = `outlets.code = {code}` dan `outlets.deleted_at IS NULL`. Lainnya → 404.
- **Tanpa `fg_codes`:** `items` = FG dengan qty as-of > 0.
- **Dengan `fg_codes`:** setiap code dicari di `finish_goods` (`deleted_at IS NULL`). Bila ada code yang tidak ditemukan → 422 (§6.4). Bila semua ditemukan, `items` = semua FG yang diminta. FG tanpa baris as-of → `qty: 0`, `updated_at: null`. FG dengan baris as-of → nilai as-of apa adanya, termasuk qty ≤ 0.
- **Urutan:** `items` urut `fg_slug` naik, dengan dan tanpa `fg_codes`. Urutan input `fg_codes` tidak memengaruhi urutan `items`.
- **Paging tanpa `fg_codes`:** keyset `fg_slug > cursor.slug`. Service mengambil `take + 1` baris untuk menentukan `next_cursor`. Tanpa `count`.
- **Tanpa paging dengan `fg_codes` (U7):** schema menolak `cursor` dan `take` bersama `fg_codes` (422). Respons berisi semua FG yang diminta (maksimal 100) dan `next_cursor: null`.
- Baris dengan `location_id` milik warehouse tidak pernah masuk, karena query memfilter `location_id = outlet.id`.

### 6.4 Error

| Status | `code` | Kapan |
|---|---|---|
| 400 | `INVALID_INPUT` | Sanitizer global (query > 2000 karakter atau null byte), perilaku yang sudah ada |
| 401 | `INTEGRATION_UNAUTHORIZED` | Key salah, revoked, expired |
| 403 | `INTEGRATION_CLIENT_SUSPENDED` / `INTEGRATION_FORBIDDEN_SCOPE` | Client ditangguhkan / client tanpa `integration:outlet-stock:read` |
| 404 | `NOT_FOUND` | Code outlet tidak ada, atau outlet sudah dihapus (soft delete). Pesan: `"Outlet tidak ditemukan"` |
| 422 | `VALIDATION_ERROR` | Param/query tidak valid. Juga code FG tidak dikenal: `details` = `[{ "code": "custom", "path": ["fg_codes"], "message": "FG code tidak dikenal: FG-999, FG-998" }]`, bentuk sama dengan issue Zod. Daftar code di pesan mengikuti urutan input (setelah trim), dipisah `", "`. Daftar berisi semua code yang tidak ditemukan. Duplikat tidak mungkin, karena schema sudah menolaknya |
| 429 | `RATE_LIMIT_EXCEEDED` / `RATE_LIMIT_BLOCKED` | Rate limit yang sudah ada. Endpoint ini memakai kuota per client yang sama dengan katalog |

Urutan pemeriksaan: auth → rate limit → scope → validasi param/query → outlet (404) → code FG (422). Consumer tanpa scope tidak dapat menebak code outlet yang valid dari beda 404/403.

## 7. Implementasi

### 7.1 Lokasi kode

| Bagian | Path | Perubahan |
|---|---|---|
| Product context | `docs/product-context.md` | Perbarui baris Integration API v1: tambah stok outlet saat ini (read-only, snapshot bulanan). Tetap tulis bahwa stok real-time, reservasi, HRIS, IP allowlist, dan webhook tidak termasuk |
| Registry scope | `packages/shared/src/integration/scope.ts` | Tambah `"integration:outlet-stock:read"` |
| Kontrak shared | `packages/shared/src/integration/outlet-stock/outlet-stock.schema.ts` (baru) | `ParamIntegrationOutletStockSchema`, `QueryIntegrationOutletStockSchema`, `ResponseIntegrationOutletStockSchema` (isi `data`) dan `ResponseIntegrationOutletStockItemSchema`, dengan DTO masing-masing. Tanpa Request schema (endpoint GET) |
| Helper `codes` | `packages/shared/src/integration/catalog/catalog.schema.ts` | Ekstrak schema daftar code (aturan §6.1) menjadi helper bersama yang menerima nama field (A14). `codes` katalog dan `fg_codes` memakai helper yang sama. Perilaku dan pesan `codes` tidak berubah |
| Modul BE | `apps/api/src/modules/integration/outlet-stock/outlet-stock.{schema,service,controller,route}.ts` (baru) | `schema` hanya re-export. `service` berisi query (raw SQL berparameter, pola `stock.service.ts` `detail`). Route: `GET /:code/stock` dengan `requireScope("integration:outlet-stock:read")` lalu `validate("param")` dan `validate("query")` |
| Mount | `apps/api/src/modules/integration/integration.routes.ts` | `integrationRoutes.route("/outlets", outletStockRoute)` |
| OpenAPI | `apps/api/src/lib/integration-openapi.ts` → `docs/integration/openapi.v1.json` | Path baru, path param `code` (`required: true`), param `fg_codes`/`take`/`cursor`, respons 200/400/401/403/404/422/429. Schema bernama `IntegrationOutletStockItem` dan `IntegrationOutletStockOutlet`, dengan deskripsi field. Envelope `data` menyertakan `outlet` (`$ref`), `items`, `last_updated_at`, `next_cursor`, `server_time`. Tambah `NOT_FOUND` ke daftar kode error. Koreksi deskripsi `code` outlet katalog (A9). Deskripsi operasi menulis aturan A10 dan A11 |
| README consumer | `docs/integration/README.md` | Bagian baru "Stok outlet": arti "saat ini", data berubah hanya saat import atau adjust manual (A10), koreksi mundur (A11), arti `qty` ≤ 0 dan `updated_at: null`, URL-encode code outlet, langkah bila 404 karena code berubah, contoh `curl`. Perbarui "Belum tersedia di v1" |
| FE label scope | `apps/web/src/features/integration-client/integration-client.labels.ts` | Label `"Stok outlet (baca)"`, deskripsi `"Baca stok finished goods saat ini per outlet"` |
| FE parser OpenAPI | `apps/web/src/features/integration-client/integration-docs.openapi.ts` | `DocParam` menyimpan `in` (`query`/`path`). `DocEndpoint` menyimpan daftar field envelope `data` selain `items`, `next_cursor`, dan `server_time` (A12). Endpoint katalog tetap tampil seperti sekarang |
| FE halaman dokumentasi | `integration-docs.content.ts`, `components/integration-docs.tsx` (atau `integration-docs.parts.tsx`), `integration-docs.samples.ts` | `TAG_SCOPE["outlet-stock"]`, `ENDPOINT_PURPOSE.getOutletStock`, `PARAM_HINTS` untuk `fg_codes` dan `code`, baris 404 di `ERROR_GUIDE`. Tanda "path" pada param `code`. Tabel field envelope. Contoh `curl` cek stok dan catatan "Tes koneksi" (A13). Bagian "sinkronisasi" tetap khusus katalog; tulis bahwa endpoint stok bukan sync |

Modul BE tidak mengimpor `application/outlet/stock/stock.service.ts` (S1). Service menulis query sendiri, sama dengan preseden katalog. Perhitungan P memakai fungsi lokal kecil di modul, atau helper `lib/` bila plan menemukan fungsi itu business-agnostic.

### 7.2 Query service (garis besar)

1. Cari outlet: `prisma.outlet.findFirst({ where: { code, deleted_at: null }, select: { id, slug, code, name, type } })`. Tidak ada → `NotFoundError("Outlet tidak ditemukan")`.
2. Bila `fg_codes` ada: `prisma.finishGood.findMany({ where: { code: { in }, deleted_at: null }, select: { id, code } })`. Code yang tidak kembali → `ValidationError` 422 (§6.4).
3. Ambil `server_time = new Date()` sebelum query data.
4. Query item (raw SQL, tagged template):
   - CTE `latest`: `DISTINCT ON (s.fg_id)` dari `fg_stocks s` dengan `s.location_id = ${outlet.id}`, `s.period_month <= ${P}`, `ORDER BY s.fg_id, s.period_month DESC`.
   - Tanpa filter: `latest JOIN finish_goods f (deleted_at IS NULL) WHERE l.qty > 0`.
   - Dengan filter: `finish_goods f WHERE f.id IN (${Prisma.join(ids)}) LEFT JOIN latest l`, `COALESCE(l.qty, 0)`.
   - Tanpa filter: keyset `f.slug > ${cursor.slug}` bila ada cursor, `ORDER BY f.slug ASC LIMIT ${take + 1}`.
   - Dengan filter: `ORDER BY f.slug ASC`, tanpa keyset dan tanpa `LIMIT` (jumlah baris = jumlah `fg_codes`, maksimal 100).
5. Query `last_updated_at`: `MAX(updated_at)` dari `latest` yang join FG aktif. Langkah 4 dan 5 jalan dalam satu read transaction: `prisma.$transaction([itemsQuery, lastUpdatedQuery], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead })`. Pada `RepeatableRead`, PostgreSQL memberi satu snapshot untuk semua statement di transaction. Jadi, `items` dan `last_updated_at` dalam satu respons selalu berasal dari data yang sama. Transaction ini tidak menulis data.
6. Tanpa filter: bentuk `next_cursor` dengan `encodeIntegrationCatalogCursor({ mode: "full", slug })`. Dengan filter: `next_cursor = null`.

Tipe baris raw SQL eksplisit. Tanpa `$queryRawUnsafe`. Tanpa N+1.

### 7.3 Database

Tidak ada perubahan model, index, atau migration. Plan memeriksa rencana query langkah 4 dengan `EXPLAIN` pada data seed. Bila index `[period_month, location_id, fg_id]` tidak dipakai, plan berhenti dan membawa temuan ke user sebelum menambah index.

## 8. Pengujian

Mengikuti `docs/conventions/testing-policy.md`. BE TDD wajib. FE TDD untuk logika dan kontrak. Halaman dokumentasi diverifikasi di browser.

| Layer | Cakupan |
|---|---|
| `@erp/shared` | Param: `code` kosong dan > 50 karakter ditolak. Query: aturan `fg_codes` (kosong, duplikat, > 100 item, batas total 1900 lulus dan 1901 ditolak, item dengan spasi di-trim), batas `take`, cursor rusak, cursor mode incremental ditolak, `fg_codes` bersama `cursor` atau `take` ditolak (U7), key query asing ditolak. Respons `.strict()` menolak field ekstra (`id`, `period_month`). Registry scope berisi scope baru. Test `codes` katalog tetap lulus |
| BE integration route | Key tanpa scope stok (hanya katalog) → 403. Tanpa key → 401. Code outlet tidak ada / outlet dihapus → 404. Tanpa filter: hanya qty > 0; FG terhapus tidak ikut; baris warehouse dengan FG sama tidak ikut; baris bulan depan tidak dipakai; baris bulan lalu dipakai bila bulan ini kosong. Dengan `fg_codes`: FG tanpa data → `qty 0`, `updated_at null`; FG qty ≤ 0 tampil dengan nilai asli; code tidak dikenal atau FG terhapus → 422 dan `details` menyebut code itu dalam urutan input. Dengan `fg_codes` (mis. `fg_codes=Z,A`): satu respons berisi kedua FG urut slug, `next_cursor: null`; `fg_codes` bersama `take` atau `cursor` → 422. Paging tanpa filter: `take=1` berjalan sampai `next_cursor = null` tanpa duplikat dan tanpa item terlewat. Koreksi baris bulan lama saat bulan yang lebih baru sudah punya baris tidak mengubah `qty`, `updated_at`, dan `last_updated_at` (A11). `last_updated_at` di setiap halaman sama dengan `MAX(updated_at)` baris as-of saat request; adjust stok di antara dua halaman mengubah nilai di halaman berikutnya. Respons lolos parse schema `.strict()`. Code outlet dengan karakter yang perlu URL-encode diterima |
| BE OpenAPI | Test drift lulus setelah generate ulang. Test struktural: path baru, path param `required: true`, semua `$ref` ter-resolve |
| FE | Test parser (TDD): `in` param terbaca; field envelope endpoint stok terbaca; endpoint katalog tanpa field envelope tambahan. `integration-docs.test.ts` lulus (endpoint, param, dan status baru punya teks). Typecheck lulus dengan label scope baru. Verifikasi browser: halaman dokumentasi menampilkan endpoint stok dengan scope yang benar, tanda path param, dan field envelope; form client menampilkan checkbox scope baru |

Test DB/Redis memakai slot test yang ditetapkan controller (`.claude/CLAUDE.md` "Shared test resources").

## 9. Acceptance criteria

1. Admin memberi scope `integration:outlet-stock:read` ke client lewat form client di ERP web.
2. `curl -H "Authorization: Bearer erp_..." /api/integration/v1/outlets/KMG/stock` mengembalikan stok as-of outlet `KMG` sesuai §6.2–§6.3.
3. `?fg_codes=FG-001,FG-002` mengembalikan tepat dua item dalam satu respons, dengan `next_cursor: null`. FG tanpa data stok muncul dengan `qty 0`. `fg_codes` bersama `take` atau `cursor` → 422.
4. Code FG tidak dikenal → 422 yang menyebut code itu. Code outlet tidak dikenal → 404. Client tanpa scope → 403.
5. Client yang hanya punya `integration:catalog:read` tetap dapat memanggil katalog dan tidak dapat memanggil stok.
6. `docs/integration/openapi.v1.json` memuat endpoint baru. Test drift dan test struktural lulus. Halaman dokumentasi admin menampilkan endpoint baru.
7. `docs/product-context.md` dan `docs/integration/README.md` menjelaskan capability baru dan batasan snapshot bulanan.
8. Semua test di §8 lulus. Suite `api`, `web`, dan `shared` yang terdampak tidak regresi. Gate `check` dan `gate` lulus.

## 10. Risiko dan hal terbuka

| Risiko | Mitigasi |
|---|---|
| Stok tidak live; penjualan outlet tidak mengurangi stok ERP | Diterima user (U3). README dan OpenAPI menulis batasan ini (A10). Consumer membaca `last_updated_at` |
| Koreksi mundur tidak mengubah stok saat ini bila bulan yang lebih baru sudah punya baris | Perilaku as-of ERP yang sudah ada (A11). README menulisnya |
| Admin mengubah `Outlet.code`; consumer dengan code lama mendapat 404 | Koreksi deskripsi OpenAPI (A9). README menyarankan consumer menyimpan `slug` dari katalog outlet dan mengambil code terbaru dari katalog bila mendapat 404 |
| Zona waktu: P memakai bulan UTC. Pada tanggal 1 jam 00:00–06:59 WIB, P masih bulan sebelumnya. Data bulan baru yang sudah di-import belum terbaca selama ±7 jam | Sama dengan perilaku view stok outlet di ERP web. Perubahan zona waktu butuh keputusan lintas modul, di luar spec ini |
| Client dengan scope dapat membaca stok semua outlet | Sesuai desain (non-goal). Batas akses per outlet butuh spec tersendiri |
| Query lambat bila data stok outlet sangat besar | Plan memeriksa `EXPLAIN` (§7.3). Paging membatasi ukuran respons |

## 11. SOP Compliance — Backend (`docs/conventions/sop-design-rules.md`)

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | Schema di `packages/shared/src/integration/outlet-stock/outlet-stock.schema.ts`. `outlet-stock.schema.ts` di BE hanya `export *` |
| Schema 4-pair + Iron Law (R005) | yes | Param, Query, Response (+ item) dengan DTO. Request N/A karena endpoint GET tanpa body. Tanpa `RequestCreate*`/`RequestUpdate*` |
| Mutation handler logActivity (R002) | N/A | Endpoint hanya GET; tidak ada mutasi |
| ≥2 mutations → $transaction (R003) | N/A | Tidak ada mutasi. `$transaction` di §7.2 hanya untuk snapshot baca yang konsisten |
| Single mutation try/catch (R007) | N/A | Tidak ada mutasi |
| ApiResponse not c.json (R004) | yes | Controller memakai `sendSuccess(c, data, 200)` |
| Route default export (R006) | yes | `outlet-stock.route.ts` `export default` instance Hono |
| DB-isolation — only service touches prisma (D1) | yes | Hanya `outlet-stock.service.ts` mengimpor `config/prisma` |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | route → controller → service → schema. Suffix file yang disetujui. Tidak mengimpor `application/outlet/stock/stock.service.ts` (S1). Helper di `lib/` (bila ada) tanpa import modul (B1) |
| Index design (backend-database) | yes | Tanpa kolom atau index baru. Query memakai index `fg_stocks [period_month, location_id, fg_id]`, `outlets.code` unique, `finish_goods.code`. Plan memeriksa `EXPLAIN` |
| Raw SQL safety (backend-service §B) | yes | Tagged template berparameter, `Prisma.join` untuk daftar id, tipe baris eksplisit, tanpa `$queryRawUnsafe`, tanpa identifier dinamis |
| HTTP status codes (backend-controller-routes) | yes | 200 read; 401/403 auth/scope; 404 outlet; 422 validasi dan code FG tidak dikenal; 429 rate limit (§6.4) |
| Type safety — no any, Record<string, any>, bare Function (R001) | yes | DTO dari shared, tipe baris raw SQL eksplisit, `Hono<{ Variables: { integrationClient: IntegrationClientContext } }>` |
| No z.coerce.* — strict contract + shared validated boundary helpers (R009/F007) | yes | `take` memakai `zQueryNumber`; tanggal respons memakai `zDate` |
| Testing — unit + integration (backend-testing) | yes | §8: schema shared, route integration via `app.request()` dengan Postgres dan Redis nyata, OpenAPI drift |
| Import pipeline (backend-import-pipeline) | N/A | Tidak ada import file |
| Export CSV (backend-export-csv) | N/A | Tidak ada export |

## 12. SOP Compliance — Frontend (`docs/conventions/frontend-sop-design-rules.md`)

Perubahan FE terbatas pada label scope, parser OpenAPI, dan halaman dokumentasi integrasi yang sudah ada. Tidak ada service, query, hook, atau route baru.

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | yes | Label memakai `Record<IntegrationScopeDTO, …>`; `TAG_SCOPE` memakai `IntegrationScopeDTO` |
| Return type `unknown` — use specific DTO (F006) | N/A | Tidak ada service atau fungsi baru yang mengembalikan data API |
| Mutation-hook naming (F002) | N/A | Tidak ada hook mutasi baru |
| Component ≤400 lines (F003, advisory) | yes (advisory) | Perubahan `integration-docs.tsx` kecil. Plan memeriksa jumlah baris. Bila > 400, plan memindah bagian baru ke `integration-docs.parts.tsx` |
| useMutation explicit generic (F004) | N/A | Tidak ada `useMutation` baru |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | yes | Scope dari `@erp/shared/integration/scope`. Dokumentasi dibaca dari `openapi.v1.json` yang di-generate, bukan salinan |
| No z.coerce.* — strict contract, FE converts at form boundary (F007, BLOCKING) | yes | Tidak ada schema baru dengan coercion |
| No cross-feature .service.ts import (FS1) | yes | Perubahan tetap di feature `integration-client` |
| Layer direction (FL1-FL3) | yes | Content/labels/parser → components, arah yang sudah ada |
| Leaf-prefix naming (FN1) | yes | Tidak ada file baru di FE |

## 13. Amandemen (2026-10-16) — 503 saat pool DB penuh (#134)

Keputusan user: opsi 2 dari issue #134 ("oke jadi opsi 2"). Dasar: bukti k6 (`docs/superpowers/reviews/2026-10-16-integration-outlet-stock-perf-k6.md`) dan probe Prisma 7.9.1 + adapter-pg: transaction yang tidak mendapat koneksi pool dalam `maxWait` gagal dengan `PrismaClientKnownRequestError` kode `P2028`.

- Bila read transaction di §7.2 gagal dengan `P2028`, endpoint mengirim **503**, `code: "INTEGRATION_BUSY"`, header `Retry-After: 1`. Error lain tetap seperti sebelumnya.
- `ServiceUnavailableError` mendapat parameter opsional `retryAfterSeconds`. `errorHandler` mengirim header `Retry-After` bila nilai itu ada. Pemakaian yang sudah ada (exchange rate) tidak berubah.
- Helper `isPrismaTransactionStartTimeout(err)` di `lib/prisma-errors.ts` (kode `P2028`).
- OpenAPI operasi stok mendapat respons 503 dengan header `Retry-After`. Daftar kode error mendapat `INTEGRATION_BUSY`. README tabel Error dan halaman dokumentasi (tab Error) mendapat baris 503.
- Tidak mengubah semantik data, query, atau transaction. Ukuran pool tidak berubah.
