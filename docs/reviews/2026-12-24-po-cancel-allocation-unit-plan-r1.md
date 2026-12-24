# PLAN review r1 — PO cancel allocation unit fix

- Reviewed SHA: 7a5685d4e3 (branch bugfix/po-cancel-allocation-unit)
- Reviewer: codex:gpt-6.2-sol (CLI, CODEX_HOME=~/.codex), effort high, read-only detached checkout; tree clean before and after
- Author: claude:opus-5-5 (Orca worker)

## Slice P1

Verdict: REVISE
Summary: **[Certain]** Rencana memakai dua definisi sisa pembatalan, dapat membebankan pembatalan kedua pada alokasi yang sudah ditutup, dan belum menjamin urutan lock yang sama untuk Purchase dan QC. Beberapa verifikasi juga dapat lulus ketika regresi yang ditargetkan masih ada.

Findings:
- id: P1-R1-F1
  severity: high
  rule: BR7, BR9, RA3
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:63
  evidence: T15 menentukan penutupan dari `open_qty`. Backend memakai `arrivalRoomQty`, yang mengurangi Incoming aktif dan penerimaan yang belum dihitung (`coverage.ts:243–248`). Fixture staging di `po.cancel-incoming.test.ts:15–27` mempunyai `open_qty` 100 dan Incoming 60. Server hanya dapat membatalkan `100 − 60 = 40`. Checkbox mengirim 100 dan mendapat 422. Jika pengguna memasukkan 40, dialog menganggapnya parsial sementara server menganggapnya penutupan.
  fix: Pakai satu nilai sisa yang dapat dibatalkan untuk server dan dialog. Tetapkan sumber nilainya di T5/T9, lalu uji kedua jalur input dengan Incoming aktif di T19/T20.

- id: P1-R1-F2
  severity: high
  rule: BR7, RA1, RB1
  path: docs/modules/purchase/po-cancel-allocation-unit/flow.md:87
  evidence: Baris 0,04 unit pada rasio 1,5 kg/unit dapat memiliki alokasi 0,01, 0,01, 0,01, dan 0,03 kg. Incoming 0,02 menyisakan 0,02 untuk pembatalan pertama. Algoritme menutup tiga alokasi pertama dan menyimpan bagian baris 0,01, 0,01, dan 0,00. Setelah Incoming dibatalkan, pembatalan 0,02 berikutnya menghitung alokasi ketiga sebagai aktif lagi karena `e = 0,01 / 1,5 − 0 = 0,00666…`. Alokasi keempat mendapat `floor2(0,02 − 0,00666…) = 0,01` unit. Nilai 0,015 kg dibulatkan menjadi 0,02 kg, sehingga 0,01 kg tetap tereservasi jika baris PO lain masih terbuka.
  fix: Tetapkan cara membedakan alokasi yang sudah ditutup dari alokasi parsial yang `cancelled_qty`-nya kebetulan membulat ke `allocated_qty`, seperti AC7(3). Tambahkan rangkaian dua penutupan ini ke T10 dan T12. Periksa kedua kolom dan reservasi WO yang tersisa.

- id: P1-R1-F3
  severity: high
  rule: D14, T07
  path: docs/modules/purchase/po-cancel-allocation-unit/flow.md:178
  evidence: T10 dapat mengganti helper Purchase menjadi supplier dahulu, tetapi helper QC dan reversal receipt tetap meminta kedua lock dalam satu `FOR UPDATE OF po, supplier` (`incoming-arrival.shared.ts:36–43`, `receipt.service.ts:239–245`). Jika salah satu jalur itu memegang PO dahulu, cancel memegang supplier sambil menunggu PO, dan jalur kedua menunggu supplier. R1 hanya membuktikan perilaku helper Purchase saat supplier ditahan.
  fix: Audit semua pemanggil yang dapat mengunci pasangan supplier dan PO yang sama. Tetapkan urutan yang konsisten, cantumkan jalur dan berkas yang perlu berubah, lalu uji konkurensi terhadap jalur staging yang berbagi lock tersebut.

- id: P1-R1-F4
  severity: medium
  rule: BR3, BR7, D14
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:58
  evidence: T10 membutuhkan rasio beku untuk pembatalan parsial dan penutupan. `cancelPurchaseOrder` memperoleh baris dari `lockPurchaseOrderItems` (`po.service.ts:1595`). Tipe dan proyeksi terkunci hanya memuat `unit_id`, tanpa `item_unit_ratio_n` atau `_d` (`purchase-order.shared.ts:752–765`, `:841–855`). Daftar fungsi yang boleh diubah pada T10 melewatkan proyeksi dan tipe tersebut.
  fix: Tambahkan rasio beku pada proyeksi dan tipe baris terkunci, atau tetapkan pembacaan batch di transaksi yang sama. Buktikan bahwa cancel memakai rasio PO yang tersimpan setelah konversi unit master berubah.

