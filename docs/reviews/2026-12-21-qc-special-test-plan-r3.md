# Review — qc special test, PLAN r3

- Reviewed SHA: 7e509b044 (delta from 5d843efbf)
- Reviewer: codex (Orca 1.4.314, Codex 0.179.0), model gpt-6.3-astra, effort high, detached review worktree `jawfish-review`
- Author: claude-opus-5-5 (this session)
- Verdict: REVISE (2 medium)
- Transport: `worker_done`, SHA match, `git status --short` empty before and after

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] Lima temuan selesai. N1 masih memberi dua urutan migrasi yang bertentangan. Verifikasi Balik belum membuktikan seluruh perilaku hook yang diwajibkan FQ08.

Findings:
- id: F12
  severity: medium
  rule: FQ03, FQ08, FS12, DS-M07
  path: docs/plans/2026-12-21-qc-special-test.md:63,68,176-184
  evidence: N9 sudah mencantumkan empat kode. T19 membatasi uji logika Balik pada replay, kode N9, 429, dan konflik kunci. T24 menempatkan pergantian identitas saat offline dan 422 generik dalam uji UI. issue-detail.test.tsx:18-25 mengganti modul hook dengan mock sesuai FQ03. Uji itu tetap bisa lulus jika hook mengirim permintaan setelah identitas berubah. Penolakan awal yang membuka kembali formulir juga belum diuji.
  fix: Uji hook Balik di T19 dengan mock layanan. Tambahkan penolakan awal, 422 generik saat kirim ulang, pergantian identitas saat offline tanpa panggilan tambahan, dan kegagalan pemuatan ulang setelah sukses. Di T24, periksa dialog tertutup, pemberitahuan pada halaman, dan tombol Muat Ulang.
- id: F21
  severity: medium
  rule: D01, L072, backend-database:94-95
  path: docs/plans/2026-12-21-qc-special-test.md:50,128-136
  evidence: T6 menempatkan enum di folder pertama. N1 meminta Prisma membuat folder kedua sekaligus menyatakan “the hand-made folder gets the later timestamp”. Dengan satu pemanggilan Prisma, folder enum yang dibuat manual akan berada setelah CHECK jika mengikuti petunjuk terakhir. CHECK memakai nilai enum yang belum tersedia. Preseden qc-sampling-standard.migration.test.ts:184-187 menjalankan enum lebih dahulu.
  fix: Buat satu migrasi dengan Prisma memakai nama qc_special_test_event. Sisakan hanya ALTER TYPE di sana. Pindahkan SQL lainnya ke folder manual qc_special_test dengan waktu lebih akhir. Tambahkan CHECK dan trigger di folder kedua sebelum menjalankan deploy.

Fixed check: F1 fixed (probe T7 terpisah, kedua uji reset di T10). F5 fixed (AB12 pada skema hasil migrasi, pembuktian RED pada skema sementara). F8 fixed (pembacaan terkunci dan pemetaan di T13). F12 not fixed (uji hook belum lengkap). F15 fixed (T13 menerima 26 setelah menolak 39, T24 memeriksa Keluar 13 pada baris yang sama). F18 fixed (sembilan penunjuk di kolom Status). F21 not fixed (urutan pembuatan folder di N1 bertentangan dengan T6).
Coverage: [Certain] HEAD 7e509b044. Delta tersimpan identik dengan git diff 5d843efbf..7e509b044 pada jalur yang diminta. Saya memeriksa tujuh disposisi, perubahan tugas dan catatan, dua README, kepemilikan, serah terima, serta aturan PLAN, BE, FE, DESIGN, dan pengujian. Saya mencocokkan perubahan dengan kode reset, migrasi, riwayat keputusan, layanan Balik, hook, dialog, tabel, dan konfigurasi pengujian.
Limitations: [Certain] Tinjauan statis terbatas pada delta dan referensi terkait. Sesuai instruksi, saya tidak mengubah berkas atau menjalankan pengujian, gate, maupun browser.

## Dispositions

| Finding | Disposition |
|---|---|
| F12 | accepted — T19 tests every Balik hook path with a mocked service (first-send refusal, generic 422, offline identity change without a call, failed reload after success); T24 keeps only the screen states (read-only dialog, closed dialog with the page notice and "Muat Ulang") |
| F21 | accepted — N1 and T6: Prisma creates `qc_special_test_event` once; only the `ALTER TYPE` stays there; every other statement moves to the hand-made `qc_special_test` folder with a later timestamp, completed before any deploy |
