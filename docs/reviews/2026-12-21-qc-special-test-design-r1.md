# Review — qc special test, DESIGN r1

- Reviewed SHA: 820d3ac71
- Reviewer: codex (Orca 1.4.314, Codex 0.179.0), model gpt-6.3-astra, effort high, detached review worktree `jawfish-review`
- Author: claude-opus-5-5 (this session)
- Verdict: REVISE (16 high, 10 medium, 4 low)
- Transport probe (in use): `worker_done` received, SHA match, `git status --short` empty in both worktrees before and after. First run
  of `codex:gpt-6.3-astra` on `orca` in this repo; a plan task records it in `docs/testing/agent-transport-probes.md`.

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] Dua aturan database memblokir Default Uji Khusus, dan jalur Goods Issue menolak beberapa cek yang diwajibkan desain. Perhitungan stok, koreksi, pilihan hasil, foto, dan kontrak perlu diselaraskan sebelum perencanaan.

Findings:
- id: F1
  severity: high
  rule: D13, BR6
  path: docs/modules/qc/special-test/data.md:57
  evidence: Migrasi 20261210090100_qc_sampling_standard_simplify/migration.sql:115–127 membandingkan seluruh JSON versi terbit kecuali lima kolom. is_special_default tidak dikecualikan. Perubahan pertama memicu qc_sampling_standards_published_frozen.
  fix: Ubah state guard untuk mengizinkan kolom baru. Tolak pengarsipan bila OLD.is_special_default benar, termasuk ketika satu UPDATE sekaligus melepas tanda. Pertahankan aturan default visual.
- id: F2
  severity: high
  rule: D13, S11, S17
  path: docs/modules/qc/special-test/data.md:63
  evidence: CHECK qc_sampling_standard_events_states_check pada migrasi 20261210090100_qc_sampling_standard_simplify:268–282 memakai CASE tertutup dan IS TRUE. SPECIAL_DEFAULT_SET tidak memiliki cabang. INSERT audit pada flow.md:36 akan membatalkan transaksi.
  fix: Perluas CHECK untuk mewajibkan before_state dan after_state berbentuk objek. Simpan slug default sebelumnya dan hasil replay dalam lingkup operasi tersendiri.
- id: F3
  severity: high
  rule: BR11, D14
  path: docs/modules/qc/special-test/flow.md:28
  evidence: incoming-arrival.shared.ts:374 membuat Incoming DIRECT. incoming.receive.service.ts:294–301 menempatkan HOLD di QC_WAREHOUSE. goods-issue.shared.ts:158–165 menolak setiap sumber selain GOOD untuk DIRECT. Lot lama di DESTINATION justru menyimpan stok fisik GOOD sesuai incoming-decision-posting.shared.ts:29–32.
  fix: Bedakan coverage_rule dan stock_place. Tetapkan jalur internal khusus untuk HOLD di Gudang QC. Tentukan dukungan atau penolakan terarah untuk DESTINATION, termasuk pembalikannya. Pertahankan pembatasan Goods Issue manual.
- id: F4
  severity: high
  rule: BR11, final-decision BR28
  path: docs/modules/qc/special-test/README.md:150
  evidence: Cek Kualitas dapat mendahului hitung menurut final-decision/README.md:241. goods-issue.shared.ts:168 menolak counted_at kosong. Melewati pemeriksaan itu membuat postCount menolak lot karena issued_permanent_qty positif di incoming-count-posting.shared.ts:205–206 dan qc.shared.ts:360–362. Koreksi hitung juga terblokir di qc.shared.ts:392–394.
  fix: Putuskan apakah uji merusak wajib menunggu hitung. Jika diperbolehkan lebih awal, tentukan cara menghitung dan mengoreksi jumlah awal termasuk sampel yang sudah keluar. Uji kedua urutan.
- id: F5
  severity: high
  rule: BR11, D14
  path: docs/modules/qc/special-test/flow.md:19
  evidence: Pada lot non-DIRECT, simpan RELEASED lalu keluarkan HOLD seperti baris 19–20. assertNoFinalDecisionWaits membaca RELEASED yang baru ditulis dan menolak transaksi di goods-issue.shared.ts:57–66,158. Baris 28 menunda keputusan ini.
  fix: Tetapkan pengecualian internal yang hanya berlaku bagi pengeluaran milik cek itu dalam transaksi yang sama. Pertahankan penolakan untuk dokumen manual dan Release sebelumnya.
