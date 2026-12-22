# QC Incoming — count and decision entry, attachment preview — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/qc/` (`incoming/`,
`attachment/`). Routes: `apps/web/src/app/(application)/qc/` (`incoming/`, `issue/`, `handover/`).
QA report (black box per AC): `docs/qa/<YYYY-MM-DD>-qc-count-decision-ux.md`.

This change touches dialogs of existing screens. It adds no route and no list screen.

## Screen flow

```mermaid
flowchart LR
  detail["/qc/incoming/$slug (object page)"] -->|"Hitung Kuantitas (only when an uncounted lot exists)"| count{{"Hitung Kuantitas dialog"}}
  count -->|"Simpan Hitung"| detail
  detail -->|"Koreksi (row of a count)"| correct{{"Koreksi Hitung dialog (change 2)"}}
  correct -->|"Simpan Koreksi → old count reversed, new count recorded"| detail
  detail -->|"Keputusan Kualitas"| decide{{"Keputusan Kualitas dialog"}}
  decide -->|"Simpan Keputusan"| detail
  owner["Lampiran table (Incoming, Issue, Handover detail)"] -->|"Lihat"| preview{{"Pratinjau Lampiran dialog"}}
  preview -->|"Tutup"| owner
  owner -->|"Unduh"| file(["Browser saves the file"])
  preview -->|"Unduh"| file
```

Entry: QC staff open an Incoming detail from `/qc/incoming`. A reader of an Issue or a Handover
opens the Lampiran table from that detail.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/qc/incoming/$slug` | Incoming object page | `qc:incoming:read` | Hitung Kuantitas (`qc:incoming:count` + PO category receive), Keputusan Kualitas (`qc:incoming:decide` + PO category read), Koreksi of a count (`qc:incoming:count` + PO category receive, BR15), Koreksi of a receipt (`qc:incoming:correct` + PO category reverse) or a decision (`qc:incoming:correct`), Lihat and Unduh (`qc:incoming:read` + PO category read) | implemented; changed by this plan |
| `/qc/issue/$slug` | Issue detail, Lampiran table | `qc:issue:read` | Lihat and Unduh (`qc:issue:read` + PO category read of every PO behind the issue) | implemented; changed by this plan |
| `/qc/handover/$slug` | Handover detail, Lampiran table | `qc:handover:read` | Lihat and Unduh (`qc:handover:read` + PO category read of every PO behind the handover) | implemented; changed by this plan |

Changed by qc/category-scope (2026-12-22): the QC check reads `qc:category:<category>:read`.

## Elements

### Detail `/qc/incoming/$slug` — action bar

Floorplan: object page (unchanged).

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Hitung Kuantitas | shows when the Incoming is received and a countable lot exists (`counted_at = null` and no RECEIVE correction) | → Hitung Kuantitas dialog | `qc:incoming:count` + PO category receive | AC12, AC13 |
| Koreksi (count row in Riwayat lot) | `counts[]` of the lot | → **Koreksi Hitung dialog** (change 2) → `POST /api/app/qc/incoming/:slug/corrections` with one replacement | `qc:incoming:count` + PO category receive (BR15) | AC15, AC24–AC29 |

### Hitung Kuantitas dialog

Floorplan: dialog on the object page (existing). It lists only the countable lots: `counted_at = null`
and no RECEIVE correction of the lot (a lot whose receipt was corrected is closed; the API refuses it,
`incoming.service.ts:912`). Found by the O7 branch review.

```wireframe
Hitung Kuantitas @primary
Pilih hasil hitung fisik per lot. Lot tanpa pilihan tidak disimpan. @muted
Bahan A · LOT-0012 @card
SJ 100 kg · Diterima 98 kg @muted
[ Sesuai SJ ][ Ada Selisih ] @primary
Kurang
Lebih
Alasan selisih
Jumlah akhir 98 kg @primary
Bahan B · LOT-0013 (2 lot pada item) @card
Diterima 30 kg @muted
[ Sesuai Diterima ][ Ada Selisih ]
Batal | Simpan Hitung @success
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Lot block legend | `items[].rm.name`, `lots[].lot_code` | – | – | AC1 |
| Reference line | single-lot item: `items[].sj_qty` ("SJ"); every lot: `lots[].received_qty` ("Diterima"); `rm.uom` | – | – | AC1 |
| Result toggle group (ToggleGroup, `type="single"`, deselectable) | "Sesuai SJ" when the item has one lot, else "Sesuai Diterima"; "Ada Selisih" | choose; no value = lot not sent | – | AC1, AC3, AC4 |
| Kurang, Lebih (`InputForm`, number, min 0, step 0.01) | shown only for "Ada Selisih" | – | – | AC5–AC9 |
| Alasan selisih (`InputForm`, max 500) | shown only for "Ada Selisih" | – | – | AC5, AC10 |
| Jumlah akhir | reference − Kurang + Lebih, `QCQty` with `rm.uom`; shown for every chosen lot | – | – | AC5, AC6 |
| Alasan kelebihan terhadap sisa PO (`InputForm`, max 500) | shown for every choice when Jumlah akhir > `lots[].accepted_qty` ("Sesuai SJ" included, for example SJ 100 and accepted 98); sent as `over_receipt_reason` when shown and filled. The API requires it only when the count goes above the PO remainder (existing guard, `incoming.service.ts:1006-1008`) | – | – | – |
| Simpan Hitung (`Button variant="success"`) | – | `POST /api/app/qc/incoming/:slug/counts` with `count_items`, `expected_version`, `expected_po_version`, `idempotency_key` | `qc:incoming:count` + PO category receive | AC2–AC6, AC14 |

