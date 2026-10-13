# Purchase — Amend Harga, Currency, Biaya & Termin + Currency Draft (Design)

**Date:** 2026-10-13
**Branch:** `feature/po-amend-payment-invoice`
**Base:** `main` @ `04deb8b4`
**Status:** Approved (2026-10-13); diimplementasikan di branch ini
**Scope:** Spec A dari dua spec. Spec B (upload invoice saat pembayaran termin) dirancang terpisah setelah spec ini.
**Domain sources:** [`docs/App/purchase/PRD.md`](../../App/purchase/PRD.md), [`docs/App/purchase/business-flow.md`](../../App/purchase/business-flow.md)
**Related specs:** `2026-09-24-purchase-amend-activity-message-design.md`, `2026-10-12-po-correction-rate-lock-design.md`, `2026-09-24-purchase-v15-phase-2a-payment-unpay-design.md`

---

## 1. Ringkasan

Amend PO saat ini hanya bisa mengubah ETA dan due date termin (UI) / susunan termin berbasis persen (API). Spec ini memperluas amend pada PO `ORDERED` / `PARTIALLY_RECEIVED` agar dapat mengubah, dalam **satu operasi atomik**:

1. ETA (tetap seperti sekarang);
2. **harga satuan per item** (opsional simpan ke harga master);
3. **currency PO** (kurs ikut snapshot master terbaru);
4. **biaya (charge)**;
5. **termin pembayaran berbasis nominal**.

Selain itu, **draft PO bisa memilih currency** yang berbeda dari currency supplier, tanpa menyimpan currency ke master.

Qty, item, RM, supplier, dan gudang tetap terkunci setelah ORDERED. Pengurangan qty tetap lewat Cancel Sisa.

## 2. Keputusan yang Dikunci Saat Brainstorming

| # | Keputusan | Alasan |
|---|---|---|
| D1 | Request dipecah: Spec A (amend + currency draft), Spec B (invoice upload) | Dua subsistem independen; amend paling berisiko dan mengubah aturan kanonis |
| D2 | Qty **tidak** bisa di-amend; pengurangan tetap via Cancel Sisa | Keputusan user setelah review bagian 3 |
| D3 | Amend tanpa approval ulang; kontrol = `order` + alasan wajib + timeline before/after + activity log | Keputusan user. **Risiko diterima:** pembuat PO dapat mengubah nilai komitmen setelah approve tanpa SoD |
| D4 | Termin PAID terkunci **nominal + nominal IDR + due date**; persen menjadi turunan | Mengubah total tidak boleh menggeser uang yang sudah dibayar |
| D5 | Termin UNPAID di-input dalam **nominal**; termin UNPAID terakhir menyerap sisa | Lebih jelas untuk finance; konsisten dengan aturan "termin terakhir menyerap sisa" |
| D6 | Status amend tetap ORDERED + PARTIALLY_RECEIVED | PO RECEIVED tidak dibuka lagi |
| D7 | Pendekatan A: perluas `PATCH /:slug/amend` menjadi satu operasi atomik | Hanya cara ini yang menjaga Σ termin = total dalam satu commit |
| D8 | Currency draft dipilih per PO; **tidak ada simpan ke master** | `SupplierMaterial.unit_price` tidak punya kolom currency; mengubah `Supplier.currency` akan me-redenominasi seluruh harga master secara diam-diam |
| D9 | Amend currency ditolak bila ada termin PAID | Tidak ada konversi nominal yang dikarang sistem; user unpay dulu |
| D10 | `sync_master_price` tersedia di amend harga dengan syarat yang sama dengan draft | Paritas dengan perilaku harga di draft |
| D11 | Kurs amend currency diambil dari `GET /master/exchange-rates` (sudah ada); tidak ada endpoint preview baru | Endpoint tidak memakai `requirePerm`, sudah dipakai editor draft, dan mengembalikan `id` snapshot |

## 3. Non-Goals

- Mengubah qty, menambah/menghapus item, mengubah RM/supplier/gudang lewat amend.
- Approval ulang untuk amend.
- Menyimpan currency ke master supplier atau menambah currency per supplier-material.
- Amend pada PO `RECEIVED`, `CANCELLED`, `DRAFT`, `PENDING_APPROVAL`.
- Memperbaiki Cancel Sisa yang tidak menyeimbangkan ulang termin (lihat §13 Temuan).
- Upload invoice (Spec B).
- Permission baru — amend tetap memakai `order`.

## 4. Aturan Bisnis

### 4.1 Currency pada draft (create / replace)

- `RequestPurchaseOrderSchema.currency` (sudah ada, saat ini diabaikan server) **dihormati**. Bila tidak dikirim → `Supplier.currency`.
- Bila `currency ≠ Supplier.currency`:
  - harga master tidak dipakai sebagai default maupun pembanding; setiap baris **wajib** `override_reason` (perluasan BR-8), ditegakkan server;
  - `sync_master_price = true` pada baris mana pun → 422 `VALIDATION_ERROR` dengan path `items[i].sync_master_price` (pola error sync draft yang sudah ada).
