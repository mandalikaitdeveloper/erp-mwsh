# Outlet Inventory View — Stok FG per Outlet (Read-only)

Tanggal: 2026-10-15. Branch: `feature/outlet-inventory-view`. Base/PR target: `main`.
Status: desain disetujui user dalam brainstorming 2026-10-15. Spec tertulis menunggu
review. Belum ada implementasi.
Executor yang direncanakan: `orchestrated-pipeline` (`.agents/prompt-pipeline.md`).

## 1. Tujuan dan keputusan user

Fitur ini menambah view stok Finished Goods (FG) per outlet di domain Outlet. User
dapat melihat ringkasan stok semua outlet dan stok FG di satu outlet. Fitur ini
read-only. Fitur ini membaca data `fg_stocks` yang sudah ada.

Keputusan user:

- Halaman ringkasan ada di rute terpisah `/outlet/stock` (opsi A di mockup). List
  outlet `/outlet` tidak menampilkan kolom stok.
- Ringkasan memakai satu baris per outlet (opsi B). Jumlah outlet aktif lebih dari 10.
- Outlet tanpa stok tetap tampil, dengan nilai 0.
- Halaman detail outlet baru ada di `/outlet/$slug`. Halaman ini menampilkan info
  outlet dan stok FG outlet itu.
- Backend memakai endpoint baru di domain Outlet (opsi 1), bukan endpoint Inventory.
- Permission baru `outlet:stock:read` (opsi a).
- Default ukuran halaman tabel adalah 25 baris.
- Filter "per bulan" dan toggle "Tampilkan qty 0" ada di desain (asumsi yang tidak
  dikoreksi user).
- `fg_stocks.location_id` tetap menyimpan UUID. Wire API memakai slug/code (§3).

Di luar scope (follow-up dengan spec sendiri):

- Akses per outlet (row-level scope user ↔ outlet). RBAC sekarang tidak punya relasi
  user ↔ outlet. `docs/product-context.md` mewajibkan spec tersendiri untuk isolasi data.
- Write stok untuk modul Transactional (ledger, reservasi, pengurangan per transaksi).
- Perubahan `location_id` menjadi foreign key atau menjadi code.
- Export CSV, import, adjust stok dari halaman Outlet.
- Perubahan halaman Inventory → FG → Stock.

## 2. Fakta kode yang menjadi dasar

Semua fakta di bawah sudah diverifikasi pada `main` @ `fad8b719`.

- `FGStock` (`fg_stocks`) menyimpan `qty` per `(fg_id, location_id, period_month)`.
  Unique `fg_stock_period_unique`. Index `[period_month, location_id, fg_id]`.
- `location_id` adalah `VarChar(255)` tanpa foreign key. Nilainya UUID `Warehouse.id`
  atau UUID `Outlet.id` (`inventory/fg/stock/stock.service.ts:174-195, 385`).
- Stok dibaca sebagai as-of: baris terakhir dengan `period_month <= P`
  (`stock.service.ts:233-238`, `DISTINCT ON (fg_id, location_id)`).
- Import stok FG menerima kode outlet sebagai lokasi
  (`inventory/fg/stock/import/import.service.ts:55-63`).
- `Outlet.code` dapat diedit. `Outlet.slug` tidak pernah dibuat ulang
  (`outlet/outlet.service.ts:194`).
- Outlet belum punya halaman detail di FE. Warehouse sudah punya
  (`app/(application)/warehouse/$slug/index.tsx`, `features/warehouse/components/detail.tsx`).
- `requirePermission` menerima array key dengan semantik any-of
  (`features/auth/require-permission.ts`).
- Role tidak di-seed per permission outlet. Admin memberi key lewat UI RBAC.

## 3. Identitas lokasi di wire

Database tetap menyimpan UUID di `fg_stocks.location_id`. Alasan:

- `Outlet.code` dapat diedit. Jika database menyimpan code, rename akan memutus histori stok.
- Slug warehouse dan code outlet tidak punya constraint unik bersama.
- Migrasi akan menyentuh `fg_stocks`, `rm_stocks`, dan `stock_movements`.

API memakai `Outlet.slug` di path, karena slug stabil dan semua rute resource outlet
memakai `/:slug`. Response mengembalikan `slug` dan `code`.

## 4. Kontrak `@erp/shared`

File baru: `packages/shared/src/outlet/stock/stock.schema.ts`. Export lewat subpath
`@erp/shared/outlet/stock/stock.schema` dengan pola yang sama seperti `outlet/view`.

