# PLAN review r30 — Recommendation approval

- Reviewed commit: 6db2da4c8e (delta 55ff05bcdb..6db2da4c8e)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
  (P1 contract, basis, fork, merges, integration, QA; P2 be-core; P3 be-approve and be-cancel; P4 be-legacy and FE)
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-opus-5-5), Orca worker ctx_abf03df84cad (dispatch ctx_550f3e86e298)
- Verdict: APPROVED (all four slices; 0 high, 0 medium, 12 low)
- Round: 30; the user lifted the cap at r5 and chose to continue at r13 ("Keep going until APPROVED")
- Review checkout: detached scratch checkout at 6db2da4c8e; `git status --short` empty before and after

## Slice P1

Verdict: APPROVED  
Summary: **[Certain]** Delta kontrak memperbaiki kedua `CHECK`, membungkus Migration B dalam transaksi eksplisit, dan mempertahankan `skipped[].rows` saat parsing preview. Tidak ada temuan high atau medium dalam cakupan P1. Plan mencatat lima trek aktif setelah `be-cancel` dipindahkan ke cabang D9.

Round 29 findings now in this slice:
- P1-R29-F1: fixed — Delta kontrak memakai `IS NOT DISTINCT FROM 'REJECTED'`, sehingga `end_reason = NULL` dengan `end_note = 'abc'` ditolak.
- P1-R29-F2, P3-R29-F2: fixed — Ketiga cabang scope memakai `IS NOT DISTINCT FROM`, sehingga scope kosong dengan grup atau Projection terisi ditolak.
- P1-R29-F3: partly fixed — Migration B memiliki `BEGIN` dan `COMMIT`. Bukti rollback masih perlu menyamakan cara tes menjalankan SQL dan mencatat kegagalan dengan cara kerja Prisma.
- P1-R29-F4, P2-R29-F3, P3-R29-F3, P4-R29-F3: fixed — T17 menyerahkan SHA `be-basis` yang disetujui. T23 menggabungkan kedua basis dan memeriksa bahwa kedua SHA hasil review adalah leluhur Fork SHA.
- P1-R29-F5: fixed — T85 mencakup T95 dan kedua bukti mutasi detail PO.
- P3-R29-F1: fixed — DTO preview memakai `RecommendationItemRowSchema` untuk `skipped[].rows`. T35 memeriksa empat field item setelah parsing.
- P4-R29-F1: fixed — Ownership `fe-basis` memberi izin tulis untuk deklarasi `ProdevDetailSearch` dan mencatat dua pembacanya sebagai input baca-saja.
- P4-R29-F4: fixed — Daftar tugas BE dan N17 mencantumkan T95 beserta bukti detail PO gabungan dan regresi amend.
- PS: partly fixed — Graf dengan 87 tugas aktif dan 135 edge bebas siklus dan dependensi antartrek paralel. Pencatatan SHA dan ownership tes masih perlu diselaraskan.

