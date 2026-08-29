# Split PO RM Candidates jadi 3 Bucket (Fragrance / General Local / General Import)

**Date:** 2026-08-29
**Branch:** `feature/po-fragrance-split`
**Status:** Approved for planning
**Scope:** Memecah sub-fitur "candidates" pada modul `purchase/po` menjadi tiga bucket terpisah (fragrance, general local, general import) — tiga endpoint baru, tiga halaman frontend baru dengan sub-menu sidebar, dan tiga permission key baru. Endpoint + kartu gabungan yang lama tetap hidup.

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
4. Tidak menduplikasi logika periode/exclusion/mapping — dibagikan lewat helper internal.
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

Query params **sama persis** dengan endpoint lama: `month?`, `year?` (default = bulan/tahun berjalan).

Endpoint lama `GET /purchase/po/candidates` **tetap hidup** dengan permission `purchase:po:read` — tidak diubah sama sekali, karena masih dipakai kartu ringkasan di halaman `/purchase/draft`.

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

Logika **filter periode + exclusion PO aktif + mapping response** harus **di-share** sebagai helper internal di `candidates/` — **jangan di-copy-paste 3x**. Satu-satunya yang berbeda antar bucket adalah **predikat supplier**.

## 6. Scope Shared Schema

`packages/shared/src/purchase/po/candidates.schema.ts` tetap menjadi base (`QueryPurchaseRmCandidateSchema` + `ResponsePurchaseRmCandidateSchema`).

Tambah file di `packages/shared/src/purchase/po/candidates/` untuk tiap bucket:

- **Query schema**: **di-reexport** dari base — bentuknya identik, jangan diduplikasi.
- **Response schema**: meng-`.extend()` base dengan field supplier preferred:
  - `supplier_slug`
  - `supplier_name`
  - `source` (`z.enum(SupplierSource)`)

Test schema ditulis mengikuti pola `packages/shared/src/purchase/po/candidates.schema.test.ts` yang sudah ada — satu file test per bucket.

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

### 7.3 Rollout Seed (langkah wajib, jangan terlewat)

Key baru **wajib di-seed ke role yang relevan**; kalau tidak, halaman baru tidak terlihat oleh siapa pun.

Mekanisme seed yang sudah ada: **`apps/api/prisma/seed.ts`**. Di baris 13 file itu, `ALL_PERM_KEYS = getAllPermissions().map((p) => p.key)` — di-import dari `apps/api/src/lib/permissions.ts`, yang hanya `export * from "@erp/shared/rbac/permissions"`. `ALL_PERM_KEYS` dipakai untuk meng-upsert position `superadmin` dan `developer`, sehingga kedua role sistem itu **otomatis** mendapat key baru begitu key ditambahkan di `packages/shared/src/rbac/permissions.ts` dan seed dijalankan ulang.

Position non-sistem (mis. `staff`, yang di-seed dengan `permissions: []`) dan seluruh position produksi **tidak** ikut otomatis. Pemberian key baru ke role-role tersebut dilakukan lewat manajemen Position/IAM. Ini adalah **langkah tersendiri di implementation plan** dan harus dieksekusi eksplisit.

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
| `candidates.service.ts` | +3 fungsi list (satu per bucket) |
| `candidates.queries.ts` | `queryKey` mendapat dimensi bucket |
| `use.candidates.ts` | +3 hook tipis (satu per bucket) |
| `components/candidates-list.tsx` | **Baru.** Komponen list yang di-share ketiga halaman, dibedakan lewat props `data` + props permission untuk tombol aksi. Isi baris/empty state/error state **diangkat dari** `candidates-card.tsx` yang ada sekarang — **jangan ditriplikasi** |
| `components/rm-supplier-compare-dialog.tsx` | **Tidak berubah.** Satu dialog dipakai ketiga halaman |
| `components/candidates-card.tsx` | **Tetap ada** dan tetap dirender di `/purchase/draft` sebagai ringkasan gabungan (endpoint lama, perm `purchase:po:read`). User eksplisit minta ini dipertahankan |

## 9. Scope yang TIDAK Berubah

Ditulis eksplisit agar tidak ada scope creep:

- `suppliers.schema.ts` dan sub-modul `purchase/po/suppliers` (compare supplier per RM) — **tetap satu, tidak dipecah**. Alasan: itu drill-down setelah RM dipilih; bucket sudah ditentukan di layar sebelumnya, dan tujuan compare justru melihat lintas-supplier.
- `open-by-rm.schema.ts` dan sub-modulnya.
- `po.schema.ts`.
- Endpoint `GET /purchase/po/candidates` yang lama.
- Prisma schema — **nol migrasi**.

## 10. Testing

**Backend (unit):**
- 1 file per bucket — RM dengan preferred supplier bucket X muncul, bucket lain tidak.
- Penjaga invarian: jumlah hasil 3 bucket dijumlahkan **==** jumlah hasil endpoint `candidates` lama, untuk periode yang sama.

**Backend (integration):**
- 3 route × (200 dengan perm yang benar, 403 tanpa perm).
- Khusus fragrance: pastikan pemegang `purchase:candidates:general:read` **tidak** bisa mengakses endpoint fragrance.

**Shared:**
- Schema test per bucket, mengikuti pola `candidates.schema.test.ts`.

**Frontend:**
- Test untuk `candidates-list`.
- Minimal satu test yang memastikan tiap halaman memanggil endpoint bucket yang benar.

## 11. Sequencing

1. **Gate:** `packages/shared` (schema per bucket + RBAC keys) di-commit **lebih dulu**.
2. Setelah gate ter-commit, `backend-dev-flow` dan `frontend-dev-flow` jalan **paralel**.
3. Langkah seed permission (§7.3) dieksekusi sebagai langkah tersendiri sebelum fitur dianggap selesai.
