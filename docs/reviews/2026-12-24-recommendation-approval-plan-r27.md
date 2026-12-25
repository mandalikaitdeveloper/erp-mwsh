# PLAN review r27 — Recommendation approval

- Reviewed commit: 0f1226335e (delta ae9551ddd7..0f1226335e)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
  (P1 contract, basis, fork, merges, integration, QA; P2 be-core; P3 be-approve and be-cancel; P4 be-legacy and FE)
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-opus-5-5), Orca worker ctx_abf03df84cad (dispatch ctx_9838f8cb4d91)
- Verdict: P1 REVISE m5 l2; P2 REVISE m1 l1; P3 REVISE m1 l1; P4 REVISE m1 l2
- Round: 27; the user lifted the cap at r5 and chose to continue at r13 ("Keep going until APPROVED")
- Review checkout: detached scratch checkout at 0f1226335e; `git status --short` empty before and after

## Slice P1

Verdict: REVISE
Summary: **[Certain]** Graf 84 tugas aktif bebas siklus dan dependensi antartrek paralel. Jalur eksekusi dini masih memiliki urutan hand-off yang tidak bisa direpresentasikan oleh `Depends`, dan T73 belum memastikan bahwa SHA serta database yang diverifikasi adalah yang benar-benar dipakai saat integrasi.

Round 26 findings now in this slice:
- P1-R26-F1: partly fixed — T6 mendapat pengecualian T5 dan T9 menunda perubahan PRD. Mode eksekusi dini, urutan hand-off, dan tabel Ownership masih perlu diselaraskan.
- P1-R26-F2, P3-R26-F1, P4-R26-F2: partly fixed — T73 membuat dan memigrasikan pasangan database baru dengan nama migrasi tetap. Verifikasinya belum mengikat konfigurasi runner ke pasangan baru.
- P1-R26-F3: partly fixed — T73 mengganti rebase dengan merge sebelum build dan hand-off. Jalur saat staging sudah masuk lewat T5 dan cara memastikan ref berisi D9 masih perlu ditangani.
- P1-R26-F4, P2-R26-F2, P3-R26-F2, P4-R26-F3: fixed — T84 dan T87 memakai tujuh bukti N8 serta bukti tambahan untuk basis fix yang dijalankan.
- P1-R26-F5: fixed — N2 dan T82 mengizinkan D9 sudah terpasang atau dijalankan lebih dulu, lalu A, B, dan backfill. API dan worker dinyalakan setelah dua pemeriksaan SQL bernilai nol.
- P1-R26-F6, P2-R26-F3, P3-R26-F3, P4-R26-F5: fixed — N6 memindahkan seam D9, lima merge aktif bernomor 1–5, dan checklist GitHub mengeluarkan T70.
- P2-R26-F1: fixed — T32 menambahkan audit `postReversalTransaction` dan uji jalur reversal penerimaan parsial. Ownership membatasi edit pada urutan lock.
- P3-R26-F4: fixed — T82 membatasi edit Known Deviations pada dialog Recommendation dan Hapus Draft. Status dialog cancel mengikuti catatan D9.
- P4-R26-F1: fixed — T49 menguji backfill setelah A dan B. T81 membuktikan urutan D9, A, B, lalu backfill pada rehearsal.
- P4-R26-F4: fixed — T47 dan Ownership be-legacy mencantumkan `recommendation-stage.shared.ts` sebagai baca-saja.
- PU1: fixed — T78 membedakan replay di check 4 untuk unit bersama. T12 menguji rollback dan pembacaan ulang setelah `P2002` untuk unit tanpa irisan.
- PU2: fixed — `flow.md:188–193` menetapkan himpunan unit kosong jika planning group tetap. T25 membuktikannya dengan unit lock yang ditahan, dan T30 serta T74 memakai cabang itu. M78-1 dan M78-2 memindahkan kedua lookup submit.
- PU3: fixed — T77 membuktikan hilangnya kedua kotak tanda tangan dari grup utama A dan tetap tampilnya entri approver WO unit B.
- PS: partly fixed — 92 baris, 130 edge, dan tiga referensi ke nomor lebih tinggi yang disengaja. Graf deklaratif lolos, tetapi urutan T9 dan T90 serta Ownership eksekusi dini masih tidak konsisten.