- Kurs draft tetap estimasi dari input client (perilaku sekarang, `resolvePurchaseExchangeRate`). Approve tetap mengunci kurs master untuk `po.currency` (`resolveApprovalRate` sudah generik per currency).
- Alur Candidates ("tambah ke draft") tetap memakai currency supplier.
- Approval correction/resubmit tidak berubah.

### 4.2 Amend — prasyarat umum

Permission `order`; status `ORDERED` atau `PARTIALLY_RECEIVED`; `expected_version` cocok; alasan 1–500 karakter (BR-14). Minimal satu dari ETA / currency / harga / biaya / termin benar-benar berubah, jika tidak → 422.

### 4.3 Amend harga (tanpa ganti currency)

- Hanya item yang dikirim yang berubah; item lain tetap.
- Kurs yang dipakai = kurs terkunci di PO (`po.exchange_rate`).
- Snapshot baris (`unit_price_idr`, `line_total`, `line_total_idr`) dihitung ulang dengan `lineSnapshot(ordered_qty, unit_price, kurs)` — semantik yang sama dengan approve. Subtotal/total PO dihitung atas **qty efektif** (`ordered_qty − cancelled_qty`) **plus biaya**, konsisten dengan Cancel Sisa untuk qty.
- `sync_master_price = true` hanya boleh bila `po.currency = Supplier.currency` **dan** supplier-material terdaftar; jika tidak → 400 dengan path baris. Bila valid, `SupplierMaterial.unit_price` ikut diperbarui dalam transaksi yang sama (perilaku sama dengan draft).
- `override_reason` per baris **tidak** diminta di amend; alasan amend (wajib) adalah jejak auditnya. `override_reason` lama pada item tidak diubah.

### 4.4 Amend currency

- Ditolak bila ada termin PAID → 400 `AMEND_CURRENCY_PAID_TERM_EXISTS`.
- **Semua** item PO wajib dikirim dengan `unit_price` baru → jika tidak 400 `AMEND_CURRENCY_REQUIRES_ALL_PRICES`.
- `charges` wajib dikirim (biaya FIXED bermata uang PO) → jika tidak 400 `AMEND_CURRENCY_REQUIRES_CHARGES`. Array kosong valid (PO tanpa biaya).
- Kurs = snapshot master terbaru yang valid untuk currency baru (`resolveApprovalRate`). `expected_exchange_rate_history_id` wajib dikirim; untuk IDR bernilai `null`. Tidak cocok → 409 `PURCHASE_EXCHANGE_RATE_CHANGED` (kode yang sama dengan approve). Kurs tidak tersedia → 400 `PURCHASE_EXCHANGE_RATE_UNAVAILABLE` (kode yang sudah ada).
- PO menyimpan `currency`, `exchange_rate`, `exchange_rate_date`, `exchange_rate_history_id` baru.
- Aturan `sync_master_price` §4.3 dievaluasi terhadap currency **baru**.

### 4.5 Amend biaya

Seluruh susunan biaya diganti (`PurchaseOrderChargeInputSchema`, sama dengan draft). Biaya PERCENT dihitung ulang terhadap subtotal baru. Bila `charges` tidak dikirim, biaya tersimpan dihitung ulang terhadap subtotal baru (biaya PERCENT bisa bergeser karena harga berubah).

### 4.6 Termin (BR-15 direvisi)

- **Termin wajib dikirim bila total berubah dan PO punya termin** → jika tidak 400 `AMEND_PAYMENT_TERMS_REQUIRED`. Server tidak menyeimbangkan termin diam-diam. Total hanya dihitung ulang bila `currency`, `items`, atau `charges` dikirim; amend ETA/termin saja memakai total tersimpan.
- `payment_terms: []` diizinkan bila tidak ada termin PAID (PO tanpa termin, sama seperti draft).
- Termin PAID wajib hadir (dicocokkan lewat `slug`) dengan `amount` dan `due_date` identik dengan tersimpan:
  - hilang / due date berubah → 400 `PAID_PAYMENT_TERM_LOCKED` (kode yang sudah ada);
  - nominal berubah → 400 `PAID_PAYMENT_TERM_AMOUNT_LOCKED` (kode yang sudah ada).
- Total baru < Σ nominal PAID → 400 `AMEND_TOTAL_BELOW_PAID`.
- Termin UNPAID: `amount > 0`. **Termin UNPAID terakhir (urutan payload) menyerap sisa**: nominalnya ditetapkan server = `total − Σ termin lain`; nilai kiriman client untuk termin itu diabaikan. Sisa ≤ 0 → 400 `PAYMENT_TERMS_EXCEED_TOTAL`.
- Tidak ada termin UNPAID dan Σ PAID ≠ total **atau** Σ nominal IDR PAID ≠ total IDR → 400 `PAYMENT_TERMS_TOTAL_MISMATCH` (tidak ada termin yang bisa menyerap selisih di salah satu mata uang).
- `amount_idr` = `round2(amount × kurs)`; selisih IDR terhadap `total_amount_idr` diserap termin UNPAID terakhir. Termin PAID mempertahankan `amount_idr` tersimpan.
- `percent_of_total` disimpan sebagai turunan `round2(amount / total × 100)`. Validasi "Σ persen = 100%" **tetap berlaku untuk draft**, tidak untuk amend.
- `sort_order` = urutan payload. Slug termin yang dikenali dipertahankan beserta status/`paid_at`/`paid_by` (logika diff yang sudah ada).
- `payment_status` dihitung ulang dengan `recalculatePaymentStatus` (jumlah PAID / jumlah termin) yang sudah ada.