Helper boundary: `zQueryNumber`, `zQueryBool`, `zDate` dari `packages/shared/src/lib/boundary.ts`.
Tidak ada `z.coerce.*`.

```ts
// Shared helpers (internal to this file)
PeriodMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Format YYYY-MM")
Page        = zQueryNumber.pipe(z.number().int().min(1)).default(1)
Take        = zQueryNumber.pipe(z.number().int().min(1).max(100)).default(25)
Search      = z.string().trim().max(100).transform(v => v || undefined).optional()

// ── Summary semua outlet ──────────────────────────────────────────────
QueryOutletStockSchema = z.object({
  search: Search,                                   // code atau name outlet, ILIKE
  type: z.enum(OUTLET_TYPE).optional(),
  period_month: PeriodMonth.optional(),             // default: bulan berjalan (UTC)
  page: Page, take: Take,
  sortBy: z.enum(["code","name","sku_count","total_qty","last_updated_at"]).default("code"),
  sortOrder: z.enum(["asc","desc"]).default("asc"),
})
ResponseOutletStockSchema = z.object({               // satu baris = satu outlet
  slug: z.string(), code: z.string(), name: z.string(), type: z.enum(OUTLET_TYPE),
  sku_count: z.number().int().nonnegative(),
  total_qty: z.number().int(),
  last_updated_at: zDate.nullable(),
})

// ── Detail stok satu outlet ───────────────────────────────────────────
ParamOutletStockSchema = z.object({ slug: z.string().trim().min(1, "Slug outlet tidak valid") })
QueryOutletStockDetailSchema = z.object({
  search: Search,                                   // code atau name FG, ILIKE
  period_month: PeriodMonth.optional(),
  include_zero: zQueryBool.default(false),
  page: Page, take: Take,
  sortBy: z.enum(["code","name","qty","updated_at"]).default("code"),
  sortOrder: z.enum(["asc","desc"]).default("asc"),
})
ResponseOutletStockDetailSchema = z.object({
  outlet: z.object({ slug, code, name, type }),
  period_month: PeriodMonth,                        // bulan yang dipakai (sudah resolve default)
  summary: z.object({
    sku_count: z.number().int().nonnegative(),
    total_qty: z.number().int(),
    last_updated_at: zDate.nullable(),
  }),
  items: z.array(z.object({
    fg_slug, fg_code, fg_name: z.string(),
    category_name: z.string().nullable(),
    size: z.number().int().nullable(),             // finish_good_sizes.size
    unit_name: z.string().nullable(),
    qty: z.number().int(),
    updated_at: zDate,
  })),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  take: z.number().int().min(1).max(100),
})
```

Setiap schema punya pasangan DTO: `z.infer` untuk Query, Param, dan Response. Tidak
ada Request schema, karena fitur ini read-only. Endpoint summary memakai envelope
`PaginatedResponse<ResponseOutletStockDTO, QueryOutletStockDTO>` yang sudah ada.

Permission: tambah `PERMISSIONS.outlet.stockRead = { key: "outlet:stock:read",
description: "Lihat stok FG per outlet" }` di `packages/shared/src/rbac/permissions.ts`.

## 5. Backend

Folder baru: `apps/api/src/modules/application/outlet/stock/` dengan
`stock.schema.ts` (re-export saja), `stock.service.ts`, `stock.controller.ts`, dan
`stock.route.ts`. Mount di `outlet.route.ts` dengan `outletRoute.route("/stock", ...)`,
**sebelum** rute `/:slug`, sama seperti `/sales` dan `/bardat`.

### 5.1 Definisi data

- **Stok as-of P**: untuk setiap pasangan `(fg_id, location_id)`, ambil satu baris
  `fg_stocks` dengan `period_month <= P` yang paling baru.
- **P**: `period_month` dari query, dikonversi ke tanggal hari pertama bulan (UTC).
  Jika tidak ada, P = bulan berjalan (UTC). P di masa depan diterima.
- **FG yang dihitung**: hanya `finish_goods.deleted_at IS NULL`. Status FG tidak difilter.
- **Outlet yang tampil**: hanya `outlets.deleted_at IS NULL`.
- **Lokasi**: `location_id` harus sama dengan `outlets.id`. Baris dengan UUID warehouse
  tidak pernah masuk.
