# Desain Refactor Backend Purchase PO Draft

**Status:** target desain backend disetujui; siap ditinjau sebelum penulisan implementation plan

**Tanggal:** 2026-09-07

**Branch:** `feature/purchase-module-remediation`

**Ruang lingkup:** dokumentasi desain saja; tidak mengizinkan implementasi aplikasi, schema database, atau test

## 1. Konteks dan masalah

Desain ini menerjemahkan keputusan backend yang telah disetujui untuk merapikan kontrak dan struktur Purchase Order (PO), terutama siklus DRAFT, tanpa mengubah model data atau perilaku lifecycle setelah DRAFT. Kontrak bisnis tetap bersumber pada:

- [`docs/App/purchase/PRD.md`](../../App/purchase/PRD.md): kategori turunan supplier, RBAC per kategori, aturan uang, BR-1–BR-26, status/source/payment derivation, dan batas nominal;
- [`docs/App/purchase/business-flow.md`](../../App/purchase/business-flow.md): urutan guard, efek transaksi, urutan lock, dan concurrency;
- [`docs/conventions/sop-design-rules.md`](../../conventions/sop-design-rules.md): aturan implementasi backend yang mengikat.

### 1.1 Bukti masalah pada source saat ini

| Temuan | Bukti source saat audit 2026-09-07 | Dampak target |
|---|---|---|
| Service PO mendefinisikan tipe turunan manual | `po.service.ts:980–1002` memiliki `DraftItemInput` dan `PurchaseOrderDraftInput`; controller dan candidate service mengimpornya | Hapus kedua tipe dan jangan buat pengganti bernama `DraftInput`/`DraftDTO`; tipe consumer diturunkan inline dari output schema route |
| Controller bergantung pada tipe service | `po.controller.ts:6–9,37–56` mengimpor `PurchaseOrderDraftInput`/`CancelInput` dari service | Controller hanya bergantung pada schema/shared dan service namespace; arah layer kembali route → controller → service → schema |
| Kontrak candidate tersebar | `candidates.schema.ts`, `candidates/bucket.schema.ts`, `candidates/action.schema.ts`, serta tiga re-export kategori | Gabungkan ke satu `candidates/candidates.schema.ts`; kategori tetap satu discriminator/parameter, bukan tiga kontrak salinan |
| Helper schema terlalu kecil dan terpisah | `po.helpers.ts` hanya berisi quantity, exchange-rate, dan percent | Pindahkan helper tersebut ke `po.schema.ts`, lalu hapus `po.helpers.ts` |
| Validasi presisi persen tidak efektif | `po.helpers.ts:13` memakai `Number.isInteger(Math.round(value * 100))`, yang selalu benar untuk angka finite | Ganti dengan toleransi dua desimal yang benar dan tambahkan regression test nilai >2 desimal |
| Tipe Draft bocor ke candidate flow | `candidate-draft.service.ts:7,103` mengimpor dan mengindeks `PurchaseOrderDraftInput` | Candidate service membentuk payload yang diparse oleh schema consumer dan memakai tipe `z.output<typeof ...>` secara inline |
| Open views menjadi fitur paralel | Folder/schema/service/controller/route `open-lines` dan `open-by-rm`, plus test dan consumer terpisah | Hapus fitur dan kontraknya penuh; sisakan tombstone 404 route-only untuk URL lama |
| Candidate support tersebar pada banyak service | `candidates.bucket.service.ts`, `candidate-draft.service.ts`, tiga service kategori, dan `suppliers.service.ts` mengerjakan satu flow candidate | Tetap satu core `po.service.ts`; gabungkan support candidate ke satu `candidates.service.ts` tanpa service kategori paralel |
| Update finansial menghapus seluruh termin tanpa guard legacy PAID | `po.service.ts:1021–1036` menghitung lalu `deleteMany` charges dan payment terms | Tolak atomik operasi yang akan menyentuh termin pada legacy DRAFT bila ada termin PAID |
| Pay tidak melarang DRAFT pada kontrak bisnis v1 | Flow saat ini hanya mengecek permission, version, term, dan already-paid | Tambah guard DRAFT sebelum mutasi: `422`; perilaku pay setelah DRAFT tetap sama |

## 2. Target yang disetujui

### 2.1 Tujuan

1. Menjadikan `@erp/shared` satu-satunya sumber kontrak wire PO/candidate.
2. Menghapus tipe input Draft manual dan semua named derivative Draft.
3. Menjaga create, replace, finansial, delete, candidates, publish, amend, cancel, receipt, dan payment lifecycle yang tidak secara eksplisit diubah dokumen ini.
4. Menjaga transaksi, lock ordering, optimistic version, server-authoritative exchange rate, dan batas 90 triliun.
5. Menghapus open-lines/open-by-rm secara penuh sambil memberi 404 deterministik pada URL lama.
6. Membuat struktur backend cukup kecil untuk diuji per tanggung jawab tanpa repository layer atau abstraksi spekulatif.

