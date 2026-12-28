# PLAN review r14 — Recommendation approval

- Reviewed commit: be93d0270a (delta fd02e7cf94..be93d0270a)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
  (P1 contract, basis, fork, merges, integration, QA; P2 be-core; P3 be-approve and be-cancel; P4 be-legacy and FE)
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-opus-5-5), Orca worker ctx_abf03df84cad (dispatch ctx_db8168512a77)
- Verdict: REVISE (P1, P2, P3, P4); 0 high, 11 medium, 4 low
- Round: 14; the user lifted the cap at r5 and chose to continue at r13 ("Keep going until APPROVED")
- Review checkout: detached scratch checkout at be93d0270a; `git status --short` empty before and after

## Slice P1

Verdict: REVISE

Summary: **[Certain]** Graf 92 tugas bebas siklus dan tidak memiliki dependensi antartrek paralel. Aturan mutasi integrasi masih bertentangan dengan kepemilikan kode, dan T80 belum menetapkan bukti RED untuk pemulihan setelah jawaban pembatalan hilang.

Round 13 findings now in this slice:

- P1-R13-F1, P4-R13-F4: partly fixed — N18 mengizinkan salinan scratch dan mencatat RED serta GREEN. Baris 324–325 masih menugaskan empat tugas integrasi untuk memutasi kode trek sendiri.
- P1-R13-F2, P2-R13-F1: fixed — T6 menempatkan field pada skema yang sesuai dan memeriksa nilai setelah parsing, termasuk `false` dan kompatibilitas payload lama.
- P1-R13-F3, P4-R13-F1: fixed — T48 dan T77 menetapkan tanda tangan aktif, referensi tanda tangan, nama dan URL berbeda, serta fingerprint yang sesuai. T77 meminta mutasi yang melewati filter.
- P1-R13-F4: fixed — T68–T73 membangun ulang API sebelum typecheck web. Execution Context menetapkan build API pertama untuk setiap worktree FE.
- P1-R13-F5: fixed — Files T90 mencantumkan keempat skema dan tes yang dirujuk sebagai sumber baca.
- P1-R13-F6: fixed — Commit merge T73 menetapkan PRD `built`, `Next: BE, FE`. T82 menetapkan `qa`, `Next: QA`.
- P1-R13-F7: fixed — T85 menugaskan QA menyimpan hasil reviewer dan SHA yang ditinjau.
- P1-R13-F8: fixed — GitHub mencantumkan checklist `docs` dan `qa`, tujuh branch trek, serta feature branch secara terpisah.
- P1-R13-F9: fixed — Execution Context mencatat PLAN sampai `APPROVED` dan mempertahankan batas CODE.
- P2-R13-F3: fixed — T77 menugaskan pemilik `be-core` menjalankan mutasi `approveWorkOrderWithClient` di worktree scratch dan mencatat RED serta GREEN.
- P3-R13-F1: fixed — T44 membaca salinan migration C melalui `RECOMMENDATION_MIGRATION_C_SQL` untuk RED pada slot `_test` milik `be-cancel`.
- PS: partly fixed — Graf lolos pemeriksaan statis. Daftar sumber baca dan mutasi integrasi masih memiliki celah.

Findings:

- id: P1-R14-F1
  severity: medium
  rule: L009, N18, PP1
  path: docs/plans/2026-12-24-recommendation-approval.md:324
  evidence: N18 menugaskan T74, T76, T78, dan T79 memutasi “the code of their own track”. Ownership baris 429 memberi trek `integration` hak tulis atas tes dan fixture. Mutasi T74 yang mendahulukan pemeriksaan batas, misalnya, menyentuh kode approve milik `be-approve` dari T37.
  fix: Tetapkan pemilik kode dan sasaran mutasi untuk setiap alur integrasi. Jalankan RED dari SHA integrasi di worktree scratch. Simpan RED, pembersihan salinan, dan GREEN di ledger `integration`.