- **sku_count**: jumlah FG dengan qty as-of > 0.
- **total_qty**: jumlah qty as-of dari FG dengan qty > 0.
- **last_updated_at**: `MAX(fg_stocks.updated_at)` dari baris as-of di outlet itu,
  untuk semua FG yang dihitung (termasuk qty ≤ 0). Nilainya `null` jika tidak ada baris.

### 5.2 `GET /api/app/outlet/stock` — summary

Middleware: `requirePerm("outlet:stock:read")`, `validate("query", QueryOutletStockSchema)`.

Query SQL berupa satu statement `$queryRaw` dengan CTE:

1. `latest`: `SELECT DISTINCT ON (s.fg_id, s.location_id) s.fg_id, s.location_id, s.qty,
   s.updated_at FROM fg_stocks s JOIN finish_goods f ON f.id = s.fg_id AND f.deleted_at IS NULL
   WHERE s.period_month <= P ORDER BY s.fg_id, s.location_id, s.period_month DESC`.
2. `agg`: `GROUP BY location_id` dengan `COUNT(*) FILTER (WHERE qty > 0)`,
   `COALESCE(SUM(qty) FILTER (WHERE qty > 0), 0)`, `MAX(updated_at)`.
3. Hasil: `outlets o LEFT JOIN agg a ON a.location_id = o.id`, dengan filter
   `o.deleted_at IS NULL`, `search`, dan `type`.
   `COALESCE` membuat outlet tanpa stok bernilai 0 dan null.
4. `ORDER BY` kolom whitelist, lalu `o.code ASC` sebagai tie-breaker. Lalu `LIMIT` dan `OFFSET`.

Total baris memakai `prisma.outlet.count` dengan filter outlet yang sama.

Identifier sort di-map dari enum `sortBy` ke `Prisma.sql` konstan. Nilai input tidak
pernah diinterpolasi sebagai identifier. `NULLS LAST` berlaku untuk `last_updated_at`.

### 5.3 `GET /api/app/outlet/stock/:slug` — detail

Middleware: `requirePerm("outlet:stock:read")`, `validate("param", ParamOutletStockSchema)`,
`validate("query", QueryOutletStockDetailSchema)`.

1. Cari outlet dengan `slug` dan `deleted_at: null`. Jika tidak ada, throw `NotFoundError` (404).
2. Hitung `latest` untuk `location_id = outlet.id` saja.
3. `summary`: agregat dari `latest` tanpa search dan tanpa `include_zero`.
4. `items`: `latest` JOIN `finish_goods` LEFT JOIN `finish_good_categories`, `finish_good_sizes`, dan `units`.
   Filter `qty > 0` jika `include_zero = false`. Filter `search` pada code dan name FG.
   Sort whitelist dengan tie-breaker `f.code ASC`. Lalu `LIMIT` dan `OFFSET`.
5. `total`: `COUNT(*)` dengan filter yang sama seperti `items`.

Langkah 3, 4, dan 5 boleh berjalan dengan `Promise.all`. Semua langkah read-only,
jadi tidak perlu `$transaction`.

### 5.4 Error matrix

| Kondisi | Status |
| --- | --- |
| Tanpa token atau token tidak valid | 401 (middleware yang ada) |
| Tidak punya `outlet:stock:read` | 403 |
| Query atau param tidak valid | 422 (`validate`, default `statusCode = 422` di `apps/api/src/lib/validator.ts:10`) |
| Outlet tidak ada atau sudah dihapus (detail) | 404 |
| Sukses | 200 dengan `sendSuccess` |

Tidak ada mutation. Tidak ada `logActivity`, karena SOP R002 hanya berlaku untuk handler
POST/PUT/PATCH/DELETE.

## 6. Frontend

### 6.1 File

- `features/outlet/stock/stock.service.ts`: `list(query)` dan `detail(slug, query)` via `apiFetch`.
- `features/outlet/stock/stock.queries.ts`: `outletStockQueries.list(query)` dan
  `outletStockQueries.detail(slug, query)`.
- `features/outlet/stock/use.stock.ts`: hook READ dan TableState.
- `features/outlet/stock/components/`: tabel summary, kartu stok detail, definisi kolom.
- `features/outlet/components/detail.tsx`: halaman detail outlet.
- `app/(application)/outlet/stock.tsx`: rute `/outlet/stock`.
- `app/(application)/outlet/$slug/index.tsx`: rute `/outlet/$slug`.
- `components/layout/sidebar.config.ts`: item baru.
- `features/outlet/components/table/columns.tsx`: kode dan nama outlet menjadi link ke detail.

Semua schema di-import dari `@erp/shared/outlet/stock/stock.schema`. Tidak ada mirror lokal.

