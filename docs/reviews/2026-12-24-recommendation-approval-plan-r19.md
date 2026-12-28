# PLAN review r19 — Recommendation approval

- Reviewed commit: 9a2a9aa789 (delta 1387e3c956..9a2a9aa789)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
  (P1 contract, basis, fork, merges, integration, QA; P2 be-core; P3 be-approve and be-cancel; P4 be-legacy and FE)
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-opus-5-5), Orca worker ctx_abf03df84cad (dispatch ctx_1d834d9f8a13)
- Verdict: REVISE (P1, P2, P3, P4); 0 high, 11 medium, 3 low
- Round: 19; the user lifted the cap at r5 and chose to continue at r13 ("Keep going until APPROVED")
- Review checkout: detached scratch checkout at 9a2a9aa789; `git status --short` empty before and after

## Slice P1

Verdict: REVISE  
Summary: **[Certain]** Graf 92 tugas memiliki 143 dependensi, bebas siklus, dan tidak memiliki edge langsung antartrek paralel. Bukti integrasi masih perlu memastikan bahwa mutasi AC54b membaca 2010 WO dan bahwa uji replay membedakan lookup kedua dari pemulihan `P2002`.

Round 18 findings now in this slice:

- P1-R18-F1: fixed — T78 dan M78-8 memakai spy jalur penulisan Draft PO untuk unit B, dengan K2 sebagai kontrol positif.
- P1-R18-F2: partly fixed — T74 menempatkan penulis pertama di depan replay pada lock C. General save hanya membuat satu WO per transaksi.
- P1-R18-F3: fixed — T74 menahan supplier S0 sebelum approve mengambil lock supplier lain. T30 menguji bahwa item save yang mempertahankan grup dapat berjalan saat submit memegang lock unit.
- P1-R18-F4, P2-R18-F2, P3-R18-F3: fixed — N18 mengizinkan mutasi helper milik trek yang dipertahankan setelah audit, dengan bukti pemulihan dan GREEN.
- P1-R18-F5: fixed — N18 menetapkan pesan `deadlock detected` pada `logger.error` sebagai bukti RED, serta hasil HTTP dan data akhir sebagai bukti GREEN.
- P2-R18-F1: fixed — M78-1 dan M78-2 memindahkan kedua lookup submit melewati pemeriksaan yang diuji.
- P3-R18-F1: partly fixed — T49 menguji indeks, T12 memuat race lintas unit, dan T78 memuat race satu unit. Bukti belum membedakan jalur pemulihan kedua race secara deterministik.
- P3-R18-F2: fixed — M78-9 memotong halaman tepat pada 200 baris sebelum menerapkan filter READY.
- P4-R18-F1: fixed — T77 membaca kotak A saat terbuka, lalu memeriksa bahwa kotak A hilang dan entri WO B tetap tampil.
- P4-R18-F2: fixed — M79-1 menetapkan dua kasus RED terpisah pada mutasi yang sama.
- PS: partly fixed — Pemeriksaan graf lulus, termasuk empat pengecualian penomoran. Bukti race dan satu referensi Ownership masih perlu diperbaiki.

Findings:

- id: P1-R19-F1  
  severity: medium  
  rule: AC54b, T07, PU2  
  path: docs/plans/2026-12-24-recommendation-approval.md:187  
  evidence: T74 mengantrekan satu General save pada C sebelum replay, lalu mengharapkan 20 WO baru sebelum replay mendapat lock. `rm-forecast.service.ts:266–279` memproses satu item dan periode per transaksi. Setelah commit pertama, replay dapat memperoleh lock eksklusif C dan menghitung 1991 WO. Pada kondisi itu M74-5 tetap bisa mengembalikan hasil replay.  
  fix: Gunakan satu Prodev upsert untuk membuat 20 WO dalam unit DRAFT C. Antrekan transaksi itu sebelum replay. Buktikan bahwa mutasi M74-5 membaca 2010 WO dan mengembalikan 422. `prodev/work-order.service.ts:92–96,149–164` mendukung seluruh batch dalam satu transaksi.

