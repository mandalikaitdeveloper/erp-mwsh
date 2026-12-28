# CODE review r2 — Recommendation approval, track fe-recommendation

- Reviewed commit: 86afb1233c (delta e601c82909..86afb1233c, branch feature/recommendation-approval-v3-fe-recommendation)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 3 parallel slices, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_2af514b47ad7
- Verdict: REVISE (R1: 4 medium, 2 low; R2: 5 medium, 3 low; R3: 4 medium, 2 low; no high)
- Round: 2
- Review checkout: detached scratch checkout at 86afb1233c; `git status --short` empty before and after

## Slice R1

Verdict: REVISE
Summary: [Certain] Delta masih menyisakan dua celah pada aksi Priority Prodev. Perubahan dialog juga dapat memuat ulang unit yang salah dan menahan aksi sah pada unit lain.

Findings:
- id: R1-R2-F1
  severity: medium
  rule: FS01, BR3
  path: apps/web/src/features/prodev/components/recommendation/index.tsx:109
  evidence: Akun dengan `prodev:read` dan `forecast:rm:submit` mendapat menu Priority, tetapi pemilih “Periode WO” masih bergantung pada `canEdit`. Jika WO yang ingin diubah berada di luar periode bawaan, akun tersebut tidak bisa memilih periodenya dari layar.
  fix: Tampilkan pemilih periode bagi pemegang izin Priority. Pertahankan `canEdit` untuk koreksi dan edit kuantitas.

- id: R1-R2-F2
  severity: medium
  rule: FD04, BR2
  path: apps/web/src/features/prodev/components/recommendation/index.tsx:116
  evidence: Pemilih bulan mengosongkan pilihan, tetapi navigasi Back pada rute yang sama melewati handler itu. Pilih material di Februari, lalu kembali ke Januari. Jika material tampil pada kedua periode, menu bulk memakai WO Januari untuk pilihan Februari.
  fix: Kaitkan pilihan dengan periode aktif. Abaikan pilihan lama ketika periode URL berubah, termasuk lewat Back dan Forward.

- id: R1-R2-F3
  severity: medium
  rule: FS12, BR12
  path: apps/web/src/features/forecast/recommendation/components/recommendation-unit-panel.tsx:202
  evidence: Dialog memakai `opened.view` untuk payload, tetapi `refreshQueryKeys` mengikuti `unit` aktif. Jika Back membuka periode lain yang sudah ada di cache, dialog lama tetap terpasang. “Periksa Data” kemudian membaca periode baru, sedangkan “Kirim Ulang” mengirim permintaan periode lama.
  fix: Gunakan identitas unit dari dialog untuk “Periksa Data” dan pemuatan ulang setelah replay berhasil.

- id: R1-R2-F4
  severity: medium
  rule: FS12, DS-M07
  path: apps/web/src/features/forecast/recommendation/components/recommendation-unit-panel.tsx:140
  evidence: Jika navigasi periode melepas dialog saat permintaan Januari berjalan, slot tetap hidup. Setelah unit Februari terbaca, `otherUnitAttempt` menonaktifkan aksi Februari meski unit tersebut memenuhi syarat. Tes `recommendation-signed-dialogs.test.tsx:841` mengunci perilaku ini.
  fix: Batasi pemulihan pada dialog asal. Lepaskan penguncian aksi unit lain dari status permintaan tersebut.

- id: R1-R2-F5
  severity: low
  rule: DS-G05
  path: apps/web/src/features/forecast/rm/components/priority-controls.tsx:172
  evidence: Ringkasan jumlah hanya muncul saat `offPageCount > 0`. Jika pengguna memilih tiga baris pada satu halaman dan hanya satu punya WO, menu menjalankan perubahan pada satu WO tanpa menyebut jumlahnya sebelum tindakan.
  fix: Tampilkan jumlah WO yang akan diubah dan jumlah pilihan yang dilewati untuk setiap aksi parsial.

