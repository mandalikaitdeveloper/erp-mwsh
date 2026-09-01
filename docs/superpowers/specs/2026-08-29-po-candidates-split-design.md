# Split PO RM Candidates jadi 3 Bucket (Fragrance / General Local / General Import)

**Date:** 2026-08-29
**Branch:** `feature/po-fragrance-split`
**Status:** Implemented; contract reconciled 2026-08-31
**Scope:** Memecah sub-fitur `candidates` menjadi tiga bucket, menambah scoped fragrance compare/add (total lima endpoint baru), tiga halaman frontend, dan tiga permission key. Endpoint serta kartu gabungan lama tetap hidup.

## 1. Executive Summary

Sub-fitur "candidates" (`docs/superpowers/specs/2026-08-14-purchase-po-rm-candidates-design.md`) menampilkan daftar RM yang perlu di-order pada bulan berjalan — bersumber dari `RMWorkOrder` berstatus `APPROVED`, dikurangi RM yang sudah punya PO aktif di periode tersebut. Saat ini hasilnya satu list gabungan.

Desain ini memecah list itu menjadi tiga bucket berdasarkan **preferred supplier** tiap RM: fragrance, general local, dan general import. Pemisahan dilakukan karena RM fragrance ditangani orang yang berbeda dari RM umum, dan RM umum sendiri perlu dibedakan antara local dan import.

Tidak ada migrasi database — semua kolom yang dibutuhkan sudah ada. Endpoint lama `GET /purchase/po/candidates` tidak diubah dan tetap dipakai oleh kartu ringkasan di halaman `/purchase/draft`.

## 2. Problem Statement

Satu list gabungan memaksa dua peran kerja yang berbeda melihat data yang sama:

1. Buyer fragrance harus menyaring manual RM fragrance dari daftar campuran, dan sebaliknya buyer general melihat RM fragrance yang bukan tanggung jawabnya.
2. RM general local dan general import punya alur pembelian yang berbeda (lead time, mata uang, dokumen), tetapi tidak terpisah di layar.

Selain itu tidak ada cara membatasi akses: siapa pun yang punya `purchase:po:read` melihat seluruh RM kandidat, termasuk fragrance.

## 3. Goals

1. Menyediakan tiga list RM kandidat yang terpisah: fragrance, general local, general import.
2. Memisahkan hak akses fragrance dari general — termasuk hak membuat PO dari kandidat fragrance.
3. Tidak mengubah struktur database (nol migrasi).
4. Tidak menduplikasi logika periode/exclusion/mapping — dibagikan lewat DB service internal `candidates.bucket.service.ts`.
5. Mempertahankan endpoint dan kartu ringkasan gabungan yang sudah dipakai di `/purchase/draft`.

### Non-Goals (Out of Scope)

- Menegakkan invarian "tepat satu preferred supplier" di level database (lihat §4.2).
- Memecah sub-modul `purchase/po/suppliers` (compare supplier per RM) — tetap satu.
- Mengubah `open-by-rm` maupun `po.schema.ts`.
- Mengubah endpoint `GET /purchase/po/candidates` yang lama.
- Perubahan Prisma schema/migrasi apa pun.
- Permission key `create` terpisah untuk bucket general.
- UI berbentuk tab — user secara eksplisit menolak tab, polanya sub-menu sidebar.

## 4. Klasifikasi Bucket

### 4.1 Aturan Bucket

RM di-bucket lewat **preferred supplier**-nya (`SupplierMaterial.is_preferred = true`), join ke `Supplier`:

| Bucket | Predikat supplier |
|---|---|
| `fragrance` | `supplier.is_fragrance = true` |
| `general-local` | `supplier.is_fragrance = false` **AND** `supplier.source = 'LOCAL'` |
| `general-import` | `supplier.is_fragrance = false` **AND** `supplier.source = 'IMPORT'` |

Bucket `fragrance` **tidak** memfilter `source` — supplier fragrance masuk bucket fragrance apa pun `source`-nya.

**Tidak ada migrasi DB.** Semua kolom sudah ada:

- `Supplier.is_fragrance` — `Boolean`, sudah ada beserta 6 index.
- `Supplier.source` — enum `SupplierSource` (`LOCAL` | `IMPORT`).
- `SupplierMaterial.is_preferred` — `Boolean`.

### 4.2 Invarian & Risiko

**Invarian:** setiap RM aktif punya **tepat satu** preferred supplier. User menyatakan ini wajib, dan sudah **diverifikasi di DB dev** (database `flamboyan`) pada 2026-08-29:

- 25 RM aktif
- 0 RM aktif tanpa preferred supplier
- 0 RM dengan lebih dari satu preferred supplier

Konsekuensi desain: **tidak ada bucket fallback**, dan **tidak ada field `has_preferred_supplier`**. Setiap RM aktif jatuh ke tepat satu bucket.

**Risiko yang diterima:** invarian ini saat ini hanya konvensi aplikasi, **bukan constraint DB**. `packages/shared/src/inventory/rm/rm.schema.ts` baris ~36 hanya me-refine `.length <= 1` (maksimal satu, bukan tepat satu), dan `suppliers` di `RequestRMSchema` bersifat optional. Menegakkannya di DB dinyatakan **out of scope** untuk fitur ini.

## 5. Scope Backend

Struktur sekarang:

```
apps/api/src/modules/application/purchase/po/candidates/
  candidates.{schema,service,controller,route}.ts
```

Tambah tiga sub-modul di bawah `candidates/`:

```
candidates/fragrance/fragrance.{schema,service,controller,route}.ts
candidates/general-local/general-local.{schema,service,controller,route}.ts
candidates/general-import/general-import.{schema,service,controller,route}.ts
```

### 5.1 Endpoint Baru

| Method + Path | Permission |
|---|---|
| `GET /purchase/po/candidates/fragrance` | `purchase:candidates:fragrance:read` |
| `GET /purchase/po/candidates/general/local` | `purchase:candidates:general:read` |
| `GET /purchase/po/candidates/general/import` | `purchase:candidates:general:read` |
| `GET /purchase/po/candidates/fragrance/:rm_slug/suppliers` | `purchase:candidates:fragrance:read` |
| `POST /purchase/po/candidates/fragrance/:rm_slug/add-to-draft` | `purchase:candidates:fragrance:read` + `purchase:candidates:fragrance:create` |

Query params **sama persis** dengan endpoint lama: `month?`, `year?` (default = bulan/tahun berjalan).

Endpoint lama `GET /purchase/po/candidates` **tetap hidup** dengan permission `purchase:po:read` — tidak diubah sama sekali, karena masih dipakai kartu ringkasan di halaman `/purchase/draft`.

Scoped fragrance compare memastikan RM aktif memiliki tepat satu preferred supplier aktif yang fragrance. Scoped add juga memastikan supplier terpilih aktif, terkait ke RM, dan fragrance. Kegagalan scope/classification selalu 403 generik `Fragrance candidate access is not permitted`, tanpa membocorkan eksistensi atau klasifikasi. Add mengembalikan 201, baik saat membuat draft supplier maupun memperbarui draft terbaru supplier tersebut.

Sejak commit `d940cd3`, scoped add diserialisasi per `supplier_slug` dengan transaction advisory lock. Lock dimiliki `advisoryLockPrisma` pada pool khusus `max: 5` per proses API (timeout transaksi luar 30 detik), sedangkan create/replace PO yang didelegasikan tetap memakai main pool. Request supplier yang sama berjalan serial; supplier berbeda dapat berjalan paralel sampai ceiling pool tersebut. Tidak ada table lock.

### 5.2 Implementasi Query

Extend `where` yang sudah ada di `listCandidates` dengan filter Prisma nested pada `rm.supplier_materials`:

```ts
rm: {
  ...,
  supplier_materials: {
    some: {
      is_preferred: true,
      supplier: { is_fragrance: <bool>, source: <'LOCAL' | 'IMPORT'> },
    },
  },
}
```

- Bucket `fragrance` mengirim `{ is_fragrance: true }` saja — tanpa `source`.
- Pakai **Prisma query builder**, bukan `$queryRaw`.
- Response perlu nama supplier, jadi `include` `supplier_materials` (dengan `where: { is_preferred: true }`) beserta relasi `supplier`-nya.

