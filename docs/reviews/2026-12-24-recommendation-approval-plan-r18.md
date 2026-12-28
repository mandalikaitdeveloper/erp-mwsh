# PLAN review r18 — Recommendation approval

- Reviewed commit: 1387e3c956 (delta 7d6d94dcda..1387e3c956)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
  (P1 contract, basis, fork, merges, integration, QA; P2 be-core; P3 be-approve and be-cancel; P4 be-legacy and FE)
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-opus-5-5), Orca worker ctx_abf03df84cad (dispatch ctx_6cbb8f5a2c8e)
- Verdict: REVISE (P1, P2, P3, P4); 0 high, 6 medium, 6 low
- Round: 18; the user lifted the cap at r5 and chose to continue at r13 ("Keep going until APPROVED")
- Review checkout: detached scratch checkout at 1387e3c956; `git status --short` empty before and after

## Slice P1

Verdict: REVISE  
Summary: **[Certain]** Graf 92 tugas bebas siklus dan tidak memiliki dependensi langsung antartrek paralel. Bukti replay AC16e masih belum membedakan jalur replay dari rollback, dan dua skenario T74 perlu menetapkan urutan lock yang dapat diulang.

Round 17 findings now in this slice:
- P1-R17-F1: fixed — M74-3 membuktikan bahwa supplier update menunggu domain lock eksklusif melalui `pg_locks`.
- P1-R17-F2: fixed — M74-1 mengharapkan `SIGN_OFF_STALE` pada RED dan memeriksa bahwa kedua jalur tidak menyimpan APPROVER.
- P1-R17-F3: fixed — T76 menguji self-approve dengan versi terkini saat PO masih `PENDING_APPROVAL`, sebelum koreksi.
- P1-R17-F4: partly fixed — M78-8 membuang ekspektasi Draft PO yang mustahil tersimpan, tetapi assertion akhir tidak membuktikan jalur replay.
- P1-R17-F5: fixed — M78-9 memakai cursor kosong setelah 200 unit pertama disetujui.
- P1-R17-F6: fixed — T77, Ownership, dan N18 menyebut `getUnitHistory` serta `listUnitDraftPos`.
- P2-R17-F1: fixed — M74-3 memeriksa bahwa supplier update tertahan di domain lock sampai approve selesai.
- P2-R17-F2: fixed — M74-1 mempertahankan pembacaan MAKER setelah lock dan menguji perubahan kode respons.
- P2-R17-F3: fixed — T74 menambah 20 WO ke unit DRAFT C saat approve menunggu lock A. M74-4 mengharapkan hasil per unit pada RED.
- P2-R17-F4: fixed — M78-4 tetap mengirim S1 dan memakai S2 saat menulis APPROVER pada salinan mutasi.
- P2-R17-F5: fixed — M78-9 menempatkan 200 unit APPROVED sebelum satu unit READY dalam urutan cursor.
- P2-R17-F6: partly fixed — N18 menyebut helper lama, tetapi cara (b) masih mensyaratkan perubahan saat audit dapat menyatakan helper sudah benar.
- P3-R17-F1: fixed — M74-3 menjelaskan serialisasi oleh domain lock dan memeriksa tahap yang dibaca sesudah approve.
- P3-R17-F2: fixed — M74-1 menguji `RECOMMENDATION_WRONG_STAGE` pada GREEN dan `SIGN_OFF_STALE` pada RED.
- P3-R17-F3: fixed — T74 menahan A dan mengizinkan writer menambah WO ke C. M74-4 mengharapkan 200 dengan `WRONG_STAGE` untuk C pada RED.
- P3-R17-F4: partly fixed — M78-8 menjaga constraint unik, tetapi belum memeriksa apakah replay mencapai jalur penulisan Draft PO.
- P3-R17-F5: fixed — M79-1 mempertahankan guard BR28. Mutasi menawarkan draft yang salah dan menghasilkan 409 tanpa mengubah draft.
- P3-R17-F6: fixed — M77-2, M77-3, dan M77-7 menetapkan file serta fungsi yang sama dengan T77 dan Ownership.
- P4-R17-F1: fixed — T79 memeriksa supplier comparison dan hasil «Tambah ke PO» secara terpisah.
- P4-R17-F2: fixed — M76-4 menunjuk `listCandidatesForSupplierWhere`. M77-2, M77-3, M77-4, dan M77-7 menamai fungsi masing-masing.
- PS: partly fixed — Semua 143 dependensi valid. Empat pengecualian penomoran sesuai N14. Bukti mutasi dan aturan pemulihan masih memiliki celah.