- id: R1-R2-F6
  severity: low
  rule: FT05
  path: apps/web/src/features/forecast/recommendation/components/recommendation-pager.tsx:11
  evidence: `useLastValidPage` memakai `useEffect` untuk menyalin halaman terakhir yang valid ke state. FT05 melarang efek untuk menurunkan atau menyalin state.
  fix: Sesuaikan state halaman secara kondisional saat render ketika total yang terbaca membuat halaman aktif tidak valid.

Round 1 status:
R1-R1-F1: fixed — `use.recommendation.ts:169` mempertahankan lifecycle permintaan yang sudah dikirim. Tes Ajukan memeriksa body dan kunci yang sama setelah refetch.  
R1-R1-F2: fixed — snapshot `opened.view` mempertahankan maker atau approver untuk replay ketika refetch unit yang sama menghapus tanda tangan aktif.  
R1-R1-F3: partly fixed — slot bertahan saat panel berganti ke skeleton. Penguncian unit lain tercatat di R1-R2-F4. Pemulihan lintas tab berada di luar cakupan.  
R1-R1-F4: fixed — `isLegacyApprovalOpen` membatasi Review, dialog per WO, dan bulk approval pada unit legacy yang belum selesai.  
R1-R1-F5: partly fixed — menu dan checkbox mengikuti izin submit. Pemilihan periode masih bergantung pada `canEdit`, seperti tercatat di R1-R2-F1.  
R1-R1-F6: fixed — Reset punya pemeriksaan izin sendiri. Tahap terkunci dan alokasi menahan Reset, dan dialog menahan Hapus untuk WO beralokasi.  
R1-R1-F7: partly fixed — `use.discontinue-material.ts:84` membatasi query CSV ke field yang diterima schema. Bagian kontrak mengikuti keputusan merge ARC.  
R1-R1-F8: fixed — RM dan Discontinue meneruskan `offPageCount`. Menu menyebut jumlah target dan pilihan lintas halaman yang dilewati.  
R1-R1-F9: partly fixed — pemilih periode mereset halaman saat filter Priority aktif dan mengosongkan pilihan. Navigasi riwayat URL masih menyisakan pilihan, seperti tercatat di R1-R2-F2.  
R1-R1-F10: fixed — `recommendation-unit-actions.ts:37` menahan empat aksi bertanda tangan saat act-as. Mulai Revisi tetap mengikuti izin submit.  
R1-R1-F11: fixed — renderer Prodev dan Discontinue mengosongkan baris cetak pada `CONFIRMED_EMPTY`, sehingga pesan konfirmasi menggantikan tabel.  
R1-R1-F12: fixed — kedua hook cetak menandai hasil sebagai parsial saat filter Priority terisi.  
R1-R1-F13: fixed — `forecast-print.ts:197` meneruskan status `STALE` ke renderer saat ada blocker `SIGN_OFF_STALE`.  
R1-R1-F14: fixed — halaman 2 dengan `total: 20` kembali ke halaman 1 dan menampilkan 20 baris. Tes memeriksa skenario ini.  
R1-R1-F15: fixed — `recommendation-unit-panel.tsx:166` menampilkan “Coba Lagi”. Panel menandai angka lama dan menahan aksi setelah refetch gagal.  
R1-R1-F16: fixed — `material-columns.tsx:41` memakai `has_allocation` untuk menampilkan alasan Hapus dinonaktifkan bagi pemegang izin penulisan WO.  
R1-R1-F17: fixed — tes panel mengisi slot sebelum refetch dan memeriksa kunci serta payload. Tes dialog juga membandingkan body replay dengan kiriman pertama.  
R1-R1-F18: fixed — `recommendation-unit-tabs.test.tsx:244` menahan respons Riwayat dan memeriksa skeleton hingga baris muncul.  
R1-R1-F19: fixed — laporan T61 ronde 1 mencatat dua mutasi AC23b. Kedua log menunjukkan tes gagal, dan tes memeriksa pesan field serta `errorAtom` kosong.  
R1-R1-F20: not fixed — bukti visual dijadwalkan untuk live QA sesuai keputusan pengguna.

Coverage: Delta `86afb1233c` untuk slice R1, regresi yang terhubung langsung dengan perubahan, serta bukti untuk seluruh temuan R1.