- id: P1-R14-F2
  severity: medium
  rule: AC62, G4, N18
  path: docs/plans/2026-12-24-recommendation-approval.md:188
  evidence: T80 menguji bahwa dialog memuat ulang PO setelah 409 dan menampilkan jumlah yang dibatalkan. Mutasi yang direncanakan mengubah tautan dan satuan alokasi. Keduanya dapat gagal sebelum skenario 409 dijalankan, sehingga bukti RED belum menguji cabang pemulihan AC62.
  fix: Tambahkan mutasi yang melewati pemuatan ulang setelah `STALE_PURCHASE_ORDER_VERSION`. Pastikan tes gagal pada pemeriksaan permintaan reload atau jumlah yang tampil, lalu lulus kembali dengan kode asli.

- id: P1-R14-F3
  severity: low
  rule: AC3, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:188
  evidence: Untuk FP_LOCAL, T80 memeriksa kategori yang akhirnya dibuka. Jika token memilih `LOCAL` secara default, mutasi `category=local` dapat dibuang oleh parser dan router tetap membuka `LOCAL`. Guard saat ini memakai kategori pertama yang dapat dibaca ketika kategori absen. Lihat `apps/web/src/features/purchase/po/po-capability-guard.tsx:120–133`.
  fix: Periksa nilai `category` pada URL tautan sebelum navigasi untuk FFO, FP_IMPORT, dan FP_LOCAL. Pertahankan assertion kategori yang dibuka setelah navigasi.

- id: P1-R14-F4
  severity: low
  rule: L228, N14, PS
  path: docs/plans/2026-12-24-recommendation-approval.md:429
  evidence: T77 menamai `rm-work-order.shared.ts` sebagai sasaran mutasi dan memakai fixture tanda tangan T48. Files T77 dan Ownership integrasi belum mencantumkan sumber tersebut. Verification T90 juga menamai `discontinue-search.test.ts`, yang belum tercantum di Files T90.
  fix: Cantumkan sumber baca dan sasaran scratch di Files serta Ownership yang sesuai. Pertahankan hak tulis pada pemilik masing-masing.

Coverage: Seluruh rencana, delta, dan empat irisan ronde 13 beserta disposisinya. Pemeriksaan mendalam mencakup T1–T23, T68–T89, dan T90, termasuk kontrak, basis, fork, kepemilikan fungsi, urutan merge, checkpoint keamanan, CODE review, ledger, slot tes, grup peluncuran, bukti AC/AB/BR, rehearsal, records, dan QA.

Limitations: Pemeriksaan memakai checkout dan delta yang diberikan. SHA, status GitHub, dan ketersediaan dump produksi belum diverifikasi secara independen. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Tidak ada file yang diubah.
## Slice P2

Verdict: REVISE
Summary: **[Certain]** Tiga perbaikan r13 yang menyentuh `be-core` sudah masuk. Empat celah verifikasi masih terbuka pada batas alokasi Discontinue, perpindahan FG, submit kosong, dan perubahan supplier saat submit. Graf 92 tugas dan 143 dependensi asiklik, tanpa dependensi antartrek paralel.

Round 13 findings now in this slice:
- P2-R13-F1: fixed — T6 memeriksa nilai setelah parsing, termasuk `has_allocation: false`, dan kompatibilitas payload lama.
- P2-R13-F2: fixed — T29 menahan lock baris WO sampai kedua PATCH menunggu, lalu memeriksa satu 200, satu 409, satu kenaikan versi, dan satu riwayat.
- P2-R13-F3: fixed — T77 menugaskan mutasi identitas kepada pemilik `be-core` pada salinan SHA integrasi, dengan bukti untuk kedua route.
- P1-R13-F1 / P4-R13-F4: fixed — N18 menetapkan pemilik, lokasi salinan, dan pencatatan RED, revert, serta GREEN untuk mutasi lintas track.
- PS: partly fixed — Graf, urutan merge, dan pengecualian penomoran N14 konsisten. Bukti cakupan yang dirinci di bawah masih terbuka.

