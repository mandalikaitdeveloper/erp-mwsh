# FG Builder — Wizard Pembuatan FG Terpadu

> **Status:** design and plan approved; shared, backend and frontend implemented. Local authenticated Save/persistence and issuance-to-RM-forecast acceptance verified with isolated latest-seed fixtures; evidence and prerequisites in `docs/testing/fg-builder-uit.md`. Frozen-install defect reproduced and fixed with Bun 1.3.14; whole-branch review findings closed. Delivery targets PR #59/main; current CI and review requirements must pass before merge.
>
> **Scope:** satu wizard untuk membuat Finished Good beserta RM pasangan,
> resep (BOM), bahan baku baru, dan supplier dalam satu transaksi atomik.
>
> **Menggantikan:** `docs/App/master/PRD.md`, `SPEC.md`, `PLAN.md`. Dokumen
> lama diperlakukan sebagai draft mentah; tiga aturannya terbukti salah
> terhadap code aktual dan dikoreksi di §3.

---

## 1. Masalah

Untuk mendaftarkan satu produk baru, user harus mengunjungi empat halaman
terpisah secara berurutan:

```
inventory/fg/index      → buat FG
inventory/rm/index      → buat RM yang dibutuhkan
suppliers/index         → buat supplier
forecast/recipe/index   → susun resep
```

Tidak ada transaksi bersama. Gagal atau lupa di tengah jalan meninggalkan
master data setengah jadi — FG tanpa resep, RM tanpa supplier, atau RM yang
tidak pernah masuk perencanaan pembelian.

---

## 2. Mekanisme Inti — RM Pasangan

### 2.1 Definisi

**RM pasangan** (`paired RM`) adalah record `RawMaterial` yang dibuat otomatis
sebagai bayangan dari satu `FinishGood`. Identitasnya tidak diisi user —
diturunkan dari FG dan terikat permanen lewat relasi 1:1.

Kegunaannya: FG yang **dibeli jadi** (bukan diproduksi) perlu representasi
sebagai RM agar bisa masuk jalur pembelian (RM Forecast → PO → supplier).

### 2.2 Rantai yang membuat fitur ini berfungsi

```
FG "Parfum X 100ml"
 ├── RM pasangan "Parfum X 100ml"   is_others = FALSE
 └── Recipe [RM pasangan, qty 1 (default), use_size_calc = false]
                    ↓
FG keluar 50 pcs → BOM explode → RM demand 50 → RM Forecast → PO ke supplier
```

Rumus demand (`apps/api/src/modules/application/forecast/rm/internal/rm-forecast.bom.shared.ts:11-60`):

```
RM demand = FG issuance × recipe.quantity × (use_size_calc ? FG.size : 1)
```

**Konsekuensi:** pairing tanpa resep 1:1 menghasilkan RM yang tidak pernah
mendapat demand, tidak pernah masuk forecast, dan tidak pernah dibeli. Karena
itu pairing dan resep 1:1 adalah satu paket yang tidak dapat dipisah.

### 2.3 Pemetaan field FG → RM pasangan

| Field RM | Sumber | Catatan |
|---|---|---|
| `name` | `FG.name` | — |
| `barcode` | `FG.code` | Ditolak bila > 50 karakter atau sudah dipakai RM lain (`schema.prisma:694` `@unique`) |
| `unit` | `FG.unit` | Karena itu unit FG wajib saat pairing aktif |
| `is_others` | `false` | selalu — lihat §3 |
| `raw_mat_category` | `null` | tidak ada padanan; FG category ≠ RM category |
| `min_stock` | `null` | — |
| `z_value` | `1.65` (`DEFAULT_RM_Z_VALUE`) | — |
| `slug` | `generateRMSlug(name)` | auto-dedup `-2`, `-3` bila nama bentrok |
| `suppliers` | input user di Step 3 | opsional |
| `paired_fg_id` | `FG.id` | relasi unique |
| *(size)* | — | RM tidak punya `size`; diserap `use_size_calc=false` |

---

## 3. Koreksi Atas Dokumen Lama

Tiga aturan di `docs/App/master/` terbukti salah terhadap code aktual.

