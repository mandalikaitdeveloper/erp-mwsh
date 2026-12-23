# QC form templates — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/qc/incoming/`. Route: `/qc/incoming/$slug` (existing). No new route
and no new list. Status of every item in this file: implemented.

## Screen flow

```mermaid
flowchart LR
  detail["/qc/incoming/$slug (entry: QC staff, Kepala QC)"] -->|"Tindak Lanjut Hold"| follow{{"Follow-up dialog, part Berita Acara"}}
  follow -->|"Isi Berita Acara"| form{{"Dialog Isi Berita Acara"}}
  detail -->|"Dokumen: Isi BA number"| form
  form -->|"Simpan or Batal"| back["The place that opened it"]
  follow -->|"Unduh BA"| ba(["Print tab: Berita Acara"])
  detail -->|"Dokumen: Unduh BA number"| ba
  detail -->|"Dokumen: Unduh Pemeriksaan Barang Datang"| insp(["Print tab: Pemeriksaan Barang Datang"])
  follow -->|"Unggah BA"| upload{{"Dialog Unggah BA"}}
```

## Screen design decisions

| # | Decision | Rule | Reason |
|---|---|---|---|
| U1 | The four texts are edited in one dialog, "Isi Berita Acara". The Hold form gets no field | DS-F04 (4 fields, one group); A4 | the cause is often unknown at the Hold |
| U2 | The dialog opens from the Berita Acara part of the follow-up, and from the menu "Dokumen" per Hold | BR5, BR7 | the follow-up is gone after the Hold ended, and the menu stays |
| U3 | The page owns the dialog and its attempt, as it owns "Unggah BA" | DS-M07, FS12 | a lost answer outlives the dialog and both openers |
| U4 | A click outside does not close the dialog. "Batal", Esc, and the close button close it without a question | DS-O05 (a dialog form has no guard) | up to 8.000 typed characters |
| U5 | A field does not cut a long text. The save shows the message at the field | AC14, DS-O04 | a silent cut loses text of a QC document |
| U6 | The inspection form is one item of the menu "Dokumen". The page Penyerahan gets no new action; it shares the dialog "Unggah BA" and the BA print | DS-G04 | one place per lot document |

## Elements

### Follow-up dialogs "Tindak Lanjut Hold" (existing, delta)

Floorplan: decision dialog (as today). Both follow-ups share `LotBaSection`.

```wireframe
Tindak Lanjut Hold @primary
Berita Acara BA-QC-KUA-26-12-22-001 | Isi Berita Acara @muted | Unduh BA @muted
Akar Permasalahan: Segel box rusak @card
Tindakan Perbaikan: Belum diisi @card
Tindakan Pencegahan: Belum diisi @card
Kesimpulan: Belum diisi @card
BA bertanda tangan | Unggah BA @muted
Tutup @muted | Release @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Four texts, read-only | `hold_action` of the Hold. An empty text shows "Belum diisi". Line breaks stay | – | `qc:incoming:read` | AC2 |
| Isi Berita Acara | shown while the Hold and the receipt are not corrected, the Hold has no active signed BA file, and no save of the page has an unknown result | → dialog Isi Berita Acara | the keys of its "Simpan" | AC2, AC6 |
| Lock note | "Isi Berita Acara terkunci karena BA bertanda tangan sudah diunggah. Hapus semua file itu dulu untuk mengubahnya." The second sentence shows only while the files can be deleted (open Hold) in place of the button | – | the keys of "Simpan" | AC6 |
| Unduh BA | the BA with the texts | reads `GET /api/app/qc/incoming/:slug` in the click, on both pages, because QC signs this paper. A refused read (403, 404) hides the detail of the open page at once, until a new read succeeds | `qc:incoming:read` + PO category `read` | AC1–AC5 |

### Dialog Isi Berita Acara (new)

Floorplan: edit dialog.

```wireframe
Isi Berita Acara BA-QC-KUA-26-12-22-001 @primary
Botol 50 ml · LOT-001 · HOLD 1.000 Pcs @muted
Akar Permasalahan
Tindakan Perbaikan
Tindakan Pencegahan
Kesimpulan
Batal @muted | Simpan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Header | `ba_number`, item name, `lot_code`, held quantity (as "Unggah BA": `held_qty` of a quality Hold, `received_qty` of the lot for a quantity Hold) | – | `qc:incoming:read` | AC2 |
| Four multi-line fields, all optional | `root_cause`, `corrective_action`, `preventive_action`, `conclusion`, with a counter to 2.000 | – | – | AC1, AC14 |
| Hint at Kesimpulan | "Bila kosong, BA mencetak catatan pemeriksaan." | – | – | AC4 |
| Simpan (quality Hold) | – | `PATCH /api/app/qc/incoming/:slug/decisions/:decisionSlug/hold-action` | `qc:incoming:decide` + PO category `read` | AC1, AC8 |
| Simpan (quantity Hold) | – | `PATCH /api/app/qc/incoming/:slug/counts/:countSlug/hold-action` | `qc:incoming:count` + PO category `read` and `receive` | AC2 |