- id: P1-R19-F2  
  severity: medium  
  rule: S11, T07, PU1  
  path: docs/plans/2026-12-24-recommendation-approval.md:191  
  evidence: Pada race K3, hilangnya lookup kedua masih dapat menghasilkan satu penulisan Draft PO. Permintaan kedua melihat `ALREADY_APPROVED`, mencoba menyimpan hasil, lalu mendapat `P2002` dan mengembalikan hasil lama. Jumlah Draft PO dan baris akhir tetap sama. T12 di baris 125 menyebut race lintas unit dan read-back `P2002`, tetapi belum memastikan bahwa kedua lookup di bawah lock selesai sebelum insert pertama.  
  fix: Pada K3, assert bahwa permintaan kedua berhenti di check 4 tanpa mencoba insert action request. Pada T12, tahan kedua transaksi setelah lookup kedua sama-sama miss. Buktikan insert yang kalah mendapat `P2002`, mengembalikan 409 `IDEMPOTENCY_CONFLICT`, dan me-rollback efeknya. Pertahankan uji indeks T49.

- id: P1-R19-F3  
  severity: low  
  rule: N14, PS  
  path: docs/plans/2026-12-24-recommendation-approval.md:492  
  evidence: T78 menambahkan `recommendation-action-request.shared.ts` sebagai sumber read-only untuk M78-1 dan M78-2. Baris Ownership `integration` belum mencantumkannya.  
  fix: Tambahkan path tersebut sebagai read-only untuk T78 pada baris Ownership `integration`.

Coverage: Seluruh plan dan delta `9a2a9aa789`, keempat slice R18 beserta disposisinya, dan bagian dokumen modul serta sumber yang dirujuk P1. Pemeriksaan mendalam mencakup T1–T23, T68–T90, cakupan AC/AB/BR terkait, migrasi dua fase, seam, ownership fungsi, fork, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, CODE review, ledger, hand-off, rehearsal, records, dan QA.

Limitations: Pemeriksaan statis menggunakan checkout dan delta yang diberikan. SHA, ketersediaan dump produksi, dan hasil runtime belum diverifikasi secara independen. Review berlangsung dalam mode baca-saja, tanpa Git, tes, gate, mutasi, atau rehearsal.
## Slice P2

Verdict: REVISE

Summary: **[Certain]** T74 belum membuktikan bahwa 20 WO baru sudah tersimpan sebelum replay memperoleh lock unit C. Graf 92 tugas dan 143 dependensi bebas siklus dan memenuhi pemisahan trek paralel.

Round 18 findings now in this slice:

- P2-R18-F1: fixed — M78-1 dan M78-2 memindahkan kedua lookup replay submit, termasuk lookup ulang di bawah lock.
- P2-R18-F2 / P1-R18-F4: fixed — N18 mengizinkan mutasi helper milik trek yang dipertahankan setelah audit dan menetapkan kegagalan `NOWAIT`.
- P1-R18-F2: partly fixed — T74 menetapkan C sebagai DRAFT dan mengantrekan writer sebelum replay, tetapi satu General save hanya membuat satu WO.
- P1-R18-F3: fixed — T74 menahan approve pada S0 sebelum supplier pengganti terkunci. Fixture mempertahankan grup, sehingga set unit yang perlu dikunci untuk perpindahan kosong.
- P1-R18-F5: fixed — N18 meminta bukti deadlock dari `logger.error` pada RED serta hasil HTTP dan data akhir pada GREEN.
- P1-R18-F1 / P3-R18-F1: fixed — T78 memeriksa percobaan tulis dengan spy dan kontrol K2. Race unit yang sama membuktikan lookup kedua, sementara T49 dan T12 memegang bukti indeks unik dan pemulihan P2002.
- P3-R18-F2: fixed — M78-9 memotong halaman tepat pada 200 baris sebelum menerapkan filter READY.
- P4-R18-F1: fixed — T77 memeriksa kotak tanda tangan A saat terbuka dan setelah selesai, serta memastikan entri approver B tetap tampil.
- PS: partly fixed — Graf lulus dengan empat pengecualian penomoran yang disetujui. Skenario RED M74-5 masih perlu writer yang dapat menambah 20 WO dalam satu transaksi.

