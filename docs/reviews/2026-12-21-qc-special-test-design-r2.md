# Review — qc special test, DESIGN r2

- Reviewed SHA: ff8028711 (delta from 820d3ac71)
- Reviewer: codex (Orca 1.4.314, Codex 0.179.0), model gpt-6.3-astra, effort high, detached review worktree `jawfish-review`
- Author: claude-opus-5-5 (this session)
- Verdict: REVISE (2 high, 7 medium, 3 low)
- Transport: `worker_done`, SHA match, `git status --short` empty before and after

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] Desain belum menetapkan alasan wajib untuk Goods Issue dan urutan pemeriksaan foto masih bertentangan dengan replay lama. Kontrak tampilan, pengaman database, dan pemulihan setelah jawaban hilang juga perlu diperbaiki.

Findings:
- id: F1
  severity: high
  rule: BR11, D13
  path: docs/modules/qc/special-test/api.md:96–100
  evidence: Server mengisi recipient_name dan purpose_detail. Migrasi 20261019090000_qc_incoming/migration.sql:915–916 mewajibkan reason terpisah untuk CONSUMPTION. goods-issue.shared.ts:202–205 menyalin dokumen tanpa mengisi reason. Nilai null membatalkan seluruh cek AC31.
  fix: Tetapkan reason nonkosong dari server untuk setiap pengeluaran, seperti incoming-decision-posting.shared.ts:137–140. Uji cek dengan dua pengeluaran dan replay paralel.
- id: F2
  severity: high
  rule: S11, S19, T08
  path: docs/modules/qc/special-test/flow.md:15–19
  evidence: Diagram menghitung foto dan mengunggah sebelum pencarian replay pertama. api.md:53–58 menjanjikan replay lebih dahulu. Permintaan lama berisi enam foto visual pada dua baris lolos batas struktur 30, tetapi terkena batas baru lima sebelum hasil ditemukan.
  fix: Pertahankan storedReplay setelah pemeriksaan akses dan hash, sebelum batas bisnis dan unggah, sesuai incoming.decision.service.ts:184–196. Periksa ulang replay setelah mengunci PO dan Incoming, sebelum versi lot. Uji replay lama dan penolakan baru tanpa unggahan.
- id: F3
  severity: medium
  rule: BR22, S10
  path: docs/modules/qc/special-test/api.md:14–18
  evidence: data.md:109–112 menyimpan special_sample_qty hanya pada lot database. decision-calculation.ts:131–139,163–167 dan incoming-decision-posting.shared.ts:49–53 masih membutuhkan jumlah pembanding. Setelah AC35, cek terkoreksi keluar dari activeDecisions. HOLD baru menyisakan 987, tetapi perbandingan dengan 1.000 tetap gagal jika hanya memakai cek aktif.
  fix: Tetapkan sumber saldo khusus untuk form dan layanan, misalnya special_sample_qty opsional pada detail lot. Gunakan accepted_qty dikurangi saldo itu pada canRejectLot, lotQualityStatus dan statusOf. Uji pengeluaran biasa, koreksi, dan reversal.
- id: F4
  severity: medium
  rule: BR17, S10
  path: docs/modules/qc/special-test/ui.md:95,116
  evidence: Rumus laporan memakai jumlah belum diputuskan setelah Keputusan Akhir menghabiskannya. Pada AC31, hold_qty menjadi 0. Rumus literal memberi −3. Dengan dua sampel tambahan, final-decision-calculation.ts:60–69 membedakan Good 984 dari Total Good 982. quality-report-print.ts:43–48,64–69 memakai jumlah keputusan tersimpan.
  fix: Bedakan Good sebelum sampel dan Total Good sesudah sampel. Gunakan good_qty keputusan aktif untuk cetak, dikurangi sampel akhir yang belum dibalik hanya pada Total Good. Tampilkan setiap pengeluaran khusus sekali menurut statusnya.
- id: F5
  severity: medium
  rule: D13, S12
  path: docs/modules/qc/special-test/data.md:99–114
  evidence: Trigger hanya berjalan saat INSERT uji. Setelah uji nonmerusak tersimpan, INSERT Goods Issue SAMPLING dengan decision_id dan special_test_id yang cocok lolos FK, UNIQUE dan CHECK. Trigger tidak berjalan lagi. Saldo special_sample_qty juga hanya dibatasi >= 0. Lot dengan 13 pengeluaran biasa dapat memakai saldo khusus palsu 13 dan memenuhi CHECK REJECT 987 + 13 = 1.000.
  fix: Periksa juga penautan dan perubahan item dari sisi Goods Issue. Cocokkan saldo khusus dengan pengeluaran khusus POSTED per lot saat commit. Periksa kecukupan sampel saat pembuatan saja. Pertahankan reversal sah dan uji penulisan langsung yang tidak sah.
