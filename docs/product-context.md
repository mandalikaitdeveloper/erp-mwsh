# ERP Product Context

Dokumen ini adalah konteks produk dan domain kanonis untuk ERP. Baca sebelum
merancang, menspesifikasikan, merencanakan, atau mengimplementasikan perubahan
yang menyentuh domain produk. Konvensi teknis tetap menjadi otoritas untuk
detail implementasi; dokumen ini menetapkan identitas produk, vocabulary, dan
batas lintas domain yang harus dipertahankan.

## Product Identity And Deployment Scope

ERP adalah platform operasional bisnis. Ia tidak memiliki organisasi, brand,
atau tenant bawaan. Mandalika, Flamboyan, dan Performance adalah contoh
deployment atau organisasi yang dapat menggunakan ERP, bukan identitas produk,
scope otorisasi, atau data yang boleh di-hard-code.

Setiap perubahan yang menambah batas organisasi, kepemilikan data, atau isolasi
antar deployment harus mengunci model dan mekanisme otorisasinya dalam spec
tersendiri. Jangan mengasumsikan model multi-tenant hanya dari nama deployment,
dan jangan mengklaim isolasi data lintas organisasi sebelum kontrak, schema,
middleware, dan test yang relevan tersedia.

## Domain Vocabulary

| Term | Meaning |
| --- | --- |
| ERP | Platform produk operasional bisnis yang didefinisikan dokumen ini. |
| Deployment / organization | Instalasi atau organisasi yang menggunakan ERP; bukan brand atau tenant bawaan aplikasi. |
| Master data | Data referensi bisnis yang dipakai lintas workflow, seperti produk/material dan unit terkait. |
| FG (finished goods) | Barang jadi yang dikelola oleh domain inventory. |
| RM (raw materials) | Bahan baku yang dikelola oleh domain inventory dan purchase. |
| Item | Satu barang dengan satu tipe, FG atau RM, di modul `item` (`docs/modules/item/`). Menggantikan master FG dan RM lama. S12b menghapus kode master lama; tabel lamanya tetap di database sebagai riwayat beku. |
| Tipe item (item type) | FG atau RM; ditetapkan saat item dibuat dan tidak bisa diubah. |
| SKU | Kode unik satu item, lintas FG dan RM, termasuk item di Sampah; tidak bisa diubah setelah dibuat. (Catatan riwayat: migrasi S12 memberi SKU = kode FG atau barcode RM milik master lama, dan satu "paired RM" digabung ke item FG dengan SKU yang sama. Istilah master lama itu sudah dihapus.) |
| Produksi (production) | Domain target untuk resep (BOM) dan, kelak, proses produksi. Modul pertamanya `production` dengan menu grup "Produksi" → "Resep (BOM)" (slice S3a-1 diimplementasikan di branch `feature/item-recipe`, QA belum selesai, belum di `staging`; `docs/modules/production/recipe/`). Hanya BOM yang ada; belum ada fitur produksi lain. |
| Resep (BOM) | Daftar bahan satu item FG dengan kuantitas per baris dan flag "use size calc". Resep item ada di modul `production`; resep FG lama di `forecast/recipe` tetap berjalan selama transisi. |
| Bahan (komponen resep) | Istilah UI untuk satu baris resep (di kode: component). Bahan adalah item RM, atau item FG yang bisa dibeli (setting "Rencanakan Pembelian" aktif). Kolom CSV-nya `RM SKU`: "bahan dengan peran RM". |
| Warehouse | Lokasi atau domain pengelolaan persediaan gudang. |
| Transfer Stok | Dokumen pemindahan stok RM atau FG dari satu Warehouse ke Warehouse lain: draft, packing list, siapkan, persetujuan, kirim, terima, selisih (`docs/modules/warehouse/transfer/`). |
| Dalam Perjalanan | Gudang sistem (`stock_role` `IN_TRANSIT`) yang menampung stok antara Kirim dan Terima; tidak bisa dipilih atau diubah user (ADR 0009). |
| Gudang Utama RM | Tanda satu Warehouse `STANDARD` bertipe RM sebagai tujuan barang RM dari Purchase. Hanya satu pemegang; diatur di Detail Gudang (`docs/modules/warehouse/supply/`). Status: implemented (S4-2a). |
| Gudang Utama FG | Tanda satu Warehouse `STANDARD` bertipe FG sebagai tujuan barang FG dari Purchase dan keluaran produksi. Hanya satu pemegang; diatur di Detail Gudang. Status: implemented (S4-2a). |
| Priority | Tanda satu Work Order RM: `PRIORITY` atau `NON_PRIORITY` (bawaan `NON_PRIORITY`, mulai lagi tiap bulan). PPIC mengisinya sebelum Ajukan. Pilihan Pisah pada Approve memakai Priority untuk memisahkan Draft PO (`docs/modules/forecast/recommendation-approval/`). Tanda yang sama ada juga pada satu baris PO manual (bawaan `NON_PRIORITY`): Purchase mengisinya selama PO berstatus `DRAFT`. Baris dengan alokasi Work Order tidak menerima Priority manual; Priority-nya mengikuti Work Order. Badge PO: "Priority", "Non-Priority", atau "Mixed Priority" (`docs/modules/purchase/draft-po-management/`, BR4, BR19). Status: planned (Work Order); implemented (baris PO manual, PU1). |
| Draft gabungan | Draft PO hasil Gabung Draft: draft utama yang dipilih Purchase menerima semua baris draft lain dari satu supplier dan satu currency. Draft lain dihapus dan tercatat di "Draft Logs" dengan catatan "Digabung ke <draft utama>". Setiap baris tetap memegang Work Order, periode, dan Priority-nya (`docs/modules/purchase/draft-flexibility/`, BR7, BR8). Status: implemented di branch PU2, QA belum selesai. |
| Gabung Priority | Gabung Draft dari draft "Priority" dan draft "Non-Priority" satu supplier; hasilnya draft "Mixed Priority". Priority setiap baris tidak berubah (`docs/modules/purchase/draft-flexibility/`, BR13). Status: implemented di branch PU2, QA belum selesai. |
| Ubah Supplier | Panel samping untuk memindahkan item satu Draft PO, seluruhnya atau sebagian qty, ke draft lain dari supplier yang sama atau supplier lain. Satu simpan punya satu draft tujuan, baru atau yang sudah ada. Total per Work Order tidak berubah. Panel ini menggantikan halaman "Ganti Supplier" dan "Pisah Draft" (`docs/modules/purchase/draft-move-panel/`). Status: implemented, QA belum selesai. |
| Pisah Priority | Pemisahan menurut Priority pada draft "Mixed Priority": draft asal menyimpan baris `PRIORITY`, satu draft baru menerima baris `NON_PRIORITY` (`docs/modules/purchase/draft-flexibility/`, BR13). Status: implemented di branch PU2, QA belum selesai. |
| Manager Supply Chain | Pemegang tanda tangan level 2 (APPROVER) pada satu unit Recommendation. Manager SC menyetujui unit yang PPIC ajukan; Approve membuat Draft PO otomatis. Status: planned. |
| Confirmed Empty | Tahap satu unit Recommendation tanpa Work Order dengan qty di atas 0 yang Manager SC konfirmasi kosong, tanpa Ajukan dari PPIC. Unit ini tidak membuat Draft PO. Status: planned. |
| Gudang QC | Satu-satunya Warehouse berperan `QC_INCOMING`. Item PO masuk ke sini saat "Terima Fisik" dan tinggal di sini sampai Penyerahan (GOOD) atau keluar lewat pemusnahan, "Lepas ke Good", atau penyelesaian pinjaman (REJECT). Stok GOOD di sini masuk total stok tetapi tidak pernah Tersedia (`docs/modules/purchase/po-qc-items/`). Status: implemented (S4-2a, S4-2b). |
| Penyerahan | Dokumen QC yang memindahkan GOOD lot item dari Gudang QC ke Gudang Utama RM atau FG tujuannya, satu langkah "Ajukan" tanpa persetujuan. Draf dibuat sistem setelah keputusan GOOD; bisa dibalik satu kali dengan alasan ("Balik"). Status: implemented (S4-2b). |
| Lepas ke Good | Posting QC yang memindahkan REJECT ke GOOD di Gudang QC untuk barang pinjaman yang sudah kembali dan lolos pemeriksaan. Status: planned (S4-2c). |
| Selisih | Jumlah terkirim yang belum diterima, dikembalikan, atau dicatat hilang pada satu baris Transfer Stok. |
| Peran Gudang | Preset izin Transfer Stok dan Stock Opname per Jabatan di editor Role: "Lihat saja", "Staf Gudang", "Kepala Gudang", atau "Kustom". Preset hanya memilih key; cakupan gudang tetap dari panel "Gudang" (`docs/modules/warehouse/ux-flow/`). |
| Perlu Tindakan Saya | Tab pertama Transfer Stok dan Stock Opname: dokumen yang langkah berikutnya bisa diambil user sekarang (key, cakupan gudang, aturan aktor). Jumlahnya tampil sebagai badge menu (`docs/modules/warehouse/ux-flow/`). |
| Menunggu | Kartu di detail Transfer Stok dan Stock Opname yang menyebut langkah berikutnya, Peran Gudang yang mengambilnya, dan gudangnya; tombol tampil bila user bisa bertindak, selain itu alasannya (`docs/modules/warehouse/ux-flow/`). |
| Dipasok dari | Relasi master antar Warehouse: Warehouse B "dipasok dari" Warehouse A. Sisi A menyebutnya "Gudang yang Dipasok". Tujuan Transfer Stok wajib dipasok dari gudang asal. Relasi ini terpisah dari pasokan Outlet (`docs/modules/warehouse/supply/`). Hanya sisi gudang pemasok ("Gudang yang Dipasok") yang mengubahnya. Pasokan Outlet ("Outlet yang Disuplai") juga diatur di Detail Gudang; Outlet baru memilih satu "Gudang Pemasok Utama" (`docs/modules/warehouse/ux-flow/`). |
| Outlet | Unit/lokasi operasional yang memiliki domain tersendiri. |
| Supplier | Pihak pemasok yang digunakan oleh proses purchase. |
| Purchase order (PO) | Dokumen/proses pembelian dengan aturan bisnis kanonis di dokumentasi purchase. |
| Dokumen PO TTD CSCO | Dokumen PO yang ditandatangani CSCO di atas kertas (PDF, JPG, atau PNG, maksimal 50 MB). Approver PO melampirkannya di dialog Setujui PO; tanpa dokumen, PO tidak bisa menjadi Ordered. Satu dokumen aktif per PO: milik persetujuan terakhir; dokumen lama tetap bisa dibaca. Status: implemented (PU3, `docs/modules/purchase/transaction-control/`). |
| PO Revision (Rev n) | Perubahan PO setelah Ordered dengan alasan, nomor revisi (Rev 1, Rev 2, …), snapshot sebelum perubahan, dan tampilan perbandingan. Perubahan harga, qty, satuan, mata uang, kurs, biaya, PPN, tanggal PO, atau nomor PO menunggu persetujuan Approver PO dengan dokumen TTD CSCO baru; PO berjalan di revisi lama sampai itu. Status: implemented (PU3). |
| Kembalikan WO ke PPIC | Aksi Staff Purchase pada Draft PO: satu atau beberapa WO dikembalikan ke PPIC dengan alasan. Hanya alokasi WO itu yang keluar dari draft; WO lain tetap. Draft yang kosong dihapus dengan audit. Status: implemented (PU3). |
| Split PO (A/B) | Pemisahan PO Ordered menjadi PO A dan PO B dengan nomor dasar yang sama (`<nomor>-A`, `<nomor>-B`), lewat sheet "Ubah PO" dan persetujuan Approver PO. Berbeda dari "Pisah Draft" (PU2) yang hanya untuk Draft PO. Status: implemented (PU3). |
| RBAC | Kontrol akses berbasis role/position dan permission registry. |
| Activity log | Rekam jejak aktivitas aplikasi; bukan pengganti audit/business rule spesifik domain. |
| Prodev | Product development (R&D): perencanaan FG berstatus `NEW_LAUNCHING` sebelum FG punya penjualan sendiri (`docs/modules/prodev/`). |
| Aplikasi satelit (satellite app) | Aplikasi internal terpisah (repo sendiri) yang terdaftar di ERP sebagai integration client dan memakai login ERP lewat SSO. Aplikasi mendefinisikan dan memeriksa izinnya sendiri; ERP memegang daftar izinnya bila aplikasi meng-upload katalog izin aplikasi (`docs/modules/sso/README.md` BR22). |
| Katalog izin aplikasi (app permission catalog) | Daftar izin satu aplikasi satelit yang ERP simpan sebagai data, bukan kode: key, deskripsi, grup, level, dependensi. Admin memberi key-nya ke Jabatan di editor Hak Akses (BR22, BR29). |
| Manifest | File JSON dari aplikasi satelit berisi katalog izin aplikasinya; admin meng-upload-nya di bagian SSO integration client (BR24). |
| SSO | Login ke aplikasi satelit lewat ERP (OpenID Connect): ERP membuktikan identitas dan akses aplikasi; aplikasi satelit mengatur izin di dalamnya, atau menerima izinnya dari ERP (`app_permissions`). |
| DRP | Distribution Requirements Planning: aplikasi satelit pertama yang memakai SSO ERP. Izin DRP (key `drp:*`) ada di katalog izin aplikasi DRP, dan ERP mengirimnya di ID token. |
| Stok item | Satu saldo live per item, Warehouse, dan kondisi, di tabel dan ledger sendiri, tanpa kunci bulan (`docs/modules/warehouse/item-stock-live/`, ADR 0023). Histori dibaca dari ledger: Ringkasan adalah laporan mutasi per rentang bulan (Saldo Awal, Masuk, Keluar, Saldo Akhir, Tersedia), dan Kartu Stok menampilkan mutasi satu item di satu gudang dan kondisi dengan saldo berjalan. Menu "Stok Finish Goods" dan "Stok Raw Material" di grup Gudang. Mulai kosong, tanpa hubungan dengan stok FG dan RM lama, yang tetap per bulan. Status: S7a dan saldo live sudah dibangun, menunggu QA. Reject FG (S7b) direncanakan. |
| Saldo Awal | Import CSV stok pertama satu item tipe FG atau RM ke satu Warehouse `STANDARD` lewat ledger stok item. Menolak item yang sudah punya saldo atau pergerakan di Warehouse itu. Status: direncanakan (S7d). |
| Stock opname (SO) | Hitung fisik stok GOOD satu Warehouse `STANDARD` dalam satu dokumen: plan, "Mulai hitung" (snapshot dan freeze), hitungan buta, "Selesai hitung", lalu posting selisih lewat stock ledger (`docs/modules/warehouse/stock-opname/`). Outlet tidak di-SO di ERP. |
| PJ SO | Akun yang ditunjuk di plan SO; hanya PJ yang memulai, mengisi hitungan, menyelesaikan, dan memposting SO itu. PJ tidak pernah meng-approve SO-nya sendiri. |
| Plan SO | Jadwal satu SO: Gudang, tanggal jadwal, periode stok (bulan hitung atau bulan berikutnya), PJ, dan salinan toleransi. |
| Toleransi SO | Persentase selisih per item yang boleh diposting PJ tanpa approval; diatur per Warehouse (default 0 %) dan disalin ke plan saat dibuat. |
| Freeze (SO) | Sejak "Mulai hitung" sampai posting atau batal, semua posting stok lain ke Warehouse itu ditolak (409). |
| Projection (Proyeksi) | Rencana Prodev untuk satu FG Grouping New Launching: grup referensi, bulan launch, dan horizon. |
| Baris isi | Satu baris hitung QC untuk box dengan isi yang sama: "Isi per box" dan "Jumlah box fisik" (`docs/modules/qc/lot-inspection/`). Satu lot bisa punya beberapa baris isi. |
| Box dibuka | Box yang QC buka untuk memeriksa isinya. Sistem menghitungnya: ⌈√N⌉ + 1 dari N box fisik, dan naik kalau box tidak sesuai lebih banyak. |
| Baris temuan | Box dibuka yang isinya berbeda dari "Isi per box". Lot `KG` memakai berat bersih tiap box dibuka, dengan toleransi OIML R 87. |
| Box sisa | Satu box dengan sisa isi, bila Jumlah diterima bukan kelipatan "Isi per box". |
| Hasil hitung | Jumlah dari semua box menurut hitungan QC. Di Incoming, Selisih = Hasil hitung − Jumlah diterima. Di PO Delivery, Selisih = Hasil hitung − Dikirim. |
| Ada kelebihan / Ada kekurangan | Penanda untuk Purchasing per item PO, dari jumlah diterima dan hasil hitung. Di atas 110% dari jumlah pesanan bersih: "Kelebihan lebih dari 10%". |
| Baris cacat | Satu baris temuan mutu: jumlah unit cacat, alasan, dan foto. "Cacat sampel" ditemukan di sampel, "cacat sortir" saat lot disortir (`docs/modules/qc/lot-inspection/`). |
| Jumlah cacat | Jumlah cacat sampel satu uji: Uji Visual dan tiap Uji Khusus punya Jumlah cacat sendiri terhadap Ac / Re rencananya. Bila semua uji sampai Ac, ERP menyarankan "Terima". Bila satu uji saja mencapai Re, ERP menyarankan "HOLD" (`docs/modules/qc/special-test/`). |
| HOLD (lot) | Hasil keputusan yang menahan lot. QC mencetak Berita Acara (BA) HOLD dan mengunggah BA bertanda tangan. Sesudah itu lot disortir atau ditolak. QC mengisi Akar Permasalahan, Tindakan Perbaikan, Tindakan Pencegahan, dan Kesimpulan BA di ERP; isinya terkunci setelah BA bertanda tangan diunggah. Jumlah tanpa keputusan disebut "Belum diputuskan", bukan HOLD. |
| Pemeriksaan Barang Datang | Form hasil pemeriksaan satu lot (FRM-QC-02): jumlah, uji khusus, uji fisik/visual, dan status. ERP menghitung isinya dari hasil cek; QC mencetaknya untuk ditandatangani. |
| RELEASE (lot) | Lot dengan GOOD dari keputusan dan tanpa HOLD yang terbuka. Hanya lot ini yang bisa diserahkan dan punya Laporan Kualitas serta Label QC. |
| Gudang QC | Warehouse dengan peran `QC_INCOMING`. Semua barang datang menunggu di sini sejak `Terima Fisik` (`docs/modules/qc/lot-release/`). |
| Gudang Reject QC | Stok REJECT di dalam Gudang QC. Bukan Warehouse sendiri. Layar QC menyebutnya "Gudang Issue QC". |
| Issue | Kata di layar QC untuk barang reject (kondisi stok REJECT). Bukan Goods Issue, yaitu pengeluaran barang. |
| Penyerahan | Dokumen QC yang memindahkan GOOD dari Gudang QC ke satu Warehouse RM atau FG. Stok pindah saat disimpan, tanpa approval penerima. |
| Dapat diserahkan | GOOD satu lot yang masih ada di Gudang QC setelah sampel, pinjaman, dan Penyerahan sebelumnya. |
| Standar Sampling | Kumpulan versi matriks AQL bernama yang dipelihara Kepala QC di modul `qc` (`docs/modules/qc/sampling-standard/`, `docs/modules/qc/sampling-standard-simplify/`). Menu "Standar Sampling" ada di grup sidebar "QC Incoming" dan tampil dengan key `qc:sampling-standard:read`. Status: target sampai QA final PR #753 dan QA final cabang `feature/qc-sampling-standard-simplify` lulus. |
| Versi (Standar Sampling) | Satu versi standar sampling dengan nama versi, berstatus "Draft", "Terbit", atau "Arsip". Isi dan matriks versi terbit atau arsip tidak pernah berubah atau dihapus; hanya status dan tanda "Default" yang berubah. Perubahan isi dibuat sebagai versi baru. Nomor versi (1, 2, 3, …) diberikan saat "Terbitkan". |
| Nama versi | Nama wajib satu versi standar sampling, paling banyak 100 karakter, unik tanpa memperhatikan huruf besar-kecil dan spasi di tepi. Rencana sampling dan "Riwayat" menampilkan nama ini. |
| Draft (Standar Sampling) | Versi yang belum terbit; paling banyak satu draft pada satu waktu. "Buat Versi Baru" membuat draft dari nama versi, nilai AQL, dan level inspeksi; matriksnya terisi dari tabel ISO 2859-1 untuk nilai AQL itu. Draft bisa diubah dan dihapus. |
| Default (Standar Sampling) | Satu versi terbit yang dipakai rencana sampling lot bila operator tidak memilih versi lain. Terbit pertama menjadi default; "Jadikan Default" memindahkan tanda ke versi terbit lain. Versi default tidak bisa diarsipkan. |
| Arsip (Standar Sampling) | Status versi terbit yang tidak lagi ditawarkan di "Keputusan Kualitas" ("Arsipkan"). "Pulihkan" mengembalikannya ke "Terbit". Keputusan lama tetap menampilkan versi itu di "Riwayat". |
| Aktif (Standar Sampling) | Istilah lama: versi terbit dengan tanggal berlaku terakhir pada atau sebelum hari ini (Asia/Jakarta). Tidak dipakai lagi; "Default" menggantikannya, dan tanggal berlaku hanya riwayat pada versi lama. |
| Matriks AQL | Tabel satu versi standar sampling: rentang lot × tujuh level inspeksi. Tiap sel berisi n unit dan Ac; Re = Ac + 1. |
| Dikoreksi | Tanda sel matriks AQL yang n unit atau Ac-nya berbeda dari tabel ISO 2859-1 untuk nilai AQL versi itu. Versi lama tanpa pembanding ISO tidak menampilkan tanda ini. |
| Level inspeksi | Kolom matriks AQL: S1, S2, S3, S4, I, II, III. Satu versi punya satu level default. Rencana sampling memakai level default versi default, atau level default versi yang dipilih untuk lot itu. |
| Batas inspeksi penuh | Angka satu versi standar sampling: lot `PCS` pada atau di bawah batas ini diperiksa penuh (n unit = qty lot). |
| Rencana Sampling | Rencana pemeriksaan satu lot `PCS` di Incoming: n unit, Ac / Re, dan "Langkah Hitung". Rencana memakai versi default, atau versi lain yang pengguna dengan key `qc:incoming:sampling-choose` pilih per lot di "Keputusan Kualitas" dengan alasan. Tiap keputusan kualitas menyimpan rencana yang berlaku, dengan versi, alasan, dan tanda apakah versi itu default saat keputusan; rencana tersimpan tidak berubah. Bila rencana berubah sejak dialog "Keputusan Kualitas" dibuka, simpan ditolak sampai operator memakai "Tampilkan Rencana Terbaru"; baris yang berubah bertanda "Rencana berubah". |
| Uji Visual | Uji pertama di "Cek Kualitas" Incoming: QC memeriksa n unit rencana sampling lot dan mencatat baris cacat dengan alasan dan foto (`docs/modules/qc/special-test/`). |
| Uji Khusus | Uji tambahan di "Cek Kualitas" bila "Ada uji khusus" dicentang: 1–3 uji per cek, tiap uji punya nama yang QC ketik, versi standar sampling sendiri (n unit, Ac / Re), unit sendiri, dan hanya menghitung cacat. Uji ini mengikuti aturan Uji Visual: cacatnya ikut REJECT, dan simpan cek tidak menggerakkan stok. Unit yang rusak karena uji dicatat sebagai sampel di Keputusan Akhir (`docs/modules/qc/special-test/`). |
| Default Uji Khusus | Tanda pada satu versi standar sampling terbit: versi awal tiap Uji Khusus baru. Diatur dengan key `qc:sampling-standard:publish`; terpisah dari tanda "Default" Uji Visual, dan satu versi boleh punya keduanya. |
| n unit | Jumlah unit yang diperiksa dari satu lot (sampel) menurut rencana sampling. |
| Ac / Re | Batas cacat satu rencana sampling: terima bila cacat paling banyak Ac, tolak bila cacat Re atau lebih (Re = Ac + 1). Saat ini hanya panduan; QC tetap mengisi keputusan. |
| Sementara | Tanda rencana sampling lot yang belum dihitung: qty lot memakai qty terima fisik (`received_qty`), bukan hasil hitung. |
| Tidak berlaku | Lot tanpa rencana sampling, dengan satu alasan: satuan kosong atau bukan `PCS`, qty lot `PCS` bukan bilangan bulat, qty lot di luar batas hitung, atau standar sampling belum berlaku (belum ada versi default, artinya belum ada versi terbit). Lot tanpa rencana tidak membawa versi atau alasan pilihan. Keputusan kualitas tetap bisa disimpan. |
| Kepala QC | Nama peran untuk pemegang key `qc:sampling-standard:read`, `qc:sampling-standard:write`, dan `qc:sampling-standard:publish`: membuat, mengubah, dan menghapus draft; menerbitkan versi; menjadikan default; mengarsipkan dan memulihkan. Kepala QC biasanya juga memegang `qc:incoming:sampling-choose`. Bukan role bawaan; role table-driven, dan deployment bisa memberi tiap key terpisah. |
| Pembayaran (PO) | Satu transfer ke supplier untuk satu PO, dengan nominal dan tanggal bayar. Pembayaran dialokasikan ke termin terbuka paling awal; kelebihan melunasi termin berikutnya, kekurangan pindah ke termin berikutnya. Pembayaran tidak diubah; salah catat dibatalkan dengan catatan (`docs/modules/purchase/termin-tracking/`). |
| Bayar Lunas | Tombol di dialog `Catat Pembayaran` yang mengisi nominal dengan sisa pembayaran PO; simpan menutup semua termin terbuka. |
| Estimasi Selesai (PO) | Tanggal PO + lead time terkecil ("Lead (hari)" supplier di RM) dari item PO; tampil di tab `Terbuka` daftar PO. "LT belum diisi" bila tidak ada lead time 1 hari atau lebih (`docs/modules/purchase/termin-tracking/`). |
| Estimasi Pembelian | Halaman PPIC (`/forecast/purchase-estimate`, key `forecast:rm:purchase-estimate:read`) dengan estimasi harga WO per unit Rekomendasi dan bulan: harga master supplier, total per mata uang dan "Setara IDR", CSV, dan cetak persetujuan anggaran dengan tanda tangan unit (`docs/modules/forecast/purchase-estimate/`). Harga adalah estimasi; harga PO final bisa berbeda. Tab "Total Pembelian" di panel unit tidak berubah. |
| Alur lama | Unit Rekomendasi sebelum cutover yang sudah selesai (semua WO teralokasi penuh). Tampil read-only dengan label "Alur lama" dan tanpa aksi. Unit lama yang belum selesai dipindah ke alur baru (tahap DRAFT) saat rilis oleh `recommendation:legacy-move` (`docs/modules/forecast/purchase-estimate/`). |
| Cek Produksi | Badge di PO Tracking untuk item yang produksinya dimulai otomatis oleh pembayaran pertama; hilang setelah Purchasing menyimpan progres produksi. |
| PO Delivery | Daftar pengiriman PO, satu baris per pengiriman (tab `Dalam Perjalanan` dan `Semua`); ETA = tanggal kirim + lama pengiriman (hari) (`docs/modules/purchase/termin-tracking/`). |

