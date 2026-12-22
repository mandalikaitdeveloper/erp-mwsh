# QC special test (Uji Khusus) — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/qc/incoming/`, `apps/web/src/features/qc/sampling-standard/`,
`apps/web/src/features/purchase/` (REJECT follow-up). Routes: `apps/web/src/app/(application)/qc/`. QA report (black box per AC):
`docs/qa/<YYYY-MM-DD>-qc-special-test.md`.

This change adds no route. It changes the "Cek Kualitas" dialog, the "Keputusan Akhir" dialog, Riwayat, the BA print and Laporan
Kualitas, the Goods Issue reversal, the Purchasing REJECT follow-up, and the version page of "Standar Sampling".

## Screen flow

```mermaid
flowchart LR
  detail["/qc/incoming/$slug (entry: QC staff, Kepala QC)"] -->|"Cek Kualitas"| check{{"Cek Kualitas dialog"}}
  check -->|"Simpan"| detail
  detail -->|"Cetak BA"| ba["BA print"]
  detail -->|"Keputusan Akhir"| final{{"Keputusan Akhir dialog"}}
  final -->|"Simpan"| detail
  detail -->|"Riwayat"| history["Riwayat"]
  detail -->|"Laporan Kualitas"| report["Laporan Kualitas print"]
  issue["Goods Issue detail (entry: reverser)"] -->|"Balik Pengeluaran"| issue
  followup["Purchasing REJECT follow-up (entry: Purchasing)"] -->|"Lihat foto"| followup
  std["/qc/sampling-standard/$slug (entry: Kepala QC)"] -->|"Jadikan Default Uji Khusus"| std
```

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/qc/incoming/$slug` | Incoming detail with the dialogs, the prints, and Riwayat | `qc:incoming:read` + PO category grant | Cek Kualitas (`qc:incoming:decide`), Keputusan Akhir (`qc:incoming:release`), correction (`qc:incoming:correct`) | implemented |
| Goods Issue detail (existing) | Reverse a Goods Issue | as today | Balik Pengeluaran (`qc:issue:reverse`) | implemented |
| Purchasing REJECT follow-up (existing) | Lines and photos of a REJECT | as today | as today | implemented |
| `/qc/sampling-standard/$slug` | Version page | `qc:sampling-standard:read` | Jadikan Default Uji Khusus (`qc:sampling-standard:publish`) | implemented |

## Screen design decisions (frontend-design, 2026-12-21)

| Decision | Choice | Rule |
|---|---|---|
| Task | QC records the visual test and one to three special tests of one lot, then picks the outcome. Several times a day | – |
| Floorplan | Cek Kualitas stays a dialog with stacked sections (user 2026-12-21; lot-inspection DEC21). The special tests are sub-objects, so this extends the known deviation of DS-F04 (below) | DS-F04 deviation |
| Region order | Uji Visual (Rumus pengecekan, Hasil pemeriksaan, baris issue) → the tick "Ada uji khusus" → one card per special test → "Tambah Uji Khusus" → Rekomendasi → Kelanjutan lot → footer | DS-F02 |
| Special test card | Title "Uji Khusus <n>" with a remove action (ghost icon button, `aria-label` "Keluarkan uji khusus <n>", DS-W01: an unsaved line). Fields: Nama uji, Standar (with "Ubah Standar" and its reason), the tick "Uji merusak sampel", Rumus pengecekan, Hasil pemeriksaan (Diperiksa n unit, Total Issue), baris issue with photos. Each card keeps its own version, reason, and plan | DS-O01 |
| Actions | One primary per dialog: "Simpan". "Tambah Uji Khusus" is outline. Remove of an empty card asks nothing; with entries it uses `ConfirmDialog` "Keluarkan uji khusus ini? Isiannya hilang." with "Keluarkan" and "Batal" | DS-B01, DS-M03 |
| Messages | Field errors under the field. A refused save with a plan change shows the existing Alert with "Tampilkan Rencana Terbaru". The reasons of BR12 and BR21 show under the tick or above "Simpan" | DS-M01, DS-M02 |
| Version page | "Jadikan Default Uji Khusus" is an outline header action next to "Jadikan Default". The marked version shows the pill "Default Uji Khusus" and no such action. The first mark (no version holds it) asks a confirmation; a move does not, and shows a toast | DS-B01, DS-M03, W04 |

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
Uji Khusus 1 | Keluarkan @muted
Nama uji: Uji Bocor | Standar: Uji Khusus AQL 1,0 (Default Uji Khusus), Ubah Standar | [x] Uji merusak sampel @card
Rumus pengecekan: Diperiksa 13 Pcs | Diterima 0 | Ditahan 1 atau lebih | 13 Pcs keluar dari stok saat disimpan @card
Hasil pemeriksaan: Diperiksa 13 | Total Issue 1 @card
Jumlah | Keterangan | Tambah Foto | Tambah Keterangan
Tambah Uji Khusus @muted
Rekomendasi: HOLD — Uji Bocor: 1 cacat, batas 0 @card
(x) Cek ulang | ( ) Hold | ( ) Release
Simpan @success | Batal @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Uji Visual | the section of today, with the title "Uji Visual"; photo hint "Paling banyak 5 foto per uji" | – | `qc:incoming:decide` + PO category `read` | AC1, AC22, AC37 |
| Ada uji khusus | a checkbox, unticked on open. The blockers of the tick "Uji merusak sampel" come from `special_test_blockers`. Hidden when the lot has no plan. Off with the hint "Belum ada standar default uji khusus" when `special_plan` is null and the user cannot pick a version (`qc:incoming:sampling-choose` + `qc:sampling-standard:read`, see Permission matrix). Hidden on a follow-up that reuses the first sample; that follow-up shows the stored special tests read-only. A new check after Cek ulang or "Mulai Cek N" starts unticked, with no copied test | ticking adds "Uji Khusus 1"; with a null `special_plan` the card opens with an empty Standar that the user must pick | same | AC1, AC2, AC17, AC18, AC33 |
| Nama uji | text, required, at most 100 characters; "Nama uji wajib diisi", "Nama uji sudah dipakai" | – | same | AC6, AC7 |
| Standar (special test) | the version name with "(Default Uji Khusus)" for the marked one. "Ubah Standar" opens the version combobox and the required field "Alasan memakai standar ini" of this card. The confirmed plan of each card is kept per purpose and version. A gone version is found by the plan read of that card (States) | versions → `GET /api/app/qc/sampling-standard?status=PUBLISHED`; plan → `GET /api/app/qc/incoming/:slug/sampling-plans?standard&purpose=SPECIAL` (cached per purpose and version) | combobox: `qc:incoming:sampling-choose` + `qc:sampling-standard:read` (Permission matrix); without both the text only | AC2, AC15, AC16 |
| Uji merusak sampel | checkbox. Ticked: the line "<n> Pcs keluar dari stok saat disimpan" in Rumus pengecekan. Off with its reason when the lot is not counted ("Selesaikan Cek Kuantitas dulu"), when the lot's stock is in the destination warehouse ("Uji merusak tidak bisa dipakai: stok lot sudah di gudang tujuan"), or when the plan is a full inspection ("Uji merusak tidak bisa dipakai pada pemeriksaan penuh") | – | same | AC25, AC28, AC38, AC39 |
| Rumus pengecekan (special test) | Diperiksa (`sample_size`), Diterima 0–Ac, Ditahan Re or more, the version name | – | same | AC2 |
| Hasil pemeriksaan (special test) | Diperiksa and Total Issue (required; "Isi 0 bila tidak ada issue"). No Good for a special test | – | same | AC8, AC9 |
| Baris issue (special test) | quantity (whole, above 0), reason, photos, as the visual lines, with their own 5-photo cap. With Hold chosen, a line without a photo shows "Foto wajib untuk Hold" | – | same | AC23, AC24 |
| Tambah Uji Khusus | adds a card; off at 3 cards with the hint "Paling banyak 3 uji khusus". The ticked tick with every card removed shows "Tambahkan minimal satu uji khusus" | – | same | AC3, AC5 |
| Jumlah sampel | on "Simpan" when the n unit of all tests are above the undecided quantity: the form stays open and shows "Jumlah sampel semua uji melebihi sisa lot" above "Simpan"; "Simpan" stays on (DS-O04) | – | same | AC29 |
| Rekomendasi | "Terima" or "HOLD". With HOLD it names each test at or above its Re: "<nama uji>: <Jumlah cacat> cacat, batas <Ac>" | – | same | AC19 |
| Kelanjutan lot | Cek ulang, Hold, Release open when the visual test or any special test has an issue; otherwise Release | – | same | AC43 |
| Simpan | the request with `special_tests` | `POST /api/app/qc/incoming/:slug/decisions` | `qc:incoming:decide` + PO category `read` | AC4, AC10, AC20, AC21, AC25, AC27 |
| Tindak Lanjut Hold | as today. "Mulai Cek N" needs `qc:incoming:decide`; Release without a new check and "Tolak seluruh lot" need `qc:incoming:decide` + `qc:incoming:release` (Permission matrix). When a destructive test reached its Re: the hint "Uji khusus merusak sampel: sortir tidak bisa memeriksa karakteristik ini." "Hasil sortir" Diperiksa is the undecided quantity minus the open issue of BR13. "Tolak seluruh lot" stays after destroyed units left | as today | as stated | AC32, AC33, AC40, AC41 |
| Tab of an earlier check | shows the visual Total Issue and lines, then each special test of that check read-only, with its Goods Issue number | – | `qc:incoming:read` | AC33 |

### Keputusan Akhir dialog (delta of `../final-decision/ui.md` → Keputusan Akhir dialog)

Floorplan: dialog (as today). No new element: the destroyed units are Goods Issues of the check, not samples (BR17).

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Card 1 | Good, Issue Kuantitas, Issue Kualitas, and the totals as today (`final-decision-calculation.ts:60-69`): Good comes from the decision, Total Good subtracts the samples added here. The destroyed units are already out of the undecided quantity and never enter these numbers. Issue Kualitas counts the lines of BR13. No "Sampel uji khusus" line | – | `qc:incoming:release` + PO category `read` | AC30, AC31 |

### Goods Issue list (existing)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Row of a destructive test | issue number, purpose "Sampling" (`SAMPLING`), the lot code (new in the list projection), quantity, and the mark "Uji khusus" from `special_test` (not from the free-text purpose detail) | the existing list read, with `lot_code` and `special_test` added in one batched query | as the Goods Issue list today | AC31 |

### Riwayat (delta of the Incoming detail)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Decision line | adds per special test: name, version name with "Default Uji Khusus" when `was_default`, `chosen_reason`, n unit, Ac / Re, Jumlah cacat, "Uji merusak sampel" with the Goods Issue number and status, its baris issue and photos. A corrected check with a `POSTED` destructive Goods Issue shows "Goods Issue uji khusus tetap keluar: <qty> Pcs" | `GET /api/app/qc/incoming/:slug` | `qc:incoming:read` + PO category grant | AC35, AC36 |

### BA print and Laporan Kualitas (delta of `prints/ba-hold-print.ts` and `prints/quality-report-print.ts`)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| BA I. Data Barang | held quantity (`held_qty`, after the destroyed units left) and "Unit rusak karena uji: <qty> Pcs" when the HOLD has destructive tests | – | as the BA print today | AC34, AC41 |
| BA II. Hasil Temuan | one sub-table per test: "Uji Visual", then "Uji Khusus — <nama uji>" with the version, n unit, Ac / Re, and Jumlah cacat above its lines | – | same | AC34 |
| BA III. Dokumentasi | the photos of every test, captioned with the test name. The caption comes from the decision detail (photo slug → line → test); the photo link response keeps its shape | photo links → `GET /api/app/qc/incoming/:slug/decisions/:decisionSlug/defect-photos` | same | AC34 |
| Laporan Kualitas | one row per special test: name, version, n unit, Ac / Re, Jumlah cacat, destroyed units with the Goods Issue status. Good is the `good_qty` of the active decisions; Total Good subtracts the samples of Keputusan Akhir that are not reversed (`quality-report-print.ts:43-48`). The destroyed units show once per Goods Issue and are never subtracted | – | as Laporan Kualitas today | AC36 |

The BA keeps its signature boxes; this change adds no box and changes no role (L272).

### Goods Issue detail (delta)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Balik Pengeluaran | a Goods Issue of a special test shows "Uji khusus merusak: <nama uji>" from `special_test`. When `reversal_blocked` is `LOT_DECIDED`, "Balik Pengeluaran" is off with "Lot sudah diputuskan". The server checks it again under the lot lock | detail → the existing Goods Issue detail read with `special_test` and `reversal_blocked`; Balik → the existing reversal endpoint, with the recovery of States | `qc:issue:reverse` | AC42 |

### Purchasing REJECT follow-up (delta)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Lines and photos | only the lines that make up REJECT (BR13): visual, non-destructive special, sorting. No destructive line | the existing follow-up read | as today | AC44 |

### Version `/qc/sampling-standard/$slug` (delta of `../sampling-standard-simplify/ui.md` → Version)

```wireframe
Uji Khusus AQL 1,0 | Terbit | Default Uji Khusus @primary
Kritis AQL 0,65 | Terbit | Jadikan Default @primary | Jadikan Default Uji Khusus @muted | Arsipkan @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Pill "Default Uji Khusus" | `is_special_default`; also in the list rows next to "Default" | – | `qc:sampling-standard:read` | AC11 |
| Jadikan Default Uji Khusus | shown on a `PUBLISHED` version without the mark. When `special_default_slug` is null (no version holds the mark), `ConfirmDialog` "Jadikan <nama> default uji khusus? Tanda ini bisa dipindah, tetapi tidak bisa dihapus." with "Jadikan Default Uji Khusus" and "Batal" | `POST /api/app/qc/sampling-standard/:slug/set-special-default` → the page reads the detail again and shows the mark from the current `special_default_slug`; toast "<nama> ditetapkan sebagai default uji khusus" | `qc:sampling-standard:publish` | AC11, AC12, AC14, AC45 |
| Arsipkan | hidden on the marked version, as on the default | – | `qc:sampling-standard:publish` | AC13 |

