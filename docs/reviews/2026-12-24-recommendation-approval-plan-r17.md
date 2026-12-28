# PLAN review r17 — Recommendation approval

- Reviewed commit: 7d6d94dcda (delta c146285565..7d6d94dcda)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
  (P1 contract, basis, fork, merges, integration, QA; P2 be-core; P3 be-approve and be-cancel; P4 be-legacy and FE)
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-opus-5-5), Orca worker ctx_abf03df84cad (dispatch ctx_b930ebe983d1)
- Verdict: REVISE (P1, P2, P3, P4); 0 high, 14 medium, 6 low
- Round: 17; the user lifted the cap at r5 and chose to continue at r13 ("Keep going until APPROVED")
- Review checkout: detached scratch checkout at 7d6d94dcda; `git status --short` empty before and after

## Slice P1

Verdict: REVISE
Summary: **[Certain]** Graf 92 tugas memiliki 143 dependensi, bebas siklus, dan tanpa dependensi langsung antartrek paralel. Empat temuan medium masih terbuka pada bukti integrasi T74, T76, dan T78.

Round 16 findings now in this slice:

- P1-R16-F1: partly fixed — N18 menambahkan tabel mutasi per aturan, termasuk urutan versi AC62. Beberapa hasil RED masih perlu dikoreksi.
- P1-R16-F2: fixed — T76 membuktikan draf memblokir revisi sebelum penghapusan. M76-2 mempertahankan draf dan alokasinya agar pemeriksaan itu gagal setelah respons sukses.
- P1-R16-F3: fixed — T78 mengirim ulang KS1 sebelum S2 untuk menguji lifecycle ID, dan setelah S2 untuk menguji stage.
- P1-R16-F4: fixed — N18 membatasi salinan scratch pada cara (a) dan mengizinkan edit lalu pemulihan kode sendiri pada cara (b).
- P2-R16-F1: fixed — Kontrol AC22 di T76 memakai draf yang sama sebelum dan sesudah penghapusan.
- P2-R16-F2: fixed — M78-1 menetapkan `SIGN_OFF_STALE` sebagai RED untuk KS1 sebelum S2.
- P2-R16-F3: fixed — M75-1 sampai M75-5 menetapkan mutasi untuk kedua kasus cancel, delete, replace, dan urutan pemeriksaan AB3.
- P3-R16-F1: fixed — T36 dan T37 menempatkan pemeriksaan 3–7 di service dalam transaksi yang memegang unit lock.
- P3-R16-F2: partly fixed — M74-4 menguji klausa pertama AC54b secara terpisah.  Mutasi race reject dan perubahan `source` masih bermasalah.
- P3-R16-F3: fixed — M76-2 mempertahankan alokasi yang diperlukan agar pembacaan revise menghasilkan blocker.
- P3-R16-F4: fixed — M78-4 menargetkan K2 dengan MAKER id lama. M79-4 menargetkan urutan versi dan status pada resend setelah cancel.
- P3-R16-F5: fixed — M77-1, Files T77, dan Ownership integrasi mencantumkan `po.service.ts` serta `replaceDraft`.
- P4-R16-F1: fixed — M76-2 memberi jalur yang dapat menghasilkan 409 pada revisi setelah respons delete sukses.
- P4-R16-F2: partly fixed — M77-8 menetapkan mutasi retensi audit dan Files T77 mencantumkan jalur delete. Beberapa target T77 masih berupa direktori.
- P4-R16-F3: fixed — Cara (b) mencakup T48 dan mewajibkan diff pemulihan serta hasil GREEN.
- PS: partly fixed — Graf memenuhi empat pengecualian penomoran yang disetujui. Pemeriksaan sasaran mutasi dan hasil RED masih menyisakan temuan.

Findings:

- id: P1-R17-F1
  severity: medium
  rule: D14, AC40f, PS1
  path: docs/plans/2026-12-24-recommendation-approval.md:346
  evidence: M74-3 hanya menukar urutan unit lock dan supplier row. Approve sudah memegang domain lock shared saat menunggu unit lock. `supplier.service.ts:154` mengambil domain lock exclusive sebelum menyentuh supplier row. Supplier update tetap tertahan di domain lock, sehingga deadlock `40P01` yang dijanjikan tidak dapat terjadi.
  fix: Pertahankan race approve dan supplier update untuk membuktikan serialisasi domain. Untuk mutasi urutan unit dan supplier, tahan unit lock saat supplier update berjalan. Gunakan `FOR UPDATE NOWAIT` untuk membuktikan bahwa supplier row masih bebas pada GREEN dan sudah terkunci pada RED.

