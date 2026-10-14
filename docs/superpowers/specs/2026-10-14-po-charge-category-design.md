# Purchase — Jenis Biaya dan Scope Perhitungan PO (Design)

- Tanggal: 2026-10-14
- Branch: `feature/po-charge-category`
- Status: Approved — implemented in plan `2026-10-14-po-charge-category` (branch `feature/po-charge-category`); koreksi pasca-implementasi ditandai "(implementasi)"
- Fitur lanjutan yang sudah disepakati: **Fitur 2 — currency per charge** (spec terpisah, dikerjakan setelah fitur ini merge).

## 1. Ringkasan

Hari ini semua yang bukan harga barang di PO masuk satu keranjang "biaya" dan langsung
menambah `total_amount`. Sistem tidak bisa membedakan freight yang dibayar ke forwarder,
bea masuk ke DJBC, PPN masukan yang bisa dikreditkan, atau biaya yang memang ditagih supplier.
Akibatnya nominal termin ke supplier ikut memuat uang yang bukan hak supplier, dan accounting
tidak punya angka landed cost maupun pajak yang terpisah.

Fitur ini menambah master **Jenis Biaya** (`PurchaseChargeCategory`) yang dikelola Accounting,
mewajibkan setiap charge PO memilih jenis, dan menghasilkan beberapa scope angka dari atribut
jenis tersebut: nilai barang, tagihan supplier (basis termin), biaya pihak ketiga, total kas
keluar, landed cost, PPN masukan, pajak dibayar di muka, dan beban periode.

Prinsip: **fleksibel di taksonomi, kaku di matematika.** Accounting bebas menambah atau
menonaktifkan jenis; perilaku hitung tiap jenis dipilih dari atribut tetap yang dipahami sistem.

## 2. Keputusan yang Dikunci Saat Brainstorming

| # | Keputusan | Alasan |
|---|-----------|--------|
| K1 | Basis termin pembayaran = nilai barang + charge `billed_by = SUPPLIER` | Termin adalah kewajiban ke supplier; biaya forwarder/DJBC bukan tagihan supplier |
| K2 | `total_amount` tetap berarti total kas keluar (barang + semua charge) | Makna kolom lama tidak berubah; PO lama tidak bergeser |
| K3 | Snapshot `treatment` dan `billed_by` disimpan di baris charge | Perubahan master oleh Accounting tidak boleh mengubah makna PO yang sudah ORDERED |
| K4 | Hanya `supplier_payable_amount(_idr)` yang disimpan di PO; rincian scope lain dihitung saat baca | Termin dan status bayar butuh basis terkunci; rincian lain hanya untuk tampilan/ekspor |
| K5 | Charge PERCENT tetap berbasis subtotal barang | Sama dengan hari ini; DPP yang memuat freight supplier jadi fitur lanjutan |
| K6 | Landed cost di level PO, tidak dialokasikan per bahan baku | Aturan alokasi (per nilai/berat) belum ditentukan |
| K7 | Fitur currency per charge dipisah ke spec/plan berikutnya | Menghindari PR raksasa; pipeline total ini jadi fondasi |
| K8 | Master dipensiunkan lewat `is_active = false`; hapus hanya bila belum pernah dipakai | FK Restrict melindungi riwayat PO |

## 3. Non-Goals

- Currency per baris charge (Fitur 2).
- Pencatatan pembayaran ke pihak ketiga (forwarder, DJBC). PO hanya menampilkan totalnya.
- Alokasi landed cost ke HPP per bahan baku.
- Basis DPP PPN yang memuat charge supplier; Admin memakai tipe nominal bila perlu.
- Charge negatif (diskon).
- Ekspor accounting (CSV/sheet). Angka tersedia di response detail; ekspor menyusul.
- Penyelesaian selisih termin setelah cancel sisa (kelebihan bayar, refund, nota kredit). Selisih
  tercatat sebagai keadaan tersimpan dan ditampilkan; mekanisme penyelesaiannya di luar scope.
- Perubahan alur candidates, receipt, cancel, dan approval selain angka yang ditampilkan.

## 4. Aturan Bisnis

### 4.1 Master Jenis Biaya

- Atribut: `name` (unik tanpa membedakan huruf besar/kecil — implementasi, 1–100), `treatment`, `billed_by`, `default_charge_type` (opsional),
  `default_percent_value` (opsional, 0–100, hanya valid bila `default_charge_type = PERCENT`),
  `is_active` (default true), `is_system` (hanya baris legacy).
- `treatment` ∈ `LANDED_COST` | `INPUT_VAT` | `PREPAID_TAX` | `PERIOD_EXPENSE`.
- `billed_by` ∈ `SUPPLIER` | `THIRD_PARTY`.
- Hapus ditolak (409) bila `is_system = true` atau sudah dirujuk charge PO mana pun.
- Batas **200 jenis biaya aktif**. Create dengan `is_active = true` atau update yang mengaktifkan
  ditolak 409 `CHARGE_CATEGORY_LIMIT` bila jumlah aktif sudah 200; pemeriksaan jumlah dan penulisan
  diserialisasi dengan `pg_advisory_xact_lock` di transaksi yang sama (READ COMMITTED saja membiarkan
  dua penulis sama-sama membaca 199). Batas ini menjamin picker PO
  (yang membaca kategori aktif dalam satu halaman `take = 500`) tidak pernah kehilangan kategori
  aktif; menaikkan batas berarti menaikkan `take` picker atau menambah paginasi picker.