Findings:
- id: P2-R14-F1
  severity: medium
  rule: BR16, T07
  path: docs/plans/2026-12-24-recommendation-approval.md:132
  evidence: T24 menyebut batas alokasi dan menguji lock untuk Discontinue. AC23b tidak ditetapkan per writer. `material.service.ts:234–248` saat ini melewati setiap WO beralokasi. Perilaku itu bisa lolos pada Discontinue meski `flow.md:172–175` mewajibkan 422 di bawah batas dan mengizinkan simpan pada atau di atas batas.
  fix: Uji route Discontinue dengan alokasi 100, batal 40, dan target hasil perhitungan 50 lalu 60. Periksa 422 tanpa perubahan pada kasus pertama dan simpan berhasil dengan alokasi utuh pada kasus kedua.

- id: P2-R14-F2
  severity: medium
  rule: BR3, BR14b, AC40e
  path: docs/plans/2026-12-24-recommendation-approval.md:133
  evidence: Kasus khusus bulk `plan_purchase` hanya menguji perpindahan yang ditolak dan perubahan tanpa perpindahan. Implementasi yang menolak semua perpindahan FG akan lulus keduanya. `README.md:266` juga mewajibkan perpindahan yang sah, riwayat di kedua unit, dan pemulihan konfirmasi kosong sesuai kuantitas.
  fix: Uji perpindahan FG yang berhasil melalui jalur bulk. Periksa `WO_MOVED_OUT` dan `WO_MOVED_IN`, lalu gunakan tujuan `CONFIRMED_EMPTY` dengan WO positif dan nol.

- id: P2-R14-F3
  severity: medium
  rule: BR14, T02
  path: docs/plans/2026-12-24-recommendation-approval.md:138
  evidence: T30 mencakup submit dengan WO positif dan pemulihan konfirmasi kosong. Tidak ada kasus submit atas unit kosong. Matriks baris 378 hanya mengarahkan AC20a ke UI, sedangkan `api.md:273` menetapkan 422 `RECOMMENDATION_EMPTY` pada server.
  fix: Kirim submit valid untuk unit DRAFT tanpa WO positif. Periksa 422 `RECOMMENDATION_EMPTY` serta ketiadaan baris MAKER, action request, dan activity log baru.

- id: P2-R14-F4
  severity: medium
  rule: D14, AC55b, A23
  path: docs/plans/2026-12-24-recommendation-approval.md:138
  evidence: T30 menyebut AC55b tanpa menetapkan skenario yang mengubah preferred supplier setelah pembacaan pertama. Skenario AC40f yang dirinci menahan `SUPPLIER_CATEGORY`, sehingga submit baru membaca setelah perubahan selesai. Skenario itu tetap lulus jika pemeriksaan ulang yang diwajibkan `flow.md:235` dihapus.
  fix: Tetapkan race terpisah dengan item save yang mengganti preferred supplier dalam planning group yang sama. Pastikan submit membaca supplier lama sebelum item save commit, lalu periksa 409 `RECOMMENDATION_SUPPLIER_CHANGED` tanpa perubahan.

Coverage: Seluruh plan dan delta, disposisi r13 dari keempat slice, T24–T34, serta bagian dokumen modul dan sumber kode yang terkait. Pemeriksaan meliputi matriks AC/AB/BR, kepemilikan fungsi, bukti integrasi, grup peluncuran, slot tes, checkpoint keamanan, CODE review, ledger, hand-off, rehearsal, dan QA.

Limitations: Review statis memakai checkout dan delta yang diberikan. SHA tidak diverifikasi secara independen. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Tidak ada file yang diubah.
## Slice P3

Verdict: REVISE

Summary: **[Certain]** Graf 92 tugas dan 143 dependensi bebas siklus, tanpa dependensi langsung antartrek paralel. Fixture pecahan T44 ditolak sebelum migrasi C berjalan. Bukti isolasi kuota T37 dan prosedur mutasi integrasi masih perlu diperjelas.

Round 13 findings now in this slice:

- P1-R13-F1: fixed — N18 mengizinkan mutasi lintas pemilik di salinan scratch dan menetapkan pencatatan RED, revert, dan GREEN.
- P1-R13-F2: fixed — T6 menguji field detail PO setelah parsing, dan T38 menguji kewajiban alasan hapus.
- P1-R13-F3, P4-R13-F1: fixed — T77 memakai fixture T48 dengan tanda tangan aktif, fingerprint terkini, serta nama dan URL yang berbeda.
- P1-R13-F4: fixed — T69 dan T70 menjadwalkan build API setelah merge, sebelum typecheck web.
- P2-R13-F3: fixed — N18 menugaskan mutasi `approveWorkOrderWithClient` kepada pemilik `be-core` dan mewajibkan kedua tes rute gagal.
- P3-R13-F1: fixed — T44 membaca salinan SQL melalui `RECOMMENDATION_MIGRATION_C_SQL` dan mencatat hasil di ledger `be-cancel`.
- P3-R13-F2: partly fixed — T44 menambahkan angka pembeda yang tepat, tetapi constraint lama menolak fixture sebelum C.
- P3-R13-F3: partly fixed — T37 menambahkan aktor kedua dari IP yang sama, tetapi hanya memeriksa bahwa kedua responsnya bukan 429.
- P3-R13-F4: fixed — `material.route.ts` tercantum sebagai sumber baca di Files T35 dan Ownership.
- P4-R13-F3: fixed — T56 memeriksa nama item, kuantitas 40, dan MOQ 100 yang dirender, serta tercantum di matriks AC14.
- P4-R13-F4: fixed — N18 menempatkan mutasi writer T77 dan mutasi SQL T49 pada salinan scratch.
- PS: partly fixed — Graf dan pengecualian penomoran konsisten. Daftar sumber baca dan instruksi mutasi masih memiliki celah.

Findings:

- id: P3-R14-F1
  severity: medium
  rule: BR29, R28, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:152
  evidence: T44 memasukkan fixture sebelum A dan B. Constraint lama membatasi `cancelled_qty <= allocated_qty` (`apps/api/prisma/migrations/20260811160000_purchase_po_open_plan1/migration.sql:270`). Fixture dengan `cancelled_qty = 3.01` dan `allocated_qty = 1.00` gagal saat dimasukkan. Kolom `cancelled_line_qty` baru tersedia setelah B, sehingga kasus ini belum membuktikan penolakan oleh C.
  fix: Pertahankan fixture pra-B untuk menguji backfill. Untuk kasus pecahan, masukkan baris yang memenuhi constraint. Setelah B, tetapkan `cancelled_line_qty = 3.01` dan jalankan C. Pastikan SQL asli menolak dengan ID alokasi, sedangkan mutasi pembandingan setelah pembulatan menerima baris tersebut.

- id: P3-R14-F2
  severity: medium
  rule: S22, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:145
  evidence: T37 menerima setiap status selain 429 untuk aktor kedua. Pada pola rute yang dirujuk T35, `requirePerm` berjalan sebelum limiter (`apps/api/src/modules/application/forecast/discontinue/material/material.route.ts:25`). Respons 403 dari fixture aktor kedua yang salah izin akan meloloskan tes tanpa menguji kuotanya.
  fix: Beri aktor kedua `forecast:rm:approve`, unit yang siap, dan key baru. Setelah kuota aktor pertama habis, periksa bahwa preview dan approve aktor kedua sama-sama menjawab 200 dari IP yang sama.

- id: P3-R14-F3
  severity: medium
  rule: L009, N18
  path: docs/plans/2026-12-24-recommendation-approval.md:319
  evidence: N18 menjalankan tes baru T75, T77, dan T80 dari checkout detached, sedangkan `feature-execute` menjalankan Verification sebelum commit (`.agents/skills/feature-execute/SKILL.md:100,106`). Checkout dari SHA sebelum commit belum berisi tes baru. N18 juga menyebut mutasi T79 sebagai mutasi kode trek sendiri, padahal T79 memutasi `findMergeDrafts` milik `be-approve` pada baris 187 dan 424.
  fix: Salin tes dan fixture tugas yang belum dikomit ke checkout scratch sebelum RED. Tetapkan pemilik `be-approve` sebagai pelaksana mutasi `findMergeDrafts`. Sebutkan file yang dimutasi untuk setiap skenario dan catat RED serta GREEN di ledger integrasi.

