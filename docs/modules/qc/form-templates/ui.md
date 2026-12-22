# QC form templates — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/qc/incoming/`. Route: `/qc/incoming/$slug` (existing).
No new route and no new list. Status of every item in this file: planned ([plan](../../../plans/2026-12-22-qc-form-templates.md)).

## Screen flow

```mermaid
flowchart LR
  detail["/qc/incoming/$slug (entry: QC staff, Kepala QC)"] -->|"Cek Kuantitas or Cek Kualitas"| check{{"Check dialog"}}
  check -->|"Hold + Simpan"| detail
  detail -->|"Tindak Lanjut Hold"| follow{{"Follow-up dialog"}}
  follow -->|"Ubah"| panel["Side panel Tindakan Koreksi dan Pencegahan"]
  panel -->|"Simpan or Batal"| follow
  follow -->|"Unduh BA"| ba(["Print tab: Berita Acara"])
  detail -->|"Dokumen: Unduh Form Pemeriksaan"| form(["Print tab: Pemeriksaan Barang Datang"])
```

## Screen design decisions

| # | Decision | Rule | Source |
|---|---|---|---|
| U1 | The three texts show in the Berita Acara section of "Tindak Lanjut Hold". "Ubah" opens a side panel with its own "Simpan" | DS-F04 (at most 8 fields, one group) | user 2026-12-22 |
| U2 | In the check dialogs the three fields show only while the outcome is Hold, above "Catatan" (quality) or after the outcome (quantity) | BR7 | agent |
| U3 | "Catatan (opsional)" of Cek Kualitas becomes "Catatan". The field stays optional | BR21 | user 2026-12-22 |
| U4 | A lost answer of the side panel shows an uncertain outcome. Its fields stay read-only, and the save of the lot waits, as for "Unggah BA" | DS-M07 | `ba-upload-provider.tsx`, `incoming-decision-dialog.tsx` |
| U5 | The inspection form is one item in the existing "Dokumen" menu of the lot. The "Laporan" menu of Penyerahan does not change | DS-G04 | agent |
| U6 | The legend of the print has no word "Reject". It says "✓ = OK / Lolos (Release)" and "x = Tidak OK / Tidak Lolos" | final-decision BR30 (no "reject" in QC texts and prints) | user 2026-12-17 |
| U7 | The prints stay neutral grayscale and hold no company name, logo, form number, revision, or effective date | DS-P01; `AGENTS.md` → Project | user 2026-12-19 |

## Elements

### Check dialogs: Cek Kuantitas and Cek Kualitas (existing, delta)

Floorplan: decision dialog with line items (kept deviation of DS-F04, `docs/DESIGN.md` → Known Deviations).

```wireframe
Cek Kualitas @primary
Total Issue | Baris issue @table
Kelanjutan lot: Cek ulang | Hold | Release
Akar Permasalahan
Tindakan Perbaikan
Tindakan Pencegahan
Catatan
Batal @muted | Simpan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Akar Permasalahan, Tindakan Perbaikan, Tindakan Pencegahan (multi-line, outcome Hold only) | `hold_action` of the request; start empty, as Catatan does | quality: `POST /api/app/qc/incoming/:slug/decisions` | `qc:incoming:decide` | AC1, AC3, AC4, AC20 |
| The same three fields | as above | quantity: `POST /api/app/qc/incoming/:slug/counts`, and `POST /api/app/qc/incoming/:slug/corrections` (kind COUNT) | `qc:incoming:count` + PO category `read` and `receive`, for both | AC6, AC3, AC4, AC20 |
| Catatan (quality only) | `notes` | as today | `qc:incoming:decide` | AC21 |

A change from Hold to another outcome hides the three fields and does not send them. The typed texts stay in the form until it closes.

### Follow-up dialog: Tindak Lanjut Hold (existing, delta)

```wireframe
Tindak Lanjut Hold @primary
Berita Acara BA-QC-KUA-26-12-22-001 | Ubah @muted | Unduh BA @muted
Akar Permasalahan | Segel box rusak
Tindakan Perbaikan | Belum diisi
Tindakan Pencegahan | Belum diisi
BA bertanda tangan | Unggah BA @muted
Kelanjutan lot
Tutup @muted | Simpan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Three texts, read-only | `hold_action` of the Hold; an empty text shows "Belum diisi" | – | `qc:incoming:read` | AC7 |
| Ubah | shown while the Hold is open and has no active signed BA file | → side panel | the keys of the side panel | AC7, AC8, AC18 |
| Lock note | "Tindakan terkunci karena BA bertanda tangan sudah diunggah. Hapus file itu dulu untuk mengubahnya." in place of "Ubah" | – | the keys of the side panel | AC8 |
| Unduh BA | the BA with the three texts | print; data of the detail | `qc:incoming:read` + PO category `read` | AC1, AC2, AC5, AC6 |

### Side panel: Tindakan Koreksi dan Pencegahan (new)

Floorplan: edit side panel (`Sheet`, from the right).

