# Review — qc special test, CODE be r1

- Reviewed SHA: 37b917973 (track be; `git diff ef0f48778..37b917973 -- apps/api docs/reviews`, 44 files)
- Reviewer: codex (Orca 1.4.314), model gpt-6.3-astra, effort high, detached review worktree `jawfish-review-be`
- Team mode: BE track reviewed under the FE holder (Kujangga)
- Verdict: REVISE (1 high, 3 medium, 5 low)
- Transport: `worker_done`, SHA match, `git status --short` empty before and after

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] Validasi sampel bisa menolak tindak lanjut HOLD yang sah, dan pengembalian pinjaman bisa meninggalkan status RELEASE yang keliru. [Likely] Tindak lanjut Purchasing kedua juga bisa menampilkan lagi cacat dan foto dari penolakan pertama. Saya menemukan tiga masalah perilaku tersebut, satu perbedaan kode respons, dan beberapa celah pengujian.

Findings:
- id: B1
  severity: high
  rule: BR1, BR16, BR21, BR22
  path: apps/api/src/modules/application/qc/incoming/incoming.decision.service.ts:280
  evidence: [Certain] assertSpecialSamplesFit selalu berjalan. incoming-decision-rules.shared.ts:213–217 mengembalikan rencana lama saat memakai ulang sampel. decision-calculation.ts:80–83 tetap menjumlahkan n visual walau checks kosong. Pada lot COUNT 30, HOLD dengan visual 13 dan uji merusak 13 menyisakan 17. Goods Issue manual 5 dari HOLD sah menurut goods-issue.shared.ts:47–65,157–197. Release dengan alasan dan versi terbaru kini gagal 422 QC_SPECIAL_SAMPLE_ABOVE_LOT karena 13 > 12. QC tidak mengambil sampel baru dan tidak bisa mengubah rencana lama. Kasus lain terjadi saat HOLD memakai rencana sementara sebelum hitung, lalu hasil hitung lebih kecil dari n visual. REJECT_LOT ikut tertolak meski seluruh hasil hitung masih dalam HOLD.
  fix: Jalankan BR21 hanya saat mengambil sampel baru. Lewati validasi ukuran rencana lama pada tindak lanjut. Uji Release setelah debit HOLD dan REJECT_LOT setelah hasil hitung turun. Pertahankan penolakan 39 dari 30 pada AC29.
- id: B2
  severity: medium
  rule: BR22, S10, S12
  path: apps/api/src/modules/application/qc/internal/goods-issue.shared.ts:117
  evidence: [Certain] applyLotChanges memakai accepted_qty utuh untuk RELEASE. Sebaliknya, incoming-decision-posting.shared.ts:50–54 memakai accepted_qty dikurangi special_sample_qty. Ambil lot COUNT 1.000 tanpa tujuan Penyerahan, uji merusak 13 tanpa cacat, lalu keputusan akhir GOOD 987. Pinjam semua 987 dan kembalikan. returnCondition di baris 28 dan issue.service.ts:506–510 mengembalikannya ke HOLD. GOOD kini 0, HOLD 987, REJECT 0. SQL mempertahankan RELEASE karena 1.000 > 987 dan keputusan GOOD lama masih aktif. statusOf menghasilkan null. CHECK migrasi 20261221152205 baris 151 mengizinkan selisih ini.
  fix: Gunakan accepted_qty dikurangi saldo special_sample_qty setelah change.special pada kondisi RELEASE. Uji pengembalian penuh dan pembalikan pengembalian pada lot tersebut.
- id: B3
  severity: medium
  rule: BR13, AB11
  path: apps/api/src/modules/application/purchase/internal/reject-followup.shared.ts:101–107
  evidence: [Likely] checks dipotong setelah DECIDED terakhir, tetapi sample.result === "HOLD" selalu memasukkan ulang semua baris sampel. Pada COUNT 1.000 tanpa Penyerahan, simpan HOLD dengan 3 cacat visual dan 2 cacat uji nonmerusak. Release dengan alasan dan putuskan REJECT 5, GOOD 995. Pinjam 100 GOOD, lalu kembalikan menjadi HOLD. Release kembali dengan alasan dan 1 cacat sortir, lalu simpan keputusan akhir. decision-calculation.ts:159–164 menghitung 6 dikurangi 5 sehingga REJECT kedua 1. defectsOf menampilkan 6 beserta foto lama karena pemilik sampel tetap HOLD. Baris 149–152 menampilkan reject_qty 1 bersama rincian itu.
  fix: Perhitungkan REJECT yang sudah mencakup sampel pada keputusan aktif sebelumnya. Tambahkan baris sampel hanya jika masih berkontribusi pada REJECT ini. Uji dua tindak lanjut dan pastikan yang kedua hanya memuat baris serta foto sortir baru.