### 6.2 Halaman `/outlet/stock`

- Guard: `requirePermission(context.store, PERMISSIONS.outlet.stockRead)`.
- `validateSearch` memakai `QueryOutletStockSchema`. Loader memanggil `ensureQueryData`.
- Sidebar: item "Stok Outlet", `url: "/outlet/stock"`, `perm: PERMISSIONS.outlet.stockRead`.
  Letakkan item tepat di bawah "Daftar Outlet".
- Sidebar: tambah `PERMISSIONS.outlet.stockRead` ke array `perm` grup induk "Toko / Outlet"
  (`sidebar.config.ts`). `filterSidebarItems` memeriksa izin induk sebelum anak. Tanpa
  perubahan ini, user dengan `outlet:stock:read` saja tidak melihat menu.
- Toolbar: input search (debounce lewat URL search), shadcn `Select` untuk tipe, dan
  `MonthPicker` (`components/ui/form/month-picker.tsx`).
- Tabel `DataTableView`. Kolom: Kode, Nama Outlet, Tipe, SKU berstok, Total Qty,
  Update terakhir, Aksi ("Detail →").
- Klik baris atau "Detail →" membuka `/outlet/$slug` dengan `period_month` yang sama.
- Empty state: "Tidak ada outlet yang cocok."

### 6.3 Halaman `/outlet/$slug`

- Guard: `requirePermission(context.store, [PERMISSIONS.outlet.read, PERMISSIONS.outlet.stockRead])` (any-of).
- Search params: `QueryOutletStockDetailSchema` (bulan, search FG, `include_zero`, paginasi, sort).
- Loader: prefetch `outletQueries.detail(slug)` hanya jika user punya `outlet:read`.
  Prefetch `outletStockQueries.detail(...)` hanya jika user punya `outlet:stock:read`
  dan outlet tidak ada di trash (lihat tabel trash di bawah).
  Super admin dianggap punya keduanya. Loader memakai `prefetchQuery` untuk query stok,
  sehingga 404 dari stok tidak menggagalkan loader. Komponen membaca status query.
- Header halaman: code, nama, dan tipe outlet. Sumber data:
  `GET /outlet/:slug` jika user punya `outlet:read`, jika tidak dari `outlet` di response stok.
- Kartu info (telepon, alamat, warehouse pemasok, koordinat) ada di dalam `<Can perm={outlet.read}>`.
- Kartu "Stok Finished Goods" ada di dalam `<Can perm={outlet.stockRead}>`. Isi:
  - KPI dari `summary`: SKU berstok, total qty, update terakhir.
  - Toolbar: search FG, `MonthPicker`, shadcn `Switch` "Tampilkan qty 0".
  - Tabel: Kode FG, Nama FG, Kategori, Ukuran (`size` + `unit_name`, contoh "50 ml"), Qty, Update terakhir. Paginasi 25.
  - Empty state: "Belum ada data stok untuk outlet ini."
- Halaman ini tidak punya tombol adjust, import, edit, hapus, atau restore.
- Outlet tidak ditemukan (404): tampilkan state not-found dengan pola yang sama seperti detail warehouse.

Perilaku outlet di trash (`deleted_at` tidak null). `GET /outlet/:slug` tetap mengembalikan
outlet di trash (`outlet.service.ts:128`). Spec ini tidak mengubah endpoint itu.
`GET /outlet/stock/:slug` mengembalikan 404 untuk outlet di trash (§5.3).

| Izin user | Info outlet | Kartu stok |
| --- | --- | --- |
| `outlet:read` saja | Tampil, dengan badge "Di trash" | Tidak dirender (`<Can>`) |
| `outlet:stock:read` saja | Tidak dirender | Query stok 404 → state not-found satu halaman |
| Keduanya | Tampil, dengan badge "Di trash" | Query stok tidak dijalankan (`enabled: false` jika `deleted_at != null`). Kartu menampilkan "Stok tidak tersedia untuk outlet di trash." |

Jika user punya kedua izin, info outlet aktif, tetapi query stok mengembalikan 404
(outlet dihapus di antara dua request), kartu stok menampilkan "Outlet tidak ditemukan."
Kartu info tetap tampil.

### 6.4 Aturan UI

- Pakai komponen shadcn di `components/ui/`. Jangan pakai `<select>`, input bulan
  bawaan browser, `title` tooltip, atau `<button>` mentah (DS-N01–N04).