- id: F6
  severity: medium
  rule: BR17, BR23, FD01, FD06
  path: docs/modules/qc/special-test/ui.md:101,124
  evidence: Daftar harus menampilkan lot. issue.service.ts:109–115,148–153 hanya membaca kuantitas item. Detail harus menonaktifkan Balik setelah keputusan. issue.schema.ts:136–196 dan incoming.schema.ts:84–103 tidak membawa identitas uji atau status keputusan lot. api.md:19 hanya mengubah POST pembalikan. purpose_detail juga dapat diisi manual.
  fix: Tambahkan referensi lot pada proyeksi daftar dan penanda uji serta alasan pemblokiran pembalikan pada detail. Hitung di server secara batch. Pertahankan pemeriksaan di bawah kunci lot.
- id: F7
  severity: medium
  rule: FS10, FS12, FQ08, DS-M07
  path: docs/modules/qc/special-test/ui.md:178–181
  evidence: Membaca ulang versi tidak memastikan hasil set-special-default. Setelah A berhasil, penerbit lain dapat memindahkan tanda ke B sebelum pembacaan. Untuk Simpan, dokumen hanya menyebut IDEMPOTENCY_CONFLICT dan memperlakukan kode lain seperti kiriman pertama. Respons 429 saat pengiriman ulang tidak membuktikan kegagalan awal. use.incoming-decide.ts:15–22 dan use.sampling-standard.ts:35–45 memakai daftar kode per perintah.
  fix: Gunakan useCommandOutcome untuk kedua perintah. Pertahankan identitas, kunci, isi dan foto selama hasil belum pasti. Daftarkan kode yang hanya muncul sesudah replay, termasuk penolakan baru dan arsip. Uji 429, replay sukses, penolakan pasti, dan gagal memuat setelah sukses.
- id: F8
  severity: medium
  rule: BR5, BR7, FD05
  path: docs/modules/qc/special-test/ui.md:74–76,176
  evidence: Cache dipisah menurut purpose dan versi, tetapi pemulihan pilihan yang diarsipkan belum ditetapkan. Tanpa default khusus, pengguna memilih versi lalu penerbit mengarsipkannya. Baris 176 mempertahankan rencana lama dan mematikan Simpan. incoming-decision-plans.ts:37,48–53 mengabaikan pilihan tanpa default dan mengembalikan versi hilang ke default.
  fix: Pisahkan hasil terkonfirmasi menurut purpose dan versi. Saat versi hilang, kosongkan pilihan dan alasan kartu terkait bila tidak ada default. Izinkan pemilihan ulang. Bedakan kegagalan sementara dan segarkan tiap kartu saat menerima rencana terbaru.
- id: F9
  severity: medium
  rule: BR6, DS-M03
  path: docs/modules/qc/special-test/ui.md:141–142
  evidence: api.md:12 memberi is_special_default per versi. Detail B bernilai false saat belum ada tanda maupun saat A memegang tanda. Daftar berpaginasi dan dapat difilter menurut sampling-standard.service.ts:312–345. Halaman B tidak dapat membedakan penetapan pertama dari pemindahan berdasarkan data tersebut.
  fix: Berikan slug default khusus aktif atau null pada detail versi dari snapshot yang sama. Uji akses langsung ke B ketika A berada di halaman lain.
- id: F10
  severity: low
  rule: BR12
  path: docs/modules/qc/special-test/README.md:86–87,174
  evidence: incoming-arrival.shared.ts:374 menetapkan coverage_rule DIRECT. incoming.receive.service.ts:294–301 tetap menyimpan HOLD di QC_WAREHOUSE. Pesan ui.md:77 dan AC39 menyebut barang langsung ke tujuan. goods-issue.shared.ts:30,36–37 membedakan aturan Incoming dari lokasi fisik.
  fix: Pertahankan larangan untuk semua DIRECT. Jelaskan alasan berdasarkan jenis Incoming tanpa menyatakan lokasi fisik. Uji DIRECT dengan kedua stock_place.