Findings:

- id: P2-R19-F1
  severity: medium
  rule: AC54b, T07, PS1
  path: docs/plans/2026-12-24-recommendation-approval.md:187
  evidence: T74 mengantrekan satu General save pada C, lalu mengandalkan transaksi itu untuk menaikkan jumlah WO dari 1990 ke 2010. `saveWorkOrder` menangani satu item dan periode per transaksi serta hanya dapat membuat satu WO (`apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts:266–278,311–326`). Replay dapat memperoleh lock C setelah jumlah naik ke 1991. Dalam keadaan itu, mutasi M74-5 tetap lolos batas 2000 dan mengembalikan hasil tersimpan.
  fix: Jadikan C unit Discontinue berstatus DRAFT dan gunakan satu panggilan `saveWorkOrders` yang membuat 20 WO dalam satu transaksi. Pastikan writer mengantre sebelum replay dan buktikan 2010 WO sudah tersimpan sebelum replay memperoleh lock C. Jalankan M74-5 dengan fixture yang sama dan harapkan 422 pada RED.

Coverage: Plan dan delta `9a2a9aa789`, seluruh slice dan disposisi ronde 18, serta T24–T34 terhadap dokumen modul, kode sumber, dan matriks AC/AB/BR. Pemeriksaan pembagian kerja mencakup Fork SHA, kepemilikan fungsi, urutan merge, bukti integrasi, checkpoint keamanan, Codex CODE review, ledger, hand-off, slot tes, dan grup peluncuran. Saya juga memeriksa rencana migrasi dua fase, rehearsal, dan QA.

Limitations: Pemeriksaan statis dalam sandbox baca-saja. SHA mengikuti input review. Hasil runtime dan rehearsal belum diverifikasi. Saya tidak menjalankan Git, tes, atau gate, dan tidak mengubah file.
## Slice P3

Verdict: REVISE
Summary: **[Certain]** Graf 92 tugas dan 143 dependensi bebas siklus serta tidak memiliki dependensi antartrek paralel. Bukti replay masih memerlukan jadwal transaksi yang dapat diulang, dan T38 perlu menetapkan domain lock untuk draft delete.

Round 18 findings now in this slice:

- P1-R18-F1: fixed — M78-8 memakai spy untuk membuktikan replay K tidak mencoba menulis Draft PO B, dengan K2 sebagai kontrol.
- P1-R18-F2: partly fixed — T74 menempatkan writer C di depan replay, tetapi satu General save hanya dapat menambah satu WO.
- P1-R18-F3: partly fixed — T74 menahan supplier S0 sebelum approve memperoleh supplier B, tetapi T25 belum menetapkan bahwa save yang mempertahankan grup melewati unit lock.
- P1-R18-F4, P2-R18-F2, P3-R18-F3: fixed — N18 mengizinkan edit dan revert pada helper milik trek yang dipertahankan setelah audit.
- P1-R18-F5: fixed — N18 meminta bukti `deadlock detected` dari `logger.error` dan memeriksa hasil HTTP serta data akhir pada GREEN.
- P3-R18-F1: partly fixed — T49 membuktikan indeks unik dan T12 menamai jalur pemulihan P2002, tetapi race T12 masih dapat selesai lewat lookup biasa.
- P3-R18-F2: fixed — M78-9 memotong halaman tepat 200 baris sebelum filter, sehingga baris cadangan ke-201 tidak menyamarkan kegagalan.
- P4-R18-F2: fixed — M79-1 menjalankan perbandingan supplier dan Tambah ke PO sebagai dua kasus RED terpisah.
- PS: partly fixed — Graf dan empat pengecualian penomoran sesuai N14. Skenario RED M74-5 masih belum menjamin total 2010 WO.

