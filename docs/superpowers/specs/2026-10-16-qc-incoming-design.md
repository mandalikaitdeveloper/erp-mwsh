# Desain Modul QC Incoming

Tanggal: 16 Oktober 2026
Status: DRAFT UNTUK REVIEW
Repository: mandalikaitdeveloper/erp-flamboyan
Branch desain: feature/qc-incoming-po
Baseline sumber: 787097ed838fb713f78dcfe7a343529554da6e11

Dokumen ini merangkum keputusan brainstorming dan usulan detail pelaksanaannya.
Fitur target belum diimplementasikan.

## 1. Hasil yang harus dicapai

QC menjadi modul tersendiri.
Barang dari PO Open diterima QC berdasarkan surat jalan, lalu dihitung dan diperiksa.
Stok QC memiliki lokasi fisik sendiri.
Hanya jumlah GOOD yang dapat diserahkan ke gudang RM melalui approval bertahap.

QC juga mencatat Goods Issue dan peminjaman dengan log wajib.
Penggantian supplier karena reject kualitas tetap opsional.

Prerequisite: [kondisi stok dan reject FG](2026-10-16-inventory-stock-condition-design.md).

## 2. Keputusan yang sudah divalidasi pengguna

| Topik | Keputusan |
| --- | --- |
| Pemilik fitur | Modul QC tersendiri |
| Gudang QC | Lokasi fisik tersendiri; menggunakan ledger Inventory yang sama |
| Kondisi RM | GOOD, HOLD, REJECT |
| Kondisi FG | GOOD, REJECT; FG tidak melalui QC |
| Penerimaan sebagian | PO PARTIALLY_RECEIVED dan belum closed |
| Penerimaan penuh | PO RECEIVED ketika seluruh kewajiban pengiriman terpenuhi |
| Hitung rinci menemukan kekurangan | Koreksi cakupan penerimaan; sisa kembali ke PO untuk tindak lanjut Purchase |
| Pemeriksaan kualitas | Seluruh lot HOLD selama sampel diperiksa |
| Pelepasan | Per lot; lot lain yang lolos dapat diproses sendiri |
| Form pemeriksaan | Fokus jumlah GOOD, REJECT, HOLD, dan riwayat Goods Issue |
| Goods Issue | Sampling, keperluan Bea Cukai, dan tujuan lain |
| Peminjaman | Jumlah keluar, kembali, dan belum kembali tetap terlacak |
| Approval Goods Issue | Opsional pada tahap awal; log tetap wajib |
| Penyerahan RM | Dokumen dan approval Kepala QC → Kepala Gudang RM |
| Penerimaan RM | Konfirmasi fisik terpisah dari approval |
| Print | Dokumen penyerahan memiliki seluruh kolom TTD |
| Otomatisasi TTD | Dibahas terpisah |
| Reject kualitas dan supplier | Tidak otomatis mewajibkan claim atau penggantian |

Tidak dibuat master parameter uji, perhitungan AQL, atau hasil laboratorium numerik pada scope ini.
Form mengikuti jenis RM sebagai konteks, tetapi hasil sistem berfokus pada kuantitas keputusan.

## 3. Kondisi implementasi yang sudah diperiksa

Catat Penerimaan saat ini langsung memposting Receipt, rm_stocks, dan stock_movements.
Service menghitung ulang status PO dalam transaksi yang sama.

Receipt saat ini menggunakan gudang tujuan PO.
Status penerimaan yang diizinkan adalah ORDERED atau PARTIALLY_RECEIVED.
Gudang QC belum memiliki peran atau alur terpisah.

missing_qty saat ini mengurangi open_qty dan dapat menutup PO.
Perilaku tersebut tidak cocok untuk kekurangan yang masih wajib dikirim supplier.

Reversal saat ini membalik satu receipt item penuh.
Koreksi hitung parsial QC memerlukan mekanisme tambahan yang menjaga audit.

Referensi:
- [Receipt service](../../../apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts)
- [Receipt route](../../../apps/api/src/modules/application/purchase/po/receipt/receipt.route.ts)
- [Shared receipt](../../../packages/shared/src/purchase/receipt/receipt.schema.ts)
- [PO service](../../../apps/api/src/modules/application/purchase/po/po.service.ts)
- [PRD Purchase](../../App/purchase/PRD.md)
- [Business flow Purchase](../../App/purchase/business-flow.md)
- [Prisma](../../../apps/api/prisma/schema.prisma)

