# PLAN review r13 — Recommendation approval

- Reviewed commit: fd02e7cf94 (delta 441a1ffe28..fd02e7cf94)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
  (P1 contract, basis, fork, merges, integration, QA; P2 be-core; P3 be-approve and be-cancel; P4 be-legacy and FE)
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-opus-5-5), Orca worker ctx_abf03df84cad (dispatch ctx_f40273b43098)
- Verdict: REVISE (P1, P2, P3, P4); 0 high, 14 medium, 7 low
- Round: 13; the user lifted the cap at r5 ("fixed review hingga approve")
- Trend of open high/medium: r9 0/13, r10 0/12, r11 0/10, r12 0/13, r13 0/14
- Review checkout: detached scratch checkout at fd02e7cf94; `git status --short` empty before and after

## Slice P1

Verdict: REVISE
Summary: **[Certain]** Graf 92 tugas dan 143 dependensi asiklik, tanpa dependensi antartrek paralel. Aturan mutasi masih bertentangan dengan verifikasi integrasi, dan kontrak PO, bukti penyaringan tanda tangan, serta pemeriksaan tipe web perlu diperbaiki sebelum eksekusi.

Round 12 findings now in this slice:

- P1-R12-F1: fixed — T92, N6, dan Ownership memberi `be-cancel` hak tulis pada daftar nama golden fixture. Assertion tetap `toEqual`.
- P1-R12-F2: fixed — T45 menjalankan `check:golden --head <T92 commit>` setelah commit T92 dan mencatat hasilnya.
- P1-R12-F3: fixed — Files T79 dan Ownership integrasi mencantumkan `po.schema.ts` sebagai sumber baca-saja.
- P2-R12-F1: fixed — T6 menetapkan tiga field Forecast RM dan tes kontraknya. T29 memakai kontrak tersebut.
- P3-R12-F1: fixed — Pemeriksaan golden membaca commit T92 beserta fixture baru.
- P3-R12-F2: fixed — T92 memakai fungsi ekspor T15 untuk G8 dan salinan lokal untuk bukti RED. Kode T15 tetap milik basis.
- P3-R12-F5: fixed — Kedua lokasi yang mendokumentasikan sumber parsing T79 sudah lengkap.
- P4-R12-F2: fixed — T80 mengisi `1` pada bucket alokasi dan `1` pada `Manual`, lalu menguji “Batalkan sisa” pada render terpisah.
- P4-R12-F3: fixed — T24 memiliki dan menguji penulis persetujuan tunggal. T47 menguji jalur bulk. T77 memeriksa identitas pada hasil kedua route tunggal.
- P4-R12-F4: partly fixed — T48 menetapkan fixture tanda tangan aktif. T77 memeriksa seluruh envelope, tetapi belum menetapkan fixture yang dapat membuktikan bahwa nama dan URL benar-benar disaring.
- P4-R12-F5: fixed — Ownership `fe-basis` dan `fe-purchase` sudah mencantumkan ketiga sumber baca-saja.
- PS: partly fixed — Graf lolos pemeriksaan statis. Daftar sumber baca T90 masih belum lengkap.

Findings:

- id: P1-R13-F1
  severity: medium
  rule: L009, N18
  path: docs/plans/2026-12-24-recommendation-approval.md:308–313
  evidence: N18 melarang perubahan sementara pada kode produksi trek lain dan berkas migrasi. T75 mewajibkan mutasi helper milik `be-cancel`, T80 mewajibkan mutasi kode dua trek FE, dan T44 serta T49 mewajibkan mutasi SQL. Ownership integrasi mengizinkan mutasi di worktree scratch, sehingga instruksi tersebut memberi dua aturan berbeda untuk tindakan yang sama.
  fix: Tetapkan siapa yang menjalankan mutasi lintas pemilik dan mutasi SQL. Izinkan perubahan sementara hanya pada salinan scratch yang terisolasi, atau kirim mutasi ke pemilik kode. Catat RED dan GREEN di ledger tugas.