- id: P1-R17-F2
  severity: medium
  rule: BR13, D14, PS1
  path: docs/plans/2026-12-24-recommendation-approval.md:344
  evidence: M74-1 hanya membaca stage sebelum unit lock, tetapi menjanjikan penulisan row APPROVER. Reject mengakhiri MAKER menurut `flow.md:75`. Setelah reject commit, pemeriksaan terhadap MAKER aktif masih dapat mengembalikan `SIGN_OFF_STALE` sebelum penulisan.
  fix: Tetapkan RED pada kode respons yang berubah dari `RECOMMENDATION_WRONG_STAGE` menjadi `SIGN_OFF_STALE`. Pertahankan pemeriksaan bahwa tidak ada row APPROVER baru.

- id: P1-R17-F3
  severity: medium
  rule: AC36, BR18, PS1
  path: docs/plans/2026-12-24-recommendation-approval.md:357
  evidence: T76 menetapkan urutan correction → delete → revise, tetapi tidak menempatkan percobaan self-approve saat PO masih `PENDING_APPROVAL`. `approval.service.ts:281` memeriksa status sebelum memeriksa submitter pada baris 287. `deleted-draft.service.ts:158` kemudian menghapus PO. Menghapus guard submitter pada kondisi itu tidak menghasilkan approve sukses.
  fix: Lakukan self-approve sebelum correction. Gunakan akun submitter yang memegang permission approve dan versi PO yang berlaku. Harapkan 403 dengan kode asli dan approve sukses pada mutasi baris 287.

- id: P1-R17-F4
  severity: medium
  rule: AC16e, S11, PS1
  path: docs/plans/2026-12-24-recommendation-approval.md:374
  evidence: M78-8 menjalankan ulang approve dengan key K dan mengharapkan Draft PO unit B tersimpan. `data.md:196–199` menetapkan unique index pada scope dan key. Penyimpanan ulang K memicu P2002, membatalkan transaksi, dan membaca hasil pertama. Assertion T78 dapat tetap lulus.
  fix: Untuk mutasi scratch, ganti K dengan key baru sebelum jalur ulang memeriksa atau menyimpan key. Buktikan bahwa unit B memperoleh Draft PO pada RED dan tetap dilewati pada GREEN.

- id: P1-R17-F5
  severity: low
  rule: AC43, PS1
  path: docs/plans/2026-12-24-recommendation-approval.md:375
  evidence: M78-9 mengharapkan halaman kedua kehilangan unit READY. Seluruh 201 unit pada pembacaan awal T78 berstatus READY, sehingga menukar urutan filter dan limit tidak mengubah halaman itu. Perbedaannya muncul saat pembacaan ulang setelah 200 unit disetujui.
  fix: Tetapkan RED pada pembacaan ulang dari awal setelah approve. Pastikan 200 unit yang kini DONE berada sebelum satu unit READY dalam urutan cursor.

- id: P1-R17-F6
  severity: low
  rule: N14, PS1
  path: docs/plans/2026-12-24-recommendation-approval.md:360
  evidence: M77-2 dan M77-3 mencantumkan direktori `forecast/recommendation/` dan nama endpoint. PS1 meminta file dan fungsi yang akan dimutasi. Files T77 dan Ownership integrasi juga hanya mencantumkan direktori tersebut.
  fix: Tetapkan file dan fungsi pembaca untuk kedua mutasi. Cantumkan kedua file sebagai sumber baca di Files T77 dan Ownership integrasi.

Coverage: PLAN `7d6d94dcda`, delta yang diberikan, disposisi putaran 16 dari keempat slice, dan bagian dokumen modul yang dirujuk. Pemeriksaan mendalam mencakup T1–T23, T68–T90, matriks AC/AB/BR, dua fase migrasi, kontrak, basis, fork, kepemilikan fungsi, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, CODE review, hand-off, ledger, rehearsal, records, dan QA.

Limitations: Pemeriksaan statis dalam sandbox baca-saja. SHA mengikuti input review. Tes, gate, mutasi, dan rehearsal tidak dijalankan. Ketersediaan dump produksi belum diverifikasi. Tidak ada perintah Git atau perubahan file.
## Slice P2

