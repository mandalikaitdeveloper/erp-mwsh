# CODE branch review r2 — Recommendation approval (T85)

- Reviewed commit: 9944438c95 (delta c7e94dce2e..9944438c95: the fixes of round 1)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 2 slices (BE, FE), delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Verdict: REVISE (BE: 1 high, 2 medium, 2 low; FE: 2 medium, 4 low; BE-R2-F2 and FE-R2-F1 are one finding)
- Round: 2
- Review checkout: detached scratch checkout at 9944438c95; `git status --short` empty before and after

## Slice BE

Verdict: REVISE
Summary: [Certain] Delta BE pada `9944438c95` masih memungkinkan Work Order masuk ke unit `APPROVED` tanpa pemeriksaan tahap. Indikator kurs masih berbeda dari preview dan approve untuk sisa FG di bawah 1 PCS. Simpan Discontinue juga masih dapat menghasilkan Draft PO yang melampaui batas kontrak Purchase.

Findings:

- id: BE-R2-F1
  severity: high
  rule: BR3, D14
  path: apps/api/src/modules/application/forecast/internal/sign-off/recommendation-group-move.shared.ts:230
  evidence: Lock baru menutup balapan perubahan `source` pada supplier yang sudah ada. Jika supplier inline belum ada saat prediksi, edit memakai `LOCAL` dari payload. `supplier.service.ts:125` dapat membuat slug yang sama sebagai `IMPORT` tanpa lock domain, lalu `item-supplier.service.ts:174` memakai supplier tersebut. Jika Work Order General pertama muncul setelah pembacaan awal dan sebelum item dikunci, pemeriksaan akhir melewati item itu karena `fence.before` belum memiliki bulan. Edit dapat memindahkan Work Order ke `FP_IMPORT` yang sudah `APPROVED`.
  fix: Periksa grup tujuan aktual terhadap cakupan lock untuk setiap Work Order yang terlihat setelah item dikunci. Batalkan transaksi dengan `RECOMMENDATION_LOCK_SET_CHANGED` jika cakupannya kurang.
- id: BE-R2-F2
  severity: medium
  rule: BR8, BR16, BR24
  path: apps/api/src/modules/application/forecast/recommendation/recommendation.read.shared.ts:296
  evidence: Untuk Work Order FG 10 PCS dengan 9,5 PCS teralokasi, link USD, dan tanpa kurs valid, pembacaan detail dan daftar memakai sisa mentah 0,5 PCS. Keduanya menampilkan `RATE_MISSING`. Preview dan approve memakai klasifikasi yang sama di `recommendation-approval.classify.shared.ts:317`. Klasifikasi menurunkan sisa ke 0 PCS, sehingga unit dapat disetujui tanpa Draft PO atau kurs.
  fix: Gunakan fungsi sisa dan presisi item yang sama pada pembacaan unit, preview, dan approve. Uji detail dan daftar untuk sisa 0,5 PCS dan 1,5 PCS tanpa kurs.
- id: BE-R2-F3
  severity: medium
  rule: BR28
  path: apps/api/src/modules/application/forecast/discontinue/material/material.service.ts:260
  evidence: Simpan Discontinue mengambil kuantitas dari hasil perhitungan server, sehingga batas baru pada skema request tidak berlaku. Anchor 500.000.001 dengan rasio kebutuhan komponen 2 menghasilkan 1.000.000.002 unit jika stok dan PO terbuka nol. Kuantitas itu dapat disimpan dan disalin ke Draft PO. Kontrak replace menolak `ordered_qty` dan `allocated_qty` di atas 1.000.000.000 pada `packages/shared/src/purchase/po/po.schema.ts:118`.
  fix: Terapkan batas yang sama sebelum simpan Discontinue. Validasi sisa per unit sebelum approve membuat Draft PO dari Work Order yang sudah tersimpan.
- id: BE-R2-F4
  severity: low
  rule: BR16, BR29
  path: apps/api/src/test/purchase/po/recommendation-approval/recommendation-approval.approve.r2.test.ts:47
  evidence: Tes langsung memasang alokasi 9,5 PCS dan membuktikan approve atas sisa 0,5 PCS. Tes belum menjalankan pembatalan dan penutupan baris 11 PCS yang diminta dalam disposition B2-R1-F1.
  fix: Jalankan skenario 11 PCS melalui pembatalan D9, revisi, dan approve. Periksa alokasi efektif 9,5 PCS dan hasil tanpa Draft PO baru.
- id: BE-R2-F5
  severity: low
  rule: BR15, BR16
  path: apps/api/src/test/forecast/recommendation/recommendation-cross-track.revise-races.test.ts:304
  evidence: Kasus M75-2 membuat receipt sebelum helper di baris 306 menyamakan `item_id` baris PO dengan Work Order. Pemeriksaan identitas item baru berlaku setelah receipt dibuat.
  fix: Siapkan dan periksa identitas item baris PO dan Work Order sebelum membuat receipt.

