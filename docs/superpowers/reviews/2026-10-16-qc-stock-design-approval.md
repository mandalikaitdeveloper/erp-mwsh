# Persetujuan Desain QC dan Kondisi Stok

Tanggal: 16 Oktober 2026
Waktu persetujuan pengguna: 11:23 WIB, Asia/Jakarta.
Pernyataan pengguna: approve.

Snapshot yang disetujui: dbf0dae1d56324fa22741b115d6a008833844747.

Dokumen:
- [QC Incoming](../specs/2026-10-16-qc-incoming-design.md).
- [Kondisi stok dan reject FG](../specs/2026-10-16-inventory-stock-condition-design.md).

Persetujuan mencakup rancangan dan default pelaksanaan pada kedua dokumen.
Snapshot tetap dipertahankan tanpa mengubah histori.
Label DRAFT pada snapshot tersebut merujuk keadaan sebelum persetujuan ini.

Persetujuan spec mengizinkan penyusunan kontrak target dan implementation plan.
Persetujuan ini belum memilih execution mode atau executor.
Approval plan tetap mengikuti workflow repository.

Komposisi saldo historis masih harus diverifikasi sebelum migration.
Persetujuan desain tidak menyatakan bahwa seluruh saldo lama merupakan GOOD.

Batas bisnis:
- QC menjadi modul sendiri untuk RM.
- RM memiliki GOOD/HOLD/REJECT.
- FG memiliki GOOD/REJECT dan tidak memiliki proses QC.
- Kekurangan hasil hitung menjadi sisa PO untuk Purchase.
- Sampling dan pinjaman tidak membuka sisa supplier.
- Goods Issue tidak memerlukan approval wajib pada fase awal; log wajib.
- Penyerahan membutuhkan approval Kepala QC lalu Kepala Gudang RM.
- Perpindahan stok terjadi pada konfirmasi penerimaan RM.
- Penggantian supplier karena reject tetap opsional.
- Otomatisasi TTD dan workflow retur fisik lengkap berada di luar scope.

Referensi proses: [ai-development-flow](../../ai-development-flow.md).
