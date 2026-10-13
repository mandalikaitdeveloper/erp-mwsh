# Desain View Per-Item untuk List Purchase Order Lifecycle

**Status:** diimplementasikan di `feature/po-open-item-view`; koreksi pasca-review whole-branch dicatat inline (§3, §5.2, §5.4)

**Tanggal:** 2026-10-13

**Branch:** `feature/po-open-item-view` (base `main` @ `dd54f512`)

**Ruang lingkup:** shared contract + backend (`apps/api`) + frontend (`apps/web`). Tidak ada perubahan Prisma schema/migration.

## 1. Konteks

Halaman Purchase Order lifecycle (`/purchase/po/{local,import,fragrance}`) menampilkan satu baris per PO dengan agregat line (`item_count`, `ordered_qty`, `net_received_qty`, `open_qty`). Item hanya terlihat lewat dialog "N item" (`po-items-dialog.tsx`) yang mengambil detail PO satu per satu.

User ingin view kedua: **satu baris per item PO**, tetap dikelompokkan per PO, dengan latar berbeda per grup seperti Forecast FG (`features/forecast/components/forecast-group-colors.ts`), dan pilihan view disimpan di `localStorage` sebagai preferensi user.

Fakta yang membentuk desain:

- `ResponsePurchaseOrderSchema.items` bersifat detail-only; endpoint list tidak mengirim item (`packages/shared/src/purchase/po/po.schema.ts`, komentar "Detail-only collections").
- `GET /purchase/po/open-lines` dan `GET /purchase/po/open/by-rm/:rm_slug` dipensiunkan pada 2026-09-07 (`16d6fad7`) karena menjadi *fitur paralel* dengan schema/service/route/test sendiri ([backend refactor design](./2026-09-07-purchase-po-draft-backend-refactor-design.md) §1). Keduanya tetap tombstone 404 (`po.route.ts`), dan arch test `purchase-po-contract-boundary.test.ts` memastikan folder `open-lines/`/`open-by-rm/` tidak ada.
- Route `(application)` memakai `ssr: false` (`apps/web/src/app/(application)/route.tsx`), jadi membaca `localStorage` saat render pertama aman.

### 1.1 Keputusan yang membatalkan sebagian keputusan sebelumnya

[Frontend refactor design 2026-09-08](./2026-09-08-purchase-po-frontend-refactor-design.md) §2.3 menulis non-goal *"Tidak membuat kembali Open-lines/Open-by-RM dalam bentuk lain."* User **secara eksplisit** memilih endpoint per-line setelah diberi tahu keputusan tersebut. Spec ini membatalkan non-goal itu hanya untuk endpoint baca baris PO lifecycle, dengan batasan yang mencegah fitur paralel terulang:

1. Path baru `GET /purchase/po/lines`; tombstone `/open-lines` dan `/open/by-rm/:rm_slug` tetap 404.
2. Tidak ada folder/module/schema file terpisah. Service ada di `po.service.ts`, kontrak di `po.schema.ts`.
3. Filter tingkat PO berasal dari satu builder yang dipakai bersama dengan `list`.

## 2. Keputusan desain (hasil brainstorming)

| # | Keputusan | Pilihan |
|---|---|---|
| D1 | Sumber data | Endpoint per-line baru (bukan `include_items` di list, bukan fan-out detail di FE) |
| D2 | Unit pagination | Per baris item; PO yang terpotong diberi penanda lanjutan |
| D3 | Halaman | Lifecycle saja (Local/Import/Fragrance). Draft tidak berubah |
| D4 | Penyimpanan preferensi | `localStorage`, key per userId, berlaku global untuk semua kategori dan status |
| D5 | Layout baris | Info PO hanya di baris pertama tiap grup pada halaman itu |
| D6 | Filter RM & search | Tingkat baris (lihat §4.2) |
| D7 | Kolom item | RM, Order, Terima, Missing, Batal, Open, Harga Satuan, Total Line, ETA, Catatan |
| D8 | Layar kecil | `DataTable` yang sama dengan scroll horizontal, seperti halaman tabel lain. View per-PO tetap memakai kartu di mobile |
| D9 | Implementasi backend | Pendekatan A: Prisma di `PurchaseOrderItem` + where builder bersama |
| D10 | Warna grup | Dua tone berselang-seling: `bg-primary/5` ↔ `bg-info/10` (dua warna pertama palet Forecast), didefinisikan di file PO |

