# Desain Forecast Others (RM)

**Status:** design — belum diimplementasikan

**Tanggal:** 2026-09-10

**Branch:** `feature/fixed-forecast-logic-flow`

**Ruang lingkup:** forecast manual untuk Raw Material dengan `is_others = true` — halaman FE baru
di bawah sub-area Forecast, backend memperluas modul `forecast/rm` yang sudah ada.

---

## 1. Konteks dan sumber kebenaran

### 1.1 Permintaan

RM yang ditandai `is_others = true` (display, box, kertas, botol kosong, paper bag, kartu garansi,
canvas bag — barang pendukung non-parfum) tidak cocok diforecast oleh engine statistik. Planner
perlu mengisi angkanya sendiri, di halaman terpisah agar tidak tercampur dengan Forecast RM reguler.

### 1.2 Referensi bisnis (BUKAN blueprint kode)

- `/Users/mandalika/Documents/Mandalika/erp-v0.1.1/docs/forecast/OTHERS.md`
- `/Users/mandalika/Documents/Mandalika/erp-v0.1.1/docs/forecast/README.md`

Dipakai **hanya** sebagai spesifikasi bisnis: apa arti "Others", kenapa engine otomatis tidak boleh
menyentuhnya, bagaimana propagasi 12 bulan bekerja. Kodenya **tidak dapat di-port** karena sistem
lama secara arsitektur berbeda:

| Aspek di sistem lama | Kondisi di repo ini |
|---|---|
| Deteksi Others via substring slug `product_types.slug` (Known Issue I-2, "Tinggi") | `RawMaterial.is_others` sudah kolom boolean nyata + terindeks. Masalah ini **tidak ada di sini** |
| Engine FG atom-based (aroma group, anchor size, `distribution_percentage`) | Engine RM di sini statistik per-RM (`ForecastModel`, seleksi model via MAE/MAPE) — konsep atom tidak ada |
| Safety stock `avg_actual × safety_percentage`, default `0.25` | RM di sini: `safetyStockQty = zValue × mae × leadTimeFactor` dari model yang ter-fit. Tidak ada field `safety_percentage` di RM |
| Kolom `net_forecast` = gross (penamaan legacy) | `RMForecast.base_forecast` / `final_forecast` — penamaan sudah benar, tidak dibawa |
| `ratio` per-bulan khusus Others | `RMForecast.additional_ratio` sudah ada dan sudah dipakai jalur manual reguler |
| Alokasi stok FG greedy kronologis (§4.5) | **Tidak dibawa.** Repo ini menghitung `need_produce = max(0, final − stok)` per baris actionable, bukan alokasi berantai. Mengubahnya berarti mengubah RM reguler juga — di luar ruang lingkup |
| `forecast_percentage_id ?? 1` (Known Issue I-5, FK rapuh) | Tidak ada padanan. Tidak dibawa |
| `$executeRawUnsafe` terinterpolasi (I-6) | Dilarang di repo ini (backend-service §B) |

### 1.3 Gates yang berlaku

- `docs/conventions/sop-design-rules.md` (backend) — §11.1
- `docs/conventions/frontend-sop-design-rules.md` (frontend) — §11.2
- `docs/conventions/architecture-tests.md`, `check-conventions.md`
- `docs/conventions/frontend-architecture-tests.md`, `frontend-check-conventions.md`
- `.claude/skills/rbac-permissions` — §7

---

## 2. Apa yang SUDAH ada (tidak dibangun ulang)

Temuan verifikasi kode, semua **[Pasti]**:

| Kebutuhan | Status | Lokasi |
|---|---|---|
| Kolom penanda Others | ✅ ada | `schema.prisma:672` `is_others Boolean @default(false)` |
| Index untuk filter Others | ✅ ada | `schema.prisma:697` `@@index([is_others, deleted_at])` |
| Auto-run batch melewati Others | ✅ ada | `rm-forecast.run.shared.ts:231` `findEligibleRmsForRun` → `{ deleted_at: null, is_others: false }` |
| Targeted run ke Others ditolak | ✅ ada | `rm-forecast.run.shared.ts` `processRmRunChunk` — re-lock RM, filter `!rm.is_others`, `throw NotFoundError` bila `isTargetedRun` |
| Rasio safety manual per bulan | ✅ ada | `RMSafetyStock.additional_ratio` + `updateSafetyRatioRm` + `PATCH /forecast/rm/safety-ratio` |
| Rumus final forecast & need produce | ✅ ada | `forecast.formula.utils.ts` `resolveFinalForecast`, `calculateNeedProduce`, `effectiveRatio` |
| Guard periode FINALIZED | ✅ ada | `rm-forecast.mutation.shared.ts:78,175` → `ConflictError` |
| Endpoint + `requirePerm` + `logActivity` | ✅ ada | `rm-forecast.route.ts`, `rm-forecast.controller.ts` |
| Permission key RM forecast | ✅ ada | `permissions.ts:73-78` `forecast:rm:{read,run,adjust,finalize}` |
| **Others muncul di GET list** | ❌ | `buildRMSearchWhere` hardcode `is_others: false` |
| **Mutasi untuk RM tanpa baris forecast** | ❌ | `lockRmForecast` → `NotFoundError` bila baris belum ada |
| **Propagasi base ke bulan berikutnya** | ❌ | jalur manual sekarang hanya menyentuh 1 bulan |
| **Halaman Forecast Others** | ❌ | — |

**Konsekuensi: tidak ada migrasi database pada desain ini.** Seluruh kolom dan index yang
dibutuhkan sudah terpasang.

---

## 3. Keputusan desain (sudah dikonfirmasi user)

