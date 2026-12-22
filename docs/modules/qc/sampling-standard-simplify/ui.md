# QC sampling standard simplified — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/qc/sampling-standard/` and
`apps/web/src/features/qc/incoming/` (delta). Routes: `apps/web/src/app/(application)/qc/sampling-standard/`
(existing). QA report (black box per AC): `docs/qa/<YYYY-MM-DD>-qc-sampling-standard-simplify.md`.

Status of every item in this file: implemented (plan: [`docs/plans/2026-12-09-qc-sampling-standard-simplify.md`](../../../plans/2026-12-09-qc-sampling-standard-simplify.md)).

Pattern source: SAP Fiori for Web v1.154 through `frontend-design`. The ERP keeps Poppins, its
palette, and shadcn/ui. This file replaces the screens of `../sampling-standard/ui.md` that it
names. The "Keputusan Kualitas" rules of that file stay unless a row here changes them.

## Screen flow

```mermaid
flowchart LR
  S[Sidebar: QC Incoming then Standar Sampling] --> L["/qc/sampling-standard list"]
  L -->|Buat Versi Baru| C{{"Buat Versi Baru dialog"}}
  C -->|Buat| V["/qc/sampling-standard/$slug"]
  L -->|name link| V
  V -->|Ubah| E["/qc/sampling-standard/$slug edit"]
  E -->|Simpan or Batal| V
  E -->|Nilai AQL changed| R{{"Isi ulang matriks confirm"}}
  V -->|Terbitkan| P{{"Terbitkan confirm"}}
  V -->|Hapus Draft| D{{"Hapus confirm"}}
  D -->|Hapus| L
  I["/qc/incoming/$slug"] -->|Keputusan Kualitas| K{{"Keputusan Kualitas dialog"}}
```

Entry per role:

- Kepala QC (`read`, `write`, `publish`) and a reader of the standard: the sidebar entry "Standar
  Sampling", shown with `qc:sampling-standard:read`.