## 3. Kontrak shared — `packages/shared/src/purchase/po/po.schema.ts`

Ditambahkan di file yang sama, bukan file baru.

```ts
const LifecyclePurchaseOrderStatus = z.enum(["ORDERED", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"]);

export const QueryPurchaseOrderLineSchema = QueryPurchaseOrderSchema
  .omit({ scope: true, status: true })
  .extend({ status: LifecyclePurchaseOrderStatus })
  .strict();
export type QueryPurchaseOrderLineDTO = z.infer<typeof QueryPurchaseOrderLineSchema>;

export const ResponsePurchaseOrderLineSchema = z.object({
  po: z.object({
    slug: z.string(),
    po_number: z.string().nullable(),
    category: z.enum(PurchaseOrderCategory),
    status: z.enum(PurchaseOrderStatus),
    currency: z.enum(SupplierCurrency),
    po_date: zDate,
    supplier: z.object({ slug: z.string(), code: z.string(), name: z.string() }),
  }).strict(),
  line: PurchaseOrderItemResponseSchema.pick({
    slug: true, rm: true,
    ordered_qty: true, net_received_qty: true, missing_qty: true, cancelled_qty: true, open_qty: true,
    unit_price: true, unit_price_idr: true, line_total: true, line_total_idr: true,
    expected_delivery_date: true, estimated_arrival_date: true, notes: true,
  }),
  continues_from_previous: z.boolean(),
  continues_on_next: z.boolean(),
}).strict();
export type ResponsePurchaseOrderLineDTO = z.infer<typeof ResponsePurchaseOrderLineSchema>;
```

- **Catatan pasca-review:** objek bersarang `po.supplier` dan `line.rm` juga `.strict()`, dan test paritas memastikan key `QueryPurchaseOrderLineSchema` = key `QueryPurchaseOrderSchema` tanpa `scope`.
- **Catatan implementasi (2026-10-13, Task 2):** kedua schema ditulis sebagai `z.object` mandiri, bukan lewat `.omit()`/`.extend()`/`.pick()` seperti contoh di atas. Iron Law `backend-schema-dto` melarang `.pick()`/`.omit()` di file schema, dan tidak ada preseden penggunaannya di `packages/shared` (`QueryPurchaseOrderApprovalSchema` juga mandiri). Field, tipe, dan strictness wire contract identik dengan contoh di atas. `PurchaseOrderItemResponseSchema` tetap privat dan tidak berubah.
- Query/Param memakai `zQueryNumber` yang diwarisi dari `QueryPurchaseOrderSchema`; tidak ada `z.coerce.*`.
- `status` wajib dan hanya status lifecycle. DRAFT/PENDING_APPROVAL ditolak 400 di validasi.
- `allocations`, `manual_qty`, `manual_reason`, dan `override_reason` sengaja tidak dikirim. Payload jadi ramping dan data alokasi work order tidak bocor ke tampilan list.
- Response endpoint memakai bentuk paginasi standar yang sama dengan list (`PaginatedResponse<ResponsePurchaseOrderLineDTO, QueryPurchaseOrderLineDTO>`). `total` adalah jumlah baris yang lolos filter.
- Backend `apps/api/.../po/po.schema.ts` tetap re-export saja; tidak ada perubahan.

## 4. Backend — `apps/api/src/modules/application/purchase/po/`

### 4.1 Ekstraksi where builder