- id: P1-R1-F5
  severity: medium
  rule: D12, D14, T07, L475
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:96
  evidence: R1 menulis bahwa cancel “starts and waits” sebelum probe `NOWAIT`, tetapi tidak menetapkan cara membuktikan cancel sudah menunggu. Probe bisa mendahului permintaan lock dan lulus pada implementasi yang salah. R2 meniru amend dengan menaikkan versi lewat SQL, sehingga hanya membuktikan cancel sebagai penulis kedua. AB7 menjanjikan serialisasi cancel dan amend serta 409 bagi penulis kedua.
  fix: Gunakan barrier yang mengamati blocker seperti pola `pg_blocking_pids` di `po.wo-locks.test.ts:72–90`. Uji cancel dan amend nyata dengan masing-masing sebagai penulis kedua. Periksa 409 dan pastikan penulis yang kalah tidak mengubah data.

- id: P1-R1-F6
  severity: medium
  rule: T01, T03, L268
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:58
  evidence: AC2 meminta 3 ROLL pada baris yang hanya mempunyai sisa 2. Permintaan keempat AC3 meminta 1 saat sisa sudah 0. Keduanya dapat ditolak oleh batas sisa atau status sebelum BR3 dieksekusi (`po.service.ts:1586–1593`, `:1647–1659`). Pada AC3, langkah ketiga juga merupakan penutupan. Mutasi M10-2 yang merusak pembulatan parsial sudah menghasilkan 1,34 pada langkah kedua (`0,67 + 0,67`), tetapi penutupan ketiga masih dapat menyimpan 2,00 sesuai RA1.
  fix: Pertahankan kasus sisa dan status. Tambahkan fixture dengan sisa yang cukup agar pelanggaran alokasi mencapai BR3, termasuk AC4. Tetapkan RED M10-2 pada 1,34 versus 1,33 di langkah kedua dan beri bukti terpisah untuk penyimpanan saat penutupan.

- id: P1-R1-F7
  severity: medium
  rule: RA4, BR6, T13, L009
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:177
  evidence: M12-9 masih mengharapkan pembatalan 150 dan 100 PCS ditolak ketika pembatas minimum nol dihapus. Pada G12, sisa awal adalah `200 − 50 = 150` PCS. Pembatalan 150 adalah penutupan dan melewati batas manual. Hanya pembatalan parsial 100 dengan `manual_cancel_qty: 0` yang berubah menjadi 422. Ini mengulang bagian G12 dari P3-R25-F4. Bagian G11 sudah benar di M12-6.
  fix: Tetapkan RED M12-9 hanya pada pembatalan parsial 100 PCS. Pertahankan pembatalan 150 PCS sebagai kontrol penutupan yang berhasil.

- id: P1-R1-F8
  severity: medium
  rule: BR10, RB2, L009
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:163
  evidence: M10-16 mengharapkan AC21 ditolak ketika `max(0, …)` dihapus. Loop yang ada melewati `take <= 0` sebelum mengurangi sisa (`amend.utils.ts:175–179`). Dengan loop itu, dua kapasitas `0,01 − 0,02 = −0,01` kg tetap dilewati. Alokasi ketiga berkapasitas 0, dan alokasi keempat masih dapat menampung seluruh `0,06 × 1,5 = 0,09` kg. Mutasi dapat tetap hijau.
  fix: Pertahankan uji perilaku AC21. Arahkan mutasi ke asersi bahwa perhitungan kapasitas produksi menghasilkan 0 untuk tiap alokasi tertutup, atau ke penjumlahan kapasitas jika implementasi memang menggunakannya.

- id: P1-R1-F9
  severity: medium
  rule: D11, D13, L009, L268
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:59
  evidence: T11 menyebut override SQL hanya untuk migrasi 2, tetapi M11-5 memerlukan salinan migrasi 1. Selain itu, menghapus transaksi dapat tetap lulus AC25 jika `RAISE` dijalankan sebelum mutasi data pertama. M11-1–M11-5 belum membuktikan rollback setelah write, backfill migrasi 1, atau penolakan `cancelled_line_qty` negatif. Sumber D9 pada `rec-plan.md:163` secara eksplisit meminta mutasi rollback.
  fix: Tetapkan input salinan SQL untuk kedua migrasi. Tambahkan kasus yang membuktikan backfill dan CHECK baru. Picu kegagalan setelah write pertama untuk membuktikan bahwa perubahan kuantitas dan audit sama-sama dibatalkan.

- id: P1-R1-F10
  severity: medium
  rule: D11, L268
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:59
  evidence: AC23g sumber dan M77-8 (`rec-README.md:231`, `rec-plan.md:382`) membuktikan bahwa penghapusan draft melalui aplikasi mempertahankan audit. T11 menggantinya dengan `DELETE` langsung pada baris alokasi. Tes tersebut membuktikan ketiadaan FK, tetapi tetap lulus jika jalur hapus draft ikut menghapus audit.
  fix: Pertahankan uji FK di T11. Tambahkan verifikasi melalui jalur hapus draft yang sudah tersedia di staging dan buktikan alokasinya hilang sementara baris audit tetap ada.

