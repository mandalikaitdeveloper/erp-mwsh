# CODE review r1 — Recommendation approval, track fe-recommendation

- Reviewed commit: e601c82909 (range 635ad3cbfe..e601c82909, apps and packages, branch feature/recommendation-approval-v3-fe-recommendation)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 3 parallel slices (R1 screens, panel, Hasil, prints; R2 signed dialogs and Setujui; R3 Sheet, wiring, legacy-closed)
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca workers
- Verdict: REVISE (R1: 15 medium, 5 low; R2: 10 medium, 6 low; R3: 10 medium, 6 low)
- Round: 1
- Review checkout: detached scratch checkout at e601c82909; `git status --short` empty before and after

## Slice R1

Verdict: REVISE
Summary: [Certain] Slice R1 masih bisa kehilangan akses ke hasil aksi bertanda tangan setelah respons terputus. Kontrol lama RM masih menawarkan aksi yang ditolak kontrak, dan perubahan filter Priority memutus ekspor CSV Discontinue. Cetakan Prodev dan Discontinue juga bisa menampilkan tabel untuk unit yang sudah dikonfirmasi kosong.

Findings:

- id: R1-R1-F1
  severity: medium
  rule: FS12, BR12
  path: apps/web/src/features/forecast/recommendation/components/recommendation-signed-dialogs.tsx:80
  evidence: Ajukan berhasil di server, tetapi respons hilang. “Periksa Data” memuat `lifecycle_id` baru. Hook memakai ID dari tampilan terbaru, lalu `use-command-outcome.ts:214` melepas attempt lama. Pengguna kehilangan “Kirim Ulang”, padahal server menerima replay dengan kunci dan payload semula.
  fix: Pertahankan identitas dan payload attempt yang sudah dikirim saat unit dimuat ulang. Tetap periksa identitas sesi sebelum replay.

- id: R1-R1-F2
  severity: medium
  rule: FS12, BR12
  path: apps/web/src/features/forecast/recommendation/components/recommendation-signed-dialogs.tsx:265
  evidence: Tolak mengakhiri `maker`, dan Mulai Revisi mengakhiri `approver`. Jika respons hilang lalu unit dibaca ulang, kondisi di baris 265–267 menghilangkan dialog meski slot masih berisi attempt. Dialog yang sama juga gagal dibuka dari “Buka Dialog”.
  fix: Bangun kembali dialog dari snapshot attempt selama slot masih terisi. Terapkan syarat `maker` dan `approver` saat membuka aksi baru.

- id: R1-R1-F3
  severity: medium
  rule: FS12
  path: apps/web/src/features/forecast/recommendation/components/recommendation-unit-panel.tsx:95
  evidence: Slot berada di `NewFlowPanel`. Perubahan periode ke unit yang belum masuk cache mengganti panel dengan skeleton di baris 169. Perpindahan tab Prodev atau Discontinue juga melepas panel. Jika pengguna pergi setelah respons hilang, kunci dan payload ikut hilang.
  fix: Simpan slot di komponen layar yang tetap terpasang saat periode atau tab berubah. Kaitkan pemberitahuan dan pemulihan dengan unit asal.

- id: R1-R1-F4
  severity: medium
  rule: BR21, BR27, AC59
  path: apps/web/src/features/forecast/rm/components/index.tsx:285
  evidence: `approvalAction` hanya memeriksa keberadaan grup. Tombol Review juga tetap membuka “Setujui WO” atau koreksi melalui `recommendation-columns.tsx:212`. Pemegang izin kandidat masih bisa mengirim aksi lama untuk unit alur baru atau unit legacy yang selesai. API menetapkan 409 untuk keduanya.
  fix: Tampilkan aksi per WO dan bulk hanya setelah pembacaan unit memastikan `flow = LEGACY` dan `legacy_finished = false`. Terapkan kondisi yang sama pada dialog yang sudah terbuka.

- id: R1-R1-F5
  severity: medium
  rule: FS01, BR3
  path: apps/web/src/features/prodev/components/recommendation/recommendation-table.tsx:107
  evidence: Menu Priority per baris, checkbox, dan menu bulk di `recommendation/index.tsx:100` bergantung pada `canEdit`. `can-edit.ts:11` mensyaratkan `prodev:manage` dan Projection `OPEN`. Akun dengan `prodev:read` dan `forecast:rm:submit` memenuhi izin Priority di `api.md:35`, tetapi tidak bisa menjalankan aksi itu.
  fix: Gunakan `forecast:rm:submit` dan tahap unit untuk kontrol Priority. Gunakan `prodev:manage` untuk edit kuantitas dan discard.

