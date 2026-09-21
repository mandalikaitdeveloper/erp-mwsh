# Desain Refactor Frontend Purchase PO

**Status:** desain frontend disetujui; implementation plan telah ditulis dan dikoreksi berdasarkan review SOP pra-eksekusi

**Tanggal:** 2026-09-08

**Branch:** `feature/purchase-module-remediation`

**Ruang lingkup:** dokumentasi desain saja; tidak mengizinkan implementasi frontend, shared, backend, database, atau test

## 1. Konteks dan sumber kebenaran

Backend Purchase PO telah selesai diremediasi dan bersih berdasarkan:

- [`2026-09-07-purchase-po-draft-backend-refactor-design.md`](./2026-09-07-purchase-po-draft-backend-refactor-design.md);
- [`2026-09-07-purchase-po-draft-backend-refactor.md`](../plans/2026-09-07-purchase-po-draft-backend-refactor.md);
- [`docs/App/purchase/PRD.md`](../../App/purchase/PRD.md), khususnya kategori turunan supplier, lifecycle, RBAC, uang, dan kemampuan list generik;
- [`docs/App/purchase/business-flow.md`](../../App/purchase/business-flow.md), khususnya Candidates → Draft, status, guard, receipt, dan pandangan operasional;
- [`docs/conventions/frontend-sop-design-rules.md`](../../conventions/frontend-sop-design-rules.md).

Fase backend sengaja mempertahankan schema Open dan compatibility shim candidate/supplier di `@erp/shared` karena frontend masih mengimpornya. Fase frontend ini menutup compatibility window tersebut.

### 1.1 Incompatibility saat ini

Backend telah memensiunkan `GET /purchase/po/open-lines` dan `GET /purchase/po/open/by-rm/:rm_slug`; keduanya sekarang tombstone 404. Frontend masih:

- memanggil keduanya melalui `po.service.ts`;
- memiliki key/factory/hook Open di `po.queries.ts` dan `use.po.ts`;
- membuat tiga route `/purchase/po/{category}` mem-prefetch `poQueries.openLines`;
- merender tabel/card Open khusus;
- membuka `OpenPoDialog` dari Forecast RM;
- mengimpor schema Open dan compatibility shim shared lama.

Akibatnya halaman PO lifecycle dan dialog Forecast dapat gagal deterministik walau backend sehat. Ini incompatibility kontrak, bukan alasan membuat endpoint Open baru.

## 2. Keputusan pendekatan

### 2.1 Pendekatan A — remediasi target atomik

Implementasi memakai **Approach A**: ganti consumer Open dengan API list PO generik, rapikan boundary shared yang tertunda, dan pertahankan komponen lifecycle yang masih benar. Migrasi frontend boleh terdiri dari beberapa commit hijau selama export/schema Open masih menjadi shim; commit penghapusan terakhir bersifat atomik hanya untuk semua import tersisa yang bergantung pada file yang dihapus dan penghapusan fisik file tersebut.

Pendekatan ini dipilih karena paling kecil yang menutup mismatch nyata. Tidak dibuat abstraction/list framework baru dan tidak dilakukan broad lifecycle rewrite.

### 2.2 Tujuan

1. Enam halaman kategori memakai satu kontrak/list PO canonical.
2. Draft tetap dipaksa `DRAFT`; halaman lifecycle menampilkan satu status non-Draft pada satu waktu, default `ORDERED`.
3. Semua consumer Open lama, UI Open khusus, dan Forecast Open dialog hilang.
4. Candidates Draft tetap tersedia dan memakai schema candidate canonical.
5. Form hanya memiliki representasi lokal untuk kebutuhan edit, lalu mengubahnya eksplisit ke wire DTO dan memvalidasi dengan shared schema.
6. Detail `CANCELLED` menjadi ringkas dan tidak menawarkan operasi/print.
7. RBAC kategori dan aksi tetap sama; backend tetap security boundary.
8. Compatibility schema/shim shared yang tidak lagi dibutuhkan dihapus fisik pada integrasi yang sama.

### 2.3 Non-goals

- Tidak mengubah backend, endpoint, database, Prisma, migration, seed, atau permission registry.
- Tidak mengubah behavior/API/service/route/database backend. Perubahan backend yang diizinkan hanya penggantian import/re-export schema compatibility dan test import/expectation arsitektur yang diperlukan saat integrasi shared; tidak ada perubahan executable behavior.
- Tidak mendesain ulang receipt, reversal, payment, publish/order, amend, cancel, atau aturan bisnis PO.
- Tidak menambah status-array API; tepat satu `status` dikirim pada list lifecycle.
- Tidak membuat kembali Open-lines/Open-by-RM dalam bentuk lain.
- Tidak membuat visual companion atau mockup terpisah.
- Tidak melakukan full component decomposition. `po-editor.tsx` hanya dipecah bila setelah perubahan tetap melebihi 400 baris.
- Dokumen ini tetap artefak desain dan bukan izin implementasi; implementation plan adalah artefak terpisah yang sudah committed dan mengikuti desain ini.

## 3. Arsitektur current dan target

### 3.1 Route tree saat ini

```text
apps/web/src/app/(application)/purchase/
├── draft/
│   ├── index.tsx                         # redirect langsung /purchase/po
│   ├── fragrance/index.tsx               # list canonical, status DRAFT
│   ├── import/index.tsx                  # list canonical, status DRAFT
│   └── local/index.tsx                   # list canonical, status DRAFT
└── po/
    ├── index.tsx                         # redirect ke kategori PO pertama terbaca
    ├── create.tsx                        # redirect /purchase/po
    ├── fragrance/index.tsx               # Open-lines endpoint
    ├── import/index.tsx                  # Open-lines endpoint
    ├── local/index.tsx                   # Open-lines endpoint
    └── $slug/{index.tsx,edit.tsx}         # detail/edit canonical
```

### 3.2 Route tree target