| Aturan lama | Diganti | Bukti |
|---|---|---|
| BR-13 / PRD §6.2: paired RM `is_others = true` | **`is_others = false`** | `recipe.service.ts:88` menolak item resep ber-`is_others=true`; `rm-forecast.run.shared.ts:235,262` mengeluarkan `is_others=true` dari forecast run. Mengikuti aturan lama membuat RM pasangan mustahil masuk resep dan tidak pernah diforecast. |
| BR-11 / BR-14 / §6.4: pairing tidak membuat atau mengubah Recipe; pair identity jangan diturunkan dari Recipe | **Pairing WAJIB membuat resep 1:1** | `rm-forecast.bom.shared.ts:11-60` — demand RM hanya lahir dari resep. Tanpa resep, RM pasangan mati. Pair identity tetap disimpan eksplisit di `paired_fg_id`, bukan diturunkan dari resep. |
| PRD §8: pairing tidak membutuhkan permission Recipe | **`forecast:recipe:write` wajib saat pairing** | konsekuensi langsung dari koreksi di atas. |

**Akar kesalahan** [Likely]: dokumen lama mencampur dua field bernama sama
dengan arti berbeda.

| Field | Arti |
|---|---|
| `FG.is_others` | Klasifikasi: FG masuk Forecast reguler atau Forecast Others |
| `RM.is_others` | Kelayakan: RM ikut atau tidak ikut RM Forecast run (`setForecastEligibility`) |

### 3.1 Catatan: rencana penghapusan `RM.is_others`

Pemilik produk berencana menghapus `RM.is_others` karena dinilai hanya relevan
untuk FG. Itu **spec tersendiri** — menyentuh forecast run, kontrak header
Google Sheet (`rm/sheet/sheet.utils.ts:35`, kolom M: OTHERS), kontrak CSV
import (`rm/import/bulk/bulk.upsert.ts`), dan `setForecastEligibility`.

Desain ini **tidak bergantung** pada keputusan tersebut: RM pasangan memakai
`is_others = false`, yang tetap benar bila field itu kelak dihapus.

---

## 4. Bentuk Wizard

```
STEP 1  PRODUK (FG)
        code · name · size · gender · kategori · unit · status · deskripsi
        [ ] Others             → klasifikasi Forecast (tidak terkait pairing)
        [ ] Punya resep        → membuka Step 2
        [ ] Buat RM pasangan   → auto RM + auto resep 1:1
        parameter forecast: z_value · lead_time · distribusi · safety

STEP 2  RESEP               (tampil sesuai kondisi)
        baris: [RM existing ▾] atau [+ RM baru inline] · qty · use_size_calc
        bila pairing aktif → baris 1:1 tampil, qty dapat diubah, tidak dapat dihapus

STEP 3  BAHAN BARU & SUPPLIER   (tampil sesuai kondisi)
        kartu RM pasangan → hanya bagian supplier
        kartu per RM baru → barcode · min_stock · unit · kategori · z_value · supplier
        supplier: pilih existing ▾ atau buat inline

STEP 4  REVIEW → "Simpan Semua" → 1 request, 1 transaksi
```

Visibilitas step:

| Step | Tampil bila |
|---|---|
| 1 Produk | selalu |
| 2 Resep | `has_recipe` **atau** `create_paired_rm` |
| 3 Bahan & Supplier | ada item `mode:"NEW"` **atau** `create_paired_rm` |
| 4 Review | selalu |

FG polos = 2 step. FG beli-jadi = 4 step. FG produksi penuh = 4 step. Satu alur.

---

## 5. Scope

### Masuk scope

1. Wizard 4 step adaptif + route `inventory/fg/builder`.
2. `POST /inventory/fg/builder` — satu transaksi atomik.
3. Relasi `RawMaterial.paired_fg_id` (nullable, unique) + reverse di `FinishGood`.
4. Auto-resep 1:1 saat pairing aktif.
5. Resep manual: RM existing + RM baru inline.
6. Supplier opsional (existing / inline) untuk RM baru dan RM pasangan.
7. Ekstraksi helper domain-netral ke `inventory/shared/`.
8. Test regresi `FG.is_others` (klasifikasi Forecast tidak berubah).