- id: R1-R1-F6
  severity: medium
  rule: FS01, BR3, BR16
  path: apps/web/src/features/forecast/rm/components/recommendation-columns.tsx:233
  evidence: Reset ikut tersembunyi bagi pemegang `forecast:rm:workorder-write` tanpa `forecast:rm:submit` karena berada di dalam `PriorityMenu`. Bagi pemegang kedua izin, Reset tetap aktif pada WO tanpa alokasi saat unit menunggu approval. Jalur “Qty WO” juga masih membuka “Hapus Work Order” untuk WO beralokasi karena `work-order-dialog.tsx:227` hanya memeriksa lock dan status simpan.
  fix: Pisahkan izin Reset dari izin Priority. Terapkan alasan tahap terkunci dan alasan alokasi pada menu serta tombol hapus di dialog.

- id: R1-R1-F7
  severity: medium
  rule: FD01
  path: apps/web/src/features/forecast/discontinue/use.discontinue-material.ts:82
  evidence: `toMaterialQuery` selalu menambahkan properti `priority`. Pembuat CSV meneruskan properti itu ke schema laporan `strict` yang tidak mengenalnya. Akibatnya, CSV semua baris dan CSV terpilih gagal sebelum request dikirim, termasuk saat nilai `priority` adalah `undefined`.
  fix: Bentuk query CSV dari field yang didukung kontrak. Uji ekspor dari query layar dengan dan tanpa Priority.

- id: R1-R1-F8
  severity: medium
  rule: AC3, AB7
  path: apps/web/src/features/forecast/rm/components/index.tsx:139
  evidence: Pilihan RM dan Discontinue bertahan lintas halaman, tetapi target PATCH hanya diambil dari baris di halaman aktif. Jika pengguna memilih WO 11 di halaman 1 dan WO 12 di halaman 2, aksi hanya mengirim WO 12. Setelah berhasil, kedua pilihan dibersihkan. Discontinue memiliki pola yang sama di `material-tab.tsx:88`.
  fix: Kirim seluruh WO terpilih beserta versinya. Jika aksi dibatasi ke satu halaman, tampilkan batas dan jumlah target sebelum pengguna menjalankannya.

- id: R1-R1-F9
  severity: medium
  rule: FD04, BR2
  path: apps/web/src/features/prodev/use.projection.ts:218
  evidence: Saat filter Priority aktif, perubahan “Periode WO” mengubah himpunan hasil tanpa mereset halaman. Jika Januari punya 60 hasil dan pengguna berada di halaman 3, Februari dengan 5 hasil tetap diminta pada halaman 3. Pilihan material dari Januari juga bertahan dan dapat berubah menjadi target WO Februari.
  fix: Reset halaman ke 1 saat periode mengubah filter. Kosongkan pilihan Priority yang berasal dari periode sebelumnya.

- id: R1-R1-F10
  severity: medium
  rule: BR19, FS01
  path: apps/web/src/features/forecast/recommendation/components/recommendation-unit-panel.tsx:99
  evidence: Panel hanya memeriksa izin submit dan approve. Dalam sesi act-as, pemegang izin masih bisa membuka dan mengirim Ajukan, Setujui, Tolak, atau Konfirmasi Kosong. Matriks `ui.md:458` menolak keempat aksi itu dan API menjawab 403.
  fix: Terapkan larangan act-as pada empat kontrol panel. Pertahankan Mulai Revisi sesuai izin submit dan tangani 403 jika sesi berubah setelah dialog dibuka.

- id: R1-R1-F11
  severity: medium
  rule: BR14, BR23
  path: apps/web/src/features/prodev/recommendation-print.ts:37
  evidence: Prodev dan Discontinue tetap meneruskan baris material saat tahapnya `CONFIRMED_EMPTY`. Renderer bersama memilih pesan kosong hanya jika `rows.length === 0`. Unit dengan satu WO berkuantitas 0 sah dikonfirmasi kosong, tetapi hasil cetak masih menampilkan tabel.
  fix: Gunakan tahap `CONFIRMED_EMPTY` untuk mengganti tabel dengan pesan konfirmasi. Tambahkan kasus cetak dengan material yang masih tampil dan WO berkuantitas 0.

- id: R1-R1-F12
  severity: medium
  rule: BR23
  path: apps/web/src/features/prodev/sign-off/use.sign-off.ts:55
  evidence: Cetak Prodev dan Discontinue memakai filter Priority, tetapi penanda cetak parsial hanya memeriksa pencarian dan pagination. Jika 3 dari 8 baris lolos filter dan semuanya muat pada satu halaman, cetakan membawa tanda tangan tanpa catatan bahwa tanda tangan mencakup seluruh unit.
  fix: Sertakan filter Priority dalam pemeriksaan cetak parsial pada kedua hook.

- id: R1-R1-F13
  severity: medium
  rule: BR7, BR23
  path: apps/web/src/features/forecast/components/forecast-print.ts:195
  evidence: Adapter cetak memberi status `VALID` setiap kali `maker` ada. Pada unit dengan blocker `SIGN_OFF_STALE`, ketiga cetakan bisa menempelkan tanda tangan atas fingerprint lama ke tabel terbaru tanpa penanda bahwa isinya sudah berubah.
  fix: Gunakan status cetak `STALE` ketika pembacaan unit membawa `SIGN_OFF_STALE`. Uji tanda tangan dan pesan untuk tahap menunggu approval dengan fingerprint usang.

