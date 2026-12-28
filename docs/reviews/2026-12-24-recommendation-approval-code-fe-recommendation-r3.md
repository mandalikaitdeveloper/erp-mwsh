# CODE review r3 — Recommendation approval, track fe-recommendation

- Reviewed commit: 950da213be (delta 86afb1233c..950da213be)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 2 parallel slices, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_2af514b47ad7
- Verdict: REVISE (S1: 3 medium, 2 low; S2: 2 medium, 3 low; no high)
- Round: 3
- Review checkout: detached scratch checkout at 950da213be; `git status --short` empty before and after

## Slice S1

Verdict: REVISE
Summary: [Certain] Setujui Semua kini mempertahankan Kirim Ulang saat pembacaan gagal, tetapi masih dapat menyembunyikan hasil replay. Panel unit juga masih dapat mengunci aksi unit lain dan memuat ulang periode yang salah setelah penyimpanan berhasil.

Findings:
- id: S1-R3-F1
  severity: medium
  rule: FS12, BR12, AC16c
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet-dialogs.tsx:62
  evidence: Setelah pembacaan READY gagal, Kirim Ulang masih tersedia. Jika replay mengembalikan hasil campuran, `use-command-outcome.ts:343` melepas slot. Selama `readFailed` masih benar, cabang ini mengganti dialog sebelum pengguna dapat melihat Hasil dan alasan unit yang dilewati.
  fix: Pertahankan dialog sampai pengguna menutup hasilnya. Tampilkan kegagalan pembacaan di dalam dialog dan blokir pengiriman baru selama daftar gagal dimuat.

- id: S1-R3-F2
  severity: medium
  rule: FS12, DS-M07
  path: apps/web/src/features/forecast/recommendation/components/recommendation-unit-panel.tsx:166
  evidence: Panel menyediakan tiga slot. Jika permintaan dari tiga periode masih tertahan setelah navigasi melepas dialognya, `ownSlotIndex` untuk periode keempat menjadi `-1`. Aksi yang sah pada periode keempat kembali terkunci karena permintaan unit lain.
  fix: Kaitkan penguncian dengan identitas unit asal. Hilangkan batas slot bersama yang menonaktifkan aksi unit lain.

- id: S1-R3-F3
  severity: medium
  rule: FS12, FD05
  path: apps/web/src/features/forecast/recommendation/components/recommendation-unit-panel.tsx:157
  evidence: Dialog Januari dapat tetap terbuka saat layar menampilkan Februari. Jika replay Januari berhasil dan pembacaan ulang Januari gagal, menutup dialog mengalihkan `dialogUnitKey` ke Februari. Coba Lagi kemudian memuat Februari dan dapat menghapus peringatan walaupun Januari masih gagal dimuat.
  fix: Simpan identitas unit bersama status gagal muat ulang. Bersihkan peringatan setelah pembacaan unit tersebut berhasil.

- id: S1-R3-F4
  severity: low
  rule: DS-M07, BR9
  path: apps/web/src/features/forecast/recommendation/components/recommendation-approve-dialog.tsx:314
  evidence: Setelah jawaban Gabung hilang, `heldGrouping` tetap berisi `MERGE`. Jika pratinjau dimuat ulang atau gagal, `counts` dapat kosong sehingga pilihan Gabung hilang dari layar saat Kirim Ulang masih tersedia.
  fix: Tampilkan pengelompokan dari payload yang tersimpan sebagai teks baca-saja selama permintaan tertahan.

- id: S1-R3-F5
  severity: low
  rule: FD04
  path: apps/web/src/features/prodev/components/recommendation/index.tsx:45
  evidence: Pilih material di Februari, lalu tekan Back ke Januari dan Forward ke Februari. Back menyembunyikan pilihan, tetapi Forward mengaktifkan kembali pilihan lama karena state Februari masih tersimpan.
  fix: Kosongkan pilihan setiap kali periode URL berubah.