- id: P1-R1-F11
  severity: medium
  rule: BR1, BR7, L174, L268
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:67
  evidence: T19 memeriksa JSON PO dan kedua kolom alokasi, tetapi tidak menetapkan asersi pada pembaca reservasi WO. AC1 mewajibkan reservasi 100 PCS, dan AC12–AC15 menetapkan sisa reservasi spesifik. Tes dapat lulus jika penulis menyimpan 100 PCS dengan benar tetapi pembaca masih menghitung 200 PCS. T79 sumber memeriksa pembaca batas WO setelah cancel (`rec-plan.md:394`, `:455`).
  fix: Tambahkan asersi melalui pembaca reservasi staging setelah PATCH. Buktikan 100 PCS untuk AC1, 0 untuk AC12, serta 0,17, 0,10, dan 0,08 kg untuk AC13–AC15. Cantumkan setiap pembaca yang perlu diperbaiki beserta berkas tes dan pemiliknya.

- id: P1-R1-F12
  severity: medium
  rule: RA2, BR8, L009
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:147
  evidence: M9-2 dan M10-9 menghapus `orderBy` dan mengasumsikan ID lebih besar akan muncul dahulu. Urutan insert terbalik tidak menjamin hasil itu. Query tanpa `ORDER BY` masih dapat mengembalikan ID kecil dahulu, sehingga kedua mutasi dapat lulus.
  fix: Verifikasi bentuk query pada kedua jalur. Gunakan fixture seri `created_at` dan mutasi deterministik yang membalik pengurutan ID untuk membuktikan efek urutan pada detail dan pembatalan.

- id: P1-R1-F13
  severity: medium
  rule: D04, D09, T09, R28
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:58
  evidence: `data.md:70–73` meminta kedua nilai alokasi ditulis dalam satu statement. Implementasi awal memakai dua UPDATE batch dengan `Prisma.sql` dan `Prisma.join` (`po.service.ts:1695–1718`). T10 tidak menetapkan bahwa perubahan mempertahankan UPDATE batch alokasi. T9 juga tidak memverifikasi bentuk pembacaan untuk satu dan banyak baris sebagaimana diwajibkan `testing-policy.md:15`. Tes hasil yang tercantum dapat lulus jika kueri dipindah ke loop.
  fix: Tetapkan satu UPDATE batch alokasi yang menulis kedua kolom, dengan SQL berparameter dan timestamp UTC. Tambahkan verifikasi bahwa bentuk baca detail dan tulis cancel tetap batch untuk satu maupun banyak baris.

- id: P1-R1-F14
  severity: medium
  rule: L143, L215
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:79
  evidence: Header dan N1 masih menyebut Standard atau menunda keputusan hingga start bundle, sedangkan L143 menetapkan Full untuk bugfix lintas API dan web. Plan juga tidak menetapkan grup peluncuran tersendiri untuk T10, T11, dan T12 sebagaimana O6 (`orchestrator/SKILL.md:157–164`). T10 sendiri menggabungkan cancel, amend, lock helper, audit pembaca, dan pengujian terkait.
  fix: Tetapkan Full pada header dan N1. Pisahkan pekerjaan backend besar menjadi tugas yang dapat diluncurkan sendiri, lalu catat urutan peluncuran dan checkpoint setelah tugas terakhir.

- id: P1-R1-F15
  severity: medium
  rule: O7, D14
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:43
  evidence: T13 memeriksa security dari Fork SHA, setelah migrasi T5/T6. Plan menempatkan satu-satunya verifikasi penuh di `branch-finish`, sesudah QA. O7 mewajibkan baseline API/web, parity ketat, dan bukti security dari merge base PR sebelum CODE branch review (`orchestrator/SKILL.md:181–196`). Urutan saat ini memungkinkan migrasi melewati CODE branch review tanpa bukti baseline tersebut.
  fix: Jadwalkan baseline O7 setelah integrasi dan commit records, sebelum CODE branch review. Jadwalkan QA setelah CODE branch `APPROVED`. Gunakan ulang bukti baseline di `branch-finish` saat perubahan berikutnya memenuhi syarat.

- id: P1-R1-F16
  severity: low
  rule: BR12, Q-R23b
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:69
  evidence: “No stored value changes for those lines” dapat dibaca sebagai larangan memperbaiki alokasi pada baris yang kapasitas manualnya negatif. Contohnya, `manual_qty = 1`, pembatalan baris 3, dan total pembatalan alokasi 1 memberi kapasitas `1 − (3 − 1) = −1`. Pada rasio 100, Q40 tetap mewajibkan perbaikan nilai alokasi dari 1 ke 100 PCS selama kapasitas alokasinya cukup.
  fix: Nyatakan bahwa temuan kapasitas manual negatif hanya dilaporkan dan tidak memicu perubahan data. Tegaskan bahwa konversi item-unit Q40 tetap berlaku pada alokasi yang memenuhi kondisi migrasi.

