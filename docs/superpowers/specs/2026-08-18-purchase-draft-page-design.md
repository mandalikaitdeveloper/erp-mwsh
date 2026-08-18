# Purchase Draft — Halaman Mandiri (Design Spec)

- **Tanggal:** 2026-08-18
- **Branch:** `feature/po-open-multi-rm`
- **Scope:** Frontend only (`apps/web`). Backend, shared schema, dan RBAC **tidak berubah**.

## 1. Masalah

`/purchase/po` saat ini mencampur dua alur kerja yang berbeda:

- **Draft** — PO yang masih disusun, belum dikirim ke supplier. Aksinya: buat, edit, hapus, order.
- **Open** — PO yang sudah `ORDERED` / `PARTIALLY_RECEIVED`. Aksinya: terima barang, amend, cancel.

Halaman itu di-scope `open_only: true` (hardcode di `app/(application)/purchase/po/index.tsx:16`
dan `features/purchase/po/use.po.ts:145`), sehingga draft hanya terlihat kalau user membuka
dialog filter dan memilih status DRAFT — di BE `po.service.ts:245-246` key `status` menimpa
`open_only` karena urutan spread. Jadi draft "tersembunyi di balik filter", bukan punya rumah sendiri.

Akibatnya: satu halaman melayani dua mental model, dan tidak ada tempat alami untuk fitur
khusus penyusunan draft (RM order candidates).

## 2. Tujuan

Memindahkan alur draft ke halaman sendiri, `/purchase/draft`, sehingga setiap PO punya satu
rumah yang jelas sesuai tahap hidupnya. Tanpa duplikasi kode tabel/filter/kartu.

**Non-goal:** mengubah data model, endpoint, permission, atau perilaku aksi PO apa pun.

## 3. Keputusan desain

| # | Keputusan | Alasan |
|---|-----------|--------|
| D1 | Draft **dipindah total**, bukan ditambah | Satu data satu rumah; menghindari dua jalan ke daftar yang sama |
| D2 | Reuse komponen dengan satu prop `mode`, bukan copy-paste file | Isi kedua page ~95% identik; duplikasi ~450 baris berarti tiap perbaikan tabel/filter dikerjakan dua kali |
| D3 | `RmOrderCandidatesCard` + tombol "Buat PO" **pindah** ke `/purchase/draft` | Keduanya menghasilkan draft; `/purchase/po` jadi murni monitoring PO berjalan |
| D4 | Opsi `DRAFT` dibuang dari filter Status; field Status hanya dirender di mode `open` | Di `/purchase/draft` status sudah terkunci DRAFT sehingga field-nya mubazir. Opsi RECEIVED/CANCELLED **tetap ada** di `/purchase/po` supaya PO selesai & batal masih bisa dilihat |
| D5 | Backend tidak disentuh | `po.service.ts` sudah menerima `status` sebagai filter; cukup kirim `status=DRAFT` tanpa `open_only` |
| D6 | Tidak ada permission baru | `purchase:po:read` sudah mencakup daftar PO termasuk draft |

## 4. Arsitektur

### 4.1 Route

File baru `apps/web/src/app/(application)/purchase/draft/index.tsx`, mirror dari
`purchase/po/index.tsx` dengan tiga beda:

```ts
export const Route = createFileRoute("/(application)/purchase/draft/")({
    validateSearch: (search) =>
        QueryPurchaseOrderSchema.parse({
            page: 1, take: 25, sort_by: "po_date", sort_order: "desc",
            ...search,
            status: "DRAFT",          // ganti open_only:true — dipaksa, tidak bisa ditimpa via URL
        }),
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.purchase.poRead),
    loader: ({ context, deps }) => context.queryClient.ensureQueryData(poQueries.list(deps.search)),
    component: () => <PurchaseOrderListPage mode="draft" />,
});
```

`purchase/po/index.tsx` hanya berubah pada baris `component:` → `<PurchaseOrderListPage mode="open" />`.

Status dipaksa berlapis (validateSearch **dan** `queryParams` di table state), pola identik
dengan `open_only` sekarang — `?status=ORDERED` di URL `/purchase/draft` tidak akan lolos.

### 4.2 Sidebar

`components/layout/sidebar.config.ts:316-323`, grup Purchase mendapat item kedua:

```ts
{ title: "Purchase Draft", url: "/purchase/draft", icon: FileEdit, perm: PERMISSIONS.purchase.poRead },
```

Urutan: Purchase Order dulu, Purchase Draft di bawahnya.

### 4.3 Komponen

**Dipakai ulang tanpa perubahan sama sekali** (semuanya route-agnostic, hanya `Link` dengan
`to` eksplisit): `po-list-table.tsx`, `po-list-card.tsx`, `po-status-badge.tsx`,
`po-lines-table.tsx`, `rm-candidates-card.tsx`, `rm-supplier-compare-dialog.tsx`,
seluruh `components/actions/*`, dan `components/form/*`.

**Berubah — 4 file:**

| File | Perubahan |
|------|-----------|
| `features/purchase/po/components/index.tsx` | `PurchaseOrderListPage({ mode }: { mode: PurchaseOrderListMode })`. Konstanta lokal `LIST_COPY[mode]` memetakan mode → route path, judul, subjudul, teks empty state, teks scope. `RmOrderCandidatesCard` dan `PurchaseOrderDrawerButton` dirender hanya saat `mode === "draft"`. |
| `features/purchase/po/use.po.ts` | `usePurchaseOrderTableState` menerima `mode`. `queryParams` menghasilkan `open_only: true` (mode open) atau `status: "DRAFT"` (mode draft), menggantikan hardcode baris 145. `PurchaseOrderTableState` mendapat field `mode` supaya dialog filter bisa membacanya. |
| `features/purchase/po/components/po-filters.tsx` | Teks scope ikut mode: "Hanya PO open (Ordered / Sebagian)" vs "Hanya draft". |
| `features/purchase/po/components/po-filter-dialog.tsx` | `STATUS_OPTIONS` membuang `DRAFT`. Blok field Status dirender hanya saat `table.mode === "open"`. `FilterDraft` & `applyFilters` tidak berubah bentuknya (status tetap ada, cuma tidak dirender di mode draft) supaya tipe tetap satu. |