- id: F6
  severity: high
  rule: BR15, D13
  path: docs/modules/qc/special-test/flow.md:46
  evidence: Setelah 13 unit keluar dari 1.000, canRejectLot membandingkan 987 dengan 1.000. UI menyembunyikan Tolak seluruh lot dan API menolak 422 di incoming-decision-lot.tsx:120–132 dan decision-calculation.ts:131–139. Bahkan jika lolos, status REJECT mensyaratkan reject_qty = accepted_qty pada migrasi 20261216094251_qc_lot_quality/migration.sql:199–204.
  fix: Definisikan penolakan seluruh sisa, status akhir, jumlah klaim, dan pembalikan setelahnya. Selaraskan canRejectLot, lotQualityStatus, statusOf, dan CHECK. Bedakan sampel khusus dari GOOD, pinjaman, dan pengeluaran lain.
- id: F7
  severity: high
  rule: BR13, S12
  path: docs/modules/qc/special-test/api.md:55
  evidence: Lot 30 PCS dengan batas inspeksi penuh 0 memberi n visual 13 pada II/4,0 dan n khusus 13 pada S2/1,0. Visual dan dua uji khusus membutuhkan 39 unit terpisah. Dua uji merusak hanya mengambil 26 sehingga lolos BR12. Jika visual menemukan 5 cacat, startDecisionQuantities membatasi REJECT menjadi 4 di decision-calculation.ts:111–116.
  fix: Validasi jumlah seluruh sampel terpisah terhadap unit yang tersedia di bawah kunci lot. Cakup uji tanpa kerusakan, inspeksi penuh visual, dan cek berikutnya setelah pengeluaran.
- id: F8
  severity: high
  rule: BR9, BR13, final-decision BR12
  path: docs/modules/qc/special-test/README.md:148
  evidence: Visual 0 dan Uji Bocor merusak 1 dengan Ac 0 menghasilkan rekomendasi HOLD tanpa REJECT. incoming-decision-forms.ts:209–213 memaksa RELEASED, incoming-decision-lot.tsx:177 menyembunyikan pilihan, dan incoming-decision.schema.ts:104–106 menolak HOLD atau RECHECK dengan total visual nol.
  fix: Tentukan kelanjutan berdasarkan temuan semua uji, terpisah dari jumlah untuk REJECT. Selaraskan aturan alasan, validasi bersama, dan UI. Uji kasus hanya uji khusus yang gagal.
- id: F9
  severity: high
  rule: BR13, BR16, S10
  path: docs/modules/qc/special-test/api.md:60
  evidence: incoming-decision-rules.shared.ts:14,37 memuat semua defect tanpa identitas uji. decision-calculation.ts:89–95 menjumlahkan semuanya. AC31 menghasilkan REJECT 4 dan GOOD 983 jika baris merusak ikut dihitung. api.md:77 juga menampilkan kembali uji awal pada keputusan lanjutan.
  fix: Pisahkan baris visual, khusus, dan sortir pada pembacaan API dan form. Hitung baris nonmerusak sekali pada pemilik sampel. Abaikan salinan referensi dan cacat merusak saat menentukan REJECT dan dasar sortir.
- id: F10
  severity: high
  rule: BR17, BR19, S13
  path: docs/modules/qc/special-test/api.md:78
  evidence: activeDecisions di decision-calculation.ts:66–69 membuang RECHECK, HOLD yang diganti, dan keputusan terkoreksi. Goods Issue mereka tetap POSTED. Setelah AC33 ada 26 unit keluar, tetapi agregasi cek aktif hanya melihat 13. Setelah AC35 agregasi itu melihat 0 meski 13 masih keluar.
  fix: Agregasikan Goods Issue khusus per lot berdasarkan identitas dokumen dan status, terlepas dari keaktifan cek. Tampilkan tiap dokumen sekali. Kecualikan REVERSED dan sesuaikan pesan koreksi di ui.md:104.
