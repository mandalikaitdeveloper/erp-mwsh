# PLAN review r28 — Recommendation approval

- Reviewed commit: 140641700c (delta 0f1226335e..140641700c)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
  (P1 contract, basis, fork, merges, integration, QA; P2 be-core; P3 be-approve and be-cancel; P4 be-legacy and FE)
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-opus-5-5), Orca worker ctx_abf03df84cad (dispatch ctx_83b24c15c501)
- Verdict: P1 REVISE m5 l3; P2 REVISE m3 l2; P3 REVISE m3 l1; P4 REVISE m4 l1
- Round: 28; the user lifted the cap at r5 and chose to continue at r13 ("Keep going until APPROVED")
- Review checkout: detached scratch checkout at 140641700c; `git status --short` empty before and after

## Slice P1

Verdict: REVISE
Summary: **[Certain]** Graf 86 tugas aktif bebas siklus dan tidak memiliki dependensi antartrek paralel. T73 akan menghentikan integrasi pada jumlah migrasi D9 yang keliru. Kontrak blocker, CHECK `end_note`, dan persiapan basis juga masih memerlukan perbaikan.

Round 27 findings now in this slice:
- P1-R27-F1: fixed — T9 berakhir pada hand-off teknis. T93 menggabungkan kontrak, T94 mempromosikan baris PRD, dan T10 serta T18 bergantung pada T93.
- P1-R27-F2: fixed — Execution Context dan Ownership mencatat override mode, satu peluncuran per giliran, executor Opus, dan worktree kontrak.
- P1-R27-F3: fixed — T93 membangun API di branch fitur. T23, T72, dan T73 membangun ulang deklarasi sebelum typecheck web.
- P1-R27-F4: partly fixed — T73 memakai refspec eksplisit, pemeriksaan ancestry, dan SHA bernama. Execution Context masih memuat perintah lama.
- P1-R27-F5: partly fixed — T73 mengalihkan kedua file lingkungan, dan T74 memeriksa slot runner serta mutasi. Pemeriksaan riwayat tetap mengharuskan dua migrasi D9.
- P1-R27-F6: partly fixed — T84 dan T89 mengizinkan pemakaian ulang setelah commit metadata. Ringkasan pada baris 87 masih mensyaratkan tidak ada commit lanjutan.
- P1-R27-F7: fixed — Daftar cleanup mencakup branch kontrak.
- P3-R27-F1: fixed — Disposisi DA3 di cabang D9 mengeluarkan perubahan `lockPurchaseOrder`. T32 menjadi pemilik tunggal.
- P3-R27-F2: partly fixed — T73 memeriksa urutan nama sebelum deploy. Urutan itu masih mengharuskan dua folder D9.
- P4-R27-F1: fixed — `Depends` T6 valid. T18 bergantung pada T5 dan T93.
- P4-R27-F2: fixed — Ownership memakai worktree dan roster SC1. Daftar cleanup mencakup branch kontrak.
- P4-R27-F3: fixed — T49 dan Ownership be-legacy mencantumkan SQL A/B sebagai input baca-saja.
- PU1: fixed — T78 membuktikan replay pada check 4 untuk unit bersama. T12 membuktikan rollback dan pembacaan ulang setelah `P2002` untuk unit terpisah.
- PU2: fixed — `flow.md:188–193` menetapkan bahwa planning group yang tetap menghasilkan himpunan unit kosong. T25 menguji cabang itu dengan unit lock ditahan, sesuai jadwal T30 dan T74.
- PU3: fixed — T77 membuktikan kedua kotak tanda tangan A kosong setelah A selesai, sementara entri approver WO B tetap tampil.
- PS: partly fixed — 94 baris, 86 tugas aktif, dan 134 edge lolos validasi graf. Dokumen pendukung masih berbeda pada kontrak blocker, staging, dan Ownership.

