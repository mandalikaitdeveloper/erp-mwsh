# PLAN review r6 — Recommendation approval

- Reviewed commit: 89d2c14712 (delta b47333ce22..89d2c14712)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
  (P1 contract, basis, fork, merges, integration, QA; P2 be-core; P3 be-approve and be-cancel; P4 be-legacy and FE)
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-opus-5-5), Orca worker ctx_abf03df84cad (dispatch ctx_bc3d3538a690)
- Verdict: REVISE (P1, P2, P3, P4); 4 high (3 unique), 19 medium, 0 low
- Round: 6; the user lifted the cap at r5 ("fixed review hingga approve")
- Review checkout: detached scratch checkout at 89d2c14712; `git status --short` empty before and after

## Slice P1

Verdict: REVISE
Summary: **[Certain]** Graf 89 task dan 137 dependensi tidak memiliki edge antarenam track paralel. Fixture AC16e di T78 melanggar indeks unik, sehingga pengujian replay berhenti sebelum menjalankan approve. Seam replace, bukti riwayat, dan syarat merge juga perlu diperjelas.

Round 5 findings now in this slice:
- P1-R5-F1, P4-R5-F1: fixed — T13 mengharapkan 409 untuk unit tanpa WO dan mencakup caller langsung serta route.
- P1-R5-F2, P3-R5-F1, P4-R5-F2: fixed — T14 memiliki perubahan kedua caller dan meneruskan alokasi tersimpan dari `replaceDraft` sebelum fork.
- P1-R5-F3: fixed — T6 menambah `priority` pada `before` dan `after`. T52 menguji badge dan nilai perubahan yang dirender.
- P1-R5-F4: fixed — T15 memakai rasio 1/1 untuk pembacaan PO dan menguji fallback tanpa rasio pada kalkulasi terisolasi.
- P1-R5-F5, P4-R5-F5: partly fixed — T19 mencakup semua hook Trash dan restore, tetapi belum menetapkan kasus restore yang mengakhiri konfirmasi kosong.
- P1-R5-F6: fixed — T74 menetapkan 2010 WO saat replay mendapat lock dan mutasi yang menukar pengecekan key kedua dengan bound.
- P1-R5-F7: partly fixed — T74 menambah AC55b dan T78 menambah replay submit. Fixture supplier untuk AC16e tidak dapat disimpan.
- P1-R5-F8: partly fixed — N19 memakai baseline kumulatif dan mengikat review ke head terbaru. Aturan merge belum menangani commit metadata yang mencatat hasil review.
- P2-R5-F6: fixed — T78 mengulang key submit setelah revise dan menguji key baru dengan lifecycle ID lama.
- P3-R5-F5: fixed — Matriks membagi AC41 ke T40, T38, T77, dan T53 untuk replace, delete, pembacaan history, dan rendering.
- P4-R5-F3: fixed — T6 mengekspor objek dasar dan pemeriksaan periode. T18 memasang kembali pemeriksaan itu dan menguji pemuatan schema sebelum fork.
- PS: partly fixed — Graf dependensi valid. Pemeriksaan per klausul masih melewatkan waktu asli pembuatan Draft PO pada bukti integrasi AC47.

Findings:
- id: P1-R6-F1
  severity: high
  rule: AC16e, BR12, PH4
  path: docs/plans/2026-12-24-recommendation-approval.md:167
  evidence: T78 memberi item B dua supplier aktif dengan `is_preferred = true`. Indeks `item_suppliers_one_preferred_per_item` menolak baris kedua sebelum approve dapat mengembalikan `SUPPLIER_MISSING`. Lihat `apps/api/prisma/migrations/20261129130000_item_purchase_data/migration.sql:30`.
  fix: Gunakan item B tanpa supplier preferred aktif. Pilih fixture dengan planning group yang tetap sama setelah item save menambahkan satu supplier preferred yang valid. Pertahankan asersi bahwa key lama mengulang hasil awal dan key baru menyetujui B.