`buildPurchaseOrderListWhere(query, categories, options?)` adalah fungsi privat yang berisi persis logika `where` di `list` saat ini (status/scope, supplier + kategori, `rm_slug`, periode bulan/tahun, `payment_status`). `list` memanggilnya tanpa perubahan perilaku. Cabang raw SQL search di `list` tidak disentuh. Opsi `{ includeRmFilter: false }` dipakai oleh `listLines` karena filter RM di view item berlaku per baris.

### 4.2 `listLines(query, actor)`

- **RBAC:** `purchaseOrderCategoriesForAction(actor, "read")`. Jika kosong, atau `query.category` tidak terbaca, kembalikan `{ items: [], total: 0, page, take, query }`, sama seperti `list`.
- **Where item:**
  - `po`: `buildPurchaseOrderListWhere(query, categories, { includeRmFilter: false })`
  - `rm_slug` → `{ rm: { slug } }` (hanya baris RM itu)
  - `search` → `OR` atas `po.po_number`, `po.slug`, `rm_code_snapshot`, `rm_name_snapshot`, semuanya `contains` + `mode: "insensitive"`. Kolomnya sama dengan yang dicocokkan search `list` saat ini (nomor PO, slug, snapshot kode/nama RM; **bukan** nama supplier). Cocok di PO berarti semua baris PO itu lolos; cocok di RM berarti hanya baris itu.
- **Urutan** (deterministik, baris satu PO selalu berurutan): kolom sort PO (`po_date` | `po_number` nulls last | `total_amount` | `created_at`, arah `sort_order`) → `po_id ASC` (tie-breaker sama dengan list) → `created_at ASC` → `id ASC`.
- **Penanda lanjutan:** ambil `skip' = max(skip − 1, 0)` dan `take' = take + (skip > 0 ? 2 : 1)`. Baris sebelum halaman (bila ada) dan baris sesudah halaman dibandingkan `po_id`-nya:
  - `continues_from_previous = true` hanya pada baris pertama halaman, bila PO-nya sama dengan baris sebelumnya.
  - `continues_on_next = true` hanya pada baris terakhir halaman, bila PO-nya sama dengan baris sesudahnya.
  - Baris lain selalu `false`. `count({ where })` dijalankan paralel.
- **Hydration per halaman (tanpa N+1):**
  1. `findMany` item dengan `include` PO (+supplier untuk kategori), RM (`slug`, `barcode`, `name`, `unit.name`).
  2. Agregat penerimaan per baris: satu `$queryRaw` bertipe eksplisit, `SUM` RECEIPT − REVERSAL untuk `qty` dan `missing_qty`, `WHERE po_item_id IN (${Prisma.join(ids)})`. Pola sama dengan agregat di `list`.
  3. Lead time: satu `supplierMaterial.findMany` untuk pasangan supplier+RM di halaman. ETA = `po_date + lead_time` hari, sama dengan detail.
- **Nilai:**
  - Open = `max(ordered − cancelled − net_received − missing, 0)`, rumus sama dengan detail.
  - Money: snapshot `unit_price_idr`/`line_total`/`line_total_idr` dengan fallback `lineSnapshot(...)` untuk baris lama yang snapshot-nya null.
  - RM display (kode/nama/UOM) dari master RM (live), konsisten dengan detail. Search tetap atas snapshot.
  - Kategori PO diturunkan dari supplier dengan `derivePurchaseOrderCategory(supplier)`, sama seperti list/detail.

### 4.3 Controller & route

- `listLinesHandler`: ambil query tervalidasi lalu `sendSuccess(c, result, 200)`. Tidak ada mutasi, jadi tidak ada `logActivity`.
- `poRoute.get("/lines", requireAnyPerm(...readPermissions), validate("query", QueryPurchaseOrderLineSchema, 400), listLinesHandler)`. Didaftarkan setelah tombstone `/open/by-rm/:rm_slug` dan sebelum semua route `/:slug`.

### 4.4 Error

| Kondisi | Hasil |
|---|---|
| Query tidak valid (status draft, `scope`, field asing, `take > 100`) | 400 |
| Tanpa token | 401 |
| Tanpa permission read kategori mana pun | 403 (middleware `requireAnyPerm`) |
| `category` tidak terbaca / tidak ada baris | 200 dengan daftar kosong |