- id: F11
  severity: high
  rule: BR17, S10
  path: docs/modules/qc/special-test/ui.md:90
  evidence: incoming-decision-view.shared.ts:146–149 memetakan semua issue keputusan ke samples. quality-report-print.ts:45–48,67–69 mengurangi semua samples dari GOOD. Pada AC31, laporan dapat mencetak 984 − 13 = 971 dan Total Issue 16, sementara dialog menunjukkan 984 dan 3.
  fix: Pisahkan sampel khusus dari samples biasa sejak pemetaan. Tetapkan rumus yang sama di Keputusan Akhir dan laporan, termasuk sampel tambahan serta pembalikan. Nyatakan perubahan terhadap final-decision BR15–BR17.
- id: F12
  severity: high
  rule: H06
  path: docs/modules/qc/special-test/api.md:16
  evidence: incoming-decision.schema.ts:162–164 menggunakan z.strictObject untuk setiap tautan. Klien di incoming-decision.service.ts:66–71 memvalidasi respons tersebut. Tambahan special_test_position, bahkan null pada foto visual, menggagalkan cetak BA klien lama.
  fix: Pertahankan bentuk tautan dan petakan slug foto ke uji dari detail keputusan. Jika metadata wajib, gunakan kontrak baru yang diminta secara eksplisit. Koreksi klaim kompatibilitas pada README dan API.
- id: F13
  severity: medium
  rule: BR18, S13, D14
  path: docs/modules/qc/special-test/flow.md:19
  evidence: incoming.decision.service.ts:243–247 menyimpan held_qty dari saldo awal dan rekomendasi saat INSERT. ba-hold-print.ts:41 mencetak nilai itu. Urutan baris 19–21 menghitung rekomendasi dan nomor BA setelah INSERT. CHECK qc_decisions_quantity_check pada migrasi 20261217090100_qc_check_outcome:37–38 sudah mewajibkan nomor BA saat INSERT.
  fix: Hitung rekomendasi, alasan, jumlah yang ditahan, dan nomor dokumen sebelum INSERT. Nyatakan apakah BA mencatat 987 ditahan dan 13 rusak pada lot 1.000. Bekukan nilai tersebut untuk cetak ulang.
- id: F14
  severity: medium
  rule: S11, D09, BR11
  path: docs/modules/qc/special-test/flow.md:20
  evidence: postGoodsIssue membutuhkan idempotensi sendiri, sedangkan postGoodsIssueBatch menyerahkan kunci kepada perintah induk di goods-issue.shared.ts:224–237. storeDecision sudah mencatat kunci di incoming-decision-posting.shared.ts:110–113. Pemakaian kunci yang sama untuk setiap issue berbenturan dengan indeks audit. Penerima dan alasan wajib juga belum memiliki sumber menurut schema.prisma:3744 dan migrasi 20261019090000_qc_incoming:915–916.
  fix: Tetapkan postGoodsIssueBatch dengan satu alokasi nextQcNumbers, nilai penerima dan alasan dari server, serta satu kunci pada keputusan. Simpan hasil setelah semua posting. Uji beberapa issue, replay paralel, perubahan isi dengan kunci sama, dan replay lama.
- id: F15
  severity: medium
  rule: D13, S12, BR11
  path: docs/modules/qc/special-test/data.md:94
  evidence: FK dan UNIQUE membatasi satu issue per uji, tetapi masih menerima issue untuk uji nonmerusak, uji merusak tanpa issue, atau item 12 untuk n 13. FK item pada schema.prisma:3793–3794 hanya menyamakan gudang. CHECK baris 96–97 juga mengizinkan saldo nol saat cek.
  fix: Tentukan pengaman database untuk korespondensi uji dan issue, lot, sumber, kuantitas, serta sisa saat posting. Gunakan pemeriksaan pada transaksi pembentukan agar keputusan lanjutan dan reversal tetap sah. Catat pengecualian D13 bila diperlukan.