- id: B4
  severity: low
  rule: BR6, AC13, T11 plan, H06
  path: apps/api/src/modules/application/qc/sampling-standard/sampling-standard.service.ts:639–640
  evidence: [Certain] BR6 mengizinkan dua tanda pada satu versi. Saat diarsipkan, is_default diperiksa lebih dahulu sehingga responsnya SAMPLING_STANDARD_IS_DEFAULT. special-test/flow.md:47 dan api.md:146 menyebut SAMPLING_STANDARD_IS_SPECIAL_DEFAULT untuk versi bertanda. Kontrak lama juga menjanjikan kode visual. Operasi tetap ditolak dengan 409.
  fix: Tetapkan dan dokumentasikan prioritas untuk versi dengan kedua tanda. Pertahankan kompatibilitas kode visual bila itu prioritasnya. Tambahkan tes rute khusus kondisi ini.
- id: B5
  severity: medium
  rule: T04
  path: apps/api/src/test/qc/incoming/incoming.special-test-issue.test.ts:192,215
  evidence: [Certain] Tes memasang spyOn pada nextQcNumbers dan mengganti refreshIncomingStatuses dengan fungsi yang melempar Error. Keduanya fungsi internal QC. rules/testing.md:43 membatasi spyOn pada I/O eksternal. Pesan error buatan juga tidak membuktikan bahwa posting sudah terjadi sebelum kegagalan.
  fix: Amati alokasi QCG lewat pernyataan pg seperti pola incoming.special-test-followup.test.ts:126. Pakai photo_slug lama yang tidak sah pada uji merusak. createDefects memeriksanya setelah postSpecialTestIssues di incoming.decision.service.ts:304–310. Pastikan transaksi membatalkan keputusan, stok, dokumen, dan audit.
- id: B6
  severity: low
  rule: T06
  path: apps/api/src/test/qc/incoming/incoming.special-test.test.ts:426–429
  evidence: [Certain] Tes mengharuskan urutan cacat visual lalu khusus. Relasi defects pada incoming-decision-rules.shared.ts:29 hanya memakai select. orderBy induk mengurutkan keputusan saja. PostgreSQL dapat mengembalikan dua cacat dalam urutan terbalik tanpa mengubah hasil perhitungan.
  fix: Urutkan defects menurut position pada pembacaan jika urutan merupakan kontrak. Jika hanya memeriksa pemetaan, bandingkan himpunan beserta jumlahnya.
- id: B7
  severity: low
  rule: T11, S05, AB4, T13 plan
  path: apps/api/src/test/qc/incoming/incoming.special-test.routes.test.ts:123–133
  evidence: [Certain] Token AB4 memakai QC_INCOMING_KEYS dari incoming.fixture.ts:28–32 tanpa incomingSamplingChoose. Permintaan chosen() menyebut versi. incoming.decision.service.ts:214–220 menolak izin pilih sebelum memeriksa kategori PO. Tes rute tetap hijau jika pemeriksaan kategori hilang. Tes service di incoming.special-test.test.ts:232 memang mengisolasi izin kategori. Demikian pula, foto lot lain pada incoming.special-test.test.ts:384–396 berasal dari keputusan yang belum dikoreksi. Filter corrections.some di incoming-decision-photos.shared.ts:131 sudah menolaknya tanpa filter lot.
  fix: Gunakan versi default atau beri token AB4 izin pilih tanpa izin kategori. Koreksi keputusan sumber foto terlebih dahulu seperti incoming.decision-defects.test.ts:224–243. Pastikan foto sah pada lot asal dan ditolak pada lot lain.