- id: P3-R14-F4
  severity: low
  rule: N14, L228
  path: docs/plans/2026-12-24-recommendation-approval.md:185
  evidence: T77 dan N18 merujuk `rm-work-order.shared.ts` untuk mutasi writer, tetapi Files T77 dan Ownership integrasi tidak mencantumkannya sebagai sumber baca. T37 juga merujuk `rate.limit.ts` tanpa mencantumkannya di Files T37.
  fix: Tambahkan kedua sumber ke Files dan perbarui entri Ownership terkait. Pertahankan mutasi produksi di salinan scratch sesuai N18.

Coverage: Seluruh rencana dan disposisi ronde 13, dengan pemeriksaan mendalam T35–T46 dan T92. Saya memeriksa kontrak dan seam basis, bukti AC/AB/BR, kepemilikan fungsi, urutan merge, peluncuran, slot tes, checkpoint keamanan, CODE review, ledger, hand-off, rehearsal migrasi, dan QA.

Limitations: Review statis memakai checkout dan delta yang diberikan. SHA `be93d0270a` belum diverifikasi secara independen. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Tidak ada file yang diubah.
## Slice P4

Verdict: REVISE  
Summary: **[Certain]** Graf 92 tugas dan 143 dependensi asiklik, tanpa dependensi antartrek paralel. T47 masih menempatkan pemeriksaan status unit sebelum validasi target pada approve tunggal Kandidat WO. Fixture T48 dan T77 membuktikan penyaringan dua kotak tanda tangan, tetapi belum membuktikan penyaringan koleksi `approvers`.

Round 13 findings now in this slice:

- P1-R13-F1, P2-R13-F3, P4-R13-F4: fixed — N18 menetapkan salinan scratch, pemilik mutasi, dan bukti RED, revert, serta GREEN untuk T49, T77, dan T80.
- P1-R13-F2, P2-R13-F1: fixed — T6 menempatkan field pada skema yang sesuai dan memeriksa nilai hasil parsing, termasuk `has_allocation: false`.
- P1-R13-F3, P4-R13-F1: partly fixed — T48 dan T77 mengisi tanda tangan aktif dengan fingerprint yang cocok. Fixture belum mengisi sumber data terpisah untuk `approvers`.
- P1-R13-F4: fixed — T68–T71 membangun ulang deklarasi API sebelum typecheck web T72 dan T73. Setiap worktree FE juga mendapat build awal.
- P4-R13-F2: fixed — T47 menambahkan dua WO IMPORT di luar cakupan dan satu ID yang tidak ada ke permintaan bulk LOCAL. Ketiganya harus menghasilkan `NOT_FOUND` tanpa perubahan data.
- P4-R13-F3: fixed — T56 memeriksa nama item, `quantity: 40`, dan `min_buy: 100` yang dirender. Matriks AC14 mencantumkan T56.
- P4-R13-F5: fixed — Files T48 dan Ownership `be-legacy` mencantumkan `candidates-approvers.tsx` sebagai baca-saja.
- PS: partly fixed — Graf dependensi lolos. Daftar sumber baca T48 dan T77 masih kurang.

Findings:

- id: P4-R14-F1  
  severity: medium  
  rule: S05, BR27  
  path: docs/plans/2026-12-24-recommendation-approval.md:155  
  evidence: T47 menempatkan closure guard sebelum `approveWorkOrderWithClient`. Pada approve tunggal Kandidat WO, `candidates.service.ts:131–138` mengunci unit dari ID WO di body, lalu memeriksa kategori item di URL. Kecocokan WO dengan item dan periode baru diperiksa di `rm-work-order.shared.ts:140–148`. Guard pada posisi yang direncanakan dapat mengembalikan kode closure untuk WO di luar cakupan sebelum pemeriksaan itu menghasilkan 404. Kasus bulk baru tidak melewati jalur ini.  
  fix: Validasi kaitan WO dengan item dan periode yang diotorisasi sebelum mengevaluasi closure guard, dalam transaksi dan urutan lock yang sama. Tambahkan kasus route yang membandingkan respons untuk WO di luar cakupan dengan respons untuk ID yang tidak ada.