### 4.7 Yang tidak berubah oleh amend

`ordered_qty`, `cancelled_qty`, `manual_qty`, alokasi WO, status barang PO, receipt, stok RM. Receipt tidak membaca harga PO; laporan selisih (`discrepancy.service.ts`) membaca `unit_price × exchange_rate` secara live sehingga otomatis mencerminkan amend.

## 5. Kontrak (`@erp/shared`)

### 5.1 Request amend — file baru `packages/shared/src/purchase/po/amend/amend.schema.ts`

```ts
export const RequestPurchaseOrderAmendSchema = z.object({
  expected_version: z.number().int().positive(),
  reason: z.string().trim().min(1).max(500),
  expected_delivery_date: zDate.nullable().optional(),
  currency: z.enum(SupplierCurrency).optional(),
  expected_exchange_rate_history_id: z.string().uuid().nullable().optional(),
  items: z.array(z.object({
    item_slug: z.string().trim().min(1).max(255),
    unit_price: PurchaseNonnegativeDecimalSchema,
    sync_master_price: z.boolean().optional(),
  }).strict()).max(200).optional(),                 // item_slug unik (superRefine)
  charges: z.array(PurchaseOrderChargeInputSchema).max(20).optional(),
  payment_terms: z.array(z.object({
    slug: z.string().trim().min(1).max(255).optional(),
    amount: PurchasePositiveMoneySchema,            // > 0, 2 desimal
    due_date: zDate,
  }).strict()).max(20).optional(),                  // slug unik (superRefine)
}).strict()
  // minimal satu dari expected_delivery_date / currency / items / charges / payment_terms
  // currency dikirim ⇒ expected_exchange_rate_history_id wajib hadir (boleh null untuk IDR)
export type RequestPurchaseOrderAmendDTO = z.input<typeof RequestPurchaseOrderAmendSchema>;
```

- Nama mengikuti preseden `RequestPurchaseOrderPaymentTermPaySchema` / `RequestPurchaseOrderApproveSchema`; tidak melanggar R005 (bukan `RequestCreate*`/`RequestUpdate*`).
- `PurchaseNonnegativeDecimalSchema` (saat ini `const` non-export di `po.schema.ts:35`) di-export; `PurchasePositiveMoneySchema` baru = skema yang sama dengan minimum > 0, di-export dari `po.schema.ts`. Tidak memakai `z.coerce`.
- Schema amend lokal di `po.route.ts` (`amendPaymentTermSchema`, `amendPaymentTermsSchema`, `amendSchema`) **dihapus**.
- **Breaking change:** `payment_terms` amend berpindah dari `percent_of_total` ke `amount`. Satu-satunya konsumen adalah `apps/web` dan dirilis dalam PR yang sama.

### 5.2 Timeline `AMENDED` — perluasan `po.schema.ts`

`before` / `after` mendapat field **opsional** (baris lama yang hanya berisi ETA tetap valid):

```ts
currency?: SupplierCurrency,
exchange_rate?: number,
exchange_rate_history_id?: string | null,
items?: Array<{ item_slug: string, rm_name: string, unit_price: number }>, // hanya item yang berubah
charges?: Array<{ label: string, charge_type: "PERCENT" | "FIXED", percent_value: number | null, amount: number }>,
subtotal_amount?: number,
total_amount?: number,
total_amount_idr?: number,
```

`currency` disimpan di **setiap** sisi audit yang memuat nilai uang (harga, biaya, total), bukan hanya saat currency berubah, agar riwayat tetap benar setelah currency diganti di amend berikutnya. Audit ETA saja tetap tanpa field uang. `AMENDED` ditulis bila ETA, currency, harga, atau biaya berubah. `PAYMENT_TERMS_AMENDED` tetap seperti sekarang (snapshot termin sebelum/sesudah). Keduanya membawa `reason` yang sama.

### 5.3 Response

`ResponsePurchaseOrderDTO.supplier` mendapat field **opsional** `currency` (diisi `resolveDetail`), agar drawer amend tahu apakah currency PO = currency supplier. Field lain tidak berubah.

## 6. Database

**Tanpa migrasi [Likely].** Kolom yang dibutuhkan sudah ada: `PurchaseOrder.currency/exchange_rate/exchange_rate_date/exchange_rate_history_id/subtotal_*/total_*`, `PurchaseOrderItem.unit_price/unit_price_idr/line_total/line_total_idr`, `PurchaseOrderCharge.*`, `PurchaseOrderPaymentTerm.amount/amount_idr/percent_of_total`, enum `PurchaseOrderChangeType.AMENDED/PAYMENT_TERMS_AMENDED`. Tidak ada kolom baru di `where`/`orderBy`, sehingga tidak ada indeks baru.

