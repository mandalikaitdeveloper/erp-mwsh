# Responsive RM Recommendation — UI

Implemented · [V2 option A](README.md#selection-decision) · [Implementation plan](../../../plans/2026-12-28-recommendation-responsive.md)
Use the V2 selection model with the [V3 presentation changes](../../../plans/2026-12-28-rm-interaction-polish.md). Compare the same role, stage, data, scroll position and width.
The example combines permissions to show interactions. Production uses each user's actual grants.

## Screen flow

```mermaid
flowchart LR
  users["Reader, planner, WO editor, PPIC"] --> list["Rekomendasi · group and period"]
  list -->|Filter or gear| options["Filter / Pengaturan"]
  options -->|Apply or cancel| list
  list -->|Card or Detail| item["Rincian RM"]
  item -->|Edit| dialog["Existing WO, override or note dialog"]
  list -->|Count| picks["RM terpilih"]
  picks -->|Buka halaman| list
  list -->|Priority| priority["Choose value and save"]
  list -->|Unit panel| unit["Pembelian per WO / Rincian PO / Riwayat Perubahan"]
  unit -->|Authorized action| sign["Existing signed dialog"]
  manager["Manager SC"] -->|Persetujuan| sheet["Monthly worklist"]
  sheet -->|Open unit| list
  sheet -->|Decision| sign
```

## Screen design decisions

| Screen | Floorplan and scope | Actions and messages |
|---|---|---|
| S1 · `/forecast/rm?group=…` | One list report for the [four groups](README.md#scope). Keep the existing shell, URL and redirects. | Search immediately. Group draft filters. Keep one toolbar and one primary finishing action. |
| S2 · Rincian RM | Item detail within S1. No new route. | Show evidence and reuse existing edit dialogs. Return focus to the source item. |
| S3 · RM terpilih | Selection review sheet within S1. | Remove one selection or jump to its last known page. Closing preserves selection. |
| S4 · Unit and monthly workflow | Compact unit section in S1. Keep the existing approver sheet and signed dialogs. | One eligible finishing action per context. Retain stage errors, rejection notes, blockers and retry guidance. |

In selection mode, keep Aksi and the eligible Ajukan solid blue at every width. Preserve their positions, permissions and behavior. The user authorized this DS-B01 exception only for the four included groups.
Use ERP Poppins, semantic tokens, ERP controls and Indonesian labels. Apply SAP Fiori 4.2.0 grid comparison and compact object previews.
Use one interactive representation at a time. Keep overlays and mutation ownership above layout switches.

## Elements

Paths use the existing `/api/app` prefix. Below, `R` means `/forecast/rm` and `A` means `/forecast/recommendation`.
The [source map](api.md) names each existing client. Permissions use the matrix below.

### S1 · List, filters and settings

```wireframe
Rekomendasi FP Local | November 2026 | Persetujuan
Bahan Baku (9) | Cari SKU / nama | Filter | Unduh | Pengaturan
SKU · Nama | Needs Buy · Net Stock · Total Need @table | Work Order (Qty · Prioritas · Koreksi · Status) · Detail
Kembali ke atas | 6–9 dari 9 | 2 / 2
```

| Element | Data and behavior | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| E1 · List | Group, period, SKU, name, type, unit, count and status. Use server paging, default 25, inherited staleTime 15 minutes. | Search, sort SKU, page → GET R | Read | 1–3, 20 |
| E2 · Filter | Category slugs, visibility, forecast and WO statuses, Priority. Show active count. | Terapkan → GET R, page one. Batal discards drafts. Reset Semua clears criteria. | Read | 3, 20 |
| E3 · Pengaturan | Column settings, card SKU sorting, V2 display mode, reload, hidden materials, horizons and eligible management commands. Keep period selection visible. | GET R/settings, PUT R/settings/:group. Preserve period commands in the source map. | Read, settings or period grant per command | 3, 18 |
| E4 · Desktop | Left selection, SKU and name. Right Work Order and Detail. Center holds the remaining fields below. | Pin, unpin, reorder, reset and scroll locally | Read | 8–11, 13, 25 |
| E5 · Cards | Checkbox, SKU, name, type, unit, status, Net Stock, recommendation, Qty WO and Priority. | Card body or Lihat Rincian → S2. Keep child controls independent. | Read, WO, submit | 2, 4–5, 8–9 |
| E6 · Direct Priority | Display the current value. Open once, choose Prioritas or Nonprioritas once. No nested menu. | PATCH A/work-orders/priority with unit, WO ID, expected version and value | Submit and eligible unit | 4–7, 17 |
| E7 · Unduh | One dropdown with Unduh CSV and Cetak PDF. Keep filters, period, signatures and selected scope. Keep staging order except for optional pins or explicit reordering. Respect hidden columns. | POST R/report/csv or POST R/report/print | Read and existing report guards | 12–13, 16, 23 |

Desktop starts at 1024 px. Keep one short scrollbar below the center. No upper rail, section tabs or Semua kolom switch.
Move Needs Buy, Sales History and Open PO as three independent series. Keep months chronological.
Show Work Order with Qty, Prioritas, Koreksi and Status in that order. Use one drag handle and pin menu for all four fields.
Show Buat WO when creation is allowed. Use a dash for priority without a WO. Keep corrections and status visible independently.
Keep Detail fixed separately. Default Work Order to the right on first use and reset, subject to the center width guard.
Drop onto either pinned area to add the whole column. Offer corresponding keyboard and click commands, including reorder and reset.
Default to Standar on desktop and Kartu below 1024 px. At 768–1023 px show two cards per row. Below 768 px show one.
Ringkas reduces desktop spacing and uses one compact card per row below 1024 px. Keep this mode in view state across resize. Reopen with the default.
Switching modes never changes selection, filters, report output or access to full detail.
Keep compact search, Filter, Unduh and the rightmost gear sticky on small screens. Give each icon button an accessible name and Tooltip.
Place the upward arrow near pagination. Reserve space for the full-width mobile submit button.

### S2 · Rincian RM

```wireframe
Botol kaca 50 ml | RM-001 | Pending
Net Stock | Rekomendasi | Qty WO
Priority | Pengaturan
Needs Buy · Total Need @table
Stok · Sales History · Open PO · Catatan
```

| Element | Data and behavior | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| E8 · Evidence | Preserve all S1 values, MOQ, LT, Stok, Safety Stock, Stok + Open PO, conditional Cadangan Prodev, supplier warnings and formula hints. | GET R, GET R/:item/open-po and GET R/:item/model-history on demand | Read | 8–9 |
| E9 · Planning | Monthly Needs Buy, Total Need, effective horizon, Sales History, Open PO, Total Open PO and recommendation. Show source need, override status, horizon inclusion, locked periods, shortages and the first two months’ comparison as text. | PUT R/planning/override, DELETE R/planning/override/:item, PATCH R/planning/horizon | Adjust | 8–9, 18 |
| E10 · Work | Qty WO, Priority, notes, correction, WO status, history and eligible reset or review. Keep current values distinct from missing data. | Reuse E6, PUT R/workorder, DELETE R/workorder/:item, PUT R/notes/:item and existing review dialogs | Independent WO, submit, adjust and category grants | 4–5, 8–9, 17 |

E8–E10 also define the desktop column inventory. Preserve embedded stock values and explanations.
Staging labels the monthly requirement series Needs Buy. Do not invent a separate Needs Stock calculation.
Keep editable quantity and reset in their existing guarded workflows. Retain the same note editor, history and unsaved text through each layout switch. Detail must preserve row actions even when there is no WO.

### S3 · Selection and review

```wireframe
× | 5 dipilih | Unduh | Aksi @primary
3 di sini · 2 di hlm. lain
Halaman 1 · 2 RM | Buka halaman
Halaman 2 · 3 RM | Aktif
```

| Element | Data and behavior | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| E11 · Selection bar | X, total and persistent split, Unduh, rightmost solid blue Aksi. Pilih Semua affects this page only. | Local selection by item ID. X clears all. Single-item Priority edits preserve selection. E7 covers all selected pages. | Read | 2–3, 12, 23–24 |
| E12 · RM terpilih | Group by known page. Show SKU, name and last known WO label. Mark stale or unknown positions. | Remove one locally. Buka halaman → GET R. No background traversal. | Read | 23–24 |
| E13 · Aksi | Show skipped counts before Priority. Count eligible material targets separately. Disable unavailable commands with reasons. | Bulk Priority clears only the submitted selection on success. E6, PATCH R/planning/horizon or PATCH R/planning/visibility. Retain guarded bulk reset and legacy approval. | Per command | 5–7, 17–18, 23 |

### S4 · Unit panel and monthly sheet

Apply one card to FFO, FP Import, FP Local and Kertas Tester. Show the stage and messages returned for the selected group and month.
Reserve the desktop header row for a single enabled action. Keep the notice inside the padded card body.
On narrow screens, place full-width actions after the signatures. Keep all three disclosures below the actions, subject to permissions.

```wireframe
FP Local · November 2026 | Draf                 Ajukan @primary
Belum diajukan PPIC
8 WO | Prioritas 3 | Nonprioritas 5
Dibuat | Diketahui | Disetujui
Pembelian per WO | Rincian PO | Riwayat Perubahan
```

| Element | Data and behavior | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| E14 · Unit | Server stage, WO totals, signature roles and real signers. Selection never narrows submission. Use the same card for both flows. Keep legacy signing and revocation controls. | GET A/unit. Use existing signed dialogs and commands for the current flow. | Existing read and action guards | 4, 14–17 |
| E15 · Disclosure | Expand Pembelian per WO, Rincian PO or Riwayat Perubahan inline. Keep separate pages and error states. | GET A/unit/draft-pos, GET A/unit/history, GET A/unit/purchase-totals | Existing section guards. Totals require submit or approve. | 19, 21–22 |
| E16 · Persetujuan | Beside the period at every width. Preserve month selection, filters, multi-unit actions, navigation and blockers. | GET A/units. Retain signed commands and purchase preview in the source map. | Approve | 15, 17, 26 |

### Unit section order

1. Pembelian per WO compares Kebutuhan, Masuk PO and Sisa. The quantity in POs excludes cancellations. It does not indicate delivery.
2. Rincian PO shows drafts and numbered POs by WO, with supplier, quantities and PO status. Keep the category read check for links.
3. Riwayat Perubahan lists five events per page, newest first. Keep the actor, time, reference, changes and legacy unit warning.
   Show unchanged quantities once. Use Lihat Alasan for the reason recorded on a rejection or deletion.

Open one section at a time. Place the content below the selected button on phones and below the button row on desktop.
Keep the other consumers on their existing tabs and page sizes.

### V3 wording and action scope

- Keep Persetujuan next to the period. Use the existing permission for the monthly list.
- Keep Kunci Periode and Buka Kunci in the header. The list cannot infer a month-wide lock from one page.
- With both grants, use a menu. With one grant, show its command directly.
- Use Menunggu Persetujuan for the unit. Use Menunggu and Disetujui for WO review.
- Use Prioritaskan and Hapus Prioritas in Aksi. Preserve the page and WO counts.
- Hapus Forecast names the affected period and RM count before deletion. Explain safety stock, PO restrictions and locked periods.
- Reset Tampilan restores the table layout. Keep the report column IDs and order unchanged.
- In the approval sheet, Setujui Semua opens the existing preview for the selected months across groups.
- Pilih Semua checks only the loaded rows in the current tab. Show the loaded count when more rows exist.
- Keep selections across tabs and width changes. Batalkan in the footer clears the entire selection.
- Show eligible counts for Setujui, Tolak and Konfirmasi Kosong. Explain why unavailable commands cannot run.
- Konfirmasi Kosong explains that no WO has a positive quantity and no Draft PO will be created.
- Show the existing blocker details, maker, timestamp and Draft PO count. Detail opens the original destination.

## Permission matrix

Each column represents read plus the indicated grant only. Combine actual grants independently. Eligibility and server checks still apply.

| Action under `forecast:rm:` | Reader | PPIC | WO editor | Planner | Manager SC |
|---|---|---|---|---|---|
| List, detail, selection and reports (`read`) | allow | allow | allow | allow | allow |
| Priority, submit and revise (`submit`) | deny | allow | deny | deny | deny |
| Save and reset WO (`workorder-write`) | deny | deny | allow | deny | deny |
| Item horizon, visibility, notes and overrides (`adjust`) | deny | deny | deny | allow | deny |
| Shared settings (`horizon-settings`) | deny | deny | deny | deny | deny |
| Monthly decisions (`approve`) | deny | deny | deny | deny | allow |
| Purchase totals (`submit` or `approve`) | deny | allow | deny | deny | allow |

Grant `forecast:rm:horizon-settings` independently to allow shared horizon writes. Preserve separate run, finalize, unfinalize, PO and category-specific legacy grants.
Keep the existing authorization for hidden-material reads. Never infer permissions from a role name.

## States and accessibility

Keep skeleton, no data, no matches, missing planning, unauthorized, error and retry states distinct.
Never show a failed read as zero. Keep prior input on validation failure and display existing recovery messages for conflicts.
Disable pending commands across layouts. Announce count and outcome changes. Support Tab, Enter, Space and Escape with visible focus.
Restore focus after each overlay closes. Keep 44 px touch targets on compact layouts and test 320 px and 200% zoom.