Request mapping per chosen lot:

| Choice | `matches_sj` | `actual_qty` | `reason` | `over_receipt_reason` |
|---|---|---|---|---|
| Sesuai SJ (item with one lot) | `true` | – | – | when shown and filled |
| Sesuai Diterima (item with several lots) | `false` | `received_qty` | – | – (Jumlah akhir equals accepted for an uncounted lot) |
| Ada Selisih | `false` | reference − Kurang + Lebih | required | when shown and filled |

Form checks before the request (the API checks BR5 and BR7 again):

| Check | Message (field) |
|---|---|
| No lot has a choice | "Pilih Sesuai atau Ada Selisih pada minimal satu lot" (form) |
| Ada Selisih with Kurang and Lebih both above 0 | "Isi Kurang atau Lebih, tidak keduanya" (Kurang) |
| Ada Selisih with neither above 0 | "Isi Kurang atau Lebih" (Kurang) |
| Kurang or Lebih below 0 (`QCForm` sets `noValidate`, so `min` does not block) | "Jumlah tidak boleh negatif" (that field) |
| Kurang above the reference | "Kurang maksimal <reference>" (Kurang) |
| Ada Selisih without a reason | "Alasan selisih wajib diisi" (Alasan selisih) |

### Koreksi Hitung dialog (change 2, BR12–BR14)

Floorplan: dialog on the object page. Opens from `Koreksi` on a count row of Riwayat lot. RECEIVE and
DECISION corrections keep the existing reason dialog.