Findings:
- id: P1-R28-F1
  severity: medium
  rule: D11, SC2, SD5
  path: docs/plans/2026-12-24-recommendation-approval.md:196
  evidence: T73 mensyaratkan dua folder migrasi D9 sebelum A dan B. `../d9-review/docs/plans/2026-12-24-po-cancel-allocation-unit.md:76` menetapkan satu folder, `20261224120000_po_allocation_cancel_unit`, yang juga memuat repair. T73 akan berhenti sebelum deploy dengan susunan itu. T74 juga mengharuskan dua entri D9 di `_prisma_migrations`.
  fix: Pakai nama final dari SHA D9 yang diverifikasi. Periksa urutan D9 → A → B pada folder dan riwayat database. Selaraskan N2 dan runbook T82 dengan letak repair.

- id: P1-R28-F2
  severity: medium
  rule: Flow §6.4, SC1, SC2
  path: docs/plans/2026-12-24-recommendation-approval.md:128
  evidence: T5 dapat menggabungkan staging yang sudah memuat D9, seperti diantisipasi T73. T5 hanya bergantung pada T4. Jika T5 berjalan sebelum T93, T93 menuntut status migrasi bersih pada slot yang T6 siapkan dengan A/B saja. Jika T5 berjalan saat be-basis aktif, merge mengubah checkout yang sedang dipakai worker. Peralihan slot baru tercatat di T73.
  fix: Tetapkan kapan T5 boleh mengubah checkout relatif terhadap T93 dan be-basis. Jika T5 membawa migrasi tambahan, siapkan slot bersih dan Prisma Client untuk SHA itu sebelum pemeriksaan berikutnya.

- id: P1-R28-F3
  severity: medium
  rule: Flow §5, SD1
  path: docs/plans/2026-12-24-recommendation-approval.md:141
  evidence: T18 menunggu persetujuan T5, tetapi worktree fe-basis dibuat dari SHA T93 sebelum T5. Salinan plan pada SHA itu masih memuat `Plan approved: PENDING` dan `Execution mode: PENDING`. `feature-execute/SKILL.md:11–17` memeriksa keduanya saat masuk.
  fix: Berikan worker T18 path baca-saja ke plan yang telah disetujui dan catat SHA persetujuannya di dispatch. Pertahankan SHA T93 sebagai dasar kode fe-basis.

- id: P1-R28-F4
  severity: medium
  rule: D13
  path: docs/modules/forecast/recommendation-approval/data.md:158
  evidence: SQL kontrak `595efadb04`, `20261230000100_recommendation_approval/migration.sql:55–58`, menerima `end_reason = NULL` dengan `end_note = 'abc'`. Cabang pertama menghasilkan `UNKNOWN`, cabang kedua `FALSE`, dan PostgreSQL menerima hasil `UNKNOWN` pada CHECK. Data rule mensyaratkan `end_note = NULL` pada baris itu.
  fix: Buat predikat CHECK menghasilkan `FALSE` untuk pasangan tersebut, misalnya dengan `IS NOT DISTINCT FROM` pada cabang `REJECTED`. Tambahkan fixture regresi yang mengharapkan SQLSTATE `23514`.

- id: P1-R28-F5
  severity: medium
  rule: BR24, L217, PF8
  path: docs/plans/2026-12-24-recommendation-approval.md:129
  evidence: Kontrak pada `api.md:156` dan schema T6 memakai `owners[]` dan `pos[]`. T27 masih memeriksa `owner` tunggal dan tidak menyebut `pos[]`. T53 juga menugaskan strip dengan `owner` tunggal. Bukti yang tertulis tidak akan menangkap hilangnya owner kedua untuk `LEGACY` atau hilangnya detail PO dari strip.
  fix: Sinkronkan Verification kontrak dan konsumennya. Buktikan respons dengan dua owner dan detail PO, lalu buktikan kedua owner dan nilai PO tampil di UI.

- id: P1-R28-F6
  severity: low
  rule: SD4, O7
  path: docs/plans/2026-12-24-recommendation-approval.md:540
  evidence: Execution Context masih memerintahkan `git fetch origin staging` dan selalu meminta merge commit. T73 menetapkan refspec eksplisit, pemeriksaan ancestry D9, dan jalur no-op.
  fix: Rujuk prosedur T73 dari Execution Context dan N16 agar hanya ada satu instruksi staging yang dapat dijalankan.