Findings:
- id: P1-R18-F1  
  severity: medium  
  rule: PT1, S11, AC16e  
  path: docs/plans/2026-12-24-recommendation-approval.md:377  
  evidence: M78-8 hanya mengamati respons dan data akhir. Replay yang sempat mencoba menulis Draft PO B, terkena P2002, lalu membaca hasil lama akan lulus pada semua assertion itu.  
  fix: Pertahankan constraint unik. Tegaskan bahwa replay K tidak memasuki jalur penulisan Draft PO B. Gunakan K2 sebagai kontrol yang membuktikan pengamatan tersebut dapat mendeteksi penulisan.

- id: P1-R18-F2  
  severity: medium  
  rule: AC54b, T07, PS1  
  path: docs/plans/2026-12-24-recommendation-approval.md:186  
  evidence: Kasus replay M74-5 belum menetapkan unit yang tetap dapat ditulis atau urutan antreannya. Approve pertama memegang lock eksklusif atas semua unit permintaan. Jika replay memperoleh lock C sebelum writer, mutasi tetap menghitung 1990 WO dan bisa lulus.  
  fix: Gunakan C dalam tahap DRAFT dan pastikan approve pertama melewatinya. Antrekan writer pada C saat approve pertama masih memegang lock. Periksa bahwa commit writer terjadi sebelum replay menyelesaikan pengambilan lock. Pada RED, pastikan M74-5 menghitung 2010 WO dan mengembalikan 422.

- id: P1-R18-F3  
  severity: medium  
  rule: AC55, AC55b, D14, T07  
  path: docs/plans/2026-12-24-recommendation-approval.md:186  
  evidence: T74 belum menetapkan titik tunggu saat supplier baru B sudah masuk set lock approve. `item-supplier.service.ts:223–232` mengambil B `FOR SHARE` sebelum mengunci item. Jika approve lebih dahulu memegang B `FOR UPDATE`, item save tidak dapat commit di antara dua pembacaan supplier.  
  fix: Untuk B di luar set, pakai penghalang pada item seperti T30. Untuk B di dalam set, tahan item save setelah ia memegang B `FOR SHARE`. Pastikan approve membaca supplier lama lalu menunggu B sebelum item save dilepas untuk commit.

- id: P1-R18-F4  
  severity: low  
  rule: L009, PT2  
  path: docs/plans/2026-12-24-recommendation-approval.md:325  
  evidence: Cara (b) mensyaratkan helper lama dimiliki dan diubah oleh track. Baris 337 memilih cara (b) saat audit T32 atau T43 menemukan supplier sudah dikunci lebih dulu. Pada jalur itu, helper tidak perlu diubah.  
  fix: Izinkan cara (b) secara eksplisit untuk helper milik track yang lolos audit, atau arahkan kasus tersebut ke salinan scratch. Pertahankan bukti pemulihan dan GREEN.

- id: P1-R18-F5  
  severity: low  
  rule: D14, T07, PS1  
  path: docs/plans/2026-12-24-recommendation-approval.md:348  
  evidence: M74-2, M75-3, dan M75-4 menetapkan `40P01` sebagai bukti RED melalui skenario endpoint. Handler umum mengembalikan `500 INTERNAL_SERVER_ERROR` untuk galat database yang tidak dipetakan, sesuai `apps/api/src/middleware/error.handler.ts:53–67`. Status 500 saja tidak membuktikan deadlock.  
  fix: Sebutkan sumber yang merekam deadlock pada RED, seperti diagnostik database. Pada GREEN, periksa hasil HTTP dan data akhir dari kedua transaksi.

Coverage: PLAN `1387e3c956`, delta yang diberikan, keempat slice dan disposisi ronde 17, serta bagian dokumen modul dan kode sumber yang dirujuk. Pemeriksaan P1 mencakup T1–T23, T68–T90, matriks AC/AB/BR, migrasi dua fase, fork, kepemilikan fungsi, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, CODE review, ledger, hand-off, rehearsal, records, dan QA.

Limitations: Review statis dalam sandbox baca-saja. SHA mengikuti input review. Ketersediaan dump produksi dan hasil runtime belum diverifikasi. Tidak ada perintah Git, tes, gate, mutasi, rehearsal, atau perubahan file.
## Slice P2

Verdict: REVISE
Summary: **[Certain]** Graf 92 tugas dan 143 dependensi bebas siklus dan memenuhi pemisahan jalur. Bukti RED untuk dua skenario replay submit masih bisa tertutup oleh lookup yang tetap berjalan. Aturan mutasi helper lama juga masih memberi dua instruksi yang bertentangan.

