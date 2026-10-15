# Integrasi — Shared API untuk Aplikasi Internal (Fondasi + Pilot Katalog) (Design)

**Date:** 2026-10-15
**Branch:** `feature/internal-integration-api`
**Base:** `main` @ `f855e6f1`
**Status:** Draft — menunggu review user
**Scope:** Fondasi API server-to-server untuk aplikasi internal (POS, Ecommerce, kemudian HRIS) + endpoint pilot read-only katalog FG dan outlet + halaman admin pengelolaan client/API key.
**Domain sources:** [`docs/product-context.md`](../../product-context.md)
**Follow-up spec (terpisah, belum dirancang):** domain Sales (penerimaan transaksi penjualan dari POS/Ecommerce); integrasi HRIS.

---

## 1. Ringkasan

ERP saat ini hanya melayani user manusia (PASETO access token + `requireActive` + `requirePerm` di `/api/app/*`). Spec ini menambah **jalur kedua yang terisolasi** untuk aplikasi internal lain:

- Namespace baru `/api/integration/v1/*`, hanya menerima **API key per client**, tidak pernah token user.
- Client dan key dikelola admin lewat halaman **Administrasi → Integrasi API** (`/integration-client`).
- Scope client berasal dari registry tersendiri di `@erp/shared`, terpisah dari permission user.
- Kontrak wire tetap di `@erp/shared` (Zod), dan **OpenAPI 3.1** di-generate dari Zod untuk consumer non-TS (POS = Go).
- Pilot: `GET /catalog/finished-goods` dan `GET /catalog/outlets` (read-only, full + incremental sync).

## 2. Keputusan yang Dikunci Saat Brainstorming

| # | Keputusan | Alasan |
|---|---|---|
| D1 | Spec ini = **fondasi + pilot read-only**. Domain Sales (write) di spec terpisah | User: "setup shared api dulu"; ERP belum punya model transaksi penjualan (`FGStock` per bulan, `FGIssuance` agregat bulanan) |
| D2 | Pilot: katalog FG **dan** outlet | User memilih opsi 3; keduanya prasyarat POS/Ecommerce sebelum kirim penjualan |
| D3 | Pemanggil = **server-to-server saja** (backend POS Go, backend Ecommerce TS) | User; secret tidak tersebar ke device |
| D4 | Autentikasi = **API key opaque per client** (pendekatan A). OAuth client-credentials & HMAC ditolak | Paling sederhana untuk Go/TS, revoke seketika; desain tabel tidak menghalangi upgrade ke OAuth nanti |
| D5 | **Tanpa IP allowlist** di fase ini | API membaca IP dari socket (`getConnInfo`); topologi proxy production belum diketahui → allowlist bisa salah tolak/loloskan. Ditunda sampai topologi jelas |
| D6 | **Domain bukan kontrol akses**; hanya label identitas di admin | `Origin`/`Host` diisi pemanggil sendiri pada request server-to-server — bisa dipalsukan |
| D7 | Client integrasi **tidak** memakai `Account`/`Position` | `Account` punya password/status/`is_system` bypass; mencampur mesin & manusia berisiko token POS menembus `/api/app/*` |
| D8 | Kelola client/key lewat **halaman admin ERP** | User memilih opsi 1 |
| D9 | Response katalog = **subset** `ResponseFGSchema`/`ResponseOutletSchema` (identitas `slug` + `code`, tanpa UUID `id`) | User: ikuti yang sudah ada di DB/ERP; DTO publik ERP tidak mengekspos `id` |
| D10 | Full dan incremental sync = **keyset cursor** (`{ items, next_cursor }`); full by `slug`, incremental by `(updated_at, slug)` | Offset menggeser record saat ada update/delete di tengah paging; record terlewat atau terhapus di consumer (direvisi R2, §19) |
| D11 | Hash key = **SHA-256** (bukan bcrypt/argon2) | Secret 256-bit acak tidak dapat di-brute-force; hash lambat per request hanya membuang CPU |
| D12 | Maks **2 key aktif** per client | Rotasi tanpa downtime (buat baru → deploy → revoke lama) |
| D13 | Rate limit per client (bukan per IP) untuk `/api/integration/*`; global IP limiter tidak menghitung prefix ini | Sync POS tidak boleh memblokir dirinya / client lain di IP yang sama |
| D14 | Tanpa AI/TypeSafe | Jalur auth/sync deterministik; tidak ada kebutuhan penilaian semantik |

## 3. Non-Goals

- Domain Sales / endpoint write apa pun; pengurangan stok real-time.
- Integrasi HRIS.
- IP allowlist, mTLS, OAuth client-credentials, request signing (HMAC).
- Webhook / push dari ERP ke aplikasi lain.
- Rate limit per client yang bisa diatur di UI (nilai dari env).
- Endpoint kategori/unit FG terpisah.
- Log pemakaian per request (tabel usage) — cukup `last_used_*` + request logger.
- Generate/publish SDK Go/TS dari ERP; tim consumer generate sendiri dari OpenAPI.
- Hard delete client/key.

## 4. Arsitektur

```
/api/auth/*                       → login user (tidak berubah)
/api/app/*                        → user PASETO + requireActive + requirePerm (tidak berubah)
  └─ /integration-clients/*       → BARU: admin kelola client & key (permission user)
/api/integration/v1/*             → BARU: hanya API key client
  ├─ GET /catalog/finished-goods  (scope integration:catalog:read)
  └─ GET /catalog/outlets         (scope integration:catalog:read)
```

**Isolasi kredensial (wajib diuji):**
- Token PASETO user di `/api/integration/*` → `401` (gagal parse format key).
- API key di `/api/app/*` → `401` (gagal `decryptAccess`, perilaku `authenticate` yang sudah ada).

**Lokasi kode:**

