# PLAN review r20 — Recommendation approval

- Reviewed commit: 6ca94b2aaf (delta 9a2a9aa789..6ca94b2aaf)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
  (P1 contract, basis, fork, merges, integration, QA; P2 be-core; P3 be-approve and be-cancel; P4 be-legacy and FE)
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-opus-5-5), Orca worker ctx_abf03df84cad (dispatch ctx_4fa05d1cb159)
- Verdict: REVISE (P1, P2, P3, P4); 0 high, 8 medium (4 unique), 5 low
- Round: 20; the user lifted the cap at r5 and chose to continue at r13 ("Keep going until APPROVED")
- Review checkout: detached scratch checkout at 6ca94b2aaf; `git status --short` empty before and after

## Slice P1

Verdict: REVISE  
Summary: **[Certain]** Jadwal replay T74 dapat memenuhi pool koneksi sebelum replay mencapai lock unit. Antrean pemeriksaan berat juga belum mencakup build API yang dijalankan oleh worktree frontend. Graf 92 tugas dan 143 dependensi bebas siklus dan tidak memiliki edge antartrek paralel.

Round 19 findings now in this slice:
- P1-R19-F1, P2-R19-F1, P3-R19-F1: partly fixed — T74 menahan A sampai total mencapai 2010 WO, tetapi jadwal 20 save serentak dapat memenuhi pool sebelum replay mengantre.
- P1-R19-F2: fixed — Spy T78 memeriksa bahwa permintaan K3 kedua berhenti di check 4 tanpa mencoba insert action request.
- P1-R19-F3: fixed — Ownership `integration` mencantumkan `recommendation-action-request.shared.ts` sebagai sumber baca-saja untuk T78.
- P3-R19-F2, P4-R19-F1: fixed — `flow.md:190–193` menetapkan set unit kosong saat grup tetap, dan T25 membuktikan save tersebut dapat commit saat unit terkunci.
- P3-R19-F3: fixed — T12 menahan kedua transaksi setelah check 4 sama-sama miss, lalu memeriksa `P2002`, rollback, read-back, dan respons 409.
- P4-R19-F3: fixed — T24 memeriksa detail 422 untuk `work_order_quantity`, dan T52 serta matriks mencakup pesan pada input, dialog tetap terbuka, dan tidak ada toast.
- P4-R19-F4: partly fixed — Antrean bersama mencakup suite penuh, gate, dan `typecheck`, tetapi build API yang menjalankan `tsc` masih dapat bertumpuk.
- PS: partly fixed — Graf lulus dengan empat pengecualian N14. Jadwal replay T74 dan cakupan mutasi K3 masih perlu diperbaiki.