Findings:
- id: P1-R27-F1
  severity: medium
  rule: SC1, N14, L477
  path: docs/plans/2026-12-24-recommendation-approval.md:131
  evidence: T90 bergantung pada T9. Penyelesaian T9 juga mencakup merge setelah T90 serta perubahan PRD setelah T5. T10 dan T18 hanya bergantung pada T90, padahal input keduanya adalah SHA hasil merge ARC.
  fix: Tutup T9 pada hand-off teknis ke T90. Beri merge ARC dan promosi PRD langkah tersendiri. Jadikan SHA hasil merge prasyarat eksplisit T10 dan T18.
- id: P1-R27-F2
  severity: medium
  rule: SC1, Flow §5
  path: docs/plans/2026-12-24-recommendation-approval.md:538
  evidence: Override menjadwalkan T6 sampai T17 yang diizinkan sebelum start bundle, tetapi `Execution mode` tetap `PENDING` pada baris 519. `feature-execute/SKILL.md:13–20` memeriksa mode secara terpisah sebelum kode, dan spesifikasi worker pada baris 47–49 juga mewajibkannya. Ownership pada baris 487–488 masih menetapkan Sonnet untuk contract dan be-basis serta menempatkan contract di branch utama fitur.
  fix: Catat cara dispatch yang diizinkan untuk tugas dini dan penerapannya pada gate mode. Pertahankan pilihan mode umum di start bundle. Samakan executor dan worktree di Ownership dengan SC1.
- id: P1-R27-F3
  severity: medium
  rule: PP3, L024
  path: docs/plans/2026-12-24-recommendation-approval.md:145
  evidence: T90 sekarang membangun API di worktree contract. T18 membangunnya di worktree fe-basis. Merge membawa commit, sehingga `<branch>` dapat masuk T23 dengan `apps/api/dist/rpc.d.ts` yang absen atau usang. T23 langsung menjalankan typecheck web, sementara `apps/api/package.json:4–7` dan `worktree-env.md:43–50` menunjukkan ketergantungannya pada deklarasi tersebut.
  fix: Siapkan Prisma Client di `<branch>` setelah contract merge untuk be-basis. Jalankan build API di `<branch>` sebelum typecheck web T23 dan catat hasilnya pada SHA fork.
- id: P1-R27-F4
  severity: medium
  rule: SC3, O7
  path: docs/plans/2026-12-24-recommendation-approval.md:195
  evidence: T5 sudah memerintahkan merge jika base bergerak. Jika staging sudah berisi D9 saat T5, merge T73 bisa selesai tanpa commit baru. `HEAD` dan `HEAD^1` lalu merujuk pada merge fe-purchase. Selain itu, `git fetch origin staging` belum menjamin pembaruan `origin/staging` pada konfigurasi yang hanya melacak `main`, sebagaimana dijelaskan `scripts/base-branch.ts:5–8`.
  fix: Fetch ref staging dengan refspec eksplisit, catat SHA yang memuat D9, dan periksa bahwa SHA itu tercakup pada HEAD integrasi. Rekam merge SHA hanya jika T73 menghasilkan merge, lalu jalankan pemeriksaan pada HEAD yang terverifikasi.