- id: P1-R28-F7
  severity: low
  rule: N14, PS
  path: docs/plans/2026-12-24-recommendation-approval.md:498
  evidence: T74 menambahkan `apps/api/.env.test` dan `apps/api/scripts/test-parallel.ts` sebagai input pemeriksaan target runner. Keduanya belum tercantum sebagai input baca-saja pada Ownership integrasi.
  fix: Tambahkan kedua path sebagai input baca-saja T74. Pertahankan penulisan `.env.test` pada ARC di T73.

- id: P1-R28-F8
  severity: low
  rule: O7, branch-finish §2
  path: docs/plans/2026-12-24-recommendation-approval.md:87
  evidence: Ringkasan membatasi pemakaian ulang baseline pada kondisi tanpa commit lanjutan. T84 dan T89 sudah mengizinkannya jika commit lanjutan hanya berisi metadata.
  fix: Rujuk aturan pemakaian ulang di T84 dan T89 dari ringkasan.

Coverage: Seluruh plan dan delta `140641700c`, seluruh slice serta disposisi r27, dan dokumen modul yang dirujuk P1. Pemeriksaan mendalam mencakup T1–T23, T68–T90, serta T93–T94. Saya memeriksa kontrak, migrasi, guard legacy, graf, ownership fungsi, urutan merge, bukti integrasi dan mutasi, rehearsal, records, QA, checkpoint keamanan, CODE review, ledger, dan slot tes. Plan yang ditinjau memiliki lima trek aktif setelah fork karena D9 dipindahkan ke cabang terpisah.

Limitations: Review statis baca-saja. Saya tidak menjalankan Git, `team:whoami`, tes, gate, migrasi, mutasi, atau rehearsal. SHA review mengikuti input. Temuan D9 memakai plan cabang D9 yang tersedia. SHA merge final D9 dan dump produksi belum diverifikasi.
## Slice P2

Verdict: REVISE
Summary: **[Certain]** Graf eksekusi paralel lulus. T27 belum menguji kontrak blocker terbaru, dan T32 masih perlu memperbaiki skenario uji konkurensi serta menjaga respons reversal yang berlaku.

Round 27 findings now in this slice:
- P2-R27-F1: partly fixed — T32 mewajibkan supplier sebelum PO dan menambahkan probe `NOWAIT`, tetapi opsi penolakan dini dan skenario revise masih menyisakan celah.
- P2-R27-F2: fixed — T32 mencantumkan `backend-database` di `REQUIRED SKILL`.
- P3-R27-F1: fixed — Disposisi DA3 pada review PLAN D9 r1 baris 276–277 mengeluarkan perubahan `lockPurchaseOrder` dari D9. T32 menjadi pemilik tunggal.
- PU1: fixed — T78 membuktikan replay pada check 4 untuk unit yang sama. T12 tetap membuktikan rollback dan pembacaan ulang setelah `P2002` untuk unit terpisah.
- PU2: fixed — `flow.md:188–193` menetapkan bahwa perubahan supplier dalam planning group yang sama tidak mengambil unit lock. T25 mengujinya, dan jadwal T30 serta T74 mengandalkan perilaku itu.
- PU3: fixed — T77 memeriksa kedua kotak tanda tangan unit A kosong setelah ditutup dan entri approver WO unit B tetap tampil.
- PS: partly fixed — Seluruh 134 dependensi valid, tanpa siklus atau edge antartrek paralel. Verifikasi kontrak dan daftar input baca-saja masih perlu diselaraskan.

