# QC full inspection — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/qc/incoming/` and `apps/web/src/features/qc/issue/`.
Route: `apps/web/src/app/(application)/qc/`. QA report: `docs/qa/<YYYY-MM-DD>-qc-full-inspection.md`.

This change adds no route. It changes the two check dialogs, the work steps, Riwayat, the BA, both reports, and the Goods Issue detail.

## Screen flow

```mermaid
flowchart LR
  detail["/qc/incoming/$slug (entry: QC staff, Kepala QC)"] -->|"Cek Kualitas, Cek Kuantitas"| check{{"Check dialog"}}
  check -->|"Simpan with Sortir 100% or Hitung 100%"| wait["Step: Menunggu sortir, Menunggu hitung 100%"]
  wait -->|"Unduh BA"| ba["BA print"]
  wait -->|"Isi Hasil"| result{{"Result dialog"}}
  result -->|"Simpan"| detail
  result -->|"Putuskan tanpa hasil (Kepala QC)"| hold{{"Tindak Lanjut Hold"}}
  detail -->|"Tindak Lanjut Hold"| hold
  hold -->|"Pindahkan ke Sortir 100% (Kepala QC)"| wait
```

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/qc/incoming/$slug` | Incoming detail with the dialogs, the prints, and Riwayat | `qc:incoming:read` + PO category grant | see Permission matrix | planned |
| Goods Issue detail (existing) | Reverse a Goods Issue | as today | Balik Pengeluaran (`qc:issue:reverse`) | planned |
| Goods Issue form (existing) | Issue from HOLD; shows the refusal of A10 | as today | as today | planned |
| PO detail (existing) | Shows the reject follow-up | as today | as today | planned |

## Screen design decisions

| Decision | Choice | Rule |
|---|---|---|
| Floorplan | The present dialogs stay. The result uses the same frame, so QC learns no new screen | DS-F04 deviation of today |
| Choice | One more radio in "Kelanjutan lot", between "Cek ulang" and "Hold". It is absent when BR4 applies, not disabled | DS-O02 |
| Result dialog | "Isi Hasil" opens the result form at once. It has no "Kelanjutan lot" | BR8, A4 |
| Without a result | "Putuskan tanpa hasil" is an outline button that only a holder of the release key sees | DS-B01, BR10 |
| Primary action | One per dialog: "Simpan" | DS-B01 |
| Messages | Field errors under the field; a state conflict above "Simpan" | DS-M01, DS-M02 |

## Elements

### Cek Kualitas dialog (delta)

```wireframe
Cek Kualitas @primary | Cek ke-1 @muted
Hasil pemeriksaan: Diperiksa 80 − Total Issue 9 = Good 71 @card
Rekomendasi: HOLD @card
( ) Cek ulang (nonaktif) | (x) Sortir 100% | ( ) Hold | ( ) Release
Sisa lot disortir semua. Lot ditahan dan Berita Acara dibuat. @muted
Simpan @success | Batal @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Sortir 100% | hint "Sisa lot disortir semua. Lot ditahan dan Berita Acara dibuat." Absent when BR4 applies | sends `result: HOLD` and `full_inspection: true` → `POST /api/app/qc/incoming/:slug/decisions` | `qc:incoming:decide` + PO category `read` | AC1, AC3, AC5 |
| Alasan menahan lot | `deviation_reason`; required when the recommendation is "Terima", or when a destructive test is at its Re | same | same | AC4, AC17 |
| Warning | "Uji khusus merusak sampel: sortir tidak bisa memeriksa karakteristik ini." when a destructive test is at its Re and "Sortir 100%" is chosen | – | same | AC17 |
| Cek ulang | off at or above Re of any test, with "Issue sudah mencapai batas tolak. Sampel baru tidak boleh menggantikannya." | same | same | AC18 |
| Alasan cek ulang | `deviation_reason`; always required for "Cek ulang" | same | same | AC18, AC19 |
| Hint of Cek ulang | "Pisahkan barang issue. Issue cek ini tetap dihitung." | – | same | AC36 |
| Earlier issues | "<n> issue dari cek sebelumnya tetap dihitung", above the form of the next check. The form has no issue line. On a HOLD the footer names them in the first part: "Issue 20 Pcs (14 sebelum sortir + 6 sortir)" | `GET /api/app/qc/incoming/:slug` | `qc:incoming:read` | AC37, AC38 |

### Cek Kuantitas dialog (delta)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Hitung 100% | hint "Semua box dibuka dan dihitung. Lot ditahan dan Berita Acara dibuat." Absent when every box was opened, or for a `KG` lot above 500 boxes | sends `outcome: HOLD` and `full_inspection: true` → `POST /api/app/qc/incoming/:slug/counts` | `qc:incoming:count` + PO category `read` and `receive` | AC2, AC5 |

### Work step of a lot