Findings:

- id: P3-R19-F1  
  severity: medium  
  rule: AC54b, T07, PS1  
  path: docs/plans/2026-12-24-recommendation-approval.md:187  
  evidence: T74 mengantrekan satu General save pada unit C. `rm-forecast.service.ts:266–278,311–320` membuat paling banyak satu WO per transaksi. Replay dapat memperoleh lock C setelah total naik dari 1990 ke 1991, sehingga M74-5 tetap hijau saat pemeriksaan batas dipindah sebelum lookup kedua.  
  fix: Gunakan satu Discontinue bulk save yang membuat 20 WO dalam transaksi yang sama. Pertahankan antrean pada C dan buktikan seluruh 20 WO sudah tersimpan sebelum replay memperoleh lock C.

- id: P3-R19-F2  
  severity: medium  
  rule: AC55, AC55b, D14, T07  
  path: docs/plans/2026-12-24-recommendation-approval.md:138  
  evidence: T30 dan T74 memerlukan item save yang dapat commit saat submit atau approve memegang unit lock. `flow.md:185–192` menjamin save tanpa perpindahan tidak ditolak, tetapi tidak menetapkan bahwa unit lock dilewati. T25 dapat tetap mengambil lock atas grup asal dan tujuan yang sama. Jika itu terjadi, approve menunggu S0 dan item save menunggu unit yang dipegang approve.  
  fix: Nyatakan di T25 bahwa penggantian preferred supplier yang mempertahankan grup mengambil set unit kosong. Pertahankan pembacaan ulang setelah item lock dan uji bahwa save dapat commit saat unit lock ditahan.

- id: P3-R19-F3  
  severity: medium  
  rule: S11, T07, PT1  
  path: docs/plans/2026-12-24-recommendation-approval.md:125  
  evidence: T12 mengirim key yang sama untuk dua unit berbeda secara paralel. Tanpa penghalang setelah lookup kedua, transaksi yang kalah dapat membaca row pemenang sebelum mencoba insert. Respons `IDEMPOTENCY_CONFLICT` dan satu hasil tersimpan tetap terpenuhi walaupun pemulihan P2002 rusak.  
  fix: Tahan kedua transaksi setelah lookup kedua memastikan key belum ada. Lepaskan keduanya untuk mencapai insert, lalu buktikan P2002, rollback penulisan transaksi yang kalah, dan pembacaan ulang row pemenang.

- id: P3-R19-F4  
  severity: medium  
  rule: D14, T07  
  path: docs/plans/2026-12-24-recommendation-approval.md:151  
  evidence: `flow.md:218–225,243` mewajibkan `SUPPLIER_CATEGORY` shared sebagai pernyataan pertama draft delete. T38 mulai dari pembacaan WO dan hanya menguji bahwa unit lock mendahului PO lock. `deleted-draft.service.ts:120–125` belum mengambil domain lock, sehingga implementasi dapat melewatkannya dan tetap lulus verifikasi T38.  
  fix: Tetapkan domain lock sebagai pernyataan pertama T38. Tahan domain lock eksklusif dalam pengujian dan buktikan draft delete menunggu sebelum membaca alokasi atau mengambil unit lock.

Coverage: PLAN `9a2a9aa789`, delta, keempat slice dan disposisi ronde 18, T35–T46 dan T92, dokumen modul terkait, serta bukti integrasi yang memakai keluaran be-approve dan be-cancel. Pemeriksaan mencakup matriks AC/AB/BR, seam basis, kepemilikan fungsi, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, Codex CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA.

Limitations: Pemeriksaan statis dalam sandbox baca-saja. SHA mengikuti input review. Ketersediaan dump produksi dan hasil runtime belum diverifikasi. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Tidak ada berkas yang diubah.
## Slice P4

Verdict: REVISE  
Summary: **[Certain]** Graf 92 tugas dan 143 dependensi bebas siklus, tanpa dependensi antartrek paralel. Perbaikan P4 dari r18 sudah masuk, tetapi plan masih perlu memastikan urutan lock, verifikasi cutover, dan bukti UI AC23b.