## Permission matrix

| Action (permission) | QC staff | Kepala QC | Publisher of the standard | Corrector | Goods Issue reverser |
|---|---|---|---|---|---|
| Cek Kualitas with special tests on the Default Uji Khusus, and "Mulai Cek N" (`qc:incoming:decide`) | allow | allow | deny | deny | deny |
| Pick another version for a special test (`qc:incoming:sampling-choose` + `qc:sampling-standard:read` for the version list) | deny | allow | deny | deny | deny |
| Destructive test posting (with `qc:incoming:decide`; no `qc:issue` write) | allow | allow | deny | deny | deny |
| Release without a new check, "Tolak seluruh lot" (`qc:incoming:decide` + `qc:incoming:release`), Keputusan Akhir (`qc:incoming:release`) | deny | allow | deny | deny | deny |
| Samples added in Keputusan Akhir (`qc:issue` write, with release) | deny | allow | deny | deny | deny |
| Correct a check (`qc:incoming:correct`) | deny | deny | deny | allow | deny |
| Reverse a destructive Goods Issue while the lot is undecided (`qc:issue:reverse`) | deny | deny | deny | deny | allow |
| Read the version page and the pill (`qc:sampling-standard:read`) | allow | allow | allow | deny | deny |
| Jadikan Default Uji Khusus (`qc:sampling-standard:publish`) | deny | deny | allow | deny | deny |