## Domain Boundaries And Source Of Truth

Kontrak wire lintas backend dan frontend berada di `packages/shared`
(`@erp/shared`) sebagai Zod schema, DTO, dan enum kanonis. Backend Hono/Prisma
di `apps/api` adalah pemilik akses database dan business mutation; frontend
TanStack Start di `apps/web` mengonsumsi kontrak tersebut tanpa membuat mirror
wire schema lokal.

Aturan detail purchase, termasuk kategori supplier/material, lifecycle PO,
status, nilai uang, dan concurrency, bersumber pada
[`docs/App/purchase/PRD.md`](App/purchase/PRD.md) dan
[`docs/App/purchase/business-flow.md`](App/purchase/business-flow.md). Feature spec
yang disetujui boleh menambah perilaku suatu domain, tetapi tidak boleh
bertentangan dengan context ini atau sumber domain kanonis tanpa perubahan
yang disengaja dan disetujui.

## Authorization And Audit Boundary

Permission registry, route guard, service guard, dan frontend gating harus
selalu mengikuti kontrak RBAC yang berlaku. Frontend guard adalah kontrol
pengalaman pengguna; backend tetap otoritatif untuk autentikasi, otorisasi,
dan business mutation. Perubahan akses harus mempertimbangkan RBAC, route,
service, dan audit/activity log yang relevan; activity log sendiri tidak
menggantikan pemeriksaan permission atau validasi business rule.