### Non-goals

- Form Create FG lama **tetap ada dan tidak diubah** — jalur cepat.
- **Create-only.** Tidak ada edit composite; edit tetap lewat modul masing-masing.
- Tidak ada detach/hapus pairing — butuh aksi bisnis eksplisit, spec terpisah.
- Tidak ada draft/resume wizard.
- Tidak menyentuh stock, PO, issuance.
- Tidak mengubah perilaku `is_others` yang sudah berjalan di Forecast.
- Tidak menghapus `RM.is_others` (lihat §3.1).

---

## 6. Keputusan Desain

| # | Keputusan | Alasan |
|---|---|---|
| D1 | Pairing aktif ⇒ `fg.unit` wajib | `RequestRMSchema.unit` wajib (`rm.schema.ts:43`); tanpa ini RM pasangan diam-diam ber-unit `PCS` (default `fg.service.ts:218`) |
| D2 | `FG.code` → `RM.barcode`; ditolak bila > 50 char atau duplikat | RM tidak punya `code`; `barcode` unique 50 char |
| D3 | RM pasangan `is_others = false`; resep 1:1 default `qty = 1`, `use_size_calc = false` (qty dapat diubah user, lihat D7) | 1 FG keluar = 1 RM pasangan dibeli |
| D4 | Composite di `inventory/fg/builder/`; helper netral di `inventory/shared/` | FG adalah entry point; SOP melarang import cross-feature service |
| D5 | Nama RM pasangan boleh sama dengan RM lain; slug auto-dedup | `generateRMSlug` sudah menangani; peringatan di Step Review |
| D6 | Pairing dan resep manual boleh bersamaan | baris 1:1 + baris lain dalam satu resep |
| D7 | Baris resep RM pasangan: qty dapat diubah, **tidak dapat dihapus** selama pairing aktif | menghapusnya memutus sumber demand tanpa disadari user |
| D8 | Preferred supplier memakai radio, bukan checkbox | mustahil memilih dua secara struktural |
| D9 | `forecast:recipe:write` wajib saat pairing | pairing membuat resep |

---

## 7. Kontrak `@erp/shared`

Lokasi: `packages/shared/src/inventory/fg/builder/builder.schema.ts`

### 7.1 Request

```ts
RecipeItemExisting = {
  mode: "EXISTING"
  rm_slug: string
  quantity: number          // min 0.000001, maks 6 desimal (konsisten recipe.schema.ts:5)
  use_size_calc: boolean    // default false
}

RecipeItemNew = {
  mode: "NEW"
  rm: RequestRMDTO          // reuse RequestRMSchema apa adanya (sudah memuat suppliers[])
  quantity: number
  use_size_calc: boolean
}

RequestFGBuilderSchema = {
  fg: RequestFGDTO
  create_paired_rm: boolean                        // default false
  paired_rm_quantity?: number                      // qty baris resep 1:1, default 1
  paired_rm_suppliers?: RequestSupplierMaterialDTO[]
  recipe?: {
    description?: string | null
    items: Array<RecipeItemExisting | RecipeItemNew>
  } | null
}
```

Discriminated union pada `mode`.

`paired_rm_quantity` adalah satu-satunya bagian baris resep 1:1 yang berasal
dari client (D7). Identitas RM-nya tetap server-derived (§7.3), dan
`use_size_calc` baris tersebut selalu `false`.

### 7.2 Yang di-reuse, bukan ditulis ulang

- `RequestFGSchema` — `packages/shared/src/inventory/fg/fg.schema.ts:16`
- `RequestRMSchema` — `packages/shared/src/inventory/rm/rm.schema.ts:40`
- `RequestSupplierMaterialSchema` + `SupplierRefSchema` — `rm.schema.ts:13,23`
  (union `supplier_slug | supplier` inline dan aturan maks 1 preferred sudah ada)
- Aturan `quantity` konsisten dengan `forecast/recipe/recipe.schema.ts:5`

### 7.3 Server-derived — ditolak bila dikirim client

