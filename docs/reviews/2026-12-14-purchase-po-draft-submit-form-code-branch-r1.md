# CODE review r1 — purchase PO draft submit form

Reviewer: codex gpt-6-luna medium (read-only), two parallel slices · Commit 7f14bf257 · Roster answer of the user 2026-12-14

## Slice c1 (logic)

Verdict: REVISE
Summary: [Certain] Refactor payload mempertahankan urutan validasi dan pesan utama yang terlihat pada diff. Pemeriksaan hasil PATCH yang hilang belum membandingkan flag yang tidak dikirim, sehingga bisa menerima flag segar yang berbeda dari nilai formulir.

Findings:
- id: F1
  severity: medium
  rule: FD09
  path: apps/web/src/features/purchase/po/components/form/po-financials.ts:72
  evidence: `toChangedFlags` menghilangkan flag yang tidak berubah dari PATCH, tetapi `isFinancialsSaved` hanya membandingkan flag yang ada di request. Jika refetch menunjukkan versi baru dengan charges dan terms sesuai, tetapi flag yang dihilangkan berubah, fungsi tetap menganggap formulir tersimpan. Ini tidak memenuhi BR8 yang mensyaratkan kedua flag sama dengan nilai formulir.
  fix: Sertakan kedua nilai flag formulir dan baseline tersimpan dalam data pembanding, lalu verifikasi keduanya pada draft hasil refetch sebelum melanjutkan.

- id: F2
  severity: low
  rule: FQ01
  path: apps/web/src/test/purchase/po/form/po-financials.test.ts:82
  evidence: Tes konverter mencakup charge FIXED, tetapi tidak mencakup charge PERCENT atau pesan untuk field biaya tidak aktif. Bagian itu dipindahkan ke helper baru, sehingga regresi pada cabang dan pesan tersebut belum terjaga.
  fix: Tambahkan tes konversi PERCENT dan tes pesan persis saat field biaya tidak aktif terisi.

- id: F3
  severity: low
  rule: FQ07
  path: apps/web/src/test/purchase/po/po.service.test.ts:267
  evidence: Tes service memakai `toHaveBeenCalledWith`, yang dapat lolos jika pemanggilan API tambahan terjadi. FQ07 meminta pemeriksaan daftar panggilan lengkap.
  fix: Tegaskan `apiFetchMock.mock.calls` sama dengan satu panggilan PATCH yang diharapkan.

Coverage: AGENTS.md, CLAUDE.md, plan BR1–BR11/AC1–AC17/Design/Tasks, `docs/modules/purchase/flow-simplify/ui.md`, security evidence, plan review r1/r2, diff c1, `frontend-dev-flow/references/rules.md`, skill `frontend-code-review`, `frontend-security-review`, `frontend-testing`, `docs/DESIGN.md`, seluruh berkas sumber non-test yang berubah dalam diff c1, dan seluruh tes berubah dalam diff c1.
Limitations: Tidak menjalankan Git atau tes, sesuai batas baca-saja. Review terbatas pada slice c1; tidak menilai perubahan UI pada slice c2 atau perilaku runtime.
## Slice c2 (UI)

Verdict: REVISE  
Summary: [Certain] Alur utama dan banyak perubahan UI sesuai BR1–BR11. Namun ada masalah pada penanganan hasil PATCH yang tidak pasti, recap yang tidak memakai PO hasil PATCH secara langsung, dan penyajian pilihan PPN.

Findings:
- id: F1
  severity: medium
  rule: DS-M07, BR8
  path: apps/web/src/features/purchase/po/components/actions/financials-sheet.tsx:89
  evidence: Setelah jawaban PATCH hilang, form tetap dapat diedit dan tombol “Batal” dapat menutup sheet. Jika refetch gagal, pesan meminta pengguna memeriksa draf, tetapi status penyimpanan tetap tidak pasti. Pesan “Simpan belum berhasil” juga menyatakan kegagalan sebelum hasil PATCH terkonfirmasi.
  fix: Pertahankan status tidak pasti sampai pengguna memeriksa data. Kunci field dan cegah penutupan tanpa konfirmasi selama status belum pasti; jangan menyebut simpan gagal sebelum terkonfirmasi.

- id: F2
  severity: medium
  rule: BR4, AC6, FQ02
  path: apps/web/src/features/purchase/po/components/po-detail.tsx:317
  evidence: Callback menerima PO hasil PATCH, tetapi mengabaikan argumennya. `SubmitDialog` tetap memakai `po` dari detail query. Tes alur memperbarui mock detail sebelum PATCH selesai, sehingga tidak membuktikan recap memakai respons PATCH jika refetch detail masih mengembalikan versi lama.
  fix: Simpan PO hasil PATCH untuk recap dan kirim PO itu langsung ke `SubmitDialog`. Tambahkan tes yang mempertahankan detail lama setelah PATCH dan memastikan submit memakai versi respons PATCH.

- id: F3
  severity: medium
  rule: BR6
  path: apps/web/src/features/purchase/po/components/actions/submit-financials-recap.tsx:20
  evidence: Recap hanya menampilkan “Non-PPN” ketika `vat_exempt` bernilai `true`. Saat nilainya `false`, recap tidak menyebut pilihan PPN, padahal BR6 meminta pilihan VAT ditampilkan.
  fix: Tampilkan pilihan PPN untuk nilai `false`, dan “Non-PPN” untuk nilai `true`.

- id: F4
  severity: low
  rule: FD08
  path: apps/web/src/features/purchase/po/components/actions/submit-financials-recap.tsx:35
  evidence: Tanggal termin diformat dengan `new Date(...).toLocaleDateString("id-ID")`, bukan helper tanggal bersama yang diwajibkan FD08.
  fix: Gunakan helper tanggal bersama, seperti `formatBusinessDate`, untuk tanggal jatuh tempo.

Coverage: AGENTS.md, CLAUDE.md, plan, delta `ui.md`, security evidence, plan review r1/r2, rules frontend, skill frontend-code-review, skill frontend-security-review, skill frontend-testing, bagian Screen Patterns `docs/DESIGN.md`, berkas UI yang berubah pada diff c2, serta perubahan dan assertion tes yang tampak pada diff c2.  
Limitations: [Certain] Saya hanya memeriksa diff yang disediakan; saya tidak menjalankan Git atau tes, sesuai batasan review. Saya tidak memverifikasi isi commit `7f14bf257` secara terpisah.
## Dispositions (commit b03808b31)
- c1 F1 fixed: `isFinancialsSaved` takes the form flags and compares both; test for the omitted flag.
- c1 F2 fixed: tests for a PERCENT charge and the inactive-field message.
- c1 F3 fixed: the service test asserts the full call list.
- c2 F1 fixed: an unresolved lost answer locks the sheet (fieldset), shows "Periksa Data", asks before closing, and the not-saved note no longer says the save failed.
- c2 F2 fixed: the recap receives the PO of the PATCH response (`recapPo`); the flow test keeps the detail read old.
- c2 F3 fixed: the recap states "Biaya tambahan: belum diisi" and "PPN: belum diisi" when open.
- c2 F4 fixed: the term due date uses `formatBusinessDate`.