Round 17 findings now in this slice:
- P2-R17-F1 / P1-R17-F1 / P3-R17-F1: fixed — T74 dan M74-3 memeriksa bahwa supplier update menunggu domain lock lalu membaca stage setelah approve.
- P2-R17-F2 / P1-R17-F2 / P3-R17-F2: fixed — M74-1 mengharapkan `SIGN_OFF_STALE` setelah reject mengakhiri MAKER, tanpa penulisan APPROVER.
- P2-R17-F3 / P3-R17-F3: fixed — T74 menahan lock unit A dan menambah 20 WO ke unit C yang masih DRAFT. M74-4 membedakan respons per unit dari 422.
- P2-R17-F4: fixed — M78-4 mempertahankan S1 dalam request K2 dan memakai S2 saat menulis APPROVER, sehingga indeks unik S1 tidak menutupi pemeriksaan id.
- P2-R17-F5 / P1-R17-F5: fixed — M78-9 membaca READY dari awal dengan limit 200 setelah 200 unit pertama disetujui.
- P2-R17-F6: partly fixed — N18 menyebut helper lama dalam metode (b), tetapi syarat `owns and changes` mengecualikan helper yang dipertahankan setelah audit.
- P1-R17-F6 / P3-R17-F6 / P4-R17-F2: fixed — Untuk sasaran be-core, M77-2, M77-3, dan M77-7 kini menamai file dan fungsi di T77 dan Ownership integrasi.
- PS: partly fixed — Graf hanya memiliki empat pengecualian penomoran yang disetujui. M78-1 dan M78-2 masih perlu menetapkan kedua lookup yang harus dipindahkan.

Findings:
- id: P2-R18-F1
  severity: medium
  rule: AB12, S11, PS1
  path: docs/plans/2026-12-24-recommendation-approval.md:370
  evidence: M78-1 dan M78-2 meminta pemindahan “the replay lookup”. `flow.md:113–116` menetapkan lookup awal dan lookup kedua di bawah lock. Jika mutasi memindahkan satu saja, lookup lain masih dapat mengembalikan hasil KS1 sebelum pemeriksaan `lifecycle_id` atau stage. Tes tetap hijau.
  fix: Untuk masing-masing mutasi scratch, namai file dan fungsi yang menjalankan pemeriksaan 1, 2, dan 4. Tunda kedua lookup sampai setelah pemeriksaan yang diuji dan pertahankan assertion bahwa tidak ada MAKER baru.

- id: P2-R18-F2
  severity: low
  rule: N18, PT2, PS4
  path: docs/plans/2026-12-24-recommendation-approval.md:325
  evidence: Metode (b) mengizinkan helper lama yang dimiliki dan diubah oleh jalur tersebut. Baris 337 justru menetapkan metode (b) ketika audit menemukan supplier sudah dikunci lebih dulu. T32 pada baris 144 memerintahkan agar kode helper dipertahankan pada kondisi itu.
  fix: Tetapkan metode (a) untuk helper yang dipertahankan, atau izinkan metode (b) secara eksplisit untuk helper lama yang dimiliki jalur tersebut. Namai mutasi yang mengambil PO row sebelum supplier row agar assertion `NOWAIT` bisa gagal.

Coverage: Seluruh plan dan delta, semua slice serta disposisi r17, arahan ronde sebelumnya, dan bagian desain yang dirujuk T24–T34. Pemeriksaan mencakup AC, AB, BR, bukti integrasi, kepemilikan, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, Codex CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA.

Limitations: Review statis memakai checkout dan delta yang diberikan. SHA mengikuti input review. Saya tidak menjalankan Git, tes, gate, mutasi, atau rehearsal, dan tidak mengubah file.
## Slice P3

Verdict: REVISE  
Summary: **[Certain]** Bukti replay AC16e belum menunjukkan bahwa constraint unik menahan transaksi kedua. Graf 92 tugas memiliki 143 dependensi, bebas siklus, dan memenuhi empat pengecualian penomoran yang disetujui.

Round 17 findings now in this slice:

- P1-R17-F1, P2-R17-F1, P3-R17-F1: fixed — M74-3 memeriksa bahwa supplier update menunggu domain lock melalui `pg_locks`.
- P1-R17-F2, P2-R17-F2, P3-R17-F2: fixed — M74-1 mengharapkan `SIGN_OFF_STALE` pada RED dan memastikan kedua jalur tidak menulis APPROVER.
- P2-R17-F3, P3-R17-F3: fixed — M74-4 menambah 20 WO ke unit DRAFT saat approve menunggu lock unit lain. Assertion membedakan 422 dari hasil 200 per unit.
- P1-R17-F3: fixed — T76 mencoba self-approve saat PO masih `PENDING_APPROVAL`, dengan versi aktif dan akun pengaju yang memiliki izin approve.
- P2-R17-F4: fixed — M78-4 melewati pembandingan ID S1 dan menulis dengan MAKER aktif S2, sehingga indeks per MAKER tidak menutupi hasil mutasi.
- P1-R17-F4, P3-R17-F4: partly fixed — M78-8 menghapus hasil RED yang mustahil, tetapi assertion replay biasa masih bisa lulus tanpa constraint unik.
- P1-R17-F5, P2-R17-F5: partly fixed — M78-9 menguji pembacaan setelah approve. Satu baris tambahan untuk paginasi masih dapat memuat unit READY terakhir.
- P2-R17-F6: partly fixed — N18 menyebut pengecualian untuk T43, tetapi syarat `owns and changes` masih bertentangan dengan hasil audit yang mempertahankan helper lama.
- P3-R17-F5, P4-R17-F1: fixed — T79 membuktikan draft baru pada GREEN. M79-1 mengharapkan target terlarang pada perbandingan dan 409 pada tambah ke draft.
- P1-R17-F6, P3-R17-F6, P4-R17-F2: fixed — M76-4 serta M77-2, M77-3, M77-4, dan M77-7 menyebut fungsi sasaran. Files dan Ownership mencakup jalurnya.
- PS: partly fixed — Pemeriksaan graf lulus. Bukti constraint, batas halaman, dan syarat mutasi helper masih perlu diselaraskan.

Findings:

- id: P3-R18-F1
  severity: medium
  rule: S11, AC16e, PT1, PS
  path: docs/plans/2026-12-24-recommendation-approval.md:377
  evidence: M78-8 mengirim ulang K setelah barisnya tersimpan. Lookup pertama dapat langsung mengembalikan hasil lama, sehingga semua assertion tetap hijau meski indeks unik hilang. PT1 meminta bukti bahwa constraint bekerja saat dipakai sebagai dasar assertion.
  fix: Rujuk uji indeks T49 dan race dua unit tanpa lock bersama di T12 sebagai bukti constraint dan pemulihan `P2002`. Pertahankan assertion T78 untuk hasil replay AC16e.

- id: P3-R18-F2
  severity: low
  rule: AC43, L009, PT2
  path: docs/plans/2026-12-24-recommendation-approval.md:378
  evidence: Fixture menaruh 200 unit DONE sebelum satu unit READY. Dengan `LIMIT 201` untuk mendeteksi halaman berikutnya, filter yang berjalan sesudah query masih menemukan unit READY terakhir.
  fix: Letakkan setidaknya 201 unit DONE sebelum unit READY, atau pindahkan filter sesudah pemotongan halaman menjadi tepat 200 baris.

- id: P3-R18-F3
  severity: low
  rule: N18, PT2
  path: docs/plans/2026-12-24-recommendation-approval.md:325
  evidence: Cara (b) mensyaratkan helper lama dimiliki dan diubah oleh track. Baris 337 memakai cara yang sama saat audit T43 menemukan supplier sudah dikunci lebih dulu dan helper dipertahankan.
  fix: Izinkan cara (b) secara eksplisit untuk regresi helper lama milik track saat audit mempertahankan implementasinya, atau gunakan salinan scratch.

Coverage: PLAN `1387e3c956`, delta, empat slice r17, dan disposisi PT1–PT2 serta PS. Pemeriksaan mendalam mencakup T35–T46 dan T92, dokumen modul yang dirujuk, seam basis, matriks AC/AB/BR, bukti integrasi, kepemilikan fungsi, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA.

Limitations: Pemeriksaan statis memakai checkout dan delta yang diberikan. SHA serta ketersediaan dump produksi belum diverifikasi secara independen. Saya tidak menjalankan Git, tes, gate, mutasi, atau rehearsal. Tidak ada file yang diubah.
## Slice P4

Verdict: REVISE
Summary: **[Certain]** Graf 92 tugas bebas siklus dan tidak memiliki dependensi antartrek paralel. Bukti integrasi AC27e masih meminta kotak tanda tangan dari unit yang bukan grup utama kategori.