- id: R1-R1-F14
  severity: medium
  rule: BR22, FU04
  path: apps/web/src/features/forecast/recommendation/components/recommendation-draft-po-tab.tsx:50
  evidence: Dengan 21 alokasi, buka halaman 2 lalu hapus draft yang memuat satu-satunya baris di halaman itu. Respons berikutnya bisa berisi `items: []` dan `total: 20`. Tab menampilkan “Belum ada Draft PO” dan menghilangkan pager meski 20 baris masih ada.
  fix: Kembali ke halaman terakhir yang valid ketika halaman aktif melewati jumlah halaman saat ini. Tampilkan keadaan kosong jika totalnya nol.

- id: R1-R1-F15
  severity: medium
  rule: FD05, FU04
  path: apps/web/src/features/forecast/recommendation/components/recommendation-unit-panel.tsx:159
  evidence: Error unit hanya ditampilkan jika cache kosong. Setelah unit berisi 8 WO berubah di server, refetch yang gagal tetap menampilkan angka 8 dan tombol dari tahap lama tanpa “Coba Lagi”.
  fix: Tampilkan kegagalan refetch meski data cache tersedia. Tandai angka sebagai data lama dan tahan aksi yang memerlukan tahap terkini.

- id: R1-R1-F16
  severity: low
  rule: DS-G05, AC52
  path: apps/web/src/features/forecast/discontinue/components/material-columns.tsx:132
  evidence: Menu baris mengabaikan `has_allocation` dan hanya merender `PriorityMenu`. Untuk WO dengan alokasi yang sudah dibatalkan penuh, pengguna tidak melihat keterangan “WO sudah punya alokasi PO” yang ditetapkan `ui.md:144`.
  fix: Tampilkan larangan dan alasan penghapusan pada baris beralokasi, termasuk alokasi yang dibatalkan penuh.

- id: R1-R1-F17
  severity: low
  rule: FQ08
  path: apps/web/src/test/forecast/recommendation/recommendation-unit-panel.test.tsx:252
  evidence: Tes mengklaim membuktikan slot tetap milik panel, tetapi bagian itu hanya memeriksa `typeof slot.claim`. Tes refetch di baris 280 juga memasang komponen probe tanpa attempt.
  fix: Isi slot, tutup dialog, muat ulang unit, lalu buktikan bahwa kunci dan payload yang sama masih tersedia untuk replay.

- id: R1-R1-F18
  severity: low
  rule: FQ02
  path: apps/web/src/test/forecast/recommendation/recommendation-unit-tabs.test.tsx:221
  evidence: Tes bernama “empty, loading, and error states” hanya memeriksa “Belum ada riwayat”. Tes pada baris 226 mencakup error, tetapi tidak ada asersi loading di tab Riwayat.
  fix: Gunakan respons tertunda untuk memeriksa skeleton Riwayat, atau beri nama tes sesuai keadaan yang benar-benar diperiksa.

- id: R1-R1-F19
  severity: low
  rule: FQ01, N18
  path: /tmp/recommendation-revision/fe-recommendation/T52-report.md:60
  evidence: Laporan mencatat tiga mutasi menu, tahap, dan alasan Reset. N18 juga meminta dua mutasi AC23b yang spesifik: hilangkan detail `work_order_quantity` dari mock, lalu alihkan pesan field ke toast. Bukti yang diberikan untuk AC23b hanya hasil GREEN.
  fix: Catat RED dan GREEN untuk kedua mutasi AC23b, termasuk asersi pesan di field dan `errorAtom` yang kosong.

- id: R1-R1-F20
  severity: low
  rule: AC30, DS-P01
  path: /tmp/recommendation-revision/fe-recommendation/T57-T58-report.md:88
  evidence: Preview visual cetakan APPROVED belum diambil. Laporan T52 dan T53–T54 juga mencatat bukti visual layar Priority, panel per tahap, dan dialog “Hasil” belum tersedia.
  fix: Lengkapi bukti visual yang diminta setelah mendapat izin menjalankan browser.

Coverage: Saya meninjau diff `e601c82909` untuk T52, T53, T54, dan T58 terhadap kontrak serta dokumen yang disetujui. Pemeriksaan mencakup filter dan payload Priority, tahap unit, blocker, sumber angka total, izin per peran, slot attempt, tautan PO per kategori, “Hasil”, tiga cetakan, dan tes terkait. Saya juga membaca bukti keamanan T60 dan catatan pelaksana.

Limitations: Review ini baca-saja. Saya tidak menjalankan Git, tes, gate, atau browser. Perilaku backend dari track lain dinilai terhadap kontrak yang disetujui, termasuk keputusan BR27 dan pembagian tanggung jawab be-basis. Bukti RED T56 dan perilaku batch berada di luar slice R1.

## Slice R2

