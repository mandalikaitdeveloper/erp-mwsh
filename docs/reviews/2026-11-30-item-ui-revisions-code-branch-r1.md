# CODE branch review r1 — item UI revisions (Standard)

Reviewed commit: b9b50c386 (diff a3a895b09..b9b50c386, 13 slices of at most 5 production files) · Reviewer: codex gpt-6-luna, effort medium, `codex exec -s read-only` · Authors: claude-sonnet-5-5 (contract, be), claude-haiku-5-5 (fe), claude-opus-5-5 (orchestrator docs)

Verdicts: s06, s07, s08, s09, s11, s13 APPROVED; s01, s02, s03, s04, s05, s10, s12 REVISE.

## Slice s01

Verdict: REVISE
Summary: [Certain] Kontrak report dan query template sesuai dengan cakupan yang diperiksa. Skema item import masih memvalidasi isi `DESCRIPTION`, sehingga file lama dengan kolom tersebut dapat gagal meski BR7 mensyaratkan kolom itu diabaikan.

Findings:
- id: F1
  severity: medium
  rule: BR7, AB6
  path: packages/shared/src/item/import/import.schema.ts:70
  evidence: `DESCRIPTION` tetap menjadi field `commonColumns` dengan validasi `max(2000)`, lalu dipakai kedua skema baris yang `.strict()`. Contoh: baris RM lama dengan `DESCRIPTION` sepanjang 10.000 karakter ditolak, padahal kolom tersebut seharusnya tidak dibaca dan tidak menyebabkan row error. Tes hanya memeriksa nilai `ITEM_CSV_IGNORED_COLUMNS` di `import.schema.test.ts:25-26`; tes itu tidak memastikan parser mengabaikan kolom.
  fix: Pastikan `DESCRIPTION` yang diterima pada header lama dibuang sebelum validasi row, dan uji bahwa nilainya tidak muncul di hasil parse serta teks panjang atau formula di kolom itu tidak menggagalkan baris.

Coverage: Diff keenam file kontrak dan tes; `import.schema.ts` dan `item.schema.ts`; tes import item dan issuance; baris BR5, BR7, BR13 serta AC18–AC19, AC34–AC38 di README; bagian template dan item import di `ui.md`/`api.md`; task T4; rule H01, H06, H07. Tidak menjalankan tes atau gate.

Limitations: Tidak memeriksa service dan route di luar slice ini, sehingga dampak lanjutan setelah parsing belum diverifikasi.

## Slice s02

Verdict: REVISE
Summary: [Certain] Perubahan impor dan laporan yang diperiksa sesuai BR7, termasuk pengujian impor file lama yang mempertahankan deskripsi tersimpan. Ada satu ketidaksesuaian dokumentasi pada verifikasi T8.

Findings:
- id: F1
  severity: low
  rule: -
  path: docs/plans/2026-11-30-item-ui-revisions.md:47
  evidence: Verifikasi T8 menyebut body laporan dengan `description` harus menjawab 400, sedangkan `api.md` menetapkan 422 dan tes pada `apps/api/src/test/item/item-report.test.ts` memeriksa 422.
  fix: Samakan ekspektasi T8 dengan kontrak dan tes: 422.

Coverage: Diff s02; `bulk.upsert.ts`; `import.schema.ts`; `import.service.ts`; `item-report.shared.ts`; tes worker impor, laporan item, dan laporan pembelian; baris BR7/AC18–AC20 README; bagian impor dan laporan `ui.md`/`api.md`; T8 pada rencana; aturan H06, A05, S16 yang disebut T8.

Limitations: `team:whoami` gagal karena `origin/staging` tidak terjangkau, sehingga mode dan posisi tim tidak dapat dipastikan. Tidak menjalankan tes atau gate, sesuai instruksi.

## Slice s03

Verdict: REVISE  
Summary: [Certain] Endpoint izin, pemilihan item, format CSV, dan pembatasan per akun/IP sesuai dokumen slice. Ada satu ketidaksesuaian dengan aturan S18: pemeriksaan batas memakai `take: cap + 1`, bukan `count()` sebelum rendering.