Spec yang disetujui akan menjadi dasar perubahan sengaja pada rule Purchase tersebut.
Dokumen domain kanonis harus diperbarui bersama implementasi.

## 4. Batas modul

| Modul | Tanggung jawab |
| --- | --- |
| Purchase | PO, sisa kewajiban supplier, dan tindak lanjut kekurangan |
| QC Incoming | Kedatangan, penerimaan QC, hitung, keputusan kualitas, lot, Goods Issue, pinjaman, dan penyerahan |
| Inventory | Saldo kondisi per lokasi, posting movement, dan rekonsiliasi stok |
| Gudang RM | Approval tahap kedua dan konfirmasi penerimaan fisik |

Backend target: apps/api/src/modules/application/qc/.
Frontend feature target: apps/web/src/features/qc/.
Route target: apps/web/src/app/(application)/qc/.
Shared contract target: packages/shared/src/qc/.

Subscope: incoming, issue, handover.
Backend dan frontend memakai struktur leaf-prefix yang sama.

Scope ini tidak membangun Manufacture, Prodev, QC FG, accounting, atau integrasi Bea Cukai.
Tujuan Bea Cukai merupakan alasan pengeluaran internal; bukan bukti pemenuhan aturan kepabeanan.

## 5. Model dokumen dan hubungan

Nama berikut merupakan rancangan entitas.

| Entitas | Data dan fungsi utama |
| --- | --- |
| QCIncoming | Nomor, PO, nomor/tanggal SJ, gudang QC, gudang RM tujuan, state, versi, dan actor |
| QCIncomingItem | PO item, RM, satuan snapshot, jumlah SJ, jumlah diterima awal, dan hasil hitung |
| QCLot | Kode lot internal, batch supplier opsional, incoming item, dan saldo kondisi |
| QCCount | Hasil hitung, centang sesuai SJ, jumlah aktual, selisih, alasan, dan actor |
| QCDecision | Perubahan HOLD menjadi GOOD atau REJECT, jumlah, catatan, dan actor |
| QCIssue | Pengeluaran permanen atau peminjaman, tujuan, penerima, waktu, dan idempotency |
| QCIssueItem | Lot, kondisi sumber, jumlah keluar, kembali, dan jumlah diselesaikan |
| QCReturn | Bukti pengembalian pinjaman yang mengacu issue item |
| QCHandover | Dokumen penyerahan, asal/tujuan, revision, state approval, dan actor |
| QCHandoverItem | Lot, RM, jumlah GOOD yang dialokasikan, dan referensi penerimaan |
| QCApproval | Tahap, keputusan, alasan, actor snapshot, waktu, dan revision yang disetujui |
| QCAuditEvent | Event bisnis immutable dengan referensi dokumen dan posting stok |

Semua hubungan PO, item, lot, dan receipt harus konsisten melalui FK serta constraint.
Jangan menerima kombinasi po_item_slug dan lot_slug yang berasal dari dokumen berbeda.

Satu lot tidak menggabungkan RM atau batch supplier berbeda.
Riwayat lot QC dapat ditelusuri sampai penyerahan ke RM.
Scope ini tidak mengklaim menyediakan alokasi lot produksi atau FEFO seluruh Inventory.

~~~mermaid
flowchart TD
    P["PO Open"] --> I["Incoming dan lot QC"]
    I --> H["Stok QC: HOLD"]
    H --> G["GOOD"]
    H --> R["REJECT"]
    H --> X["Goods Issue atau pinjaman"]
    G --> D["Dokumen penyerahan"]
    D --> A["Approval dua tahap"]
    A --> W["Penerimaan gudang RM"]
~~~

Panah menuju Goods Issue juga dapat berasal dari kondisi lain yang diizinkan dokumennya. Goods Issue hanya mengambil kondisi GOOD atau HOLD; stok REJECT tidak dapat dikeluarkan melalui Goods Issue (keputusan pengguna 19 Oktober 2026).
Pengeluaran tidak mengubah hasil kualitas seluruh lot.

## 6. Kedatangan dan penerimaan QC

Catat Kedatangan dari PO Open membuat Incoming.
Pembuatan Incoming belum menambah stok atau cakupan penerimaan PO.

QC mencocokkan dokumen dan jumlah awal yang diserahkan.
QC mengonfirmasi penerimaan fisik ke gudang QC aktif.