```text
apps/web/src/app/(application)/purchase/
├── draft/
│   ├── index.tsx                         # legacy landing → first readable Draft; fallback /purchase/po
│   ├── fragrance/index.tsx               # category FRAGRANCE + forced status DRAFT
│   ├── import/index.tsx                  # category IMPORT + forced status DRAFT
│   └── local/index.tsx                   # category LOCAL + forced status DRAFT
└── po/
    ├── index.tsx                         # category lifecycle landing; first readable FRAGRANCE→IMPORT→LOCAL, fallback /
    ├── create.tsx                        # legacy create → first readable Draft; fallback /purchase/po
    ├── fragrance/index.tsx               # canonical list, one non-Draft status
    ├── import/index.tsx                  # canonical list, one non-Draft status
    ├── local/index.tsx                   # canonical list, one non-Draft status
    └── $slug/{index.tsx,edit.tsx}         # canonical detail/edit
├── candidates/
│   ├── fragrance/index.tsx               # legacy → /purchase/draft/fragrance
│   ├── general-import/index.tsx           # legacy → /purchase/draft/import
│   └── general-local/index.tsx            # legacy → /purchase/draft/local
```

Enam route kategori yang menjadi target fungsional tepat:

1. `/purchase/draft/fragrance`
2. `/purchase/draft/import`
3. `/purchase/draft/local`
4. `/purchase/po/fragrance`
5. `/purchase/po/import`
6. `/purchase/po/local`

### 3.3 Feature tree saat ini

```text
apps/web/src/features/purchase/po/
├── po.service.ts                         # canonical + openByRm + listOpenLines
├── po.queries.ts                         # canonical + Open factories/types
├── use.po.ts                             # canonical + Open hooks/types
├── po-permissions.ts
├── candidates/{candidates.service.ts,candidates.queries.ts,use.candidates.ts,components/**}
├── receipt/{receipt.service.ts,use.receipt.ts,components/**}
└── components/
    ├── {draft-route,open-route}.tsx
    ├── index.tsx                         # dispatcher document/Open
    ├── po-{open-lines-table,open-lines-card,open-lines-eta}.ts(x)
    ├── po-{list-table,list-card,detail,detail-page,edit,print,...}.ts(x)
    ├── actions/**
    └── form/{po.form.schema.ts,po-editor.tsx,...}

apps/web/src/features/forecast/rm/components/
├── index.tsx                             # state/callback Open PO
├── open-po-dialog.tsx
└── planning-columns.tsx                  # quantity menjadi tombol dialog
```

### 3.4 Feature tree target

```text
apps/web/src/features/purchase/po/
├── po.service.ts                         # list/detail/supplier options + existing mutations saja
├── po.queries.ts                         # canonical PO read factories saja
├── use.po.ts                             # five-way PO hooks + discriminated table state
├── po-permissions.ts                     # category routes/RBAC helpers
├── candidates/
│   ├── candidates.service.ts             # scoped endpoint functions, canonical imports
│   ├── candidates.queries.ts             # category factory + supplier factory
│   ├── use.candidates.ts                 # read/action hooks; skipToken untuk nullable slug
│   └── components/**                     # KEEP candidates Draft UI
├── receipt/**                            # KEEP existing receipt behavior
└── components/
    ├── {draft-route,lifecycle-route}.tsx  # thin route adapters; no open-route
    ├── index.tsx                         # shared generic document list layout
    ├── po-{list-table,list-card,detail,detail-page,edit,print,...}.ts(x)
    ├── actions/**                        # KEEP existing lifecycle actions
    └── form/{po.form.schema.ts,po-editor.tsx,...}

apps/web/src/features/forecast/rm/components/
├── index.tsx                             # tanpa state/callback/dialog Open PO
└── planning-columns.tsx                  # open_po_quantity tetap teks/formula
```

File `po-open-lines-table.tsx`, `po-open-lines-card.tsx`, `po-open-lines-eta.ts`, `open-route.tsx`, dan `forecast/rm/components/open-po-dialog.tsx` dihapus. Nama `lifecycle-route.tsx` menggantikan konsep `open-route.tsx` agar nama arsitektur tidak mengabadikan endpoint yang telah retired.

### 3.5 Shared target dan cleanup atomik terakhir

```text
packages/shared/src/purchase/po/
├── po.schema.ts                          # KEEP canonical PO contract
├── po.schema.test.ts                     # KEEP canonical contract tests
└── candidates/
    ├── candidates.schema.ts              # KEEP canonical candidate/compare/action contract
    └── candidates.schema.test.ts          # KEEP canonical candidate tests
```

Urutan aman lintas commit:

1. tambah capability list/lifecycle canonical tanpa menghapus export Open;
2. migrasikan route/list lifecycle dan Forecast dari export Open, masing-masing dalam commit hijau sementara shim masih tersedia;
3. setelah lifecycle routes pindah, commit list/UI menghapus `open-route.tsx` dan Open table/card/ETA bersama migrasi generic list; data-layer Open compatibility tetap sampai Forecast dan detail consumers selesai;
4. setelah semua consumer data/alias hilang, commit FE Open-removal menghapus service/query/hook/table-state Open, temporary route alias, dan semua import frontend yang bergantung padanya;
5. setelah commit FE tersebut hijau, dalam commit shared-cleanup terpisah pindahkan semua import/re-export backend/test yang masih bergantung pada shared compatibility file, lalu hapus fisik:
   - `packages/shared/src/purchase/po/open-lines.schema.ts`
   - `packages/shared/src/purchase/po/open-lines.schema.test.ts`
   - `packages/shared/src/purchase/po/open-by-rm.schema.ts`
   - `packages/shared/src/purchase/po/open-by-rm.schema.test.ts`
   - `packages/shared/src/purchase/po/candidates.schema.ts`
   - `packages/shared/src/purchase/po/suppliers.schema.ts`
   - `packages/shared/src/purchase/po/candidates/bucket.schema.ts`
   - `packages/shared/src/purchase/po/candidates/action.schema.ts`
   - `packages/shared/src/purchase/po/candidates/fragrance.schema.ts`
   - `packages/shared/src/purchase/po/candidates/general-local.schema.ts`
   - `packages/shared/src/purchase/po/candidates/general-import.schema.ts`;
6. perbarui test/import shared/backend tersisa yang bergantung pada file tersebut dalam shared-cleanup commit yang sama. Tombstone route/string backend dan test 404-nya tetap dipertahankan.

Tidak ada compatibility re-export baru. Backend telah tidak memakai kontrak Open dan canonical candidate backend tetap menunjuk file canonical; cleanup shared ini adalah kewajiban integrasi frontend yang ditunda oleh plan backend.

## 4. Schema dan form boundary

`@erp/shared/purchase/po/po.schema` dan `@erp/shared/purchase/po/candidates/candidates.schema` adalah satu-satunya wire contract.