- id: P1-R13-F2
  severity: medium
  rule: H06
  path: docs/plans/2026-12-24-recommendation-approval.md:112
  evidence: Files T6 menempatkan `work_order_priority` dan `has_allocation` dalam kontrak `purchase/po`. `api.md:203,215–216` menetapkan kedua field pada daftar Forecast dan Prodev. Kontrak detail PO menambah `has_recommendation_lines`, `recommendation_lines`, dan `allocations[].active_line_qty`. `RequestPurchaseOrderDeleteSchema` sudah menerima `reason` opsional di `po.schema.ts:278–281`.
  fix: Pisahkan field per skema sesuai `api.md`. Pertahankan skema request hapus dan uji kewajiban alasan pada T38. Tambahkan tes kontrak yang membuktikan field detail PO baru bertahan saat parsing dan payload lama tetap diterima.

- id: P1-R13-F3
  severity: medium
  rule: AC27e, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:183
  evidence: T77 mengharapkan `sign_off` dan `approver_sign_off` tanpa nama atau URL, tetapi fixture integrasinya tidak menetapkan tanda tangan aktif. `candidates.approvers.service.ts:27–31` membaca kedua field secara terpisah dari `units` dan `approvers`. Fixture tanpa tanda tangan aktif dapat meloloskan implementasi yang masih mengembalikan kotak tanda tangan tanpa filter.
  fix: Gunakan fixture MAKER dan APPROVER aktif yang ditetapkan T48, dengan nama dan URL yang berbeda untuk tiap penanda tangan. Buktikan bahwa kotak unit legacy yang belum selesai muncul dan seluruh field unit yang disaring absen. Buat mutasi yang melewati filter kotak tanda tangan dan pastikan tes gagal.

- id: P1-R13-F4
  severity: medium
  rule: L024, H06
  path: docs/plans/2026-12-24-recommendation-approval.md:178–179
  evidence: T72 dan T73 menjalankan typecheck web langsung setelah merge backend yang menambah route. Build API terakhir yang dijadwalkan pada `<branch>` sebelum merge tersebut adalah T90. `apps/api/package.json:4–8` mengekspor tipe dari `dist/rpc.d.ts`, dan `worktree-env.md:45–50` mewajibkan build ulang setelah route API berubah. Pemeriksaan tipe sebelum T84 dapat memakai deklarasi dari kontrak sebelum fork.
  fix: Bangun ulang API pada `<branch>` setelah merge backend terakhir dan sebelum typecheck web T72. Jadwalkan juga build API sebelum typecheck pertama di masing-masing worktree FE baru.

- id: P1-R13-F5
  severity: low
  rule: L228, N14
  path: docs/plans/2026-12-24-recommendation-approval.md:196
  evidence: Verification T90 menyebut `discontinue.schema.ts`, `discontinue.schema.test.ts`, `candidates.schema.ts`, dan `candidates.schema.test.ts` sebagai hasil grep yang diharapkan. Files T90 tidak mencantumkan keempatnya, sedangkan Ownership baris 407 merujuk daftar Files tersebut untuk sumber baca T90.
  fix: Cantumkan keempat path sebagai sumber baca-saja T90 dengan ARC tetap sebagai pemilik kontrak.

- id: P1-R13-F6
  severity: low
  rule: L477
  path: docs/plans/2026-12-24-recommendation-approval.md:179,188
  evidence: T73 menyerahkan hasil merge terakhir ke integrasi tanpa perubahan PRD. Perubahan berikutnya langsung menjadi `qa` di T82. `docs/team.md:384–385,397–402` mewajibkan status `built` pada commit merge terakhir dan pembaruan status saat hand-off.
  fix: Masukkan perubahan PRD ke Files dan Verification T73. Catat status `built` serta posisi berikutnya untuk integrasi. Pertahankan `qa`, `Next: QA` di T82.

- id: P1-R13-F7
  severity: low
  rule: Review loop, langkah 2
  path: docs/plans/2026-12-24-recommendation-approval.md:191
  evidence: Files T85 menyebut record ditulis oleh reviewer. Reviewer Codex berjalan baca-saja, sedangkan `.agents/prompt-review.md:211–216` menugaskan QA untuk mengoordinasikan dan mencatat CODE review cabang.
  fix: Tetapkan QA sebagai penulis record. Reviewer menyampaikan verdict dan temuan, lalu QA menyimpan bukti dan SHA yang ditinjau.