Findings:
- id: F1
  severity: medium
  rule: S18
  path: apps/api/src/modules/application/item/issuance/import/import.service.ts:317
  evidence: S18 mewajibkan batas `REPORT_MAX_ROWS` diperiksa dengan `count()` sebelum rendering. Implementasi mengambil `cap + 1` baris lalu memeriksa panjang hasilnya. Ini berbeda dari aturan katalog, walau cocok dengan rencana T9 dan AB3.
  fix: Periksa jumlah item yang cocok dengan `count()` sebelum membangun CSV, lalu tolak jumlah di atas batas. Pertahankan pembatasan pengambilan baris agar memori tetap terkendali.

Coverage: Diff slice s03; controller, route, service, issuance limiter bersama, dan route issuance; tes template dan limiter; README BR13, AC34–AC37, AB1–AB4; ui.md bagian template dan izin; api.md endpoint template; plan T9/N3; aturan backend A01, A04, S01, S15, S16, S18.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa berkas di luar daftar target selain baris katalog aturan yang relevan.

## Slice s04

Verdict: REVISE  
Summary: [Certain] Ada satu bug yang menghalangi pembuatan ukuran valid ketika label opsi lain memuat teks yang diketik. Tes saat ini tidak mencakup skenario tersebut.

Findings:
- id: F1
  severity: medium
  rule: BR9
  path: apps/web/src/components/ui/form/createable.combobox.tsx:146
  evidence: `!hasMatchingOption` mencegah opsi “Buat baru” muncul jika label opsi mana pun memuat teks pencarian. Misalnya, opsi “450 ml” membuat input “45” dianggap sudah cocok, padahal ukuran 45 belum ada; AC24 mensyaratkan “Buat baru: 45” muncul.
  fix: Untuk aturan ukuran, cek kecocokan nilai ukuran yang tepat, bukan substring label. Tambahkan tes dengan opsi “450 ml” dan pencarian “45”.

Coverage: Diff slice s04; dua komponen dan dua tes pada commit b9b50c386; baris BR9 dan AC24–AC25 di README; aturan toolbar dan combobox terkait di ui.md; task T13 dan T15 pada plan; aturan FU05, FQ01–FQ03, FQ07, DS-B02, DS-B06, dan DS-A02–A05 yang relevan.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. `team:whoami` gagal karena `origin/staging` tidak terjangkau, sehingga roster tim tidak dapat diverifikasi.

## Slice s05

Verdict: REVISE  
Summary: [Certain] Menu laporan baris terpilih Sales Analytics hanya menyediakan CSV. BR4 dan catatan rencana menetapkan CSV serta Print PDF untuk baris terpilih.

Findings:
- id: F1
  severity: medium
  rule: BR4
  path: apps/web/src/features/forecast/sales-analytics/components/index.tsx:68
  evidence: `selectionMenu` hanya merender `SelectedReportAction` dengan `report.exportCsv(...)`. Tidak ada aksi Print PDF terpilih, meski BR4 mensyaratkan kedua laporan.
  fix: Tambahkan item Print PDF terpilih yang memanggil `report.printPdf(reportOptions("SELECTED"))`, dengan pemeriksaan izin yang sama.

Coverage: Diff slice s05; lima berkas komponen yang ditargetkan; dua berkas tes yang ditargetkan; `README.md` BR3–BR4; `ui.md` baris toolbar; `api.md` bagian laporan terkait; plan T13 dan catatan deviasi; aturan DS-B02 dan F003.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak meninjau bagian backend dan kontrak yang tidak disentuh slice ini.

## Slice s06

Verdict: APPROVED
Summary: [Likely] Perubahan label CSV dan Print PDF sesuai AC9 serta pengecualian yang tercatat untuk daftar FG/RM lama. Saya tidak menemukan bug, celah izin, atau penyimpangan kontrak dalam slice ini.

Findings:
- None.

Coverage: Diff slice s06; empat komponen ekspor/cetak dan dua berkas tes yang ditentukan; README BR3/BR4 dan AC9/AC12; ui.md keputusan toolbar, elemen laporan, serta Known deviations; api.md bagian laporan terkait; plan T13 dan catatan N5; DESIGN.md DS-B02/DS-B04/DS-B06; frontend-dev-flow rules F003.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. `team:whoami` gagal karena `origin/staging` tidak terjangkau, tetapi pemeriksaan ini hanya membaca berkas dan diff yang diberikan.