Verdict: REVISE  
Summary: **[Certain]** Graf 92 tugas bebas siklus dan tidak memiliki dependensi langsung antartrek paralel. Perbaikan AC22, replay AB12, dan race revise sudah tercakup. Beberapa mutasi baru masih menjanjikan hasil RED yang tidak dapat dicapai oleh skenario tertulis.

Round 16 findings now in this slice:
- P2-R16-F1: fixed — T76 membuktikan draft terbuka memblokir revise. M76-2 mempertahankan draft dan alokasinya sehingga blocker tetap ada.
- P2-R16-F2: fixed — T78 mengulang KS1 sebelum dan sesudah S2. M78-1 menguji urutan pemeriksaan lifecycle dan M78-2 menguji urutan pemeriksaan stage.
- P2-R16-F3: fixed — M75-1 hingga M75-5 menetapkan target dan assertion untuk kedua race cancel, delete, replace, dan approve setelah revise.
- P2-R16-F4: fixed — T24 mencantumkan `schema.prisma`. T30 mencantumkan `item.service.ts` dan `item-supplier.service.ts`. Ketiganya tercakup di Ownership be-core.
- P1-R16-F1: partly fixed — T74–T79 memiliki tabel mutasi, tetapi beberapa hasil RED T74 masih bertentangan dengan lock dan stage.
- P1-R16-F2: fixed — M76-2 membuat revise membaca alokasi yang masih ada setelah respons delete.
- P1-R16-F3: fixed — M78-1 membuat replay sebelum S2 gagal pada `lifecycle_id` ketika urutan lookup dibalik.
- P1-R16-F4: partly fixed — N18 memisahkan dua metode mutasi. Pengecualian T32 dan T43 masih bertentangan dengan syarat metode (b).
- P3-R16-F1: fixed — T36/T37 menempatkan pemeriksaan 3–7 dalam transaksi service di bawah unit lock.
- P3-R16-F2: partly fixed — T74 kini punya mutasi untuk setiap race yang disebut, tetapi M74-3 tidak dapat menghasilkan siklus tunggu yang dijanjikan.
- P3-R16-F3: fixed — M76-2 mempertahankan baris yang dibaca revise sehingga assertion dapat gagal.
- P3-R16-F4: partly fixed — M79-4 menguji resend setelah cancel terminal. M78-4 masih perlu menentukan MAKER yang dipakai saat penulisan.
- P3-R16-F5: fixed — Files T77 dan Ownership integrasi mencantumkan `po.service.ts`. M77-1 menunjuk `replaceDraft`.
- P4-R16-F1: fixed — T76 memakai kontrol 409 sebelum delete dan mengharapkan revise berhasil setelah delete.
- P4-R16-F2: fixed — M77-1 hingga M77-8 menetapkan target mutasi T77, termasuk retensi audit pada `deleteDraft`.
- P4-R16-F3: partly fixed — Aturan salinan scratch sudah jelas. Pengecualian untuk helper lama masih perlu diselaraskan.
- PS: partly fixed — Pemeriksaan statis menemukan 143 dependensi, empat pengecualian penomoran yang disetujui, dan nol edge antartrek paralel. Validitas beberapa assertion mutasi masih terbuka.

Findings:
- id: P2-R17-F1
  severity: medium
  rule: D14, T07, PJ3, PS1
  path: docs/plans/2026-12-24-recommendation-approval.md:346
  evidence: T74 memulai approve hingga menunggu unit lock. Approve sudah memegang `SUPPLIER_CATEGORY` shared sesuai `flow.md:218–221,236`. Supplier update menunggu lock eksklusif pada `supplier.service.ts:154`. Membalik urutan lock unit dan baris supplier di M74-3 tidak memungkinkan update melewati domain lock. Siklus `40P01` yang dijanjikan tidak tercapai.
  fix: Buktikan bahwa supplier update menunggu domain lock sebelum memegang baris supplier. Gunakan mutasi yang membuat assertion urutan itu gagal, atau catat pembuktian lewat assertion saja sesuai PS1.