Satu transaksi penerimaan:
1. Mengunci PO, Incoming, item, lot, serta saldo yang terlibat.
2. Memeriksa permission QC dan kategori PO yang terkait.
3. Memvalidasi versi, idempotency, sisa PO, gudang, dan jumlah.
4. Membuat receipt terkait Incoming dengan asal QC yang eksplisit.
5. Menambah saldo HOLD dan saldo lot gudang QC.
6. Menghitung ulang cakupan serta status PO.
7. Menyimpan movement, referensi, versi, dan audit.

Gudang tujuan operasional pada PO tetap gudang RM.
Gudang penerimaan awal adalah gudang QC yang ditentukan server.
Jangan mengganti gudang tujuan PO menjadi gudang QC secara diam-diam.

Incoming aktif mengalokasikan jumlah dari sisa PO agar tidak dipesan ke dua kedatangan secara bersamaan.
Saldo sisa pengiriman dan jumlah yang sudah dialokasikan ke Incoming ditampilkan terpisah.
Alokasi dilepas saat Incoming dibatalkan atau berubah menjadi receipt.

Rule over-receipt 10% dan alasan wajib tetap mengikuti guard Purchase yang ada.
Alasan over-receipt diisi per item pada receive dan disimpan pada receipt item.
Tanggal penerimaan fisik received_on menentukan receipt_date dan periode stok; sj_date tidak menentukan periode.
Perhitungan harus memperhitungkan alokasi aktif dan koreksi penerimaan.
Tidak ada bypass batas melalui pembuatan beberapa Incoming.

Setelah cutover, endpoint receipt lama tidak boleh melewati alur QC untuk PO dalam scope.
Reader histori legacy tetap tersedia.

## 7. Hitung kuantitas dan sisa PO

Form menyediakan centang Jumlah fisik sesuai SJ per item/lot.
Centang hanya dilakukan setelah QC menghitung fisik.
Sistem mencatat jumlah aktual sama dengan SJ jika centang tersebut dipilih.

Jika terdapat selisih, QC memasukkan jumlah aktual dan alasan.
Jumlah SJ asli tetap tersimpan.
SJ tidak ditulis ulang untuk menyembunyikan selisih.

Koreksi mencatat delta terhadap penerimaan yang sebelumnya diakui.
Delta mengubah saldo QC dan cakupan PO secara atomik.
Dokumen penerimaan awal tetap tersedia.

Untuk transaksi baru:

    effective_ordered = ordered_qty - cancelled_qty
    supplier_received = net_receipts + net_count_corrections
    open_supplier_qty = max(effective_ordered - supplier_received - legacy_settled_missing, 0)

Status PO:
- Belum ada penerimaan: ORDERED.
- Sudah ada penerimaan dan masih ada sisa: PARTIALLY_RECEIVED.
- Seluruh kewajiban pengiriman tercakup: RECEIVED.
- Pembatalan tetap mengikuti rule Purchase yang relevan.

legacy_settled_missing hanya mencakup net missing_qty historis yang sudah menutup kewajiban sesuai kontrak lama.
Histori missing_qty legacy mempertahankan arti historisnya.
Kekurangan baru QC tidak diposting sebagai missing_qty yang menutup sisa PO.

| Kasus | Hasil |
| --- | --- |
| PO 100, SJ 60, diterima 60 | PARTIALLY_RECEIVED, sisa 40 |
| PO 100, SJ 100, diterima awal 100 | RECEIVED; QC masih dapat berjalan |
| Hitung berikutnya menunjukkan 98 | Koreksi -2; PARTIALLY_RECEIVED; Purchase menindaklanjuti sisa 2 |
| Supplier mengirim susulan 2 | Incoming baru pada PO sama; total penerimaan menjadi 100 |
| Setelah menerima 100, sampel habis 2 | PO tetap RECEIVED; pemakaian internal tidak menjadi kekurangan supplier |
| Dari 100 diterima, 10 reject kualitas | Reject tetap tercatat; tidak otomatis membuka kewajiban penggantian |

Semua pembacaan cakupan harus memakai aturan yang sama.
Termasuk daftar/detail PO, open lines, pembatalan sisa, discrepancy, dan planning terkait PO.

Koreksi yang melebihi saldo fisik sumber ditolak.
Jika sudah ada issue atau penyerahan, sistem meminta penyelesaian dokumen terkait sebelum koreksi.
Generic reversal legacy tidak boleh merusak lot atau dokumen QC yang sudah mempunyai transaksi lanjutan.

## 8. Keputusan kualitas dan HOLD per lot

