# PLAN review r26 — Recommendation approval

- Reviewed commit: ae9551ddd7 (delta 7c685d9a01..ae9551ddd7)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
  (P1 contract, basis, fork, merges, integration, QA; P2 be-core; P3 be-approve and be-cancel; P4 be-legacy and FE)
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-opus-5-5), Orca worker ctx_abf03df84cad (dispatch ctx_cfe304e80e7b)
- Verdict: P1 REVISE m5 l1; P2 REVISE m2 l1; P3 REVISE m2 l2; P4 REVISE m3 l2
- Round: 26; the user lifted the cap at r5 and chose to continue at r13 ("Keep going until APPROVED")
- Review checkout: detached scratch checkout at ae9551ddd7; `git status --short` empty before and after

## Slice P1

Verdict: REVISE

Summary: **[Certain]** Graf 84 tugas aktif bebas siklus dan edge antartrek paralel. Jalur eksekusi dini masih tertahan oleh start bundle, dan rebase D9 belum memiliki prasyarat yang menyiapkan database integrasi sebelum T74. T84 dan T87 juga meminta delapan bukti keamanan, sedangkan N8 menjadwalkan tujuh.

Round 25 findings now in this slice:

- P1-R25-F1, P3-R25-F1, P4-R25-F1: fixed — Kasus pembulatan penutupan dipindahkan ke branch D9 sesuai SB1. T79 mempertahankan bukti floor WO untuk AC23f.
- P1-R25-F2, P3-R25-F3, P4-R25-F2: fixed — Fixture payload penutupan dipindahkan ke D9. T80 mempertahankan navigasi dan refetch Kandidat WO.
- P1-R25-F3, P4-R25-F4: fixed — Bukti render pembatalan dan pemulihan AC62 dipindahkan ke D9. T80 sudah menghapus asersi render tersebut.
- P1-R25-F4: fixed — T15 dan tabel Shared files sudah mengeluarkan `ALLOCATION_STABLE_ORDER` sesuai SB1. N6 masih menyebut seam D9 lain, seperti dicatat di bawah.
- P3-R25-F2, P3-R25-F4: fixed — Kapasitas amend dan mutasi golden fixture G11–G12 dipindahkan ke D9. T92 tetap tercatat sebagai tugas pindahan.
- P2-R25-F1: fixed — T31 membaca ulang baris `EMPTY_ENDED` segera setelah `restoreItem`, sebelum aksi bertanda tangan berikutnya.
- P4-R25-F3: fixed — T47 membuat request mengunci identitas asal yang sudah ditentukan, lalu mengubah identitas saat request menunggu lock. Kedua endpoint harus menjawab `STALE_RM_WORK_ORDER`.
- P4-R25-F5: fixed — Ownership integrasi mencantumkan kedua path sebagai baca-saja. T18 dan T80 memegang bukti AC53, dengan mutasi hook di salinan terpisah.
- PU1: fixed — T78 membuktikan replay pada check 4 untuk unit bersama. T12 membuktikan rollback dan pembacaan ulang setelah `P2002` untuk unit berbeda.
- PU2: fixed — `flow.md:188–193` menetapkan himpunan unit kosong saat planning group tetap. T74 memakai titik tunggu supplier, dan M78-1 serta M78-2 menargetkan kedua lookup submit.
- PU3: fixed — T77 memeriksa kotak tanda tangan grup utama A dan entri approver WO unit B yang tetap terbuka.
- PS: partly fixed — Sebanyak 118 edge valid. Tiga edge ke nomor lebih tinggi sesuai N14, dan kedelapan tugas pindahan tidak dirujuk oleh `Depends`. Temuan proses dan ownership tersisa di bawah.

Findings:

- id: P1-R26-F1
  severity: medium
  rule: Flow §5, SB1
  path: docs/plans/2026-12-24-recommendation-approval.md:536
  evidence: Override mengizinkan T6, T8, T90, dan be-basis berjalan sebelum PLAN `APPROVED`. T6 tetap bergantung pada T5, yang menunggu start bundle. T90 juga menunggu T9, yang masih menulis status `contract-locked` pada jalur normal. Baris 523–527 masih menetapkan Sonnet dan menunda eksekusi hingga 26 Desember.
  fix: Nyatakan dependensi yang berlaku selama override dan pisahkan hand-off SHA teknis dari promosi status PRD. Samakan roster, jadwal, dan tabel ownership dengan penugasan Opus yang sudah disetujui.

- id: P1-R26-F2
  severity: medium
  rule: D11, L492, SB1
  path: docs/plans/2026-12-24-recommendation-approval.md:535
  evidence: T6 menerapkan A dan B ke database kontrak. Integrasi memakai ulang slot itu setelah rebase D9 pada baris 551. T74–T79 menjalankan tes berskop, dan `apps/api/scripts/test-parallel.ts:308–309` langsung menjalankan tes serial. Migrasi otomatis hanya berjalan pada jalur paralel di baris 329–333. Karena itu, pemeriksaan urutan nama folder saja tidak membuktikan kolom D9 tersedia atau urutan D9 → A → B sudah diterapkan.
  fix: Jadikan kesiapan slot sebagai prasyarat T74. Setelah nama migrasi final, siapkan database `_test` dari urutan migrasi final, periksa `migrate status`, lalu regenerasi Prisma Client. Pakai slot tersebut untuk tes integrasi dan mutasinya.

- id: P1-R26-F3
  severity: medium
  rule: O7, PI4, SB1
  path: docs/plans/2026-12-24-recommendation-approval.md:309
  evidence: N16 menjadwalkan rebase setelah seluruh merge, tetapi T73 sudah menyerahkan branch ke BE dan FE. T74 hanya bergantung pada T73, dan T73 memeriksa build sebelum rebase. Baris PRD `built` juga ditulis langsung pada merge commit T73. Rebase biasa dapat meratakan merge tersebut dan menghilangkan edit yang hanya ada pada merge commit. Plan belum menetapkan pemeriksaan SHA dan hasil rebase sebelum hand-off.
  fix: Tempatkan rebase dan verifikasinya sebelum hand-off integrasi. Pertahankan merge dan perubahan PRD yang menyertainya. Catat SHA hasil rebase, periksa bagian yang berubah saat penggabungan, lalu jalankan ulang build dan pemeriksaan yang terdampak pada SHA itu.

- id: P1-R26-F4
  severity: medium
  rule: Flow §7, SB1
  path: docs/plans/2026-12-24-recommendation-approval.md:205
  evidence: T84 membandingkan `Re-review:` dari delapan file dan T87 mensyaratkan delapan file PASS. N8 pada baris 269–271 hanya menetapkan tujuh file setelah checkpoint be-cancel dipindahkan. Plan tidak menetapkan produsen file kedelapan.
  fix: Gunakan daftar checkpoint aktif N8 sebagai sumber T84 dan T87. Periksa ketujuh file yang diwajibkan beserta bukti tambahan untuk setiap basis fix yang benar-benar dijalankan.

- id: P1-R26-F5
  severity: medium
  rule: A20, D11
  path: docs/plans/2026-12-24-recommendation-approval.md:241
  evidence: N2 menghentikan API dan worker, tetapi jalur sukses hanya menyebut menyalakan API. T82 juga menyebut rilis D9 sebagai prasyarat, sementara N2 masih mengizinkan migrasi D9 diterapkan pada pemeliharaan yang sama. Runbook belum menetapkan satu kondisi mulai dan satu kondisi selesai untuk kedua proses.
  fix: Tetapkan prasyarat berdasarkan status migrasi D9. Urutkan migrasi, backfill, dan pemeriksaan rilis. Setelah semuanya lulus, nyalakan kembali API dan worker serta catat hasil pemeriksaan keduanya.