| # | Keputusan | Alasan / catatan |
|---|---|---|
| K1 | Others RM **tidak pernah** diforecast otomatis | Sudah terimplementasi (§2). Nol baris kode baru |
| K2 | `base_forecast` awal = **0**, tanpa fallback rata-rata issuance | Deviasi sadar dari OTHERS.md §4.1. Planner mengisi eksplisit; angka yang tidak diisi tidak boleh terlihat "sudah ada isinya" |
| K3 | Edit `base_forecast` **dipropagasi maju**, melewati baris `ADJUSTED`/`FINALIZED` | Sejalan OTHERS.md §4.4 |
| K4 | Safety ratio manual pakai `RMSafetyStock.additional_ratio` yang sudah ada, **tanpa kolom baru** | Komponen sistem (`safety_stock_ratio` dari `zValue × mae`) otomatis 0 karena Others tidak punya model ter-fit |
| K5 | Safety ratio **tidak** ikut propagasi — hanya berlaku di bulan yang diedit | OTHERS.md §4.4 hanya mempropagasi base |
| K6 | `is_actionable = true` untuk baris yang **langsung diedit planner**; baris hasil propagasi `false` | Deviasi sadar dari RM reguler (`i === 0` saja). Satu Others RM bisa punya beberapa bulan actionable. Rasional bisnis: tiap bulan yang di-commit planner = kebutuhan beli riil |
| K7 | Backend **tidak** bikin modul baru — perluas `forecast/rm` | Others memakai tabel, DTO, dan endpoint yang identik. Modul paralel = duplikasi controller/route/schema tanpa perbedaan data (§10.1) |
| K8 | Frontend **modul & halaman baru** `/forecast/others` | "Tidak tercampur" adalah kebutuhan UX. UX Others berbeda jauh: tanpa Run, tanpa kolom model/trend, semua sel selalu editable |
| K9 | Permission **reuse** `forecast:rm:*`, tanpa key baru | Data dan planner-nya sama. Trade-off diterima: pemegang `forecast:rm:read` otomatis melihat Others (§7.2) |
| K10 | Finalize & reset periode **tetap mengenai** Others, tanpa filter | Perilaku existing, tidak diubah. Others bagian dari periode forecast RM yang sama (§6.4) |

### 3.1 Pendekatan yang dipertimbangkan dan ditolak

| Pendekatan | Verdict |
|---|---|
| **A — Pre-seed 12 baris saat edit pertama** | Ditolak. Butuh konsep "anchor" baru untuk menentukan 12 bulan dihitung dari mana; Others tidak punya `start_month` dari run. Menambah state tanpa manfaat |
| **B — Upsert lazy per-edit + propagasi maju on-the-fly** | **Dipilih.** Nol tabel/konsep baru, reuse penuh `resolveFinalForecast` / `calculateNeedProduce`. Sampai 12 upsert per edit, tapi Others jumlahnya kecil per definisi |
| **C — Tabel draft terpisah lalu sinkron** | Ditolak. Tabel baru, kompleksitas naik, tidak ada kebutuhan yang memaksa |
| **D — Filter/tab `is_others` di halaman `/forecast/rm`** | Ditolak user. Alasan: tidak boleh tercampur |
| **E — Modul backend `forecast/rm-others/` paralel** | Ditolak (§10.1). Duplikasi tanpa perbedaan data |

---

## 4. Kontrak (`@erp/shared`)

Satu-satunya perubahan kontrak: menambah field filter di query schema RM forecast.

**File:** `packages/shared/src/forecast/rm/rm-forecast.schema.ts`

```ts
export const QueryForecastRmSchema = z.object({
  // … field existing tidak berubah …
  is_others: zQueryBool.optional(),
});
```

- `zQueryBool` dari `@erp/shared/lib/boundary` — **wajib**, bukan `z.coerce.boolean()` (R009/F007).
- `QueryForecastRmDTO` tetap `z.infer` (output tervalidasi) — tidak berubah.
- **Tidak ada** schema Response baru. Others memakai `ResponseForecastRmSchema` yang sama persis;
  field yang tidak relevan (`mape`, `model_used`, `system_ratio`) bernilai `null`/`0` secara alami.
- **Tidak ada** derived export baru (Iron Law R005). Route memakai `.pick()` seperti sekarang.

**Semantik `is_others`:**

| Nilai | Perilaku `getForecastRm` |
|---|---|
| `undefined` (tidak dikirim) | `is_others: false` — persis perilaku hari ini, backward compatible |
| `false` | `is_others: false` — eksplisit, sama dengan di atas |
| `true` | `is_others: true` — hanya Others |

Default `undefined → false` dipilih agar konsumen lama (`/forecast/rm`, export CSV, semua test yang
ada) tidak berubah perilaku sama sekali.

---

## 5. Backend — perubahan

Empat file disentuh, semuanya sudah ada. Nol file baru, nol migrasi, nol route baru, nol
permission baru.

### 5.1 Read layer — `internal/rm-forecast.read.shared.ts`

`buildRMSearchWhere` (baris 170) — ganti hardcode jadi parametrized:

```ts
export const buildRMSearchWhere = (
    query: QueryForecastRmDTO,
): Prisma.RawMaterialWhereInput => ({
    deleted_at: null,
    is_others: query.is_others ?? false,
    ...(query.search && { /* tidak berubah */ }),
});
```

Semua konsumen `buildRMSearchWhere` (tiga cabang di `getForecastRm`: `sortBy=need_produce`,
`status`, dan default) ikut terpengaruh otomatis — tidak ada perubahan lain di fungsi itu.