Limitations: Pemeriksaan statis baca-saja. Git, tes, gate, dan browser tidak dijalankan. Bukti eksekusi berasal dari log pelaksana.

## Slice R2

Verdict: REVISE
Summary: [Certain] Setujui Semua masih bisa kehilangan akses ke Kirim Ulang ketika pembacaan ulang gagal. Dialog juga bisa menampilkan pengelompokan atau cakupan yang berbeda dari payload, dan urutan pilihan lintas bulan masih bisa mengubah unit yang diproses lebih dulu.

Findings:
- id: R2-R2-F1
  severity: medium
  rule: FS12, DS-M07, BR12
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet-dialogs.tsx:59
  evidence: Buka Setujui Semua dari tab Siap, biarkan respons persetujuan hilang, lalu klik Periksa Data. Jika pembacaan READY untuk bulan yang sama gagal, cabang `isError` mengganti dialog persetujuan. Kirim Ulang hilang dan tombol Tutup melewati konfirmasi penutupan saat hasil masih belum pasti.
  fix: Pertahankan dialog persetujuan selama slot memegang attempt. Tampilkan kegagalan pembacaan ulang di dalam dialog tersebut dan pertahankan Kirim Ulang.

- id: R2-R2-F2
  severity: medium
  rule: FS12, DS-M07, BR9
  path: apps/web/src/features/forecast/recommendation/components/recommendation-approve-dialog.tsx:289
  evidence: `scopeLocked` menahan pilihan bulan dan unit kosong, tetapi `RadioGroup` masih menerima perubahan. Jika pengguna mengirim Gabung lalu memilih Pisah setelah respons hilang, dialog menampilkan Pisah sementara Kirim Ulang mengirim Gabung dari slot.
  fix: Kunci pilihan pengelompokan sejak pengiriman dimulai. Tampilkan `grouping` dari payload yang tersimpan selama attempt masih dipegang.

- id: R2-R2-F3
  severity: medium
  rule: BR9
  path: apps/web/src/features/forecast/recommendation/components/recommendation-approve-dialog.tsx:131
  evidence: `batchKey` hanya memuat mode dan identitas unit. Setelah 409 menampilkan Gabung 1 dan Pisah 4, Perbarui Pratinjau dapat mengembalikan Gabung 1 dan Pisah 2 untuk unit yang sama. `conflictCounts` tetap mengalahkan hasil baru.
  fix: Ikat hitungan konflik ke payload lengkap. Ganti hitungan konflik dengan hasil pratinjau baru setelah pembacaan ulang berhasil.

- id: R2-R2-F4
  severity: medium
  rule: BR8, AC43d, AC43f
  path: apps/web/src/features/forecast/recommendation/components/recommendation-approve-dialog.tsx:157
  evidence: Dengan satu unit siap berisi 1.200 WO pada Januari dan satu lagi pada Februari, batch hanya memuat Januari. `monthsText` tetap memakai kedua bulan dari filter. Untuk batch yang seluruhnya `EMPTY`, deskripsi dialog di baris 218 masih mengatakan persetujuan membuat Draft PO.
  fix: Bentuk teks cakupan dari bulan pada `entries`. Sesuaikan deskripsi dialog dengan hasil konfirmasi kosong saat seluruh entri bertipe `EMPTY`.

- id: R2-R2-F5
  severity: medium
  rule: BR8, R32
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet.tsx:147
  evidence: Centang unit Januari dengan 1.200 WO. Ubah filter ke Februari saja dan centang satu unit dengan 1.200 WO. Unit Februari mendapat indeks tabel aktif, sedangkan Januari ditempatkan setelah baris aktif. Batch mengirim Februari lebih dulu, meski urutan server mendahulukan Januari.
  fix: Urutkan seluruh pilihan dengan urutan server `year, month, kind, key` sebelum membangun batch, termasuk pilihan dari pembacaan lain.