- id: P1-R26-F6
  severity: low
  rule: N14, N16, SB1
  path: docs/plans/2026-12-24-recommendation-approval.md:264
  evidence: N6 masih menyebut mapping alokasi `resolveDetail`, pass-through mapper, dan input amend sebagai seam basis. T15 dan ownership be-basis sudah memindahkannya ke D9. T71–T73 juga masih berlabel merge 4–6, dan daftar issue docs pada baris 569 masih mencakup T70.
  fix: Selaraskan N6 dengan tabel ownership. Nomori lima merge aktif secara berurutan dan keluarkan T70 dari checklist issue docs.

Coverage: Seluruh plan dan delta `ae9551ddd7`, dengan pemeriksaan mendalam T1–T23, T68–T89, dan T90. Saya memeriksa disposisi ronde 25, kontrak, basis, fork, graf tugas, ownership fungsi, urutan merge, grup peluncuran, slot tes, bukti integrasi, mutasi, rehearsal, ledger, GitHub, dan QA.

Limitations: Review statis baca-saja. SHA mengikuti input review. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Dokumen serta migrasi final D9 belum tersedia di checkout ini, dan sumber dump produksi masih `PENDING`.
## Slice P2

Verdict: REVISE
Summary: **[Certain]** T31 kini membuktikan bahwa restore mengakhiri konfirmasi sebelum aksi bertanda tangan berikutnya. T32 masih melewatkan jalur reversal penerimaan yang dapat beradu urutan lock dengan pembatalan PO. QA juga masih meminta delapan bukti keamanan setelah pemindahan D9 menyisakan tujuh checkpoint.

Round 25 findings now in this slice:
- P2-R25-F1: fixed — T31 membaca ulang baris konfirmasi yang sama segera setelah `restoreItem` dan memeriksa `ended_at`, `EMPTY_ENDED`, serta WO yang kembali. T31 juga memakai fixture terpisah dengan konfirmasi aktif.
- PU1: fixed — `flow.md:124–126` dan T78 memakai check 4 untuk permintaan dengan unit bersama. T12 mempertahankan rollback dan pembacaan ulang setelah `P2002` untuk unit tanpa irisan.
- PU2: fixed — `flow.md:188–193` menetapkan bahwa save dengan planning group tetap tidak mengambil unit lock. T25 mengujinya dengan unit lock yang ditahan, sesuai skenario T30 dan T74.
- PU3: fixed — T77 memeriksa kotak tanda tangan dari grup utama dan entri approver dari WO yang tampil, termasuk unit B.
- PS: partly fixed — Graf 92 baris dan 130 edge bebas siklus dan dependensi antartrek paralel. N6 dan syarat bukti QA masih memuat sisa pemindahan D9.

Findings:
- id: P2-R26-F1
  severity: medium
  rule: D14, T07
  path: docs/plans/2026-12-24-recommendation-approval.md:153
  evidence: T32 mengaudit dua helper, tetapi `apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts:239–245` juga mengambil `FOR UPDATE OF po, supplier`. Jalur reversal mencapai lock itu sebelum penolakan legacy. Pada PO legacy yang diterima sebagian, reversal dapat memegang PO sambil menunggu supplier. Pembatalan melalui helper baru T32 dapat memegang supplier yang sama sambil menunggu PO, sehingga terbentuk siklus lock.
  fix: Masukkan `postReversalTransaction` ke audit, Files, dan Ownership T32. Terapkan urutan supplier lalu PO. Tambahkan uji yang menahan lock supplier dan memastikan reversal belum mengunci PO sambil menunggu. Pertahankan respons reversal yang berlaku.

- id: P2-R26-F2
  severity: medium
  rule: N8
  path: docs/plans/2026-12-24-recommendation-approval.md:205
  evidence: N8 pada baris 269–271 menetapkan tujuh checkpoint dan memindahkan checkpoint be-cancel bersama D9. T84 masih meminta pemeriksaan delapan berkas bukti. T87 pada baris 208 juga mensyaratkan delapan berkas berstatus PASS.
  fix: Ganti hitungan di T84 dan T87 dengan daftar tujuh berkas bukti yang ditetapkan N8.

