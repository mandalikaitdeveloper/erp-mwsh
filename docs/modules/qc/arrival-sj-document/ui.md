# QC Incoming — arrival with Surat Jalan document — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/qc/` (`incoming/`,
`attachment/`) and `apps/web/src/features/purchase/tracking/`. Entry:
`apps/web/src/features/purchase/tracking/components/tracking-arrival-dialog.tsx` (rework 2026-11-22). QA report:
`docs/qa/<YYYY-MM-DD>-<topic>.md`.

This change adds no screen and no route. It changes one dialog (`Tandai Tiba`) and one section of
one page.

## Screen flow

```mermaid
flowchart LR
  po["/purchase/tracking/$poSlug (Purchase entry)"] -->|"Tandai Tiba (row)"| create{{"Tandai Tiba dialog"}}
  create -->|"Tandai Tiba (simpan)"| po
  create -->|"Batal"| po
  po -->|"link QCI pada baris"| detail["/qc/incoming/$slug"]
  detail -->|"Tambah Lampiran"| upload{{"Tambah Lampiran dialog"}}
  upload -->|"Unggah"| detail
  detail -->|"Hapus (baris lampiran)"| remove{{"Hapus Lampiran dialog"}}
  remove -->|"Hapus"| detail
  list["/qc/incoming (QC entry)"] -->|"row"| detail
```

After the save the user stays on the Tracking detail; the row shows the QC link (receipt flow
`ui.md`). The link needs `qc:incoming:read`.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/purchase/tracking/$poSlug` → `Tandai Tiba` dialog | Mark a shipment arrived with its files | `purchase:tracking:read` + PO category read | arrival (`purchase:tracking:write`, `qc:incoming:create`, and the PO category receive key) | implemented (changed) |
| `/qc/incoming/$slug` → section `Lampiran` | Files of the arrival, with type | `qc:incoming:read` | add, delete (`qc:incoming:create`) | implemented (changed) |

Changed by qc/category-scope (2026-12-22): the QC check reads `qc:category:<category>:read`.

## Elements

### `Tandai Tiba` dialog

Floorplan: dialog form (`frontend-design`: one primary action). The dialog is the one of the
receipt flow ([ui.md](../../purchase/receipt-flow/ui.md#tandai-tiba-dialog)). It keeps its fields,
their order, and its item summary. Two file areas come after `Tanggal SJ`.

```wireframe
Tandai Tiba — SJ-OASE-0001 @primary
Tanggal Tiba | Gudang QC
Nomor SJ | Tanggal SJ
Surat Jalan (wajib) — area unggah + daftar file
Packing List (opsional) — area unggah + daftar file
Catatan
Item: nama RM · qty pengiriman · Dapat tiba (hanya baca)
Batal @muted | Tandai Tiba @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| `Tanggal Tiba`, `Gudang QC`, `Nomor SJ`, `Tanggal SJ`, `Catatan` | unchanged | part `payload` of the arrival request | arrival keys | AC1 |
| Area `Surat Jalan` | chosen files: `original_name`, size; a remove control per file | parts `sj_files` of the arrival request | arrival keys | AC1, AC2, AC3 |
| Area `Packing List` | chosen files: `original_name`, size; a remove control per file | parts `packing_list_files` of the arrival request | arrival keys | AC5 |
| Item summary | `items[].quantity`, `items[].arrival_room_qty`; no input | – | – | AC7 |
| `Tandai Tiba` (primary) | – | `POST /api/app/purchase/tracking/:poSlug/shipments/:shipmentSlug/arrival` (multipart) | arrival keys | AC1–AC5, AC15, AC16 |
| `Batal` | – | close; the chosen files are dropped | – | – |

Arrival keys: `purchase:tracking:write`, `qc:incoming:create`, and the PO category receive key.

Rules of the dialog:
- The two areas together hold at most 5 files. The sixth file is refused in the area with the
  message of `Forms`.
- A file over 50 MB or of another type is refused when it is chosen, before the request. A
  file that brings the total over 100 MB is refused the same way.
- The primary action without a Surat Jalan file shows the message of `Forms` at the area and sends
  no request.
- The `idempotency_key` follows FS10 with the key handling the dialog has today. The chosen files
  are part of the payload for the key. The dialog gives each chosen file a random selection id
  (`selectQCFile`, `apps/web/src/features/qc/qc-file-selection.ts`) and counts those ids in the
  key. A file added, removed, or chosen again then always makes a new key, also when its name,
  size, and dates are equal. The id is not sent to the API.
- The two areas reuse the component of this branch
  (`apps/web/src/features/qc/incoming/components/arrival-files.tsx`).
- A 409 keeps the present `Alert` with `Muat ulang`; the chosen files stay.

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
(`attachment.service.ts:72-76`). The arrival needs `purchase:tracking:write`, `qc:incoming:create`, and the category **receive**
key (receipt flow D2). An actor without the key of a row gets
403 on that row. The columns below assume the role holds the category key of the row.

Changed by qc/category-scope (2026-12-22): the QC check reads `qc:category:<category>:read`.

| Action (permission) | Purchase staff | QC staff | QC staff with the create key |
|---|---|---|---|
| open `Tandai Tiba` and save (`purchase:tracking:write` + `qc:incoming:create` + category receive key) | allow | deny | deny (no `purchase:tracking:write`) |
| read and download files (`qc:incoming:read`) | allow | allow | allow |
| add a file, before and after the receive (`qc:incoming:create`) | allow | deny | allow |
| delete a file before the receive (`qc:incoming:create`) | allow | deny | allow |
| delete a file after the receive, or on a cancelled arrival (any key) | deny | deny | deny |

## List loading mode (user decision, FD04)

No new list screen. The `Lampiran` table shows every active file (at most 30), without paging.

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| `Tandai Tiba` | present fields, plus the files of the two areas | `QC_SJ_DOCUMENT_REQUIRED` → area `Surat Jalan`; file type or size → the area of that file; 422 → fields and 409 → `Alert`, as today | implemented |
| `Tambah Lampiran` (`INCOMING`) | `document_type`, `title`, file | validation → field; other → form error | implemented |
| `Hapus Lampiran` | `reason` (unchanged) | `QC_SJ_DOCUMENT_REQUIRED`, `QC_ATTACHMENT_LOCKED` → form error | implemented |

UI wording:

| Situation | Text |
|---|---|
| No SJ file at save | `File Surat Jalan wajib diunggah` |
| More than 5 files | `Maksimal 5 file per simpan. Tambah file lain di halaman dokumen QC.` |
| Wrong type | `Tipe file harus PDF, JPG, PNG, atau WebP` |
| Too large | `Ukuran file maksimal 50 MB` |
| Total too large | `Total ukuran file maksimal 100 MB per simpan. Tambah file lain di halaman dokumen QC.` |
| Delete the last SJ file | `Minimal satu file Surat Jalan harus ada` |
| Delete after the receive | `Lampiran tidak dapat dihapus setelah kedatangan diterima` |

## States

- Saving: the primary button shows `Menyimpan...` and both areas are disabled. An upload of
  several files can take long; the dialog stays open until the response.
- Failed save: the dialog stays open with the chosen files and the typed values.
- Other states follow `docs/DESIGN.md`.
