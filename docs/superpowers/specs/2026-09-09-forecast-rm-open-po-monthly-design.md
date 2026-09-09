# Desain Forecast RM — Open PO per Bulan & Total PO

**Status:** implemented; reviewed against SOP and security gates

**Tanggal:** 2026-09-09

**Branch:** `feature/forecast-rm-po-open-total`

**Ruang lingkup:** kontrak dan desain fitur Forecast RM Open PO monthly, beserta hasil implementasi dan review gate.

---

## 1. Konteks dan sumber kebenaran

### 1.1 Permintaan

Menampilkan, pada modul Forecast RM, breakdown **Open PO per bulan** dan **Total PO** per raw material,
mengikuti bentuk grid yang ada pada sistem lama `recomendation-v2`.

### 1.2 Referensi bisnis (BUKAN blueprint kode)

- `/Users/mandalika/Documents/Mandalika/erp-v0.1.1/api/src/module/application/recomendation-v2`
- `/Users/mandalika/Documents/Mandalika/erp-v0.1.1/app/src/components/pages/recomendation-v2`

Referensi dipakai **hanya** sebagai spesifikasi bisnis: kolom apa yang dibutuhkan user, bagaimana bulan
dikelompokkan, dan bentuk dialog drill-down. Kodenya **tidak** dapat di-port karena melanggar SOP repo ini:

| Aspek referensi | Kondisi | Aturan repo ini |
|---|---|---|
| `recomendation-v2.service.ts` | 1963 baris, `static class` | Service = functional export (`sop-design-rules.md` §Service) |
| `recomendation-v2.schema.ts` | `z.coerce.*` di seluruh schema | **DILARANG** total di production TS (R009/F007, machine-gated) |
| Response schema | `z.date()` mentah | Wajib `zDate` dari `@erp/shared/lib/boundary` |
| Lokasi schema | di `apps/api/` | Wajib `@erp/shared` (R005/CS1) |
| Export schema | banyak derivative (`RequestSaveWorkOrder`, `RequestBulkHide`, …) | Iron Law: hanya 4 pasang, consumer pakai `.pick()`/`.omit()` (R005) |
| Konversi *special paper* | barcode hardcoded `KA-0.6MM`, `KA-0.4MM`, faktor `5000/14000` | Tidak punya padanan konsep di repo ini — **tidak dibawa** |

### 1.3 Batasan arsitektur yang WAJIB dihormati

Commit `16d6fad` (2026-09-07, sudah di `main`) **memensiunkan** endpoint PO Open:

- `apps/api/src/modules/application/purchase/po/open-by-rm/` — dihapus
- `apps/api/src/modules/application/purchase/po/open-lines/` — dihapus
- `packages/shared/src/purchase/po/open-by-rm.schema.ts` — dihapus (commit `4f5a79d`)
- `GET /purchase/po/open-lines` dan `GET /purchase/po/open/by-rm/:rm_slug` → tombstone `404`

Dan dijaga arch test aktif di `apps/api/src/test/arch/purchase-po-contract-boundary.test.ts`:

```ts
test("retired PO Open endpoint implementations are absent", async () => {
  for (const directory of [
    "src/modules/application/purchase/po/open-lines",
    "src/modules/application/purchase/po/open-by-rm",
  ]) expect(await Bun.file(directory).exists()).toBe(false);
});
```

**Keputusan (dikonfirmasi user):** arch test dan keputusan pensiun tersebut **tidak disentuh**. Seluruh
kemampuan baca Open PO pada desain ini dibangun **di dalam modul `forecast/rm`**, mengikuti pola
`fetchOpenPoQuantityMap` yang sudah ada di sana. Tidak ada direktori `open-lines`/`open-by-rm` yang
dihidupkan kembali, tidak ada perubahan pada modul `purchase`.

### 1.4 Gates yang berlaku

- `docs/conventions/sop-design-rules.md` (backend)
- `docs/conventions/frontend-sop-design-rules.md` (frontend)
- `docs/conventions/architecture-tests.md`, `check-conventions.md`
- `docs/conventions/frontend-architecture-tests.md`, `frontend-check-conventions.md`

---

## 2. Apa yang SUDAH ada (tidak dibangun ulang)

Ini bukan modul baru. Forecast RM sudah berjalan dan sudah memuat sebagian besar yang dibutuhkan.

| Kebutuhan | Status | Lokasi |
|---|---|---|
| Agregat Open PO per RM (`open_po_quantity`) | ✅ ada | `rm-forecast.read.shared.ts:31` `fetchOpenPoQuantityMap` |
| `net_stock`, `available_stock`, `recommendation_quantity` | ✅ ada | `rm-forecast.mapper.utils.ts` |
| `work_order_status` / `work_order_quantity` | ✅ ada | `ResponseForecastRmSchema` |
| Kolom UI `Stok`, `Net Stock`, `Stok + Open PO`, `Rekomendasi`, `Workorder` | ✅ ada | `planning-columns.tsx` |
| Index `purchase_orders (status, po_date)` | ✅ ada | `schema.prisma:860` |
| Index `purchase_order_items (rm_id, po_id)` | ✅ ada | `schema.prisma:898` |
| Index `purchase_receipt_items (po_item_id)` | ✅ ada | `schema.prisma:1031` |
| **Breakdown Open PO per bulan** | ❌ belum ada | — |
| **Drill-down daftar PO per sel-bulan** | ❌ belum ada | — |