- id: P1-R6-F2
  severity: medium
  rule: BR27, BR28, PH1
  path: docs/plans/2026-12-24-recommendation-approval.md:103
  evidence: T14 mencocokkan alokasi dengan WO saja. `po.service.ts:1011–1028` mengizinkan WO yang sama muncul pada dua line dengan unit berbeda. Jika alokasi lama 10 dan 5 berubah menjadi 6 dan 9, total tetap 15. Perbandingan berdasarkan WO saja dapat melewatkan kenaikan dari 5 ke 9.
  fix: Cocokkan alokasi yang dipertahankan dengan identitas line tersimpan dan WO. Uji dua line untuk WO yang sama, termasuk kenaikan pada satu line dengan total PO tetap.

- id: P1-R6-F3
  severity: medium
  rule: FD05, BR14b, AC40g
  path: docs/plans/2026-12-24-recommendation-approval.md:108
  evidence: T19 menguji refetch setelah restore berhasil. Skenario itu belum memulihkan WO berkuantitas positif ke unit `CONFIRMED_EMPTY` dan membuktikan refresh atas perubahan stage serta hitungan Sheet.
  fix: Tambahkan kasus restore dengan respons unit yang berubah dari `CONFIRMED_EMPTY` ke `DRAFT`. Assert pembacaan ulang unit dan hitungan Sheet setelah mutation.

- id: P1-R6-F4
  severity: medium
  rule: AC47, BR22, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:166
  evidence: T77 mengharuskan history menampilkan event pembuatan dan penghapusan. AC47 juga mengharuskan waktu pembuatan asli. Replace yang menimpa waktu itu masih dapat memenuhi asersi bahwa kedua event muncul.
  fix: Simpan waktu event pembuatan sebelum replace. Setelah delete, assert satu `DRAFT_PO_CREATED` dengan waktu asli dan satu `DRAFT_PO_DELETED` dengan alasan yang dikirim. Mutasikan penimpaan waktu atau penambahan event kedua untuk membuktikan tes gagal.

- id: P1-R6-F5
  severity: medium
  rule: N19, flow §7
  path: docs/plans/2026-12-24-recommendation-approval.md:299
  evidence: N19 dan T68 meminta `APPROVED` untuk head yang akan di-merge. N12 meminta holder mencatat ronde CODE di ledger track. Commit ledger setelah verdict mengubah SHA head, sehingga syarat merge dapat memicu review ulang atas commit yang hanya mencatat verdict.
  fix: Catat SHA kode yang disetujui setelah basis fix terakhir. Izinkan head merge yang lebih baru jika selisihnya hanya berisi metadata yang diizinkan flow §7. Minta checkpoint dan review baru jika kode berubah.

Coverage: Seluruh rencana dibaca, dengan pemeriksaan mendalam T1–T23 dan T68–T89. Pemeriksaan mencakup disposisi ronde sebelumnya, kontrak, graf dependensi, ownership, launch group, gate per track, ledger, test slot, integrasi, rehearsal, records, dan QA.

Limitations: Review statis menggunakan SHA dan delta yang diberikan. `bun run team:whoami` memanggil Git secara tidak langsung dan gagal karena `origin/staging` tidak tersedia. Tidak ada file yang diubah. Tes, gate, dan rehearsal tidak dijalankan.
## Slice P2

Verdict: REVISE
Summary: **[Certain]** Struktur enam track paralel untuk be-core sesuai rencana. Fixture integrasi AC16e melanggar constraint database, dan Verification masih menyisakan celah pada race restore serta pembuktian riwayat reject.

