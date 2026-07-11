# RM Import — Supplier by Code (Refactor)

**Date:** 2026-06-30
**Branch:** `feature/rm-import-export-supplier-code`
**Scope:** Import only. Export deferred.

---

## Problem

Saat ini kolom `SUPPLIER` di template import RM menerima **nama** supplier dan menggunakan `getOrCreateSupplier` — artinya supplier bisa dicreate langsung dari file import. Ini melanggar aturan baru: supplier hanya bisa dibuat dari module Suppliers sendiri.

---

## Solution

Ganti kolom `SUPPLIER` untuk menerima **code** supplier (field `code` di tabel `suppliers`, unique, max 15 char). Import tidak lagi membuat atau meng-upsert supplier. Jika code tidak ditemukan di DB, baris dianggap error saat preview.

---

## Changes

### 1. Template Columns

| Sebelum | Sesudah |
|---------|---------|
| BARCODE | BARCODE |
| MATERIAL NAME | MATERIAL NAME |
| CATEGORY | CATEGORY |
| UOM | UOM |
| MOQ | MOQ |
| MIN STOCK | MIN STOCK |
| LEAD TIME | LEAD TIME |
| SUPPLIER (name) | SUPPLIER (code) |
| LOCAL/IMPORT | ~~dihapus~~ |
| COUNTRY | ~~dihapus~~ |
| CURRENCY | ~~dihapus~~ |
| PRICE | PRICE |

Kolom `LOCAL/IMPORT`, `COUNTRY`, `CURRENCY` hanya digunakan untuk create supplier — sekarang tidak relevan.

### 2. `import/import.schema.ts`

- Hapus `source`, `country`, `currency` dari `RM_IMPORT_HEADERS`
- Hapus field tersebut dari `RMImportRowSchema`
- Hapus `source`, `country`, `currency` dari `RMImportPreviewRow`
- Field `supplier` di schema: tetap optional string, max 15 char (sesuai `Supplier.code @db.VarChar(15)`)

### 3. `import/import.service.ts` — `preview()`

Tambah DB validation setelah parsing semua baris:

1. Kumpulkan unique supplier codes dari semua parsed rows (valid maupun tidak)
2. Batch query: `SELECT code, deleted_at FROM suppliers WHERE code IN (...)`
3. Build `activeCodeSet` dan `deletedCodeSet`
4. Re-scan `previewRows`: baris dengan supplier code yang tidak ada di `activeCodeSet`:
   - Tidak ada di DB → append error `"Supplier code '${code}' tidak ditemukan di sistem"`
   - Ada tapi soft-deleted → append error `"Supplier code '${code}' sudah dihapus, restore dulu via halaman Supplier"`
5. Recalculate `valid`/`invalid` count setelah validasi ini

> DB call ini **hanya** dijalankan jika ada setidaknya satu baris dengan supplier code (skip jika semua supplier kosong).

### 4. `import/queue/rm-import.worker.ts`

Ganti supplier resolution:

**Sebelum:**
```ts
const supplierDataMap = new Map<string, { source, country, currency }>();
// ...
for (const [name, data] of supplierDataMap) {
    const { id, restored } = await getOrCreateSupplier(tx, { name, ...data });
}
```

**Sesudah:**
```ts
const supplierCodes = new Set<string>();
for (const r of rowsToProcess) {
    if (r.supplier) supplierCodes.add(r.supplier);
}

const suppliers = await prisma.supplier.findMany({
    where: { code: { in: [...supplierCodes] }, deleted_at: null },
    select: { id: true, code: true },
});
const supplierMap: Record<string, number> = {};
for (const s of suppliers) supplierMap[s.code] = s.id;

// Codes dalam cache tapi tidak di DB → warning (defensive, preview sudah handle)
for (const code of supplierCodes) {
    if (!supplierMap[code]) warnings.push(`Supplier code "${code}" tidak ditemukan, diabaikan`);
}
```

Tidak ada lagi `$transaction` untuk supplier resolution — diganti single `findMany`.

### 5. `lib/get-or-create.ts`

Hapus fungsi `getOrCreateSupplier`. Setelah perubahan worker, fungsi ini orphan. `rm.service.ts` punya private copy sendiri (untuk CRUD manual RM) yang tidak terpengaruh.

### 6. `bulk/bulk.upsert.ts`

Tidak ada perubahan struktural. `supplierMap[row.supplier!]` tetap bekerja — key sekarang code bukan name, tapi interface `Record<string, number>` identik.

---

## Invariants

- Supplier **tidak pernah** dibuat dari proses import RM
- Preview **selalu** error jika supplier code tidak ada / soft-deleted
- Worker bersifat defensive: code tidak ditemukan → warning + skip (tidak throw), karena preview sudah filter
- `bulkUpsertSupplierMaterials` tidak berubah — `is_preferred` reset dan upsert behaviour sama persis

---

## Tests to Update

| File | Change |
|------|--------|
| `import.service.test.ts` | Mock prisma supplier lookup; test code valid, tidak ada, dan soft-deleted |
| `import.worker.test.ts` | Ganti `supplier: "PT Test Supplier"` → `supplier: "SUP-001"` (code); hapus test `getOrCreateSupplier`; ganti DB assertions dari name ke code |
| `import.route.test.ts` | Periksa apakah ada assertions terkait supplier source/country/currency yang perlu dihapus |

---

## Out of Scope

- Export CSV (deferred)
- Perubahan pada RM CRUD (`rm.service.ts` — supplier via slug/inline-create tetap berjalan)
- Perubahan pada module Suppliers sendiri
