# Charge Category (Master)

**Base Path:** `/api/app/master/charge-category`
**Source:** `src/modules/application/master/charge-category/`
**Tests:** `src/test/master/charge-category/`
**Prisma Model:** `PurchaseChargeCategory`

Master "Jenis Biaya PO" yang diatur Purchase Admin dan Accounting. Setiap jenis
menentukan perlakuan akuntansi (`treatment`) dan pihak penagih (`billed_by`)
untuk biaya tambahan Purchase Order. Charge PO menyalin keduanya sebagai snapshot
saat jenis itu pertama kali dipakai PO; PO yang sudah memakai sebuah jenis tetap memakai snapshot-nya walau
biayanya dikirim ulang, sehingga perubahan klasifikasi di master hanya berlaku untuk PO yang baru memakai jenis itu.

## 1. Scope

| Fitur | Endpoint |
| --- | --- |
| List + search + filter aktif (halaman master dan picker PO) | `GET /` |
| Detail | `GET /:id` |
| Tambah | `POST /` |
| Ubah (termasuk menonaktifkan) | `PUT /:id` |
| Hapus (hanya bila belum dipakai) | `DELETE /:id` |

Out of scope: currency per charge (fitur lanjutan), alokasi landed cost per RM,
pembayaran ke pihak ketiga.

## 2. Alur

```mermaid
flowchart LR
  A[Accounting / Purchase Admin] -->|CRUD| M[(purchase_charge_categories)]
  P[Editor PO / Amend] -->|category_slug| R[resolveChargeCategories]
  R -->|aktif atau sudah dipakai PO ini| M
  R -->|snapshot treatment + billed_by| C[(purchase_order_charges)]
```

Layer: `charge-category.route.ts` (permission + validasi) → `.controller.ts`
(`sendSuccess`, `logActivity`) → `.service.ts` (Prisma, transaksi, advisory lock).

## 3. Kontrak (SSOT)

Sumber tunggal: `packages/shared/src/master/charge-category/charge-category.schema.ts`
(`@erp/shared/master/charge-category/charge-category.schema`; BE me-re-export).

```ts
export const QueryChargeCategorySchema = z.object({
  search: z.string().trim().max(100).optional(),
  is_active: zQueryBool.optional(),
  sortBy: z.enum(["name", "created_at"]).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(20).optional(),
});
export type QueryChargeCategoryDTO = z.infer<typeof QueryChargeCategorySchema>;

export const ParamChargeCategorySchema = z.object({
  id: zQueryNumber.pipe(z.number().int().positive()),
});
export type ParamChargeCategoryDTO = z.infer<typeof ParamChargeCategorySchema>;

// Zod 4 forbids .partial() on refined objects; the base is exported for the PUT (partial) route.
export const RequestChargeCategoryBaseSchema = z.object({
  name: z.string().trim().min(1, "Nama jenis biaya wajib diisi").max(100),
  treatment: PurchaseChargeTreatmentEnumSchema,
  billed_by: PurchaseChargeBilledByEnumSchema,
  default_charge_type: PurchaseOrderChargeTypeEnumSchema.nullable().optional(),
  default_percent_value: z.number().finite().min(0.01).max(100).nullable().optional(),
  // No .default(): Zod 4 applies defaults inside .partial(), so a PUT without is_active would re-activate. Create defaults to true server-side.
  is_active: z.boolean().optional(),
});
export type RequestChargeCategoryBaseDTO = z.input<typeof RequestChargeCategoryBaseSchema>;
export const RequestChargeCategorySchema = RequestChargeCategoryBaseSchema.superRefine((value, ctx) => {
  if (value.default_percent_value != null && value.default_charge_type !== "PERCENT") {
    ctx.addIssue({ code: "custom", path: ["default_percent_value"], message: "Persentase default hanya untuk tipe Persentase" });
  }
});
export type RequestChargeCategoryDTO = z.input<typeof RequestChargeCategorySchema>;

export const ResponseChargeCategorySchema = z.object({
  id: z.number().int().positive(),
  slug: z.string(),
  name: z.string(),
  treatment: PurchaseChargeTreatmentEnumSchema,
  billed_by: PurchaseChargeBilledByEnumSchema,
  default_charge_type: PurchaseOrderChargeTypeEnumSchema.nullable(),
  default_percent_value: z.number().nullable(),
  is_active: z.boolean(),
  is_system: z.boolean(),
  created_at: zDate,
  updated_at: zDate,
}).strict();
```

| Field | Tipe | Catatan |
| --- | --- | --- |
| `name` | string 1–100 | Unik tanpa membedakan huruf besar/kecil; slug dibuat backend |
| `treatment` | `LANDED_COST` \| `INPUT_VAT` \| `PREPAID_TAX` \| `PERIOD_EXPENSE` | Enum `PurchaseChargeTreatment` di `@erp/shared` |
| `billed_by` | `SUPPLIER` \| `THIRD_PARTY` | Enum `PurchaseChargeBilledBy`; `SUPPLIER` masuk tagihan supplier (basis termin) |
| `default_charge_type` | `PERCENT` \| `FIXED` \| null | Default untuk editor PO (FE saja) |
| `default_percent_value` | 0,01–100 \| null | Hanya bila `default_charge_type = PERCENT` (POST: refine schema; PUT: dicek service pada hasil gabungan) |
| `is_active` | boolean opsional | POST tanpa nilai → `true` (service). PUT tanpa nilai → tidak diubah. Tanpa `.default()` karena Zod 4 mengisi default di dalam `.partial()` |

PUT memakai `RequestChargeCategoryBaseSchema.partial()` (Zod 4 menolak `.partial()`
pada objek ber-refine).

## 4. Routing