**Konsekuensi:** tidak ada migration database pada desain ini. Seluruh data sudah tersedia dan seluruh
index yang dibutuhkan sudah terpasang. Perubahan bersifat read-layer + kontrak + UI.

---

## 3. Definisi kanonik "Open PO"

### 3.1 Predikat (satu definisi, dipakai ulang)

```
po.status IN ('ORDERED', 'PARTIALLY_RECEIVED')
open_qty  = GREATEST(ordered_qty − cancelled_qty − net_received_qty − net_missing_qty, 0)
  net_received_qty = Σ(RECEIPT.qty)         − Σ(REVERSAL.qty)
  net_missing_qty  = Σ(RECEIPT.missing_qty) − Σ(REVERSAL.missing_qty)
bucket    = (EXTRACT(YEAR FROM po.po_date), EXTRACT(MONTH FROM po.po_date))
```

### 3.2 Koreksi terhadap asumsi awal

User semula memilih *"ORDERED saja"*. Itu **salah untuk repo ini** dan dikoreksi di sesi desain:

```prisma
enum PurchaseOrderStatus { DRAFT  ORDERED  PARTIALLY_RECEIVED  RECEIVED  CANCELLED }
```

`PARTIALLY_RECEIVED` adalah status **terpisah** dari `ORDERED`. Jika breakdown bulanan memakai
`ORDERED` saja, PO yang sudah diterima sebagian hilang dari grid, padahal sisanya tetap ikut dalam
`open_po_quantity` yang ditampilkan pada sel `Stok + Open PO` di **baris yang sama** → dua angka Open PO
yang berbeda dalam satu baris.

Predikat pada §3.1 **identik** dengan `fetchOpenPoQuantityMap` (`rm-forecast.read.shared.ts:37-75`).

### 3.3 Invariant

```
Σ open_po_monthly[].quantity  ==  open_po_quantity     (untuk RM tanpa PO lebih tua dari 24 bulan)
Σ open_po_monthly[].quantity  <=  open_po_quantity     (selalu berlaku)
available_stock               ==  net_stock + open_po_quantity
```

Ketidaksamaan pada baris kedua muncul hanya karena cap 24 bulan (§3.4). `open_po_quantity` **tetap**
angka yang benar dan tetap yang dipakai untuk `available_stock` dan `recommendation_quantity` —
cap hanya membatasi *breakdown*, tidak pernah mengubah *total*.

### 3.4 Cap historis

- SQL: `AND po.po_date >= (anchor − 24 bulan)`
- Schema: `.max(36)` pada array (24 historis + hingga 12 horizon)
- Batas payload terburuk: `take=500 × 36 = 18.000` objek

Alasan: melindungi lebar tabel dan ukuran payload dari PO yang tidak pernah ditutup bertahun-tahun.

### 3.5 Basis periode

Bucket memakai **`po_date`** (tanggal PO diterbitkan), mengikuti referensi. Arti kolom: *"PO yang
DIBUAT pada bulan itu dan belum tuntas"*.

`expected_delivery_date` ditolak sebagai basis karena `nullable` di schema — baris tanpa ETA tidak
punya kolom tujuan yang terdefinisi.

---

## 4. Kontrak (`@erp/shared`) — fork point BE/FE

Sesuai root `CLAUDE.md` §"Execution Order — Contract-First Fork Point": setelah bagian ini di-commit,
track BE dan FE berjalan **paralel**. FE tidak menunggu apa pun dari `apps/api`.

Seluruh perubahan pada `packages/shared/src/forecast/rm/rm-forecast.schema.ts`.

### 4.1 Query — tambah `po_months`

```ts
export const QueryForecastRmSchema = z.object({
  // … field yang sudah ada tidak berubah …
  po_months: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
});
```

- **`po_months` adalah state UI, bukan parameter backend.** Field ini hidup di
  `QueryForecastRmSchema` karena schema yang sama dipakai sebagai `validateSearch` route FE
  (`apps/web/src/app/(application)/forecast/rm.tsx`), sehingga nilainya harus valid di URL. Backend
  **sengaja mengabaikannya**: window bulanan ditentukan cap 24 bulan historis di SQL (§3.4), bukan oleh
  nilai ini. Default `3` diterapkan di FE `normalizeForecastRmQuery`, dan `toParams` **tidak**
  meneruskannya ke wire — dikunci test di TASK 7
  (`expect(options.searchParams).not.toHaveProperty("po_months")`).
- Alternatif "teruskan ke service dan pakai untuk membatasi query" ditolak: parameter yang divalidasi
  tapi tidak dikonsumsi adalah kontrak bohong; dan membatasi SQL dengannya akan memecah invariant
  `Σ monthly <= open_po_quantity` secara tidak dapat diprediksi per-permintaan.
- Semantik: **inklusif bulan anchor**. `po_months=3`, anchor `Sep 2026` → kolom `Sep, Okt, Nov`.
  (Referensi memakai loop `i=0..po_months` yang menghasilkan `po_months+1` kolom; definisi di sini
  dibuat tegas dan berbeda dari referensi.)
- `zQueryNumber` dari `@erp/shared/lib/boundary` — **bukan** `z.coerce.number()` (R009/F007).