Round 5 findings now in this slice:
- P2-R5-F1: partly fixed — T25 memeriksa ulang identitas unit dan kumpulan bulan, tetapi race restore masih memakai writer yang menolak item dalam Trash.
- P2-R5-F2: fixed — T26 menerapkan guard A14 pada restore lewat import dengan grup tetap. Verification mencakup penolakan pada WAITING_APPROVAL dan APPROVED serta pengakhiran CONFIRMED_EMPTY.
- P2-R5-F3: fixed — T24 menambahkan `s1-edges.be-core.ts` ke Files dan memverifikasi hitungan import E1.
- P2-R5-F4: fixed — T31 menyimpan hasil ketika semua unit dilewati dan menguji replay setelah stage salah satu unit berubah.
- P2-R5-F5: fixed — T29 mengecualikan item tanpa WO pada periode terpilih dari kedua filter Priority sebelum pagination.
- P2-R5-F6: fixed — T78 mengulang KS1 setelah revise, memeriksa hasil awal, dan menguji key baru dengan lifecycle id lama.
- P2-R5-F7: fixed — T25 mencakup REVISION_REQUIRED serta held-lock test untuk Trash biasa, Trash dengan penghapusan recipe, dan restore.
- P1-R5-F3: fixed — T6 menerima `before.priority` dan `after.priority`. T29 menguji respons history, dan T52 menguji nilai yang dirender.
- P1-R5-F5 / P4-R5-F5: fixed — T19 menguji refetch unit, fingerprint, totals, dan Sheet setelah setiap jalur Trash dan restore.
- P1-R5-F6: fixed — T74 menetapkan 2010 WO saat replay memperoleh lock dan menguji mutasi urutan pemeriksaan key dan batas WO.
- P1-R5-F7: partly fixed — T74 menambahkan race single-unit approve dan T78 menambahkan replay submit. Fixture perbaikan supplier AC16e di T78 masih tidak dapat dibuat.
- P3-R5-F5: fixed — T77 memanggil history setelah delete nyata, dan T53 menguji baris riwayat beserta alasannya.
- PS: partly fixed — Semua dependency mengarah ke task sebelumnya dan tidak ada edge antartrack paralel. T31 masih belum bergantung pada reader history yang diperlukan AC17.

Findings:
- id: P2-R6-F1
  severity: high
  rule: BR12, AC16e, PF4, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:167
  evidence: T78 menyiapkan dua supplier aktif dengan `is_preferred = true` untuk satu item. Indeks `item_suppliers_one_preferred_per_item` menolak baris kedua, sehingga pengujian berhenti sebelum approve pertama. Lihat `apps/api/prisma/migrations/20261129130000_item_purchase_data/migration.sql:30`.
  fix: Pakai unit B WAITING_APPROVAL dari fixture tanpa supplier aktif. Pilih item yang grup fallback-nya sama dengan grup supplier yang ditambahkan lewat item save. Buktikan key lama tetap mengembalikan B sebagai SKIPPED dan key baru menyetujui B.

- id: P2-R6-F2
  severity: medium
  rule: PH2, AC40g, D14, T07
  path: docs/plans/2026-12-24-recommendation-approval.md:114
  evidence: T25 memasangkan race restore dengan planning group move milik T25. Untuk item yang sudah di Trash, item save berhenti pada `item.service.ts:700–701`, dan bulk `plan_purchase` menolaknya pada `fg-plan-purchase.service.ts:51–52`. Kedua writer itu tidak menghasilkan perubahan identitas yang harus dibaca ulang oleh restore.
  fix: Jadwalkan perubahan identitas yang dapat terjadi saat item masih di Trash. Gunakan perubahan supplier yang sah atau perubahan fixture dari koneksi kedua. Pertahankan bulan yang sama dan pastikan restore mengembalikan `RECOMMENDATION_LOCK_SET_CHANGED`.

- id: P2-R6-F3
  severity: medium
  rule: PH2, AC40g, D14, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:115
  evidence: T26 menguji restore lewat import pada DRAFT, WAITING_APPROVAL, APPROVED, dan CONFIRMED_EMPTY. AC40g juga mewajibkan keberhasilan pada REVISION_REQUIRED. Held-lock test import hanya memeriksa urutan lock, sehingga jalur restore yang melewatkan pemeriksaan ulang identitas unit masih dapat lulus.
  fix: Tambahkan restore lewat import pada REVISION_REQUIRED. Tambahkan race dengan grup berubah dan bulan tetap, lalu pastikan batch ditolak dan item tetap di Trash.