- id: P2-R26-F3
  severity: low
  rule: N6, N16
  path: docs/plans/2026-12-24-recommendation-approval.md:263
  evidence: N6 masih menyatakan bahwa basis mengubah mapping alokasi `resolveDetail`, `mapPurchaseOrderDetail`, serta input alokasi `amendPurchaseOrder` dan `planAmendLineQuantity`. T15 memindahkan bagian D9 tersebut dan tabel Shared files pada baris 504–506 tidak mencatat perubahan itu sebagai pekerjaan basis.
  fix: Hapus entri perubahan basis D9 dari N6. Pertahankan fungsi yang masih dimiliki be-approve untuk perubahan Recommendation di tabel Shared files.

Coverage: Seluruh plan dan delta `ae9551ddd7`, semua slice dan disposisi ronde 25, serta T24–T34 secara mendalam terhadap dokumen modul dan sumber terkait. Pemeriksaan mencakup pemetaan AC, AB, dan BR, bukti integrasi, ownership fungsi, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA. Pemisahan yang diperiksa memakai lima trek setelah fork sesuai SB1.

Limitations: Review statis baca-saja. SHA mengikuti input review. Git, `team:whoami`, tes, gate, mutasi, dan rehearsal tidak dijalankan. Sumber dump produksi masih `PENDING`.
## Slice P3

Verdict: REVISE
Summary: **[Certain]** Rencana sudah memindahkan D9 ke `bugfix/po-cancel-allocation-unit` sesuai SB1. Integrasi belum memiliki langkah wajib untuk menyiapkan ulang database uji setelah rebase, dan QA masih meminta delapan bukti keamanan meski rencana menetapkan tujuh.

Round 25 findings now in this slice:

- P3-R25-F1, P1-R25-F1, P4-R25-F1: not fixed — SB1 memindahkan aturan penutupan parsial dan kasus ujinya ke cabang D9.
- P3-R25-F2: not fixed — SB1 memindahkan rumus kapasitas amend dan kasus ujinya ke cabang D9. T40 tetap menguji pengecualian BR26.
- P3-R25-F3, P1-R25-F2, P4-R25-F2: not fixed — SB1 memindahkan kontrak payload penutupan dan fixture bersama ke cabang D9.
- P3-R25-F4: not fixed — T92 menjadi baris pindahan. Koreksi ekspektasi mutasi G11 dan G12 perlu diverifikasi pada rencana D9.
- P1-R25-F3, P4-R25-F4: not fixed — SB1 memindahkan bukti render setelah dialog cancel ditutup dan pemulihan AC62 ke cabang D9.
- P1-R25-F4: not fixed — SB1 memindahkan `ALLOCATION_STABLE_ORDER` beserta perubahan query detail ke cabang D9.
- PU1: fixed — T78 membuktikan replay pada check 4 untuk unit bersama. T12 membuktikan rollback dan pembacaan ulang setelah `P2002` untuk unit berbeda.
- PU2: fixed — `flow.md:188–193` menetapkan himpunan unit kosong ketika planning group tetap. T25 menguji kasus ini dengan unit lock yang ditahan.
- PU3: fixed — T77 memeriksa hilangnya kotak tanda tangan grup utama A dan tetap tampilnya entri approver unit B.
- PS: partly fixed — Graf 92 baris memiliki 130 dependensi, tanpa siklus, edge antartrek paralel, atau dependensi ke tugas pindahan. Instruksi N6 dan QA masih perlu diselaraskan.

Findings:

- id: P3-R26-F1
  severity: medium
  rule: D01, BR16, SB1
  path: docs/plans/2026-12-24-recommendation-approval.md:535
  evidence: T6 sudah menerapkan A dan B ke database slot contract. Integrasi memakai ulang slot itu (`:551`), sementara langkah rebase hanya memeriksa dan mengganti nama folder migrasi. T74–T79 memakai runner terarah yang tidak menjalankan migrasi (`apps/api/scripts/test-parallel.ts:304–309`). Akibatnya, T75 dan T79 dapat memanggil implementasi cancel D9 pada database yang belum memiliki skema D9. Jika nama A atau B berubah, riwayat database lama juga masih memakai nama sebelumnya.
  fix: Tambahkan prasyarat integrasi milik ARC setelah rebase dan sebelum T74. Terapkan migrasi D9, A, dan B sesuai urutan final pada slot uji terisolasi dengan riwayat yang sesuai. Pakai database uji baru jika A atau B telah diterapkan dengan nama lama. Jalankan `migrate status` dan buat ulang Prisma Client sebelum hand-off.
- id: P3-R26-F2
  severity: medium
  rule: N8, flow §7, SB1
  path: docs/plans/2026-12-24-recommendation-approval.md:205
  evidence: T84 dan T87 (`:208`) meminta delapan file bukti keamanan. N8 (`:269–271`) menetapkan tujuh checkpoint dan memindahkan checkpoint be-cancel. File kedelapan tidak memiliki produsen di rencana ini.
  fix: Buat T84 dan T87 merujuk ke tujuh file di N8. Catat bukti D9 sebagai bagian dari hand-off dependensi jika diperlukan.
- id: P3-R26-F3
  severity: low
  rule: N6, N14, SB1
  path: docs/plans/2026-12-24-recommendation-approval.md:264
  evidence: N6 masih menyebut mapping `resolveDetail`, pass-through `mapPurchaseOrderDetail`, serta input `amendPurchaseOrder` dan `planAmendLineQuantity` sebagai perubahan basis sebelum fork. T15 (`:136`) memindahkan perubahan D9 tersebut, dan tabel Shared files (`:504–506`) tidak menetapkannya sebagai perubahan basis.
  fix: Hapus perubahan D9 dari daftar basis N6. Pertahankan kepemilikan T39 dan T40 untuk perubahan Recommendation pada fungsi terkait.
- id: P3-R26-F4
  severity: low
  rule: FS12, SB1
  path: docs/plans/2026-12-24-recommendation-approval.md:203
  evidence: T82 meminta agar entri deviasi dialog cancel dipertahankan dan mengutip `ui.md:370–371`, yang sekarang membahas print. `ui.md:359–362` menempatkan perubahan DS-M07 dialog cancel di cabang D9 yang harus sudah digabung sebelum T82.
  fix: Batasi perubahan T82 pada dialog Recommendation dan Hapus Draft. Ikuti status deviasi dialog cancel yang tercatat setelah cabang D9 digabung.

Coverage: Seluruh rencana dan struktur dependensinya, tugas T35–T42 secara mendalam, serta pemindahan T43–T46 dan T92. Pemeriksaan mencakup kontrak preview dan approve, idempotensi, lock order, batching, Draft PO, publish, detail, delete, replace, matriks AC/AB/BR, bukti integrasi terkait, kepemilikan fungsi, urutan merge, grup peluncuran, slot uji, checkpoint keamanan, CODE review, ledger, hand-off, migrasi, rehearsal, dan QA.

Limitations: Review statis baca-saja pada SHA yang diberikan. Perbaikan D9 dan nilai golden fixture di cabang terpisah belum dapat diverifikasi dari checkout ini. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan.
## Slice P4

Verdict: REVISE
Summary: **[Certain]** T49 masih mensyaratkan migrasi C setelah migrasi itu pindah ke cabang D9. Penamaan ulang migrasi A/B belum disertai langkah untuk menyiapkan ulang database uji, dan QA masih meminta delapan bukti keamanan dari tujuh checkpoint aktif.

