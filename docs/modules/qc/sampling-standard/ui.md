# QC sampling standard — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/qc/sampling-standard/` (new)
and `apps/web/src/features/qc/incoming/` (delta). Routes:
`apps/web/src/app/(application)/qc/sampling-standard/` (new). QA report (black box per AC):
`docs/qa/<YYYY-MM-DD>-qc-sampling-standard.md`.

Status of every item in this file: planned (plan path comes from `feature-plan`).

Pattern source: SAP Fiori for Web v1.154 (skill `sap-fiori`), applied through `frontend-design`.
The ERP keeps Poppins, its palette, and shadcn/ui (`AGENTS.md` → Frontend rules).

## Screen flow

```mermaid
flowchart LR
  S[Sidebar: QC Incoming → Standar Sampling] --> L["/qc/sampling-standard list"]
  L -->|row| V["/qc/sampling-standard/$slug display"]
  L -->|Buat Versi Baru| E["/qc/sampling-standard/$slug edit"]
  V -->|Ubah| E
  E -->|Simpan or Batal| V
  V -->|Terbitkan| P{{Terbitkan confirm}}
  P -->|Terbitkan| V
  V -->|Hapus Draft| D{{Hapus confirm}}
  D -->|Hapus| L
  I["/qc/incoming/$slug tab Pemeriksaan"] -->|Langkah Hitung| H[Langkah Hitung popover]
  H -->|Lihat Standar| V
  I -->|Keputusan Kualitas| K{{Keputusan Kualitas dialog}}
```

Entry per role:

- Kepala QC and a reader of Incoming: the sidebar entry "Standar Sampling" (`qc:incoming:read`).
- QC staff: the Incoming detail `/qc/incoming/$slug`, as today.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/qc/sampling-standard` (`app/(application)/qc/sampling-standard/index.tsx`) | List of versions | `qc:incoming:read` | create a draft (`qc:sampling-standard:manage`) | planned |
| `/qc/sampling-standard/$slug` | One version: display, and edit of a draft | `qc:incoming:read` | edit, publish, delete a draft (`qc:sampling-standard:manage`) | planned |
| `/qc/incoming/$slug` (existing) | Sampling plan per lot (delta) | `qc:incoming:read` + PO category grant (as today) | decide (`qc:incoming:decide`, as today) | planned |

## Screen design decisions (frontend-design, 2026-12-04)

| Screen | Decision | Rules |
|---|---|---|
| Menu | Fourth entry "Standar Sampling" in the sidebar group "QC Incoming", after "Penyerahan RM" (user 2026-12-04). It shows with `qc:incoming:read` | DS-L06, FS01 |
| List | Task: Kepala QC or a reader finds a version of the standard, a few times per year. Floorplan: list report. Fiori: a version is not a work item, so no worklist. Title "Standar Sampling". Filter row: one select "Status". Paged (user 2026-12-04). A row click opens the version; a row has one action, so no row menu | DS-F01, F02, G01, G04, FD04 |
| List primary action | "Buat Versi Baru" beside the title, only with `qc:sampling-standard:manage` and only while no draft exists (BR3). It copies the active version and opens the draft in edit mode. No confirmation: a draft can be deleted | DS-B01, M03, W01 |
| Version page | Task: read one version with its matrix, or edit the draft. Floorplan: object page; it fails the side-panel test (a table of 15 rows × 15 values). Title "Standar Sampling: Versi <n>" or "Standar Sampling: Draft". Status pill "Draft" or "Terbit", and the pill "Aktif" on the active version. Two sections, so no section navigation: "Info Umum", then "Matriks AQL" | DS-F01, F03, F04 |
| Display and edit | One layout for both modes. "Ubah" switches a draft to edit mode without a new history entry. Edit mode shows the footer "Simpan" (success) and "Batal". The whole draft saves in one request | DS-F03, O03, B02 |
| Header actions | Draft in display mode: "Terbitkan" (primary), "Ubah" (outline), "Hapus Draft" (destructive). A published version shows no action. Edit mode hides all three | DS-B01, B02, O04 |
| Matriks AQL | Fiori grid table case: the cell and its place matter more than the line. ERP block: the `Table` primitive in its own scroll container with a sticky first column. Rows are lot ranges, columns are the levels S1, S2, S3, S4, I, II, III. A display cell reads "n · Ac / Re". The default level column header reads "<level> · Default". Numbers align right. 15 rows show without paging | DS-G03, L05, A05 |
| Range editing | Each row edits only "Sampai" (user 2026-12-04). "Dari" of a row is the "Sampai" of the row above plus 1. "Dari" of the first row is an input. The last row reads "dan seterusnya". The row menu "Aksi baris" has "Pecah Rentang" and "Keluarkan Rentang" (hidden on the only row). A removed row needs no confirmation: "Batal" restores it | DS-G04, M03, W01 |
| Cell editing | In edit mode a cell has two inputs, "n" and "Ac", and the text "Re <Ac + 1>". Validation runs on "Simpan" and marks each failing cell | DS-O02, O03, M01 |
| Terbitkan | Confirm dialog: publish cannot be undone. Title "Terbitkan standar sampling?". Text "Versi ini berlaku mulai <tanggal>. Versi yang terbit tidak dapat diubah atau dihapus." Buttons "Terbitkan" and "Batal". Success: toast "Standar sampling versi <n> diterbitkan" | DS-M02, M03, W04 |
| Hapus Draft | Confirm dialog "Hapus draft standar sampling?" with "Hapus" (destructive) and "Batal". Success: toast "Draft dihapus", then the list | DS-M03, B04 |
| Unsaved changes | "Batal" on a changed draft asks "Buang perubahan?" ("Buang", "Batal"). In-app navigation asks "Tinggalkan halaman tanpa menyimpan?" ("Tinggalkan", "Batal") | DS-O05 |
| Rencana Sampling in Incoming | New column "Rencana Sampling" in the lot table of each item, between "Selisih" and "Pekerjaan lot", and one line per lot in the "Keputusan Kualitas" dialog (user 2026-12-04). The steps open in a popover from the text button "Langkah Hitung". No new page message: a lot without a plan shows its reason as text in the cell | DS-F01, M01, B03 |

## Elements

### List `/qc/sampling-standard`

Floorplan: list report.

```wireframe
Sidebar @sidebar | Standar Sampling @primary | Buat Versi Baru @primary
Status
Table @table
< 1 2 3 > @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Table row | version label ("Versi <n>" or "Draft", bold), `document_code`, `revision`, `default_level`, `aql`, `effective_from`, `status`, active mark, `published_by`, `published_at` | list → `GET /api/app/qc/sampling-standard?status&page&take`. Open → `/qc/sampling-standard/$slug` | `qc:incoming:read` | AC1, AC24 |
| Status select | options "Semua status", "Draft", "Terbit" | filter → `status` param | `qc:incoming:read` | AC24 |
| Buat Versi Baru | shows while `GET /api/app/qc/sampling-standard?status=DRAFT&take=1` returns no row | `POST /api/app/qc/sampling-standard` → edit mode of the new draft | `qc:sampling-standard:manage` | AC1, AC3, AC4, AC6, AC23 |

Order: the draft first, then published versions by version number, newest first.

### Version `/qc/sampling-standard/$slug`

Floorplan: object page.

```wireframe
< Standar Sampling @muted
Standar Sampling: Draft | Draft | Terbitkan @primary | Ubah @muted | Hapus Draft @danger
Info Umum: Tanggal Berlaku | Level Inspeksi | Nilai AQL | Batas Inspeksi Penuh
Kode Dokumen | Revisi | Dasar Standar | Catatan
Matriks AQL: Dari | Sampai | S1 | S2 | S3 | S4 | I | II | III · Default @table
Batal @muted | Simpan @primary
```