### 2.2 Non-goals / di luar scope

- Tidak ada perubahan `schema.prisma`, enum Prisma, index, constraint, seed, atau migration.
- Tidak mengimplementasikan `unpay` dan laporan selisih pengiriman dari PRD v2; keduanya memerlukan spec lifecycle terpisah.
- Tidak mengubah publish/amend/cancel/receipt/reversal selain penyesuaian import akibat perpindahan file.
- Tidak memecah permission `order`, mengubah kebijakan detail 403/404, menambah paginasi candidates, atau mengubah PO tanpa termin.
- Tidak membuat endpoint API `/po/draft`; halaman Draft terpisah adalah concern frontend, sedangkan API tetap memakai endpoint PO generik.
- Tidak mendesain atau mengimplementasikan frontend. Redirect frontend yang telah disetujui, penghapusan UI open, dan halaman kategori PO generik adalah dependency tertunda untuk **spec frontend terpisah**.
- Tidak menulis implementation plan pada tahap ini.

## 3. Arsitektur target

### 3.1 Aliran data

```mermaid
flowchart LR
  C[HTTP client] --> R[po.route / candidates.route]
  R -->|validate shared-derived schema| H[thin controller]
  H --> S[po.service / candidates.service]
  S --> DB[(PostgreSQL via Prisma)]
  H --> A[activity log]
  S -->|Response schema parse| H
  H -->|sendSuccess| C
```

- Route memiliki schema turunan lokal non-exported untuk tiap operasi.
- Controller mengambil hasil validasi, aktor, memanggil service, menulis activity log pada mutasi, lalu `sendSuccess`.
- Hanya service melakukan logika domain dan mengimpor `config/prisma`.
- Helper kalkulasi/locking/mapping tetap private di service yang menggunakannya; tidak dibuat repository atau layer tambahan.

### 3.2 Target tree shared: move/merge/delete

```text
packages/shared/src/purchase/po/
├── po.schema.ts                         # KEEP+EDIT; SSOT PO, helper numerik dipindah ke sini
├── po.schema.test.ts                    # KEEP+EDIT; precision/contract regression
└── candidates/
    ├── candidates.schema.ts             # NEW hasil merge seluruh kontrak candidate/compare
    └── candidates.schema.test.ts        # NEW hasil merge seluruh test candidate/compare
```

Perubahan atomik:

- **MOVE/MERGE** isi `candidates.schema.ts`, `candidates/bucket.schema.ts`, dan `candidates/action.schema.ts` ke `candidates/candidates.schema.ts`.
- **MOVE/MERGE** kontrak supplier comparison dari `suppliers.schema.ts` ke schema candidate yang sama; comparison adalah bagian dari flow candidate, bukan feature mandiri.
- **MOVE/MERGE** seluruh test candidate dan supplier comparison lama ke `candidates/candidates.schema.test.ts`.
- **DELETE** `candidates/fragrance.schema.ts`, `candidates/general-local.schema.ts`, dan `candidates/general-import.schema.ts` karena hanya re-export kategori.
- **DELETE** `po.helpers.ts` setelah `PurchaseQuantitySchema`, `PurchaseExchangeRateSchema`, dan `PurchasePercentSchema` dipindah ke `po.schema.ts`.
- **DELETE** `suppliers.schema.ts` dan `suppliers.schema.test.ts` setelah merge.
- **DELETE** `open-lines.schema.ts`, `open-lines.schema.test.ts`, `open-by-rm.schema.ts`, dan `open-by-rm.schema.test.ts`; tidak memindahkan bentuk Open ke `po.schema.ts`.
- Semua import `@erp/shared/purchase/po/...` diperbarui dalam commit yang sama agar tidak ada intermediate broken import.

### 3.3 Target tree backend

```text
apps/api/src/modules/application/purchase/po/
├── po.schema.ts                         # re-export @erp/shared/purchase/po/po.schema saja
├── po.service.ts                        # satu core service PO; functional exports
├── po.controller.ts                     # handler PO tipis
├── po.route.ts                          # endpoint PO + mount receipt/candidates + tombstone
├── candidates/
│   ├── candidates.schema.ts             # re-export shared candidates schema saja
│   ├── candidates.service.ts            # merge bucket + scope + supplier compare + add-to-draft
│   ├── candidates.controller.ts         # handler ketiga kategori
│   └── candidates.route.ts              # route ketiga kategori
└── receipt/
    ├── receipt.schema.ts                # KEEP
    ├── receipt.service.ts               # KEEP
    ├── receipt.controller.ts            # KEEP
    └── receipt.route.ts                 # KEEP
```