`components/form/po.form.schema.ts` tetap ada **hanya** sebagai representasi form yang diturunkan dari shared:

- field angka yang diedit (`qty`, harga, kurs, persen, nominal biaya) disimpan sebagai string selama pengguna mengetik agar empty/intermediate decimal tidak berubah prematur;
- tanggal form boleh tetap berupa string input tanggal;
- tidak ada `z.coerce.*` dan tidak ada preprocess tersembunyi yang mengubah wire type;
- submit melakukan konversi string → number/date secara eksplisit;
- root wajib `RequestPurchaseOrderSchema.extend(...)`;
- item wajib memakai shape shared `RequestPurchaseOrderSchema.shape.items.unwrap().element.extend(...)`;
- charge wajib disusun sebagai `z.object({ ...PurchaseOrderChargeInputSchema.shape, percent_value: optionalNumericText, fixed_amount: optionalNumericText }).superRefine(formChargeInvariant)`. Field `label` dan `charge_type` berasal langsung dari canonical shape; hanya dua field representasi angka yang dioverride. Ini komposisi form dari shared shape, bukan salinan wire object. Payment term tetap legal memakai `PurchaseOrderPaymentTermInputSchema.extend(...)`;
- hanya field yang representasi form-nya berbeda (numeric/date input string) yang dioverride; tidak ada full local `z.object` mirror untuk wire object;
- charge form menerima optional numeric text sebagai `z.string().trim().optional()` tanpa `z.preprocess`/unknown transform. Berdasarkan `charge_type`, `formChargeInvariant` memvalidasi field aktif sebagai angka lengkap dan wajib; inactive `""`/absent diterima, sedangkan inactive nonblank ditolak pada path relatif tepat `fixed_amount` atau `percent_value`, yang menjadi `charges.<index>.<field>` pada full-root parse. Mapper menghapus inactive blank sebelum final shared parse, yang menegakkan kembali invariant wire canonical;
- submit memvalidasi seluruh root dengan `PurchaseOrderSubmitFormSchema.safeParse`; helper khusus PO menerima hanya grammar path aktual: scalar root tanpa suffix (`supplier_slug`, `po_date`, `expected_delivery_date`, `currency`, `exchange_rate`, `exchange_rate_date`, `notes`, `expected_version`, `reason`), aggregate root (`items`, `cancellations`, `charges`, `payment_terms`), `items.<index>.<item field>`, `items.<index>.allocations.<index>.<allocation field>`, `cancellations.<index>.<cancellation field>`, `cancellations.<index>.allocation_cancellations.<index>.<cancellation-allocation field>`, `charges.<index>.<charge field>`, atau `payment_terms.<index>.<term field>`. Item field di-allowlist ke `item_slug | rm_slug | ordered_qty | manual_qty | unit_price | expected_delivery_date | notes | override_reason | sync_master_price | allocations`; allocation ke `work_order_id | allocated_qty`; cancellation ke `item_slug | cancel_qty | manual_cancel_qty | allocation_cancellations`; cancellation-allocation ke `work_order_id | cancel_qty`; charge ke `label | charge_type | percent_value | fixed_amount`; term ke `slug | percent_of_total | due_date`. Hanya setelah full structure cocok terdapat satu narrowing terdokumentasi ke `Path<PurchaseOrderFormValues>`. Local Zod issue dan API issue memakai helper yang sama. Path `items.foo.bar`, `charges.0.unknown`, `supplier_slug.arbitrary`, index negatif, dan segment ekstra ditolak;
- hanya setelah validasi form sukses, mapper mengonversi string → number/date, lalu `RequestPurchaseOrderSchema.parse` menjadi boundary final sebelum service dipanggil; response tetap diparse di service.

File lokal tidak mendefinisikan ulang wire object. Ia hanya meng-extend/menyusun representasi form dari schema shared dan validasi UX yang tidak menggantikan validasi backend.

Hapus mirror lokal/named derivative untuk charge, payment term, cancel, dan amend. Tidak ada export seperti `PurchaseOrderFormOutput`, `PurchaseOrderChargesFormOutput`, `PurchaseOrderPaymentTermsFormOutput`, `RequestCancelDTO`, `RequestAmendDTO`, atau named derivative sejenis. Derivasi operasi ditulis inline pada signature consumer dengan `Pick`/`Required`/`Partial` seperlunya. `SupplierCurrency` hanya diimpor bila nilai array canonical benar-benar dipakai untuk schema/input; tipe currency saja memakai `SupplierCurrencyDTO`.

## 5. Service layer

### 5.1 `po.service.ts`

Hapus `openByRm`, `listOpenLines`, schema parse Open, dan mapper query Open. Pertahankan fungsi canonical berikut dengan explicit return type:

- `list(query): Promise<PaginatedResponse<ResponsePurchaseOrderDTO, QueryPurchaseOrderDTO>>`;
- `listSupplierOptions(query): Promise<ResponsePurchaseOrderSupplierOptionDTO[]>`;
- `detail(slug): Promise<ResponsePurchaseOrderDTO>`;
- create/replace/financial/delete/order/amend/cancel/pay yang sudah ada.

Semua slug/term slug adalah raw `string` pada signature dan hanya di-`encodeURIComponent` saat membentuk path. Param schema tidak diimpor ke service. Request mutation yang sempit memakai `Pick`/`Required` inline, bukan named derivative. Setiap response berdata diparse oleh schema canonical. `apiFetch` tetap melempar `ApiClientError`; service tidak memakai try/catch dan tidak mengubah auth/client global.

### 5.2 `candidates.service.ts`

Hapus generic tombstoned `listCandidates`. Pertahankan endpoint scoped sebagai function exports; boleh direduksi menjadi satu private category-path mapper, tetapi fungsi mutation body tetap sempit dan inline:

- list kategori FRAGRANCE/LOCAL/IMPORT;
- compare supplier per raw `rmSlug`;
- add-to-draft dengan `RequestPurchaseRmCandidateDraftActionDTO` canonical.

Semua request/response schema dan DTO diimpor dari `@erp/shared/purchase/po/candidates/candidates.schema`; response PO hasil add diimpor dari canonical `po.schema`. Setiap response diparse. Tidak ada cross-feature `.service.ts` import.

## 6. Query factory dan hooks

### 6.1 PO query factory