- QC staff: the Incoming detail, as today. The version choice shows with
  `qc:incoming:sampling-choose`.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/qc/sampling-standard` | List of versions | `qc:sampling-standard:read` | create (`write`) | implemented |
| `/qc/sampling-standard/$slug` | One version: display, and edit of the draft | `qc:sampling-standard:read` | edit, delete (`write`); publish, set default, archive, restore (`publish`) | implemented |
| `/qc/incoming/$slug` (existing) | Plan per lot, version choice in "Keputusan Kualitas" | `qc:incoming:read` + PO category grant | decide (`qc:incoming:decide`); choose a version (`qc:incoming:sampling-choose`) | implemented |

Changed by qc/category-scope (2026-12-22): the QC check reads `qc:category:<category>:read`.

In this file `read`, `write`, and `publish` mean `qc:sampling-standard:read`, `:write`, and
`:publish`.

## Screen design decisions (frontend-design, 2026-12-09)

| Screen | Decision | Rules |
|---|---|---|
| Menu | Unchanged place: "Standar Sampling" in the group "QC Incoming". Shown with `read` (was `qc:incoming:read`) | DS-L06, FS01 |
| List | Task: Kepala QC finds a version a few times per year; a reader checks which version is the default. Floorplan: list report (a version is not a work item). Filter "Status": "Draft", "Terbit", "Arsip". Paged, unchanged. The name is the link | DS-F01, F02, G01, G02 |
| Maintainer note | Under the title of the list and of the version page, a user without `write` and without `publish` sees the muted text "Standar sampling diatur oleh pengguna dengan hak Ubah atau Terbitkan Standar Sampling." No `Alert`: it is a fact, not a problem (Fiori: avoid a message the design can avoid) | DS-M01, W02, AC27 |
| Buat Versi Baru | The list primary action, only with `write` and while no draft exists. Dialog test: three fields, one group, no line items → dialog (user 2026-12-09). Fields: "Nama Versi" (required), "Nilai AQL" (select of six, required, default empty), "Level Inspeksi" (select of seven, required, default "II"). Footer "Buat" (primary) and "Batal". Success: the version page of the new draft in display mode, toast "Draft <nama> dibuat" | DS-F04, B01, O01, O02, W01 |
| Version page | Floorplan: object page. Title "<nama versi>". Pills: status ("Draft", "Terbit", "Arsip") and "Default". Sections "Info Umum", then "Matriks AQL" | DS-F01, F03, F06 |
| Header actions | One primary at most, by status and key. Draft: "Terbitkan" (primary, `publish`), "Ubah" (outline, `write`; primary when the user lacks `publish`), "Hapus Draft" (destructive, `write`). Terbit and not default: "Jadikan Default" (primary), "Arsipkan" (outline), both `publish`. Terbit and default: no action. Arsip: "Pulihkan" (outline, `publish`). Edit mode hides the header actions | DS-B01, B02, B04 |
| Confirmations | "Terbitkan" cannot be undone → confirm. "Hapus Draft" destroys data → confirm. "Jadikan Default", "Arsipkan", and "Pulihkan" are reversible → no confirmation, a toast after success | DS-M03, W04 |
| Matriks AQL (display) | The `Table` primitive in its own scroll container, sticky first column, the 15 fixed ranges (a legacy version: its stored ranges). Cell "n · Ac / Re". A corrected cell adds the pill "Dikoreksi"; its `Tooltip` reads "Nilai ISO: n <n> · Ac <Ac>". A legend above the table: "Matriks dari ISO 2859-1, AQL <nilai>, inspeksi normal, sampling tunggal." A legacy version (`iso_based` false) reads "Matriks lama, tanpa pembanding ISO" and shows no "Dikoreksi" mark (BR19). The default level header reads "<level> · Default" | DS-G03, N04 |
| Matriks AQL (edit) | Cells only: inputs "n" and "Ac", the preview "Re <Ac + 1>". The ranges are fixed: no range input and no row menu (BR4). A legacy draft opens with the muted text "Pilih Nilai AQL untuk mengisi ulang matriks ISO"; "Simpan" shows it as the error of "Nilai AQL" until the matrix is refilled (BR19). After the refill, the cells of a legacy draft are read-only, with the muted text "Draf lama memakai matriks ISO tanpa koreksi. Untuk mengoreksi sel, buat versi baru." | DS-O02, M01 |
| Nilai AQL in edit mode | A change opens the confirm "Isi ulang matriks?" with the text "Semua sel diisi ulang dari tabel ISO untuk AQL <nilai>. Koreksi sel akan hilang." Buttons "Isi Ulang" and "Batal". "Batal" keeps the old value (BR6). The fill is form state; "Simpan" saves it | DS-M03, W04 |
| Lost answer of a write | All seven standard writes use the shared outcome layer, as the four existing ones do. Each write lists its post-replay codes (`flow.md` → Post-replay codes). A 409 `IDEMPOTENCY_REPLAY_UNAVAILABLE` keeps the uncertain state and shows "Muat ulang halaman untuk memeriksa hasil" with the action "Muat Ulang" (BR20) | DS-M07, FS12 |
| Keputusan Kualitas: version | One combobox "Standar sampling" above the lot list (user 2026-12-09). It searches the `PUBLISHED` versions on the server by name, page by page, so every version is reachable (DS-O02: more than 12 options). The default is preselected and labeled "<nama> (Default)". Without `qc:incoming:sampling-choose` it is the text "Standar sampling: <nama> (Default)". A non-default choice shows the required field "Alasan memakai standar ini" under it. The choice applies only to lots with a plan; a lot without a plan keeps its reason line and gets no version (BR12) | DS-O02, O01, BR12, BR13 |
| Keputusan Kualitas: per lot | Each lot line with a plan has the text button "Ubah standar" (with the choose key). It opens the same server-searched combobox and a reason for that lot only; "Pakai standar dialog" returns the lot to the dialog choice | DS-B03, BR12 |
| Keputusan Kualitas: plan refresh | A choice change reads the plans of the decidable lots for that version. The lot lines show a busy state, and "Simpan" waits. The new plans become the confirmed plans; this is the user's own action, so no "Rencana berubah" mark | DS-M04, BR14 |
| Keputusan Kualitas: comparison | The dialog keeps per lot its version choice (empty = the default) and its confirmed plan. On each reload of the detail it compares: a lot on the default with the plan of the detail (as today); a lot on a chosen version with a new read of `sampling-plans` for that version, one read per chosen version. A different key, a lot that leaves or enters the decidable set, or a 409 `SAMPLING_PLAN_CHANGED` shows the existing warning `Alert`. "Tampilkan Rencana Terbaru" takes the plans of those reads. A chosen version that is no longer `PUBLISHED` falls back to the default; its lots show "Rencana berubah" and lose their reason. Other choices and reasons stay | DS-M01, M02, BR14 |

## Elements

### List `/qc/sampling-standard`

```wireframe
Sidebar @sidebar | Standar Sampling @primary | Buat Versi Baru @primary
Standar sampling diatur oleh pengguna dengan hak Ubah atau Terbitkan Standar Sampling. @muted
Status
Table @table
< 1 2 3 > @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Table row | `name` (link), `aql`, `default_level`, `status`, `is_default`, `published_by`, `published_at` | list → `GET /api/app/qc/sampling-standard?status&page&take`; open → `/qc/sampling-standard/$slug` | `read` | AC21, AC26 |
| Status filter | "Draft", "Terbit", "Arsip" | same list with `status` | `read` | AC26 |
| Buat Versi Baru | shows while no draft exists | → Buat Versi Baru dialog | `write` | AC21 |
| Maintainer note | – | – | shown without `write` and `publish` | AC27 |