- id: R2-R2-F6
  severity: low
  rule: BR8, AC9
  path: apps/web/src/features/forecast/recommendation/components/recommendation-approve-dialog.tsx:286
  evidence: Pilih unit siap Januari dan unit Draf Februari, lalu keluarkan Januari dari cakupan. Februari tetap dipilih, tetapi `entries` kosong dan komponen yang menampilkan alasan “Belum diajukan PPIC” tidak dirender.
  fix: Tampilkan unit yang tidak siap beserta alasannya meski cakupan tidak menghasilkan entri pratinjau.

- id: R2-R2-F7
  severity: low
  rule: FT08
  path: apps/web/src/features/forecast/recommendation/components/recommendation-approve-preview.tsx:65
  evidence: Key `item_id-index` menghapus benturan dalam satu render, tetapi identitas baris berubah saat hasil pratinjau menyisipkan atau mengurutkan ulang catatan MOQ.
  fix: Bentuk key dari data catatan. Gunakan nomor kemunculan hanya untuk catatan dengan data identik.

- id: R2-R2-F8
  severity: low
  rule: FQ08
  path: apps/web/src/test/forecast/recommendation/recommendation-approve-dialog.test.tsx:632
  evidence: Tes hand-off Setujui masih merender pesan halaman dari komponen `Page` buatan tes pada baris 644. Tes baru memakai host produksi untuk 422 supplier, Konfirmasi Kosong, dan Mulai Revisi.
  fix: Uji refresh gagal setelah Setujui melalui `RecommendationMonthSheet`. Periksa pesan setelah Hasil ditutup.

Round 1 status:
- R2-R1-F1: partly fixed. Lifecycle dan entri yang dikirim dipertahankan saat data berubah. Kegagalan baca dan perubahan pengelompokan masih membuka jalur di R2-R2-F1 dan R2-R2-F2.
- R2-R1-F2: fixed. Snapshot `opened.view` di `recommendation-unit-panel.tsx:201` mempertahankan dialog ketika `maker` atau `approver` hilang.
- R2-R1-F3: fixed. `use.recommendation.ts:128` mendaftarkan kode batas batch untuk kedua aksi. `recommendation-signed-dialogs.tsx:108` menampilkan Kurangi Pilihan.
- R2-R1-F4: fixed. `recommendation-batch.ts:20` menjaga batas unit dan WO, termasuk pengecualian satu unit. `recommendation-signed-dialogs.tsx:198` meneruskan detail field ke form hanya jika `reason` ikut disebut.
- R2-R1-F5: partly fixed. Batch dengan susunan unit berbeda memakai hitungan sendiri. Pratinjau baru untuk batch dengan identitas unit yang sama masih tertutup oleh hitungan 409.
- R2-R1-F6: partly fixed. Nama unit, jumlah per jenis, dan ringkasan pratinjau mengikuti entri. Bulan pada cakupan dan deskripsi batch kosong masih bisa keliru.
- R2-R1-F7: partly fixed. Bulan unit Draf tampil pada cakupan awal. Alasannya hilang jika pengguna menyisakan bulan tanpa entri yang bisa dikirim.
- R2-R1-F8: partly fixed. Urutan centang terbalik pada daftar aktif sudah ditangani. Pilihan dari bulan lain masih ditempatkan setelah daftar aktif.
- R2-R1-F9: fixed. `recommendation-signed-dialogs.tsx:208` mengunci alasan saat pengiriman berjalan dan saat hasil belum pasti.
- R2-R1-F10: fixed. `recommendation-approve-dialog.tsx:185` menampilkan rincian penolakan di dialog Sheet. Tes Sheet pada baris 678 memeriksa SKU dan penyebabnya.
- R2-R1-F11: fixed. Preview membedakan 413, 422 batas WO, dan 429. Ajukan tetap terbuka untuk `RECOMMENDATION_EMPTY`, dan pemetaan pesan menyebut aksi serta tahap terkini.
- R2-R1-F12: fixed. `recommendation-result.tsx:93` memakai judul dan jaminan DS-M07. Dialog penutupan memakai Batal.
- R2-R1-F13: partly fixed. Kedua kuantitas MOQ tampil dengan key berbeda pada satu render. Key masih bergantung pada posisi array.
- R2-R1-F14: fixed. Dialog lama dan dialog Rekomendasi memakai `OwnSignaturePreview`.
- R2-R1-F15: partly fixed. Tes mengirim approve, memeriksa SKU supplier, dan membuktikan hand-off dua aksi tambahan. Hand-off Setujui masih memakai host buatan tes.
- R2-R1-F16: partly fixed. Log mutasi T61 mencatat kegagalan terarah untuk 503, 429, dan 422 supplier. Bukti visual tercatat untuk QA live.