Penghapusan backend:

- **DELETE** seluruh `open-lines/` dan `open-by-rm/`.
- **MERGE+DELETE** `candidates/candidates.bucket.service.ts`, `candidate-draft.service.ts`, folder `candidates/fragrance/`, `candidates/general-local/`, `candidates/general-import/`, serta folder `suppliers/` ke empat file `candidates/*` target.
- **KEEP** satu `po.service.ts`; kalkulasi, lock helper, dan mapper yang hanya dipakai core PO tetap private di file itu, tanpa membentuk repository/service tambahan.
- `po.schema.ts` dan `candidates.schema.ts` backend tidak mendefinisikan wire `z.object`; hanya re-export shared.

## 4. Database

**Tidak ada perubahan database dan tidak ada migration.** Semua tabel, kolom Decimal, FK, index, status, version, snapshot, allocations, charges, dan payment terms tetap. Refactor mengubah batas module/import dan guard aplikasi saja. Karena tidak ada predicate/order/join baru, tidak ada index baru dan `prisma generate` tidak diperlukan.

## 5. Kontrak schema dan DTO

### 5.1 PO contract

`po.schema.ts` tetap mengekspor empat base pair bila relevan:

- `RequestPurchaseOrderSchema` + `RequestPurchaseOrderDTO` (`z.input` untuk JSON wire);
- `ResponsePurchaseOrderSchema` + `ResponsePurchaseOrderDTO` (`z.infer`);
- `QueryPurchaseOrderSchema` + `QueryPurchaseOrderDTO` (`z.infer`);
- `ParamPurchaseOrderSchema` + `ParamPurchaseOrderDTO` (`z.infer`).

Schema pay/operation yang benar-benar divalidasi route boleh tetap memiliki pasangan schema/DTO sesuai kontrak aktual, tetapi tidak boleh mengekspor variasi create/update/Draft dari base request. List memakai `PaginatedResponse<ResponsePurchaseOrderDTO, QueryPurchaseOrderDTO>` di consumer, bukan list schema baru.

Route menurunkan schema create, replace, financials, amend, cancel, version, dan slug secara lokal dengan `.pick()`, `.required()`, `.extend()`, atau `.superRefine()`. Konstanta itu tidak diekspor. Controller dan service menuliskan signature consumer secara inline dari base schema, yaitu `z.output<typeof RequestPurchaseOrderSchema>` yang diperketat inline dengan `Required<Pick<...>>`/`Pick<...>` sesuai operasi. Tidak ada alias untuk hasil derivasi tersebut. **Dilarang** memberi nama `DraftItemInput`, `PurchaseOrderDraftInput`, `DraftInput`, `DraftDTO`, atau alias turunan setara, dan dilarang menyalin field Draft dalam `z.object` kedua.

### 5.2 Candidate contract

`candidates/candidates.schema.ts` mengonsolidasikan:

- query bulan/tahun;
- response candidate;
- response bucket beserta supplier comparison;
- param `rm_slug`;
- request add-to-draft discriminated by currency.

Kategori `FRAGRANCE | LOCAL | IMPORT` tetap berasal dari enum/shared value dan dipakai route/service sebagai scope; tidak ada schema file per kategori. JSON request memakai strict number/boolean, URL memakai `zQueryNumber`, tanggal response/request memakai `zDate`, dan tidak ada `z.coerce.*`.

### 5.3 Helper dan precision

- `PurchaseQuantitySchema`: `0.01..1_000_000_000`, maksimum 2 desimal.
- `PurchaseExchangeRateSchema`: `0.000001..1_000_000`, maksimum 6 desimal.
- `PurchasePercentSchema`: `0.01..100`, maksimum 2 desimal.
- Precision percent memakai pemeriksaan toleransi terhadap `Math.round(value * 100)`, konsisten dengan quantity; ekspresi `Number.isInteger(Math.round(...))` dilarang karena tidak memvalidasi jumlah desimal.
- Jumlah payment terms tetap tepat 10000 basis points; termin terakhir tetap menyerap sisa pembulatan. Dua aturan ini tidak saling menggantikan.

## 6. Service responsibilities dan pseudoflow

### 6.1 Tanggung jawab

| Unit | Tanggung jawab |
|---|---|
| `po.service.ts` | list/detail/supplier-options; create/replace/financials/delete Draft; publish/amend/cancel/pay; private helper kalkulasi Decimal, mapper, lock; orchestration transaction dan permission kategori |
| `candidates.service.ts` | list bucket, compare supplier, candidate scope assertion, advisory lock supplier, add/merge ke Draft melalui public PO service boundary |

Tidak ada cross-feature service import. Candidate adalah sub-feature PO dan hanya boleh memanggil public function `po.service.ts`; core PO tidak mengimpor candidate service.

