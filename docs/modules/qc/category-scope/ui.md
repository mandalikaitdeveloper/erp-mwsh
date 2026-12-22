# QC category scope keys — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/qc/` (Incoming detail, batch part, decision
history, lot documents menu, lot print) and `apps/web/src/features/rbac/role/` (role editor). Routes: unchanged.
QA report (black box per AC): the joint report of branch `feature/item-s12d-followups` in `docs/qa/`.

This change adds no route and no screen. It changes which permission key opens existing QC elements (README BR7), shows
the PO number as plain text without a Purchase key (BR6), and adds one key group to the role editor (BR1).

## Screen flow

```mermaid
flowchart LR
  list["/qc/incoming (entry: QC staff)"] -->|"row"| detail["/qc/incoming/$slug"]
  detail -->|"Pratinjau / Unduh Packing List, Surat Jalan"| file{{"File preview"}}
  detail -->|"Cetak label lot"| print["Lot print"]
  detail -->|"Riwayat"| history["Decision history"]
  detail -->|"No. PO (only with a Purchase key)"| po["/purchase/po/$slug"]
  role["Role editor (entry: administrator)"] -->|"group QC — Kategori PO"| role
```

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/qc/incoming`, `/qc/incoming/$slug` | Incoming list and detail | `qc:incoming:read` + `qc:category:<category>:read` | as today; file preview and download, lot print, history use the QC category key | implemented (gate change) |
| `/qc/issue`, `/qc/penyerahan` | Goods Issue and Penyerahan | QC read key + `qc:category:<category>:read` | as today | implemented (server scope only) |
| Role editor (existing) | Grant keys to a role | `rbac` keys | tick the three new keys | implemented (new group) |

## Screen design decisions (frontend-design, 2026-12-22)

| Decision | Choice | Rule |
|---|---|---|
| Task | QC opens an Incoming and its documents several times a day; an administrator grants the keys once | – |
| Floorplan | Unchanged: object page for the Incoming detail, list report for the lists | DS-F01 |
| PO number | With `purchase:po:<category>:read`: the existing link to `/purchase/po/$slug`. Without it: the same text, not a link, no tooltip | BR6, DS-N04 |
| Hidden versus disabled | An element that the actor cannot use stays hidden, as today (`canPreview`, `canDownload`) | DS-B03 |
| Role editor | New group "QC — Kategori PO" with three rows: "Lihat dan kerjakan QC kategori Fragrance / Import / Local" | DS-W01 wording |
| Empty list | A QC user without any QC category key sees the existing empty state of the list (no new message) | BR4 |

## Elements

### Incoming detail `/qc/incoming/$slug` (delta of `../arrival-sj-document/ui.md` and `../count-decision-ux/ui.md`)

Floorplan: object page (existing).

```wireframe
Incoming QC-IN-0012 @primary | PO-2026-0101 (teks) @muted
Dokumen: Packing List | Surat Jalan @card
Pratinjau | Unduh
Lot @table
Riwayat | Cetak label lot
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| PO number | `po.code` | link → `/purchase/po/$slug` only with the Purchase read key of the category | `purchase:po:<category>:read` | AC10 |
| Packing List and Surat Jalan preview, download | attachment `name`, `type` | `GET /api/app/qc/attachment/:owner_type/:owner_slug/:attachment_slug/download` | `qc:incoming:read` + `qc:category:<category>:read` | AC2, AC11 |
| Decision history (open) | decisions of the lot | existing detail data | `qc:incoming:read` + `qc:category:<category>:read` | AC11 |
| Lot print | lot data | client print from the detail | `qc:incoming:read` + `qc:category:<category>:read` | AC11 |
| Cek Kualitas, Keputusan Akhir, attachment upload | as today | existing endpoints | QC action key + `qc:category:<category>:read` | AC4 |
| Terima Fisik, Cek Kuantitas, Batalkan, Ubah Terima Fisik | as today | existing endpoints | QC action key + `qc:category:<category>:read` + `purchase:po:<category>:receive` or `:reverse` | AC8 |

### Role editor (delta of the RBAC role screen)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Group "QC — Kategori PO" | `qc:category:fragrance:read`, `qc:category:import:read`, `qc:category:local:read` with their descriptions | existing role update endpoint | `rbac` role write key (existing) | AC1 |

## Permission matrix

| Action (permission) | QC staff (QC keys + QC category X) | QC receiver (+ Purchase receive X) | Purchasing (Purchase keys X only) |
|---|---|---|---|
| read Incoming, lots, files of category X | allow | allow | deny |
| save a check, upload a file, Goods Issue of category X | allow | allow | deny |
| receive, count, cancel of category X | deny | allow | deny |
| open the PO number link and `/purchase/po/$slug` of category X | deny | allow (R1) | allow |
| read anything of category Y | deny | deny | deny |