```wireframe
Tindakan Koreksi dan Pencegahan @primary
BA-QC-KUA-26-12-22-001 | HOLD
Akar Permasalahan
Tindakan Perbaikan
Tindakan Pencegahan
Batal @muted | Simpan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Header | `ba_number`, `lot_code`, item name | – | `qc:incoming:read` | AC7 |
| Three fields | `root_cause`, `corrective_action`, `preventive_action` | – | – | AC4, AC20 |
| Simpan (quality Hold) | – | `PATCH /api/app/qc/incoming/:slug/decisions/:decisionSlug/hold-action` | `qc:incoming:decide` + PO category `read` | AC7, AC18 |
| Simpan (quantity Hold) | – | `PATCH /api/app/qc/incoming/:slug/counts/:countSlug/hold-action` | `qc:incoming:count` + PO category `read` and `receive` | AC7, AC18 |

### Incoming detail: "Dokumen" menu and "Riwayat" (existing, delta)

```wireframe
LOT-001 | RELEASE | Dokumen @muted
Unduh Laporan Kuantitas
Unduh BA BA-QC-KUA-26-12-22-001
Unduh Laporan Kualitas
Unduh Form Pemeriksaan
Cetak Label QC
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Unduh Form Pemeriksaan | shown when the final step is DONE and `quality_status` is RELEASE or REJECT (`flow.md` → Marks) | print; data of the detail | `qc:incoming:read` + PO category `read` | AC11–AC13, AC17, AC22 |
| Riwayat, one line per change, the 20 newest of the lot | `hold_action_changes`: BA number, field, old text, new text, `changed_by`, `changed_at` | – | `qc:incoming:read` + PO category `read` | AC19, AC27 |

## Prints

### Berita Acara (FRM-QC-11, delta of final-decision ui.md → Prints)

| Part | Content |
|---|---|
| I to III | as today, with the table per special test and the row of the destroyed units (special-test BR18) |
| IV. Tindakan Koreksi dan Pencegahan (diisi bila diperlukan) | Akar Permasalahan, Tindakan Perbaikan, Tindakan Pencegahan, in this order. Each has its label, a colon, and its text. A long text wraps beside the label, and its line breaks stay. An empty text prints one empty ruled line |
| V. Kesimpulan | quality: Catatan. Quantity: the computed box note. Without one, two empty ruled lines |
| Statement and signatures | as today: Quality Control, Kepala Unit QC, and one box without a role |

### Pemeriksaan Barang Datang (FRM-QC-02, new)

A4 portrait, one page for a lot with short texts. Title "Pemeriksaan Barang Datang", number = `lot_code`.
Header status: "RELEASE", or "ISSUE" for a lot with the status REJECT (final-decision BR30).

| Part | Content |
|---|---|
| Identity | Tanggal Kedatangan, Tanggal Pemeriksaan, No PO, Jumlah Barang ("52.000 Pcs (6 box)"), Sampling kuantiti ("4 box"), Sampling kualiti (special; visual, as "- ; 315"; two special tests as "13, 20 ; 315"), Supplier, Surat Jalan, Lot, Batch supplier with its mark "Tanpa batch supplier" and its spaces, as on the BA (final-decision BR60) |
| Table | Kode Barang, Nama Barang, and Status span two header rows. "Hasil Pemeriksaan" groups Jumlah, Uji Khusus, and Uji Fisik/Visual |
| Test cells | the mark, then Level, Qty, Ac, and Re. Each special test has its own lines with its name. A test that was not done prints "-" |
| Legend | U6 |
| Catatan | the Catatan of the check that released or rejected the lot, else "-" |
| Signatures | Dibuat oleh, Disetujui oleh, Diverifikasi oleh. No role and no name |

Tanggal Pemeriksaan is the day of the newest active check with its own sample, else of the decision of an older lot. Marks and the
empty cells: `flow.md` → Marks of the inspection form.

## Permission matrix

| Action (permission) | RM warehouse staff | QC staff | Kepala QC | QC reader |
|---|---|---|---|---|
| Read the three texts and their history (`qc:incoming:read` + PO category `read`) | allow | allow | allow | allow |
| Type them at a quality Hold, or change them (`qc:incoming:decide` + PO category `read`) | deny | allow | allow | deny |
| Type them at a quantity Hold, or change them (`qc:incoming:count` + PO category `read` and `receive`) | deny | allow | allow | deny |
| Print the BA and the inspection form (`qc:incoming:read` + PO category `read`) | allow | allow | allow | allow |

## List loading mode

No list screen changes.

## Forms

| Form | Fields | Server errors mapped | Status |
|---|---|---|---|
| Check dialogs | the three texts under `hold_action` | 422 → the field | planned |
| Side panel | `root_cause`, `corrective_action`, `preventive_action` | 422 → the field; 409 `STALE_VERSION` → message, reload, and the merge below; `QC_HOLD_ACTION_LOCKED` → message, reload, read-only | planned |

## States

- Saving: only the side panel is busy (DS-M04). Success: a toast, and the panel closes (DS-M01).
- Nothing changed: "Simpan" stays on (DS-O04). It sends nothing and shows "Belum ada perubahan".
- Unsaved texts: "Batal", Esc, a click outside, and a move to another page ask "Buang perubahan?" with "Buang" and "Batal" (DS-O05).
- Stale version: the panel loads the stored texts. A field that the user did not change takes the stored text. A field that both
  changed keeps the text of the user and shows "Teks tersimpan: ..." below it. The user presses "Simpan" again (AC25). The panel never
  sends again by itself.
- Lost answer (DS-M07, FS12): the fields are read-only, and "Kirim Ulang" sends the same key and the same texts. The attempt lives on
  the page, so it stays after the panel closes, and the other saves of the lot wait. A close first asks "Tutup tanpa memastikan
  status?". Then the page shows the notice "Status penyimpanan belum pasti" with "Periksa Data" and "Lihat Perubahan Tindakan", as
  `BaUploadNotice` does. The second action opens the same attempt again, also when "Ubah" is hidden by then. Only `STALE_VERSION`, `QC_STATE_INVALID`,
  `QC_HOLD_ACTION_LOCKED`, and `QC_HOLD_ACTION_UNCHANGED` end it as a refusal, because the server raises them after its replay check.
- Saved, but the refresh failed: the success toast, the panel closes, and the page shows "Tindakan BA tersimpan. Data terbaru gagal
  dimuat." with "Muat Ulang".