Coverage: Saya memeriksa PLAN P1 untuk `7a5685d4e3`, khususnya T5–T14, bukti terkait di T19–T21, N3/N10/N17/N18, matriks BR/AC/AB, ownership, urutan kontrak, dan gate. Saya mencocokkan dokumen D9 dengan temuan r21–r25 serta kode staging yang relevan. Payload kosong dan kontrol parsial kasus 1, tampilan setelah 409, kepemilikan urutan alokasi, dan mutasi G11 telah dicatat. Untuk S11, cancel memakai guard versi pada PATCH yang sudah ada, tanpa posting stok, uang, atau dokumen baru.

Limitations: Review statis dan baca-saja. SHA mengikuti input review. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Isi dump produksi dan urutan lock aktual PostgreSQL belum diverifikasi saat runtime.
## Slice P2

Verdict: REVISE
Summary: [Certain] T15 memakai definisi penutupan yang berbeda dari API saat ada kuantitas yang ditahan Incoming. Tes dialog terisolasi juga melewatkan pergantian tampilan saat PO menjadi `CANCELLED`. Beberapa bukti bawaan D9 dan langkah mutasi masih perlu dilengkapi agar hasil RED dan GREEN dapat dibuktikan.

Findings:
- id: P2-R1-F1
  severity: high
  rule: BR7, BR9, RA3
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:63
  evidence: T15 menentukan penutupan dari `cancel_qty == open_qty`. `po.service.ts:216,247` mengirim `coverage.open_qty`, sedangkan `po.service.ts:1645–1658` membatasi pembatalan dengan `arrivalRoomQty`. Menurut `apps/api/src/lib/purchase-coverage/coverage.ts:243–248`, jika Open 10, Incoming aktif 3, dan kuantitas belum dihitung 0, batas API adalah `10 − 3 − 0 = 7`. Checkbox T15 menargetkan 10 dan mendapat 422. Jika pengguna memasukkan 7, dialog juga tidak mengirim split kosong walaupun API menganggapnya penutupan.
  fix: Pakai satu nilai sisa yang dapat dibatalkan untuk checkbox, deteksi penutupan, dan API. Tambahkan fixture Incoming yang membuktikan room 7, payload kosong, dan respons sukses.

- id: P2-R1-F2
  severity: high
  rule: AC23, DS-M07, L217
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:68
  evidence: T20 memasang `CancelDialog` secara langsung. Di halaman produksi, `po-detail.tsx:335,355–359` mengganti seluruh `PurchaseOrderActiveDetail` dengan `PurchaseOrderCancelledSummary` saat data menjadi `CANCELLED` dan slot kosong. T15 menempatkan `po-detail.tsx` dalam audit pembaca saja. Pada kasus 1, pembatalan 2 ROLL menyisakan `2 − 2 = 0`. Reload 409 dapat melepas dialog sebelum jumlah yang dijanjikan AC23 tampil. Ringkasan terminal juga tidak memiliki kolom `Dibatalkan` dan `Open` yang disebut `ui.md:82`.
  fix: Beri T15 kepemilikan atas integrasi dialog dengan halaman PO. Pertahankan tampilan pemulihan ketika cache beralih ke `CANCELLED`. Uji melalui halaman PO yang menerima data baru. Tetapkan bukti sukses biasa pada layar yang benar-benar bertahan setelah dialog ditutup.

- id: P2-R1-F3
  severity: medium
  rule: BR9, RA3, FF04
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:63
  evidence: T15 memakai kesetaraan kuantitas, tetapi `cancel-dialog.tsx:122–127` menjumlahkan bucket dengan `Number`. Untuk Open 0,30 dengan bucket 0,10 dan 0,20, hasilnya `0.30000000000000004`. Hasil itu tidak sama dengan `0.3` dan gagal melewati `PurchaseQuantitySchema` di `po.schema.ts:27–28`, karena `decimal.ts:3–4` membandingkan hasil pembulatan secara ketat.
  fix: Normalisasi kuantitas ke skala dua desimal pada batas form sebelum membandingkan dan membuat payload. Uji kedua jalur input dengan split 0,10 dan 0,20.