**Index:** query memfilter `raw_materials` pada `(is_others, deleted_at)` — index
`@@index([is_others, deleted_at])` (`schema.prisma:697`) sudah menutupinya persis. Tidak ada
kolom baru, tidak ada index baru.

`getForecastRmDetail` (baris 462) juga hardcode `is_others: false`. **Tidak diubah** — halaman
Others tidak memakai endpoint detail (`GET /forecast/rm/:rm_slug`), yang lagi pula mensyaratkan
`anchorForecast` sudah ada. Dicatat sebagai batasan sadar (§9.2).

### 5.2 Mutation layer — `internal/rm-forecast.mutation.shared.ts`

Inti pekerjaan. Dua fungsi diperluas dengan cabang `is_others`.

**Prasyarat bersama:** lookup RM sekarang perlu ikut mengambil `is_others`:

```ts
const rm = await db.rawMaterial.findFirst({
    where: { slug: body.rm_slug, deleted_at: null },
    select: { id: true, is_others: true },
});
```

#### `updateManualRmForecast` — cabang Others

Alur (dijalankan **di dalam** `db.$transaction` yang sudah ada, R003 terpenuhi):

```
1. lock baris (rm, month, year)  → lockRmForecast
2. baris tidak ada?
   ├─ rm.is_others === false → NotFoundError  (perilaku sekarang, tidak berubah)
   └─ rm.is_others === true  → tidak error; nilai acuan diambil dari nol:
                               base 0, additional_ratio 0, is_actionable true
3. baris ada & FINALIZED → ConflictError  (tidak berubah)
4. resolvedBase = body.final_forecast ?? base baris existing ?? 0     (§5.2.1b)
   resolvedRatio = body.additional_ratio ?? additional_ratio baris existing ?? 0
   resolvedFinal = resolveFinalForecast(true, resolvedBase, ssRatio,
                                        addSsRatio, resolvedRatio)
   needProduce   = calculateNeedProduce(true, resolvedFinal, stok bulan itu)
5. upsert baris target:
   base_forecast = resolvedBase   ← Others menulis base; RM reguler TIDAK (§5.2.1b)
   is_actionable = true           (K6)
   status        = 'ADJUSTED'
   trend         = getTrend(resolvedFinal, resolvedBase)
6. bila rm.is_others && final_forecast dikirim → PROPAGASI (§5.3)
7. sinkron rMSafetyStock.need_produce (perilaku sekarang, tidak berubah)
```

Untuk RM **reguler** alurnya identik dengan hari ini — cabang baru hanya aktif saat
`rm.is_others === true`. Ini menjaga R007 (single-mutation try/catch P2002 → `ConflictError`) yang
sudah terpasang di kedua fungsi.

**Field wajib saat create** (`RMForecast` tidak punya default untuk semuanya):

| Field | Nilai untuk Others |
|---|---|
| `base_forecast` | input planner (`final_forecast` dari body) atau 0 |
| `final_forecast` | `resolveFinalForecast(...)` |
| `trend` | `getTrend(final, base)` untuk baris target; `STABLE` untuk baris propagasi |
| `model_used` | default schema `LINEAR_REGRESSION` — **tidak bermakna** untuk Others; UI tidak merender kolom ini (§9.1) |
| `status` | `ADJUSTED` (target) / `DRAFT` (propagasi) |
| `system_ratio` | `0` — tidak ada `lastActual` untuk dibandingkan |
| `absolute_error`, `mape` | `null` — tidak ada model ter-fit |
| `is_actionable` | `true` (target) / `false` (propagasi) — K6 |
| `forecast_for` | `monthDate(year, month)` |
| `generated_in` | `monthDate(tahun/bulan target)` — Others tidak punya run period |
| `need_produce` | `calculateNeedProduce(is_actionable, final, stok)` |

#### `updateSafetyRatioRm` — cabang Others

Perubahan lebih kecil: hanya "create jika belum ada", **tanpa** propagasi (K5).

```
1. lock baris → tidak ada & is_others → buat baris rm_forecasts dengan base 0,
   is_actionable = true, status ADJUSTED
2. upsert rm_safety_stocks.additional_ratio  (sudah ada, tidak berubah)
3. update final_forecast + need_produce      (sudah ada, tidak berubah)
```

`rMSafetyStock.upsert` yang ada sudah menangani kasus tanpa model
(`mean_absolute_error: 0, safety_stock_quantity: 0, safety_stock_ratio: 0`) — tidak perlu diubah.

### 5.2.1 Constraint XOR pada `/manual-update` dan makna field `final_forecast`

Dua hal di kontrak existing yang **membatasi bentuk UI** dan harus dipatuhi:

**(a) XOR wajib.** Route `PATCH /forecast/rm/manual-update` memvalidasi
(`rm-forecast.route.ts:44-47`):

```ts
.refine((body) => (body.final_forecast === undefined) !== (body.additional_ratio === undefined),
        { message: "Isi tepat satu dari final_forecast atau additional_ratio" })
```

Artinya **tidak bisa** mengirim base dan growth ratio dalam satu request. Dialog Others karena itu
**tidak** meniru dialog sistem lama (yang menampilkan "Forecast Base" + "Growth %" sekaligus).
Sebagai gantinya, dua interaksi terpisah — keduanya sudah didukung kontrak hari ini:

| Interaksi | Body | Efek |
|---|---|---|
| Isi base forecast | `{ rm_slug, month, year, final_forecast }` | Tulis baris target **+ propagasi** (§5.3) |
| Isi growth per bulan | `{ rm_slug, month, year, additional_ratio }` | Hanya bulan itu, **tanpa** propagasi |
| Isi safety ratio | endpoint lain: `PATCH /safety-ratio` `{ …, add_ss_ratio }` | Hanya bulan itu (K5) |