- id: P2-R6-F4
  severity: medium
  rule: AC17, PD7, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:120
  evidence: AC17 mewajibkan alasan reject muncul di history. Coverage pada baris 321 hanya menunjuk T31, tetapi T31 bergantung pada T27 dan T30. `GET unit/history` baru tersedia melalui T28, yang tidak menjadi dependency transitif T31.
  fix: Tambahkan T28 ke Depends T31. Setelah reject, baca history lewat endpoint dan periksa alasan serta sign-off level 1 yang berakhir.

Coverage: Seluruh plan T1–T89, pemeriksaan mendalam T24–T34, bagian relevan dari lima module docs, disposisi review terdahulu, dan delta putaran 6. Pemeriksaan mencakup dependency, ownership, urutan merge, launch group L215, security checkpoint T33, CODE review T34, ledger, hand-off, slot pengujian, serta pembuktian integrasi terkait.

Limitations: Review statis terhadap checkout dan delta yang diberikan untuk `89d2c14712`. SHA tidak diverifikasi lewat Git. Tidak ada file yang diubah, serta tidak ada tes, gate, atau rehearsal yang dijalankan.
## Slice P3

Verdict: REVISE  
Summary: **[Certain]** Graf 89 task dan 137 dependensi tidak memiliki edge antart​​rack paralel. Namun, T36 dan T37 belum membagi tanggung jawab validasi approve dengan jelas, dan beberapa verifikasi belum membuktikan perilaku yang diwajibkan.

Round 5 findings now in this slice:
- P1-R5-F2 / P3-R5-F1 / P4-R5-F2: fixed — T14 memasok alokasi tersimpan beserta kuantitasnya dari `replaceDraft` sebelum fork. T40 mempertahankan input itu saat memperluas lock set.
- P1-R5-F4: fixed — T15 memakai rasio 1/1 untuk PO detail. Fallback tanpa rasio diuji pada helper dan migration C.
- P3-R5-F2: fixed — T43 memakai dua alokasi agar amend mencapai kalkulasi yang diperbaiki. Verifikasi memeriksa batas eksak dan jumlah yang tersimpan.
- P3-R5-F3: fixed — T37 menguji respons 200 saat semua unit dilewati, cause per unit, counts, satu action request, dan replay setelah kondisi unit berubah.
- P3-R5-F4: partly fixed — T36 memeriksa `po_date`, nilai kurs, dan tanggal snapshot. Verifikasi belum memeriksa ID snapshot yang tersimpan pada WO.
- P3-R5-F5: fixed — T40 membuktikan replace, T38 membuktikan delete, T77 membaca history setelah delete nyata, dan T53 memeriksa baris yang dirender.
- P1-R5-F6: fixed — T74 menetapkan 2010 WO saat replay memperoleh lock dan menguji mutasi yang menukar pemeriksaan key kedua dengan bound.
- P1-R5-F7 / P2-R5-F6: fixed — T74 memakai item save nyata untuk single-unit AC55b. T78 membuktikan perbaikan supplier AC16e dan replay submit AB12 setelah revise.
- PS: partly fixed — Graf dependensi konsisten. Alokasi fungsi `createDraft` dan perubahan hitungan import E2 masih perlu dilengkapi.

Findings:
- id: P3-R6-F1
  severity: medium
  rule: BR7, S11, L471, PE1
  path: docs/plans/2026-12-24-recommendation-approval.md:125
  evidence: T36 mendaftarkan endpoint approve dan harus membuat AC8, AC8b, serta klausa fingerprint AB3 lulus. T37 baru mengalokasikan pemeriksaan key, stage, id, dan content. Classifier preview T35 dan helper T12 sudah tersedia, tetapi T36 belum menetapkan kapan endpoint memanggilnya sebelum menulis.
  fix: Tetapkan di T36 pemeriksaan yang wajib berjalan sebelum transaksi approve menulis. Tempatkan setiap pengujian pada task pertama yang menyediakan perilaku lengkapnya.