## Implementation Status

Status di bawah adalah inventaris domain yang terverifikasi dari struktur
`apps/api/src/modules/application/`, `packages/shared/src/`, dan dokumentasi
yang ada. Keberadaan domain tidak berarti setiap capability di dalamnya sudah
lengkap; baca feature spec dan kontrak aktual sebelum mengandalkannya.

### Implemented and verified domains

- Activity log, auth/me, user, dan RBAC.
- Master data, inventory (FG dan RM), warehouse, outlet, dan suppliers.
- Purchase dan purchase-order workflow yang terdokumentasi.
- Forecast.
- Shared Zod contracts untuk domain-domain yang berada di `packages/shared`.
- Outlet Sales/BARDAT menggunakan upload JSON bulanan dan view grid read-only;
  capability ini tidak mencakup modul Sales umum, inventory sync, atau BARDAT Cycle.
- Outlet stock view: tampilan read-only stok FG per outlet (ringkasan semua
  outlet dan detail satu outlet) dari `fg_stocks`, dengan permission
  `outlet:stock:read`. Capability ini tidak mencakup penulisan stok, reservasi,
  atau batas akses per outlet.
- Integration API v1 (server-to-server, API key per client dengan scope) di
  `/api/integration/v1`: katalog finished goods dan outlet read-only (full dan
  incremental sync), stok outlet saat ini read-only per code outlet (scope
  `integration:outlet-stock:read`), serta admin client/key di
  `/api/app/integration-clients`. Kontrak consumer: `docs/integration/`. Stok
  berasal dari `fg_stocks` dan berubah saat import atau adjust stok FG, serta
  saat client mengirim dokumen stok (lihat entri berikut); tanpa dokumen stok,
  stok ini tidak live. Capability ini tidak mencakup transaksi uang penjualan,
  stok real-time, reservasi, HRIS, IP allowlist, atau webhook.