### 6.2 Create Draft

```text
parse route payload
→ validasi po_date bukan sebelum bulan berjalan
→ $transaction
  → lock supplier
  → supplier aktif/not found
  → derive kategori dari supplier, lalu cek write permission
  → lock RM terurut dan supplier-material
  → resolve currency/rate server-authoritative
  → validasi BR-1, BR-3..BR-6, BR-8..BR-10
  → hitung source + subtotal + charge + terms
  → tolak total_amount atau total_amount_idr > 90_000_000_000_000,00
  → tulis PO + item + allocation + charge + term + optional master-price sync
→ parse response detail
```

Semua write lintas tabel berada dalam satu transaction. Permission kategori diperiksa setelah supplier terkunci agar payload tidak dapat mengklaim kategori.

### 6.3 Replace Draft

```text
$transaction
→ lock PO+supplier → permission write → status DRAFT → expected_version
→ jika ada legacy payment term PAID: 422 sebelum delete/write apa pun
→ lock resource baru dengan urutan supplier lalu RM terurut
→ jalankan ulang guard create, BR-1 mengecualikan PO sendiri
→ hitung ulang source/financial/90T
→ replace item+allocation+charge+term atomik; optional sync master price
→ increment version
```

Semantik tetap full replacement. Candidate add pada draft yang sudah ada melewati flow ini dan mempertahankan charges/payment-term yang ada; akibatnya legacy PAID Draft juga ditolak atomik.

### 6.4 Update Draft financials

```text
$transaction
→ lock PO+supplier → permission write → status DRAFT → expected_version
→ baca term existing; jika ada PAID: 422 sebelum delete/write
→ resolve bagian yang tidak dikirim dari nilai tersimpan
→ hitung ulang charge, total, 90T, dan semua nominal term
→ replace charge+term berpasangan → update total → increment version
```

Payload wajib membawa minimal `charges` atau `payment_terms`. Mengubah charge saja tetap menghitung ulang nominal terms.

### 6.5 Delete Draft

```text
$transaction
→ lock PO+supplier → permission delete → status DRAFT → expected_version
→ jika ada legacy payment term PAID: 422 untuk mencegah hilangnya bukti pembayaran
→ hard-delete children dan PO sesuai FK/cascade yang sudah ada
```

Tidak ada timeline karena Draft belum menjadi komitmen. P2025/P2002 pada single mutation dipetakan melalui helper Prisma project bila tidak dijamin lock/invarian.

### 6.6 Candidates

```text
list/compare:
route exact category permission → transaction/read snapshot
→ RM aktif + tepat satu preferred supplier aktif dalam bucket
→ query typed/batched → response parse

add-to-draft:
route exact write permission → advisory transaction lock per supplier (timeout 30s)
→ assert candidate dan selected supplier dalam bucket
→ cari Draft terbaru supplier
→ createDraft bila tidak ada; replaceDraft bila ada
→ release lock otomatis/finally → response parse
```

Tidak ada loop-`await`; query raw menggunakan tagged `Prisma.sql` dengan explicit row type. Timeout/lock failure menjadi 409. Candidate yang tidak memenuhi scope tetap 403 agar tidak membocorkan detail kandidat lintas bucket.

### 6.7 Pay dan legacy DRAFT

Urutan `payPurchaseOrderPaymentTerm` target:

```text
lock PO+supplier
→ derive kategori dan cek pay permission
→ jika status DRAFT: 422 (tidak ada mutation/version increment/timeline)
→ expected_version
→ term ditemukan
→ term belum PAID
→ update term + payment status + version + timeline dalam satu transaction
```

Error DRAFT: `ValidationError`, kode HTTP 422, pesan stabil `Termin Purchase Order DRAFT tidak dapat dibayar`. Perilaku ORDERED/PARTIALLY_RECEIVED/RECEIVED/CANCELLED tetap seperti sebelumnya. Legacy DRAFT dengan term PAID dapat dipublish tanpa mengubah term; setelah bukan DRAFT, lifecycle payment normal berlaku. Replace, financials, candidate-add-via-replace, dan delete menolaknya atomik agar data PAID tidak terhapus.

## 7. Concurrency, uang, dan urutan authorization

