# PLAN review r3 — QC supplier batch

- Reviewed SHA: df0b4fe52
- Reviewer: codex (Orca worker), model gpt-6.3-astra, effort high
- Author: Claude Code (claude:opus-5.5)
- Orca dispatch: ctx_e090d48d05e0, run run_eb8cca34a0fd

## Reply

Verdict: REVISE
Summary: [Certain] Kontrak T4 tetap aditif dan mendahului BE serta FE. Perubahan r2 memisahkan trigger I14, tetapi perintah migrasi T4 dan urutan serah terima pertama masih bermasalah. Semua BR, AC, dan AB yang diminta sudah dipetakan, dengan celah verifikasi berikut.

Findings:
- id: F1
  severity: medium
  rule: feature-plan Task rules (Depends, Verification), L477
  path: docs/plans/2026-12-19-qc-supplier-batch.md:46,59–60
  evidence: T20 menyatakan bahwa ARC langsung menggabungkan jalur pertama. Depends hanya berisi T13, dan T7 meminta ARC menunggu T13 dan T19. Jika FE menyerahkan T19 lebih dulu, ARC belum bisa mencatat serah terima FE dan memperbarui Next. T20 juga hanya menyebut “The type check of the merged app”.
  fix: Jadikan T7 prasyarat T20 dan syaratkan serah terima pertama dari T13 atau T19. Akhiri jeda ARC saat itu. Cantumkan bun run --cwd apps/api typecheck untuk BE dan bun run --cwd apps/web typecheck untuk FE. Pertahankan ketiga dependensi T21. Lihat docs/plans/2026-12-04-qc-sampling-standard.md:114,136–137.
- id: F2
  severity: medium
  rule: orchestrator O4, L120, L247
  path: docs/plans/2026-12-19-qc-supplier-batch.md:44
  evidence: T4 mengarahkan eksekutor menjalankan “bun run --cwd apps/api test:migration” dari apps/api. Jalur relatif itu menunjuk apps/api/apps/api, yang tidak ada. .agents/skills/orchestrator/SKILL.md:126–131 menjalankan bun run test:migration dari apps/api.
  fix: Gunakan bun run test:migration dari apps/api. Nyatakan bahwa gate shared, parity, dan kedua pemeriksaan tipe berikutnya berjalan dari akar repositori.
- id: F3
  severity: medium
  rule: L483, D02, D13
  path: docs/plans/2026-12-19-qc-supplier-batch.md:44,47,120–126
  evidence: T8 hanya meminta “valid rows pass”. Migrasi yang mengosongkan batch valid setelah pemeriksaan awal tetap bisa lolos. docs/modules/qc/final-decision/data.md:78–81 mewajibkan data lama tetap utuh dan indeks (lot_id, changed_at). Pemeriksaan katalog T8 hanya mencari indeks unik dan dua trigger. Aturan D02 belum tercantum pada T4.
  fix: Bandingkan seluruh baris lama berdasarkan id sebelum dan sesudah SQL, termasuk batch NULL dan terisi. Gunakan pola apps/api/src/test/migration/qc-lot-quality.migration.test.ts:110–117,163–164. Tambahkan D02 pada T4 dan periksa urutan kolom indeks riwayat pada T8.
- id: F4
  severity: medium
  rule: FS12, FQ08, DS-M07, L472
  path: docs/plans/2026-12-19-qc-supplier-batch.md:54,95,165–172
  evidence: T15 menguji buka ulang tanpa perubahan status lot. Misalnya, jawaban PATCH hilang lalu pengguna lain memutuskan lot terakhir. Setelah Periksa Data, AC56 menyembunyikan Ubah Terima Fisik. Tanpa tindakan pemulihan di halaman, pengguna kehilangan akses ke Kirim Ulang. N12 hanya menambahkan pending. apps/web/src/features/qc/incoming/components/incoming-detail.tsx:90–100,165–172 memisahkan penguncian tindakan dan pemberitahuan dari pending.
  fix: Tambahkan kasus halaman T15 sesuai docs/modules/qc/lot-inspection/ui.md:344–351 dan final-decision/ui.md:121–122. Tutup dialog, klik Periksa Data, lalu kembalikan detail tanpa lot terbuka. Pastikan tombol edit hilang, pemberitahuan tetap tersedia, dan tindakan tulis lain terkunci. Kirim Ulang dari halaman harus memakai kunci dan isi semula sampai hasil pasti.