Each column is an example role of the seed; the key decides, and a role can hold several columns. Every action on a lot also needs
the PO category grant; without it the API answers 403.

## List loading mode (FD04)

No new list screen. The version list of "Standar Sampling" keeps its mode; it only shows one more pill.

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Cek Kualitas | the item of today plus `special_tests[]`: `name`, `destructive`, `sampling_plan_key`, `sampling_standard_slug`, `sampling_reason`, `total_issue_qty`, `defects` | 409 `SAMPLING_PLAN_CHANGED` → Alert; 422 at `decision_items.0.special_tests.<i>.<field>` → that field of that card; `QC_DEFECT_PHOTO_LIMIT` and `QC_HOLD_PHOTO_REQUIRED` → the photo part of that test; `QC_SPECIAL_SAMPLE_ABOVE_LOT` → the notice above "Simpan" | implemented |

## States

- Loading, error, and busy: as the dialogs today.
- No Default Uji Khusus: the tick is off with its hint for a user without `qc:incoming:sampling-choose` (AC17).
- Plan read for a chosen version fails: the card tells a gone version from a passing failure with `isSamplingVersionGone`
  (`incoming-decision-plans.ts`). A gone version (`SAMPLING_STANDARD_NOT_PUBLISHED`, 404) clears the choice and the reason of that card
  only, and returns it to the Default Uji Khusus when one exists; without one, the card asks for a new pick. A passing failure keeps the
  last plan, shows the error under "Standar" with a retry, and "Simpan" is off. "Tampilkan Rencana Terbaru" after
  `SAMPLING_PLAN_CHANGED` reads the plan of every card again, so each card finds its own gone version this way.