Round 1 status:

- B1-R1-F1: partly fixed. `item.service.ts:743` mengambil lock sebelum prediksi. Validasi tujuan masih melewatkan skenario supplier inline pada BE-R2-F1.
- B1-R1-F2: partly fixed. `recommendation.read.shared.ts:293` menghitung alokasi dan menghilangkan blocker untuk sisa nol. Sisa FG positif di bawah 1 PCS masih memicu blocker.
- B2-R1-F1: partly fixed. Preview dan approve memakai sisa yang sudah dibulatkan ke bawah di `recommendation-approval.classify.shared.ts:317`. Pembacaan unit dan skenario D9 penuh masih terbuka.
- B2-R1-F2: partly fixed. `rm-forecast.numeric.ts:18` membatasi save RM, koreksi RM, upsert Prodev, dan koreksi Kandidat WO. Simpan Discontinue masih dapat menulis kuantitas di atas batas.
- T1-R1-F1: fixed. `recommendation-cross-track.approve-races.test.ts:348` memeriksa `ShareLock` approve dan `ExclusiveLock` penulis supplier yang menunggu.
- T1-R1-F2: fixed. `recommendation-cross-track.approve-races.test.ts:478` menunjuk kasus held-item-lock AC55. Laporan perbaikan mencatat kasus itu gagal saat klasifikasi dipindah sebelum lock item.
- T1-R1-F3: fixed. `recommendation-cross-track.revise-races.test.ts:347` menahan row PO saja dan memeriksa revise menunggu sebelum membaca saldo baru.
- T1-R1-F4: partly fixed. `recommendation.revise.fixtures.ts:73` menyamakan dan memeriksa `item_id`. Kasus M75-2 masih membuat receipt sebelum pemeriksaan.
- T1-R1-F5: fixed. `recommendation-cross-track.revise-flows.test.ts:281` memeriksa signature aktif serta email, nama, dan ID signature pada setiap Work Order.
- T1-R1-F6: fixed. `recommendation-cross-track.replay-flows.test.ts:306` mengisi 1.900 Work Order positif dan baris 326 memeriksa semuanya `APPROVED` sebelum revisi.
- T1-R1-F7: fixed. `recommendation-cross-track.replay-flows.test.ts:588` memeriksa halaman kedua berisi `lastKey` dan ID itu tidak muncul pada halaman pertama.

Coverage: Delta BE ronde 2, jalur terkait untuk lock grup, saldo alokasi, `RATE_MISSING`, preview dan approve, batas kuantitas, serta bukti tes ronde 1. Daftar L568 memuat kedua pemanggil lintas modul di `candidates.legacy-closing.test.ts:615`.

Limitations: Pemeriksaan statis. SHA checkout, kondisi data produksi, dan perilaku runtime belum diverifikasi secara independen. Hasil mutasi berasal dari laporan perbaikan.

## Slice FE

Verdict: REVISE
Summary: [Certain] Dua temuan medium masih terbuka. `RATE_MISSING` dapat menghalangi unit yang bisa disetujui, dan balapan saat membaca ulang lintas bulan dapat membuat dialog persetujuan massal terus memuat.

Findings:
- id: FE-R2-F1
  severity: medium
  rule: BR8, BR24
  path: apps/api/src/modules/application/forecast/recommendation/recommendation.read.shared.ts:296
  evidence: Untuk FG dengan sisa 0,5 PCS, supplier USD, dan kurs kosong, pembacaan menandai `RATE_MISSING` karena sisa mentah lebih dari nol. Unit keluar dari daftar Siap. Pratinjau dan approve sama-sama memakai `classifyEntries`, yang memotong sisa menjadi 0 PCS dan menyetujui unit tanpa Draft PO.
  fix: Gunakan fungsi pembulatan sisa yang sama pada pembacaan unit dan `classifyEntries`. Uji status Siap, pratinjau, dan approve dengan sisa FG di bawah 1 PCS dan kurs kosong.

- id: FE-R2-F2
  severity: medium
  rule: BR8
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet-dialogs.tsx:91
  evidence: Pengguna dapat mengganti bulan saat pembacaan ulang cakupan A masih berjalan. Jika pembacaan ulang cakupan B selesai dengan konflik yang masih ada, hasil A yang tiba belakangan dapat menimpa `rereadFinished`. Dialog B kembali memuat tanpa `Coba Lagi`, karena `rereadStarted` sudah mencatat konflik B.
  fix: Kaitkan hasil pembacaan ulang dengan cakupan bulan dan percobaan aktif. Abaikan hasil yang tiba dari percobaan sebelumnya.