Pemisahan ini justru sejalan dengan K3/K5: hanya base yang dipropagasi, ratio tidak. UI memakai
pola yang sudah ada — dialog untuk base, popover untuk ratio (`add-ratio-popover.tsx`).

Alternatif "longgarkan XOR untuk Others" **ditolak**: `refine` berada di level route dan tidak tahu
apakah RM target `is_others`; melonggarkannya berarti melonggarkan untuk RM reguler juga.

**(b) `final_forecast` di body bermakna berbeda untuk Others.** Untuk RM reguler, field ini adalah
override langsung `final_forecast` — `updateManualRmForecast` menulis `final_forecast` dan
**tidak** menyentuh `base_forecast` (`mutation.shared.ts:112-120`). Untuk Others, angka yang
diketik planner adalah **base**. Jadi cabang Others menulis keduanya:

```
base_forecast  = body.final_forecast                       ← angka planner
final_forecast = resolveFinalForecast(is_actionable, base,
                     ssRatio, addSsRatio, additional_ratio baris itu)
```

Nama field di kontrak **tidak diubah** — mengganti nama atau menambah field `base_forecast` berarti
menyentuh `RequestForecastRmSchema` dan seluruh konsumen RM reguler untuk perbedaan yang murni
penamaan. Perbedaan makna ini dicatat di sini dan wajib dikomentari inline di cabang Others saat
implementasi.

### 5.3 Propagasi maju (K3)

Aktif **hanya** saat `rm.is_others === true` **dan** `final_forecast` dikirim di body.

```
horizon = 12 bulan, mulai dari bulan target (k = 0..11)

untuk k = 1..11:                       # k=0 adalah baris target, sudah ditulis di §5.2
    periode  = shiftMonth(year, month, k)
    existing = baris (rm, periode)

    tulis HANYA jika: existing tidak ada  ATAU  existing.status === 'DRAFT'
    → ADJUSTED dan FINALIZED dilewati (K3)

    base_forecast = resolvedBase        # sama untuk semua bulan
    additional_ratio = 0                # ratio hanya berlaku di bulan target (K5)
    final_forecast = base × (1 + 0/100) = base
    trend         = 'STABLE'
    status        = 'DRAFT'
    is_actionable = false               # K6
    need_produce  = 0                   # konsekuensi is_actionable = false
```

Catatan: sistem lama menulis `trend: 'STABLE'` hardcoded untuk **semua** 12 bulan termasuk bulan
target (Known Issue I-9, "kolom trend tidak informatif"). Desain ini **memperbaiki** itu — bulan
target memakai `getTrend(final, base)` yang sesungguhnya; hanya bulan propagasi yang `STABLE`,
dan itu benar secara semantik karena `final === base` di sana.

**Implementasi:** satu `$queryRaw` `INSERT … ON CONFLICT (rm_id, month, year) DO UPDATE …
WHERE "rm_forecasts".status = 'DRAFT'`, meniru pola `jsonb_to_recordset` yang sudah dipakai
`processRmRunChunk` (`rm-forecast.run.shared.ts:455`). Parametrized (`Prisma.sql` / tagged
template), tipe baris eksplisit, di dalam `$transaction` — memenuhi backend-service §B.

Alternatif loop 11× `upsert` juga memenuhi SOP dan lebih sederhana dibaca; pilih salah satu saat
implementasi, keduanya diterima. Loop tidak melanggar larangan N+1 karena batasnya konstan (11)
dan bukan fungsi dari jumlah baris data.

### 5.4 Service / controller / route

**Nol perubahan.** `get`, `updateManual`, `upsertSafetyRatio` sudah meneruskan query/body apa
adanya. `logActivity` sudah terpasang di `manualUpdateHandler` dan `safetyRatioHandler` (R002).
`requirePerm` sudah terpasang di semua route (§7).

---

## 6. Perilaku sistem yang bersinggungan

### 6.1 Run engine

Tidak disentuh. `findEligibleRmsForRun` sudah mengecualikan Others; `processRmRunChunk` sudah
menolak targeted run. Baris Others yang ditulis planner **tidak akan pernah** ditimpa oleh run.

### 6.2 Export CSV

`exportCsv` memanggil `getForecastRm(prisma, { ...query, page, take })` — meneruskan `is_others`
secara otomatis. `GET /forecast/rm/export?is_others=true` langsung bekerja tanpa perubahan kode.
Header CSV tidak berubah.

### 6.3 BOM / recipe

RM Others tidak punya resep FG→RM. `recipe_safety_stock_avg` akan 0 secara alami. Tidak ada
perubahan.

### 6.4 Finalize dan reset periode

**Perilaku existing yang sengaja dipertahankan** (K10), diverifikasi di kode:

- `finalizeForecastRmPeriod` (`mutation.shared.ts:265`) — `updateMany` pada
  `{ month, year, status: { in: ["DRAFT","ADJUSTED"] } }`, **tanpa** filter `rm.is_others`.
- `deleteForecastRmByPeriod` (`reset.shared.ts:98`) — sama, tanpa filter.

Konsekuensi: setelah planner finalize periode RM, baris Others di bulan itu ikut `FINALIZED`, dan
mutasi Others berikutnya ditolak `ConflictError`. Reset periode ikut menghapus input manual Others.

Ini **disengaja**: finalize berarti mengunci periode; tidak masuk akal Others tetap bisa diedit
setelah periode dikunci. Reset juga satu-satunya cara membatalkan input Others, karena Others tidak
punya Run untuk regenerasi.