Round 1 status:
- R1-R2-F1 — fixed. `prodev/components/recommendation/index.tsx:129` menampilkan pemilih periode bagi pemegang izin Priority.
- R1-R2-F2 — partly fixed. `prodev/components/recommendation/index.tsx:45` menahan pilihan dari periode berbeda. Forward masih dapat memulihkan pilihan lama.
- R1-R2-F3 — partly fixed. `recommendation-unit-panel.tsx:157–159,224` memakai unit dialog untuk Periksa Data dan pemuatan ulang awal. Coba Lagi setelah dialog ditutup masih dapat memakai unit yang salah.
- R1-R2-F4 — partly fixed. `recommendation-unit-panel.tsx:65–73,166` membiarkan unit lain bertindak selama ada slot kosong. Tiga permintaan tertahan kembali mengunci unit lain.
- R1-R2-F5 — fixed. `priority-controls.tsx:121–126` menyebut jumlah WO yang akan diubah dan pilihan yang dilewati.
- R1-R2-F6 — fixed. `recommendation-pager.tsx:11` menyesuaikan halaman secara kondisional saat render.
- R2-R2-F1 — partly fixed. `recommendation-sheet-dialogs.tsx:62,87` mempertahankan Kirim Ulang dan konfirmasi penutupan saat slot terisi. Hasil replay masih dapat hilang ketika slot dilepas.
- R2-R2-F2 — partly fixed. `recommendation-approve-dialog.tsx:138–139,322–326` mengambil pengelompokan dari payload dan mengunci radio. Pengelompokan masih dapat hilang dari layar ketika pratinjau gagal.
- R2-R2-F3 — fixed. `recommendation-approve-dialog.tsx:143–145` mengganti hitungan 409 ketika pratinjau baru berhasil.
- R2-R2-F4 — fixed. `recommendation-approve-dialog.tsx:165,226` mengambil bulan dari entri yang dikirim dan menjelaskan hasil batch kosong.
- R2-R2-F5 — fixed. `recommendation-sheet.tsx:103–104,163` mengurutkan seluruh pilihan sebelum membentuk batch, termasuk unit di luar tampilan aktif.
- R2-R2-F6 — fixed. `recommendation-approve-dialog.tsx:295–300` menampilkan alasan unit yang dilewati meski pratinjau kosong.
- R2-R2-F7 — fixed. `recommendation-approve-preview.tsx:27–34` membentuk key dari data catatan MOQ dan menomori kemunculan yang identik.
- R2-R2-F8 — fixed. `recommendation-sheet.test.tsx:801` memakai Sheet produksi dan memeriksa peringatan setelah Hasil ditutup.

Coverage: Delta `950da213be` untuk S1, seluruh 14 temuan ronde 2 pada slice ini, dan regresi langsung pada jalur yang diubah.
Limitations: Penilaian berdasarkan delta dan pembacaan kode. Git, tes, gate, dan browser tidak dijalankan.

## Slice S2

Verdict: REVISE
Summary: [Certain] Dua temuan medium masih terbuka. Perpindahan tab dapat mengaktifkan kembali pilihan yang belum terverifikasi, dan pemulihan pembacaan dapat melewati konfirmasi pratinjau saat pengguna kembali ke cakupan awal.

Findings:
- id: S2-R3-F1
  severity: medium
  rule: BR8, BR13, FD05
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet.tsx:155
  evidence: Pilih unit di tab Siap, lalu muat ulang hingga unit bergeser ke halaman berikutnya dan ditandai belum terverifikasi. Pindah ke Kosong. Karena `readKey` berubah, baris lama kembali masuk melalui `fresh ?? entry.row` dan mengaktifkan Setujui serta Tolak. Sebaliknya, unit yang kehilangan status Siap tetapi masih Menunggu Approval masuk `goneKeys`. Saat baris terbarunya muncul di Belum Siap, baris itu tetap dikeluarkan dari Tolak.
  fix: Simpan hasil verifikasi per unit lintas tab. Tahan aksi saat kelayakan belum terverifikasi. Gunakan baris terbaru untuk menilai kelayakan tiap aksi.
- id: S2-R3-F2
  severity: medium
  rule: BR8, AC43
  path: apps/web/src/features/forecast/recommendation/components/recommendation-approve-dialog.tsx:112
  evidence: Buka Setujui Semua untuk Januari dan Februari. Keluarkan Februari dan jalankan Perbarui Pratinjau untuk Januari. Tambahkan Februari kembali, lalu buat pembacaan gagal. Setelah Coba Lagi berhasil, dialog menginisialisasi `previewedKeys` ke Januari dan Februari. Setujui dapat aktif tanpa Perbarui Pratinjau untuk cakupan yang baru dipilih.
  fix: Pertahankan cakupan pratinjau yang terakhir dikonfirmasi saat pembacaan gagal. Aktifkan Setujui setelah pengguna menjalankan Perbarui Pratinjau untuk cakupan aktif dan pratinjau berhasil.