Verdict: REVISE
Summary: [Certain] Slice R2 belum siap. Pemuatan ulang dapat memutus replay setelah jawaban hilang, Tolak dan Konfirmasi Kosong dapat mengirim batch di luar kontrak, dan dialog Setujui dapat menampilkan unit atau hitungan yang berbeda dari isi permintaan.

Findings:
- id: R2-R1-F1
  severity: medium
  rule: FS12, DS-M07, BR12
  path: apps/web/src/features/forecast/recommendation/components/recommendation-signed-dialogs.tsx:78
  evidence: Ajukan membekukan body, tetapi identitas replay membaca `props.unit` terbaru pada baris 80. Jika Ajukan tersimpan dan jawabannya hilang, “Periksa Data” membaca `lifecycle_id` baru. `use-command-outcome.ts:214` lalu melepas slot dan “Kirim Ulang” hilang. Setujui Semua punya jalur serupa saat daftar READY yang dimuat ulang mengeluarkan unit yang baru disetujui. Kontrol bulan dan unit kosong juga tetap aktif saat hasil belum pasti.
  fix: Pertahankan target dan identitas percobaan yang sudah dikirim selama rekonsiliasi. Kunci kontrol yang mengubah cakupan. Tetap periksa identitas sesi dan target aktif sebelum setiap pengiriman.

- id: R2-R1-F2
  severity: medium
  rule: FS12, DS-M07
  path: apps/web/src/features/forecast/recommendation/components/recommendation-signed-dialogs.tsx:265
  evidence: Setelah Tolak tersimpan, pembacaan baru dapat mengembalikan `maker: null` sebelum hasil diketahui. Dispatcher menghapus dialog, sementara panel masih menyimpan `action = "reject"`, sehingga “Buka Dialog” juga tersembunyi. Mulai Revisi mengalami hal yang sama saat `approver` hilang.
  fix: Pertahankan dialog yang sedang mengirim atau menunggu rekonsiliasi menggunakan snapshot dari saat dialog dibuka. Gunakan tahap terbaru untuk menentukan tombol aksi baru.

- id: R2-R1-F3
  severity: medium
  rule: FS12, T31
  path: apps/web/src/features/forecast/recommendation/use.recommendation.ts:124
  evidence: Daftar kode pascareplay Tolak dan Konfirmasi Kosong tidak memuat `RECOMMENDATION_BATCH_TOO_LARGE`. T31 menetapkan 422 ini setelah pemeriksaan replay di bawah lock. Jika pengiriman pertama tidak tersimpan dan jumlah WO naik dari 1.999 ke 2.001, respons Kirim Ulang memastikan penolakan, tetapi dialog tetap menampilkan hasil belum pasti.
  fix: Daftarkan kode tersebut untuk kedua aksi dan tampilkan penolakan dengan tindakan untuk mengurangi pilihan.

- id: R2-R1-F4
  severity: medium
  rule: S15, S22, FD01
  path: apps/web/src/features/forecast/recommendation/components/recommendation-signed-dialogs.tsx:130
  evidence: Tolak dan Konfirmasi Kosong mengirim seluruh pilihan. Sheet dapat mengumpulkan 201 unit lintas halaman, sedangkan schema menolak lebih dari 200 unit. Dua unit dengan 1.100 WO masing-masing juga menghasilkan 422 menurut T31. Untuk 400 dengan path `units`, Tolak memetakan pesan ke field yang tidak dirender dan menekan pesan dialog.
  fix: Cegah pengiriman di luar batas dan tampilkan alasan pada cakupan. Pertahankan pengecualian untuk satu unit di atas 2.000 WO. Petakan hanya error `reason` ke field alasan.

- id: R2-R1-F5
  severity: medium
  rule: BR9
  path: apps/web/src/features/forecast/recommendation/components/recommendation-approve-dialog.tsx:109
  evidence: `conflictCounts` dari 409 mengalahkan semua hasil preview berikutnya. Jika batch Januari–Februari mendapat hitungan Gabung 1 dan Pisah 4, lalu preview Januari saja memberi 2 dan 2, dialog tetap menampilkan 1 dan 4 serta meminta pilihan untuk batch Januari.
  fix: Kaitkan hitungan konflik dan pilihan pengelompokan dengan batch yang menghasilkannya. Gunakan hitungan preview terbaru saat batch berubah.

- id: R2-R1-F6
  severity: medium
  rule: BR8, AC43d, AC43f
  path: apps/web/src/features/forecast/recommendation/components/recommendation-approve-dialog.tsx:124
  evidence: Dengan satu unit siap dan satu unit kosong berisi 2.500 WO nol, batch hanya mengirim unit kosong. Judul mengambil nama unit siap. Baris “Cakupan” memakai jumlah kandidat sebelum pemotongan, dan preview tetap mengatakan “Draft PO dibuat otomatis” untuk batch yang hanya berisi `EMPTY`.
  fix: Ambil nama, hitungan per jenis, dan bulan dari entri yang akan dikirim. Tampilkan unit yang menunggu secara terpisah dan jelaskan hasil batch yang seluruhnya kosong.