Gate database (plan): `prisma validate` + `prisma migrate diff` terhadap schema saat ini harus kosong; hasil dicatat sebagai bukti no-change.

## 7. Backend

### 7.1 Struktur

```
apps/api/src/modules/application/purchase/po/amend/
  amend.schema.ts      // export * from "@erp/shared/purchase/po/amend/amend.schema"
  amend.service.ts     // amendPurchaseOrder
  amend.controller.ts  // amendHandler (logActivity, sendSuccess 200)
  amend.route.ts       // PATCH /:slug/amend — default export
```

- Di-mount di `po.route.ts` dengan `poRoute.route("/", amendRoute)` sebelum route dinamis `/:slug`, mengikuti preseden `receiptRoute`. Path URL tidak berubah.
- `amendPurchaseOrder` dan `amendHandler` lama dihapus dari `po.service.ts` / `po.controller.ts`.
- Helper yang dibutuhkan di-export dari `po.service.ts` **tanpa perubahan logika**: `lockPurchaseOrder` (sudah), `lockPurchaseOrderItems` (sudah), `assertPurchaseOrderPermission` (sudah), `stalePurchaseOrder` (sudah), `calculatePurchaseOrderTotals` (sudah), `resolveApprovalRate` (sudah), `lineSnapshot`, `chargeInputsFromRows`, `createChargesAndPaymentTerms` atau padanannya, `recalculatePaymentStatus`, `resolveDetail`, `supplierFromLockedPo`. Pola import sub-feature → parent `po.service.js` sudah dipakai `receipt.service.ts`.
- Route: `requireAnyPerm(...orderPermissions)`, `validate("param", ParamPurchaseOrderSchema, 400)`, `validate("json", RequestPurchaseOrderAmendSchema, 400)`.

### 7.2 Urutan guard (kontrak — menentukan error pertama yang dilihat user)

Semua di dalam satu `prisma.$transaction`:

1. Validasi skema (middleware).
2. `lockPurchaseOrder` (PO + supplier) → permission `order` → status ORDERED/PARTIALLY_RECEIVED → versi (409).
3. `lockPurchaseOrderItems` (dibutuhkan untuk guard currency dan harga). Bila `currency` dikirim dan ≠ `po.currency`:
   a. ada termin PAID → `AMEND_CURRENCY_PAID_TERM_EXISTS`;
   b. tidak semua item hadir di `items` → `AMEND_CURRENCY_REQUIRES_ALL_PRICES`;
   c. `charges` tidak dikirim → `AMEND_CURRENCY_REQUIRES_CHARGES`;
   d. `resolveApprovalRate(tx, currency)` → bandingkan `snapshotId` dengan `expected_exchange_rate_history_id` → 409 `PURCHASE_EXCHANGE_RATE_CHANGED`.
4. Bila `items` dikirim: setiap `item_slug` harus milik PO (422, path `items[i].item_slug`) → validasi `sync_master_price` (§4.3) dengan supplier-material dikunci batch (`IN ... FOR UPDATE`).
5. Hitung snapshot baris, subtotal, biaya, total, dan IDR dengan kurs efektif (baru bila currency berubah, terkunci bila tidak), atas qty efektif.
6. Termin (§4.6) berurutan: `AMEND_PAYMENT_TERMS_REQUIRED` → kunci PAID → `AMEND_TOTAL_BELOW_PAID` → penyusunan nominal → `PAYMENT_TERMS_EXCEED_TOTAL` / `PAYMENT_TERMS_TOTAL_MISMATCH`.
7. Diff terhadap snapshot terkunci; tidak ada perubahan → 422 (sebelum penulisan apa pun).
8. Penulisan:
   - item yang berubah: satu `UPDATE purchase_order_items ... FROM (VALUES ...)` (tagged template + `Prisma.join`, pola `syncMasterPrices` yang sudah ada) — tanpa `await` per baris;
   - harga master untuk baris `sync_master_price`: satu `UPDATE supplier_materials ... FROM (VALUES ...)`;
   - biaya: `deleteMany` + `createMany` bila berubah;
   - termin: logika replace-by-diff yang sudah ada;
   - PO: `updateMany({ where: { id, version } })` (currency/kurs bila berubah, subtotal, total, IDR, ETA, `payment_status`, `version + 1`, `updated_by`) → `count !== 1` → 409.
9. Timeline `AMENDED` dan/atau `PAYMENT_TERMS_AMENDED`.
10. Kembalikan `resolveDetail`.

### 7.3 Konkurensi

Receipt, reversal, cancel, pay, unpay, dan amend semuanya mengunci baris PO lebih dulu → terserialisasi. Request kedua dengan versi lama → 409. Pay pada termin yang sedang di-amend: siapa pun yang kedua mendapat 409 versi. Approve tidak relevan (status berbeda). Tidak ada lock WO.

### 7.4 Controller & activity log