### Buat Versi Baru dialog

```wireframe
Buat Versi Baru @primary
Nama Versi
Nilai AQL | Level Inspeksi
Batal @muted | Buat @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Form | `name`, `aql` (six values), `default_level` | – | `write` | AC7, AC28 |
| Buat | `idempotency_key` | `POST /api/app/qc/sampling-standard` → version page | `write` | AC1, AC2 |

### Version `/qc/sampling-standard/$slug`

```wireframe
< Standar Sampling @muted
Kritis AQL 1,0 | Terbit | Default | Jadikan Default @primary | Arsipkan @muted
Info Umum: Nama Versi | Nilai AQL | Level Inspeksi | Batas Inspeksi Penuh
Kode Dokumen | Revisi | Dasar Standar | Catatan
Matriks AQL: Rentang Lot | S1 | S2 | S3 | S4 | I | II · Default | III @table
Batal @muted | Simpan @primary
```

The last wireframe row shows in edit mode only.

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Load | every field of BR1, `status`, `is_default`, `version_number`, `version`, `created_by`, `created_at`, `published_by`, `published_at`, `effective_from` (shown only when `iso_based` is false, label "Tanggal berlaku (lama)") | `GET /api/app/qc/sampling-standard/:slug` | `read` | AC21 |
| Matriks AQL | `iso_based`; per range `lot_min`, `lot_max`; per cell `sample_size`, `ac`, `re`, `is_corrected`, `iso_sample_size`, `iso_ac` (empty on a legacy version) | same read | `read` | AC1, AC2, AC3, AC30 |
| Ubah | draft only | → edit mode | `write` | AC22 |
| Info Umum (edit) | `name`, `aql`, `default_level`, `full_inspection_limit`, `document_code`, `revision`, `basis`, `notes` | – | `write` | AC6, AC7 |
| Nilai AQL change | the ISO cells of the new value | confirm → `GET /api/app/qc/sampling-standard/iso-matrix?aql` → form state | `write` | AC5 |
| Simpan | the whole draft, `expected_version`, `idempotency_key` | `PUT /api/app/qc/sampling-standard/:slug` → display mode, toast "Perubahan disimpan" | `write` | AC3, AC4, AC7, AC28 |
| Terbitkan | confirm "Terbitkan standar sampling?" with "Versi yang terbit tidak dapat diubah atau dihapus." | `POST /api/app/qc/sampling-standard/:slug/publish` → toast "<nama> diterbitkan" | `publish` | AC6, AC8, AC22 |
| Hapus Draft | confirm "Hapus draft standar sampling?" | `DELETE /api/app/qc/sampling-standard/:slug` → list, toast "Draft dihapus" | `write` | AC21 |
| Jadikan Default | – | `POST /api/app/qc/sampling-standard/:slug/set-default` → toast "<nama> sekarang menjadi default" | `publish` | AC9 |
| Arsipkan | hidden on the default | `POST /api/app/qc/sampling-standard/:slug/archive` → toast "<nama> diarsipkan" | `publish` | AC10, AC11 |
| Pulihkan | archived only | `POST /api/app/qc/sampling-standard/:slug/restore` → toast "<nama> dipulihkan" | `publish` | AC11 |
| Maintainer note | – | – | shown without `write` and `publish` | AC27 |

### Incoming detail `/qc/incoming/$slug` — delta

```wireframe
Tab Pemeriksaan: item <nama RM>
Lot / batch | Acuan hitung | Hasil fisik | Selisih | Rencana Sampling | Pekerjaan lot @table
LOT-0012 | 1.000 Pcs | 1.000 Pcs | 0 | 80 pcs · Ac 7 / Re 8 · Umum AQL 4,0 | Siap dinilai
Keputusan Kualitas: Standar sampling [Kritis AQL 1,0] | Alasan memakai standar ini
LOT-0012 · Sampel 80 pcs · Ac 2 / Re 3 · Ubah standar
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Rencana Sampling cell, lot with HOLD | the plan of the default version, with the version `name` | `GET /api/app/qc/incoming/:slug` (existing) | `qc:incoming:read` + PO category grant | AC13, AC23 |
| Riwayat, decision line | adds the version `name`, the mark "Default" when `was_default` is true, and, for a chosen version, `chosen_reason` and the actor | same read | `qc:incoming:read` | AC11, AC17, AC31 |
| Standar sampling combobox | the `PUBLISHED` versions with `name` and `is_default`, searched by name | `GET /api/app/qc/sampling-standard?status=PUBLISHED&search&page&take` | `qc:incoming:sampling-choose` (needs `read`) | AC14, AC15 |
| Alasan memakai standar ini | required for a non-default choice, at most 500 characters; the hint "Alasan tampil di Riwayat. Jangan isi data pribadi." under the field (README → Coverage C10) | – | `qc:incoming:sampling-choose` | AC16 |
| Ubah standar (lot line) | the same combobox and the reason of one lot | `GET /api/app/qc/sampling-standard?status=PUBLISHED&search&page&take` | `qc:incoming:sampling-choose` | AC14 |
| Plan refresh | the plan and `plan_key` of each decidable lot for the chosen version | `GET /api/app/qc/incoming/:slug/sampling-plans?standard` | `qc:incoming:sampling-choose` + `qc:incoming:read` + PO category grant | AC14 |
| Simpan | per decided lot: `sampling_plan_key`; for a lot with a plan and a non-default choice also `sampling_standard_slug` and `sampling_reason` | `POST /api/app/qc/incoming/:slug/decisions` (existing) | `qc:incoming:decide` (+ `qc:incoming:sampling-choose` for a choice) + PO category grant | AC14–AC20, AC29 |