Seluruh lot tetap HOLD selama sampelnya diperiksa.
Besaran sampel dicatat melalui Goods Issue atau peminjaman.
Sistem tidak menetapkan persentase sampling otomatis.

QC memasukkan jumlah GOOD dan REJECT dari saldo HOLD.
Sisa yang belum diputuskan tetap HOLD.
Setiap keputusan menyimpan alasan atau catatan yang relevan.

Keputusan per lot dapat dilakukan bertahap.
Pemilihan sebagian GOOD memerlukan pemisahan jumlah yang dapat diidentifikasi.
Sistem tidak boleh melepas sisa lot hanya karena sampel sudah diambil.

Saldo lot:

    qty_in_qc = GOOD + HOLD + REJECT
    accepted_actual = qty_in_qc + net_permanent_issues + outstanding_loans + net_handover_to_rm

Rumus berlaku setelah penerimaan dikoreksi dan semua reversal terkait diperhitungkan.
Jumlah pinjaman yang kembali dipindahkan dari outstanding_loans ke saldo QC.
Jumlah yang diselesaikan sebagai pemakaian dipindahkan ke net_permanent_issues.

Contoh: diterima 100, sampel habis 5, GOOD 80, REJECT 10, HOLD 5.
Total rekonsiliasi adalah 100.
GOOD 80 dapat diajukan untuk penyerahan.

Stok REJECT tetap berada pada gudang QC.
Supplier claim, retur, penggantian, atau pemusnahan memerlukan keputusan terpisah.
Dokumen ini tidak otomatis mengaktifkan kewajiban penggantian.

## 9. Goods Issue dan peminjaman

| Jenis | Saldo fisik QC | Kewajiban kembali |
| --- | --- | --- |
| Pengeluaran permanen | Berkurang | Tidak ada |
| Peminjaman | Berkurang | Ada, berdasarkan jumlah yang belum kembali |

Tujuan dapat berupa sampling, Bea Cukai, atau kebutuhan lain.
Tujuan dan jenis transaksi dipilih secara terpisah.

Dokumen memuat lot, RM, kondisi sumber, jumlah, satuan, alasan, penerima, lokasi penguasaan, dan waktu.
Target tanggal kembali tersedia untuk pinjaman.
Lampiran bukti bersifat opsional.

Approval tidak menjadi syarat wajib posting pada fase awal.
Tidak dibuat mesin approval opsional baru untuk Goods Issue pada scope awal.
Permission pengeluaran dan log tetap wajib.

Posting mengunci saldo lot dan saldo lokasi.
Jumlah tidak boleh melebihi saldo yang belum dialokasikan ke dokumen lain.
Barang HOLD dapat dikeluarkan untuk pemeriksaan oleh pengguna berwenang.

Pengembalian dapat sebagian atau penuh.
Total pengembalian dan penyelesaian permanen tidak boleh melebihi jumlah pinjaman.
Pengembalian masuk HOLD agar keputusan pelepasannya eksplisit.

Pinjaman tidak otomatis dianggap selesai saat jatuh tempo.
Pinjaman yang habis atau tidak kembali memerlukan penyelesaian beralasan.
Penyelesaian tersebut tidak mengurangi saldo fisik QC untuk kedua kalinya.

Dokumen yang sudah diposting dikoreksi melalui transaksi pembalik.
Transaksi balik mempertahankan referensi awal dan memeriksa transaksi turunan.
Tidak boleh membalik pengeluaran yang masih mempunyai pengembalian aktif tanpa menyelesaikan dependensinya.

## 10. Penyerahan QC ke gudang RM

Hanya saldo GOOD yang dapat dialokasikan.
Draft penyerahan mengacu lot, Incoming, PO, gudang asal, dan gudang RM tujuan.

Alokasi dokumen aktif mencegah jumlah diajukan pada dua dokumen.
Saldo fisik belum berpindah saat draft, submit, atau approval.
Alokasi dilepas saat dokumen REJECTED atau CANCELLED.
Saat RECEIVED, alokasi dikonsumsi bersamaan dengan perpindahan stok.
Revisi DRAFT menghitung ulang alokasi dengan guard saldo atomik.

| State | Kondisi |
| --- | --- |
| DRAFT | QC menyiapkan dokumen |
| PENDING_QC_APPROVAL | Menunggu Kepala QC |
| PENDING_RM_APPROVAL | Kepala QC menyetujui; menunggu Kepala Gudang RM |
| APPROVED | Kedua tahap selesai; menunggu penerimaan fisik |
| RECEIVED | Gudang RM mengonfirmasi; posting stok selesai |
| REJECTED | Pengajuan ditolak dengan alasan |
| CANCELLED | Dokumen dibatalkan dengan alasan sebelum penerimaan |
| REVERSED | Transfer RECEIVED dibalik satu kali; terminal, penyerahan ulang memakai dokumen baru |