`paired_rm.name`, `paired_rm.barcode`, `paired_rm.unit`, `paired_rm.is_others`,
`paired_fg_id`, serta `rm_slug` dan `use_size_calc` baris resep 1:1. Client
hanya mengirim `create_paired_rm`, `paired_rm_quantity`, dan supplier-nya.

Baris resep 1:1 **tidak boleh** dikirim sebagai item di `recipe.items`; server
yang menyisipkannya (V11).

### 7.4 Aturan validasi

| # | Aturan | Pesan |
|---|---|---|
| V1 | `create_paired_rm = true` ⇒ `fg.unit` wajib non-kosong | "Satuan (UOM) wajib diisi saat membuat RM pasangan" |
| V2 | `create_paired_rm = true` ⇒ `fg.code` ≤ 50 karakter | "Kode produk maksimal 50 karakter saat membuat RM pasangan (dipakai sebagai barcode RM)" |
| V3 | `paired_rm_suppliers` hanya boleh terisi saat `create_paired_rm = true` | "Supplier RM pasangan hanya berlaku bila RM pasangan dibuat" |
| V4 | `rm_slug` EXISTING tidak boleh duplikat antar item | "Bahan baku dipakai lebih dari sekali" |
| V5 | `rm.name` NEW tidak boleh duplikat antar item | "Nama bahan baku baru dipakai lebih dari sekali" |
| V6 | `recipe.items` minimal 1, kecuali `create_paired_rm = true` | "Resep minimal punya 1 bahan baku" |
| V7 | Maks 1 `is_preferred` per daftar supplier | sudah ada di `rm.schema.ts:35` |
| V8 | Maks 50 item resep | "Resep maksimal 50 bahan baku" |
| V9 | `recipe` null **dan** `create_paired_rm = false` ⇒ FG polos | valid |
| V10 | Item NEW tidak boleh `rm.is_others = true` | "Bahan baku baru tidak boleh ditandai Others" |
| V11 | `paired_rm_quantity` hanya boleh terisi saat `create_paired_rm = true`; mengikuti aturan `quantity` (min 0.000001, maks 6 desimal) | "Kuantitas RM pasangan hanya berlaku bila RM pasangan dibuat" |

`z.coerce.*` dilarang. Angka dikirim sebagai number dari FE.

### 7.5 Response

```ts
ResponseFGBuilderSchema = {
  fg: ResponseFGDTO
  paired_rm_slug: string | null
  recipe_item_count: number          // termasuk baris 1:1 bila pairing aktif
  created_rm_slugs: string[]         // RM baru (tanpa RM pasangan)
  created_supplier_slugs: string[]   // supplier inline yang baru dibuat
}
```

`created_*` dipakai Step Review dan toast agar user tahu record apa saja yang
ikut terbentuk.

---

## 8. Database

```prisma
model RawMaterial {
  paired_fg_id String?     @unique
  paired_fg    FinishGood? @relation("FGPairedRM", fields: [paired_fg_id], references: [id], onDelete: SetNull)
}

model FinishGood {
  paired_rm RawMaterial? @relation("FGPairedRM")
}
```

- `@unique` pada FK nullable menjamin 1:1 dua arah di level database.
- `onDelete: SetNull` karena FG memakai soft-delete; RM pasangan tidak boleh
  ikut terhapus keras.
- Relasi Recipe tidak diubah.

---

## 9. Backend

### 9.1 Endpoint

```
POST /inventory/fg/builder   → 201
```

Didaftarkan **sebelum** `/:slug` di `fg.route.ts`, mengikuti pola `/export`
dan `/export/print` (`fg.route.ts:50`).

### 9.2 RBAC

| Kondisi | Permission |
|---|---|
| selalu | `inventory:fg:write` |
| `create_paired_rm = true` **atau** ada item `mode:"NEW"` | + `inventory:rm:write` |
| ada item `mode:"EXISTING"` | + `inventory:rm:read` |
| `recipe` terisi **atau** `create_paired_rm = true` | + `forecast:recipe:write` |
| ada supplier dengan `supplier_slug` | + `supplier:read` |
| ada supplier inline | + `supplier:create` |