- id: R2-R1-F7
  severity: medium
  rule: BR8, AC9
  path: apps/web/src/features/forecast/recommendation/components/recommendation-approve-dialog.tsx:87
  evidence: Jika pilihan berisi satu unit siap Januari dan satu unit Draf Februari, opsi bulan dibentuk hanya dari unit siap dan kosong. `scopedNotReady` langsung menyaring unit Februari. Manager SC tidak melihat unit yang dilewati atau alasan “Belum diajukan PPIC”.
  fix: Bentuk cakupan awal dari semua bulan pada baris yang dipilih. Tampilkan alasan baris yang tidak siap dalam cakupan tersebut.

- id: R2-R1-F8
  severity: medium
  rule: BR8
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet.tsx:120
  evidence: `selectedRows` mengikuti urutan centang dari `Map`. Jika dua unit masing-masing punya 1.200 WO dan pengguna mencentang baris kedua lebih dulu, batch mengirim baris kedua. BR8 menetapkan urutan tabel untuk unit siap.
  fix: Susun baris terpilih menurut urutan tabel sebelum membangun batch. Pertahankan urutan tersebut untuk pilihan lintas halaman.

- id: R2-R1-F9
  severity: medium
  rule: FS12, BR13
  path: apps/web/src/features/forecast/recommendation/components/recommendation-signed-dialogs.tsx:148
  evidence: Alasan Tolak masih dapat diedit saat permintaan berjalan. Jika “Qty terlalu besar” sudah dikirim lalu pengguna menggantinya sebelum jawaban hilang, dialog mengunci dan menampilkan alasan baru. Kirim Ulang tetap mengirim alasan lama dari slot.
  fix: Kunci alasan sejak pengiriman dimulai. Saat hasil belum pasti, tampilkan alasan dari payload yang tersimpan.

- id: R2-R1-F10
  severity: medium
  rule: R37, BR24, AC5
  path: apps/web/src/features/forecast/recommendation/components/recommendation-approve-dialog.tsx:186
  evidence: Setujui satu unit dari Sheet menutup dialog pada 422 supplier atau kurs dan membuang `rows[]` dari respons. Sheet hanya memuat ulang daftar. Jika supplier adalah satu-satunya penghambat, `recommendation-sheet-table.tsx:25` menampilkan teks umum tanpa SKU atau kontrol untuk membuka rincian.
  fix: Tampilkan baris item dari penolakan pada dialog atau permukaan Sheet yang tetap terlihat. Uji bahwa SKU dan penyebabnya muncul setelah 422.

- id: R2-R1-F11
  severity: low
  rule: R37, DS-M01, DS-W03
  path: apps/web/src/features/forecast/recommendation/components/recommendation-approve-dialog.tsx:224
  evidence: Preview menyamakan 413, 422 karena batas WO, dan 429 menjadi “Pratinjau gagal dimuat”. Pada Ajukan, semua 422 menutup dialog, termasuk `RECOMMENDATION_EMPTY`. Pesan act-as juga memakai “Aksi ini” untuk Ajukan. Alert `WRONG_STAGE` mengabaikan tahap terkini dari respons.
  fix: Petakan error preview dan aksi menurut kode. Batasi penutupan Ajukan pada penolakan supplier. Tampilkan pesan act-as Ajukan dan tahap terkini sesuai `ui.md`.

- id: R2-R1-F12
  severity: low
  rule: DS-M07
  path: apps/web/src/features/forecast/recommendation/components/recommendation-result.tsx:92
  evidence: Peringatan menggunakan judul “Hasil belum pasti” dan menghilangkan jaminan bahwa data tidak tersimpan dua kali. Konfirmasi tutup memakai “Kembali”, sedangkan DS-M07 menetapkan “Batal”.
  fix: Gunakan judul, isi peringatan, dan label penutupan yang ditetapkan DS-M07.

- id: R2-R1-F13
  severity: low
  rule: FT08
  path: apps/web/src/features/forecast/recommendation/components/recommendation-approve-preview.tsx:59
  evidence: Catatan MOQ memakai `item_id` sebagai React key. BR11 mengizinkan item yang sama muncul di dua WO. Dua baris item itu, misalnya qty 20 dan 30 dengan minimum 100, akan memiliki key yang sama.
  fix: Beri setiap baris MOQ key tersendiri yang stabil dan pertahankan kuantitas per baris.

- id: R2-R1-F14
  severity: low
  rule: AGENTS.md, DRY
  path: apps/web/src/features/forecast/recommendation/components/recommendation-signature-preview.tsx:11
  evidence: Komponen ini menyalin implementasi `OwnSignaturePreview` dari `apps/web/src/components/signature/sign-off-dialogs.tsx:10`, termasuk query, retry gambar, validasi URL, dan tautan Profil.
  fix: Bagikan satu komponen preview tanda tangan untuk kedua pemanggil.