- id: F16
  severity: medium
  rule: D13, D09, BR10
  path: docs/modules/qc/special-test/data.md:55
  evidence: schema.prisma:4162 mempertahankan UNIQUE(decision_id, position). createDefects di incoming-decision-photos.shared.ts:94–107 memulai posisi dari 1 setiap panggilan. Baris visual pertama dan baris khusus pertama akan bertabrakan jika helper dipanggil per uji.
  fix: Tentukan urutan global visual lalu uji berdasarkan posisi. Tulis seluruh baris dan foto dalam batch dengan special_test_id masing-masing, atau ubah ke indeks unik terpisah untuk visual dan tiap uji.
- id: F17
  severity: medium
  rule: BR13, lot-inspection BR48
  path: docs/modules/qc/special-test/README.md:36
  evidence: purchase/internal/reject-followup.shared.ts:61–99,125–134 membaca semua baris dan foto keputusan untuk Tindak Lanjut REJECT, termasuk otorisasi tautan foto. Pada AC31, Purchasing dapat menerima empat cacat untuk tiga unit REJECT. Pemanggil ini tidak tercakup dalam desain.
  fix: Batasi alasan, baris dan tautan foto tindak lanjut pada cacat penyusun REJECT. Pertahankan bukti merusak di BA. Tambahkan skenario lintas modul untuk AC30 dan AC31.
- id: F18
  severity: medium
  rule: BR10, S11, S19, T11
  path: docs/modules/qc/special-test/README.md:215
  evidence: AB5 mensyaratkan penolakan sebelum penyimpanan berkas. incoming.decision.service.ts:179,192–202,219 memeriksa referensi visual saja dan mengunggah sebelum aturan foto terkunci. Enam foto pada dua baris khusus lolos batas struktur. Penghapusan setelah gagal tidak memenuhi AB5. Satu berkas khusus juga dianggap tidak dipakai oleh incoming-decision-photos.shared.ts:38–47 bila hanya baris visual diteruskan.
  fix: Periksa referensi baru dan lama secara global dengan jalur per uji. Tolak kelebihan foto khusus sebelum unggah sambil mempertahankan replay lama. Bedakan batas per baris, per uji, dan 100 MiB per permintaan. Rujuk S19 untuk unggahan. S18 mengatur ekspor.
- id: F19
  severity: medium
  rule: BR5, BR7, FD05
  path: docs/modules/qc/special-test/api.md:66
  evidence: Kunci SPECIAL berbeda untuk versi yang sama, tetapi incoming.queries.ts:16–17,54–58 dan incoming-decision-plans.ts:7–16 menyimpan hasil per versi tanpa purpose. Pemilihan versi yang sama untuk visual dan khusus dapat menimpa kunci. decisionLotPlan:37 juga mengabaikan pilihan ketika rencana default kosong, padahal A1 mengizinkannya.
  fix: Pisahkan cache dan hasil terkonfirmasi menurut purpose serta versi. Simpan pilihan dan alasan per kartu. Definisikan pemilihan tanpa default, arsip versi pilihan, dan penyegaran setiap kartu. Uji pertukaran kunci VISUAL dan SPECIAL serta default ganda.
- id: F20
  severity: medium
  rule: FS10, FS12, DS-M07
  path: docs/modules/qc/special-test/ui.md:153
  evidence: Status tidak mencakup jawaban hilang untuk set-special-default atau kode baru setelah replay. use.sampling-standard.ts:38–44 dan use.incoming-decide.ts:15–22 memakai daftar eksplisit. Penolakan pasti saat Kirim Ulang dapat membiarkan formulir terkunci. Memindahkan pemeriksaan foto sebelum replay juga mengubah arti kode tersebut.
  fix: Tetapkan status penyimpanan dan daftar kode yang hanya muncul setelah pemeriksaan replay untuk tiap perintah. Pertahankan kunci, isi dan foto ketika hasil belum pasti. Uji jawaban hilang serta kegagalan pemuatan setelah sukses.
- id: F21
  severity: medium
  rule: S05, S09, T11
  path: docs/modules/qc/special-test/README.md:214
  evidence: AB4 menyatakan 404 NOT_FOUND seperti perilaku saat ini. incoming.decision.service.ts:166–185 memeriksa izin kategori. qc.shared.ts:75–79 dan errors.ts:31–34 menghasilkan 403 FORBIDDEN. Dokumen tidak ditemukan memakai QC_DOCUMENT_NOT_FOUND di qc.shared.ts:19.
  fix: Bedakan izin kategori yang hilang dari identitas lot di luar cakupan. Tetapkan status dan kode masing-masing pada API, AB4, dan SOP S05. Nyatakan perubahan perilaku bila menghendaki 404 untuk kategori.