- Baris legacy boleh dinonaktifkan agar PO baru berhenti memakainya, tetapi tidak bisa dihapus
  dan `name`/`treatment`/`billed_by`-nya tidak bisa diubah (409 `CHARGE_CATEGORY_SYSTEM`).
- Seed awal (bisa diubah Accounting): Freight (LANDED_COST, THIRD_PARTY, FIXED), Bea Masuk
  (LANDED_COST, THIRD_PARTY, FIXED), PPN Impor (INPUT_VAT, THIRD_PARTY, FIXED), PPh 22 Impor
  (PREPAID_TAX, THIRD_PARTY, FIXED), PPN Lokal 11% (INPUT_VAT, SUPPLIER, PERCENT 11.00).

### 4.2 Charge PO memilih jenis

- `category_slug` wajib di setiap charge pada create draft, replace draft, ubah biaya-termin
  (`PATCH /:slug/financials`), dan amend.
- Server me-resolve slug → id di dalam transaksi yang sama dengan penulisan charge, lalu
  menyalin `treatment` dan `billed_by` master ke baris charge (snapshot). Implementasi (review
  whole-branch, keputusan user 2026-10-14): jenis yang sudah dipakai PO yang sama memakai snapshot
  baris PO itu, bukan nilai master terbaru, sehingga re-klasifikasi oleh Accounting tidak menggeser
  tagihan supplier PO yang hanya mengirim ulang charge-nya (menjaga K3). Baris kategori dikunci
  `FOR KEY SHARE` selama resolve agar hapus master yang bersamaan menunggu dan berakhir 409.
- Kategori harus ada dan aktif. Pengecualian: kategori nonaktif diterima bila sudah dipakai
  oleh charge PO yang sama (dibaca dari baris charge PO sebelum diganti). Tujuannya amend yang
  hanya mengubah harga tidak ditolak karena Accounting baru menonaktifkan sebuah jenis.
- Bila amend tidak mengirim `charges`, charge lama dipakai ulang beserta snapshot-nya (perilaku
  `chargeInputsFromRows` sekarang, ditambah kategori).
- `label` tetap bebas (misal "Bea Masuk HS 3302"); memilih jenis hanya mengisi default tipe dan
  persen, dan mengisi label dengan nama jenis bila label masih kosong (FE saja).

### 4.3 Perhitungan scope

Nilai per charge tidak berubah: PERCENT = persen × subtotal barang, FIXED = nominal, dalam mata
uang PO, dibulatkan per baris (ROUND_HALF_UP 2 dp) lalu dikali kurs untuk IDR, persis
`calculatePurchaseOrderCharges` sekarang.

| Scope | Rumus (mata uang PO; IDR = jumlah bagian IDR) | Disimpan |
|-------|-----------------------------------------------|----------|
| Nilai barang | Σ qty × harga | ya (`subtotal_amount`, ada) |
| Tagihan supplier | barang + Σ charge `billed_by = SUPPLIER` | ya (`supplier_payable_amount`, baru) |
| Pihak ketiga | Σ charge `billed_by = THIRD_PARTY` | hitung saat baca |
| Total kas keluar | barang + Σ semua charge | ya (`total_amount`, ada) |
| Landed cost | barang + Σ charge `treatment = LANDED_COST` | hitung saat baca |
| PPN masukan | Σ charge `INPUT_VAT` | hitung saat baca |
| Pajak dibayar di muka | Σ charge `PREPAID_TAX` | hitung saat baca |
| Beban periode | Σ charge `PERIOD_EXPENSE` | hitung saat baca |

Invarian: tagihan supplier + pihak ketiga = total kas keluar (mata uang PO dan IDR, per
pembulatan bagian yang sama).

`MAX_DOCUMENT_TOTAL` tetap diuji pada total kas keluar (mata uang PO dan IDR).

### 4.4 Termin pembayaran dan status bayar

- Draft (create/replace/financials): nominal termin = `percent_of_total` × tagihan supplier
  (`calculatePurchaseOrderPaymentTerms` dipanggil dengan tagihan supplier, bukan total).
- Approval: hitung ulang dengan kurs terkunci, basis tagihan supplier.
- Amend: `resolveAmendPaymentTerms` menerima tagihan supplier (PO dan IDR). Semua aturan lama
  pindah ke basis baru: jumlah termin = tagihan supplier; termin PAID terkunci; tanpa termin
  UNPAID, tagihan supplier IDR harus sama dengan jumlah IDR termin PAID; `AMEND_TOTAL_BELOW_PAID`
  dibandingkan dengan tagihan supplier.
- `percent_of_total` kolom tetap; maknanya menjadi persen dari tagihan supplier. Response dan
  print memberi label "dari tagihan supplier".
- Status bayar PO tetap dihitung dari jumlah termin PAID vs total termin
  (`recalculatePaymentStatus`); tidak berubah.
- Aturan yang hari ini berlaku pada total saat termin kosong atau total nol dipindah apa adanya
  ke tagihan supplier.
- Basis IDR termin: `calculatePurchaseOrderPaymentTerms` menerima pasangan basis yang sudah
  dihitung `{ amount, amountIdr }` (tagihan supplier PO dan IDR hasil penjumlahan per bagian),
  bukan menghitung ulang `amount × kurs`. Dengan kurs pecahan, penjumlahan per bagian dan
  `round(total × kurs)` bisa berbeda 0,01 dan membuat pemeriksaan kesamaan IDR pada amend
  seluruh-termin-PAID gagal.
