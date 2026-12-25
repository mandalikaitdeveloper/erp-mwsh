# CODE branch review r1 — Recommendation approval (T85)

- Reviewed commit: 456a06df7c (feature/recommendation-approval-v3; base staging 09618ab147)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 slices (B1 backend core and contract, B2 backend Purchase, F1 web, T1 integration proofs)
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Verdict: REVISE (B1: 1 high, 1 medium; B2: 2 medium; F1: 2 medium, 3 low; T1: APPROVED, 7 low)
- Round: 1
- Review checkout: detached scratch checkout at 456a06df7c; `git status --short` empty before and after

## Slice B1

Verdict: REVISE
Summary: [Certain] Edit item dapat memindahkan Work Order ke unit yang sudah disetujui tanpa memeriksa tahapnya. Indikator kurs juga dapat menonaktifkan persetujuan ulang yang diterima oleh API.

Findings:
- id: B1-R1-F1
  severity: high
  rule: BR3, D14
  path: apps/api/src/modules/application/item/item.service.ts:741
  evidence: Edit item membaca sumber calon supplier B sebelum mengambil lock `SUPPLIER_CATEGORY`. Misalnya, item X berada di `FP_LOCAL` tanpa WO, dan B berubah dari `LOCAL` ke `IMPORT` setelah prediksi. Pembacaan awal melihat grup asal dan prediksi sama, sehingga tidak mengambil lock unit. Jika WO General 10 kg dibuat sebelum edit mengunci item, `recommendation-group-move.shared.ts:177` melewati pemeriksaan bulan karena perpindahan tidak diprediksi. Baris 239 juga melewati X karena pembacaan awal belum melihat WO. Edit lalu dapat memindahkan WO ke `FP_IMPORT` yang sudah `APPROVED`, tanpa pemeriksaan tahap atau event perpindahan.
  fix: Ambil lock domain sebelum membaca calon supplier. Validasi grup tujuan dan cakupan lock terhadap WO yang terlihat setelah item dikunci.

- id: B1-R1-F2
  severity: medium
  rule: BR8, BR16, BR24
  path: apps/api/src/modules/application/forecast/recommendation/recommendation.read.shared.ts:315
  evidence: Pembacaan unit menetapkan `RATE_MISSING` dari WO positif dengan supplier non-IDR tanpa menghitung sisa alokasi. Misalnya, WO 100 kg telah teralokasi penuh pada PO IDR yang selesai. Setelah revisi, mata uang link supplier berubah ke USD dan PPIC mengajukan ulang. Tanpa snapshot kurs valid, unit hilang dari tab Siap dan tombol Setujui pada panel dinonaktifkan. `recommendation-approval.classify.shared.ts:302` dan `:320` menghitung sisa 0 kg dan mengizinkan persetujuan ulang tanpa Draft PO baru.
  fix: Gunakan perhitungan sisa alokasi yang sama untuk indikator, preview, dan approve. Tampilkan `RATE_MISSING` hanya jika ada baris non-IDR dengan sisa positif.

Coverage: Urutan lock lintas penulis WO, item, supplier, Prodev, dan PO. Pemeriksaan juga mencakup release guard, backfill legacy, migrasi A/B setelah D9, kontrak bersama, identitas unit, tahap, fingerprint, serta satuan kuantitas pada pembatalan dan revisi.

Limitations: Tinjauan statis memakai diff dan berkas yang tersedia. SHA mengikuti penugasan. Git, `team:whoami`, tes, gate, dan migrasi tidak dijalankan.

## Slice B2

Verdict: REVISE
Summary: [Certain] Dua masalah integrasi ditemukan pada `456a06df7c`. Pembatalan D9 dapat membuat WO FG gagal disetujui ulang, dan approve dapat membuat Draft PO yang tidak bisa disimpan kembali melalui API Purchase.