Coverage: Delta ronde 2 untuk slice R2 pada `86afb1233c`, termasuk lima dialog, pemilihan batch, pengelompokan, pemetaan error, tes yang berubah, dan bukti mutasi terkait.

Limitations: Review statis dan baca-saja. Commit dinilai dari delta yang diberikan. Git, tes, gate, dan browser tidak dijalankan.

## Slice R3

Verdict: REVISE
Summary: [Certain] Delta `86afb1233c` menutup aksi lama pada unit RM yang tidak memenuhi syarat dan menambahkan batas bulk. Empat temuan medium masih terbuka pada izin dialog, kelayakan pilihan, urutan batch, dan konfirmasi cakupan bulan.

Findings:
- id: R3-R2-F1
  severity: medium
  rule: BR19, FS01
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet.tsx:293
  evidence: Gate act-as menonaktifkan tombol pembuka. Jika sesi berubah ke act-as setelah dialog terbuka dan izin approve tetap ada, dialog masih dapat mengirim permintaan yang ditolak API dengan 403. Panel unit juga tetap merender dialog yang sudah terbuka pada `recommendation-unit-panel.tsx:200`.
  fix: Terapkan gate sesi aktif pada konfirmasi dan pengiriman di keempat dialog bertanda tangan. Pertahankan akses Mulai Revisi sesuai izinnya.

- id: R3-R2-F2
  severity: medium
  rule: BR8, BR13, FD05
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet.tsx:143
  evidence: Pilih unit di tab Siap, lalu setujui dari sesi lain dan muat ulang tab Siap. Unit keluar dari aksi. Pindah ke tab Kosong, dan `readKey` berbeda sehingga snapshot awal kembali mengaktifkan Setujui dan Tolak. Sebaliknya, sisipan di awal daftar dapat menggeser unit yang masih layak ke halaman berikutnya dan membuatnya dianggap hilang.
  fix: Simpan hasil verifikasi pilihan per identitas unit. Bedakan unit di luar halaman yang dimuat dari unit yang terbukti tidak lagi layak. Tahan aksi saat kelayakan belum terverifikasi.

- id: R3-R2-F3
  severity: medium
  rule: BR8, R32
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet.tsx:147
  evidence: Pilih A lalu B dari tabel gabungan Januari dan Februari, masing-masing dengan 1.500 WO. Saring Sheet ke Februari sehingga hanya B terlihat. Pilihan A tetap ada, tetapi pengurutan baru mendahulukan B dan mengubah unit yang masuk batch pertama.
  fix: Urutkan seluruh pilihan menurut urutan tabel server, termasuk pilihan di luar tampilan aktif. Uji batch yang terpotong oleh batas 2.000 WO setelah filter berubah.

- id: R3-R2-F4
  severity: medium
  rule: BR8, AC43
  path: apps/web/src/features/forecast/recommendation/components/recommendation-approve-dialog.tsx:108
  evidence: Keluarkan Februari dari Setujui Semua, lalu biarkan pembacaan Januari gagal. Saat Coba Lagi berhasil, dialog memakai Januari dengan benar, tetapi `previewedKeys` langsung diinisialisasi ke cakupan Januari. Setujui dapat aktif tanpa pengguna menjalankan Perbarui Pratinjau, langkah yang diwajibkan `ui.md:189` setelah perubahan cakupan.
  fix: Pertahankan status konfirmasi pratinjau saat daftar gagal dimuat. Aktifkan Setujui setelah pengguna menjalankan Perbarui Pratinjau untuk cakupan baru dan pratinjau berhasil.