Sistem lama mencatat ini sebagai Known Issue I-8 ("Others terkunci bersama produk reguler", severity
Rendah, "perlu keputusan produk"). Di sini keputusan produk itu **sudah diambil**: perilaku
bersama adalah yang diinginkan.

### 6.5 Work order & Open PO

Kolom-kolom ini ada di `ResponseForecastRmDTO` dan akan terisi untuk Others juga (Others RM bisa
saja dibeli lewat PO). Halaman Others merender kolom Open PO dan Rekomendasi; kolom Work Order
tidak dirender (§9.1) karena Others adalah barang beli, bukan barang produksi.

---

## 7. RBAC

Mengikuti `rbac-permissions` Checklist B. Checklist A (permission key baru) **tidak berlaku** —
tidak ada key baru.

### 7.1 Backend

Nol route baru → nol `requirePerm` baru. Gating existing yang menutupi jalur Others:

| Jalur | Route | Perm |
|---|---|---|
| List Others | `GET /forecast/rm?is_others=true` | `forecast:rm:read` |
| Export Others | `GET /forecast/rm/export?is_others=true` | `forecast:rm:read` |
| Isi base forecast | `PATCH /forecast/rm/manual-update` | `forecast:rm:adjust` |
| Isi safety ratio | `PATCH /forecast/rm/safety-ratio` | `forecast:rm:adjust` |

`forecast:rm:run` tidak dipakai sama sekali di halaman Others (tidak ada tombol Run).

**Verifikasi wajib saat implementasi:** cabang `is_others` di service tidak boleh memperkenalkan
jalur yang melewati gating existing. Karena reuse endpoint, ini otomatis terpenuhi — tetap masuk
checklist review.

### 7.2 Trade-off yang diterima

Pemegang `forecast:rm:read` otomatis melihat halaman Others; pemegang `forecast:rm:adjust` otomatis
bisa mengeditnya. **Tidak bisa dipisah.** Bila nanti muncul kebutuhan "planner A hanya boleh Others,
tidak boleh RM reguler", perlu key baru (`forecast:rm-others:*`) + migrasi posisi. Preseden untuk
kasus sebaliknya ada di modul `purchase`, yang memisah key per kategori karena approver-nya beda
orang. Others RM ditangani planner yang sama → reuse adalah pilihan yang benar hari ini.

### 7.3 Frontend (tiga lapis, wajib semua)

1. Route guard: `beforeLoad: requirePermission(context.store, PERMISSIONS.forecastRm.read)`
2. `<Can perm={PERMISSIONS.forecastRm.adjust}>` membungkus sel `base_forecast` dan `add_ss_ratio`
   (di halaman Others ini menutupi **seluruh** interaksi tulis)
3. Entry sidebar `perm: PERMISSIONS.forecastRm.read`

---

## 8. Frontend — modul baru

### 8.1 Struktur file

```
apps/web/src/app/(application)/forecast/others.tsx        # route entry (baru)
apps/web/src/features/forecast/others/                    # feature folder (baru)
├── others.queries.ts        # queryKey + queryOptions + normalizeForecastOthersQuery
├── use.others.ts            # READ hook, table state, WRITE hooks (useForm*)
└── components/
    ├── index.tsx            # ForecastOthersList
    ├── columns.tsx          # definisi kolom (tanpa model/trend/work-order)
    └── base-forecast-dialog.tsx     # input base SAJA — growth ratio & safety
                                     # ratio lewat interaksi terpisah (§5.2.1a)
```

**Tidak ada `others.service.ts`.** Halaman Others memanggil
`features/forecast/rm/rm.service.ts` langsung.

Ini **lolos gate FS1**: `fs1-no-cross-feature-service-import.ts:4-7` mendefinisikan "feature"
sebagai segmen pertama setelah `src/features/` — untuk `features/forecast/others/` dan
`features/forecast/rm/` keduanya adalah feature `forecast` yang sama, jadi import lintas
sub-folder tidak melanggar. Diverifikasi langsung di sumber gate-nya.

**Penamaan** mengikuti FN1 (leaf-prefix): `others.queries.ts`, bukan `forecast.others.queries.ts`.

### 8.2 Route

```ts
export const Route = createFileRoute("/(application)/forecast/others")({
    validateSearch: (search) =>
        normalizeForecastOthersQuery(QueryForecastRmSchema.parse(search)),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(forecastOthersQueries.list(deps.search)),
    beforeLoad: ({ context }) =>
        requirePermission(context.store, PERMISSIONS.forecastRm.read),
    component: ForecastOthersListPage,
});
```

`normalizeForecastOthersQuery` = `normalizeForecastRmQuery` + `is_others: true` yang dipaksa.
Halaman ini **selalu** mengirim `is_others=true`; tidak ada toggle di UI.

### 8.3 Query key terpisah

```ts
export const forecastOthersKeys = {
    all: ["forecast-others"] as const,
    list: (params) => [...forecastOthersKeys.all, "list", params] as const,
};
```

Key sengaja **dipisah** dari `forecastRmKeys` agar cache dua halaman tidak saling menabrak.
Konsekuensi: mutasi dari halaman Others harus meng-invalidate **kedua** key —
`forecastOthersKeys.all` dan `forecastRmKeys.all` — karena keduanya membaca tabel yang sama.
Ini eksplisit di hook mutasi, bukan efek samping.

### 8.4 Perbedaan UI dari halaman Forecast RM