| Bagian | Path |
|---|---|
| Kontrak shared | `packages/shared/src/integration/` — `scope.ts` (registry scope), `client/client.schema.ts` (admin), `catalog/fg/fg.schema.ts`, `catalog/outlet/outlet.schema.ts`, `catalog/catalog.query.ts` (query + cursor) |
| Permission user | `packages/shared/src/rbac/permissions.ts` → `CATALOG.system.integrationRead/integrationManage` |
| Utilitas kriptografi key (business-agnostic) | `apps/api/src/lib/integration-key.ts` — generate, parse format, hash |
| Middleware | `apps/api/src/middleware/integration-auth.ts` (`authenticateIntegration`), `apps/api/src/middleware/integration-scope.ts` (`requireScope`). Lookup DB lewat `apps/api/src/modules/integration/auth/integration-auth.service.ts` (preseden: `middleware/rate.limit.ts` memanggil `modules/auth/auth.service.ts`) sehingga hanya service yang menyentuh Prisma |
| Rate limiter | `apps/api/src/middleware/rate.limit.ts` — tambah opsi `skip` + `identify` (identitas per client) |
| Modul integrasi (consumer-facing) | `apps/api/src/modules/integration/` — `integration.routes.ts` (mount v1), `catalog/fg/fg.{schema,service,controller,route}.ts`, `catalog/outlet/outlet.{schema,service,controller,route}.ts` |
| Modul admin | `apps/api/src/modules/application/integration-client/integration-client.{schema,service,controller,route}.ts` |
| Mount | `apps/api/src/app.ts` → `.route("/api/integration/v1", integrationRoutes)`; `app.routes.ts` → `/integration-clients` |
| OpenAPI | `apps/api/scripts/integration-openapi.ts` → `docs/integration/openapi.v1.json`; script `integration:openapi` |
| Dokumentasi consumer | `docs/integration/README.md` |
| Frontend | `apps/web/src/features/integration-client/` + `apps/web/src/app/(application)/integration-client/{index,$code}.tsx` (leaf sama dengan modul BE `application/integration-client` agar lolos `module-parity`) |

Struktur modul integrasi di luar `modules/application/` karena tidak berada di bawah `authenticate` + `requireActive` user (sejajar `modules/auth/`). Catalog service melakukan query Prisma sendiri (S1: tidak mengimpor `fg.service`/`outlet.service`).

## 5. Data Model

### 5.1 Prisma

```prisma
enum IntegrationClientStatus {
  ACTIVE
  SUSPENDED
}

model IntegrationClient {
  id          String                  @id @default(uuid())
  code        String                  @unique @db.VarChar(40)   // ^[a-z0-9_]+$, immutable
  name        String                  @db.VarChar(100)
  domain      String?                 @db.VarChar(255)          // label identitas, BUKAN kontrol akses
  description String?
  scopes      String[]
  status      IntegrationClientStatus @default(ACTIVE)
  created_by  String                  @db.VarChar(100)
  updated_by  String?                 @db.VarChar(100)
  created_at  DateTime                @default(now())
  updated_at  DateTime                @updatedAt

  api_keys IntegrationApiKey[]

  @@index([status, name])
  @@index([updated_at])
  @@map("integration_clients")
}

model IntegrationApiKey {
  id           String    @id @default(uuid())
  client_id    String
  key_prefix   String    @unique @db.VarChar(16)   // bagian publik, mis. "k7f3a9c2"
  key_hash     String    @unique @db.Char(64)      // sha256 hex dari secret
  label        String    @db.VarChar(100)
  expires_at   DateTime?
  revoked_at   DateTime?
  revoked_by   String?   @db.VarChar(100)
  last_used_at DateTime?
  last_used_ip String?   @db.VarChar(64)
  created_by   String    @db.VarChar(100)
  created_at   DateTime  @default(now())

  client IntegrationClient @relation(fields: [client_id], references: [id], onDelete: Restrict)

  @@index([client_id, revoked_at])
  @@map("integration_api_keys")
}
```

Migration: `apps/api/prisma/migrations/<timestamp>_integration_clients/`.

**Index yang dipakai query catalog (sudah ada / perlu):**
- `finish_goods`: `@@index([updated_at])` ada. Keyset `(updated_at, slug)` → tambah `@@index([updated_at, slug])`.
- `outlets`: `@@index([updated_at])` ada. Tambah `@@index([updated_at, slug])`.
- Full sync memfilter `deleted_at IS NULL` + `ORDER BY updated_at, slug` → `@@index([deleted_at, updated_at])` pada outlet sudah ada; FG memakai `@@index([deleted_at])` + index baru di atas. Plan memverifikasi rencana query dengan `EXPLAIN` pada data seed.

### 5.2 Format API key

```
erp_<prefix>_<secret>
prefix = 8 karakter [a-z0-9] acak (unik, disimpan plaintext)
secret = 32 byte acak → base64url tanpa padding (43 karakter)
```
- DB menyimpan `key_prefix` + `sha256(secret)` (hex). Plaintext dikembalikan **sekali** di response create.
- Parse format gagal → `401` tanpa query DB.
- Lookup memakai `key_hash` (unik). Perbandingan prefix setelahnya memastikan key yang dicocokkan sesuai prefix yang dikirim.

### 5.3 Registry scope (`@erp/shared/integration/scope`)

```ts
export const INTEGRATION_SCOPES = ["integration:catalog:read"] as const;
export type IntegrationScope = (typeof INTEGRATION_SCOPES)[number];
```
Registry ini sumber tunggal untuk validasi `scopes[]` di admin dan untuk `requireScope`. Tidak digabung dengan `PermissionKey` user.

## 6. Alur Request `/api/integration/v1/*`

