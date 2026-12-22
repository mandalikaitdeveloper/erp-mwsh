# Review — qc special test, PLAN r2

- Reviewed SHA: 5d843efbf (delta from 9ec22e33b)
- Reviewer: codex (Orca 1.4.314, Codex 0.179.0), model gpt-6.3-astra, effort high, detached review worktree `jawfish-review`
- Author: claude-opus-5-5 (this session)
- Verdict: REVISE (3 high, 4 medium)
- Transport: `worker_done`, SHA match, `git status --short` empty before and after

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] Urutan reset, pengujian migrasi, dan pembacaan riwayat masih menghalangi verifikasi per tugas. Rencana juga belum menuntaskan pemulihan aksi Balik dan kepemilikan perubahan dokumen.

Findings:
- id: F1
  severity: high
  rule: D13, L290
  path: docs/plans/2026-12-21-qc-special-test.md:51-54
  evidence: T7 menjalankan sampling-standard.reset.test.ts sebelum T10 mengubah cleanupQcRows. Pengujian itu memanggilnya pada baris 109 dan 157. qc.fixture.ts:58-61 masih menjalankan TRUNCATE qc_sampling_standards tanpa qc_decision_special_tests. FK standard_id pada data.md:54 membuat perintah itu gagal meskipun tabel kosong. T9 mensyaratkan T7 lulus sebelum T10.
  fix: Jalankan probe resetDatabase terisolasi dan typecheck pada T7. Pindahkan kedua berkas uji reset ke T10 setelah kedua reset diperbarui. Gunakan dua uji destruktif terpisah untuk POSTED dan REVERSED karena special_test_id unik.
- id: F5
  severity: high
  rule: D13, T11, AB12, L009
  path: docs/plans/2026-12-21-qc-special-test.md:54
  evidence: T10 meminta setiap pemalsuan AB12 berhasil sebelum migrasi. Skema lama belum memiliki qc_decision_special_tests, qc_issues.special_test_id, atau qc_lots.special_sample_qty (data.md:54-59). INSERT lot dengan special_sample_qty 13 gagal karena kolom belum ada. Kasus itu tidak menguji trigger.
  fix: Gunakan skema lama untuk menguji migrasi data lama. Uji AB12 pada skema hasil migrasi. Dalam skema sementara, nonaktifkan satu guard per kasus untuk membuktikan kegagalan uji. Aktifkan kembali dan periksa nama constraint saat COMMIT.
- id: F8
  severity: medium
  rule: H06, BR13, BR14, feature-plan Task rules 3
  path: docs/plans/2026-12-21-qc-special-test.md:56-57
  evidence: T12 harus membuktikan special_test_position pada riwayat terkunci. incoming.decision.service.ts:216-225 memanggil loadDecisionHistory setelah lock. incoming-decision-rules.shared.ts:14,37 hanya memilih dan memetakan source serta defect_qty. N10 dan daftar berkas baru menugaskan perubahan itu pada T13.
  fix: Pindahkan pengujian riwayat terkunci ke T13 bersama pemetaannya. Pertahankan pengujian detail dan replay di T12.
- id: F12
  severity: medium
  rule: FS12, FQ08, DS-M07
  path: docs/plans/2026-12-21-qc-special-test.md:63,68,173-178
  evidence: N9 masih menyebut “among them” dan hanya menamai QC_SPECIAL_SAMPLE_LOT_DECIDED. ui.md:202-207 meminta daftar kode Balik. issue.service.ts:506-518 juga memeriksa status, versi, dan dependensi setelah replay. T19 mengaitkan skenario kirim ulang dengan set-special-default. T24 hanya memeriksa penyimpanan percobaan dan penolakan pasti untuk Balik. QCReasonDialog saat ini mereset alasan saat dibuka dan hanya menerima onSubmit (qc-reason-dialog.tsx:37-46,58-65).
  fix: Daftarkan kode yang terbukti hanya muncul setelah replay kedua. Tetapkan dialog yang mendukung pemulihan di T24. Uji khusus Balik untuk replay identik, 429, 422 generik, konflik kunci, pergantian identitas saat offline, dan pemberitahuan pada halaman setelah pemuatan ulang gagal.
- id: F15
  severity: medium
  rule: L217, L268, AC29, AC31
  path: docs/plans/2026-12-21-qc-special-test.md:57,68
  evidence: T13 hanya menyebut 422 untuk AC29. Hasil 26 diterima diuji di shared dan FE, sedangkan README.md:226 meminta penyimpanan melalui API. Untuk daftar AC31, T24 menguji kode lot dan tanda “Uji khusus”. Nilai 13 pada kolom Keluar berasal dari summary.issued_qty (issue-list-table.tsx:71). Nilai salah tetap lolos kedua pemeriksaan tersebut.
  fix: Tambahkan kasus API yang menyimpan 26 dari 30 setelah penolakan 39. Periksa angka 13 pada baris Goods Issue yang sama di uji daftar T24.
