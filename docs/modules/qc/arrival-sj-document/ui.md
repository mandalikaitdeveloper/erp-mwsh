# QC Incoming — arrival with Surat Jalan document — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/qc/` (`incoming/`,
`attachment/`). Entry: `apps/web/src/features/purchase/po/components/po-detail.tsx`. QA report:
`docs/qa/<YYYY-MM-DD>-<topic>.md`.

This change adds no screen and no route. It changes one dialog and one section of one page.

## Screen flow

```mermaid
flowchart LR
  po["/purchase/po/$slug (Purchase entry)"] -->|"Catat Kedatangan"| create{{"Catat Kedatangan dialog"}}
  create -->|"Catat Kedatangan (simpan)"| detail["/qc/incoming/$slug"]
  create -->|"Batal"| po
  detail -->|"Tambah Lampiran"| upload{{"Tambah Lampiran dialog"}}
  upload -->|"Unggah"| detail
  detail -->|"Hapus (baris lampiran)"| remove{{"Hapus Lampiran dialog"}}
  remove -->|"Hapus"| detail
  list["/qc/incoming (QC entry)"] -->|"row"| detail
```

A user without `qc:incoming:read` stays on the PO detail after the save, as today.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/purchase/po/$slug` → `Catat Kedatangan` dialog | Record an arrival with its files | PO read key of the category | create (`qc:incoming:create` and the PO category receive key) | implemented (changed) |
| `/qc/incoming/$slug` → section `Lampiran` | Files of the arrival, with type | `qc:incoming:read` | add, delete (`qc:incoming:create`) | implemented (changed) |

## Elements

### `Catat Kedatangan` dialog

Floorplan: dialog form (`frontend-design`: create inside a dialog, one primary action). The
dialog keeps its present fields and order. Two file areas come after `Gudang QC`.

```wireframe
Catat Kedatangan @primary
Nomor SJ | Tanggal SJ
Gudang QC
Surat Jalan (wajib) — area unggah + daftar file
Packing List (opsional) — area unggah + daftar file
Jumlah per item pada SJ @table
Catatan
Batal @muted | Catat Kedatangan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| `Nomor SJ`, `Tanggal SJ`, `Gudang QC`, `Catatan` | unchanged | part of the create request | `qc:incoming:create` | AC1 |
| Area `Surat Jalan` | chosen files: `original_name`, size; a remove control per file | files of type `SURAT_JALAN` in the create request | `qc:incoming:create` | AC1, AC2, AC3 |
| Area `Packing List` | chosen files: `original_name`, size; a remove control per file | files of type `PACKING_LIST` in the create request | `qc:incoming:create` | AC5 |
| Item row | `rm.name`, `Sisa supplier` (`supplier_open_qty`), `Kedatangan aktif` (`active_incoming_qty`), `Dapat dicatat` | – | – | AC7 |
| `Qty SJ` per item | starts at `Dapat dicatat`; editable; can be empty | `sj_qty` in the create request | `qc:incoming:create` | AC7, AC8, AC9 |
| `Catat Kedatangan` (primary) | – | `POST /api/app/qc/incoming` (multipart) | `qc:incoming:create` | AC1–AC5, AC15 |
| `Batal` | – | close; the chosen files are dropped | – | – |

Rules of the dialog:
- The two areas together hold at most 5 files. The sixth file is refused in the area with the
  message of `Forms`.
- A file over 50 MB or of another type is refused when it is chosen, before the request. A
  file that brings the total over 100 MB is refused the same way.
- The `idempotency_key` follows FS10 through the present `useQCMutation`
  (`apps/web/src/features/qc/incoming/qc-mutation.ts`): one key per dialog open, the same key
  for a retry of the same payload, a new key when the payload changes, and a reset after
  success. The chosen files are part of the payload. `useQCMutation` tells files apart by name,
  size, type, and last change only (`qc-mutation.ts:28`), not by content. So the dialog gives
  each chosen file a random selection id when the user chooses it, and sends that id in the
  mutation variables beside the file. A file added, removed, or chosen again then always makes
  a new key, also when its name, size, and dates are equal. The id is not sent to the API.
- The item row labels become `Sisa supplier`, `Kedatangan aktif`, and `Dapat dicatat`. A help
  line states: `Sisa PO baru berkurang saat QC Terima Fisik.`
- A reload after a 409 keeps each typed `Qty SJ` on its item, as today. A new row starts at its
  `Dapat dicatat`.