- SSO untuk aplikasi satelit (implemented di branch `feature/erp-sso-provider`, belum
  di-deploy; `docs/modules/sso/`, ADR 0006): ERP adalah OpenID Connect provider
  (authorization code + PKCE S256, confidential client, ID token ES256) di `/api/oidc`,
  dengan halaman `/me/sso/authorize` dan grup sidebar "Aplikasi". Akses per aplikasi =
  satu permission key statis (`sso:drp:access`); Jabatan `is_system` lolos dan setiap
  login tercatat di activity log. Logout ERP, revokasi refresh, suspend, ganti Jabatan,
  dan reset password mengakhiri sesi satelit lewat back-channel logout; edit key satelit
  atau `sso:*:access` sebuah Jabatan juga mengakhiri sesi satelit akunnya (BR21). Capability ini
  tidak mencakup access token untuk API ERP, MFA, atau identity provider eksternal. RBAC di
  dalam aplikasi satelit di luar cakupan, kecuali DRP: ERP memegang key `drp:*` dan mengirimnya
  di klaim `app_permissions` (`docs/modules/sso/README.md` BR18). Panduan consumer: `docs/integration/sso.md`.

- Dokumen stok dari client integrasi (plan 1 implemented di branch
  `feature/pos-stock-documents`, belum di-deploy;
  `docs/modules/integration/stock-document/`): `POST /api/integration/v1/stock-documents`
  menerima dokumen stok FG (penjualan, refund, transfer, penerimaan, adjust,
  opname, saldo awal, write-off) di outlet, dari client dengan scope
  `integration:stock:write`. Satu dokumen = satu transaksi, idempoten per client
  dan `document_id`. Posting dokumen boleh membuat saldo GOOD negatif; pembaca
  stok menampilkan saldo selain 0. Pengelompokan produk bukan tanggung jawab
  ERP: katalog FG tetap datar, POS mengelompokkan FG dan mencocokkan setiap
  baris lewat SKU (`code` FG). Capability ini tidak mencakup dokumen gudang,
  modul transfer, transaksi uang, dan histori penjualan forecast.