```
global: requestId, secureHeaders, cors, compress, requestLogger, timeout, sanitizer
global IP rateLimiter     ← tidak menghitung prefix /api/integration/ (block check tetap berlaku)
authenticateIntegration   ← BARU
integrationRateLimit      ← BARU, identitas = client.code
requireScope(scope)       ← BARU
validate("query", ...) → controller → service
```

### 6.1 Registry key & `authenticateIntegration`
- **Registry:** Redis hash `integration:auth-registry:<gen>` berisi semua key **belum di-revoke** (semua status client): field = `sha256(secret)`, value = `{ keyId, prefix, expiresAt, client: { id, code, status, scopes } }`, plus field penanda `__built`. Ditulis atomik (`MULTI`: `DEL` + `HSET` + `EXPIRE 60`). Bila registry generasi terkini belum ada, dibangun ulang dari DB (`integration_api_keys` `revoked_at IS NULL` join client; jumlah baris kecil).
- **Lookup:** baca `gen` lalu `HMGET registry(gen) __built <hash>`. Belum dibangun → bangun dari DB untuk `gen` itu. Field tidak ada → key tidak dikenal (**tanpa query DB**). Redis tidak tersedia → cabang `unavailable` membaca DB per hash, **tetapi lihat §21**: dalam praktik Redis adalah dependensi keras aplikasi (limiter global memakainya di setiap request), sehingga cabang ini jarang tercapai.
- `authenticateIntegration`:
  1. Header `Authorization: Bearer erp_<prefix>_<secret>`; format tidak valid → `401 INTEGRATION_UNAUTHORIZED`.
  2. Lookup registry. Tidak ada / prefix tidak cocok / `expiresAt <= now` (waktu request) → `401 INTEGRATION_UNAUTHORIZED`, pesan generik `"Invalid API key"`; alasan rinci hanya di log server. Revoked = tidak ada di registry.
  3. `client.status = SUSPENDED` → `403 INTEGRATION_CLIENT_SUSPENDED`.
  4. `c.set("integrationClient", { id, code, scopes, keyId })`.
  5. `last_used_at`/`last_used_ip`: Redis `SET integration:key-used:<keyId> 1 NX EX 60`; bila berhasil, update DB fire-and-forget dengan `.catch` yang me-log error. `last_used_ip` = `getConnInfo` (di belakang proxy berisi IP proxy — dicatat di README).

### 6.2 Konsistensi — generation counter (F2)
- Counter global `integration:auth-gen` (tanpa TTL). Setiap mutasi admin yang memengaruhi otorisasi — **buat key**, revoke key, suspend/activate, ubah client (termasuk `scopes`) — menjalankan `INCR` **setelah transaksi DB commit**.
- Registry selalu ditulis di bawah generasi yang dibaca sebelum query DB. Penulis terlambat (membaca DB sebelum commit admin) menulis ke generasi lama yang tidak dibaca lagi → revoke/suspend/scope berlaku pada request berikutnya; key baru langsung dapat dipakai.
- Bila `INCR` gagal, error di-log; batas atas status basi = TTL registry 60 s.

### 6.3 Rate limit (direvisi R2, §19)
- `rate.limit.ts` mendapat opsi `skip(c): boolean | Promise<boolean>` yang dievaluasi **sebelum block check**, dan `identify(c)`.
- Global IP limiter memakai `skip: isVerifiedIntegrationRequest`: dilewati **hanya** untuk request `/api/integration/` yang key-nya ada di registry, prefix cocok, client `ACTIVE`, dan belum expired. Key palsu, key milik client suspended, dan request tanpa key tetap dihitung limiter global per IP yang ada (Lua atomik, TTL selalu terpasang; block key `SET EX`). Key sah tidak dapat diblokir oleh penyerang yang berbagi IP/proxy; user web tetap dihitung per akun (`rateLimitIdentity`), sehingga block berbasis IP akibat key palsu tidak mengenai mereka.
- `integrationRateLimit` (setelah auth): namespace `integration`, identitas `client:<code>`, default `INTEGRATION_RATE_LIMIT_PER_MIN=600`, tanpa temporary block. Melebihi → `429 RATE_LIMIT_EXCEEDED` + `Retry-After`. Diuji di level fungsi (limiter di-skip pada `NODE_ENV=test`).
- Tidak ada bucket kegagalan auth terpisah (dihapus pada R2).

### 6.4 `requireScope(scope: IntegrationScope)`
`integrationClient.scopes` tidak mengandung scope → `403 INTEGRATION_FORBIDDEN_SCOPE`.

### 6.5 Format respons & error
- Sukses via `sendSuccess`: `{ "status": "success", "data": ... }`.
- Error via `errorHandler` yang ada: `{ success: false, error, message, code, requestId }`. Kode stabil baru: `INTEGRATION_UNAUTHORIZED`, `INTEGRATION_CLIENT_SUSPENDED`, `INTEGRATION_FORBIDDEN_SCOPE`; reuse `RATE_LIMIT_EXCEEDED`, `VALIDATION_ERROR` (sudah ada; validasi query/body = `422`, default `validate()` ERP).
- Versi di path (`v1`). Perubahan aditif (field/endpoint baru) tetap `v1`; breaking → `v2` dengan `v1` dipertahankan selama masa transisi. Consumer wajib mengabaikan field tak dikenal (ditulis di README).

## 7. Endpoint Katalog (pilot)

### 7.1 Query (`QueryIntegrationCatalogSchema`)

| Param | Tipe | Aturan |
|---|---|---|
| `updated_since` | ISO-8601 date-time | opsional; mengaktifkan mode incremental |
| `cursor` | string base64url | dari `next_cursor`; mode cursor (full/incremental) harus cocok dengan ada/tidaknya `updated_since`, selain itu → `422` |
| `take` | `zQueryNumber` int 1–500, default 100 | kedua mode |
| `codes` | daftar `code` dipisah koma, 1–100 item, unik | kedua mode; filter `code IN (...)` (kebutuhan Ecommerce: beberapa SKU sekaligus) |
| `search` | string 1–100 | kedua mode; `code` atau `name` mengandung (case-insensitive) |