- id: P1-R27-F5
  severity: medium
  rule: SC2, L492, Flow §6.4
  path: docs/plans/2026-12-24-recommendation-approval.md:553
  evidence: T73 menyiapkan pasangan database baru pada checkout yang sebelumnya memakai slot contract dan be-basis. Prasyarat T74 memeriksa bahwa deploy selesai. Scoped runner mengambil target dari `.env.test` dan memakai nilainya di child process (`apps/api/scripts/test-parallel.ts:299–309`). Plan belum menjadikan perpindahan target runner dan salinan mutasi bagian dari verifikasi hand-off.
  fix: Masukkan pengalihan `.env` dan `.env.test` sebagai bagian dari persiapan T73. Sebelum T74, verifikasi nama database yang benar-benar dipakai runner, riwayat D9 → A → B, dan indeks Redis. Ikat salinan mutasi ke slot integrasi yang sama.
- id: P1-R27-F6
  severity: low
  rule: O7, branch-finish §2
  path: docs/plans/2026-12-24-recommendation-approval.md:206
  evidence: T84 membatasi pemakaian ulang baseline pada kondisi tanpa commit lanjutan. T85–T89 menghasilkan commit review dan laporan QA. `branch-finish/SKILL.md:69–73` secara eksplisit mengizinkan pemakaian ulang jika commit setelah baseline hanya berisi metadata tersebut.
  fix: Selaraskan T84 dan T89 dengan aturan commit metadata. Catat SHA kode yang dicakup baseline dan ulangi pemeriksaan yang terdampak jika kode berubah.
- id: P1-R27-F7
  severity: low
  rule: SC1, github-tracking
  path: docs/plans/2026-12-24-recommendation-approval.md:572
  evidence: SC1 menambah branch contract yang digabung ke branch fitur. Daftar pilihan cleanup masih hanya memuat fe-basis, lima branch dari fork, dan branch fitur.
  fix: Tambahkan branch contract ke pilihan cleanup setelah merge.

Coverage: Seluruh plan dan delta `0f1226335e`, dengan pemeriksaan mendalam T1–T23, T68–T89, dan T90. Saya memeriksa disposisi ronde 26, kontrak dan caller, migrasi dua fase, graf tugas, kepemilikan fungsi, grup peluncuran, checkpoint, review, ledger, slot tes, bukti AC/AB/BR dalam cakupan, mutasi integrasi, rehearsal, records, dan QA.

Limitations: Review statis baca-saja. SHA mengikuti input review. Saya tidak menjalankan Git, tes, gate, mutasi, atau rehearsal. Artefak final D9 dan dump produksi belum tersedia di checkout review.
## Slice P2

Verdict: REVISE  
Summary: **[Certain]** T32 sudah memasukkan reversal penerimaan dan uji `NOWAIT`. Syarat audit masih mengizinkan jalur itu lolos berdasarkan interaksinya dengan revise, padahal temuan r26 menyangkut interaksinya dengan pembatalan PO.

Round 26 findings now in this slice:
- P2-R26-F1: partly fixed — T32 dan Ownership mencakup `postReversalTransaction` dan uji reversal legacy. Pengecualian audit masih menyisakan celah terhadap pembatalan PO.
- P2-R26-F2, P1-R26-F4, P3-R26-F2, P4-R26-F3: fixed — T84 dan T87 merujuk ke tujuh bukti keamanan N8 serta bukti untuk setiap basis fix yang dijalankan.
- P2-R26-F3, P1-R26-F6, P3-R26-F3, P4-R26-F5: fixed — N6 memindahkan perubahan D9 keluar dari basis. Nomor merge aktif dan daftar issue docs mengikuti pemindahan itu.
- PU1: fixed — T78 membuktikan replay pada check 4 untuk unit bersama. T12 mempertahankan rollback dan pembacaan ulang setelah `P2002` untuk unit terpisah.
- PU2: fixed — `flow.md:188–193` menetapkan himpunan unit kosong saat planning group tetap. T25 mengujinya dengan unit lock yang ditahan. T30 dan T74 memakai cabang yang sama.
- PU3: fixed — T77 membuktikan kedua kotak tanda tangan grup utama A kosong setelah A selesai, sementara entri approver WO unit B tetap tampil.
- PS: partly fixed — Graf berisi 84 tugas aktif dan 130 dependensi, tanpa siklus atau dependensi antartrek paralel. Pemeriksaan lock T32 masih terbuka.