Round 25 findings now in this slice:
- P1-R25-F1–F4, P3-R25-F1–F4, P4-R25-F1, F2, F4: not fixed — SB1 memindahkan temuan D9 ke `bugfix/po-cancel-allocation-unit`. Penyelesaiannya berada di luar P4 r26.
- P4-R25-F3: fixed — T47 menahan lock unit asal hingga `unitsOfWorkOrders` membaca identitas lama. Kedua endpoint harus mengembalikan `STALE_RM_WORK_ORDER` tanpa perubahan data.
- P4-R25-F5: fixed — T80 mencatat kedua path sebagai baca-saja dan memutasi hook di salinan terpisah. T18 dan T80 memegang bukti AC53; T62 sudah melepasnya.
- PU1: fixed — T78 membuktikan replay pada check 4 untuk unit bersama. T12 mempertahankan rollback dan pembacaan ulang `P2002` untuk unit berbeda.
- PU2: fixed — `flow.md:188–193` menetapkan himpunan unit kosong saat planning group tetap. T25 menguji cabang yang dipakai T30 dan T74.
- PU3: fixed — T48 dan T77 memeriksa kedua kotak tanda tangan dari grup utama A dan entri approver yang tetap terlihat dari unit B.
- PS: partly fixed — Graf bebas siklus dan dependensi antartrek paralel. Sisa inkonsistensi migrasi, ownership, dan bukti keamanan tercatat di bawah.

Findings:
- id: P4-R26-F1
  severity: medium
  rule: SB1, BR20, A20
  path: docs/plans/2026-12-24-recommendation-approval.md:170
  evidence: T49 masih meminta uji backfill “after A, B, and C”. T7 memindahkan C, N2 menetapkan A/B lalu backfill, dan be-legacy menutup T49 sebelum rebase D9.
  fix: Jalankan bukti backfill T49 setelah A dan B pada Fork SHA. Jalankan bukti urutan D9 → A/B → backfill pada rehearsal T81 setelah rebase.
- id: P4-R26-F2
  severity: medium
  rule: D11, A20, flow §6.4
  path: docs/plans/2026-12-24-recommendation-approval.md:535
  evidence: T6 sudah menerapkan A/B ke database dev dan test. Baris 551 memakai ulang slot tersebut untuk integrasi dan QA. Jika ARC mengganti nama direktori A/B setelah rebase, riwayat database masih mencatat nama lama dan `migrate deploy` dapat mencoba SQL A/B lagi.
  fix: Tetapkan nama final A/B sebelum penerapan pertama. Jika nama harus berubah, siapkan slot dev dan test lokal baru dari riwayat migrasi final sebelum T74.
- id: P4-R26-F3
  severity: medium
  rule: SB1, N8, flow §7
  path: docs/plans/2026-12-24-recommendation-approval.md:208
  evidence: N8 mencantumkan tujuh checkpoint aktif setelah be-cancel keluar. T84 dan T87 masih meminta delapan berkas bukti keamanan, tanpa tugas yang menghasilkan berkas kedelapan.
  fix: Gunakan tujuh berkas checkpoint N8 sebagai daftar verifikasi T84 dan T87.
- id: P4-R26-F4
  severity: low
  rule: N14, RA5, PS
  path: docs/plans/2026-12-24-recommendation-approval.md:168
  evidence: Verification T47 memakai `recommendation-stage.shared.ts` untuk resolusi identitas dan lock barrier. Path basis tersebut belum tercantum sebagai baca-saja di Files T47 atau ownership be-legacy pada baris 490.
  fix: Tambahkan path tersebut sebagai baca-saja di kedua tempat.