- A draft of the dialog keeps the special tests, as the draft keeps the visual entries today (final-decision BR21).
- "Simpan" keeps the existing recovery of the decision (`useLotCommandRecovery`, `use.incoming-decide.ts:29`). "Jadikan Default Uji
  Khusus" uses `useCommandOutcome` (`@/hooks/use-command-outcome`), as `set-default` does (`use.sampling-standard.ts:123`).
- Lost answer of "Simpan" (DS-M07): the outcome is unknown. The form stays locked with its entries, photos, and `idempotency_key`, and
  offers "Kirim Ulang" with the same key. A 429 or a network error on the resend keeps the outcome unknown. A replay success shows the
  stored result. A definite refusal unlocks the form with its message. The post-replay codes (`use.incoming-decide.ts:15-22`) add
  `QC_SPECIAL_SAMPLE_ABOVE_LOT`, `QC_SPECIAL_TEST_DESTRUCTIVE_REFUSED`, `QC_SPECIAL_DEFAULT_MISSING`, and `QC_SPECIAL_TEST_NOT_ALLOWED`;
  the release codes stay `IDEMPOTENCY_CONFLICT` and `SAMPLING_PLAN_CHANGED`. The server raises each new code after the replay lookup,
  under the locks; the plan task tests that order.
- Lost answer of "Jadikan Default Uji Khusus": the outcome is unknown; the page resends with the same key and body. A replay success
  confirms only that the first send set the mark; another publisher may have moved it since. The page therefore reads the detail again
  after every success and shows the mark from the current `special_default_slug`. The definite refusals are only the post-replay codes
  of `set-default` (`use.sampling-standard.ts:37-43`: `SAMPLING_STANDARD_NOT_FOUND`, `STALE_VERSION`,
  `SAMPLING_STANDARD_NOT_PUBLISHED`). A 429 and a 409 `IDEMPOTENCY_CONFLICT` on the resend keep the outcome unknown, with the key and the
  body (ADR 0015 §7). After a definite refusal the page reads the detail again, so it shows the current mark. A failed reload after a
  success shows the success and a reload action.