- Dokumen stok, plan 2 (implemented di branch
  `feature/pos-stock-documents-plan2`, di atas plan 1, belum di-deploy): admin
  memilih outlet tiap client di dialog client; satu outlet milik satu client.
  Client hanya memposting di outletnya. Di outlet itu, adjust dan reject stok FG
  dari ERP ditolak, import stok FG melewati barisnya, dan outlet tidak bisa
  dihapus. Tanda `qty` per jenis dokumen dan batas waktu `occurred_at` dicek.

- QC Incoming (implemented di branch `feature/qc-incoming-po`, belum di-deploy):
  kedatangan dari PO, penerimaan fisik ke HOLD gudang QC, hitung dan koreksi
  coverage supplier, keputusan kualitas GOOD/REJECT per lot, Goods Issue
  (pemakaian permanen dan pinjaman), serta penyerahan GOOD ke gudang RM dengan
  approval dua tahap. Sejak 2026-12-16 (branch `feature/qc-lot-inspection`, belum
  di-deploy) `Penyerahan` memindahkan stok sekali simpan, dan berlaku juga ke gudang
  FG (`docs/modules/qc/lot-release/`). Receipt PO baru wajib melalui QC Incoming. Capability ini
  tidak mencakup klaim, retur, atau penggantian ke supplier, status
  `IN_TRANSIT`, dan stok QC sebagai stok RM operasional. Kontrak:
  `apps/api/docs/application/qc/`.