Tidak ada `z.coerce` (R009). Cursor = base64url dari JSON `{ "m": "full", "s": "<slug>" }` atau `{ "m": "inc", "u": "<updated_at ISO>", "s": "<slug>" }`, divalidasi Zod saat decode; rusak → `422 VALIDATION_ERROR` (decode cursor dilakukan di schema query).

### 7.2 Mode

| Mode | Filter | Urutan | Response `data` |
|---|---|---|---|
| Full (tanpa `updated_since`) | `deleted_at IS NULL` | `slug asc`, keyset `slug > cursor` | `{ items, next_cursor, server_time }` |
| Incremental (`updated_since`) | `updated_at > updated_since` **termasuk soft-deleted** (tombstone) | `updated_at asc, slug asc`, keyset `(updated_at, slug) > cursor` | `{ items, next_cursor, server_time }`; `next_cursor = null` = halaman terakhir |

Kedua mode mengambil `take + 1` baris untuk menentukan `next_cursor` tanpa `count`. Record yang dihapus/di-update di tengah full sync tidak menggeser record lain.

### 7.3 Item FG (`ResponseIntegrationFGSchema = ResponseFGSchema.pick(...).strict()`)

`slug`, `code`, `name`, `gender` (`GENDER`), `status` (`FG_STATUS`, semua status dikirim), `size: number|null`, `category: string|null`, `unit: string|null`, `description: string|null`, `is_others`, `created_at`, `updated_at`, `deleted_at`.

**Tidak diekspos:** `id`, `updated_by`, `forecast_group`, `forecast_param`, recipe/stock/issuance.

### 7.4 Item outlet (`ResponseIntegrationOutletSchema = ResponseOutletSchema.pick(...).strict()`)

`slug`, `code`, `name`, `type` (`OUTLET_TYPE`), `phone`, `address`, `latitude: number|null`, `longitude: number|null`, `created_at`, `updated_at`, `deleted_at`.

**Tidak diekspos:** `id`, `updated_by`, `supplies`.

### 7.5 Kontrak sinkronisasi, keterbatasan & verifikasi
- **Replay window (F3):** `updated_at` diisi saat statement dijalankan, sedangkan transaksi bisa commit belakangan (terpanjang saat ini `fg.service.ts` timeout 120 s). Consumer **wajib** memakai watermark berbasis waktu server (§7.6) dan melakukan upsert idempoten per `slug`. Invarian: setiap transaksi yang menulis `finish_goods`/`outlets` harus ber-timeout < 5 menit; menaikkan timeout di atas itu wajib menaikkan replay window di README.
- **Penghapusan permanen (F4):** penonaktifan barang memakai `status` (mis. `DISCONTINUE`) dan tetap terlihat. Soft delete muncul sebagai tombstone di incremental. Purge trash (`fg.service.ts` `DELETE FROM finish_goods`, `outlet.service.ts` `deleteMany`) menghapus row permanen sehingga **tidak** terlihat di incremental. Consumer **wajib** full sync minimal setiap 24 jam dan merekonsiliasi: record lokal yang tidak ada di full sync dinonaktifkan/dihapus — **hanya** setelah seluruh halaman satu run berhasil (`next_cursor = null`), dan **tidak pernah** dari hasil yang difilter `codes`/`search`. Record yang dibuat di tengah run dengan slug sebelum cursor terambil oleh incremental berikutnya karena watermark full sync = `server_time` halaman pertamanya (§7.6), bukan dihapus (belum ada di lokal). Batas konsistensi penghapusan permanen = interval full sync.
- **Rename kategori/unit** tidak menaikkan `updated_at` FG → diperbaiki oleh full sync berkala yang sama.
- **Harga jual tidak tersedia:** ERP tidak memiliki harga jual FG; harga tetap dimiliki Ecommerce.
- Plan wajib memverifikasi (grep + test) bahwa tidak ada jalur raw SQL `UPDATE` yang mengubah `finish_goods`/`outlets` tanpa memperbarui `updated_at`; temuan diputuskan bersama user sebelum lanjut.

### 7.6 Protokol watermark (R3-F1)
- Setiap halaman katalog menyertakan `server_time` (ISO-8601, jam server ERP saat request diproses).
- Consumer menyimpan `server_time` **halaman pertama** sebuah run sebagai calon watermark `W`. Run berikutnya (incremental) memakai `updated_since = W − 5 menit`. Watermark **tidak pernah** diturunkan dari `max(updated_at)` hasil sync.
- Watermark baru disimpan hanya setelah run selesai (`next_cursor = null`). Run kosong tetap memajukan watermark ke `W`. Run gagal di tengah: watermark lama dipertahankan dan run diulang dari awal.
- Urutan full sync: semua halaman → rekonsiliasi (§7.5) → watermark = `W(full)` → incremental berikutnya dari `W(full) − 5 menit`. Record yang dibuat/diubah selama full sync memiliki `updated_at ≥ W(full) − durasi transaksi` sehingga tertangkap.
- Memakai jam server menghindari clock skew consumer; `updated_at` juga dicap oleh server aplikasi ERP.

## 8. Admin API (`/api/app/integration-clients`)