- id: P2-R1-F4
  severity: medium
  rule: FF01, FF02, RA3, L009
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:63
  evidence: T15 menetapkan parsing payload bersama, tetapi resolver yang disentuh masih menduplikasi field request dalam `cancel-dialog.tsx:21–50`. Selain itu, T64 sumber secara eksplisit menguji respons API lama dan pembatalan parsial dengan bucket alokasi nol. T15 menyebut kedua perilaku tersebut tanpa menetapkan asersinya. Semua kasus parsial N17 memiliki satu bucket alokasi yang positif. Pada M15-2, entri nol yang dibiarkan sebelum `.parse()` memicu validasi minimum 0,01, sehingga asersi “body holds a 0 entry” tidak tercapai pada panggilan API.
  fix: Turunkan schema form dari kontrak bersama dengan penyesuaian untuk nilai nol. Uji respons lama tanpa `active_line_qty` dan kasus parsial dengan satu bucket positif serta satu bucket nol. Untuk M15-2, buktikan bahwa mutasi menggagalkan pengiriman yang seharusnya berhasil.

- id: P2-R1-F5
  severity: medium
  rule: BR11, DS-M07, FQ07, L009
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:190
  evidence: M20-4 hanya menghapus reload di hook. `use.po.ts:607–608` dan `cancel-dialog.tsx:199–208` memiliki jalur reload terpisah. Jika jalur dialog tetap dipakai untuk menampilkan nilai baru, penghapusan reload hook dapat tetap menghasilkan GET dan tampilan yang benar. T15 juga belum membuktikan jalur tombol “Periksa Data” atau kegagalan refresh setelah sukses yang dijanjikan `ui.md:71,108`.
  fix: Tetapkan satu pemilik reload 409 dan mutasikan jalur yang memberi data kepada dialog. Asersikan GET yang tepat dan nilai hasil reload. Tambahkan bukti untuk “Periksa Data” dan untuk sukses yang diikuti refresh gagal, termasuk peringatan pada halaman yang bertahan.

- id: P2-R1-F6
  severity: medium
  rule: BR5, RA3, L009, L268
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:179
  evidence: M15-1 menargetkan `distributeAllocationFirst`, tetapi mengharapkan perubahan label room. Distributor dan label berada di jalur berbeda pada `cancel-dialog.tsx:59–69,246–259`. M15-1 dan M20-1 juga menyebut penggunaan `active_qty` langsung, sementara nilai RED 0,99 dan 3 berasal dari konversi `0,33 × 3` dan `0,01 × 300`. N17 menetapkan body penutupan kosong, sementara T20 menyuruh penguji mengambil input bucket dari fixture tanpa mendefinisikan ekspektasi form yang terpisah.
  fix: Simpan ekspektasi room dan split form terpisah dari payload. Untuk kasus 5, tetapkan tiga bucket alokasi 0, input Manual 0,02, dan body dengan split kosong. Mutasikan sumber room yang dipakai label dan distributor, atau uji kedua jalur secara terpisah dengan nilai RED yang sesuai.

- id: P2-R1-F7
  severity: medium
  rule: L268, backend-testing
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:67
  evidence: T19 meminta kesetaraan seluruh JSON mentah dan hanya mengecualikan waktu. Helper yang dirujuk membuat tag PO acak dan menetapkan rasio 1/1 serta `manual_qty = ordered_qty` di `po-item-qc.fixture.ts:43–66`. Helper penerimaan membuat slug acak dan mengambil nomor urut di `:79–91`. Mapper memasukkan slug dan nomor penerimaan ke respons di `purchase-order.mapper.shared.ts:306–309`. Menyamakan slug PO, ID WO, dan versi saja masih menyisakan nilai nondeterministik pada kasus 6 dan 7.
  fix: Tetapkan seed yang mengontrol identitas PO, baris, dan penerimaan beserta rasio, bagian manual, dan versi. Jika identitas tertentu dinormalisasi, sebutkan field-nya. Tetap periksa status PATCH dan ketiadaan `cancelled_line_qty` pada respons mentah PATCH serta GET.

- id: P2-R1-F8
  severity: medium
  rule: AC23f, AC23g, D11
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:67
  evidence: T79 sumber membuktikan floor WO setelah pembatalan. Plan cabang ini tidak memetakan bukti lintas jalur itu atau menjelaskan penundaannya. Dengan alokasi 200 PCS dan pembatalan 1 ROLL pada rasio 100, floor harus `200 − 100 = 100 PCS`. Endpoint `saveWorkOrder` di staging masih mengembalikan `WORK_ORDER_HAS_PURCHASE_ALLOCATIONS` saat ada alokasi (`rm-forecast.service.ts:289–291`), sehingga mutasi M79-2 bergantung pada Recommendation. Untuk AC23g, T11 mengganti bukti `deleteDraft` dan M77-8 dengan `DELETE` langsung dan mutasi FK. Tes SQL itu tidak mendeteksi penghapusan audit eksplisit dari service.
  fix: Buktikan floor 100 PCS lewat pembaca reservasi yang tersedia di staging. Catat bahwa tes save dan M79-2 tetap berada di Recommendation. Pertahankan bukti audit melalui delete draft staging dan mutasinya, atau catat alasan penggantian bukti pada tabel carry-over.