Changed by qc/category-scope (2026-12-22): the QC check reads `qc:category:<category>:read`.

## Permission matrix

"Kepala QC" holds `read`, `write`, `publish`, `qc:incoming:decide`, and
`qc:incoming:sampling-choose`. Roles are table-driven: a deployment grants each key apart.

| Action (permission) | Reader of the standard | Editor (`write`) | QC staff without the choose key | QC staff with the choose key | Kepala QC |
|---|---|---|---|---|---|
| See the menu, the list, and a version (`read`) | allow | allow | allow | allow | allow |
| Create, edit, delete the draft (`write`) | deny | allow | deny | deny | allow |
| Publish, set default, archive, restore (`publish`) | deny | deny | deny | deny | allow |
| See the plan of a lot (`qc:incoming:read` + PO category grant) | deny | deny | allow | allow | allow |
| Decide a lot with the default version (`qc:incoming:decide`) | deny | deny | allow | allow | allow |
| Choose another version per lot (`qc:incoming:sampling-choose`) | deny | deny | deny | allow | allow |

Changed by qc/category-scope (2026-12-22): the QC check reads `qc:category:<category>:read`.

"QC staff without the choose key" holds `qc:incoming:read` and `qc:incoming:decide` only; after
the migration it also holds `read` (BR16).

## List loading mode (FD04)

| Screen | Mode | Page size | `maxPages` | `staleTime` | Decided |
|---|---|---|---|---|---|
| `/qc/sampling-standard` | paged | 25 | – | unchanged | user 2026-12-04, unchanged |

## States

| Region | Empty | Loading | Error |
|---|---|---|---|
| List | "Belum ada standar sampling." and, with `write`, "Buat Versi Baru" | table skeleton | the page error state "Standar sampling tidak dapat dimuat" with "Coba lagi" |
| Standar sampling combobox | no `PUBLISHED` version: the text "Standar sampling belum terbit", and the lots show "Standar sampling belum berlaku" (existing BR13 reason) | first page: combobox disabled with a spinner. A typed search: "Memuat standar sampling..." in the open list. A read that waits offline: "Menunggu koneksi untuk memuat standar sampling..." | inline error "Standar sampling gagal dimuat." with "Coba Lagi", in the open list or under the combobox; "Simpan" waits |
| Plan refresh | – | busy lot lines; a dialog choice whose lots show no busy line shows "Memuat rencana sampling..." under the combobox | inline error "Rencana sampling gagal dimuat." with "Coba Lagi"; the previous choice and plans stay |
| Keputusan Kualitas: refresh after a refusal | – | "Memuat rencana sampling terbaru..." | After a 409 `SAMPLING_PLAN_CHANGED` or `STALE_VERSION`, the detail read or a chosen version read fails for a moment (for example 503): "Rencana sampling terbaru gagal dimuat." with "Coba Lagi". With a changed plan, both show inside the warning `Alert`, and "Coba Lagi" takes the place of "Tampilkan Rencana Terbaru". "Coba Lagi" runs the whole refresh again. The dialog stays open with the typed values, and "Simpan" waits. A 403 or 404 read closes the dialog and hides the detail (CODE fe r4 F6) |
| Incoming detail after a stored decision | – | – | the refresh of the detail fails: the `Alert` "Keputusan tersimpan. Data terbaru gagal dimuat." with "Muat Ulang", on the page; the dialog is closed |

The row "Keputusan Kualitas: refresh after a refusal" replaces the State "detail reload that
fails after a 409 `SAMPLING_PLAN_CHANGED`" of `../sampling-standard/ui.md`: its action now reads
"Coba Lagi", not "Muat Ulang". The stored decision keeps "Muat Ulang".
