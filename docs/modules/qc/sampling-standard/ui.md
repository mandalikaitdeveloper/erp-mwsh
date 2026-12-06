# QC sampling standard — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/qc/sampling-standard/` (new)
and `apps/web/src/features/qc/incoming/` (delta). Routes:
`apps/web/src/app/(application)/qc/sampling-standard/` (new). QA report (black box per AC):
`docs/qa/<YYYY-MM-DD>-qc-sampling-standard.md`.

Status of every item in this file: implemented ([plan](../../../plans/2026-12-04-qc-sampling-standard.md)).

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
| `/qc/sampling-standard` (`app/(application)/qc/sampling-standard/index.tsx`) | List of versions | `qc:incoming:read` | create a draft (`qc:sampling-standard:manage`) | implemented |
| `/qc/sampling-standard/$slug` | One version: display, and edit of a draft | `qc:incoming:read` | edit, publish, delete a draft (`qc:sampling-standard:manage`) | implemented |
| `/qc/incoming/$slug` (existing) | Sampling plan per lot (delta) | `qc:incoming:read` + PO category grant (as today) | decide (`qc:incoming:decide`, as today) | implemented |

## Screen design decisions (frontend-design, 2026-12-04)

| Screen | Decision | Rules |
|---|---|---|
| Menu | Fourth entry "Standar Sampling" in the sidebar group "QC Incoming", after "Penyerahan RM" (user 2026-12-04). It shows with `qc:incoming:read` | DS-L06, FS01 |
| List | Task: Kepala QC or a reader finds a version of the standard, a few times per year. Floorplan: list report. Fiori: a version is not a work item, so no worklist. Title "Standar Sampling". Filter row: one select "Status". Paged (user 2026-12-04). The version label is a link that opens the version, so the keyboard reaches it (user 2026-12-05: no row click). A row has one action, so no row menu. A filter change sets `page` back to 1 | DS-F01, F02, G01, G02, G04, A02, FD04 |
| List primary action | "Buat Versi Baru" beside the title, only with `qc:sampling-standard:manage` and only while no draft exists (BR3). It copies the active version and opens the version page of the draft. That page loads the version and takes its mode from the loaded `status`, never from the answer of the create: a draft opens in edit mode. No confirmation: a draft can be deleted | DS-B01, M03, W01 |
| Version page | Task: read one version with its matrix, or edit the draft. Floorplan: object page; it fails the side-panel test (a table of 15 rows × 15 values). Title "Standar Sampling: Versi <n>" or "Standar Sampling: Draft". Status pill "Draft" or "Terbit", and the pill "Aktif" on the active version. Two sections, so no section navigation: "Info Umum", then "Matriks AQL" | DS-F01, F03, F04 |
| Display and edit | One layout for both modes. "Ubah" switches a draft to edit mode without a new history entry. Edit mode shows the footer "Simpan" (success) and "Batal". The whole draft saves in one request | DS-F03, O03, B02 |
| Header actions | Draft in display mode: "Terbitkan" (primary), "Ubah" (outline), "Hapus Draft" (destructive). A published version shows no action. Edit mode hides all three | DS-B01, B02, O04 |
| Matriks AQL | Fiori grid table case: the cell and its place matter more than the line. ERP block: the `Table` primitive in its own scroll container with a sticky first column. Rows are lot ranges, columns are the levels S1, S2, S3, S4, I, II, III. A display cell reads "n · Ac / Re"; the three values come from the API. The default level column header reads "<level> · Default". Numbers align right. 15 rows show without paging | DS-G03, L05, A05 |
| Range editing | Each row edits only "Sampai" (user 2026-12-04). "Dari" of a row is the "Sampai" of the row above plus 1. "Dari" of the first row is an input. The last row reads "dan seterusnya". The row menu "Aksi baris" has "Pecah Rentang" and "Keluarkan Rentang" (hidden on the only row). After a removal of the first row, the next row takes its "Dari". After a removal of a middle row, the row below starts where the removed row started. After a removal of the last row, the row above becomes the open row "dan seterusnya". A removed row needs no confirmation: "Batal" restores it | DS-G04, O04, M03, W01 |
| Cell editing | In edit mode a cell has two inputs, "n" and "Ac", and the text "Re <Ac + 1>" as a preview of the typed Ac. Validation runs on "Simpan" and marks each failing cell: n below 1, Ac below 0, or Ac not below n ("Ac harus lebih kecil dari n") | DS-O02, O03, M01, FD09 |
| Terbitkan | Confirm dialog: publish cannot be undone. Title "Terbitkan standar sampling?". Text "Versi ini berlaku mulai <tanggal>. Versi yang terbit tidak dapat diubah atau dihapus." Buttons "Terbitkan" and "Batal". Success: toast "Standar sampling versi <n> diterbitkan" | DS-M02, M03, W04 |
| Hapus Draft | Confirm dialog "Hapus draft standar sampling?" with "Hapus" (destructive) and "Batal". It deletes the row version that the page loaded. Success: toast "Draft dihapus", then the list | DS-M03, B04 |
| Lost answer of a write | The four writes follow DS-M07 through the shared outcome layer (`@/hooks/use-command-outcome`, FS12). "Simpan": the page keeps edit mode with read-only fields, a warning `Alert` above "Info Umum", and the footer primary "Kirim Ulang". "Buat Versi Baru", "Terbitkan", and "Hapus Draft": a dialog with the same `Alert` and "Kirim Ulang" (for "Buat Versi Baru" the dialog opens only for this state). "Kirim Ulang" sends the same key and body | DS-M07, FS10, FS12 |
| Unsaved changes | "Batal" on a changed draft asks "Buang perubahan?" ("Buang", "Batal"). In-app navigation asks "Tinggalkan halaman tanpa menyimpan?" ("Tinggalkan", "Batal") | DS-O05 |
| Rencana Sampling in Incoming | New column "Rencana Sampling" in the lot table of each item, between "Selisih" and "Pekerjaan lot", and one line per lot in the "Keputusan Kualitas" dialog (user 2026-12-04). The steps open in a popover from the text button "Langkah Hitung". No new page message: a lot without a plan shows its reason as text in the cell | DS-F01, M01, B03 |
| Keputusan Kualitas dialog (touched) | The dialog adopts DS-M07 and FS12, as `docs/DESIGN.md` → Known Deviations requires for a touched write dialog. The page slot keeps the key, the payload, and the attempt while the outcome is uncertain, also after a close and a new open. A 409 `SAMPLING_PLAN_CHANGED` is a confirmed failure. The "Hitung Kuantitas" dialog is not touched and stays in the backlog | DS-M07, FS10, FS12 |
| Keputusan Kualitas, confirmed plan | The dialog binds the submit to the plan that the operator saw (user 2026-12-04, review r2). The lots of the dialog are the decidable lots: counted, with HOLD above 0 (`incoming-decision-dialog.tsx:41-43`). The dialog uses that one set at its open, for each comparison, and after the action; it compares lots by slug. At its open it keeps the list of its lots and the plan of each lot with its `plan_key`: the confirmed plans. Its rows and lines show the confirmed plans, not the live detail. The dialog shows a warning `Alert` with the action "Tampilkan Rencana Terbaru" in four cases. One: a reload of the detail gives another `plan_key` for a lot of the dialog. Two: a lot of the dialog is not decidable after the reload. Three: the reload gives a decidable lot that the dialog does not hold. A lot with HOLD that is not counted is not decidable. While it stays outside the set before and after a reload, it raises no `Alert`. A lot of the dialog whose count is reversed leaves the set: that is case two, and the lot leaves the list after the action. Four: the API answers 409 `SAMPLING_PLAN_CHANGED`. "Simpan" sends nothing while that `Alert` shows; it moves the focus to the `Alert`. The action works only on a detail that loaded after the change. It replaces the list of lots and the confirmed plans with those of the detail, marks each changed line "Rencana berubah", and removes the `Alert`. A lot that is not decidable leaves the list; a new decidable lot enters it unchecked. The typed quantities of the other lots stay. An uncertain attempt keeps its first payload until its outcome is known | DS-M01, M02, B03, W03 |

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
| Table row | version label ("Versi <n>" or "Draft", bold, a link), `document_code`, `revision`, `default_level`, `aql`, `effective_from`, `status`, the active mark from `is_active`, `published_by`, `published_at` | list → `GET /api/app/qc/sampling-standard?status&page&take`. Open → `/qc/sampling-standard/$slug` | `qc:incoming:read` | AC1, AC24, AC27, AC28 |
| Status select | options "Semua status", "Draft", "Terbit" | filter → `status` param, `page` back to 1 | `qc:incoming:read` | AC24, AC28 |
| Pager | `page`, `take`, the total from the paged answer. The size select offers 10, 25, 50, 100, 250, and 500; the default is 25 (ADR 0026) | page → `page` param. Size → `take` param, `page` back to 1 | `qc:incoming:read` | AC27 |
| Buat Versi Baru | shows while `GET /api/app/qc/sampling-standard?status=DRAFT&take=1` returns no row | `POST /api/app/qc/sampling-standard` with an `idempotency_key` → `/qc/sampling-standard/$slug` of the answer, which loads the version (`GET`) and takes its mode from the loaded `status` | `qc:sampling-standard:manage` | AC1, AC3, AC4, AC6, AC23, AC29 |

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
| Load | every field of BR1, `status`, `version_number`, `is_active`, `created_by`, `created_at`, `published_by`, `published_at`, `version` (the row version for the stale check) | `GET /api/app/qc/sampling-standard/:slug` | `qc:incoming:read` | AC1, AC28 |
| Info Umum | `effective_from`, `default_level`, `aql`, `full_inspection_limit`, `document_code`, `revision`, `basis`, `notes`. Display mode adds "Dibuat oleh", "Diterbitkan oleh" with their times | – | read | AC1 |
| Matriks AQL (display) | per range: `lot_min`, `lot_max` ("dan seterusnya" when empty). Per level cell: `sample_size`, `ac`, and `re` | – | read | AC1 |
| Ubah | draft only | → edit mode | `qc:sampling-standard:manage` | AC5, AC23 |
| Info Umum (edit) | the eight inputs. "Level Inspeksi" is a select of the seven levels. "Tanggal Berlaku" has today as its minimum date. "Catatan" has the hint "Catatan terlihat oleh semua pembaca dan tersimpan permanen. Jangan isi data pribadi." | – | manage | AC5 |
| Matriks AQL (edit) | first row "Dari" input. Per row "Sampai" input. Per cell inputs "n" and "Ac", and the preview "Re" | – | manage | AC5, AC9, AC36 |
| Aksi baris → Pecah Rentang | splits the row: the row keeps its cells and gets an empty "Sampai". The new row below takes the old "Sampai" and a copy of the cells | – (form state) | manage | AC5 |
| Aksi baris → Keluarkan Rentang | removes the row. The row below starts where the removed row started. Without a row below, the row above becomes the open row | – (form state) | manage | AC5, AC30 |
| Simpan | the whole draft, `expected_version` from `version`, an `idempotency_key` | `PUT /api/app/qc/sampling-standard/:slug` → display mode, toast "Perubahan disimpan" | `qc:sampling-standard:manage` | AC2, AC5, AC9, AC31, AC33, AC36 |
| Batal | – | → display mode. Asks first when the form changed | manage | – |
| Terbitkan | the confirm dialog shows `effective_from`. It sends `expected_version` from `version` and an `idempotency_key` | `POST /api/app/qc/sampling-standard/:slug/publish` | `qc:sampling-standard:manage` | AC7, AC8, AC10, AC11, AC23, AC26 |
| Hapus Draft | sends `expected_version` from `version` and an `idempotency_key` | confirm → `DELETE /api/app/qc/sampling-standard/:slug` → list | `qc:sampling-standard:manage` | AC2, AC6, AC23 |