Approval harus berurutan dan memerlukan permission tahap terkait.
Pembuat tidak menyetujui dokumennya sendiri.
Actor tahap pertama dan kedua berbeda pada desain awal.
Perubahan jumlah, lot, atau gudang membatalkan approval revision sebelumnya.

Revisi pengajuan yang ditolak kembali melalui DRAFT dan dua tahap approval.
Approval yang lama tetap tersedia sebagai histori.

Konfirmasi gudang RM:
1. Memeriksa dokumen dan revision yang sudah APPROVED.
2. Memverifikasi jumlah dan identitas barang fisik.
3. Mengurangi GOOD di QC dan saldo lot terkait.
4. Menambah GOOD di gudang RM tujuan.
5. Mencatat movement kedua sisi dalam satu transaksi.
6. Menyimpan penerima, waktu, audit, dan state RECEIVED.

Jika salah satu sisi gagal, seluruh posting dibatalkan.
Retry identik tidak membuat perpindahan kedua.

Koreksi setelah RECEIVED memakai dokumen pembalik dengan pemeriksaan saldo dan dependensi.
Tidak ada edit langsung pada dokumen yang sudah diterima.

## 11. Print dokumen penyerahan

Print memuat nomor dokumen dan revision, tanggal, status, supplier, PO/Incoming/SJ, asal/tujuan, serta rincian barang.
Rincian mencakup RM, lot, satuan, jumlah, dan catatan.

Kolom TTD:
- Dibuat oleh petugas QC.
- Disetujui Kepala QC.
- Disetujui Kepala Gudang RM.
- Diserahkan oleh petugas penyerah.
- Diterima oleh petugas gudang RM.

Tampilkan identitas dan waktu approval dari data server.
Cetakan sebelum APPROVED memiliki penanda BELUM DISETUJUI.
Cetakan setelah RECEIVED menampilkan penerima serta waktu penerimaan.

Gunakan A4 landscape dan grayscale dengan header tabel berulang.
Lima kolom TTD disusun sebagai tiga posisi pada baris pertama dan dua posisi pada baris kedua.
Blok identitas tidak terpotong pada pergantian halaman.
Escape semua data bebas sebelum masuk HTML print.

Otomatisasi gambar tanda tangan dan e-signature berada di luar scope.
Nama tercetak dan ruang TTD tidak diklaim sebagai tanda tangan elektronik.

## 12. Status Incoming dan ringkasan

Status Incoming menunjukkan proses pemeriksaan, bukan status PO atau saldo fisik.

| State target | Makna |
| --- | --- |
| AWAITING_RECEIPT | Dokumen kedatangan tersedia; QC belum menerima |
| QUANTITY_CHECK | QC sudah menerima HOLD; hitung belum selesai |
| QUALITY_CHECK | Hitung selesai; sebagian saldo masih menunggu keputusan kualitas |
| INSPECTION_COMPLETED | Semua jumlah yang wajib diperiksa sudah memiliki keputusan |
| CANCELLED | Dibatalkan sebelum penerimaan fisik |

Setelah diterima, pembatalan memakai koreksi; state CANCELLED tidak menghapus receipt.
INSPECTION_COMPLETED dapat terjadi saat masih ada stok REJECT atau GOOD yang belum diserahkan.
Pinjaman yang belum diputuskan kualitasnya membuat pemeriksaan lot tetap terbuka.

Ringkasan menampilkan kondisi stok, status pemeriksaan, status penyerahan, dan outstanding pinjaman secara terpisah.
Jangan menyatakan Incoming selesai diserahkan hanya karena pemeriksaannya selesai.

## 13. Contract, transaksi, dan otorisasi

Target operasi API berada di /api/app/qc untuk incoming, issue, dan handover.
Shared schema berada pada packages/shared/src/qc sesuai subscope.

Kontrak wajib mencakup identitas dokumen/lot, jumlah, lokasi, state, version, idempotency, alasan, dan referensi terkait.
Server menghitung ringkasan, selisih, status, saldo tersedia, dan jumlah alokasi.
Client tidak mengirim status akhir sebagai sumber kebenaran.