`amendHandler` tipis: ambil payload via `getValidated`, panggil service (mengembalikan `{ data, activity }`), `logActivity(c, "UPDATE", activity)` **satu baris per request** (kontrak dari spec activity-message 2026-09-24), `sendSuccess(c, data, 200)`. Pesan diperluas menjadi ringkasan bagian yang berubah, misalnya `Purchase Order di-amend {slug}: harga 3 item, currency USD→IDR, biaya, termin`.

### 7.5 Draft currency (create / replace)

Di `createDraft` / `replaceDraft`: `currency = body.currency ?? lockedSupplier.currency`, menggantikan `currency: lockedSupplier.currency` di `po.service.ts:2481, 2547, 3503, 3586`. Validasi `override_reason` dan `sync_master_price` (§4.1) ditambahkan di validasi item draft (`po.service.ts` sekitar :2062). `resolvePurchaseExchangeRate` memakai currency PO, bukan currency supplier.

### 7.6 Kode error

| Kode | HTTP | Kapan |
|---|---|---|
| `AMEND_CURRENCY_PAID_TERM_EXISTS` | 400 | Ganti currency saat ada termin PAID |
| `AMEND_CURRENCY_REQUIRES_ALL_PRICES` | 400 | Ganti currency tanpa harga semua item |
| `AMEND_CURRENCY_REQUIRES_CHARGES` | 400 | Ganti currency tanpa `charges` |
| `AMEND_PAYMENT_TERMS_REQUIRED` | 400 | Total berubah tanpa `payment_terms` |
| `AMEND_TOTAL_BELOW_PAID` | 400 | Total baru < Σ PAID |
| `PAYMENT_TERMS_EXCEED_TOTAL` | 400 | Sisa untuk termin UNPAID terakhir ≤ 0 |
| `PAYMENT_TERMS_TOTAL_MISMATCH` | 400 | Tidak ada UNPAID dan Σ PAID ≠ total |
| (validasi, path `items[i].sync_master_price`) | 422 `VALIDATION_ERROR` | `sync_master_price` saat currency PO ≠ supplier atau supplier-material belum terdaftar — sama dengan error sync draft yang sudah ada, agar FE memetakan ke field |
| `PAID_PAYMENT_TERM_LOCKED` / `PAID_PAYMENT_TERM_AMOUNT_LOCKED` | 400 | Sudah ada; arti nominal kini eksplisit |
| `PURCHASE_EXCHANGE_RATE_CHANGED` | 409 | Sudah ada; dipakai ulang |
| `PURCHASE_EXCHANGE_RATE_UNAVAILABLE` | 400 | Sudah ada; dipakai ulang |
| (validasi, path `items[i].item_slug`) | 422 | `item_slug` bukan milik PO |
| (validasi) | 422 | Tidak ada perubahan (`Tidak ada perubahan pada amend PO`). `sync_master_price` pada baris yang harganya tidak berubah tidak dihitung sebagai perubahan — amend mengubah PO, bukan master saja |

## 8. Frontend

### 8.1 Data layer

- Import `RequestPurchaseOrderAmendSchema` / DTO langsung dari `@erp/shared/purchase/po/amend/amend.schema` — tanpa mirror lokal.
- `po.service.ts` `amend()` memakai `RequestPurchaseOrderAmendDTO`; hook `useActionPurchaseOrder().amend` tetap, dengan generic `useMutation<ResponsePurchaseOrderDTO, ApiClientError, ...>`.
- Kurs: `useExchangeRates()` dari `features/master/exchange-rate` (cross-feature hook import diizinkan FS1).

### 8.2 Logika murni (TDD)

- `po-amend-calc.ts` (baru): pratinjau snapshot baris, subtotal, biaya, total, IDR (half-up 2 desimal, identik dengan server); penyeimbangan termin (PAID tetap, UNPAID terakhir = sisa, auto-tambah termin bila semua PAID dan total naik); persen turunan; deteksi error sisa ≤ 0 / total < PAID.
- `po-amend-payload.ts` (diperluas): bangun payload hanya berisi bagian yang berubah; `payment_terms` wajib bila total berubah; ganti currency → semua item + charges + `expected_exchange_rate_history_id`.

### 8.3 UI — drawer amend

Dialog `max-w-md` diganti drawer lebar (pola `po-subform-drawer`), dipecah:
`amend-drawer.tsx` (shell, form, submit, conflict), `amend-price-lines.tsx`, `amend-payment-terms.tsx`, `amend-summary.tsx`; editor biaya memakai `po-charges-editor.tsx`.