Hanya ada satu `poQueries.list(query)` untuk semua enam halaman kategori. Key canonical:

```text
["purchase-po", "list", normalizedQuery]
["purchase-po", "detail", slug]
["purchase-po", "supplier-options", query]
```

Hapus key/factory `openLines` dan `openByRm` hanya setelah route/list dan Forecast selesai dimigrasikan. Hapus pula keempat alias data mati `PurchasePoListData`, `PurchasePoDetailData`, `PurchasePoOpenByRmData`, dan `PurchasePoOpenLinesData`. Route loader dan READ hook mengonsumsi factory yang sama. `keepPreviousData` tetap boleh dipakai pada list.

### 6.2 Candidate query factory

Gunakan satu category-discriminated list factory dan satu supplier factory:

```text
["purchase-po-candidates", "list", category, query]
["purchase-po-candidates", "suppliers", category, rmSlug]
```

Tidak ada factory bernama `fragrance`, `generalLocal`, dan `generalImport` yang menduplikasi bentuk query. Kategori adalah discriminator typed canonical `PurchaseOrderCategoryDTO` dari `@erp/shared`; nilai iterasi berasal dari canonical `PurchaseOrderCategory`.

### 6.3 Five-way split

`use.po.ts` mempertahankan five-way responsibility split:

1. READ — `usePurchaseOrder` list-only dan `usePurchaseOrderDetail` detail-only; detail memakai `skipToken` saat slug nullable;
2. WRITE — `useFormPurchaseOrder` untuk create/replace/update financials/delete Draft;
3. ACTION — `useActionPurchaseOrder` dan action pay untuk lifecycle mutation;
4. TABLE STATE — `usePurchaseOrderTableState` untuk URL search/filter/status/page;
5. QUERY WRAPPER — `usePurchaseOrderQuery` untuk flatten `items` dan pagination metadata dari list hook.

Tidak dibuat hook gabungan dual-query list+detail karena tidak ada consumer yang membutuhkan keduanya bersamaan. Kedua read hook memakai `poQueries`; nullable slug memakai `skipToken` sehingga manual refetch tidak memanggil endpoint kosong.

Setiap `useMutation` memiliki generic `<ResponseDTO, ApiClientError, Variables>` eksplisit. Mutation menginvalidasi prefix PO/candidate/forecast yang memang terpengaruh; 409 juga merefresh detail latest. Form 400 ditangani komponen dengan `handleApiFormError`.

Table state menjadi discriminated union:

- `{ mode: "draft"; queryParams: QueryPurchaseOrderDTO & { status: "DRAFT" } }`;
- `{ mode: "lifecycle"; queryParams: QueryPurchaseOrderDTO & { status: "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED" } }`.

Tidak ada `open` mode dan tidak ada intersection dengan `QueryPurchaseOrderOpenLinesDTO`.

Candidate hooks mengikuti read/action responsibility; supplier query dengan `rmSlug: null` wajib memakai `skipToken`. Add-to-draft tetap tersedia hanya di halaman Draft.

## 7. Routes dan URL state

### 7.1 Normalisasi route

Setiap route kategori menjalankan:

```text
raw search
→ pilih category route dan status scalar yang allowlisted/default
→ QueryPurchaseOrderSchema.parse atas object yang sudah diberi route-owned values
→ loaderDeps
→ ensureQueryData(poQueries.list(normalizedQuery))
```

Draft menimpa raw `category` dan `status` dengan category route + `DRAFT` sebelum shared parse. URL seperti `/purchase/draft/local?category=FRAGRANCE&status=RECEIVED` menjadi LOCAL + DRAFT; object/array pada kedua field route-owned juga tidak pernah diteruskan ke API.

Lifecycle menimpa category dengan category route, mengambil raw status hanya bila berupa satu string `ORDERED | PARTIALLY_RECEIVED | RECEIVED | CANCELLED`, lalu memakai default `ORDERED` untuk `DRAFT`, array, object, atau string lain sebelum shared parse. Tidak ada array status API.

Default list: `page=1`, `take=25`, `sort_by=po_date`, `sort_order=desc`. Field selain category/status yang invalid secara tipe/range ditolak `QueryPurchaseOrderSchema` dan ditangani route error boundary; category/status yang mencoba menembus scope route dinormalisasi aman seperti di atas.

### 7.2 Radio status lifecycle

Status lifecycle memakai HTML native horizontal `<fieldset>`, `<legend>`, dan `<input type="radio">`:

- label: `Ordered`, `Sebagian Diterima`, `Diterima`, `Dibatalkan`;
- nilai disimpan di URL sebagai satu scalar `status`;
- perubahan radio selalu menulis `page: 1` dan mempertahankan filter kompatibel lain;
- grouping, focus, checked state, dan keyboard arrow berasal dari browser; tidak ada handler keyboard custom dan test jsdom tidak mensimulasikan algoritme arrow native;
- desktop satu baris; mobile dapat scroll horizontal atau wrap tanpa mengecilkan target sentuh;
- warna hanya semantic tokens: default/active `primary`, partial `warning`, received `success`, cancelled `destructive`; tidak ada named palette/hex.

### 7.3 Redirect legacy

- `/purchase/draft` dan `/purchase/po/create` memilih kategori Draft pertama yang dapat dibaca dengan prioritas **FRAGRANCE → IMPORT → LOCAL**; bila tidak ada, redirect statis ke `/purchase/po`.
- `/purchase/po` memilih kategori lifecycle pertama dengan prioritas yang sama; bila tidak ada permission read, fallback `/`.
- `/purchase/candidates/fragrance`, `/purchase/candidates/general-import`, dan `/purchase/candidates/general-local` tetap ada sebagai redirect literal ke Draft category masing-masing.
- redirect tidak membaca query-string destination dan tidak menerima URL dari user.

Helper `firstReadablePurchaseOrderCategory` saat ini client-only karena mengembalikan `null` saat `isServer`. Target menghapus coupling environment itu: helper menjadi pure dan menerima snapshot `{ permissions: readonly string[]; isSuperAdmin: boolean }` yang sudah diselesaikan dari auth route context/store. Parent `/(application)` tetap `ssr:false` dan meng-hydrate `currentUserAtom` sebelum child guard/redirect, sehingga route caller mengambil snapshot dari store pada client; helper pure yang sama dapat dieksekusi di server/test tanpa singleton mutation atau akses browser. Test route ber-environment Node (`// @vitest-environment node`), bukan hanya jsdom, membuktikan prioritas dan fallback dari snapshot eksplisit. Target route tetap literal, jadi tidak ada open redirect.