### 4.5 Database

Tidak ada perubahan schema/migration. Index yang dipakai sudah ada: GIN trigram `rm_code_snapshot` dan `rm_name_snapshot`, `@@index([rm_id, po_id])`, FK `po_id`, serta index PO yang sudah dipakai `list`. Gate database dicatat sebagai **no-change** dengan model `PurchaseOrderItem` sebagai bukti inspeksi.

## 5. Frontend — `apps/web/src/features/purchase/po/`

### 5.1 Preferensi view mode — `po-view-mode.ts` (baru)

Mengikuti pola `outlet/safety-stock/safety-stock-preferences.ts`:

- `PO_VIEW_MODE_KEY = "purchase.po.view-mode.v1"`; key penyimpanan `${PO_VIEW_MODE_KEY}:${userId}`.
- `PurchaseOrderViewModeSchema = z.enum(["po", "item"])`, default `"po"`. Ini schema UI lokal, bukan wire contract.
- `readPurchaseOrderViewMode(userId, storage?)` mengembalikan default bila kosong, JSON rusak, nilai asing, atau storage throw.
- `writePurchaseOrderViewMode(userId, mode, storage?)` menelan error storage; pilihan tetap berlaku di memori.

Hook `usePurchaseOrderViewMode()` di `use.po.ts`:
- Membaca `currentUserAtom.id` dan menginisialisasi `useState` dari storage.
- Setter menyimpan ke storage. Jika user `null`, nilai hanya di memori.
- Hook menyesuaikan diri bila userId berganti.

### 5.2 Data layer

- `po.service.ts`: `listLines(query: QueryPurchaseOrderLineDTO)` → `apiFetch` GET `/purchase/po/lines`. Return type eksplisit memakai DTO shared.
- `po.queries.ts`: `purchasePoKeys.lines(query)` berada di bawah `purchasePoKeys.all`, jadi invalidasi mutasi PO yang sudah ada (receipt, reversal, cancel, amend) ikut me-refresh view item. Factory `poQueries.lines(query)`.
- `use.po.ts`: `usePurchaseOrderLinesQuery(query)`. Query hanya berjalan pada mode `item` karena komponen `PurchaseOrderLineList` yang memanggilnya hanya di-mount di mode tersebut (tanpa flag `enabled`).
- Query dibentuk dari `table.queryParams` lifecycle tanpa `scope` lalu di-parse dengan `QueryPurchaseOrderLineSchema`, supaya parameter URL asing tidak memicu 400 dari schema strict.
- Loader ketiga route lifecycle hanya mem-prefetch list PO bila preferensi user `po` (`readPurchaseOrderViewMode(user.id) === "po"`). **Koreksi pasca-review (2026-10-13):** versi awal spec ini menyatakan loader tidak diubah dan list PO "dimuat sekali saat masuk". Itu keliru: `loaderDeps` memakai seluruh `search`, sehingga loader berjalan pada setiap pergantian page/filter. Di mode item, setiap navigasi menunggu fetch list yang tidak terpakai sebelum query baris berjalan. Mode item tetap tidak di-prefetch di loader (non-goal §8).

### 5.3 Toggle

- Segmented control dua tombol **"Per PO" | "Per Item"** (`aria-pressed`, ikon lucide, target sentuh ≥ 44px) di `CardHeader`, sejajar dengan filter. Hanya muncul di mode lifecycle.
- Ganti mode akan menyimpan preferensi dan `onPatch({ page: 1 })`. Filter, status, search, dan `take` di URL dipakai bersama oleh kedua mode.

### 5.4 Tabel item — `components/po-item-view-table.tsx` (baru)