- id: F18
  severity: medium
  rule: docs/team.md:288-291, feature-plan Ownership rules
  path: docs/plans/2026-12-21-qc-special-test.md:71,170-172
  evidence: T27 mewajibkan pencarian “Planned change” tanpa hasil dan membatasi ARC pada kolom Status. Kesembilan penunjuk berada di kolom Rule. Kolom Status sudah berisi implemented (final-decision/README.md:212,225-230,266 dan lot-inspection/README.md:278,292,307,310). ARC tidak dapat meluluskan verifikasi itu dengan hak tulis yang diberikan.
  fix: Minta SA memindahkan penunjuk ke kolom Status sekarang. Pertahankan status aturan lama dan beri penunjuk status terpisah yang dapat diubah ARC saat T27.
- id: F21
  severity: high
  rule: outside delta, backend-database:94-95, D01
  path: docs/plans/2026-12-21-qc-special-test.md:50,128-133
  evidence: T6 dan N1 menempatkan penambahan SPECIAL_DEFAULT_SET dan CHECK yang memakainya dalam satu migration.sql. CHECK saat ini membandingkan CASE event_type dengan literal enum (20261210090100_qc_sampling_standard_simplify/migration.sql:271-280). PostgreSQL menolak pemakaian nilai enum baru dalam transaksi penambahannya. Preseden qc-sampling-standard.migration.test.ts:184-187 menjalankan dua migrasi terpisah untuk alasan ini.
  fix: Pertahankan satu commit T6. Pisahkan migrasi penambahan enum dari migrasi CHECK dan trigger berikutnya. Terapkan keduanya berurutan di T10.

Fixed check: F1 not fixed (T7 bergantung pada reset T10). F2 fixed. F3 fixed. F4 fixed. F5 not fixed (AB12 memerlukan kolom baru). F6 fixed. F7 fixed. F8 not fixed (uji T12 mendahului pemetaan T13). F9 fixed. F10 fixed. F11 fixed. F12 not fixed (daftar kode dan pengujian Balik belum lengkap). F13 fixed. F14 fixed. F15 not fixed (AC29 API positif dan kuantitas daftar AC31). F16 fixed. F17 fixed. F18 not fixed (penunjuk di luar kolom Status). F19 fixed. F20 fixed.
Coverage: [Certain] HEAD 5d843efbf. Delta tersimpan identik dengan git diff 9ec22e33b..5d843efbf untuk jalur yang diminta. Saya memeriksa disposisi F1–F20, perubahan API, alur, UI, kedua README, dependensi tugas, kepemilikan, serah terima, dan pemetaan AC serta AB. Saya mencocokkan klaim dengan aturan PLAN, katalog BE dan FE, DESIGN, kebijakan pengujian, reset, migrasi, layanan, hook, komponen, dan konfigurasi pengujian terkait.
Limitations: [Certain] Tinjauan statis terbatas pada delta dan referensi yang relevan. Saya tidak mengubah berkas atau menjalankan pengujian, gate, maupun browser. Perilaku implementasi baru belum dapat diamati.

## Dispositions

| Finding | Disposition |
|---|---|
| F1 | accepted — T7 runs an isolated probe of `resetDatabase` with two destructive tests and `test:migration`; the reset test files move to T10 after `qc.fixture.ts` changes; T9 lists `qc.fixture.ts` as the caller that fails until T10 |
| F5 | accepted — N11 and T10: the old schema proves the data migration only; AB12 runs on the migrated schema with its constraint name, and the RED proof is a scratch schema with one guard disabled (L009) |
| F8 | accepted — the locked history read moves to T13 with its mapping; T12 keeps detail and replay |
| F12 | accepted — N9 lists the post-replay codes (`QC_STATE_INVALID`, `STALE_VERSION`, `QC_DOWNSTREAM_EXISTS`, `QC_SPECIAL_SAMPLE_LOT_DECIDED`); T24 adds recovery props to `QCReasonDialog`, keeps its other caller, and tests the Balik recovery paths; T19 tests the hook |
| F15 | accepted — T13: 39 refused, then 26 of 30 saves through the API; T24: 13 in the column Keluar of the same list row |
| F18 | accepted — SA moved the nine pointers into the Status cells now (`implemented; planned change: ...`); T27 changes only `planned change:` to `changed by:` |
| F21 | accepted — T6 and N1: two migrations in the one contract commit, the enum value alone first; T10 applies both in order |