- Semua mutasi existing tetap membawa `expected_version`; mismatch memakai satu kode target `STALE_PURCHASE_ORDER_VERSION` dan HTTP 409.
- Lock order: PO+supplier → item PO → RM terurut → stock rows → Work Order (publish) → sequence paling akhir. Create tanpa PO dimulai dari supplier lalu RM terurut.
- Candidate add memakai PostgreSQL advisory transaction lock per supplier, timeout 30 detik.
- BR-1 dan allocation overflow dicek di dalam transaction/di bawah lock; race tidak diselesaikan dengan pre-check di luar transaction.
- Semua financial math memakai `Prisma.Decimal`, pembulatan 2 digit `ROUND_HALF_UP` pada langkah agregasi, dan batas maksimum `90_000_000_000_000.00` untuk total currency maupun IDR.
- Route memberi coarse permission gate untuk autentikasi/aksi; service selalu menurunkan kategori dari supplier terkunci lalu memeriksa exact category permission sebelum business mutation. `is_system` tetap bypass melalui middleware/helper resmi.
- Urutan error mutasi Draft: schema (400) → auth token/account (401) → coarse RBAC (403) → lock/not-found (404) → exact category RBAC (403) → status/business guard (422) → version (409). Create tanpa target PO menjalankan validasi tanggal sebelum transaction, lalu supplier not-found dan exact category permission di bawah lock. Tidak ada write sebelum seluruh guard operasi lulus.

## 8. Controller dan routes

### 8.1 Aturan controller

- Controller tipis: `getValidated` → actor/email → service → `logActivity` untuk mutation → `sendSuccess`.
- POST add/create memakai activity `CREATE`; PUT/PATCH memakai `UPDATE`; DELETE memakai `DELETE`. GET tidak dilog.
- Create Draft dan add candidate mengembalikan 201; semua read/update/delete sinkron mengembalikan 200.
- Tidak memakai `c.json`, business logic, Prisma, atau named derivative Draft type.

### 8.2 Endpoint matrix target

Base path: `/api/app/purchase/po`.

| Method | Path | Validasi / permission route | Service guard utama | Success |
|---|---|---|---|---:|
| GET | `/` | query PO; any category `read` | hasil difilter kategori readable; generic list termasuk filter `status=DRAFT` | 200 |
| GET | `/supplier-options` | query category; exact/any `write` | supplier aktif dan kategori cocok | 200 |
| GET | `/candidates/fragrance` | query candidate; fragrance `write` | exact candidate scope | 200 |
| GET | `/candidates/fragrance/:rm_slug/suppliers` | param; fragrance `write` | exact candidate scope | 200 |
| POST | `/candidates/fragrance/:rm_slug/add-to-draft` | param+JSON; fragrance `write` | lock supplier + create/replace | 201 |
| GET | `/candidates/general/local` | query; local `write` | exact candidate scope | 200 |
| GET | `/candidates/general/local/:rm_slug/suppliers` | param; local `write` | exact candidate scope | 200 |
| POST | `/candidates/general/local/:rm_slug/add-to-draft` | param+JSON; local `write` | lock supplier + create/replace | 201 |
| GET | `/candidates/general/import` | query; import `write` | exact candidate scope | 200 |
| GET | `/candidates/general/import/:rm_slug/suppliers` | param; import `write` | exact candidate scope | 200 |
| POST | `/candidates/general/import/:rm_slug/add-to-draft` | param+JSON; import `write` | lock supplier + create/replace | 201 |
| GET | `/candidates` | tombstone route-only | selalu not-found | 404 |
| GET | `/open-lines` | tombstone route-only, tanpa Open schema/service/controller | selalu not-found | 404 |
| GET | `/open/by-rm/:rm_slug` | tombstone route-only, tanpa Open schema/service/controller | selalu not-found | 404 |
| POST | `/` | create schema; any category `write` | exact category setelah supplier lock | 201 |
| PATCH | `/:slug/order` | slug+version; any category `order` | exact order/status/version | 200 |
| PATCH | `/:slug/payment-terms/:term_slug/pay` | params+pay JSON; any category `pay` | exact pay; DRAFT 422 | 200 |
| PATCH | `/:slug/amend` | slug+amend JSON; any category `order` | exact order + paid term locks | 200 |
| PATCH | `/:slug/cancel` | slug+cancel JSON; any category `order` | exact order + cancellation invariants | 200 |
| GET | `/:slug` | slug; any category `read` | exact category read | 200 |
| PUT | `/:slug` | slug+replace JSON; any category `write` | exact write + DRAFT/version | 200 |
| PATCH | `/:slug/financials` | slug+financial JSON; any category `write` | exact write + DRAFT/version | 200 |
| DELETE | `/:slug` | slug+version JSON; any category `delete` | exact delete + DRAFT/version | 200 |

Receipt/reversal routes tetap mounted sebelum dynamic `/:slug` dan tidak berubah.

### 8.3 Ordering

Urutan registrasi wajib: `/supplier-options` → receipt specific routes → seluruh `/candidates/**` → tombstone `/candidates`, `/open-lines`, `/open/by-rm/:rm_slug` → POST `/` → seluruh `/:slug/<action>` → GET/PUT/PATCH/DELETE `/:slug`. Tombstone harus berada sebelum `/:slug` agar URL lama tidak dianggap slug PO dan tidak berubah menjadi 403/400.