- id: F22
  severity: medium
  rule: BR16, BR19, FS01
  path: docs/modules/qc/special-test/ui.md:137
  evidence: Matriks menolak seluruh tindak lanjut bagi staf QC. final-decision/ui.md:169 tetap memberikan Mulai Cek N tanpa release. AC33 memakai QC. AC35 juga tidak menyebut qc:incoming:correct, yang diperiksa incoming.service.ts:418. Pembalikan memakai qc:issue:reverse di issue.route.ts:47.
  fix: Pisahkan memulai cek, melepas tanpa cek, menolak lot, koreksi, dan pembalikan pada matriks. Sebutkan izin kategori dan pemegang izin pada contoh. Pertahankan qc:issue:write untuk sampel tambahan saja.
- id: F23
  severity: medium
  rule: BR2, BR4, H02
  path: docs/modules/qc/special-test/README.md:172
  evidence: AC5 meminta API mengetahui centang yang tidak dikirim. api.md:21 membolehkan special_tests absen. AC8 dan AC20 menyebut Tidak ada cacat, sedangkan ui.md:74 dan api.md:30–31 memakai angka 0. Baris khusus 0,5 + 0,5 juga memenuhi total bulat 1 meski BR45 mewajibkan setiap baris bulat.
  fix: Uji centang kosong pada form dan array kosong pada API. Gunakan total_issue_qty = 0 sebagai pernyataan eksplisit tanpa cacat. Wajibkan kuantitas bulat positif per baris di kontrak dan layanan.
- id: F24
  severity: medium
  rule: BR12, BR15, BR16, BR18
  path: docs/modules/qc/special-test/README.md:195
  evidence: AC28 menyebut n 13 untuk lot 10. sampling-plan.calc.utils.ts:130–135 memberi ukuran sel 13 tetapi n efektif 10. AC32 merujuk AC25 yang menyimpan RECHECK, tanpa HOLD, BA, atau syarat mencapai Re. AC33 mengeluarkan stok saat Mulai Cek 2, padahal BR11 mensyaratkan Simpan. AC34 mewarisi prasyarat yang salah.
  fix: Tetapkan batas inspeksi penuh pada contoh. Buat contoh HOLD tersendiri dengan visual 3, khusus merusak 1 dari 13, dan foto tiap baris. Pisahkan pembukaan, penyimpanan cek baru, dan Release tanpa cek sebagai cabang uji.
- id: F25
  severity: low
  rule: BR5, BR20
  path: docs/modules/qc/special-test/README.md:177
  evidence: AC10 hanya membuka dialog, sementara AC1 memulai tanpa uji khusus dan api.md:67 menjaga kunci visual. AC36 bergantung pada AC15 yang belum menyatakan Release dan Keputusan Akhir untuk membuka Laporan Kualitas menurut final-decision/ui.md:246.
  fix: Nyatakan bahwa AC10 memakai default khusus. Tambahkan skenario tanpa uji yang tetap berhasil. Lengkapi AC36 dengan tahap sampai laporan tersedia.
- id: F26
  severity: low
  rule: BR16, final-decision BR27, BR32
  path: docs/modules/qc/special-test/ui.md:69
  evidence: BR16 meminta uji baru, tetapi aturan awal BR32 menyalin entri. incoming-decision-forms.ts:167–186 mengambil semua baris SAMPLE sebagai visual. lot-check-view.tsx:71–86 memakai jumlah visual sebagai Total Issue pada tab cek sebelumnya. AC30 dapat menampilkan 3 di tab dan 5 di keputusan akhir.
  fix: Tentukan isi tab sebelumnya dan nilai awal setelah cek ulang atau koreksi. Pisahkan baris visual dari khusus. Jangan mewariskan tanda merusak secara diam-diam.