Findings:
- id: P1-R30-F1
  severity: low
  rule: D11
  path: docs/plans/2026-12-24-recommendation-approval.md:176
  evidence: T49 mengharapkan tidak ada baris B di `_prisma_migrations` setelah gagal. Prisma menyimpan catatan kegagalan. Tes kontrak mengirim seluruh file lewat satu `runner.query()`, sehingga rollback bisa terjadi karena transaksi implisit PostgreSQL sekalipun wrapper dihapus. Asersi terpisah memang memeriksa wrapper. [Dokumentasi Prisma tentang migrasi gagal](https://www.prisma.io/docs/orm/v7/prisma-migrate/workflows/patching-and-hotfixing#failed-migration), [Kode engine Prisma yang dipin](https://raw.githubusercontent.com/prisma/prisma-engines/e922089b7d7502aff4249d5da3420f6fa55fc6ad/schema-engine/connectors/sql-schema-connector/src/flavour/postgres/connector/native/mod.rs#L132)
  fix: Jalankan skenario gagal melalui `migrate deploy` pada klon rehearsal. Periksa perubahan B sudah di-rollback dan catatan B berstatus gagal. Pertahankan asersi wrapper.
- id: P1-R30-F2
  severity: low
  rule: O7, Flow §6.2
  path: docs/plans/2026-12-24-recommendation-approval.md:150
  evidence: T23 menggabungkan `fe-basis` lewat nama branch. Jika ada commit baru setelah T22, pemeriksaan leluhur tetap lolos dan commit baru ikut masuk. Execution Context juga masih menunjuk `9f19a4806e` sebagai basis FE tanpa mencatat SHA perbaikan SF2.
  fix: Gabungkan kedua SHA basis yang disetujui secara langsung. Catat SHA kontrak SF2 dan periksa bahwa SHA itu menjadi leluhur Fork SHA. Jalankan ulang typecheck FE pada kontrak yang diperbarui.
- id: P1-R30-F3
  severity: low
  rule: N14, Flow §6.3
  path: docs/plans/2026-12-24-recommendation-approval.md:497
  evidence: Delta kontrak menambah tes ke `recommendation-sign-off.migration.test.ts`, yang plan tetapkan sebagai milik `be-basis`. T6 dan ledger SF2 mencatat perubahan SQL dan DTO tanpa mencatat hand-off untuk perubahan tes itu.
  fix: Kaitkan commit tes tersebut dengan T10 dan ledger `be-basis`. Catat hand-off ARC ke BE untuk perubahan yang sudah masuk di worktree bersama.

Coverage: Delta plan dan kontrak, disposisi r29, pemetaan bukti yang terdampak, basis dan fork, ownership fungsi, urutan merge, bukti integrasi dan mutasi, rehearsal, records, QA, checkpoint keamanan, CODE review, ledger, hand-off, slot tes, dan grup peluncuran.

Limitations: Review statis baca-saja berdasarkan delta yang diberikan. Git, tes, gate, migrasi, dan rehearsal tidak dijalankan. Temuan berstatus DEFERRED untuk eksekusi dan bagian desain yang tidak berubah berada di luar cakupan.
## Slice P2

Verdict: APPROVED
Summary: **[Certain]** T32 mempertahankan urutan guard reversal, dan delta kontrak SF2 memperbaiki kedua CHECK, transaksi Migration B, serta parsing `skipped[].rows`. Tiga temuan low tersisa pada prosedur merge dan bukti migrasi.

Round 29 findings now in this slice:

- P2-R29-F1: fixed — T32 dan `flow.md:225–230` membatasi perubahan pada lock supplier lalu PO. Reversal yang sudah pernah dilakukan tetap mendapat `PURCHASE_RECEIPT_ALREADY_REVERSED`.
- P2-R29-F3, P1-R29-F4, P3-R29-F3, P4-R29-F3: fixed — T17 menyerahkan SHA be-basis yang disetujui. T23 menggabungkan be-basis sebelum fe-basis dan memeriksa kedua SHA sebagai leluhur Fork SHA.
- P1-R29-F1: fixed — Migration B memakai `IS NOT DISTINCT FROM 'REJECTED'`, sehingga `(NULL, 'abc')` ditolak.
- P1-R29-F2, P3-R29-F2: fixed — Setiap cabang scope memakai perbandingan null-safe, sehingga grup atau Projection tanpa `unit_scope` ditolak.
- P1-R29-F3: fixed — Delta kontrak membungkus Migration B dengan `BEGIN` dan `COMMIT`. Migration A tetap terpisah.
- P3-R29-F1: fixed — Skema preview mempertahankan `skipped[].rows` beserta kode sebab per item. T35 memeriksanya setelah parsing.

Findings:

- id: P2-R30-F1
  severity: low
  rule: O7, SF3
  path: docs/plans/2026-12-24-recommendation-approval.md:150
  evidence: T23 menggabungkan fe-basis melalui nama cabang. Jika tip cabang maju setelah review, pemeriksaan leluhur tetap lulus meskipun merge membawa commit tambahan.
  fix: Gabungkan SHA fe-basis yang disetujui, seperti langkah be-basis. Catat juga `79e6c4a5fd` sebagai leluhur Fork SHA untuk mengikat SF2 ke fork.

- id: P2-R30-F2
  severity: low
  rule: SF2
  path: docs/plans/2026-12-24-recommendation-approval.md:176
  evidence: T49 meminta bukti bahwa tidak ada baris `_prisma_migrations` untuk B. Delta kontrak baris 201–218 menjalankan SQL langsung melalui `pg.Client` dan membandingkan objek skema. Jalur itu tidak menguji pencatatan oleh Prisma.
  fix: Gunakan tes SQL langsung untuk membuktikan rollback objek. Jika rehearsal menguji `migrate deploy`, pastikan B tidak tercatat sebagai berhasil dan objeknya tidak tersisa.

- id: P2-R30-F3
  severity: low
  rule: L338, N15
  path: docs/plans/2026-12-24-recommendation-approval.md:176
  evidence: T49 menempatkan bukti SF2 dalam `recommendation-approval.migration.test.ts`. Delta kontrak menambahkan bukti yang tumpang tindih ke `recommendation-sign-off.migration.test.ts`, sementara T6 menyatakan tidak menulis di `apps/api/src`.
  fix: Catat perubahan tes yang sudah ada sebagai pekerjaan BE dan tentukan bukti yang masih menjadi tanggung jawab T49.

Coverage: Delta r30 dan SF2, seluruh slice serta disposisi r29, T24–T34, dan pemetaan AC/AB/BR yang terkait. Pemeriksaan statis menemukan 87 tugas aktif dan 135 dependensi, tanpa siklus atau dependensi antartrek paralel. Saya memeriksa kepemilikan fungsi, urutan merge, bukti integrasi, checkpoint keamanan, CODE review, ledger, hand-off, slot tes, dan grup peluncuran. Lima trek aktif setelah fork mengikuti pemindahan be-cancel ke D9.

Limitations: Review baca saja. Temuan DEFERRED di luar SF2 dikecualikan. SHA mengikuti delta yang diberikan. Tes, gate, migrasi, dan rehearsal tidak dijalankan. Saya menjalankan `team:whoami`, yang memanggil Git secara internal dan berhenti karena `origin/staging` tidak tersedia. Tidak ada file yang diubah.
## Slice P3

Verdict: APPROVED
Summary: **[Certain]** Delta PLAN r30 untuk P3 tidak menyisakan temuan high atau medium. Perbaikan kontrak preview dan CHECK migrasi B tersedia di delta kontrak. Tiga temuan low tersisa pada prosedur fork dan pembuktian rollback.

Round 29 findings now in this slice:
- P3-R29-F1: fixed — Kontrak menambahkan `skipped[].rows` dengan `RecommendationItemRowSchema`. T35 memeriksa bahwa detail item dan kode sebab tetap ada setelah parsing.
- P3-R29-F2, P1-R29-F2: fixed — CHECK `unit_shape` memakai `IS NOT DISTINCT FROM` untuk tiap scope. T49 meminta SQLSTATE `23514` untuk kedua bentuk identitas parsial.
- P1-R29-F1: fixed — CHECK `end_note` menolak `end_reason = NULL` dengan catatan terisi. T49 mencantumkan kasus regresinya.
- P1-R29-F3: fixed — Migrasi B memiliki `BEGIN` dan `COMMIT` eksplisit. Migrasi A tetap terpisah dan T49 menjadwalkan uji rollback B.
- P3-R29-F3, P1-R29-F4, P2-R29-F3, P4-R29-F3: partly fixed — T17 mencatat SHA hasil review dan T23 memeriksa kedua leluhur. N6 dan T93 masih memuat instruksi checkout lama.
- P1-R29-F5, P4-R29-F4: fixed — T95 masuk daftar BE, N17, dan cakupan T85 beserta dua mutasinya.
- PS: partly fixed — Graf 87 tugas aktif dan 135 dependensi lolos pemeriksaan. Referensi prosedur fork masih perlu diselaraskan.

Findings:
- id: P3-R30-F1
  severity: low
  rule: N6, O5
  path: docs/plans/2026-12-24-recommendation-approval.md:262
  evidence: N6 dan hand-off T93 masih menempatkan `be-basis` di `<branch>`. T17 menempatkannya di worktree kontrak dan T23 menetapkan dua merge sebelum fork.
  fix: Arahkan N6, hand-off T93, dan baris fork pada tabel Tracks ke prosedur T17 dan T23.
- id: P3-R30-F2
  severity: low
  rule: O7
  path: docs/plans/2026-12-24-recommendation-approval.md:150
  evidence: T23 menggabungkan nama cabang `fe-basis`. Pemeriksaan leluhur tetap lolos jika cabang tersebut sudah maju ke commit kode yang belum direview.
  fix: Gabungkan SHA `fe-basis` yang dicatat T22. Jika ada commit metadata sesudahnya, periksa bahwa diff kode tetap sama.
- id: P3-R30-F3
  severity: low
  rule: D11
  path: /tmp/recommendation-revision/review/review-contract-79e6c4a5fd.diff:213
  evidence: Harness rollback mengirim seluruh SQL melalui satu `runner.query`. PostgreSQL dapat merollback batch itu secara implisit meski pembungkus dihapus. Pemeriksaan terpisah membuktikan keberadaan pembungkus, tetapi harness itu juga tidak memeriksa `_prisma_migrations` seperti yang tertulis di T49.
  fix: Jalankan pernyataan satu per satu pada koneksi scratch. Pisahkan bukti rollback DDL dari pemeriksaan catatan deployment Prisma.

Coverage: Delta plan dan kontrak, disposisi r29 yang relevan, T35–T42, seam basis, ownership blok PO, bukti AC lintas trek, hand-off D9 melalui T73, dan bukti gabungan T95. Saya memeriksa urutan merge, checkpoint keamanan, CODE review, ledger, slot tes, grup peluncuran, rehearsal, dan QA. Graf tidak memiliki siklus, referensi tugas yang hilang, atau dependensi antartrek paralel.

Limitations: Review statis baca-saja. Rencana D9 terpisah, nilai golden fixture T92, dan hasil rehearsal belum terverifikasi. Saya menjalankan `team:whoami`, yang memanggil Git secara internal dan berhenti karena `origin/staging` tidak tersedia. Tidak ada file yang diubah. Tes, gate, dan migrasi tidak dijalankan.
## Slice P4

Verdict: APPROVED  
Summary: **[Certain]** Delta P4 tidak menyisakan temuan high atau medium. Kedua CHECK Migration B menolak bentuk `NULL` yang bermasalah, transaksi B eksplisit, dan skema preview mempertahankan rincian item. Tiga temuan low tersisa pada prosedur fork, bukti rollback, dan kepemilikan tes.

Round 29 findings now in this slice:
- P4-R29-F1: fixed — Ownership fe-basis mencantumkan `ProdevDetailSearch` serta menetapkan `$id.tsx` dan `use.projection.ts` sebagai input baca-saja.
- P4-R29-F3, P1-R29-F4, P2-R29-F3, P3-R29-F3: partly fixed — T17 menyerahkan SHA be-basis yang disetujui dan T23 memeriksa kedua leluhur. Instruksi N6 dan cara memilih head fe-basis masih perlu diselaraskan.
- P4-R29-F4: fixed — Daftar tugas BE dan N17 mencantumkan T95 beserta bukti kedua set field detail PO dan regresi amend.
- P1-R29-F5: fixed — T85 mencakup T95 dan kedua mutasi detail PO.
- P1-R29-F1: fixed — Delta kontrak membuat `(end_reason = NULL, end_note = 'abc')` gagal pada CHECK. T49 mengharapkan `23514`.
- P1-R29-F2, P3-R29-F2: fixed — Delta kontrak menolak planning group atau Projection tanpa `unit_scope`. T49 mencakup kedua bentuk identitas parsial.
- P1-R29-F3: fixed — Migration B memiliki `BEGIN` dan `COMMIT` eksplisit. Migration A tetap terpisah. Detail bukti rollback dicatat di bawah.
- P3-R29-F1: fixed — Skema preview menambahkan `skipped[].rows`. T35 memeriksa bahwa identitas item dan kode sebab bertahan setelah parsing.

Findings:
- id: P4-R30-F1
  severity: low
  rule: SF3, O7
  path: docs/plans/2026-12-24-recommendation-approval.md:150
  evidence: T23 menggabungkan SHA be-basis yang disetujui, lalu nama branch fe-basis. Jika branch FE maju setelah review, pemeriksaan leluhur tetap lulus. N6 pada baris 264 juga masih menyebut merge fe-basis saja.
  fix: Gabungkan kedua SHA yang disetujui. Jadikan N6 dan Execution Context merujuk ke T23 untuk prosedurnya.
- id: P4-R30-F2
  severity: low
  rule: D11
  path: docs/plans/2026-12-24-recommendation-approval.md:176
  evidence: T49 mengharapkan tidak ada baris B di `_prisma_migrations`. Rehearsal migrasi bertansaksi eksplisit pada `docs/reviews/2026-11-13-supplier-currency-guard-timeout-rehearsal.md:19–23` menunjukkan bahwa Prisma tetap mencatat percobaan gagal. Tes kontrak juga mengirim seluruh SQL dalam satu `runner.query`, sehingga hasil rollback saja tidak membedakan transaksi eksplisit dari transaksi implisit satu batch.
  fix: Uji kegagalan akhir B dengan `migrate deploy` pada database disposable, atau jalankan pernyataan SQL satu per satu. Periksa rollback objek B dan, jika memakai Prisma, pastikan percobaan B tercatat gagal.
- id: P4-R30-F3
  severity: low
  rule: Flow §6.2, N14
  path: docs/plans/2026-12-24-recommendation-approval.md:496
  evidence: Delta kontrak menambah tes di `apps/api/src/test/migration/recommendation-sign-off.migration.test.ts`. Ownership memberikan berkas itu kepada BE di T10, sedangkan catatan SF2 hanya menugaskan perubahan kontrak kepada ARC.
  fix: Catat commit tes SF2 sebagai pekerjaan BE di T10, atau pindahkan cakupan yang setara ke tes milik BE di T49.

Coverage: Delta PLAN `6db2da4c8e`, delta kontrak `79e6c4a5fd`, disposisi r29 yang berlaku, serta dependensi P4 pada basis, integrasi, rehearsal, dan QA. Pemeriksaan statis menemukan 87 tugas aktif dan 135 dependensi tanpa siklus atau edge antartrek paralel. Saya memeriksa ownership fungsi, urutan merge, bukti lintas trek, checkpoint keamanan, CODE review, ledger, hand-off, slot tes, dan grup peluncuran. Lima trek aktif setelah fork mengikuti pemindahan be-cancel ke D9.

Limitations: Review baca-saja berdasarkan delta yang diberikan. Git, tes, gate, migrasi, dan rehearsal tidak dijalankan. SHA serta hasil eksekusi belum diverifikasi secara independen.
## Dispositions (orchestrator, 2026-12-24)

PLAN review closes APPROVED at r30 (0 high, 0 medium in every slice). Rule "no deferred follow-ups": every low is ACCEPTED and
fixed on this branch before the start bundle. No new review round for these low fixes (user decision 2026-12-24, delta-only:
APPROVED = no high and no medium); the CODE review and QA check them during execution.
Directions labels: LF1–LF3

Directions:
- LF1 Merge by reviewed SHA (P1-R30-F2, P2-R30-F1, P3-R30-F1, P3-R30-F2, P4-R30-F1): T23 merges the reviewed be-basis SHA (T17)
  and the reviewed fe-basis SHA (T22), never a branch name; if a metadata commit follows a reviewed SHA, T23 checks that the
  code diff is the same. Record the contract fix SHA 79e6c4a5fd (SF2) and require it as an ancestor of the Fork SHA. The FE
  typecheck reruns on the updated contract before the fork. N6, the T93 hand-off, the Tracks fork row, and the Execution
  Context point to T17 and T23.
- LF2 Rollback proof of migration B (P1-R30-F1, P2-R30-F2, P3-R30-F3, P4-R30-F2): one `runner.query()` of the whole file runs as
  one implicit transaction, so it does not prove the wrapper. T49 owns the proof: run the statements one by one on a scratch
  connection, fail before COMMIT, and check that no B object stays; and on a disposable database run `migrate deploy` with a
  failing B and expect the B row in `_prisma_migrations` to be recorded as failed (not applied), as in
  `docs/reviews/2026-11-13-supplier-currency-guard-timeout-rehearsal.md:19-23`. Keep the wrapper assertion.
- LF3 Ownership of the SE1 test change (P1-R30-F3, P2-R30-F3, P4-R30-F3): the SE1 commit 6581fa9f27 changed
  `recommendation-sign-off.migration.test.ts`, a BE file of T10. Record it in the ledger as BE work under T10 with an ARC → BE
  hand-off note (one holder), and state in T49 which proof stays open there (LF2).