| Method & path | Permission | Perilaku |
|---|---|---|
| `GET /` | `system:integration:read` | list `page/take/total`, filter `status`, `search` (code/name) |
| `GET /:code` | read | detail + daftar key (`key_prefix`, `label`, `expires_at`, `revoked_at`, `last_used_*`, `created_*`, status turunan `ACTIVE/EXPIRED/REVOKED`). **Hash tidak pernah dikirim** |
| `POST /` | `system:integration:manage` | `code`, `name`, `domain?`, `description?`, `scopes[]` (≥1, dari registry). Duplikat `code` → `400` (P2002, standar proyek). `201` |
| `PUT /:code` | manage | `name/domain/description/scopes` (`.partial()`); `code` immutable. Invalidate cache bila `scopes` berubah |
| `POST /:code/suspend`, `POST /:code/activate` | manage | idempotent; invalidate cache |
| `POST /:code/keys` | manage | `label`, `expires_at?` (harus di masa depan). Cek ≤2 key aktif di dalam `$transaction` dengan lock baris client (`SELECT ... FOR UPDATE`) untuk mencegah TOCTOU; melebihi → `409`. Response `201` berisi `api_key` plaintext **sekali** |
| `POST /:code/keys/:prefix/revoke` | manage | set `revoked_at/by`; sudah revoked → `409`; invalidate cache. Tidak dapat dibatalkan |

- Semua mutasi memanggil `logActivity` (CREATE/UPDATE). Deskripsi memuat `code` client dan `key_prefix`, **tidak pernah** secret/hash.
- Kontrak: `packages/shared/src/integration/client/client.schema.ts` dengan 4 pasangan (`RequestIntegrationClient`, `ResponseIntegrationClient`, `QueryIntegrationClient`, `ParamIntegrationClient`) + skema key (`RequestIntegrationApiKey`, `ResponseIntegrationApiKey`, `ParamIntegrationApiKey`). Response create key = `ResponseIntegrationApiKeySchema.extend({ api_key })` didefinisikan di file yang sama sebagai `ResponseIntegrationApiKeyCreatedSchema`.

## 9. Frontend

- **RBAC:** `CATALOG.system.integrationRead` (`system:integration:read`) dan `integrationManage` (`system:integration:manage`); `is_system` tetap bypass.
- **Sidebar:** grup **Administrasi** → item "Integrasi API" (`/integration-client`, ikon `PlugZap` lucide), gate `integrationRead`.
- **Route:** `integration-client/index.tsx` (list) dan `integration-client/$code.tsx` (detail), `beforeLoad: requirePermission(...)`, loader `ensureQueryData`.
- **Feature** `apps/web/src/features/integration-client/`: `integration-client.service.ts`, `integration-client.queries.ts`, `use.integration-client.ts` (READ `useIntegrationClients`/`useIntegrationClient`; ACTION `useActionIntegrationClient...` untuk create/update/suspend/activate/create key/revoke dengan generic `<ResponseDTO, ApiClientError, RequestDTO>`), `components/`.
- **List:** tabel (code, name, domain, badge scopes, status, jumlah key aktif, last used) + tombol "Tambah Client" dalam `<Can>` manage.
- **Detail:** info client, edit (dialog form), suspend/activate (AlertDialog), tabel key, "Buat API Key" (dialog form label + expiry date picker shadcn), "Revoke" (AlertDialog).
- **Error form (F5):** bila `handleApiFormError` mengembalikan `false` (409 kuota key, 400 duplikat tanpa details, 5xx), tampilkan `form.setError("root", { message })` di atas tombol aksi; path `expires_at` dari server dipetakan ke field `expires_on`.
- **Dialog "API Key dibuat":** menampilkan `api_key` + tombol copy + peringatan "Key ini tidak akan ditampilkan lagi"; tidak dapat ditutup dengan klik di luar/Escape, hanya tombol "Saya sudah menyimpan". Nilai hanya di state lokal dialog; mutation `onSuccess` **tidak** menulis response ke query cache (hanya `invalidateQueries`).
- Pilihan scope dari `INTEGRATION_SCOPES` (checkbox shadcn), bukan teks bebas.
- shadcn `components/ui/` saja (DS-N01–N04), light-only, mengikuti `docs/DESIGN.md`.

## 10. Kontrak untuk Consumer (OpenAPI)

- `apps/api/scripts/integration-openapi.ts` menyusun dokumen OpenAPI 3.1 dari schema `@erp/shared/integration/catalog/*` memakai `z.toJSONSchema()` (Zod v4, tanpa dependency baru), mencakup: security scheme bearer, dua endpoint, query params, response sukses, envelope error, dan kode error §6.5.
- Output: `docs/integration/openapi.v1.json` (di-commit). Script: `bun run integration:openapi` (di `apps/api/package.json`).
- **Drift test** (`bun test`): men-generate ulang di memori dan membandingkan dengan file ter-commit; beda → gagal dengan pesan menjalankan script.
- **Validasi (tanpa dependency baru):** test struktural memastikan `openapi: "3.1.0"`, kedua path + method, security scheme bearer, dan setiap `$ref` ter-resolve; kompatibilitas consumer dibuktikan sekali dengan `oapi-codegen` (Go) sebagai evidence manual yang dicatat di `docs/superpowers/reviews/`.
- `docs/integration/README.md`: autentikasi, format key, rotasi, kode error, full vs incremental sync, tombstone, anjuran full sync berkala, rate limit, contoh `curl`, catatan `requestId` untuk pelaporan masalah.

## 11. Testing

Mengikuti `docs/conventions/testing-policy.md` (BE TDD wajib; FE TDD untuk schema/service/hooks; UI via verifikasi browser).