### 4.2 Response — tambah `open_po_monthly`

```ts
const forecastRmOpenPoMonthSchema = z.object({
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000).max(2100),
  quantity: z.number().nonnegative(),
});

export const ResponseForecastRmSchema = z.object({
  // … field yang sudah ada tidak berubah …
  open_po_monthly: z.array(forecastRmOpenPoMonthSchema).max(36),
});
```

Hanya bulan dengan `quantity > 0` yang dikirim (sparse). Bulan horizon tanpa Open PO **tidak** dikirim
sebagai nol — FE merender `0` untuk kolom horizon yang tidak punya entri (§6.2).

### 4.3 Schema drill-down (baru)

```ts
export const QueryForecastRmOpenPoSchema = z.object({
  month: zQueryNumber.pipe(z.number().int().min(1).max(12)),
  year:  zQueryNumber.pipe(z.number().int().min(2000).max(2100)),
  page:  zQueryNumber.pipe(z.number().int().positive()).optional(),
  take:  zQueryNumber.pipe(z.number().int().positive().max(100)).optional(),
});
export type QueryForecastRmOpenPoDTO = z.infer<typeof QueryForecastRmOpenPoSchema>;

export const ParamForecastRmOpenPoSchema = z.object({
  rm_slug: z.string().trim().min(1).max(150),
});
export type ParamForecastRmOpenPoDTO = z.infer<typeof ParamForecastRmOpenPoSchema>;

export const ResponseForecastRmOpenPoSchema = z.object({
  po_slug:        z.string(),
  po_number:      z.string().nullable(),
  po_status:      z.enum(["ORDERED", "PARTIALLY_RECEIVED"]),
  po_date:        zDate,
  expected_delivery_date: zDate.nullable(),
  supplier_name:  z.string(),
  ordered_qty:    z.number().nonnegative(),
  received_qty:   z.number().nonnegative(),
  open_qty:       z.number().nonnegative(),
  uom:            z.string().nullable(),
});
export type ResponseForecastRmOpenPoDTO = z.infer<typeof ResponseForecastRmOpenPoSchema>;
```

`expected_delivery_date` di-`COALESCE(poi.expected_delivery_date, po.expected_delivery_date)` —
schema punya **dua** kolom bernama sama (header PO dan per-baris item). Dialog menampilkan baris item,
jadi tanggal per baris menang bila ada; tanggal header adalah fallback.

**Tidak ada `Request*`** — endpoint read-only. Iron Law R005 melarang derivative export; consumer
memakai `.pick()`/`.omit()` bila perlu.

**Tidak ada field harga.** `unit_price`, `total_amount`, `currency`, `exchange_rate` **sengaja
diabaikan** — lihat §5.4.

---

## 5. Backend (`apps/api`)

### 5.1 Helper baru — `fetchOpenPoMonthlyMap`

Lokasi: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts`,
bersebelahan dengan `fetchOpenPoQuantityMap` yang sudah ada.

```ts
type OpenPoMonthlyRow = {
    rm_id: string;
    month: number;
    year: number;
    open_po_quantity: Prisma.Decimal;
};

const OPEN_PO_HISTORY_MONTHS = 24;

