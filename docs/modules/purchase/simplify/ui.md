# Purchase simplify — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/purchase/`. Routes:
`apps/web/src/app/(application)/purchase/`. UIT document: `docs/testing/purchase-simplify-fe-uit.md`.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/purchase/po` | One PO list: category tabs, status tabs, "Per PO" / "Per Item" view (lifecycle tabs only) | any `purchase:po:<category>:read` | "+ Buat PO" (write key of the tab category) | planned |
| `/purchase/po/$slug` | PO detail | `purchase:po:<category>:read` | next action + "⋯" menu (BR5) | planned |
| `/purchase/po/approvals` | Persetujuan PO | any approve key | approve, request correction | implemented (label change only) |
| `/purchase/po/deleted-drafts` | Draf Terhapus | any read key | – | implemented (label change only) |
| `/purchase/draft/*`, `/purchase/po/{fragrance,import,local}` | Redirect to `/purchase/po?category=…` | – | – | planned |
| `/purchase/discrepancy` | Laporan Selisih Terima | – | – | removed (planned) |
| `/purchase/docs` | Panduan Purchase | – | – | removed (planned) |
| `/purchase/po/create`, `/purchase/po/$slug/edit` | Unlinked create and edit routes | – | – | removed (planned) |

## Sidebar

```text
Pembelian
├─ Pesanan Pembelian (PO)   /purchase/po
├─ Persetujuan PO           /purchase/po/approvals
├─ Draf Terhapus            /purchase/po/deleted-drafts
└─ Jenis Biaya              /master/charge-category
```

Before: 4 groups, 9 leaves. After: 4 leaves.

## Wireframes

### List `/purchase/po`

```wireframe
Sidebar @sidebar | Pesanan Pembelian (PO) @primary
Fragrance | Impor | Lokal @tabs
Draf | Dipesan | Sebagian Diterima | Diterima | Dibatalkan @tabs
Cari No. PO / supplier | Supplier | Periode | Per PO / Per Item | + Buat PO @primary
Kebutuhan dari WO (only on tab Draf) @card
Table (virtual rows, loads more on scroll) @table
Memuat… @muted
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
| Purchase (menu group) | Pembelian |
| Purchase Order, Purchase Draft | Pesanan Pembelian (PO) |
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

| Screen | Mode | Page size | `maxPages` | `staleTime` | Decided |
|---|---|---|---|---|---|
| `/purchase/po` (Per PO; Per Item on lifecycle tabs) | infinite + virtual | 25 | 10 | 30 s | 2026-10-27, by user |
| `/purchase/po/approvals` | paged (unchanged) | 25 | – | 30 s | unchanged |

## List state in the URL (FD04)

| URL param | Control | Default |
|---|---|---|
| `category` | category tab | first category the actor can read |
| `status` | status tab (`DRAFT` maps to `scope=draft`) | `DRAFT` |
| `search` | search input | empty |
| `supplier_slug` | supplier filter | all |
| `po_month`, `po_year` | period filter | all |
| `view` | "Per PO" / "Per Item"; hidden on tab Draf | stored per user (existing) |