- Cancel sisa (`REMAINDER_CANCELLED`): subtotal, charge PERCENT, dan semua scope dihitung ulang
  dari qty efektif; **baris charge ditulis ulang** dengan nilai baru (FIXED tetap, PERCENT ikut
  subtotal baru) dalam transaksi yang sama, sehingga detail, breakdown, dan print konsisten
  dengan total. Termin **tidak disentuh** (UNPAID maupun PAID) dan `payment_status` tidak
  dihitung ulang, sama seperti hari ini. Cancel tidak pernah ditolak karena termin sudah lunas.
- Selisih termin setelah cancel adalah **keadaan tersimpan**, bukan error. Pemulihan lewat amend
  hanya mungkin bila PO masih `ORDERED`/`PARTIALLY_RECEIVED` dan jumlah termin PAID ≤ tagihan
  supplier baru; pada `CANCELLED`/`RECEIVED`, atau bila termin PAID sudah melebihi tagihan
  supplier (`AMEND_TOTAL_BELOW_PAID`), selisih tetap tersimpan. Detail PO menampilkan catatan
  "Jumlah termin berbeda dari tagihan supplier" bila Σ termin ≠ tagihan supplier (§8.5).
  Penyelesaian finansialnya (refund/nota kredit) di luar scope (§3).

### 4.5 Yang tidak berubah

Guard status, versi, permission per kategori PO, kurs dan snapshot kurs, alur approval dan
candidates, receipt, nomor PO, activity log PO. Cancel berubah terbatas pada §4.4 (hitung ulang
dengan charge); alur qty dan status cancel tidak berubah.

## 5. Kontrak (`@erp/shared`)

### 5.1 Enum — `packages/shared/src/enums.ts`

```ts
export const PurchaseChargeTreatment = ["LANDED_COST", "INPUT_VAT", "PREPAID_TAX", "PERIOD_EXPENSE"] as const;
export const PurchaseChargeBilledBy = ["SUPPLIER", "THIRD_PARTY"] as const;
```
plus DTO type `PurchaseChargeTreatmentDTO`, `PurchaseChargeBilledByDTO` mengikuti pola enum lain.

### 5.2 Master — file baru `packages/shared/src/master/charge-category/charge-category.schema.ts`

Empat pasang sesuai Iron Law:

- `QueryChargeCategorySchema`: `search?`, `is_active?` (`zQueryBool`), `sortBy?` ∈ `name|created_at`,
  `sortOrder?`, `page`, `take` (pola `QueryUnitSchema`).
- `ParamChargeCategorySchema`: `id` via `zQueryNumber`.
- `RequestChargeCategorySchema` (`z.input`): `name`, `treatment`, `billed_by`,
  `default_charge_type?` (enum `PurchaseOrderChargeType`, nullable), `default_percent_value?`
  (number 0–100, nullable), `is_active` (boolean opsional; create tanpa nilai → true di service.
  Implementasi: tanpa `.default(true)` karena Zod 4 menerapkan default di dalam `.partial()`, sehingga
  PUT tanpa `is_active` akan mengaktifkan ulang kategori). Diekspor dua bentuk:
  `RequestChargeCategoryBaseSchema` (objek polos) dan `RequestChargeCategorySchema =
  Base.superRefine(...)` dengan aturan `default_percent_value` hanya boleh terisi bila
  `default_charge_type = PERCENT`. Zod 4 menolak `.partial()` pada objek ber-refine, jadi
  update memakai `RequestChargeCategoryBaseSchema.partial()` di route dan service memvalidasi
  kombinasi hasil gabungan (existing + patch) dengan aturan yang sama (422 `ValidationError`,
  path `default_percent_value` — implementasi; validator master proyek juga 422).
- `ResponseChargeCategorySchema` (`z.infer`): `id`, `slug`, `name`, `treatment`, `billed_by`,
  `default_charge_type` (nullable), `default_percent_value` (nullable), `is_active`,
  `is_system`, `created_at`, `updated_at` (`zDate`).
- Tidak ada bulk delete.

### 5.3 PO — `packages/shared/src/purchase/po/po.schema.ts`

- `PurchaseOrderChargeInputSchema` + `category_slug: z.string().trim().min(1).max(100)`.
- `PurchaseOrderChargeResponseSchema` + `category: { slug, name }`, `treatment`, `billed_by`.
- `ResponsePurchaseOrderSchema` + `supplier_payable_amount`, `supplier_payable_amount_idr`
  (nonnegative), `charge_breakdown: { third_party, landed_cost, input_vat, prepaid_tax, period_expense }`
  tiap-tiap `{ amount, amount_idr }`. `supplier_payable_*` wajib (list dan detail; backfill mengisi
  semua PO); `charge_breakdown` optional dan hanya di detail, karena list tidak membaca baris charge.
- `PurchaseOrderAmendAuditSchema`: entri `charges[]` + `category_name?`, `treatment?`, `billed_by?`
  (optional: entri lama tidak punya); `supplier_payable_amount?` dan
  `supplier_payable_amount_idr?` di before/after.
- Query list PO: tidak berubah (sort `total_amount` tetap).

### 5.4 Approval preview — `packages/shared/src/purchase/approval/approval.schema.ts`