Round 18 findings now in this slice:

- P4-R18-F1: fixed — T77 dan M77-4 memeriksa kotak grup utama A sebelum dan sesudah penutupan, serta entri `approvers` B secara terpisah.
- P4-R18-F2: fixed — M79-1 menetapkan dua kasus RED independen untuk perbandingan supplier dan “Tambah ke PO”.
- P1-R18-F1: fixed — T78 mengamati pemanggilan penulis Draft PO pada replay K, dengan K2 sebagai kontrol positif.
- P3-R18-F1: fixed — T49 menguji constraint unik, T12 mempertahankan pembacaan ulang setelah P2002, dan T78 menguji replay pada pemeriksaan 4 sesuai disposisi yang diterima.
- P1-R18-F3: partly fixed — T74 menahan S0 sebelum lock supplier lain. T25 belum menetapkan cabang tanpa lock unit yang diperlukan agar item save dapat commit.
- PS: partly fixed — Graf memenuhi empat pengecualian penomoran N14. Sweep masih menemukan celah verifikasi dan penjadwalan.

Findings:

- id: P4-R19-F1  
  severity: medium  
  rule: D14, T07, AC55, AC55b  
  path: docs/plans/2026-12-24-recommendation-approval.md:187  
  evidence: T74 menahan approve pada S0 sambil menunggu item save selesai. T25 di baris 138 tidak menetapkan bahwa save dengan grup tetap melewati lock unit. `flow.md:181–195` menjamin save tanpa perpindahan diterima, tetapi belum menjamin save itu bebas dari lock unit. Jika save meminta lock unit yang dipegang approve, penghalang T74 tertahan. T30 memakai asumsi yang sama.  
  fix: Tetapkan cabang grup tetap di T25. Uji bahwa save dapat commit saat unit terkait terkunci, lalu tetap membaca ulang grup setelah memperoleh lock item.

- id: P4-R19-F2  
  severity: medium  
  rule: BR20, R17, T07  
  path: docs/plans/2026-12-24-recommendation-approval.md:162  
  evidence: T49 menguji hasil backfill, pengulangan, dan antrean dua pemanggil. Semua assertion hasil akhir itu dapat lulus jika membership terlanjur di-commit sebelum `approval_released_at`. BR20 dan `data.md:279–285` mewajibkan keduanya terlihat bersama.  
  fix: Tambahkan kasus gagal setelah insert membership dan sebelum update release. Baca dari koneksi lain dan buktikan membership baru tidak terlihat, release tetap null, dan percobaan berikutnya menyimpan keduanya.

- id: P4-R19-F3  
  severity: medium  
  rule: AC23b, L217, L268  
  path: docs/plans/2026-12-24-recommendation-approval.md:413  
  evidence: Matriks memetakan AC23b hanya ke T24. `ui.md:285–290` juga mewajibkan pesan 422 tampil pada field kuantitas. `work-order-dialog.tsx:87–95` menampilkan pesan pada field hanya jika detail galat menunjuk `work_order_quantity`. Bentuk galat lain jatuh ke toast.  
  fix: Tambahkan bukti field ke T52 dan matriks. Gunakan envelope 422 yang dibuktikan T24, lalu pastikan pesan tampil pada input kuantitas dan dialog tetap terbuka.

- id: P4-R19-F4  
  severity: medium  
  rule: flow §6.4  
  path: docs/plans/2026-12-24-recommendation-approval.md:538  
  evidence: Slot Postgres dan Redis membatasi runner per pasangan. T16 menjalankan suite API penuh saat fe-basis dapat menjalankan typecheck. Keenam track juga menjadwalkan typecheck tanpa antrean bersama. `docs/ai-development-flow.md:458` mensyaratkan satu gate berat pada satu mesin.  
  fix: Tambahkan antrean per mesin untuk suite penuh, gate, dan typecheck. Pertahankan peluncuran track paralel dan slot tes masing-masing.

