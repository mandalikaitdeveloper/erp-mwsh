# Purchase simplify — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/purchase/`. Routes:
`apps/web/src/app/(application)/purchase/`. UIT document: `docs/testing/purchase-simplify-fe-uit.md`.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/purchase/po` | One PO list: category tabs, status tabs, "Per PO" / "Per Item" view (tab "Cancelled" only; "Ordered" lists items only since 2026-12-31) | any `purchase:po:<category>:read` | "+ Buat PO" (the category's draft capability bundle) | implemented |
| `/purchase/po/$slug` | PO detail | `purchase:po:<category>:read` | next action + "⋯" menu (BR5) | implemented |
| `/purchase/po/approvals` | Persetujuan PO | any approve key | approve, request correction | implemented (label change only) |
| `/purchase/po/deleted-drafts` | Draf Terhapus | any read key | – | implemented (label change only) |
| `/purchase/draft/*`, `/purchase/po/{fragrance,import,local}` | Redirect to `/purchase/po?category=…`. `/purchase/draft/*` opens tab Draf. `/purchase/po/*` opens tab Dipesan, or the lifecycle status the link names | – | – | implemented |
| `/purchase/discrepancy` | Laporan Selisih Terima | – | – | removed |
| `/purchase/docs` | Panduan Purchase | – | – | removed |
| `/purchase/po/create`, `/purchase/po/$slug/edit` | Unlinked create and edit routes | – | – | removed |

## List header and navigation

Status: implemented.
Plan: [PO header and navigation](../../../plans/2026-11-03-po-header-navigation.md).

The list header uses Poppins and the existing operational blue palette (DS-C01, DS-T01).
Its title uses natural casing and a solid primary color.
The subtitle describes the task: "Kelola pesanan dan pantau penerimaan barang."

- Desktop: the create action sits beside the title, at the right edge.
- Narrow screens: the create action sits below the title and description.
- Categories: a compact bordered selector follows the visible "Kategori" label.
- The active category uses a solid primary background and its matching foreground.
- Statuses: a separate underline tab row follows the categories.
- The active status uses a primary label and underline.
- Both groups retain the shared Radix keyboard behavior and visible focus indicators.
- Each group scrolls inside its own container when its options exceed the available width.

The parent page still filters categories by read permission.
The create action requires `purchaseCapabilityPermissions(category, "draft")`.
This bundle includes category read/write and the editor's lookup permissions.
Category and status callbacks keep the existing URL patches and list loading mode.
The local header component composes the shared Tabs primitive without changing it.

Verification: [PO header evidence](../../../reviews/2026-11-03-po-header-layout-fe-security.md).
The evidence distinguishes system-account browser checks from limited-permission unit checks.

## Sidebar

The sidebar follows the flat groups of PR #175 (sidebar regroup) on `main` (user decision 2026-10-27,
at the merge of `main`). This change only removes the "Panduan Purchase" link, because
`/purchase/docs` is removed. The other Purchasing links stay; the old category URLs redirect to
`/purchase/po` (BR4).

```text
Purchasing
├─ Approval PO        /purchase/po/approvals
├─ Purchase Draft ▸   /purchase/draft/{fragrance,import,local} → redirect
├─ Purchase Order ▸   /purchase/po/{fragrance,import,local}    → redirect
└─ Draft Logs         /purchase/po/deleted-drafts
Data master
└─ Jenis Biaya PO     /master/charge-category
```

Status: implemented (link removal only). The menu labels in this tree keep the `main` text; the
terms table below applies to the Purchase screens, not to the sidebar.

Active state (L060): the six category links redirect, so each declares `activeOn` for `/purchase/po`
(`features/purchase/po/po-navigation.ts`). The `category` param and the tab half pick one link: Draf
(any status that is not a lifecycle status) or the lifecycle tabs (`ORDERED`, `PARTIALLY_RECEIVED`,
`RECEIVED`, `CANCELLED`).
## Wireframes

### List `/purchase/po`

```wireframe
Sidebar @sidebar | Pesanan Pembelian (PO) @primary | + Buat PO @primary
Kelola pesanan dan pantau penerimaan barang. @muted
Kategori: Fragrance | Impor | Lokal @tabs
Draf | Dipesan | Sebagian Diterima | Diterima | Dibatalkan @tabs
Kebutuhan dari WO (only on tab Draf) @card
Per PO / Per Item (tab "Cancelled" only since 2026-12-31) @tabs
Cari No. PO / supplier | Supplier | Periode | Filter
Table (existing infinite + virtual mode) @table
Status row inside the table: Menampilkan N dari total, Memuat..., Muat lagi (fallback) @muted
```

### Detail header `/purchase/po/$slug`

```wireframe
PO-2026-10-0012 · Dipesan @badge
Terima Barang @primary | Ubah PO | ⋯ @muted
⋯ → Cetak PDF · Kelola Biaya · Kelola Termin · Batalkan Sisa · Hapus Draf
```

Primary actions by status (shown only with the permission; the rest go to "⋯"):

| Status | Primary 1 | Primary 2 |
|---|---|---|
| Draf | Ajukan Persetujuan | Ubah Draf |
| Menunggu Persetujuan | Setujui PO (when `viewer_can_decide`) | Minta Koreksi |
| Dipesan, Sebagian Diterima | Terima Barang | Ubah PO |
| Diterima, Dibatalkan | Cetak PDF | – |

"Kelola Biaya" and "Kelola Termin" open the editor drawer at its charges or terms section; `po-subform-drawer.tsx` goes away.

## Terms

One term per meaning on every Purchase screen, print, and toast. Code identifiers do not change.

| Old text | New text |
|---|---|
| Purchase Order, Purchase Draft (page titles) | Pesanan Pembelian (PO) |
| Draft Logs, Riwayat Draft PO Terhapus | Draf Terhapus |
| Approval PO, Approval Purchase Order | Persetujuan PO |
| Import, Local | Impor, Lokal |
| Draft | Draf |
| Menunggu Approval | Menunggu Persetujuan |
| Approval Disetujui | Disetujui |
| Ordered | Dipesan |
| Sebagian | Sebagian Diterima |
| Batal | Dibatalkan |
| Amend, Simpan Amend | Ubah PO, Simpan Perubahan |
| Edit Draft, Edit Purchase Order | Ubah Draf |
| Cancel Sisa, Cancel Sisa PO | Batalkan Sisa |
| Catat Kedatangan, Terima, Receipt | Terima Barang |
| Receipt History | Riwayat Penerimaan |
| Reversal | Pembatalan Penerimaan |
| Missing QTY, Missing | Qty Kurang |
| over-receipt | Kelebihan Terima |
| Qty Order | Qty Pesan |
| Total Line | Total Baris |
| ETA | Estimasi Tiba |
| Lead Time | Waktu Kirim |
| MOQ | Min. Order |
| Candidates, Kandidat | Kebutuhan dari WO |
| Approve Work Order | Setujui WO |
| Dalam QC / Sisa Supplier | Sedang Diperiksa / Belum Dikirim |
| RM, UOM (column headers) | Bahan Baku, Satuan |

"PO" and "WO" stay as abbreviations. "Fragrance" stays: it is the category name.
Status labels come from one map in `apps/web/src/features/purchase/po/`.

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | `maxPages` | Load trigger | `staleTime` | Decided |
|---|---|---|---|---|---|---|
| `/purchase/po` (Per Item on "Ordered"; Per PO or Per Item by choice on "Cancelled"; Per PO on the other tabs) | infinite + virtual | 25 | none | auto-load near the end of the table; "Muat lagi" fallback in the table's last row | 30 s | 2026-10-27, by user; auto-load and no `maxPages`: 2026-11-23, by user |
| `/purchase/po/approvals` | paged (unchanged) | 25 | – | – | 30 s | unchanged |

## List state in the URL (FD04)

| URL param | Control | Default |
|---|---|---|
| `category` | category tab | first category the actor can read |
| `status` | status tab (`DRAFT` maps to `scope=draft`) | `DRAFT` |
| `search` | search input | empty |
| `supplier_slug` | supplier filter | all |
| `po_month`, `po_year` | period filter | all |
| `view` | "Per PO" / "Per Item"; shown on tab "Cancelled" only; "Ordered" ignores it (2026-12-31) | stored per user (existing) |