### Incoming detail `/qc/incoming/$slug` — delta

Floorplan: object page (unchanged). The plan comes with the existing detail read. This change
adds no request from this page.

```wireframe
Tab Pemeriksaan: item <nama RM>
Lot / batch | Acuan hitung | Hasil fisik | Selisih | Rencana Sampling | Pekerjaan lot @table
LOT-0012 | 150 Pcs | 150 Pcs | 0 | 32 pcs · Ac 3 / Re 4, Langkah Hitung | Siap dinilai
LOT-0013 | 152 Pcs | — | — | 50 pcs · Ac 5 / Re 6, Sementara | Belum dihitung
Keputusan Kualitas dialog: Sampel 32 pcs · Ac 3 / Re 4
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Rencana Sampling cell, lot with HOLD | plan of the lot from the active version: `sample_size`, `ac`, `re`, the mark "(100%)" when `full_inspection` is set, the provisional mark "Sementara". The cell always shows the live detail | read → `GET /api/app/qc/incoming/:slug` (existing, additive) | `qc:incoming:read` + PO category grant | AC10–AC17, AC25, AC31, AC36 |
| Rencana Sampling cell, no plan | "Tidak berlaku" and the one reason that the API sends: "Satuan <unit>" from `unit` of the plan ("Satuan kosong" for an empty unit), "Qty lot PCS bukan bilangan bulat", "Qty lot di luar batas hitung", or "Standar sampling belum berlaku" | same read | same | AC12, AC21, AC22, AC25, AC32 |
| Rencana Sampling cell, lot without HOLD | the plan stored with the latest decision that is not corrected, and "Versi <n>". "—" when the lot has no such plan (also a lot counted as 0) | same read | same | AC19, AC32 |
| Langkah Hitung (text button, popover) | lot quantity and its source ("Hasil hitung" or "Terima fisik, sementara"), version label with `document_code` and `revision`, `level`, the range, the cell values `cell_sample_size` and `cell_ac`, the result `sample_size`, `ac`, `re`, and the sentence "Terima bila cacat paling banyak <Ac>. Tolak bila cacat <Re> atau lebih." A full inspection adds its cause from `full_inspection`: "Inspeksi penuh: lot tidak melebihi batas inspeksi penuh." or "Inspeksi penuh: lot tidak lebih besar dari n sel." When `ac` is below `cell_ac`: "Ac dibatasi di bawah jumlah sampel." | "Lihat Standar" → `/qc/sampling-standard/$slug` | same | AC17, AC18, AC36 |
| Keputusan Kualitas dialog, line per lot | "Sampel <n> pcs · Ac <Ac> / Re <Re>". The balance line above it already shows HOLD (QA Q10). Without a plan: "Rencana sampling tidak berlaku: <reason>"; the unit reason reads "Satuan <unit>" from `unit` of the plan. The lines show the confirmed plans. A line whose plan changed at the last "Tampilkan Rencana Terbaru" adds "Rencana berubah". The submit sends, per decided lot, `sampling_plan_key` from `plan_key` of its confirmed plan | submit → `POST /api/app/qc/incoming/:slug/decisions` (existing request, one new optional field per item) | `qc:incoming:decide` + PO category grant | AC19, AC20, AC21, AC22, AC34, AC35, AC37, AC38, AC39 |
| Tampilkan Rencana Terbaru (action of the dialog `Alert`) | the decidable lots of the loaded detail (counted, HOLD above 0), their plans, and their `plan_key` values | – (dialog state; the detail read is the existing one) | `qc:incoming:decide` + PO category grant | AC35, AC37, AC38, AC39, AC40 |
| Riwayat tab, decision line | adds "· Sampel <n> pcs · Ac <Ac> / Re <Re> · Versi <n>" when the decision has a stored plan | same read | `qc:incoming:read` | AC19 |

## Permission matrix

Roles come from `README.md` → Actors and permissions. A system position passes every check.

| Action (permission) | Reader of Incoming | QC staff | Kepala QC | Account without `qc:incoming:read` |
|---|---|---|---|---|
| See the menu, the list, and a version (`qc:incoming:read`) | allow | allow | allow | deny |
| See the draft in the list, the filter, and its page, read-only (`qc:incoming:read`) | allow | allow | allow | deny |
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
| Standar Sampling list | paged | 25 (ADR 0026) | – | 30 s | 2026-12-04, user |

## List state in the URL (FD04)

| URL param | Control | Default |
|---|---|---|
| `status` | select | all |
| `page`, `take` | pager | 1, 25 |

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Draft edit | `document_code`, `revision`, `basis`, `aql`, `default_level`, `full_inspection_limit`, `effective_from`, `notes`, `ranges[]` (`lot_min`, `lot_max`, `cells[]` with `level`, `sample_size`, `ac`), `expected_version` (hidden, from `version` of the detail), `idempotency_key` | 422 → the field or the cell. 409 stale version → page `Alert`. 409 published → the page reloads as a published version. 413 → page `Alert` | implemented |
| Terbitkan | no visible field. Hidden: `expected_version` from `version` of the detail, `idempotency_key` | 422 → page `Alert` with the first cause. 409 stale version → page `Alert`. 409 published → the page reloads as a published version | implemented |
| Hapus Draft | no visible field. Hidden: `expected_version` from `version` of the detail, `idempotency_key` | 409 stale version → page `Alert`, the draft stays. 409 published → the page reloads as a published version | implemented |
| Keputusan Kualitas (existing, delta) | one new hidden field per decided lot: `sampling_plan_key` | 409 `SAMPLING_PLAN_CHANGED` → dialog `Alert` with "Tampilkan Rencana Terbaru", the detail reloads. 422 on the hidden field at a first send → dialog `Alert` "Keputusan tidak dapat disimpan. Muat ulang halaman, lalu coba lagi." The API validates the request before its replay check (`apps/api/src/lib/validator.ts:7-16`). So a 422 answer to a resend is no proof: the dialog keeps the uncertain state, the key, and the payload | implemented |

## States

- List, no version yet: "Belum ada standar sampling". With `qc:sampling-standard:manage` the
  text adds the "Buat Versi Baru" action. The first draft starts from the built-in template: 105
  cells, with empty "Kode Dokumen" and "Revisi" (BR15).
- List, filter without a match: "Standar sampling tidak ditemukan" and "Ubah filter."
- List and version load error: "Standar sampling tidak dapat dimuat" with "Coba lagi".
- First load: `TableSkeleton` for the list, a skeleton of the two sections for the version.
- A draft that another session deleted: the version route shows the standard not-found state.
- A draft that another session published: the slug stays. The page reloads and shows the
  published version without draft controls, with the `Alert` "Draft ini sudah diterbitkan di
  sesi lain." A typed change is lost; the published version cannot take it.
- Stale draft on "Simpan", "Terbitkan", or "Hapus Draft" (409 `STALE_VERSION`): `Alert` "Draft
  sudah diubah di sesi lain. Muat ulang untuk melihat data terbaru." with "Muat Ulang". The form
  keeps the typed values until the reload. A stale delete removes nothing.
- Publish refused (422): `Alert` above "Info Umum" with the cause, for example "Standar tidak
  dapat diterbitkan. Tanggal berlaku sudah lewat. Ubah tanggal berlaku."
- Busy: "Menyimpan...", "Menerbitkan...", "Menghapus..." on the acting button only.
- A write whose answer is lost shows the uncertain outcome of DS-M07: the `Alert` "Status
  penyimpanan belum pasti" with "Periksa Data", and the primary "Kirim Ulang". "Kirim Ulang"
  sends the same key and body; the API returns the first result (`flow.md` → Idempotency). The
  API checks the key under a lock before every state guard. So a state refusal of a resend (the
  codes of `flow.md` → Idempotency) is a confirmed failure, never a success. Any other refusal
  of a resend keeps the outcome uncertain, with its key and its payload: a 422
  `VALIDATION_ERROR`, the generic 404 `NOT_FOUND`, a 429, or an access refusal that leaves the
  session unchanged. A refusal that ends the session drops the key and the payload (see below).
  This holds for the four standard writes and for the decision.
- "Buat Versi Baru" answered by a replay: the answer proves that the draft was created. The page
  opens the version route of its slug and loads the version. A draft opens in edit mode. A
  version that another session published shows without draft controls, with the `Alert` "Draft
  ini sudah diterbitkan di sesi lain." A draft that another session deleted shows the standard
  not-found state. A load that fails shows the `Alert` of the next item.
- A confirmed write whose refresh fails: the success toast, then the `Alert` "Standar sampling
  tersimpan. Data terbaru gagal dimuat." with "Muat Ulang" (DS-M07). The `Alert` shows on the
  page; the dialog of the write is closed.
- A lost answer whose dialog is closed: the page shows the same `Alert` with "Periksa Data" and
  "Kirim Ulang" above its content, in every load state of the page. "Periksa Data" reads again
  and keeps the uncertain state. The answer of the API to "Kirim Ulang" ends it. An uncertain
  "Simpan" keeps edit mode, also when a load returns the version as published.
- A "Kirim Ulang" refused for access, with the session unchanged (a 403 of a permission check):
  the `Alert` stays and shows "Periksa Akses" in place of "Kirim Ulang". The status stays
  uncertain. "Periksa Akses" reads the data again and sends no write.
- A refusal that ends the session drops the key and the payload: a 401 that the session refresh
  cannot repair, or a 403 of an inactive account. Each other change of the session (account,
  act-as, or grants) does the same. While the page stays open, the `Alert` stays without "Kirim
  Ulang" (FS12). Some changes leave the page. For example, the end of an act-as session opens
  the user page, and an inactive account opens the login page.
- No permission: the route shows "Akses Ditolak" (`RouteError`). The manage controls are hidden,
  not disabled.
- Phone: the matrix scrolls inside its container with the range column fixed. The page itself
  never scrolls sideways (DS-L05).
- Incoming detail: the plan cell has no loading state of its own; it loads with the detail.
- "Keputusan Kualitas", lots or plans changed: warning `Alert` in the dialog, "Lot atau rencana
  sampling berubah sejak dialog dibuka. Periksa data terbaru sebelum menyimpan." with the action
  "Tampilkan Rencana Terbaru". It shows in the four cases of the Screen design decisions row
  "Keputusan Kualitas, confirmed plan". Until the operator uses the action, the rows keep the
  confirmed lots and plans, and "Simpan" sends nothing. After it, the dialog shows the lots and
  plans of the loaded detail, each changed line shows "Rencana berubah", and the typed quantities
  of the lots that stay are kept. The next submit is a new request with a new key.
- "Keputusan Kualitas", detail reload that fails after a 409 `SAMPLING_PLAN_CHANGED`: the `Alert`
  keeps its text and its action reads "Muat Ulang". The submit stays blocked.
- "Keputusan Kualitas", lost answer: the dialog stays open and read-only with the DS-M07 `Alert`
  and "Kirim Ulang". A close asks "Tutup tanpa memastikan status?". A new open of the dialog for
  this Incoming shows the same uncertain attempt, not an empty form, until the outcome is known.
  "Periksa Data" reloads the detail. A confirmed decision whose refresh fails shows the toast and
  the `Alert` "Keputusan tersimpan. Data terbaru gagal dimuat." with "Muat Ulang". That `Alert`
  shows on the page; the dialog is closed.
- Incoming detail, reload that ends access with the session unchanged (403 or 404): the page
  hides the detail, the "Keputusan Kualitas" dialog, and every typed value. With an uncertain
  decision it shows only the notice "Status penyimpanan belum pasti" with "Periksa Akses" (FS01,
  FS12). A 401 that ends the active session is a change of the session; the next item has that
  case.
- Incoming detail, temporary failed reload during an uncertain decision, a plan change, or a
  saved refresh: the page keeps the last loaded detail, with the load error and "Coba lagi". A
  change of the session (account, act-as, or grants) ends that state. While the page stays
  open, it shows its loading state until the read of the new session answers, never the old
  detail. Some changes leave the page. For example, the end of an act-as session opens the
  user page, and an inactive account opens the login page.