Findings:
- id: P2-R28-F1
  severity: medium
  rule: BR24, H07
  path: docs/plans/2026-12-24-recommendation-approval.md:150
  evidence: T27 masih menguji `owner` tunggal dan `rows[]`. `api.md:156,168–180` sekarang mewajibkan `owners[]` dan menetapkan `pos[]` untuk blocker PO. Tes dapat lulus meski `LEGACY_FINISHED` kehilangan satu pemilik atau `PO_OPEN_QTY` kehilangan rincian PO.
  fix: Uji payload `GET unit` dan `GET units` terhadap kontrak terbaru. Tegaskan kedua pemilik untuk blocker legacy, kode sebab per item, dan isi `pos[]` untuk blocker PO.

- id: P2-R28-F2
  severity: medium
  rule: D14, S05, S11
  path: docs/plans/2026-12-24-recommendation-approval.md:155
  evidence: Opsi memindahkan penolakan legacy hanya menguji 409 pada satu fixture. `receipt.service.ts:250–264` saat ini memeriksa izin kategori, exact replay, dan versi sebelum penolakan. `receipt.route.ts:67–78` menerima salah satu izin reversal, sehingga pengecekan kategori tetap diperlukan. Receipt RM nonlegacy juga mencapai lock gabungan di `receipt.service.ts:239–245` sebelum ditolak di baris 310.
  fix: Gunakan urutan supplier lalu PO untuk seluruh reversal. Jika opsi penolakan dini dipakai, uji bahwa izin kategori, replay, dan versi tetap diperiksa dalam urutan yang berlaku. Buktikan juga urutan lock pada jalur yang masih mengambil kedua lock.

- id: P2-R28-F3
  severity: medium
  rule: BR15, D14, T07
  path: docs/plans/2026-12-24-recommendation-approval.md:155
  evidence: Fixture reversal menyisakan kuantitas terbuka pada baris PO, lalu mengharapkan revise atas unit yang teralokasi pada PO itu berhasil. Fixture tidak menetapkan baris alokasi yang sudah tertutup. Jika alokasi menunjuk ke baris terbuka, `flow.md:395–403` mengharuskan 409. Jadwal juga menempatkan commit revise sebelum pelepasan lock penahan. T75 menetapkan pelepasan lock sebelum menunggu kedua hasil.
  fix: Gunakan dua baris pada PO yang sama. Tautkan alokasi unit ke baris tertutup dan gunakan baris lain untuk reversal. Selesaikan transaksi probe, lepaskan lock penahan, lalu periksa hasil revise dan reversal. Pertahankan mutasi PO-dahulu sebagai bukti RED.

- id: P2-R28-F4
  severity: low
  rule: BR22
  path: docs/plans/2026-12-24-recommendation-approval.md:151
  evidence: T28 hanya menguji kasus `PO_ALLOCATED` dengan WO change dan unit event untuk PO yang sama. `api.md:201–202` mengecualikan WO change `PO_ALLOCATED` sebagai sumber riwayat. Deduplikasi saja masih bisa menampilkan WO change lama yang tidak memiliki unit event.
  fix: Tambahkan fixture dengan WO change `PO_ALLOCATED` tanpa unit event. Pastikan riwayat tidak menampilkannya.

- id: P2-R28-F5
  severity: low
  rule: N14, PS
  path: docs/plans/2026-12-24-recommendation-approval.md:147
  evidence: Verification T24 menunjuk `rm-write-eligibility.shared.ts` sebagai sumber pemeriksaan Trash. Berkas itu tidak tercantum di `Files` T24 atau Ownership `be-core` pada baris 493.
  fix: Cantumkan `apps/api/src/modules/application/forecast/rm/internal/rm-write-eligibility.shared.ts` sebagai input baca-saja di kedua tempat.

Coverage: Seluruh plan dan delta `140641700c`, seluruh slice dan disposisi r27, serta T24–T34 terhadap dokumen modul dan sumber terkait. Saya memeriksa cakupan AC, AB, dan BR P2, bukti lintas trek, ownership fungsi, urutan merge, satu tugas backend besar per peluncuran, checkpoint keamanan, CODE review, ledger, hand-off, slot tes, migrasi dua fase, rehearsal, dan QA.