Findings:
- id: P2-R27-F1
  severity: medium
  rule: D14, T07
  path: docs/plans/2026-12-24-recommendation-approval.md:154
  evidence: T32 mengizinkan audit menutup perubahan lock jika jalurnya tidak dapat deadlock dengan revise. `receipt.service.ts:239–245` mengambil lock PO dan supplier sebelum penolakan legacy di baris 306–308. `po.service.ts:1583–1595` juga mengambil kedua lock sebelum memeriksa baris PO. Jika reversal memegang PO dan pembatalan memegang supplier, keduanya dapat saling menunggu. Uji `NOWAIT` pada satu fixture hanya membuktikan urutan yang terjadi pada fixture itu.
  fix: Wajibkan reversal mengambil lock supplier sebelum PO, atau buktikan jalur itu tidak dapat membentuk siklus dengan pembatalan dan penulis lain. Pastikan reversal sudah menunggu lock supplier sebelum probe `NOWAIT`. Verifikasi uji masuk RED saat urutannya sengaja dibalik.
- id: P2-R27-F2
  severity: low
  rule: feature-plan §Task rules, D14
  path: docs/plans/2026-12-24-recommendation-approval.md:154
  evidence: T32 menambah perubahan query dan urutan lock pada transaksi reversal. Kolom `REQUIRED SKILL` belum memuat `backend-database`, yang ditetapkan untuk query dan transaksi di `.agents/skills/backend-dev-flow/SKILL.md:54`.
  fix: Tambahkan `backend-database` ke `REQUIRED SKILL` T32.

Coverage: Seluruh plan dan delta `0f1226335e`, seluruh slice dan disposisi r26, serta T24–T34 terhadap dokumen modul dan sumber terkait. Saya memeriksa matriks AC, AB, dan BR P2, bukti integrasi, ownership fungsi, urutan merge, grup peluncuran, slot uji, checkpoint keamanan, CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA. Plan pada SHA ini memiliki lima trek aktif setelah fork sesuai SB1. `be-cancel` dan T92 berada pada cabang D9.

Limitations: Review statis baca-saja dengan SHA sesuai input. Git, `team:whoami`, tes, gate, mutasi, dan rehearsal tidak dijalankan. Implementasi akhir D9 dan dump produksi belum diverifikasi.
## Slice P3

Verdict: REVISE
Summary: **[Certain]** Graf tugas bebas siklus dan tidak memiliki `Depends` antartrek paralel. T32 dan rencana D9 masih menugaskan perubahan `lockPurchaseOrder` yang sama kepada dua pemilik, sementara T73 belum menetapkan cara menyatukan perubahan itu sebelum verifikasi integrasi.

