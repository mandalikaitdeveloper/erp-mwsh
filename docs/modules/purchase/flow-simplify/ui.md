# Purchase — UI

Status: implemented. See [requirements](README.md) and [API](api.md).

## Screen flow

```mermaid
flowchart LR
  List["Purchasing / approver: Pesanan Pembelian"] -->|Draf & WO opens by default| WO["WO Siap Dibeli / Draf PO"]
  List -->|Buat PO Manual| Draft["Formulir Draf PO"]
  WO -->|Tambahkan WO ke Draf| Draft
  Draft -->|Buat Draf / Simpan Draf| Detail["Detail PO"]
  List -->|Buka PO| Detail
  WO -->|Buka Draf| Detail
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

List report at `/purchase/po`. One Purchasing menu opens “Draf & WO” by default. Legacy category links carry category, status, and applicable filters into the main list.

```wireframe
Pesanan Pembelian | Buat PO @primary
Draf & WO | Menunggu Persetujuan | Terbuka | Selesai | Dibatalkan | Semua
Kategori WO dan Draf | Ke Draf PO
Kebutuhan dari WO (per kategori) · Periode · Cetak / PDF @table
WO Siap Dibeli · Periode · Cari Material @table
Draf PO · Cari Draf @table
```

| Element | Data and action | Endpoint | Permission | AC |
|---|---|---|---|---|
| Category, status, search | Query and active filters. Open record by its identifier. | GET /purchase/po | Category PO read | AC25, AC26 |
| Buat PO | Two choices with equal emphasis: “Buat PO dari WO” and “Buat PO Manual”. | Local navigation | Category draft capability | AC19 |
| Draf & WO | Show Kebutuhan dari WO, then WO Siap Dibeli, then Draf PO in one view. Apply the same category to all lists. | GET /purchase/po; GET /purchase/po/candidates/{bucket}; GET /purchase/po/candidates/ready | Category PO read | AC29, AC30 |
| Page shortcuts | “Buat PO dari WO” focuses the WO section. “Ke Draf PO” focuses the draft section. | Local navigation | Category PO read; draft capability to start creation | AC19, AC29 |
| Menunggu Persetujuan | Apply PENDING_APPROVAL; retain category and expose matching links. | GET /purchase/po | Category PO read | AC17, AC25, AC26 |
| Approval PO navigation | Show the dedicated entry only after the read confirms active mode. Keep the pending filter available during loading and failure. | GET /purchase/po/settings | Category PO read and approval permission for the dedicated entry | AC18 |
| Per item and draft history | Keep the current lifecycle per-item list and the links to deleted draft history. Within “Terbuka,” choose one of its two statuses for the existing per-item query. | GET /purchase/po/lines; GET /purchase/po/deleted-drafts and /purchase/po/deleted-drafts/{id} | Category PO read | Existing |

The document list keeps infinite loading. Keep the per-item view for supported lifecycle states. Use one category filter and keep each section's search in the URL. “Semua kategori” uses the viewer's permitted categories. Preserve draft history access. Each section keeps its own loading, empty, and retry states.

### Kebutuhan dari WO

Card per category inside the “Draf & WO” list report, above “WO Siap Dibeli”. With “Semua kategori,” show one card for each readable category. The title names the category. The card and “WO Siap Dibeli” share one WO period: `wo_month` and `wo_year`, or the current business month. A new period resets the WO page. User decision 2026-11-20: Purchasing sees the WOs that are not yet fully in a draft, and approves or corrects them here ([bug plan](../../../plans/2026-11-20-purchase-wo-candidate-card.md)).

| Element | Data and action | Endpoint | Permission | AC |
|---|---|---|---|---|
| Candidate list | Show DRAFT and APPROVED WOs with remaining quantity. Filter by WO status and search. | GET /purchase/po/candidates/{bucket} | Category PO read | AC1, AC2 |
| Approve and correction | Approve a DRAFT WO, one or in bulk. Save or delete the recommendation correction. | POST .../work-order/approve, .../work-order/approve-bulk; PUT and DELETE .../correction | Category candidate approve; category candidate correction | Existing |
| Cetak / PDF | Print all rows or the selected rows of the card. | Client print of the loaded rows | Category PO read | Existing |
| Tambah ke draf | Add an APPROVED WO to a draft. | POST /purchase/po/candidates/{bucket}/{rm_slug}/add-to-draft | Category draft capability | AC1, AC3 |

### WO Siap Dibeli

Paged section inside the “Draf & WO” list report. Show it on first entry. Display the current business month in the period field by default. Keep the shared category, WO period, search, and page in URL search state. Reset the page when its filters change.

```wireframe
WO Siap Dibeli
Periode WO | Cari material WO
Kode Material · Kategori · Sumber WO · Disetujui · Dialokasikan · Sisa @table
Sebelumnya | Halaman 1 | Berikutnya
```

| Element | Data and action | Endpoint | Permission | AC |
|---|---|---|---|---|
| Ready WO list | Show approved WO with remaining quantity. Select one row to continue. | GET /purchase/po/candidates/ready | Category PO read | AC1, AC2 |
| Pilih supplier | Show currency, suggested price, and eligible target draft. | GET /purchase/po/candidates/{bucket}/{rm_slug}/suppliers | Category PO read | AC3 |
| Tambahkan WO ke Draf | Review the quantity and target draft before allocation. Open that draft in the wizard after success. | POST /purchase/po/candidates/{bucket}/{rm_slug}/add-to-draft; GET /purchase/po/{slug} | Category draft capability | AC1, AC3 |

Keep current WO approval and print consumers. Show an empty state for each filter scenario. Retain the selected WO when supplier lookup fails. On an allocation conflict, refresh the eligible quantity and supplier details. Require reconfirmation for a changed request.

### Formulir Draf PO

Wizard for both entries and draft edits. Use one form state and four steps. Persist draft changes from the read-only summary. Back and forward inside the wizard retain input.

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

Use current category and destination information in the arrival form. Refresh PO coverage after a saved arrival. Preserve the same submission key after an unknown response to replay the same request. Issue a new key after a confirmed policy conflict and a new confirmation. Link server completeness errors to the relevant wizard step.

### Pengaturan System

Object page with the saved “Persetujuan PO” mode. Use a mode field and a required reason. Save with “Terapkan”. On a revision conflict, reload the current mode and keep the proposed mode and reason for review. Require a new apply action.

```wireframe
Pengaturan System
Persetujuan PO | Mode saat ini
Aktif / Nonaktif | Alasan perubahan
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
