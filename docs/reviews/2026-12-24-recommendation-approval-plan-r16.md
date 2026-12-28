# PLAN review r16 — Recommendation approval

- Reviewed commit: c146285565 (delta a807b0b0c9..c146285565)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
  (P1 contract, basis, fork, merges, integration, QA; P2 be-core; P3 be-approve and be-cancel; P4 be-legacy and FE)
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-opus-5-5), Orca worker ctx_abf03df84cad (dispatch ctx_55a8839f8a8f)
- Verdict: REVISE (P1, P2, P3, P4); 0 high, 12 medium, 4 low
- Round: 16; the user lifted the cap at r5 and chose to continue at r13 ("Keep going until APPROVED")
- Review checkout: detached scratch checkout at c146285565; `git status --short` empty before and after

## Slice P1

Verdict: REVISE  
Summary: **[Certain]** Graf 92 tugas bebas siklus dan tidak memiliki dependensi langsung antartrek paralel. Bukti RED integrasi masih belum lengkap. Dua mutasi yang sudah ditentukan tidak menghasilkan kegagalan yang dijanjikan dengan fixture saat ini.

Round 15 findings now in this slice:
- P1-R15-F1: partly fixed — N18 menambahkan target untuk AC22, AC36, AC49, dan AB12. Mutasi AC22 dan AB12 masih perlu diperbaiki.
- P1-R15-F2: fixed — N18 menyalin perubahan produksi, tes, dan fixture yang belum dikomit, lalu mewajibkan GREEN pada salinan sebelum mutasi.
- P1-R15-F3: fixed — T48 dan T77 memakai dua akun `approved_by` berbeda dan membuktikan bahwa `loadApprovers` tanpa filter mengembalikan keduanya.
- P1-R15-F4: fixed — Files dan Ownership sekarang mencantumkan `po.service.ts`, `use.po.ts`, `po-capability-guard.tsx`, dan komponen tautan T53.
- P3-R15-F1: fixed — Prosedur PR1 mencakup kode baru T40 dan mengizinkan edit serta revert untuk mutasi pada kode tugas sendiri.
- P3-R15-F2: partly fixed — N18 mengaitkan replay approve ke T37 dan mencantumkan `po.service.ts` pada T79. Sebagian skenario integrasi masih belum punya target mutasi yang spesifik.
- P4-R15-F2: fixed — Prosedur PR1 mencakup filter baru T48 dan menetapkan bukti GREEN sebelum RED.
- P4-R15-F3: fixed — Files T80 dan Ownership integrasi mencantumkan hook cancel, guard kategori, dan komponen tautan T53.
- PS: partly fixed — Semua dependensi merujuk tugas yang ada dan semua ID AC, AB, serta BR muncul dalam matriks. Pemetaan mutasi, Files, dan Ownership masih belum lengkap untuk beberapa bukti integrasi.

Findings:
- id: P1-R16-F1
  severity: medium
  rule: L009, N18, PF5, PR2
  path: docs/plans/2026-12-24-recommendation-approval.md:333
  evidence: N18 menjanjikan satu mutasi per alur. T74 juga menguji approve melawan reject, perpindahan grup, perubahan `source` supplier, dan penambahan 20 WO tanpa replay. N18 hanya menentukan mutasi untuk replay dan pembacaan ulang supplier. T75 hanya menentukan mutasi konkret untuk urutan lock cancel. T77 belum menentukan mutasi untuk AC15c, AC8b, atau audit repair yang harus bertahan setelah draft dihapus. Mutasi bucket T79 juga tidak menguji urutan pemeriksaan versi dan status pada AC62.
  fix: Petakan setiap skenario yang dijanjikan ke file, fungsi, pemilik, satu perubahan, dan assertion RED. Sinkronkan Files dan Ownership. Untuk AC62, balik urutan pemeriksaan versi dan status secara terpisah dan pastikan resend menghasilkan 400 sebagai bukti RED.