const fetchOpenPoMonthlyMap = async (
    db: ForecastRmReadDb,
    rmIds: string[],
    anchorYear: number,
    anchorMonth: number,
): Promise<Map<string, ResponseForecastRmDTO["open_po_monthly"]>> => { … };
```

**Predikat Open PO diekstrak ke fragment `Prisma.sql` module-private** yang dipakai bersama oleh
`fetchOpenPoQuantityMap` (di-refactor, perilaku tidak berubah), `fetchOpenPoMonthlyMap`, dan query
drill-down §5.4 — supaya definisi §3.1 hidup di satu tempat dan invariant §3.3 tidak bisa melenceng
karena salah satu salinan diedit sendirian:

```ts
const OPEN_PO_STATUS = Prisma.sql`po.status IN ('ORDERED', 'PARTIALLY_RECEIVED')`;
const RECEIPT_NET_TOTALS = Prisma.sql`…net_received_qty, …net_missing_qty`;
const OPEN_QTY_EXPR = Prisma.sql`GREATEST(si.ordered_qty - si.cancelled_qty - … , 0)`;
```

Fragment mengasumsikan alias tabel `po`, `pri`, `si`, `rt` — kontrak alias itu didokumentasikan di doc
comment tepat di atasnya; setiap query yang memakai fragment wajib memakai alias yang sama.

Bentuk query mengikuti `fetchOpenPoQuantityMap` persis, dengan tiga perbedaan:

1. `scoped_items` ikut menarik `po.po_date` dan menambah predikat batas bawah 24 bulan;
2. `GROUP BY si.rm_id, year, month` alih-alih `GROUP BY si.rm_id`;
3. CTE `monthly` + `WHERE monthly.open_po_quantity > 0` (bukan `HAVING` dengan ekspresi `GREATEST`
   diulang) agar bulan nol tidak terkirim tanpa menduplikasi ekspresi.

Aturan yang dipatuhi:

- Satu query batch untuk seluruh `rmIds` — **tidak ada N+1**, tidak ada loop-`await`.
- Array parameter lewat `Prisma.join(rmIds)`, tagged template `Prisma.sql` — bukan `$queryRawUnsafe`.
- Row type eksplisit `OpenPoMonthlyRow[]` — bukan `any[]` (R001).
- `Prisma.Decimal` → `Number()` di batas map, sama seperti helper yang ada.

### 5.2 Titik pemanggilan

Keduanya sudah memanggil `fetchOpenPoQuantityMap` di dalam `Promise.all`; helper baru **masuk ke
`Promise.all` yang sama** sehingga tidak menambah round-trip serial.

| Fungsi | Baris | Perubahan |
|---|---|---|
| `getForecastRm` (list) | `rm-forecast.read.shared.ts:288-323` | tambah elemen ke-9 pada `Promise.all` |
| `getForecastRmDetail` | `rm-forecast.read.shared.ts:399-431` | idem |

Alasan mengisi keduanya: bila hanya list yang mengisi, `open_po_monthly` pada response detail akan
selalu `[]` sementara schema-nya menjanjikan data — satu schema, dua perilaku, dan tidak ada cara bagi
consumer membedakannya.

### 5.3 `buildForecastRmResponse` — argumen ke-13

`rm-forecast.mapper.utils.ts:46-59` saat ini menerima 12 parameter posisional. Ditambah satu:

```ts
export function buildForecastRmResponse(
    rm, monthsWindow, rmForecasts, ssByPeriod, salesHistory, currentStock,
    leadTime, moq, recipeSafetyStockAvg, workOrder = null,
    fgForecastActive = false,
    openPoQuantity = 0,
    openPoMonthly: ResponseForecastRmDTO["open_po_monthly"] = [],   // ← 13
): ResponseForecastRmDTO
```

**Risiko yang diterima:** `openPoQuantity` (number) dan `openPoMonthly` (array) bersebelahan; keduanya
punya default sehingga argumen yang tertukar/terlewat tidak menghasilkan error tipe di semua kasus.
Mitigasi: dua call site saja (list + detail), dan test mapper mengunci invariant §3.3.

Alternatif (objek parameter) ditolak user karena menyentuh seluruh `rm-forecast.mapper.test.ts`.

### 5.4 Endpoint drill-down

```
GET /forecast/rm/:rm_slug/open-po?month=&year=&page=&take=
```

| Aspek | Keputusan |
|---|---|
| Guard | `requirePerm("forecast:rm:read")` |
| Field harga | **tidak dikirim** — `unit_price`, `total_amount`, `currency` diabaikan di `select` |
| Paginasi | `page`/`take` penuh, `take` max 100, default 25 |
| Urutan | `po_date ASC, po_number ASC NULLS LAST, po_item_id ASC` — `po_number` nullable, jadi butuh tie-breaker total agar paginasi tidak melewatkan/menduplikasi baris |
| Response | `PaginatedResponse<ResponseForecastRmOpenPoDTO, QueryForecastRmOpenPoDTO>` |
| Status | `200` (read) |
| `logActivity` | **tidak** — R002 hanya mewajibkan untuk POST/PUT/PATCH/DELETE |

Alasan menahan harga: `forecast:rm:read` adalah permission modul forecast. Mengirim harga pembelian
lewat endpoint ini memberi role forecast jalur baca harga **tanpa** permission `purchase:*` mana pun —
padahal RBAC purchase di repo ini justru dipecah per kategori (`fragrance`/`local`/`import`, lihat
`candidates.route.ts`). Sel grid tetap menampilkan kuantitas untuk semua pemegang `forecast:rm:read`.

**Penempatan route (kritis).** `rm-forecast.route.ts` mendaftarkan `GET /:rm_slug` di akhir file dengan
komentar `// Parameterized routes last`. Route baru **wajib** didaftarkan sebelum itu, jika tidak
`/:rm_slug/open-po` tidak akan pernah tercapai:

```ts
rmForecastRoute.get(
    "/:rm_slug/open-po",
    requirePerm("forecast:rm:read"),
    validate("param", ParamForecastRmOpenPoSchema, 400),
    validate("query", QueryForecastRmOpenPoSchema, 400),
    listOpenPoHandler,
);
// … baru kemudian GET "/:rm_slug"
```

`404` bila RM tidak ditemukan / `deleted_at` / `is_others` — konsisten dengan `getForecastRmDetail`.

### 5.5 Yang TIDAK dibangun

- Tidak ada file/direktori di bawah `purchase/po/open-*`.
- Tidak ada perubahan pada modul `purchase` (service, route, controller, schema).
- Tidak ada perubahan `apps/api/prisma/schema.prisma`, tidak ada migration, tidak ada seed.
- Tidak ada perubahan pada permission registry — `forecast:rm:read` sudah ada.
- Tidak ada mutation apa pun: tidak ada create/update Open PO dari layar forecast (referensi punya
  `POST/PATCH/DELETE /open-po`; itu **di luar scope** dan bertentangan dengan pemisahan modul).

---

## 6. Frontend (`apps/web`)

### 6.1 File terdampak