```wireframe
Koreksi Hitung @primary
Balik hitung terakhir lot ini dan catat hasil hitung baru. @muted
Bahan B · LOT-0013 @card
Diterima 30 PCS · Hitung sebelumnya 27 PCS @muted
[ Sesuai Diterima ][ Ada Selisih ]
Kurang
Lebih
Jumlah akhir 28 PCS @primary
Alasan kelebihan terhadap sisa PO
Alasan koreksi
Batal | Simpan Koreksi @success
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Header line | `items[].rm.name`, `lots[].lot_code`; reference (SJ for a one-lot item, else Diterima); the active count `actual_qty` as "Hitung sebelumnya" | – | – | AC24 |
| Result toggle group, Kurang, Lebih, Jumlah akhir | as the Hitung Kuantitas dialog (BR2–BR4); no choice selected on open | – | – | AC24, AC25 |
| Alasan kelebihan terhadap sisa PO | as the Hitung Kuantitas dialog; a 422 detail lands here (BR14) | – | – | AC30 |
| Alasan koreksi (`InputForm`, required, max 500) | – | sent as `reason`, and as the replacement `reason` when the result differs from the reference | – | AC29 |
| Simpan Koreksi (`Button variant="success"`) | – | `POST /api/app/qc/incoming/:slug/corrections` with `correction_kind: COUNT`, `source_event_slug`, `reason`, `expected_version`, `expected_po_version`, `idempotency_key`, `count_items` (one row) | `qc:incoming:count` + PO category receive (BR15) | AC24–AC30 |

Form checks before the request: the five checks of the Hitung Kuantitas dialog for the one lot (a choice is
required here), and "Alasan koreksi wajib diisi". The dialog keeps one idempotency key per open and reloads
the detail on a 409, like the other QC dialogs.

### Keputusan Kualitas dialog

Floorplan: dialog on the object page (existing). It lists counted lots with HOLD above 0 (unchanged).

```wireframe
Keputusan Kualitas @primary
Centang lot yang sudah diperiksa. GOOD mengikuti sisa HOLD dikurangi REJECT. @muted
Bahan A · LOT-0012 @card
HOLD 98 kg @muted
[x] Putuskan lot ini
GOOD 95
REJECT 3
Alasan reject
Catatan (opsional)
Sisa HOLD sesudah keputusan 0 kg @primary
Batal | Simpan Keputusan @success
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Putuskan lot ini (`CheckboxForm`, off by default) | – | on: GOOD = `lots[].hold_qty`; off: lot not sent | – | AC16, AC17 |
| GOOD (`InputForm`, number) | starts at `hold_qty`; follows max(HOLD − REJECT, 0) until the user types GOOD | – | – | AC17–AC19 |
| REJECT (`InputForm`, number) | – | – | – | AC17 |
| Alasan reject | shown when REJECT > 0 (existing) | – | – | – |
| Catatan (opsional) | existing | – | – | – |
| Sisa HOLD sesudah keputusan | HOLD − GOOD − REJECT; `text-destructive` below 0 (existing helper `holdAfterDecision`) | – | – | AC17–AC19 |
| Simpan Keputusan (`Button variant="success"`) | – | `POST /api/app/qc/incoming/:slug/decisions` (existing) | `qc:incoming:decide` + PO category read | AC16–AC19 |

Changed by qc/category-scope (2026-12-22): the QC check reads `qc:category:<category>:read`.

Number pairs (Kurang and Lebih, GOOD and REJECT) stack in one column in both dialogs (DS-O01).
Inputs of a lot that is off are hidden. A lot that is off is never sent, even with old values.

### Lampiran table (Incoming, Issue, Handover detail)

Floorplan: table section of the object page (existing `AttachmentList`).

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Lihat (icon button `Eye`, `aria-label="Lihat <title>"`, Tooltip "Lihat lampiran"), always a direct button | – | `GET /api/app/qc/attachment/:owner_type/:owner_slug/:attachment_slug/download?disposition=inline` → Pratinjau dialog | owner read key + PO category read of every PO behind the owner | AC20, AC23 |
| Unduh (icon button `Download`, `aria-label="Unduh <title>"`, Tooltip "Unduh lampiran") | – | same path with `?disposition=attachment` → the browser saves the file in the same tab | same | AC21, AC23 |
| Aksi lainnya (`DropdownMenu`, icon `MoreHorizontal`, `aria-label="Aksi lainnya <title>"`) | holds "Unduh", a separator, and "Hapus" (destructive, last) | Hapus → existing delete dialog | existing delete keys | – |

Changed by qc/category-scope (2026-12-22): the QC check reads `qc:category:<category>:read`.

Row actions follow DS-G04 (at most two buttons per row). When the table can delete
(`deletable`: `canDelete`, `incomingStatus === "AWAITING_RECEIPT"` for owner INCOMING, and the delete keys), each row shows **Lihat** and **Aksi lainnya** (Unduh, separator,
Hapus). Otherwise each row shows **Lihat** and **Unduh**. The last active Surat Jalan row keeps
Hapus as a disabled menu item with the text "Minimal satu file Surat Jalan harus ada".