- id: P1-R16-F2
  severity: medium
  rule: AC22, L009, PR2
  path: docs/plans/2026-12-24-recommendation-approval.md:338
  evidence: Mutasi AC22 meminta pemeriksaan revise menghitung alokasi draft yang sudah dihapus. `deleted-draft.service.ts:152–158` menghapus alokasi, baris PO, dan PO. Sesuai `flow.md:392–398`, pembacaan revise hanya melihat alokasi yang masih ada. Mengubah pemeriksaan tersebut tidak menyediakan baris yang diperlukan untuk menghasilkan 409.
  fix: Targetkan perubahan yang bisa diamati. Misalnya, jalankan revise sebelum delete sebagai kontrol 409, lalu jalankan delete yang pada salinan mutasi mengembalikan sukses sambil mempertahankan draft dan alokasinya. Buktikan bahwa revise sesudahnya tetap ditolak.

- id: P1-R16-F3
  severity: medium
  rule: S11, AB12, L009, PR2
  path: docs/plans/2026-12-24-recommendation-approval.md:342
  evidence: T78 mengirim ulang KS1 setelah revise dan sebelum S2, saat unit berada di `REVISION_REQUIRED`. Submit menerima stage itu menurut `flow.md:70–72`. Memindahkan lookup replay setelah pemeriksaan stage tetap mengembalikan hasil tersimpan. Assertion yang mengharapkan RED 409 tetap lulus dengan mutasi tersebut.
  fix: Pertahankan fixture T78 dan pindahkan lookup replay setelah pemeriksaan `lifecycle_id`. Pastikan KS1 dengan ID lama menghasilkan `SIGN_OFF_STALE` pada salinan mutasi dan replay 200 dengan kode asli.

- id: P1-R16-F4
  severity: low
  rule: N14, N18, PR1
  path: docs/plans/2026-12-24-recommendation-approval.md:313
  evidence: N18 menyatakan bahwa “every mutation runs in a scratch copy”, lalu cara (b) mengarahkan T39, T40, dan T48 untuk mengedit dan memulihkan kode di worktree tugas. Kedua instruksi berlaku pada mutasi yang sama.
  fix: Batasi kewajiban salinan scratch pada cara (a). Nyatakan cara (b) sebagai pilihan untuk kode tugas sendiri sesuai PR1.

Coverage: Seluruh plan, delta, empat slice dan disposisi ronde 15, serta bagian terkait dalam dokumen modul. Pemeriksaan mendalam mencakup T1–T23, T68–T89, dan T90, termasuk kontrak, basis, fork, kepemilikan fungsi, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, CODE review, ledger, bukti AC/AB/BR, rehearsal, records, dan QA.

Limitations: Pemeriksaan statis menggunakan checkout dan delta yang diberikan. SHA `c146285565` dan ketersediaan dump produksi belum diverifikasi secara independen. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Tidak ada file yang diubah.
## Slice P2

Verdict: REVISE  
Summary: **[Certain]** T24 dan T30 memenuhi dua perbaikan be-core dari putaran 15. Bukti RED untuk AC22, replay AB12, dan beberapa race revisi masih perlu diperbaiki.

Round 15 findings now in this slice:

- P2-R15-F1: fixed — T24 dan baris AC52 mencakup Discontinue dengan target 0 dan alokasi batal penuh. Tes mengharuskan 409 serta WO dan alokasi tetap utuh.
- P2-R15-F2: fixed — T30 mengganti A saja dengan B saja dalam grup yang sama. Penghalang commit memastikan submit mengunci A dan menunggu lock item sebelum membaca ulang supplier.
- P1-R15-F1: partly fixed — N18 kini menunjuk mutasi terpisah untuk AC22 dan replay AB12. Kedua mutasi masih perlu disesuaikan agar menghasilkan RED pada skenario yang direncanakan.
- P1-R15-F2, P3-R15-F1, P4-R15-F2: fixed — N18 menyalin perubahan produksi, tes, dan fixture setelah GREEN. Salinan harus lulus sebelum setiap mutasi.
- PS: partly fixed — Graf 92 tugas dan 143 dependensi bebas siklus dan tanpa edge langsung antartrek paralel. Daftar `Files` be-core masih melewatkan sumber baca yang disebut di Verification.