- Transfer Stok antar Warehouse (implemented di branch `feature/warehouse-transfer`;
  `docs/modules/warehouse/transfer/`): RM ke Warehouse RM, FG ke Warehouse FG, kondisi
  GOOD dan REJECT, gudang sistem "Dalam Perjalanan", approval sebelum kirim dan saat
  terima (saklar di Pengaturan System), terima sebagian dan penyelesaian selisih.
  Revisi 2026-11-22: scope per Warehouse per sisi aksi (asal atau tujuan), prasyarat Akses
  Gudang untuk key transfer, dan rute lewat relasi "Dipasok dari" (`docs/modules/warehouse/supply/`).
  Capability ini tidak mencakup permintaan dari gudang tujuan, produksi, kiriman ke Outlet,
  gudang QC, stok HOLD, dan perencanaan DRP antar Warehouse.
- Prodev (implemented di branch `feature/prodev-new-launching`, belum di-deploy;
  `docs/modules/prodev/`): Proyeksi untuk satu FG Grouping `NEW_LAUNCHING` dengan
  grup referensi, salinan penjualan referensi, forecast Prodev sendiri, BOM
  milik Prodev selama Proyeksi `OPEN`, Forecast RM dan Rekomendasi Prodev
  terpisah, dan Work Order Prodev. Stok dan PO tetap satu pool milik PPIC:
  Rekomendasi General mengurangi cadangan Prodev, dan baris PO hanya diberi
  label "Termasuk Prodev". "Selesai Proyeksi" mengubah FG menjadi `ACTIVE`.
  Capability ini tidak mencakup alur PO terpisah, split baris PO per sumber,
  dan engine PERCENTAGE untuk Prodev.