Limitations: Review statis baca-saja. SHA mengikuti input review. Saya tidak menjalankan Git, tes, gate, mutasi, atau rehearsal. Urutan lock aktual PostgreSQL, hasil implementasi D9, dan rehearsal pada dump produksi belum diverifikasi.
## Slice P3

Verdict: REVISE
Summary: **[Certain]** T73 dan T74 mengharuskan dua migrasi D9, sedangkan rencana D9 menetapkan satu migrasi. Handoff integrasi juga perlu menetapkan indeks Redis terpisah dan pemilik final fungsi PO yang diubah kedua cabang.

Round 27 findings now in this slice:
- P3-R27-F1: fixed — DA3 mengeluarkan perubahan `lockPurchaseOrder` dari D9. T32 menjadi pemilik tunggal, dan T75 menguji urutan supplier lalu PO pada cabang gabungan.
- P3-R27-F2: partly fixed — T73 memeriksa urutan folder sebelum deploy, tetapi mengharuskan dua folder. D9 T5 menetapkan satu folder.
- P1-R27-F4: partly fixed — T73 memakai refspec eksplisit, memeriksa leluhur SHA D9, dan mencatat no-op. Execution Context masih memberi prosedur lama.
- P1-R27-F5: partly fixed — T73 mengalihkan kedua database, dan T74 memeriksa target runner serta slot salinan mutasi. Instruksi Redis masih menetapkan satu indeks untuk kedua berkas lingkungan.
- PU1: fixed — T78 membuktikan replay pada check 4 untuk permintaan identik dengan unit yang sama. T12 mempertahankan bukti rollback dan pembacaan ulang setelah `P2002` untuk unit tanpa irisan.
- PU2: fixed — `flow.md:188–193` menetapkan himpunan unit kosong saat planning group tetap. T25 membuktikan jalur ini dengan unit lock yang ditahan, sesuai jadwal T30 dan T74.
- PU3: fixed — T77 memeriksa kedua kotak tanda tangan grup utama A kosong setelah A selesai, sementara entri approver WO unit B tetap tampil.
- PS: partly fixed — 94 baris, 86 tugas aktif, dan 134 dependensi lolos pemeriksaan graf. Pemilikan fungsi saat penggabungan D9 masih terbuka.

Findings:
- id: P3-R28-F1
  severity: medium
  rule: D11, SC2
  path: docs/plans/2026-12-24-recommendation-approval.md:196
  evidence: T73 berhenti jika daftar folder tidak memuat dua migrasi D9. `../d9-review/docs/plans/2026-12-24-po-cancel-allocation-unit.md:76,110–119` menetapkan satu migrasi atomik bernama `20261224120000_po_allocation_cancel_unit`. T74 mengulangi syarat dua migrasi, dan T82 membawanya ke runbook rilis.
  fix: Verifikasi nama dan urutan `20261224120000_po_allocation_cancel_unit` → A → B sebelum deploy dan di `_prisma_migrations`. Selaraskan N2, T82, dan runbook modul dengan migrasi tunggal D9.

- id: P3-R28-F2
  severity: medium
  rule: SD5, Flow §6.4, L123
  path: docs/plans/2026-12-24-recommendation-approval.md:196
  evidence: T73 menulis “its new `REDIS_DB`” ke `.env` dan `.env.test`, dan tabel lingkungan pada baris 556 menyediakan satu indeks. Jika kedua berkas memakai angka yang sama, `apps/api/src/test/test-environment.ts:42–45` menolak scoped runner sebelum T74 dapat menguji race.
  fix: Tetapkan indeks dev dan test yang berbeda. Verifikasi keduanya saat handoff T73 dan pastikan runner serta salinan mutasi memakai indeks test.