| File | Perubahan |
|---|---|
| `features/forecast/rm/rm.service.ts` | `toParams` tetap mengirim parameter API yang didukung; fungsi `listOpenPo` baru. `po_months` tetap state UI dan tidak dikirim ke backend |
| `features/forecast/rm/rm.queries.ts` | key + `queryOptions` `openPo`; `normalizeForecastRmQuery` + `po_months` |
| `features/forecast/rm/components/planning-columns.tsx` | kolom grid bulanan + `Total PO`; sel `Stok + Open PO` disederhanakan |
| `features/forecast/rm/components/open-po-dialog.tsx` | **baru** |
| `features/forecast/rm/components/index.tsx` | state dialog + wiring `po_months` |
| `test/forecast/rm/components/planning-columns.test.tsx` | fixture + assertion menyesuaikan |
| `test/forecast/rm/**` (6 berkas fixture) | `open_po_monthly: []` ditambahkan ke setiap literal bertipe `ResponseForecastRmDTO` |

`open_po_monthly` **required** (bukan `.optional()`) memecah `tsc` di setiap fixture FE yang sudah
mendeklarasikan `ResponseForecastRmDTO` lengkap: `columns.test.tsx`, `safety-ratio-dialog.test.tsx`,
`safety-ratio-state.test.ts`, `forecast-month-cell.test.tsx`, `work-order-dialog.test.tsx`,
`planning-columns.test.tsx` — plus
`index.test.tsx` yang objeknya untyped di `vi.mock` sehingga lolos `tsc` tapi membuat
`deriveOpenPoPeriods` menerima `undefined` saat runtime. Semua ditangani sebagai langkah pertama track
FE, sebelum perubahan perilaku apa pun. Verifikasi:
`grep -rln "ResponseForecastRmDTO" apps/web/src | xargs grep -Ln "open_po_monthly" | grep test`

`planning-columns.tsx` saat ini 177 baris; penambahan kolom grid diperkirakan menjaganya di bawah
batas F003 (400 baris). Bila terlampaui saat implementasi, generator kolom bulanan diekstrak ke
`open-po-columns.tsx` (`component-refactoring`).

### 6.2 Penurunan kolom (per-halaman)

`PaginatedResponse<T, Q>` di `packages/shared/src/types.ts` hanya punya `{ items, total, page, take, query }`
— **tidak ada slot `meta`**. Menambah `meta` berarti mengubah tipe generik yang dipakai seluruh modul;
itu di luar scope. Karena itu daftar periode **diturunkan di FE**, bukan dikirim backend:

```
kolomHorizon  = anchor … anchor + po_months − 1          (selalu tampil, walau semua nol)
kolomHistoris = union{ (year,month) dari open_po_monthly
                       seluruh baris halaman aktif
                       yang < anchor }                    (urut menaik)
kolom         = kolomHistoris ++ kolomHorizon
```