### Dialog Unggah BA (existing, delta; also on the page Penyerahan)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Lock warning | "Sesudah BA diunggah, isi Berita Acara (akar permasalahan, tindakan, kesimpulan) terkunci." above the files | – | as today | AC7 |
| Unggah | sends the `version` of the lot from the moment the dialog opened; only its own stored files raise it | `POST` upload (existing) | as today | AB7 |

After `STALE_VERSION` the dialog closes, its unsent files are dropped, and the page loads again. An Alert in the places of today's upload
notice (the page, and the Berita Acara part) names the BA number and stays until the next opening:

- Each refused lot has its own notice. A page can show more than one.
- No file of this choice stored: "Data lot berubah. Tidak ada file dari pilihan ini yang terunggah untuk BA <number>. Periksa file yang
  sudah tersimpan dan cocokkan BA terbaru dengan BA yang ditandatangani, lalu unggah file yang belum ada."
- Some files of this choice stored: "Data lot berubah. <n> dari <m> file pilihan ini terunggah untuk BA <number>. Periksa file yang
  tersimpan, lalu unggah sisanya dari halaman Incoming."

Another account can have stored a file in the meantime, so both messages count only this choice. The page Penyerahan offers no upload once a file is stored, as today.

While the page still shows the refused version of a lot, "Unggah BA" of that lot stays off. When its notice already ended, the Alert
"Data lot belum terbaru. Muat ulang sebelum mengunggah BA." with "Muat Ulang" shows.

The next opening takes the loaded version, and QC chooses the files again. A refresh behind an open dialog never changes the version. A
resend after a lost answer stays the same request. ERP cannot check the paper itself.

### Menu "Dokumen" of a lot (existing, delta)