- Tampilan light-only. Ikuti `docs/DESIGN.md` dan pola kartu di `warehouse/components/detail.tsx`.
- Format angka memakai pemisah ribuan `id-ID`. Tanggal memakai format yang sudah ada di modul outlet.

## 7. Pengujian dan verifikasi

Backend dan shared contract memakai TDD wajib (RED → GREEN → REFACTOR). FE service,
queries, dan hooks memakai TDD. Komponen presentasi diverifikasi secara visual
(`docs/conventions/testing-policy.md`).

**Shared** (`packages/shared/src/outlet/stock/stock.schema.test.ts`):

- `period_month` valid dan tidak valid (`2026-13`, `2026-1`, string kosong).
- `take` default 25, maksimum 100, tolak 101 dan 0.
- `include_zero` dari string `"true"` dan `"false"`. Default `false`.
- `sortBy` di luar whitelist ditolak.
- `search` kosong menjadi `undefined`.
- Response menerima `last_updated_at` null dan mengubah ISO string menjadi `Date`.
- `permissions.test.ts`: `outlet:stock:read` terdaftar dan valid.

**BE service** (`apps/api/src/test/outlet/stock/stock.service.test.ts`, DB nyata):

- As-of: P tidak punya baris, jadi nilai diambil dari bulan sebelumnya.
- Baris dengan `period_month > P` tidak terbaca.
- Stok di warehouse dengan FG yang sama tidak masuk ke outlet mana pun.
- FG yang di-soft-delete tidak dihitung di summary dan items.
- Outlet yang di-soft-delete tidak tampil di summary. Detail outlet itu mengembalikan 404.
- Outlet tanpa baris stok tampil dengan `sku_count = 0`, `total_qty = 0`, `last_updated_at = null`.
- qty 0 dan qty negatif tidak masuk `sku_count` dan `total_qty`.
- `include_zero = false` menyembunyikan qty ≤ 0. `include_zero = true` menampilkannya.
- `summary` di detail tidak berubah karena `search`.
- Sort `total_qty` desc dengan paginasi memberi urutan yang benar di halaman 2.
- Filter `type` dan `search` di summary.

**BE routes** (`apps/api/src/test/outlet/stock/stock.routes.test.ts`, `app.request`):

- Kedua endpoint: 401 tanpa token, 403 untuk staff tanpa izin, 200 dengan izin, 422 untuk query tidak valid.
- Detail: 404 untuk slug yang tidak ada.
- Response cocok dengan schema shared (`safeParse` sukses).

**FE logic** (`apps/web/src/test/outlet/stock/`):

- Service: URL `/outlet/stock` dan `/outlet/stock/:slug`, mapping query param, dan
  propagasi `ApiClientError`.
- Queries: query key berisi slug dan seluruh query. Key berbeda saat bulan berbeda.
- `sidebar.permissions.test.ts`: grup "Toko / Outlet" dan item "Stok Outlet" tampil untuk
  user yang hanya punya `outlet:stock:read`. Item "Stok Outlet" tidak tampil tanpa izin itu.
- Logic kondisi query di halaman detail (helper murni atau hook): query stok aktif atau
  tidak untuk setiap kombinasi izin × status trash pada tabel §6.3.

**Visual** (screenshot browser, disimpan sebagai evidence):

- `/outlet/stock` dengan data, dengan filter tipe, dan kosong.
- `/outlet/$slug` untuk user dengan kedua izin.
- `/outlet/$slug` untuk user dengan `outlet:stock:read` saja (kartu info tersembunyi).
- `/outlet/$slug` dengan toggle qty 0 aktif, dan outlet tanpa stok.
- `/outlet/$slug` untuk outlet di trash, dengan setiap kombinasi izin pada tabel §6.3.
- Lebar mobile tanpa scroll horizontal di level halaman.

## 8. Risiko dan hal terbuka

| Risiko | Penanganan |
| --- | --- |
| Outlet dengan slug `stock` tidak dapat dibuka di `GET /outlet/:slug` dan `/outlet/$slug`. | Risiko sama sudah ada untuk `sales` dan `bardat`. Diterima. Tidak diperbaiki di spec ini. |
| `DISTINCT ON` membaca semua bulan ≤ P untuk semua lokasi di summary. | Index `[period_month, location_id, fg_id]` sudah ada. Data stok bulanan kecil per lokasi. Ukur waktu query di test dengan data seed. Jika lambat, buat spec terpisah. |
| Stok outlet hanya seakurat import/adjust bulanan terakhir. | UI menampilkan "Update terakhir". Bukan data real-time. |
| Transactional membutuhkan kontrak stok outlet. | Endpoint ini memberi kontrak baca. Model write dirancang di spec Transactional. |
| User dengan `outlet:stock:read` melihat stok semua outlet. | Sesuai keputusan user. Scope per outlet menjadi follow-up (§1). |