- id: P1-R13-F8
  severity: low
  rule: `github-tracking` → Plan approved
  path: docs/plans/2026-12-24-recommendation-approval.md:481–483
  evidence: Daftar issue belum memetakan tugas `docs` dan `qa` ke checklist, padahal keduanya punya task ID. Instruksi cleanup juga menyebut delapan cabang trek. Tabel Tracks menetapkan tujuh cabang trek terpisah, yaitu `fe-basis` dan enam cabang setelah fork.
  fix: Catat issue checklist untuk `docs` dan `qa`. Sebut tujuh cabang trek pada cleanup dan catat cabang fitur secara terpisah.

- id: P1-R13-F9
  severity: low
  rule: Review loop, langkah 7
  path: docs/plans/2026-12-24-recommendation-approval.md:453
  evidence: Execution Context menetapkan batas lima putaran per tahap. Ledger baris 517 mencatat bahwa pengguna mencabut batas PLAN. Instruksi putaran 13 menetapkan bahwa PLAN berlanjut sampai `APPROVED`.
  fix: Catat pengecualian batas untuk PLAN secara eksplisit dan pertahankan batas CODE yang tercatat.

Coverage: Seluruh rencana dan delta, empat irisan putaran 12 beserta disposisinya, serta pemeriksaan mendalam T1–T23, T68–T89, dan T90. Pemeriksaan mencakup kontrak, basis, fork, 143 dependensi, grup peluncuran, slot tes, kepemilikan, checkpoint keamanan, CODE review, urutan merge, pemetaan AC/AB/BR, mutasi integrasi, rehearsal, records, QA, dan pelacakan GitHub.

Limitations: Pemeriksaan statis memakai checkout dan delta yang diberikan. SHA dan status GitHub belum diverifikasi secara independen. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Tidak ada file yang diubah.
## Slice P2

Verdict: REVISE
Summary: **[Certain]** Graf 92 tugas dan 143 dependensi bebas siklus dan tidak memiliki dependensi antartrek paralel. Tiga celah verifikasi masih terbuka pada kontrak Forecast RM, race Priority, dan bukti mutasi approve legacy.

Round 12 findings now in this slice:
- P2-R12-F1: partly fixed — T6 menetapkan ketiga field dan T29 memakai kontrak bersama. Tes respons T6 belum memastikan kedua field tetap ada setelah parsing.
- P2-R12-F2: partly fixed — T29 menetapkan urutan pemeriksaan versi dan hasil satu 200, satu 409, serta satu baris riwayat. Tes belum memaksa kedua PATCH bertemu pada lock WO yang sama.
- P2-R12-F3: fixed — T32 memakai fixture `DIRECT` dan memeriksa `open_qty` berubah dari 10 ke 0 sebelum revise berhasil.
- P2-R12-F4: fixed — T32 mengisi tautan APPROVER dan snapshot Priority, lalu membandingkan seluruh baris alokasi sebelum dan sesudah revise.
- P2-R12-F5: fixed — T28 menguji 403 tanpa key pada kedua read. T29 menguji 200 untuk sesi act-as yang memegang `forecast:rm:submit`.
- P2-R12-F6: fixed — Files T32 dan Ownership `be-core` mencantumkan keempat sumber audit sebagai baca-saja.
- P4-R12-F3: fixed — T24 memiliki writer tunggal dan tes identitasnya. T47 mempertahankan bukti bulk, dan T77 mencakup kedua route tunggal setelah merge.
- PS: partly fixed — Graf dan urutan merge konsisten. Penambahan bukti T77 belum menyebut siapa yang boleh menjalankan mutasi terhadap writer T24.