Kunci transaksi diambil dalam urutan stabil: PO, Incoming/lot, dokumen, lalu saldo lokasi/kondisi yang diurutkan.
Semua jalur posting memakai urutan yang sama.
Cakupan operasi tetap dibatasi agar transaksi tidak menjadi bulk loop tanpa batas.

Idempotency menyimpan key dan canonical request hash.
Retry payload sama mengembalikan hasil awal.
Key sama dengan payload berbeda ditolak.
Versi lama mengembalikan conflict tanpa perubahan.

Approval dan penerimaan gudang RM mengunci dokumen serta saldo terkait.
Kegagalan audit bisnis menggagalkan transaksi stok.
Activity log mutasi mengikuti pola repository dan tidak menghasilkan posting ulang pada retry.

Permission target dipisah untuk:
- Membaca Incoming, menerima QC, menghitung, dan menetapkan keputusan kualitas.
- Mengeluarkan barang, mencatat pinjaman, menerima pengembalian, dan menyelesaikan pinjaman.
- Membuat/submit penyerahan, approve QC, approve RM, dan menerima RM.
- Membaca audit dan mencetak dokumen sesuai akses data.

Kategori PO fragrance/import/local tetap diperiksa pada akses yang melintasi Purchase.
Permission QC tidak memberikan akses implisit ke semua kategori PO.

Path, schema wire, permission key, error code, dan mapping consumer final dikunci pada contract documentation.
Error baru mengikuti 400/401/403/404/409; perilaku Purchase legacy yang tidak berubah tetap dipertahankan.

Index minimum:
- Nomor dokumen dan kode lot internal unik.
- FK po_id, po_item_id, incoming_id, lot_id, receipt_item_id, handover_id, dan issue_item_id.
- List Incoming: status/created_at, qc_warehouse_id/created_at, po_id/created_at.
- Lot: incoming_item_id, supplier_batch, serta lokasi/kondisi pada saldo lot.
- Issue: type/status/created_at, recipient, due_date, dan lot melalui item.
- Handover: state/created_at, source/destination warehouse, revision.
- Approval: document_id/revision/stage unik; actor dan created_at untuk audit.
- Idempotency scope/key unik dengan request hash.
- Alokasi: lot_id dan document_id; jumlah aktif dijaga secara atomik.

Supplier_batch yang kosong tidak menjadi alasan menghilangkan lot internal.
Pencarian teks memakai exact/prefix atau index trigram sesuai pola query final.

## 14. UI dan verifikasi pengguna

Menu QC:
- Incoming: daftar, detail, penerimaan, hitung, dan hasil kualitas.
- Goods Issue dan Pinjaman: keluar, kembali, outstanding, dan penyelesaian.
- Penyerahan RM: draft, antrean approval, detail, print, dan penerimaan.

Detail Incoming menampilkan PO/SJ, lot, saldo kondisi, Goods Issue, selisih, serta timeline.
Form hasil kualitas berfokus pada jumlah.
Tidak ada kewajiban mengisi parameter laboratorium numerik atau checklist kualitas generik.

PO Open menampilkan kedatangan aktif, jumlah diterima QC, dan sisa supplier.
Purchase dapat menelusuri kekurangan sampai hasil hitung serta pengiriman susulan.

UI wajib menangani loading, empty, error, conflict, dan mutation pending.
Gunakan komponen shadcn, token semantik, angka tabular, serta bahasa Indonesia.
Route guard, kontrol aksi, dan sidebar mengikuti registry permission.
Invalidasi cache mencakup QC, PO/open lines, stok lokasi, dan ringkasan terkait.

UIT mencakup desktop/mobile, keyboard, permission, race, print, dan bukti Network.
Kode UI belum tersedia pada tahap spec; nama route/control aktual diverifikasi setelah implementasi.

## 15. Usulan detail yang perlu direview bersama spec

Bagian ini membedakan keputusan pengguna dari default desain yang belum divalidasi langsung.