- id: P2-R1-F9
  severity: medium
  rule: BR8, RA2, L009
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:147
  evidence: M9-2 dan M10-9 menghapus `orderBy` lalu mengharapkan ID lebih besar menang. Query tanpa `ORDER BY` tidak menjamin urutan insert. Fixture reverse insert masih bisa menghasilkan ID lebih kecil dahulu pada kedua query, sehingga mutasi lolos.
  fix: Balik tie-breaker `id` menjadi menurun saat `created_at` sama. Buktikan bahwa urutan GET berubah dan alokasi yang menerima pembatalan juga berubah.

- id: P2-R1-F10
  severity: medium
  rule: BR3, BR4, BR7, L009
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:148
  evidence: M10-2 mengharapkan RED pada pembatalan ketiga AC3. Pada saat itu `3 − 2 = 1 ROLL` tersisa, sehingga permintaan 1 ROLL masuk jalur penutupan dan RA1 dapat langsung menyimpan 2,00 kg. Penyimpangan mutasi sudah muncul pada langkah kedua, yaitu `0,67 + 0,67 = 1,34` dibanding `half_up2(4/3) = 1,33`. Untuk M10-1, bila fixture 1 kg memakai baris 3 ROLL, sisa setelah 2,99 hanya 0,01. Permintaan 0,02 ditolak oleh batas baris sebelum pembanding alokasi dijalankan.
  fix: Tetapkan RED penjumlahan bertahap pada langkah kedua untuk tes route dan pada input eksplisit untuk golden. Untuk pembanding eksak, isolasi helper atau gunakan baris 3,02 ROLL dengan bagian manual 0,02, sehingga sisa 0,03 membuat pembatalan 0,02 tetap parsial.

- id: P2-R1-F11
  severity: medium
  rule: BR6, BR7, BR10, RA4, L009
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:173
  evidence: M12-5 menyebut kapasitas berdasarkan nilai eksak. Jika mutasi hanya membuang `max` dengan nilai tersimpan, `ceil₂(0,005) = 0,01` masih memberi kapasitas 0 pada tiap alokasi G10. M12-9 mengharapkan penutupan 150 PCS ditolak oleh penghapusan floor manual, tetapi penutupan melewati guard parsial. M10-8 dan M19-3 belum menyebut bahwa batas harus dikenakan pada split turunan server. Split request AC12 kosong, sehingga pemeriksaan per entri request dapat lolos tanpa menjalankan pembanding.
  fix: Tulis M12-5 sebagai penggantian batas minimum dengan nilai eksak tanpa `ceil`, yang memberi total kapasitas `3 × (0,01 − 0,005) = 0,015 kg` untuk cut 0,01 kg. Gunakan pembatalan parsial 100 PCS sebagai RED M12-9. Terapkan mutasi batas penutupan pada split hasil derivasi dan asersikan bahwa kapasitas nol tidak dapat menampung 0,02.

- id: P2-R1-F12
  severity: medium
  rule: BR12, D03, L009
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:59
  evidence: T44 sumber meminta mutasi rollback tersendiri. M11-1–M11-5 menguji konversi, pembanding, `RAISE`, insert audit, dan FK. Semuanya bisa RED tanpa membuktikan bahwa perubahan yang sudah dilakukan ikut dibatalkan saat migrasi gagal. T11 juga hanya mendefinisikan override SQL untuk migrasi 2, sementara M11-5 memerlukan salinan migrasi 1.
  fix: Tetapkan uji rollback dengan kegagalan setelah penulisan pada fixture campuran dan periksa bahwa perubahan serta audit ikut dibatalkan. Definisikan cara menjalankan mutasi rollback dan override SQL terpisah untuk migrasi 1.

- id: P2-R1-F13
  severity: medium
  rule: BR12, Q-R23b
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:69
  evidence: T21 meminta row count dan menyatakan “No stored value changes for those lines.” Data model menyebut satu audit per alokasi yang berubah, tetapi prosedur migrasi mengaudit setiap baris yang memenuhi syarat (`data.md:46,105–113`). Alokasi 0,02 dengan nilai lama 0,01 pada rasio 11/10 memenuhi syarat. Nilai eksaknya 0,011 dan kembali tersimpan 0,01 setelah pembulatan. Baris itu masuk hitungan proses dan audit meski nilainya sama. Redaksi tentang baris manual negatif juga dapat terbaca sebagai pengecualian dari perbaikan BR12.
  fix: Catat jumlah baris memenuhi syarat, jumlah audit, dan jumlah nilai yang berubah dengan definisi masing-masing. Verifikasi bahwa laporan kapasitas negatif hanya membaca data dan tidak mengoreksi bagian manual. Tetap masukkan alokasi yang memenuhi syarat ke migrasi BR12.