### 7.4 Detail dan edit

- Detail tetap `/purchase/po/$slug`, prefetch `poQueries.detail(rawSlug)`, dan memerlukan salah satu read permission sebelum backend melakukan exact-category check.
- Tombol kembali memakai category route dari response: DRAFT → Draft category; selain DRAFT → lifecycle category dengan status PO bila status termasuk allowlist.
- Edit tetap `/purchase/po/$slug/edit`, memerlukan salah satu write permission. Hanya DRAFT + exact category write yang merender editor; non-DRAFT menampilkan pesan read-only dan link detail.
- Route tetap thin; business/action conditions berada di feature component/hook.

## 8. UI dan reuse

### 8.1 List

Kedua mode memakai `PurchaseOrderListTable`, `PurchaseOrderListCard`, filter, skeleton, error, empty state, pagination, dan satu generic document-list composition. Halaman lifecycle tidak lagi satu baris per `(RM, PO)`; satu row/card mewakili satu dokumen PO dari canonical response.

Audit route menunjukkan enam route kategori tidak memiliki `pendingComponent`/`errorComponent`; inherited router hanya menyediakan `defaultErrorComponent` dengan copy generik dan tidak menyediakan pending boundary. Karena copy/retry wajib PO-specific, buat satu `PurchaseOrderRoutePending` dan satu `PurchaseOrderRouteError(props: ErrorComponentProps)` di feature PO dan pasang langsung sebagai `pendingComponent`/`errorComponent` pada keenam route—bukan enam copy. Boundary tidak membaca search yang mungkin gagal divalidasi dan tidak merender `error.message`; copy selalu statis `Gagal memuat daftar PO` agar detail internal tidak bocor. Tombol `Coba lagi` mereset prefix `purchasePoKeys.all`, lalu memanggil `router.invalidate()`, yang menjalankan ulang validation/loader dan mereset boundary. Prop `error` diterima sebagai kontrak standard dan sengaja tidak digunakan tanpa lint suppression. Tidak ada `strict:false` atau cast route.

Draft tetap merender `PurchaseOrderCandidatesCard` dan tombol `Buat Draft`. Lifecycle tidak merender candidates/create.

Hapus seluruh Open-specific table/card/ETA copy. Teks heading/subheading tidak menyebut endpoint Open. Empty state dibedakan:

- Draft: `Belum ada draft`;
- Lifecycle: `Belum ada Purchase Order berstatus <label>`.

### 8.2 Forecast RM

Hapus `OpenPoDialog`, `openPoRow`, `onOpenPo`, callback kolom, dan perilaku quantity-as-button. Tetap pertahankan:

- field dan teks `open_po_quantity`;
- formula `Available Stock = Net Stock + Open PO Quantity`;
- angka Open PO sebagai teks non-interaktif dengan accessible label.

Forecast tidak memanggil service PO dan tidak memperoleh pengganti dialog dalam scope ini.

### 8.3 Detail/action/receipt/print

Reuse existing detail, editor, actions, receipt/reversal, payment terms, timeline, dan print. Tidak ada desain ulang business flow. Visibility selalu gabungan status + exact category permission.

### 8.4 Detail `CANCELLED` ringkas

Jika `po.status === "CANCELLED"`, detail hanya menampilkan enam field:

1. nomor PO;
2. supplier;
3. kategori;
4. tanggal PO;
5. status `CANCELLED`;
6. tanggal dibatalkan (`cancelled_at`).

Sembunyikan summary operasional lain, item/line, charge, payment terms, receipt history, timeline, semua action, seluruh dialog, dan tombol print. Tombol/link kembali tetap navigasi, bukan field detail. Nilai null `cancelled_at` ditampilkan `-` sebagai defensive rendering tanpa menambah kontrak baru.

Status selain CANCELLED mempertahankan detail dan aksi existing sesuai lifecycle/RBAC. Print existing tetap tersedia untuk status selain CANCELLED.

### 8.5 Visual dan accessibility

- Full-width, mobile-first, Poppins, existing shadcn primitives untuk UI umum, border flat, semantic tokens saja.
- Status radio khusus memakai elemen HTML native; tidak memakai shadcn/Radix radio, dependency baru, hardcoded color/named Tailwind palette, theme baru, atau custom keyboard primitive.
- Loading/error/empty memiliki teks terlihat; error dan conflict notice memakai `role="alert"` bila sesuai.
- Semua icon dekoratif `aria-hidden`; icon-only control wajib memiliki accessible name.

## 9. RBAC dan security

### 9.1 Route gates

| Surface | FE gate |
|---|---|
| Draft FRAGRANCE/IMPORT/LOCAL | exact category `read` pada `beforeLoad` |
| Lifecycle FRAGRANCE/IMPORT/LOCAL | exact category `read` pada `beforeLoad` |
| Detail | any category `read` di route; exact category dipastikan backend dan component UX |
| Edit | any category `write` di route; DRAFT + exact category `write` di component |

Sidebar mempertahankan `perm:` exact untuk enam leaf kategori. `is_system` tetap melalui atom/helper resmi.

### 9.2 Action visibility

- create/edit/financial: category `write` + DRAFT;
- delete: category `delete` + DRAFT;
- publish: category `order` + DRAFT;
- amend: category `order` + ORDERED/PARTIALLY_RECEIVED;
- cancel sisa: category `order` + non-DRAFT/non-CANCELLED dan masih ada `open_qty`;
- receipt: category `receive` + ORDERED/PARTIALLY_RECEIVED + receivable item;
- reverse: category `reverse` + reversible receipt item;
- pay term: category `pay`, tetapi DRAFT tidak menawarkan pay sesuai backend remediation;
- CANCELLED: tidak ada action apa pun.

Frontend gate adalah UX; backend `requirePerm`/exact-category service authorization tetap security boundary.

### 9.3 Security invariants

- Redirect hanya literal internal route; tidak ada destination dari query/user, sehingga tidak ada open redirect.
- Tidak ada perubahan penyimpanan access/refresh token, `apiFetch` refresh flow, cookie, atau auth bootstrap.
- Tidak ada env/VITE variable baru.
- Tidak ada `dangerouslySetInnerHTML` atau render HTML baru; teks backend dirender sebagai text node.
- Tidak ada perubahan XSS surface atau credential handling.