| Elemen | Forecast RM | Forecast Others |
|---|---|---|
| Tombol Run (header & per-baris) | ada | **tidak ada** |
| Dialog Run | ada | tidak ada |
| Kolom Model, Trend, MAPE, System Ratio | ada | **tidak dirender** |
| Kolom Work Order | ada | tidak dirender |
| Kolom Open PO, Rekomendasi | ada | ada |
| Sel bulan | klik → popover growth ratio; butuh baris hasil run | klik → dialog base; **selalu** aktif, termasuk saat belum ada baris |
| Growth ratio per bulan | popover `add-ratio-popover` | popover yang sama, dipakai ulang |
| `add_ss_ratio` | editable | editable |
| Filter status DRAFT/ADJUSTED/FINALIZED | ada | ada |
| Tombol Finalize periode | ada | **tidak ada** — finalize dilakukan dari halaman RM, berlaku global (§6.4) |
| Reset per-baris | ada | ada |
| Export CSV | ada | ada |

Badge informatif di dialog base (meniru OTHERS.md U6, yang di sistem lama sempat tidak akurat —
Known Issue I-10):
- "Simpan = base ditulis ke 12 bulan ke depan"
- "Bulan Adjusted / Finalized tidak tertimpa"

Dan di popover growth ratio: "Growth (%) hanya berlaku di bulan ini".

Teks-teks ini harus mencerminkan §5.3 persis. Bila implementasi propagasi berubah, teks ini ikut
berubah.

### 8.5 Sidebar

`apps/web/src/components/layout/sidebar.config.ts` — tambah item di grup Forecast:

```ts
{ title: "Forecast Others", url: "/forecast/others", icon: Boxes, perm: PERMISSIONS.forecastRm.read }
```

`perm` grup Forecast (baris 259-264) sudah memuat `PERMISSIONS.forecastRm.read` → tidak berubah.

**Wajib:** tambah `"others"` ke `BLOCKED_SUBMODULES` (baris 437), mengikuti pola yang sudah ada
untuk `"rm"`, `"settings"`, `"recipe"` — agar item "Forecast FG" (`/forecast`) tidak ikut aktif
saat berada di `/forecast/others`.

### 8.6 Batas ukuran komponen

`ForecastRmList` sekarang 236 baris; `columns.tsx` 275 baris. Versi Others lebih kecil (kolom lebih
sedikit, tanpa dialog Run/Finalize/WorkOrder), jadi F003 (≤400 baris, advisory) aman dengan margin
besar. Bila `components/index.tsx` Others melewati 400 baris saat implementasi, pecah dengan
`component-refactoring`.

---

## 9. Batasan sadar

### 9.1 `model_used` tidak bermakna untuk Others

`RMForecast.model_used` non-nullable dengan default `LINEAR_REGRESSION`. Baris Others akan membawa
nilai itu meski tidak ada model yang di-fit. **Tidak diubah** — membuat kolom nullable berarti
migrasi + menyentuh semua konsumen RM reguler, untuk kosmetik. Mitigasi: UI Others tidak merender
kolom model; `ResponseForecastRmDTO.monthly_data[].model_used` tetap terisi tapi diabaikan
konsumen.

### 9.2 Endpoint detail tidak mendukung Others

`GET /forecast/rm/:rm_slug` (`getForecastRmDetail`) tetap `is_others: false` dan tetap mensyaratkan
`anchorForecast` ada. Halaman Others tidak memakainya. Bila nanti butuh drill-down per-RM Others,
itu perubahan terpisah.

### 9.3 Alokasi stok berantai tidak dibawa

OTHERS.md §4.5 (`applyOpeningStockToForecastBatch`, greedy kronologis) tidak diimplementasikan.
Repo ini memakai `need_produce = max(0, final − stok)` per baris actionable. Membawa alokasi
berantai berarti mengubah semantik seluruh modul RM forecast, jauh di luar ruang lingkup.

### 9.4 Others tanpa preseden di codebase ini

Diverifikasi: `OTHERS_CATEGORY_SLUGS` / `isOthersCategorySlug` di
`forecast/settings/settings.bootstrap.engine.ts` adalah bagian dari **engine saran grup FG**
(`suggestForecastGroups`, `resolveRole`) — memakai deteksi substring slug untuk menandai kategori FG
tertentu sebagai role `INDEPENDENT`. Itu pola yang sama dengan Known Issue I-2 sistem lama, khusus
FG, dan **bukan** halaman/modul Forecast Others. Tidak ada preseden struktural yang bisa dicontoh;
desain ini dibangun dari pola modul `forecast/rm` yang ada.

---

## 10. Follow-up (di luar ruang lingkup branch ini)

### 10.1 Penamaan file modul `forecast/rm` menyimpang dari SOP

**Temuan:** file di `apps/api/src/modules/application/forecast/rm/` memakai prefix
`rm-forecast.*` (`rm-forecast.service.ts`, `internal/rm-forecast.read.shared.ts`, …), padahal
`backend-dev-flow` mendefinisikan struktur sebagai `[feature].{schema,service,controller,route}.ts`
dengan `[feature]` = nama folder → seharusnya `rm.service.ts`, `internal/rm.read.shared.ts`.

**Kenapa lolos:** N1 (`apps/api/src/test/arch/*.test.ts:111`) hanya memvalidasi **suffix**
(`/\.(schema|service|controller|route|routes|shared|utils|worker|queue|upsert|engine)\.ts$/`).
Prefix tidak dicek sama sekali. Frontend punya gate untuk ini (FN1, leaf-prefix + larangan
dotted-compound); backend tidak punya padanannya.

**Kenapa tidak dikerjakan di sini:** rename menyentuh 12 file plus seluruh importer-nya, nol
perubahan perilaku, dan tidak satu baris pun bisa ditelusuri ke permintaan Forecast Others —
melanggar Surgical Changes (`CLAUDE.md`: "don't refactor things that aren't broken"). Diff-nya juga
akan menenggelamkan perubahan Others yang sebenarnya saat code review, dan membuat `git blame`
berisik bila ada bug.