- id: B8
  severity: low
  rule: AC26, AB5, T11, T13 plan, L235
  path: apps/api/src/test/qc/incoming/incoming.special-test.routes.test.ts:88–112
  evidence: [Certain] Empat kartu pada baris 93 tidak membawa foto dan tes tidak memeriksa putObject. T13 meminta nol unggahan juga untuk empat kartu. Tes enam foto memeriksa cabang batas lain. Kasus destroyed_qty memakai default RELEASED tanpa cacat dari incoming.decision-body.fixture.ts:28–36. AC26 meminta RECHECK pada AC25 dengan satu cacat uji merusak. Tes saat ini hanya memastikan 422 umum untuk bentuk lain.
  fix: Kirim empat kartu dengan foto valid dan periksa nol panggilan putObject. Tambahkan destroyed_qty pada payload AC25 yang valid. Periksa kesalahan bidang tambahan dan pastikan saldo, keputusan, serta Goods Issue tidak berubah.
- id: B9
  severity: low
  rule: L235, T01
  path: apps/api/src/test/qc/incoming/incoming.special-test.test.ts:268
  evidence: [Certain] Label AC18 di sini menguji REJECT_LOT dan tindak lanjut HOLD pada lot berencana. AC18 mensyaratkan KG tanpa rencana, yang sudah diuji di baris 258. qc-special-test.migration.test.ts:306–322,349–355,418,429 juga menyebut AC32 dan AC41 tetapi membuat HOLD dengan defect_qty visual 1 tanpa baris foto. AC32 memakai 3 cacat visual dan foto. Tes SQL tersebut membuktikan batas saldo saja.
  fix: Gunakan BR16 untuk penolakan tindak lanjut. Beri label BR11 dan BR22 pada uji batas SQL atau sesuaikan fixture dengan Given AC32. Pertahankan skenario lengkap pada tes layanan.

Coverage: [Certain] Saya memeriksa HEAD 37b917973 dan seluruh perubahan 44 berkas dari ef0f48778. Cakupan mencakup 17 berkas produksi QC dan Purchasing, 26 berkas tes serta fixture, dan laporan keamanan BE-SEC-01–05. Saya membaca AGENTS.md, CLAUDE.md, product-context.md, lima dokumen modul, BR1–24, AC1–45 sesuai porsi BE, AB1–12, dan tabel SOP. Saya memeriksa seluruh rencana, Ownership, T10–T18, catatan terkait, serta ledger build BE, fix BE, dan self-review BE pada feature/qc-special-test. Saya mencocokkan kontrak dan perhitungan bersama dengan kedua migrasi 20261221152204 dan 20261221152205, termasuk CHECK, indeks unik, dan trigger tertunda. Saya menerapkan katalog backend-dev-flow, kebijakan pengujian, serta daftar periksa backend-code-review, backend-security-review, backend-auth, dan backend-database. Saya menelusuri rute, validasi, sendSuccess, logActivity, transaksi, posting, koreksi, pembalikan, proyeksi Purchasing dan akses foto. Saya tidak menemukan perubahan perilaku produksi tanpa tes sama sekali.