Findings:
- id: P2-R13-F1
  severity: medium
  rule: H06, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:112
  evidence: T6 meminta tes respons “with and without the two new fields”. `ResponseForecastRmSchema` membuang field asing saat parsing, seperti dibuktikan oleh `packages/shared/src/forecast/rm/rm-forecast.schema.test.ts:103–108`. Tes yang hanya memeriksa keberhasilan parsing dapat lulus saat kedua field diabaikan.
  fix: Di `rm-forecast.schema.test.ts`, periksa bahwa hasil parsing mempertahankan `work_order_priority` dan `has_allocation`, termasuk nilai `false`. Pertahankan tes kompatibilitas untuk respons lama tanpa kedua field.

- id: P2-R13-F2
  severity: medium
  rule: D12, D14, T07
  path: docs/plans/2026-12-24-recommendation-approval.md:135
  evidence: T29 meminta dua PATCH serentak dengan versi awal yang sama. Jika PATCH pertama commit sebelum PATCH kedua membaca versi, implementasi yang keliru membaca versi sebelum lock WO tetap menghasilkan 200, 409, dan satu `PRIORITY_UPDATED`. Tes penantian pada unit lock memeriksa perubahan stage. Kedua PATCH Priority dapat melewati unit lock SHARED secara bersamaan (`flow.md:227,239`).
  fix: Tahan lock baris WO dari koneksi ketiga. Pastikan kedua PATCH menunggu sebelum melepas lock. Periksa satu 200, satu 409 `STALE_RM_WORK_ORDER`, satu kenaikan versi, dan satu `PRIORITY_UPDATED`.

- id: P2-R13-F3
  severity: medium
  rule: L009, N16, N18
  path: docs/plans/2026-12-24-recommendation-approval.md:183
  evidence: T77 mewajibkan mutation check untuk setiap alur, termasuk bukti baru identitas `APPROVED` melalui dua route legacy. N18 melarang trek memutasi kode produksi trek lain, dan Shared files pada baris 435 memberi `be-core` hak tulis eksklusif atas `approveWorkOrderWithClient`. T77 belum menugaskan mutasi writer tersebut kepada `be-core`.
  fix: Tugaskan mutasi pengisian identitas di `approveWorkOrderWithClient` kepada `be-core` pada worktree scratch dari SHA integrasi. Jalankan kedua tes route T77 dan catat RED serta GREEN di ledger integrasi.

Coverage: Seluruh plan dan delta, seluruh slice ronde 12 beserta disposisinya, serta bagian dokumen modul yang dirujuk T24–T34. Pemeriksaan mencakup matriks AC/AB/BR, sumber writer dan reader, kepemilikan fungsi, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA.

Limitations: Review statis memakai checkout dan delta yang disediakan. SHA dan posisi sesi belum diverifikasi secara independen. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Tidak ada file yang diubah.
## Slice P3

Verdict: REVISE
Summary: **[Certain]** Perbaikan ronde 12 yang menyentuh P3 sudah masuk. Graf 92 task dan 143 dependensi asiklik, tanpa dependensi langsung antartrek paralel. Verifikasi migrasi C dan isolasi kuota per aktor masih perlu diperjelas.

Round 12 findings now in this slice:
- P1-R12-F1: fixed — T92 memiliki assertion daftar nama dan menambahkan kedua file golden sambil mempertahankan `toEqual` persis.
- P1-R12-F2, P3-R12-F1: fixed — T45 menjalankan `check:golden --head <T92 commit>` setelah commit dan mencatat base, SHA, serta exit di ledger.
- P3-R12-F2: fixed — G8 menguji fungsi ekspor T15. Mutasi RED memakai salinan lokal di runner scratch sesuai PO1.
- P3-R12-F3: fixed — T35 menetapkan `enableBlocking: false`. T37 memeriksa permintaan ke-11 dan ke-12, keduanya dengan `RATE_LIMIT_EXCEEDED` dan `Retry-After: 60`.
- P3-R12-F4: fixed — T35 memeriksa item, `quantity: 40`, dan `min_buy: 100` pada `min_buy_notes[]`. T36 tetap memeriksa kuantitas tersimpan.
- P1-R12-F3, P3-R12-F5: fixed — Files T79 dan Ownership integrasi mencantumkan `po.schema.ts` sebagai sumber baca.
- P4-R12-F2: fixed — T80 mengisi bucket alokasi dan `Manual` secara terpisah, lalu menguji “Batalkan sisa” pada render lain.
- PS: partly fixed — Graf dan urutan merge konsisten. Sumber pola limiter T35 masih absen dari Files dan Ownership.