```wireframe
Cek Kuantitas: Selesai @card | Cek Kualitas: Menunggu sortir @card | Keputusan Akhir: Menunggu kedua cek @card
Isi Hasil @primary | Unduh BA @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Badge | "Menunggu sortir" or "Menunggu hitung 100%" in place of "Hold", from `full_inspection` of the open HOLD | – | `qc:incoming:read` | AC6 |
| Isi Hasil | replaces "Tindak Lanjut Hold" while a result waits | opens the result dialog | key of the check | AC6 |
| Unduh BA | as today | – | as today | AC6 |
| Keputusan Akhir | "Menunggu keputusan rilis" after the result, when both checks are done, as today | as today | `qc:incoming:release` | AC14 |

### Hasil Sortir 100% dialog

```wireframe
Hasil Sortir 100% @primary | Ditahan 1.000 Pcs @muted
Sampel: 9 issue dari 80 unit. Sisa yang disortir: 991 Pcs @card
Jumlah diperiksa: 991 | Total Issue: 91 | Good: 900 @card
Jumlah | Keterangan | Tambah Foto | Tambah Keterangan
Simpan @success | Putuskan tanpa hasil @muted | Batal @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Sampel | `sample_defect_qty`, `sample_size`, and the rest to sort | – | `qc:incoming:read` | AC7 |
| Jumlah diperiksa | `checked_qty`; empty at the start, so QC types it. Another number shows "Jumlah diperiksa harus <sisa>" | sends `result: RELEASED` with `checked_qty` → `POST /api/app/qc/incoming/:slug/decisions` | `qc:incoming:decide` + PO category `read` | AC7, AC8 |
| Nothing left | "Tidak ada sisa untuk disortir. Kepala QC memutuskan tanpa hasil." in place of the form when the rest is 0 | – | same | AC30 |
| Total Issue and baris issue | as the check; photos are optional; 0 is valid | same | same | AC7, AC9, AC22 |
| Count notice | "Selesaikan Cek Kuantitas dulu, lalu isi hasil sortir." The form does not show before the count is finished | – | same | AC7 |
| Putuskan tanpa hasil | the present Release with a reason and "Tolak seluruh lot"; no "Cek lagi" | as today | `qc:incoming:decide` + `qc:incoming:release` | AC13 |

### Hasil Hitung 100% dialog

The count form of today with "Jumlah box dibuka" at all boxes and the text "Semua box dibuka: 40 box".

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Boxes, findings, weights | as the count; a `KG` lot has one weight per box | sends `outcome: RELEASED` with `full_count: true` → `POST /api/app/qc/incoming/:slug/counts` | `qc:incoming:count` + PO category `read` and `receive` | AC10, AC11, AC12 |
| Putuskan tanpa hasil | the present Release with a reason; no "Cek lagi" | as today | `qc:incoming:count` + `qc:incoming:release` + PO category `read` and `receive` | AC13, AC25 |
| Koreksi Hitung of a full count | the same form with all boxes | `full_count: true` → `POST /api/app/qc/incoming/:slug/corrections` | `qc:incoming:count` + PO category `read` and `receive` | AC11, AC26 |

### Tindak Lanjut Hold (delta)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Pindahkan ke Sortir 100%, Pindahkan ke Hitung 100% | a card with "Berita Acara lama tetap berlaku." Absent when BR4 applies. The card needs only its own keys, so it also shows to a user who cannot post a count. When a destructive test is at its Re, it shows the warning of Cek Kualitas and a required reason | `POST /api/app/qc/incoming/:slug/full-inspections` | `qc:incoming:release` + PO category `read` | AC16, AC29 |
| Cek lagi (quality) | the text "Pakai bila supplier sudah mengganti atau memperbaiki barang." with the required field "Alasan cek lagi" (`recheck_reason`) | sent with the new check → `POST /api/app/qc/incoming/:slug/decisions` | `qc:incoming:decide` + PO category `read` | AC20 |

### Riwayat, BA, and reports

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| HOLD line | "Sortir 100%" or "Hitung 100%". For a move also its account, time, and reason | `GET /api/app/qc/incoming/:slug` | `qc:incoming:read` + PO category | AC16 |
| Result line | "Hasil sortir: <checked_qty> diperiksa" or "Hasil hitung 100%" | same | same | AC7, AC10 |
| New check after a HOLD | "Alasan cek lagi: <recheck_reason>". A "Cek ulang" result also shows "Alasan cek ulang: <deviation_reason>" | same | same | AC20, AC31 |
| "Cek ulang" line | "<n> issue tetap dihitung" when the check counts (BR19) | same | same | AC36, AC41 |
| Older check without a reason | no reason line | same | same | AC21 |
| Koreksi Hitung of a HOLD that waits for its full count | absent without the release key (BR18). The other counts keep the button of today | `POST /api/app/qc/incoming/:slug/corrections` | `qc:incoming:count` + `qc:incoming:release` + PO category `read` and `receive` | AC35 |
| BA, section IV | "Tindakan Perbaikan" holds the action only when QC chose it in the check. After a move the line stays empty. A typed text of form-templates prints in place of the action | – | as today | AC15, AC16 |
| Laporan Kualitas | the issue of each "Cek ulang" that counts, of the sample, and of the sort, and the checked quantity. It prints after the release or on an open Hold, as today | – | as today | AC15 |
| Laporan Kuantitas | "Hitung 100%: semua box dibuka" | – | as today | AC10 |