- id: P3-R6-F2
  severity: medium
  rule: BR26, AC34b, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:129
  evidence: T40 meminta verifikasi AC34b tanpa menetapkan fixture amend yang mencapai pemeriksaan BR26. `amend.service.ts:138–146` menolak DRAFT. Pada `:168–176`, PO dengan WO satu bulan terikat pada bulan itu dan pemeriksaan duplikasi hanya berjalan jika bulan PO berubah.
  fix: Gunakan DRAFT untuk replace. Untuk amend, gunakan PO Recommendation berstatus ORDERED dengan WO lintas bulan, tanpa penerimaan atau Incoming. Pindahkan tanggalnya ke bulan yang diizinkan dan sudah memiliki PO biasa untuk item yang sama.

- id: P3-R6-F3
  severity: medium
  rule: A02, N1, N14
  path: docs/plans/2026-12-24-recommendation-approval.md:127
  evidence: T38 menambahkan lookup dan unit lock pada `deleted-draft.service.ts`, yang belum mengimpor modul sign-off. T39 memanggil helper identitas T12 dari `approval.service.ts`. Keduanya masuk edge E2 menurut `s1-allowed-edges.ts:14`. N1 mewajibkan pembaruan hitungan pada commit yang menambah import, tetapi Files dan Verification T38–T39 belum mencantumkan segment atau pemeriksaan architecture.
  fix: Cantumkan `s1-edges.be-approve.ts` dan pemeriksaan architecture pada setiap task yang mengubah hitungan E2.

- id: P3-R6-F4
  severity: medium
  rule: N14, N16, PF2
  path: docs/plans/2026-12-24-recommendation-approval.md:397
  evidence: `flow.md:359–365` mengharuskan `createDraft` biasa memanggil tahap prepare dan write yang sama dengan approve. T36 hanya mengalokasikan helper batch baru. Tabel Shared files belum memberi be-approve kepemilikan `createDraft` setelah T14 mengubah caller tersebut.
  fix: Alokasikan perubahan caller `createDraft` ke T36 dan cantumkan fungsinya di Shared files. Pertahankan input gate, pemeriksaan permission, dan hook yang dibutuhkan jalur biasa.

- id: P3-R6-F5
  severity: medium
  rule: BR10, L471, PH4
  path: docs/plans/2026-12-24-recommendation-approval.md:125
  evidence: Verifikasi kurs T36 mencakup nilai dan tanggal Draft PO. `flow.md:328–332` juga mewajibkan batch approval menyimpan `exchange_rate_history_id` pada WO dan mempertahankan field change row yang ada. Draft PO dapat menyimpan nilai dan tanggal yang benar sementara WO menyimpan ID yang salah.
  fix: Assert ID snapshot terpilih pada WO yang disetujui dan pada change row `APPROVED`, bersama assertion nilai serta tanggal kurs Draft PO.

- id: P3-R6-F6
  severity: medium
  rule: BR28, AB14, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:129
  evidence: AC41b dan AC41c menguji alokasi legacy pada line Recommendation dan pada line baru. BR28 juga melarang penambahan alokasi legacy pada line manual yang sudah ada di draft tersebut. Implementasi yang hanya memblokir kedua skenario AC itu masih bisa lulus.
  fix: Tambahkan kasus replace yang memasukkan alokasi legacy ke line manual yang sudah ada. Assert 409 `RECOMMENDATION_ALLOCATION_LOCKED` dan bahwa line serta alokasi tersimpan tetap sama.

Coverage: Seluruh rencana T1–T89 dibaca. Pemeriksaan mendalam mencakup T35–T46, seam basis, kepemilikan fungsi, bukti integrasi terkait, Coverage matrix, urutan merge, launch group L215, security checkpoint, CODE review, ledger, hand-off, test slot, migration C, rehearsal, dan QA.