- id: F11
  severity: low
  rule: DS-W04
  path: docs/modules/qc/special-test/README.md:240
  evidence: AC45 meminta tombol “Ya”. docs/DESIGN.md:711–715 melarang label itu pada konfirmasi.
  fix: Gunakan “Jadikan Default Uji Khusus” dan “Batal” pada AC45 dan dialog.
- id: F12
  severity: low
  rule: BR12, BR21
  path: docs/modules/qc/special-test/README.md:223,234
  evidence: AC28 dan AC39 meminta pengguna mencentang kontrol yang dinonaktifkan ui.md:77. Pada lot 10 PCS, sampel khusus 10 ditambah sampel visual juga melanggar BR21. Dua penolakan dapat berlaku pada permintaan yang sama.
  fix: Uji kontrol nonaktif dan pesannya di UI. Kirim permintaan langsung untuk uji API. Tetapkan urutan penolakan BR12 dan BR21 untuk AC28.

Fixed check: F1 fixed, F2 fixed, F3 fixed, F4 fixed, F5 fixed, F6 not fixed (sumber saldo untuk aturan bersama belum jelas), F7 fixed, F8 fixed, F9 fixed, F10 fixed, F11 not fixed (dasar cetak dan Total Good), F12 fixed, F13 fixed, F14 not fixed (reason wajib), F15 not fixed (penautan setelah INSERT dan saldo), F16 fixed, F17 fixed, F18 not fixed (urutan replay lama), F19 not fixed (versi diarsipkan tanpa default), F20 not fixed (pemulihan kedua perintah), F21 fixed, F22 fixed, F23 fixed, F24 fixed, F25 fixed, F26 fixed, F27 fixed, F28 fixed, F29 not fixed (penentuan tanda pertama dan label), F30 fixed.
Coverage: [Certain] HEAD ff8028711. Saya memeriksa disposisi F1–F30 dan delta README.md, ui.md, api.md, data.md, flow.md dari 820d3ac71. Saya mencocokkan perubahan dengan migrasi QC, aturan bersama, layanan Incoming, Goods Issue, Standar Sampling, Purchasing, formulir, cetak, dan pemulihan mutasi. Saya menerapkan katalog backend dan frontend, DESIGN.md, serta testing-policy.md. Saya memeriksa contoh lot 10, 30, dan 1.000 PCS.
Limitations: Tinjauan statis hanya pada delta dan referensi terkait. Sesuai tugas, saya tidak mengubah berkas atau menjalankan fetch, tes, gate, migrasi, atau browser.

## Dispositions

| Finding | Disposition |
|---|---|
| F1 | accepted — api.md Destructive Goods Issue: server `reason` "Uji khusus merusak", as `postDecisionSamples` |
| F2 | accepted — api.md Order of the checks and flow.md: replay lookup before the photo limits and the upload; second lookup after the PO and Incoming locks |
| F3 | accepted — api.md Special balance: `special_sample_qty` on the lot read; shared rules use `accepted_qty − special_sample_qty`; BR22, AC41 |
| F4 | accepted — ui.md Keputusan Akhir and Laporan Kualitas use Good and Total Good as today; destroyed units never enter them |
| F5 | accepted — data.md: deferred triggers also on `qc_issues` and `qc_issue_items`, and a balance match of `special_sample_qty` at commit; AB12 |
| F6 | accepted — api.md Goods Issue list and detail reads: `lot_code`, `special_test`, `reversal_blocked`, batched; ui.md rows |
| F7 | accepted — ui.md States: `useCommandOutcome` for both commands, unknown outcome on 429 and network errors, definite refusals listed |
| F8 | accepted — ui.md Standar: an archived chosen version clears the card choice; retry on a failed read; refresh of every card |
| F9 | accepted — api.md: `special_default_slug` on the version detail; ui.md uses it for the first-mark confirmation |
| F10 | accepted — the question of r1 was wrong (L598). User 2026-12-21: refuse only when `stock_place = DESTINATION`; BR12, AC39, api reason `DESTINATION` |
| F11 | accepted — AC45 and ui.md: buttons "Jadikan Default Uji Khusus" and "Batal" |
| F12 | accepted — AC28, AC38, AC39: the UI shows the off control; the API test sends the request directly; BR12 runs before BR21 |

Lessons written in the fix commit: L598 (r2 F10), L599 (r1 F1, F2, confirmed fixed by r2).