## Slice s07

Verdict: APPROVED  
Summary: **[Likely]** Slice s07 matches the documented filter-dialog behavior and report-column rules. I found no review findings in the checked changes.

Findings:
- None.

Coverage: `review-b9b50c386-s07.diff`; `item-list-screen.tsx` (full file); `item-list-state.ts` (full file); `item-filter-dialog.tsx` (full file); `item-filter-row.tsx` (full file); `item-report-keys.ts` (full file); `item-filter-dialog.test.tsx` (first 300 lines); `item-report-keys.test.ts` (full file); `item-list.fg.test.tsx` (first 600 lines); README BR1–BR7; `ui.md` list and filter design rows; `api.md` item report contract and consumer rows; frontend rule rows FD04, FU06, F003, FS1; DESIGN.md DS-G01.

Limitations: I did not run tests, gates, or browser checks, as instructed. I checked only the first 600 lines of `item-list.fg.test.tsx`. `bun run team:whoami` could not verify team mode because `origin/staging` was unreachable.

## Slice s08

Verdict: APPROVED
Summary: [Certain] Slice s08 memenuhi kriteria yang disentuh: susunan supplier satu kolom, dialog navigasi memakai teks buang perubahan, dan formulir mass edit menonaktifkan validasi browser. Tidak ditemukan bug atau regresi dengan bukti yang cukup untuk dilaporkan.

Findings:
- None.

Coverage: Diff s08; seluruh 8 file target pada commit `b9b50c386`; README BR8, BR10–BR11 dan AC23; `ui.md` keputusan desain baris 35–38 dan elemen terkait; `api.md` baris 5–15; plan T15 dan ledger terkait; DESIGN DS-O01, DS-O05, dan DS-N02.

Limitations: `bun run team:whoami` gagal karena `origin/staging` tidak terjangkau, jadi posisi tim tidak dapat diperiksa. Tes dan gate tidak dijalankan sesuai instruksi.

## Slice s09

Verdict: APPROVED  
Summary: **[Certain]** Perubahan pada slice s09 sesuai dengan BR8–BR11 dan kriteria UI yang diperiksa. Tidak ditemukan temuan kode.

Findings:
- None.

Coverage: Diff s09; `builder.schema.ts`; `fg-builder-form.tsx`; `fg-builder-step-detail.tsx`; `fg-builder-step-identitas.tsx`; `fg-builder-step-review.tsx`; `fg-builder.test.tsx` (kasus terkait); README BR8–BR11 dan AC22, AC24–AC28; baris terkait di `ui.md`, `api.md`, dan plan T15; aturan DS-O01, DS-O04, DS-O05, DS-N02, serta FU10.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. `team:whoami` gagal karena `origin/staging` tidak terjangkau; kegagalan itu tidak menghambat pemeriksaan slice ini.

## Slice s10

Verdict: REVISE
Summary: **[Likely]** Saya menemukan satu risiko sinkronisasi target panel dengan URL. Target yang berubah saat panel tetap terpasang tidak memperbarui item atau periode yang dipakai panel.

Findings:
- id: F1
  severity: medium
  rule: DS-O05
  path: apps/web/src/features/item/issuance/catat/catat-panel.tsx:65
  evidence: `selection` diinisialisasi dari `target` hanya sekali melalui `useState`. Jika `target` berubah sementara `CatatPanel` tetap terpasang, misalnya navigasi ke URL `panel=catat` dengan item atau periode lain, form dan query entri tetap memakai target sebelumnya. Ini dapat membuat pengguna menyimpan catatan untuk item atau periode yang berbeda dari URL.
  fix: Sinkronkan perubahan `target` ke selection saat identitas item/periode berubah, dengan tetap memakai guard perubahan belum disimpan sebelum mengganti pilihan.

Coverage: Berkas sumber dan tes yang disebutkan untuk slice S10; baris terkait Catat pada `ui.md`; task T16 pada plan; aturan frontend FU04, FU06, FQ01, FQ03, FQ07, FS01; aturan DS-O05 dan DS-M07.