Round 17 findings now in this slice:
- P4-R17-F1, P3-R17-F5: partly fixed — M79-1 kini mengharapkan 409 dengan guard BR28 tetap aktif. T79 belum menetapkan dua kasus RED yang dapat berjalan sendiri.
- P4-R17-F2, P1-R17-F6, P3-R17-F6: fixed — M76-4 dan M77-2/3/4/7 kini menyebut file dan fungsi. T76, T77, dan Ownership integrasi mencantumkan target terkait.
- P1-R17-F3: fixed — T76 menguji self-approve saat PO masih `PENDING_APPROVAL`, dengan versi yang berlaku dan sebelum correction.
- P1-R17-F5, P2-R17-F5: fixed — M78-9 menguji pembacaan ulang dari cursor kosong setelah 200 unit pertama disetujui.
- PS: partly fixed — Seluruh 143 dependensi valid, termasuk empat pengecualian penomoran. Bukti RED/GREEN untuk AC27e masih perlu diselaraskan.

Findings:
- id: P4-R18-F1
  severity: medium
  rule: AC27e, L009
  path: docs/plans/2026-12-24-recommendation-approval.md:365
  evidence: T77:189 meminta kotak dan entri `approvers` dari unit legacy B yang masih terbuka saat grup utama A tersaring. `listApprovers` mengisi kotak hanya dari `MAIN_RM_GROUP` untuk kategori dan periode tersebut (`apps/api/src/modules/application/purchase/po/candidates/candidates.approvers.service.ts:12,27–31`). Jika A adalah grup utama dan sudah selesai, B bisa muncul di `approvers`, tetapi kotaknya tidak bisa muncul. Assertion itu gagal pada implementasi yang benar.
  fix: Gunakan dua pembacaan seperti di T48. Saat A masih terbuka, buktikan kotak A tampil. Setelah A selesai, buktikan kotak A hilang dan entri `approvers` B tetap tampil. Jalankan mutasi kotak dan mutasi `loadApprovers` pada assertion masing-masing.

- id: P4-R18-F2
  severity: low
  rule: PT1, L009
  path: docs/plans/2026-12-24-recommendation-approval.md:379
  evidence: T79:191 menjalankan perbandingan supplier dahulu, lalu Tambah ke PO. M79-1 menyebut dua assertion, tetapi assertion pertama dapat menghentikan tes sebelum permintaan kedua dikirim.
  fix: Jalankan kedua kasus secara terpisah pada mutasi yang sama. Catat RED untuk target merge yang muncul dan untuk Tambah ke PO yang mendapat 409 serta mempertahankan draft.

Coverage: Seluruh rencana, delta, empat slice putaran 17, dan disposisinya. Pemeriksaan mendalam mencakup T47–T67, T91, keluaran fe-basis, matriks AC/AB/BR, dan bukti integrasi terkait. Saya juga memeriksa kepemilikan fungsi, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, Codex CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA.

Limitations: Review statis menggunakan checkout dan delta yang diberikan. SHA dan ketersediaan dump produksi belum diverifikasi secara independen. Saya tidak menjalankan Git, tes, gate, mutasi, atau rehearsal, dan tidak mengubah file.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding is ACCEPTED, the low findings included. Duplicates share one fix.
Directions labels: PU1–PU3

Directions:
- PU1 Unique constraint proof (P1-R18-F1, P3-R18-F1): M78-8 proves the constraint where it is used. Two concurrent first
  requests with the same key K race to the insert (held lock or barrier after the first lookup misses for both), so one
  gets P2002 and returns the first result; assert one action request row, one Draft PO for B, and that the losing request
  never commits a write. A plain resend after the commit only proves the first lookup.
- PU2 Wait points and both lookups (P1-R18-F2, P1-R18-F3, P2-R18-F1): name the unit or row each case holds and the queue
  order (M74-5: the writer waits first on a unit outside the approve lock set, or the replay waits behind the writer;
  T74 AC55b: the item save commits before approve locks B, or the case uses a supplier outside the approve lock set);
  M78-1 and M78-2 move both replay lookups of flow.md:113-116, or remove the second one, so the old result cannot return
  early.
- PU3 Legacy approvers source (P4-R18-F1, and the low findings): T77 follows `listApprovers` (candidates.approvers.service.ts:
  12, 27): the box and the `approvers` entries come from `MAIN_RM_GROUP` of the category and period; the assertion for
  legacy unit B uses what that source returns, or the case changes so B is in `MAIN_RM_GROUP`. Apply each low finding as
  written.
- PS Rerun the sweep with every check of round 3, and trace every changed mutation row against flow.md:113-126 and
  :218-236 before you commit.
