# QC special test (Uji Khusus) — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/qc/incoming/`, `apps/web/src/features/qc/sampling-standard/`.
Routes: `apps/web/src/app/(application)/qc/`. QA report (black box per AC): `docs/qa/<YYYY-MM-DD>-qc-special-test.md`.

This change adds no route. It changes four places: the "Cek Kualitas" dialog, the "Keputusan Akhir" dialog, the BA print and Laporan
Kualitas, and the version page of "Standar Sampling".

## Screen flow

```mermaid
flowchart LR
  detail["/qc/incoming/$slug (entry: QC staff, Kepala QC)"] -->|"Cek Kualitas"| check{{"Cek Kualitas dialog"}}
  check -->|"centang Ada uji khusus, Tambah Uji Khusus"| check
  check -->|"Simpan (Hold)"| detail
  detail -->|"Cetak BA"| ba["BA print"]
  detail -->|"Keputusan Akhir"| final{{"Keputusan Akhir dialog"}}
  final -->|"Simpan"| detail
  detail -->|"Riwayat"| history["Riwayat (Incoming detail)"]
  std["/qc/sampling-standard/$slug (entry: Kepala QC)"] -->|"Jadikan Default Uji Khusus"| std
```

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/qc/incoming/$slug` | Incoming detail with the dialogs, the prints, and Riwayat | `qc:incoming:read` + PO category grant | Cek Kualitas (`qc:incoming:decide`), Keputusan Akhir (`qc:incoming:release`) | planned |
| `/qc/sampling-standard/$slug` | Version page | `qc:sampling-standard:read` | Jadikan Default Uji Khusus (`qc:sampling-standard:publish`) | planned |

## Screen design decisions (frontend-design, 2026-12-21)

| Decision | Choice | Rule |
|---|---|---|
| Task | QC records the visual test and one to three special tests of one lot, then picks the outcome. Several times a day | – |
| Floorplan | Cek Kualitas stays a dialog with stacked sections (user 2026-12-21; lot-inspection DEC21). The special tests are sub-objects, so this extends the known deviation of DS-F04 (below) | DS-F04 deviation |
| Region order | Uji Visual (Rumus pengecekan, Hasil pemeriksaan, baris issue) → the tick "Ada uji khusus" → one card per special test → "Tambah Uji Khusus" → Rekomendasi → Kelanjutan lot → footer | DS-F02 |
| Special test card | Title "Uji Khusus <n>" with a remove action (ghost, icon with `aria-label` "Hapus uji khusus <n>"). Fields: Nama uji, Standar (with "Ubah Standar"), the tick "Uji merusak sampel", Rumus pengecekan, Hasil pemeriksaan (Diperiksa n unit − Total Issue), baris issue with photos | DS-O01 |
| Actions | One primary per dialog: "Simpan". "Tambah Uji Khusus" is outline. Remove of a card asks no confirmation when the card is empty; with entries it uses `ConfirmDialog` "Hapus uji khusus ini? Isiannya hilang." | DS-B01, DS-M03 |
| Messages | Field errors under the field. A refused save with a plan change shows the existing Alert with "Tampilkan Rencana Terbaru". A destructive tick on a full inspection shows a field error under the tick | DS-M01, DS-M02 |
| Version page | "Jadikan Default Uji Khusus" is an outline header action next to "Jadikan Default". The marked version shows the pill "Default Uji Khusus" and no "Jadikan Default Uji Khusus". Reversible, so no confirmation; a toast after success | DS-B01, DS-M03, W04 |

## Elements

### Cek Kualitas dialog (delta of `../final-decision/ui.md` → Cek Kualitas dialog)

Floorplan: dialog (known deviation of DS-F04).

```wireframe
Cek Kualitas @primary | Cek ke-1 @muted
Uji Visual @primary
Rumus pengecekan: Jumlah lot 1.000 | Diperiksa 80 Pcs | Diterima 0–7 | Ditahan 8 atau lebih | Umum AQL 4,0 (Default), Ubah Standar @card
Hasil pemeriksaan: Diperiksa 80 − Total Issue 3 = Good 77 @card
Jumlah | Keterangan | Tambah Foto | Tambah Keterangan
[x] Ada uji khusus
Uji Khusus 1 | Hapus @muted
Nama uji: Uji Bocor | Standar: Uji Khusus AQL 1,0 (Default Uji Khusus), Ubah Standar | [x] Uji merusak sampel @card
Rumus pengecekan: Diperiksa 13 Pcs | Diterima 0 | Ditahan 1 atau lebih | 13 Pcs keluar dari stok saat disimpan @card
Hasil pemeriksaan: Diperiksa 13 − Total Issue 1 @card
Jumlah | Keterangan | Tambah Foto | Tambah Keterangan
Tambah Uji Khusus @muted
Rekomendasi: HOLD — Uji Bocor: 1 cacat, batas 0 @card
(x) Cek ulang | ( ) Hold | ( ) Release
Simpan @success | Batal @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Uji Visual | the section of today, with the title "Uji Visual"; photo hint "Paling banyak 5 foto per uji" | – | `qc:incoming:decide` + PO category `read` | AC1, AC22 |
| Ada uji khusus | a checkbox, unticked on open. Hidden when the lot has no plan. Off with the hint "Belum ada standar default uji khusus" when `special_plan` is empty and the user lacks `qc:incoming:sampling-choose`. Hidden on a follow-up that reuses the first sample; that follow-up shows the stored special tests read-only | ticking adds "Uji Khusus 1"; unticking with entries asks the `ConfirmDialog` of a card | same | AC1, AC2, AC17, AC18 |
| Nama uji | text, required, at most 100 characters; "Nama uji wajib diisi", "Nama uji sudah dipakai" | – | same | AC6, AC7 |
| Standar (special test) | the version name with "(Default Uji Khusus)" for the marked one. "Ubah Standar" opens the version combobox and the required field "Alasan memakai standar ini" | versions → `GET /api/app/qc/sampling-standard?status=PUBLISHED`; plan → `GET /api/app/qc/incoming/:slug/sampling-plans?standard&purpose=SPECIAL` | combobox: `qc:incoming:sampling-choose`; without it the text only | AC2, AC15, AC16 |
| Uji merusak sampel | checkbox. Ticked: the line "<n> Pcs keluar dari stok saat disimpan" in Rumus pengecekan. A full-inspection plan shows "Uji merusak tidak bisa dipakai pada pemeriksaan penuh" under it, and "Simpan" is off while it is ticked | – | same | AC25, AC28 |
| Rumus pengecekan (special test) | Diperiksa (`sample_size`), Diterima 0–Ac, Ditahan Re or more, the version name | – | same | AC2 |
| Hasil pemeriksaan (special test) | Diperiksa − Total Issue. "Isi 0 bila tidak ada issue." No Good for a destructive test: its units leave the lot | – | same | AC8, AC9 |
| Baris issue (special test) | quantity, reason, photos, as the visual lines (final-decision BR10), with their own 5-photo cap. With Hold chosen, a line without a photo shows "Foto wajib untuk Hold" | – | same | AC23, AC24 |
| Tambah Uji Khusus | adds a card; off at 3 cards with the hint "Paling banyak 3 uji khusus" | – | same | AC3 |
| Rekomendasi | "Terima" or "HOLD". With HOLD it names each test at or above its Re: "<nama uji>: <Jumlah cacat> cacat, batas <Ac>" | – | same | AC19 |
| Simpan | the existing request with `special_tests` | `POST /api/app/qc/incoming/:slug/decisions` | `qc:incoming:decide` + PO category `read` | AC4, AC5, AC10, AC20, AC21, AC25, AC27, AC29 |
| Tindak Lanjut Hold | as today. When a destructive test reached its Re: the hint "Uji khusus merusak sampel: sortir tidak bisa memeriksa karakteristik ini." "Hasil sortir" Diperiksa is the undecided quantity minus the open issue | as today | as today | AC32, AC33 |

