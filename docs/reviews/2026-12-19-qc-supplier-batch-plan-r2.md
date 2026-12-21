# PLAN review r2 — QC supplier batch

- Reviewed SHA: 1444db35e
- Reviewer: codex (Orca worker), model gpt-6.3-astra, effort high
- Author: Claude Code (claude:opus-5.5)
- Orca dispatch: ctx_d38816d8fb2f, run run_eb8cca34a0fd

## Reply

Verdict: REVISE
Summary: [Certain] T4 tetap aditif dan mendahului kedua jalur implementasi, tetapi pengujian migrasi O4 akan gagal sebelum T8 dapat memperbaikinya. Rujukan QA belum mencakup seluruh ruang lingkup dan beberapa verifikasi masih bisa lolos dengan perilaku yang salah.

Findings:
- id: F1
  severity: high
  rule: L148, L483, orchestrator O4–O5
  path: docs/plans/2026-12-19-qc-supplier-batch.md:42,46,116–120
  evidence: N3 menambahkan tabel keenam pada qc_inspection_lines_frozen_guard. apps/api/src/test/migration/qc-lot-quality.migration.test.ts:349–352 masih mengharapkan tepat lima tabel sampai T8. O4 mewajibkan test:migration setelah deploy sebelum commit kontrak (.agents/skills/orchestrator/SKILL.md:124–133). O5 juga sudah melakukan deploy ke basis data tes BE sebelum T8 (references/worktree-env.md:33–35). Urutan RED yang dijanjikan T8 tidak tersedia.
  fix: Gunakan fungsi trigger tersendiri untuk I14 dan uji ikatannya di T8, atau atur perubahan tes kompatibilitas milik BE sebelum O4. Pertahankan test:migration pada T4. Buktikan kondisi sebelum dan sesudah migrasi di skema sementara berisi data lama. Jalankan tes katalog pada basis data yang sudah dimigrasikan.

- id: F2
  severity: medium
  rule: L477, L228, feature-plan steps 9–10, flow §6.2–6.3
  path: docs/plans/2026-12-19-qc-supplier-batch.md:42–45,58–60,173–180,200–203
  evidence: T5 langsung menuju T4. Tidak ada tugas pencatatan persetujuan atau pengecualian dengan status planned dan Next ARC sebelum kontrak. PRD masih designed di docs/prd/README.md:128. T7 baru menulis contract-locked setelah T6. Baris contract dan docs sama-sama memberi hak tulis docs/prd/README.md. O5 dan docs/team.md:344 menetapkan fork pada SHA kontrak. Mengikuti aturan itu tanpa mengambil T6 akan meninggalkan reset lama pada BE.
  fix: Pertahankan pengecualian pengguna. Tambahkan tugas administrasi ARC sebelum T4 untuk mencatatnya dan memperbarui PRD. Berikan PRD hanya kepada pemilik rencana pada cabang utama fitur. Catat contract-locked pada commit kontrak. Buat worktree dari SHA itu dan lakukan fast-forward ke commit T6 serta perubahan Fast sebelum baseline. Lihat docs/lessons/L477-task-row-for-status-commits.md.

- id: F3
  severity: medium
  rule: feature-plan Checklist, L007, docs/qa/README.md:18–32,38–53
  path: docs/plans/2026-12-19-qc-supplier-batch.md:62–63,198–199
  evidence: T24 dan T25 meminta penyalinan AC1–AC50 serta BR1–BR40. docs/qa/2026-12-17-qc-final-decision.md:8,80–97 hanya menyatakan AC1–AC34 dan BR1–BR25. Tabel WB berakhir pada BR24. BB37 di baris 74 menerima Packing List tanpa Surat Jalan, sedangkan README.md:266 sekarang mewajibkan penolakan. BB17 di baris 54 juga masih memakai 970 dan dua sampel, berbeda dari README.md:250,252.
  fix: Turunkan semua kasus dari README saat ini. Tambahkan AC35–AC50 dan BR25–BR40 yang tidak tersedia di tabel lama. Perbarui skenario lama yang berubah dan prasyarat batch. Catat bukti black box baru serta lokasi dan nama tes white box pada commit akhir.

- id: F4
  severity: medium
  rule: AC59, AB20, T02, T11, L471
  path: docs/plans/2026-12-19-qc-supplier-batch.md:49,97–99
  evidence: AC59 hanya meminta 422 dan stok tetap. apps/api/src/test/qc/incoming/incoming.decision-body.fixture.ts:23–26 mengisi total_reject_qty dengan 0. packages/shared/src/qc/incoming/incoming-decision.schema.ts:93–95 menolak nilai itu untuk REJECT_LOT sebelum pemeriksaan batch. Tes dapat lolos tanpa I16. incoming.decision-hold.test.ts:37–38 memanggil layanan langsung.
  fix: Kirim multipart valid melalui sendDecision tanpa total_reject_qty atau baris cacat. Pastikan 422 QC_SUPPLIER_BATCH_REQUIRED menyebut kode lot dan Ubah Terima Fisik. Ulangi setelah pengisian batch dan buktikan penolakan lot berhasil. Di T17, verifikasi isi Alert, isian tetap, pemuatan ulang dan tindakan lain tetap tersedia setelah 422.