- id: F5
  severity: medium
  rule: T01, L471
  path: docs/plans/2026-12-19-qc-supplier-batch.md:48–49,129–132
  evidence: T9 dan T10 menguji lot tertutup serta lot milik Incoming lain. Keduanya tidak menguji Incoming yang belum diterima atau sudah dibatalkan. docs/modules/qc/final-decision/flow.md:83–87 mensyaratkan pemeriksaan status sebelum pencarian lot. Jika pemeriksaan hilang, pencarian bisa menghasilkan 404 sehingga semua kasus yang tertulis tetap lolos.
  fix: Tambahkan dua kasus T9 untuk AWAITING_RECEIPT dan CANCELLED dengan akun berizin serta kunci baru. Pastikan 400 QC_STATE_INVALID sebelum pencarian lot dan tanpa perubahan data, riwayat, atau audit. Lihat apps/api/src/modules/application/qc/incoming/internal/incoming-lock.shared.ts:77–82.
- id: F6
  severity: low
  rule: feature-plan Task rules (REQUIRED SKILL), flow §7
  path: docs/plans/2026-12-19-qc-supplier-batch.md:51,57,195–197
  evidence: T12 dan T18 menempatkan baris self-review BE dan FE dalam worker_done. .agents/skills/feature-plan/SKILL.md:115 menugaskan self-review dan hand-off kepada sesi pemegang posisi. Baris 195–197 menyebut orkestrator memegang semua posisi, tetapi hanya menyalin laporan pekerja.
  fix: Pisahkan bukti keamanan yang dikirim pekerja dari self-review. Nyatakan bahwa sesi pemegang posisi memeriksa bukti dan mencatat sendiri hasil T12 dan T18 sebelum serah terima.

Coverage: Memeriksa df0b4fe52, seluruh rencana T1–T28, N1–N14, tabel kepemilikan, dependensi, Execution Context, ledger, delta 1444db35e..df0b4fe52, disposisi r1 F1–F17 dan r2 F1–F10. Memeriksa AGENTS.md, CLAUDE.md, flow §5–7, docs/team.md, feature-plan, templat, plan-checks, katalog BE/FE, O4–O7, dan aturan QA. Mencocokkan README, SOP, ui.md, api.md, data.md, flow.md, BR41–BR47, setiap klausa AC51–AC59, AB16–AB22, dan I12–I17. Memeriksa skrip paket, glob Vitest, pemanggil keputusan, fixture QC dan purchase, golden, reset, skrip penghapusan lot, daftar constraint dan trigger, skema penerimaan, penyempitan tipe web, settleMutation, dan useIncomingDecide. Tidak ditemukan berkas tambahan yang memerlukan perubahan tanpa pemilik. Glob tes web cocok. Penghapusan terisolasi dalam tes migrasi dan fixture tracking tidak membuat riwayat batch.
Limitations: Tinjauan statis pada SHA yang diminta. Worktree tidak memiliki indeks CodeGraph, sehingga saya menelusuri pemanggil dengan pencarian teks dan pembacaan berkas. Saya tidak melakukan fetch, mengubah berkas, menjalankan tes, atau menjalankan gate.

## Dispositions (author, 2026-12-19)

| Finding | Disposition | Change |
|---|---|---|
| F1 | accepted | T20 depends on T7 and runs at the first of T13 or T19; it ends the ARC pause of T7. Type check per merged track. T21 keeps T13, T19, T20 |
| F2 | accepted | T4 runs `bun run test:migration` from `apps/api`; the shared gate, parity, and type check run from the repo root |
| F3 | accepted | D02 on T4. T8 compares every old row by id before and after the SQL (NULL and set batches) and checks the column order of the history index |
| F4 | accepted | T15 adds the lost-answer case whose recheck shows no open lot: the button is gone, the `Alert` with "Kirim Ulang" stays, other writes stay locked, the resend keeps the first key and body. N12 joins the attempt to `locked` |
| F5 | accepted | T9 adds `AWAITING_RECEIPT` and `CANCELLED`: 400 `QC_STATE_INVALID` before the lot lookup, with no effect |
| F6 | accepted | T12 and T18: the worker writes the security evidence; the holder's session checks it and writes the self-review row itself. The ownership text says so |