### Keputusan Akhir dialog (delta of `../final-decision/ui.md` → Keputusan Akhir dialog)

Floorplan: dialog (as today).

```wireframe
Keputusan Akhir @primary
Good 984 | Issue Kuantitas 0 | Issue Kualitas 3 @card
Sampel uji khusus: Uji Bocor 13 Pcs (QCG-…) @card
Sampel QC: Jumlah | Penerima | Keterangan @card
Total Good 984 · Total Issue 3 · Sampel uji khusus 13 @primary
Simpan @success | Tutup @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Card 1 | Issue Kualitas counts the visual lines and the lines of the special tests without "Uji merusak sampel" | – | `qc:incoming:release` + PO category `read` | AC30, AC31 |
| Sampel uji khusus | read-only, one line per Goods Issue of a destructive test: test name, quantity, issue number. Hidden without one | – | same | AC31 |
| Totals | adds "Sampel uji khusus <qty>" | – | same | AC31 |

### Riwayat (delta of the Incoming detail)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Decision line | adds per special test: name, version name with "Default Uji Khusus" when `was_default`, `chosen_reason`, n unit, Ac / Re, Jumlah cacat, "Uji merusak sampel" with the issue number, its baris issue and photos. A corrected check keeps the line "Sampel uji khusus tetap keluar: <qty> Pcs" | `GET /api/app/qc/incoming/:slug` | `qc:incoming:read` + PO category grant | AC35, AC36 |

### BA print and Laporan Kualitas (delta of `prints/ba-hold-print.ts` and the lot documents)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| BA I. Data Barang | adds "Unit rusak karena uji: <qty> Pcs" when the HOLD has destructive tests | – | as the BA print today | AC34 |
| BA II. Hasil Temuan | one sub-table per test: "Uji Visual", then "Uji Khusus — <nama uji>" with the version, n unit, Ac / Re, and Jumlah cacat above its lines | – | same | AC34 |
| BA III. Dokumentasi | the photos of every test, captioned with the test name | photo links → the existing BA photo read endpoint | same | AC34 |
| Laporan Kualitas | one row per special test: name, version, n unit, Ac / Re, Jumlah cacat, destroyed units | – | as Laporan Kualitas today | AC36 |

The BA keeps its signature boxes; this change adds no box and changes no role (L272).

### Version `/qc/sampling-standard/$slug` (delta of `../sampling-standard-simplify/ui.md` → Version)

```wireframe
Uji Khusus AQL 1,0 | Terbit | Default Uji Khusus @primary
Kritis AQL 0,65 | Terbit | Jadikan Default @primary | Jadikan Default Uji Khusus @muted | Arsipkan @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Pill "Default Uji Khusus" | `is_special_default`; also in the list rows next to "Default" | – | `qc:sampling-standard:read` | AC11 |
| Jadikan Default Uji Khusus | shown on a `PUBLISHED` version without the mark | `POST /api/app/qc/sampling-standard/:slug/set-special-default` → toast "<nama> sekarang menjadi default uji khusus" | `qc:sampling-standard:publish` | AC11, AC12, AC14 |
| Arsipkan | hidden on the marked version, as on the default | – | `qc:sampling-standard:publish` | AC13 |