- `DataTable` (`persistState={false}`) di semua ukuran layar, dengan pagination dari `meta.total`.
- **Kolom PO** (diisi hanya di baris pertama tiap grup pada halaman; sel lain kosong): Nomor (link `/purchase/po/$slug` jika `hasAll(purchaseCapabilityPermissions(category, "read"))`, plus badge **"Lanjutan"** bila `continues_from_previous`), Supplier (nama + kode), Tgl PO, Status (`PurchaseOrderStatusBadge`).
- **Kolom baris:** RM (kode, nama, UOM), Order, Terima, Missing, Batal, Open (`text-info`), Harga Satuan, Total Line (dengan `formatIdr` di bawahnya bila bukan IDR), ETA (hanya `estimated_arrival_date`, "—" bila kosong; sama dengan halaman detail PO. Fallback ke `expected_delivery_date` dihapus pasca-review agar list dan detail konsisten), Catatan (satu baris `truncate`, teks penuh di `title`), dan tombol Detail di baris pertama grup.
- **Warna:** helper `getPurchaseOrderLineGroupTones(rows)` memetakan indeks grup di halaman ke dua tone secara berselang-seling, lalu diterapkan lewat `meta.getCellClassName` (mekanisme yang sama dengan Forecast).
- Bila baris terakhir `continues_on_next`, ada catatan di bawah tabel: *"PO {nomor} berlanjut di halaman berikutnya."*
- Loading/error/kosong memakai `PurchaseOrderListSkeleton`, `PurchaseOrderListError`, dan `PurchaseOrderEmptyState` ("Belum ada item PO berstatus {status}").

### 5.5 Integrasi

`PurchaseOrderDocumentList` di `components/index.tsx` memilih `PurchaseOrderListTable`/`PurchaseOrderListCard` (mode `po`) atau `PurchaseOrderItemViewTable` (mode `item`; diganti nama dari `PurchaseOrderLineTable` agar tidak tertukar dengan `PurchaseOrderLinesTable` milik halaman detail). Jalur draft tidak berubah.

## 6. Testing

Mengikuti `docs/conventions/testing-policy.md`: TDD (RED → GREEN) untuk shared, backend, serta FE service/query/hook/logika; UI presentasional diverifikasi lewat browser.

| Layer | File | Kasus |
|---|---|---|
| Shared | `packages/shared/src/purchase/po/po.schema.test.ts` | Query: `status` wajib; DRAFT/PENDING_APPROVAL ditolak; `scope` dan field asing ditolak (strict); `take > 100` ditolak; page/take dari string URL. Response: contoh baris valid lolos; field asing ditolak. |
| BE service | `apps/api/src/test/purchase/po/po.service.test.ts` | Urutan PO → baris untuk tiap `sort_by`; `rm_slug` hanya baris RM itu; search nomor PO → semua baris PO; search RM → baris itu saja; filter status/supplier/periode/payment; flag lanjutan di batas halaman (PO 3 baris, `take=2`, halaman 1 dan 2); agregat terima/missing/open termasuk REVERSAL; ETA dari lead time; fallback snapshot money null; kategori tidak terbaca → kosong. |
| BE regresi | test `list` yang ada | Hasil `list` identik setelah ekstraksi `buildPurchaseOrderListWhere`. |
| BE route | `apps/api/src/test/purchase/po/po.routes.test.ts` | 200 bentuk paginasi; 400 query tidak valid; 401 tanpa token; 403 tanpa permission read; `/lines` tidak tertangkap sebagai `/:slug`; `/open-lines` dan `/open/by-rm/x` tetap 404. |
| BE arch | `apps/api/src/test/arch/purchase-po-contract-boundary.test.ts` | Tidak diubah; tetap hijau (tidak ada folder `open-lines`/`open-by-rm`). |
| FE logika | `apps/web/src/test/purchase/po/po-view-mode.test.ts` (baru) | Default `po`; key terpisah per userId; nilai rusak/asing → default; `getItem`/`setItem` throw → tidak crash. |
| FE data | `po.service.test.ts`, `po.queries.test.ts`, `use.po-view.test.tsx` | URL + query string `/purchase/po/lines`; key `lines` di bawah `all`; `scope` dibuang dari query; hook view mode mengikuti user. Query hanya jalan di mode `item` karena mount-gated (dicek di browser). |
| FE UI | Verifikasi browser + screenshot | Toggle dan fokus keyboard; persistensi setelah reload; dua tone per grup; info PO hanya di baris pertama; badge "Lanjutan" dan catatan berlanjut; scroll di layar sempit; light/dark; loading/error/kosong. |