### Section `Lampiran` on `/qc/incoming/$slug`

Floorplan: object page section (unchanged page).

```wireframe
Lampiran | Tambah Lampiran @primary
Tipe | Judul | File | Diunggah oleh | Tanggal | Aksi @table
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Attachment row | `document_type` (label), `title`, `original_name`, `uploaded_by`, `created_at` | download → `GET /api/app/qc/attachment/INCOMING/:owner_slug/:attachment_slug/download` | `qc:incoming:read` | AC5 |
| `Tambah Lampiran` | – | → `Tambah Lampiran` dialog | `qc:incoming:create` | AC13 |
| `Hapus` (row) | – | → `Hapus Lampiran` dialog → `DELETE /api/app/qc/attachment/INCOMING/:owner_slug/:attachment_slug` | `qc:incoming:create` | AC10, AC11, AC12 |

- `Hapus` is hidden when the arrival is received (status after `AWAITING_RECEIPT`) or cancelled.
- `Hapus` is disabled on the only active Surat Jalan row, with the tooltip
  `Minimal satu file Surat Jalan harus ada`.
- `Tambah Lampiran` stays visible after the receive. It is hidden on a cancelled arrival, as today.

### `Tambah Lampiran` dialog (owner `INCOMING`)

```wireframe
Tambah Lampiran @primary
Tipe dokumen
Judul
Area unggah
Batal @muted | Unggah @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| `Tipe dokumen` | `Surat Jalan`, `Packing List`, `Lainnya`; no default | `document_type` in the upload request | `qc:incoming:create` | AC6, AC13 |
| `Judul`, file area | unchanged | `POST /api/app/qc/attachment/INCOMING/:owner_slug` | `qc:incoming:create` | AC13 |

For owner `ISSUE` and `HANDOVER`, the dialog shows no `Tipe dokumen`; the server stores `OTHER`.

## Permission matrix

Every attachment action also needs the Purchase category read key of the PO behind the arrival
(`attachment.service.ts:72-76`). The create needs the category **receive** key instead
(`incoming.service.ts:651`, `po-permissions.ts:76-80`). An actor without the key of a row gets
403 on that row. The columns below assume the role holds the category key of the row.

| Action (permission) | Purchase staff | QC staff | QC staff with the create key |
|---|---|---|---|
| open `Catat Kedatangan` and save (`qc:incoming:create` + category receive key) | allow | deny | allow, only with the category receive key |
| read and download files (`qc:incoming:read`) | allow | allow | allow |
| add a file, before and after the receive (`qc:incoming:create`) | allow | deny | allow |
| delete a file before the receive (`qc:incoming:create`) | allow | deny | allow |
| delete a file after the receive, or on a cancelled arrival (any key) | deny | deny | deny |

## List loading mode (user decision, FD04)

No new list screen. The `Lampiran` table shows every active file (at most 30), without paging.

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| `Catat Kedatangan` | present fields, plus the files of the two areas | `QC_SJ_DOCUMENT_REQUIRED` → area `Surat Jalan`; file type or size → the area of that file; 409 version → reload, as today | implemented |
| `Tambah Lampiran` (`INCOMING`) | `document_type`, `title`, file | validation → field; other → form error | implemented |
| `Hapus Lampiran` | `reason` (unchanged) | `QC_SJ_DOCUMENT_REQUIRED`, `QC_ATTACHMENT_LOCKED` → form error | implemented |

UI wording:

| Situation | Text |
|---|---|
| No SJ file at save | `File Surat Jalan wajib diunggah` |
| More than 5 files | `Maksimal 5 file per simpan. Tambah file lain di halaman kedatangan.` |
| Wrong type | `Tipe file harus PDF, JPG, PNG, atau WebP` |
| Too large | `Ukuran file maksimal 50 MB` |
| Total too large | `Total ukuran file maksimal 100 MB per simpan. Tambah file lain di halaman kedatangan.` |
| Delete the last SJ file | `Minimal satu file Surat Jalan harus ada` |
| Delete after the receive | `Lampiran tidak dapat dihapus setelah kedatangan diterima` |

## States

- Saving: the primary button shows `Menyimpan...` and both areas are disabled. An upload of
  several files can take long; the dialog stays open until the response.
- Failed save: the dialog stays open with the chosen files and the typed values.
- Other states follow `docs/DESIGN.md`.