Route memakai `requirePerm("inventory:fg:write")` sebagai gerbang dasar; guard
kondisional dijalankan di controller setelah payload tervalidasi, memakai
`hasPerm`. Gagal ⇒ `403`, nol record terbentuk.

### 9.3 Algoritma

```
VALIDASI AWAL (di luar transaksi, fail-fast)
  1. parse shared schema
  2. guard permission kondisional

$transaction:
  3.  FG → getOrCreateSize/Category/Unit, generateUniqueFGSlug, create
  4.  FinishGoodForecastParam
  5.  bila create_paired_rm:
        5a. validasi FG.code ≤ 50 dan barcode belum dipakai → BadRequest bila gagal
        5b. RM pasangan: name=FG.name, barcode=FG.code, unit=FG.unit,
            is_others=false, paired_fg_id=FG.id, slug=generateRMSlug()
        5c. RawMaterialForecastParam (z_value = 1.65)
        5d. resolve/create supplier → syncSuppliers
  6.  untuk tiap item mode:"NEW": RM baru + forecast param + supplier (seperti 5b–5d)
  7.  untuk tiap item mode:"EXISTING":
        SELECT ... WHERE slug IN (...) AND is_others=false AND deleted_at IS NULL
        ORDER BY id FOR SHARE            ← pola identik recipe.service.ts:84
        jumlah tidak cocok → BadRequest
  8.  bila ada resep atau pairing:
        FGRecipe + FGRecipeItem[]
        baris 1:1 RM pasangan: quantity = paired_rm_quantity ?? 1, use_size_calc = false
  9.  COMMIT

POST-COMMIT (di luar transaksi):
  10. enqueue FG sheet sync
  11. enqueue RM sheet sync (pasangan + tiap RM baru)
  12. enqueue Supplier sheet sync (tiap supplier inline baru)
  13. satu activity log
```

Gagal di mana pun sebelum COMMIT ⇒ **nol record**.

### 9.4 Batas modul dan ekstraksi helper

Builder dilarang import `rm.service.ts`, `recipe.service.ts`,
`supplier.service.ts` (SOP). Logic yang dibutuhkan diekstrak terlebih dahulu:

```
apps/api/src/modules/application/inventory/shared/
  rm-write.shared.ts          ← generateRMSlug, createRMWithParams, syncSuppliers
  supplier-resolve.shared.ts  ← getOrCreateSupplier, resolveSupplierBySlug
```

Semua helper menerima `Prisma.TransactionClient` sebagai argumen pertama.
`rm.service.ts` **dirombak memakai helper yang sama**, bukan disalin — mencegah
dua jalur penulisan RM yang dapat menyimpang.

Ekstraksi ini sekaligus membereskan dynamic import penghindar circular
dependency di `rm.service.ts:154` (`await import(".../supplier.service.js")`).

**Task ini tidak ada di `docs/App/master/PLAN.md`** dan wajib dikerjakan
sebelum service composite.

### 9.5 Error mapping

| Penyebab | HTTP | Pesan |
|---|---|---|
| FG code duplikat | 400 | "Kode FG sudah digunakan" |
| Barcode RM pasangan duplikat | 400 | "Kode produk sudah dipakai sebagai barcode RM lain" |
| RM existing tidak ditemukan / Others / terhapus | 400 | "Satu atau lebih bahan baku tidak ditemukan atau tidak valid" |
| Supplier slug tidak ada / terhapus | 400/404 | pesan existing dari helper |
| Permission kurang | 403 | — |
| Pair unique conflict | 400 | "FG ini sudah punya RM pasangan" |

Setiap error membawa **path field** agar FE dapat melompat ke step yang benar.

---

## 10. Frontend

### 10.1 Struktur file

```
apps/web/src/app/(application)/inventory/fg/builder/index.tsx   ← route tipis
apps/web/src/features/inventory/fg/builder/
  builder.service.ts        ← createFGBuilder() via apiFetch
  builder.queries.ts        ← invalidation keys
  use.fg-builder.ts         ← useFormFGBuilder (mutation) + useBuilderSteps (state)
  components/
    index.tsx               ← shell wizard + stepper + navigasi
    step-product.tsx
    step-recipe.tsx
    step-materials.tsx
    step-review.tsx
    recipe-item-row.tsx
    rm-card.tsx
    supplier-rows.tsx       ← dipakai RM pasangan dan RM baru
```