## 9. SOP Compliance — Backend

| Rule (ID) | Applies? | How the design satisfies it |
| --- | --- | --- |
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | Semua schema ada di `packages/shared/src/outlet/stock/stock.schema.ts`. `apps/api/.../outlet/stock/stock.schema.ts` hanya `export *`. |
| Schema 4-pair + Iron Law (R005) | yes | Query, Param, dan Response + DTO. Pasangan detail memakai suffix `Detail`, sama seperti `QueryFGStockSummarySchema`. Tidak ada Request karena read-only. Tidak ada `RequestCreate*`/`RequestUpdate*`. |
| Mutation handler logActivity (R002) | N/A | Hanya handler GET. |
| ≥2 mutations → $transaction (R003) | N/A | Tidak ada mutation. |
| Single mutation try/catch (R007) | N/A | Tidak ada mutation. |
| ApiResponse not c.json (R004) | yes | Kedua handler memakai `sendSuccess(c, data, 200)`. |
| Route default export (R006) | yes | `stock.route.ts` melakukan `export default` instance Hono. |
| DB-isolation — only service touches prisma (D1) | yes | Hanya `stock.service.ts` meng-import `config/prisma`. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | route → controller → service → schema. Suffix standar. Tidak meng-import service Inventory. Helper period ditulis lokal di service, atau dipindah ke `src/lib` jika dipakai bersama. |
| Index design (backend-database) | yes | Tidak ada kolom baru. Query memakai `@@index([period_month, location_id, fg_id])` dan index `outlets` yang sudah ada. |
| Raw SQL safety (backend-service §B) | yes | Tagged template `$queryRaw`. `sortBy` di-map dari `z.enum` ke `Prisma.sql` konstan. Row type eksplisit. Tanpa `$queryRawUnsafe`. |
| HTTP status codes (backend-controller-routes) | yes | 200 read, 422 validasi, 401/403 middleware, 404 `NotFoundError`. Tidak ada 500 manual. |
| Type safety — no any, Record<string, any>, bare Function (R001) | yes | Row type eksplisit untuk hasil raw. `COUNT`/`SUM` (bigint/numeric) dikonversi ke `number` di service, dengan tipe eksplisit. Return memakai DTO. |
| No z.coerce.* — strict contract + shared validated boundary helpers (R009/F007) | yes | `zQueryNumber`, `zQueryBool`, `zDate`. |
| Testing — unit + integration (backend-testing) | yes | §7: service test dengan DB nyata, routes test dengan `app.request`, `TEST_STAFF_ID` untuk 403. |
| Import pipeline (backend-import-pipeline) | N/A | Tidak ada import. |
| Export CSV (backend-export-csv) | N/A | Export di luar scope. |

## 10. SOP Compliance — Frontend

| Rule (ID) | Applies? | How the design satisfies it |
| --- | --- | --- |
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | yes | Semua tipe dari DTO shared. Tanpa `any`. |
| Return type `unknown` — use specific DTO (F006) | yes | Service mengembalikan `PaginatedResponse<ResponseOutletStockDTO, ...>` dan `ResponseOutletStockDetailDTO`. |
| Mutation-hook naming (F002) | N/A | Tidak ada mutation. Hook bernama `useOutletStock*` (READ/TableState). |
| Component ≤400 lines (F003, advisory) | yes (advisory) | Kolom, kartu stok, dan halaman detail dipisah per file. |
| useMutation explicit generic (F004) | N/A | Tidak ada `useMutation`. |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | yes | Import langsung dari `@erp/shared/outlet/stock/stock.schema`. |
| No z.coerce.* — strict contract, FE converts at form boundary (F007, BLOCKING) | yes | Tanpa coerce. Search params divalidasi schema shared. |
| No cross-feature .service.ts import (FS1) | yes | Detail page memakai `outletQueries` (queries, diizinkan) dan `outletStockQueries`. Tanpa import service lintas fitur. |
| Layer direction (FL1-FL3) | yes | service → queries → hooks → components. |
| Leaf-prefix naming (FN1) | yes | `features/outlet/stock/stock.service.ts`, bukan `outlet.stock.service.ts`. |