- id: R2-R1-F15
  severity: low
  rule: FQ02, FQ08, T55, T56
  path: apps/web/src/test/forecast/recommendation/recommendation-approve-dialog.test.tsx:335
  evidence: Tes berjudul “only the preview and the approve are sent” berhenti sebelum mengirim approve. Tes 422 di baris 537 memeriksa callback, tanpa memeriksa baris supplier yang disebut dalam judul. Tes hand-off di baris 568 merender pesan halaman dari komponen tes sendiri. Bukti T55 juga belum mencakup hand-off saat refresh gagal untuk Konfirmasi Kosong dan Mulai Revisi.
  fix: Periksa permintaan approve, baris supplier, dan hand-off melalui host produksi. Tambahkan kasus refresh gagal untuk dua aksi tersebut.

- id: R2-R1-F16
  severity: low
  rule: L009, N18, T55, T56
  path: /tmp/recommendation-revision/fe-recommendation/T56-report.md:49
  evidence: Laporan T56 mencatat tiga kasus tanpa RED tersendiri, yaitu 503, 429, dan 422 supplier. Bagian mutasi tidak mencatat bukti pengganti. Laporan T55 baris 68 dan T56 baris 95 juga mencatat bahwa bukti visual belum tersedia.
  fix: Rekam kegagalan terarah untuk ketiga tes dan lengkapi bukti visual kedua task.

Coverage: Review CODE putaran 1 untuk `e601c82909`, slice R2. Saya memeriksa lima dialog, schema Tolak, body request, key per pembukaan, replay, preview, pengelompokan, filter bulan, batch, aturan Hasil, izin tautan PO, tes, dan bukti keamanan. Melanjutkan pemindaian setelah satu unit tidak muat konsisten dengan BR8 selama batas batch dipatuhi.

Limitations: Review statis berdasarkan diff dan kontrak yang diberikan. Implementasi backend track lain belum tersedia pada cabang ini. Saya tidak menjalankan tes atau gate dan tidak mengedit berkas. Saya menjalankan `team:whoami` saat pembukaan. Skrip itu mencoba `git fetch` meski instruksi review melarang Git, dan percobaan tersebut gagal.

## Slice R3

Verdict: REVISE
Summary: [Certain] Pada commit `e601c82909`, Sheet dapat menawarkan aksi yang ditolak saat act-as, memakai cakupan bulan yang keliru, dan mengirim lebih dari 200 unit untuk Tolak atau Konfirmasi Kosong. Refresh 409 pada hook lama tersedia, tetapi layar RM masih menampilkan jalur lama setelah status unit diperbarui.

Findings:
- id: R3-R1-F1
  severity: medium
  rule: BR19, FS01
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet.tsx:124
  evidence: Pengguna act-as dengan `forecast:rm:approve` tetap dapat membuka dan mengirim keempat aksi bulk. Panel unit juga menghitung izin Ajukan, Setujui, Tolak, dan Konfirmasi Kosong dari permission saja pada `recommendation-unit-panel.tsx:99`. Matriks `ui.md:458` menetapkan deny untuk aksi bertanda tangan saat act-as. API mendokumentasikan 403.
  fix: Di Sheet, pertahankan akses baca dan nonaktifkan aksi bertanda tangan saat act-as dengan alasan. Terapkan gate yang sama pada panel dan dialog. Pertahankan izin Mulai Revisi.

- id: R3-R1-F2
  severity: medium
  rule: BR27, AC59, FS01
  path: apps/web/src/features/forecast/rm/components/index.tsx:285
  evidence: `approvalAction` hanya memeriksa `table.group`. Callback Review pada baris 196 dan dialog pada baris 354 juga mengabaikan `flow` dan `legacy_finished`. Pemegang key kandidat masih dapat membuka approval atau koreksi lama di unit baru atau legacy selesai. Toolbar RM sementara memiliki kondisi yang sama pada `forecast-rm-tmp-list.tsx:255`. Refresh setelah 409 tidak menutup jalur tersebut.
  fix: Izinkan kontrol bulk, pemicu Review, dan dialog lama hanya ketika unit terbaca sebagai `LEGACY` dengan `legacy_finished === false`. Uji transisi setelah 409 pada layar RM.

- id: R3-R1-F3
  severity: medium
  rule: FF05, BR13, BR14
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet.tsx:134
  evidence: Setelah mencentang 201 unit Menunggu Approval atau 201 unit kosong pada bulan yang sama, Sheet membuka dialog dengan semua unit yang lolos. Kedua dialog mengirim seluruh pilihan. Kontrak membatasi masing-masing request pada 200 unit di `recommendation.schema.ts:459` dan `:483`.
  fix: Batasi aksi sebelum dialog dibuka. Tampilkan alasan untuk mengurangi pilihan atau tampilkan batch yang akan dikirim beserta jumlah unit yang menunggu.