`ResponsePurchaseOrderApprovalPreviewSchema` + `supplier_payable_amount`,
`supplier_payable_amount_idr`, `third_party_amount`, `third_party_amount_idr`.

### 5.5 Permission — `packages/shared/src/rbac/permissions.ts`

```
master.chargeCategoryRead    "master:charge_category:read"    Lihat jenis biaya PO
master.chargeCategoryCreate  "master:charge_category:create"  Tambah jenis biaya PO
master.chargeCategoryUpdate  "master:charge_category:update"  Edit jenis biaya PO
master.chargeCategoryDelete  "master:charge_category:delete"  Hapus jenis biaya PO
```

`purchase-capabilities.ts`: kapabilitas `draft` bertambah `master.chargeCategoryRead`, karena
editor draft dan drawer amend butuh picker jenis. Kapabilitas `read` tidak berubah. Seed
`purchaseStaffPermissions` bertambah read; posisi sistem sudah menerima semua permission.

## 6. Database

### 6.1 Prisma

```prisma
enum PurchaseChargeTreatment { LANDED_COST INPUT_VAT PREPAID_TAX PERIOD_EXPENSE }
enum PurchaseChargeBilledBy  { SUPPLIER THIRD_PARTY }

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

`PurchaseOrderCharge` bertambah:
```prisma
  category_id Int
  treatment   PurchaseChargeTreatment
  billed_by   PurchaseChargeBilledBy
  category    PurchaseChargeCategory @relation(fields: [category_id], references: [id], onDelete: Restrict)
  @@index([category_id])
```

`PurchaseOrder` bertambah:
```prisma
  supplier_payable_amount     Decimal @db.Decimal(18, 2)
  supplier_payable_amount_idr Decimal @db.Decimal(18, 2)