Limitations: `team:whoami` gagal karena `origin/staging` tidak terjangkau. Saya tidak menjalankan tes atau gate sesuai instruksi. `git show` mengeluarkan peringatan gagal membuat cache sementara di `/tmp`, tetapi isi berkas yang diminta tetap terbaca.

## Slice s11

Verdict: APPROVED
Summary: **[Certain]** Tidak ada temuan pada slice s11. Perubahan panel Catat, kolom cetak issuance, dan `noValidate` sesuai baris desain dan rencana yang diperiksa.

Findings:

- Tidak ada.

Coverage: Diff s11; semua 7 berkas target pada commit `b9b50c386`; baris BR/AC dan aturan terkait di `README.md`, `ui.md`, `api.md`, rencana, `docs/DESIGN.md`, dan katalog frontend.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak meninjau berkas di luar slice ini.

## Slice s12

Verdict: REVISE
Summary: **[Certain]** Alur unduh template memakai endpoint dan mode yang sesuai kontrak. Satu impor baru melanggar aturan alias frontend.

Findings:
- id: F1
  severity: low
  rule: FA05
  path: apps/web/src/features/item/issuance/import/import-view.ts:7
  evidence: Impor `../issuance.service` melintasi folder dari `features/item/issuance/import/` ke folder induk `features/item/issuance/`. FA05 mewajibkan alias `@/` untuk impor lintas folder.
  fix: Ganti dengan impor `@/features/item/issuance/issuance.service`.

Coverage: Diff slice s12; tujuh berkas sasaran pada commit `b9b50c386`; README BR13, AC34–AC38, AB1–AB4; `ui.md` aturan template, endpoint, izin, dan pesan gagal; `api.md` kontrak endpoint template; plan T17–T18; aturan frontend FA02 dan FA05; aturan desain DS-L05 dan DS-M01.
Limitations: Tidak menjalankan tes atau gate, sesuai instruksi. Tidak memeriksa berkas di luar slice selain konteks minimum untuk menilai alur template.

## Slice s13

Verdict: APPROVED  
Summary: [Certain] Tidak ditemukan kontradiksi antara aturan desain yang diubah dan keputusan pada dokumen item UI revisions. Rujukan contoh dan aturan yang diperiksa konsisten.

Findings:
- None.

Coverage: `.agents/skills/frontend-design/references/component-map.md` (table toolbar); `.agents/skills/frontend-design/references/list-and-table.md` (filter row, toolbar, export); `.agents/skills/frontend-ui/references/data-table.md` (table toolbar); `docs/DESIGN.md` (DS-F04, DS-G01, DS-B02); `docs/design.rules.json` (DS-F04, DS-G01, DS-B02); `docs/modules/item/ui-revisions/README.md` (scope and AC rows); `ui.md` (screen design decisions and list/Catat elements); `api.md` (report columns); plan (T5 and ledger evidence).

Limitations: Tidak memeriksa implementasi frontend atau menjalankan tes/gate, sesuai batas review DESIGN.

## Dispositions

- s01-F1 (medium): accepted. The API already drops ignored cells before the row parse (AB6 test in `apps/api/src/test/item/import/import.worker.test.ts`), but the shared row schemas still list DESCRIPTION. Fix: remove it from the shared row schemas with tests (contract fix on `feature/item-ui-revisions-be`).
- s02-F1 (low): accepted. Plan T8 Verification now says 422.
- s03-F1 (medium): accepted. S18 names `assertReportSize` after a `count()` (400). The template reuses it; AB3, api.md, N3, and T9 follow (lesson L355).
- s04-F1 (medium): accepted. With `canCreate`, "Buat baru" uses an exact match, so "450 ml" no longer hides "Buat baru: 45".
- s05-F1 (medium): accepted. Sales analytics adds "Print PDF Terpilih" (BR4).
- s10-F1 (medium): accepted. The Catat panel remounts when the URL target changes.
- s12-F1 (low): accepted. Alias import.

Candidate lessons: L355 (export cap). A design that cites a rule ID must read the row (L226, recurred).
