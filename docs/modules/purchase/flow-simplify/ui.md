# Purchase — UI

Status: implemented. See [requirements](README.md) and [API](api.md).

## Screen flow

```mermaid
flowchart LR
  List["Purchasing / approver: Pesanan Pembelian"] -->|Kebutuhan WO opens by default| WO["Kebutuhan dari WO"]
  WO -->|Tab Draf| Drafts["Draf PO"]
  List -->|Buat PO Manual| Draft["Formulir Draf PO"]
  WO -->|Tambah ke draf| Draft
  Draft -->|Buat Draf / Simpan Draf| Detail["Detail PO"]
  List -->|Buka PO| Detail
  Drafts -->|Buka Draf| Detail
  Detail -->|Ubah Draf| Draft
  Detail -->|Ajukan / Terbitkan| Decision["Tinjau tindakan"]
  Decision -->|Selesai| Detail
  Detail -->|Catat Kedatangan| Arrival["Catat Kedatangan"]
  Arrival -->|Kembali ke PO| Detail
  Admin["Pemegang izin: Pengaturan System"] -->|Persetujuan PO| Policy["Aktif / Nonaktif"]
```

## Elements

Paths below omit the `/api/app` prefix. Read category permissions before showing category data.

### Pesanan Pembelian

**Change by PU1** (implemented (`docs/plans/2026-12-28-purchase-draft-po-core.md`), [draft-po-management ui.md](../draft-po-management/ui.md)): the tabs become
"Draft", "Waiting Approval", "Revision", "Ordered", "Cancelled" (default "Draft"). The tab "Kebutuhan WO", the menu "Buat PO
dari WO", and the tabs "Terbuka", "Selesai", and "Semua" are removed. "Buat PO" opens the manual PO only. The list gains the
source and Priority badges and the bulk "Ajukan Persetujuan". **Superseded by PU1:** the target list is
[draft-po-management ui.md → PO list](../draft-po-management/ui.md#po-list-purchasepo). The description, wireframe, and
element rows below are historical. They describe the implemented state before PU1 and are not the target screen.

**Historical (superseded by PU1).** List report at `/purchase/po`. One Purchasing menu opens “Kebutuhan WO” by default. Legacy category links carry category, status, and applicable filters into the main list. User decision 2026-12-02: the list shows one category at a time, and the tabs follow the purchase flow. Each tab shows one list with one period ([bug plan](../../../plans/2026-12-02-purchase-po-list-layout.md)).

```wireframe
Pesanan Pembelian | Buat PO @primary
Kategori PO | Fragrance · Impor · Lokal
Kebutuhan WO | Draf | Menunggu Persetujuan | Terbuka | Selesai | Dibatalkan | Semua
Tab Kebutuhan WO: Kebutuhan dari WO (kategori aktif) · Periode WO · Cetak / PDF @table
Document tabs: [Cari PO / bahan baku] [Periode PO] [Filter] [Reset] [Per PO | Per Item] [Kolom] @table
```

| Element | Data and action | Endpoint | Permission | AC |
|---|---|---|---|---|
| Category | One readable category at a time; no “Semua kategori”. A URL without a category redirects to the first readable category: Fragrance, Impor, Lokal. Show one readable category as text. For multiple choices, show labeled segments below the page title and check the active choice. | Route guard | Category PO read | AC30 |
| Status, search | Place stage tabs at the top of the list panel. Keep the active stage and filters when the category changes. Open record by its identifier. | GET /purchase/po | Category PO read | AC25, AC26 |
| Buat PO | Two choices with equal emphasis: “Buat PO dari WO” and “Buat PO Manual”. | Local navigation | Category draft capability | AC19 |
| Kebutuhan WO | Show the Kebutuhan dari WO card of the active category. No `status` and no `scope` in the URL open this tab. The route loads no PO feed here. | GET /purchase/po/candidates/{bucket} | Category PO read | AC29, AC30 |
| Draf | Show the draft list of the active category. `status=DRAFT` opens this tab. | GET /purchase/po | Category PO read | AC29, AC30 |
| Buat PO dari WO, Buat PO Manual | “Buat PO dari WO” opens the Kebutuhan WO tab. “Buat PO Manual” opens the wizard in the active category when the user can draft there; otherwise the user picks a category. Leaving the wizard without a draft opens the Draf tab. | Local navigation | Category PO read; draft capability to start creation | AC19, AC29 |
| Menunggu Persetujuan | Apply PENDING_APPROVAL; retain category and expose matching links. | GET /purchase/po | Category PO read | AC17, AC25, AC26 |
| Approval PO navigation | Show the dedicated entry only after the read confirms active mode. Keep the pending filter available during loading and failure. | GET /purchase/po/settings | Category PO read and approval permission for the dedicated entry | AC18 |
| Per item and draft history | Keep the current lifecycle per-item list and the links to deleted draft history. Within “Terbuka,” choose one of its two statuses for the existing per-item query. | GET /purchase/po/lines; GET /purchase/po/deleted-drafts and /purchase/po/deleted-drafts/{id} | Category PO read | Existing |

The document list keeps infinite loading. Keep the per-item view for supported lifecycle states. Use one category filter and keep each tab's search in the URL. The list never combines categories. Preserve draft history access. Each tab keeps its own loading, empty, and retry states. Keep the current WO approval and print consumers. Retain the selected WO when supplier lookup fails. On an allocation conflict, refresh the eligible quantity and supplier details. Require reconfirmation for a changed request.

### Kebutuhan dari WO

**Change by PU1** (implemented (`docs/plans/2026-12-28-purchase-draft-po-core.md`), [draft-po-management BR1, BR17](../draft-po-management/README.md)): this card
leaves `/purchase/po`. It moves to the page "Kandidat WO Lama" (`/purchase/candidates`) for unfinished legacy units only.
Old `/purchase/candidates/*` links open that page. **Superseded by PU1:** the target page is
[draft-po-management ui.md → Kandidat WO Lama](../draft-po-management/ui.md#kandidat-wo-lama-purchasecandidates). The
text and rows below are historical for `/purchase/po`.

**Historical (superseded by PU1).** One card for the active category on the “Kebutuhan WO” tab. The title names the category. The card uses one WO period: `wo_month` and `wo_year`, or the current business month. The empty card says "Tidak ada bahan baku yang perlu dipesan pada periode ini." There is no separate “WO Siap Dibeli” list. Old `/purchase/candidates/*` links open this tab. Old links with `wo_search` or `wo_page` open the page and the route drops both keys. User decision 2026-11-20: Purchasing sees the WOs that are not yet fully in a draft, and approves or corrects them here ([bug plan](../../../plans/2026-11-20-purchase-wo-candidate-card.md)). User decision 2026-11-20, second correction: the flow is the original one, WO candidate (correction, approve, Tambah ke draf), then Draf PO, then approval or PO open: "WO di isi, lalu keluar WO Candidate purchase -> bisa di correction, if approve masuk PO Draft baru Purchase proses semuanya mulai dari input biaya hingga pajak lalu termin juga - setelah itu bisa ajukan approval / if disabled langsung PO open" ([bug plan](../../../plans/2026-11-20-purchase-wo-ready-duplicate.md)).

| Element | Data and action | Endpoint | Permission | AC |
|---|---|---|---|---|
| Candidate list | Show DRAFT and APPROVED WOs with remaining quantity. Filter by WO status and search. | GET /purchase/po/candidates/{bucket} | Category PO read | AC1, AC2 |
| Approve and correction | Approve a DRAFT WO, one or in bulk. Save or delete the recommendation correction. | POST .../work-order/approve, .../work-order/approve-bulk; PUT and DELETE .../correction | Category candidate approve; category candidate correction | Existing |
| Cetak / PDF | Print all rows or the selected rows of the card. | Client print of the loaded rows | Category PO read | Existing |
| Pilih supplier | Show currency, suggested price, and eligible target draft. | GET /purchase/po/candidates/{bucket}/{rm_slug}/suppliers | Category PO read | AC3 |
| Tambah ke draf | Add an APPROVED WO to a draft. Review the quantity and target draft first. The page stays and shows a notice with the link to the draft. | POST /purchase/po/candidates/{bucket}/{rm_slug}/add-to-draft | Category draft capability | AC1, AC3 |

### Formulir Draf PO

**Change by PU1** (implemented (`docs/plans/2026-12-28-purchase-draft-po-core.md`), [draft-po-management BR7](../draft-po-management/README.md)): the wizard and the
financials side panel are replaced by one object page with five sections (Informasi Supplier, Item Bahan Baku, Harga dan
Pajak, Pembayaran dan Pengiriman, Ringkasan) and the actions "Buat Draf" (before the first save) or "Simpan Draf" (after
it), "Pratinjau PO", and "Ajukan Persetujuan". This replaces Q15 (request §6.3 is newer). **Superseded by PU1:** the
target screen is [draft-po-management ui.md → Manual PO page](../draft-po-management/ui.md#manual-po-page-purchaseponew-and-purchaseposlugedit).
The wizard specification below (wireframe, step rows, and rules) is historical and is not the target screen.

**Historical (superseded by PU1).** Wizard for both entries and draft edits. Use one form state and four steps. Persist draft changes from the read-only summary. Back and forward inside the wizard retain input.

```wireframe
Draf PO | Dari WO / Manual
1 Supplier dan Tujuan | 2 Material | 3 Biaya dan Termin | 4 Ringkasan
Isian atau ringkasan langkah aktif @table
Kembali @muted | Lanjut @primary
```

| Step | Data and action | Endpoint | Permission | AC |
|---|---|---|---|---|
| Supplier dan Tujuan | Supplier, PO date, delivery estimate, warehouse, currency, rate when applicable. Keep supplier locked on an existing draft. | Current supplier, warehouse and exchange-rate lookups | Existing lookup and draft capabilities | AC3, AC19, AC27 |
| Material | Add or edit rows. Show unit, quantity, price, WO references, and remaining allocation where known. | Current supplier-material lookups and selected candidate data | Existing lookup and draft capabilities | AC1, AC2, AC3 |
| Biaya dan Termin | Group applicable charges, tax, discounts, payment terms, and notes. Show supplier payable separately from total. | Current charge category lookup and draft DTO | Existing lookup and draft capabilities | AC9, AC27 |
| Ringkasan | Read-only summary of current form values. Show draft validation and explain that the saved detail checks publication readiness. Save only from here. | POST /purchase/po or PUT /purchase/po/{slug} | Category draft capability | AC1, AC3, AC19, AC27 |

Allow incomplete drafts within existing draft rules. Start a WO wizard with the saved draft and current version. That draft remains available in the draft list. Warn before leaving with unsaved edits. Preserve inputs on validation, lookup, or save failure. Offer local retry for failed lookups. On stale draft version, load the saved version before retry. Keep unsaved edits available for review. The final step links back to the step that owns each value.

### Detail PO

Object page. Show identity, status, and up to five key facts. Show the next available task and put secondary functions under “Lainnya.” Allow one primary action.

```wireframe
Nomor PO / Draf | Status | Tindakan utama @primary
Supplier | Tanggal | Gudang | Total
Material dan jumlah @table
Penerimaan · Sisa Supplier · Riwayat Kedatangan @table
Biaya dan Termin | Riwayat Perubahan
```

| Element | Data and action | Endpoint | Permission | AC |
|---|---|---|---|---|
| Draf | Show server completeness and start edit. | GET /purchase/po/{slug} | Category PO read, write for edits | AC9, AC27 |
| Ajukan / Terbitkan | Show the action by mode and permission. On stale mode, reload policy. Ask for a new confirmation only for a permitted new action. Explain missing publish access when applicable. | GET /purchase/po/settings/approval-policy; POST /purchase/po/{slug}/submit | Category order; category publish in direct mode | AC9–AC12, AC23, AC24, AC31, AC32 |
| Setujui / Minta Koreksi | Use existing decision actions for accessible pending POs. | Existing approval preview, approve, and request-correction paths | Category approve and eligible hierarchy | AC17 |
| Catat Kedatangan | Open the existing delivery note form. Show success and make the saved record discoverable. | POST /qc/incoming | QC incoming create and category receive | AC4, AC14 |
| Penerimaan | Show supplier remainder and current QC progress from PO detail. | GET /purchase/po/{slug} | Category PO read | AC4, AC14 |
| Riwayat Kedatangan | Query and show the Incoming list only when QC read access is present. | GET /qc/incoming | Category PO read and QC incoming read | AC14 |
| Lainnya and terms | Keep print, amendment, cancellation, and payment actions. Print from existing detail data. | See the retained actions in [API](api.md). | Existing action restrictions | Existing |

The implemented `Cetak PDF` layout follows the company PO form in A4 portrait. It shows PO identity, supplier, products, payment terms, notes, totals, and signatures. Fields without a source stay blank. The final total is the supplier payable. Third-party charges appear separately. See the [print layout plan](../../../plans/2026-11-25-official-po-print-layout.md).

Set the public `VITE_PO_PRINT_*` values before building the web app to add the company letterhead. An empty company name uses the deployment brand. The [environment template](../../../../apps/web/.env.example) lists the fields.

Use current category and destination information in the arrival form. Refresh PO coverage after a saved arrival. Preserve the same submission key after an unknown response to replay the same request. Issue a new key after a confirmed policy conflict and a new confirmation. Link server completeness errors to the relevant wizard step.

### Pengaturan System

Object page with the saved “Persetujuan PO” mode. Use a mode field and a required reason. Save with “Terapkan”. On a revision conflict, reload the current mode and keep the proposed mode and reason for review. Require a new apply action.

```wireframe
Pengaturan System
Persetujuan PO | Mode saat ini
Aktif / Nonaktif | Catatan perubahan
Terapkan @primary
```

| Element | Data and action | Endpoint | Permission | AC |
|---|---|---|---|---|
| Persetujuan PO | Show saved mode. Apply an enabled or disabled selection with a nonblank reason. | GET and PUT /purchase/po/settings/approval-policy | `system:settings:manage` | AC20–AC22, AC28, AC33, AC34 |

## Permission matrix

Apply category permissions to the record's category. “Allow” means the actor holds the listed capabilities. Actors can hold more than one capability.

| Action | PO reader | Purchasing writer | Eligible approver | Settings manager only |
|---|---|---|---|---|
| View scoped PO and pending filter | Allow | Allow with read | Allow with read | Deny |
| Create and edit draft | Deny | Allow with draft capability | Deny | Deny |
| Submit or publish | Deny | Allow with order and publish when required | Deny | Deny |
| Decide pending PO | Deny | Deny | Allow | Deny |
| Record arrival | Deny | Allow with QC create and PO receive | Deny | Deny |
| View and change system setting | Deny | Deny | Deny | Allow |

## Change 2026-12-14: charges and terms leave the draft wizard

Plan: [2026-12-14-purchase-po-draft-submit-form](../../../plans/2026-12-14-purchase-po-draft-submit-form.md). It replaces the step table of `Formulir Draf PO` and the `Ajukan / Terbitkan` row of `Detail PO` above.

```mermaid
flowchart LR
  New["Formulir Draf PO (3 langkah)"] -->|Buat Draf| Detail["Detail PO (DRAFT)"]
  Detail -->|Kelola Biaya dan Termin| Form["Form Biaya dan Termin"]
  Form -->|Simpan| Detail
  Detail -->|Ajukan Persetujuan, biaya dan termin kosong| Form
  Form -->|Simpan dan Lanjut| Recap["Ringkasan pengajuan"]
  Detail -->|Ajukan Persetujuan, ada data| Recap
  Recap -->|Ajukan approval| Detail
```

### Formulir Draf PO

The wizard summary only saves the draft ("Buat Draf" or "Simpan Perubahan"), as before. The submit is a separate command on `Detail PO` with its own recap dialog (ERP decision on DS-F05). Three steps for a manual draft, a WO draft, and an edit of a draft: 1 Supplier dan Tujuan, 2 Material, 3 Ringkasan. The step "Biaya dan Termin" is gone. The field "Catatan" moves to step 1. The form keeps the charges, terms, and flags of an existing draft in its state, so a save from the wizard never clears them. A new draft sends none.

### Form Biaya dan Termin

A side sheet (`Sheet`, like the Amend drawer). It holds the switches "Tanpa biaya tambahan" and "Non-PPN", the charge editor, and the term editor, with the supplier payable shown under the charges. Every field can stay empty. Given terms must total 100%. The sheet shows the gap and blocks the save otherwise.

| Element | Data and action | Endpoint | Permission | AC |
|---|---|---|---|---|
| Kelola Biaya dan Termin | Opens the sheet. A menu item "Aksi lainnya" of a `DRAFT` PO (one item, it replaces "Kelola Biaya" and "Kelola Termin"). The button "Lengkapi" of a financial gap in "Yang perlu dilengkapi sebelum terbit" opens it too. Not shown for any other status. | none | Category PO write | AC8, AC12 |
| Simpan | Saves charges, terms, and flags. Closes the sheet. | PATCH /purchase/po/{slug}/financials | Category PO write | AC10 |
| Simpan dan Lanjut | Shown when the sheet opened from "Ajukan Persetujuan". Saves, then opens the recap with the PO of the save response. A lost answer is checked by a refetch (BR8); while the state is unknown the sheet is locked and "Periksa Data" repeats the check. | PATCH /purchase/po/{slug}/financials | Category PO write and order | AC4, AC5, AC6 |

### Ringkasan pengajuan (SubmitDialog)

"Ajukan Persetujuan" first checks the draft. If charges, terms, and both flags are all unset, it opens the sheet in the "Simpan dan Lanjut" mode. Otherwise the recap opens at once. The recap adds a block "Biaya dan Termin": each charge, the VAT choice, each term with its amount and due date, and the supplier payable. With no terms, the block shows this warning: "Tanpa termin, pembayaran belum bisa dicatat. Tambahkan termin lewat Ubah PO setelah PO disetujui." If the save passes and the submit fails, the dialog says that the submit failed and that the saved values stay.

The card "Termin Pembayaran" of an approved PO without terms says "Pembayaran belum bisa dicatat. Tambahkan termin lewat Ubah PO." and shows no payment button (live QA 2026-12-14).

After a stale-version reload in the wizard, the saved charges, terms, and flags stay, and the review lists only what the buyer typed (BR10). A link with `step=charges` opens step 1 (BR11). A problem in charges or terms on the wizard summary shows as text, because no step owns it.

Verification: unit tests per [plan](../../../plans/2026-12-14-purchase-po-draft-submit-form.md); live QA of the updated screens.