Satu file per step sejak awal untuk menjaga batas 400 baris per komponen.

### 10.2 State

Satu `useForm` dengan `resolver: zodResolver(RequestFGBuilderSchema)` untuk
seluruh wizard — bukan satu form per step. Step 4 Review membutuhkan seluruh
data sekaligus, dan satu kontrak Zod menjadi sumber kebenaran validasi tunggal.

Navigasi antar step memakai `form.trigger([...field step ini])`; pindah step
hanya bila field step tersebut valid.

`useFieldArray` untuk `recipe.items` dan nested array untuk `suppliers`.

`has_recipe` adalah field **UI-only** (`.extend()` lokal, tidak dikirim ke
server) — diizinkan `frontend-schema-dto` sebagai form-only field.

### 10.3 Perilaku per step

**Step 1 — Produk.** Field FG identik dengan `create.tsx` yang ada (reuse
`InputForm`, `SelectForm`, `EnhancedCreatableCombobox`). Tiga checkbox
terpisah: `Others`, `Punya resep`, `Buat RM pasangan`. Saat pairing dicentang,
UOM menjadi wajib dan muncul catatan inline:

> RM pasangan "«nama FG»" akan dibuat otomatis beserta resep 1:1 (qty default
> 1, dapat diubah di Step 2). Kode produk dipakai sebagai barcode RM.

Parameter forecast tetap di balik `<Can perm={PERMISSIONS.inventory.fgWrite}>`.

**Step 2 — Resep.** Tiap baris punya toggle `RM existing` / `RM baru`;
perpindahan mode membersihkan field mode lama (`rm_slug` ⟷ `rm`). Bila pairing
aktif, baris pertama adalah RM pasangan dengan badge penanda: qty dapat diubah,
baris tidak dapat dihapus (D7).

**Step 3 — Bahan baru & Supplier.** Kartu RM pasangan hanya memuat bagian
supplier — tidak ada form identitas kedua. Satu kartu per item `mode:"NEW"`.
Komponen `supplier-rows.tsx` dipakai keduanya; preferred memakai radio (D8).
Opsi "buat supplier baru" di-gate `<Can perm={PERMISSIONS.supplier.create}>`.

**Step 4 — Review.** Ringkasan seluruh record yang akan dibuat:

```
AKAN DIBUAT
  FG               Parfum X 100ml  (FG-PX-100)   · Others: tidak
  RM pasangan      Parfum X 100ml  · barcode FG-PX-100 · 2 supplier
  Resep            3 bahan  (1 pasangan + 1 existing + 1 baru)
  RM baru          Alkohol 96%  · 1 supplier
  Supplier baru    PT Kimia Jaya
```

Peringatan ditampilkan bila nama RM bentrok dengan RM lain (slug akan
ter-dedup).

### 10.4 Error server → step

`handleApiFormError` memetakan path field ke nomor step; wizard melompat
otomatis ke step bermasalah dan memberi fokus ke field terkait.

### 10.5 Setelah sukses

Invalidate cache FG, RM, recipe, dan supplier. Redirect ke `inventory/fg`
dengan toast berisi ringkasan `created_*`.

### 10.6 Entry point

```
[ + Tambah Produk ]   [ + Buat Lengkap ]
   (dialog lama)         (wizard baru)
```

Form lama tidak diubah — tidak ada risiko regresi pada alur harian.

---

## 11. Testing

Mengikuti `docs/conventions/testing-policy.md`: BE, shared contract, dan FE
logic wajib TDD (RED → GREEN). Presentasi memakai verifikasi browser.

### 11.1 Shared contract (`packages/shared`, `bun test`)