- id: R3-R1-F4
  severity: medium
  rule: BR8, AC9, FT05
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet.tsx:117
  evidence: `loadedCounts ?? kept` memakai hitungan terakhir tanpa mencocokkan bulan. Jika Januari memiliki 3 unit siap dan Februari tidak memiliki unit siap, perpindahan ke Februari masih menawarkan “Setujui Semua yang Siap (3)” selama pemuatan. Jika request Februari gagal, angka dan tombol Januari tetap berlaku.
  fix: Gunakan hitungan yang cocok dengan bulan aktif. Tahan aksi berbasis hitungan sampai jawaban untuk bulan tersebut tersedia.

- id: R3-R1-F5
  severity: medium
  rule: BR8, BR13, FD05
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet.tsx:119
  evidence: Pilih satu unit pada tab Siap, lalu setujui unit itu dari sesi lain. Setelah tab Siap dimuat ulang, server menghapus unit dari hasil. `fresh.get(key) ?? row` tetap memakai snapshot `ready = true`, sehingga Sheet masih menawarkan “Setujui (1)” dan “Tolak (1)” untuk unit tersebut.
  fix: Simpan pilihan berdasarkan identitas unit dan perbarui kelayakannya dari hasil baca yang mencakup tahap terbaru. Tahan aksi untuk pilihan yang belum dapat dipastikan setelah refresh.

- id: R3-R1-F6
  severity: medium
  rule: BR8, R32
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet.tsx:122
  evidence: Pilihan diteruskan menurut urutan centang dari `Map`. Jika A tampil sebelum B dan masing-masing memiliki 1.500 WO, mencentang B lalu A membuat batch pertama mengirim B. BR8 dan `ui.md:189` mewajibkan urutan tabel.
  fix: Susun baris pilihan mengikuti urutan tabel server sebelum membangun batch. Uji urutan centang terbalik saat batas 2.000 WO memisahkan batch.

- id: R3-R1-F7
  severity: medium
  rule: BR8, AC43
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet-dialogs.tsx:52
  evidence: Buka Setujui Semua untuk Januari dan Februari, keluarkan Februari, lalu buat pembacaan Januari gagal. Cabang error melepas `RecommendationApproveDialog`. Setelah Coba Lagi, dialog menginisialisasi bulan dari `sheetMonths` pada `recommendation-approve-dialog.tsx:87`, sementara host masih membaca Januari saja. Dialog dapat menampilkan kedua bulan dan mengaktifkan Setujui berdasarkan pratinjau Januari.
  fix: Gunakan satu state bulan untuk filter dialog, query, dan pratinjau. Pertahankan pilihan saat retry dan minta pratinjau untuk cakupan yang tampil.

- id: R3-R1-F8
  severity: medium
  rule: AC9
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet.tsx:101
  evidence: `months` mengambil `readMonth` hanya saat mount. Ubah periode RM dari Januari ke Februari sebelum membuka Sheet untuk pertama kali. Host pada `rm/components/index.tsx:239` tetap terpasang dan Sheet masih meminta Januari, meski layar sudah menampilkan Februari.
  fix: Pakai periode layar terbaru saat Sheet dibuka setelah periode berubah. Pertahankan slot untuk permintaan yang sedang berjalan.

- id: R3-R1-F9
  severity: medium
  rule: FF05
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet-rows.ts:116
  evidence: Dari periode sah Desember 2100, Sheet menawarkan Januari sampai November 2101. Memilih salah satunya mengirim tahun 2101, yang ditolak `QueryRecommendationUnitsSchema` pada `recommendation.schema.ts:251`.
  fix: Batasi opsi ke rentang tahun kontrak. Uji opsi dan request dari bulan terakhir tahun 2100.

- id: R3-R1-F10
  severity: medium
  rule: DS-B02
  path: apps/web/src/features/forecast/rm/use.planning-report.ts:25
  evidence: CSV dan Print PDF RM membuang `priority`. Saat layar hanya menampilkan WO Priority, kedua keluaran masih dapat memuat WO Non-Priority. `docs/DESIGN.md:666` menetapkan keluaran untuk semua baris yang lolos filter. Skema report pada `rm-forecast.schema.ts:320` juga belum menerima `priority`.
  fix: Teruskan Priority melalui kontrak dan query report, lalu tandai cetakan yang difilter Priority sebagai cetakan parsial.

- id: R3-R1-F11
  severity: low
  rule: DS-G04, BR24
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet-table.tsx:86
  evidence: Tabel tidak memiliki aksi “Buka” yang disyaratkan `ui.md:308`. Selain itu, baris dengan tepat satu penghambat hanya menampilkan teks pertama karena pemilik dan aksi berada di dalam `rest.length > 0` pada baris 26.
  fix: Tambahkan “Buka” berdasarkan izin baca layar tujuan. Tampilkan pemilik dan aksi juga untuk satu penghambat.