Findings:

- id: P2-R16-F1  
  severity: medium  
  rule: AC22, BR15, L009, N18  
  path: docs/plans/2026-12-24-recommendation-approval.md:338  
  evidence: T76 menghapus draft melalui rute asli sebelum merevisi. `deleted-draft.service.ts:152–158` menghapus alokasi, baris PO, dan PO itu sendiri. Mutasi pemeriksaan `open_qty` atas alokasi aktif tidak memiliki baris draft tersebut untuk dihitung, sehingga 409 yang dijanjikan tidak terbukti.  
  fix: Tetapkan mutasi yang secara eksplisit memasukkan alokasi dari snapshot audit penghapusan ke daftar penghalang. Buktikan draft yang sama memblokir revisi sebelum dihapus, lalu revisi berhasil setelah dihapus.

- id: P2-R16-F2  
  severity: medium  
  rule: AB12, S11, L009, N18  
  path: docs/plans/2026-12-24-recommendation-approval.md:342  
  evidence: T78 mengirim ulang KS1 setelah revisi dan sebelum S2. Stage saat itu `REVISION_REQUIRED`, yang diterima submit menurut `flow.md:72`. Memindahkan lookup replay ke sesudah pemeriksaan stage saja masih dapat mengembalikan hasil tersimpan.  
  fix: Pertahankan skenario replay setelah revisi dan buat mutasi menjalankan pemeriksaan `lifecycle_id` sebelum mengembalikan hasil tersimpan. Wajibkan RED berupa 409 `SIGN_OFF_STALE` dan GREEN berupa respons tersimpan tanpa sign-off baru.

- id: P2-R16-F3  
  severity: medium  
  rule: D14, T07, L009, N18  
  path: docs/plans/2026-12-24-recommendation-approval.md:185  
  evidence: T75 menjanjikan satu mutasi untuk setiap race. N18:328 hanya menetapkan mutasi urutan lock helper Purchase yang dibuktikan oleh `NOWAIT` pada kasus cancel B. Belum ada mutasi yang membuktikan pembacaan ulang pada cancel A, race revisi dengan draft delete atau replace, maupun hasil `WRONG_STAGE` saat revisi mendahului approve.  
  fix: Tetapkan satu mutasi dan assertion RED yang membedakan setiap race. Catat sasaran dan pemiliknya di N18 serta sumber bacanya di `Files` dan Ownership integrasi.

- id: P2-R16-F4  
  severity: low  
  rule: N14, L228  
  path: docs/plans/2026-12-24-recommendation-approval.md:140  
  evidence: Verification T30 memakai item save dan menunjuk `item-supplier.service.ts:223–232`, tetapi `Files` T30 tidak mencantumkan kedua sumber itu. Verification T24 juga menunjuk `schema.prisma:2382` tanpa entri sumber baca pada tugas atau Ownership be-core.  
  fix: Cantumkan sumber tersebut sebagai baca-saja pada tugas terkait. Tambahkan `schema.prisma` sebagai baca-saja pada Ownership be-core.

Coverage: Saya membaca seluruh rencana dan delta, keempat slice serta disposisi r15, dan arahan putaran sebelumnya. Pemeriksaan mendalam mencakup T24–T34, matriks AC/AB/BR, bukti integrasi terkait, kepemilikan fungsi, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA.

Limitations: SHA mengikuti checkout dan delta yang diberikan. Ketersediaan dump produksi dan hasil runtime belum diverifikasi. Saya tidak menjalankan Git, tes, gate, mutasi, atau rehearsal, dan tidak mengubah berkas.
## Slice P3

Verdict: REVISE
Summary: **[Certain]** Graf 92 tugas dan 143 dependensi bebas siklus serta tidak memiliki dependensi antartrek paralel. Slice P3 masih perlu memperjelas batas transaksi approve dan melengkapi bukti RED untuk beberapa alur integrasi.