- The command `archive` adds `SAMPLING_STANDARD_IS_SPECIAL_DEFAULT` to its post-replay codes.
- "Balik Pengeluaran" on a Goods Issue adopts FS12, because this change touches it (backlog B5 of
  `docs/plans/2026-11-25-mutation-outcome-states.md`). Only this action moves: `useIssueReverse` (`use.issue.ts:81-87`) becomes a
  page-owned `useQCCommand`, as `useIssueReturn` (`use.issue.ts:57-69`), with `isCurrent` passed to the service. The other reversal
  hooks (`use.issue.ts:90-108`) stay on `useQCMutation`.
- Lost answer of "Balik Pengeluaran": the outcome is unknown. The reason dialog stays read-only with its reason, `expected_version`, and key; "Kirim
  Ulang" resends the same body. A replay success confirms the reversal and reloads the detail. The post-replay codes of the reversal
  (the plan lists them from the service, among them `QC_SPECIAL_SAMPLE_LOT_DECIDED`, raised under the lot lock after the replay lookup)
  are definite refusals; after one, the detail reloads, so "Balik Pengeluaran" follows the current `reversal_blocked`. A 429 and
  `IDEMPOTENCY_CONFLICT` keep the outcome unknown. A failed reload after a success shows the success
  and a reload action.

## Known deviations

- DS-F04: Cek Kualitas holds up to three special tests as sub-objects in a dialog (user 2026-12-21). It extends the deviation that
  `docs/DESIGN.md` → Known Deviations lists for the `Keputusan Kualitas` dialog. A plan task adds this case to that row.


## Change 2026-12-22: no destructive test

Status: planned ([plan](../../../plans/2026-12-22-qc-no-destructive-test.md)). This section replaces every part above that names a destructive test. No screen, dialog, or
action is new, so the Screen flow stays. The Permission matrix changes in three rows; no permission key changes:

| Action (permission) | QC staff | Kepala QC | Publisher of the standard | Corrector | Goods Issue reverser |
|---|---|---|---|---|---|
| Destructive test posting | row goes away | row goes away | row goes away | row goes away | row goes away |
| Reverse a Goods Issue (`qc:issue:reverse`); replaces "Reverse a destructive Goods Issue" | deny | deny | deny | deny | allow |
| Pindahkan ke Sortir 100% (`qc:incoming:release`), as [full-inspection](../full-inspection/ui.md) | deny | allow | deny | deny | deny |


```wireframe
Uji Khusus 1 | Keluarkan @muted
Nama uji: Uji Bocor | Standar: Uji Khusus AQL 1,0 (Default Uji Khusus), Ubah Standar @card
Rumus pengecekan: Diperiksa 13 Pcs | Diterima 0 | Ditahan 1 atau lebih @card
Hasil pemeriksaan: Diperiksa 13 | Total Issue 1 @card
Jumlah | Keterangan | Tambah Foto | Tambah Keterangan
```

| Screen | Element | Change | Action → endpoint | Permission | AC |
|---|---|---|---|---|---|
| Cek Kualitas | Uji Khusus card | The tick "Uji merusak sampel", its three refusal hints, and "<n> Pcs keluar dari stok saat disimpan" go away. The other fields stay | `POST /api/app/qc/incoming/:slug/decisions` | `qc:incoming:decide` + PO category `read` | AC46, AC48 |
| Cek Kualitas | Kept entries (draft) | A draft with the old tick opens with all its entries, without the tick (BR30) | – | same | AC58 |
| Cek Kualitas (follow-up) | Tindak Lanjut Hold | The hint about a destructive test goes away. Diperiksa of "Hasil sortir" is the undecided quantity minus the issue lines of every test | as today | as today | AC49, AC50 |
| Keputusan Akhir | Card 1 | Issue Kualitas counts the lines of every special test (BR26) | as today | `qc:incoming:release` + PO category `read` | AC47 |
| Keputusan Akhir | Card 2 | No change. QC records destroyed units without a defect as a sample (BR28) | `POST /api/app/qc/incoming/:slug/final-decisions` | as today | AC53 |
| Incoming detail | Lot quantities | "Keluar untuk uji khusus" goes away | `GET /api/app/qc/incoming/:slug` | `qc:incoming:read` + PO category grant | AC48 |
| Riwayat | Decision line | The Goods Issue of a test and "Goods Issue uji khusus tetap keluar" go away | same | same | AC51 |
| BA print | I. Data Barang | "Unit rusak karena uji" goes away. The held quantity is the undecided quantity | – | as today | AC51 |
| Laporan Kualitas | Special test rows | The columns "Unit rusak", "Goods Issue", and "Status" go away. A corrected check has no row, because only its Goods Issue kept it there | – | as today | AC51 |
| Goods Issue list, detail | Special test | The mark "Uji khusus", "Uji khusus merusak: <nama uji>", and the block "Lot sudah diputuskan" go away. The lot code of the list and the block "Lot sudah disortir. Koreksi hasil sortir dulu." stay | as today | as today | AC48, AC57 |
| Cek Kualitas | Sortir 100% | The warning about a destructive test goes away. "Alasan menahan lot" is required only when the recommendation is "Terima" | `POST /api/app/qc/incoming/:slug/decisions` | `qc:incoming:decide` + PO category `read` | AC55 |
| Cek Kualitas (follow-up) | Pindahkan ke Sortir 100% | The warning and the field "Alasan" go away, so the card equals "Pindahkan ke Hitung 100%". The history still shows the reason of an older move | `POST /api/app/qc/incoming/:slug/full-inspections` | `qc:incoming:release` + PO category `read` | AC56 |
| Purchasing REJECT follow-up | Lines and photos | Shows the lines of every special test with their photos | as today | as today | AC52 |

States: the post-replay codes lose `QC_SPECIAL_TEST_DESTRUCTIVE_REFUSED` and `QC_SPECIAL_SAMPLE_LOT_DECIDED`. The outcome recovery of
"Simpan" and of "Balik Pengeluaran" stays. The form field `destructive` goes away.