**Rencana:** PR terpisah `refactor/forecast-rm-file-naming`, murni mekanis. Sekalian tambah rule
**N3** di `apps/api/src/test/arch/` yang memvalidasi prefix file layer = nama folder daun (dengan
pengecualian terdokumentasi seperti yang FN1 lakukan untuk `suppliers/supplier.schema.ts`).
Tanpa N3, rename hari ini akan menyimpang lagi nanti.

### 10.2 Kandidat lain (tidak diputuskan)

- Permission key terpisah `forecast:rm-others:*` bila kebutuhan pemisahan akses muncul (§7.2).
- Dukungan `is_others` di `getForecastRmDetail` bila butuh drill-down (§9.2).

---

## 11. SOP Compliance

### 11.1 Backend — `docs/conventions/sop-design-rules.md`

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | Satu-satunya perubahan kontrak (`is_others` di `QueryForecastRmSchema`) ditulis di `packages/shared/src/forecast/rm/rm-forecast.schema.ts`. `apps/api/.../rm-forecast.schema.ts` sudah murni re-export dan tidak berubah |
| Schema 4-pair + Iron Law (R005) | yes | Tidak ada schema baru dan tidak ada derived export baru. Route tetap memakai `.pick()`/`.required()` pada `RequestForecastRmSchema`/`QueryForecastRmSchema` |
| Mutation handler logActivity (R002) | yes | Tidak ada handler baru. `manualUpdateHandler` dan `safetyRatioHandler` sudah memanggil `logActivity` (controller baris 56, 70) |
| ≥2 mutations → $transaction (R003) | yes | Cabang Others (upsert baris target + propagasi + upsert safety stock) berjalan di dalam `db.$transaction` yang sudah membungkus kedua fungsi mutation |
| Single mutation try/catch (R007) | yes | `try/catch` existing di kedua fungsi (memetakan P2002 → `ConflictError`) dipertahankan; cabang baru berada di dalamnya |
| ApiResponse not c.json (R004) | yes | Tidak ada handler baru; yang ada sudah memakai `sendSuccess` |
| Route default export (R006) | yes | `rm-forecast.route.ts` tidak berubah, sudah `export default` |
| DB-isolation — only service touches prisma (D1) | yes | Semua perubahan berada di `internal/*.shared.ts` yang dipanggil service; controller/route/schema tidak menyentuh prisma |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | Tidak ada file baru, tidak ada import baru lintas layer atau lintas feature. Penyimpangan penamaan yang sudah ada dicatat sebagai follow-up (§10.1), bukan diperluas |
| Index design (backend-database) | yes | Tidak ada kolom baru. Filter `is_others` pada `raw_materials` ditutupi `@@index([is_others, deleted_at])` (`schema.prisma:697`) yang sudah ada. Nol migrasi |
| Raw SQL safety (backend-service §B) | yes | Propagasi memakai tagged template parametrized dengan tipe baris eksplisit, di dalam `$transaction`, meniru pola `jsonb_to_recordset` di `processRmRunChunk`. Tidak ada `$queryRawUnsafe` |
| HTTP status codes (backend-controller-routes) | yes | Tidak ada status baru. 200 untuk read/patch existing; 404 `NotFoundError` untuk RM tidak ditemukan; 409 `ConflictError` untuk periode FINALIZED |
| Type safety — no any, Record<string, any>, bare Function (R001) | yes | Cabang baru memakai tipe Prisma generated (`Prisma.RMForecastCreateManyInput`, `Prisma.TransactionClient`) dan DTO dari `@erp/shared`. Baris `$queryRaw` bertipe eksplisit |
| No z.coerce.* — strict contract + shared validated boundary helpers (R009/F007) | yes | `is_others` memakai `zQueryBool` dari `@erp/shared/lib/boundary`, bukan `z.coerce.boolean()` |
| Testing — unit + integration (backend-testing) | yes | §12.1 |
| Import pipeline (backend-import-pipeline) | N/A | Tidak ada import file pada fitur ini |
| Export CSV (backend-export-csv) | yes | Export existing meneruskan `is_others` otomatis (§6.2). Header tidak berubah, round-trip tidak terpengaruh, cap `EXPORT_MAX_ROWS` tetap berlaku |

### 11.2 Frontend — `docs/conventions/frontend-sop-design-rules.md`

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | yes | Semua tipe berasal dari `@erp/shared` (`QueryForecastRmDTO`, `ResponseForecastRmDTO`). Kolom tabel memakai generic TanStack Table yang sudah dipakai `columns.tsx` RM |
| Return type `unknown` — use specific DTO (F006) | yes | Hook dan queries mengembalikan DTO spesifik; tidak ada `Promise<unknown>` |
| Mutation-hook naming (F002) | yes | Hook tulis dinamai `useFormForecastOthersManualUpdate` / `useFormForecastOthersSafetyRatio`; hook aksi `useAction*`. Hook baca `useForecastOthers` tidak memanggil `useMutation` |
| Component ≤400 lines (F003, advisory) | yes | Halaman Others lebih kecil dari `ForecastRmList` (236 baris) karena tanpa Run/Finalize/WorkOrder. Bila terlampaui saat implementasi → `component-refactoring` (§8.6) |
| useMutation explicit generic (F004) | yes | Setiap `useMutation` memakai `<ResponseForecastRmMutationDTO, ApiClientError, RequestDTO>`, mengikuti pola `use.rm.ts` |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | yes | Tidak ada `z.object` lokal. `others.queries.ts` mengimpor `QueryForecastRmSchema` dari `@erp/shared`; `normalizeForecastOthersQuery` hanya fungsi normalisasi nilai, bukan schema |
| No z.coerce.* — strict contract, FE converts at form boundary (F007, BLOCKING) | yes | Dialog manual mengonversi string input → number (`valueAsNumber`) sebelum `apiFetch`; body request sudah bertipe ketat |
| No cross-feature .service.ts import (FS1) | yes | `features/forecast/others/` mengimpor `features/forecast/rm/rm.service.ts` — keduanya feature `forecast` yang sama menurut regex gate (`/src/features/([^/]+)/`), jadi bukan cross-feature. Diverifikasi di `fs1-no-cross-feature-service-import.ts:4-7` (§8.1) |
| Layer direction (FL1-FL3) | yes | `others.queries.ts` → `rm.service.ts` (queries boleh impor service); `use.others.ts` → queries; components → hooks. Tidak ada arah terbalik |
| Leaf-prefix naming (FN1) | yes | `others.queries.ts`, `use.others.ts` — bukan `forecast.others.queries.ts` |