Findings:
- id: P3-R13-F1
  severity: medium
  rule: L009, N18
  path: docs/plans/2026-12-24-recommendation-approval.md:308
  evidence: N18 melarang track menulis file migrasi untuk mutasi. T44 mewajibkan mutasi SQL migrasi C di scratch, tetapi belum menetapkan cara runner menerima SQL yang dimutasi dengan batas tersebut.
  fix: Tetapkan RED dengan memutasi salinan teks SQL di runner scratch pada database `_test`. Jalankan GREEN dengan SQL asli dan catat kedua hasil di ledger `be-cancel`.

- id: P3-R13-F2
  severity: medium
  rule: BR29, R28, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:150
  evidence: Kasus batas yang dirujuk T44 memakai `4 × 100 = 400` terhadap alokasi `300` pada AC23h. Implementasi yang membandingkan setelah pembulatan juga menolak kasus itu. Dengan alokasi `1.00 kg`, rasio `1/3`, dan total `3.01 ROLL`, nilai eksak melebihi `1.00 kg` tetapi hasil pembulatan menjadi `1.00 kg`. `data.md:264–267` mewajibkan migrasi menolak kasus tersebut.
  fix: Tambahkan kasus pecahan itu ke T44. Periksa exception yang menyebut ID, nilai alokasi tetap, dan ketiadaan audit baru. Gunakan pembandingan setelah pembulatan sebagai mutasi RED.

- id: P3-R13-F3
  severity: medium
  rule: S22, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:143
  evidence: T37 menghabiskan kuota satu aktor melalui kedua endpoint. Limiter berbasis IP juga lulus skenario tersebut, padahal `api.md:119–120` menetapkan kuota per aktor dan middleware mendukung kedua jenis identitas (`rate.limit.ts:116–123`).
  fix: Setelah aktor pertama mendapat 429, kirim permintaan valid dari aktor kedua melalui IP yang sama. Periksa bahwa kedua endpoint masih menerima permintaan aktor kedua.

- id: P3-R13-F4
  severity: low
  rule: N14, L228
  path: docs/plans/2026-12-24-recommendation-approval.md:141
  evidence: Verification T35 merujuk `apps/api/src/modules/application/forecast/discontinue/material/material.route.ts:19` sebagai pola limiter tanpa blok. Files T35 dan Ownership `be-approve` pada baris 411 belum mencantumkannya.
  fix: Cantumkan path tersebut sebagai sumber baca di kedua tempat.

Coverage: Plan, delta, disposisi terdahulu, dan bagian dokumen modul yang dirujuk P3. Pemeriksaan mendalam mencakup T35–T46 dan T92, matriks AC/AB/BR, seam basis, kepemilikan fungsi, urutan merge, bukti integrasi, grup peluncuran, slot tes, checkpoint keamanan, Codex CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA.

Limitations: Pemeriksaan statis memakai checkout dan delta yang diberikan. SHA `fd02e7cf94` belum diverifikasi secara independen. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Tidak ada file yang diubah.
## Slice P4

Verdict: REVISE
Summary: **[Certain]** Graf 92 tugas dan 143 dependensi bebas siklus, tanpa dependensi langsung antartrek paralel. Bukti untuk penyaringan tanda tangan, otorisasi bulk, dan tampilan MOQ masih perlu diperkuat. Aturan mutasi juga perlu menetapkan siapa yang dapat menjalankan bukti RED lintas trek.