PO kategori frontend `/purchase/po/fragrance|import|local` tetap dapat memakai **GET PO generik** dengan query kategori/status; tidak ada endpoint Open pengganti.

## 9. Error contract

| Kondisi | HTTP | Kode/pesan kontrak |
|---|---:|---|
| Body/query/param tidak lolos Zod, termasuk persen >2 desimal | 400 | schema validation detail |
| Tidak ada/invalid token atau akun tidak aktif | 401 | kontrak auth global |
| Permission route/exact kategori tidak dimiliki | 403 | `Permission required: <key>`; candidate scope memakai pesan forbidden stabil |
| PO/supplier/RM/term target tidak ada atau tidak terlihat menurut kebijakan existing | 404 | existing not-found error (`PURCHASE_PO_NOT_FOUND` untuk PO) |
| Tombstone `/candidates`, `/open-lines`, `/open/by-rm/:rm_slug` | 404 | route `notFound`; tanpa service lookup |
| `expected_version` basi | 409 | `STALE_PURCHASE_ORDER_VERSION` |
| Advisory lock candidate timeout/conflict | 409 | lock conflict project standard |
| Alokasi WO lintas PO melebihi approved qty | 409 | `WORK_ORDER_ALLOCATION_OVERFLOW` |
| DRAFT dibayar | 422 | `Termin Purchase Order DRAFT tidak dapat dibayar` |
| Legacy DRAFT memiliki term PAID dan operasi akan mengubah/menghapus term | 422 | `Termin PAID pada Purchase Order DRAFT harus diselesaikan sebelum draft diubah` |
| Status salah, tanggal lampau, mismatch qty, override/sync invalid, total >90T, atau business guard lain | 422 | `ValidationError` bahasa Indonesia |
| Duplicate Prisma P2002 | 400 | mapper Prisma project standard |
| Resource hilang pada single mutation P2025 | 404 | mapper Prisma project standard |
| Sukses create/add candidate | 201 | `sendSuccess` |
| Sukses read/update/delete sinkron | 200 | `sendSuccess` |

Service tidak melempar 500 secara manual. Unhandled invariant/internal failure ditangani global error handler.

## 10. Penghapusan Open dan kompatibilitas

`open-lines` dan `open-by-rm` dihapus sebagai fitur, bukan diganti nama atau digabung ke PO:

- tidak ada shared Open schema/DTO/test;
- tidak ada backend Open schema/service/controller;
- tidak ada query raw Open atau export function Open;
- route lama hanya memiliki tombstone 404 eksplisit;
- test perilaku/query Open dihapus, diganti dua integration assertion tombstone;
- generic PO list/detail tetap tersedia dan tidak berubah menjadi Open contract;
- penghapusan frontend consumer/UI/redirect yang telah disetujui adalah pekerjaan spec frontend masa depan, bukan task backend ini.

Tombstone dipertahankan selama satu release kompatibilitas minimum. Penghapusannya kelak memerlukan bukti tidak ada client yang memanggil URL lama; sampai saat itu biaya dua route statis lebih kecil daripada fallback dinamis yang ambigu.

## 11. Strategi testing (untuk implementation plan nanti)

TDD: tulis/ubah test agar gagal terhadap source sekarang, lalu implementasi minimum. Backend memakai Bun test, real PostgreSQL test DB, real Redis, fixture prefix unik, `TEST_SUPERADMIN_ID`/`TEST_STAFF_ID`, dan `app.request()`; Prisma tidak di-mock.

### 11.1 KEEP / EDIT / DELETE

| Klasifikasi | Target |
|---|---|
| KEEP | database hardening tests; receipt/reversal tests; lifecycle tests publish/amend/cancel yang tidak terkena kontrak |
| EDIT | `po.schema.test.ts`; `po.service.test.ts`; `po.charges.test.ts`; `po.payment-terms.test.ts`; `po.routes.test.ts`; candidate dan supplier-comparison schema/service/route tests setelah merge/import path |
| DELETE | shared `open-lines.schema.test.ts`, `open-by-rm.schema.test.ts`; backend `open-lines/open-lines.service.test.ts`, `open-by-rm/open-by-rm.service.test.ts`; assertion Open payload di route tests |
| ADD | dua tombstone route cases di `po.routes.test.ts`; focused percent precision cases; legacy paid-Draft mutation/pay cases; import-boundary architecture assertions bila gate existing belum mencakupnya |

### 11.2 Skenario wajib