### 5.3 Aturan Anti-Duplikasi

Logika **filter periode + exclusion PO aktif + mapping response** berada di DB service internal `candidates.bucket.service.ts` — **jangan di-copy-paste 3x**. File ini adalah service layer yang menyentuh Prisma, konsisten dengan aturan D1; ketiga bucket service hanya meneruskan predikat supplier.

## 6. Scope Shared Schema

`packages/shared/src/purchase/po/candidates.schema.ts` tetap menjadi base (`QueryPurchaseRmCandidateSchema` + `ResponsePurchaseRmCandidateSchema`). Ketiga bucket memakai satu kontrak bersama karena bentuk wire-nya identik:

- `packages/shared/src/purchase/po/candidates/bucket.schema.ts`
- `packages/shared/src/purchase/po/candidates/bucket.schema.test.ts`

Schema bucket me-reexport query base apa adanya dan meng-`.extend()` response base dengan field preferred supplier:
  - `supplier_slug`
  - `supplier_name`
  - `source` (`z.enum(SupplierSource)`)

Satu test schema menguji query re-export, response untuk `LOCAL`/`IMPORT`, source invalid, dan supplier fields wajib. Predikat backend—bukan bentuk response—yang membedakan fragrance, general local, dan general import.

## 7. Scope RBAC / Permissions

File: `packages/shared/src/rbac/permissions.ts`, grup `purchase`. Preseden yang diikuti: grup `supplier` yang sudah punya `fragranceRead` / `fragranceCreate` / `fragranceUpdate` / `fragranceDelete` / `fragranceRestore`.

### 7.1 Key Baru

| Key | Deskripsi |
|---|---|
| `purchase:candidates:general:read` | Lihat RM kandidat order general (local & import) |
| `purchase:candidates:fragrance:read` | Lihat RM kandidat order fragrance |
| `purchase:candidates:fragrance:create` | Buat/tambah PO dari RM kandidat fragrance |

### 7.2 Keputusan yang Sudah Difinalkan

- General local & import **berbagi satu key read** (`purchase:candidates:general:read`). Tidak dipecah dua.
- Fragrance **benar-benar terpisah**, termasuk hak create-nya sendiri. Artinya: orang yang boleh bikin PO general **belum tentu** boleh bikin PO fragrance.
- Alur "Bandingkan Supplier → tambah ke PO" di halaman **general** tetap dijaga `purchase:po:create` (key lama). Di halaman **fragrance** dijaga `purchase:candidates:fragrance:create`.
- **Tidak ada** key create terpisah untuk general.

### 7.3 Kontrak Authorization Draft Final

`POST /purchase/po` dan `PUT /purchase/po/:slug` menerima `purchase:po:create` atau fragrance-create pada route, lalu middleware menurunkan capability data-level:

| Capability | Permission efektif | Scope write |
|---|---|---|
| `GENERAL_ONLY` | `purchase:po:create` saja | Semua RM harus terklasifikasi non-fragrance |
| `FRAGRANCE_ONLY` | fragrance-read + fragrance-create, tanpa `purchase:po:create` | Supplier target dan semua RM harus fragrance |
| `BOTH` | Kedua bundle | General maupun fragrance |

Service mengunci resource klasifikasi dalam transaksi sebelum memutuskan scope: RM unik diurutkan lalu `FOR UPDATE`, semua `supplier_materials` terkait diurutkan `(raw_material_id, id)` lalu `FOR UPDATE`, dan supplier terkait diurutkan `id` lalu `FOR UPDATE`. Replace mengunci gabungan RM lama dan baru. Scope yang tidak cocok/tidak dapat diklasifikasi menghasilkan 403 generik `Purchase Order draft write is not permitted`.

- **General:** bucket general → compare legacy (memerlukan `purchase:po:read`) → create/replace biasa (`purchase:po:create`).
- **Fragrance scoped:** bucket → scoped compare → scoped add; tidak memerlukan `purchase:po:read` atau `purchase:po:create`.
- **Legacy:** combined card/list, compare lama, dan create/replace lama tetap tersedia. Pemegang kedua bundle mendapat `BOTH`.