**Gate:** `backend-security-review` (route baru, input search ke Prisma), `frontend-security-review` (`localStorage` hanya berisi preferensi), `backend-code-review`, `frontend-code-review`, `requesting-code-review` untuk seluruh branch, `bun run check:security`, dan gate typecheck/convention/architecture yang berlaku.

## 7. Acceptance criteria

1. Halaman Purchase Order Local, Import, dan Fragrance menampilkan toggle **Per PO | Per Item**. Halaman Draft tidak berubah.
2. Mode Per Item menampilkan satu baris per item PO. Baris satu PO selalu berurutan, info PO hanya di baris pertama grup, dan latar berselang-seling per PO.
3. Status radio, filter supplier, periode, payment status, search, dan page size berlaku di kedua mode. Filter RM dan search RM menyaring per baris; search nomor PO menampilkan semua baris PO itu.
4. PO yang terpotong antar halaman menampilkan badge "Lanjutan" di halaman berikutnya, dan catatan "berlanjut di halaman berikutnya" di halaman sebelumnya.
5. Pilihan mode bertahan setelah reload dan logout/login untuk user yang sama di browser yang sama. User lain di browser itu memakai pilihannya sendiri (default Per PO). Storage yang diblokir tidak memecahkan halaman.
6. Order, Terima, Missing, Batal, dan Open per baris sama dengan halaman detail PO untuk baris yang sama.
7. User tanpa izin read untuk suatu kategori tidak menerima baris kategori itu (daftar kosong, atau 403 bila tidak punya read sama sekali).
8. Tidak ada perubahan Prisma schema/migration. `/open-lines` dan `/open/by-rm/:rm_slug` tetap 404.

## 8. Di luar scope

- Export/print view item.
- Mode item di halaman Draft.
- Mengubah sumber nama RM (live vs snapshot) atau menambah nama supplier ke search.
- Memecah `po.service.ts` (sekitar 3.600 baris). Risiko ukuran file diterima sebagai konsekuensi D9.
- Prefetch mode item di loader route.

## 9. Risiko

| Risiko | Mitigasi |
|---|---|
| Fitur paralel terulang seperti `open-lines` | Satu file service/schema, where builder bersama, tombstone dan arch test tetap ada |
| Regresi `list` akibat ekstraksi where | Test `list` yang ada dijalankan sebelum dan sesudah ekstraksi |
| Search via relasi Prisma lebih lambat dari UNION raw SQL di `list` | Predikat RM memakai index trigram; batas `take ≤ 100`; diperiksa saat review performa |
| Satu PO dengan sangat banyak baris memenuhi beberapa halaman | Penanda lanjutan di kedua sisi batas halaman |
| `po.service.ts` makin besar | Dicatat di §8; pemecahan butuh spec terpisah |