- Percent menerima `0.01`, `33.33`, `100.00`; menolak `0.001`, `33.333`, dan floating value yang nyata-nyata >2 desimal.
- Jumlah term tepat 100% tetap wajib; termin terakhir menyerap residue pembulatan.
- Create/replace/financials menghitung currency+IDR dan menolak salah satu total di atas 90T dengan 422; tepat batas diterima.
- Create/replace menjaga BR-1, BR-3–BR-10; replace mengecualikan PO sendiri.
- Candidate tiga bucket: 200 happy path, 403 tanpa exact permission/scope, comparison terurut, add create/merge 201, dua parallel add satu supplier menghasilkan satu Draft.
- Replace/financials/candidate-add/delete terhadap legacy PAID Draft gagal 422 dan snapshot seluruh PO/children/version tetap identik.
- Pay DRAFT gagal 422 tanpa perubahan term/payment status/version/timeline; pay non-DRAFT tetap 200; already paid tetap 422.
- Stale mutation 409 dan exact code tunggal.
- Route mutasi: tanpa token 401; non-system tanpa permission 403; `is_system` bypass; status success 200/201 tepat.
- GET `/open-lines` dan GET `/open/by-rm/:rm_slug` selalu 404, termasuk token tanpa read permission, membuktikan tombstone tidak jatuh ke `/:slug` atau Open authorization.
- GET `/` generic tetap dapat memfilter category/status dan tidak kehilangan behavior list PO.

## 12. Security

- `requireActive`/authentication global tetap gate pertama; setiap route aktif memiliki RBAC eksplisit.
- Coarse `requireAnyPerm` tidak dianggap cukup: service mengotorisasi exact kategori dari supplier yang telah dikunci.
- Candidate route memakai exact category `write`; invalid/cross-bucket RM tidak membocorkan supplier dan tetap 403.
- Tombstone tidak melakukan DB lookup dan tidak membeberkan keberadaan RM/PO.
- Semua raw SQL tagged/parameterized, dynamic identifier hanya whitelist, row type eksplisit, dan LIKE wildcard di-escape.
- Tidak ada `any`, `as any`, lazy `unknown`, bare `Function`, double assertion di module, atau response return type `unknown`.
- Semua mutasi lintas tabel atomik; activity log hanya setelah service sukses sehingga failure/replay tidak membuat log palsu.
- Batas array, string, numeric precision, 90T, dan strict schema tetap trust-boundary controls.

## 13. Migration, rollout, dan monorepo flow — BACKEND ONLY

1. **Shared contract commit terlebih dahulu:** lakukan merge/move schema candidate, helper relocation, precision fix, hapus Open contract, dan ubah semua import shared secara atomik; verifikasi shared gate.
2. **Backend track setelah shared commit:** refactor helper/service, gabungkan candidate backend, ubah controller/routes, hapus Open implementation, lalu test/security/review gate.
3. **Tidak ada DB migration/deploy step:** schema dan data tidak berubah; rollback adalah rollback commit aplikasi/shared.
4. **Import path bersifat breaking pada source monorepo:** seluruh consumer dalam repo harus berpindah pada commit yang sama dengan file move/delete. Tidak ada compatibility re-export karena target justru menghapus barrel duplikat.
5. **Frontend tidak dimulai oleh spec ini:** menurut flow monorepo, FE secara teknis dapat mulai setelah shared contract commit, tetapi keputusan proyek saat ini menundanya. Redirect lama, penghapusan Open UI, dan halaman kategori generic PO masuk spec/plan frontend terpisah dan tidak boleh terselip di implementation plan backend.

## 14. SOP Compliance — backend