- id: P3-R28-F3
  severity: medium
  rule: N16, O7
  path: docs/plans/2026-12-24-recommendation-approval.md:509
  evidence: T39 dan T40 mengubah `resolveDetail`, `mapPurchaseOrderDetail`, dan `amendPurchaseOrder`. D9 T8 juga mengubah ketiganya untuk kapasitas cancel dan input amend (`../d9-review/docs/plans/2026-12-24-po-cancel-allocation-unit.md:79`). T73 hanya menetapkan berhenti saat konflik. Daftar pemilik belum menetapkan siapa yang menyatukan perubahan, dan build tidak membuktikan kedua set field opsional tetap keluar dari mapper.
  fix: Tetapkan blok milik masing-masing cabang dan satu pemilik hasil akhir pada SHA integrasi. Tambahkan verifikasi PO detail yang memeriksa field Recommendation dan D9 dalam respons yang sama, serta jalankan regresi amend pada SHA itu.

- id: P3-R28-F4
  severity: low
  rule: SD4, SC3
  path: docs/plans/2026-12-24-recommendation-approval.md:540
  evidence: Execution Context masih memerintahkan `git fetch origin staging` dan mencatat SHA merge. T73 sudah memakai refspec eksplisit dan menyediakan jalur no-op jika T5 telah membawa D9. Rencana D9 pada baris 26–27 juga masih menyebut rebase.
  fix: Jadikan T73 acuan tunggal prosedur penggabungan. Selaraskan kedua rencana dengan refspec eksplisit dan pencatatan no-op.

Coverage: Seluruh rencana, delta, semua slice dan disposisi r27, serta T35–T42 dan pemindahan T43–T46 serta T92 ke cabang D9. Pemeriksaan mencakup matriks AC, AB, dan BR terkait, bukti render dan integrasi, idempotensi, lock order, batching, kepemilikan, checkpoint keamanan, CODE review, ledger, handoff, slot uji, migrasi dua fase, rehearsal, dan QA.

Limitations: Review statis baca-saja. SHA mengikuti input review. Git, tes, gate, dan rehearsal tidak dijalankan. Implementasi final D9, persetujuan nilai golden fixture, dan hasil rehearsal belum dapat diverifikasi.
## Slice P4

Verdict: REVISE
Summary: **[Certain]** Graf 86 tugas aktif bebas siklus dan tidak memiliki dependensi antartrek paralel. Namun, plan belum menyelaraskan kontrak `blockers[]`, tipe pencarian Prodev, dan bukti migrasi dengan perubahan pada ronde ini. Instruksi penyerahan ke integrasi juga masih memuat dua prosedur merge staging.

Round 27 findings now in this slice:
- P4-R27-F1: fixed — T6 memakai `–`, dan T18 menunggu T5 serta commit hasil merge T93.
- P4-R27-F2: fixed — Ownership dan daftar cleanup mencantumkan worktree serta branch contract. Ownership juga mencatat Opus untuk eksekusi dini.
- P4-R27-F3: fixed — T49 dan Ownership `be-legacy` mencantumkan kedua SQL sebagai input baca-saja. Mutasi memakai salinan scratch.
- P1-R27-F1: fixed — T9 berakhir pada penyerahan teknis. T93 menggabungkan contract, dan T94 mempromosikan status PRD setelah T5.
- P1-R27-F2: partly fixed — Plan gate override mencakup T93, tetapi daftar eksekusi dini pada Executor availability melewatkannya.
- P1-R27-F3: fixed — T93 dan T23 membangun deklarasi API pada branch fitur. T72 dan T73 membangun API sebelum typecheck web.
- P1-R27-F4: partly fixed — T73 memakai refspec eksplisit, pemeriksaan ancestor D9, dan jalur no-op. Execution Context masih menyuruh menjalankan fetch dan merge lama.
- P1-R27-F5: fixed — T73 mengalihkan konfigurasi ke pasangan database integrasi. T74 memeriksa target runner, urutan migrasi, dan slot mutasi.
- P1-R27-F7: fixed — Daftar cleanup mencantumkan `<branch>-contract`.
- P3-R27-F2: fixed — T73 memeriksa urutan nama kedua migrasi D9, A, dan B sebelum deploy.
- PU1: fixed — T78 membuktikan replay di check 4 untuk request dengan unit yang sama. T12 tetap membuktikan rollback dan pembacaan ulang setelah `P2002`.
- PU2: fixed — `flow.md:188–193` menetapkan himpunan unit kosong saat planning group tetap. T25 membuktikannya dengan unit lock yang ditahan, sesuai prasyarat T30 dan T74.
- PU3: fixed — T48 dan T77 memeriksa kedua kotak tanda tangan grup utama A serta entri approver WO unit B yang tetap terbuka.
- PS: partly fixed — Seluruh 134 edge valid. Pemeriksaan konsistensi masih menyisakan ketidaksesuaian kontrak, cakupan file, dan instruksi penyerahan.