| Layer | Cakupan |
|---|---|
| `@erp/shared` | schema catalog `.strict()` menolak field ekstra; query: kombinasi `updated_since`/`cursor`/`page` (valid & `422`), batas `take`; registry scope; schema admin (code regex, scopes ≥1 dari registry, `expires_at` masa depan) |
| BE unit (`lib/integration-key`) | generate → parse → hash round-trip; format salah ditolak; prefix unik per generate |
| BE unit (cursor, rate limiter) | encode/decode cursor, cursor dimanipulasi → error; identitas limiter per client; `skip`; bucket kegagalan auth; generation counter |
| BE integration catalog | full sync paging + total; incremental: perubahan + tombstone, keyset stabil saat record di-update di tengah paging (tidak ada yang terlewat), `next_cursor=null` di akhir; field terlarang tidak ada |
| BE integration security | matriks §12 |
| BE admin routes | 401/403 per permission; create/update/suspend/activate/create key/revoke; maks 2 key aktif (termasuk dua request paralel → satu `409`); plaintext hanya di response create; hash tidak pernah muncul; `logActivity` tercatat tanpa secret |
| FE service/hooks | endpoint & payload benar; mutation meng-invalidate query; secret tidak ditulis ke cache |
| FE UI | verifikasi browser + screenshot: list, detail, dialog secret, konfirmasi revoke/suspend, empty/loading/error state |

Test DB/Redis memakai slot test yang ditetapkan controller sesuai `.claude/CLAUDE.md` "Shared test resources".

## 12. Matriks Keamanan (semua menjadi test integration)

1. Tanpa header / format salah / key tak dikenal / revoked / expired → `401`, body identik.
2. Client `SUSPENDED` → `403`.
3. Key valid tanpa scope `integration:catalog:read` → `403`.
4. Token PASETO user di `/api/integration/*` → `401`; API key di `/api/app/*` → `401`.
5. Revoke saat key sudah ter-cache di Redis → request berikutnya `401`.
6. Hapus scope saat key ter-cache → request berikutnya `403`.
7. Response catalog lolos parse schema `.strict()` (tanpa `id`, `updated_by`, `forecast_*`, `supplies`).
8. Secret dan hash tidak muncul di response admin selain create, tidak di activity log, tidak di application log.
9. Rate limit per client → `429` + `Retry-After` (level fungsi); request integrasi tidak menambah counter global IP.
10. Key palsu berformat valid berulang dari satu IP → dihitung limiter global IP hingga `429`; key sah dari IP yang sama tetap dilayani; key client suspended berulang → `429` (R2-F1/F3).
11. Registry generasi lama yang ditulis setelah revoke tidak dibaca → `401` (F2); key baru dapat dipakai segera setelah dibuat.
14. Full sync dengan record dihapus di antara halaman tetap mengumpulkan semua record aktif (R2-F2).
12. Row ber-`updated_at` lebih awal yang "commit terlambat" terbaca dengan replay window 5 menit (F3).
15. Full sync > 5 menit: record dibuat sebelum cursor + update di halaman akhir → incremental dari `server_time` halaman pertama − 5 menit memuat record tersebut (R3-F1).
13. Soft delete → purge → full sync tidak memuat record dan incremental tidak memuat tombstone (F4, perilaku terdokumentasi).

Gate setelah layer selesai: `backend-security-review`, `frontend-security-review`, evidence di `docs/superpowers/reviews/` untuk `bun run check:security`.

## 13. Acceptance Criteria

1. Admin dengan `system:integration:manage` membuat client `pos` dengan scope `integration:catalog:read`, menerbitkan key, dan melihat key lengkap **sekali**.
2. `curl -H "Authorization: Bearer erp_..." /api/integration/v1/catalog/finished-goods` dan `/catalog/outlets` mengembalikan item sesuai §7.3/§7.4.
3. Incremental sync dengan `updated_since` mengembalikan perubahan + tombstone dan berakhir pada `next_cursor = null`.
4. Revoke key, suspend client, atau perubahan scope memutus akses pada request berikutnya, termasuk bila request konkuren menulis snapshot lama ke cache (generation counter).
5. Client dengan 2 key aktif tidak dapat membuat key ketiga (`409`).
6. `docs/integration/openapi.v1.json` lolos test struktural OpenAPI 3.1 (§10), drift test lulus, dan sekali berhasil di-generate dengan `oapi-codegen` (evidence).
7. Semua test di §11–§12 lulus; tidak ada regresi pada suite `api`/`web`/`shared` yang terdampak; gate `check`/`gate` lulus.
8. `?codes=A,B` mengembalikan tepat FG ber-`code` tersebut; `?search=` mencari di `code`/`name`; key palsu berulang dari satu IP berakhir `429` tanpa memblokir key sah dari IP yang sama.
9. README memuat protokol watermark `server_time` − 5 menit (termasuk run kosong dan run gagal), rekonsiliasi full sync ≤ 24 jam, dan padanan endpoint dengan dokumen kebutuhan Ecommerce.

## 14. Risiko

| Risiko | Mitigasi |
|---|---|
| Key bocor dapat dipakai dari mana pun (tanpa IP allowlist) | HTTPS, expiry opsional, `last_used_*` terlihat di admin, revoke seketika, prefix `erp_` memudahkan secret scanning |
| Registry Redis menyimpan status lama | Generation counter global (§6.2); TTL 60 s hanya batas atas bila `INCR` gagal |
| Redis tidak tersedia | **Fail-closed, konsisten dengan seluruh aplikasi** (§21): limiter global memakai Redis di setiap request, jadi request gagal/menggantung sebelum auth tercapai. Fallback DB di auth tidak mengubah ini |
| Kebutuhan Ecommerce lain (stok, reservasi, movement, adjustment, allowlist barang/gudang, harga) | Di luar spec ini; butuh spec domain stok real-time + reservasi (ERP saat ini menyimpan stok sebagai snapshot bulanan) |
| Redis down | Lookup jatuh ke DB (cache miss path); limiter mengikuti perilaku limiter yang ada |
| `updated_at` tidak naik pada jalur tertentu | Verifikasi di plan (§7.5) + anjuran full sync berkala |
| `last_used_ip` berisi IP proxy | Didokumentasikan; tidak dipakai untuk keputusan akses |