Tipe mode ditaruh di `use.po.ts` bersama `PurchaseOrderTableState`:

```ts
export type PurchaseOrderListMode = "open" | "draft";
```

Ini tipe UI-only (bukan wire contract), jadi tidak melanggar F005 — tidak ada `z.object` baru.

**Catatan implementasi — `useSearch`/`useNavigate` berbasis mode.** `useSearch({ from })` dan
`useNavigate({ from })` menerima route id sebagai literal, sehingga mem-passing variabel union
`"/(application)/purchase/po/" | "/(application)/purchase/draft/"` akan memicu friksi tipe.
Solusinya: gunakan `useSearch({ strict: false })` + `useNavigate()` tanpa `from`, lalu navigasi
relatif ke path saat ini. Kalau ternyata masih bermasalah saat implementasi, fallback-nya adalah
route yang mengoper `searchValues` dan callback `onPatch` sebagai prop ke `PurchaseOrderListPage`
(route tahu id-nya sendiri secara literal, komponen jadi route-agnostic penuh). Fallback ini
menambah dua prop tapi menghilangkan seluruh ketergantungan komponen pada route id.

### 4.4 Data flow

Tidak ada service, query factory, atau schema baru. `poQueries.list(search)` sudah mem-key
cache per objek search, jadi `/purchase/po` dan `/purchase/draft` otomatis punya entri cache
terpisah tanpa kode tambahan. Invalidasi yang ada (`invalidatePurchaseAndForecast`) sudah
mencakup keduanya karena bekerja di level prefix key.

Alur: route `validateSearch` → `loader` prefetch → `usePurchaseOrderTableState(mode)` →
`queryParams` → `usePurchaseOrderQuery` → `poQueries.list` → `po.service.ts` `apiFetch`.

## 5. Error handling

Empty state dan error state dipakai ulang dari `components/index.tsx`, dengan teks empty
state mengikuti mode ("Belum ada Purchase Order" vs "Belum ada draft"). Tidak ada jalur
error baru: kedua page memanggil endpoint yang sama dengan query berbeda, sehingga
penanganan `ApiClientError` yang ada sudah cukup.

Kasus yang perlu diperhatikan: user membuka `/purchase/draft?status=CANCELLED` — `validateSearch`
menimpanya jadi `DRAFT`, halaman tetap menampilkan draft. Ini disengaja.

## 6. Testing

| Test | Isi |
|------|-----|
| `test/purchase/po/use.po.test.tsx` (update) | `usePurchaseOrderTableState({ mode: "draft" })` menghasilkan `queryParams.status === "DRAFT"` dan `open_only` undefined; mode `open` tetap `open_only: true` tanpa `status`. |
| `test/purchase/po/components/po-filters.test.tsx` (update) | Field Status tidak dirender saat mode draft; opsi DRAFT tidak ada di mode open. |
| `test/purchase/po/components/index.test.tsx` (update) | Mode draft merender candidates card + tombol Buat PO; mode open tidak. |

Test backend tidak perlu ditambah — perilaku `list()` tidak berubah dan sudah tercakup
`po.service.test.ts`.

## 7. Risiko

| Risiko | Mitigasi |
|--------|----------|
| Bookmark lama `/purchase/po?status=DRAFT` | Masih berfungsi (BE tetap menerimanya), hanya tidak bisa lagi dibentuk dari UI. Tidak perlu redirect. |
| `components/index.tsx` tumbuh melewati 400 baris (F003) | Saat ini 147 baris; penambahan ~40 baris masih jauh di bawah ambang. |
| Sidebar dua item mirip membingungkan | Judul dibedakan tegas ("Purchase Order" vs "Purchase Draft") dan ikon berbeda. |

## 8. SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | Ya | `mode` bertipe union literal `PurchaseOrderListMode`; tidak ada cast baru. Cast `as QueryPurchaseOrderDTO` yang sudah ada di `index.tsx:59` dipertahankan apa adanya, tidak ditambah. |
| Return type `unknown` — use specific DTO (F006) | Ya | Tidak ada exported function baru; `usePurchaseOrderTableState` tetap mengembalikan `PurchaseOrderTableState`. |
| Mutation-hook naming (F002) | Tidak | Tidak ada hook mutation baru. |
| Component ≤400 lines (F003, advisory) | Ya | `components/index.tsx` 147 → ~190 baris; `po-filter-dialog.tsx` menyusut. |
| useMutation explicit generic (F004) | Tidak | Tidak ada `useMutation` baru. |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | Ya | Tidak ada `z.object` baru. `QueryPurchaseOrderSchema` diimpor dari `@erp/shared/purchase/po/po.schema`. `PurchaseOrderListMode` adalah tipe UI, bukan wire contract. |
| No cross-feature .service.ts import (FS1) | Ya | Route draft mengimpor `poQueries` (queries layer) dan komponen, bukan `.service.ts`. |
| Layer direction (FL1-FL3) | Ya | Arah tetap schema → service → queries → hooks → components. Prop `mode` mengalir turun dari route ke komponen, tidak ada layer bawah yang mengimpor layer atas. |
| Leaf-prefix naming (FN1) | Ya | Tidak ada file baru di `features/`; file route bernama `index.tsx` di folder `purchase/draft/`. |