Findings:
- id: P4-R28-F1
  severity: medium
  rule: BR24, L217, L268
  path: docs/plans/2026-12-24-recommendation-approval.md:176
  evidence: `api.md:156` kini mewajibkan `owners[]` dan menetapkan bentuk `pos[]` untuk blocker PO. T27 pada baris 150 masih menginstruksikan dan menguji `owner` tunggal. T53 dan T59 belum menamai kasus render dengan dua owner atau detail PO, sehingga tes UI dapat lulus memakai fixture yang berbeda dari kontrak.
  fix: Selaraskan Verification T27 dengan kontrak terkunci. Tambahkan kasus render T53 untuk kedua owner pada blocker legacy dan nilai PO dari `pos[]`, serta gunakan DTO yang sama pada fixture API dan UI.
- id: P4-R28-F2
  severity: medium
  rule: FD04, N14, PH3, PL3
  path: docs/plans/2026-12-24-recommendation-approval.md:141
  evidence: T18 hanya memiliki deklarasi `DetailSearchSchema` dan fungsi parser. T52 serta tabel Shared files juga menunjuk ke parser untuk perubahan Priority. `ProdevDetailSearch` pada `apps/web/src/features/prodev/detail-search.schema.ts:13` belum mendeklarasikan `priority`. Return type route di `prodev/$id.tsx:11` dan state di `use.projection.ts:181–184` memakai tipe itu, sehingga T52 tidak dapat membaca atau menulis `priority` melalui URL bertipe tanpa mengubah deklarasinya.
  fix: Berikan deklarasi `ProdevDetailSearch` kepada T18. Tambahkan `priority` opsional dari tipe kontrak dan periksa akses bertipe pada hasil parser sebelum T52 memakai field tersebut.
- id: P4-R28-F3
  severity: medium
  rule: D13, L131, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:172
  evidence: `data.md:158–162` menambahkan pemeriksaan whitespace pada `end_note`. T49 menguji dan menghapus CHECK utuh, sehingga kasus spasi biasa atau panjang yang salah tetap bisa memberi RED walau predikat baru sudah hilang. Alasan yang hanya berisi tab atau newline membedakan kedua versi CHECK.
  fix: Tambahkan fixture alasan yang hanya berisi tab atau newline pada migrasi B asli. Mutasikan hanya predikat `[^[:space:]]` pada salinan SQL dan verifikasi bahwa kasus tersebut gagal.
- id: P4-R28-F4
  severity: medium
  rule: SD4, O7
  path: docs/plans/2026-12-24-recommendation-approval.md:540
  evidence: Execution Context masih menetapkan `git fetch origin staging` dan merge tanpa syarat setelah fe-purchase. T73 pada baris 196 menetapkan refspec eksplisit, pemeriksaan ancestor D9, serta pencatatan no-op bila D9 sudah masuk lewat T5. Mengikuti Execution Context masih dapat memakai `origin/staging` yang usang pada checkout yang hanya melacak `main`.
  fix: Jadikan Verification T73 satu-satunya prosedur merge staging. Rujuk T73 dari Execution Context dan N16, termasuk kondisi no-op serta SHA yang harus dicatat.
- id: P4-R28-F5
  severity: low
  rule: SC1, SD2
  path: docs/plans/2026-12-24-recommendation-approval.md:531
  evidence: Executor availability melewatkan T93 dan menyatakan semua tugas lain menunggu start bundle serta Sonnet. Baris 522 dan 541 memasukkan T93 ke override. T10 yang diizinkan mulai dini bergantung pada T93.
  fix: Rujuk daftar resmi pada Plan gate override dari Executor availability agar kedua bagian memberi jadwal yang sama.