- id: P2-R17-F2
  severity: medium
  rule: BR12, D14, N18, PS1
  path: docs/plans/2026-12-24-recommendation-approval.md:344
  evidence: M74-1 hanya memindahkan pembacaan stage sebelum unit lock. Setelah reject berkomit, MAKER sudah berakhir menurut `flow.md:75`. Pemeriksaan id yang masih berjalan di bawah lock dapat menghasilkan `SIGN_OFF_STALE` sesuai `flow.md:118`. Mutasi itu tidak membuktikan bahwa approve akan menyimpan baris APPROVER.
  fix: Jadikan kode respons yang salah sebagai assertion RED. Tetapkan bahwa mutasi hanya memakai stage lama dan masih membaca MAKER setelah lock. Pertahankan assertion tanpa penulisan.

- id: P2-R17-F3
  severity: medium
  rule: BR3, AC54b, N18, PS1
  path: docs/plans/2026-12-24-recommendation-approval.md:347
  evidence: M74-4 menjanjikan bahwa approve menyetujui 2010 WO. Writer asli T24 hanya dapat menambah WO pada unit yang lolos `WRITER_GATE`. Unit yang dapat diedit tidak memenuhi stage untuk approve `SIGNED` sesuai `flow.md:72–79`. Memindahkan penghitungan WO tidak mengubah pemeriksaan stage itu.
  fix: Gunakan unit DRAFT yang termasuk permintaan. Tahan lock unit lain agar writer dapat menambah 20 WO sebelum approve mengunci unit tersebut. Tetapkan RED ketika respons kehilangan 422 yang diwajibkan, dengan hasil setiap unit mengikuti stage sebenarnya.

- id: P2-R17-F4
  severity: medium
  rule: AB8, D13, S11, PS2
  path: docs/plans/2026-12-24-recommendation-approval.md:370
  evidence: S1 sudah punya APPROVER dari K1 pada skenario T78. Jika mutasi M78-4 menerima lalu meneruskan id S1 ke insert APPROVER, indeks unik tetap memblokirnya sesuai `data.md:193–194`. Instruksi mutasi belum menjamin 200 dan Draft PO baru yang disebut sebagai RED.
  fix: Tentukan bahwa mutasi melewati perbandingan id dari request dan memakai MAKER aktif S2 untuk penulisan. Pertahankan request K2 yang membawa S1. Dengan itu, assertion dapat membedakan penolakan id lama dari perlindungan indeks unik.

- id: P2-R17-F5
  severity: low
  rule: AC43, N18, PS1
  path: docs/plans/2026-12-24-recommendation-approval.md:375
  evidence: M78-9 menyebut kegagalan di halaman kedua. T78 mengawali skenario dengan 201 unit READY. Mutasi filter setelah limit belum tentu mengubah halaman kedua pada pembacaan awal. Setelah 200 unit disetujui, barulah fixture menjamin adanya unit yang harus disaring sebelum limit.
  fix: Targetkan pembacaan baru setelah approve. Gunakan cursor kosong dan limit 200. Tegaskan bahwa respons harus memuat satu unit READY yang tersisa.

- id: P2-R17-F6
  severity: low
  rule: N18, PR1, PS4
  path: docs/plans/2026-12-24-recommendation-approval.md:335
  evidence: N18:324 membatasi metode (b) pada kode baru milik tugas. N18:335 menetapkan metode itu untuk helper T32 dan T43 ketika audit menemukan bahwa kode lama sudah mengambil supplier lock lebih dulu.
  fix: Tempatkan mutasi helper lama di salinan scratch, atau izinkan metode (b) secara eksplisit untuk helper lama yang dimiliki track tersebut.

Coverage: Seluruh plan dan delta, empat slice serta disposisi r16, arahan sebelumnya, dan bagian dokumen modul yang dirujuk T24–T34. Pemeriksaan mencakup matriks AC/AB/BR be-core, bukti integrasi terkait, kepemilikan fungsi, urutan merge, peluncuran worker, bukti keamanan, CODE review, ledger, hand-off, slot tes, migrasi dua fase, rehearsal, dan QA.

Limitations: Pemeriksaan statis memakai checkout dan delta yang diberikan. SHA, ketersediaan dump produksi, dan hasil runtime belum diverifikasi secara independen. Tidak ada Git, tes, gate, mutasi, atau rehearsal yang dijalankan. Tidak ada file yang diubah.
## Slice P3