```

Indeks: `@@index([is_active, name])` melayani list master dengan filter aktif + sort nama;
`@@index([category_id])` melayani cek "sudah dipakai" sebelum hapus dan FK. Kolom PO baru tidak
dipakai di `where`/`orderBy`, tanpa indeks.

### 6.2 Migrasi (satu migrasi, urutan tetap)

1. `CREATE TYPE` dua enum; `CREATE TABLE purchase_charge_categories`.
2. `INSERT` baris legacy: slug `legacy-other`, name `Biaya lain (legacy)`, `LANDED_COST`,
   `SUPPLIER`, `is_system = true`, `is_active = true`.
3. `ALTER TABLE purchase_order_charges ADD COLUMN category_id, treatment, billed_by` (nullable).
4. `UPDATE purchase_order_charges SET category_id = <legacy.id>, treatment = 'LANDED_COST', billed_by = 'SUPPLIER'`.
5. `ALTER ... SET NOT NULL` ketiganya; tambah FK Restrict dan indeks.
6. `ALTER TABLE purchase_orders ADD COLUMN supplier_payable_amount, supplier_payable_amount_idr` (nullable);
   `UPDATE purchase_orders SET supplier_payable_amount = total_amount, supplier_payable_amount_idr = total_amount_idr`;
   `SET NOT NULL`.
7. Seed kategori awal (§4.1) di `apps/api/prisma/seed.ts` lewat upsert by slug, bukan di migrasi.

Verifikasi migrasi: jumlah charge dengan `category_id IS NULL` = 0; untuk semua PO
`supplier_payable_amount = total_amount`; test regresi PO lama lolos tanpa perubahan angka.

## 7. Backend

### 7.1 Struktur

Urutan commit mengikuti hook monorepo: pre-commit menjalankan `check` paket terdampak **beserta
dependennya** dan `check` bergantung pada `^build`, sehingga `@erp/api` di-build (`prisma generate` +
`tsc`) setiap kali `apps/api` atau `packages/shared` berubah. Karena itu migrasi (§6) dilengkapi
tahap kompatibilitas penulisan di commit yang sama (kolom baru diisi nilai legacy: `supplier_payable =
total`, kategori = `legacy-other`), kontrak shared dilengkapi mapping response BE dan fixture test di
commit yang sama, dan perubahan tipe `ChargeInput` dilakukan bersama semua pemanggilnya. Konkretnya:
commit DB membawa semua fixture test yang membuat PO lewat Prisma/SQL langsung (20 titik di
`src/test/**` + INSERT di `test/migration/purchase-index-plans.test.ts`); contract commit membawa
mapping candidates BE dan passthrough `category_slug` di semua pembangun charge FE
(`po-form-payload`, `po-subform-drawer`, `po-editor-defaults`, `po-amend-payload`, `amend-form`).

Master baru `apps/api/src/modules/application/master/charge-category/charge-category.{schema,service,controller,route}.ts`,
didaftarkan di `master.route.ts` sebagai `/charge-category`. Schema BE hanya re-export dari
`@erp/shared/master/charge-category/charge-category.schema`.

PO: perubahan di `po.service.ts` (kalkulasi, resolve kategori, create/replace/financials/approve,
`resolveDetail`), `amend/amend.service.ts`, `amend/amend.utils.ts`, dan handler preview approval.
Helper baru di `po.service.ts`:

- `resolveChargeCategories(tx, poId | null, inputs)` → map slug → `{ id, treatment, billed_by }`
  dengan aturan aktif/pengecualian §4.2; error validation path `charges.<i>.category_slug`.
- `calculatePurchaseOrderTotals` mengembalikan tambahan `supplierPayableAmount(_Idr)`,
  `thirdPartyAmount(_Idr)`; `ResolvedCharge` membawa `categoryId`, `treatment`, `billedBy`.
- `chargeBreakdownFromRows(rows)` untuk response detail (pure, diuji unit).

### 7.2 Urutan guard

Master: permission → validasi body → unik nama (P2002 → 400) → `is_system` guard (409) →
cek rujukan sebelum hapus (409 `CHARGE_CATEGORY_IN_USE`).

PO (semua jalur yang menulis charge): guard yang ada sekarang (status, versi, permission, item)
→ resolve kategori (validation 422 dengan path per baris — implementasi; lihat §7.5) → kalkulasi → guard termin → simpan.
Resolve kategori ditempatkan sebelum kalkulasi agar error kategori muncul sebelum error termin.

### 7.3 Konkurensi

Resolve kategori dan penulisan charge berada dalam `$transaction` yang sudah ada per jalur.
Hapus kategori (implementasi): dalam satu transaksi ambil `pg_advisory_xact_lock`, baca baris
beserta jumlah charge yang merujuknya, tolak bila sistem/terpakai, lalu `delete`; FK Restrict menjadi
jaring terakhir (P2003 → 409). Create, update, dan delete memakai lock yang sama sebelum membaca, sehingga
hitungan aktif dan cek nama terserialisasi.

### 7.4 Controller dan activity log

Master: `logActivity` pada create/update/delete, `sendSuccess` dengan 201/200. PO: handler
tidak berubah selain field response.

### 7.5 Kode error

| Kode | HTTP | Kapan |
|------|------|-------|
| `CHARGE_CATEGORY_IN_USE` | 409 | hapus kategori yang dirujuk charge |
| `CHARGE_CATEGORY_SYSTEM` | 409 | hapus / ubah name-treatment-billed_by baris legacy |
| validation `charges.<i>.category_slug` "Jenis biaya tidak ditemukan" | 422 (`ValidationError` proyek) | slug tidak ada |
| validation `charges.<i>.category_slug` "Jenis biaya sudah nonaktif" | 422 | nonaktif dan belum dipakai PO ini |
| `ValidationError` "Persentase default hanya untuk tipe Persentase" (path `default_percent_value`) | 422 (implementasi; semula 400) | create/update master menghasilkan percent terisi dengan tipe bukan PERCENT |
| `BadRequestError` "Nama jenis biaya sudah digunakan" | 400 | nama sama tanpa membedakan huruf besar/kecil (implementasi) |
| `CHARGE_CATEGORY_LIMIT` | 409 | create aktif / mengaktifkan saat sudah 200 kategori aktif |

Kode termin lama tetap, pesannya diganti menyebut "tagihan supplier".

## 8. Frontend

### 8.1 Data layer

- `apps/web/src/features/master/charge-category/`: `charge-category.service.ts` (list, detail,
  create, update, remove via `apiFetch`), `charge-category.queries.ts` (`queryOptions` list/detail,
  key `["master.charge-category", ...]`), `use.charge-category.ts` (`useChargeCategory` READ,
  `useFormChargeCategory` create/update, `useActionChargeCategory` delete; semua `useMutation`
  bergenerik eksplisit), `use.charge-category-picker.ts` (`useChargeCategorySelector`, meniru
  `useUnitSelector`, opsi = aktif ∪ slug yang sudah dipakai PO yang sedang diedit).
- PO: `po.form.schema.ts` menambah `category_slug` pada charge form; `po-amend-payload.ts`
  dan `amend-form.ts` membawa `category_slug`; `po-amend-calc.ts` menghasilkan
  `supplierPayable`, `thirdParty` di samping `total`, dan termin diseimbangkan ke
  `supplierPayable`.

### 8.2 Logika murni (TDD)

- `calculateAmendTotals` dengan campuran supplier/pihak ketiga; invarian supplier + pihak ketiga = total.
- `rebalanceAmendTerms`/`rescaleAmendTerms`/`summarizeAmendTerms` dipanggil dengan tagihan supplier.
- `amendFieldPath` memetakan `charges.<i>.category_slug` ke baris drawer (baru: charges jadi field yang dirender).
- `useAmendDrawerState`: `totalChanged` memperhitungkan tagihan supplier; termin ikut basis baru.
- Query keys dan invalidasi master baru; `useChargeCategorySelector` menggabungkan slug terpakai.

### 8.3 UI — master Jenis Biaya

Route `apps/web/src/app/(application)/master/charge-category/index.tsx`, komponen di
`features/master/charge-category/components/` (tabel + `charge-category-form-dialog.tsx`),
meniru `master/unit`. Kolom: Nama, Perlakuan, Ditagih oleh, Default, Status. Form:
`InputForm` nama, `SelectForm` perlakuan dan ditagih-oleh dengan deskripsi singkat per opsi,
`SelectForm` default tipe (mengganti tipe dari PERCENT mengosongkan persen; konverter juga
mengabaikan persen bila tipe akhir bukan PERCENT, sehingga nilai tersembunyi tidak memblokir submit),
`InputForm` default persen (hanya tampil bila PERCENT). Form memakai
`charge-category.form.schema.ts` (`.extend()` dari base shared: persen sebagai string, default tipe
`"" | PERCENT | FIXED`) dan konverter murni `toChargeCategoryRequest()` sebelum `apiFetch`, karena
resolver schema wire menolak string input (F007: konversi di batas form).
`CheckboxForm` aktif (`components/ui/form/checkbox.tsx`). Primitif shadcn `components/ui/switch.tsx` sudah ada
tetapi belum punya wrapper form; bila Switch dipilih saat implementasi, buat `form/switch.tsx` dari primitif itu,
bukan kontrol native (DS-N04). Baris `is_system`: badge "Sistem", tombol hapus dinonaktifkan, field
nama/perlakuan/ditagih-oleh read-only. Sidebar: entri "Jenis Biaya PO" dengan
`perm: master.chargeCategoryRead`; dipindah (keputusan user setelah rilis) dari Inventory → MASTER ke
Purchasing → Purchase, dan izin baca ini ikut membuka menu induk Purchase untuk Accounting. Route guard memakai permission yang sama.

### 8.4 UI — editor draft dan drawer amend

Kolom "Jenis" (`SelectForm`) paling kiri di tiap baris charge pada `po-charges-editor.tsx` dan
`amend-charges.tsx`, diisi hook `useChargeCategorySelector`: kategori aktif dari server (`is_active =
true`, urut nama, `take = 500`, dijamin lengkap oleh batas 200 di §4.1) digabung dengan kategori
yang sudah dipakai PO ini dari baris charge-nya sendiri, tanpa fetch kedua. Memilih jenis: set tipe dan persen default bila ada, isi label dengan nama
jenis bila label kosong. Ringkasan di bawah daftar charge (komponen baru
`po-charge-scope-summary.tsx`, dipakai editor dan drawer): Tagihan supplier, Pihak ketiga,
Total kas keluar, mata uang PO dan IDR. Pratinjau termin di drawer memakai tagihan supplier;
teks error termin menyebut "tagihan supplier". Drawer amend tetap ≤ 400 baris.

### 8.5 UI — detail PO dan print

Detail: footer `po-lines-table.tsx` menampilkan Subtotal, Tagihan supplier, dan Total kas keluar.
Kartu baru `po-charge-breakdown-card.tsx` di bawah tabel baris: blok "Tagihan ke supplier"
(barang + charge supplier) dan "Biaya pihak ketiga" (per charge dengan badge treatment, hanya
bila ada), lalu satu baris rincian akuntansi: landed cost, PPN masukan, pajak dibayar di muka,
beban. Bila Σ termin ≠ tagihan supplier (mis. setelah cancel sisa), kartu menampilkan catatan
peringatan tanpa aksi (§4.4). Tabel charge mendapat kolom Jenis dan badge treatment.

Print (`po-print.ts`): baris TOTAL tabel utama = tagihan supplier; seksi "Biaya Tambahan"
hanya memuat charge supplier; seksi baru "Biaya Impor / Pihak Ketiga" dengan totalnya di bawah
termin, hanya bila ada; label termin "(x% dari tagihan supplier)".

### 8.6 Timeline

Entri AMENDED: label charge diawali nama jenis bila ada; baris "Tagihan supplier: X → Y" hanya
bila nilainya berubah. Entri lama tanpa field baru dirender seperti sekarang.

## 9. Testing

Mengikuti `docs/conventions/testing-policy.md`.

Shared (`packages/shared`):
- `charge-category.schema.test.ts`: request valid/invalid, percent hanya untuk PERCENT, query bool.
- `po.schema.test.ts`: `category_slug` wajib; response baru; audit lama tanpa field baru tetap valid.
- `approval.schema.test.ts`: field preview baru.
- `permissions.test.ts`: kunci baru terdaftar; `purchase-capabilities` draft memuat read.

Backend (`apps/api`, TDD, DB + Redis nyata):
- Unit `po.service`: scope campuran, PERCENT berbasis barang, pembulatan per bagian, invarian
  supplier + pihak ketiga = total; `chargeBreakdownFromRows`.
- Unit `amend.utils`: termin terhadap tagihan supplier, PAID lock, IDR equality tanpa UNPAID.
- Unit `resolveChargeCategories`: tidak ada, nonaktif, nonaktif-tapi-dipakai-PO-ini.
- Integrasi master: CRUD, 403 tanpa permission, 400 nama duplikat, 409 hapus terpakai, 409 legacy, 409 batas 200 aktif,
  dua create bersamaan pada 199 aktif → tepat satu 409 dan jumlah aktif tetap 200.
- Integrasi PO: create/replace/financials/amend dengan charge pihak ketiga → `supplier_payable`
  ≠ `total_amount`, termin mengikuti tagihan supplier; approval preview dan approve; fixture
  lama memakai `legacy-other`; PO IDR dan non-IDR; cancel sisa sebagian, cancel seluruh sisa
  (`CANCELLED`), dan cancel setelah termin PAID: baris charge ditulis ulang, termin dan
  `payment_status` tidak berubah.
- Regresi: suite PO, amend, candidates, approval yang ada.

Frontend (`apps/web`):
- TDD: `po-amend-calc`, `po-amend-payload`, `amend-form` (`amendFieldPath`), `use-amend-drawer-state`,
  `charge-category.service`, `charge-category.queries`, `use.charge-category*`.
- Presentasi (master page, kolom Jenis, ringkasan scope, kartu breakdown, print, timeline):
  bukti browser/visual dicatat di `docs/superpowers/verification/`.
- Bukti security review (`backend-security-review` + `frontend-security-review`) ditulis di
  `docs/superpowers/reviews/2026-10-14-po-charge-category-security-evidence.md` dengan marker
  `Status: PASS` (gate `check:security`).

## 10. Dokumentasi

- `docs/App/purchase/business-flow.md`: tambah §"Jenis biaya dan scope" + revisi §4.3 dan termin.
- `docs/App/purchase/PRD.md`: kemampuan baru dan non-goals.
- `apps/api/docs/application/purchase/po/README.md` dan `frontend-integration.md`: kontrak baru.
- README master baru di `apps/api/docs/application/master/charge-category/`.

## 11. Rollout

1. Merge → migrasi berjalan sebelum API baru menerima trafik (DDL + backfill satu transaksi migrasi).
2. Seed dijalankan untuk kategori awal dan permission posisi.
3. API dan web dirilis bersamaan: API baru menolak charge tanpa `category_slug`; web lama tidak
   mengirimnya. Tidak ada kompatibilitas dua arah yang dijaga.
4. Rollback **tidak** kompatibel tanpa membalik migrasi: kolom baru `NOT NULL` tanpa default
   (`purchase_order_charges.category_id/treatment/billed_by`, `purchase_orders.supplier_payable_*`),
   sehingga API lama gagal menulis charge dan PO, dan API lama tidak memelihara
   `supplier_payable_amount`. Prosedur rollback:
   1. Hentikan trafik API baru.
   2. Jalankan skrip down `apps/api/prisma/migrations/20261014090000_purchase_charge_categories/down.sql`
      (disimpan di folder migrasi, tidak dijalankan Prisma):
      ```sql
      ALTER TABLE "purchase_orders" DROP COLUMN "supplier_payable_amount", DROP COLUMN "supplier_payable_amount_idr";
      ALTER TABLE "purchase_order_charges" DROP CONSTRAINT "purchase_order_charges_category_id_fkey";
      DROP INDEX "purchase_order_charges_category_id_idx";
      ALTER TABLE "purchase_order_charges" DROP COLUMN "category_id", DROP COLUMN "treatment", DROP COLUMN "billed_by";
      DROP TABLE "purchase_charge_categories";
      DROP TYPE "PurchaseChargeBilledBy";
      DROP TYPE "PurchaseChargeTreatment";
      DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261014090000_purchase_charge_categories';
      ```
   3. Rilis API dan web versi sebelumnya.
   Konsekuensi: klasifikasi kategori pada charge yang dibuat setelah migrasi hilang (nilai
   `amount`/`amount_idr` tetap); termin yang dihitung dari tagihan supplier tetap tersimpan
   sebagaimana adanya dan tidak dihitung ulang oleh API lama. Rollback hanya dianjurkan sebelum
   ada PO dengan charge pihak ketiga; setelah itu, perbaiki ke depan.

## 12. Acceptance Criteria

1. PO CNY dengan Bea Masuk (`THIRD_PARTY`): termin supplier tidak memuatnya; `total_amount`
   memuatnya; detail dan print menampilkan dua total terpisah; timeline amend menunjukkan jenis.
2. PPN Lokal 11% (`SUPPLIER`, PERCENT): masuk tagihan supplier dan termin, masuk `input_vat`,
   tidak masuk `landed_cost`.
3. Accounting menonaktifkan jenis: PO baru tidak bisa memilihnya (422, path `charges.<i>.category_slug`); amend PO lama yang
   memakainya tanpa mengubah charge tetap berhasil.
4. Hapus jenis yang terpakai → 409; hapus legacy → 409; nonaktifkan legacy → 200.
5. Setelah migrasi, untuk setiap PO lama: termin, `total_amount`, `supplier_payable_amount`,
   dan status bayar identik dengan sebelum migrasi (`supplier_payable = total`).
5a. Cancel sisa sebagian pada PO ORDERED dengan PPN (persen, supplier) dan Bea Masuk (nominal,
   pihak ketiga): baris PPN ditulis ulang mengikuti subtotal baru, Bea Masuk tetap, termin dan
   `payment_status` tidak berubah, breakdown konsisten dengan total.
5b. Cancel seluruh sisa (status `CANCELLED`) dan cancel setelah satu termin PAID: angka sama
   seperti 5a, termin PAID tetap PAID, dan detail menampilkan catatan selisih termin.
6. Approval preview menampilkan tagihan supplier dan pihak ketiga; approve menyimpan
   `supplier_payable_amount` terkunci dengan kurs approval.
7. Role purchase tanpa `master:charge_category:read` tidak bisa membuka editor draft
   (capability guard) dan picker mengembalikan 403; dengan read bisa memilih jenis tetapi 403
   saat create jenis.
8. Semua gate (`check`, `gate`, suite BE dan FE) hijau.

## 13. Temuan di Luar Scope

- `useConvertToIdr` dan `candidates.totals.ts` menghitung IDR dari kurs terbaru, bukan kurs
  terkunci PO; tidak disentuh.
- Print memakai `window.open` + `document.write`; tidak disentuh.
- `cancelPurchaseOrder` hari ini memanggil `calculatePurchaseOrderTotals(lines, rate)` tanpa charge,
  sehingga `total_amount` kehilangan biaya setelah cancel sisa. Diperbaiki di fitur ini (§4.4)
  karena jalur yang sama harus menulis `supplier_payable_amount`.

## 14. Risiko

| Risiko | Mitigasi |
|--------|----------|
| Supplier melihat total print lebih kecil pada PO baru dengan biaya pihak ketiga | Seksi pihak ketiga tetap tercetak dengan total sendiri; PO lama tidak berubah |
| Admin memilih jenis salah (misal bea masuk sebagai supplier) | Label opsi memuat efeknya; ringkasan scope terlihat langsung sebelum simpan |
| Kategori dinonaktifkan di tengah amend | Pengecualian "sudah dipakai PO ini" |
| Migrasi backfill pada tabel charge besar | Satu `UPDATE` set-based, tanpa loop; dijalankan di jendela deploy |
| Drawer amend melewati 400 baris | Ringkasan scope dan picker dipecah ke komponen sendiri |

## 15. SOP Compliance — Backend (`docs/conventions/sop-design-rules.md`)

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | Master schema dan perubahan PO/approval hanya di `packages/shared`; `charge-category.schema.ts` BE hanya `export *` |
| Schema 4-pair + Iron Law (R005) | yes | `Request/Response/Query/ParamChargeCategorySchema` + DTO; update via `.partial()` di route; tidak ada `RequestCreate*`/`RequestUpdate*` |
| Mutation handler logActivity (R002) | yes | create/update/delete master memanggil `logActivity`; handler PO yang ada sudah log |
| ≥2 mutations → $transaction (R003) | yes | Resolve kategori + tulis charge + update PO berada dalam `$transaction` per jalur yang ada; hapus master: guard count + delete dalam satu transaksi |
| Single mutation try/catch (R007) | yes | Master update/delete memetakan P2025 → 404, P2002 → 400, P2003 → 409 via `prisma-errors.ts` |
| ApiResponse not c.json (R004) | yes | `sendSuccess(c, data, 201/200)` |
| Route default export (R006) | yes | `export default chargeCategoryRoute`, didaftarkan di `master.route.ts` |
| DB-isolation — only service touches prisma (D1) | yes | Hanya `*.service.ts` mengimpor `config/prisma` |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | File `charge-category.{schema,service,controller,route}.ts`; PO tidak mengimpor service master (resolve kategori dilakukan via `tx.purchaseChargeCategory` di `po.service.ts`) |
| Index design (backend-database) | yes | `@@index([is_active, name])`, `@@index([category_id])`, `@unique(slug)`, `@unique(name)`; kolom PO baru tidak di-query |
| Raw SQL safety (backend-service §B) | yes | Resolve kategori memakai Prisma client (`findMany` IN); raw SQL PO yang ada tidak berubah selain kolom `PURCHASE_ORDER_COLUMNS` yang ditambah dalam `Prisma.raw` konstanta, tanpa interpolasi input |
| HTTP status codes (backend-controller-routes) | yes | 201 create, 200 lainnya, 400 duplikat nama, 422 validasi (body master dan kategori charge PO), 404 tidak ada, 409 in-use/system/FK/limit |
| Type safety — no any, Record<string, any>, bare Function (R001) | yes | Tipe `ResolvedCharge`, `ChargeInput`, row type eksplisit; enum dari Prisma/shared |
| No z.coerce.* — strict contract + shared validated boundary helpers (R009/F007) | yes | Query `zQueryBool`/`zQueryNumber`; body `z.number()`/`z.boolean()`; `zDate` di response |
| Testing — unit + integration (backend-testing) | yes | §9: unit service/utils + integrasi `app.request` master dan PO, DB + Redis nyata, `TEST_SUPERADMIN_ID`/`TEST_STAFF_ID` |
| Import pipeline (backend-import-pipeline) | N/A | tidak ada impor file |
| Export CSV (backend-export-csv) | N/A | ekspor accounting bukan scope ini |

## 16. SOP Compliance — Frontend (`docs/conventions/frontend-sop-design-rules.md`)

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | yes | DTO dari `@erp/shared`; `Control<AmendFormValues>`/`Control<PurchaseOrderFormValues>`; tidak ada cast |
| Return type `unknown` — use specific DTO (F006) | yes | Service mengembalikan `ResponseChargeCategoryDTO` / `{ items, pagination }` bertipe |
| Mutation-hook naming (F002) | yes | `useFormChargeCategory`, `useActionChargeCategory`; hook PO yang ada tidak berubah nama |
| Component ≤400 lines (F003, advisory) | yes | `po-charge-scope-summary.tsx`, `po-charge-breakdown-card.tsx`, picker jenis dipecah; drawer amend dijaga ≤ 400 |
| useMutation explicit generic (F004) | yes | `useMutation<ResponseChargeCategoryDTO, ApiClientError, RequestChargeCategoryDTO>` dst. |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | yes | Tidak ada `z.object` lokal; `po.form.schema.ts` hanya `.extend()` field form |
| No z.coerce.* — strict contract, FE converts at form boundary (F007, BLOCKING) | yes | Persen/nominal dikonversi `Number()` sebelum `apiFetch`, pola payload amend yang ada |
| No cross-feature .service.ts import (FS1) | yes | PO memakai `charge-category.queries.ts`/hook picker, bukan service-nya |
| Layer direction (FL1-FL3) | yes | schema → service → queries → hooks → components di fitur master baru |
| Leaf-prefix naming (FN1) | yes | `charge-category.service.ts`, `use.charge-category.ts` di `features/master/charge-category/` |