| Kasus | Harapan |
|---|---|
| FG polos: `recipe` null, pairing false | valid |
| Pairing aktif, `fg.unit` kosong | ditolak (V1) |
| Pairing aktif, `fg.code` > 50 char | ditolak (V2) |
| `paired_rm_suppliers` terisi tapi pairing false | ditolak (V3) |
| Dua item EXISTING `rm_slug` sama | ditolak (V4) |
| Dua item NEW `rm.name` sama | ditolak (V5) |
| `recipe.items` kosong & pairing false | ditolak (V6) |
| `recipe.items` kosong & pairing true | valid (V6) |
| Dua supplier `is_preferred` | ditolak (V7) |
| 51 item resep | ditolak (V8) |
| Item NEW dengan `rm.is_others = true` | ditolak (V10) |
| `paired_rm_quantity` terisi tapi pairing false | ditolak (V11) |
| `paired_rm_quantity` 0 / negatif / 7 desimal | ditolak (V11) |
| `quantity` 0 / negatif / 7 desimal | ditolak |
| EXISTING mengirim `rm`; NEW mengirim `rm_slug` | ditolak |

### 11.2 Backend service (`apps/api`, Postgres + Redis nyata)

**Jalur sukses:**

1. FG polos — tanpa RM, tanpa resep
2. FG + resep (semua EXISTING)
3. FG + resep (semua NEW) + supplier
4. FG + resep campuran EXISTING & NEW
5. FG + RM pasangan, tanpa supplier
6. FG + RM pasangan + supplier existing
7. FG + RM pasangan + supplier inline baru
8. FG + RM pasangan + resep tambahan (baris 1:1 beserta bahan lain)
9. FG `is_others = true` + RM pasangan — klasifikasi FG tidak memengaruhi pairing
10. FG + RM pasangan dengan `paired_rm_quantity = 2` — demand menjadi 2× issuance

**Invarian:**

- RM pasangan: `name`=FG.name, `barcode`=FG.code, `unit`=FG.unit,
  `is_others=false`, `paired_fg_id`=FG.id
- Resep 1:1 terbentuk dengan `quantity = paired_rm_quantity ?? 1` dan
  `use_size_calc = false`
- `RawMaterialForecastParam` terbuat dengan `z_value = 1.65`
- **BOM explode berjalan**: FG issuance 50 → RM demand 50 (menguji
  `fetchBomSalesMap`) — test paling penting; membuktikan fitur berfungsi
  end-to-end
- RM pasangan masuk `findEligibleRmsForRun` karena `is_others = false`

**Rollback — nol record setelah gagal:**

- FG code duplikat
- Barcode RM pasangan sudah dipakai RM lain
- RM EXISTING tidak ada / `is_others=true` / soft-deleted
- Supplier slug tidak ada / soft-deleted
- Pair unique conflict

**Larangan:**

- Tidak ada import `rm.service.ts` / `recipe.service.ts` / `supplier.service.ts`
- Sheet sync dan activity log tidak dipanggil di dalam transaksi
- Tepat satu activity log per request sukses

### 11.3 Backend route (`app.request()` Hono full-flow)

- `401` tanpa token
- `403` tanpa `inventory:fg:write`
- `403` pairing aktif tanpa `inventory:rm:write`
- `403` item NEW tanpa `inventory:rm:write`
- `403` pairing/resep tanpa `forecast:recipe:write`
- `403` supplier inline tanpa `supplier:create`
- `201` sukses, bentuk response sesuai `ResponseFGBuilderSchema`
- `400` dengan path field benar
- Semua test 403 memakai `is_system = false`
- `/builder` tidak tertangkap sebagai `/:slug`

### 11.4 Regresi — wajib hijau tanpa perubahan

FG CRUD · RM CRUD · Recipe CRUD · Supplier CRUD · FG import/export/sheet ·
RM import/export/sheet · Forecast FG reguler · Forecast Others · Forecast RM
run · BOM explode existing

### 11.5 Frontend logic (`apps/web`, `bun run test:logic`)

- `builder.service.ts`: request mapping, `ApiClientError`, SSR-safe
- `use.fg-builder.ts`: mutation, invalidation empat cache
- Visibilitas step: matriks `has_recipe` × `create_paired_rm`
- Pembersihan mode EXISTING ⟷ NEW
- Baris pasangan tidak dapat dihapus selama pairing aktif (D7)
- Pemetaan error server → nomor step

### 11.6 Frontend presentasi — verifikasi browser