```wireframe
LOT-001 | RELEASE | Dokumen @muted
Unduh Laporan Kuantitas
Unduh BA BA-QC-KUA-26-12-22-001
Isi BA-QC-KUA-26-12-22-001
Unduh Laporan Kualitas
Unduh Pemeriksaan Barang Datang
Cetak Label QC
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Isi `<ba_number>`, one per Hold, open or ended | shown under the conditions of "Isi Berita Acara"; hidden for a corrected Hold or receipt, and for a Hold with an active signed file | → dialog Isi Berita Acara | the keys of its "Simpan" | AC8–AC10 |
| Unduh Pemeriksaan Barang Datang | shown when the lot has `inspection_form` | reads `GET /api/app/qc/incoming/:slug` in the click, with the rules of "Unduh BA". Without a form in that answer: "Form pemeriksaan lot ini tidak tersedia. Muat ulang halaman." | `qc:incoming:read` + PO category `read` | AC15–AC17 |
| Unduh BA of a lot whose receipt was corrected | the BA of each Hold with "DIBATALKAN"; no other item | print | as today | AC29 |

The menu shows when at least one item shows. A lot with only an active check now has the menu.

### Tab "Riwayat" (existing, delta)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| One row per change, the 20 newest of the lot, oldest first | `hold_action_changes`: `ba_number`, the line "Isi BA <number>", each changed text as "<label>: <old> → <new>" with "-" for an empty text, `changed_by`, `changed_at` | `GET /api/app/qc/incoming/:slug` | `qc:incoming:read` + PO category `read` | AC13 |

## Prints

Both prints stay neutral grayscale (DS-P01). They hold no company name, logo, form number, revision, or effective date.

### Berita Acara (FRM-QC-11, delta of [final-decision ui.md](../final-decision/ui.md) → Prints)

| Part | Content | AC |
|---|---|---|
| I to III | as today. The watermark "DIBATALKAN" shows for a corrected Hold and for a corrected receipt | AC29 |
| IV. Tindakan Koreksi dan Pencegahan (diisi bila diperlukan) | Akar Permasalahan, Tindakan Perbaikan, Tindakan Pencegahan, in this order. A long text wraps beside its label, the label stays at the top, and line breaks stay. An empty text is one ruled line. An empty Tindakan Perbaikan prints the full inspection that QC chose in the check | AC1, AC3 |
| V. Kesimpulan | `conclusion`; without it the note of the check; without both, two ruled lines | AC4, AC5 |
| Statement and signatures | as today. The line "Tanda tangan untuk Berita Acara Pemeriksaan Barang <number>" stays with the signature boxes, so a signature page without other content still names its document | – |

### Pemeriksaan Barang Datang (FRM-QC-02, new)

A4 portrait. Title "Pemeriksaan Barang Datang", number = `lot_code`, header status = Status of the table.

```wireframe
PEMERIKSAAN BARANG DATANG | LOT-001 | Status: RELEASE SEBAGIAN @primary
Tanggal Kedatangan | Tanggal Pemeriksaan | Nomor PO | Supplier @card
Surat Jalan | Batch supplier | Jumlah Barang | Box dibuka @card
Kode Barang | Nama Barang | Jumlah | Uji Khusus | Uji Fisik/Visual | Status @table
Catatan @card
Dibuat oleh | Disetujui oleh | Diverifikasi oleh @muted
```

| Part | Content | AC |
|---|---|---|
| Identity | Tanggal Kedatangan (`received_on`), Tanggal Pemeriksaan (`inspected_on`), and the lot source fields of the BA without the item. Jumlah Barang is `received_qty` with the unit and, when known, "(<box_count> box)". Box dibuka is `opened_box_count`, else "—" | AC15 |
| Table, one row | Kode Barang, Nama Barang, Jumlah, Uji Khusus, Uji Fisik/Visual, Status. One header row: the print has no grouped header | AC18–AC25 |
| Jumlah | "Sesuai", "Kurang 200 Pcs", or "Lebih 20 Pcs"; a count on Hold adds "HOLD" on its own line | AC18, AC19, AC23 |
| A test | "Lolos" or "Melebihi batas", then "Cacat 12, n 315, Ac 21 / Re 22". A special test starts with its name. Each test has its own lines. The numbers come from `inspection_form` (`flow.md`) | AC18, AC21, AC22, AC25 |
| Status | one value. "RELEASE SEBAGIAN" and "ISSUE" of a decided lot add "Good <n>" and "Issue <n>" on their own lines. Every other status shows no quantity | AC20, AC24 |
| Catatan | one line per entry, in this order: "BA: <number>", "Alasan release: <text>", "Catatan: <text>", from the lists of `inspection_form`. The four BA texts are not on this form. Without an entry, two ruled lines | AC21, AC23 |
| Signatures | Dibuat oleh, Disetujui oleh, Diverifikasi oleh. No role and no name. The line "Tanda tangan untuk Pemeriksaan Barang Datang <lot_code>" stays with the boxes | AC26 |

## Permission matrix

Each column is an example set of keys, not a role of the seed. The key decides. Without the PO category grant every row is denied.

| Action (permission) | Reader with PO category `receive` | QC staff | Kepala QC | QC reader |
|---|---|---|---|---|
| Read the texts and their history (`qc:incoming:read` + PO category `read`) | allow | allow | allow | allow |
| Change the texts of a quality Hold (`qc:incoming:decide` + PO category `read`) | deny | allow | allow | deny |
| Change the texts of a quantity Hold (`qc:incoming:count` + PO category `read` and `receive`) | deny | allow | allow | deny |
| Print the BA and the inspection form (`qc:incoming:read` + PO category `read`) | allow | allow | allow | allow |

## List loading mode

No list screen changes.

## Forms

| Form | Fields | Server errors mapped | Status |
|---|---|---|---|
| Isi Berita Acara | `root_cause`, `corrective_action`, `preventive_action`, `conclusion` | 422 → the field; 409 `STALE_VERSION`, 409 `QC_HOLD_ACTION_LOCKED`, and 400 `QC_STATE_INVALID` → the message above the actions and a reload | implemented |

## States

- Saving: only the dialog is busy (DS-M04). Success: the toast "Isi BA <number> tersimpan", and the dialog closes (DS-M01).
- Nothing changed: "Simpan" stays on (DS-O04). It sends nothing and shows "Belum ada perubahan".
- Stale version: the typed texts stay, and the page loads again. The message is "Data lot berubah. Periksa isi terbaru, lalu simpan
  lagi." Below each field whose stored text changed since the dialog opened, "Tersimpan: <text>" shows the stored text, or "Tersimpan: Belum diisi". The user decides
  and presses "Simpan" again. Nothing is sent again by itself (AB3).
- Stale version, but the read fails: "Data lot berubah. Data terbaru gagal dimuat." with "Muat Ulang". "Simpan" waits for that read.
- Locked or corrected in the meantime: the fields become read-only for copying, and only "Tutup" stays. The messages are "Isi Berita
  Acara terkunci karena BA bertanda tangan sudah diunggah.", "Hold ini sudah dikoreksi, jadi isi Berita Acara tidak bisa diubah.", and
  "Terima fisik lot ini sudah dikoreksi, jadi isi Berita Acara tidak bisa diubah."
- The page loses its access while a result is on its way: the page hides the detail. The toasts then name no BA number: "Isi Berita Acara
  tersimpan", "Isi Berita Acara tidak tersimpan.", or "BA tidak terunggah."
- "Unduh BA" of a Hold that the fresh detail does not have: "BA tidak ditemukan. Muat ulang halaman."
- Lost answer (DS-M07): the fields are read-only, "Kirim Ulang" sends the same key and texts, and the other saves of the page wait. A
  close asks "Tutup tanpa memastikan status?". The page then shows the notice with "Periksa Data" and "Lihat Isi Berita Acara".
- Saved, but the refresh failed: the toast, the dialog closes, and the page shows "Isi BA tersimpan. Data terbaru gagal dimuat." with
  "Muat Ulang".