| Rule (ID) | Applies? | Pemenuhan desain |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | Base wire PO dan candidate hanya di shared; BE schema hanya re-export. Route derivative tidak menyalin field wire. |
| Schema 4-pair + Iron Law (R005) | yes | Base Request/Response/Query/Param memakai pasangan DTO yang benar; tidak ada create/update/Draft named derivative atau list schema. Consumer memakai derivasi dan `z.output` inline. |
| Mutation handler `logActivity` (R002) | yes | Semua POST/PUT/PATCH/DELETE log setelah service success; GET/tombstone tidak log. |
| ≥2 mutations → `$transaction` (R003) | yes | Create/replace/financials/delete/candidate orchestration dan lifecycle multi-write tetap atomik. |
| Single mutation try/catch (R007) | yes | P2025/P2002 dipetakan helper project bila lock/invarian tidak menjamin hasil; justifikasi invariant wajib dekat operasi bila catch tidak diperlukan. |
| `ApiResponse` not `c.json` (R004) | yes | Controller memakai named `sendSuccess`; tombstone memakai mekanisme `notFound` route dan bukan success response. |
| Route default export (R006) | yes | `po.route.ts`, `candidates.route.ts`, dan receipt route default-export Hono instance. |
| DB-isolation — only service touches prisma (D1) | yes | Controller/route/schema tidak mengimpor Prisma client; query dan private helper DB hanya di service. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | Struktur suffix canonical, tanpa repository; route → controller → service → schema; candidate sub-feature memanggil core PO satu arah; `src/lib` global tidak disentuh. |
| Index design (backend-database) | N/A | Tidak ada kolom, predicate, order, join, atau database migration baru. |
| Raw SQL safety (backend-service §B) | yes | Existing query yang dipertahankan memakai `Prisma.sql`, row type eksplisit, whitelist, batched query, dan transaction bila multi-write; query Open dihapus. |
| HTTP status codes (backend-controller-routes) | yes | Schema 400, auth 401/403, not-found/tombstone 404, stale/lock 409, business 422, create 201, read/update/delete 200. Tidak ada async 202. |
| Type safety — no any, `Record<string, any>`, bare `Function` (R001) | yes | Semua tx `Prisma.TransactionClient`, raw rows typed, catch narrowed, output exported spesifik; tidak ada forced/lazy escape hatch. |
| No `z.coerce.*` — strict contract + shared validated boundary helpers (R009/F007) | yes | JSON strict; URL memakai `zQueryNumber`; tanggal memakai `zDate`; precision diperketat tanpa coercion. |
| Testing — unit + integration (backend-testing) | yes | TDD service/business/race test dan route `app.request()` memakai real DB/Redis serta status eksplisit. |
| Import pipeline (backend-import-pipeline) | N/A | Tidak ada upload, BullMQ, Redis import lock, atau worker. Candidate advisory DB lock bukan import pipeline. |
| Export CSV (backend-export-csv) | N/A | Tidak ada endpoint export atau format file. |

### 14.1 Relevant skill gates

| Gate | Pemenuhan |
|---|---|
| `backend-dev-flow` | Urutan shared schema → service → controller/routes → testing; database dinyatakan no-change. |
| `backend-database` | No-change/no-migration dan tidak ada kebutuhan index baru dinyatakan eksplisit. |
| `backend-schema-dto` | Shared SSOT, strict boundary, 4-pair conditional, no named derivatives, no `z.coerce.*`. |
| `backend-service` | Functional exports, Prisma isolation, transactions, typed raw SQL, anti-N+1/TOCTOU, lock order. |
| `backend-controller-routes` | Thin handlers, validate middleware, ordering specific-before-dynamic, status, logging, default exports. |
| `backend-type-safety` | Larangan `any`/lazy `unknown`/unsafe cast dan concrete exported return types. |
| `backend-testing` | Bun TDD, real DB/Redis, service + route integration, race/auth/status coverage. |
| `rbac-permissions` | Registry key existing, exact route/service category gate, 401/403 fixtures dengan `is_system: false`. |
| `backend-security-review` | Wajib dijalankan setelah implementasi dan sebelum commit implementasi. |
| `backend-import-pipeline` / `backend-export-csv` / `backend-sheet-sync` | N/A: scope tidak memiliki import, export, atau Google Sheets sync. |

### 14.2 Frontend SOP

| Rule (ID) | Applies? | Alasan |
|---|---|---|
| Type safety (F001) | N/A | Tidak ada TypeScript frontend yang dirancang/diubah. |
| Return type `unknown` (F006) | N/A | Tidak ada frontend service/hook dalam scope. |
| Mutation-hook naming (F002) | N/A | Tidak ada hook dalam scope. |
| Component ≤400 lines (F003, advisory) | N/A | Tidak ada component dalam scope. |
| Explicit `useMutation` generic (F004) | N/A | Tidak ada mutation hook dalam scope. |
| No schema mirror (F005, blocking) | N/A untuk implementasi FE | Shared tetap SSOT; frontend masa depan wajib import langsung dari `@erp/shared`. |
| No `z.coerce.*` (F007, blocking) | N/A untuk implementasi FE | Shared target tidak memakai coercion; konversi form frontend dibahas di spec FE nanti. |
| No cross-feature service import (FS1) | N/A | Tidak ada frontend service dalam scope. |
| Layer direction (FL1–FL3) | N/A | Tidak ada struktur frontend yang dirancang/diubah. |
| Leaf-prefix naming (FN1) | N/A | Tidak ada file frontend baru/rename. |

Implementasi redirect/page/UI frontend yang telah disetujui tetap dependency tertunda, bukan task tersirat.

## 15. Kriteria selesai desain

- Dokumen membedakan target backend yang disetujui dari non-goals/frontend tertunda.
- Tidak ada keputusan terbuka, placeholder, atau named replacement untuk Draft input/DTO.
- Target tree dan daftar move/merge/delete eksplisit.
- Endpoint, status, RBAC, ordering, logging, errors, transaction, lock, 90T, legacy Draft, tombstone, dan testing dapat langsung diturunkan menjadi implementation plan backend.
- Penulisan implementation plan menunggu review dan persetujuan user atas file ini.