Verdict: REVISE
Summary: **[Certain]** T36 dan T37 sudah menempatkan pemeriksaan approve di dalam transaksi yang memegang unit lock. Lima skenario mutasi integrasi masih menjanjikan hasil RED yang tidak sesuai dengan lock, pemeriksaan lanjutan, atau constraint database.

Round 16 findings now in this slice:
- P3-R16-F1: fixed — T36 dan T37 menjalankan pemeriksaan 3–7 dalam transaksi service. Controller menangani pemeriksaan 0–2.
- P3-R16-F2: partly fixed — T74 memetakan keenam mutasi, tetapi M74-1, M74-3, dan M74-4 masih memerlukan koreksi hasil RED.
- P3-R16-F3: fixed — T76 membuktikan 409 sebelum delete. M76-2 mempertahankan draft dan alokasinya sehingga 409 tetap bisa muncul setelah delete semu.
- P3-R16-F4: fixed — M78-4 menguji K2 dengan id lama. M79-4 menguji pemeriksaan status sebelum versi pada resend setelah cancel terminal.
- P3-R16-F5: fixed — T77, Ownership integrasi, dan M77-1 mencantumkan `po.service.ts` dan `replaceDraft`.
- P1-R16-F1: partly fixed — N18 menambah sasaran untuk race dan AC yang disebut, tetapi beberapa hasil RED masih keliru.
- P1-R16-F2, P2-R16-F1, P4-R16-F1: fixed — T76 dan M76-2 memakai kontrol sebelum delete serta mutasi yang mempertahankan alokasi.
- P1-R16-F3, P2-R16-F2: fixed — T78 mengulang KS1 sebelum dan sesudah S2. M78-1 menargetkan pemeriksaan lifecycle dan M78-2 menargetkan stage.
- P2-R16-F3: fixed — M75-1 hingga M75-5 menetapkan sasaran dan assertion untuk kedua kasus cancel, delete, replace, dan AB3.
- P4-R16-F2: partly fixed — M77-8 menargetkan retensi audit di `deleteDraft`. M77-2, M77-3, dan M77-7 masih menyebut folder sebagai sasaran.
- P1-R16-F4, P4-R16-F3: fixed — N18 membatasi kewajiban scratch pada cara (a) dan menetapkan bukti pemulihan untuk cara (b).
- PS: partly fixed — Graf berisi 92 tugas dan 143 dependensi, tanpa siklus atau edge antartrek paralel. Daftar sasaran mutasi masih perlu dilengkapi.

Findings:
- id: P3-R17-F1
  severity: medium
  rule: D14, L009, PS1
  path: docs/plans/2026-12-24-recommendation-approval.md:346
  evidence: M74-3 memindahkan unit lock pada supplier update ke sesudah supplier row lock. Namun, approve sudah memegang `SUPPLIER_CATEGORY` shared sebelum menunggu unit. Supplier update meminta lock eksklusif yang sama terlebih dahulu. Karena itu, update belum bisa mengambil supplier row yang diperlukan untuk deadlock. Urutan ini tertulis di `flow.md:218–225` dan `supplier.service.ts:152–154`.
  fix: Buktikan supplier update menunggu domain lock dan membaca stage setelah approve selesai. Tandai proof ini sebagai assertion-only dengan alasannya, atau tentukan mutasi yang benar-benar mengubah urutan domain lock.

- id: P3-R17-F2
  severity: medium
  rule: D14, L009, PS1
  path: docs/plans/2026-12-24-recommendation-approval.md:344
  evidence: M74-1 hanya membaca stage sebelum unit lock dan mengharapkan APPROVER tersimpan. Reject mengakhiri MAKER aktif menurut `flow.md:75`. Pemeriksaan id yang tetap berjalan setelah lock akan menolak id tersebut dengan `SIGN_OFF_STALE` sesuai `flow.md:118` dan `:136`.
  fix: Jadikan 409 `SIGN_OFF_STALE` sebagai hasil RED terhadap assertion `RECOMMENDATION_WRONG_STAGE`. Pertahankan assertion bahwa kedua jalur tidak menyimpan APPROVER.