Coverage: Seluruh plan dan delta, empat slice r27 beserta disposisinya, serta T47–T67 dan T91 secara mendalam. Pemeriksaan mencakup keluaran fe-basis, cakupan AC/AB/BR, render UI, closure dan replay legacy, migrasi A/B dan backfill, kepemilikan fungsi, merge, grup peluncuran, checkpoint keamanan, CODE review, ledger, slot tes, rehearsal, dan QA. Checkout memuat lima track aktif setelah fork sesuai SB1. T64 dan pekerjaan be-cancel tercatat pindah ke cabang D9.

Limitations: Review statis baca-saja. SHA mengikuti input review. Git, tes, gate, migrasi, dan rehearsal tidak dijalankan. SQL final A/B tidak tersedia di checkout review. Saya memakai laporan contract lock dan plan untuk memeriksa perubahan tersebut.
## Dispositions (orchestrator, 2026-12-24)

User decision (2026-12-24, after r28): "Delta-only + medium ke CODE". From r29 the PLAN review checks only the fixes and the
regressions in changed text. A medium finding on test or process detail goes to the ledger and the CODE review checks it during
execution. APPROVED = no high and no medium on business logic, data, contract, or security.

Rule for this round: every finding is ACCEPTED. Business, data, contract, or security findings are fixed now (SE1–SE5).
Test or process detail findings are DEFERRED to execution: the owner task applies them, and the CODE review of that track checks
them: P1-R28-F2 (T5 timing vs T93 and be-basis), P1-R28-F3 (T18 reads the approved plan), P2-R28-F3 (reversal fixture),
P3-R28-F2 (distinct dev and test REDIS_DB at T73; the orchestrator sets the environment), P4-R28-F3 (whitespace-only CHECK
mutation), P4-R28-F4 and P1-R28-F6 (one staging merge procedure = T73), and every low finding.
Directions labels: SE1–SE5

Directions:
- SE1 Contract CHECK bug (P1-R28-F4): owned by the contract executor (ARC), not this docs launch. Migration B
  `20261230000100_recommendation_approval` lines 55-58 accept `end_reason = NULL` with `end_note = 'abc'` (UNKNOWN passes a
  CHECK). The orchestrator dispatches the fix after T10 (edit B in place, the track databases are reset; B is not on staging).
  This docs launch only adds a ledger row and the regression case (SQLSTATE 23514) to T49's Verification.
- SE2 Blocker owners[] and pos[] in the consumers (P1-R28-F5, P2-R28-F1, P4-R28-F1): T27, T53, and T59 test the locked contract:
  two owners on LEGACY and LEGACY_FINISHED, `pos[]` detail on PO blockers, the item cause codes; the API and UI fixtures use the
  same DTO.
- SE3 D9 alignment (P1-R28-F1, P3-R28-F1, P3-R28-F3): D9 now has ONE migration `20261224120000_po_allocation_cancel_unit` (D9
  plan r1/r2). T73, T74, N2, T82, and the runbook check the order D9 → A → B in the folders and in `_prisma_migrations`. T39,
  T40 and D9 T8 both change `resolveDetail`, `mapPurchaseOrderDetail`, and `amendPurchaseOrder`: name the blocks each branch owns,
  T73 resolves the merge, and one integration test checks the Recommendation and D9 fields of one PO detail response plus the
  amend regression on the integration SHA.
- SE4 Receipt reversal order (P2-R28-F2): use supplier before PO for the whole reversal path; if the early legacy refusal is
  kept, test that the category permission, the exact replay, and the version checks stay in their current order.
- SE5 Prodev search type (P4-R28-F2): T18 also owns the `ProdevDetailSearch` declaration (`detail-search.schema.ts:13`) with an
  optional `priority` from the contract type, and checks typed access before T52 uses it.
- PS Rerun the sweep.