### Coverage (owasp.md)
- Idempotency: not found — S11/T08. Kunci, aktor dan isi sama mengembalikan hasil pertama. Tes sepuluh kiriman paralel mengharuskan satu keputusan dan satu Goods Issue per uji. Isi berbeda menghasilkan 409. Aktor lain memakai lingkup sendiri. Saya memeriksa replay sebelum dan sesudah kunci, termasuk foto lama dan perpindahan default.
- Race conditions: not found — D12–D14/T07. Saya memeriksa versi lama, dua penulis default, debit HOLD bersamaan, serta pembalikan melawan keputusan akhir dan REJECT_LOT. Urutan keputusan ialah PO, Incoming, lot. Pembalikan mengunci Incoming, lot, lalu issue. Tes menahan kunci untuk memeriksa kedua urutan.
- N+1: not found — D09/T09. Saya menelusuri pembacaan halaman Goods Issue, versi, riwayat, cacat dan foto. Kueri IN, relasi dan createMany memproses kelompok baris. Tidak ada kueri baru per baris. Saya memeriksa tes jumlah pernyataan tanpa menjalankannya.
- A01 Access control / API1 / API5 / API7: not found — Pemeriksaan izin publish, decide, choose, release, reverse, kategori PO, kepemilikan foto dan pemisahan pembuat keputusan tersedia. B7 membahas isolasi tes. Tidak ada URL pengguna. Isolasi tenant n/a menurut S09.
- A02 Misconfiguration / API8: not found — Batas multipart, CORS, secureHeaders, dan pembatas waktu aplikasi tetap berlaku. Tidak ada rute debug baru.
- A03 Supply chain: n/a — Tidak ada perubahan dependensi atau lockfile.
- A04 Cryptography: n/a — Tidak ada perubahan penyimpanan kredensial, kunci, atau autentikasi. Kunci rencana dipakai untuk mendeteksi perubahan data.
- A05 Injection: not found — SQL bertemplat dan berparameter, urutan terkontrol, serta log baru memakai slug dan versi tersimpan. Tidak ada ekspor atau header dinamis baru.
- A06 Insecure design / API6: found — B1 dan B2. Saya memeriksa AB1–12, kuantitas dari server, hak khusus jalur internal, alasan dan pembatasan aksi. B7–B8 membahas bukti tes.
- A07 Authentication / API2: not found — authenticate dan requireActive tetap melindungi grup aplikasi. Saya memeriksa tes 401 dan 403 serta sumber identitas aktor.
- A08 Data integrity: found — B2 dan B3. Posting dan koreksi memakai transaksi, riwayat tetap tersimpan, dan trigger mencocokkan uji dengan Goods Issue. REJECT 987 ditambah special_sample_qty 13 memenuhi accepted_qty 1.000. Pembalikan terlambat dijaga di bawah kunci lot.
- A09 Logging and alerting: not found — Saya memeriksa logActivity pada mutasi, pengecualian replay, audit domain dan isi log baru. Tidak ada perubahan mekanisme peringatan.
- A10 Exceptional conditions: found — B1 dan B4. Saya memeriksa kode AppError, pembersihan foto saat gagal atau replay, dan rollback. B5 membahas bukti rollback.
- API3 Object properties: not found — Skema ketat menolak jumlah rusak dan baris Goods Issue dari klien. DTO memetakan bidang respons opsional dan hasil lama tetap dapat dibaca.
- API4 Resource consumption: not found — Tidak ada temuan baru pada batas tiga uji, lima foto per uji, ukuran berkas, batas total, paginasi dan kueri kelompok. B8 membahas bukti penolakan sebelum unggah.
- API9 Inventory: not found — set-special-default terdaftar pada grup aplikasi dan api.md. Pembaruan Postman dijadwalkan pada T27. Tidak ada rute publik atau integrasi baru.
- API10 Third-party APIs: n/a — Tidak ada integrasi baru atau perubahan pemrosesan respons pihak ketiga.

Limitations: [Certain] Review statis baca-saja sesuai instruksi. Saya tidak menjalankan tes, gate, migrasi, atau pemindaian. Skenario temuan ditelusuri dari kode. Hasil eksekusi berasal dari ledger dan bukti penulis. Cabang FE di luar cakupan. Tidak ada berkas yang diubah.

## Dispositions

| Finding | Disposition |
|---|---|
| B1 | accepted — BR21 bounds the samples of a check that takes a sample. A follow-up that reuses the first sample (`history.sample`) and `REJECT_LOT` take none, so skip `assertSpecialSamplesFit` there; keep AC29 (39 of 30 refused) |
| B2 | accepted — the RELEASE branch of `applyLotChanges` compares `accepted_qty` with HOLD + REJECT; it must subtract `special_sample_qty` (+ change) as BR22 and the posting do |
| B3 | rejected for this branch — pre-existing. `ef0f48778:apps/api/src/modules/application/purchase/internal/reject-followup.shared.ts:88` already has `isSampleShown = sample?.result === "HOLD" \|\| …`; this branch only filtered the lines (BR13). The second-follow-up re-show belongs to lot-inspection BR47/BR48; reported as a follow-up at finish |
| B4 | accepted — keep the visual code first for a version with both marks (compatibility); add the route test; ARC records the precedence in api.md and flow.md in T27 |
| B5 | accepted — replace the internal spies with the photo-slug rollback path and pg statement observation |
| B6 | accepted — order the defects by position in the read |
| B7 | accepted |
| B8 | accepted |
| B9 | accepted — relabel to BR16 and BR11/BR22, or align the fixtures with the AC Given |