- id: F27
  severity: low
  rule: -
  path: docs/modules/qc/special-test/README.md:81
  evidence: Klaim ukuran komponen tidak memiliki path:line dan label FU tidak merujuk aturan bernomor. api.md:76 menunjuk incoming.service.ts untuk parsing replay. Pemanggil aktual berada di incoming-lock.shared.ts:120 dan incoming-stored-result.shared.ts:49–59. README:248 menjanjikan istilah baru yang belum tercatat di docs/product-context.md:62–87.
  fix: Lengkapi referensi dengan lokasi pemanggil aktual dan pedoman 400 baris di AGENTS.md:283. Selaraskan kosakata rekomendasi, dua default, dan sampel khusus dengan konteks produk.
- id: F28
  severity: high
  rule: BR19, final-decision BR44, S13
  path: docs/modules/qc/special-test/flow.md:48
  evidence: Setelah Keputusan Akhir dan Penyerahan, pembalikan mandiri mengembalikan 13 HOLD lewat issue.service.ts:504–544 tanpa memeriksa keputusan berikutnya. isLotBatchOpen pada final-decision-calculation.ts:37 dan incoming.supplier-batch.service.ts:115 membolehkan perubahan batch lagi. Trigger migrasi 20261219090000_qc_lot_batch_changes:97–101 juga hanya memeriksa hold_qty. Dokumen hilir masih aktif.
  fix: Tetapkan prasyarat pembalikan setelah penolakan, keputusan akhir, dan penyerahan. Lindungi batch serta riwayat dokumen hilir. Uji pembalikan sebelum dan sesudah penutupan lot.
- id: F29
  severity: low
  rule: DS-M03
  path: docs/modules/qc/special-test/ui.md:40
  evidence: UI menyebut pemasangan tanda dapat dibatalkan. README.md:109,273 meniadakan tindakan melepas tanda. Saat tanda pertama dipasang, pengguna tidak dapat kembali ke kondisi tanpa default khusus.
  fix: Bedakan penetapan pertama dan pemindahan berikutnya. Jelaskan dampak permanen dan konfirmasi penetapan pertama sesuai DS-M03.
- id: F30
  severity: low
  rule: L180
  path: docs/modules/qc/special-test/flow.md:15
  evidence: Diagram urutan memakai titik koma di dalam teks pesan pada baris 15–21. .agents/skills/module-documentation/SKILL.md:65 melarang pemisah ini dalam teks Mermaid.
  fix: Ganti pemisah pesan dengan koma atau kata penghubung. Tampilkan langkah terpisah sesuai urutan transaksi.

Coverage: HEAD 820d3ac71. AGENTS.md, CLAUDE.md, product-context, kelima dokumen special-test, BR1–BR20, AC1–AC36, AB1–AB9, SOP, konsumen API, sumber data UI, izin, dan alur. Semua AC memiliki layar atau tanda hubung. Matriks tidak memiliki sel kosong. Semua endpoint memiliki konsumen. Saya memeriksa bagian terkait dari final-decision, lot-inspection, sampling-standard-simplify, lot-release, katalog backend dan frontend, DESIGN.md, dan testing-policy. Saya menelusuri model dan migrasi QC, layanan keputusan, aturan, posting, koreksi, foto, Goods Issue, sampling, kontrak bersama, form, BA, laporan, dan Purchasing. Untuk 1.000 PCS, n/Ac visual 80/7, khusus 13/0 dan 20/0 sesuai matriks. Saldo 987, 984, dan 974 sesuai bila pengeluaran dan cacat dihitung sekali.
Limitations: Tinjauan statis hanya baca pada commit yang ditentukan. Saya tidak mengubah berkas atau menjalankan tes, gate, migrasi, dan browser. Saya memeriksa aturan ISO dari matriks repositori. Saya tidak memverifikasi tautan praktik eksternal. Saya melewati team:whoami karena scripts/team-config.ts:152 menjalankan git fetch yang menulis ke repositori.

## Dispositions