### 7.4 Role Bundles / Rollout

Assignment Position non-sistem adalah operasi deployment terpisah: buyer general = general-read + `po:read` + `po:create`; buyer fragrance = fragrance-read + fragrance-create, tanpa `po:read`. Dokumen ini tidak mengklaim assignment atau manual smoke sudah dilakukan.

## 8. Scope Frontend

Pola yang diikuti = **Suppliers** (General `/suppliers` vs Fragrance `/suppliers/fragrance`): **sub-menu sidebar dengan halaman terpisah**. **Bukan tab** — user secara eksplisit menolak tab.

### 8.1 Sidebar

`apps/web/src/components/layout/sidebar.config.ts`, di dalam grup "Purchase" yang sudah ada, tambah grup anak:

```
"RM Perlu Diorder"
  - Fragrance       /purchase/candidates/fragrance        perm purchase:candidates:fragrance:read
  - General Local   /purchase/candidates/general-local     perm purchase:candidates:general:read
  - General Import  /purchase/candidates/general-import    perm purchase:candidates:general:read
```

`BLOCKED_SUBMODULES` **tidak perlu diubah** — path `/purchase/candidates/*` bukan child dari `/purchase/po`.

Catatan: path frontend memakai `general-local` / `general-import` (satu segmen, ber-dash), sedangkan path backend memakai `general/local` / `general/import` (dua segmen). Perbedaan ini disengaja dan bukan salah tulis.

### 8.2 Route Files Baru

Di `apps/web/src/app/(application)/purchase/candidates/`:

- `fragrance/index.tsx`
- `general-local/index.tsx`
- `general-import/index.tsx`

Masing-masing `createFileRoute` + `loader` dengan `ensureQueryData` ke query bucket-nya.

### 8.3 Feature Layer

Di `apps/web/src/features/purchase/po/candidates/`:

| File | Perubahan |
|---|---|
| `candidates.service.ts` | +3 list bucket + scoped fragrance compare/add |
| `candidates.queries.ts` | `queryKey` mendapat dimensi bucket + scoped fragrance supplier key |
| `use.candidates.ts` | +3 read hook + scoped fragrance compare/action hook |
| `components/candidates-list.tsx` | **Baru.** Komponen list yang di-share ketiga halaman, dibedakan lewat props `data` + props permission untuk tombol aksi. Isi baris/empty state/error state **diangkat dari** `candidates-card.tsx` yang ada sekarang — **jangan ditriplikasi** |
| `components/rm-supplier-compare-dialog.tsx` | Satu dialog dipakai ketiga halaman; `scope="fragrance"` memilih scoped compare/add, sedangkan default `general` mempertahankan endpoint legacy |
| `components/candidates-card.tsx` | **Tetap ada** dan tetap dirender di `/purchase/draft` sebagai ringkasan gabungan (endpoint lama, perm `purchase:po:read`). User eksplisit minta ini dipertahankan |

## 9. Scope yang TIDAK Berubah

Ditulis eksplisit agar tidak ada scope creep:

- `suppliers.schema.ts` dan query inti compare supplier per RM tetap direuse. Endpoint legacy tetap ada; wrapper fragrance menambahkan scope/authorization tanpa menyalin query compare.
- `open-by-rm.schema.ts` dan sub-modulnya.
- `po.schema.ts`.
- Endpoint `GET /purchase/po/candidates` yang lama.
- Prisma schema — **nol migrasi**.

## 10. Testing

**Backend (unit):**
- 1 file per bucket — RM dengan preferred supplier bucket X muncul, bucket lain tidak.
- Penjaga invarian: jumlah hasil 3 bucket dijumlahkan **==** jumlah hasil endpoint `candidates` lama, untuk periode yang sama.

**Backend (integration):**
- 3 bucket route × (200 dengan perm yang benar, 403 tanpa perm), scoped compare 200/403, dan scoped add 201/403.
- Khusus fragrance: pastikan pemegang `purchase:candidates:general:read` **tidak** bisa mengakses endpoint fragrance.
- Uji `GENERAL_ONLY`/`FRAGRANCE_ONLY`/`BOTH`, generic 403, dan lock-order/race klasifikasi.