## 15. SOP Compliance — Backend (`docs/conventions/sop-design-rules.md`)

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | Semua schema di `packages/shared/src/integration/**`; file `*.schema.ts` BE hanya `export * from "@erp/shared/integration/..."` |
| Schema 4-pair + Iron Law (R005) | yes | Admin client: 4 pasangan Request/Response/Query/Param; key: Request/Response/Param + `ResponseIntegrationApiKeyCreatedSchema` (response, bukan derived Request); update memakai `.partial()` di consumer. Catalog: Response + Query per feature; tanpa `RequestCreate*/RequestUpdate*` |
| Mutation handler logActivity (R002) | yes | Semua POST/PUT admin memanggil `logActivity`; catalog hanya GET |
| ≥2 mutations → $transaction (R003) | yes | Create key (cek kuota + insert) dan revoke/suspend (update + baca hash untuk invalidasi) di `$transaction` |
| Single mutation try/catch (R007) | yes | Create/update client memetakan P2002/P2025 via `lib/prisma-errors.ts` |
| ApiResponse not c.json (R004) | yes | `sendSuccess` di semua controller (admin & catalog) |
| Route default export (R006) | yes | Semua `*.route.ts` dan `integration.routes.ts` `export default` instance Hono |
| DB-isolation — only service touches prisma (D1) | yes | Query di `*.service.ts`; middleware `integration-auth.ts` tidak mengimpor Prisma; lookup lewat `integration-auth.service.ts` |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | route→controller→service→schema; `lib/integration-key.ts` tanpa import modul (B1); catalog tidak mengimpor `fg.service`/`outlet.service` (S1); nama file memakai suffix yang disetujui |
| Index design (backend-database) | yes | `integration_api_keys.key_hash`/`key_prefix` unique, `(client_id, revoked_at)`; `integration_clients.code` unique, `(status, name)`; tambah `(updated_at, slug)` di `finish_goods` & `outlets` untuk keyset |
| Raw SQL safety (backend-service §B) | yes | Hanya `SELECT ... FOR UPDATE` pada client di create key: tagged template ber-parameter; keyset memakai Prisma `where` (`OR` + `AND`) bukan raw SQL |
| HTTP status codes (backend-controller-routes) | yes | 200 read, 201 create client/key; 422 validasi query/body/cursor; 400 duplikat `code` (P2002); 401/403 auth/scope; 409 kuota key/revoke ulang; 429 rate limit |
| Type safety — no any, Record<string, any>, bare Function (R001) | yes | Snapshot cache divalidasi Zod saat dibaca dari Redis; `Hono<{ Variables: { integrationClient: IntegrationClientContext } }>` bertipe; tanpa `any` |
| No z.coerce.* — strict contract + shared validated boundary helpers (R009/F007) | yes | Query memakai `zQueryNumber`; tanggal response `zDate`; `updated_since` divalidasi `z.iso.datetime()` lalu dikonversi eksplisit |
| Testing — unit + integration (backend-testing) | yes | §11–§12; Postgres + Redis nyata via `app.request()` |
| Import pipeline (backend-import-pipeline) | N/A | Tidak ada import file |
| Export CSV (backend-export-csv) | N/A | Tidak ada export CSV |

## 16. SOP Compliance — Frontend (`docs/conventions/frontend-sop-design-rules.md`)

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | yes | DTO dari `@erp/shared`; form memakai `Control<FormType>` |
| Return type `unknown` — use specific DTO (F006) | yes | Service mengembalikan `ResponseIntegrationClientDTO`/`PaginatedResponse<...>`/`ResponseIntegrationApiKeyCreatedDTO` |
| Mutation-hook naming (F002) | yes | Hook mutation bernama `useActionIntegration*`/`useFormIntegrationClient` |
| Component ≤400 lines (F003, advisory) | yes (advisory) | List, detail, dialog form, dialog secret, tabel key dipecah per file |
| useMutation explicit generic (F004) | yes | `<ResponseDTO, ApiClientError, RequestDTO>` di setiap `useMutation` |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | yes | Import langsung `@erp/shared/integration/client/client.schema`; form-only field (jika ada) via `.extend()` di `integration-client-form.schema.ts` |
| No z.coerce.* — strict contract, FE converts at form boundary (F007, BLOCKING) | yes | `expires_at` dikonversi dari date picker ke ISO sebelum `apiFetch` |
| No cross-feature .service.ts import (FS1) | yes | Feature `integration` hanya mengimpor service-nya sendiri |
| Layer direction (FL1-FL3) | yes | schema → service → queries → hooks → components |
| Leaf-prefix naming (FN1) | yes | `integration-client.service.ts`, `integration-client.queries.ts`, `use.integration-client.ts`; tanpa nama gabungan bertitik |

## 17. Amandemen (2026-10-15, saat penulisan plan)

Penyesuaian terhadap konvensi yang ditemukan saat membaca code untuk plan; tidak mengubah keputusan D1–D14:

1. Validasi query/body = `422 VALIDATION_ERROR` (default `validate()` di `lib/validator.ts`), bukan `400`; kode `INVALID_CURSOR` dihapus — cursor di-decode di schema query.
2. Update client memakai `PUT /:code` dengan body `.partial()` (pola `charge-category.route.ts`), bukan `PATCH`.
3. Route FE `/integration-client` dan feature `features/integration-client/` agar leaf sama dengan modul BE `application/integration-client` (`scripts/parity/module-parity.ts`); route di bawah `/settings/*` akan gagal parity.
4. `authenticateIntegration` tidak mengimpor Prisma; lookup key lewat `modules/integration/auth/integration-auth.service.ts` (preseden `rate.limit.ts` → `auth.service.ts`).
5. Full sync diurutkan `slug asc` (bukan `updated_at, slug`): record yang di-update di tengah full sync tidak berpindah posisi, sehingga offset paging tidak melewatkan record lain.
6. Global IP limiter memakai predikat `skip` (bukan `skipPathPrefixes`): hanya request `/api/integration/` yang membawa key **berformat valid** yang dilewati; request tanpa key/format salah tetap dihitung per IP. Key palsu berformat valid dibatasi bucket kegagalan auth (§18 F1).