The last wireframe row shows in edit mode only.

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Load | every field of BR1, `status`, `version_number`, active mark, `created_by`, `created_at`, `published_by`, `published_at`, the row version for the stale check | `GET /api/app/qc/sampling-standard/:slug` | `qc:incoming:read` | AC1 |
| Info Umum | `effective_from`, `default_level`, `aql`, `full_inspection_limit`, `document_code`, `revision`, `basis`, `notes`. Display mode adds "Dibuat oleh", "Diterbitkan oleh" with their times | – | read | AC1 |
| Matriks AQL (display) | per range: `lot_min`, `lot_max` ("dan seterusnya" when empty). Per level cell: `sample_size`, `ac`, and Re as `ac` + 1 | – | read | AC1 |
| Ubah | draft only | → edit mode | `qc:sampling-standard:manage` | AC5, AC23 |
| Info Umum (edit) | the eight inputs. "Level Inspeksi" is a select of the seven levels. "Tanggal Berlaku" has today as its minimum date | – | manage | AC5 |
| Matriks AQL (edit) | first row "Dari" input. Per row "Sampai" input. Per cell inputs "n" and "Ac" | – | manage | AC5, AC9 |
| Aksi baris → Pecah Rentang | splits the row: the row keeps its cells and gets an empty "Sampai". The new row below takes the old "Sampai" and a copy of the cells | – (form state) | manage | AC5 |
| Aksi baris → Keluarkan Rentang | removes the row. The row below starts where the removed row started | – (form state) | manage | AC5 |
| Simpan | the whole draft with its row version | `PUT /api/app/qc/sampling-standard/:slug` → display mode, toast "Perubahan disimpan" | `qc:sampling-standard:manage` | AC2, AC5, AC9 |
| Batal | – | → display mode. Asks first when the form changed | manage | – |
| Terbitkan | the confirm dialog shows `effective_from` | `POST /api/app/qc/sampling-standard/:slug/publish` | `qc:sampling-standard:manage` | AC7, AC8, AC10, AC11, AC23, AC26 |
| Hapus Draft | – | confirm → `DELETE /api/app/qc/sampling-standard/:slug` → list | `qc:sampling-standard:manage` | AC2, AC6, AC23 |

### Incoming detail `/qc/incoming/$slug` — delta

Floorplan: object page (unchanged). The plan comes with the existing detail read. This change
adds no request from this page.