## 10. Loading, error, empty, dan conflict

| Kondisi | Perilaku UI |
|---|---|
| Initial list/detail load | skeleton/teks loading existing; tidak menampilkan stale empty state |
| Pagination/filter refetch | data lama boleh bertahan via `keepPreviousData`; tampilkan fetching state non-blocking |
| Initial loader/validateSearch/list error | shared PO route error menampilkan `Gagal memuat daftar PO`; `Coba lagi` mereset prefix `purchasePoKeys.all` lalu `router.invalidate()` menjalankan ulang validation/loader dan mereset boundary tanpa membutuhkan search tervalidasi |
| Detail error/403/404 | generic safe error + retry; backend message tidak dipakai untuk menyimpulkan keberadaan lintas kategori |
| Empty Draft | candidates tetap terlihat; document panel menampilkan `Belum ada draft` |
| Empty lifecycle | label empty mengikuti satu status radio aktif |
| Candidate loading/error/empty | skeleton, retry, dan existing empty copy dipertahankan |
| Mutation validation 400/422 | field error melalui `handleApiFormError` bila punya field; sisanya error surface global/form |
| Mutation 409 | tampilkan conflict notice existing, invalidasi/fetch detail latest, jangan auto-resubmit |
| Candidate add 409 | pesan draft berubah/proses lain; refresh candidate + PO cache |
| Popup print blocked | existing alert hanya untuk status yang boleh print |

## 11. Testing matrix

Test memakai Vitest 4 + React Testing Library; UI memakai jsdom, sedangkan redirect snapshot/route juga memiliki test environment Node. Interaksi memakai `fireEvent` yang sudah tersedia dan tidak menguji algoritme Arrow-key native. Perilaku diuji melalui role/label/text dan call boundary, bukan class Tailwind atau implementation detail. Semua implementation task nanti mengikuti TDD red → green → refactor.

### 11.1 KEEP

- `apps/web/src/test/purchase/po/fixtures.ts`
- `apps/web/src/test/purchase/po/receipt/receipt.service.test.ts`
- `apps/web/src/test/purchase/po/receipt/use.receipt.test.tsx`
- `apps/web/src/test/purchase/po/receipt/receipt-dialog.test.tsx`
- `apps/web/src/test/purchase/po/receipt/reversal-dialog.test.tsx`
- `apps/web/src/test/purchase/po/components/po-payment-terms.test.tsx`
- `apps/web/src/test/purchase/po/components/po-actions.test.tsx`
- `apps/web/src/test/purchase/po/components/po-charges-editor.test.tsx`
- `apps/web/src/test/purchase/po/components/po-print.test.ts`
- `apps/web/src/test/purchase/po/candidates/components/candidates-card.test.tsx`
- `apps/web/src/test/purchase/po/candidates/components/candidates-list.test.tsx`
- `apps/web/src/test/purchase/po/candidates/components/rm-supplier-compare-dialog.test.tsx`

KEEP berarti behavior tetap, tetapi canonical import path atau fixture type boleh diedit bila cleanup shared mengharuskannya.

### 11.2 EDIT

| Path | Coverage target |
|---|---|
| `apps/web/src/test/purchase/po/po.service.test.ts` | hapus Open; canonical list query/parse, raw slug encoding, mutation response parse/error bubble |
| `apps/web/src/test/purchase/po/po.queries.test.ts` | hanya canonical keys/factories; satu list untuk Draft+lifecycle |
| `apps/web/src/test/purchase/po/use.po.test.tsx` | five-way split, skipToken, discriminated table state, status/page reset, invalidation/409 |
| `apps/web/src/test/purchase/po/routes.test.ts` | enam exact routes, normalization malicious URL, loader memakai `poQueries.list`, redirect priority/fallback |
| `apps/web/src/test/purchase/po/routes.server.test.ts` | Node environment: pure auth snapshot redirect priority/fallback dan tiga legacy candidate redirects |
| `apps/web/src/test/purchase/po/rbac.test.tsx` | exact route/action visibility, Draft candidates, CANCELLED tanpa action |
| `apps/web/src/test/purchase/po/components/index.test.tsx` | generic document list dua mode, radio status, loading/error/empty/mobile behavior |
| `apps/web/src/test/purchase/po/components/po-list.test.tsx` | canonical document table/card dan pagination |
| `apps/web/src/test/purchase/po/components/po-filters.test.tsx` | fieldset/legend/radio native semantic, scalar URL status, page reset |
| `apps/web/src/test/purchase/po/components/po-detail.test.tsx` | detail normal reuse + CANCELLED enam field, tanpa sections/actions/print |
| `apps/web/src/test/purchase/po/components/po-edit.test.tsx` | hanya DRAFT+write dapat editor; return route canonical |
| `apps/web/src/test/purchase/po/components/po-editor.test.tsx` | Zod 4 import/construction tidak melempar dan charge refinement terpelihara; numeric strings saat edit, active/inactive charge fields, full-form validation, nested path, no service call on invalid, explicit conversion, final shared parse, 400/422/nested API field-error mapping |
| `apps/web/src/test/purchase/po/candidates/candidates.service.test.ts` | canonical imports, hapus generic list, scoped response parse/raw slug |
| `apps/web/src/test/purchase/po/candidates/routes.test.ts` | candidates hanya di tiga Draft category pages |
| `apps/web/src/test/purchase/po/candidates/use.candidates.test.tsx` | category factory, supplier `skipToken`, explicit mutation generic behavior/invalidation |
`apps/web/src/test/forecast/rm/components/planning-columns.test.tsx` sudah ada pada audit source terkini dan diklasifikasikan sebagai **EDIT**; catatan audit awal yang menyebut ADD telah dikoreksi tanpa mengubah keputusan desain historis lain.

### 11.3 DELETE

- `apps/web/src/test/purchase/po/components/po-open-lines.test.tsx`
- `apps/web/src/test/purchase/po/components/po-open-lines-eta.test.ts`
- `apps/web/src/test/forecast/rm/components/open-po-dialog.test.tsx`
- `packages/shared/src/purchase/po/open-lines.schema.test.ts`
- `packages/shared/src/purchase/po/open-by-rm.schema.test.ts`