Round 26 findings now in this slice:
- P3-R26-F1, P1-R26-F2, P4-R26-F2: fixed — T73 menyiapkan database integrasi baru setelah merge staging, menjalankan `migrate deploy`, memeriksa status, dan membuat ulang Prisma Client sebelum T74.
- P1-R26-F3: fixed — T73 memakai merge `origin/staging` dan menjalankan build pada SHA hasil merge sebelum hand-off.
- P3-R26-F2, P1-R26-F4, P2-R26-F2, P4-R26-F3: fixed — T84 dan T87 merujuk tujuh bukti keamanan N8 serta bukti setiap basis fix yang dijalankan.
- P3-R26-F3, P1-R26-F6, P2-R26-F3, P4-R26-F5: fixed — N6 mengeluarkan seam D9 dari basis dan mempertahankan perubahan Recommendation di T39–T40. N16 menomori lima merge aktif dan checklist issue mengeluarkan T70.
- P3-R26-F4: fixed — T82 membatasi perubahan deviasi pada dialog Recommendation dan Hapus Draft, serta mengikuti status dialog cancel dari D9.
- P2-R26-F1: fixed — T32 mencakup `postReversalTransaction` dan tes `NOWAIT` yang memeriksa bahwa reversal belum mengunci PO saat menunggu supplier.
- PU1: fixed — T78 membuktikan replay pada check 4 untuk unit bersama. T12 mempertahankan rollback dan pembacaan ulang setelah `P2002` untuk unit tanpa irisan.
- PU2: fixed — `flow.md:188–193` menetapkan himpunan unit kosong saat planning group tetap. T25 menguji cabang ini dengan unit lock yang ditahan, sesuai jadwal T30 dan T74.
- PU3: fixed — T77 memeriksa bahwa dua kotak tanda tangan unit utama A kosong setelah A selesai, sementara entri approver unit B tetap tampil.
- PS: partly fixed — 92 baris dan 130 edge lolos pemeriksaan graf, termasuk tiga pengecualian N14. Kepemilikan helper saat merge D9 masih perlu diselesaikan.

Findings:
- id: P3-R27-F1
  severity: medium
  rule: D14, N16
  path: docs/plans/2026-12-24-recommendation-approval.md:154
  evidence: T32 mengklaim kepemilikan perbaikan `lockPurchaseOrder`. T10 pada `../d9-review/docs/plans/2026-12-24-po-cancel-allocation-unit.md:58` juga menugaskan perubahan pada blok `FOR UPDATE OF po, supplier` yang sama. T38 dan T40 memakai helper itu melalui `deleted-draft.service.ts:125` dan `po.service.ts:1807`. T73 hanya menetapkan bahwa konflik menghentikan merge. Jika kedua cabang mengubah blok dengan cara berbeda, rencana belum menetapkan implementasi yang dipertahankan untuk ketiga jalur tersebut.
  fix: Tetapkan satu pemilik implementasi akhir dan catat cara membawa patch yang sama ke checkout yang memerlukan bukti sebelum merge. Pertahankan audit reversal T32 dan jalankan bukti urutan supplier lalu PO pada SHA integrasi.
- id: P3-R27-F2
  severity: low
  rule: D11, SC2
  path: docs/plans/2026-12-24-recommendation-approval.md:553
  evidence: Slot baru menutup masalah riwayat lama. Namun, T73 mengasumsikan kedua nama migrasi D9 mendahului A dan B. Plan D9 masih memakai `<ts1>` dan `<ts2>` dan menetapkan batas bawah saja pada T11. `migrate status` dapat lulus meski urutan nama yang diterapkan berbeda dari urutan yang ditetapkan SC2.
  fix: Jadikan urutan nama final kedua migrasi D9, A, lalu B sebagai pemeriksaan yang harus lulus sebelum `migrate deploy` di T73.

Coverage: Seluruh plan dan delta, semua slice r26, T35–T42 secara mendalam, serta pemindahan T43–T46 dan T92 sesuai SB1. Pemeriksaan mencakup kontrak, AC/AB/BR P3, bukti render terkait, idempotensi, lock order, batching, ownership, urutan merge, launch group, checkpoint keamanan, CODE review, ledger, hand-off, slot uji, migrasi dua fase, rehearsal, dan QA.

Limitations: Review statis baca-saja pada checkout yang diberikan. Rencana D9 di checkout terpisah dipakai untuk memeriksa dependensi dan ownership. Implementasi final D9, persetujuan nilai golden fixture, dan hasil rehearsal belum dapat diverifikasi. Git, tes, gate, dan mutasi tidak dijalankan.
## Slice P4

Verdict: REVISE
Summary: **[Certain]** T49 kini menguji backfill setelah A/B, dan T73 menyiapkan database integrasi baru setelah staging digabung. Graf eksekusi dini masih membuang dependensi T6 dan belum mencantumkan T5 sebagai prasyarat fe-basis.