- id: R3-R2-F5
  severity: low
  rule: DS-G04
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet-table.tsx:76
  evidence: Dari Sheet di Forecast RM, Buka pada unit RM lain hanya mengubah parameter pencarian rute yang sama. Host Sheet tetap terpasang dan tetap terbuka, sehingga panel tujuan masih tertutup oleh Sheet.
  fix: Tutup Sheet saat pengguna mengaktifkan Buka. Uji navigasi ke grup atau periode lain pada rute yang sama.

- id: R3-R2-F6
  severity: low
  rule: FQ02, FQ04, T59
  path: apps/web/src/test/forecast/recommendation/recommendation-ui-sweep.test.tsx:217
  evidence: Sweep baru mencakup semua role pada panel act-as, tetapi pemeriksaan nol request berjalan tanpa mencoba tombol yang ditolak. Tes Sheet baru memakai satu konfigurasi izin. Kasus RM di `index.test.tsx:208` menetapkan status selesai sebelum render, padahal nama kasus menyebut perubahan setelah layar dimuat.
  fix: Petakan sel deny Sheet dan RM ke tes yang merender kontrol terkait. Coba aksi yang ditolak dan periksa bahwa dialog serta request tidak muncul. Uji juga penutupan dialog RM yang sudah terbuka setelah refresh 409.

Round 1 status:
- R3-R1-F1: partly fixed. Tombol pembuka diblokir saat act-as. Dialog yang sudah terbuka masih bisa mengirim.
- R3-R1-F2: fixed. Kedua layar RM memakai `isLegacyApprovalOpen` untuk bulk, Review, dan isi dialog.
- R3-R1-F3: fixed. `signedActionLimitReason` menahan Tolak dan Konfirmasi Kosong di atas 200 unit atau batas WO gabungan.
- R3-R1-F4: fixed. `recommendation-sheet.tsx:128` mengikat hitungan cadangan ke cakupan bulan yang sama.
- R3-R1-F5: partly fixed. Refresh daftar yang sama mengeluarkan unit dari aksi. Pergantian tab dapat mengaktifkan kembali snapshot lama.
- R3-R1-F6: partly fixed. Baris yang tampil mengikuti urutan tabel. Pilihan di luar tampilan ditempatkan setelahnya.
- R3-R1-F7: partly fixed. `initialMonths` memulihkan filter setelah retry. Konfirmasi Perbarui Pratinjau masih terlewati.
- R3-R1-F8: fixed. `changeOpen(true)` memakai `readMonth` terbaru.
- R3-R1-F9: fixed. `sheetMonthOptions` membuang opsi di atas tahun 2100.
- R3-R1-F11: partly fixed. Penghambat tunggal menampilkan pemilik dan aksi. Buka tersedia sesuai izin baca, tetapi Sheet tetap terbuka pada rute yang sama.
- R3-R1-F12: fixed. Kedua dialog menampilkan jumlah, nama, dan sebab unit yang dilewati.
- R3-R1-F13: partly fixed. Matriks act-as panel bertambah. Bukti deny Sheet dan transisi RM masih belum lengkap.
- R3-R1-F14: fixed. Tes panel mengisi slot dan memeriksa key serta payload yang sama setelah refetch dan pembukaan dialog.
- R3-R1-F15: fixed. Observer memakai key dari factory produksi. Kasus pembanding mencakup 403 dan 500.
- R3-R1-F16: fixed. Laporan T61r1 mencatat RED untuk kedua mutasi AC23b serta GREEN setelah pemulihan.

Coverage: Delta R3 pada Sheet Persetujuan Bulan, dialog yang dipanggilnya, wiring layar, kontrol legacy RM, dan bukti tes terkait.

Limitations: Review statis. Tes, gate, dan browser tidak dijalankan. Respons API dinilai dari kontrak modul.

## Dispositions (orchestrator, ARC)

All findings are accepted with the fix line of each finding as the direction, inside the decisions of round 1 (lost-answer handling inside the dialog only; the report Priority filter and the visual evidence are handled outside this track). If a finding is wrong when the fix owner reads the code, the owner rejects it with path:line evidence; a fix that needs a file outside the Ownership row stops with Outcome: checkpoint.
