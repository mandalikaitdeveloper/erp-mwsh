# PLAN review r2 — PO cancel allocation unit fix

- Reviewed SHA: c659acc10e (delta from 7a5685d4e3)
- Reviewer: codex:gpt-6.2-sol (CLI, CODEX_HOME=~/.codex), effort high, read-only detached checkout; tree clean before and after
- Author: claude:opus-5-5 (Orca worker)

## Slice P1

Verdict: REVISE
Summary: **[Certain]** Plan P1 untuk `c659acc10e` belum menjamin rollback migrasi saat deploy dan masih memuat beberapa verifikasi yang tidak dapat menghasilkan bukti yang dijanjikan. Pemilihan 2,98 untuk AC4 sudah tepat. Field opsional `items[].cancel_room_qty` juga sesuai dengan Q-D9-1.

Findings:
- id: P1-R2-F1
  severity: high
  rule: BR12, D03, DA6
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:84
  evidence: T13 membungkus SQL dengan transaksi milik klien pengujian. `data.md:126–127` mengandalkan Prisma untuk membungkus migrasi PostgreSQL, tetapi `migrate deploy` tidak menambahkan transaksi secara default. Tes dapat membuktikan rollback milik klien meski SQL deploy belum menjamin rollback kolom, backfill, dan audit. [Prisma Migrate](https://www.prisma.io/blog/prisma-migrate-dx-primitives)
  fix: Wajibkan `BEGIN` dan `COMMIT` di SQL T5. Uji rollback SQL tersebut tanpa transaksi pelindung dari harness. Picu kegagalan setelah repair dan insert audit, lalu periksa hasil dari koneksi lain.

- id: P1-R2-F2
  severity: medium
  rule: BR12, DA6
  path: docs/modules/purchase/po-cancel-allocation-unit/data.md:163
  evidence: Runbook menyuruh memperbaiki penyebab lalu mengulang `migrate deploy`. Prisma mencatat migrasi yang gagal. Deploy berikutnya dapat berhenti dengan P3009 walaupun transaksi SQL telah di-rollback. [Dokumentasi Prisma CLI v7](https://www.prisma.io/docs/orm/v7/prisma-migrate/workflows/baselining)
  fix: Masukkan pemeriksaan rollback dan langkah `migrate resolve --rolled-back` sebelum deploy ulang. Verifikasi urutan pemulihan tersebut pada rehearsal.

- id: P1-R2-F3
  severity: medium
  rule: BR2, H06, RA1
  path: docs/modules/purchase/po-cancel-allocation-unit/api.md:100
  evidence: Kontrak menyatakan `cancelled_line_qty` tidak muncul pada respons mana pun. `deleted-draft.service.ts:90–107` mengambil seluruh objek alokasi untuk snapshot. Filter publik di `:18–23` tidak membuang field tersebut, dan `:57–60` mengirim snapshot pada GET detail audit. Verifikasi GET dan PATCH di T21 tidak mencakup endpoint ini.
  fix: Tetapkan di T12 cara mengecualikan field internal dari snapshot publik. Tambahkan asersi pada respons mentah `GET /deleted-drafts/:id`. Pertahankan bukti retensi audit perbaikan di T13.

- id: P1-R2-F4
  severity: medium
  rule: BR14, DA2, L268
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:81
  evidence: T10 meminta reservasi WO 0 setelah setiap langkah AC27 dan AC28. Setelah close pertama, AC27 masih menyisakan 0,10 kg pada alokasi keempat dan AC28 menyisakan 0,03 kg. AC28 juga tidak menyebut baris kedua yang masih terbuka. Pada PO satu baris, `0,04 − 0,02 diterima − 0,02 dibatalkan = 0`, sehingga status menjadi `RECEIVED` dan amend berikutnya ditolak oleh `amend.service.ts:138–148`.
  fix: Tetapkan baris kedua yang menjaga PO tetap `PARTIALLY_RECEIVED` pada kedua fixture. Asersikan reservasi 0,10 kg dan 0,03 kg setelah close pertama, lalu 0 setelah close kedua.

- id: P1-R2-F5
  severity: medium
  rule: BR7, BR14, L268
  path: docs/modules/purchase/po-cancel-allocation-unit/README.md:148
  evidence: AC29 menyebut permintaan 0,01 ROLL sebagai parsial dan mengharapkan 422. Pada fixture yang sama, `3,00 − 2,99 = 0,01 ROLL` masih terbuka. Permintaan 0,01 memenuhi definisi close, sehingga server mengabaikan distribusi yang valid dan tidak mengeksekusi guard parsial BR14.
  fix: Pertahankan baris 3 ROLL untuk bukti close. Gunakan fixture terpisah dengan 4 ROLL dan manual 1 ROLL untuk penolakan parsial. Setelah cancel 2,99, permintaan 0,01 tetap parsial karena open 1,01.

- id: P1-R2-F6
  severity: medium
  rule: BR10, BR14, PY3, L009
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:247
  evidence: M11-5 dan M14-5 mengharapkan penghapusan `ceil` membuat AC20/G10 lulus. Ketiga alokasi sudah tertutup karena `half_up2(1,50 ÷ 300) = 0,01 kg`, sama dengan `allocated_qty`. Guard BR14 tetap memberi kapasitas 0. Jika mutasi mempertahankan `max(cancelled_qty, exact)`, hasilnya juga tetap 0.
  fix: Pertahankan AC20 sebagai regresi. Tambahkan fixture dengan tiga alokasi terbuka masing-masing 0,02 kg pada rasio 1/300, dengan 4,20 unit dibatalkan per alokasi. Batas eksak masing-masing 0,014 kg. Kapasitas turun ke 0 dengan `ceil₂`, tetapi menjadi 0,018 kg total tanpa `ceil₂`, sehingga mutasi bisa menerima cut 0,01 kg.

- id: P1-R2-F7
  severity: medium
  rule: D11, DA6, L009
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:257
  evidence: M13-7 mengubah salinan SQL untuk menambah FK cascade. T13 hanya menghubungkan override `PO_CANCEL_UNIT_MIGRATION_SQL` ke tes migrasi. Tes hapus draft berjalan pada database yang sudah memakai migrasi asli, sehingga FK mutan tidak pernah terpasang di database yang menjalankan asersi.
  fix: Terapkan SQL mutan pada database disposable yang dipakai langkah hapus draft, atau buktikan efek FK mutan dalam tes migrasi. Pertahankan M13-9 untuk penghapusan audit eksplisit oleh service.

- id: P1-R2-F8
  severity: medium
  rule: D12, D14, T07, L475
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:125
  evidence: N3 mengacu pada `po.wo-locks.test.ts:82–85`, yang hanya membuktikan ada satu backend menunggu holder. Setelah penulis pertama menunggu, predikat itu sudah benar sebelum penulis kedua masuk antrean. M12-1 dan M12-2 juga belum menegaskan bahwa mutasi hanya memindahkan versi untuk validasi request. Jika versi lama ikut dipakai pada `updateMany`, guard tulis di `po.service.ts:1759–1776` dan `amend.service.ts:576–589` masih bisa menghasilkan 409.
  fix: Identifikasi PID tiap request dan buktikan urutan tunggunya sebelum melepas blocker. Pada mutasi, pindahkan hanya pembacaan versi untuk validasi request dan pertahankan versi dari row lock pada `updateMany`.

- id: P1-R2-F9
  severity: medium
  rule: BR13, D14, T07
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:134
  evidence: R1–R3 menguji cancel dan amend. Tes QC yang disebut N4 menguji count melawan cancel, dengan konflik versi yang dapat menyembunyikan pembacaan room sebelum lock (`incoming.coverage.test.ts:245–265`). Belum ada tes yang membuktikan guard close membaca room setelah lock ketika Incoming aktif berubah pada versi PO yang sama.
  fix: Tahan lock PO, mulai close 100 PCS, lalu commit Incoming aktif 60 PCS tanpa mengubah versi PO. Setelah lock dilepas, buktikan cancel membaca room `100 − 60 = 40`, menjawab 422 dengan pesan close, dan tidak menulis.

- id: P1-R2-F10
  severity: medium
  rule: BR13, AC26, L268
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:92
  evidence: C11 langkah a berakhir 422, tetapi T21 meminta setiap respons lolos schema detail PO. T22 juga meminta setiap langkah input menghasilkan panggilan API, sementara T17 memblokir input 100 PCS ketika room 40 PCS. Varian penerimaan 30 PCS yang belum dihitung memiliki room `100 − 30 = 70`, sehingga tidak dapat memakai ekspektasi 40 dari skenario Incoming.
  fix: Untuk C11a, verifikasi error 422 dan data tetap melalui API, lalu verifikasi pesan field dan tidak adanya panggilan PATCH melalui UI. Tetapkan angka dan hasil tersendiri untuk varian penerimaan yang belum dihitung.

- id: P1-R2-F11
  severity: medium
  rule: L268, DA11
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:92
  evidence: T21 menormalkan slug dan nomor header penerimaan. Helper yang dirujuk juga membuat `receipt.items[].slug` acak di `po-item-qc.fixture.ts:89–91`. Mapper mengirim field itu di `purchase-order.mapper.shared.ts:316–318`, sehingga perbandingan JSON mentah C8–C10 masih bisa gagal pada data yang benar.
  fix: Tetapkan slug item penerimaan pada seed atau sebutkan path tersebut dalam normalisasi fixture. Periksa relasi item penerimaan melalui `po_item_slug`.

- id: P1-R2-F12
  severity: medium
  rule: S01, S05, BR11, AB4
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:80
  evidence: AB4 dan T9 belum membedakan dua penolakan 403. Token tanpa izin order kategori mana pun berhenti di middleware. Token dengan izin order kategori lain lolos middleware di `po.route.ts:102`. Body invalid mendapat 400 sebelum pemeriksaan kategori PO. Body valid mencapai pemeriksaan kategori di `po.service.ts:1585`.
  fix: Uji 401 tanpa token, 403 sebelum validasi untuk token tanpa izin order, dan 403 tanpa perubahan data untuk token kategori lain dengan body valid. Selaraskan redaksi AB4 dengan urutan tersebut.

- id: P1-R2-F13
  severity: medium
  rule: O6, O7, Team mode
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:96
  evidence: T25–T26 memberi baseline dan koordinasi CODE branch review kepada ARC, lalu T27 baru menyerahkan pekerjaan kepada QA. `docs/team.md:385` dan `orchestrator/SKILL.md:181–183` mewajibkan hand-off setelah records agar QA menjalankan kedua langkah tersebut. T25 juga belum menjadwalkan pencocokan output scan dengan `Re-review:` serta dispatch dan scan ulang jika berbeda, sebagaimana O7 di `orchestrator/SKILL.md:186–190`.
  fix: Tempatkan hand-off ARC setelah T24. Jadwalkan baseline dan koordinasi CODE branch review dalam sesi QA sebelum laporan QA. Catat checkpoint security, continuation, serta putaran pembaruan bukti scan pada pemiliknya.

- id: P1-R2-F14
  severity: low
  rule: O4, L111
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:379
  evidence: Execution Context menetapkan Contract SHA dari T5, tetapi menyamakan Fork SHA dengan Contract SHA setelah T6. T6 adalah task terpisah yang mengubah `setup.ts` di luar lock. T5 juga belum mencantumkan pembandingan checksum migrasi di database dengan checksum file yang diwajibkan O4 di `orchestrator/SKILL.md:118–119`.
  fix: Tetapkan satu SHA yang konsisten untuk lock dan fan-out, dengan posisi commit setup yang jelas. Tambahkan pemeriksaan checksum ke verifikasi fase B.

- id: P1-R2-F15
  severity: low
  rule: T13, L268
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:324
  evidence: Matriks dan README memetakan AC13 ke G15, AC14 ke G13, dan AC15 ke G14. T14 memetakan ketiganya ke G13, G14, dan G15 secara berurutan. Akibatnya, ID yang disetujui di start bundle dapat menunjuk contoh yang berbeda dari ID pada runner.
  fix: Gunakan satu pemetaan pada T14, Coverage matrix, README, dan persetujuan fixture.

Coverage: Saya meninjau delta `c659acc10e`, kelima dokumen modul, tugas kontrak dan backend, seluruh slice review D9 r1 beserta DA1–DA11, serta bagian D9 pada review Recommendation r21–r25. Saya memeriksa pemetaan BR dan AC, urutan alokasi, batas kuantitas, bukti reservasi WO, S11 melalui guard versi, SQL berparameter, bentuk batch, N18, dan urutan gate. Untuk AC4, `2,98 ÷ 3` tersimpan 0,99 kg. Tambahan 0,03 memberi `3,01 ÷ 3 = 1,00333… kg`, sehingga permintaan mencapai dan melanggar batas eksak.

Limitations: Review statis baca-saja. SHA dan base mengikuti input review. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. SQL migrasi dan implementasi D9 masih direncanakan, sehingga perilaku deploy dan hasil pada dump produksi belum diverifikasi.
## Slice P2

Verdict: REVISE
Summary: [Certain] AC4 pada 2,98 ROLL menguji batas eksak, dan rencana mempertahankan keputusan Q-D9-1 serta urutan merge. Beberapa bukti UI, mutasi, dan pemulihan migrasi masih perlu diperbaiki agar rencana dapat diverifikasi.

Findings:

- id: P2-R2-F1
  severity: medium
  rule: BR13, Q-D9-1, FQ07
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:93
  evidence: T22 meminta `apiFetch` menerima body fixture pada setiap langkah. C11 langkah a mengirim 100 PCS untuk membuktikan 422 di API. Dengan Incoming 60 PCS, ruangnya `100 − 60 = 40` PCS. T17 mewajibkan form menahan input 100 sebelum submit.
  fix: Jadikan C11 langkah a khusus bukti 422 di T21. Di T22, buktikan alasan checkbox, pesan input 100, nol PATCH, dan payload parsial 40. Tambahkan varian UI dengan penerimaan yang belum dihitung.

- id: P2-R2-F2
  severity: medium
  rule: FF01, FF02, BR9
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:88
  evidence: `PurchaseOrderCancellationSchema` hanya mendefinisikan satu entri `cancellations[]` (`po.schema.ts:147–176`). Form saat ini juga membutuhkan `reason` dan menyimpan `cancel_qty: 0` pada baris yang belum dipilih (`cancel-dialog.tsx:72–83`). T17 hanya melonggarkan nilai nol per bucket. Resolver memvalidasi `cancel_qty` baris sebelum filter submit pada `cancel-dialog.tsx:163–171`.
  fix: Susun schema form tingkat request dari schema bersama. Izinkan nol pada total baris dan bucket form. Uji satu baris dipilih dan satu baris tetap nol, lalu buktikan hanya baris terpilih masuk payload.

- id: P2-R2-F3
  severity: medium
  rule: BR13, AC33, H06
  path: docs/modules/purchase/po-cancel-allocation-unit/ui.md:74
  evidence: T5 membuat `cancel_room_qty` opsional, tetapi UI memakai nilainya untuk label, checkbox, dan validasi submit. AC33 menetapkan perilaku saat `active_line_qty` absen. Respons API lama juga tidak memiliki `cancel_room_qty`. Untuk `open_qty: 100` tanpa field itu, rencana belum menetapkan tampilan atau tindakan yang tersedia.
  fix: Tetapkan perilaku saat kedua field absen dan saat cancel room bernilai nol. Jangan asumsikan `open_qty` sebagai cancel room. Tambahkan asersi tampilan dan submit untuk masing-masing keadaan.

- id: P2-R2-F4
  severity: medium
  rule: DS-M07, FS12, Ownership
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:88
  evidence: T17 menambah kind `cancel`, tetapi menandai `po-detail-page.tsx` sebagai baca saja. Pada baris 97, hanya `submit` yang dipetakan ke permission `order`. `po-detail-actions.tsx:55` juga menerima hanya `amend`, `approve`, atau `submit`, sedangkan `po-detail.tsx:207` meneruskan kind dari slot.
  fix: Masukkan kedua file dalam cakupan tulis T17. Petakan `cancel` ke `order`, perbarui tipe action, dan uji pembukaan kembali form melalui halaman dengan permission yang sesuai.

- id: P2-R2-F5
  severity: medium
  rule: DS-M07, AC23, AC34, L217
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:93
  evidence: T22 berhenti pada asersi payload untuk sukses biasa. `ui.md:90–96` menempatkan hasil pada tabel detail atau ringkasan `CANCELLED` setelah dialog tutup. T17 juga perlu membuktikan peringatan gagal refresh melalui `PurchaseOrderDetailPage`, karena `po-detail-page.tsx:83,96` merender peringatan tersebut di luar `PurchaseOrderDetail`.
  fix: Tambahkan asersi sukses biasa pada layar yang bertahan. Untuk C8, periksa `Dibatalkan 0,01` dan `Open 0`. Untuk C7, periksa ringkasan `CANCELLED`. Uji toast sukses dan peringatan gagal refresh melalui halaman yang sebenarnya.

- id: P2-R2-F6
  severity: medium
  rule: DS-M07, FQ07, FQ08, L009
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:277
  evidence: M17-6 mengharapkan dialog keluar dari keadaan tidak pasti ketika `throwOnUnknownOutcome` dihapus. `mutation-outcome.ts:6–8` mengklasifikasikan baik `ApiOutcomeUnknownError` maupun error non-`ApiClientError` sebagai tidak pasti. Error jaringan mentah tetap memenuhi asersi UI. T17 juga belum menjadwalkan bukti penolakan pertama, penolakan resend yang tetap tidak pasti, atau pergantian identitas.
  fix: Targetkan M17-6 ke opsi `apiFetch` atau tipe error pada batas service. Tambahkan kasus FQ08 untuk penolakan pertama, resend yang belum menyelesaikan status, dan pergantian identitas sebelum pengiriman.

- id: P2-R2-F7
  severity: medium
  rule: BR5, L009
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:272
  evidence: M17-1 mengharapkan label dan split checkbox sama-sama menunjukkan 3 pada AC9 kasus kedua. Konversi mutan memberi `0,01 × 300 = 3`, tetapi distributor membatasi bucket dengan `min(room, remaining)` (`cancel-dialog.tsx:65`). Dengan sisa 2, label mutan menunjukkan 3 dan bucket tetap 2.
  fix: Catat ekspektasi terpisah untuk label dan split. Pertahankan C5 sebagai bukti label. Gunakan C4 untuk membuktikan split mutan 0,99 alokasi dan 0,01 manual.

- id: P2-R2-F8
  severity: medium
  rule: BR3, BR14, L009
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:228
  evidence: Menghapus penolakan alokasi tertutup pada M9-4 tetap membuat AC3 mendapat 422. Total baru `(3 + 0,5) × 2/3 = 2,333…` kg melampaui 2 kg. Pada AC29, permintaan 0,01 ROLL sama dengan sisa `3 − 2,99 = 0,01`, sehingga masuk jalur penutupan.
  fix: Gunakan salinan fixture dengan baris 4 ROLL, manual 1 ROLL, dan alokasi tertutup pada 2,99 ROLL. Permintaan 0,01 itu parsial dan mencapai tepat 1 kg. Pertahankan fixture baris 3 ROLL sebagai kontrol penutupan.

- id: P2-R2-F9
  severity: medium
  rule: BR10, BR14, RB2, L009
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:245
  evidence: T11 menetapkan kapasitas nol untuk alokasi tertutup. M11-3 hanya membuang `max(0, …)`, sehingga pemeriksaan tertutup masih bisa mengembalikan nol pada AC21. M11-5 dan M14-5 punya masalah sama. Ketiga alokasi AC20 tertutup karena nilai tersimpannya sama dengan alokasi, yakni 0,01 kg.
  fix: Tetapkan penggantian rumus mutan yang juga melewati aturan alokasi tertutup. Untuk AC20, tunjukkan kapasitas mutan `3 × (0,01 − 0,005) = 0,015` kg terhadap cut 0,01 kg. Untuk AC21, targetkan asersi helper yang benar-benar menghasilkan −0,01 kg pada mutan.

- id: P2-R2-F10
  severity: medium
  rule: BR14, DA2, L009
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:81
  evidence: T10 mengharapkan reservasi nol setelah setiap langkah AC27 dan AC28. Setelah penutupan pertama, alokasi keempat masih menyimpan pembatalan nol dengan reservasi masing-masing 0,10 dan 0,03 kg. AC28 juga belum menetapkan baris kedua. Jika hanya ada satu baris, `0,04 − 0,02 diterima − 0,02 dibatalkan = 0` membuat PO `RECEIVED`. Amend menolak status itu (`coverage.utils.ts:41–46`, `amend.service.ts:138–148`).
  fix: Pertahankan PO AC28 dalam status `PARTIALLY_RECEIVED` dengan baris kedua. Tetapkan reservasi setelah penutupan pertama, setelah amend, dan setelah penutupan kedua.

- id: P2-R2-F11
  severity: medium
  rule: L268, DA11
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:92
  evidence: T21 menormalisasi slug dan nomor receipt serta timestamp. `seedItemReceipt` juga membuat slug acak untuk item receipt (`po-item-qc.fixture.ts:85–91`). Mapper mengirimkannya sebagai `receipts[].items[].slug` (`purchase-order.mapper.shared.ts:316–318`). Perbandingan JSON penuh C8–C10 masih dapat gagal sebelum asersi kuantitas.
  fix: Tetapkan identitas item receipt pada seed atau tambahkan field tersebut ke normalisasi. Terapkan aturan yang sama pada identitas QC jika seed mengirimkannya. Pertahankan asersi ketiadaan kolom internal pada respons mentah.

- id: P2-R2-F12
  severity: medium
  rule: BR12, D11, DA6, L009
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:84
  evidence: T13 membungkus SQL dengan transaksi dari harness. Ini dapat membuktikan rollback harness tanpa membuktikan batas transaksi file yang akan dideploy. N2 juga menyuruh mengulang `migrate deploy` langsung. Prisma 7 mencatat migrasi gagal di riwayat dan menyediakan `migrate resolve --rolled-back` untuk mengizinkan penerapan ulang. [Pemulihan migrasi Prisma 7](https://www.prisma.io/docs/orm/v7/prisma-migrate/workflows/patching-and-hotfixing)
  fix: Tetapkan transaksi eksplisit dalam SQL dan uji rollback setelah write melalui jalur yang memakai batas transaksi produksi. Tambahkan langkah verifikasi rollback, pemulihan riwayat Prisma, dan percobaan ulang pada clone.

- id: P2-R2-F13
  severity: medium
  rule: D11, DA6, L009
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:257
  evidence: M13-7 mengubah FK dalam salinan SQL yang dibaca tes migrasi. Asersi RED mengandalkan draft delete melalui aplikasi pada database tes bermigrasi biasa. T13 belum mengarahkan delete tersebut ke database yang menerima FK mutan.
  fix: Terapkan SQL mutan dan jalankan asersi penghapusan pada database disposable yang sama. Pertahankan tes layanan dan M13-9 untuk membuktikan bahwa aplikasi tidak menghapus audit secara eksplisit.

- id: P2-R2-F14
  severity: medium
  rule: L009, L479, feature-execute §3
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:211
  evidence: T21 dan T22 meletakkan mutasi dalam Verification. N18 mengharuskan scratch worktree dari commit task yang sudah memuat tes dan fixture. `feature-execute/SKILL.md:100–106` menjalankan Verification sebelum commit task itu.
  fix: Gunakan scratch worktree dari HEAD dengan salinan perubahan task sebelum commit, seperti pada source N18. Alternatifnya, jadwalkan checkpoint mutasi setelah commit dan sebelum hand-off. Catat GREEN, RED, pemulihan, dan GREEN per mutasi.

- id: P2-R2-F15
  severity: medium
  rule: S01, S05, AB4
  path: docs/modules/purchase/po-cancel-allocation-unit/README.md:165
  evidence: AB4 mengharapkan 403 sebelum validasi untuk token tanpa izin order kategori PO. `po.route.ts:102` menerima izin order dari kategori mana pun sebelum validasi body. Token dengan order kategori lain dan body invalid mendapat 400. Dengan body valid, pemeriksaan kategori di service memberi 403.
  fix: Pisahkan kontrol tanpa izin order apa pun, kontrol dengan izin order kategori lain, dan kontrol tanpa token. Catat prioritas 403 atau 400 yang benar untuk masing-masing body.

- id: P2-R2-F16
  severity: medium
  rule: QA black box, L379, FQ06
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:99
  evidence: T28 hanya memberi pengecualian bukti internal untuk AC5 dan AC21. AC6 juga hanya memanggil helper lewat G7. AC24 mencakup migrasi dan draft delete, sedangkan AC25 mencakup kegagalan migrasi. Daftar API, komponen, dan browser belum mencakup bukti tersebut.
  fix: Petakan AC6 ke G7, AC24 ke bukti migrasi dan draft delete, serta AC25 ke tes migrasi. Pertahankan persetujuan pengguna sebelum browser dan kaitkan PASS dengan setiap asersi yang tersimpan.

- id: P2-R2-F17
  severity: medium
  rule: module-documentation, PRD
  path: docs/modules/purchase/po-cancel-allocation-unit/api.md:130
  evidence: Dokumen menyatakan tidak ada koleksi Postman Purchase. Koleksi utama memiliki `Cancel PO` pada `apps/api/docs/postman/erp-flamboyan.postman_collection.json:17945–17979`. Contohnya masih memakai seluruh pembatalan pada bucket manual dan tidak memiliki contoh respons. T24 memindahkan PRD ke `qa` tanpa memeriksa entri itu.
  fix: Masukkan pembaruan entri `Cancel PO` dan `postman:validate` ke T24. Gunakan contoh close split kosong, contoh parsial dalam satuan baris, serta respons dan error yang berubah.

Coverage: Saya mencocokkan delta dan disposisi DA1–DA11 dengan lima dokumen modul, tugas P2, matriks cakupan, Ownership, ledger, PRD, dan Execution Context. Saya memeriksa carry-over D9 dari Recommendation, termasuk N18, golden, audit draft delete, dan alasan bukti WO save tetap di Recommendation. Roster mencatat Claude Opus, reviewer Codex, dan koordinasi Orca. Rehearsal menetapkan hitungan eligible, changed, audit, dan daftar kapasitas manual negatif. Pada AC4, `2,98 ÷ 3` membulat menjadi 0,99 kg, sedangkan `2,99 ÷ 3` membulat menjadi 1,00 kg dan menutup alokasi menurut BR14.

Limitations: Peninjauan statis dan baca saja. SHA serta base mengikuti input pengguna. Saya tidak mengubah berkas atau menjalankan Git, `team:whoami`, tes, gate, browser, migrasi, atau rehearsal. Hitungan dump produksi masih menunggu dump.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding is ACCEPTED. Duplicates share one fix. No new business rule (Q-D9-1 stays).
Directions labels: DB1–DB9

Directions:
- DB1 Migration transaction and recovery (D1-R2-F1, P1-R2-F1, P1-R2-F2, P2-R2-F12): the migration SQL holds its own `BEGIN;`
  and `COMMIT;` (Prisma Migrate does not wrap a PostgreSQL migration); T13 runs the real file without a harness transaction and
  proves the rollback after a write. The runbook recovery: fix the cause, run `bunx prisma migrate resolve --rolled-back
  <name>`, then `migrate deploy` (P3009 otherwise). The mutation M13-7 (FK cascade) runs its draft delete on the database that
  received the mutant SQL (P1-R2-F7, P2-R2-F13).
- DB2 Examples that reach their rule (D1-R2-F2, D1-R2-F3, D1-R2-F4, P1-R2-F4, P1-R2-F5, P2-R2-F8, P2-R2-F10): every example line
  and allocation converts to a stored 2-decimal value (`po.service.ts:1052-1055`); AC28 has a second open line so the PO stays
  open; AC27/AC28 expected reservations per allocation after each step are written out; AC29 and AC17 use a partial request that
  is not the whole remainder; M9-4 uses a case that only the closed-allocation guard refuses.
- DB3 Room semantics (D1-R2-F5, P1-R2-F9, P1-R2-F10, P2-R2-F1): write the uncounted-receipt example with its numbers (room
  100 − 30 = 70; after a partial 40 and the count of 30, the close takes 30); add a race test where the active Incoming changes on
  the same PO version and the close guard reads the room after the lock; T22 asserts no API call when the form blocks an input
  above the room, and the 422 case of C11 is a route proof only (T21), outside the detail schema check.
- DB4 Old API response without `cancel_room_qty` (D1-R2-F7, P2-R2-F3): the dialog treats an absent field as "room unknown": the
  checkbox close is hidden with the reason text, partial input is bounded by `open_qty`, and the server stays the authority.
- DB5 Readers and leaks (D1-R2-F8, D1-R2-F9, P1-R2-F3): add `mapWorkOrderCoverage` (`rm-forecast.service.ts:553, 583-615`) to the
  reader inventory and tests; the deleted-draft audit response must not expose `cancelled_line_qty` (filter it in the snapshot
  read or state it in api.md and test it) — pick filtering, and test the GET detail of the audit.
- DB6 Permission order (D1-R2-F6, P1-R2-F12, P2-R2-F15): AB4 and T9 split the two cases: no order permission of any category →
  403 by middleware before validation; order permission of another category → 400 for an invalid body, 403 from the service for
  a valid body. The shared schema rejections before the batch update are listed.
- DB7 Dialog and page (P2-R2-F2, P2-R2-F4, P2-R2-F5, P2-R2-F6, P2-R2-F7): the form schema allows rows with cancel_qty 0 and
  strips them before the request, keeping `reason` rules; T17 owns the `cancel` kind mapping in `po-detail-page.tsx:97` and
  `po-detail-actions.tsx:55`; T22 proves the result on the detail table or the CANCELLED summary and the refresh-failure warning
  through `PurchaseOrderDetailPage`; fix M17-6 (a raw network error) and M17-1 (the distributor cap).
- DB8 Mutations and tests (P1-R2-F6, P1-R2-F8, P2-R2-F9, P2-R2-F14, P1-R2-F11, P2-R2-F11, P2-R2-F16): pick mutation cases where
  the targeted guard alone decides; the race wait proof checks the second writer in pg_locks; mutation rows run after the task
  commit (N18 scratch copy from the task commit), not inside Verification; T21 normalizes `receipts[].items[].slug` too; T28 lists
  every AC proved by internal evidence (AC5, AC6, AC21, AC24, AC25) with its evidence.
- DB9 Process and records (P1-R2-F13, P1-R2-F14, P1-R2-F15, D1-R2-F10, P2-R2-F17): QA runs the O7 baseline and the CODE branch
  review coordination after the ARC records hand-off; T25 matches the scan output with each `Re-review:` line; Fork SHA = the T6
  commit (not the T5 contract SHA) and T5 compares migration checksums; align the G13–G15 mapping; update the Postman `Cancel PO`
  entry (`erp-flamboyan.postman_collection.json:17945-17979`: integer `expected_version`, allocation buckets, the close, a response
  example) and the docs line that says no Purchase collection exists.
- PS Rerun the sweep.