| ID | Usulan default |
| --- | --- |
| A1 | Satu Incoming mengacu satu PO dan satu SJ; satu SJ dapat dirujuk beberapa Incoming bila mencakup beberapa PO |
| A2 | Sistem membuat lot internal; nomor batch supplier diisi bila tersedia |
| A3 | Goods Issue dan pinjaman dimulai setelah hitung kuantitas selesai |
| A4 | Satu dokumen penyerahan diterima penuh; pengiriman bertahap memakai beberapa dokumen |
| A5 | Jika fisik berbeda dari dokumen penyerahan, gudang RM menolak konfirmasi sampai revision dikoreksi dan disetujui ulang |
| A6 | Pengembalian pinjaman masuk HOLD untuk keputusan ulang |
| A7 | Actor dua tahap approval berbeda dan pembuat tidak dapat menyetujui dokumen sendiri |
| A8 | Fase awal tidak mewajibkan approval Goods Issue; workflow approval opsional lanjutan dibahas saat diperlukan |
| A9 | Semua posting mengikuti jendela koreksi stok yang berlaku; koreksi count dicatat sebagai event terpisah dengan waktu server |
| A10 | Penyerahan memakai serah terima langsung; kebutuhan perjalanan dengan stok IN_TRANSIT memerlukan desain tambahan sebelum diterapkan |

A3 membatasi penghitungan awal agar pemakaian sampel tidak keliru dianggap kekurangan supplier.
Kebutuhan mengeluarkan barang sebelum hitung harus mengubah rule tersebut secara sengaja.

Verifikasi komposisi saldo lama berada pada spec kondisi stok.
Tidak ada migration produksi yang diizinkan hanya berdasarkan asumsi saldo awal.

## 16. Acceptance criteria

| ID | Bukti yang diperlukan |
| --- | --- |
| QC-01 | Catat Kedatangan membuat Incoming tanpa saldo atau cakupan penerimaan ganda |
| QC-02 | Penerimaan QC menambah HOLD pada gudang QC yang benar |
| QC-03 | PO 100 menerima 60 menjadi PARTIALLY_RECEIVED; sisa 40 |
| QC-04 | Penerimaan penuh menjadi RECEIVED meski lot masih HOLD |
| QC-05 | Hitung 98 dari penerimaan awal 100 mengoreksi stok dan membuka sisa PO 2 |
| QC-06 | Kekurangan baru tidak memakai missing_qty yang menutup PO |
| QC-07 | Pengiriman susulan mengacu PO sama dan tidak menduplikasi receipt |
| QC-08 | Seluruh lot HOLD selama sampel diperiksa; lot lain dapat diproses sendiri |
| QC-09 | GOOD/REJECT/HOLD tidak melebihi saldo lot yang dapat diputuskan |
| QC-10 | Sampling habis 2 tidak membuka sisa supplier pada PO yang sudah terpenuhi |
| QC-11 | Pinjaman mengurangi fisik QC, tetapi tetap menampilkan outstanding |
| QC-12 | Pengembalian sebagian/penuh dan penyelesaian tidak melebihi pinjaman |
| QC-13 | Penyelesaian pinjaman menjadi pemakaian tidak mengurangi stok dua kali |
| QC-14 | Issue dan handover bersamaan tidak memakai jumlah lot yang sama |
| QC-15 | Approval Kepala QC mendahului Kepala Gudang RM |
| QC-16 | Pembuat atau actor tahap yang tidak sah ditolak oleh backend |
| QC-17 | Revision jumlah/lot/gudang menghapus efektivitas approval lama tanpa menghapus histori |
| QC-18 | Approval tidak memindahkan stok; penerimaan RM memposting kedua sisi tepat sekali |
| QC-19 | Print memuat referensi, revision, semua posisi TTD, dan penanda status yang benar |
| QC-20 | Reject kualitas tidak otomatis membuat supplier claim atau membuka sisa PO |
| QC-21 | Koreksi/reversal tidak membuat saldo periode berjalan atau berikutnya negatif |
| QC-22 | Retry, stale version, duplicate key berbeda payload, serta concurrency diuji |
| QC-23 | Semua mutasi memiliki log dan audit bisnis yang dapat direkonsiliasi |
| QC-24 | Endpoint dan UI mematuhi permission QC serta kategori Purchase |
| QC-25 | Stock GOOD di QC, HOLD, dan REJECT tidak menjadi stok operasional tersedia |

## 17. Urutan pengembangan setelah persetujuan spec

1. Tetapkan contract documentation untuk fondasi stok dan QC.
2. Buat implementation plan terpisah dengan dependency yang eksplisit.
3. Verifikasi migration kondisi stok dan kompatibilitas seluruh consumer.
4. Commit shared contract yang sudah diuji.
5. Implementasikan reject FG dan QC sesuai dependency masing-masing.
6. Integrasikan Purchase, penerimaan QC, stok, Goods Issue, serta penyerahan.
7. Verifikasi acceptance criteria, security, code review, UIT, dan CI.