## Permission matrix

| Action (permission) | QC staff | Kepala QC | Publisher of the standard |
|---|---|---|---|
| Cek Kualitas with special tests on the Default Uji Khusus (`qc:incoming:decide`) | allow | allow | deny |
| Pick another version for a special test (`qc:incoming:sampling-choose`) | deny | allow | deny |
| Destructive test posting (with `qc:incoming:decide`; no `qc:issue` write) | allow | allow | deny |
| Keputusan Akhir and Hold follow-up (`qc:incoming:release`) | deny | allow | deny |
| Read the version page and the pill (`qc:sampling-standard:read`) | allow | allow | allow |
| Jadikan Default Uji Khusus (`qc:sampling-standard:publish`) | deny | deny | allow |

The roles are examples of the seed; the key decides. A role can hold several columns.

## List loading mode (FD04)

No new list screen. The version list of "Standar Sampling" keeps its mode; it only shows one more pill.

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Cek Kualitas | the item of today plus `special_tests[]`: `name`, `destructive`, `sampling_plan_key`, `sampling_standard_slug`, `sampling_reason`, `total_issue_qty`, `defects` | 409 `SAMPLING_PLAN_CHANGED` → Alert; 422 at `decision_items.0.special_tests.<i>.<field>` → that field; `QC_DEFECT_PHOTO_LIMIT` and `QC_HOLD_PHOTO_REQUIRED` → the photo part of that test | planned |

## States

- Loading, error, and busy: as the dialogs today.
- No Default Uji Khusus: the tick is off with its hint for a user without `qc:incoming:sampling-choose` (AC17).
- Plan read for a chosen version fails: the card keeps the last plan, shows the error under "Standar", and "Simpan" is off.
- A draft of the dialog keeps the special tests, as the draft keeps the visual entries today (final-decision BR21).

## Known deviations

- DS-F04: Cek Kualitas holds up to three special tests as sub-objects in a dialog (user 2026-12-21). It extends the deviation that
  `docs/DESIGN.md` → Known Deviations lists for the `Keputusan Kualitas` dialog. `feature-plan` adds this case to that row.