| Method | Path | Permission | Input | Status |
| --- | --- | --- | --- | --- |
| GET | `/` | `master:charge_category:read` | `search?`, `is_active?`, `sortBy?` (`name`\|`created_at`), `sortOrder?`, `page?`, `take?` (≤ 500) | 200 |
| POST | `/` | `master:charge_category:create` | `RequestChargeCategorySchema` | 201 |
| GET | `/:id` | `master:charge_category:read` | numeric `id` | 200 |
| PUT | `/:id` | `master:charge_category:update` | `RequestChargeCategoryBaseSchema.partial()` | 200 |
| DELETE | `/:id` | `master:charge_category:delete` | numeric `id` | 200 `{ deleted: 1 }` |

Mutasi menulis activity log. Role Staff Purchasing mendapat `master:charge_category:read`
(seed) agar picker di editor PO bisa dimuat; bundle kapabilitas draft PO juga memuatnya.

## 5. Database

```prisma
model PurchaseChargeCategory {
  id                    Int                      @id @default(autoincrement())
  slug                  String                   @unique @db.VarChar(100)
  name                  String                   @unique @db.VarChar(100)
  treatment             PurchaseChargeTreatment
  billed_by             PurchaseChargeBilledBy
  default_charge_type   PurchaseOrderChargeType?
  default_percent_value Decimal?                 @db.Decimal(6, 2)
  is_active             Boolean                  @default(true)
  is_system             Boolean                  @default(false)
  created_at            DateTime                 @default(now())
  updated_at            DateTime                 @updatedAt
  charges               PurchaseOrderCharge[]

  @@index([is_active, name])
  @@map("purchase_charge_categories")
}
```

Migrasi `20261014090000_purchase_charge_categories` membuat tabel, baris sistem
`legacy-other` ("Biaya lain (legacy)", LANDED_COST, SUPPLIER), lalu memindahkan
semua charge lama ke baris itu. Rollback manual: `down.sql` di folder migrasi.
`PurchaseOrderCharge.category_id` → FK `ON DELETE RESTRICT`, ber-index.

Seed awal ada di `prisma/seed-data/purchase-charge-categories.ts` (12 jenis + baris sistem
`legacy-other`, bisa diubah Accounting). Impor (pihak ketiga): Freight, Asuransi Pengiriman, Bea Masuk,
Jasa Forwarder / EMKL, Biaya Pelabuhan (THC / Handling) — LANDED_COST; PPN Impor — INPUT_VAT; PPh 22
Impor — PREPAID_TAX; Demurrage / Denda Penumpukan, Biaya Admin Bank / Transfer — PERIOD_EXPENSE. Lokal
(supplier): PPN Lokal 11% (INPUT_VAT, PERCENT 11), Ongkos Kirim Lokal, Biaya Kemasan / Packing —
LANDED_COST.

Dipakai `prisma/seed.ts` dan seeder mandiri `bun run db:seed:charge-categories` (apps/api). Seeder
mandiri aman untuk DB yang sudah berisi data: hanya membuat jenis yang belum ada (tidak menimpa editan
Accounting) dan menambahkan `master:charge_category:read` ke Role (Jabatan) `staff-purchasing` bila belum ada.
Jalankan setelah `prisma migrate deploy`.

## 6. Aturan dan error

| HTTP | Kode / pesan | Pemicu |
| --- | --- | --- |
| 400 | "Nama jenis biaya sudah digunakan" | Nama sama (tanpa membedakan huruf besar/kecil) |
| 409 | `CHARGE_CATEGORY_LIMIT` "Batas 200 jenis biaya aktif tercapai; nonaktifkan yang tidak dipakai" | Create aktif / mengaktifkan saat sudah 200 aktif |
| 409 | `CHARGE_CATEGORY_SYSTEM` "Jenis biaya sistem tidak dapat diubah atau dihapus" | Hapus baris `is_system`, atau ubah `name`/`treatment`/`billed_by`-nya (menonaktifkan tetap boleh) |
| 409 | `CHARGE_CATEGORY_IN_USE` "Jenis biaya masih dipakai oleh Purchase Order; nonaktifkan saja" | Hapus kategori yang dirujuk charge PO (juga dari FK P2003) |
| 404 | "Jenis biaya tidak ditemukan" | `id` tidak ada |
| 422 | "Persentase default hanya untuk tipe Persentase" (path `default_percent_value`) | Persen terisi dengan tipe bukan PERCENT (validator POST atau service PUT) |

Batas 200 aktif menjamin picker PO (satu halaman `take = 500`) selalu lengkap.
Create, update, dan delete mengambil `pg_advisory_xact_lock(hashtext('master:charge-category:capacity'))` sebelum
membaca, sehingga hitungan aktif dan cek nama terserialisasi.

## 7. Testing

```bash
cd apps/api
NODE_ENV=test bun test --serial src/test/master/charge-category
cd ../../packages/shared && bun test src/master/charge-category
```

## 8. Checklist perubahan

- Ubah schema di `@erp/shared` dulu, test schema RED → GREEN.
- Service/route: test RED → GREEN (`charge-category.service.test.ts`, `.routes.test.ts`).
- Kolom baru di `where`/`orderBy` → index + migrasi.
- Perbarui dokumen ini, `frontend-integration.md`, dan Postman folder `Master/Charge Category`.
- `bun run typecheck` di `apps/api`.

## 9. Cross-references

- [Frontend integration](./frontend-integration.md)
- [Purchase Order](../../purchase/po/README.md) — pemakaian `category_slug`, tagihan supplier, `charge_breakdown`
- [CONVENTIONS.md](../../../CONVENTIONS.md)
- Spec: `docs/superpowers/specs/2026-10-14-po-charge-category-design.md`