- id: S2-R3-F3
  severity: low
  rule: DS-G05
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet.tsx:167
  evidence: Setelah satu unit masuk `goneKeys`, selesaikan aksi pada unit lain. `onRefreshResult` mengosongkan `selected` di baris 235, tetapi jumlah pilihan yang hilang masih tampil karena dihitung dari `goneKeys.size`.
  fix: Hitung pilihan yang hilang dari irisan `goneKeys` dan `selected`. Bersihkan hasil verifikasi saat seluruh pilihan dikosongkan.
- id: S2-R3-F4
  severity: low
  rule: FQ02
  path: apps/web/src/test/forecast/recommendation/recommendation-sheet.test.tsx:790
  evidence: Tes Buka memakai baris Prodev dan mock `Link` yang merender elemen `a`. Tes memeriksa Sheet tertutup setelah klik, tetapi belum menguji perpindahan grup atau periode pada rute Forecast RM yang sama.
  fix: Uji Buka dari Forecast RM ke grup atau periode RM lain. Periksa parameter rute tujuan dan pastikan Sheet tertutup.
- id: S2-R3-F5
  severity: low
  rule: FQ02, FQ04, T59
  path: apps/web/src/test/forecast/rm/components/index.test.tsx:472
  evidence: Tes RM membuka dialog, mengubah mock, lalu memanggil `rerender`. Tes belum memicu aksi yang mendapat 409 `RECOMMENDATION_LEGACY_CLOSED` dan memuat ulang unit. Tes klik di `recommendation-ui-sweep.test.tsx:208` juga merender panel tanpa `renderDialog`, sehingga pemeriksaan dialog kosong tidak membuktikan pengkabelan dialog produksi.
  fix: Uji alur 409 melalui aksi di dialog RM dan periksa dialog tertutup setelah pembacaan ulang. Pasang renderer dialog produksi pada tes klik yang ditolak.

Round 1 status:
- R3-R2-F1: fixed. `recommendation-command-dialog.tsx:108` dan `:129` memblokir konfirmasi serta Kirim Ulang saat act-as. Mulai Revisi tetap mengikuti izinnya.
- R3-R2-F2: partly fixed. `recommendation-sheet.tsx:153` mempertahankan bukti bahwa unit hilang. Status belum terverifikasi masih hilang saat tab berubah, dan bukti lama dapat mengabaikan baris terbaru.
- R3-R2-F3: fixed. `recommendation-sheet.tsx:103` dan `:163` mengurutkan seluruh pilihan menurut tahun, bulan, jenis, dan kunci. Tes di `recommendation-sheet.test.tsx:738` memeriksa batch yang terpotong oleh batas 2.000 WO setelah filter berubah.
- R3-R2-F4: partly fixed. Tes di `recommendation-sheet.test.tsx:612` memeriksa cakupan yang dipersempit setelah Coba Lagi. Kembali ke cakupan awal masih dapat melewati konfirmasi pratinjau.
- R3-R2-F5: partly fixed. `recommendation-sheet.tsx:303` menghubungkan Buka ke penutupan Sheet. Tes navigasi pada rute RM yang sama belum ada.
- R3-R2-F6: partly fixed. Tes Sheet mencoba empat aksi yang ditolak saat act-as. Tes RM menutup dialog yang sudah terbuka saat status berubah, tetapi belum membuktikan alur 409 dan pembacaan ulang.

Coverage: Delta S2 pada `950da213be`, keenam temuan R3-R2, dan regresi langsung pada dialog, pilihan Sheet, urutan batch, navigasi, serta tes terkait.  
Limitations: Review statis baca-saja. Git, tes, gate, dan browser tidak dijalankan. Urutan server dinilai dari kontrak modul.

## Dispositions (orchestrator, ARC)

All findings are accepted with the fix line of each finding as the direction, inside the decisions of round 1 (lost-answer handling inside the dialog only). If a finding is wrong when the fix owner reads the code, the owner rejects it with path:line evidence; a fix that needs a file outside the Ownership row stops with Outcome: checkpoint.