Round 26 findings now in this slice:
- P1-R26-F1: partly fixed — SC1 memisahkan hand-off teknis T9 dari perubahan PRD dan menetapkan Opus. Sel `Depends` T6 tidak valid, dan tabel ownership kontrak masih memakai worktree serta executor lama.
- P1-R26-F2, P3-R26-F1, P4-R26-F2: fixed — Nama A/B dikunci. T73 menyiapkan pasangan database baru, menjalankan migrasi dari kosong, memeriksa status, dan membuat ulang Prisma Client sebelum T74.
- P1-R26-F3: fixed — T73 menggabungkan staging dan mencatat SHA sebelum build serta hand-off integrasi.
- P1-R26-F4, P2-R26-F2, P3-R26-F2, P4-R26-F3: fixed — T84 dan T87 memakai tujuh bukti aktif N8, ditambah bukti untuk perbaikan basis yang dijalankan.
- P1-R26-F5: fixed — N2 dan T82 memakai urutan D9, A/B, backfill, dua pemeriksaan, lalu menyalakan kembali API dan worker.
- P1-R26-F6, P2-R26-F3, P3-R26-F3, P4-R26-F5: fixed — N6 memindahkan seam D9, merge aktif bernomor 1–5, dan checklist docs mengeluarkan T70.
- P3-R26-F4: fixed — T82 membatasi edit deviasi pada dialog Recommendation dan Hapus Draft. Status dialog cancel mengikuti cabang D9.
- P4-R26-F1: fixed — T49 menguji A/B. T81 menguji urutan D9 → A/B → backfill pada clone.
- P4-R26-F4: fixed — T47 dan ownership be-legacy mencantumkan `recommendation-stage.shared.ts` sebagai baca-saja.
- PU1: fixed — T78 membuktikan replay di check 4 untuk unit yang beririsan. T12 mempertahankan rollback dan pembacaan ulang setelah `P2002`.
- PU2: fixed — `flow.md:188–193` menetapkan bahwa perubahan supplier dalam planning group yang sama tidak mengambil unit lock. T25 menguji cabang ini dengan unit lock yang ditahan, sesuai prasyarat T30 dan T74.
- PU3: fixed — T48 dan T77 menguji kedua kotak tanda tangan grup utama A serta entri approver dari WO unit B yang tetap terbuka.
- PS: partly fixed — Dari 92 baris, 129 edge valid bebas siklus dan edge antartrek paralel. Parser menolak satu token `Depends` pada T6.

Findings:
- id: P4-R27-F1
  severity: medium
  rule: L037, N14, SC1, Flow §5
  path: docs/plans/2026-12-24-recommendation-approval.md:128
  evidence: Sel `Depends` T6 berisi `T5 (waived for the early start, SC1)`. Parser hanya menerima ID atau rentang dan membuang token tersebut (`plan-graph.ts:67–88`). T18 hanya bergantung pada T90 (`plan:140`), yang dapat selesai sebelum T5. Akibatnya, graf menampilkan fe-basis siap meski Execution Context mewajibkannya menunggu start bundle (`plan:528`).
  fix: Gunakan hanya ID atau `–` di `Depends` T6 dan catat pengecualian SC1 di Verification. Tambahkan T5 pada `Depends` T18 dan selaraskan tabel Tracks serta N6.
- id: P4-R27-F2
  severity: low
  rule: SC1, N14
  path: docs/plans/2026-12-24-recommendation-approval.md:487
  evidence: Ownership kontrak masih menempatkan pekerjaan di branch fitur dengan Sonnet. SC1 menempatkan T6, T8, T9, dan T90 di worktree `-contract` serta menetapkan Opus untuk eksekusi dini (`plan:538`). Daftar cleanup di baris 572–573 juga belum memuat branch kontrak baru.
  fix: Samakan tabel ownership dengan worktree dan roster SC1. Sertakan branch kontrak dalam pilihan cleanup setelah merge.