Findings:
- id: B2-R1-F1
  severity: medium
  rule: BR16, BR29
  path: apps/api/src/modules/application/purchase/po/po.service.ts:2137
  evidence: Draft FG berisi 11 PCS dengan alokasi WO 10 PCS dan kuantitas manual 1 PCS. Setelah penerimaan 10 PCS, batalkan 0,5 PCS dari kuantitas manual, lalu tutup sisa 0,5 PCS. D9 membebankan penutupan itu ke alokasi, sehingga tersisa 9,5 PCS teralokasi dan kuantitas terbuka PO menjadi nol. Revisi dapat berjalan. Saat WO tetap 10 PCS, approve ulang menghitung Draft PO 0,5 PCS di `recommendation-approval.classify.shared.ts:306`. Validasi bilangan bulat FG di `apps/api/src/lib/item-unit-quantity.ts:20` menolaknya dengan 422 dan menggulung balik seluruh batch.
  fix: Selaraskan pembagian pembatalan D9 dengan presisi alokasi FG sambil mempertahankan penutupan baris. Klasifikasikan sisa pecahan yang sudah tersimpan sebelum batch menulis hasil.
- id: B2-R1-F2
  severity: medium
  rule: BR28, H01
  path: apps/api/src/modules/application/purchase/po/recommendation-approval/recommendation-approval.write.shared.ts:225
  evidence: WO RM 1.000.000.001 PCS dengan harga Rp1 per PCS lolos skema WO dan batas total PO. Approve dapat menyimpan jumlah itu sebagai `ordered_qty` dan `allocated_qty`. PUT Draft PO menolak kedua nilai tersebut karena `packages/shared/src/purchase/po/po.schema.ts:29` membatasi kuantitas hingga 1.000.000.000. BR28 juga menolak pengurangan alokasi, sehingga Purchase tidak dapat menyimpan perubahan catatan sambil mempertahankan baris.
  fix: Selaraskan rentang kuantitas Draft PO otomatis dengan kontrak replace. Jika batas tetap berlaku, laporkan kuantitas yang melampauinya per unit sebelum approve menulis.

Coverage: Saya memeriksa idempotensi approve, pencegahan Draft PO ganda, pengelompokan Merge dan Separate, snapshot Priority, serta guard hapus dan replace. Saya juga menelusuri kedua peta detail PO, urutan kunci supplier sebelum PO pada penulis Purchase dan QC termasuk D9, serta jalur legacy Kandidat WO.

Limitations: Pemeriksaan statis memakai diff, sumber lokal, dan bukti integrasi yang tersedia. SHA checkout dan perilaku runtime tidak diverifikasi secara independen karena Git, tes, dan gate tidak dijalankan sesuai instruksi.

## Slice F1

Verdict: REVISE
Summary: [Certain] Setelah pembatalan penuh D9, detail PO kehilangan jejak sumber Recommendation. Pembacaan Siap dan Kosong yang terpisah juga dapat menghasilkan batch dengan unit duplikat dan memblokir persetujuan.

Findings:
- id: F1-R1-F1
  severity: medium
  rule: BR22
  path: apps/web/src/features/purchase/po/components/po-detail.tsx:351
  evidence: Jika seluruh 10 kg pada satu-satunya baris PO Recommendation dibatalkan sebelum penerimaan, PO menjadi `CANCELLED`. Setelah dialog ditutup, halaman beralih ke `PurchaseOrderCancelledSummary`, yang tidak menampilkan kolom Sumber. API tetap mengirim `recommendation_lines` melalui `apps/api/src/modules/application/purchase/po/po.service.ts:440`.
  fix: Pertahankan ringkasan pembatalan dan tampilkan sumber serta Priority per baris dalam tampilan baca-saja.
- id: F1-R1-F2
  severity: medium
  rule: BR8, H01
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet-dialogs.tsx:54
  evidence: Pembacaan `EMPTY` dapat menangkap unit A saat kosong. Jika PPIC mengisi WO dan mengajukan A sebelum pembacaan `READY`, hasil `READY` juga memuat A. Saat Manager SC menyertakan unit kosong, `recommendation-batch.ts:64` memasukkan A sebagai `EMPTY` dan `SIGNED`. Skema bersama di `packages/shared/src/forecast/recommendation/recommendation-approval.schema.ts:59` menolak pratinjau seluruh batch.
  fix: Deteksi unit dengan identitas yang sama di kedua hasil. Muat ulang kedua daftar sebelum membangun pratinjau apabila tahapnya bertentangan.