```
┌ Amend PO PO-202610-0012 · Supplier X · v7 ──────────────────────┐
│ Alasan perubahan*  [______________________________]              │
│ ETA [2026-11-02]   Mata uang [USD ▾]  (terkunci: ada termin lunas)│
│  └ bila diganti: Kurs master 1 USD = Rp16.250 · 13/10 [stale?]    │
│    ⚠ Semua harga wajib diisi ulang dalam mata uang baru           │
│ HARGA ITEM                                                        │
│  RM-001 Ethanol   qty efektif 120 kg   12,50 → [13,00] $  1.560,00│
│                   ☐ Simpan ke harga master (disabled + alasan)    │
│ BIAYA                                                             │
│ RINGKASAN  Subtotal / Biaya / Total: lama → baru (Δ) · IDR        │
│ TERMIN                                                            │
│  #1 Lunas·Terkunci   $500,00  2026-10-20   (32,05%)               │
│  #2 [ $600,00 ]      [2026-11-15]          (38,46%)  [hapus]      │
│  #3 Sisa otomatis    $460,00  [2026-12-15] (29,49%)               │
│  [+ Tambah termin]                                                │
│                                   [Batal] [Simpan Amend]          │
└───────────────────────────────────────────────────────────────────┘
```

Perilaku:
- Select currency disabled bila ada termin PAID, dengan teks "Ada termin lunas — batalkan pelunasan dulu untuk mengganti mata uang".
- Ganti currency → semua harga baru dikosongkan & wajib; biaya FIXED ditandai wajib dicek; kurs dari `useExchangeRates()`; kurs tidak tersedia → simpan diblokir.
- Baris berubah di-highlight, harga lama dicoret.
- Toggle `sync_master_price` disabled bila currency PO ≠ `supplier.currency` atau `supplier.currency` tidak diketahui (tooltip menjelaskan). Supplier-material yang belum terdaftar ditolak server (422) dan dipetakan ke field baris.
- Termin PAID read-only; UNPAID input nominal + due date + persen turunan; UNPAID terakhir read-only "Sisa otomatis"; total berubah → rebalance otomatis lewat termin terakhir sebelum user mengedit.
- Pratinjau bukan otoritas; setelah sukses detail di-refetch.
- 409 → `PoConflictNotice` + `useConflictReload` (sudah ada).
- Deskripsi lama "Perubahan quantity atau harga tidak tersedia di Amend" diganti "Qty tidak bisa diubah — gunakan Cancel Sisa untuk pengurangan".

### 8.4 UI — editor draft

- Select currency di samping supplier; default currency supplier.
- Effect di `po-editor.tsx:77-84` yang selalu memaksa `currency = supplier.currency` diubah: reset hanya ketika `supplier_slug` berganti.
- Currency ≠ supplier → catatan "Berbeda dari mata uang supplier (USD) — harga master tidak dipakai, alasan override wajib, simpan ke harga master nonaktif"; `po-line-editor.tsx` tidak prefill harga master dan men-disable `sync_master_price`; `po.form.schema.ts` mewajibkan `override_reason` pada kondisi ini.

### 8.5 Timeline

`po-timeline.tsx` merender field opsional `AMENDED`: currency & kurs lama→baru, harga per item lama→baru, biaya, total lama→baru. Baris lama (ETA saja) dirender seperti sekarang.

## 9. Testing

Mengikuti `docs/conventions/testing-policy.md`: backend dan shared TDD wajib; FE TDD untuk service/hook/logika; komponen presentasi via verifikasi browser.

| Lapisan | File | Cakupan |
|---|---|---|
| Shared | `packages/shared/src/purchase/po/amend/amend.schema.test.ts` | strict; minimal satu bagian; `item_slug`/slug termin unik; `amount > 0`, 2 desimal; `expected_exchange_rate_history_id` wajib bila `currency` hadir; tanpa coerce |
| Shared | `packages/shared/src/purchase/po/po.schema.test.ts` | timeline `AMENDED` lama & baru ter-parse; field opsional baru |
| BE service | `apps/api/src/test/purchase/po/amend/amend.service.test.ts` | setiap langkah urutan guard §7.2 dan kodenya; harga → snapshot/total/IDR dengan kurs terkunci; qty efektif setelah Cancel Sisa; ganti currency (PAID ditolak, wajib semua harga & charges, 409 snapshot, IDR = kurs 1, `exchange_rate_history_id` diperbarui); termin (PAID terkunci, sisa diserap, IDR diserap, persen turunan, semua error §4.6); `sync_master_price` valid/invalid; 422 tanpa perubahan; isi timeline; status barang, qty, alokasi tidak berubah; amend vs pay dengan versi sama → satu 409 |
| BE draft | `apps/api/src/test/purchase/po/po.service.test.ts` | currency default supplier; currency berbeda dihormati; `override_reason` wajib; `sync_master_price` ditolak |
| BE routes | `apps/api/src/test/purchase/po/amend/amend.routes.test.ts` | 200, 400, 401, 403, 409, 422 via `app.request`; satu baris activity per request |
| BE lama | `po.service.test.ts`, `po.routes.test.ts` | test amend lama dipindah ke modul amend dengan payload nominal (tidak dihapus tanpa pengganti) |
| FE logic | `apps/web/src/test/purchase/po/po-amend-calc.test.ts`, `po-amend-payload.test.ts`, `po.service.test.ts`, `use.po.test.tsx` | pembulatan; rebalance; auto-tambah termin; payload minimal; reset harga saat ganti currency; error mapping |
| UI | browser (`webapp-testing`) + screenshot ke `docs/superpowers/reviews/` | drawer amend (harga, ganti currency, PAID terkunci, error sisa, 409), currency di editor draft, timeline; responsive & keyboard/focus |