- id: FE-R2-F3
  severity: low
  rule: BR8
  path: apps/web/src/features/forecast/recommendation/components/recommendation-approve-dialog.tsx:138
  evidence: Saat konflik bertahan, dialog mengosongkan daftar `EMPTY`, menghentikan status memuat, dan memasang `readFailed`. Pratinjau tetap dikirim untuk entri `SIGNED` dan dapat menampilkan hitungan Draft PO saat dialog menyatakan daftar gagal dimuat.
  fix: Tahan pratinjau baru sampai kedua daftar konsisten. Pertahankan payload yang sudah dikirim untuk `Kirim Ulang`.

- id: FE-R2-F4
  severity: low
  rule: DS-M07, FS12
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet.tsx:281
  evidence: `Periksa Data` mencari bulan permintaan di cache. Jika pengguna membawa pilihan Januari ke Februari dan cache Januari kedaluwarsa setelah lima menit, pemeriksaan dapat berhasil hanya dari daftar Februari. `Coba Lagi` setelah simpan juga hanya membaca filter aktif, meski pembacaan Januari yang gagal.
  fix: Bentuk target pembacaan dari unit dalam payload tersimpan. Jalankan pembacaan meski cache sudah kedaluwarsa. Gunakan kembali target yang gagal saat pengguna memilih `Coba Lagi`.

- id: FE-R2-F5
  severity: low
  rule: FQ02
  path: apps/web/src/test/forecast/recommendation/recommendation-sheet.test.tsx:1222
  evidence: `client.isFetching()` mengembalikan angka. `await` pada angka itu tidak menunggu refresh selesai, sehingga tes dapat memeriksa pilihan B sebelum callback refresh berjalan.
  fix: Tunggu hingga jumlah query unit yang sedang dimuat mencapai nol, lalu periksa bahwa unit B tetap dipilih.

- id: FE-R2-F6
  severity: low
  rule: FT06
  path: apps/web/src/features/purchase/po/components/po-cancelled-sources.tsx:11
  evidence: Komponen baru mendeklarasikan tipe props secara inline. FT06 mewajibkan tipe atau interface props bernama.
  fix: Deklarasikan `PurchaseOrderCancelledSourcesProps` di file komponen.

Round 1 status:
- F1-R1-F1: fixed — `po-detail.tsx:95` menampilkan kartu sumber baca-saja. `po-cancelled-sources.tsx:34` merender sumber dan Priority per baris.
- F1-R1-F2: partly fixed — `recommendation-sheet-dialogs.tsx:74` mendeteksi duplikat dan membaca ulang kedua daftar. Balapan lintas cakupan dan pratinjau saat konflik bertahan masih terbuka.
- F1-R1-F3: partly fixed — `recommendation-sheet.tsx:281` mencakup bulan permintaan selama query masih ada di cache. Setelah cache kedaluwarsa, bulan tersebut dapat terlewat.
- F1-R1-F4: fixed — `recommendation-sheet.tsx:296` mengosongkan pilihan saat simpan terkonfirmasi. Callback hasil refresh hanya mengubah status data.
- F1-R1-F5: fixed — `recommendation-signed-dialogs.tsx:280` dan `:283` memakai `purchaseOrderStatusLabel` untuk PO dengan satu atau beberapa baris.

Coverage: Delta FE `c7e94dce2e..9944438c95`, lima disposisi ronde 1, serta pembacaan `RATE_MISSING`, pratinjau, dan approve untuk B2-R1-F1. Cakupan meliputi perubahan dialog Sheet, pemulihan setelah jawaban hilang, ringkasan PO batal, label status, dan tes yang berubah.

Limitations: Pemeriksaan statis berdasarkan diff dan sumber lokal. SHA checkout dan perilaku runtime belum diverifikasi secara independen. Git, tes, dan gate tidak dijalankan sesuai instruksi.

## Dispositions (orchestrator, ARC)

- BE-R2-F1 (high): accepted. After the item lock, the save checks the actual target group of every WO it sees against the lock scope and answers 409
  `RECOMMENDATION_LOCK_SET_CHANGED` when the scope lacks it (an inline supplier created as IMPORT by another writer, a first General WO after the first read).
- BE-R2-F2 = FE-R2-F1 (medium): accepted. One remainder function with the item unit floor serves the unit read (RATE_MISSING and READY), the preview, and the approve.
  Test a 0.5 PCS and a 1.5 PCS FG remainder without a rate in the detail, the list, the preview, and the approve.
- BE-R2-F3 (medium): accepted. The Discontinue save applies the WO quantity bound to its computed quantity (422 with the field), and the approve checks the remainder of
  each unit against the PO line bound before it writes (the unit is skipped with its cause, never a batch rollback).
- FE-R2-F2 (medium): accepted. A reread result carries its month scope and attempt; a result of an older attempt is ignored.
- BE-R2-F4, BE-R2-F5, FE-R2-F3 to FE-R2-F6 (low): accepted as their fix lines say.
