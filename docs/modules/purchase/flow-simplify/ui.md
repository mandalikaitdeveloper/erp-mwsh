# Purchase — UI

Status: planned. See [requirements](README.md) and [API](api.md).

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
WO Siap Dibeli · Periode · Cari Material @table
Draf PO · Cari Draf @table
```

| Element | Data and action | Endpoint | Permission | AC |
|---|---|---|---|---|
| Category, status, search | Query and active filters. Open record by its identifier. | GET /purchase/po | Category PO read | AC25, AC26 |
| Buat PO | Two choices with equal emphasis: “Buat PO dari WO” and “Buat PO Manual”. | Local navigation | Category draft capability | AC19 |
| Draf & WO | Show WO Siap Dibeli above Draf PO in one view. Apply the same category to both lists. | GET /purchase/po; GET /purchase/po/candidates/ready | Category PO read | AC29, AC30 |
| Page shortcuts | “Buat PO dari WO” focuses the WO section. “Ke Draf PO” focuses the draft section. | Local navigation | Category PO read; draft capability to start creation | AC19, AC29 |
| Menunggu Persetujuan | Apply PENDING_APPROVAL; retain category and expose matching links. | GET /purchase/po | Category PO read | AC17, AC25, AC26 |
| Approval PO navigation | Apply the saved mode. Hide the dedicated entry while disabled. | GET /purchase/po/settings | Category PO read; approval permission for the enabled menu | AC18 |

The document list keeps infinite loading. Keep the per-item view for supported lifecycle states. Use one category filter and keep each section's search in the URL. “Semua kategori” uses the viewer's permitted categories. Preserve draft history access. Each section keeps its own loading, empty, and retry states.

### WO Siap Dibeli

Paged section inside the “Draf & WO” list report. Show it on first entry. Keep the shared category, WO period, search, and page in URL search state. Reset the page when its filters change.

```wireframe
WO Siap Dibeli
Periode WO | Cari material WO
Kode Material · Sumber WO · Disetujui · Dialokasikan · Sisa @table
Sebelumnya | Halaman 1 | Berikutnya
```

| Element | Data and action | Endpoint | Permission | AC |
|---|---|---|---|---|
| Ready WO list | Show approved WO with remaining quantity. Select one row to continue. | GET /purchase/po/candidates/ready | Category PO read | AC1, AC2 |
| Pilih supplier | Show currency, suggested price, and eligible target draft. | GET /purchase/po/candidates/{bucket}/{rm_slug}/suppliers | Category PO read | AC3 |
| Tambahkan WO ke Draf | Review the quantity and target draft before allocation. Open that draft in the wizard after success. | POST /purchase/po/candidates/{bucket}/{rm_slug}/add-to-draft; GET /purchase/po/{slug} | Category draft capability | AC1, AC3 |

Keep the current WO approval and print consumers on their existing endpoints. Show an empty state for periods without eligible WOs and one for filters with no matches. If the supplier lookup fails, retain the selected WO and offer retry.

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
| Ringkasan | Read-only summary with links to prior steps. Display the requirements that apply before issuance. Save only from here. | POST /purchase/po or PUT /purchase/po/{slug} | Category draft capability | AC1, AC3, AC19, AC27 |

Allow incomplete drafts within existing draft rules. Use “Buat Draf” for a new record and “Simpan Draf” for edits. Start a WO wizard with the saved draft and its current version. If the buyer leaves, the WO allocation remains in the draft and navigation shows where to resume. Warn before leaving with unsaved wizard edits. On validation errors, keep entered values and locate the affected step and field. On a failed save, keep the form and allow retry. The final step remains read-only. A link returns to the step that owns each value.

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
| Ajukan / Terbitkan | Show action by the current mode. Confirm the refreshed action if the mode changed. | GET /purchase/po/settings/approval-policy; POST /purchase/po/{slug}/submit | Category order; category publish in direct mode | AC9–AC12, AC23, AC24 |
| Setujui / Minta Koreksi | Use existing decision actions for accessible pending POs. | Existing approval preview, approve, and request-correction paths | Category approve and eligible hierarchy | AC17 |
| Catat Kedatangan | Open the existing delivery note form. Show success and make the saved record discoverable. | POST /qc/incoming | QC incoming create and category receive | AC4, AC14 |
| Penerimaan | Show supplier remainder and current QC progress as separate measures. Preserve permission-gated Incoming links. | GET /purchase/po/{slug}; GET /qc/incoming | Category PO read; QC incoming read for links | AC4, AC14 |

Use the current category and destination information in the arrival form. Keep the existing arrival fields and behavior. The current QC Incoming screens are outside this design. Refresh PO coverage after a saved arrival. Keep existing PO print, amendment, cancellation, and payment actions available with their current permissions and status restrictions.

### Pengaturan System

Object page with the “Persetujuan PO” setting. The saved state remains visible while saving. Use an Alert if loading or updating fails. Offer a retry while the last confirmed state stays visible.

```wireframe
Pengaturan System
Persetujuan PO | Aktif / Nonaktif
Berlaku untuk pengajuan baru
```

| Element | Data and action | Endpoint | Permission | AC |
|---|---|---|---|---|
| Persetujuan PO | Show saved mode. Update one setting and refresh the displayed mode. | GET and PUT /purchase/po/settings/approval-policy | `system:settings:manage` (planned) | AC20–AC22, AC28 |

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