**Konsekuensi yang diterima user secara sadar:** himpunan kolom historis bergantung pada baris yang
kebetulan tampil, sehingga lebar tabel dapat berubah saat ganti halaman atau mengubah `search`.
Referensi lama menghitung kolom historis secara global (komentar SQL-nya eksplisit: *"Historical
columns are global across RM, not limited by search/pagination"*); perilaku itu **tidak** direplikasi.
Opsi endpoint periode global ditolak user demi menghindari endpoint tambahan.

Sel tanpa entri dirender `0`, bukan kosong.

### 6.3 Perubahan kolom yang sudah ada

Sel `current_stock_open_po` (`planning-columns.tsx:147-170`) saat ini menampilkan `available_stock` di
baris atas **dan `Open PO: <angka>` di baris bawah**. Angka itu adalah `open_po_quantity` — persis
definisi `Total PO`. Membiarkan keduanya berarti angka yang sama muncul dua kali dalam satu baris.

Keputusan: baris `Open PO:` **dicabut** dari sel tersebut (sel menyisakan `available_stock` saja), dan
`Total PO` menjadi kolom mandiri. `planning-columns.test.tsx` memiliki assertion pada `aria-label`
`Open PO ...` di sel lama; test tersebut ikut disesuaikan ke lokasi barunya. `aria-label` dipertahankan
pada kolom `Total PO` agar akses non-visual tidak turun.

Tata letak hasil:

```
┌──────┬───────────┬────────────────────┬───────┬──────────────┐
│ Stok │ Net Stock │ OPEN PO / BULAN    │ TOTAL │ Stok+Open PO │
│      │           │ Jul  Sep  Okt      │  PO   │              │
├──────┼───────────┼────────────────────┼───────┼──────────────┤
│ 500  │ 420       │ 100  250    0      │  350  │     770      │
└──────┴───────────┴────────────────────┴───────┴──────────────┘
```

### 6.4 Dialog drill-down

- Dibuka dari sel bulan yang `quantity > 0`; sel bernilai `0` tidak interaktif.
- Read-only. Tidak ada mutation → **tidak ada `useMutation`**, sehingga F002/F004 `N/A`.
- Paginasi `page`/`take` di dalam dialog (keputusan user), state lokal komponen.
- Kolom: no. PO, supplier, tgl PO, ETA, ordered, received, open, uom. **Tanpa harga.**
- Trigger memakai `<button>` dengan `aria-label` lengkap (`Open PO <rm_name> <bulan> <tahun>`), bukan
  `<div onClick>`.

### 6.5 Yang TIDAK dibangun di FE

Fitur referensi yang **sengaja tidak dibawa**: `need-override`, `bulk-horizon`, `hide`/`unhide`,
`moq-dialog`, `lead-time-dialog`, export Excel, `print-report`, konversi *special paper*, dan seluruh
mutation Open PO. Sebagian sudah ada padanannya di repo ini (MOQ/lead time berasal dari
`fetchPreferredSupplierMap`), sisanya di luar permintaan.

---

## 7. Testing

### 7.1 Backend

| Level | Berkas | Cakupan |
|---|---|---|
| Unit | `src/test/forecast/rm/rm-forecast.read.shared.test.ts` | `fetchOpenPoMonthlyMap`: bucket `po_date` benar; `PARTIALLY_RECEIVED` ikut; REVERSAL mengurangi; `missing_qty` mengurangi; cap 24 bulan; bulan nol tidak terkirim; **invariant `Σ monthly == open_po_quantity`** untuk fixture tanpa PO tua |
| Unit | `src/test/forecast/rm/rm-forecast.mapper.test.ts` | argumen ke-13 default `[]`; `open_po_monthly` diteruskan apa adanya; `available_stock` tetap dari `openPoQuantity`, bukan dari `Σ monthly` |
| Integrasi | `src/test/forecast/rm/rm-forecast.routes.test.ts` | `GET /forecast/rm` mengembalikan `open_po_monthly` valid terhadap schema; `GET /:rm_slug/open-po` → `200` + paginasi; `404` untuk RM tak dikenal; **`403` untuk user tanpa `forecast:rm:read` (fixture `is_system: false`)**; response **tidak memuat** `unit_price`/`total_amount`/`currency`; route `/:rm_slug/open-po` tidak tertelan `/:rm_slug` |

Test batching yang sudah ada (`rm-forecast.read.shared.test.ts:311`) mengunci `expect(rawCalls).toBe(1)`.
Helper baru menambah satu `$queryRaw` ke `Promise.all` yang sama, jadi assertion itu **wajib** naik ke
`2` (1 agregat total + 1 agregat per bulan, keduanya tetap batch per halaman). Angka ini tidak boleh
naik lagi di task berikutnya — kenaikan tanpa alasan batching yang jelas adalah sinyal N+1, dan yang
diperbaiki query-nya, bukan assertion-nya.

Fixture `403` wajib `is_system: false` — bypass `is_system` sudah shipped (lihat memori RBAC hardening
2026-07-18); fixture `is_system: true` akan lolos guard dan membuat test hijau palsu.

### 7.2 Shared

`packages/shared/src/forecast/rm/rm-forecast.schema.test.ts`: `open_po_monthly` menolak `quantity`
negatif, `month` di luar 1–12, dan array > 36; `po_months` menolak `0`, `13`, dan string non-numerik.

### 7.3 Frontend

`test/forecast/rm/components/planning-columns.test.tsx`: kolom horizon tetap muncul walau semua nol;
kolom historis hanya untuk bulan yang ada di data halaman; `Total PO` menampilkan `open_po_quantity`
(bukan `Σ` kolom tampil); sel `Stok + Open PO` **tidak lagi** memuat teks `Open PO:`.

`test/forecast/rm/components/open-po-dialog.test.tsx` (baru): render daftar; sel `0` tidak membuka
dialog; tidak ada teks harga.

### 7.4 Yang tidak diuji ulang

`fetchOpenPoQuantityMap` sudah punya cakupan di `rm-forecast.read.shared.test.ts:309-347`; tidak ditulis
ulang.

---

## 8. SOP Compliance — Backend (`docs/conventions/sop-design-rules.md`)

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | Semua schema baru (`QueryForecastRmOpenPo`, `ParamForecastRmOpenPo`, `ResponseForecastRmOpenPo`) dan perubahan (`po_months`, `open_po_monthly`) ditulis di `packages/shared/src/forecast/rm/rm-forecast.schema.ts`. `apps/api/.../rm/rm-forecast.schema.ts` tetap murni re-export; tidak ada `z.object` baru di `apps/api` |
| Schema 4-pair + Iron Law (R005) | yes | Drill-down mengekspor `Query`/`Param`/`Response` (+DTO). `Request*` tidak ada karena read-only. Tidak ada `RequestCreate*`/`RequestUpdate*`/derivative; consumer memakai `.pick()`/`.omit()` |
| Mutation handler logActivity (R002) | N/A | Tidak ada handler POST/PUT/PATCH/DELETE baru. Seluruh permukaan read-only |
| ≥2 mutations → `$transaction` (R003) | N/A | Nol mutasi database |
| Single mutation try/catch (R007) | N/A | Nol mutasi database |
| ApiResponse not `c.json` (R004) | yes | `listOpenPoHandler` mengembalikan `sendSuccess(c, result, 200)`, mengikuti `listHandler` yang ada |
| Route default export (R006) | yes | `rm-forecast.route.ts` sudah `export default rmForecastRoute`; hanya ditambahi satu registrasi, tidak ada file route baru |
| DB-isolation — only service touches prisma (D1) | yes | Akses Prisma hanya di `internal/rm-forecast.read.shared.ts` (dipanggil dari `rm-forecast.service.ts`). Controller/route tidak menyentuh `config/prisma` |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | route → controller → service → schema dipertahankan. File memakai suffix yang sudah berlaku di modul (`.read.shared.ts`, `.mapper.utils.ts`); tidak ada repository layer. Tidak ada import lintas-feature: modul forecast query tabel purchase **langsung via SQL**, tidak meng-import `purchase/*.service.ts` (S1 terjaga, dan konsisten dengan `fetchOpenPoQuantityMap` yang sudah melakukan hal sama) |
| Index design (backend-database) | yes | **Tidak ada kolom/tabel baru → tidak ada migration.** Predikat memakai index terpasang: `purchase_orders @@index([status, po_date])`, `purchase_order_items @@index([rm_id, po_id])`, `purchase_receipt_items @@index([po_item_id])`. `EXTRACT` hanya diterapkan pada `SELECT`/`GROUP BY`, **tidak** pada `WHERE`; batas 24 bulan ditulis sebagai perbandingan rentang `po.po_date >= <date>` agar index tetap terpakai |
| Raw SQL safety (backend-service §B) | yes | `Prisma.sql` tagged template; `Prisma.join(rmIds)` untuk array; row type eksplisit `OpenPoMonthlyRow[]`; tanpa `$queryRawUnsafe`; tanpa interpolasi identifier (tidak ada sorting dinamis pada helper ini) |
| HTTP status codes (backend-controller-routes) | yes | `200` read; `404` RM tidak ditemukan/ineligible (`NotFoundError`, pola `getForecastRmDetail`); `400` validasi (`validate(..., 400)`); `403` dari `requirePerm`. Tidak ada `throw 500` manual |
| Type safety — no any, Record<string, any>, bare Function (R001) | yes | Row type raw query eksplisit; `Prisma.Decimal` → `Number()` di batas map; return type helper adalah `Map<string, ResponseForecastRmDTO["open_po_monthly"]>`, bukan `unknown`. Tanpa `any`/`as any`/`as unknown as` |
| No `z.coerce.*` — strict contract + shared boundary helpers (R009/F007) | yes | `po_months` dan query drill-down memakai `zQueryNumber.pipe(...)`; `po_date`/`expected_delivery_date` memakai `zDate`; Query/Param DTO via `z.infer`. Nol `z.coerce.*` — ini termasuk penyimpangan eksplisit dari referensi yang memakai `z.coerce` di seluruh schema |
| Testing — unit + integration (backend-testing) | yes | §7.1: unit untuk helper + mapper, integrasi `app.request` untuk kedua route termasuk fixture `403` `is_system:false` dan assertion tidak-ada-harga |
| Import pipeline (backend-import-pipeline) | N/A | Tidak ada import/BullMQ/worker pada desain ini |
| Export CSV (backend-export-csv) | N/A | Tidak ada export. Referensi punya export Excel; sengaja tidak dibawa (§6.5) |

---

## 9. SOP Compliance — Frontend (`docs/conventions/frontend-sop-design-rules.md`)

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | yes | Kolom memakai `ColumnDef<ResponseForecastRmDTO>`; baris dialog memakai `ResponseForecastRmOpenPoDTO`. Tidak ada `any`, `as any`, `Record<string, any>`, maupun bare `Function` |
| Return type `unknown` — use specific DTO (F006) | yes | `listOpenPo` mengembalikan `Promise<PaginatedResponse<ResponseForecastRmOpenPoDTO, QueryForecastRmOpenPoDTO>>`; helper penurun kolom mengembalikan `{ month: number; year: number }[]` |
| Mutation-hook naming (F002) | N/A | Fitur read-only; tidak ada `useMutation`, sehingga tidak ada hook `useForm*`/`useAction*` |
| Component ≤400 lines (F003, advisory) | yes | `planning-columns.tsx` kini 177 baris; diperkirakan tetap < 400. Bila terlampaui saat implementasi, generator kolom bulanan diekstrak ke `open-po-columns.tsx` (`component-refactoring`). Status rule ini advisory — dicatat, tidak diperlakukan sebagai hard failure |
| useMutation explicit generic (F004) | N/A | Tidak ada `useMutation` |
| No schema mirror — import from `@erp/shared` (F005, BLOCKING) | yes | FE meng-import `ResponseForecastRmSchema`, `ResponseForecastRmOpenPoSchema`, `QueryForecastRmOpenPoSchema` langsung dari `@erp/shared/forecast/rm/rm-forecast.schema`. Tidak ada `z.object` lokal, tidak ada `.form.schema.ts` (tidak ada form), tidak ada file yang sekadar re-export |
| No `z.coerce.*` (F007, BLOCKING) | yes | Nol schema lokal → nol `z.coerce`. Nilai `po_months` dari kontrol UI dikonversi ke `number` di batas kontrol sebelum masuk query params |
| No cross-feature `.service.ts` import (FS1) | yes | Dialog dilayani `features/forecast/rm/rm.service.ts` sendiri. **Tidak** meng-import `features/purchase/**/*.service.ts` — inilah salah satu alasan endpoint drill-down hidup di bawah `/forecast/rm` |
| Layer direction (FL1-FL3) | yes | `rm.service.ts` → `rm.queries.ts` → komponen. `open-po-dialog.tsx` memakai `forecastRmQueries.openPo`, tidak memanggil service langsung dan tidak di-import balik oleh layer bawah |
| Leaf-prefix naming (FN1) | yes | Berkas baru `open-po-dialog.tsx` di `features/forecast/rm/components/` — tanpa nama dotted-compound yang mengulang folder leluhur (bukan `rm.open-po.dialog.tsx`) |

---

## 10. Urutan eksekusi (untuk plan, bukan untuk sesi ini)

```
Kontrak @erp/shared (§4) committed   ← SATU-SATUNYA fork point
        │
   ┌────┴──────────────────────────────┐
   ▼                                    ▼
BE track (§5)                        FE track (§6) — mulai bersamaan
  helper → mapper → call site           service → queries → kolom → dialog
  → controller/route → test             → test
```

Tidak ada task DB/migration sama sekali (§2), sehingga tidak ada gate yang bisa keliru dianggap
mendahului FE. FE hanya meng-import dari `@erp/shared`, tidak pernah dari `apps/api`.

---

## 11. Keputusan yang tercatat dan alternatif yang ditolak

| # | Keputusan | Alternatif ditolak | Alasan |
|---|---|---|---|
| 1 | Perluas Forecast RM, bukan modul/halaman baru | halaman `/forecast/rm-planning` terpisah | Menghindari dua sumber `recommendation_quantity` yang bisa drift |
| 2 | Arch test PO Open tidak disentuh | menghidupkan `open-lines`/`open-by-rm` | Membatalkan keputusan arsitektur `16d6fad` yang baru berumur 2 hari, tanpa alasan baru |
| 3 | Bucket `po_date` | `expected_delivery_date` | `expected_delivery_date` nullable → baris tanpa ETA tak punya kolom |
| 4 | `ORDERED` + `PARTIALLY_RECEIVED` | `ORDERED` saja (pilihan awal user) | **Dikoreksi di sesi desain**: `PARTIALLY_RECEIVED` status terpisah; `ORDERED` saja memecah invariant §3.3 |
| 5 | Kolom historis per-halaman | daftar periode global via endpoint | User menolak endpoint tambahan; konsekuensi lebar tabel goyang diterima sadar |
| 6 | `Total PO` kolom mandiri, baris `Open PO:` dicabut | biarkan keduanya | Angka identik dua kali dalam satu baris |
| 7 | Argumen ke-13 posisional | objek parameter | User memilih diff minimal; refactor menyentuh seluruh test mapper |
| 8 | Cap historis 24 bulan | tanpa cap | Batas atas payload & lebar tabel; total tetap benar |
| 9 | Dialog tanpa field harga | sertakan harga | `forecast:rm:read` bukan permission purchase; RBAC purchase justru per kategori |
| 10 | Dialog paginasi penuh | cap 200 baris tanpa paginasi | Pilihan user; konsisten dengan endpoint list lain |
| 11 | `po_months` field baru **UI-only**, default 3, inklusif anchor | pakai `horizon` yang ada; atau teruskan `po_months` ke service | Pilihan user, mengikuti referensi; semantik inklusif ditegaskan (berbeda dari loop referensi). Meneruskannya ke backend ditolak — nilainya tidak dipakai query mana pun, dan window SQL sudah ditentukan cap 24 bulan (§4.1) |
| 12 | *Special paper* tidak dibawa | port konversi `KA-0.6MM`/`KA-0.4MM` | Barcode hardcoded, tanpa padanan konsep di repo ini |

---

## 12. Risiko terbuka

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Lebar tabel berubah saat paging/search | UX terasa tidak stabil | Diterima sadar (§6.2). Kolom horizon selalu tampil sehingga kerangka minimum konstan |
| `Σ monthly < Total PO` untuk RM dengan PO > 24 bulan | User bertanya kenapa tidak balance | `Total PO` diberi tooltip yang menyatakan breakdown dibatasi 24 bulan |
| Argumen ke-13 tertukar dengan ke-12 | Data salah tanpa error tipe di semua kasus | Hanya 2 call site; invariant dikunci test mapper (§7.1) |
| `GET /:rm_slug/open-po` tertelan `GET /:rm_slug` | 404/400 yang membingungkan | Urutan registrasi ditegaskan §5.4 + test integrasi khusus (§7.1) |
| `open_po_monthly` required memecah `tsc` di 6 fixture FE lama | Track FE merah sejak commit pertama | Ditangani sebagai langkah pertama track FE, sebelum perubahan perilaku (§6.1), dengan verifikasi grep + `typecheck` |
| Payload list membesar (`take=500`) | Waktu muat naik | Cap `.max(36)`, sparse (bulan nol tidak dikirim), `WHERE monthly.open_po_quantity > 0` di SQL |

---

## 13. Status penyelesaian spec

- [x] Fitur, flow, definisi data, dan basis periode disepakati
- [x] Batasan arsitektur (`16d6fad`, arch test) diidentifikasi dan dihormati
- [x] Kontrak `@erp/shared` didefinisikan lengkap
- [x] SOP Compliance backend — seluruh baris terisi
- [x] SOP Compliance frontend — seluruh baris terisi
- [x] Strategi test didefinisikan
- [x] Review user
- [x] Implementation plan (`writing-plans`) — `docs/superpowers/plans/2026-09-09-forecast-rm-open-po-monthly.md`
- [x] Code review perancangan (`backend-code-review`) — temuan diperbaiki di plan + spec ini
- [x] Code review perancangan (`frontend-code-review`) — temuan diperbaiki di plan + spec ini
- [x] Eksekusi selesai; gate monorepo lulus. Targeted backend integration test menunggu PostgreSQL dan Redis lokal.
