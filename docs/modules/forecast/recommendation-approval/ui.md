# Forecast — Recommendation approval — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/forecast/rm/`,
`apps/web/src/features/forecast/discontinue/`, `apps/web/src/features/prodev/`,
`apps/web/src/features/purchase/po/` (Kandidat WO tab and PO detail). Routes: none new.
QA report (black box per AC): `docs/qa/<YYYY-MM-DD>-recommendation-approval.md`, planned.

This change adds no route and no sidebar entry (README Q30). It adds regions to three existing
Recommendation screens, one side panel opened from them, and a few dialogs. Rules and examples:
[README.md](README.md). Endpoints: [api.md](api.md). Fields: [data.md](data.md).

Task: PPIC prepares the Recommendation of one unit about once a month and submits it. The Manager
Supply Chain (Manager SC) approves the units of a month, mostly in one action. The approval
creates the Draft POs.

Neighbor docs: this file replaces the signature panel and the Work Order approval parts of
[wo-signature ui.md](../wo-signature/ui.md) for new units (BR20). Units that finish in the old flow
keep that panel.

## Screen design decisions

| Decision | Choice | Reason |
|---|---|---|
| Floorplan of the three screens | Unchanged: list report (RM per group, Discontinue tab) and object page tab (Prodev tab) | DS-F01. The change adds regions, not a floorplan |
| Where the unit trace lives | A "unit panel" region below the table, in the place of the old signature panel. It holds the stage, the blocking strip, the totals, the three signature boxes, the actions, and two tabs ("Draft PO per WO", "Riwayat") | README Q22 and Q30: no new page |
| Month approval (cross-unit) | A side panel (`Sheet`, from the right) opened by the header button "Persetujuan Bulan". Floorplan inside: worklist with tabs and counts, no filter row | DS-F02 (worklist), DS-F04 (a dialog holds decisions, not a table of rows). BR8 and BR9 need many units at once |
| Decision confirmations | `Dialog`: Ajukan, Mulai Revisi, Setujui, Tolak, Konfirmasi Kosong, and the bulk result | DS-F04: a dialog is for decisions and confirmations |
| Priority edit | A menu item "Atur Priority" in the row menu and in the selection menu "Aksi". It saves at once. No field, no dialog | A routine, reversible change (DS-M03). The Work Order dialog is not touched, so its Known Deviations (DS-F04, DS-M07 in `docs/DESIGN.md`) stay as they are (L510) |
| Primary action | One per page. It lives in the unit panel: "Ajukan" (PPIC) or "Setujui" (Manager SC, `success`). They never show together for one unit, because they belong to different stages | DS-B01, DS-B03 |
| Header button "Persetujuan Bulan" | `outline`, header right, for `forecast:rm:approve` | DS-B02: a page action that does not finish the task sits in the header |
| Messages | One `Alert` strip in the unit panel for the blocking state. Success is a toast. A bulk run with skipped or failed units opens a result dialog | DS-M01, DS-M02, `frontend-design` → actions-and-messages |
| Uncertain outcome | The new write dialogs (Ajukan, Setujui, Tolak, Konfirmasi Kosong, Mulai Revisi) adopt DS-M07: the dialog stays open and "Kirim Ulang" replays the same request. A replay is safe (BR12, [flow.md](flow.md#replay-and-idempotency)) | DS-M07 |
| Draft delete dialog | Touched by BR17. It adopts DS-M07 and the reason field. A 404 after "Kirim Ulang" reads as "Draft sudah dihapus" | L510: a touched write dialog adopts the rows of Known Deviations |
| Old-flow units | The panel reads `flow` from the unit response. `LEGACY` renders the old signature panel of wo-signature unchanged. `RECOMMENDATION` renders the unit panel of this file | BR20 |
| List mode | Not applicable: no new list screen (README Q31). The existing tables keep paged mode, take 25 | `AGENTS.md` → Open decisions |
| Panel sub-tables | "Draft PO per WO", "Riwayat", and the Sheet table are sections of an existing screen. They keep `page` in component state, not in the URL | DS-G01 covers list screens; the screen URL already holds the page of its main table |
| UI text | Indonesian, with the verbs of DS-W01: "Ajukan" for the approval flow, "Setujui", "Tolak" | DS-W01, DS-W04 |

## Screen flow

Two flows by role. The nodes `rm`, `prodev`, and `disc` stand for the three Recommendation
screens; the flows draw `rm` once. An account may hold both keys, so it may walk both flows.

PPIC (`forecast:rm:submit`):

```mermaid
flowchart LR
  rm["/forecast/rm?group (Rekomendasi)"] -->|"Atur Priority (menu)"| rm
  rm -->|"Ubah Qty (row)"| wo{{"Work Order dialog (existing)"}}
  wo -->|"Simpan"| rm
  rm -->|"Ajukan"| submit{{"Ajukan dialog"}}
  submit -->|"Ajukan"| rm
  rm -->|"Mulai Revisi"| revise{{"Mulai Revisi dialog"}}
  revise -->|"Mulai Revisi"| rm
  rm -->|"Print PDF"| print[["Print host"]]
  rm -->|"Total Pembelian"| cand["/purchase/po tab Kebutuhan WO (read only)"]
```

Entry point: PPIC enters at the Recommendation of its group (RM per group, Prodev tab, Discontinue
tab). Manager SC (`forecast:rm:approve`):

```mermaid
flowchart LR
  rm["Recommendation screen"] -->|"Setujui"| approve{{"Setujui dialog (preview, grouping)"}}
  rm -->|"Tolak"| reject{{"Tolak dialog (reason)"}}
  rm -->|"Konfirmasi Kosong"| empty{{"Konfirmasi Kosong dialog"}}
  rm -->|"Persetujuan Bulan"| sheet[/"Sheet: units of the month"/]
  sheet -->|"Setujui (n), Setujui Semua yang Siap"| approve
  sheet -->|"Tolak (n)"| reject
  sheet -->|"Konfirmasi Kosong (n)"| empty
  approve -->|"mixed result"| result{{"Hasil dialog"}}
  rm -->|"PO number in Draft PO per WO"| po["/purchase/po/$slug"]
  po -->|"Hapus Draft (Purchase)"| del{{"Hapus Draft dialog, reason required"}}
```

Entry point: Manager SC enters at any Recommendation screen and opens "Persetujuan Bulan".
Purchase enters at the PO detail from a Draft PO link. The dialogs `approve`, `reject`, and `empty`
open from the unit panel (one unit) or from the Sheet (many units).

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/forecast/rm?group=…` (`app/(application)/forecast/rm.tsx`) | RM Recommendation of one group; the unit is the group and the read month | `forecast:rm:read` | Priority, submit, revise (`forecast:rm:submit`); approve, reject, confirm empty, month approval (`forecast:rm:approve`) | planned |
| `/prodev/$id`, tab `rekomendasi` | Prodev Recommendation of one Projection; the unit is the Projection and the month "Periode WO" | `prodev:read` | same keys as above (README A2) | planned |
| `/forecast/discontinue`, tab `material` | Discontinue Recommendation of one month | `forecast:rm:read` | same keys as above | planned |
| `/purchase/po` tab `wo` ("Kebutuhan WO", the Kandidat WO page) | Purchase totals, read only for new-flow units | `forecast:rm:submit` or `forecast:rm:approve`; the old keys of BR21 for old-flow units | none for new-flow units | planned |
| `/purchase/po/$slug` | PO detail: the source unit of each line, and the draft delete | `purchase:po:<category>:read` | Hapus Draft (`purchase:po:<category>:delete`) | planned |

## Elements

### Unit panel (shared region of the three Recommendation screens)

Floorplan: none of its own. It is a display region with actions, the last region of the Card on
each screen, below the table and its pagination. One shared component serves the three screens. It
replaces `RmSignOff` (`apps/web/src/features/forecast/rm/components/rm-sign-off.tsx:19`) for units with
`flow = RECOMMENDATION`.

```wireframe
Rekomendasi FFO Januari 2027 | Menunggu Approval @primary
Alert: Menunggu Approval Manager Supply Chain. Pemilik: Manager SC. Aksi: Setujui atau Tolak.
12 WO | Priority 3 | Non-Priority 9
[Dibuat Oleh | image | Nama | 23 Des 2026 10:15] [Diketahui Oleh | ( Head Dept / Manager )] [Disetujui Oleh | ( Direktur / CSCO )]
Tolak @danger | Setujui @primary
Draft PO per WO | Riwayat @muted
Table @table
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Stage pill | `stage`: Draf, Menunggu Approval, Perlu Revisi, Disetujui, Kosong Terkonfirmasi | read → `GET /api/app/forecast/recommendation/unit?kind&key&month&year` | read key of the screen | AC31 |
| Blocking strip | `blockers[]`: `cause`, `owner`, `action`, and the rows (item, cause) for a list cause | read → same endpoint | read key | AC5, AC20a, AC31 |
| Totals | `totals`: WO count, `priority_count`, `non_priority_count` of the whole unit | read → same endpoint | read key | AC3 |
| "Dibuat Oleh" box | `maker`: `signer_name`, `signature_url`, `signed_at`. No row: "Belum ditandatangani" | read → same endpoint | read key | AC6, AC30 |
| "Diketahui Oleh" box | `approver`: `signer_name`, `signature_url`, `signed_at`, and `is_empty_confirmation`; none: the caption "( Head Dept / Manager )" | read → same endpoint | read key | AC7, AC19, AC30 |
| "Disetujui Oleh" box | the fixed text "( Direktur / CSCO )", no signer (BR23) | – | read key | AC30 |
| Ajukan (primary, `default`) | shown when `stage` is Draf or Perlu Revisi and the unit has a WO with quantity above 0; disabled with the strip cause while `blockers` holds a submit blocker | → Ajukan dialog | `forecast:rm:submit` | AC5, AC6 |
| Setujui (primary, `success`) | shown when `stage` is Menunggu Approval | → Setujui dialog | `forecast:rm:approve` | AC7 |
| Tolak (`destructive` outline) | shown when `stage` is Menunggu Approval | → Tolak dialog | `forecast:rm:approve` | AC17 |
| Konfirmasi Kosong (`outline`) | shown when `empty` is true and the unit is not confirmed | → Konfirmasi Kosong dialog | `forecast:rm:approve` | AC19, AC20a |
| Mulai Revisi (`outline`) | shown when `stage` is Disetujui | → Mulai Revisi dialog | `forecast:rm:submit` | AC21, AC22 |
| Tab "Draft PO per WO" | per WO: item (SKU and name), `quantity`, `priority`, `po_number` (link) or "Draft", `supplier_name`, `po_status`, `allocated_qty` | read → `GET /api/app/forecast/recommendation/unit/draft-pos?kind&key&month&year&page&take` | read key | AC29 |
| Tab "Riwayat" | `occurred_at`, `event`, `actor_name`, `note` (reason) | read → `GET /api/app/forecast/recommendation/unit/history?kind&key&month&year&page&take` | read key | AC17, AC32 |

A failed signature image shows the name and time without the image (pattern of
`features/me/signature/use.signature.ts:51-78`). The stage `Draf` with `empty = true` shows the strip
"Perlu konfirmasi kosong — Manager SC" and no "Ajukan" (AC20a).

### Table columns and row actions (three screens)

Floorplan: the existing list report. Changes only: one column, one filter, two menu items.

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Column "Priority" | `work_order_priority`: Priority or Non-Priority; no WO: "–" | read → the existing list endpoint of the screen (additive field) | read key | AC2, AC3 |
| Filter "Priority" | – | filter → the same list endpoint with `priority` | read key | AC3 |
| Row menu "Atur Priority" | the row's WO | `PATCH /api/app/forecast/recommendation/work-orders/priority` | `forecast:rm:submit` | AC3 |
| Selection menu "Aksi" → "Atur Priority" | the selected rows that have a WO, at most 500 | same endpoint | `forecast:rm:submit` | AC3 |

The two menu items are disabled with the reason "Rekomendasi sudah diajukan" when the unit stage is not
Draf or Perlu Revisi (AC4, DS-G05). The row checkbox is never disabled.

### Ajukan dialog

Floorplan: confirmation dialog with the signature preview (DS-F04: no fields), the same as the sign
dialog of wo-signature.

```wireframe
Ajukan Rekomendasi FFO Januari 2027? @primary
Your signature preview | or Alert: Anda belum punya TTD. Hanya nama dan waktu yang tersimpan. Unggah di Profil.
WO tidak bisa diubah sampai Manager SC memutuskan.
Batal @muted | Ajukan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Preview | own `signature.url` | read → `GET /api/app/me/signature` | authenticated | AC6 |
| Ajukan | the unit and the `fingerprint` of the last read | `POST /api/app/forecast/recommendation/submit` | `forecast:rm:submit` | AC1, AC5, AC6 |

Messages. Success: toast "Rekomendasi FFO Januari 2027 diajukan". 422 supplier: the dialog closes and
the strip lists each row "RM-005 — Supplier belum tersedia" (AC5). 409 fingerprint: an `Alert` "Isi
rekomendasi berubah. Muat ulang, lalu ajukan lagi." with "Muat Ulang". 403 act-as: toast error
"Ajukan tidak bisa dilakukan saat act-as".

### Setujui dialog

Floorplan: decision dialog. It opens from the unit panel (one unit) or from the Sheet (many).

```wireframe
Setujui 3 unit Rekomendasi? @primary
3 unit, 24 WO. Draft PO dibuat otomatis. 1 unit dilewati: Belum diajukan PPIC.
Pengelompokan | ( ) Gabung per supplier: 2 Draft PO | ( ) Pisah per supplier dan Priority: 3 Draft PO
Info qty di bawah minimum beli: 2 item
Batal @muted | Setujui (3) @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Summary | `unit_count`, `work_order_count`, `skipped[]` (unit, cause) | read → `POST /api/app/purchase/po/recommendation-approval/preview` | `forecast:rm:approve` | AC9 |
| Grouping choice (`RadioGroup`, DS-O02) | `merge_po_count`, `separate_po_count`. Shown only when the two counts differ; no default is selected | – | `forecast:rm:approve` | AC10, AC11, AC12 |
| MOQ info list | per line: item, `quantity`, `min_buy`, only when `quantity` < `min_buy`; information only | read → the preview endpoint | `forecast:rm:approve` | AC14 |
| Setujui (n) (`success`) | the units with their `fingerprint`, and `grouping` | `POST /api/app/purchase/po/recommendation-approval/approve` | `forecast:rm:approve` | AC7, AC8, AC9, AC16 |

Messages. Success: toast "3 unit disetujui, 2 Draft PO dibuat" (it adds "n unit kosong dikonfirmasi"
when the run confirmed empty units). A run with skipped or failed units opens the "Hasil" dialog after
the toast. 409 fingerprint for one unit: the unit shows "Isi berubah. Muat ulang." in the result, and the
other units stay processed (BR8). 403 act-as: toast error. The button is disabled until the preview
loads and, when the choice shows, until the user picks one (DS-G05).

### Hasil dialog

Floorplan: message dialog (DS: a bulk action with mixed results shows the rows and reasons).

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Counts | `approved_count`, `confirmed_empty_count`, `draft_po_count`, `skipped_count` | – | – | AC9 |
| Rows | per unit: label, `result` (Disetujui, Kosong dikonfirmasi, Dilewati, Ditolak), `cause` | – | – | AC9 |
| Draft PO links | `draft_po_slugs` per unit (also for a unit that an earlier call approved) | link → `/purchase/po/$slug` | `purchase:po:<category>:read` | AC16 |
| Tutup | – | closes | – | – |

### Tolak dialog

Floorplan: decision dialog with one field. A decision dialog may hold the reason of the decision.

```wireframe
Tolak 2 unit Rekomendasi? @primary
Alasan (wajib, maks. 500 karakter)
Textarea
Batal @muted | Tolak @danger
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Alasan (`TextareaForm`, required mark from the wrapper) | `reason`, 1–500 characters. One reason for all selected units (BR13) | – | `forecast:rm:approve` | AC18 |
| Tolak (`destructive`) | the units and `reason` | `POST /api/app/forecast/recommendation/reject` | `forecast:rm:approve` | AC17, AC18 |

Messages. Success: toast "Rekomendasi FFO Januari 2027 ditolak. Menunggu revisi PPIC". The unit shows
"Perlu Revisi" and the strip shows the reason, the owner PPIC, and the action "Ubah, lalu ajukan ulang".

### Konfirmasi Kosong dialog

Floorplan: confirmation dialog with the signature preview. The text names the effect: no Draft PO.

```wireframe
Konfirmasi 15 unit kosong Januari 2027? @primary
Your signature preview
Tidak ada Draft PO yang dibuat.
Batal @muted | Konfirmasi Kosong @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Konfirmasi Kosong | the units (month) | `POST /api/app/forecast/recommendation/confirm-empty` | `forecast:rm:approve` | AC19, AC20 |

Messages. Success: toast "15 unit kosong dikonfirmasi". 422 for a single non-empty unit: the dialog
stays with the `Alert` "Unit ini punya WO dengan qty. Gunakan Setujui."

### Mulai Revisi dialog

Floorplan: confirmation dialog. It confirms because it ends two signatures that cannot return (DS-M03).

```wireframe
Mulai revisi Rekomendasi FFO Januari 2027? @primary
Tanda tangan PPIC dan Manager SC berakhir dan tersimpan di riwayat. WO bisa diubah lagi.
Batal @muted | Mulai Revisi @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Mulai Revisi | the unit | `POST /api/app/forecast/recommendation/revise` | `forecast:rm:submit` | AC21, AC22 |
| Blocking PO list (shown on 409) | `blocking_pos[]`: `po_number` or "Draft", `supplier_name`, `status`, `open_qty` | – | – | AC21 |

409 text: "Revisi belum bisa dimulai. PO berikut masih punya qty terbuka." The list tells the owner
(Purchase) and the action per status: Draft → "hapus draft dengan alasan"; Pending Approval → "minta
koreksi, lalu hapus draft"; Ordered or Partially Received → "batalkan qty PO". The footer shows only
"Tutup". The edit of a WO below its received quantity answers 422 "Qty tidak boleh di bawah qty yang
sudah diterima (60)" at the quantity field of the existing Work Order dialog (AC23b).

### Persetujuan Bulan (Sheet)

Floorplan: worklist in a side panel. Header: title, month picker (`MonthPicker`, default the read
month of the screen). Tabs with counts: "Semua", "Siap", "Kosong", "Belum Siap", "Selesai". No filter row.

```wireframe
Persetujuan Rekomendasi — Januari 2027 | Tutup @muted
Semua (9) | Siap (3) | Kosong (2) | Belum Siap (3) | Selesai (1)
2 dipilih | Konfirmasi Kosong (0) @muted | Tolak (2) @danger | Setujui Semua yang Siap (3) @muted
Table @table
Tutup @muted | Setujui (2) @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Table row | `label` (first column, bold: group, "Prodev: <Projection>", "Discontinue"), `stage` pill, `work_order_count`, `priority_count`, `non_priority_count`, `blockers[]` (first cause), `maker` name and time, `draft_po_count` | read → `GET /api/app/forecast/recommendation/units?month&year` | `forecast:rm:approve` | AC9, AC19 |
| Row menu "Buka" | – | goes to the screen of the unit | read key of that screen | – |
| Tab counts | counts by tab | read → same endpoint | `forecast:rm:approve` | AC9 |
| Setujui (n) | selected units in Menunggu Approval | → Setujui dialog | `forecast:rm:approve` | AC7, AC9 |
| Setujui Semua yang Siap (m) | every unit of the tab "Siap", whatever the selection | → Setujui dialog | `forecast:rm:approve` | AC9 |
| Tolak (n) | selected units in Menunggu Approval | → Tolak dialog | `forecast:rm:approve` | AC17 |
| Konfirmasi Kosong (k) | selected units with `empty = true` and not confirmed | → Konfirmasi Kosong dialog | `forecast:rm:approve` | AC19 |

A bulk button is disabled when no selected row qualifies. A partial run warns first with the counts:
"1 dari 3 unit dilewati" (DS-G05). The table loads the whole month: 4 groups, Discontinue, and one row
per open Prodev Projection (README C10). A Projection that the user cannot read (`prodev:read`) is
not in the response.

### Kandidat WO tab (Purchase totals, read only)

Floorplan: worklist card (unchanged). For a unit of this flow it shows totals only. The existing
actions "Setujui WO", "Koreksi", and "Tambah ke PO" disappear for these units (BR21).

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Info strip | "Halaman ini hanya menampilkan total pembelian. Persetujuan ada di Rekomendasi." | – | – | AC28 |
| Rows and totals (existing card) | the existing candidate fields | read → `GET /api/app/purchase/po/candidates/<category>` | `forecast:rm:submit` or `forecast:rm:approve`; for old-flow units the old keys | AC28b |
| Actions for old-flow units | as wo-signature | existing endpoints | old keys | AC27 |

The route guard and the sidebar rule of the existing tab add the two forecast keys as "any of". A
holder of only a read key `purchase:po:<category>:read` sees no tab (AC28b).

### PO detail and Hapus Draft

Floorplan: object page (unchanged). The line table adds the column "Sumber".

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Column "Sumber" | per line: `source_units[]` (unit label), the WO count | read → the existing `GET /api/app/purchase/po/:slug` (additive field) | `purchase:po:<category>:read` | AC29 |
| Hapus Draft dialog, field "Alasan" | `reason`. Required when `has_recommendation_lines` is true; optional otherwise | `DELETE /api/app/purchase/po/:slug` | `purchase:po:<category>:delete` | AC22, AC24 |

Messages. 400 without a reason: the field message "Alasan penghapusan wajib diisi" and the draft stays.

### Print

The unit print shows three boxes in one row (DS-P01): "Dibuat Oleh" = the level-1 signature, "Diketahui
Oleh" = the level-2 signature or the empty confirmation, and "Disetujui Oleh" with the text "( Direktur /
CSCO )" and no signer (BR23). The print host waits for the images before `print()`. The image rules of
wo-signature ui.md → Print stay (`https:` URL only, the note for a partial table).

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Print boxes | `maker`, `approver` from a fresh read of the unit | read → `GET /api/app/forecast/recommendation/unit?kind&key&month&year` | read key of the screen | AC30 |

## Blocking indicators (BR24)

Each row is one cause. The strip shows the cause, the owner, and the action. A disabled button
shows the same cause. The owners follow the actors of README. The text of request §11.1 is not in
the repository, so each owner is a design choice (`<!-- verify -->`).

| Cause (text on screen) | Blocks | Owner | Action (text on screen) |
|---|---|---|---|
| "RM-005 — Supplier belum tersedia" (an item with no or two active preferred suppliers) | Ajukan | Purchase | "Atur supplier utama item" |
| "Isi berubah setelah diajukan" (the unit content changed after level 1, flow.md → A8) | Setujui | PPIC | "Ajukan ulang" |
| "Menunggu Approval Manager Supply Chain" | edit, Ajukan | Manager SC | "Setujui atau Tolak" |
| "Belum diajukan PPIC" | Setujui | PPIC | "Ajukan" |
| "Perlu konfirmasi kosong — Manager SC" | Ajukan | Manager SC | "Konfirmasi Kosong" |
| "Perlu revisi: <reason>" | Setujui | PPIC | "Ubah, lalu ajukan ulang" |
| "Periode sudah di-finalize" | Setujui | Forecast admin | "Buka periode (Unfinalize)" |
| "Kurs belum tersedia" (a non-IDR supplier and no valid rate snapshot) | Setujui | Admin kurs | "Perbarui kurs" |
| "Draft PO masih terbuka: DPO-001 — Supplier A" | Mulai Revisi | Purchase | "Hapus draft dengan alasan" |
| "PO menunggu persetujuan: PO-0012" | Mulai Revisi | Purchase | "Minta koreksi, lalu hapus draft" |
| "PO berjalan: PO-0012, qty terbuka 40" | Mulai Revisi | Purchase | "Batalkan qty PO" |

## Permission matrix

Roles come from README → Actors and permissions. "Both" is one account with both keys (BR19).
Every cell is `allow` or `deny`. A system position passes every check and is not listed. Any
submit, revise, approve, reject, or confirm under act-as is `deny` for every role (BR19).

| Action (permission) | PPIC | Manager SC | Both | Purchase | Reader |
|---|---|---|---|---|---|
| see the unit panel, Priority column, and print (`forecast:rm:read` or `prodev:read`) | allow | allow | allow | deny | allow |
| set Priority, edit quantity (`forecast:rm:submit` and `forecast:rm:workorder-write`) | allow | deny | allow | deny | deny |
| submit (Ajukan) and Mulai Revisi (`forecast:rm:submit`) | allow | deny | allow | deny | deny |
| approve, reject, confirm empty (`forecast:rm:approve`) | deny | allow | allow | deny | deny |
| open "Persetujuan Bulan" (`forecast:rm:approve`) | deny | allow | allow | deny | deny |
| see the Kandidat WO totals (`forecast:rm:submit` or `forecast:rm:approve`) | allow | allow | allow | deny | deny |
| work on a Draft PO, see "Sumber" (`purchase:po:<category>:*`) | deny | deny | deny | allow | deny |
| delete a Draft PO with a reason (`purchase:po:<category>:delete`) | deny | deny | deny | allow | deny |
| any submit, revise, approve, reject, or confirm under act-as | deny | deny | deny | deny | deny |

A reader sees the Prodev panel only with `prodev:read`. A role with several keys gets the union.
The Purchase cells of the Kandidat WO row are `deny` for new-flow units. A Purchase holder of an
old key (`candidate-approve` or `candidate-correction`) still reaches the tab for old-flow units
until the cutover units end (README BR20, AC27; [api.md](api.md#keys)).
The PPIC role holds `forecast:rm:workorder-write` (existing key) for the quantity edit. README
Actors lists only `forecast:rm:submit`; see [api.md](api.md#keys).

## List loading mode

Not applicable. No new list screen exists (README Q31, Q30). The tables of the three screens keep
their paged mode, take 25 (`features/forecast/rm/components/index.tsx:291-292`).

## List state in the URL (FD04)

| URL param | Control | Default |
|---|---|---|
| `priority` (new, the three screens) | select "Priority" in the filter row | all |

All other params stay as today. The Sheet month, the Sheet tab, and the panel tab are component state.

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Tolak | `reason` | 400 or 422 → field `reason`; 409 fingerprint → per unit in the result | planned |
| Hapus Draft | `reason`, `expected_version` | 400 → field `reason`; 409 stale version → toast and reload | planned |
| Setujui | `grouping` (`MERGE` or `SEPARATE`), the units | 409 fingerprint → per unit; 422 → per unit cause | planned |

No write dialog sends an `idempotency_key`. The state of the unit makes a repeated request safe
([flow.md](flow.md#replay-and-idempotency)).

## States

| Region | Loading | Empty | Error | Busy |
|---|---|---|---|---|
| Unit panel | skeleton of the boxes | a unit without WO: the strip "Perlu konfirmasi kosong — Manager SC" | `Alert` "Rekomendasi tidak dapat dimuat" with "Coba Lagi" | the clicked button only |
| Tab "Draft PO per WO" | skeleton rows | "Belum ada Draft PO" and the text "Draft PO dibuat saat Manager SC menyetujui" | row-level `Alert` with "Coba Lagi" | – |
| Tab "Riwayat" | skeleton rows | "Belum ada riwayat" | `Alert` with "Coba Lagi" | – |
| Sheet | skeleton rows | per tab: "Tidak ada unit siap", "Tidak ada unit kosong", "Tidak ada unit belum siap", "Belum ada unit selesai" | `Alert` "Daftar unit tidak dapat dimuat" with "Coba Lagi" | the confirm button of the open dialog |
| Dialogs | the preview of Setujui: skeleton of the summary | – | see the messages of each dialog | the footer button, "Menyimpan..." |
| Kandidat WO tab | the existing skeleton | the existing empty text | the existing error | – |