### Pratinjau Lampiran dialog

Floorplan: dialog (new). Width: `sm:max-w-4xl`, height `max-h-[90vh]`; full screen below `sm`
(DS-L07).

```wireframe
Pratinjau Lampiran @primary
Surat Jalan · sj-0012.pdf @muted
[ PDF or image area ] @card
Buka di Tab Baru | Unduh @primary | Tutup
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Title and subtitle | `title`, `document_type` label (INCOMING), `original_name` | – | – | AC20 |
| Preview area | `mime_type` `application/pdf` → `<iframe>` with the signed URL and an accessible name; `image/*` → `<img>` with `alt` = title | the signed URL from `disposition=inline` | – | AC20 |
| Loading | `Skeleton` in the preview area while the URL loads | – | – | – |
| Error | `Alert` "Lampiran gagal dimuat. Coba lagi." with "Coba Lagi" | refetch the signed URL | – | – |
| Buka di Tab Baru (`Button variant="outline"`) | – | opens the inline signed URL in a new tab (`noopener`) | – | AC20 |
| Unduh (`Button`) | – | `?disposition=attachment` → the browser saves the file | – | AC21 |
| Tutup | – | closes the dialog | – | – |

The signed URL expires after `S3_PRESIGNED_TTL_SEC`. The dialog asks for a new URL each time it
opens and for each Unduh; it never caches one.

## Permission matrix

| Action (permission) | QC staff (count + decide + correct) | QC reader | Reader without PO category read |
|---|---|---|---|
| see Hitung Kuantitas (`qc:incoming:count` + PO category receive) | allow | deny | deny |
| save a count | allow | deny | deny |
| see Keputusan Kualitas and save (`qc:incoming:decide` + PO category read) | allow | deny | deny |
| Koreksi a count (`qc:incoming:count` + PO category receive; BR15) | allow | deny | deny |
| Koreksi a receipt (`qc:incoming:correct` + PO category reverse) or a decision (`qc:incoming:correct`) | allow | deny | deny |
| Lihat and Unduh an INCOMING attachment (`qc:incoming:read` + PO category read) | allow | allow | deny |
| Lihat and Unduh an ISSUE or HANDOVER attachment (`qc:issue:read` or `qc:handover:read` + PO category read of every PO behind it) | allow | allow | deny |

Changed by qc/category-scope (2026-12-22): the QC check reads `qc:category:<category>:read`.

## List loading mode

N/A: this change adds no list screen.

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Hitung Kuantitas | `count_items[]`: `lot_slug`, `expected_lot_version`, `matches_sj`, `actual_qty`, `reason`, `over_receipt_reason`; form-only: `result`, `short_qty`, `over_qty` | 400/422 details `count_items.<n>.<field>` → row field (`showQCApiError`, `qc-form.ts:62-85`); `actual_qty` → Kurang; 409 `QC_LOT_ALREADY_COUNTED` and 409 `STALE_VERSION` → form message, and `useQCMutation` reloads the detail on every 409 (`qc-mutation.ts:72-74`), so the counted lot leaves the dialog | implemented |
| Keputusan Kualitas | `decision_items[]`: `lot_slug`, `expected_lot_version`, `good_qty`, `reject_qty`, `reason`, `notes`; form-only: `include`, `good_touched` | existing mapping | implemented |

## States

- Hitung Kuantitas with no uncounted lot: the button is hidden, so the dialog never opens empty.
  A refetch after a 409 that leaves no uncounted lot shows "Semua lot sudah dihitung. Gunakan
  Koreksi pada riwayat lot untuk mengubah hasil hitung." and a disabled Simpan.
- Keputusan Kualitas with no lot on: Simpan shows "Centang minimal satu lot yang diputuskan".
- Pratinjau: loading (Skeleton), error (Alert + Coba Lagi), loaded. A file type outside PDF and
  images cannot exist (upload rule), so there is no unsupported state.

## Known deviations kept

- DS-F04: the count and decision forms hold several lot rows and stay dialogs on the object
  page. Moving them to their own pages is outside this change (README → Scope).
