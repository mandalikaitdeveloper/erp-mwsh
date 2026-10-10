# Work Order Candidates, Correction, RBAC, dan History — Agreed Scope

> **Superseded (2026-10-10):** Work Order approval and the correction proposal now live in Purchase Candidates (`/purchase/po/candidates/<bucket>/:rm_slug/work-order/approve` and `.../correction`, keys `purchase:po:<category>:candidate-approve|candidate-correction`). Forecast RM keeps create/edit/reset and history only. See CHANGELOG.

Status: keputusan scope disetujui dalam percakapan 2026-10-10. Ini catatan
keputusan produk, bukan spec teknis final atau izin implementasi. Branch:
`feature/work-order-candidates`. Spec teknis dan plan menyusul setelah inspeksi.

## Candidates

- Satu daftar Candidates dengan badge status Work Order.
- WO DRAFT langsung terlihat; WO APPROVED tetap terlihat sesuai filter periode
  dan aturan kandidat yang berlaku.
- Detail kandidat dapat dibuka sebelum approval untuk melihat kebutuhan.
- Pilih Supplier dan Masuk Draft PO disembunyikan sebelum APPROVED.
- Backend wajib memvalidasi approval sebelum aksi kandidat masuk Draft PO.
- Perbaikan relasi WO–item PO pada jalur Candidates termasuk scope dan sudah
  diizinkan user, agar guard penggunaan WO bekerja pada jalur tersebut juga.
- WO saat ini memiliki DRAFT dan APPROVED; tidak menambah status pending approval.

## Correction dan nilai WO

- Tambahkan correction per item pada tabel Recommendation RM.
- Correction adalah usulan quantity terpisah, bukan perubahan otomatis quantity
  Work Order atau nilai recommendation hasil perhitungan.
- Pengguna tetap mengedit quantity WO secara manual melalui permission edit.
- Nilai awal WO dan riwayat perubahannya harus dapat ditelusuri; correction
  tidak menimpa nilai asli WO.
- Alasan correction opsional.
- Approval saja tidak mengunci edit/correction dalam scope ini.
- Jika quantity WO APPROVED diedit dan WO belum digunakan di PO, simpan
  quantity baru lalu kembalikan status ke DRAFT; approval lama tidak berlaku
  untuk quantity baru dan wajib approval ulang. Keputusan ini disetujui user.
- Perubahan correction saja tidak mengubah quantity/status WO karena correction
  tetap usulan terpisah, bukan perubahan pesanan kerja.
- WO yang sudah digunakan di PO tidak boleh direset atau diubah. Detail guard
  wajib diselaraskan dengan relasi WO/PO aktual dan aturan purchase, termasuk
  perlindungan concurrency; tidak boleh hanya mengandalkan tombol frontend.

## RBAC

- Pisahkan kemampuan create/edit WO, approve WO, dan correction.
- Pengguna yang membuat/mengedit WO boleh approve WO yang sama jika memiliki
  permission approve; tidak menambah separation-of-duties untuk WO.
- Penamaan key, mapping permission lama, dan seed role ditentukan dalam spec
  teknis berdasarkan registry aktual; tidak memperluas akses secara implisit.

## Logging khusus

- Sediakan riwayat khusus seperti PO untuk WO dan correction.
- Catat pelaku, waktu, aksi, nilai sebelum/sesudah, dan alasan bila diisi.
- Perubahan manual WO dan perubahan correction sama-sama dapat ditelusuri.
- Penyimpanan history harus konsisten secara atomik dengan mutation terkait.

## Di luar scope

- Approval menuju finalized Recommendation/Forecast RM.
- Freeze/snapshot nilai Recommendation atau Forecast RM saat finalized.
- Referensi untuk pembahasan finalized berikutnya:
  `2026-10-07-forecast-finalized-freeze-design.md` (Forecast FG); bukan otomatis
  menerapkan aturan FG ke RM.

## Konteks implementasi yang telah diperiksa

- `purchase/po/candidates/candidates.service.ts`: daftar saat ini hanya
  mengambil WO APPROVED. Payload belum membawa status WO.
- `forecast/rm/rm-forecast.service.ts`: save hanya mengubah DRAFT; APPROVED
  saat ini perlu reset sebelum quantity diubah. Perilaku ini perlu diselaraskan
  dengan keputusan approval tidak menjadi lock permanen.
- `RMWorkOrder` menyimpan quantity/status/approver dan memiliki relasi
  `po_allocations`; belum memiliki field correction atau history khusus.
- Jalur kandidat add-to-draft yang diperiksa menulis manual quantity dengan
  allocations kosong. Jangan mengasumsikan setiap PO dari Candidates sudah
  mempunyai relasi WO; telusuri ini sebelum mendesain guard penggunaan di PO.