- id: P2-R1-F14
  severity: medium
  rule: L009, L479, flow §7
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:136
  evidence: N18 sumber menetapkan bahwa scratch copy harus memuat tes dan fixture baru sebelum mutasi dijalankan (`rec-plan.md:327–337`). N18 cabang hanya menyebut worktree dari SHA yang diuji. Pada T19 dan T20, berkas tes baru belum ada pada SHA hasil merge T18. Ledger juga hanya menyediakan tabel umum pada baris 258–264, walaupun T13, T16, dan N18 memerintahkan penulisan ke tabel trek.
  fix: Tetapkan bahwa scratch copy memuat perubahan task termasuk tes dan fixture, atau jalankan mutasi dari commit yang sudah memuatnya. Buktikan GREEN sebelum mutasi dan setelah pemulihan. Sediakan tabel ledger BE, FE, dan integrasi beserta pemiliknya.

- id: P2-R1-F15
  severity: medium
  rule: L143, flow §2 dan §7
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:79
  evidence: Header menetapkan Standard, sementara N1 menunda keputusan tier hingga start bundle. `feature-plan/SKILL.md:57` menetapkan Full untuk bugfix lintas API dan web. `docs/ai-development-flow.md:185–186` memberi Full review DESIGN dan PLAN terpisah, sehingga keputusan setelah PLAN dapat melewatkan gate sebelumnya. Baris PRD masih `ready / ARC` meski rencana menyebut desain lengkap. Status `designed` mensyaratkan DESIGN selesai pada Full (`docs/prd/README.md:22–24`).
  fix: Tetapkan Full di header dan N1. Catat bukti DESIGN yang berlaku untuk cabang ini dan putaran PLAN dengan urutan Full. Selaraskan PRD menjadi `designed / ARC` setelah DESIGN selesai dan `designed / USER` saat start bundle diminta. Tetapkan T22 ke `qa / QA` pada hand-off.

- id: P2-R1-F16
  severity: medium
  rule: QA black box, FQ06
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:72
  evidence: T24 mewajibkan black-box untuk AC1–AC25. AC5 menguji helper tanpa rasio, tetapi PO detail menolak baris RM lama dan baris item wajib memiliki rasio (`po.service.ts:186–219`, `20261214140000_po_qc_item_key/migration.sql:85`). AC21 juga menetapkan skenario helper. T24 tidak menjelaskan bagaimana QA menilai kedua baris itu melalui antarmuka publik atau bagaimana mencatat bukti UI ketika izin browser belum diberikan.
  fix: Petakan AC internal ke bukti helper dengan alasan yang dicatat pada laporan QA. Bedakan pemeriksaan API, komponen, dan browser. Pertahankan persetujuan pengguna sebelum menjalankan browser.

- id: P2-R1-F17
  severity: low
  rule: Ownership, T13
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:230
  evidence: Ownership menyebut “four test and fixture files”, sedangkan T19 dan T20 menambah tiga berkas. File keempat yang dirujuk T19 adalah `po-item-qc.fixture.ts` dan berstatus baca-saja. T17 juga menyebut berkas review FE tanpa baris ledger per putaran yang diwajibkan `review-loop.md:103–107`.
  fix: Cantumkan tiga berkas yang boleh ditulis, pisahkan fixture baca-saja, dan samakan bukti hand-off FE dengan BE.

Coverage: Saya memeriksa lima dokumen modul, rencana T1–T27 dengan fokus T15 dan T19–T27, N17–N18, golden G1–G15, Execution Context, ledger, Ownership, dan baris PRD. Saya mencocokkan carry-over T6–T8, T15, T43–T46, T64, T79–T81, T92, dan disposisi r21–r25 dengan kode API, schema bersama, dan alur UI staging. Roster mencatat Claude Opus sebagai executor, Codex sebagai reviewer, Orca sebagai transport koordinasi, serta merge D9 sebelum Recommendation.

Limitations: Review statis pada checkout yang diberikan. SHA dan base mengikuti input review. Tes, mutasi, gate, browser, dan rehearsal tidak dijalankan. Dump produksi belum tersedia untuk memverifikasi jumlah baris. `bun run team:whoami` memanggil Git secara internal dan gagal membaca `origin/staging`. Tidak ada perubahan berkas.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding is ACCEPTED. Duplicates share one fix.
User decision (2026-12-24), asked because the close rule did not cover it:
- Q-D9-1 close with an active Incoming (D1-R1-F2, P1-R1-F1, P2-R1-F1): "Close only without Incoming". A close (cancel of the
  whole open remainder) is allowed only when the line has no active Incoming and no receipt that is not yet counted. Otherwise
  the "Batalkan sisa" checkbox shows the reason (finish or cancel the Incoming first; DS: no control without a reason) and the
  server refuses a close with 422 before any write. A partial cancel inside the free room (open − Incoming − uncounted) works.
Orchestrator (ARC) decisions:
- The lockPurchaseOrder order change (supplier before PO) serves the Recommendation lock order, not D9. D9 drops it; the D9
  cancel keeps the staging lock order. Recommendation T32 owns it.