Limitations: Review statis memakai checkout dan delta yang diberikan. SHA tidak diverifikasi melalui Git. Tidak ada file yang diubah, dan tidak ada test, gate, atau rehearsal yang dijalankan.
## Slice P4

Verdict: REVISE  
Summary: **[Certain]** Ke-89 tugas dan 137 dependency membentuk urutan yang valid tanpa dependency antarenam track paralel. Plan masih perlu memperbaiki pembeda alokasi baru, sumber `idempotency_key` dialog, dan pembuktian beberapa alur legacy serta UI.

Round 5 findings now in this slice:
- P1-R5-F1 / P4-R5-F1: fixed — T13 menetapkan 409 untuk unit legacy tanpa WO dan memakai WO yang belum teralokasi penuh untuk kasus sukses.
- P1-R5-F2 / P3-R5-F1 / P4-R5-F2: fixed — T14 memberi be-basis tanggung jawab mengubah `replaceDraft` agar gate menerima alokasi lama dan alokasi request. Kriteria pembandingnya masih perlu diperbaiki pada P4-R6-F1.
- P1-R5-F3: fixed — T6, T29, dan T52 mencakup schema, respons history, serta rendering `before.priority` dan `after.priority`.
- P1-R5-F4: fixed — T15 memakai rasio 1/1 untuk tes PO detail dan menguji fallback tanpa rasio pada helper serta migration C.
- P1-R5-F5 / P4-R5-F5: fixed — T19 mencakup Trash dan restore RM dan FG, termasuk Trash FG dengan penghapusan recipe, serta refetch setelah sukses.
- P1-R5-F8: fixed — N19 memakai baseline kumulatif dan mengikat security checkpoint serta CODE approval ke head terbaru sebelum merge.
- P3-R5-F5: fixed — T38, T40, T77, dan T53 membuktikan klausa delete, replace, history API, dan rendering AC41.
- P4-R5-F3: fixed — T6 mengekspor schema dasar dan pemeriksaan periode. T18 memperbaiki caller dan menguji pemuatan modul sebelum fork.
- P4-R5-F4: fixed — T57 menguji jumlah pada checkbox Setujui dan payload `EMPTY` pada kedua scope. Pembuktian sumber data masih kurang pada P4-R6-F5.
- P4-R5-F6: fixed — T47 dan T48 mencantumkan `s1-edges.be-legacy.ts` dan menjalankan tes arsitektur.
- PS: partly fixed — Dependency valid. Coverage masih melewatkan verifikasi aksi bulk Priority dan beberapa nilai yang harus tampil pada UI.

Findings:
- id: P4-R6-F1
  severity: high
  rule: BR28, PG1, D13
  path: docs/plans/2026-12-24-recommendation-approval.md:103
  evidence: T14 membandingkan setiap alokasi request dengan alokasi tersimpan berdasarkan WO. Draft yang sudah memegang 30 PCS untuk WO A dapat mengirim 30 PCS pada baris lama dan 30 PCS pada baris baru dengan satuan lain. Kedua entri dapat lolos dari pembanding T14. `po.service.ts:1011–1028` mengizinkan item yang sama pada satuan berbeda dan hanya menolak WO duplikat dalam satu baris.
  fix: Cocokkan alokasi tersimpan dengan identitas baris PO dan WO. Uji replace yang mempertahankan alokasi lama dan menambah alokasi WO yang sama pada baris baru. Pastikan gate menolak dan transaksi tidak mengubah draft.
- id: P4-R6-F2
  severity: high
  rule: BR12, FS10, FS12, ADR 0015
  path: docs/plans/2026-12-24-recommendation-approval.md:107
  evidence: T18 mengharuskan satu `idempotency_key` per pembukaan dialog dan menetapkan `use-command-outcome.ts` sebagai baca-saja. Hook tersebut menetapkan key saat `submit` dan tidak menerima key dari dialog. `use-command-key.ts:13–18` membuat key kedua setelah payload berubah, misalnya ketika pengguna memilih pengelompokan setelah respons `RECOMMENDATION_GROUPING_REQUIRED`.
  fix: Beri fe-basis tanggung jawab menyesuaikan hook bersama agar key dari dialog dipakai oleh attempt slot dan request. Pertahankan perilaku caller lama. Uji koreksi grouping dalam dialog yang sama, resend dengan payload asli, dan key baru setelah dialog dibuka ulang.