- id: P4-R26-F5
  severity: low
  rule: SB1, N6, N16
  path: docs/plans/2026-12-24-recommendation-approval.md:264
  evidence: N6 masih menyerahkan seam pembatalan pada `resolveDetail`, `mapPurchaseOrderDetail`, `amendPurchaseOrder`, dan `planAmendLineQuantity` ke pemilik trek setelah fork. T15 dan tabel ownership sudah memindahkan seam D9 tersebut.
  fix: Hapus seam D9 dari daftar serah-terima N6. Pertahankan seam Recommendation milik T14, T18, T39, dan T40 sesuai tabel ownership.

Coverage: Seluruh plan dan disposisi r25, dengan pemeriksaan mendalam T47–T67, T91, keluaran fe-basis, matriks AC/AB/BR P4, serta bukti integrasi terkait. Graf 92 tugas memiliki 130 dependensi, tanpa siklus atau edge antartrek paralel. Tiga referensi ke nomor lebih tinggi sesuai N14. Saya juga memeriksa urutan merge, grup peluncuran, slot uji, checkpoint keamanan, CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA.

Limitations: Review statis baca-saja atas SHA yang diberikan. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Sumber dump produksi masih `PENDING`.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding is ACCEPTED. Duplicates share one fix. No high finding. No new business rule.
Orchestrator facts for this round:
- The contract worker runs T6 phase A now in worktree ../ERP-FLAMBOYAN-recommendation-approval-v3-contract (branch
  feature/recommendation-approval-v3-contract from ae9551ddd7), databases flamboyan_recappr and flamboyan_recappr_test,
  Redis port 6406 (dev REDIS_DB 15, test 14). The migration folder names are fixed: 20261230000000_recommendation_enums (A)
  and 20261230000100_recommendation_approval (B), so they sort after the D9 migrations.
- The Purchase lockPurchaseOrder order fix is in both plans (this T32 and D9 T10). D9 merges first, so D9 T10 owns it.
Directions labels: SC1–SC7

Directions:
- SC1 Early start (P1-R26-F1): write the Plan gate override in Execution Context and in the task rows: T6, T8, T9, T90, and
  T10-T17 may run before the start bundle (user 2026-12-24); T5 is waived for that start and still runs at the start bundle;
  executor claude:opus for contract and be-basis until Sonnet returns (2026-12-26 10:00 UTC), then the roster as before. The
  contract track works in the worktree and branch above; ARC merges it into `<branch>` with `git merge --no-ff` after T90 (the
  merge commit is the contract SHA). Replace lines 523-527 accordingly.
- SC2 Migration names and the database slot (P1-R26-F2, P3-R26-F1, P4-R26-F2): write the fixed folder names above; no folder
  is renamed after D9 arrives. Integration and QA use a new database pair that the orchestrator creates after the staging merge
  of SC3 and migrates from empty with `migrate deploy`; T74-T79 run only after that deploy, because the scoped runner does not
  migrate (`apps/api/scripts/test-parallel.ts:304-309`).
- SC3 Staging merge, not rebase (P1-R26-F3): replace the rebase of N16 with `git merge --no-ff origin/staging` into `<branch>`
  after D9 is in staging and before the T73 build check; T73 depends on that merge; the PRD row edits stay on their commits.
- SC4 Seven evidence files (P1-R26-F4, P2-R26-F2, P3-R26-F2, P4-R26-F3): T84 and T87 name the seven files of N8.
- SC5 One deploy runbook (P1-R26-F5): N2 and T82 state one start condition and one done condition: stop API and worker; the D9
  release (its two migrations and the repair) is already deployed or runs first in the same window; then A, B, and the
  backfill; then start the API and the worker.
- SC6 Lock audit (P2-R26-F1 and the duplicate fix): T32 also audits `receipt.service.ts:239-245` (`FOR UPDATE OF po, supplier`)
  against the revise lock order and tests the legacy partly received reversal path. T32 drops the lockPurchaseOrder order fix
  and depends on D9 T10 for it; it keeps only the revise lock order test.
- SC7 T49 backfill (P4-R26-F1): the backfill test runs after A and B only.
- Lows: apply as written.
- PS Rerun the sweep with every check of round 3.