## 10. SOP Compliance — Backend (`docs/conventions/sop-design-rules.md`)

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | `QueryPurchaseOrderLineSchema` dan `ResponsePurchaseOrderLineSchema` di `packages/shared/src/purchase/po/po.schema.ts`; `apps/api/.../po/po.schema.ts` tetap re-export saja |
| Schema 4-pair + Iron Law (R005) | yes | Setiap `*Schema` baru punya `*DTO` (`z.infer` untuk Query/Response). Kedua schema ditulis sebagai `z.object` mandiri, tanpa `.pick()`/`.omit()` di file schema. Tidak ada derivative `RequestCreate*`/`RequestUpdate*` |
| Mutation handler logActivity (R002) | N/A | Endpoint baru hanya GET; tidak ada mutasi |
| ≥2 mutations → $transaction (R003) | N/A | Tidak ada mutasi |
| Single mutation try/catch (R007) | N/A | Tidak ada mutasi |
| ApiResponse not c.json (R004) | yes | `listLinesHandler` memakai `sendSuccess(c, result, 200)` |
| Route default export (R006) | yes | Route ditambahkan ke `poRoute` yang sudah `export default` |
| DB-isolation — only service touches prisma (D1) | yes | Seluruh akses Prisma di `po.service.ts`; controller hanya memanggil `listLines` |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | route → controller → service → schema; tidak ada file/folder baru di module; tidak ada import lintas feature service |
| Index design (backend-database) | yes | Tidak ada kolom baru. Predikat/order memakai index yang ada (GIN trigram snapshot RM, `[rm_id, po_id]`, FK `po_id`, kolom PO yang sudah dipakai `list`); dicatat sebagai no-change |
| Raw SQL safety (backend-service §B) | yes | Satu agregat `$queryRaw` tagged template dengan `Prisma.join(ids)`, tipe baris eksplisit, tanpa identifier dinamis; sort memakai Prisma `orderBy` dari enum tervalidasi |
| HTTP status codes (backend-controller-routes) | yes | 200 read; 400 validasi; 401/403 middleware; tidak ada 500 manual |
| Type safety — no any, Record<string, any>, bare Function (R001) | yes | Tipe Prisma generated + DTO shared; baris raw bertipe eksplisit; return `Promise<PaginatedResponse<ResponsePurchaseOrderLineDTO, QueryPurchaseOrderLineDTO>>` |
| No z.coerce.* — strict contract + shared validated boundary helpers (R009/F007) | yes | Query mewarisi `zQueryNumber` dari `QueryPurchaseOrderSchema`; response memakai `zDate` |
| Testing — unit + integration (backend-testing) | yes | Service test (urutan, filter, flag lanjutan, agregat, RBAC kategori) + route test (`app.request`: 200/400/401/403/404 tombstone) — §6 |
| Import pipeline (backend-import-pipeline) | N/A | Tidak ada import file |
| Export CSV (backend-export-csv) | N/A | Export di luar scope (§8) |

## 11. SOP Compliance — Frontend (`docs/conventions/frontend-sop-design-rules.md`)

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | yes | DTO shared untuk data; nilai storage dinarrow lewat `PurchaseOrderViewModeSchema.safeParse`, tanpa cast |
| Return type `unknown` — use specific DTO (F006) | yes | `listLines` mengembalikan DTO shared beserta meta; `readPurchaseOrderViewMode` mengembalikan `"po" \| "item"` |
| Mutation-hook naming (F002) | N/A | Tidak ada `useMutation` baru |
| Component ≤400 lines (F003, advisory) | yes (advisory) | `po-item-view-table.tsx` baru dan terpisah; `components/index.tsx` (240 baris) hanya bertambah percabangan mode + toggle |
| useMutation explicit generic (F004) | N/A | Tidak ada `useMutation` baru |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | yes | Query/Response diimport dari `@erp/shared/purchase/po/po.schema`. Satu-satunya schema lokal adalah enum preferensi UI (`"po" \| "item"`), bukan wire contract |
| No z.coerce.* — strict contract, FE converts at form boundary (F007, BLOCKING) | yes | Tidak ada `z.coerce`; nilai storage di-`JSON.parse` lalu `safeParse` enum |
| No cross-feature .service.ts import (FS1) | yes | Hanya `features/purchase/po`; palet warna ditulis lokal, tidak import dari `features/forecast` |
| Layer direction (FL1-FL3) | yes | `po.service.ts` → `po.queries.ts` → `use.po.ts` → `components/*`; `po-view-mode.ts` hanya dipakai hook/komponen |
| Leaf-prefix naming (FN1) | yes | `po-view-mode.ts`, `po-item-view-table.tsx` mengikuti prefix `po-` yang ada; tidak ada nama compound bertitik baru |