- id: F1-R1-F3
  severity: low
  rule: DS-M07, FS12
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet.tsx:271
  evidence: Pilihan Januari bertahan saat filter Sheet berpindah ke Februari. Jika jawaban persetujuan unit Januari hilang, “Periksa Data” hanya memuat ulang daftar Februari karena targetnya mengikuti filter Sheet saat ini.
  fix: Tetapkan target “Periksa Data” dari unit dalam permintaan yang tersimpan. Pertahankan key dan payload awal untuk “Kirim Ulang”.
- id: F1-R1-F4
  severity: low
  rule: "-"
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet.tsx:273
  evidence: Persetujuan unit A dapat menutup dialog sebelum pemuatan ulang selesai. Jika pengguna memilih unit B selama pemuatan itu, callback untuk A mengosongkan pilihan B melalui `setSelected(new Map())`.
  fix: Bersihkan pilihan yang diproses saat penyimpanan dikonfirmasi. Gunakan callback pemuatan ulang hanya untuk memperbarui status pemuatan.
- id: F1-R1-F5
  severity: low
  rule: FU07, DS-W03
  path: apps/web/src/features/forecast/recommendation/components/recommendation-signed-dialogs.tsx:276
  evidence: Dialog Mulai Revisi menampilkan `Status PENDING_APPROVAL` langsung dari API. Label baku “Menunggu Persetujuan” tersedia di `apps/web/src/features/purchase/po/po.labels.ts:18`.
  fix: Gunakan `purchaseOrderStatusLabel` pada tampilan penghambat dengan satu maupun beberapa baris PO.

Coverage: Sheet dan dialog Recommendation, fingerprint dan replay, izin UI terhadap route backend, serta detail PO, Hapus Draf, dan pembatalan D9. Bukti integrasi T80 dan T95 diperiksa secara statis.
Limitations: SHA mengikuti informasi yang diberikan. Git, tes, gate, dan browser tidak dijalankan sesuai instruksi.

## Slice T1

Verdict: APPROVED
Summary: [Certain] Review slice T1 pada `456a06df7c` menemukan tujuh celah pembuktian tes berlevel low. Tidak ada temuan high atau medium.

Findings:

- id: T1-R1-F1
  severity: low
  rule: D14, T07
  path: apps/api/src/test/forecast/recommendation/recommendation-cross-track.approve-races.test.ts:332
  evidence: M74-3 memeriksa identitas domain lock dan PID pemblokir. Jika approve mengambil `SUPPLIER_CATEGORY` eksklusif, supplier update tetap menunggu PID yang sama dan seluruh assertion tetap lulus.
  fix: Periksa mode lock yang dipegang PID approve dan mode yang ditunggu PID supplier update di `pg_locks`.

- id: T1-R1-F2
  severity: low
  rule: D14, T07, AC55, AC55b
  path: apps/api/src/test/forecast/recommendation/recommendation-cross-track.approve-races.test.ts:470
  evidence: Ketiga kasus M74-6 menyelesaikan pergantian supplier saat approve masih menunggu row supplier S0. Pembacaan ulang yang dipindah ke antara lock supplier dan lock item tetap melihat perubahan itu dan lulus.
  fix: Pertahankan skenario item save. Rujuk dan mutasikan skenario held-item-lock yang sudah ada di `recommendation-approval.approve.order.test.ts:383` untuk membuktikan urutan pembacaan.

- id: T1-R1-F3
  severity: low
  rule: D14, T07
  path: apps/api/src/test/forecast/recommendation/recommendation-cross-track.revise-races.test.ts:278
  evidence: Pada M75-1, cancel memegang row supplier sampai commit. Jika `FOR SHARE` pada row PO dihapus dari `lockLinkedPurchaseOrders`, revise tetap menunggu supplier dan membaca `open_qty` 6. Probe M75-2 memeriksa lock PO milik cancel.
  fix: Tambahkan skenario yang hanya menahan row PO. Pastikan revise menunggu row itu dan baru membaca kuantitas setelah lock dilepas.