Gates: `bun run check` (conventions, architecture, typecheck) per paket terdampak, `test:logic` web, test shared, test API terfokus lalu suite purchase, `bun run check:security`.

## 10. Dokumentasi

- `docs/App/purchase/PRD.md`: BR-15 direvisi (nominal & due date terkunci, persen turunan); BR-8 diperluas (currency ≠ supplier); tabel aksi Amend; katalog error; catatan perbaikan #7 ("Amend hanya menyentuh tanggal kirim dan termin") ditutup dengan keputusan "harga, currency, biaya & termin boleh di-amend; qty tidak".
- `docs/App/purchase/business-flow.md`: §6 Amend ditulis ulang; §4 currency draft; tabel §13; delta §15; temuan Cancel Sisa (§13 spec ini).
- `apps/api/docs/application/purchase/po/README.md`, `frontend-integration.md`.
- `apps/web/src/features/purchase/docs/purchase-guide-page.tsx`: teks Amend.

## 11. Rollout

- Tanpa migrasi (diverifikasi di gate database).
- Kontrak amend termin breaking → API dan web di-deploy bersamaan (`pm2` restart proses API dan web). Tab lama mendapat 400 sampai reload — diterima.
- Timeline lama tetap terbaca (field opsional).
- Rollback: revert PR; data amend yang sudah tertulis tetap valid untuk kode lama karena kolom sama (persen termin turunan tetap bernilai 0–100).

## 12. Acceptance Criteria

1. PO ORDERED/PARTIALLY_RECEIVED dapat di-amend harga per item, biaya, ETA, dan termin dalam satu simpan: satu kenaikan versi, alasan wajib.
2. Currency dapat di-amend hanya tanpa termin PAID; semua harga dan biaya wajib dikirim; kurs = snapshot master terbaru; `exchange_rate_history_id` PO diperbarui.
3. Nominal, nominal IDR, dan due date termin PAID tidak pernah berubah; Σ nominal termin = total baru tepat; total < Σ PAID ditolak.
4. Qty, item, RM, supplier, alokasi, dan status barang tidak berubah oleh amend.
5. Draft dapat memilih currency; bila ≠ supplier, harga master tidak dipakai, `override_reason` wajib, tidak ada penulisan ke master.
6. Timeline `AMENDED` menampilkan before/after currency, kurs, harga per item, biaya, total; timeline lama tetap tampil.
7. Satu baris activity log per amend dengan ringkasan bagian yang berubah.
8. Semua test baru & yang dimigrasi lulus; convention/architecture/typecheck lulus; bukti `backend-security-review` dan `frontend-security-review` tercatat. Bukti browser **dikecualikan atas keputusan user (2026-10-13)** karena web/API dev di host ini terhubung ke DB produksi; verifikasi manual dilakukan setelah deploy.

## 13. Temuan di Luar Scope

- **Cancel Sisa tidak menyeimbangkan termin [Certain].** `cancelPurchaseOrder` (`po.service.ts:3252`) menurunkan `total_amount` tanpa menyentuh termin, sehingga Σ nominal termin > total setelah cancel. Amend v2 menuntut Σ = total, jadi amend berikutnya pada PO tersebut memaksa rebalance (FE melakukannya otomatis). Perbaikan di Cancel Sisa membutuhkan spec tersendiri.
- **Persen termin pada PO hasil amend tidak lagi berjumlah tepat 100,00** (turunan dibulatkan). Tampilan apa pun yang menjumlahkan persen harus memakai nominal.

- **Cancel Sisa membuang biaya dari total [Certain].** `cancelPurchaseOrder` memanggil `calculatePurchaseOrderTotals(lines, po.exchange_rate)` tanpa argumen `charges`, sehingga `total_amount` setelah cancel = subtotal tanpa biaya, dan `subtotal_amount` tidak diperbarui. Amend v2 menghitung total dengan biaya tersimpan, sehingga amend pertama setelah Cancel Sisa akan "mengembalikan" biaya ke total. Perbaikan Cancel Sisa butuh spec/bugfix tersendiri.

- **Candidates "tambah ke draft" dan draft beda mata uang [Certain, diperbaiki di branch ini].** `replaceDraft` mendenominasi ulang ke mata uang supplier. Candidates kini hanya menggabungkan ke draft bermata uang supplier; draft bermata uang lain tidak disentuh (RM sama → BR-1 422, RM lain → draft baru).

## 14. Risiko

| Risiko | Mitigasi |
|---|---|
| Celah SoD: pembuat PO menaikkan nilai setelah approve (D3) | Alasan wajib, timeline diff, activity log; diterima sadar oleh user |
| Pratinjau FE berbeda 0,01 dari server | Rumus pembulatan identik; termin terakhir diserap server; detail di-refetch |
| `rates.id` FE ≠ snapshot `resolveApprovalRate` saat snapshot terbaru tidak memuat currency | FE memblokir simpan bila kurs currency tidak tersedia; server 409 → reload |
| File `po.service.ts` (3787 baris) bertambah export | Hanya export helper tanpa perubahan logika; logika amend pindah ke `po/amend/` |