- id: P3-R17-F3
  severity: medium
  rule: AC54b, L009, PS1
  path: docs/plans/2026-12-24-recommendation-approval.md:347
  evidence: M74-4 mengharapkan 2010 WO disetujui setelah hitungan dipindah sebelum lock. Penulis WO asli hanya dapat menambah WO ke unit yang bisa diedit. Unit yang menerima 20 WO itu tetap harus melewati pemeriksaan stage, id, dan fingerprint. Jika unit itu DRAFT, approve melewatinya dengan `WRONG_STAGE`, sesuai `flow.md:117` dan `:176`.
  fix: Gunakan unit DRAFT yang bisa ditulis dan tempatkan penghalang pada unit lain. Kunci urutan hitung 1990, commit 20 WO, lalu pelepasan penghalang. Tegaskan bahwa mutasi gagal pada assertion 422 karena permintaan mencapai hasil per unit.

- id: P3-R17-F4
  severity: medium
  rule: AC16e, S11, L009, PS1
  path: docs/plans/2026-12-24-recommendation-approval.md:374
  evidence: M78-8 mengulang approve dengan key K dan mengharapkan Draft PO unit B tersimpan. Key K sudah tersimpan. Constraint unik menolak penyimpanan kedua dan transaksi membatalkan draft baru. Pemulihan P2002 dapat mengembalikan hasil lama sehingga tes tetap hijau. Lihat `data.md:196–199` dan `flow.md:121–126`.
  fix: Pertahankan constraint dan buktikan replay tidak mencapai jalur penulisan draft. Pada salinan mutasi, verifikasi bahwa percobaan menulis Draft PO unit B membuat assertion itu gagal meski transaksi dibatalkan.

- id: P3-R17-F5
  severity: medium
  rule: BR28, L009, PS1
  path: docs/plans/2026-12-24-recommendation-approval.md:376
  evidence: Menghapus filter `findMergeDrafts` membuat Tambah ke PO memilih draft Recommendation. Jalur itu kemudian memanggil `replaceDraft` dengan alokasi legacy, sesuai `candidates.service.ts:626–654`. Guard BR28 di T40 menolaknya dengan 409 `RECOMMENDATION_ALLOCATION_LOCKED`, sehingga mutasi tidak dapat menambahkan alokasi seperti yang dijanjikan.
  fix: Wajibkan bukti GREEN bahwa Tambah ke PO membuat draft baru. Tetapkan RED bahwa perbandingan menawarkan draft terlarang dan Tambah ke PO mendapat 409 tanpa mengubah draft.

- id: P3-R17-F6
  severity: low
  rule: N14, L228, PS1
  path: docs/plans/2026-12-24-recommendation-approval.md:360
  evidence: M77-2, M77-3, dan M77-7 menunjuk `forecast/recommendation/` sebagai sasaran. PS1 meminta file dan fungsi untuk setiap mutasi.
  fix: Cantumkan file dan fungsi pemilik riwayat, daftar Draft PO per WO, dan reject. Selaraskan dengan Files T77 dan Ownership integrasi.

Coverage: Seluruh rencana, delta, empat slice dan disposisi ronde 16, arahan ronde sebelumnya, serta bagian desain terkait. Pemeriksaan mendalam mencakup T35–T46, T92, seam basis, matriks AC/AB/BR, dan bukti integrasi terkait. Saya juga memeriksa graf dependensi, kepemilikan fungsi, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, Codex CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA.

Limitations: Review ini bersifat statis. SHA mengikuti checkout dan delta yang diberikan. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Ketersediaan dump produksi belum diverifikasi. Tidak ada file yang diubah.
## Slice P4

Verdict: REVISE  
Summary: **[Certain]** Graf 92 tugas bebas siklus dan tidak memiliki dependensi antartrek paralel. Bukti RED T79 masih mengharapkan penambahan alokasi yang akan ditolak oleh guard BR28, dan beberapa sasaran mutasi T76–T77 belum menunjuk fungsi yang akan diubah.

Round 16 findings now in this slice:

- P4-R16-F1, P1-R16-F2, P2-R16-F1, P3-R16-F3: fixed — T76 menguji 409 sebelum penghapusan, lalu M76-2 mempertahankan draft dan alokasinya agar revisi setelah respons delete 200 tetap ditolak.
- P4-R16-F2: partly fixed — M77-8 menetapkan mutasi retensi audit pada `deleteDraft`. M77-2, M77-3, dan M77-7 masih menunjuk direktori tanpa nama file dan fungsi.
- P4-R16-F3, P1-R16-F4: fixed — N18 memisahkan salinan scratch dari edit dan pemulihan kode milik tugas sendiri. Cara kedua mewajibkan diff pemulihan dan hasil GREEN.
- P1-R16-F1: partly fixed — M79-4 menguji urutan pemeriksaan versi pada resend AC62. Sasaran dan hasil RED untuk bukti integrasi yang terkait P4 masih memiliki celah pada M76-4, T77, dan M79-1.
- P3-R16-F4: fixed — M78-4 menguji key baru K2 dengan id MAKER lama. M79-4 membalik urutan pemeriksaan versi dan status setelah cancel terminal.
- P3-R16-F5: fixed — T77, M77-1, dan Ownership integrasi mencantumkan `po.service.ts` serta `replaceDraft` sebagai sasaran mutasi AC47.
- PS: partly fixed — Semua 143 dependensi valid, termasuk empat pengecualian penomoran yang disetujui. Daftar sasaran mutasi belum sepenuhnya selaras dengan `Files` dan Ownership integrasi.

Findings:

- id: P4-R17-F1  
  severity: medium  
  rule: BR28, L009, PS1  
  path: docs/plans/2026-12-24-recommendation-approval.md:376  
  evidence: M79-1 menghapus filter `findMergeDrafts` dan mengharapkan “Tambah ke PO” berhasil menambah alokasi ke draft Recommendation. Setelah target ditemukan, `candidates.service.ts:608–654` mengirim alokasi legacy ke `replaceDraft`. Guard T40 tetap aktif dan menolak alokasi itu dengan 409 `RECOMMENDATION_ALLOCATION_LOCKED`, sesuai `flow.md:447–453`.  
  fix: Tetapkan dua assertion RED yang dapat dijalankan terpisah. Perbandingan supplier menawarkan draft Recommendation, dan “Tambah ke PO” menerima 409 saat seharusnya membuat draft baru. Pertahankan guard BR28 dalam mutasi.

- id: P4-R17-F2  
  severity: low  
  rule: N14, L228, PS1  
  path: docs/plans/2026-12-24-recommendation-approval.md:358  
  evidence: M76-4 menunjuk `candidates.units.shared.ts` tanpa nama fungsi, sedangkan perhitungan jumlah alokasi saat ini berada di `candidates.service.ts:365–368` dan T48 tidak menetapkan pemindahannya. M77-2, M77-3, dan M77-7 hanya menunjuk direktori `forecast/recommendation/`. M77-4 mencantumkan file tanpa menamai `listApprovers`.  
  fix: Tetapkan file dan fungsi untuk setiap sasaran tersebut. Cocokkan sasaran AC49 dengan lokasi perhitungan yang ditetapkan T48, lalu sinkronkan `Files` dan Ownership integrasi.

Coverage: Seluruh plan, delta, dan empat slice ronde 16 beserta disposisinya. Pemeriksaan mendalam mencakup T47–T67, T91, keluaran fe-basis, serta bukti integrasi terkait. Saya mencocokkan kelima dokumen modul dengan tugas dan matriks AC/AB/BR, serta memeriksa kepemilikan, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA.

Limitations: Review statis memakai checkout dan delta yang diberikan. SHA, hasil runtime, dan ketersediaan dump produksi belum diverifikasi. Saya tidak menjalankan Git, tes, gate, mutasi, atau rehearsal, dan tidak mengubah file.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding is ACCEPTED, the low findings included. Duplicates share one fix.
Directions labels: PT1–PT2

Directions:
- PT1 Mutation rows that cannot reach RED (P1-R17-F1..F4, P2-R17-F1..F4, P3-R17-F1..F5, P4-R17-F1): for each row the
  reviewer traced as unreachable (M74-1, M74-3, M74-4, M76 self-approve, M78-4, M78-8, M79-1), do one of two things:
  (a) choose a mutation whose RED the code path allows, and write the one-line trace (lock held, check order, constraint)
  in the row; or (b) move the row to "proved by assertion only" with the reason (for example: the domain lock
  `SUPPLIER_CATEGORY` serializes the writers, so no interleave exists; a unique index blocks the second write). Prefer (b)
  when the lock or constraint design itself prevents the race; then assert that the lock or constraint holds (for
  example a held-lock wait in `pg_locks`, or a P2002 replay that returns the first result). Do not add new mutation rows.
- PT2 Low findings: apply each as written.
- PS Rerun the sweep with every check of round 3, and check every mutation row against the lock order of flow.md:218-236
  and the unique indexes of data.md before you commit.