- id: F5
  severity: medium
  rule: T01, T07, T08, S11, L475, AB18, AB21
  path: docs/plans/2026-12-19-qc-supplier-batch.md:47,94,101,123–131
  evidence: T9 menghapus kasus semua baris tidak berubah. Baris 94 hanya menguji satu baris tetap dalam pertukaran yang berhasil. api.md:96–97 mewajibkan 400 QC_SUPPLIER_BATCH_UNCHANGED pada lots. Daftar balapan T9 juga tidak menyebut kunci yang sama pada Incoming atau akun berbeda seperti README.md:321. N5 menjelaskan urutan penguncian, tanpa cara membuktikan permintaan kedua benar-benar menunggu.
  fix: Tambahkan kasus tanpa perubahan dengan nol efek. Pisahkan konflik lintas slug, isolasi akun, perubahan expected_supplier_batch dan perubahan nilai baru. Gunakan holdLock dan waitForLockWaiters dari apps/api/src/test/fixtures/race.ts:24–29 untuk membuktikan urutan, jawaban replay pertama, serta jumlah riwayat dan audit.

- id: F6
  severity: medium
  rule: FS10, FS12, FQ08, FD05, DS-M07
  path: docs/plans/2026-12-19-qc-supplier-batch.md:52–53,158–162
  evidence: T14 menempatkan tutup dan buka ulang hanya di test:logic sebelum halaman dan dialog dibuat pada T15. T15 tidak menguji perpindahan status ke halaman. apps/web/src/features/qc/use.qc-command.ts:19–20,51–61 memerlukan refreshQueryKeys untuk status refresh. incoming/incoming.service.ts:23–24 tidak meneruskan isCurrent atau throwOnUnknownOutcome. Hook dapat lulus sementara dialog kehilangan percobaan saat ditutup.
  fix: Di T14 pastikan PATCH memakai isCurrent dan throwOnUnknownOutcome, serta refresh detail sesuai scope dan invalidasi cache. Gunakan pola use.lot-command-recovery.ts:30–50. Di T15 uji halaman dengan dialog nyata, tutup saat hasil belum pasti, buka ulang hanya baca, kirim ulang dengan kunci dan isi sama, lalu periksa satu toast dan pemberitahuan saat refresh gagal.

- id: F7
  severity: medium
  rule: L217, L268, L471, AC51, AC53, AC55, AC57, AC58
  path: docs/plans/2026-12-19-qc-supplier-batch.md:53–54,73–96,163–167
  evidence: T15 dan T16 belum memberi kasus tampilan untuk teks sel Batch belum diisi, langkah Batch supplier belum diisi, item Tidak datang tanpa gudang, atau lokasi per lot (ui.md:59–60,117–118). AC55 menaruh akun dan waktu hanya pada API. AC57 tidak menentukan teks duplikat. AC58 dapat lulus dengan lot yang sejak awal bernilai B-2412 tanpa perubahan atau transfer dari QC_WAREHOUSE (README.md:292).
  fix: Tambahkan kasus render untuk tiap nilai dan varian lokasi, akun dan waktu pada Riwayat, serta pesan persis Item PO dan batch supplier tidak boleh duplikat. Untuk AC58 mulai dari B-2411 di QC_WAREHOUSE dengan tujuan, ubah melalui PATCH, putuskan Total Good positif dan periksa dokumen hasilnya.

- id: F8
  severity: medium
  rule: D09, T09, L473
  path: docs/plans/2026-12-19-qc-supplier-batch.md:49,148–150
  evidence: T11 meminta satu pembacaan riwayat untuk 1 dan 30 lot menggunakan statements.ts. apps/api/src/test/fixtures/statements.ts:5–10 hanya mengembalikan jumlah seluruh pernyataan. Dua pembacaan riwayat tetap untuk kedua ukuran akan lolos perbandingan tersebut.
  fix: Tetap bandingkan jumlah total. Tambahkan pengamatan SQL lokal pada tes T11 untuk menghitung tepat satu SELECT atas qc_lot_batch_changes per detail. Verifikasi identitas dan urutan hasil sebelum membandingkan jumlah.