- id: T1-R1-F4
  severity: low
  rule: BR15, BR16
  path: apps/api/src/test/forecast/recommendation/recommendation-cross-track.revise-flows.test.ts:159
  evidence: `seedItemOrderedPo` membuat item baru untuk setiap PO line. T76 lalu memasang alokasi dari WO milik item lain. T75 memakai pola yang sama di `recommendation-cross-track.revise-races.test.ts:259` dan `:306`.
  fix: Buat PO line dari item WO yang sama. Periksa kesamaan `item_id` sebelum menjalankan receipt, cancel, atau revise.

- id: T1-R1-F5
  severity: low
  rule: AC23d
  path: apps/api/src/test/forecast/recommendation/recommendation-cross-track.revise-flows.test.ts:264
  evidence: Tes memeriksa email dan nama yang berbeda dari snapshot lama. Manager fixture tidak memiliki signature, sehingga penghapusan penulisan `approved_signature_id` tetap lulus.
  fix: Gunakan Manager SC dengan signature aktif. Cocokkan email, nama, dan ID signature setiap WO dengan snapshot APPROVER baru.

- id: T1-R1-F6
  severity: low
  rule: AC16i
  path: apps/api/src/test/forecast/recommendation/recommendation-cross-track.replay-flows.test.ts:306
  evidence: Dari 1.900 WO awal, 1.897 berkuantitas nol. Assertion memeriksa tiga unit disetujui dan 1.900 row tersedia. Skenario membuktikan urutan replay terhadap batas WO, sementara persetujuan 1.900 WO yang disebut T78 belum terbukti.
  fix: Gunakan 1.900 WO positif dan periksa jumlah WO yang menjadi `APPROVED` sebelum memulai revisi.

- id: T1-R1-F7
  severity: low
  rule: AC43
  path: apps/api/src/test/forecast/recommendation/recommendation-cross-track.replay-flows.test.ts:581
  evidence: Halaman kedua hanya diperiksa panjangnya dan `next_cursor`. Jika cursor mengulang unit terakhir halaman pertama, tes tetap lulus selama pembacaan baru setelah approve menemukan `lastKey`.
  fix: Periksa bahwa halaman kedua berisi `lastKey` dan ID itu tidak muncul pada halaman pertama.

Coverage: Delapan file tes pada `t1.diff`, baris plan T74–T80 dan T95, ledger `integration`, serta bukti mutasi terkait. Cakupan meliputi konkurensi, replay, revisi, interaksi cancel D9, respons detail PO, dan navigasi serta refetch Kandidat WO.

Limitations: Penilaian statis atas slice T1 dan bukti yang tersedia. Eksekusi tes, mutasi, dan gate tidak diverifikasi ulang sesuai batas review.

## Dispositions (orchestrator, ARC and QA)

- B1-R1-F1 (high): accepted. The item edit takes the SUPPLIER_CATEGORY domain lock before it reads the candidate supplier source, and it validates the target group
  and the lock scope against the WOs it sees after the item lock. Test the interleave of the finding (B changes LOCAL → IMPORT after the prediction, a General WO
  created before the item lock): the edit answers 409 and moves nothing.
- B1-R1-F2 (medium): accepted. `RATE_MISSING` counts only a non-IDR line with a positive remaining allocation, with the same remaining calculation as the preview and the
  approve (`recommendation-approval.classify.shared.ts:302`, `:320`).
- B2-R1-F1 (medium, ARC decision): accepted. The approve classify floors the remaining quantity of a WO to the precision of its item unit (whole units for an integer
  item) before it builds a Draft PO line; a remaining below one whole unit adds no line. So a fractional rest that a D9 close left on an FG allocation never fails the
  batch with 422. The D9 close rule stays as released. Test the 11 PCS case of the finding.
- B2-R1-F2 (medium, ARC decision): accepted. The WO quantity in the shared contract gets the same upper bound as the PO line quantity (1,000,000,000), so an automatic
  Draft PO line always fits the replace contract. Test the bound on the WO write and on the approve.
- F1-R1-F1 (medium): accepted. The cancelled PO summary shows the Recommendation source and Priority per line, read-only.
- F1-R1-F2 (medium): accepted. The bulk dialog finds a unit that is in both the EMPTY and the READY read, reads both lists again, and builds the preview only from a
  consistent pair.
- F1-R1-F3 to F5, T1-R1-F1 to F7 (low): accepted as their fix lines say.