## 18. Revisi setelah review Codex (2026-10-15)

Review lintas agen (Codex, verdict REVISE pada `c2ba7984`) — kelima temuan diverifikasi benar terhadap code:

| # | Temuan | Keputusan |
|---|---|---|
| F1 | Key palsu berformat valid melewati kedua limiter | Bucket kegagalan auth per IP (§6.1 langkah 2) |
| F2 | Race: snapshot aktif ditulis ulang setelah revoke | Generation counter global (§6.2) — pilihan user |
| F3 | Commit terlambat hilang dari incremental | Replay window 5 menit + upsert idempoten (§7.5) — pilihan user |
| F4 | Purge trash menghapus tombstone | Rekonsiliasi via full sync ≤ 24 jam (§7.5); hard delete terverifikasi ada di `fg.service.ts:512`, `outlet.service.ts:249` |
| F5 | Error form non-validasi tidak tampil; `expires_at` tidak dipetakan | Error root/notifikasi bila helper tidak menangani; map `expires_at` → `expires_on` (§9) |

Penyelarasan dengan dokumen kebutuhan Ecommerce (keputusan user): spec tetap fondasi + katalog; endpoint `finished-goods` = padanan `GET products` dengan tambahan filter `codes` dan `search` (§7.1). Identitas stabil = `slug`/`code` (immutable di `fg.service.ts`). Allowlist barang/gudang per client, stok, reservasi, movement, dan adjustment **tidak** termasuk spec ini.

## 19. Revisi review Codex ronde 2 (2026-10-15)

Review @ `6bbb5a74`, verdict REVISE; F2/F3/F5 dinyatakan selesai. Empat temuan baru diverifikasi benar:

| # | Temuan | Keputusan (disetujui user) |
|---|---|---|
| R2-F1 | Bucket kegagalan per IP memblokir key sah yang berbagi IP/proxy | Bucket dihapus; registry key di Redis; limiter global dilewati hanya untuk key terverifikasi aktif, sebelum block check (§6.1, §6.3) |
| R2-F2 | Full sync offset + rekonsiliasi dapat menghapus record aktif di consumer | Full sync keyset by `slug`; `page`/`total` dihapus; rekonsiliasi hanya setelah run lengkap tanpa filter (§7.1, §7.2, §7.5) |
| R2-F3 | Key client suspended (403) tidak terbatas | Tidak dilewati limiter global → dibatasi per IP (§6.3) |
| R2-F4 | `INCR` + `EXPIRE` tidak atomik → blokir permanen | Bucket dihapus; limiter global memakai Lua atomik + `SET EX` yang sudah ada |

Keputusan D10 dan §17.5 (full sync `page/take/total`, urut slug offset) digantikan oleh revisi ini.

## 20. Revisi review Codex ronde 3 (2026-10-15)

Review @ `1c9de288`: empat temuan R2 dinyatakan selesai. Satu temuan baru, diverifikasi benar; batas tiga ronde tercapai sehingga keputusan diambil user.

| # | Temuan | Keputusan (disetujui user) |
|---|---|---|
| R3-F1 | Watermark `max(updated_at) − 5 menit` setelah full sync panjang melewatkan record yang dibuat sebelum cursor | `server_time` di setiap halaman; watermark = `server_time` halaman pertama run − 5 menit (§7.6) |

## 21. Revisi review whole-branch (2026-10-15)

Reviewer independen (tanpa konteks sesi) memeriksa `f855e6f1..30b0ac1f`; tidak ada temuan Critical. Hasil verifikasi dan keputusan (disetujui user: "terapkan semua usulan"):

| # | Temuan | Keputusan |
|---|---|---|
| I1 | `codes` valid per schema ditolak sanitizer global (query param > 2000 karakter → 400 tak terdokumentasi) | `codes` dibatasi 1900 karakter total di schema → 422; didokumentasikan di OpenAPI dan README |
| I2 | Klaim "Redis down → fallback DB" tidak berlaku end-to-end | **Koreksi spec, bukan kode:** Redis dependensi keras (limiter global); perilaku fail-closed seperti seluruh aplikasi. Belum diuji dengan Redis dimatikan |
| I3 | 429 `RATE_LIMIT_BLOCKED` tanpa `Retry-After` dan tak terdokumentasi; teks 429 OpenAPI masih menyebut bucket kegagalan auth yang sudah dihapus | `Retry-After` = sisa TTL blok; kode didokumentasikan; teks basi diperbaiki |
| I4 | Tidak ada test DB untuk `updated_at` identik | Test ditambahkan; dibuktikan dapat gagal lewat mutasi keyset (`>` → `>=`) |
| M3 | Cursor membatasi slug 150, kolom outlet 255 | Batas cursor 255 |
| M5 | Skema `Bearer` sensitif huruf | Tidak sensitif (RFC 7235) |
| M6 | README: `+07:00` tanpa encoding, klaim revoke, `size` | README dikoreksi |
| M7 | Respons create-key tanpa `Cache-Control` | `no-store` |
| M8, M9 | FE: dialog edit me-reset form tiap `client` berubah; `clipboard` tanpa catch | Diperbaiki (lihat plan addendum) |
| C1, C2 | (Codex, kode FE) dialog key bisa ditutup saat request pending; list kembali ke halaman 1 pada mount | Diverifikasi benar dan diperbaiki |

Tidak diterapkan: M1/M2 (catatan kualitas test), M4 (hazard deploy hipotetis), M10–M12 (sudah diketahui/kosmetik).