Execution mode dan executor belum dipilih pada tahap spec.
Implementation plan akan mencatat keduanya sebagai PENDING sampai handoff yang sesuai.

## SOP Compliance

### Backend

| Rule | Berlaku | Pemenuhan desain |
| --- | --- | --- |
| Schema SSOT, R005/CS1 | Ya | Kontrak hanya di packages/shared; backend re-export; frontend import langsung. |
| Empat pasangan schema, R005 | Ya | Request/Response/Query/Param beserta DTO; turunan hanya pada consumer. |
| Activity log, R002 | Ya | Setiap mutation memiliki activity log dan audit bisnis yang dapat ditelusuri. |
| Transaction, R003 | Ya | Saldo, movement, dokumen, versi, dan audit bisnis ditulis atomik. |
| Single mutation, R007 | Ya | Error Prisma dipetakan melalui helper proyek; duplicate tidak menjadi error 500. |
| Response, R004 | Ya | Controller memakai named sendSuccess; tanpa business rule. |
| Route, R006 | Ya | Hono default export dengan validator dan permission eksplisit per endpoint. |
| Isolasi database, D1 | Ya | Hanya service mengakses Prisma; helper posting menerima transaction client. |
| Struktur, L1-L3/N1/N2/B1/C1/C2/S1 | Ya | Leaf-prefix; tanpa repository layer atau cross-feature service import; helper lib tetap business-agnostic. |
| Index database | Ya | Unique saldo, idempotency, FK, filter kondisi/status/lokasi, serta urutan tanggal memiliki index. |
| Raw SQL | Ya | Tagged parameter, typed row, whitelist sort, dan transaksi; tanpa unsafe interpolation. |
| HTTP status | Ya | 200 read/action, 201 create, 400 validasi baru, 401/403 auth, 404 missing, 409 stale/conflict. |
| Type safety, R001/R008 | Ya | Prisma types, DTO konkret, transaction client bertipe; tanpa any atau lazy unknown. |
| Boundary, R009/F007 | Ya | JSON ketat; zQueryNumber/zQueryBool dan zDate dari shared; tanpa z.coerce. |
| Testing | Ya | RED/GREEN pada kontrak/service/route; database dan Redis test nyata dengan target terisolasi. |
| Import pipeline | N/A | Tidak menambah pipeline import. Writer import stok lama tetap masuk pemeriksaan dampak kondisi. |
| Export CSV | N/A | Tidak menambah ekspor data CSV; print memakai dokumen penyerahan yang ditentukan scope. |

### Frontend

| Rule | Berlaku | Pemenuhan desain |
| --- | --- | --- |
| F001 | Ya | DTO konkret; tanpa any, forced cast, atau bare Function pada feature. |
| F006 | Ya | Semua service memiliki return DTO eksplisit. |
| F002 | Ya | Mutation berada pada useForm atau useAction. |
| F003, advisory | Ya | Pecah tabel, form, detail, dan hook; target komponen maksimal 400 baris. |
| F004 | Ya | useMutation memiliki ResponseDTO, ApiClientError, dan RequestDTO eksplisit. |
| F005, blocking | Ya | Seluruh wire schema berasal dari @erp/shared; tanpa mirror lokal. |
| F007, blocking | Ya | Form mengubah input menjadi number/boolean sebelum apiFetch; tanpa z.coerce. |
| FS1 | Ya | Tidak mengimpor service feature lain; reuse query/hook/type sesuai SOP. |
| FL1-FL3 | Ya | Service → queries → hooks → components; loader menggunakan queryOptions yang sama. |
| FN1 | Ya | Nama file memakai leaf-prefix sesuai folder backend. |
| Design dan security | Ya | Shadcn, token semantik, light-only, keyboard, state error/loading/empty; print grayscale dan escape teks. |

## Verifikasi sebelum implementasi dan delivery

Dokumen ini belum membuktikan implementasi atau test aplikasi.

- Selesaikan database prerequisite sebelum shared contract.
- Commit shared schema yang sudah diuji sebelum consumer backend/frontend dimulai.
- Jalankan test terarah dahulu; broad gate berjalan setelah kode stabil.
- Gunakan satu pemilik untuk setiap pasangan database/Redis test.
- Jalankan migration test terpisah jika migration berubah.
- Pertahankan gate security, code review, CI, dan evidence yang diwajibkan repository.
- Siapkan UIT lengkap sebelum browser verification; catat setiap verifikasi yang belum tersedia.
- Jangan menganggap build atau test logika sebagai bukti tampilan dan alur browser.