- id: P4-R6-F3
  severity: medium
  rule: BR27, S05, D14
  path: docs/plans/2026-12-24-recommendation-approval.md:136
  evidence: T47 menempatkan closure guard Add-to-draft pada transaksi penulisan. Replay di `candidates.service.ts:104–108` langsung mengembalikan detail draft saat key ditemukan. Replay setelah alokasi pertama menutup unit dapat melewati guard yang menurut `flow.md:415` berlaku pada setiap request.
  fix: Tetapkan posisi closure guard pada jalur replay sesuai BR27. Uji request berulang setelah unit selesai, respons yang dikembalikan, dan ketiadaan penulisan kedua.
- id: P4-R6-F4
  severity: medium
  rule: BR20, AC27d, AC27f, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:138
  evidence: Fixture `APPROVED WO only` dan dua pemanggil backfill paralel belum membuktikan dua perubahan keadaan yang diminta README:242,245. Tes tersebut dapat lulus tanpa sign-off MAKER yang telah dicabut dan tanpa WO baru yang menjadi APPROVED setelah release.
  fix: Tambahkan fixture MAKER yang dicabut dengan WO tetap APPROVED dan assert pemeriksaan pascadeploy menghasilkan nol. Setelah release, setujui unit baru, jalankan ulang backfill, dan assert membership serta `approval_released_at` tetap sama dengan exit 0.
- id: P4-R6-F5
  severity: medium
  rule: BR8, AC43c, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:146
  evidence: T57 menguji `counts.empty` dan isi payload, tetapi hanya menetapkan sumber request `filter=READY`. `ui.md:191` menetapkan bahwa scope semua unit mengambil entri dari `GET units?filter=EMPTY` untuk bulan terpilih, sedangkan scope terpilih memakai baris pilihan. Fixture yang memuat semua unit kosong pada halaman Sheet dapat meluluskan kedua jalur dengan sumber data yang keliru.
  fix: Uji scope semua unit dengan satu unit siap dan satu unit kosong yang hanya tersedia pada halaman lanjutan `EMPTY`. Assert filter, bulan, cursor, dan payload. Pada scope terpilih, assert pembukaan dialog tidak memicu pembacaan ulang unit.
- id: P4-R6-F6
  severity: medium
  rule: BR21, BR24, N17
  path: docs/plans/2026-12-24-recommendation-approval.md:142
  evidence: T53 dan T80 mengharuskan link Total Pembelian membuka kategori unit. `api.md:64–67,73` memberi Projection atau `DISCONTINUE` sebagai identitas untuk kedua scope tersebut tanpa kategori PO tunggal. Unit yang memuat pemasok local dan import tidak punya satu kategori yang bisa dipakai oleh tes T80.
  fix: Tentukan kategori awal untuk scope yang punya pemetaan tunggal. Untuk scope lain, gunakan perilaku pemilihan kategori yang sudah ditetapkan pada tab Kebutuhan WO. Uji kedua keadaan lewat router di T80.
- id: P4-R6-F7
  severity: medium
  rule: AC3, AC28d, AC57, L217, PS
  path: docs/plans/2026-12-24-recommendation-approval.md:312
  evidence: Matrix AC3 hanya menunjuk tes server T29 dan angka yang dirender T53. Aksi menu bulk di T52 belum menguji pemilihan WO dan payload PATCH. Matrix juga menaruh AC57 hanya di T28 dan AC28d hanya di T48, meskipun desain meminta nilai per baris Draft PO serta Alert “Anda tidak punya akses” pada tab Kebutuhan WO.
  fix: Petakan ketiga pembuktian UI ke T52, T53, dan T62. Uji aksi bulk untuk tiga WO, nilai baris Draft PO beserta link yang mengikuti izin kategori, dan Alert setelah kategori legacy ditutup.