- An allocation whose stored `cancelled_qty` equals `allocated_qty` is closed: `active_qty` 0, `active_line_qty` 0, and no
  later cancel or amend charges it, whatever `cancelled_line_qty` holds.
Directions labels: DA1–DA11

Directions:
- DA1 Close rule (Q-D9-1): write it in README (BR + AC with a positive and a negative example), flow.md, api.md (the 422 code and
  message), ui.md (the checkbox reason). T10 and T15 implement and test it; T19 and T20 prove it on the route and the dialog.
- DA2 Closed allocation (D1-R1-F1, P1-R1-F2): write the closed rule above in BR, flow.md, data.md (every reader). Test two
  closes in sequence and a partial cancel whose rounded total reaches `allocated_qty`; assert both columns and the WO reservation.
- DA3 Lock order (D1-R1-F4, P1-R1-F3): remove the lockPurchaseOrder change, its race R1 part, and the QC exclusion text from
  this branch. State that the cancel keeps the staging lock order.
- DA4 Cancel dialog (D1-R1-F3, D1-R1-F8, P2-R1-F2 to P2-R1-F6): sum the buckets in integer cents or with the shared decimal
  helper (0.10 + 0.20 = 0.30 test); T15 owns the dialog integration with the PO page, including the switch to the CANCELLED
  summary, and the success proof on the screen that stays; the request type comes from @erp/shared only; test the old API
  response and a partial cancel with zero allocation buckets; cover both reload paths (`use.po.ts:607-608`,
  `cancel-dialog.tsx:199-208`) and the "Periksa Data" path; name the source of the manual remainder in api.md; each mutation row
  targets the code path that its RED value comes from.
- DA5 Old PO with `rm_id` (D1-R1-F5): the cancel refuses it before any write with the existing not-found answer; test it.
- DA6 Migration (D1-R1-F6, D1-R1-F12, P1-R1-F9, P1-R1-F10, P1-R1-F16, P2-R1-F12, P2-R1-F13): put the column, the backfill,
  the repair, and the audit table in ONE migration (one transaction), sorting after 20261214140000_po_qc_item_key and before
  20261230000000 (the Recommendation migrations); the runbook stops the API and the worker before it. AC25 uses values the old
  CHECK accepts. Audit only rows whose value changes. Lines with a negative manual part are repaired like any other line; only the
  manual part stays as stored. Prove the audit survives a draft delete through the application path. Add a rollback mutation
  (the failure after a write leaves no change).
- DA7 Amend precision (D1-R1-F7, P1-R1-F8): the cut left after the manual part must be storable in the item unit at 2 decimals
  (whole for an FG item), else 422 before any write; fix M10-16 so it goes RED with the real loop.
- DA8 Examples and mutations (D1-R1-F9, D1-R1-F13, P1-R1-F6, P1-R1-F7, P1-R1-F12, P2-R1-F9, P2-R1-F10, P2-R1-F11): recompute
  AC2, AC3, AC4, AC16, AC17, AB6 so each reaches the rule it names; M12-9 expects only the partial 100 PCS case to fail; the
  order mutations reverse the ORDER BY instead of removing it; M10-2 targets the second step.
- DA9 Readers and writers (D1-R1-F10, P1-R1-F4, P1-R1-F11, P1-R1-F13, P2-R1-F8): add `fetchReservedByWorkOrder`,
  `assertWorkOrderCommitment` (`po.service.ts:960-979, 1300-1314`), the mapper (`purchase-order.mapper.shared.ts:295-303`), and
  the deleted-draft snapshot (`deleted-draft.service.ts:90-108`); add the ratio to the locked line projection
  (`purchase-order.shared.ts:752-765, 841-855`); keep one batch UPDATE for both columns (`po.service.ts:1695-1718`) and test
  the read shape for one and many lines; T19 asserts the WO reservation readers after each case; state that the WO floor proof
  on staging is the reservation reader (saveWorkOrder still refuses a WO with allocations).
- DA10 Races (D1-R1-F11, P1-R1-F5): AB7 says the second writer gets 409 or 422 by its own check order; R1 and R2 prove the wait
  through pg_locks before the probe and use the real amend path.
- DA11 Process (P1-R1-F14, P1-R1-F15, P2-R1-F7, P2-R1-F14 to P2-R1-F17, D1-R1-F14, D1-R1-F15): tier Full in the header and N1;
  launch groups with one large backend task per launch (split T10); the O7 baseline (backend-verify, frontend-verify, parity
  --strict, security from the merge base) before the CODE branch review; N18 scratch copies hold the new tests and fixtures; one
  ledger table per track and per review loop; QA proves AC5 and AC21 by service evidence; T19 compares JSON without random slugs
  and numbers; the route answers 403 before validation; drop the Recommendation rule text from README impact (keep the inventory
  file name); fix the Ownership file count.
- PS Rerun a consistency sweep: every BR and AC maps to a task; every finding id above appears in a plan note.