| Finding | Disposition |
|---|---|
| F1 | accepted — data.md: the published-frozen trigger allows `is_special_default`; archive refused when the old row holds the mark |
| F2 | accepted — data.md: the event states CHECK gains a `SPECIAL_DEFAULT_SET` branch |
| F3 | accepted — user 2026-12-21: destructive refused on `DIRECT` lots (BR12, AC39); api.md reason `DIRECT` |
| F4 | accepted — user 2026-12-21: destructive waits for the count (BR12, AC38), in line with final-decision BR28 |
| F5 | accepted — flow.md: the internal posting skips `assertNoFinalDecisionWaits` for the Goods Issues of this check only; manual issues keep it |
| F6 | accepted — BR22, AC41; data.md: `qc_lots.special_sample_qty` and the REJECT status CHECK; api.md `REJECT_LOT` row |
| F7 | accepted — user 2026-12-21: the samples of all tests fit the undecided quantity (BR21, AC29); replaces the old destroyed-only check |
| F8 | accepted — user 2026-12-21: the outcome choice opens with an issue in any test (BR24, AC43); api.md Outcome rule |
| F9 | accepted — BR13; api.md REJECT and sorting base: lines carry `special_test_position`, destructive and reference lines are not counted |
| F10 | accepted — BR17 now: no Keputusan Akhir line (user iteration); `special_test_sample_qty` removed; Riwayat message per Goods Issue status |
| F11 | accepted — api.md: special-test Goods Issues leave `samples`; ui.md Laporan Kualitas formula; README replaces final-decision BR15–BR17 |
| F12 | accepted — api.md: the photo link shape stays; the client maps a photo slug to its test through the decision detail |
| F13 | accepted — flow.md: recommendation, reason, held quantity, BA number computed before the insert; BR18 and AC34 state held 987 |
| F14 | accepted — api.md Destructive Goods Issue: `postGoodsIssueBatch`, one `nextQcNumbers` allocation, server recipient and detail, parent key |
| F15 | accepted — data.md: deferred constraint trigger for the test ↔ Goods Issue match at insert (named D13 exception); `qc_issues` CHECK |
| F16 | accepted — data.md and flow.md: one position sequence per decision, one batch write |
| F17 | accepted — BR13, AC44, AB11; ui.md and api.md Purchasing follow-up rows; README affected modules |
| F18 | accepted — api.md Photo rules: counts before any upload, per line, per test, per request; S19 in SOP and AB5 |
| F19 | accepted — ui.md: plan cache per purpose and version, version and reason per card, empty Standar without a default |
| F20 | accepted — ui.md States: lost answer of Simpan and of the mark, with `IDEMPOTENCY_CONFLICT` as the replay-only refusal |
| F21 | accepted — AB4 and SOP S05: 403 `FORBIDDEN` for a missing PO category grant, as today |
| F22 | accepted — ui.md permission matrix split: start check, release without check, reject lot, correction, reversal, samples |
| F23 | accepted — AC5 (form and empty array), AC8 (Total Issue 0), BR4 and api.md: whole lines above 0 |
| F24 | accepted — AC28 (full inspection of 10), AC32 own HOLD example, AC33 and AC40 split, AC34 from AC32 |
| F25 | accepted — AC10 uses the Default Uji Khusus; AC37 check without special tests; AC36 lists the steps to Laporan Kualitas |
| F26 | accepted — BR16: the new check starts without special tests and no destructive tick; ui.md tab of an earlier check |
| F27 | accepted — README findings cite `AGENTS.md:283`, `incoming-lock.shared.ts:120`, `incoming-stored-result.shared.ts:49-59`. The terms go to `docs/product-context.md` in a plan task (not a planning path) |
| F28 | accepted — BR23, AC42, AB10; api.md 409 `QC_SPECIAL_SAMPLE_LOT_DECIDED` |
| F29 | accepted — BR6 and AC45: the first mark asks a confirmation |
| F30 | accepted — flow.md sequence messages without semicolons |

User decisions taken in this round (2026-12-21): F3, F4, F7, F8 (four questions), and one user iteration: the destroyed units are Goods
Issues of the check, not samples of Keputusan Akhir (BR17).

Candidate lessons: a design that adds a column to a table with a frozen-row trigger must list that trigger (F1); a new event type
must extend the event states CHECK (F2). Both are recorded when the fixes are confirmed by the next round.