Assertion Open di service/query/hook/route/index tests dihapus, bukan dipindahkan ke kontrak baru.

### 11.4 ADD

- `apps/web/src/test/purchase/po/components/po-status-radio.test.tsx` — semantic fieldset/legend/radio, label, one-at-a-time status, dan page reset; tidak menguji class Tailwind atau algoritme arrow native.
- `apps/web/src/test/arch/purchase-po-contract-boundary.test.ts` — tidak ada import/path/schema Open atau shim candidate lama; canonical shared imports saja; Open UI files absent.
- `apps/web/src/test/purchase/po/routes.server.test.ts` — redirect snapshot pure berjalan di environment Node dan mempertahankan tiga redirect candidate legacy.
- `packages/shared/src/test/purchase/po-compatibility-cleanup.test.ts` — file Open/shim/category barrel benar-benar absent dan canonical PO/candidate schema tetap importable.

### 11.5 Skenario wajib

1. Draft route selalu DRAFT meski URL mengirim RECEIVED/category lain/array/object.
2. Lifecycle default ORDERED dan hanya menerima satu dari empat status non-Draft.
3. Radio update URL scalar, reset page 1, dan list memakai normalized query yang sama dengan loader.
4. Keenam route exact RBAC benar; first-readable priority FRAGRANCE → IMPORT → LOCAL dan fallback benar.
5. Tidak ada request ke `/open-lines`, `/open/by-rm`, atau `/candidates` generic.
6. Candidates Draft tetap list/compare/add untuk tiga kategori.
7. Numeric form intermediate string tidak terkirim; full-form failure memetakan nested path ke RHF, tidak melempar unhandled `ZodError`, dan tidak memanggil service; payload valid dikonversi lalu lolos final shared parse. Nested API field error juga dipetakan ke field RHF yang tepat.
8. `CANCELLED` merender tepat enam field dan tidak merender item, termin, receipt, timeline, action, dialog, atau print.
9. Forecast tetap menunjukkan formula dan `open_po_quantity` non-interaktif.
10. 409 merefresh detail/cache tanpa retry mutation otomatis.

### 11.6 Shared cleanup gate

Penghapusan shared belum dianggap selesai sampai scan **statement import/export production** membuktikan nol path lama di `apps/web/src`, `apps/api/src/modules`, dan production `packages/shared/src`, dengan exclusion file test/fixture/generated dan file compatibility yang memang akan dihapus. Scan tidak menuntut nol string global: tombstone endpoint, test 404, migration/history, dan assertion cleanup boleh menyebut nama retired. Test physical absence memakai path yang dibentuk dari `import.meta.dir`/URL file-relative, bukan cwd. Backend source/test yang masih memakai `suppliers.schema` compatibility path harus diarahkan ke canonical candidate schema dalam cleanup commit; ini import-only cleanup, bukan perubahan backend behavior.

### 11.7 Command verifikasi saat implementation plan dieksekusi

```bash
# RED/GREEN focused, dari root
bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/purchase/po
bunx vitest run --config apps/web/vitest.config.ts apps/web/src/test/forecast/rm/components/planning-columns.test.tsx
bun test packages/shared/src/purchase/po/po.schema.test.ts packages/shared/src/purchase/po/candidates/candidates.schema.test.ts packages/shared/src/test/purchase/po-compatibility-cleanup.test.ts

# Package gates
bun run --cwd packages/shared gate
bun run --cwd apps/web typecheck
bun run --cwd apps/web test
bun run --cwd apps/web check
bun run --cwd apps/web gate

# Monorepo affected gate
bun run check
```

Command focused boleh disesuaikan ke script/config aktual saat plan ditulis, tetapi seluruh package gate di atas wajib lulus sebelum integration commit.

## 12. Migration, rollout, dan compatibility

1. Tidak ada perubahan DB atau API. Frontend berpindah ke `GET /purchase/po` yang sudah tersedia dengan scalar `category` dan `status`.
2. Fase implementasi harus menghasilkan urutan commit hijau: capability generic ditambah sambil seluruh Open factory/hook/table-state overload/route-map alias tetap ada; route/list lifecycle dan Forecast dimigrasikan; commit FE Open-removal kemudian menghapus boundary Open frontend; commit shared-cleanup terakhir menghapus shared shim dan dependent import backend/test. Tidak boleh ada commit yang meninggalkan route/component merujuk export yang sudah dihapus atau unresolved import.
3. Tombstone backend tetap selama compatibility release yang ditetapkan spec backend; frontend tidak lagi memanggilnya.
4. Tidak ada data migration, feature flag, dual-read, atau fallback endpoint.
5. Rollback aplikasi mengembalikan frontend+shared integration commits bersama; rollback tidak menyentuh data.
6. `apps/web/src/routeTree.gen.ts` hanya boleh berubah melalui TanStack Router generator. Jangan edit manual dan jangan memasukkan business logic ke generated file.
7. Backend track telah selesai. Fase FE ini bukan sequential dependency backend baru; ia menutup deferred shared compatibility dari fork contract-first monorepo.

## 13. SOP Compliance — frontend