- id: P4-R27-F3
  severity: low
  rule: N14, PS
  path: docs/plans/2026-12-24-recommendation-approval.md:171
  evidence: T49 membaca SQL A/B asli dan menguji mutasi pada salinannya. Kedua path SQL yang sudah ditetapkan di T6 belum tercantum sebagai input baca-saja di Files T49 atau ownership be-legacy (`plan:492`).
  fix: Cantumkan kedua path SQL sebagai baca-saja di T49 dan ownership be-legacy. Pertahankan mutasinya di salinan scratch sesuai N18.

Coverage: Seluruh plan dan delta `0f1226335e`, dengan pemeriksaan mendalam T47–T67, T91, keluaran fe-basis, dan bukti integrasi P4. Pemeriksaan mencakup pemetaan AC/AB/BR, render UI, closure dan replay legacy, migrasi dua fase, backfill, ownership fungsi, urutan merge, grup peluncuran, slot uji, checkpoint keamanan, CODE review, ledger, hand-off, dan QA.

Limitations: Review statis tanpa perubahan file. Saya menjalankan `team:whoami` saat boot. Perintah itu memanggil Git secara internal dan gagal membaca `origin/staging`. SHA mengikuti input review. Tes, gate, migrasi, dan rehearsal tidak dijalankan. SQL final D9 belum tersedia di checkout dan sumber dump produksi masih `PENDING`.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding is ACCEPTED, except P3-R27-F1, which needs no change here: the D9 plan the reviewer read (7a5685d4e3) is
older than its review r1; the D9 disposition DA3 (record a4319355c6 on bugfix/po-cancel-allocation-unit) removes the
lockPurchaseOrder change from D9, so T32 is its only owner. No high finding. No new business rule.
Directions labels: SD1–SD6

Directions:
- SD1 Contract merge as a dependency (P1-R27-F1, P4-R27-F1): the ARC merge of feature/recommendation-approval-v3-contract into
  `<branch>` (`git merge --no-ff`, the contract SHA) is a named step with its own row or the last step of T9; T10 and T18
  depend on it, not on T90 alone. Keep each Depends cell to ids and ranges only (plan-graph.ts:67-88); write the T5 waiver in
  the Notes and the Execution Context, not in the cell.
- SD2 Mode of the early start (P1-R27-F2): write that the early-start tasks (T6-T17) run one launch at a time, each launched by
  the orchestrator (L215), under the user's override; the Execution mode of every other task stays PENDING until the start
  bundle. Fix the Ownership and the worker-spec lines that require a mode for these tasks.
- SD3 API declarations (P1-R27-F3): before T23 (and before each web typecheck on `<branch>` after a merge), run
  `bun run --cwd apps/api build` on `<branch>` so `apps/api/dist/rpc.d.ts` is current (worktree-env.md step 7).
- SD4 Staging merge (P1-R27-F4): T73 fetches with `git fetch origin +refs/heads/staging:refs/remotes/origin/staging`, checks
  that the D9 merge commit is an ancestor of `origin/staging`, and records a no-op when `<branch>` already holds it (from T5);
  later checks name the SHAs they compare, not HEAD^1.
- SD5 Integration environment switch (P1-R27-F5): T73 writes the new database pair into `apps/api/.env` and `.env.test` of the
  feature worktree and prints host and database with a parser before T74; T74 checks it.
- SD6 Lock change, not only audit (P2-R27-F1): T32 changes `receipt.service.ts:239-245` and `incoming-arrival.shared.ts:36-44`
  to the same order as lockPurchaseOrder (supplier first), or moves the legacy refusal (`receipt.service.ts:306-308`) before
  any lock; a held-lock NOWAIT race test per path proves no deadlock with the revise.
- Lows: apply as written.
- PS Rerun the sweep with every check of round 3.