Round 15 findings now in this slice:

- P3-R15-F1, P1-R15-F2: fixed — N18 memasukkan perubahan produksi, tes, dan fixture ke salinan scratch serta mewajibkan GREEN sebelum mutasi. T40 memakai edit dan pemulihan pada worktree sendiri.
- P3-R15-F2: partly fixed — N18 menyebut berkas approve dan mengaitkan replay dengan T37. T79 sudah mencantumkan `po.service.ts`, tetapi beberapa mutasi integrasi masih belum memiliki sasaran yang sesuai.
- P1-R15-F1: partly fixed — N18 menambah sasaran untuk AC22, AC36, total AC49, dan replay submit AB12. Mutasi AC22 masih tidak dapat menghasilkan RED lewat pembacaan alokasi yang ditentukan.
- P1-R15-F3: fixed — T77 memakai dua akun `approved_by` berbeda dan memeriksa bahwa hasil tanpa filter memuat keduanya.
- P1-R15-F4, P4-R15-F3: fixed — Files dan Ownership mencantumkan sumber mutasi cancel T79 serta hook, guard, dan komponen tautan T80.
- PS: partly fixed — Graf lulus pemeriksaan. Files T77 masih melewatkan sasaran mutasi AC47.

Findings:

- id: P3-R16-F1
  severity: medium
  rule: A05, D14, S11
  path: docs/plans/2026-12-24-recommendation-approval.md:333
  evidence: N18 menempatkan pemeriksaan key, batas WO, stage, id, dan konten di controller. T36 menempatkan transaksi dan unit lock di service. `flow.md:115–119` mengharuskan pemeriksaan kedua atas key dan pemeriksaan state berjalan di bawah unit lock yang melindungi penulisan. Jika pemeriksaan dijalankan sebelum transaksi T36, reject dapat mengubah stage di antara pemeriksaan dan penulisan.
  fix: Tempatkan pemeriksaan yang membaca data di service. Nyatakan bahwa pemeriksaan kedua atas key, batas WO, stage, id, konten, dan penulisan memakai transaksi yang sama. Arahkan mutasi T74 dan T78 ke fungsi service tersebut.

- id: P3-R16-F2
  severity: medium
  rule: L009, N18, AC54b
  path: docs/plans/2026-12-24-recommendation-approval.md:335
  evidence: T74 meminta mutasi per race. N18 hanya menyebut perubahan urutan pemeriksaan replay dan penghapusan pembacaan ulang supplier. Mutasi replay tidak menguji klausa pertama AC54b, yaitu permintaan baru yang harus melihat kenaikan dari 1990 ke 2010 WO. Race approve melawan reject, perpindahan grup, dan perubahan `source` supplier juga belum memiliki mutasi tersendiri.
  fix: Tetapkan fungsi, satu perubahan, dan assertion RED untuk tiap race. Untuk klausa pertama AC54b, hitung WO sebelum unit lock dalam salinan scratch dan buktikan assertion 422 gagal.

- id: P3-R16-F3
  severity: medium
  rule: L009, AC22, PR2
  path: docs/plans/2026-12-24-recommendation-approval.md:338
  evidence: Mutasi AC22 meminta revise menghitung alokasi dari draft yang sudah dihapus. T76 memakai delete sungguhan, dan `deleted-draft.service.ts:152–158` menghapus alokasi, baris PO, dan PO. Mengubah filter pada pembacaan alokasi yang masih tersimpan tidak dapat membuat alokasi tersebut muncul kembali.
  fix: Tentukan mutasi yang bisa diamati. Misalnya, buat revise keliru memakai event `DRAFT_PO_CREATED` sebagai blocker setelah draft dihapus. Buktikan revise berubah dari sukses menjadi 409.