### PO detail (delta)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Lines of the reject follow-up | also the issues of a "Cek ulang" that counts, with reason and photo | the PO detail and the photo link of today | as today | AC42 |

### Goods Issue form (delta)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Lines with Kondisi HOLD | a refusal of A10 shows its text above "Simpan" | the existing create endpoint | as today | AC46 |

### Goods Issue detail (delta)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Balik Pengeluaran | off with "Lot sudah disortir. Koreksi hasil sortir dulu." when `reversal_blocked` is `LOT_SORTED`. `LOT_DECIDED` keeps its text and goes first | the existing reversal endpoint | `qc:issue:reverse` | AC23 |
| Balik Pengembalian | a refusal of A10 shows its text in the dialog | the existing reversal endpoint of a return | as today | AC46 |
| Pengembalian of a loan | a refusal shows the same text in the dialog | the existing return endpoint | as today | AB8 |

## Permission matrix

Every action also needs the PO category `read` key. "Receive" is the PO category `receive` key. The release key requires both check keys, but not
"receive". A user with several roles has the sum of the rows.

| Action (permission) | QC staff, quality | QC staff, quantity with receive | Kepala QC without receive | Kepala QC with receive | Corrector |
|---|---|---|---|---|---|
| Choose "Sortir 100%" and save its result (`qc:incoming:decide`) | allow | deny | allow | allow | deny |
| Choose "Hitung 100%" and save its result (`qc:incoming:count` + receive) | deny | allow | deny | allow | deny |
| Correct a count or a full count (`qc:incoming:count` + receive) | deny | allow | deny | allow | deny |
| Correct the held count while its full count waits (`qc:incoming:count` + receive + `qc:incoming:release`) | deny | deny | deny | allow | deny |
| Move a HOLD of either check (`qc:incoming:release`) | deny | deny | allow | allow | deny |
| Decide a quality HOLD without a result (`qc:incoming:release`) | deny | deny | allow | allow | deny |
| Release a count HOLD without a result (`qc:incoming:release` + receive) | deny | deny | deny | allow | deny |
| Correct a quality check or a sort result (`qc:incoming:correct`) | deny | deny | deny | deny | allow |

## List loading mode

No new list.

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Cek Kualitas | adds `full_inspection`, `recheck_reason` | 422 → fields; 400 and 409 → above "Simpan" | planned |
| Hasil Sortir 100% | `checked_qty`, `total_reject_qty`, `defects`, `notes` | 422 → fields; 400 and 409 → above "Simpan" | planned |
| Cek Kuantitas, Hasil Hitung 100% | adds `full_inspection`, `full_count` | 422 → fields; 400 and 409 → above "Simpan" | planned |
| Move | `check`, `reason` | 422 of `reason` → the reason; `QC_FULL_INSPECTION_NOT_OFFERED`, 400, and 409 → dialog | planned |

## States

- A lost refusal: a resend that gets a code of api.md → Lost answers shows it and unlocks the form. Every other answer stays uncertain.
- Loading and a lost answer work as in the check dialogs of today (DS-M07).
- Draft (BR20): Cek Kuantitas, Cek Kualitas, and Keputusan Akhir show their loading state until the draft of the lot is read. They write no draft
  before that. A read that fails opens an empty form with a message "Isian terakhir gagal dimuat. Form dibuka kosong.". "Buang" keeps its meaning of today: it drops entries that no storage keeps.
- **Keputusan Akhir, a refused lot that left the list:** the sent lot stays until its answer. When another user decided it first, the next lot (or the
  closing dialog) shows "Lot <kode> tidak menunggu keputusan akhir lagi. Isian lot itu belum tersimpan. Periksa statusnya di halaman Incoming." The
  next lot opens on its own draft (BR20, FS12).
- The entries of a quality form name their base: the slug of the newest quality check of the lot, corrected ones included, the slug of the newest
  one that is not corrected (each an explicit null when there is none), and the action: check, "Cek lagi", or sort result. The draft stores the base. The form compares it at each restore, and each time it takes a new
  version of the lot, "Tampilkan Rencana Terbaru" included. When it differs, the form starts empty with "Isian dari cek sebelumnya tidak dipakai.",
  and the old draft is removed at the first new entry. A save with an uncertain result keeps its own payload and is not compared.
- A quality draft from before this change has no base. It is restored only on a lot without any quality check, corrected ones included.
- A draft of the earlier form without the new fields still opens. The new fields get their empty values.
- A tab from before the release cannot read the new `reversal_blocked` value and has no "Alasan cek lagi" field. It shows the error of today, and only a full page reload helps.
  The old code cannot show a new message, so the release notice of the maintenance window tells users to reload. Drafts stay after it.
- `STALE_VERSION`: the entries stay, and the Incoming loads again.