```wireframe
Tab Pemeriksaan: item <nama RM>
Lot / batch | Acuan hitung | Hasil fisik | Selisih | Rencana Sampling | Pekerjaan lot @table
LOT-0012 | 150 Pcs | 150 Pcs | 0 | 32 pcs · Ac 3 / Re 4, Langkah Hitung | Siap dinilai
LOT-0013 | 152 Pcs | — | — | 50 pcs · Ac 5 / Re 6, Sementara | Belum dihitung
Keputusan Kualitas dialog: HOLD 150 Pcs · Sampel 32 pcs · Ac 3 / Re 4
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Rencana Sampling cell, lot with HOLD | plan of the lot from the active version: `sample_size`, `ac`, `re`, full-inspection mark "(100%)", provisional mark "Sementara" | read → `GET /api/app/qc/incoming/:slug` (existing, additive) | `qc:incoming:read` + PO category grant | AC10–AC17, AC25 |
| Rencana Sampling cell, no plan | "Tidak berlaku" and the reason: "Satuan <uom>", "Qty lot PCS bukan bilangan bulat", "Standar sampling belum berlaku", or "Qty lot di luar batas hitung" | same read | same | AC12, AC21, AC22, AC25 |
| Rencana Sampling cell, lot without HOLD | the plan stored with the latest decision that is not corrected, and "Versi <n>". "—" when that decision has no stored plan | same read | same | AC19 |
| Langkah Hitung (text button, popover) | lot quantity and its source ("Hasil hitung" or "Terima fisik, sementara"), version label with `document_code` and `revision`, `level`, the range, `sample_size`, `ac`, `re`, the sentence "Terima bila cacat paling banyak <Ac>. Tolak bila cacat <Re> atau lebih." | "Lihat Standar" → `/qc/sampling-standard/$slug` | same | AC18 |
| Keputusan Kualitas dialog, line per lot | "HOLD <qty> · Sampel <n> pcs · Ac <Ac> / Re <Re>". Without a plan: "Rencana sampling tidak berlaku: <reason>" | submit → `POST /api/app/qc/incoming/:slug/decisions` (existing request, no new field) | `qc:incoming:decide` + PO category grant | AC19, AC20, AC21, AC22 |
| Riwayat tab, decision line | adds "· Sampel <n> pcs · Ac <Ac> / Re <Re> · Versi <n>" when the decision has a stored plan | same read | `qc:incoming:read` | AC19 |

## Permission matrix

Roles come from `README.md` → Actors and permissions. A system position passes every check.

| Action (permission) | Reader of Incoming | QC staff | Kepala QC | Account without `qc:incoming:read` |
|---|---|---|---|---|
| See the menu, the list, and a version (`qc:incoming:read`) | allow | allow | allow | deny |
| See the plan of a lot (`qc:incoming:read` + PO category grant) | allow | allow | allow | deny |
| Create a draft (`qc:sampling-standard:manage`) | deny | deny | allow | deny |
| Edit a draft (`qc:sampling-standard:manage`) | deny | deny | allow | deny |
| Publish a draft (`qc:sampling-standard:manage`) | deny | deny | allow | deny |
| Delete a draft (`qc:sampling-standard:manage`) | deny | deny | allow | deny |
| Decide a lot (`qc:incoming:decide` + PO category grant) | deny | allow | allow | deny |

"Kepala QC" here holds `qc:incoming:read`, `qc:incoming:decide`, and
`qc:sampling-standard:manage`. Roles are table-driven: a deployment can grant the keys apart.

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | `maxPages` (modes 2, 3) | `staleTime` | Decided |
|---|---|---|---|---|---|
| Standar Sampling list | paged | 20 | – | 30 s | 2026-12-04, user |

## List state in the URL (FD04)

| URL param | Control | Default |
|---|---|---|
| `status` | select | all |
| `page`, `take` | pager | 1, 20 |

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Draft edit | `document_code`, `revision`, `basis`, `aql`, `default_level`, `full_inspection_limit`, `effective_from`, `notes`, `ranges[]` (`lot_min`, `lot_max`, `cells[]` with `level`, `sample_size`, `ac`), the row version | 422 → the field or the cell. 409 stale version → page `Alert`. 409 published → page `Alert` | planned |
| Terbitkan | none (the stored draft) | 422 → page `Alert` with the first cause. 409 → page `Alert` | planned |

## States

- List, no version yet: "Belum ada standar sampling". With `qc:sampling-standard:manage` the
  text adds the "Buat Versi Baru" action. The first draft starts from the built-in template: 105
  cells, with empty "Kode Dokumen" and "Revisi" (BR15).
- List, filter without a match: "Standar sampling tidak ditemukan" and "Ubah filter."
- List and version load error: "Standar sampling tidak dapat dimuat" with "Coba lagi".
- First load: `TableSkeleton` for the list, a skeleton of the two sections for the version.
- A draft that is gone (deleted or published in another session): the version route shows the
  standard not-found state. A published slug still opens.
- Stale draft on "Simpan" (409): `Alert` "Draft sudah diubah di sesi lain. Muat ulang untuk
  melihat data terbaru." with "Muat Ulang". The form keeps the typed values until the reload.
- Publish refused (422): `Alert` above "Info Umum" with the cause, for example "Standar tidak
  dapat diterbitkan. Tanggal berlaku sudah lewat. Ubah tanggal berlaku."
- Busy: "Menyimpan...", "Menerbitkan...", "Menghapus..." on the acting button only.
- A write whose answer is lost shows the uncertain outcome of DS-M07. "Kirim Ulang" sends the
  same request. A 409 or 404 that proves the first attempt landed counts as success, and the page
  reloads (`flow.md` → publish).
- No permission: the route shows "Akses Ditolak" (`RouteError`). The manage controls are hidden,
  not disabled.
- Phone: the matrix scrolls inside its container with the range column fixed. The page itself
  never scrolls sideways (DS-L05).
- Incoming detail: the plan cell has no loading state of its own; it loads with the detail.