- id: P4-R19-F5  
  severity: low  
  rule: L009, N18, T02  
  path: docs/plans/2026-12-24-recommendation-approval.md:160  
  evidence: T47 meminta kasus sign dan revoke RM serta Prodev gagal dahulu. T13 di baris 126 sudah memasang guard dan menguji rute tersebut untuk ketiga status unit sebelum Fork SHA. N18 juga belum menetapkan metode mutasi untuk regresi replay T47.  
  fix: Pisahkan kasus baru T47 dari regresi T13. Rujuk bukti RED/GREEN T13 dan tetapkan metode N18 untuk mutasi replay T47.

- id: P4-R19-F6  
  severity: low  
  rule: N2, L009  
  path: docs/plans/2026-12-24-recommendation-approval.md:162  
  evidence: T49 menjalankan SQL A dan B, tetapi assertion yang dinamai berfokus pada B dan urutan folder. Hilangnya `PRIORITY_UPDATED` dari A dapat lolos karena kasus yang disebut tidak menyimpan baris perubahan dengan nilai itu.  
  fix: Periksa empat nilai enum baru setelah A, lalu mutasikan salinan A dengan menghapus satu nilai per kasus.

Coverage: T47–T67 dan T91, keluaran basis, matriks AC/AB/BR, bukti integrasi terkait, disposisi r18, graf dependensi, kepemilikan fungsi, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, Codex CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA.

Limitations: Pemeriksaan statis memakai checkout dan delta yang diberikan. SHA dan ketersediaan dump produksi mengikuti bukti yang tersedia. Saya tidak menjalankan Git, tes, gate, mutasi, atau rehearsal, dan tidak mengubah file.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding is ACCEPTED, the low findings included. Duplicates share one fix.
Directions labels: PV1–PV5

Directions:
- PV1 No-move item save takes no unit lock (P3-R19-F2, P4-R19-F1; the [Likely] assumption of r18 was not in the design):
  flow.md "Planning group move" step 1 counts origin and destination even when they are equal, so a no-move save locks the
  unit EXCLUSIVE today. Decide it in the design (technical, no business rule): when the planning group does not change,
  the affected unit set is empty and step 2 takes no unit lock; the preferred supplier change stays covered by the supplier
  lock and the re-read of flow.md:235. Write it in flow.md step 1, T25 (a test: a held unit lock does not block a no-move
  item save; a move still waits), and keep T30 and T74 on it.
- PV2 WO bound race (P1-R19-F1, P2-R19-F1, P3-R19-F1): one General save creates at most one WO
  (rm-forecast.service.ts:266-278, 311-320). Reach 2010 with a seeded 2009 plus one queued save, or with 20 saves that all
  commit before the replay gets C (queue them on the held lock and assert all 20 committed before release of the replay).
- PV3 Key race proofs (P1-R19-F2, P3-R19-F3): spy on the draft write step so the K3 race proves zero writes by the losing
  request; T12 adds a barrier after the second lookup so the losing transaction reaches the insert and P2002.
- PV4 Lock and visibility (P3-R19-F4, P4-R19-F2): T38 asserts `SUPPLIER_CATEGORY` shared as the first statement of draft
  delete (flow.md:218-225, 243), with a held exclusive domain lock; T49 asserts that no reader sees the membership without
  `approval_released_at` (one transaction; a concurrent read during a held backfill sees neither).
- PV5 UI error and heavy gates (P4-R19-F3, P4-R19-F4, and the low findings): T24 or the FE task asserts the 422 detail
  points at `work_order_quantity` and the field shows it (work-order-dialog.tsx:87-95); the plan adds one shared heavy-gate
  queue for all tracks (flow §6.4 Heavy gates: full `bun run test`, `turbo gate`, `typecheck` one at a time on the machine),
  owned by the orchestrator, with the order in the Environment per track. Apply each low finding as written.
- PS Rerun the sweep with every check of round 3, and trace every changed race against flow.md:181-243.