Render dan navigasi 4 step · step adaptif muncul/hilang · supplier rows
(radio preferred) · kelengkapan Step Review · loading/error/empty ·
responsive · keyboard/focus · light/dark.

---

## 12. SOP Compliance

### 12.1 Backend (`docs/conventions/sop-design-rules.md`)

| Aturan | Pemenuhan |
|---|---|
| Kontrak wire di `@erp/shared` | `builder.schema.ts` kanonis; BE hanya re-export |
| `z.coerce.*` dilarang | tidak dipakai; angka dikirim sebagai number |
| Prisma hanya di service layer | controller tidak menyentuh Prisma |
| Composite write satu transaksi | satu `$transaction`; side-effect post-commit |
| Larangan import cross-feature service | helper netral di `inventory/shared/` (§9.4) |
| RBAC otoritatif di backend | `requirePerm` + guard `hasPerm` kondisional (§9.2) |
| Activity log | satu log per request sukses |
| Sheet sync post-commit | `void enqueue*` setelah commit |
| Type safety | tanpa `any`; `Prisma.TransactionClient` eksplisit |
| Route statis sebelum dinamis | `/builder` sebelum `/:slug` |
| Pair identity eksplisit di DB | `paired_fg_id` unique, bukan diturunkan dari resep |

### 12.2 Frontend (`docs/conventions/frontend-sop-design-rules.md`)

| Aturan | Pemenuhan |
|---|---|
| Tanpa mirror wire schema lokal | import langsung `@erp/shared`; hanya `has_recipe` sebagai form-only `.extend()` |
| Service SSR-safe via `apiFetch` | `builder.service.ts` fungsi terekspor |
| Satu queryOptions factory | `builder.queries.ts` |
| Hook split | `useFormFGBuilder` (WRITE) + `useBuilderSteps` (state) |
| `ApiClientError` + `handleApiFormError` | penanganan error di komponen |
| Komponen ≤ 400 baris | satu file per step sejak awal |
| Permission gating UI | `<Can>` untuk parameter forecast dan supplier create |
| Type safety | tanpa `any`; `Control<T>` untuk form |

---

## 13. Acceptance Criteria

1. Form Create FG lama tetap berfungsi tanpa perubahan perilaku.
2. Wizard dapat membuat FG polos tanpa resep dan tanpa RM pasangan.
3. Wizard dapat membuat FG + resep dari RM yang sudah ada.
4. Wizard dapat membuat FG + resep dengan RM baru inline beserta supplier-nya.
5. Wizard dapat membuat FG + RM pasangan + resep 1:1 otomatis.
6. RM pasangan memiliki `is_others = false` dan masuk RM Forecast run.
7. FG issuance pada FG berpasangan menghasilkan demand RM melalui BOM explode.
8. Pairing bekerja untuk `FG.is_others` bernilai `true` maupun `false`.
9. Pairing aktif tanpa unit FG ditolak dengan pesan jelas.
10. `FG.code` > 50 karakter atau barcode duplikat ditolak dengan pesan jelas.
11. Satu FG memiliki paling banyak satu RM pasangan; dijamin unique di database.
12. Kegagalan pada langkah mana pun tidak menyisakan record apa pun.
13. Permission kondisional ditegakkan di backend; `403` tidak membuat record.
14. Baris resep RM pasangan tidak dapat dihapus selama pairing aktif; qty-nya
    dapat diubah dan memengaruhi demand secara proporsional.
15. FE dan BE memakai kontrak `@erp/shared` yang sama tanpa mirror lokal.
16. Regresi membuktikan FG, RM, Recipe, Supplier, dan Forecast tidak berubah.

---

## 14. Dependency Order

```
Helper extraction (inventory/shared)
            ↓
    DB pair relation + migration
            ↓
     Shared contract + tests
            ↓
      ┌─────┴─────┐
      ↓           ↓
   Backend     Frontend
      ↓           ↓
   Security    Browser/UI
      └─────┬─────┘
            ↓
    Integration / Regression
```

Ekstraksi helper mendahului relasi database karena service composite
bergantung padanya dan `rm.service.ts` harus dirombak lebih dulu agar tidak
ada dua jalur penulisan RM.