| Rule (ID/status) | Applies? | Pemenuhan desain |
|---|---|---|
| Tidak ada explicit `any` (F001, blocking) | Ya | Seluruh category/status/table/form state memakai tipe konkret atau union. |
| Tidak ada `as any` (F001, blocking) | Ya | Raw URL dan response dinarrow dengan shared parse, bukan assertion. |
| Tidak ada `Record<string, any>` (F001, blocking) | Ya | Route raw search memakai boundary framework lalu shared parse; helper internal memakai DTO konkret. |
| Tidak ada bare `Function` (F001, blocking) | Ya | Callback memakai signature parameter/return eksplisit. |
| Tidak ada `instanceof Function` (F001, manual review) | Ya | Bila perlu narrowing callable, gunakan `typeof value === "function"`. |
| Tidak ada disable `no-explicit-any` (F001, blocking) | Ya | Feature form memakai form type konkret; tidak ada lint suppression. |
| `unknown` hanya sementara sebelum narrowing (F006, warning) | Ya — warning | Hanya raw route/catch yang boleh unknown dan wajib segera di-parse/`instanceof ApiClientError`. |
| Exported return tidak memuat `unknown` (F006, warning) | Ya — warning | Service/hook/helper exported memakai DTO atau return object konkret. |
| Mutation-hook naming (F002, blocking) | Ya | Mutation hanya di `useFormPurchaseOrder`, `useActionPurchaseOrder`, action pay, dan candidate action hook. |
| Component ≤400 lines (F003, advisory) | Ya — advisory | Penghapusan Open mengecilkan komponen; `po-editor.tsx` dipecah hanya bila hasil akhirnya >400. |
| `useMutation` explicit generic (F004, blocking) | Ya | Semua mutation yang disentuh memakai `<ResponseDTO, ApiClientError, Variables>`. |
| Tidak ada local Request/Response/Query/Param `z.object` (F005, blocking) | Ya | Wire PO/candidate hanya dari canonical shared; local file hanya merepresentasikan form. |
| Tidak ada local namespace re-export shared (F005) | Ya | Consumer mengimpor canonical path langsung. |
| Enum hanya dari `@erp/shared` (F005) | Ya | Category memakai `PurchaseOrderCategoryDTO` dan values `PurchaseOrderCategory` dari `@erp/shared`; status/currency tidak disalin ke enum lokal; `SupplierCurrency` hanya diimpor jika values dipakai. Label map UI bukan wire enum. |
| Form-only extension bernama `po.form.schema.ts` (F005) | Ya | File lokal membatasi diri pada string edit + UX validation dan tidak mengubah response/query/param. |
| Tidak ada local file re-export-only (F005) | Ya | Compatibility shim shared dihapus; tidak dibuat re-export frontend. |
| Tidak ada `z.coerce.*` production (F007, blocking/machine-gated) | Ya | Coercion tidak dipakai di schema form maupun wire. |
| JSON request strict; Query/Param output tervalidasi (F007) | Ya | Mutation dikonversi eksplisit lalu shared request parse; URL memakai `QueryPurchaseOrderSchema`. |
| URL number/bool memakai shared boundary helper (F007) | Ya | Page/take/periode diparse oleh shared query schema, bukan raw `transform(Number)`. |
| Response date memakai shared `zDate` (F007) | Ya | Service mem-parse response dengan canonical PO/candidate schema. |
| Form string → number/boolean sebelum `apiFetch` (F007) | Ya | Submit membentuk strict request body lalu shared parse; intermediate string tidak dikirim. |
| Tidak ada cross-feature `.service.ts` import (FS1) | Ya | PO dan Forecast tidak saling mengimpor service; invalidasi lintas fitur memakai query keys. |
| Layer direction (FL1–FL3) | Ya | shared/form → service → queries → hooks → components → thin routes; lower layer tidak mengimpor upper layer. |
| Leaf-prefix naming (FN1) | Ya | `candidates.service/queries`, `use.candidates`, `receipt.service`, `use.receipt`; tidak ada dotted ancestor filename baru. |

### 13.1 Relevant frontend skill gates

| Skill/gate | Pemenuhan |
|---|---|
| `frontend-dev-flow` | Enam thin routes, mirror feature path, canonical layer order, query factory dipakai loader+hook. |
| `frontend-schema-dto` | Direct canonical imports, form-only local schema, raw slug params, no named derivatives, no local pagination. |
| `frontend-service` | Functional `apiFetch`, explicit return, response parse, `ApiClientError`, no per-function try/catch. |
| `frontend-query-hooks` | Satu list factory, category candidate factory, `skipToken`, five-way split, URL table state, invalidation. |
| `frontend-ui-design` | Generic table/card reuse, semantic tokens, native fieldset/legend/radio, full-width/mobile-first, accessible controls, tanpa dependency baru. |
| `frontend-type-safety` | Tidak ada `any`, lazy `unknown`, unchecked cast, inferred mutation, atau deserialized data tanpa parse. |
| `frontend-security-review` | Static internal redirects; auth/token/env/XSS behavior tidak berubah; RBAC frontend diakui hanya UX. |
| `frontend-testing` | Vitest/RTL/jsdom, semantic assertions, focused red/green dan full package gate. |
| `frontend-code-review` | Review akhir memeriksa thin routes, no dead Open code, response parsing, hydration, palette, accessibility, dan ≤400 lines. |
| `component-refactoring` | Kondisional hanya untuk `po-editor.tsx` bila >400 setelah perubahan; tidak ada refactor spekulatif. |
| `rbac-permissions` | Exact category route/sidebar gates dan status+permission action visibility; backend tetap boundary. |

### 13.2 Backend SOP

| Area | Status | Alasan |
|---|---|---|
| Database/service/controller/route behavior | N/A | Tidak ada perubahan backend/API/database. |
| Contract boundary | Berlaku terbatas | Import backend/test yang masih menunjuk shared compatibility shim dipindah ke canonical candidate schema agar shim dapat dihapus; tidak ada behavior/schema baru. |
| Backend type safety/testing | Berlaku terbatas | Task cleanup wajib memuat `backend-type-safety` dan `backend-testing`; hanya import/test path yang berubah dan focused API regression + check dijalankan. Security/behavior backend tetap N/A karena tidak berubah. |

## 14. Kriteria selesai desain

- Scope adalah remediasi target Approach A, bukan rewrite lifecycle.
- Status lifecycle adalah satu scalar non-Draft; default ORDERED, bukan array/all-status.
- Draft candidates tetap ada.
- Detail CANCELLED tepat enam field dan tanpa operasi/print.
- Shared Open deletion dan semua compatibility shim/category barrel deletion termasuk dalam fase integrasi FE.
- Tidak ada placeholder, keputusan terbuka, atau route/file yang ambigu.
- Implementation plan terpisah telah committed dan tetap harus dieksekusi hanya setelah user memilih metode eksekusi; spec ini sendiri tetap documentation-only.

## 15. Self-review desain

| Pemeriksaan | Hasil |
|---|---|
| Isian sementara | Lulus: tidak ada penanda pekerjaan tertunda atau keputusan terbuka. |
| Kontradiksi | Lulus: Draft selalu DRAFT; lifecycle tepat satu status non-Draft dengan default ORDERED; tidak ada status-array API. |
| Scope | Lulus: backend/database/business lifecycle tidak didesain ulang; cleanup shared hanya compatibility boundary yang memang tertunda. |
| Ambiguitas | Lulus: enam route, redirect/fallback, tree, field CANCELLED, file cleanup, test classification, dan command gate dinyatakan eksplisit. |