- id: R3-R1-F12
  severity: low
  rule: DS-G05
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet.tsx:134
  evidence: Dari 3 baris terpilih dengan 2 unit Menunggu Approval, Tolak hanya meneruskan 2 unit. Dialog tidak menjelaskan unit ketiga atau menampilkan “1 dari 3 unit dilewati”. Konfirmasi Kosong juga membuang unit yang tidak memenuhi syarat tanpa ringkasan. `ui.md:326` meminta nama unit, sebab, dan hitungan sebelum aksi parsial.
  fix: Teruskan unit yang dilewati beserta sebabnya ke ringkasan dialog. Tampilkan jumlah yang akan diproses dan jumlah yang akan dilewati sebelum konfirmasi.

- id: R3-R1-F13
  severity: low
  rule: FQ02, FQ04, T59
  path: apps/web/src/test/forecast/recommendation/recommendation-ui-sweep.test.tsx:167
  evidence: Sweep memeriksa lima nama tombol panel untuk tujuh role. Sweep tidak menjalankan matriks act-as. Tes gate Sheet pada `recommendation-sheet.test.tsx:173` hanya mencoba satu akun PPIC. Kasus deny lain dalam matriks, termasuk kontrol lama di layar RM, tidak dibuktikan oleh sweep tersebut.
  fix: Petakan setiap sel deny milik track ke tes yang merender kontrol terkait. Periksa kontrol tersembunyi atau nonaktif dengan alasan, serta nol request untuk aksi deny.

- id: R3-R1-F14
  severity: low
  rule: FQ08
  path: apps/web/src/test/forecast/recommendation/recommendation-unit-panel.test.tsx:252
  evidence: Tes mengklaim slot tetap milik host, tetapi `typeof last?.slot.claim` hanya membuktikan adanya fungsi. Tes masih lulus jika host memberikan slot baru setiap kali dialog dibuka.
  fix: Klaim satu attempt, tutup dan buka kembali dialog, lalu periksa bahwa slot masih memegang attempt dengan key dan payload yang sama.

- id: R3-R1-F15
  severity: low
  rule: FQ07, T91
  path: apps/web/src/test/forecast/rm/use.recommendation-work-order.test.tsx:103
  evidence: Observer memakai key `prodev/projection` dan `forecast.discontinue/material`. Pabrik query layar memakai `prodev/recommendation` dan `forecast.discontinue/materials`. Tes sign-off RM mengulang key tiruan itu pada `sign-off/use.sign-off.test.tsx:235`. Selain itu, tes pada baris 162 menyebut status lain, tetapi hanya mengirim 409 dengan kode lain.
  fix: Bangun observer dengan pabrik query produksi dan periksa request keduanya setelah 409. Tambahkan kasus status lain yang dijanjikan nama tes.

- id: R3-R1-F16
  severity: low
  rule: L009, N18
  path: docs/plans/2026-12-24-recommendation-approval.md:359
  evidence: N18 menetapkan dua mutasi untuk regresi AC23b. `T52-report.md:44–45` mencatat kasus AC23b sudah hijau dan tiga mutasi pada perilaku lain. Laporan tidak memberi bukti RED untuk detail kuantitas yang hilang atau pesan yang dipindahkan ke toast.
  fix: Rekam bukti RED dan GREEN untuk masing-masing mutasi AC23b dengan metode yang ditetapkan N18.

Coverage: Saya memeriksa tab dan hitungan server, pagination, pemilihan lintas bulan, alasan bulk, cakupan Setujui Semua, serta wiring Sheet dan dialog pada RM, Prodev, dan Discontinue. Saya juga memeriksa sweep izin, pemetaan 409 pada tiga hook per-WO dan empat aksi sign-off di tiap layar, serta invalidasi WO, unit, Kandidat WO, dan PO berdasarkan kategori. Bukti T56 mencatat tiga kasus tanpa RED tersendiri. Saya tidak menemukan pelanggaran urutan dari keputusan melanjutkan pemindaian setelah satu unit melampaui sisa batas WO, selama urutan tabel pada input dipertahankan.

Limitations: Review statis memakai diff, dokumen, dan bukti yang tersedia. Tes, gate, dan browser tidak dijalankan. Implementasi backend track lain dinilai melalui kontrak yang disetujui. `team:whoami` tidak dapat membaca `origin/staging`.


## Dispositions (orchestrator, ARC)

All findings are accepted with the fix line of each finding as the direction. The fix owner is the fe-recommendation track. Lows are fixed on this branch too. If a finding is wrong when the fix owner reads the code (for example it asks for a behavior that ui.md or api.md does not have, or it needs a file outside the Ownership row), the owner rejects it with path:line evidence, or stops with Outcome: checkpoint for an Ownership gap, instead of changing the code.

Lost-answer handling: use the shared `use-command-outcome` (with the opt-in ownerGuard of fe-basis) inside the dialog only, as the DS-M07 reference does (the tracking shipment sheet); no page-level recovery state machine (user decision 2026-12-25 for fe-purchase, "Sederhanakan pemulihan", applies here too).