- id: P4-R14-F2  
  severity: medium  
  rule: BR27, AC27e, L471  
  path: docs/plans/2026-12-24-recommendation-approval.md:156  
  evidence: Fixture T48 dan T77 mengisi `user_signatures` serta baris MAKER dan APPROVER. Itu mengisi `sign_off` dan `approver_sign_off`. Koleksi `approvers` berasal dari pembacaan lain di `candidates.approvers.service.ts:27–31`. `loadApprovers` membaca WO APPROVED dengan `approved_by` dan `approved_at`, serta mengambil gambar dari `approved_signature_id` di `sign-off.shared.ts:65–86`. Tes dapat tetap lulus jika penyaringan ID untuk koleksi itu dilewati dan fixture sejak awal tidak menghasilkan entri untuk WO yang disaring.  
  fix: Isi snapshot approver pada WO dari unit yang harus tampil dan unit yang harus disaring. Gunakan nama dan tanda tangan berbeda. Buktikan bahwa melewati filter ID pada `loadApprovers` membuat tes gagal, terpisah dari mutasi filter dua kotak tanda tangan.

- id: P4-R14-F3  
  severity: low  
  rule: N14, L228  
  path: docs/plans/2026-12-24-recommendation-approval.md:426  
  evidence: Files T48 mencantumkan `sign-off.shared.ts` sebagai sumber baca fixture baru, tetapi Ownership `be-legacy` belum mencantumkannya. T77 dan N18 juga menamai `rm-work-order.shared.ts` sebagai target mutasi baru, sementara Files T77 dan Ownership integrasi belum mencatat sumber tersebut.  
  fix: Catat kedua path sebagai baca-saja pada trek yang memakainya. Pertahankan mutasi T77 di salinan scratch sesuai N18.

Coverage: T47–T67 dan T91, keluaran `fe-basis`, bukti integrasi terkait, bagian dokumen modul yang dirujuk, serta disposisi keempat irisan ronde 13. Pemeriksaan mencakup matriks AC/AB/BR, kepemilikan fungsi, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA.

Limitations: Review statis memakai checkout dan delta yang diberikan. SHA tidak diverifikasi secara independen. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Tidak ada file yang diubah.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding is ACCEPTED, the low findings included. Duplicates share one fix.
Directions labels: PQ1–PQ4

Directions:
- PQ1 Mutation scope and timing (P1-R14-F1, P3-R14-F3, P1-R14-F2): the integration tasks mutate only in a scratch copy, by
  the N18 rule, also when the code belongs to a merged track; name the file per task (T74, T76, T78, T79). The scratch copy
  is taken from the working tree after the new tests exist (or from the task commit), not from a SHA before them. The T80
  mutation targets the AC62 recovery branch (reload after 409 and the shown cancelled amount), so RED proves that branch.
- PQ2 Writer and submit cases (P2-R14-F1, P2-R14-F2, P2-R14-F3, P2-R14-F4): AC23b per writer, Discontinue included (422
  below the allocation, save at or above it, flow.md:172-175); the bulk `plan_purchase` legal move with history in both
  units and the empty confirmation restore (README:266); submit of an empty unit → 422 RECOMMENDATION_EMPTY (api.md:273);
  AC55b changes the preferred supplier between the first read and the re-read (flow.md:235), with a held lock that makes
  the order certain.
- PQ3 Fixtures the schema accepts (P3-R14-F1, P3-R14-F2): the T44 pre-migration fixture respects the old CHECK
  (`cancelled_qty <= allocated_qty`, migration 20260811160000 line 270) and reaches the bound case through the migrated
  values; the second actor in T37 holds the right permission and gets 200.
- PQ4 Legacy paths (P4-R14-F1, P4-R14-F2, and the low findings): the single Kandidat WO approve checks WO-item-period match
  before the closure guard result is used (or states the order with a test for a WO of another item); the approvers
  fixture also fills the APPROVED WO rows that `loadApprovers` reads (`approved_by`, `approved_at`).
- PS Rerun the sweep with every check of round 3.