- id: P4-R6-F8
  severity: medium
  rule: BR28, PG3, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:168
  evidence: T79 hanya menyamakan supplier. `suppliers.service.ts:27–45` juga mencocokkan mata uang dan, pada Add-to-draft, bulan PO. Draft Recommendation yang gagal salah satu syarat itu sudah dilewati oleh kode lama. Supplier comparison juga dapat memilih draft biasa yang baru dibuat selama tes.
  fix: Samakan supplier, mata uang, dan bulan. Pastikan draft hasil approve akan dipilih oleh aturan lama. Uji supplier comparison sebelum Add-to-draft membuat draft lain. Pada mutation check, hapus filter Recommendation dan pastikan kedua bukti gagal.

Coverage: Seluruh plan T1–T89, dengan pemeriksaan mendalam T47–T67, keluaran basis yang dipakai, dan pembuktian integrasi terkait. Pemeriksaan mencakup Coverage matrix, kontrak dan migration A/B, ownership fungsi, urutan merge, launch group L215, security checkpoint, Codex CODE review, ledger, hand-off, slot tes, rehearsal, dan QA.  
Limitations: Review statis terhadap checkout dan delta yang diberikan. SHA tidak diverifikasi lewat Git. Tidak ada file yang diubah, tes atau gate yang dijalankan, maupun rehearsal database. DESIGN yang telah disetujui tetap ditutup.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding is ACCEPTED. Duplicates share one fix.

Directions:
- PI1 Allocation gate key (P4-R6-F1, P1-R6-F2): T14 compares allocations per WO and line unit (the line identity), and also
  per WO total in the item unit. A move of quantity between lines with other units, or a second line for a WO, counts as a
  new allocation and is refused.
- PI2 Fixtures that the schema refuses (P1-R6-F1, P2-R6-F1, P2-R6-F2): T78 uses one preferred supplier per item
  (`item_suppliers_one_preferred_per_item`); the second supplier is not preferred, or the preferred one changes by the item
  save. T25 pairs the restore race with a writer that accepts a trashed item, or with the Trash of another item in the unit.
- PI3 Idempotency key owner (P4-R6-F2): fe-basis T18 makes the dialog own the key (one key per open) and lets the outcome
  hook take the key from the caller; widen the T18 ownership of `use-command-outcome.ts` for that change.
- PI4 Merge condition (P1-R6-F5): the APPROVED CODE review covers the last code commit of the track head; later commits that
  only add ledger rows or review records need no new round (`branch-finish` §2 rule).
- PI5 Dependencies and ownership (P2-R6-F4, P3-R6-F1, P3-R6-F3, P3-R6-F4): put every proof on a task whose dependencies
  give it the endpoint it reads, or move it to the integration tasks; give the AC8, AC8b, and AB3 fingerprint checks to the
  task that registers the endpoint, or make T36 depend on T37 in one launch; add the E2 segment files to T38 and T39;
  give be-approve the `createDraft` prepare and write calls in the Shared files table.
- PG7-style tests (all other medium findings): add each named fixture, assertion, and source: the restore into
  CONFIRMED_EMPTY in T19; the original creation time in T77; REVISION_REQUIRED and a held lock with a guard for the import
  restore in T26; an amend fixture that reaches BR26 in T40; `exchange_rate_history_id` on the WO in T36; a legacy
  allocation on an existing manual line in AC41b/c; the replay after the closure in T47; the revoked MAKER and the new WO in
  the backfill fixtures; the EMPTY filter source for the all-units scope in T57; the Total Pembelian link target per
  scope (Projection and DISCONTINUE) in T53 and T80; the bulk menu payload for AC3 in T52, and AC57 and AC28d where the
  design shows them; currency and PO month in the supplier compare of T79.
- PS Rerun the sweep with every check of round 3.