## 15. SOP Compliance — Backend (`docs/conventions/sop-design-rules.md`)

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | `RequestPurchaseOrderAmendSchema` di `packages/shared/src/purchase/po/amend/amend.schema.ts`; `po/amend/amend.schema.ts` hanya `export *`; schema amend lokal di `po.route.ts` dihapus |
| Schema 4-pair + Iron Law (R005) | yes | Setiap schema baru punya DTO; tidak ada `RequestCreate*`/`RequestUpdate*`; nama action mengikuti preseden Pay/Approve; Param memakai `ParamPurchaseOrderSchema` yang sudah ada; Response memakai `ResponsePurchaseOrderDTO` |
| Mutation handler logActivity (R002) | yes | `amendHandler` memanggil `logActivity` satu kali per request (§7.4); create/replace draft sudah memanggilnya |
| ≥2 mutations → $transaction (R003) | yes | Seluruh amend (item, master price, biaya, termin, PO, timeline) dalam satu `prisma.$transaction` (§7.2) |
| Single mutation try/catch (R007) | N/A | Tidak ada `update`/`delete`/`upsert` tunggal di luar transaksi; PO memakai `updateMany` + guard versi → 409 |
| ApiResponse not c.json (R004) | yes | `sendSuccess(c, data, 200)` |
| Route default export (R006) | yes | `amend.route.ts` `export default` instance Hono |
| DB-isolation — only service touches prisma (D1) | yes | Hanya `amend.service.ts` dan `po.service.ts` mengimpor `config/prisma` |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | `amend.{schema,service,controller,route}.ts`; route→controller→service→schema; sub-feature mengimpor parent `po.service.js` seperti `receipt.service.ts`; parent tidak mengimpor `amend/*` selain route mount di `po.route.ts` (pola sama dengan receipt) — tidak ada siklus |
| Index design (backend-database) | N/A | Tidak ada kolom baru atau filter/order baru (§6) |
| Raw SQL safety (backend-service §B) | yes | Batch update item & supplier-material via tagged template + `unnest` array params, row type eksplisit, di dalam `$transaction`; tanpa `$queryRawUnsafe` |
| HTTP status codes (backend-controller-routes) | yes | 200 sukses; 400 validasi bisnis; 401/403 auth/permission; 409 versi & snapshot kurs; 422 tanpa perubahan; tidak ada 500 manual |
| Type safety — no any, Record<string, any>, bare Function (R001) | yes | DTO dari shared, `Prisma.TransactionClient`, `Prisma.Decimal`, row type raw SQL eksplisit; tanpa `any`/`as unknown as` |
| No z.coerce.* — strict contract + shared validated boundary helpers (R009/F007) | yes | Schema baru memakai `z.number()`/`zDate`/`z.enum`; tanpa coerce |
| Testing — unit + integration (backend-testing) | yes | `amend.service.test.ts` + `amend.routes.test.ts` + test draft (§9), real Postgres/Redis test DB |
| Import pipeline (backend-import-pipeline) | N/A | Tidak ada import file |
| Export CSV (backend-export-csv) | N/A | Tidak ada export |

## 16. SOP Compliance — Frontend (`docs/conventions/frontend-sop-design-rules.md`)

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | yes | Form memakai `Control<AmendForm>`; DTO dari `@erp/shared`; tanpa `any` |
| Return type `unknown` — use specific DTO (F006) | yes | `po-amend-calc.ts` / `po-amend-payload.ts` / service mengembalikan tipe eksplisit |
| Mutation-hook naming (F002) | yes | Mutation tetap di `useActionPurchaseOrder` |
| Component ≤400 lines (F003, advisory) | yes (advisory) | Drawer dipecah menjadi 4 komponen + 2 modul logika; `po-editor.tsx` (392 baris) — penambahan select currency diekstrak ke komponen kecil bila melewati 400 |
| useMutation explicit generic (F004) | yes | `useMutation<ResponsePurchaseOrderDTO, ApiClientError, { slug: string; body: RequestPurchaseOrderAmendDTO }>` |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | yes | Import langsung dari `@erp/shared/purchase/po/amend/amend.schema`; form-only field (string input harga/tanggal) via schema form lokal minimal, bukan mirror wire |
| No z.coerce.* — strict contract, FE converts at form boundary (F007, BLOCKING) | yes | Konversi string→number di `po-amend-payload.ts` sebelum `apiFetch` |
| No cross-feature .service.ts import (FS1) | yes | Kurs via hook `useExchangeRates()` (hook cross-feature diizinkan), bukan service |
| Layer direction (FL1-FL3) | yes | schema → service → queries → hooks → components; modul logika murni tidak mengimpor komponen |
| Leaf-prefix naming (FN1) | yes | `amend-*.tsx`, `po-amend-calc.ts`, `po-amend-payload.ts` mengikuti penamaan yang ada di `features/purchase/po/` |