- id: P3-R16-F4
  severity: medium
  rule: L009, N18, AB8, AC62
  path: docs/plans/2026-12-24-recommendation-approval.md:342
  evidence: Mutasi T78 yang memindahkan lookup replay hanya menghasilkan RED pada key lama K1. AB8 memakai key baru K2, sehingga mutasi itu tidak membuktikan penolakan terhadap id sign-off lama. Di T79, mutasi unit bucket gagal pada cancel pertama dan tidak menguji urutan pemeriksaan versi pada resend setelah cancel terminal.
  fix: Tambahkan mutasi terpisah untuk pemeriksaan id pada request dengan key baru. Tambahkan mutasi T79 yang memeriksa status sebelum `expected_version` dan membuat assertion 409 pada resend gagal.

- id: P3-R16-F5
  severity: low
  rule: N14, L228, AC47
  path: docs/plans/2026-12-24-recommendation-approval.md:187
  evidence: T77 meminta mutasi pada replace yang mengubah waktu `DRAFT_PO_CREATED` atau menambah event kedua. Files T77 tidak mencantumkan `po.service.ts`, dan N18 hanya merujuk sasaran itu sebagai “the other writers that its flows name.”
  fix: Cantumkan `po.service.ts` dan `replaceDraft` sebagai sumber baca dan sasaran mutasi scratch T77. Selaraskan N18 dan Ownership integrasi.

Coverage: Seluruh plan, delta, dan empat slice beserta disposisi ronde 15. Pemeriksaan mendalam mencakup T35–T46 dan T92, seam basis, bukti AC/AB/BR dan alur integrasi terkait, kepemilikan fungsi, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, Codex CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA.

Limitations: Review statis memakai checkout dan delta yang diberikan. SHA dan ketersediaan dump produksi belum diverifikasi secara independen. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Tidak ada file yang diubah.
## Slice P4

Verdict: REVISE
Summary: **[Certain]** T47 memperbaiki validasi periode Forecast RM, dan T48 serta T77 kini memakai akun approver yang berbeda. Graf 92 tugas bebas siklus dan tidak memiliki dependensi antartrek paralel. Dua bukti mutasi integrasi masih perlu diperbaiki.

Round 15 findings now in this slice:
- P4-R15-F1: fixed — T47 mencocokkan ID, item, sumber General, bulan, dan tahun sebelum memakai hasil closure guard. Uji lintas periode mengharapkan 404 tanpa perubahan.
- P4-R15-F2: fixed — N18 menyalin kode produksi, tes, dan fixture setelah GREEN. T48 memakai metode edit dan pemulihan untuk dua mutasi terpisah.
- P4-R15-F3: fixed — Files T80 dan Ownership integrasi mencantumkan hook cancel, guard PO, dan komponen tautan T53.
- P1-R15-F1: partly fixed — Mutasi AC49 dan replay submit AB12 punya sasaran serta assertion. Mutasi AC22 masih mengandalkan alokasi yang sudah dihapus.
- P1-R15-F2: fixed — N18 mewajibkan hasil GREEN pada salinan lengkap sebelum mutasi.
- P1-R15-F3: fixed — T48 dan T77 membuktikan `loadApprovers` mengembalikan kedua akun sebelum memeriksa hasil route yang terfilter.
- P1-R15-F4: fixed — Files T79 mencantumkan `po.service.ts`. Files T80 dan Ownership integrasi mencantumkan sasaran dari kedua trek frontend.
- P3-R15-F1: fixed — N18 memasukkan kode baru ke salinan sebelum mutasi dan menetapkan metode edit dan pemulihan untuk T40.
- P3-R15-F2: partly fixed — Sasaran T74, T76, T78, dan T79 lebih spesifik. T77 masih merujuk penulis dan mutasi yang belum ditetapkan.
- PS: partly fixed — Pemeriksaan statis mengonfirmasi 92 tugas, 143 dependensi, empat pengecualian penomoran yang disetujui, dan nol dependensi antartrek paralel. Daftar sasaran T77 masih kurang.