Round 12 findings now in this slice:
- P4-R12-F1: fixed — T91 menguji `list`, `feed`, `linesFeed`, dan `detail` dalam cache yang sama, termasuk detail tanpa kategori yang diketahui.
- P4-R12-F2: fixed — T80 mengisi input alokasi dan `Manual` dari fixture, memeriksa total dan body, lalu menguji “Batalkan sisa” pada render terpisah.
- P4-R12-F3: fixed — T24 memiliki writer tunggal dan tes identitasnya, T47 memiliki guard dan writer bulk, dan T77 menguji kedua rute tunggal setelah merge.
- P4-R12-F4: partly fixed — T48 dan T77 memeriksa seluruh envelope. Fixture belum menjamin bahwa kedua kotak memiliki nama dan URL tanda tangan sebelum penyaringan.
- P4-R12-F5: fixed — Ownership `fe-basis` dan `fe-purchase` mencantumkan ketiga sumber baca yang diminta.
- P1-R12-F3: fixed — Files T79 dan Ownership integrasi mencantumkan skema PO sebagai sumber baca.
- P3-R12-F5: fixed — Perbaikan yang sama mencakup sumber parsing `allocations[]` di T79.
- PS: partly fixed — Graf dan pengecualian N14 konsisten. Satu sumber baca yang ditambahkan ke Verification T48 belum tercatat di Files dan Ownership.

Findings:
- id: P4-R13-F1  
  severity: medium  
  rule: BR27, AC27e, AC28d, L471  
  path: docs/plans/2026-12-24-recommendation-approval.md:154  
  evidence: T48 dan T77 meminta baris MAKER dan APPROVER aktif, lalu memeriksa bahwa nama dan URL tidak muncul. Fixture `setUnitStage` tidak mengisi `user_signature_id` (`apps/api/src/test/forecast/sign-off/sign-off.fixtures.ts:183–190`). `viewSignOff` menghasilkan URL null tanpa baris tanda tangan dan menyembunyikan nama MAKER bila fingerprint usang (`apps/api/src/modules/application/forecast/internal/sign-off/sign-off.shared.ts:98–114`). Tes dapat lulus saat data yang hendak disaring memang kosong sejak awal.  
  fix: Isi fixture dengan nama unik, referensi tanda tangan, dan fingerprint yang cocok. Buktikan kedua kotak berisi nama dan URL saat unit legacy masih terbuka. Setelah unit selesai, pastikan keduanya hilang dan kotak unit legacy lain yang masih terbuka tetap muncul.

- id: P4-R13-F2  
  severity: medium  
  rule: S05, BR27  
  path: docs/plans/2026-12-24-recommendation-approval.md:153  
  evidence: T47 menguji dua kode closure dalam bulk dan 403 secara terpisah. Implementasi sekarang menyaring kategori sebelum klasifikasi dan memberi `NOT_FOUND` untuk WO di luar kategori (`apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts:186–226`). Tes yang ada memakai `submitUnitsOf` untuk WO lintas kategori (`apps/api/src/test/purchase/po/candidates/candidates.bulk-approve.test.ts:72–93,121–132`). Kasus itu belum membuktikan bahwa guard baru merahasiakan status unit selesai dan new-flow dari pemegang key kategori lain.  
  fix: Tambahkan fixture WO IMPORT dari unit selesai dan unit new-flow ke permintaan bulk LOCAL. Gunakan token dengan key approve LOCAL. Pastikan kedua hasil identik dengan hasil untuk ID yang tidak ada, tanpa perubahan WO atau riwayat.

- id: P4-R13-F3  
  severity: medium  
  rule: AC14, BR10, L217, L471  
  path: docs/plans/2026-12-24-recommendation-approval.md:351  
  evidence: Matriks AC14 hanya menunjuk T35 untuk payload preview dan T36 untuk kuantitas yang disimpan. `docs/modules/forecast/recommendation-approval/ui.md:193` juga mewajibkan dialog menampilkan item, `quantity`, dan `min_buy`. Verification T56 tidak menyebut assertion itu. Kedua tes backend tetap hijau apabila dialog mengabaikan `min_buy_notes[]`.  
  fix: Tambahkan tes UI T56 yang memberi preview satu item dengan `quantity: 40` dan `min_buy: 100`, lalu memeriksa nama item dan kedua nilai yang tampil. Cantumkan T56 di matriks AC14.