Findings:
- id: P1-R20-F1
  severity: medium
  rule: AC54b, T07, PV2
  path: docs/plans/2026-12-24-recommendation-approval.md:188
  evidence: T74 memulai 20 General save sambil approve pertama memegang C, lalu menunggu replay terlihat di `pg_locks` sebelum melepas S0. Setiap save memegang satu koneksi selama menunggu lock (`rm-forecast.service.ts:266–273`). Pool API memakai batas bawaan 10 koneksi (`apps/api/src/config/prisma.ts:6–11`). Jika pool penuh, replay menunggu koneksi dan penghalang yang menunggu replay di A tidak dapat terbuka. [Dokumentasi `pg.Pool`](https://node-postgres.com/apis/pool)
  fix: Gunakan satu Prodev upsert untuk membuat 20 WO dalam satu transaksi. Pertahankan H2 pada A hingga writer commit, lalu buktikan M74-5 membaca 2010 WO dan menghasilkan 422.
- id: P1-R20-F2
  severity: medium
  rule: flow §6.4, PV5
  path: docs/plans/2026-12-24-recommendation-approval.md:555
  evidence: Baris 540 menjadwalkan build API sebelum typecheck pertama setiap worktree FE. Build menjalankan Prisma generate dan `tsc` dengan heap hingga 4096 MiB (`apps/api/package.json:29`). Kedua trek FE setelah fork dapat memulai build itu bersamaan atau saat trek BE memegang slot pemeriksaan berat.
  fix: Masukkan build API dan build web ke antrean yang sama. Minta slot sebelum build awal setiap worktree FE.
- id: P1-R20-F3
  severity: low
  rule: L009, N18
  path: docs/plans/2026-12-24-recommendation-approval.md:383
  evidence: T78 menambahkan assertion bahwa replay K3 tidak mencoba insert. M78-8 hanya menetapkan RED untuk spy Draft PO unit B pada AC16e. N18 belum meminta bukti RED untuk assertion baru K3.
  fix: Tambahkan mutasi yang melewati check 4 pada K3. Catat RED saat spy melihat percobaan insert kedua, lalu catat GREEN setelah pemulihan.
- id: P1-R20-F4
  severity: low
  rule: N14
  path: docs/plans/2026-12-24-recommendation-approval.md:188
  evidence: Verification T74 merujuk langsung ke `rm-forecast.service.ts:266–278,311–320` untuk jadwal General save. Kolom `Files` T74 tidak mencantumkannya, dan Ownership `integration` menandainya untuk T79 saja pada baris 494.
  fix: Cantumkan sumber writer yang dipakai T74 sebagai baca-saja di `Files` dan Ownership. Jika fixture beralih ke Prodev, cantumkan sumber Prodev.

Coverage: Seluruh plan dan delta, empat slice putaran 19 beserta disposisinya, serta pemeriksaan mendalam T1–T23, T68–T90 sesuai cakupan P1. Pemeriksaan mencakup kontrak, migrasi dua fase, seam, graf dependensi, ownership fungsi, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, CODE review, bukti AC/AB/BR terkait, rehearsal, records, QA, GitHub, dan ledger.

Limitations: Pemeriksaan statis terhadap checkout dan delta yang diberikan. SHA mengikuti input review. Hasil runtime dan ketersediaan dump produksi belum diverifikasi. Tidak ada file yang diubah. Git, tes, dan gate tidak dijalankan.
## Slice P2

Verdict: REVISE
Summary: **[Certain]** T74 meminta 20 transaksi penulis menunggu di PostgreSQL, sedangkan pool API hanya menyediakan 10 koneksi. Cabang item save tanpa perpindahan grup sudah jelas dan dapat diuji, tetapi T52 masih meminta fase RED untuk perilaku UI yang sudah ada.

Round 19 findings now in this slice:
- P1-R19-F1 / P2-R19-F1 / P3-R19-F1: partly fixed — H2 menahan replay sampai 20 WO tersimpan, tetapi T74 mensyaratkan 20 penulis terlihat menunggu sebelum H1 dilepas.
- P3-R19-F2 / P4-R19-F1: fixed — `flow.md:188–195` dan T25 menetapkan set unit kosong saat grup tetap. T25 menguji save yang selesai dan perpindahan yang menunggu.
- P1-R19-F2 / P3-R19-F3: fixed — T78 membuktikan permintaan kedua berhenti di check 4 tanpa mencoba insert. T12 menahan kedua transaksi setelah lookup kedua untuk menguji rollback dan read-back `P2002`.
- P1-R19-F3: fixed — Baris Ownership `integration` mencantumkan `recommendation-action-request.shared.ts` sebagai sumber baca-saja untuk T78.
- P4-R19-F3: partly fixed — T24 dan T52 mencakup detail 422 serta pesan pada field, tetapi fase RED T52 belum sesuai dengan perilaku dialog saat ini.
- P4-R19-F4: fixed — Plan baris 555–560 menetapkan satu antrean per mesin untuk suite penuh, gate, dan typecheck.
- PS: partly fixed — Graf 92 tugas dan 143 dependensi bebas siklus dan tanpa edge antartrek paralel. Pembuktian race T74 masih perlu diperbaiki.

Findings:
- id: P2-R20-F1
  severity: medium
  rule: AC54b, R31, T07
  path: docs/plans/2026-12-24-recommendation-approval.md:188
  evidence: T74 meminta 20 General save menunggu lock C dan setiap wait terlihat di `pg_locks` sebelum H1 dilepas. Setiap save memakai satu transaksi dari pool API (`rm-forecast.service.ts:266–273`, `config/prisma.ts:6–11`). Pool memakai batas bawaan 10 (`pg-pool@3.14.0/index.js:89,199–208`). Permintaan yang masih menunggu koneksi belum terlihat di `pg_locks`, sehingga penghalang yang direncanakan tidak tercapai.
  fix: Antrekan satu General save pada C sebelum H1 dilepas. Setelah H2 memegang A dan replay terbukti menunggu, jalankan sisa save secara berurutan atau dalam batch terbatas. Pastikan setiap save berhasil dan total mencapai 2010 sebelum H2 melepas A. Pertahankan ekspektasi 422 pada mutasi M74-5.
- id: P2-R20-F2
  severity: medium
  rule: AC23b, L009, L217
  path: docs/plans/2026-12-24-recommendation-approval.md:166
  evidence: T52 meminta tes frontend gagal dahulu dengan mock 422 yang sudah berisi detail `work_order_quantity`. `work-order-dialog.tsx:87–95` sudah menampilkan detail itu pada field. `work-order-dialog.test.tsx:173–184` sudah menguji status 422, pesan pada field, dan dialog yang tetap terbuka. Mengganti kode atau teks error pada mock tidak menghasilkan RED.
  fix: Gunakan route test T24 untuk RED pada respons 422 yang sebenarnya. Di T52, gunakan tes dialog sebagai regresi dengan envelope dan pesan AC23b. Buktikan assertion UI gagal ketika pemetaan field dihilangkan pada salinan scratch sesuai N18.

Coverage: Seluruh plan dan disposisi putaran 19, T24–T34 terhadap bagian desain terkait, serta bukti integrasi yang memakai keluaran be-core. Pemeriksaan mencakup matriks AC/AB/BR, Fork SHA, dependensi, ownership fungsi, urutan merge, grup peluncuran, checkpoint keamanan, Codex CODE review, ledger, hand-off, slot tes, migrasi dua fase, rehearsal, dan QA.
Limitations: Pemeriksaan statis memakai checkout dan delta yang diberikan. SHA mengikuti input review. Hasil runtime dan rehearsal belum diverifikasi. Tidak ada file yang diubah dan tidak ada Git, tes, atau gate yang dijalankan.
## Slice P3

Verdict: REVISE
Summary: **[Certain]** Graf 92 task bebas siklus dan tidak memiliki dependensi langsung antartrek paralel. Jadwal replay T74 melebihi kapasitas pool database, dan verifikasi T38 masih bisa lulus meski penghapusan draft biasa kehilangan activity log.

Round 19 findings now in this slice:

- P1-R19-F1, P2-R19-F1, P3-R19-F1: partly fixed — T74 menahan A sampai total mencapai 2010 WO, tetapi tahap sebelumnya meminta 20 General save menunggu di PostgreSQL secara bersamaan.
- P1-R19-F2: fixed — T78 mengamati bahwa pemanggil kedua berhenti di check 4 tanpa mencoba insert action request. T12 membuktikan pemulihan `P2002` secara terpisah.
- P1-R19-F3: fixed — Ownership `integration` kini mencantumkan `recommendation-action-request.shared.ts` sebagai read-only untuk T78.
- P3-R19-F2, P4-R19-F1: fixed — `flow.md:190–193` dan T25 menetapkan set unit kosong saat grup tetap. T25 menguji save yang tetap bisa commit ketika unit terkunci.
- P3-R19-F3: fixed — T12 menahan kedua transaksi setelah check 4 sama-sama miss, lalu memeriksa `P2002`, rollback, dan pembacaan hasil pemenang.
- P3-R19-F4: fixed — T38 menetapkan `SUPPLIER_CATEGORY` shared sebagai pernyataan pertama dan menguji penantian saat domain lock eksklusif ditahan.
- P4-R19-F4: fixed — Execution Context menetapkan satu antrean per mesin untuk suite penuh, gate, dan typecheck.
- PS: partly fixed — Graf dan empat pengecualian penomoran lulus. Jadwal T74 dan satu referensi Ownership masih terbuka.

Findings:

- id: P3-R20-F1  
  severity: medium  
  rule: AC54b, T07, PV2  
  path: docs/plans/2026-12-24-recommendation-approval.md:188  
  evidence: T74 meminta 20 General save terlihat menunggu lock C sebelum H1 melepas S0. Setiap save membuka transaksi sendiri (`rm-forecast.service.ts:266–272`). Pool aplikasi memakai batas bawaan 10 koneksi (`apps/api/src/config/prisma.ts:6–11`). Pemanggil yang masih mengantre di pool tidak muncul di `pg_locks`. [Dokumentasi `pg.Pool`](https://node-postgres.com/apis/pool)  
  fix: Gunakan satu bulk upsert Prodev untuk menambah 20 WO pada unit C berstatus DRAFT. Pertahankan H2 sampai writer commit dan pembacaan membuktikan totalnya 2010 WO.

- id: P3-R20-F2  
  severity: medium  
  rule: BR25, S02  
  path: docs/plans/2026-12-24-recommendation-approval.md:152  
  evidence: T38 menetapkan satu activity log per unit. Draft biasa memiliki nol unit Recommendation. Controller saat ini mencatat satu `DELETE` per PO (`deleted-draft.controller.ts:20–26`), sedangkan `logActivities` melewati daftar kosong (`activity-logger.ts:86–87`). Tes yang bernama `logs CREATE, UPDATE, and DELETE activity` hanya mengassert `CREATE` (`po.routes.test.ts:728–742`).  
  fix: Pertahankan satu entri `DELETE` per PO untuk draft biasa dan satu entri per unit untuk draft Recommendation. Tambahkan verifikasi T38 bahwa penghapusan draft biasa menyimpan tepat satu entri dengan referensi PO.

- id: P3-R20-F3  
  severity: low  
  rule: N14, PS  
  path: docs/plans/2026-12-24-recommendation-approval.md:188  
  evidence: Verification T74 merujuk `rm-forecast.service.ts:266–278,311–320`, tetapi `Files` T74 tidak mencantumkannya. Ownership `integration` di baris 494 hanya mencantumkan sumber itu untuk T79.  
  fix: Cantumkan sumber writer yang dipakai jadwal T74 sebagai read-only di `Files` dan Ownership `integration`.

Coverage: Seluruh plan, delta, disposisi R19, dan dokumen modul terkait. Pemeriksaan mendalam mencakup T35–T46 dan T92, seam basis, bukti integrasi, matriks AC/AB/BR, ownership, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, Codex CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA.

Limitations: Pemeriksaan statis baca-saja. SHA mengikuti input review. Hasil runtime dan ketersediaan dump belum diverifikasi. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan.
## Slice P4

Verdict: REVISE  
Summary: **[Certain]** Graf 92 tugas dan 143 dependensi bebas siklus dan memenuhi pemisahan track paralel. Skenario replay T74 meminta 20 transaksi menunggu pada pool yang hanya menyediakan 10 koneksi, dan antrean per mesin belum mencakup build yang menjalankan `tsc`.

Round 19 findings now in this slice:

- P4-R19-F1 / P3-R19-F2: fixed — `flow.md:188–195` menetapkan set unit kosong ketika grup tetap. T25 menguji bahwa save tersebut bisa commit saat lock unit ditahan, sedangkan perpindahan grup tetap menunggu.
- P4-R19-F2: fixed — T49 menguji visibilitas dari koneksi kedua, rollback jika backfill gagal di antara dua write, dan keberhasilan percobaan berikutnya.
- P4-R19-F3: fixed — T24 memeriksa detail `work_order_quantity` pada 422, dan T52 memakai envelope itu untuk memeriksa pesan di field serta dialog yang tetap terbuka.
- P4-R19-F4: partly fixed — Antrean bersama mencakup suite penuh, gate, dan typecheck. Build API dan web masih dapat berjalan bersamaan.
- P4-R19-F5: partly fixed — T47 merujuk bukti RED/GREEN sign dan revoke dari T13. Mutasi replay masih menunjuk panggilan guard milik T14 sebagai kode baru T47.
- P4-R19-F6: fixed — T49 memeriksa keempat nilai enum setelah A dan menghapus setiap nilai secara terpisah pada salinan SQL untuk membuktikan RED.
- P1-R19-F1 / P2-R19-F1 / P3-R19-F1: partly fixed — T74 menahan A sampai total mencapai 2010 WO. Jadwal yang mengharuskan 20 writer terlihat menunggu sebelum lock awal dilepas melampaui kapasitas pool.
- P1-R19-F2 / P3-R19-F3: fixed — T78 membuktikan replay K3 berhenti di check 4 tanpa percobaan insert. T12 memaksa P2002 dan rollback pada race lintas unit. T49 menguji indeksnya.
- P1-R19-F3: fixed — Ownership integrasi mencantumkan `recommendation-action-request.shared.ts` sebagai sumber baca-saja untuk T78.
- PS: partly fixed — Keempat dependensi bernomor lebih tinggi sesuai N14 dan tidak ada dependensi antartrek paralel. Jadwal T74 dan bukti RED T47 masih perlu diperbaiki.

Findings:

- id: P4-R20-F1
  severity: medium
  rule: AC54b, T07, PV2
  path: docs/plans/2026-12-24-recommendation-approval.md:188
  evidence: T74 meminta 20 General save terlihat menunggu lock C di `pg_locks` sebelum H1 melepaskan S0. Setiap save membuka transaksi Prisma sebelum meminta lock unit (`rm-forecast.service.ts:266–273`). Pool utama memiliki maksimum 10 koneksi (`config/prisma.ts:6–8`, `docs/plans/2026-11-24-api-test-speed.md:36`). Sebagian save akan menunggu koneksi dan tidak muncul di `pg_locks`, sehingga jadwal tersebut tidak dapat mencapai titik pelepasan H1.
  fix: Antrekan satu save pada C dan buktikan ia menunggu. Lepaskan H1 setelah replay teramati menunggu di belakang H2. Saat H2 masih menahan A, selesaikan save yang tersisa dalam batch sesuai kapasitas pool. Pastikan total 2010 sebelum melepas A, lalu buktikan GREEN replay dan RED M74-5.

- id: P4-R20-F2
  severity: medium
  rule: flow §6.4, PV5
  path: docs/plans/2026-12-24-recommendation-approval.md:555
  evidence: Antrean mencakup suite penuh, gate, dan typecheck. Baris 540 juga mewajibkan setiap worktree FE menjalankan build API sebelum typecheck pertama. Build tersebut menjalankan `tsc` dengan heap hingga 4 GiB (`apps/api/package.json:29`). Dua worktree FE dapat menjalankannya bersamaan. Build web T59 dan T65 juga berada di luar antrean yang ditulis.
  fix: Masukkan build API dan web ke antrean per mesin. Catat pemberian slot dan penyelesaiannya dengan mekanisme ledger yang sama.

- id: P4-R20-F3
  severity: low
  rule: L009, N18, T02
  path: docs/plans/2026-12-24-recommendation-approval.md:161
  evidence: T47 menetapkan mutasi cara (b) dengan memindahkan panggilan closure guard milik T47 ke depan replay lookup. Panggilan pada jalur “Tambah ke PO” sudah dipasang T14 di allocation gate `po.service.ts` (baris 128 dan 505). T14 juga sudah membuktikan 409 untuk alokasi baru pada WO new-flow dan keberhasilan menambah WO B ke draft yang menahan WO A dari unit selesai. Kedua kasus tersebut sudah lulus pada Fork SHA.
  fix: Rujuk bukti RED/GREEN T14 dan tandai kasus ulangnya sebagai regresi. Untuk replay, tentukan mutasi cara (b) yang menambahkan pemeriksaan closure prematur di `addToDraft` milik T47, lalu pastikan replay gagal dengan 409.

- id: P4-R20-F4
  severity: low
  rule: L009, L217
  path: docs/plans/2026-12-24-recommendation-approval.md:166
  evidence: Kasus AC23b memberi dialog mock 422 dengan detail `work_order_quantity`. Dialog sudah menangani bentuk itu (`work-order-dialog.tsx:87–95`). Tes saat ini bahkan sudah membuktikan 422 tampil di field dan dialog tetap terbuka (`work-order-dialog.test.tsx:173–184`). Mengganti mock dengan pesan dan kode baru tidak menghasilkan RED pada baseline.
  fix: Catat kasus AC23b di T52 sebagai regresi UI dan pertahankan RED envelope di T24. Uji sensitivitas bukti UI dengan menghapus detail field dari mock serta pastikan assertion tanpa toast mengamati provider atau state toast.

Coverage: Seluruh plan, delta `6ca94b2aaf`, empat slice dan disposisi ronde 19, serta pemeriksaan mendalam T47–T67 dan T91. Saya mencocokkan keluaran basis, matriks AC/AB/BR, bukti integrasi, kepemilikan fungsi, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, Codex CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA.

Limitations: Review statis pada checkout dan delta yang diberikan. SHA mengikuti input review. Hasil runtime dan ketersediaan dump produksi belum diverifikasi. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Tidak ada file yang diubah.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding is ACCEPTED, the low findings included. Duplicates share one fix.
Directions labels: PW1–PW4

Directions:
- PW1 Pool limit (P1-R20-F1, P2-R20-F1, P3-R20-F1, P4-R20-F1): the API pool allows 10 connections (config/prisma.ts:6-11),
  so 20 queued General saves cannot all wait in `pg_locks`. Run the 20 saves from separate test connections that call the
  service with their own Prisma client or transaction (not through the shared pool), or seed 2009 WOs and queue one save,
  and assert the counted waiters against the pool limit. Write the chosen setup and its reason in T74.
- PW2 Heavy-gate queue scope (P1-R20-F2, P4-R20-F2): the queue also covers the API build (`apps/api` build with its
  4096 MiB heap) and the web build; each FE worktree asks the queue before its first API build.
- PW3 Tests that are already green (P2-R20-F2): the T52 field message test already exists (work-order-dialog.test.tsx:173-184);
  T52 keeps it as a regression and needs no RED for that case; name it as such.
- PW4 Activity log per draft delete (P3-R20-F2, and the low findings): T38 keeps the existing one `DELETE` log per PO
  (deleted-draft.controller.ts:20-26) for an ordinary draft and adds one log per Recommendation unit only for a draft that
  holds Recommendation lines; the test covers both. Apply each low finding as written.
- PS Rerun the sweep with every check of round 3.