Findings:
- id: P4-R16-F1
  severity: medium
  rule: AC22, L009, N18, PR2
  path: docs/plans/2026-12-24-recommendation-approval.md:338
  evidence: Mutasi T76 meminta pemeriksaan revise menghitung alokasi Draft PO yang sudah dihapus. `deleted-draft.service.ts:152–158` menghapus alokasi, baris PO, dan PO dalam transaksi yang sama. Memperluas pembacaan revise tetap menghasilkan nol alokasi, sehingga mutasi yang ditentukan tidak menghasilkan 409.
  fix: Mutasikan jalur penghapusan di salinan scratch agar draft dan alokasinya masih ada saat revise berjalan. Catat assertion blocker yang gagal dan hasil GREEN setelah kode dipulihkan.

- id: P4-R16-F2
  severity: medium
  rule: L009, N14, N18, PR2
  path: docs/plans/2026-12-24-recommendation-approval.md:329
  evidence: T77 mengharuskan mutasi N18 untuk setiap alur. N18 menetapkan sasaran pengisian identitas WO, lalu merujuk “the other writers that its flows name”. Sebagai contoh, AC23g belum memiliki file, fungsi, atau perubahan yang membuat assertion retensi audit gagal. Files T77 juga belum mencantumkan jalur penghapusan draft sebagai sasaran mutasi scratch.
  fix: Tetapkan file, fungsi, perubahan, dan assertion RED untuk setiap alur T77 yang wajib dimutasi. Sinkronkan Files dan Ownership dengan sasaran tersebut.

- id: P4-R16-F3
  severity: low
  rule: N18, PR1
  path: docs/plans/2026-12-24-recommendation-approval.md:313
  evidence: N18 menyatakan setiap mutasi berjalan di luar repo. Baris 322 dan 350 mengizinkan edit dan pemulihan di worktree tugas, termasuk untuk T48. Kedua instruksi memberi lokasi berbeda untuk mutasi yang sama.
  fix: Nyatakan syarat masing-masing metode di awal N18. Untuk metode edit dan pemulihan, catat diff pemulihan dan hasil GREEN.

Coverage: Seluruh plan, delta `c146285565`, dan disposisi ronde 15 dari keempat irisan. Pemeriksaan mendalam mencakup T47–T67, T91, keluaran fe-basis, cakupan AC/AB/BR terkait, bukti integrasi, kepemilikan fungsi, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA.

Limitations: Pemeriksaan statis memakai checkout dan delta yang diberikan. SHA dan ketersediaan dump produksi belum diverifikasi secara independen. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Tidak ada file yang diubah.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding is ACCEPTED, the low findings included. Duplicates share one fix.
Directions labels: PS1–PS4

Directions:
- PS1 Mutation claims match the mutations (P1-R16-F1, P2-R16-F3, P3-R16-F2, P4-R16-F2): stop the open claim "one mutation
  per flow". Each integration task (T74–T79) lists its races and rules in one table: rule, mutation (file, function, change),
  expected RED assertion. A rule without a mutation that can fail is listed as "proved by assertion only" with its reason.
  Keep the table short: one row per rule that the task proves.
- PS2 Feasible mutations (P1-R16-F2, P2-R16-F1, P3-R16-F3, P4-R16-F1, P1-R16-F3, P2-R16-F2, P3-R16-F4): the AC22 mutation
  removes the revise open-PO check (or skips the delete) so the RED is reachable; the T78 KS1 resend runs while the stage
  refuses submit (for example after S2 is WAITING_APPROVAL), and AB8 uses a mutation that accepts the old sign-off id for
  the new key K2; the T79 resend mutation targets the version check order after a cancel.
- PS3 Checks under the lock (P3-R16-F1): the second key check, the WO bound, the stage, the id, and the content checks run
  in the service inside the transaction under the unit lock (flow.md:115-119); the controller keeps only the first key
  lookup. Fix N18 and T36/T37 to that split, and point each mutation at the service.
- PS4 Low findings: apply each as written.
- PS Rerun the sweep with every check of round 3.