- Warehouse access scope (implemented di branch `feature/warehouse-access-scope`, belum
  di-deploy; `docs/modules/warehouse/access-scope/`, ADR 0008): Jabatan dengan
  `warehouse:read` melihat semua gudang; Jabatan dengan key `warehouse:read:<slug>` hanya
  melihat gudang itu di daftar, detail, edit, hapus, dan restore gudang. Detail gudang
  menampilkan stok read-only per bulan periode dengan `warehouse:stock:read`. Gudang tidak
  bisa dihapus selama sebuah Jabatan memegang key-nya. Capability ini tidak mencakup batas
  gudang di monitoring stok FG/RM, PO, receipt, QC, outlet, import stok, dan integration API,
  serta transaksi antar gudang dan approval.

### Target or unverified domains

- Sales dan produksi: belum ada modul application/shared yang memverifikasi
  capability ini sebagai implemented pada saat dokumen ini ditulis. Pengecualian yang
  direncanakan: Resep (BOM) item akan menjadi fitur pertama domain produksi di modul
  `production` (slice S3a-1 dari master item, diimplementasikan di branch
  `feature/item-recipe`, QA belum selesai, belum landed di `staging`;
  `docs/modules/production/recipe/`). Work order, production order, dan fitur produksi
  lain belum ada dan belum direncanakan.
- Batas organisasi/deployment, kepemilikan data, dan isolasi lintas organisasi:
  harus dispesifikasikan dan diimplementasikan secara eksplisit bila diperlukan.
- Capability lintas domain lain yang belum memiliki module, contract, spec, dan
  test pendukung.

Jangan mendeskripsikan domain target atau unverified sebagai perilaku yang
sudah tersedia sampai spec, kontrak, implementasi, dan test-nya telah landed.

## Documentation Authority

- Dokumen ini berwenang atas identitas ERP, vocabulary, domain boundary, dan
  batas klaim implemented versus target.
- Feature specification di `docs/superpowers/specs/` mendefinisikan perilaku
  fitur tertentu tanpa menimpa context ini.
- `CLAUDE.md`, `.claude/CLAUDE.md`, `AGENTS.md`,
  `docs/ai-development-flow.md`, dan `docs/conventions/` mendefinisikan
  workflow dan SOP teknis.
- Bila sebuah feature bertentangan dengan product context ini, perbarui dan
  setujui dokumen ini terlebih dahulu sebelum implementasi feature tersebut.