---

## 12. Testing

### 12.1 Backend

Lokasi mengikuti yang sudah ada: `apps/api/src/test/forecast/rm/`.

**Unit — `rm-forecast.mutation.shared.test.ts` (perluas):**
- Others tanpa baris: `updateManualRmForecast` membuat baris target dengan `is_actionable = true`,
  `status = 'ADJUSTED'`, `base_forecast` = input planner.
- Others tanpa baris + `final_forecast`: 12 baris tercipta; k=0 `ADJUSTED`/actionable, k=1..11
  `DRAFT`/non-actionable/`need_produce = 0`.
- Propagasi melewati baris `ADJUSTED` yang sudah ada (nilainya tidak berubah).
- Propagasi melewati baris `FINALIZED` (nilainya tidak berubah).
- Others + `additional_ratio` saja (tanpa `final_forecast`): hanya bulan target berubah, **tanpa**
  propagasi. Untuk Others yang belum punya baris, ini membuat baris dengan `base_forecast = 0`.
- Others: `base_forecast` benar-benar tertulis dari `body.final_forecast` (§5.2.1b) — bukan hanya
  `final_forecast` seperti jalur RM reguler.
- `updateSafetyRatioRm` pada Others tanpa baris: baris `rm_forecasts` + `rm_safety_stocks` tercipta,
  `additional_ratio` terisi, tidak ada propagasi.
- **Regresi RM reguler:** RM `is_others = false` tanpa baris tetap `NotFoundError` (perilaku lama
  tidak berubah).
- Others di periode `FINALIZED` → `ConflictError`.

**Unit — `rm-forecast.read.shared.test.ts` (perluas):**
- `is_others` tidak dikirim → hanya RM reguler (regresi, perilaku lama).
- `is_others: false` → hanya RM reguler.
- `is_others: true` → hanya RM Others.
- Others tanpa baris forecast sama sekali tetap muncul di list dengan `base_forecast = 0` dan
  `final_forecast` preview (jalur `f === undefined` di `buildForecastRmResponse` sudah menanganinya).

**Integration — `rm-forecast.routes.test.ts` (perluas):**
- `GET /forecast/rm?is_others=true` → 200, isi hanya Others.
- `PATCH /forecast/rm/manual-update` untuk Others tanpa baris → 200 (bukan 404).
- Constraint XOR tetap berlaku untuk Others: body dengan `final_forecast` **dan**
  `additional_ratio` sekaligus → 400 (§5.2.1a); body tanpa keduanya → 400.
- 401: request tanpa token.
- 403: token dengan `forecast:rm:read` / `forecast:rm:adjust` dicabut **dan `is_system: false`**
  (fixture `is_system: true` akan mem-bypass `requirePerm` dan membuat test ini tidak membuktikan
  apa pun).

**Regresi run engine:** pastikan test `rm-forecast.run.shared.test.ts` yang ada tetap hijau —
propagasi Others tidak boleh mengubah perilaku run.

### 12.2 Frontend

Lokasi: `apps/web/src/test/forecast/others/`.

- `others.queries.test.ts` — `normalizeForecastOthersQuery` selalu menghasilkan `is_others: true`,
  dan default lain (page, take, horizon, start period) sama dengan halaman RM.
- `use.others.test.tsx` — mutasi sukses meng-invalidate **kedua** query key (`forecast-others` dan
  `forecast-rm`).
- `components/` — kolom Model/Trend/WorkOrder tidak dirender; tidak ada tombol Run; sel
  `base_forecast` tetap dapat diklik untuk baris yang belum punya data forecast.
- `rbac.test.ts` (perluas yang sudah ada) — route `/forecast/others` menolak user tanpa
  `forecast:rm:read`.

---

## 13. Urutan eksekusi

Fork point kontrak-first: setelah `is_others` di `QueryForecastRmSchema` (`@erp/shared`) di-commit,
BE dan FE berjalan **paralel**. FE tidak menunggu perubahan mutation/read layer BE — FE hanya
mengimpor dari `@erp/shared`.

```
Kontrak @erp/shared (is_others di QueryForecastRmSchema)   ← satu-satunya fork point
        │
   ┌────┴──────────────────────────────┐
   ▼                                     ▼
BE track                               FE track (mulai bersamaan)
1. read layer (buildRMSearchWhere)     1. others.queries.ts
2. mutation layer (cabang is_others)   2. use.others.ts
3. propagasi                           3. components + route + sidebar
4. test BE                             4. test FE
```

Tidak ada migrasi database, jadi tidak ada gate DB yang menghambat salah satu track.