**Shared:**
- Satu `candidates/bucket.schema.test.ts` untuk kontrak response bersama ketiga bucket.

**Frontend:**
- Test untuk `candidates-list`.
- Minimal satu test yang memastikan tiap halaman memanggil endpoint bucket yang benar.

## 11. Sequencing

1. **Gate:** `packages/shared` (satu schema bucket bersama + RBAC keys) di-commit **lebih dulu**.
2. Setelah gate ter-commit, `backend-dev-flow` dan `frontend-dev-flow` jalan **paralel**.
3. Assignment bundle permission (§7.4) adalah deployment step terpisah dan tetap belum terverifikasi di dokumen ini.

## 12. Backend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | Bucket/action/compare/PO wire contracts berada di `packages/shared`; BE schema hanya re-export. |
| Schema 4-pair + Iron Law (R005) | yes | Base pairs dipakai; body PO route diturunkan dengan `.pick()`/`.required()`, tanpa export Create/Update turunan. |
| Mutation handler logActivity (R002) | yes | Scoped add dan create/replace PO mencatat activity. |
| ≥2 mutations → $transaction (R003) | yes | Draft create/replace transactional; classification dikunci sebelum delegated mutation. |
| Single mutation try/catch (R007) | N/A | Tidak ada standalone single mutation baru. |
| ApiResponse not c.json (R004) | yes | Semua controller memakai `sendSuccess`; scoped add eksplisit 201. |
| Route default export (R006) | yes | Ketiga route bucket default-export Hono. |
| DB-isolation — only service touches prisma (D1) | yes | Prisma hanya di candidate/PO service. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | Struktur schema→service→controller→route canonical; tidak ada repository/cycle/cross-feature service import. |
| Index design (backend-database) | N/A | Tidak ada schema/migration; relasi/index existing dipakai. |
| Raw SQL safety (backend-service §B) | yes | Lock query tagged `Prisma.sql`, typed rows, `Prisma.join`, deterministic ordering, di dalam transaction. |
| HTTP status codes (backend-controller-routes) | yes | Read 200, scoped add 201, validation 400, permission/scope 403. |
| Type safety — no any, Record<string, any>, bare Function (R001) | yes | DTO konkret, `Prisma.TransactionClient`, typed raw rows; tanpa `any`/double assertion. |
| No z.coerce.* — strict contract + shared validated boundary helpers (R009/F007) | yes | JSON strict; URL memakai `zQueryNumber`; tanpa `z.coerce.*`. |
| Testing — unit + integration (backend-testing) | yes | Bucket partition, auth matrix, generic 403, lock/race, scoped compare/add dan 201 tercakup. |
| Import pipeline (backend-import-pipeline) | N/A | Tidak ada import/worker. |
| Export CSV (backend-export-csv) | N/A | Tidak ada export. |

## 13. Frontend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | yes | Shared DTO dan `PermissionKey` konkret digunakan. |
| Return type `unknown` — use specific DTO (F006) | yes | Service/action mengembalikan candidate/compare/PO DTO. |
| Mutation-hook naming (F002) | yes | Scoped add memakai `useAction*`. |
| Component ≤400 lines (F003, advisory) | yes | List dan compare dialog terpisah, masing-masing di bawah batas advisory. |
| useMutation explicit generic (F004) | yes | Scoped action memiliki response/error/request generic eksplisit. |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | yes | FE import langsung bucket/action/compare/PO schema dari `@erp/shared`. |
| No z.coerce.* — strict contract, FE converts at form boundary (F007, BLOCKING) | yes | Qty/rate dikonversi sebelum strict action parse. |
| No cross-feature .service.ts import (FS1) | yes | Candidate feature memiliki transport sendiri. |
| Layer direction (FL1-FL3) | yes | shared schema → service → queries → hooks → components/routes. |
| Leaf-prefix naming (FN1) | yes | Nama leaf-local dipertahankan tanpa dotted ancestor repetition. |