- id: P4-R13-F4  
  severity: medium  
  rule: N18, L009, PF5  
  path: docs/plans/2026-12-24-recommendation-approval.md:311  
  evidence: T77 mewajibkan mutasi untuk setiap alur, termasuk bukti identitas dari `approveWorkOrderWithClient` milik `be-core`. N18 melarang trek mengubah kode produksi trek lain untuk mutasi. Ownership integrasi hanya memberi hak tulis atas tes. Larangan yang sama mencakup file migrasi, sementara T49 mewajibkan mutasi CHECK dan indeks yang dibuat oleh trek kontrak.  
  fix: Tetapkan bahwa pemilik kode atau SQL menjalankan mutasi di worktree scratch dari SHA integrasi yang sesuai. Catat RED dan GREEN pada ledger tugas asal. Selaraskan N18 dengan pengecualian scratch yang sudah tercatat untuk T49.

- id: P4-R13-F5  
  severity: low  
  rule: N14, L228  
  path: docs/plans/2026-12-24-recommendation-approval.md:154  
  evidence: Verification T48 merujuk `apps/web/src/features/purchase/po/candidates/components/candidates-approvers.tsx:33–37`. Files T48 dan Ownership `be-legacy` tidak mencantumkannya sebagai sumber baca.  
  fix: Tambahkan path itu sebagai sumber baca di kedua tempat. Pertahankan hak tulis pada `fe-purchase`.

Coverage: Seluruh plan dan empat slice ronde 12 beserta disposisinya. Pemeriksaan mendalam mencakup T47–T67, T91, keluaran `fe-basis`, serta bukti integrasi yang terkait. Saya memeriksa pemetaan AC, AB, dan BR, kepemilikan fungsi, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, Codex CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA.

Limitations: Review statis memakai checkout dan delta yang diberikan. SHA dan posisi sesi tidak diverifikasi secara independen karena pemeriksaannya memerlukan Git. Tidak ada file yang diubah. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan.
## Dispositions (orchestrator, 2026-12-24)

The medium count no longer falls (five rounds without a high). The orchestrator asked the user; the user chose
"Keep going until APPROVED" (2026-12-24). The loop continues.
Rule: every finding is ACCEPTED, the low findings included. Duplicates share one fix.

Directions:
- PP1 Mutation checks outside the own track (P1-R13-F1, P2-R13-F3, P3-R13-F1, P4-R13-F4): one rule in N18. A mutation of
  another track's production code or of a migration SQL runs only in a scratch copy outside the repo
  (`/tmp/recommendation-revision/mutation/<task>/`, a detached worktree or a copied SQL file that the migration test runner
  reads through an explicit path argument or env variable), is never committed, and is recorded in the ledger with its
  RED output and its revert. Name, per task (T44, T49, T75, T77, T80), the file it mutates and how the runner reads the copy.
- PP2 Contract placement (P1-R13-F2, P2-R13-F1): T6 Files put each field in the schema of api.md (Forecast RM and Prodev
  lists for `work_order_priority` and `has_allocation`; PO detail for `has_recommendation_lines`, `recommendation_lines`,
  `allocations[].active_line_qty`); the response tests assert the parsed output keeps each new field, not only parse success.
- PP3 Build order (P1-R13-F4): run the API build (`dist/rpc.d.ts`) on `<branch>` after each backend merge, before the web
  typecheck of T72 and T73 (`worktree-env.md:45-50`).
- PP4 Fixtures that reach the branch (P1-R13-F3, P4-R13-F1, P2-R13-F2, P3-R13-F2, P3-R13-F3, P4-R13-F2, P4-R13-F3, and the
  low findings): active signatures with `user_signature_id` set for the approvers box proofs; the second PATCH reads its
  version while the first holds the WO row lock (held-lock order); the AC23h bound case with an exact value above and a
  rounded value equal (1.00 kg, ratio 1/3, 3.01 ROLL); the rate limit case with two actors on one IP (one blocked, one
  not); a category-filtered WO gets NOT_FOUND in the bulk legacy case; T56 asserts item, `quantity`, and `min_buy` in the
  dialog (ui.md:193).
- PS Rerun the sweep with every check of round 3.