- id: F9
  severity: low
  rule: L227, L229
  path: docs/plans/2026-12-19-qc-supplier-batch.md:116–120,136–138,151–154
  evidence: N3 masih mendahulukan migrasi usulan sebelum bukti kode sekarang. N8 mengaitkan incoming.final-decision dengan seedSampledLot, padahal incoming.final-decision.test.ts:40–42 memanggil seedPlanIncoming langsung. N11 menyebut semua pemanggil tidak berubah, tetapi T14 mengubah use.incoming-decide.test.tsx.
  fix: Mulai N3 dengan trigger dan daftar tabel saat ini. Bedakan jalur seed langsung dan tidak langsung. Nyatakan bahwa tanda tangan pemanggilan tetap sama dan T14 menambah kasus tes.

- id: F10
  severity: low
  rule: E01–E03, A08, H04, FF01–FF02, FS01, FQ08, L024
  path: docs/plans/2026-12-19-qc-supplier-batch.md:47–49,52–53
  evidence: T9 mengubah prisma-errors.ts tanpa aturan pemetaan kesalahan yang disebut SOP README.md:339. T11 memetakan respons riwayat tanpa H04. FF01 ada pada T14 yang membuat layanan dan hook, tetapi tidak pada T15 yang membuat formulir dan kontrol akses. T10 langsung menjalankan pemeriksaan tipe web setelah perubahan rute meskipun worktree-env.md:37–42 meminta build API ulang.
  fix: Cantumkan A08 dan E01–E03 di T9, H04 di T11, serta FF01–FF02, FS01, FS12 dan FQ08 di T15. Jalankan bun run --cwd apps/api build sebelum pemeriksaan tipe web T10 agar rpc.d.ts mencerminkan rute baru.

Coverage: Memeriksa 1444db35e, seluruh rencana T1–T27, N1–N13, perubahan sejak 53ed05651 dan disposisi F1–F17. Memeriksa AGENTS.md, CLAUDE.md, flow §5–7, feature-plan beserta templat dan daftar pemeriksaan, aturan BE dan FE, kepemilikan tim, konteks eksekusi, ledger, serta README, SOP, UI, API, data dan flow untuk BR41–BR47, AC51–AC59 dan AB16–AB22. Menelusuri pemanggil keputusan, fixture QC dan purchase, reset dan skrip penghapusan lot, daftar constraint dan trigger, skema penerimaan, settleMutation, useIncomingDecide, serta penanganan tipe web. Tidak ditemukan berkas tambahan yang perlu diubah tanpa pemilik. Globs web cocok. Fixture tracking, penghapusan lot terisolasi dalam tes migrasi, skrip release dan data golden tidak memerlukan perubahan.
Limitations: Tinjauan statis pada SHA yang diminta. Worktree tidak memiliki indeks CodeGraph sehingga penelusuran memakai pencarian teks dan pembacaan berkas. Tidak melakukan fetch, perubahan berkas, tes atau gate.

## Dispositions (author, 2026-12-19)

| Finding | Disposition | Change |
|---|---|---|
| F1 | accepted (first option) | I14 gets its own trigger function `qc_lot_batch_changes_frozen_guard` (`data.md` I14 says so now), so the exact list of `qc-lot-quality.migration.test.ts:349-352` and the `test:migration` run of T4 stay green. T8 runs the real SQL on a scratch schema with old rows and checks the catalog on the migrated test database; it no longer claims a RED before deploy |
| F2 | accepted | New T28 records the start-bundle waiver and sets the PRD row `planned`, `Next: ARC` before the lock. The T4 commit sets `contract-locked` and is the Contract and Fork SHA; T6 and the T7 metadata commit reach the worktrees by a fast-forward (N14). The PRD file is outside every track row |
| F3 | accepted | T24, T25, and Execution Context derive every case from the present README; a 2026-12-17 row (AC1–AC34, BR1–BR24) is reused only when its text is unchanged; BB17 and BB37 are rewritten |
| F4 | accepted | AC map AC59: a valid multipart `REJECT_LOT` through `sendDecision` without `total_reject_qty`, then the same body after the batch; T17 checks the `Alert`, the entries, the reload, and the other actions after a 422 |
| F5 | accepted | T9: the all-unchanged case; each key conflict as its own case; races with `holdLock` and `waitForLockWaiters` and exact counts |
| F6 | accepted | N12 and T14: PATCH with `isCurrent` and `throwOnUnknownOutcome`, the hook wraps `useLotCommandRecovery`; T15 has the page cases with the real dialog |
| F7 | accepted | AC map: cell text, step box text, "Tidak datang", the place variants, account and time in "Riwayat", the exact duplicate message, and the AC58 path from "B-2411" in `QC_WAREHOUSE` |
| F8 | accepted | T11: identity and order first, then `statementsOf`, and a local spy that counts one `qc_lot_batch_changes` statement per detail read |
| F9 | accepted | N3 starts with the present trigger and list; N8 splits direct and indirect seed callers; N11 says the signature stays and T14 adds cases |
| F10 | accepted | Rules A08 and E01–E03 on T9, H04 on T11, FF01, FF02, FS01, FS12, FQ08 on T15; T10 runs the API build before the web type check |
